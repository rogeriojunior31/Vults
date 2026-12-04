//! The bridge: a process the app starts inside a WSL distro (docs/dev/wsl.md). Agents there run
//! the Linux `vults-hook`, which connects to this process's socket as it would to the app's on
//! Linux; the bridge carries each connection over its standard input and output to the app on
//! Windows, as the frames of `vults_protocol::bridge`.
//!
//! It relays and never decides: a hook's line goes up untouched, the app's answer comes down
//! untouched, and only the app turns a click into that answer. With the bridge gone the hook
//! finds no socket and exits in silence, as with the app closed.
//!
//! [`run`] is the whole relay, over any two streams and any [`Listener`], so it is tested without
//! a distro. The socket itself is in [`unix`].

use std::collections::HashMap;
use std::future::Future;
use std::sync::Arc;
use std::time::Duration;

use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::sync::mpsc;
use tokio::task::JoinSet;
use tokio::time::{Instant, timeout};
use vults_ipc::bridge::{Frames, Read, write_frames};
use vults_protocol::bridge::{self, Frame, Hello};
use vults_protocol::limits;

pub mod checkpoint;
pub mod extra;
pub mod login;
pub mod own;
pub mod paths;
pub mod procs;
pub mod relay;
pub mod service;
#[cfg(unix)]
pub mod unix;
pub mod usage;
pub mod workspace;

pub use service::Service;

/// Where hooks connect. On a distro, the Unix sockets; in a test, a channel.
pub trait Listener: Send {
    type Conn: AsyncRead + AsyncWrite + Unpin + Send + 'static;

    /// The next connection, already checked to be this user's; none when no more will come.
    /// Must be safe to drop mid-wait.
    fn accept(&mut self) -> impl Future<Output = Option<Accepted<Self::Conn>>> + Send;
}

/// A connection to one of the bridge's sockets.
#[derive(Debug)]
pub enum Accepted<C> {
    /// A hook, on the socket the agents' hooks look for.
    Hook(C),
    /// A process of this user that talks to the app (`vults-wsl --mcp-relay`), on the relay
    /// socket, with what the kernel and `/proc` said of who it is when it connected: the proof a
    /// question-only connection needs (docs/dev/wsl.md, C14), none when it could not be read.
    Relay(C, Option<Asking>),
}

/// Who opened a relayed connection, as this bridge read it: the connecting process (this
/// bridge's own executable) and, past system shells, the agent above it.
pub struct Asking {
    pub asker: bridge::Asker,
    /// The client is a direct child of this bridge (past system shells): a process the app
    /// started here, the chat's own CLI. Read once, when it connected; [`Asking::current`] keeps
    /// it true, since a reparented or replaced process breaks the chain.
    pub launched: bool,
    /// Whether that chain still stands: each process alive, the same start time, the same file,
    /// the same parent. Read again for as long as the connection lasts.
    pub current: Box<dyn Fn() -> bool + Send + Sync>,
}

impl std::fmt::Debug for Asking {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Asking")
            .field("asker", &self.asker)
            .field("launched", &self.launched)
            .finish_non_exhaustive()
    }
}

/// The relay's limits. [`Config::default`] is what runs in a distro: the hook server's own limits,
/// enforced here as the app enforces them on its socket.
#[derive(Clone, Copy, Debug)]
pub struct Config {
    /// Time for the app to welcome the hello.
    pub welcome_wait: Duration,
    /// Silence from the app after which it is taken for gone.
    pub silence: Duration,
    /// Time for a hook to send its line.
    pub read_timeout: Duration,
    /// Longest a hook's connection is kept, answered or not: past the hook's own patience.
    pub connection_life: Duration,
    /// Simultaneous hook connections; one more is dropped at once.
    pub max_connections: usize,
    /// Processes run for the app at once; one more is refused.
    pub max_processes: usize,
    /// After the app asked for a process's end, how long it has before it is killed.
    pub stop_grace: Duration,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            welcome_wait: bridge::WELCOME_TIMEOUT,
            silence: bridge::silence(),
            read_timeout: limits::READ_TIMEOUT,
            connection_life: limits::DECISION_BUDGET + Duration::from_secs(5),
            max_connections: limits::MAX_CONNECTIONS,
            max_processes: bridge::MAX_PROCESSES,
            stop_grace: bridge::STOP_GRACE,
        }
    }
}

/// Why the relay ended. Each ends the process: the app starts a bridge again when it wants one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Stop {
    /// Standard input closed: the app, or the `wsl.exe` between us, is gone.
    InputClosed,
    /// The input is open but the app stopped pinging: killed without the pipe closing.
    AppSilent,
    /// The app never welcomed the hello.
    NotWelcomed,
    /// The app welcomed it in a protocol this build does not speak.
    Refused,
    /// Standard output no longer takes what is written.
    OutputClosed,
}

impl Stop {
    /// The process's exit code: 0 only for the ordinary end.
    pub fn code(self) -> i32 {
        match self {
            Self::InputClosed => 0,
            Self::AppSilent => 3,
            Self::NotWelcomed => 4,
            Self::Refused => 5,
            Self::OutputClosed => 6,
        }
    }
}

/// Says `hello`, waits for the app's welcome, then relays hook connections until a [`Stop`].
/// No hook is accepted before the welcome: one that connects meanwhile waits in the socket's
/// queue, within its own time limits.
///
/// `service` answers the app's requests, each off this task: a slow one holds no hook, and its
/// answer waits behind every hook frame on the way out.
pub async fn run<R, W, L>(
    from_app: R,
    to_app: W,
    mut listener: L,
    hello: Hello,
    service: Arc<dyn Service>,
    config: Config,
) -> Stop
where
    R: AsyncRead + Unpin,
    W: AsyncWrite + Unpin + Send + 'static,
    L: Listener,
{
    let (out, frames_out) = mpsc::channel(256);
    // The answers' own queue: the writer takes a hook frame before any of these.
    let (answers, answers_out) = mpsc::channel(bridge::MAX_REQUESTS * 2);
    let mut writer = tokio::spawn(write_frames(to_app, frames_out, answers_out));
    let mut frames = Frames::new(from_app);
    let _ = out.try_send(Frame::Hello(Box::new(hello)));

    let welcome = async {
        loop {
            match frames.next().await {
                Read::Frame(Frame::Welcome(welcome)) => return Some(welcome),
                Read::End => return None,
                Read::Frame(_) | Read::Noise(_) | Read::TooLong => {}
            }
        }
    };
    let stop = match timeout(config.welcome_wait, welcome).await {
        Err(_) => Some(Stop::NotWelcomed),
        Ok(None) => Some(Stop::InputClosed),
        Ok(Some(welcome)) if !bridge::accepts(&welcome) => Some(Stop::Refused),
        Ok(Some(_)) => None,
    };
    let stop = match stop {
        Some(stop) => stop,
        None => {
            let mut running = JoinSet::new();
            let stop = relay(
                &mut frames,
                &out,
                &answers,
                &mut listener,
                service,
                config,
                &mut running,
            )
            .await;
            // Every process started for the app ends here, each with its whole group, before
            // this returns: the caller exits right after, and nothing may outlive it.
            running.shutdown().await;
            stop
        }
    };
    drop(answers);
    // What is already queued (the hello, a last close) is written if the app still reads; an
    // output that takes nothing is not waited on for long.
    drop(out);
    if timeout(Duration::from_millis(500), &mut writer).await.is_err() {
        writer.abort();
    }
    stop
}

