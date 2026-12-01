//! Server end of the hook relay, independent of Tauri.
//!
//! Every event is handed to the app as an [`Incoming`]. An event that `wants_reply` keeps its
//! connection open until the app answers through its [`ReplyHandle`]. The agent is never
//! blocked by us, because:
//! * a human is only awaited once the app has *acknowledged* the request (its loop took it and
//!   queued a card, ADR 0006), so an app that is paused or not listening costs
//!   [`limits::ACK_TIMEOUT`], not two minutes;
//! * whatever happens the connection is dropped after [`limits::SERVER_DECISION_TIMEOUT`],
//!   and no answer at all means the agent asks in its terminal.

use std::io;
use std::sync::Arc;

use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::sync::{Semaphore, mpsc};
use tokio::time::timeout;
use vults_protocol::{self as protocol, Answer, Decision, DecodeError, Event, MachineId, Reply, limits};

pub mod bridge;

/// What a hook sent. `machine` is where its agent runs, as the listener that accepted the
/// connection says: a hook's message never names its machine, so none can claim another's.
#[derive(Debug)]
pub enum Incoming {
    /// Fire and forget.
    Event { machine: MachineId, event: Event },
    /// The hook is waiting: answer through `reply`. `received` is when its line was read, the
    /// moment its wait of [`limits::SERVER_DECISION_TIMEOUT`] started counting here: a card's offer
    /// is timed from it, not from when the app got round to the event.
    Request {
        machine: MachineId,
        event: Event,
        reply: ReplyHandle,
        received: std::time::Instant,
    },
}

impl Incoming {
    pub fn machine(&self) -> &MachineId {
        match self {
            Self::Event { machine, .. } | Self::Request { machine, .. } => machine,
        }
    }
}

/// How the app answers a waiting hook. Cheap to clone; extra answers are ignored.
#[derive(Clone, Debug)]
pub struct ReplyHandle(mpsc::Sender<Signal>);

#[derive(Debug)]
enum Signal {
    Ack,
    Decide(Decision),
    /// Allow, and the agent accepts the session's edits (a Claude Code plan's own choice).
    AllowAcceptingEdits,
    /// No, with the user's words for the agent (a Claude Code plan's "what to change").
    DenyWith(String),
    Answer(Vec<Answer>),
    Decline,
}

impl Signal {
    /// A human's answer that goes back to the hook. Every answer a click can give is listed here:
    /// one missing is dropped silently, and the agent asks in its terminal instead.
    fn is_human(&self) -> bool {
        match self {
            Signal::Decide(_) | Signal::AllowAcceptingEdits | Signal::DenyWith(_) | Signal::Answer(_) => true,
            Signal::Ack | Signal::Decline => false,
        }
    }
}

impl ReplyHandle {
    /// Whether the waiting connection/local driver has already left.
    pub fn is_gone(&self) -> bool {
        self.0.is_closed()
    }

    /// Event-driven cancellation: no polling while a card waits.
    pub async fn closed(&self) {
        self.0.closed().await;
    }

    /// A reused wire id is not the same connection.
    pub fn same_request(&self, other: &Self) -> bool {
        self.0.same_channel(&other.0)
    }

    /// The card is on screen and a human can act on it: the long wait may begin.
    pub fn ack(&self) -> bool {
        self.0.try_send(Signal::Ack).is_ok()
    }

    /// Only ever called from a human's click (enforced in `core`).
    pub fn decide(&self, decision: Decision) {
        let _ = self.0.try_send(Signal::Decide(decision));
    }

    /// Allows a plan, and asks the agent to accept the session's edits without asking.
    pub fn allow_accepting_edits(&self) {
        let _ = self.0.try_send(Signal::AllowAcceptingEdits);
    }

    /// Denies, and tells the agent why in the user's own words.
    pub fn deny_with(&self, reason: String) {
        let _ = self.0.try_send(Signal::DenyWith(reason));
    }

    /// The user's replies to a question, one per question (checked in `core`).
    pub fn answer(&self, answers: Vec<Answer>) {
        let _ = self.0.try_send(Signal::Answer(answers));
    }

