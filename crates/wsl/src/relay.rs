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

/// One connection to the relay socket: its first line is its word, then its bytes go up as they
/// come and the app's come down, until either side is done. Returns its number.
pub(crate) async fn carry<C>(
    ch: u64,
    mut conn: C,
    mut from_app: mpsc::Receiver<Vec<u8>>,
    out: mpsc::Sender<Frame>,
    read_timeout: Duration,
) -> u64
where
    C: AsyncRead + AsyncWrite + Unpin,
{
    let Ok(Some((token, rest))) = timeout(read_timeout, first_line(&mut conn)).await else {
        return ch;
    };
    if out.send(Frame::RelayOpen { ch, token }).await.is_err() {
        return ch;
    }
    if !rest.is_empty() && out.send(Frame::RelayData { ch, data: rest }).await.is_err() {
        return ch;
    }
    let (mut from_conn, mut to_conn) = tokio::io::split(conn);
    let mut chunk = vec![0u8; bridge::PROC_CHUNK];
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
    use std::io::Write;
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
    let Ok(mut up) = UnixStream::connect(&socket) else {
        // The app is not running, or the bridge is an older one: the CLI goes on without.
        eprintln!("vults-wsl: the app is not reachable");
        return 3;
    };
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