async fn relay<R, L>(
    frames: &mut Frames<R>,
    out: &mpsc::Sender<Frame>,
    answers: &mpsc::Sender<Frame>,
    listener: &mut L,
    service: Arc<dyn Service>,
    config: Config,
    running: &mut JoinSet<Option<u64>>,
) -> Stop
where
    R: AsyncRead + Unpin,
    L: Listener,
{
    // The requests being answered. Ends with this function: an answer nobody will read is not
    // waited for (a write already started on its thread still finishes whole).
    let mut requests = JoinSet::new();
    // The replies still to write to each open hook connection. Dropping a sender closes it.
    let mut conns: HashMap<u64, mpsc::Sender<Vec<u8>>> = HashMap::new();
    // Ends with this function: no hook connection outlives the stream to the app.
    let mut hooks = JoinSet::new();
    let mut next_conn = 1u64;
    let mut listening = true;
    // The processes started for the app, by the channel the app numbered each with. Their tasks
    // are the caller's (`running`): it ends them, and so each one's whole group, when this
    // returns.
    let mut procs: HashMap<u64, procs::Handle> = HashMap::new();
    // The connections to the relay socket, by the number given here.
    let mut relays: HashMap<u64, mpsc::Sender<Vec<u8>>> = HashMap::new();
    let mut relaying = JoinSet::new();
    let mut next_relay = 1u64;
    let mut heard = Instant::now();
    loop {
        tokio::select! {
            read = frames.next() => {
                let frame = match read {
                    Read::End => return Stop::InputClosed,
                    Read::Noise(_) | Read::TooLong => continue,
                    Read::Frame(frame) => frame,
                };
                heard = Instant::now();
                match frame {
                    // Never waited on: a full queue means the app is not reading, and the hooks
                    // behind it give up on their own.
                    Frame::Ping { n } => {
                        let _ = out.try_send(Frame::Pong { n });
                    }
                    Frame::HookReply { conn, data } => {
                        if conns.get(&conn).is_some_and(|replies| replies.try_send(data).is_err()) {
                            conns.remove(&conn);
                        }
                    }
                    Frame::HookClose { conn } => {
                        conns.remove(&conn);
                    }
                    Frame::Req { id, .. } if requests.len() >= bridge::MAX_REQUESTS => {
                        let _ = answers.try_send(refusal(id, bridge::ERR_BUSY));
                    }
                    Frame::Req { id, op, v, args } => {
                        requests.spawn(answer(service.clone(), answers.clone(), id, op, v, args));
                    }
                    // A number already in use is the app's mistake: the one running keeps it.
                    Frame::ProcStart(start) if procs.contains_key(&start.ch) => {}
                    Frame::ProcStart(start) => {
                        let ch = start.ch;
                        let refusal = if !start.is_valid() {
                            Some(bridge::EXIT_ARGS)
                        } else if procs.len() >= config.max_processes {
                            Some(bridge::EXIT_LIMIT)
                        } else {
                            None
                        };
                        match refusal {
                            // Queued behind what waits, never dropped: the app waits for it.
                            Some(code) => {
                                let answers = answers.clone();
                                running.spawn(async move {
                                    let _ = answers.send(procs::refused(ch, code)).await;
                                    None
                                });
                            }
                            None => {
                                let (handle, task) =
                                    procs::start(start, service.clone(), answers.clone(), config.stop_grace);
                                procs.insert(ch, handle);
                                running.spawn(async move { Some(task.await) });
                            }
                        }
                    }
                    Frame::ProcIn { ch, data } => {
                        if let Some(proc) = procs.get(&ch) {
                            proc.input(data);
                        }
                    }
                    Frame::ProcEof { ch } => {
                        if let Some(proc) = procs.get(&ch) {
                            proc.eof();
                        }
                    }
                    Frame::ProcAck { ch, n } => {
                        if let Some(proc) = procs.get(&ch) {
                            proc.ack(n);
                        }
                    }
                    Frame::ProcStop { ch } => {
                        if let Some(proc) = procs.get(&ch) {
                            proc.stop();
                        }
                    }
                    Frame::RelayData { ch, data } => {
                        // One that the app floods loses its connection, as a hook's does.
                        if relays.get(&ch).is_some_and(|chunks| chunks.try_send(data).is_err()) {
                            relays.remove(&ch);
                        }
                    }
                    Frame::RelayClose { ch } => {
                        relays.remove(&ch);
                    }
                    _ => {}
                }
            }
            accepted = listener.accept(), if listening => {
                let hook = match accepted {
                    None => {
                        listening = false;
                        continue;
                    }
                    Some(Accepted::Hook(hook)) => hook,
                    Some(Accepted::Relay(conn, asking)) => {
                        if relays.len() < bridge::MAX_RELAYS {
                            let ch = next_relay;
                            next_relay += 1;
                            let (chunks, from_app) = mpsc::channel(64);
                            relays.insert(ch, chunks);
                            relaying.spawn(relay::carry(
                                ch,
                                conn,
                                from_app,
                                answers.clone(),
                                config.read_timeout,
                                asking,
                            ));
                        }
                        continue;
                    }
                };
                // Over the limit the connection is dropped: the hook gives up, the agent carries on.
                if conns.len() >= config.max_connections {
                    continue;
                }
                let conn = next_conn;
                next_conn += 1;
                let (replies, to_hook) = mpsc::channel(8);
                conns.insert(conn, replies);
                hooks.spawn(relay_hook(conn, hook, to_hook, out.clone(), config));
            }
            Some(ended) = hooks.join_next(), if !hooks.is_empty() => {
                if let Ok(conn) = ended {
                    conns.remove(&conn);
                }
            }
            Some(_) = requests.join_next(), if !requests.is_empty() => {}
            Some(ended) = running.join_next(), if !running.is_empty() => {
                if let Ok(Some(ch)) = ended {
                    procs.remove(&ch);
                }
            }
            Some(ended) = relaying.join_next(), if !relaying.is_empty() => {
                if let Ok(ch) = ended {
                    relays.remove(&ch);
                }
            }
            () = tokio::time::sleep_until(heard + config.silence) => return Stop::AppSilent,
            () = out.closed() => return Stop::OutputClosed,
        }
    }
}

fn refusal(id: u64, code: &str) -> Frame {
    Frame::Res {
        id,
        ok: None,
        err: Some(code.into()),
    }
}

/// One request: answered on a thread of its own kind (it reads files, it may wait for a shell),
/// then queued behind the hook frames.
async fn answer(
    service: Arc<dyn Service>,
    answers: mpsc::Sender<Frame>,
    id: u64,
    op: String,
    v: u32,
    args: serde_json::Value,
) {
    let answered = tokio::task::spawn_blocking(move || service.answer(&op, v, args)).await;
    let frame = match answered {
        Ok(Ok(ok)) => Frame::Res {
            id,
            ok: Some(ok),
            err: None,
        },
        Ok(Err(code)) => refusal(id, code),
        Err(_) => refusal(id, bridge::ERR_FAILED),
    };
    // An answer that fits no frame would be dropped by the writer, and the app would wait its
    // whole timeout for it: said instead.
    let frame = match bridge::encode(&frame) {
        Some(_) => frame,
        None => refusal(id, bridge::ERR_TOO_LARGE),
    };
    let _ = answers.send(frame).await;
}

