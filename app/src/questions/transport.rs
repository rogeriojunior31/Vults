//! Private same-user transport (a Unix socket, or a named pipe on Windows), never the
//! hook/permission endpoint.
use super::Command;
use super::Proof;
use serde::{Deserialize, Serialize};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{
    Arc,
    atomic::{AtomicBool, AtomicU64, Ordering},
};
use std::time::{Duration, Instant};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader};
use tokio::sync::{Semaphore, mpsc, oneshot};
use vults_peer::requester::Requester;
const LIMIT: u64 = 32 * 1024;
const POLL: Duration = Duration::from_millis(200);
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    request: String,
    question: String,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Response {
    text: Option<String>,
    error: Option<String>,
}

#[cfg(unix)]
type Socket = std::os::unix::net::UnixStream;
#[cfg(windows)]
type Socket = std::fs::File;

pub(crate) fn path() -> io::Result<PathBuf> {
    #[cfg(unix)]
    {
        let vults_ipc::Endpoint::Unix(path) = vults_ipc::Endpoint::for_current_user()?;
        Ok(path.with_extension("questions.sock"))
    }
    #[cfg(windows)]
    {
        let vults_ipc::Endpoint::Pipe(name) = vults_ipc::Endpoint::for_current_user()?;
        Ok(PathBuf::from(format!("{name}-questions")))
    }
}

static NEXT: AtomicU64 = AtomicU64::new(1);

fn spawn_connection<S>(socket: S, proof: Proof, slots: &Arc<Semaphore>, tx: &mpsc::Sender<Command>)
where
    S: AsyncRead + AsyncWrite + Send + 'static,
{
    let Ok(permit) = slots.clone().try_acquire_owned() else {
        return;
    };
    let connection = NEXT.fetch_add(1, Ordering::Relaxed);
    let tx = tx.clone();
    tokio::spawn(async move {
        let _permit = permit;
        let _ = connection_run(socket, proof, connection, &tx).await;
        let _ = tx.send(Command::Disconnect(connection)).await;
    });
}

/// Like the hook's pipe: a name another process holds is waited for (this app's previous run may
/// still be closing), and a client that is not this user's, or not this program, is dropped.
#[cfg(windows)]
pub(crate) async fn serve(path: PathBuf, tx: mpsc::Sender<Command>) -> io::Result<()> {
    use tokio::net::windows::named_pipe::ServerOptions;
    let slots = Arc::new(Semaphore::new(8));
    let create = |first| {
        let mut options = ServerOptions::new();
        options.first_pipe_instance(first).reject_remote_clients(true);
        // SAFETY: the attributes, when given, outlive the call.
        vults_peer::private_pipe(|attributes| unsafe {
            options.create_with_security_attributes_raw(&path, attributes)
        })
    };
    let mut wait = Duration::from_millis(100);
    let mut server = loop {
        match create(true) {
            Ok(server) => break server,
            Err(_) if !tx.is_closed() => {
                tokio::time::sleep(wait).await;
                wait = (wait * 2).min(Duration::from_secs(5));
            }
            Err(e) => return Err(e),
        }
    };
    loop {
        if tx.is_closed() {
            return Ok(());
        }
        if server.connect().await.is_err() {
            // An instance whose connect failed is replaced, never retried.
            tokio::time::sleep(POLL).await;
            if let Ok(fresh) = create(false) {
                server = fresh;
            }
            continue;
        }
        let next = loop {
            match create(false) {
                Ok(next) => break next,
                Err(_) if !tx.is_closed() => tokio::time::sleep(POLL).await,
                Err(e) => return Err(e),
            }
        };
        let socket = std::mem::replace(&mut server, next);
        if let Some(proof) = Requester::pipe(&socket) {
            spawn_connection(socket, Proof::Local(proof), &slots, &tx);
        }
    }
}

