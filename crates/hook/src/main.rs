//! `vults-hook [--agent claude|codex|opencode|qwen|copilot|<tool>] [--ask] [EventName]`: the relay an agent runs on every hook event.
//!
//! Reads the hook JSON on stdin, wraps it in a protocol [`Event`] and hands it to the app.
//! Hard rule: **never block the agent.** Every failure (app closed, socket wedged, garbage
//! reply, unknown version) ends in exit 0 with an empty stdout, and the agent carries on as
//! if we were not installed. The deadlines are enforced by the main thread, so a peer that
//! accepts and then stops reading cannot hold us either.
//!
//! `--statusline` also runs the user's own Claude Code status line, if the installer saved one,
//! and prints only what that prints ([`chain`]).

mod chain;

use std::io::{Read, Write};
use std::sync::mpsc;
use std::time::{SystemTime, UNIX_EPOCH};

use vults_hook::{Args, original_input, output};
use vults_protocol::{self as protocol, Event, Reply, limits};

/// How long the agent has to write its event and close stdin.
const STDIN_BUDGET: std::time::Duration = std::time::Duration::from_secs(2);

/// What the agent wrote on stdin, at most `MAX_MESSAGE` bytes. A host that never closes stdin
/// (or a console inherited by mistake) must not hold the agent (rule 1): past `budget`, what came
/// is used when it is one whole JSON value, and nothing otherwise.
fn read_input(budget: std::time::Duration) -> Option<Vec<u8>> {
    use std::sync::{Arc, Mutex};
    let got = Arc::new(Mutex::new(Vec::new()));
    let (done, finished) = mpsc::channel();
    let into = got.clone();
    std::thread::spawn(move || {
        let mut stdin = std::io::stdin().take(protocol::MAX_MESSAGE as u64 + 1);
        let mut chunk = [0u8; 8192];
        let ok = loop {
            match stdin.read(&mut chunk) {
                Ok(0) => break true,
                Ok(n) => into.lock().map(|mut b| b.extend_from_slice(&chunk[..n])).is_ok(),
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => true,
                Err(_) => break false,
            };
        };
        let _ = done.send(ok);
    });
    let closed = finished.recv_timeout(budget);
    let raw = std::mem::take(&mut *got.lock().ok()?);
    if raw.len() > protocol::MAX_MESSAGE {
        return None;
    }
    match closed {
        Ok(ok) => ok.then_some(raw),
        Err(_) => serde_json::from_slice::<serde_json::Value>(&raw)
            .is_ok()
            .then_some(raw),
    }
}

fn main() {
    // A panic anywhere, on any thread, is one more failure: exit 0 with nothing printed (rule 1),
    // never a non-zero status or a backtrace the agent might show. Release builds abort on panic;
    // the hook runs before the abort.
    std::panic::set_hook(Box::new(|_| std::process::exit(0)));
    // Debug builds only: the round-trip test forces a panic to check the line above.
    #[cfg(debug_assertions)]
    if std::env::var_os("VULTS_HOOK_TEST_PANIC").is_some() {
        panic!("forced by VULTS_HOOK_TEST_PANIC");
    }
    let args = Args::parse(std::env::args().skip(1));
    let (read, raw) = match read_input(STDIN_BUDGET) {
        Some(raw) => (true, raw),
        None => (false, Vec::new()),
    };
    // The user's own status line starts first and runs while we relay the usage.
    let previous = (args.event.as_deref() == Some(protocol::STATUS_LINE_EVENT))
        .then(|| chain::previous_file(args.agent_name.as_deref()))
        .flatten()
        .and_then(|file| chain::start(&file, &raw, args.agent_name.as_deref()));
    let event = read
        .then(|| {
            build_event(&args, &raw, std::env::current_dir().ok(), |var| {
                std::env::var(var).ok()
            })
        })
        .flatten();
    let mut out = std::io::stdout();
    if let Some(json) = event.and_then(|event| relay(event, &raw)) {
        let _ = writeln!(out, "{json}");
    }
    if let Some(previous) = previous {
        let timeout = if args.agent_name.as_deref() == Some("antigravity") {
            std::time::Duration::from_secs(2)
        } else {
            chain::TIMEOUT
        };
        let _ = out.write_all(&previous.finish(timeout));
    }
    let _ = out.flush();
    std::process::exit(0);
}