/// One hook's connection: its line up, the app's replies down as they come, until either side is
/// done or its time is up. Returns its number.
async fn relay_hook<C>(
    conn: u64,
    mut hook: C,
    mut replies: mpsc::Receiver<Vec<u8>>,
    out: mpsc::Sender<Frame>,
    config: Config,
) -> u64
where
    C: AsyncRead + AsyncWrite + Unpin,
{
    if out.send(Frame::HookOpen { conn }).await.is_err() {
        return conn;
    }
    let ours = relay_hook_lines(conn, &mut hook, &mut replies, &out, config).await;
    // When the app closed it, it already knows.
    if ours {
        let _ = out.send(Frame::HookClose { conn }).await;
    }
    conn
}

/// Whether the connection ended on this side (the hook left, sent nothing, or ran out of time)
/// rather than by the app closing it.
async fn relay_hook_lines<C>(
    conn: u64,
    hook: &mut C,
    replies: &mut mpsc::Receiver<Vec<u8>>,
    out: &mpsc::Sender<Frame>,
    config: Config,
) -> bool
where
    C: AsyncRead + AsyncWrite + Unpin,
{
    let Ok(Some(data)) = timeout(config.read_timeout, vults_ipc::read_line(hook)).await else {
        return true;
    };
    if out.send(Frame::HookLine { conn, data }).await.is_err() {
        return true;
    }
    let (mut from_hook, mut to_hook) = tokio::io::split(hook);
    let life = tokio::time::sleep(config.connection_life);
    tokio::pin!(life);
    let mut unexpected = [0u8; 1];
    loop {
        tokio::select! {
            // In the order they came: a reply queued before the app's close is still written.
            biased;
            reply = replies.recv() => {
                let Some(mut line) = reply else { return false };
                line.push(b'\n');
                // Written and flushed at once: the acknowledgement must not wait for the decision.
                if to_hook.write_all(&line).await.is_err() || to_hook.flush().await.is_err() {
                    return true;
                }
            }
            // The hook sends one line, then only reads: the end, an error or more bytes end it.
            _ = from_hook.read(&mut unexpected) => return true,
            () = &mut life => return true,
        }
    }
}

/// The name and home folder of `uid` in the text of `/etc/passwd`.
pub fn user_of(passwd: &str, uid: u32) -> Option<(String, String)> {
    passwd.lines().find_map(|line| {
        let mut fields = line.split(':');
        let name = fields.next()?;
        let _password = fields.next()?;
        if fields.next()?.parse() != Ok(uid) {
            return None;
        }
        let _gid = fields.next()?;
        let _comment = fields.next()?;
        Some((name.to_string(), fields.next()?.to_string()))
    })
}