    /// Nobody can act on it: the agent asks in its terminal right away.
    /// Dropping every clone of the handle does the same.
    pub fn decline(&self) {
        let _ = self.0.try_send(Signal::Decline);
    }

    /// A handle for a request the app makes itself, for an agent it runs whose approvals come on
    /// its own channel (a continued Codex session): the same card, rules and policies as a hook's, answered
    /// into [`LocalReply`] instead of a connection.
    pub fn local() -> (Self, LocalReply) {
        let (tx, rx) = mpsc::channel(4);
        (Self(tx), LocalReply(rx))
    }
}

/// The answer to a [`ReplyHandle::local`] request.
#[derive(Debug, Clone, PartialEq)]
pub enum Local {
    Decide(Decision),
    Answer(Vec<Answer>),
    /// Nobody will answer it here: the request is a no.
    Decline,
}

#[derive(Debug)]
pub struct LocalReply(mpsc::Receiver<Signal>);

impl LocalReply {
    /// Waits for the answer, past the card's acknowledgement; a dropped handle, or no answer within
    /// `wait`, is a decline.
    pub async fn answer(mut self, wait: std::time::Duration) -> Local {
        let answer = async {
            while let Some(signal) = self.0.recv().await {
                match signal {
                    Signal::Ack => continue,
                    Signal::Decide(d) => return Local::Decide(d),
                    // A session Vults drives keeps its own mode: the plan is a plain allow.
                    Signal::AllowAcceptingEdits => return Local::Decide(Decision::Allow),
                    Signal::DenyWith(_) => return Local::Decide(Decision::Deny),
                    Signal::Answer(a) => return Local::Answer(a),
                    Signal::Decline => return Local::Decline,
                }
            }
            Local::Decline
        };
        timeout(wait, answer).await.unwrap_or(Local::Decline)
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Endpoint {
    #[cfg(unix)]
    Unix(std::path::PathBuf),
    #[cfg(windows)]
    Pipe(String),
}

impl Endpoint {
    /// The endpoint `vults-hook` connects to for the current user.
    pub fn for_current_user() -> io::Result<Self> {
        #[cfg(unix)]
        {
            let runtime = std::env::var_os("XDG_RUNTIME_DIR").map(std::path::PathBuf::from);
            Ok(Self::Unix(protocol::socket_path(
                runtime.as_deref(),
                &std::env::temp_dir(),
                vults_peer::current_uid(),
            )))
        }
        #[cfg(windows)]
        {
            let sid = vults_peer::current_user_sid()
                .ok_or_else(|| io::Error::other("cannot read the current user's SID"))?;
            let name = protocol::pipe_name(&sid);
            // A debug app under test serves the pipe the debug hook's tests use, so the user's real
            // agents never reach it (the hook's VULTS_HOOK_TEST_PIPE_SUFFIX, same rules).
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
            Ok(Self::Pipe(name))
        }
    }
}

/// Binds the endpoint and serves until the receiver of `incoming` is dropped.
/// Binding happens before the first `.await`, so a failure is reported at once.
pub async fn serve(endpoint: Endpoint, incoming: mpsc::Sender<Incoming>) -> io::Result<()> {
    let slots = Arc::new(Semaphore::new(limits::MAX_CONNECTIONS));
    #[cfg(unix)]
    {
        let Endpoint::Unix(path) = endpoint;
        serve_unix(path, incoming, slots).await
    }
    #[cfg(windows)]
    {
        let Endpoint::Pipe(name) = endpoint;
        serve_pipe(name, incoming, slots).await
    }
}

/// The socket this process bound (path, device, inode), so a quit removes only its own file.
#[cfg(unix)]
static BOUND: std::sync::Mutex<Option<(std::path::PathBuf, u64, u64)>> = std::sync::Mutex::new(None);

/// Removes the socket on a clean quit, unless the file there is no longer the one this process
/// bound (another instance took the path since). Nothing to do on Windows: a pipe goes with us.
pub fn remove_socket() {
    #[cfg(unix)]
    {
        if let Some((path, dev, ino)) = BOUND.lock().unwrap_or_else(|e| e.into_inner()).take() {
            remove_if_same(&path, dev, ino);
        }
    }
}

#[cfg(unix)]
fn remove_if_same(path: &std::path::Path, dev: u64, ino: u64) {
    use std::os::unix::fs::MetadataExt;
    if std::fs::metadata(path).is_ok_and(|m| m.dev() == dev && m.ino() == ino) {
        let _ = std::fs::remove_file(path);
    }
}

#[cfg(unix)]
async fn serve_unix(
    path: std::path::PathBuf,
    incoming: mpsc::Sender<Incoming>,
    slots: Arc<Semaphore>,
) -> io::Result<()> {
    use std::os::unix::fs::{DirBuilderExt, PermissionsExt};

    if let Some(dir) = path.parent() {
        // Only matters for the temp-dir fallback; $XDG_RUNTIME_DIR is already 0700.
        std::fs::DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(dir)?;
        if !vults_peer::is_private_dir(dir) {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                format!(
                    "{} is not a private folder of this user; not serving there",
                    dir.display()
                ),
            ));
        }
    }
    // Single instance is the app's job, but if it fails a live server must keep its socket: only
    // a file nobody answers on is a leftover from a crash.
    if std::os::unix::net::UnixStream::connect(&path).is_ok() {
        return Err(io::Error::new(
            io::ErrorKind::AddrInUse,
            format!("another server answers on {}", path.display()),
        ));
    }
    let _ = std::fs::remove_file(&path);
    let listener = tokio::net::UnixListener::bind(&path)?;
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;
    if let Ok(meta) = std::fs::metadata(&path) {
        use std::os::unix::fs::MetadataExt;
        *BOUND.lock().unwrap_or_else(|e| e.into_inner()) = Some((path.clone(), meta.dev(), meta.ino()));
    }