#[cfg(unix)]
pub(crate) async fn serve(path: PathBuf, tx: mpsc::Sender<Command>) -> io::Result<()> {
    use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
    let dir = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    std::fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(dir)?;
    if !vults_peer::is_private_dir(dir) {
        return Err(io::ErrorKind::PermissionDenied.into());
    }
    if std::fs::symlink_metadata(&path).is_ok() {
        std::fs::remove_file(&path)?;
    }
    let listener = tokio::net::UnixListener::bind(&path)?;
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;
    let slots = Arc::new(Semaphore::new(8));
    loop {
        let (socket, _) = listener.accept().await?;
        if slots.available_permits() == 0 {
            continue;
        }
        if let Some(proof) = Requester::socket(&socket) {
            spawn_connection(socket, Proof::Local(proof), &slots, &tx);
        }
    }
}
async fn connection_run(
    socket: impl AsyncRead + AsyncWrite,
    proof: Proof,
    connection: u64,
    tx: &mpsc::Sender<Command>,
) -> io::Result<()> {
    let (read, mut write) = tokio::io::split(socket);
    let mut reader = BufReader::new(read.take(LIMIT));
    let mut line = String::new();
    tokio::time::timeout(Duration::from_secs(2), reader.read_line(&mut line)).await??;
    let request: Request = serde_json::from_str(&line).map_err(|_| io::ErrorKind::InvalidData)?;
    if !line.ends_with('\n') || line.len() as u64 >= LIMIT || !proof.is_current() {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let received = Instant::now();
    let expires = received + vults_core::questions::LIFE;
    let (reply, mut result) = oneshot::channel();
    tx.send(Command::Open {
        connection,
        proof: proof.clone(),
        request: request.request,
        question: request.question,
        received,
        reply,
    })
    .await
    .map_err(|_| io::ErrorKind::BrokenPipe)?;
    let mut ticker = tokio::time::interval(POLL);
    let deadline = tokio::time::sleep_until(expires.into());
    tokio::pin!(deadline);
    let mut extra = [0];
    let answer = loop {
        tokio::select! {
            biased;
            result = &mut result => break result.unwrap_or_else(|_| Err("The question was cancelled.".into())),
            _ = &mut deadline => return Err(io::ErrorKind::TimedOut.into()),
            _ = ticker.tick() => if !proof.is_current() { return Err(io::ErrorKind::BrokenPipe.into()); },
            _ = reader.read(&mut extra) => return Err(io::ErrorKind::BrokenPipe.into()),
        }
    };
    if Instant::now() >= expires || !proof.is_current() {
        return Err(io::ErrorKind::BrokenPipe.into());
    }
    let delivered = answer.is_ok();
    let response = match answer {
        Ok(text) => Response {
            text: Some(text),
            error: None,
        },
        Err(error) => Response {
            text: None,
            error: Some(error),
        },
    };
    let mut bytes = serde_json::to_vec(&response).map_err(|_| io::ErrorKind::InvalidData)?;
    bytes.push(b'\n');
    tokio::time::timeout(Duration::from_secs(1), write.write_all(&bytes)).await??;
    if delivered {
        let mut ack = String::new();
        let sent = matches!(
            tokio::time::timeout(Duration::from_secs(1), reader.read_line(&mut ack)).await,
            Ok(Ok(_))
        ) && ack == "sent\n"
            && proof.is_current();
        let _ = tx.send(Command::Delivered(connection, sent)).await;
    }
    Ok(())
}

/// The relay's end of one question's connection: blocking, and a read gives up within [`POLL`]
/// (`TimedOut`) so a cancellation is seen.
pub(crate) trait Client: Send {
    fn send(&mut self, bytes: &[u8]) -> io::Result<()>;
    fn read_some(&mut self, buffer: &mut [u8]) -> io::Result<usize>;
}

impl Client for Socket {
    fn send(&mut self, bytes: &[u8]) -> io::Result<()> {
        std::io::Write::write_all(self, bytes)
    }
    fn read_some(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        read_some(self, buffer)
    }
}

/// One blocking relay worker; closing on cancellation prevents late text from being reused.
pub(crate) struct RelayReply {
    pub text: String,
    client: Box<dyn Client>,
}
impl RelayReply {
    pub(crate) fn acknowledge(&mut self) -> io::Result<()> {
        self.client.send(b"sent\n")
    }
}

/// How a question server reaches the app's questions: `(request id, question, cancelled)`.
pub(crate) type Ask =
    Arc<dyn Fn(String, String, Arc<AtomicBool>) -> Result<RelayReply, String> + Send + Sync>;

/// This computer's question socket at `path`, where the app reads who asks itself.
pub(crate) fn local(path: PathBuf) -> Ask {
    Arc::new(move |request, question, cancelled| ask(&path, request, question, cancelled))
}

fn failed() -> String {
    "The question connection ended. Ask a new question; this reply is never retried.".to_string()
}

pub(crate) fn ask(
    path: &Path,
    request: String,
    question: String,
    cancelled: Arc<AtomicBool>,
) -> Result<RelayReply, String> {
    let socket = connect(path).ok_or_else(failed)?;
    exchange(Box::new(socket), request, question, cancelled)
}

/// One question over a client's connection: the request, then the reply, read until the human
/// sends it, the question ends, or `cancelled`.
fn exchange(
    mut socket: Box<dyn Client>,
    request: String,
    question: String,
    cancelled: Arc<AtomicBool>,
) -> Result<RelayReply, String> {
    let mut bytes = serde_json::to_vec(&Request { request, question }).map_err(|_| failed())?;
    bytes.push(b'\n');
    socket.send(&bytes).map_err(|_| failed())?;
    let deadline = Instant::now() + vults_core::questions::LIFE;
    let mut response = Vec::new();
    let mut buffer = [0; 1024];
    loop {
        if cancelled.load(Ordering::Acquire) || Instant::now() >= deadline {
            return Err(failed());
        }
        match socket.read_some(&mut buffer) {
            Ok(0) => break,
            Ok(n) => {
                response.extend_from_slice(&buffer[..n]);
                if response.len() as u64 >= LIMIT {
                    return Err(failed());
                }
                if response.ends_with(b"\n") {
                    break;
                }
            }
            Err(e) if matches!(e.kind(), io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock) => continue,
            Err(_) => return Err(failed()),
        }
    }
    if cancelled.load(Ordering::Acquire) {
        return Err(failed());
    }
    let result: Response = serde_json::from_slice(&response).map_err(|_| failed())?;
    match (result.text, result.error) {
        (Some(text), None) => Ok(RelayReply { text, client: socket }),
        (None, Some(error)) => Err(error),
        _ => Err(failed()),
    }
}

// --- An agent of a WSL distro (docs/dev/wsl.md, C14) -------------------------------------------
//
// Its question server is `vults-wsl --questions-mcp` in the distro, which only carries bytes: the
// distro's bridge relays them here, with what it read of who asks (`relay.ask`). The server's own
// code runs in the app ([`crate::mcp::stdio::serve`]), and each question goes through the very
// connection a local relay opens ([`connection_run`]), in memory, with the bridge's proof in place
// of the one this computer reads. The decision stays here: consent, the lease, the lock, the
// human's Send.

/// Where the questions of a distro's agent go: the app's question runtime, given once it runs.
static DISTRO_QUESTIONS: std::sync::OnceLock<mpsc::Sender<Command>> = std::sync::OnceLock::new();

/// Hands the question runtime to the distros' relayed connections.
pub(crate) fn hand_over(tx: mpsc::Sender<Command>) {
    let _ = DISTRO_QUESTIONS.set(tx);
}

/// The relay's end of an in-memory connection, read and written from a plain thread.
struct InMemory {
    stream: tokio::io::DuplexStream,
    runtime: tokio::runtime::Handle,
}

impl Client for InMemory {
    fn send(&mut self, bytes: &[u8]) -> io::Result<()> {
        let stream = &mut self.stream;
        self.runtime.block_on(async { stream.write_all(bytes).await })
    }
    fn read_some(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        let stream = &mut self.stream;
        self.runtime.block_on(async {
            match tokio::time::timeout(POLL, stream.read(buffer)).await {
                Ok(read) => read,
                Err(_) => Err(io::ErrorKind::TimedOut.into()),
            }
        })
    }
}

/// Each question of a distro's agent, as a connection to `tx` with `proof`.
fn distro_ask(runtime: tokio::runtime::Handle, tx: mpsc::Sender<Command>, proof: Proof) -> Ask {
    let slots = Arc::new(Semaphore::new(8));
    Arc::new(move |request, question, cancelled| {
        let (ours, theirs) = tokio::io::duplex(2 * LIMIT as usize);
        {
            let _entered = runtime.enter();
            spawn_connection(theirs, proof.clone(), &slots, &tx);
        }
        let client = InMemory {
            stream: ours,
            runtime: runtime.clone(),
        };
        exchange(Box::new(client), request, question, cancelled)
    })
}

/// What the server writes, line by line, for the task that writes it to the relayed connection.
struct Written(Vec<u8>, mpsc::Sender<Vec<u8>>);

impl std::io::Write for Written {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        self.0.extend_from_slice(bytes);
        Ok(bytes.len())
    }
    fn flush(&mut self) -> io::Result<()> {
        let line = std::mem::take(&mut self.0);
        if line.is_empty() {
            return Ok(());
        }
        self.1
            .blocking_send(line)
            .map_err(|_| io::ErrorKind::BrokenPipe.into())
    }
}

