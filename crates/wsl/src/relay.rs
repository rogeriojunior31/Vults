//! The relay (docs/dev/wsl.md, E12): how a process of this distro talks to the app on Windows.
//!
//! A chat's CLI starts its MCP servers as programs of its own machine, and Zeca's server is the
//! app, which a distro cannot start. So the CLI's MCP config names this binary as
//! `vults-wsl --mcp-relay`: a process with no logic of its own that connects to the bridge's
//! relay socket, says which connection it is (a word the app made up and wrote in that config),
//! and from there carries its standard input to the socket and the socket to its standard
//! output. The bridge carries the same bytes to the app as `relay.*` frames, and the app answers
//! as the server. Nothing is decided here, and the word opens nothing by itself: the app closes
//! a connection whose word it did not give out.

use std::time::Duration;

use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::sync::mpsc;
use tokio::time::timeout;
use vults_protocol::bridge::{self, Frame, ops};

/// The argument that runs this binary as the relay.
pub const ARG: &str = "--mcp-relay";
/// Where the relay finds the bridge's socket: written by the bridge in the config it makes.
pub const SOCKET_ENV: &str = "VULTS_RELAY_SOCKET";
/// The word the relay names its connection with.
pub const TOKEN_ENV: &str = "VULTS_RELAY_TOKEN";
/// The relay socket's file, beside the hook's.
pub const SOCKET_NAME: &str = "vults-relay.sock";

/// The argument that runs this binary as an agent's question-only MCP server (docs/dev/wsl.md,
/// C14): the relay, opened with [`bridge::QUESTIONS_WORD`] on the socket it finds itself.
pub const QUESTIONS_ARG: &str = vults_agents::questions::ARG;

/// How often the chain of a question-only connection is read again.
pub(crate) const RECHECK: Duration = Duration::from_millis(250);

/// One connection to the relay socket: its first line is its word, then its bytes go up as they
/// come and the app's come down, until either side is done. Returns its number.
///
/// A connection that says [`bridge::QUESTIONS_WORD`] is a question-only one: it reaches the app
/// only with the chain `asking` read when it connected, still standing, and is closed as soon as
/// that chain no longer does. Without one it is closed and the app hears nothing of it.
///
/// A connection under one of the app's words whose client `asking` found to be this bridge's own
/// child is opened as the chat's ([`Frame::RelayChat`]) and watched the same way; any other goes
/// up as a plain [`Frame::RelayOpen`], as before.
pub(crate) async fn carry<C>(
    ch: u64,
    mut conn: C,
    mut from_app: mpsc::Receiver<Vec<u8>>,
    out: mpsc::Sender<Frame>,
    read_timeout: Duration,
    asking: Option<crate::Asking>,
) -> u64
where
    C: AsyncRead + AsyncWrite + Unpin,
{
    let Ok(Some((token, rest))) = timeout(read_timeout, first_line(&mut conn)).await else {
        return ch;
    };
    let asking = if token == bridge::QUESTIONS_WORD {
        let Some(asking) = asking.filter(|asking| (asking.current)()) else {
            eprintln!("vults-wsl: a question connection whose asker could not be read: closed");
            return ch;
        };
        if out
            .send(Frame::RelayAsk {
                ch,
                asker: asking.asker,
            })
            .await
            .is_err()
        {
            return ch;
        }
        Some(asking)
    } else if let Some(asking) = asking.filter(|asking| asking.launched && (asking.current)()) {
        // The chat's own CLI, started here by the app: said, so the app may offer it the
        // questions it offers its own child, and watched as a question-only one is.
        let opened = Frame::RelayChat {
            ch,
            token,
            asker: asking.asker,
        };
        if out.send(opened).await.is_err() {
            return ch;
        }
        Some(asking)
    } else {
        if out.send(Frame::RelayOpen { ch, token }).await.is_err() {
            return ch;
        }
        None
    };
    if !rest.is_empty() && out.send(Frame::RelayData { ch, data: rest }).await.is_err() {
        return ch;
    }
    let (mut from_conn, mut to_conn) = tokio::io::split(conn);
    let mut chunk = vec![0u8; bridge::PROC_CHUNK];
    let mut recheck = tokio::time::interval(RECHECK);
    recheck.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    let ours = loop {
        tokio::select! {
            // In the order they came: what the app sent before its close is still written.
            biased;
            data = from_app.recv() => {
                // No sender: the app closed it, and already knows.
                let Some(data) = data else { break false };
                if to_conn.write_all(&data).await.is_err() || to_conn.flush().await.is_err() {
                    break true;
                }
            }
            read = from_conn.read(&mut chunk) => {
                let Ok(n @ 1..) = read else { break true };
                if out.send(Frame::RelayData { ch, data: chunk[..n].to_vec() }).await.is_err() {
                    return ch;
                }
            }
            _ = recheck.tick(), if asking.is_some() => {
                // The agent left, or its pid is another process's now: whoever asks next is not
                // who the app was told about.
                if asking.as_ref().is_some_and(|asking| !(asking.current)()) {
                    break true;
                }
            }
        }
    };
    if ours {
        let _ = out.send(Frame::RelayClose { ch }).await;
    }
    ch
}

/// The word a connection opens with, and whatever it already sent after that line. None for a
/// first line that is not such a word.
async fn first_line<C: AsyncRead + Unpin>(conn: &mut C) -> Option<(String, Vec<u8>)> {
    let mut buf = Vec::new();
    let mut chunk = [0u8; 512];
    loop {
        if let Some(end) = buf.iter().position(|b| *b == b'\n') {
            let rest = buf.split_off(end + 1);
            buf.pop();
            let token = String::from_utf8(buf).ok()?;
            return ops::is_token(&token).then_some((token, rest));
        }
        if buf.len() > bridge::MAX_TOKEN {
            return None;
        }
        match conn.read(&mut chunk).await {
            Ok(0) | Err(_) => return None,
            Ok(n) => buf.extend_from_slice(&chunk[..n]),
        }
    }
}