/// Hands the event to the app; what to print when it answers.
fn relay(event: Event, raw: &[u8]) -> Option<String> {
    let budget = if event.wants_reply {
        limits::DECISION_BUDGET
    } else if event.wants_context {
        limits::CONTEXT_BUDGET
    } else {
        limits::FIRE_AND_FORGET_BUDGET
    };
    let agent = event.agent;
    let name = event.event.clone();

    // The worker owns every blocking call; if it overruns we stop listening and exit,
    // and the process dying takes the connection with it.
    let wants_reply = event.wants_reply;
    let tool = event
        .payload
        .get("tool_name")
        .and_then(|t| t.as_str())
        .map(str::to_owned);
    let agent_name = event.agent_name.clone();
    let antigravity = agent_name.as_deref() == Some("antigravity");
    let (tx, rx) = mpsc::channel();
    // Its starter gone, nobody reads this hook's answer: end it, and the card goes with the
    // connection. Windows may kill only the shell between the agent and this hook.
    #[cfg(windows)]
    if wants_reply {
        let orphaned = tx.clone();
        std::thread::spawn(move || {
            if vults_peer::wait_for_parent_exit() {
                let _ = orphaned.send(Step::Done(None));
            }
        });
    }
    std::thread::spawn(move || {
        let _ = tx.send(Step::Done(talk(&event, &tx)));
    });
    let start = std::time::Instant::now();
    // A frozen app still accepts the connection (the kernel does): until it says a human is
    // being asked, only a short wait.
    let first = if wants_reply {
        limits::WAITING_TIMEOUT.min(budget)
    } else {
        budget
    };
    let outcome = match rx.recv_timeout(first) {
        Ok(Step::Waiting) => match rx.recv_timeout(budget.saturating_sub(start.elapsed())) {
            Ok(Step::Done(outcome)) => outcome,
            _ => None,
        },
        Ok(Step::Done(outcome)) => outcome,
        Err(_) => None,
    };
    match outcome {
        // The whole input, as the agent sent it: the app's copy had its strings capped.
        Some(Outcome::Decision(decision, ..)) if antigravity => Some(output::antigravity_decision(decision)),
        Some(Outcome::Decision(decision, then, reason)) => output::decision_for(
            agent,
            tool.as_deref(),
            original_input(raw),
            output::Click {
                decision,
                then,
                reason,
            },
        ),
        // The answers go back inside the tool's own input, as the agent sent it: the copy
        // the app saw had its strings capped.
        Some(Outcome::Answers(answers)) => {
            original_input(raw).and_then(|input| output::answers_output(agent, &input, answers))
        }
        Some(Outcome::Context(text)) => {
            vults_hook::context::output(agent, agent_name.as_deref(), &name, &text)
        }
        _ => None,
    }
}

/// What the worker tells `relay` as the connection goes.
enum Step {
    /// [`Reply::Waiting`]: the card is up, a human may take a while.
    Waiting,
    Done(Option<Outcome>),
}

/// What the app said to an event that waited.
enum Outcome {
    Decision(protocol::Decision, Option<protocol::Then>, Option<String>),
    Answers(Vec<protocol::Answer>),
    Context(String),
}

/// [`vults_hook::build_event`] with this process's parent and a fresh id.
fn build_event(
    args: &Args,
    raw: &[u8],
    cwd: Option<std::path::PathBuf>,
    env: impl Fn(&str) -> Option<String>,
) -> Option<Event> {
    vults_hook::build_event(args, raw, cwd, env, parent_pid(), new_id())
        .filter(|event| !reviewed_by_codex(event, raw))
        .map(|event| titled(event, raw))
}