/// Serves one question-only connection relayed from a distro until it ends, with the proof its
/// bridge read; dropped at once when the app's question runtime does not run.
pub(crate) fn serve_distro(
    machine: vults_core::MachineId,
    asker: vults_protocol::bridge::Asker,
    stream: tokio::io::DuplexStream,
) {
    let Some(tx) = DISTRO_QUESTIONS.get().cloned() else {
        return;
    };
    serve_relayed(machine, asker, stream, tx, || {
        crate::settings::peek().question_agents
    });
}

/// [`serve_distro`], with the question runtime and the consent given.
pub(crate) fn serve_relayed(
    machine: vults_core::MachineId,
    asker: vults_protocol::bridge::Asker,
    stream: tokio::io::DuplexStream,
    tx: mpsc::Sender<Command>,
    consent: impl Fn() -> bool + Send + 'static,
) {
    relayed(machine, asker, stream, tx, false, consent, |msg, enabled| {
        crate::mcp::question_answer(msg, enabled)
    });
}

/// Serves Zeca's server, with the question tools, to the chat's own CLI in a distro
/// (docs/dev/wsl.md, C14): a connection under the word the app gave `served`, whose client the
/// bridge found to be a process it started (`relay.chat`). Its questions are the chat's, as
/// those of this computer's own child are: no consent for outside agents is asked, and the reply
/// is text that never answers a permission. Dropped when the question runtime does not run.
pub(crate) fn serve_chat_distro(
    served: crate::machines::relay::Served,
    asker: vults_protocol::bridge::Asker,
    stream: tokio::io::DuplexStream,
) {
    let Some(tx) = DISTRO_QUESTIONS.get().cloned() else {
        return;
    };
    serve_chat_relayed(served, asker, stream, tx);
}