    loop {
        // Closed while no hook connects: stop now, not at the next connection.
        let accepted = tokio::select! {
            accepted = listener.accept() => accepted,
            () = incoming.closed() => return Ok(()),
        };
        let Ok((stream, _)) = accepted else {
            tokio::time::sleep(std::time::Duration::from_millis(200)).await;
            continue;
        };
        // Belt and braces on top of the 0700 folder.
        if !vults_peer::peer_is_same_user(&stream) {
            continue;
        }
        // This user's socket on this computer.
        spawn_connection(stream, MachineId::local(), &incoming, &slots);
    }
}

#[cfg(windows)]
/// Whether the hook's pipe is still waiting for its name (another program holds it): no agent
/// event reaches this run meanwhile.
static ENDPOINT_BUSY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Whether hook events can't reach this run yet because another program holds the endpoint.
/// Only Windows' pipe can be held by another program; a Unix socket is this user's alone.
pub fn endpoint_busy() -> bool {
    #[cfg(windows)]
    return ENDPOINT_BUSY.load(std::sync::atomic::Ordering::Relaxed);
    #[cfg(not(windows))]
    false
}

/// An instance of the hook's pipe that only this user (and administrators, SYSTEM) may open.
#[cfg(windows)]
fn private_pipe(name: &str, first: bool) -> io::Result<tokio::net::windows::named_pipe::NamedPipeServer> {
    let mut options = tokio::net::windows::named_pipe::ServerOptions::new();
    options.first_pipe_instance(first).reject_remote_clients(true);
    // SAFETY: the attributes, when given, outlive the call (`private_pipe` frees them after).
    vults_peer::private_pipe(|attributes| unsafe {
        options.create_with_security_attributes_raw(name, attributes)
    })
}