/// A Codex request its own automatic reviewer decides is not relayed at all: Codex goes on to
/// that reviewer, and no card holds it for a human.
fn reviewed_by_codex(event: &Event, raw: &[u8]) -> bool {
    use std::io::{Seek, SeekFrom};
    if event.agent != protocol::AgentKind::Codex || event.event != "PermissionRequest" || !event.wants_reply {
        return false;
    }
    let raw = raw.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(raw);
    let Ok(payload) = serde_json::from_slice::<serde_json::Value>(raw) else {
        return false;
    };
    let Some(path) = payload.get("transcript_path").and_then(|p| p.as_str()) else {
        return false;
    };
    // Only Codex's own rollouts, by their real path: a link out of them proves nothing.
    let home = std::env::var_os("CODEX_HOME")
        .map(std::path::PathBuf::from)
        .or_else(|| std::env::home_dir().map(|home| home.join(".codex")));
    let Some(rollout) = home.and_then(|home| {
        let rollout = std::fs::canonicalize(path).ok()?;
        ["sessions", "archived_sessions"]
            .iter()
            .filter_map(|dir| std::fs::canonicalize(home.join(dir)).ok())
            .any(|dir| rollout.starts_with(dir))
            .then_some(rollout)
    }) else {
        return false;
    };
    // A regular file only: opening a FIFO would block the agent (rule 1).
    let Ok(meta) = std::fs::metadata(&rollout) else {
        return false;
    };
    if !meta.is_file() {
        return false;
    }
    let mut tail = Vec::new();
    let read = std::fs::File::open(&rollout).and_then(|mut file| {
        file.seek(SeekFrom::Start(
            meta.len().saturating_sub(vults_hook::ROLLOUT_TAIL),
        ))?;
        file.take(vults_hook::ROLLOUT_TAIL).read_to_end(&mut tail)
    });
    let turn = payload.get("turn_id").and_then(|t| t.as_str());
    read.is_ok() && vults_hook::codex_auto_review(&tail, turn)
}

/// A Claude Code event that may follow a new title carries it, read from the end of the session's
/// transcript, whose path itself never leaves the hook.
fn titled(mut event: Event, raw: &[u8]) -> Event {
    use std::io::{Seek, SeekFrom};
    if event.agent != protocol::AgentKind::Claude || !vults_hook::TITLE_EVENTS.contains(&event.event.as_str())
    {
        return event;
    }
    let raw = raw.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(raw);
    let Some(path) = serde_json::from_slice::<serde_json::Value>(raw)
        .ok()
        .and_then(|p| p.get("transcript_path")?.as_str().map(std::path::PathBuf::from))
    else {
        return event;
    };
    // Only a regular file: opening a FIFO would block the agent (rule 1).
    let Ok(meta) = std::fs::metadata(&path) else {
        return event;
    };
    if !meta.is_file() {
        return event;
    }
    let mut tail = Vec::new();
    let read = std::fs::File::open(&path).and_then(|mut file| {
        let from = meta.len().saturating_sub(vults_hook::TITLE_TAIL);
        file.seek(SeekFrom::Start(from))?;
        file.take(vults_hook::TITLE_TAIL).read_to_end(&mut tail)
    });
    if read.is_ok()
        && let Some(title) = vults_hook::session_title(&tail)
    {
        event.payload["session_title"] = title.into();
    }
    event
}

#[cfg(any(unix, windows))]
fn parent_pid() -> Option<u32> {
    // The agent, past any shell its hooks run through: what jump and `/continue` look at.
    Some(vults_peer::agent_pid()).filter(|pid| *pid > 1)
}

#[cfg(not(any(unix, windows)))]
fn parent_pid() -> Option<u32> {
    None
}

/// Unique per message: nanoseconds since the epoch plus our pid.
fn new_id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("{nanos:x}-{:x}", std::process::id())
}