/// [`serve_chat_distro`], with the question runtime given.
pub(crate) fn serve_chat_relayed(
    served: crate::machines::relay::Served,
    asker: vults_protocol::bridge::Asker,
    stream: tokio::io::DuplexStream,
    tx: mpsc::Sender<Command>,
) {
    let crate::machines::relay::Served {
        machine,
        conversation,
        folder,
    } = served;
    relayed(
        machine,
        asker,
        stream,
        tx,
        true,
        || true,
        move |msg, enabled| crate::mcp::relayed_asking(msg, &folder, conversation, enabled),
    );
}

/// One relayed connection served by the server's own loop on a thread, its questions sent to
/// `tx` with the bridge's proof. `chat`: the proof is of the chat's own CLI.
fn relayed(
    machine: vults_core::MachineId,
    asker: vults_protocol::bridge::Asker,
    stream: tokio::io::DuplexStream,
    tx: mpsc::Sender<Command>,
    chat: bool,
    consent: impl Fn() -> bool + Send + 'static,
    answer: impl Fn(&serde_json::Value, bool) -> Option<serde_json::Value> + Send + 'static,
) {
    let standing = Arc::new(AtomicBool::new(true));
    let proof = Proof::Distro(super::Distro {
        machine,
        relay: vults_peer::requester::Process {
            pid: asker.relay.pid,
            started: asker.relay.started,
        },
        client: vults_peer::requester::Process {
            pid: asker.client.pid,
            started: asker.client.started,
        },
        chat,
        standing: standing.clone(),
    });
    let runtime = tokio::runtime::Handle::current();
    let ask = distro_ask(runtime, tx, proof);
    let (from, mut to) = tokio::io::split(stream);
    let (messages, rx) = std::sync::mpsc::sync_channel(16);
    let (lines, mut written) = mpsc::channel::<Vec<u8>>(16);
    // The server's own code, on a thread of its own as it runs on this computer.
    let live = standing.clone();
    std::thread::spawn(move || {
        crate::mcp::stdio::serve(
            rx,
            Written(Vec::new(), lines),
            Some(ask),
            move || consent() && live.load(Ordering::Acquire),
            answer,
        );
    });
    tokio::spawn(async move {
        while let Some(line) = written.recv().await {
            if to.write_all(&line).await.is_err() || to.flush().await.is_err() {
                break;
            }
        }
    });
    tokio::spawn(async move {
        read_messages(from, messages).await;
        // The bridge closed it: the agent left, or its chain is not the one read. Whatever it
        // asked is unavailable from here on.
        standing.store(false, Ordering::Release);
    });
}