/// What `vults-wsl --mcp-relay <config> <server>` runs with: the socket and the word the bridge
/// wrote for `server` in the MCP config at `config` (`OwnFiles::mcp`), as the variables the
/// plain form reads from its environment. For a CLI that is given a command and arguments and no
/// variables (Codex's `-c` overrides would put a variable on its command line). None for a file
/// that is not such a config, is not this user's alone, or does not name the server.
#[cfg(unix)]
pub fn named(config: &std::path::Path, server: &str) -> Option<[(&'static str, std::ffi::OsString); 2]> {
    use std::io::Read;
    use std::os::unix::fs::MetadataExt;
    // The bridge writes it with mode 600 in a folder of mode 700: a file anybody else can
    // write, or a link, is not that file.
    let meta = std::fs::symlink_metadata(config).ok()?;
    if !meta.is_file() || meta.mode() & 0o022 != 0 || !config.parent().is_some_and(vults_peer::is_private_dir)
    {
        return None;
    }
    let mut text = String::new();
    std::fs::File::open(config)
        .ok()?
        .take(64 * 1024)
        .read_to_string(&mut text)
        .ok()?;
    let config: serde_json::Value = serde_json::from_str(&text).ok()?;
    let env = &config["mcpServers"][server]["env"];
    Some([
        (SOCKET_ENV, env[SOCKET_ENV].as_str()?.into()),
        (TOKEN_ENV, env[TOKEN_ENV].as_str()?.into()),
    ])
}

/// `vults-wsl --mcp-relay`: this process's standard streams, joined to the bridge's relay
/// socket. Returns the exit code. It prints nothing of its own on standard output, which is the
/// CLI's to read as MCP.
#[cfg(unix)]
pub fn run(env: impl Fn(&str) -> Option<std::ffi::OsString>) -> i32 {
    use std::os::unix::net::UnixStream;
    use std::path::PathBuf;

    let Some(socket) = env(SOCKET_ENV).map(PathBuf::from).filter(|p| p.is_absolute()) else {
        eprintln!("vults-wsl: no relay socket named");
        return 2;
    };
    let token = env(TOKEN_ENV)
        .and_then(|t| t.into_string().ok())
        .filter(|t| ops::is_token(t));
    let Some(token) = token else {
        eprintln!("vults-wsl: no relay connection named");
        return 2;
    };
    // The bridge's socket is in a folder only this user can write in: one anywhere else is not
    // the bridge's, whoever answers on it.
    if !socket.parent().is_some_and(vults_peer::is_private_dir) {
        eprintln!("vults-wsl: the relay socket is not in a private folder");
        return 3;
    }
    let Ok(up) = UnixStream::connect(&socket) else {
        // The app is not running, or the bridge is an older one: the CLI goes on without.
        eprintln!("vults-wsl: the app is not reachable");
        return 3;
    };
    carry_stdio(up, &token)
}

/// This process's standard streams over a connection to the relay socket, after its word.
#[cfg(unix)]
fn carry_stdio(mut up: std::os::unix::net::UnixStream, token: &str) -> i32 {
    use std::io::Write;
    if up.write_all(format!("{token}\n").as_bytes()).is_err() {
        return 3;
    }
    let Ok(mut down) = up.try_clone() else {
        return 3;
    };
    // The app's answers to the CLI. When the app closes, this process ends: the CLI sees its
    // server gone.
    std::thread::spawn(move || {
        let mut stdout = std::io::stdout().lock();
        let _ = copy(&mut down, &mut stdout);
        std::process::exit(0);
    });
    // The CLI's messages to the app, until the CLI closes this process's input.
    let _ = copy(&mut std::io::stdin().lock(), &mut up);
    let _ = up.shutdown(std::net::Shutdown::Both);
    0
}

/// `vults-wsl --questions-mcp`, as an agent's own config names it: the relay, to the socket of
/// the bridge running now, opened with the questions word. The agent's config is written once
/// and the socket's folder depends on the environment, so the socket is looked for where the
/// bridge binds it, beside each of the hook's `sockets` in that order: the first one in a private
/// folder that takes the connection.
#[cfg(unix)]
pub fn run_questions(sockets: &[std::path::PathBuf]) -> i32 {
    let up = sockets
        .iter()
        .map(|hook| hook.with_file_name(SOCKET_NAME))
        .filter(|path| path.parent().is_some_and(vults_peer::is_private_dir))
        .find_map(|path| std::os::unix::net::UnixStream::connect(path).ok());
    let Some(up) = up else {
        // The app is not running, or the distro is not turned on in it: the agent goes on
        // without the server.
        eprintln!("vults-wsl: the app is not reachable");
        return 3;
    };
    carry_stdio(up, bridge::QUESTIONS_WORD)
}

/// Everything read, written at once: a message must not wait in a buffer for the next one.
#[cfg(unix)]
fn copy(from: &mut impl std::io::Read, to: &mut impl std::io::Write) -> std::io::Result<()> {
    let mut chunk = [0u8; 16 * 1024];
    loop {
        match from.read(&mut chunk) {
            Ok(0) => return Ok(()),
            Ok(n) => {
                to.write_all(&chunk[..n])?;
                to.flush()?;
            }
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => {}
            Err(e) => return Err(e),
        }
    }
}