#[cfg(windows)]
async fn serve_pipe(name: String, incoming: mpsc::Sender<Incoming>, slots: Arc<Semaphore>) -> io::Result<()> {
    use std::time::Duration;
    // first_pipe_instance: refuse to serve on a name somebody else already owns. That may be this
    // app's previous run still closing (an update, a restart): waited for, never given up on, or
    // this run would see no hook event for its whole life.
    let mut wait = Duration::from_millis(100);
    let mut server = loop {
        match private_pipe(&name, true) {
            Ok(server) => {
                ENDPOINT_BUSY.store(false, std::sync::atomic::Ordering::Relaxed);
                break server;
            }
            Err(_) if !incoming.is_closed() => {
                ENDPOINT_BUSY.store(true, std::sync::atomic::Ordering::Relaxed);
                tokio::time::sleep(wait).await;
                wait = (wait * 2).min(Duration::from_secs(5));
            }
            Err(e) => return Err(e),
        }
    };
    loop {
        if incoming.is_closed() {
            return Ok(());
        }
        if server.connect().await.is_err() {
            // An instance whose connect failed is not trusted to connect again: retrying on it could
            // leave every later hook event unheard until the app restarts. A fresh one replaces it.
            tokio::time::sleep(Duration::from_millis(200)).await;
            if let Ok(fresh) = private_pipe(&name, false) {
                server = fresh;
            }
            continue;
        }
        // The next instance before this client is served; one that fails to open is tried again
        // (the client meanwhile waits in its buffer), never the end of the server.
        let next = loop {
            match private_pipe(&name, false) {
                Ok(next) => break next,
                Err(_) if !incoming.is_closed() => tokio::time::sleep(Duration::from_millis(200)).await,
                Err(e) => return Err(e),
            }
        };
        let connected = std::mem::replace(&mut server, next);
        if !vults_peer::pipe_client_is_same_user(&connected) {
            continue;
        }
        // This user's pipe on this computer.
        spawn_connection(connected, MachineId::local(), &incoming, &slots);
    }
}

fn spawn_connection<S>(conn: S, machine: MachineId, incoming: &mpsc::Sender<Incoming>, slots: &Arc<Semaphore>)
where
    S: AsyncRead + AsyncWrite + Unpin + Send + 'static,
{
    // Over the limit the connection is dropped: the hook gives up and the agent carries on.
    let Ok(permit) = slots.clone().try_acquire_owned() else {
        return;
    };
    let incoming = incoming.clone();
    tokio::spawn(async move {
        handle(conn, machine, incoming).await;
        drop(permit);
    });
}

async fn handle<S: AsyncRead + AsyncWrite + Unpin>(
    mut conn: S,
    machine: MachineId,
    incoming: mpsc::Sender<Incoming>,
) {
    let Ok(Some(line)) = timeout(limits::READ_TIMEOUT, read_line(&mut conn)).await else {
        return;
    };
    let received = std::time::Instant::now();
    let event = match protocol::decode_event(&line) {
        Ok(event) => event,
        Err(DecodeError::Unsupported { id }) => {
            let reply = Reply::Unsupported {
                v: protocol::VERSION,
                id,
            };
            let _ = conn.write_all(&protocol::encode(&reply)).await;
            return;
        }
        Err(DecodeError::Malformed) => return,
    };

    if !event.wants_reply {
        let _ = incoming.send(Incoming::Event { machine, event }).await;
        return;
    }

    let id = event.id.clone();
    let (tx, mut rx) = mpsc::channel(4);
    if incoming
        .send(Incoming::Request {
            machine,
            event,
            reply: ReplyHandle(tx),
            received,
        })
        .await
        .is_err()
    {
        return;
    }
    // No decision: write nothing, the hook prints nothing, the agent asks in its terminal.
    let v = protocol::VERSION;
    let signal = {
        let (mut read, mut write) = tokio::io::split(&mut conn);
        let mut unexpected = [0u8; 1];
        tokio::select! {
            signal = wait_for_decision(&mut rx, &mut write, &id) => signal,
            // The hook sends one event, then only reads. EOF/error or another write ends it.
            _ = read.read(&mut unexpected) => None,
        }
    };
    let reply = match signal {
        Some(Signal::Decide(decision)) => Reply::Decision {
            v,
            id,
            decision,
            reason: None,
            then: None,
        },
        Some(Signal::AllowAcceptingEdits) => Reply::Decision {
            v,
            id,
            decision: Decision::Allow,
            reason: None,
            then: Some(protocol::Then::AcceptEdits),
        },
        Some(Signal::DenyWith(reason)) => Reply::Decision {
            v,
            id,
            decision: Decision::Deny,
            reason: Some(reason),
            then: None,
        },
        Some(Signal::Answer(answers)) => Reply::Answer { v, id, answers },
        _ => return,
    };
    let _ = conn.write_all(&protocol::encode(&reply)).await;
    let _ = conn.flush().await;
}