/// Connect, send, and, when the event wants a reply, wait for the app's decision; a
/// [`Reply::Waiting`] on the way goes to `steps`.
fn talk(event: &Event, steps: &mpsc::Sender<Step>) -> Option<Outcome> {
    let mut conn = connect()?;
    conn.write_all(&protocol::encode(event)).ok()?;
    conn.flush().ok()?;
    if !event.wants_reply && !event.wants_context {
        return None;
    }

    let mut line = Vec::new();
    let mut chunk = [0u8; 1024];
    loop {
        while !line.contains(&b'\n') && line.len() <= protocol::MAX_MESSAGE {
            match conn.read(&mut chunk) {
                Ok(0) | Err(_) => return None,
                Ok(n) => line.extend_from_slice(&chunk[..n]),
            }
        }
        let end = line.iter().position(|b| *b == b'\n')?;
        let reply = serde_json::from_slice(&line[..end]).ok()?;
        line.drain(..=end);
        match reply {
            Reply::Waiting { v, id } if v == protocol::VERSION && id == event.id => {
                let _ = steps.send(Step::Waiting);
            }
            Reply::Decision {
                v,
                id,
                decision,
                then,
                reason,
            } if v == protocol::VERSION && id == event.id => {
                return Some(Outcome::Decision(decision, then, reason));
            }
            Reply::Answer { v, id, answers } if v == protocol::VERSION && id == event.id => {
                return Some(Outcome::Answers(answers));
            }
            Reply::Context { v, id, text }
                if v == protocol::VERSION && id == event.id && event.wants_context =>
            {
                return Some(Outcome::Context(text));
            }
            _ => return None,
        }
    }
}

/// A missing or refused socket means the app is closed: give up at once.
#[cfg(unix)]
fn connect() -> Option<std::os::unix::net::UnixStream> {
    let runtime = std::env::var_os("XDG_RUNTIME_DIR").map(std::path::PathBuf::from);
    let path = protocol::socket_path(
        runtime.as_deref(),
        &std::env::temp_dir(),
        vults_peer::current_uid(),
    );
    // A socket in a folder someone else controls could be anyone's.
    if !path.parent().is_some_and(vults_peer::is_private_dir) {
        return None;
    }
    let stream = std::os::unix::net::UnixStream::connect(path).ok()?;
    if !vults_peer::peer_is_same_user(&stream) {
        return None;
    }
    let _ = stream.set_write_timeout(Some(limits::CONNECT_TIMEOUT));
    Some(stream)
}

/// Retries only while every pipe instance is busy: the server exists and a slot will free up.
#[cfg(windows)]
fn connect() -> Option<std::fs::File> {
    const ERROR_PIPE_BUSY: i32 = 231;
    let name = protocol::pipe_name(&vults_peer::current_user_sid()?);
    // Debug integration tests must never send synthetic permission cards to the running app.
    #[cfg(debug_assertions)]
    let name = match std::env::var("VULTS_HOOK_TEST_PIPE_SUFFIX") {
        Ok(suffix)
            if !suffix.is_empty()
                && suffix.len() <= 128
                && suffix.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-') =>
        {
            format!("{name}-test-{suffix}")
        }
        _ => name,
    };
    let deadline = std::time::Instant::now() + limits::CONNECT_TIMEOUT;
    loop {
        let mut options = std::fs::OpenOptions::new();
        options.read(true).write(true);
        // SECURITY_IDENTIFICATION: a server that took the name first can learn who we are, never
        // act as us (the same-user check comes only after the open).
        std::os::windows::fs::OpenOptionsExt::security_qos_flags(&mut options, 0x0001_0000);
        match options.open(&name) {
            Ok(file) => return vults_peer::pipe_server_is_same_user(&file).then_some(file),
            Err(err)
                if err.raw_os_error() == Some(ERROR_PIPE_BUSY) && std::time::Instant::now() < deadline =>
            {
                std::thread::sleep(std::time::Duration::from_millis(15));
            }
            Err(_) => return None,
        }
    }
}

#[cfg(test)]
#[path = "main_tests.rs"]
mod tests;