/// The relayed connection's JSON-RPC messages, one per line, for the server's thread.
async fn read_messages(
    mut from: impl AsyncRead + Unpin,
    messages: std::sync::mpsc::SyncSender<Result<serde_json::Value, ()>>,
) {
    use vults_protocol::bridge::{Line, Lines};
    let mut lines = Lines::new(crate::mcp::MAX_LINE as usize);
    let mut chunk = vec![0u8; 16 * 1024];
    loop {
        let line = match lines.next() {
            Some(Line::Text(line)) => line,
            Some(Line::TooLong) => continue,
            None => match from.read(&mut chunk).await {
                Ok(0) | Err(_) => return,
                Ok(n) => {
                    lines.push(&chunk[..n]);
                    continue;
                }
            },
        };
        if line.iter().all(u8::is_ascii_whitespace) {
            continue;
        }
        let mut message = serde_json::from_slice(&line).map_err(|_| ());
        // The server takes them as fast as it answers; a full queue waits here, not in memory.
        loop {
            match messages.try_send(message) {
                Ok(()) => break,
                Err(std::sync::mpsc::TrySendError::Full(back)) => {
                    message = back;
                    tokio::time::sleep(Duration::from_millis(20)).await;
                }
                Err(std::sync::mpsc::TrySendError::Disconnected(_)) => return,
            }
        }
    }
}

#[cfg(unix)]
fn connect(path: &Path) -> Option<Socket> {
    let socket = std::os::unix::net::UnixStream::connect(path).ok()?;
    socket.set_read_timeout(Some(POLL)).ok()?;
    socket.set_write_timeout(Some(Duration::from_secs(1))).ok()?;
    Some(socket)
}

#[cfg(unix)]
fn read_some(socket: &mut Socket, buffer: &mut [u8]) -> io::Result<usize> {
    use std::io::Read;
    socket.read(buffer)
}

#[cfg(windows)]
fn connect(path: &Path) -> Option<Socket> {
    use std::os::windows::fs::OpenOptionsExt;
    const ERROR_PIPE_BUSY: i32 = 231;
    /// SECURITY_IDENTIFICATION: a server that is not ours can never act as this user.
    const IDENTIFICATION: u32 = 0x0001_0000;
    for _ in 0..20 {
        match std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .security_qos_flags(IDENTIFICATION)
            .open(path)
        {
            Ok(pipe) => return vults_peer::pipe_server_is_same_user(&pipe).then_some(pipe),
            // Between two connections the next instance may not be open yet.
            Err(e) if e.raw_os_error() == Some(ERROR_PIPE_BUSY) => std::thread::sleep(POLL / 4),
            Err(_) => return None,
        }
    }
    None
}

/// A pipe read has no timeout: what waits is peeked first, so a cancellation is seen within POLL.
#[cfg(windows)]
fn read_some(socket: &mut Socket, buffer: &mut [u8]) -> io::Result<usize> {
    use std::io::Read;
    use std::os::windows::io::AsRawHandle;
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn PeekNamedPipe(
            pipe: *mut std::ffi::c_void,
            buffer: *mut u8,
            size: u32,
            read: *mut u32,
            available: *mut u32,
            left: *mut u32,
        ) -> i32;
    }
    let mut available = 0u32;
    // SAFETY: an open pipe handle, no buffer to fill, one valid out-pointer.
    let peeked = unsafe {
        PeekNamedPipe(
            socket.as_raw_handle(),
            std::ptr::null_mut(),
            0,
            std::ptr::null_mut(),
            &mut available,
            std::ptr::null_mut(),
        )
    };
    if peeked == 0 {
        // A closed server end is the end of the reply, as a socket's 0 would be.
        return Ok(0);
    }
    if available == 0 {
        std::thread::sleep(POLL);
        return Err(io::ErrorKind::TimedOut.into());
    }
    socket.read(buffer)
}