/// Two waits: a short one for "the card is up", then the long one for a human. Between them
/// the hook hears [`Reply::Waiting`]: without it, it gives up soon, so a frozen app never holds
/// an agent. Returns the human's [`Signal::Decide`] or [`Signal::Answer`], if one came.
async fn wait_for_decision<S: AsyncWrite + Unpin>(
    rx: &mut mpsc::Receiver<Signal>,
    conn: &mut S,
    id: &str,
) -> Option<Signal> {
    let human = |s: Signal| s.is_human().then_some(s);
    match timeout(limits::ACK_TIMEOUT, rx.recv()).await {
        Ok(Some(Signal::Ack)) => {}
        // A click that beats the ack is still a click.
        Ok(Some(s)) => return human(s),
        _ => return None,
    }
    let waiting = Reply::Waiting {
        v: protocol::VERSION,
        id: id.to_string(),
    };
    conn.write_all(&protocol::encode(&waiting)).await.ok()?;
    conn.flush().await.ok()?;
    match timeout(limits::SERVER_DECISION_TIMEOUT, rx.recv()).await {
        Ok(Some(s)) => human(s),
        _ => None,
    }
}

/// One line without its newline, or `None` past [`protocol::MAX_MESSAGE`] or on EOF without one.
pub async fn read_line<S: AsyncRead + Unpin>(conn: &mut S) -> Option<Vec<u8>> {
    let mut buf = Vec::new();
    let mut chunk = [0u8; 4096];
    // Only the bytes not looked at yet: rescanning from the start is quadratic on a big message.
    let mut scanned = 0;
    loop {
        if let Some(end) = buf[scanned..].iter().position(|b| *b == b'\n') {
            buf.truncate(scanned + end);
            return Some(buf);
        }
        scanned = buf.len();
        if buf.len() > protocol::MAX_MESSAGE {
            return None;
        }
        match conn.read(&mut chunk).await {
            Ok(0) | Err(_) => return None,
            Ok(n) => buf.extend_from_slice(&chunk[..n]),
        }
    }
}