/// The login shell of `uid` in the text of `/etc/passwd`: its last field.
pub fn shell_of(passwd: &str, uid: u32) -> Option<String> {
    passwd.lines().find_map(|line| {
        let fields: Vec<&str> = line.split(':').collect();
        let shell = *fields.get(6)?;
        (fields[2].parse() == Ok(uid) && shell.starts_with('/')).then(|| shell.to_string())
    })
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod stream_tests;

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use tokio::io::DuplexStream;
    use tokio::task::JoinHandle;
    use vults_protocol::bridge::Welcome;

    const SOON: Duration = Duration::from_secs(5);

    /// Hooks arrive on a channel instead of a socket.
    impl Listener for mpsc::Receiver<DuplexStream> {
        type Conn = DuplexStream;

        async fn accept(&mut self) -> Option<Accepted<DuplexStream>> {
            self.recv().await.map(Accepted::Hook)
        }
    }

    /// The app's end of the two pipes that stand in for the standard streams.
    struct App {
        frames: Frames<DuplexStream>,
        to_bridge: DuplexStream,
    }

    impl App {
        async fn say(&mut self, bytes: &[u8]) {
            self.to_bridge.write_all(bytes).await.unwrap();
        }

        async fn send(&mut self, frame: Frame) {
            self.say(&bridge::encode(&frame).unwrap()).await;
        }

        async fn hear(&mut self) -> Frame {
            match timeout(SOON, self.frames.next()).await.expect("a frame in time") {
                Read::Frame(frame) => frame,
                other => panic!("not a frame: {other:?}"),
            }
        }

        /// Nothing more is written for a while.
        async fn hears_nothing(&mut self) {
            let quiet = timeout(Duration::from_millis(80), self.frames.next()).await;
            assert!(quiet.is_err(), "unexpected: {quiet:?}");
        }

        async fn welcome(&mut self) -> Hello {
            let Frame::Hello(hello) = self.hear().await else {
                panic!("a hello first")
            };
            self.send(Frame::Welcome(Welcome {
                magic: bridge::MAGIC.into(),
                speak: bridge::VERSION,
                app: "test".into(),
            }))
            .await;
            *hello
        }

        /// The open and the line of the next hook: its connection number and what it sent.
        async fn next_hook(&mut self) -> (u64, Vec<u8>) {
            let Frame::HookOpen { conn } = self.hear().await else {
                panic!("an open")
            };
            match self.hear().await {
                Frame::HookLine { conn: of, data } if of == conn => (conn, data),
                other => panic!("not the line of {conn}: {other:?}"),
            }
        }

        async fn reply(&mut self, conn: u64, line: &str) {
            self.send(Frame::HookReply {
                conn,
                data: line.as_bytes().to_vec(),
            })
            .await;
        }
    }

    /// Where a hook connects in a test.
    struct Socket(mpsc::Sender<DuplexStream>);

    impl Socket {
        /// A hook that connected and sent `line`.
        async fn hook(&self, line: &str) -> DuplexStream {
            let mut hook = self.connect().await;
            hook.write_all(line.as_bytes()).await.unwrap();
            hook.write_all(b"\n").await.unwrap();
            hook
        }

        async fn connect(&self) -> DuplexStream {
            let (hook, bridge_end) = tokio::io::duplex(64 * 1024);
            self.0.send(bridge_end).await.unwrap();
            hook
        }
    }

    fn hello() -> Hello {
        Hello {
            magic: bridge::MAGIC.into(),
            bridge: bridge::VERSION,
            min: bridge::MIN_VERSION,
            hook: vults_protocol::VERSION,
            ..Hello::default()
        }
    }

    fn start(config: Config) -> (App, Socket, JoinHandle<Stop>) {
        start_with(Arc::new(service::NoService), config)
    }

    fn start_with(service: Arc<dyn Service>, config: Config) -> (App, Socket, JoinHandle<Stop>) {
        let (to_bridge, from_app) = tokio::io::duplex(256 * 1024);
        let (to_app, from_bridge) = tokio::io::duplex(256 * 1024);
        let (socket, listener) = mpsc::channel(64);
        let running = tokio::spawn(run(from_app, to_app, listener, hello(), service, config));
        let app = App {
            frames: Frames::new(from_bridge),
            to_bridge,
        };
        (app, Socket(socket), running)
    }

    /// A line the hook should have been written, newline included.
    async fn line(hook: &mut DuplexStream) -> String {
        // Byte by byte: what follows the newline is the next line's.
        let read = async {
            let mut line = Vec::new();
            loop {
                match hook.read_u8().await.expect("a line, not the end") {
                    b'\n' => return line,
                    byte => line.push(byte),
                }
            }
        };
        String::from_utf8(timeout(SOON, read).await.expect("a line in time")).unwrap()
    }

    /// The hook's connection was closed, with nothing more written.
    async fn closed(hook: &mut DuplexStream) {
        let mut rest = Vec::new();
        timeout(SOON, hook.read_to_end(&mut rest))
            .await
            .expect("closed in time")
            .unwrap();
        assert!(rest.is_empty(), "{}", String::from_utf8_lossy(&rest));
    }

    #[tokio::test]
    async fn a_hooks_line_reaches_the_app_and_the_answer_returns_to_that_hook() {
        let (mut app, socket, _running) = start(Config::default());
        assert_eq!(app.welcome().await, hello());
        let mut hook = socket.hook(r#"{"kind":"event","id":"a"}"#).await;
        let (conn, sent) = app.next_hook().await;
        // Untouched.
        assert_eq!(sent, br#"{"kind":"event","id":"a"}"#);
        app.reply(conn, r#"{"kind":"decision","id":"a"}"#).await;
        assert_eq!(line(&mut hook).await, r#"{"kind":"decision","id":"a"}"#);
        // The app is done with it: the hook's connection closes, and the bridge adds no word.
        app.send(Frame::HookClose { conn }).await;
        closed(&mut hook).await;
        app.hears_nothing().await;
    }

    #[tokio::test]
    async fn the_acknowledgement_reaches_the_hook_before_any_decision_exists() {
        let (mut app, socket, _running) = start(Config::default());
        app.welcome().await;
        let mut hook = socket.hook("ask").await;
        let (conn, _) = app.next_hook().await;
        app.reply(conn, "waiting").await;
        // Read by the hook while the decision is not even written: nothing held it back.
        assert_eq!(line(&mut hook).await, "waiting");
        let mut more = [0u8; 1];
        assert!(
            timeout(Duration::from_millis(80), hook.read(&mut more))
                .await
                .is_err()
        );
        app.reply(conn, "decision").await;
        app.send(Frame::HookClose { conn }).await;
        // A reply sent right before the close is still written.
        assert_eq!(line(&mut hook).await, "decision");
        closed(&mut hook).await;
    }

    #[tokio::test]
    async fn many_hooks_interleave_and_each_gets_its_own_answer() {
        let (mut app, socket, _running) = start(Config::default());
        app.welcome().await;
        let mut hooks = Vec::new();
        for i in 0..20 {
            hooks.push(socket.hook(&format!("hook-{i}")).await);
        }
        // Opens and lines of different hooks arrive in any order.
        let mut conn_of = HashMap::new();
        let mut opened = std::collections::HashSet::new();
        while conn_of.len() < hooks.len() {
            match app.hear().await {
                Frame::HookOpen { conn } => assert!(opened.insert(conn), "a number used twice"),
                Frame::HookLine { conn, data } => {
                    assert!(opened.contains(&conn), "a line before its open");
                    conn_of.insert(String::from_utf8(data).unwrap(), conn);
                }
                other => panic!("unexpected: {other:?}"),
            }
        }
        // Answered in another order than they came, two lines each, mixed.
        for i in (0..hooks.len()).rev() {
            app.reply(conn_of[&format!("hook-{i}")], &format!("ack-{i}"))
                .await;
        }
        for i in 0..hooks.len() {
            app.reply(conn_of[&format!("hook-{i}")], &format!("answer-{i}"))
                .await;
        }
        for (i, hook) in hooks.iter_mut().enumerate() {
            assert_eq!(line(hook).await, format!("ack-{i}"));
            assert_eq!(line(hook).await, format!("answer-{i}"));
        }
    }

    #[tokio::test]
    async fn a_hook_the_app_never_answers_is_closed_and_holds_nobody() {
        let config = Config {
            connection_life: Duration::from_millis(300),
            ..Config::default()
        };
        let (mut app, socket, _running) = start(config);
        app.welcome().await;
        let mut ignored = socket.hook("ignored").await;
        let (ignored_conn, _) = app.next_hook().await;
        // Another hook is served while the first one waits.
        let mut served = socket.hook("served").await;
        let (conn, _) = app.next_hook().await;
        app.reply(conn, "answer").await;
        assert_eq!(line(&mut served).await, "answer");
        // The first one's time runs out: closed with no word, and the app is told.
        closed(&mut ignored).await;
        assert_eq!(app.hear().await, Frame::HookClose { conn: ignored_conn });
    }

    #[tokio::test]
    async fn a_hook_that_leaves_is_reported() {
        let (mut app, socket, _running) = start(Config::default());
        app.welcome().await;
        let hook = socket.hook("leaving").await;
        let (conn, _) = app.next_hook().await;
        drop(hook);
        assert_eq!(app.hear().await, Frame::HookClose { conn });
        // A reply for it now goes nowhere and breaks nothing.
        app.reply(conn, "late").await;
        app.send(Frame::Ping { n: 1 }).await;
        assert_eq!(app.hear().await, Frame::Pong { n: 1 });
    }

    #[tokio::test]
    async fn a_hook_that_sends_no_line_or_too_long_a_one_is_closed() {
        let config = Config {
            read_timeout: Duration::from_millis(100),
            ..Config::default()
        };
        let (mut app, socket, _running) = start(config);
        app.welcome().await;
        // Connected, and silent.
        let mut silent = socket.connect().await;
        let Frame::HookOpen { conn } = app.hear().await else {
            panic!("an open")
        };
        assert_eq!(app.hear().await, Frame::HookClose { conn });
        closed(&mut silent).await;
        // More than a hook's message, with no newline.
        let mut flood = socket.connect().await;
        let Frame::HookOpen { conn } = app.hear().await else {
            panic!("an open")
        };
        let piece = vec![b'x'; 32 * 1024];
        while flood.write_all(&piece).await.is_ok() {}
        assert_eq!(app.hear().await, Frame::HookClose { conn });
        // Bytes that are no text at all are a line like any other: the app judges it, not us.
        let mut odd = socket.connect().await;
        odd.write_all(b"\xff\x00\xfe\n").await.unwrap();
        let (_, sent) = app.next_hook().await;
        assert_eq!(sent, b"\xff\x00\xfe");
    }

    #[tokio::test]
    async fn garbage_and_oversized_lines_from_the_app_are_dropped() {
        let (mut app, socket, running) = start(Config::default());
        app.welcome().await;
        app.say(b"\n{not json\n\xff\xfe\x00\n").await;
        let piece = vec![b'x'; 64 * 1024];
        for _ in 0..(bridge::MAX_LINE / piece.len() + 2) {
            app.say(&piece).await;
        }
        app.say(b"\n").await;
        // Frames that fit nothing: a reply and a close for no connection, a type from the future,
        // frames only a bridge sends.
        app.reply(77, "nobody").await;
        app.send(Frame::HookClose { conn: 78 }).await;
        app.say(b"{\"t\":\"proc.spawn\",\"ch\":1}\n").await;
        app.send(Frame::HookOpen { conn: 5 }).await;
        app.send(Frame::Hello(Box::new(hello()))).await;
        // A request of a kind this version does not have is answered, by its number.
        app.send(Frame::Req {
            id: 9,
            op: "git".into(),
            v: 1,
            args: Default::default(),
        })
        .await;
        assert_eq!(
            app.hear().await,
            Frame::Res {
                id: 9,
                ok: None,
                err: Some("unsupported".into())
            }
        );
        // And the relay still works.
        let mut hook = socket.hook("after").await;
        let (conn, _) = app.next_hook().await;
        app.reply(conn, "fine").await;
        assert_eq!(line(&mut hook).await, "fine");
        assert!(!running.is_finished());
    }

    #[tokio::test]
    async fn connections_over_the_limit_are_dropped_at_once() {
        let config = Config {
            max_connections: 2,
            ..Config::default()
        };
        let (mut app, socket, _running) = start(config);
        app.welcome().await;
        let _first = socket.hook("one").await;
        let (first, _) = app.next_hook().await;
        let _second = socket.hook("two").await;
        app.next_hook().await;
        let mut third = socket.hook("three").await;
        closed(&mut third).await;
        app.hears_nothing().await;
        // A slot freed is a slot again.
        app.send(Frame::HookClose { conn: first }).await;
        app.send(Frame::Ping { n: 1 }).await;
        assert_eq!(app.hear().await, Frame::Pong { n: 1 });
        let _fourth = socket.hook("four").await;
        let (_, sent) = app.next_hook().await;
        assert_eq!(sent, b"four");
    }

    #[tokio::test]
    async fn it_stops_when_its_input_closes_and_lets_its_hooks_go() {
        let (mut app, socket, running) = start(Config::default());
        app.welcome().await;
        let mut hook = socket.hook("held").await;
        app.next_hook().await;
        // The app is gone: the pipe closes.
        drop(app.to_bridge);
        assert_eq!(timeout(SOON, running).await.unwrap().unwrap(), Stop::InputClosed);
        closed(&mut hook).await;
    }

    #[tokio::test]
    async fn it_stops_when_the_app_goes_silent_with_the_pipe_open() {
        let config = Config {
            silence: Duration::from_millis(150),
            ..Config::default()
        };
        let (mut app, _socket, running) = start(config);
        app.welcome().await;
        // Pings keep it up well past the silence it allows.
        for n in 0..8 {
            tokio::time::sleep(Duration::from_millis(50)).await;
            app.send(Frame::Ping { n }).await;
            assert_eq!(app.hear().await, Frame::Pong { n });
        }
        assert!(!running.is_finished());
        // The pipe stays open, and noise on it is not the app.
        app.say(b"noise\n").await;
        let stop = timeout(SOON, running).await.unwrap().unwrap();
        assert_eq!(stop, Stop::AppSilent);
    }

    #[tokio::test]
    async fn it_serves_nobody_before_the_welcome_and_stops_without_one() {
        let config = Config {
            welcome_wait: Duration::from_millis(200),
            ..Config::default()
        };
        let (mut app, socket, running) = start(config);
        assert!(matches!(app.hear().await, Frame::Hello(_)));
        // A hook connects before the app answered: not relayed.
        let _early = socket.hook("early").await;
        app.say(b"{\"t\":\"ping\",\"n\":1}\nnoise\n").await;
        app.hears_nothing().await;
        assert_eq!(timeout(SOON, running).await.unwrap().unwrap(), Stop::NotWelcomed);

        // A welcome in a protocol it does not speak.
        let (mut app, _socket, running) = start(Config::default());
        app.hear().await;
        app.send(Frame::Welcome(Welcome {
            magic: bridge::MAGIC.into(),
            speak: bridge::VERSION + 1,
            app: "later".into(),
        }))
        .await;
        assert_eq!(timeout(SOON, running).await.unwrap().unwrap(), Stop::Refused);

        // The app closed the stream instead of welcoming (no protocol in common).
        let (app, _socket, running) = start(Config::default());
        drop(app.to_bridge);
        assert_eq!(timeout(SOON, running).await.unwrap().unwrap(), Stop::InputClosed);
    }

    #[tokio::test]
    async fn it_stops_when_its_output_takes_no_more() {
        let (mut app, _socket, running) = start(Config::default());
        app.welcome().await;
        let App {
            frames,
            mut to_bridge,
        } = app;
        drop(frames);
        // The next thing it writes fails.
        let ping = bridge::encode(&Frame::Ping { n: 1 }).unwrap();
        to_bridge.write_all(&ping).await.unwrap();
        assert_eq!(timeout(SOON, running).await.unwrap().unwrap(), Stop::OutputClosed);
    }

    #[tokio::test]
    async fn a_hook_waiting_at_the_welcome_is_served_after_it() {
        let (mut app, socket, _running) = start(Config::default());
        let mut hook = socket.hook("early").await;
        app.welcome().await;
        let (conn, sent) = app.next_hook().await;
        assert_eq!(sent, b"early");
        app.reply(conn, "now").await;
        assert_eq!(line(&mut hook).await, "now");
    }

    /// Both real ends and the real installer between them: the app's handle asks each kind, the
    /// bridge answers for a home of its own, and the answers are the types the app's commands
    /// read. Then a bridge with no kind at all, as one from before them.
    #[tokio::test]
    async fn the_apps_handle_installs_and_removes_through_the_real_bridge() {
        use serde_json::json;
        use vults_agents::install::{Preview, Status};
        use vults_ipc::bridge::CallError;
        use vults_protocol::MachineId;
        use vults_protocol::bridge::ops::{self, Outcome};

        let root = std::env::temp_dir().join(format!("vults-wsl-ends-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let config = root.join(".claude").join("settings.json");
        std::fs::create_dir_all(config.parent().unwrap()).unwrap();
        let theirs = r#"{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"/opt/other/notify"}]}]}}"#;
        std::fs::write(&config, theirs).unwrap();
        let distro = service::Distro::new(root.clone(), root.join("vults-hook"), || None, |_| None);

        let (to_bridge, from_app) = tokio::io::duplex(64 * 1024);
        let (to_app, from_bridge) = tokio::io::duplex(64 * 1024);
        let (_socket, listener) = mpsc::channel::<DuplexStream>(8);
        let service: Arc<dyn Service> = Arc::new(distro);
        let _bridge = tokio::spawn(run(
            from_app,
            to_app,
            listener,
            hello(),
            service,
            Config::default(),
        ));
        let connected = vults_ipc::bridge::connect(from_bridge, to_bridge, SOON)
            .await
            .unwrap();
        let requests = connected.requests();
        let (incoming, _heard) = mpsc::channel(8);
        let _app = tokio::spawn(connected.serve(MachineId::wsl("Ubuntu").unwrap(), incoming));
        let wait = bridge::CALL_TIMEOUT;

        let answer = requests
            .call(ops::CONFIG_STATUS, json!({ "agent": "claude" }), wait)
            .await
            .unwrap();
        let status: Status = serde_json::from_value::<Outcome<Status>>(answer)
            .unwrap()
            .into_result()
            .unwrap();
        assert!(!status.installed);
        let change = json!({ "agent": "claude", "install": true });
        let answer = requests.call(ops::CONFIG_PREVIEW, change, wait).await.unwrap();
        let preview: Preview = serde_json::from_value::<Outcome<Preview>>(answer)
            .unwrap()
            .into_result()
            .unwrap();
        let apply = json!({ "agent": "claude", "install": true, "fingerprint": preview.fingerprint });
        let answer = requests.call(ops::CONFIG_APPLY, apply, wait).await.unwrap();
        let applied = serde_json::from_value::<Outcome<ops::Applied>>(answer)
            .unwrap()
            .into_result()
            .unwrap();
        assert!(applied.backup.is_some());
        assert!(
            std::fs::read_to_string(&config)
                .unwrap()
                .contains("/opt/other/notify")
        );
        // Remove: the file is what it was.
        let change = json!({ "agent": "claude", "install": false });
        let answer = requests.call(ops::CONFIG_PREVIEW, change, wait).await.unwrap();
        let preview: Preview = serde_json::from_value::<Outcome<Preview>>(answer)
            .unwrap()
            .into_result()
            .unwrap();
        let apply = json!({ "agent": "claude", "install": false, "fingerprint": preview.fingerprint });
        requests.call(ops::CONFIG_APPLY, apply, wait).await.unwrap();
        let before: serde_json::Value = serde_json::from_str(theirs).unwrap();
        let after: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(&config).unwrap()).unwrap();
        assert_eq!(after, before);
        let found = requests
            .call(ops::WHICH, json!({ "names": ["claude"] }), wait)
            .await
            .unwrap();
        let found: ops::Found = serde_json::from_value(found).unwrap();
        assert!(!found.login && found.paths.is_empty());
        let _ = std::fs::remove_dir_all(&root);

        // A bridge that has no request kind: the app hears that it must be updated.
        let (to_bridge, from_app) = tokio::io::duplex(64 * 1024);
        let (to_app, from_bridge) = tokio::io::duplex(64 * 1024);
        let (_socket, listener) = mpsc::channel::<DuplexStream>(8);
        let none = Arc::new(service::NoService);
        let _bridge = tokio::spawn(run(from_app, to_app, listener, hello(), none, Config::default()));
        let connected = vults_ipc::bridge::connect(from_bridge, to_bridge, SOON)
            .await
            .unwrap();
        let requests = connected.requests();
        let (incoming, _heard) = mpsc::channel(8);
        let _app = tokio::spawn(connected.serve(MachineId::wsl("Ubuntu").unwrap(), incoming));
        assert_eq!(
            requests
                .call(ops::CONFIG_STATUS, json!({ "agent": "claude" }), wait)
                .await,
            Err(CallError::Outdated)
        );
    }

    /// The app's handle and a real bridge over the stream, for a path's translation: the kind
    /// that needs no folder of this computer, so it runs on every system.
    #[tokio::test]
    async fn the_apps_handle_translates_paths_through_the_real_bridge() {
        use serde_json::json;
        use vults_protocol::MachineId;
        use vults_protocol::bridge::ops;

        let home = std::path::PathBuf::from("/home/ana");
        let distro = service::Distro::new(home.clone(), home.join("vults-hook"), || None, |_| None)
            .with_mounts(|| "C:\\134 /mnt/c 9p rw,aname=drvfs 0 0\n".to_string())
            .with_wslpath(|args| match args {
                ["-w", "/"] => Some("\\\\wsl.localhost\\Ubuntu\\".into()),
                ["-w", "/mnt/c"] => Some("C:\\".into()),
                _ => None,
            });
        let (to_bridge, from_app) = tokio::io::duplex(64 * 1024);
        let (to_app, from_bridge) = tokio::io::duplex(64 * 1024);
        let (_socket, listener) = mpsc::channel::<DuplexStream>(8);
        let service: Arc<dyn Service> = Arc::new(distro);
        let _bridge = tokio::spawn(run(
            from_app,
            to_app,
            listener,
            hello(),
            service,
            Config::default(),
        ));
        let connected = vults_ipc::bridge::connect(from_bridge, to_bridge, SOON)
            .await
            .unwrap();
        let requests = connected.requests();
        let (incoming, _heard) = mpsc::channel(8);
        let _app = tokio::spawn(connected.serve(MachineId::wsl("Ubuntu").unwrap(), incoming));
        let ask = |to: &'static str, paths: serde_json::Value| {
            let requests = requests.clone();
            async move {
                let args = json!({ "to": to, "paths": paths });
                let answer = requests
                    .call(ops::PATH_TRANSLATE, args, bridge::CALL_TIMEOUT)
                    .await
                    .unwrap();
                serde_json::from_value::<ops::Translated>(answer).unwrap().paths
            }
        };
        assert_eq!(
            ask("windows", json!(["/mnt/c/proj/src", "/home/ana/proj"])).await,
            [
                Some("C:\\proj\\src".to_string()),
                Some("\\\\wsl.localhost\\Ubuntu\\home\\ana\\proj".to_string())
            ]
        );
        assert_eq!(
            ask("distro", json!(["C:\\proj", "E:\\none"])).await,
            [Some("/mnt/c/proj".to_string()), None]
        );
        // A folder that is no path of the distro is a malformed request, said as its code.
        assert_eq!(
            requests
                .call(ops::REPO_DIFF, json!({ "cwd": "C:\\proj" }), bridge::CALL_TIMEOUT)
                .await,
            Err(vults_ipc::bridge::CallError::Failed(bridge::ERR_ARGS.into()))
        );
    }

    /// Git through both real ends, in a repository of its own: what is uncommitted, a commit of
    /// exactly that, and a diff too large for a frame, which arrives cut instead of failing.
    /// Unix only: a request names a folder by its path in the distro.
    #[cfg(unix)]
    #[tokio::test]
    async fn the_apps_handle_reads_and_commits_a_repository_through_the_real_bridge() {
        use serde_json::json;
        use vults_protocol::MachineId;
        use vults_protocol::bridge::ops::{self, Outcome};
        use vults_workspace::wire;

        let root = std::env::temp_dir().join(format!("vults-wsl-ends-repo-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let repo = root.join("proj");
        std::fs::create_dir_all(&repo).unwrap();
        let git = |args: &[&str]| {
            let out = std::process::Command::new("git")
                .arg("-C")
                .arg(&repo)
                .args(args)
                .output()
                .unwrap();
            assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
        };
        git(&["init", "-q", "-b", "main"]);
        git(&["config", "user.name", "t"]);
        git(&["config", "user.email", "t@t"]);
        git(&["config", "commit.gpgsign", "false"]);
        std::fs::write(repo.join("a.txt"), "one\n").unwrap();
        git(&["add", "."]);
        git(&["commit", "-qm", "init"]);

        let distro = service::Distro::new(root.join("home"), root.join("vults-hook"), || None, |_| None);
        let (to_bridge, from_app) = tokio::io::duplex(64 * 1024);
        let (to_app, from_bridge) = tokio::io::duplex(64 * 1024);
        let (_socket, listener) = mpsc::channel::<DuplexStream>(8);
        let service: Arc<dyn Service> = Arc::new(distro);
        let _bridge = tokio::spawn(run(
            from_app,
            to_app,
            listener,
            hello(),
            service,
            Config::default(),
        ));
        let connected = vults_ipc::bridge::connect(from_bridge, to_bridge, SOON)
            .await
            .unwrap();
        let requests = connected.requests();
        let (incoming, _heard) = mpsc::channel(8);
        let _app = tokio::spawn(connected.serve(MachineId::wsl("Ubuntu").unwrap(), incoming));
        let wait = Duration::from_secs(60);
        let cwd = json!({ "cwd": repo.display().to_string() });

        std::fs::write(repo.join("a.txt"), "one\ntwo\n").unwrap();
        let answer = requests.call(ops::REPO_DIFF, cwd.clone(), wait).await.unwrap();
        let shown: wire::Shown = serde_json::from_value::<Option<wire::Shown>>(answer)
            .unwrap()
            .unwrap();
        assert_eq!(shown.diff.files.len(), 1);
        assert!(!shown.diff.cut);
        let commit = json!({ "cwd": repo.display().to_string(), "message": "two", "mark": shown.mark });
        let answer = requests.call(ops::REPO_COMMIT, commit, wait).await.unwrap();
        let made = serde_json::from_value::<Outcome<ops::Committed>>(answer)
            .unwrap()
            .into_result()
            .unwrap();
        assert!(!made.id.is_empty());

        // Twelve new files of 200 KiB each: far past one frame. The answer still comes, with the
        // files that fit and the mark of exactly those; committing it is refused as cut.
        let line = format!("{}\n", "x".repeat(99));
        for n in 0..12 {
            std::fs::write(repo.join(format!("big-{n:02}.txt")), line.repeat(2000)).unwrap();
        }
        let answer = requests.call(ops::REPO_DIFF, cwd, wait).await.unwrap();
        let shown: wire::Shown = serde_json::from_value::<Option<wire::Shown>>(answer)
            .unwrap()
            .unwrap();
        assert!(shown.diff.cut, "a diff past the frame says it stops short");
        assert!(
            (1..12).contains(&shown.diff.files.len()),
            "{}",
            shown.diff.files.len()
        );
        let commit = json!({ "cwd": repo.display().to_string(), "message": "big", "mark": shown.mark });
        let answer = requests.call(ops::REPO_COMMIT, commit, wait).await.unwrap();
        let refused = serde_json::from_value::<Outcome<ops::Committed>>(answer)
            .unwrap()
            .into_result()
            .unwrap_err();
        assert_eq!(
            refused, "cut",
            "what the user did not see whole is never committed"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Both real ends, joined by two pipes where `wsl.exe` will stand: a hook's request crosses
    /// the bridge, the app's endpoint and its connection handler, and the answers cross back.
    #[tokio::test]
    async fn a_request_crosses_both_ends_acknowledged_then_decided() {
        use vults_ipc::Incoming;
        use vults_protocol::{Decision, MachineId};

        let (to_bridge, from_app) = tokio::io::duplex(64 * 1024);
        let (mut to_app, from_bridge) = tokio::io::duplex(64 * 1024);
        let (socket, listener) = mpsc::channel(8);
        let socket = Socket(socket);
        // Something printed before the bridge speaks, as a shell might.
        to_app.write_all(b"motd: hello\r\n").await.unwrap();
        let none = Arc::new(service::NoService);
        let bridge = tokio::spawn(run(from_app, to_app, listener, hello(), none, Config::default()));
        let connected = vults_ipc::bridge::connect(from_bridge, to_bridge, SOON)
            .await
            .unwrap();
        assert_eq!(connected.hello(), &hello());
        let (incoming, mut heard) = mpsc::channel(8);
        let distro = MachineId::wsl("Ubuntu").unwrap();
        let app = tokio::spawn(connected.serve(distro.clone(), incoming));

        let request = format!(
            r#"{{"kind":"event","v":{},"id":"r1","agent":"codex","event":"PermissionRequest","wants_reply":true,"payload":{{}}}}"#,
            vults_protocol::VERSION
        );
        let mut hook = socket.hook(&request).await;
        let Some(Incoming::Request {
            machine,
            event,
            reply,
            ..
        }) = timeout(SOON, heard.recv()).await.unwrap()
        else {
            panic!("a request")
        };
        assert_eq!(machine, distro);
        assert_eq!(event.id, "r1");
        // The card is up: the hook hears it at once, with no decision made.
        assert!(reply.ack());
        assert!(line(&mut hook).await.contains(r#""kind":"waiting""#));
        let mut more = [0u8; 1];
        assert!(
            timeout(Duration::from_millis(80), hook.read(&mut more))
                .await
                .is_err()
        );
        // The click.
        reply.decide(Decision::Deny);
        let decision = line(&mut hook).await;
        assert!(decision.contains(r#""kind":"decision""#), "{decision}");
        assert!(decision.contains(r#""decision":"deny""#), "{decision}");
        closed(&mut hook).await;

        // A hook that leaves while its card waits takes the card with it.
        let hook = socket.hook(&request.replace("r1", "r2")).await;
        let Some(Incoming::Request { reply, .. }) = timeout(SOON, heard.recv()).await.unwrap() else {
            panic!("a request")
        };
        drop(hook);
        timeout(SOON, reply.closed()).await.expect("the handle closes");

        // The app quits: its end returns, the stream closes, the bridge stops.
        drop(heard);
        assert_eq!(
            timeout(SOON, app).await.unwrap().unwrap(),
            vults_ipc::bridge::End::AppClosing
        );
        assert_eq!(timeout(SOON, bridge).await.unwrap().unwrap(), Stop::InputClosed);
    }

    #[test]
    fn the_user_is_read_from_the_password_file() {
        let passwd = "root:x:0:0:root:/root:/bin/bash\n\
                      daemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin\n\
                      broken line\n\
                      ana:x:1000:1000:Ana,,,:/home/ana:/bin/zsh\n";
        assert_eq!(user_of(passwd, 1000), Some(("ana".into(), "/home/ana".into())));
        assert_eq!(user_of(passwd, 0), Some(("root".into(), "/root".into())));
        assert_eq!(user_of(passwd, 1001), None);
        assert_eq!(user_of("", 0), None);
        assert_eq!(shell_of(passwd, 1000).as_deref(), Some("/bin/zsh"));
        assert_eq!(shell_of(passwd, 1).as_deref(), Some("/usr/sbin/nologin"));
        assert_eq!(shell_of(passwd, 1001), None);
        assert_eq!(shell_of("ana:x:1000:1000::/home/ana:\n", 1000), None);
    }

    /// Answers what a test tells it to, as slowly as it is told.
    struct Scripted {
        wait: Duration,
        calls: std::sync::Mutex<Vec<(String, u32)>>,
    }

    impl Scripted {
        fn taking(wait: Duration) -> Arc<Self> {
            Arc::new(Self {
                wait,
                calls: std::sync::Mutex::new(Vec::new()),
            })
        }
    }

    impl Service for Scripted {
        fn answer(
            &self,
            op: &str,
            v: u32,
            args: serde_json::Value,
        ) -> Result<serde_json::Value, &'static str> {
            self.calls.lock().unwrap().push((op.to_string(), v));
            std::thread::sleep(self.wait);
            match op {
                "echo" => Ok(args),
                "huge" => Ok(serde_json::Value::String("x".repeat(bridge::MAX_LINE))),
                "panic" => panic!("a request that breaks its worker"),
                _ => Err(bridge::ERR_UNSUPPORTED),
            }
        }
    }

    fn req(id: u64, op: &str, args: serde_json::Value) -> Frame {
        Frame::Req {
            id,
            op: op.into(),
            v: 1,
            args,
        }
    }

    #[tokio::test]
    async fn a_request_is_answered_by_its_number_whatever_becomes_of_it() {
        let service = Scripted::taking(Duration::ZERO);
        let (mut app, _socket, running) = start_with(service.clone(), Config::default());
        app.welcome().await;
        app.send(req(1, "echo", serde_json::json!({ "agent": "claude" })))
            .await;
        assert_eq!(
            app.hear().await,
            Frame::Res {
                id: 1,
                ok: Some(serde_json::json!({ "agent": "claude" })),
                err: None
            }
        );
        // A kind it does not have, an answer too large for a frame, a worker that broke: each
        // is said by a code, and the bridge goes on.
        for (id, op, code) in [
            (2, "git", bridge::ERR_UNSUPPORTED),
            (3, "huge", bridge::ERR_TOO_LARGE),
            (4, "panic", bridge::ERR_FAILED),
        ] {
            app.send(req(id, op, serde_json::Value::Null)).await;
            assert_eq!(app.hear().await, refusal(id, code), "{op}");
        }
        assert_eq!(service.calls.lock().unwrap().len(), 4);
        assert!(!running.is_finished());
    }

    #[tokio::test]
    async fn a_slow_request_holds_no_hook_and_no_heartbeat() {
        let service = Scripted::taking(Duration::from_millis(600));
        let (mut app, socket, _running) = start_with(service, Config::default());
        app.welcome().await;
        app.send(req(1, "echo", serde_json::json!("slow"))).await;
        let asked = Instant::now();
        // While it is being answered: a hook's whole round trip, and a ping.
        let mut hook = socket.hook("ask").await;
        let (conn, _) = app.next_hook().await;
        app.reply(conn, "waiting").await;
        assert_eq!(line(&mut hook).await, "waiting");
        app.send(Frame::Ping { n: 3 }).await;
        assert_eq!(app.hear().await, Frame::Pong { n: 3 });
        assert!(
            asked.elapsed() < Duration::from_millis(400),
            "the hook waited for the request: {:?}",
            asked.elapsed()
        );
        // Then the answer, behind them.
        assert_eq!(
            app.hear().await,
            Frame::Res {
                id: 1,
                ok: Some(serde_json::json!("slow")),
                err: None
            }
        );
        assert!(asked.elapsed() >= Duration::from_millis(600));
    }

    #[tokio::test]
    async fn more_requests_than_the_limit_are_told_busy_at_once() {
        let service = Scripted::taking(Duration::from_millis(400));
        let (mut app, _socket, _running) = start_with(service, Config::default());
        app.welcome().await;
        let over = bridge::MAX_REQUESTS as u64 + 1;
        for id in 1..=over {
            app.send(req(id, "echo", serde_json::json!(id))).await;
        }
        // The one over the limit is refused while the others are still being answered.
        assert_eq!(app.hear().await, refusal(over, bridge::ERR_BUSY));
        let mut answered = Vec::new();
        for _ in 1..over {
            match app.hear().await {
                Frame::Res { id, ok: Some(_), .. } => answered.push(id),
                other => panic!("unexpected: {other:?}"),
            }
        }
        answered.sort_unstable();
        assert_eq!(answered, (1..over).collect::<Vec<_>>());
    }

    #[tokio::test]
    async fn the_installers_kinds_answer_through_the_stream_for_this_home() {
        use vults_protocol::bridge::ops;
        let root = std::env::temp_dir().join(format!("vults-wsl-run-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let config = root.join(".claude").join("settings.json");
        let tools = root.join("tools");
        std::fs::create_dir_all(config.parent().unwrap()).unwrap();
        std::fs::create_dir_all(&tools).unwrap();
        std::fs::write(&config, r#"{"model":"opus"}"#).unwrap();
        std::fs::write(tools.join("claude"), b"#!/bin/sh\n").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(tools.join("claude"), std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        let path = tools.clone().into_os_string();
        let distro = service::Distro::new(
            root.clone(),
            root.join("vults-hook"),
            move || Some(HashMap::from([("PATH".to_string(), path.clone())])),
            |_| None,
        );
        let (mut app, _socket, _running) = start_with(Arc::new(distro), Config::default());
        app.welcome().await;
        let mut id = 0;
        let mut ask = async |app: &mut App, op: ops::Op, args: serde_json::Value| {
            id += 1;
            app.send(Frame::Req {
                id,
                op: op.name.into(),
                v: op.v,
                args,
            })
            .await;
            match app.hear().await {
                Frame::Res {
                    id: of,
                    ok: Some(ok),
                    err: None,
                } if of == id => ok,
                other => panic!("no answer to {}: {other:?}", op.name),
            }
        };
        let agent = serde_json::json!({ "agent": "claude" });
        let status = ask(&mut app, ops::CONFIG_STATUS, agent).await;
        assert_eq!(status["done"]["installed"], false);
        let change = serde_json::json!({ "agent": "claude", "install": true });
        let preview = ask(&mut app, ops::CONFIG_PREVIEW, change).await;
        let fingerprint = preview["done"]["fingerprint"].as_str().unwrap().to_string();
        assert!(
            preview["done"]["diff"]
                .as_str()
                .unwrap()
                .contains("--agent claude")
        );
        let apply = serde_json::json!({ "agent": "claude", "install": true, "fingerprint": fingerprint });
        let applied = ask(&mut app, ops::CONFIG_APPLY, apply.clone()).await;
        assert!(
            applied["done"]["backup"]
                .as_str()
                .unwrap()
                .contains("settings.json.bak-")
        );
        // The same fingerprint again: the file is no longer the one it was computed from.
        let again = ask(&mut app, ops::CONFIG_APPLY, apply).await;
        assert!(again["refused"].is_string(), "{again}");
        let found = ask(
            &mut app,
            ops::WHICH,
            serde_json::json!({ "names": ["claude", "agy"] }),
        )
        .await;
        assert_eq!(found["login"], true);
        assert!(found["paths"]["claude"].is_string() && found["paths"].get("agy").is_none());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn only_the_ordinary_end_exits_with_zero() {
        let stops = [
            Stop::InputClosed,
            Stop::AppSilent,
            Stop::NotWelcomed,
            Stop::Refused,
            Stop::OutputClosed,
        ];
        let codes: std::collections::HashSet<i32> = stops.iter().map(|stop| stop.code()).collect();
        assert_eq!(codes.len(), stops.len());
        assert_eq!(Stop::InputClosed.code(), 0);
    }
}