#[cfg(all(test, unix))]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_local_request_waits_past_the_ack_for_the_answer() {
        let (handle, reply) = ReplyHandle::local();
        handle.ack();
        handle.decide(Decision::Allow);
        assert_eq!(
            reply.answer(std::time::Duration::from_secs(1)).await,
            Local::Decide(Decision::Allow)
        );
        let (handle, reply) = ReplyHandle::local();
        drop(handle);
        assert_eq!(
            reply.answer(std::time::Duration::from_secs(1)).await,
            Local::Decline,
            "dropped: no"
        );
        let (_handle, reply) = ReplyHandle::local();
        assert_eq!(
            reply.answer(std::time::Duration::from_millis(20)).await,
            Local::Decline,
            "no answer in time: no"
        );
    }
    use std::path::PathBuf;
    use tokio::net::UnixStream;

    fn temp_socket(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-ipc-{}-{name}", std::process::id()));
        dir.join("test.sock")
    }

    async fn start(name: &str) -> (PathBuf, mpsc::Receiver<Incoming>) {
        let path = temp_socket(name);
        let (tx, rx) = mpsc::channel(8);
        tokio::spawn(serve(Endpoint::Unix(path.clone()), tx));
        for _ in 0..100 {
            if UnixStream::connect(&path).await.is_ok() {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        }
        (path, rx)
    }

    #[tokio::test]
    async fn what_the_socket_hears_is_from_this_computer() {
        let (path, mut rx) = start("machine").await;
        let mut asking = UnixStream::connect(&path).await.unwrap();
        // A message ends with its newline: without it the server waits for the rest of the line.
        asking
            .write_all(&[&request_line("PermissionRequest")[..], b"\n"].concat())
            .await
            .unwrap();
        let asked = rx.recv().await.unwrap();
        assert!(matches!(asked, Incoming::Request { .. }));
        assert_eq!(asked.machine(), &MachineId::local());
        let mut telling = UnixStream::connect(&path).await.unwrap();
        // The same message, not waited on.
        let line = String::from_utf8(request_line("PostToolUse"))
            .unwrap()
            .replace(r#""wants_reply":true"#, r#""wants_reply":false"#)
            + "\n";
        telling.write_all(line.as_bytes()).await.unwrap();
        let told = rx.recv().await.unwrap();
        assert!(matches!(told, Incoming::Event { .. }));
        assert_eq!(told.machine(), &MachineId::local());
    }

    #[tokio::test]
    async fn quit_removes_only_its_own_socket() {
        use std::os::unix::fs::MetadataExt;
        let (path, _rx) = start("quit").await;
        let ours = std::fs::metadata(&path).unwrap();
        // Another instance took the path since: its socket stays.
        std::fs::remove_file(&path).unwrap();
        std::fs::write(&path, b"").unwrap();
        remove_if_same(&path, ours.dev(), ours.ino());
        assert!(path.exists());
        let now = std::fs::metadata(&path).unwrap();
        remove_if_same(&path, now.dev(), now.ino());
        assert!(!path.exists());
    }

    #[tokio::test]
    async fn a_live_socket_is_never_taken() {
        let (path, _rx) = start("live").await;
        let (tx, _rx2) = mpsc::channel(8);
        let err = serve(Endpoint::Unix(path.clone()), tx).await.unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::AddrInUse);
        assert!(UnixStream::connect(&path).await.is_ok());
    }

    #[tokio::test]
    async fn closing_stops_the_server_with_no_hook_around() {
        let path = temp_socket("closed");
        let (tx, rx) = mpsc::channel(8);
        let server = tokio::spawn(serve(Endpoint::Unix(path), tx));
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        drop(rx);
        let done = tokio::time::timeout(std::time::Duration::from_secs(1), server).await;
        assert!(matches!(done, Ok(Ok(Ok(())))));
    }

    async fn reply_to(path: &PathBuf, line: &[u8]) -> String {
        let mut s = UnixStream::connect(path).await.unwrap();
        s.write_all(line).await.unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).await.unwrap();
        out
    }

    #[tokio::test]
    async fn unknown_versions_get_unsupported() {
        let (path, _rx) = start("version").await;
        let out = reply_to(&path, b"{\"kind\":\"event\",\"v\":99,\"id\":\"x\"}\n").await;
        assert_eq!(
            out,
            format!(
                "{{\"kind\":\"unsupported\",\"v\":{},\"id\":\"x\"}}\n",
                protocol::VERSION
            )
        );
    }

    fn request_line(event: &str) -> Vec<u8> {
        format!(
            r#"{{"kind":"event","v":{},"id":"r","agent":"claude","event":"{event}","wants_reply":true,"payload":{{}}}}"#,
            protocol::VERSION
        )
        .into_bytes()
    }

    #[tokio::test]
    async fn disconnected_hooks_close_the_handle_before_and_after_ack() {
        for ack in [false, true] {
            let (path, mut rx) = start(if ack { "gone-after-ack" } else { "gone-before-ack" }).await;
            let mut client = UnixStream::connect(path).await.unwrap();
            client
                .write_all(&[&request_line("PermissionRequest")[..], b"\n"].concat())
                .await
                .unwrap();
            let Some(Incoming::Request { reply, .. }) = rx.recv().await else {
                panic!("request")
            };
            assert!(!reply.is_gone());
            if ack {
                assert!(reply.ack());
                let waiting = read_line(&mut client).await.unwrap();
                assert!(String::from_utf8(waiting).unwrap().contains("waiting"));
            }
            drop(client);
            timeout(std::time::Duration::from_millis(250), reply.closed())
                .await
                .expect("EOF closes promptly");
            assert!(reply.is_gone());
            assert!(!reply.ack());
            let (other, _held) = ReplyHandle::local();
            assert!(!reply.same_request(&other));
            assert!(reply.same_request(&reply.clone()));
        }
    }

    #[tokio::test]
    async fn answers_go_back_in_order() {
        let (path, mut rx) = start("answers").await;
        let line = request_line("PreToolUse");
        let client = tokio::spawn(async move { reply_to(&path, &[&line[..], b"\n"].concat()).await });
        let Some(Incoming::Request { reply, .. }) = rx.recv().await else {
            panic!("expected a request")
        };
        reply.ack();
        reply.answer(vec![Answer::One("Blue".into()), Answer::Many(vec!["S".into()])]);
        let v = protocol::VERSION;
        assert_eq!(
            client.await.unwrap(),
            format!(
                "{{\"kind\":\"waiting\",\"v\":{v},\"id\":\"r\"}}\n{{\"kind\":\"answer\",\"v\":{v},\"id\":\"r\",\"answers\":[\"Blue\",[\"S\"]]}}\n"
            )
        );
    }

    #[tokio::test]
    async fn no_ack_means_no_answer() {
        let (path, mut rx) = start("noack").await;
        let line = request_line("PermissionRequest");
        let start = std::time::Instant::now();
        let client = tokio::spawn(async move { reply_to(&path, &[&line[..], b"\n"].concat()).await });
        let Some(Incoming::Request { reply: _held, .. }) = rx.recv().await else {
            panic!("expected a request")
        };
        // The UI holds the card but never acknowledges: silence after ACK_TIMEOUT.
        assert_eq!(client.await.unwrap(), "");
        assert!(start.elapsed() >= limits::ACK_TIMEOUT);
    }

    #[tokio::test]
    async fn a_dropped_handle_means_no_answer_at_once() {
        let (path, mut rx) = start("dropped").await;
        let line = request_line("PermissionRequest");
        let start = std::time::Instant::now();
        let client = tokio::spawn(async move { reply_to(&path, &[&line[..], b"\n"].concat()).await });
        drop(rx.recv().await);
        assert_eq!(client.await.unwrap(), "");
        assert!(start.elapsed() < limits::ACK_TIMEOUT);
    }

    #[tokio::test]
    async fn socket_is_private() {
        use std::os::unix::fs::PermissionsExt;
        let (path, _rx) = start("perms").await;
        let mode = std::fs::metadata(&path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600);
    }
}

#[cfg(test)]
mod decision_tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    /// A connection is of the machine its listener says, whatever its message holds: an event
    /// and a waited request both carry it.
    #[tokio::test]
    async fn a_connection_carries_the_machine_its_listener_gave_it() {
        // A payload that names a machine names nothing.
        let line = |wants_reply: bool| {
            format!(
                r#"{{"kind":"event","v":{},"id":"r","agent":"claude","event":"PermissionRequest","wants_reply":{wants_reply},"payload":{{"machine":"wsl:Other"}}}}"#,
                protocol::VERSION
            ) + "\n"
        };
        let distro = MachineId::wsl("Ubuntu").unwrap();
        for machine in [MachineId::local(), distro] {
            for wants_reply in [false, true] {
                let (mut hook, conn) = tokio::io::duplex(4096);
                let (tx, mut rx) = mpsc::channel(4);
                let served = tokio::spawn(handle(conn, machine.clone(), tx));
                hook.write_all(line(wants_reply).as_bytes()).await.unwrap();
                let got = rx.recv().await.unwrap();
                assert_eq!(got.machine(), &machine);
                assert_eq!(matches!(got, Incoming::Request { .. }), wants_reply);
                drop((got, hook));
                served.await.unwrap();
            }
        }
    }

    /// Each answer a click can give reaches the hook, past the card's acknowledgement.
    #[test]
    fn every_kind_of_click_reaches_the_hook() {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_time()
            .build()
            .unwrap();
        for click in [
            Signal::Decide(Decision::Allow),
            Signal::Decide(Decision::Deny),
            Signal::AllowAcceptingEdits,
            Signal::DenyWith("Keep the old API.".into()),
            Signal::Answer(Vec::new()),
        ] {
            let name = format!("{click:?}");
            let (tx, mut rx) = mpsc::channel(4);
            tx.try_send(Signal::Ack).unwrap();
            tx.try_send(click).unwrap();
            let got = runtime.block_on(wait_for_decision(&mut rx, &mut tokio::io::sink(), "r1"));
            assert!(got.is_some(), "{name} never reached the hook");
        }
        let (tx, mut rx) = mpsc::channel(4);
        tx.try_send(Signal::Ack).unwrap();
        tx.try_send(Signal::Decline).unwrap();
        assert!(
            runtime
                .block_on(wait_for_decision(&mut rx, &mut tokio::io::sink(), "r1"))
                .is_none()
        );
    }
}
