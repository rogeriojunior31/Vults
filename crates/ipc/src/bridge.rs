//! App end of a bridge's stream (docs/dev/wsl.md): the hooks of a WSL distro, relayed by the
//! bridge the app started there, enter the same connection handler as a local hook's.
//!
//! The stream is whatever the caller holds: the standard output and input of the `wsl.exe` it
//! spawned, or a pipe in a test. The machine is the caller's too: the one whose process that is,
//! never a name read from the stream.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use serde_json::Value;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::sync::{Semaphore, mpsc, oneshot};
use tokio::time::{Instant, MissedTickBehavior, timeout};
use vults_protocol::bridge::ops::Op;
use vults_protocol::bridge::{self, Agreement, Behind, Frame, Hello, Line, Lines, Welcome};
use vults_protocol::{self as protocol, MachineId, limits};

use crate::Incoming;

mod streams;

pub use streams::{Child, Exit, Processes, Relayed, Start, StartError};

/// How much of what came before the hello is kept, to say why a start failed.
const SAID_MAX: usize = 2048;

/// What [`Frames::next`] read.
#[derive(Debug, PartialEq)]
pub enum Read {
    Frame(Frame),
    /// A line that is no frame: dropped by the caller.
    Noise(Vec<u8>),
    /// A line over the limit, dropped whole.
    TooLong,
    /// The stream ended.
    End,
}

/// Reads a stream as frames, a line at a time, holding at most one line.
#[derive(Debug)]
pub struct Frames<R> {
    from: R,
    lines: Lines,
    chunk: Box<[u8]>,
}

impl<R: AsyncRead + Unpin> Frames<R> {
    pub fn new(from: R) -> Self {
        Self {
            from,
            lines: Lines::new(bridge::MAX_LINE),
            chunk: vec![0; 16 * 1024].into_boxed_slice(),
        }
    }

    /// The next line. Safe to drop mid-wait (in a `select!`): what was read stays in the buffer.
    pub async fn next(&mut self) -> Read {
        loop {
            match self.lines.next() {
                Some(Line::Text(line)) => {
                    return match bridge::decode(&line) {
                        Some(frame) => Read::Frame(frame),
                        None => Read::Noise(line),
                    };
                }
                Some(Line::TooLong) => return Read::TooLong,
                None => {}
            }
            match self.from.read(&mut self.chunk).await {
                Ok(0) | Err(_) => return Read::End,
                Ok(n) => self.lines.push(&self.chunk[..n]),
            }
        }
    }
}

/// Writes every frame it is handed, each flushed at once (a card's acknowledgement must not sit
/// in a buffer), until the stream fails or every sender of `first` is gone. One writer per
/// stream, so two frames never mix.
///
/// Two queues: `first` holds the hook relay and the heartbeat, `rest` the requests and their
/// answers. Whenever both hold a frame, `first`'s is written: however many answers wait, a
/// card's acknowledgement is at most one frame behind. When `first` closes, what `rest` already
/// holds is written and the writer ends.
pub async fn write_frames<W: AsyncWrite + Unpin>(
    mut to: W,
    mut first: mpsc::Receiver<Frame>,
    mut rest: mpsc::Receiver<Frame>,
) {
    let mut rest_open = true;
    loop {
        let frame = tokio::select! {
            biased;
            frame = first.recv() => match frame {
                Some(frame) => frame,
                None => break,
            },
            frame = rest.recv(), if rest_open => match frame {
                Some(frame) => frame,
                None => {
                    rest_open = false;
                    continue;
                }
            },
        };
        if !write_frame(&mut to, &frame).await {
            return;
        }
    }
    while let Ok(frame) = rest.try_recv() {
        if !write_frame(&mut to, &frame).await {
            return;
        }
    }
}

/// Whether the stream still takes what is written.
async fn write_frame<W: AsyncWrite + Unpin>(to: &mut W, frame: &Frame) -> bool {
    // A frame over the limit is dropped: its hook hears nothing and the agent carries on.
    let Some(line) = bridge::encode(frame) else {
        return true;
    };
    to.write_all(&line).await.is_ok() && to.flush().await.is_ok()
}

/// Why no bridge said hello.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NoHello {
    /// The stream ended first: the process exited (`wsl.exe` could not start the distro or find
    /// the bridge).
    Ended,
    TimedOut,
    /// More than [`bridge::MAX_PREAMBLE`] came first: this is not a bridge.
    Noise,
}

#[derive(Debug, PartialEq)]
pub enum ConnectError {
    /// `said` is the start of what came instead, for the log and the reason shown.
    NoHello { why: NoHello, said: String },
    /// A bridge with no protocol in common: nothing was sent to it. Dropping the stream stops it.
    Incompatible { hello: Box<Hello>, behind: Behind },
    /// The welcome could not be written.
    Write,
}

/// A bridge that said hello and was welcomed.
#[derive(Debug)]
pub struct Bridge<R, W> {
    frames: Frames<R>,
    to: W,
    hello: Hello,
    agreement: Agreement,
    requests: Requests,
    calls: mpsc::Receiver<Call>,
    processes: Processes,
    ctl: mpsc::Receiver<streams::Ctl>,
    /// The queue of everything that is not a hook frame: requests, and the streams' frames.
    rest: mpsc::Receiver<Frame>,
    /// Who takes the connections relayed from the distro, once somebody asked for them.
    relayed: Option<mpsc::Sender<Relayed>>,
}

/// One request on its way to [`Bridge::serve`], which numbers it and sends it.
#[derive(Debug)]
struct Call {
    op: Op,
    args: Value,
    answer: oneshot::Sender<Result<Value, String>>,
}

/// Asks a bridge for something in its distro ([`ops`]), from anywhere in the app, while
/// [`Bridge::serve`] runs. Cheap to clone. It outlives the stream: once the bridge is gone every
/// call answers [`CallError::Gone`].
#[derive(Clone, Debug)]
pub struct Requests {
    calls: mpsc::Sender<Call>,
    /// The bridge answers [`bridge::MAX_REQUESTS`] at once: the app sends no more than that.
    slots: Arc<Semaphore>,
    /// The two sides speak the same protocol. Otherwise only the hook relay runs.
    full: bool,
}

/// Why a request got no answer. The stream itself is untouched: only that request failed.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum CallError {
    /// The bridge's stream ended before the answer: the bridge or its distro stopped.
    Gone,
    /// The bridge is of another protocol, or does not have this kind in this version: it must
    /// be updated before the app can ask it this.
    Outdated,
    /// No answer in the time given. A late one is dropped.
    TimedOut,
    /// The bridge is answering as many requests as it takes at once.
    Busy,
    /// Any other code the bridge answered ([`bridge::ERR_ARGS`] and its neighbours).
    Failed(String),
}

impl Requests {
    /// Sends the request and waits up to `wait` for its answer: the kind's `ok`. Never blocks
    /// the hook relay: the request waits in a queue of its own, behind every hook frame.
    pub async fn call(&self, op: Op, args: Value, wait: Duration) -> Result<Value, CallError> {
        if !self.full {
            return Err(CallError::Outdated);
        }
        // A request that fits no frame would be dropped by the writer and waited on in vain.
        let probe = Frame::Req {
            id: u64::MAX,
            op: op.name.into(),
            v: op.v,
            args,
        };
        if bridge::encode(&probe).is_none() {
            return Err(CallError::Failed(bridge::ERR_TOO_LARGE.into()));
        }
        let Frame::Req { args, .. } = probe else {
            return Err(CallError::Failed(bridge::ERR_FAILED.into()));
        };
        let asked = async {
            let _slot = self.slots.acquire().await.map_err(|_| CallError::Gone)?;
            let (answer, answered) = oneshot::channel();
            let call = Call { op, args, answer };
            self.calls.send(call).await.map_err(|_| CallError::Gone)?;
            match answered.await {
                Ok(Ok(ok)) => Ok(ok),
                Ok(Err(code)) if code == bridge::ERR_UNSUPPORTED => Err(CallError::Outdated),
                Ok(Err(code)) if code == bridge::ERR_BUSY => Err(CallError::Busy),
                Ok(Err(code)) => Err(CallError::Failed(code)),
                Err(_) => Err(CallError::Gone),
            }
        };
        timeout(wait, asked).await.unwrap_or(Err(CallError::TimedOut))
    }

    /// Whether both are the handle of the same stream.
    pub fn same(&self, other: &Self) -> bool {
        self.calls.same_channel(&other.calls)
    }
}

/// Why [`Bridge::serve`] returned. In every case the hooks still waiting were let go: their cards
/// end as they do when a local hook leaves.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum End {
    /// The stream ended: the bridge or its distro stopped.
    Closed,
    /// Nothing heard for [`bridge::silence`].
    Silent,
    /// The bridge no longer takes what the app writes.
    WriteFailed,
    /// The app stopped listening (it is quitting).
    AppClosing,
}

/// Waits up to `wait` for the bridge's hello, skipping whatever else the process prints first,
/// and welcomes it when the two sides have a protocol in common.
pub async fn connect<R, W>(
    from_bridge: R,
    mut to_bridge: W,
    wait: Duration,
) -> Result<Bridge<R, W>, ConnectError>
where
    R: AsyncRead + Unpin,
    W: AsyncWrite + Unpin,
{
    let mut frames = Frames::new(from_bridge);
    let mut said = Vec::new();
    let mut skipped = 0;
    let greeting = async {
        loop {
            match frames.next().await {
                Read::Frame(Frame::Hello(hello)) if hello.is_bridge() => return Ok(*hello),
                Read::End => return Err(NoHello::Ended),
                // A frame before the hello is no more a bridge's than a banner is.
                Read::Frame(_) => skipped += 1,
                Read::TooLong => skipped += bridge::MAX_LINE,
                Read::Noise(line) => {
                    skipped += line.len() + 1;
                    if said.len() < SAID_MAX {
                        said.extend_from_slice(&line);
                        said.push(b'\n');
                    }
                }
            }
            if skipped > bridge::MAX_PREAMBLE {
                return Err(NoHello::Noise);
            }
        }
    };
    let hello = match timeout(wait, greeting).await {
        Ok(Ok(hello)) => hello,
        Ok(Err(why)) => return Err(no_hello(why, &said)),
        Err(_) => return Err(no_hello(NoHello::TimedOut, &said)),
    };
    let agreement = bridge::negotiate(hello.bridge, hello.min);
    let speak = match agreement {
        Agreement::None { behind } => {
            return Err(ConnectError::Incompatible {
                hello: Box::new(hello),
                behind,
            });
        }
        Agreement::Full { speak } | Agreement::HookOnly { speak, .. } => speak,
    };
    let welcome = Frame::Welcome(Welcome {
        magic: bridge::MAGIC.into(),
        speak,
        app: env!("CARGO_PKG_VERSION").into(),
    });
    let line = bridge::encode(&welcome).ok_or(ConnectError::Write)?;
    let written = async {
        to_bridge.write_all(&line).await?;
        to_bridge.flush().await
    };
    match timeout(wait, written).await {
        Ok(Ok(())) => {
            let (calls_in, calls) = mpsc::channel(bridge::MAX_REQUESTS);
            let full = matches!(agreement, Agreement::Full { .. });
            // Requests never wait on this queue (a full one is a bridge that reads nothing), so
            // it has room for them beside a stream's frames, which do wait.
            let (rest_in, rest) = mpsc::channel(REST_QUEUE);
            let (ctl_in, ctl) = mpsc::channel(bridge::MAX_PROCESSES);
            Ok(Bridge {
                frames,
                to: to_bridge,
                hello,
                agreement,
                requests: Requests {
                    calls: calls_in,
                    slots: Arc::new(Semaphore::new(bridge::MAX_REQUESTS)),
                    full,
                },
                calls,
                processes: Processes {
                    ctl: ctl_in,
                    rest: rest_in,
                    next: Arc::new(std::sync::atomic::AtomicU64::new(1)),
                    full,
                },
                ctl,
                rest,
                relayed: None,
            })
        }
        _ => Err(ConnectError::Write),
    }
}

fn no_hello(why: NoHello, said: &[u8]) -> ConnectError {
    // `wsl.exe` writes its own errors in UTF-16: without the zero bytes they read as text.
    let text: Vec<u8> = said.iter().copied().filter(|b| *b != 0).take(SAID_MAX).collect();
    ConnectError::NoHello {
        why,
        said: String::from_utf8_lossy(&text).trim().to_string(),
    }
}

/// Frames that are not a hook's waiting to be written: the requests in flight, and as many again
/// of the streams' frames.
const REST_QUEUE: usize = bridge::MAX_REQUESTS * 8;

/// How often to ping and how long a silence ends the stream.
#[derive(Clone, Copy, Debug)]
struct Timing {
    heartbeat: Duration,
    silence: Duration,
}

impl<R, W> Bridge<R, W>
where
    R: AsyncRead + Unpin,
    W: AsyncWrite + Unpin + Send + 'static,
{
    /// What the bridge said about itself and its distro.
    pub fn hello(&self) -> &Hello {
        &self.hello
    }

    /// What runs with this bridge: everything, or the hook relay alone until it is replaced.
    pub fn agreement(&self) -> Agreement {
        self.agreement
    }

    /// The handle to ask this bridge with while it is served.
    pub fn requests(&self) -> Requests {
        self.requests.clone()
    }

    /// The handle to start processes in this bridge's distro with while it is served.
    pub fn processes(&self) -> Processes {
        self.processes.clone()
    }

    /// The connections processes of the distro open to the app through the bridge's relay
    /// socket, from now on. Until this is asked for, and for a second caller, each such
    /// connection is closed at once: none.
    pub fn relayed(&mut self) -> Option<mpsc::Receiver<Relayed>> {
        if self.relayed.is_some() {
            return None;
        }
        let (accepting, accepted) = mpsc::channel(bridge::MAX_RELAYS);
        self.relayed = Some(accepting);
        Some(accepted)
    }

    /// Relays the distro's hooks into `incoming` as `machine`'s until the stream ends, goes
    /// silent, or the app stops listening.
    pub async fn serve(self, machine: MachineId, incoming: mpsc::Sender<Incoming>) -> End {
        let timing = Timing {
            heartbeat: bridge::HEARTBEAT,
            silence: bridge::silence(),
        };
        self.serve_with(machine, incoming, timing).await
    }

    async fn serve_with(
        mut self,
        machine: MachineId,
        incoming: mpsc::Sender<Incoming>,
        timing: Timing,
    ) -> End {
        let (out, frames_out) = mpsc::channel(256);
        // The requests' and streams' own queue: the writer takes a hook frame before any of these.
        let asking = self.processes.rest.clone();
        let writer = tokio::spawn(write_frames(self.to, frames_out, self.rest));
        let mut streams = streams::Streams::new(asking.clone(), self.relayed.take());
        let mut ctl = self.ctl;
        // Kept, so the queue stays open while this serves even if the app holds no handle yet.
        let _processes = self.processes;
        // Who waits for the answer to each request sent. One nobody waits for any more (it
        // timed out) is forgotten at the next request.
        let mut waiting: HashMap<u64, oneshot::Sender<Result<Value, String>>> = HashMap::new();
        let mut requests = 0u64;
        // Kept, so the queue stays open while this serves even if the app holds no handle yet.
        let _requests = self.requests;
        let mut calls = self.calls;
        let slots = Arc::new(Semaphore::new(limits::MAX_CONNECTIONS));
        // The lines still to hand to each open connection's handler.
        let mut conns: HashMap<u64, mpsc::Sender<Vec<u8>>> = HashMap::new();
        let (finished, mut finishes) = mpsc::unbounded_channel();
        let mut ping = tokio::time::interval_at(Instant::now() + timing.heartbeat, timing.heartbeat);
        ping.set_missed_tick_behavior(MissedTickBehavior::Delay);
        let mut pings = 0u64;
        let mut heard = Instant::now();
        let end = loop {
            tokio::select! {
                read = self.frames.next() => {
                    let frame = match read {
                        Read::End => break End::Closed,
                        Read::Noise(_) | Read::TooLong => continue,
                        Read::Frame(frame) => frame,
                    };
                    heard = Instant::now();
                    let Some(frame) = streams.frame(frame) else { continue };
                    match frame {
                        Frame::HookOpen { conn } if conns.contains_key(&conn) => {}
                        Frame::HookOpen { conn } if conns.len() >= limits::MAX_CONNECTIONS => {
                            // Over the limit, as on the local endpoint: dropped, the hook gives up.
                            let _ = out.try_send(Frame::HookClose { conn });
                        }
                        Frame::HookOpen { conn } => {
                            // In memory, this stands where the hook's socket stands locally.
                            let (ours, theirs) = tokio::io::duplex(64 * 1024);
                            let (lines, to_handler) = mpsc::channel(2);
                            conns.insert(conn, lines);
                            crate::spawn_connection(theirs, machine.clone(), &incoming, &slots);
                            tokio::spawn(pump(conn, ours, to_handler, out.clone(), finished.clone()));
                        }
                        Frame::HookLine { conn, data } => {
                            // A hook sends one line; one that floods loses its connection.
                            if conns.get(&conn).is_some_and(|lines| lines.try_send(data).is_err()) {
                                conns.remove(&conn);
                                let _ = out.try_send(Frame::HookClose { conn });
                            }
                        }
                        // The hook left: dropping its sender ends the pump, and the handler reads
                        // the end as it does on a socket.
                        Frame::HookClose { conn } => {
                            conns.remove(&conn);
                        }
                        // An answer nobody waits for (late, or to no request) is dropped.
                        Frame::Res { id, ok, err } => {
                            if let Some(answer) = waiting.remove(&id) {
                                let _ = answer.send(match (ok, err) {
                                    (Some(ok), None) => Ok(ok),
                                    (_, Some(code)) => Err(code),
                                    (None, None) => Err(bridge::ERR_FAILED.into()),
                                });
                            }
                        }
                        _ => {}
                    }
                }
                Some(call) = calls.recv() => {
                    waiting.retain(|_, answer| !answer.is_closed());
                    requests += 1;
                    let frame = Frame::Req {
                        id: requests,
                        op: call.op.name.into(),
                        v: call.op.v,
                        args: call.args,
                    };
                    // Never waited on, as no frame is here: a full queue is a bridge that reads
                    // nothing, and its caller is told rather than held.
                    match asking.try_send(frame) {
                        Ok(()) => {
                            waiting.insert(requests, call.answer);
                        }
                        Err(_) => {
                            let _ = call.answer.send(Err(bridge::ERR_BUSY.into()));
                        }
                    }
                }
                Some(opened) = ctl.recv() => streams.ctl(opened),
                relay = streams.finished() => streams.forget_relay(relay),
                _ = ping.tick() => {
                    pings += 1;
                    let _ = out.try_send(Frame::Ping { n: pings });
                }
                Some(conn) = finishes.recv() => {
                    conns.remove(&conn);
                }
                () = tokio::time::sleep_until(heard + timing.silence) => break End::Silent,
                () = out.closed() => break End::WriteFailed,
                () = incoming.closed() => break End::AppClosing,
            }
        };
        // Every hook still waiting is let go now, not when its own timeout comes.
        drop(conns);
        // And every request still waiting hears the bridge is gone, as will any sent from now.
        drop(waiting);
        drop(calls);
        // And every process and relayed connection of this stream: their readers see the end.
        drop(streams);
        drop(ctl);
        writer.abort();
        end
    }
}

/// One relayed connection: the hook's lines into the handler, and what the handler answers back
/// as frames, each as soon as it is written (the acknowledgement long before the decision).
async fn pump(
    conn: u64,
    ours: tokio::io::DuplexStream,
    mut lines: mpsc::Receiver<Vec<u8>>,
    out: mpsc::Sender<Frame>,
    finished: mpsc::UnboundedSender<u64>,
) {
    let (mut from_handler, mut to_handler) = tokio::io::split(ours);
    let mut replies = Lines::new(protocol::MAX_MESSAGE);
    let mut chunk = [0u8; 4096];
    loop {
        tokio::select! {
            line = lines.recv() => {
                // No sender: the hook left, or the stream ended. Dropping our end tells the handler.
                let Some(mut line) = line else { return };
                line.push(b'\n');
                if to_handler.write_all(&line).await.is_err() {
                    break;
                }
            }
            read = from_handler.read(&mut chunk) => {
                let Ok(n @ 1..) = read else { break };
                replies.push(&chunk[..n]);
                while let Some(reply) = replies.next() {
                    if let Line::Text(data) = reply
                        && out.send(Frame::HookReply { conn, data }).await.is_err()
                    {
                        return;
                    }
                }
            }
        }
    }
    // The handler is done with this hook: the bridge closes its socket.
    let _ = out.send(Frame::HookClose { conn }).await;
    let _ = finished.send(conn);
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use tokio::io::DuplexStream;
    use vults_protocol::{Decision, Reply};

    const SOON: Duration = Duration::from_secs(5);

    /// The far end of the stream: what stands in for `wsl.exe` and the bridge behind it.
    struct FakeBridge {
        frames: Frames<tokio::io::ReadHalf<DuplexStream>>,
        to_app: tokio::io::WriteHalf<DuplexStream>,
    }

    impl FakeBridge {
        async fn say(&mut self, bytes: &[u8]) {
            self.to_app.write_all(bytes).await.unwrap();
        }

        async fn send(&mut self, frame: Frame) {
            self.say(&bridge::encode(&frame).unwrap()).await;
        }

        /// The next frame the app wrote that is not a ping.
        async fn hear(&mut self) -> Frame {
            loop {
                match timeout(SOON, self.frames.next()).await.expect("a frame in time") {
                    Read::Frame(Frame::Ping { .. }) => {}
                    Read::Frame(frame) => return frame,
                    other => panic!("not a frame: {other:?}"),
                }
            }
        }

        /// The next reply to `conn`, as the hook's protocol reads it.
        async fn reply(&mut self, conn: u64) -> Reply {
            match self.hear().await {
                Frame::HookReply { conn: to, data } if to == conn => serde_json::from_slice(&data).unwrap(),
                other => panic!("not a reply to {conn}: {other:?}"),
            }
        }
    }

    type AppEnd = (
        tokio::io::ReadHalf<DuplexStream>,
        tokio::io::WriteHalf<DuplexStream>,
    );

    fn stream() -> (FakeBridge, AppEnd) {
        let (app, far) = tokio::io::duplex(256 * 1024);
        let (from_app, to_app) = tokio::io::split(far);
        let fake = FakeBridge {
            frames: Frames::new(from_app),
            to_app,
        };
        (fake, tokio::io::split(app))
    }

    fn hello() -> Hello {
        Hello {
            magic: bridge::MAGIC.into(),
            bridge: bridge::VERSION,
            min: bridge::MIN_VERSION,
            hook: protocol::VERSION,
            user: "ana".into(),
            home: "/home/ana".into(),
            // What the distro calls itself is not what the app calls the machine.
            distro: Some("Other".into()),
            sockets: vec!["/run/user/1000/vults.sock".into()],
            ..Hello::default()
        }
    }

    fn event_line(id: &str, wants_reply: bool) -> Vec<u8> {
        format!(
            r#"{{"kind":"event","v":{},"id":"{id}","agent":"claude","event":"PermissionRequest","wants_reply":{wants_reply},"payload":{{"machine":"local"}}}}"#,
            protocol::VERSION
        )
        .into_bytes()
    }

    /// A fake bridge that said hello and was welcomed, served as the distro `Ubuntu`.
    async fn serving(timing: Timing) -> (FakeBridge, mpsc::Receiver<Incoming>, tokio::task::JoinHandle<End>) {
        let (mut fake, (from, to)) = stream();
        fake.send(Frame::Hello(Box::new(hello()))).await;
        let bridge = connect(from, to, SOON).await.unwrap();
        assert!(matches!(fake.hear().await, Frame::Welcome(_)));
        let (tx, rx) = mpsc::channel(8);
        let machine = MachineId::wsl("Ubuntu").unwrap();
        let served = tokio::spawn(bridge.serve_with(machine, tx, timing));
        (fake, rx, served)
    }

    fn calm() -> Timing {
        Timing {
            heartbeat: bridge::HEARTBEAT,
            silence: bridge::silence(),
        }
    }

    #[tokio::test]
    async fn a_hook_of_the_distro_is_heard_as_its_machine_and_answered_in_frames() {
        let (mut fake, mut rx, _served) = serving(calm()).await;
        let distro = MachineId::wsl("Ubuntu").unwrap();

        // An event nobody waits on.
        fake.send(Frame::HookOpen { conn: 1 }).await;
        fake.send(Frame::HookLine {
            conn: 1,
            data: event_line("told", false),
        })
        .await;
        let told = timeout(SOON, rx.recv()).await.unwrap().unwrap();
        assert!(matches!(&told, Incoming::Event { event, .. } if event.id == "told"));
        assert_eq!(told.machine(), &distro);
        // The handler is done with it: the bridge is told to close the hook's socket.
        assert_eq!(fake.hear().await, Frame::HookClose { conn: 1 });

        // A request: acknowledged first, decided later, each its own frame.
        fake.send(Frame::HookOpen { conn: 2 }).await;
        fake.send(Frame::HookLine {
            conn: 2,
            data: event_line("asked", true),
        })
        .await;
        let Some(Incoming::Request {
            machine,
            event,
            reply,
            ..
        }) = timeout(SOON, rx.recv()).await.unwrap()
        else {
            panic!("a request")
        };
        assert_eq!(machine, distro);
        assert_eq!(event.id, "asked");
        assert!(reply.ack());
        // The acknowledgement crosses before anyone decided anything.
        assert!(matches!(fake.reply(2).await, Reply::Waiting { id, .. } if id == "asked"));
        reply.decide(Decision::Allow);
        assert!(matches!(
            fake.reply(2).await,
            Reply::Decision { id, decision: Decision::Allow, .. } if id == "asked"
        ));
        assert_eq!(fake.hear().await, Frame::HookClose { conn: 2 });
    }

    #[tokio::test]
    async fn an_answer_goes_back_through_the_bridge_of_the_machine_that_asked() {
        // Two distros, each behind its own stream, feeding one queue as the app's runtime has.
        let (tx, mut rx) = mpsc::channel(8);
        let mut fakes = Vec::new();
        for name in ["Ubuntu", "Debian"] {
            let (mut fake, (from, to)) = stream();
            fake.send(Frame::Hello(Box::new(hello()))).await;
            let bridge = connect(from, to, SOON).await.unwrap();
            assert!(matches!(fake.hear().await, Frame::Welcome(_)));
            let machine = MachineId::wsl(name).unwrap();
            tokio::spawn(bridge.serve_with(machine, tx.clone(), calm()));
            fakes.push(fake);
        }
        // The same connection number and the same request id on both: nothing in a frame tells
        // them apart, only the stream each came on.
        let mut replies = std::collections::HashMap::new();
        for fake in &mut fakes {
            fake.send(Frame::HookOpen { conn: 7 }).await;
            fake.send(Frame::HookLine {
                conn: 7,
                data: event_line("same", true),
            })
            .await;
            let Some(Incoming::Request { machine, reply, .. }) = timeout(SOON, rx.recv()).await.unwrap()
            else {
                panic!("a request")
            };
            assert!(reply.ack());
            replies.insert(machine, reply);
        }
        for fake in &mut fakes {
            assert!(matches!(fake.reply(7).await, Reply::Waiting { .. }));
        }
        // Debian's card is answered: its hook hears it, and Ubuntu's stream stays silent.
        replies[&MachineId::wsl("Debian").unwrap()].decide(Decision::Deny);
        assert!(matches!(
            fakes[1].reply(7).await,
            Reply::Decision {
                decision: Decision::Deny,
                ..
            }
        ));
        assert_eq!(fakes[1].hear().await, Frame::HookClose { conn: 7 });
        let quiet = timeout(Duration::from_millis(200), fakes[0].hear()).await;
        assert!(quiet.is_err(), "the other machine's hook heard {quiet:?}");
        // Then Ubuntu's, with its own answer.
        replies[&MachineId::wsl("Ubuntu").unwrap()].decide(Decision::Allow);
        assert!(matches!(
            fakes[0].reply(7).await,
            Reply::Decision {
                decision: Decision::Allow,
                ..
            }
        ));
    }

    #[tokio::test]
    async fn whatever_comes_before_the_hello_is_skipped() {
        let (mut fake, (from, to)) = stream();
        fake.say(b"Welcome to Ubuntu 24.04 LTS\r\n\r\n").await;
        // `wsl.exe` speaks UTF-16 for itself.
        fake.say(b"w\0s\0l\0:\0 \0n\0o\0t\0e\0\r\0\n\0").await;
        fake.say(b"{\"t\":\"ping\",\"n\":1}\n{broken\n").await;
        // A hello that is somebody else's.
        fake.send(Frame::Hello(Box::new(Hello {
            magic: "other".into(),
            ..hello()
        })))
        .await;
        fake.send(Frame::Hello(Box::new(hello()))).await;
        let bridge = connect(from, to, SOON).await.unwrap();
        assert_eq!(bridge.hello(), &hello());
        assert_eq!(
            bridge.agreement(),
            Agreement::Full {
                speak: bridge::VERSION
            }
        );
        let Frame::Welcome(welcome) = fake.hear().await else {
            panic!("a welcome")
        };
        assert!(bridge::accepts(&welcome));
    }

    #[tokio::test]
    async fn no_hello_says_what_came_instead() {
        // The process printed an error and exited.
        let (mut fake, (from, to)) = stream();
        fake.say(b"T\0h\0e\0r\0e\0 \0i\0s\0 \0n\0o\0 \0d\0i\0s\0t\0r\0o\0\r\0\n\0")
            .await;
        drop(fake);
        assert_eq!(
            connect(from, to, SOON).await.unwrap_err(),
            ConnectError::NoHello {
                why: NoHello::Ended,
                said: "There is no distro".into()
            }
        );

        // It never speaks.
        let (_fake, (from, to)) = stream();
        let silent = connect(from, to, Duration::from_millis(50)).await.unwrap_err();
        assert_eq!(
            silent,
            ConnectError::NoHello {
                why: NoHello::TimedOut,
                said: String::new()
            }
        );

        // It speaks without end and is no bridge: given up on, and little of it kept.
        let (mut fake, (from, to)) = stream();
        let talker = tokio::spawn(async move {
            let line = [b'x'; 1023];
            loop {
                if fake.to_app.write_all(&line).await.is_err() || fake.to_app.write_all(b"\n").await.is_err()
                {
                    return;
                }
            }
        });
        let Err(ConnectError::NoHello { why, said }) = connect(from, to, SOON).await else {
            panic!("no bridge")
        };
        assert_eq!(why, NoHello::Noise);
        assert!(said.len() <= SAID_MAX);
        talker.abort();
    }

    #[tokio::test]
    async fn a_bridge_of_another_version_is_welcomed_only_in_a_protocol_both_speak() {
        // Newer, and it still speaks ours: welcomed in ours, for the hook relay alone.
        let (mut fake, (from, to)) = stream();
        fake.send(Frame::Hello(Box::new(Hello {
            bridge: bridge::VERSION + 2,
            min: bridge::MIN_VERSION,
            ..hello()
        })))
        .await;
        let bridge = connect(from, to, SOON).await.unwrap();
        assert_eq!(
            bridge.agreement(),
            Agreement::HookOnly {
                speak: bridge::VERSION,
                behind: Behind::App
            }
        );
        let Frame::Welcome(welcome) = fake.hear().await else {
            panic!("a welcome")
        };
        assert_eq!(welcome.speak, bridge::VERSION);

        // Newer, and it dropped ours: told nothing.
        let (mut fake, (from, to)) = stream();
        let theirs = Hello {
            bridge: bridge::VERSION + 2,
            min: bridge::VERSION + 1,
            ..hello()
        };
        fake.send(Frame::Hello(Box::new(theirs.clone()))).await;
        assert_eq!(
            connect(from, to, SOON).await.unwrap_err(),
            ConnectError::Incompatible {
                hello: Box::new(theirs),
                behind: Behind::App
            }
        );
        // Both ends of the app's side are dropped: the bridge reads the end of its input.
        assert_eq!(fake.frames.next().await, Read::End);
    }

    #[tokio::test]
    async fn a_hook_that_left_takes_its_card_with_it() {
        let (mut fake, mut rx, _served) = serving(calm()).await;
        fake.send(Frame::HookOpen { conn: 7 }).await;
        fake.send(Frame::HookLine {
            conn: 7,
            data: event_line("gone", true),
        })
        .await;
        let Some(Incoming::Request { reply, .. }) = timeout(SOON, rx.recv()).await.unwrap() else {
            panic!("a request")
        };
        assert!(reply.ack());
        assert!(matches!(fake.reply(7).await, Reply::Waiting { .. }));
        assert!(!reply.is_gone());
        fake.send(Frame::HookClose { conn: 7 }).await;
        timeout(SOON, reply.closed()).await.expect("the handle closes");
    }

    #[tokio::test]
    async fn the_end_of_the_stream_lets_every_waiting_hook_go() {
        let (mut fake, mut rx, served) = serving(calm()).await;
        fake.send(Frame::HookOpen { conn: 1 }).await;
        fake.send(Frame::HookLine {
            conn: 1,
            data: event_line("held", true),
        })
        .await;
        let Some(Incoming::Request { reply, .. }) = timeout(SOON, rx.recv()).await.unwrap() else {
            panic!("a request")
        };
        // The distro is shut down.
        drop(fake);
        assert_eq!(timeout(SOON, served).await.unwrap().unwrap(), End::Closed);
        timeout(SOON, reply.closed()).await.expect("the handle closes");
    }

    #[tokio::test]
    async fn the_app_pings_and_a_silent_bridge_is_given_up_on() {
        let quick = Timing {
            heartbeat: Duration::from_millis(20),
            silence: Duration::from_millis(150),
        };
        let (mut fake, _rx, served) = serving(quick).await;
        // It pings, counting up.
        for n in 1..=2 {
            let read = timeout(SOON, fake.frames.next()).await.unwrap();
            assert_eq!(read, Read::Frame(Frame::Ping { n }));
        }
        // Noise is not a sign of life; nothing else is said.
        fake.say(b"still here\n").await;
        assert_eq!(timeout(SOON, served).await.unwrap().unwrap(), End::Silent);

        // One that answers stays.
        let (mut fake, _rx, served) = serving(quick).await;
        for _ in 0..15 {
            if let Read::Frame(Frame::Ping { n }) = timeout(SOON, fake.frames.next()).await.unwrap() {
                fake.send(Frame::Pong { n }).await;
            }
        }
        assert!(!served.is_finished());
    }

    #[tokio::test]
    async fn the_app_closing_ends_the_relay() {
        let (_fake, rx, served) = serving(calm()).await;
        drop(rx);
        assert_eq!(timeout(SOON, served).await.unwrap().unwrap(), End::AppClosing);
    }

    #[tokio::test]
    async fn noise_and_frames_that_fit_nothing_change_nothing() {
        let (mut fake, mut rx, _served) = serving(calm()).await;
        fake.say(b"\n{not json}\n\xff\xfe\n").await;
        // A line over the limit, in pieces.
        let piece = vec![b'x'; 64 * 1024];
        for _ in 0..(bridge::MAX_LINE / piece.len() + 2) {
            fake.say(&piece).await;
        }
        fake.say(b"\n").await;
        // A line and a close for connections that were never opened, a type from the future.
        fake.send(Frame::HookLine {
            conn: 99,
            data: event_line("nobody", false),
        })
        .await;
        fake.send(Frame::HookClose { conn: 98 }).await;
        fake.say(b"{\"t\":\"proc.out\",\"ch\":1}\n").await;
        // A hook whose line is not the hook's protocol: closed without a word.
        fake.send(Frame::HookOpen { conn: 1 }).await;
        fake.send(Frame::HookLine {
            conn: 1,
            data: b"garbage".to_vec(),
        })
        .await;
        assert_eq!(fake.hear().await, Frame::HookClose { conn: 1 });
        // And the next hook is heard.
        fake.send(Frame::HookOpen { conn: 2 }).await;
        fake.send(Frame::HookLine {
            conn: 2,
            data: event_line("after", false),
        })
        .await;
        let got = timeout(SOON, rx.recv()).await.unwrap().unwrap();
        assert!(matches!(got, Incoming::Event { event, .. } if event.id == "after"));
    }

    #[tokio::test]
    async fn a_hook_of_another_protocol_is_told_so_through_the_bridge() {
        let (mut fake, _rx, _served) = serving(calm()).await;
        fake.send(Frame::HookOpen { conn: 1 }).await;
        fake.send(Frame::HookLine {
            conn: 1,
            data: br#"{"kind":"event","v":1,"id":"old"}"#.to_vec(),
        })
        .await;
        assert!(matches!(fake.reply(1).await, Reply::Unsupported { id, .. } if id == "old"));
        assert_eq!(fake.hear().await, Frame::HookClose { conn: 1 });
    }

    #[tokio::test]
    async fn connections_over_the_limit_are_refused_and_the_rest_served() {
        let (mut fake, mut rx, _served) = serving(calm()).await;
        // Requests held open fill every slot.
        let mut held = Vec::new();
        for conn in 0..limits::MAX_CONNECTIONS as u64 {
            fake.send(Frame::HookOpen { conn }).await;
            fake.send(Frame::HookLine {
                conn,
                data: event_line(&format!("r{conn}"), true),
            })
            .await;
            let Some(Incoming::Request { reply, .. }) = timeout(SOON, rx.recv()).await.unwrap() else {
                panic!("a request")
            };
            assert!(reply.ack());
            assert!(matches!(fake.reply(conn).await, Reply::Waiting { .. }));
            held.push(reply);
        }
        fake.send(Frame::HookOpen { conn: 1000 }).await;
        assert_eq!(fake.hear().await, Frame::HookClose { conn: 1000 });
        // An open for a connection that is already open opens nothing new.
        fake.send(Frame::HookOpen { conn: 0 }).await;
        // Each held one still gets its own answer.
        held[3].decide(Decision::Deny);
        assert!(matches!(
            fake.reply(3).await,
            Reply::Decision { id, decision: Decision::Deny, .. } if id == "r3"
        ));
    }

    type Served = tokio::task::JoinHandle<End>;

    /// A fake bridge of protocol `protocol`, welcomed and served as `Ubuntu`, and the handle to
    /// ask it with.
    async fn asking(protocol: u32) -> (FakeBridge, mpsc::Receiver<Incoming>, Served, Requests) {
        let (mut fake, (from, to)) = stream();
        fake.send(Frame::Hello(Box::new(Hello {
            bridge: protocol,
            ..hello()
        })))
        .await;
        let bridge = connect(from, to, SOON).await.unwrap();
        assert!(matches!(fake.hear().await, Frame::Welcome(_)));
        let requests = bridge.requests();
        let (tx, rx) = mpsc::channel(8);
        let machine = MachineId::wsl("Ubuntu").unwrap();
        let served = tokio::spawn(bridge.serve_with(machine, tx, calm()));
        (fake, rx, served, requests)
    }

    /// The next request the app wrote: its number, kind, version and arguments.
    async fn asked(fake: &mut FakeBridge) -> (u64, String, u32, Value) {
        match fake.hear().await {
            Frame::Req { id, op, v, args } => (id, op, v, args),
            other => panic!("not a request: {other:?}"),
        }
    }

    fn ok(id: u64, ok: Value) -> Frame {
        Frame::Res {
            id,
            ok: Some(ok),
            err: None,
        }
    }

    fn err(id: u64, code: &str) -> Frame {
        Frame::Res {
            id,
            ok: None,
            err: Some(code.into()),
        }
    }

    #[tokio::test]
    async fn each_kind_of_request_goes_out_by_name_and_version_and_its_answer_comes_back() {
        use serde_json::json;
        use vults_protocol::bridge::ops;
        let (mut fake, _rx, _served, requests) = asking(bridge::VERSION).await;
        let cases = [
            (
                ops::CONFIG_STATUS,
                json!({ "agent": "claude" }),
                json!({ "done": { "installed": false } }),
            ),
            (
                ops::CONFIG_PREVIEW,
                json!({ "agent": "claude", "install": true }),
                json!({ "done": { "diff": "+ hook", "fingerprint": "00ff" } }),
            ),
            (
                ops::CONFIG_APPLY,
                json!({ "agent": "claude", "install": true, "fingerprint": "00ff" }),
                json!({ "done": { "path": "/home/ana/.claude/settings.json", "backup": null } }),
            ),
            (
                ops::WHICH,
                json!({ "names": ["claude"] }),
                json!({ "paths": { "claude": "/usr/bin/claude" }, "login": true }),
            ),
            (
                ops::REPO_OF,
                json!({ "cwd": "/home/ana/proj" }),
                json!({ "repo": { "root": "/home/ana/proj", "common": "/home/ana/proj/.git", "origin": null, "branch": "main" }, "linked": false, "ahead": null }),
            ),
            (
                ops::REPO_LOOK,
                json!({ "cwd": "/home/ana/proj" }),
                json!({ "look": 7 }),
            ),
            (
                ops::REPO_CHANGED,
                json!({ "before": 7, "after": 8 }),
                json!({ "files": ["/home/ana/proj/a.rs"], "cut": false }),
            ),
            (
                ops::REPO_DIFF,
                json!({ "cwd": "/home/ana/proj" }),
                json!({ "diff": { "files": [], "cut": false }, "mark": "00ff" }),
            ),
            (
                ops::REPO_BRANCH,
                json!({ "cwd": "/home/ana/proj" }),
                json!({ "base": "origin/main", "ahead": 2, "diff": { "files": [], "cut": false } }),
            ),
            (
                ops::REPO_CHANGES,
                json!({ "cwd": "/home/ana/proj" }),
                json!({ "count": 3 }),
            ),
            (
                ops::REPO_COMMIT,
                json!({ "cwd": "/home/ana/proj", "message": "fix", "mark": "00ff" }),
                json!({ "done": { "id": "abc1234" } }),
            ),
            (
                ops::REPO_PUSH,
                json!({ "cwd": "/home/ana/proj", "branch": "main" }),
                json!({ "refused": "The folder is on another branch now: look again before pushing." }),
            ),
            (
                ops::REPO_WORKTREES,
                json!({ "cwd": "/home/ana/proj" }),
                json!([{ "path": "/home/ana/proj", "branch": "main", "current": true, "changes": 0 }]),
            ),
            (
                ops::REPO_WORKTREE_PLAN,
                json!({ "cwd": "/home/ana/proj" }),
                json!({ "done": { "path": "/home/ana/proj-k3x9qa", "branch": "vults/k3x9qa", "base": "main" } }),
            ),
            (
                ops::REPO_WORKTREE_ADD,
                json!({ "cwd": "/home/ana/proj", "path": "/home/ana/proj-k3x9qa", "branch": "vults/k3x9qa" }),
                json!({ "done": {} }),
            ),
            (
                ops::REPO_WORKTREE_REMOVE,
                json!({ "path": "/home/ana/proj-k3x9qa" }),
                json!({ "done": {} }),
            ),
            (
                ops::REPO_PROJECT,
                json!({ "cwd": "/home/ana/proj-k3x9qa/src" }),
                json!({ "root": "/home/ana/proj/src" }),
            ),
            (
                ops::REPO_ACTIONS,
                json!({ "cwd": "/home/ana/proj" }),
                json!({ "done": null }),
            ),
            (
                ops::FILES_SEARCH,
                json!({ "folder": "/home/ana/proj", "query": "main" }),
                json!([{ "path": "src/main.rs", "dir": false }]),
            ),
            (
                ops::FILES_STAT,
                json!({ "path": "/home/ana/proj" }),
                json!({ "kind": "dir", "real": "/home/ana/proj" }),
            ),
            (
                ops::PATH_TRANSLATE,
                json!({ "to": "windows", "paths": ["/mnt/c/proj", "/home/ana"] }),
                json!({ "paths": ["C:\\proj", "\\\\wsl.localhost\\Ubuntu\\home\\ana"] }),
            ),
            (
                ops::PROC_ALIVE,
                json!({ "pids": [842, 900] }),
                json!({ "births": { "842": 5120, "900": null } }),
            ),
            (
                ops::OWN_PUT,
                json!({ "area": "inbox", "key": "c7", "name": "notes.txt", "at": 0, "data": "aGk=" }),
                json!({ "path": "/home/ana/.vults/inbox/c7/notes.txt", "size": 2 }),
            ),
            (ops::OWN_CLEAR, json!({ "area": "inbox", "key": "c7" }), json!({})),
            (
                ops::CHAT_MCP,
                json!({ "key": "c7", "servers": [{ "name": "vults-zeca", "token": "abc" }] }),
                json!({ "path": "/home/ana/.vults/chat/c7/mcp.json", "size": 180 }),
            ),
            (
                ops::USAGE_LOGS,
                json!({ "after": null }),
                json!({ "logs": [{ "kind": "claude", "path": "/home/ana/.claude/projects/p/s.jsonl", "size": 717 }], "more": false }),
            ),
            (
                ops::USAGE_READ,
                json!({ "kind": "codex", "path": "/home/ana/.codex/sessions/2026/12/01/rollout-a.jsonl", "offset": 0, "state": "" }),
                json!({ "records": [{ "at_ms": 1, "model": "gpt-6.2", "input": 1500, "cache_read": 500, "output": 100 }], "next": 383, "state": "{}" }),
            ),
            (
                ops::METRICS_PRICES,
                json!({ "catalog": { "checked_at": 1, "etag": null, "models": {} } }),
                json!({}),
            ),
            (
                ops::METRICS_READ,
                json!({ "sessions": [{ "agent": "codex", "id": "t1" }] }),
                json!({ "reports": [{ "context_tokens": 2100 }, null], "prices": 1 }),
            ),
            (
                ops::ACCOUNT_CLAUDE,
                json!({ "organization": false }),
                json!({ "token": null, "organization": null, "unreadable": false }),
            ),
            (
                ops::CLI_VERSIONS,
                json!({ "names": ["claude", "codex"] }),
                json!({ "versions": { "claude": "2.1.332 (Claude Code)" } }),
            ),
            (
                ops::MACHINE_DIAG,
                json!({}),
                json!({ "login": true, "path": ["/usr/bin"], "git": "git version 2.52.0" }),
            ),
            (
                ops::NET_LISTENS,
                json!({ "ports": [5173, 8080] }),
                json!({ "open": [5173] }),
            ),
            (
                ops::CHAT_SERVERS,
                // Zeca's turn with the host's tools (X11c): two servers, each under its word.
                json!({ "key": "t1", "servers": [{ "name": "vults-specialist", "token": "abc" }, { "name": "vults-zeca", "token": "def" }] }),
                json!({ "path": "/home/ana/.vults/chat/t1/mcp.json", "servers": [
                    { "name": "vults-specialist", "command": "/home/ana/.vults/bin/vults-wsl", "args": ["--mcp-relay", "/home/ana/.vults/chat/t1/mcp.json", "vults-specialist"] },
                    { "name": "vults-zeca", "command": "/home/ana/.vults/bin/vults-wsl", "args": ["--mcp-relay", "/home/ana/.vults/chat/t1/mcp.json", "vults-zeca"] }] }),
            ),
            (
                ops::FILES_WORDS,
                json!({ "cwd": "/home/ana/proj" }),
                json!({ "root": "/home/ana/proj", "name": "proj", "words": ["proj", "main"] }),
            ),
            (
                ops::USAGE_DBS,
                json!({ "after": null }),
                json!({ "dbs": [{ "kind": "opencode", "path": "/home/ana/.local/share/opencode/opencode.db", "modified": 1 }], "more": false }),
            ),
            (
                ops::USAGE_DB,
                json!({ "kind": "antigravity", "path": "/home/ana/.gemini/antigravity-cli/conversations/c.db", "since": 0, "skip": 0 }),
                json!({ "records": [{ "at_ms": 1, "model": "gemini-4-neon", "key": "antigravity:r1", "input": 100, "output": 20 }], "next": 5, "more": false }),
            ),
            (
                ops::QUESTIONS_STATUS,
                json!({ "agent": "claude" }),
                json!({ "done": { "path": "/home/ana/.claude.json", "installed": false } }),
            ),
            (
                ops::QUESTIONS_PREVIEW,
                json!({ "agent": "codex", "install": true }),
                json!({ "done": { "diff": "+ vults-questions", "fingerprint": "00ff" } }),
            ),
            (
                ops::QUESTIONS_APPLY,
                json!({ "agent": "codex", "install": true, "fingerprint": "00ff" }),
                json!({ "done": { "path": "/home/ana/.codex/config.toml", "backup": null } }),
            ),
            (
                ops::SESSION_NAME,
                json!({ "agent": "claude", "session": "3fe4437c-1619-442d-af79-01d889263629", "name": "Login fix" }),
                json!({}),
            ),
            (
                ops::AGY_CARD,
                json!({ "command": "git push", "cwd": "/home/ana/site" }),
                json!({ "card": true }),
            ),
            (
                ops::SKILLS_LIST,
                json!({ "cwd": "/home/ana/site" }),
                json!({ "skills": [{ "name": "review", "about": "Reviews a change" }] }),
            ),
            (
                ops::ROOST_SHARE,
                json!({ "cwd": "/home/ana/site" }),
                json!({ "agents": "offer" }),
            ),
            (
                ops::ROOST_SHARE_PREVIEW,
                json!({ "cwd": "/home/ana/site" }),
                json!({ "done": { "file": "/home/ana/site/CLAUDE.md", "diff": "+@AGENTS.md", "fingerprint": "00ff" } }),
            ),
            (
                ops::ROOST_SHARE_APPLY,
                json!({ "cwd": "/home/ana/site", "file": "/home/ana/site/CLAUDE.md", "fingerprint": "00ff" }),
                json!({ "done": { "path": "/home/ana/site/CLAUDE.md", "backup": "/home/ana/.vults/backups/site-0011aabb/CLAUDE.md.2026-12-02" } }),
            ),
            (
                ops::CODEX_HOME,
                json!({ "scope": "s0011aabb", "account": "a1", "thread": "t-1", "own": true }),
                json!({ "done": { "root": "/home/ana/.vults/codex/s0011aabb/accounts/a1", "home": "/home/ana/.vults/codex/s0011aabb/accounts/a1/home" } }),
            ),
            (
                ops::ACCOUNT_MARKS,
                json!({}),
                json!({ "claude": "ab", "codex": null }),
            ),
        ];
        assert_eq!(cases.len(), ops::ALL.len(), "every kind has its round trip");
        let mut numbers = Vec::new();
        for (op, args, answer) in cases {
            let calling = {
                let (requests, args) = (requests.clone(), args.clone());
                tokio::spawn(async move { requests.call(op, args, SOON).await })
            };
            let (id, name, v, sent) = asked(&mut fake).await;
            assert_eq!((name.as_str(), v, &sent), (op.name, op.v, &args));
            numbers.push(id);
            fake.send(ok(id, answer.clone())).await;
            assert_eq!(calling.await.unwrap(), Ok(answer), "{}", op.name);
        }
        numbers.dedup();
        assert_eq!(numbers.len(), ops::ALL.len(), "a number is never used twice");
    }

    #[tokio::test]
    async fn two_requests_at_once_each_get_their_own_answer() {
        use serde_json::json;
        use vults_protocol::bridge::ops;
        let (mut fake, _rx, _served, requests) = asking(bridge::VERSION).await;
        let ask = |name: &'static str| {
            let requests = requests.clone();
            tokio::spawn(async move {
                requests
                    .call(ops::CONFIG_STATUS, json!({ "agent": name }), SOON)
                    .await
            })
        };
        let (claude, codex) = (ask("claude"), ask("codex"));
        let (first, second) = (asked(&mut fake).await, asked(&mut fake).await);
        // Answered in the other order than they were asked.
        for (id, _, _, args) in [second, first] {
            fake.send(ok(id, args["agent"].clone())).await;
        }
        assert_eq!(claude.await.unwrap(), Ok(json!("claude")));
        assert_eq!(codex.await.unwrap(), Ok(json!("codex")));
    }

    #[tokio::test]
    async fn an_older_bridge_is_said_to_need_an_update() {
        use vults_protocol::bridge::ops;
        // A bridge of this protocol that lacks the kind (or has it in another version) says so.
        let (mut fake, _rx, _served, requests) = asking(bridge::VERSION).await;
        let calling = {
            let requests = requests.clone();
            tokio::spawn(async move { requests.call(ops::WHICH, Value::Null, SOON).await })
        };
        let (id, ..) = asked(&mut fake).await;
        fake.send(err(id, bridge::ERR_UNSUPPORTED)).await;
        assert_eq!(calling.await.unwrap(), Err(CallError::Outdated));
        // Any other code is passed on as it is; busy has its own name.
        for (code, expected) in [
            (bridge::ERR_ARGS, CallError::Failed("args".into())),
            (bridge::ERR_BUSY, CallError::Busy),
        ] {
            let calling = {
                let requests = requests.clone();
                tokio::spawn(async move { requests.call(ops::WHICH, Value::Null, SOON).await })
            };
            let (id, ..) = asked(&mut fake).await;
            fake.send(err(id, code)).await;
            assert_eq!(calling.await.unwrap(), Err(expected));
        }

        // A bridge of an older protocol only relays hooks: nothing is asked of it at all.
        let (mut old, _rx, _served, requests) = asking(bridge::VERSION - 1).await;
        assert_eq!(
            requests.call(ops::CONFIG_STATUS, Value::Null, SOON).await,
            Err(CallError::Outdated)
        );
        old.send(Frame::HookOpen { conn: 1 }).await;
        old.send(Frame::HookClose { conn: 1 }).await;
        let quiet = timeout(Duration::from_millis(80), old.hear()).await;
        assert!(quiet.is_err(), "no request was written: {quiet:?}");
    }

    #[tokio::test]
    async fn a_request_with_no_answer_times_out_alone_and_the_stream_goes_on() {
        use serde_json::json;
        use vults_protocol::bridge::ops;
        let (mut fake, _rx, served, requests) = asking(bridge::VERSION).await;
        let started = Instant::now();
        let late = requests.call(ops::WHICH, json!({ "names": [] }), Duration::from_millis(150));
        let (answer, (lost, ..)) = tokio::join!(late, asked(&mut fake));
        assert_eq!(answer, Err(CallError::TimedOut));
        assert!(started.elapsed() < SOON);
        // Its answer arrives after all: dropped, and the next request is answered as usual.
        fake.send(ok(lost, json!("too late"))).await;
        let calling = {
            let requests = requests.clone();
            tokio::spawn(async move { requests.call(ops::WHICH, json!({ "names": [] }), SOON).await })
        };
        let (id, ..) = asked(&mut fake).await;
        assert_ne!(id, lost);
        fake.send(ok(id, json!("in time"))).await;
        assert_eq!(calling.await.unwrap(), Ok(json!("in time")));
        assert!(!served.is_finished());
    }

    #[tokio::test]
    async fn a_bridge_that_goes_away_mid_request_fails_it_cleanly() {
        use serde_json::json;
        use vults_protocol::bridge::ops;
        let (mut fake, _rx, served, requests) = asking(bridge::VERSION).await;
        let calling = {
            let requests = requests.clone();
            tokio::spawn(async move {
                requests
                    .call(ops::CONFIG_APPLY, json!({ "agent": "claude" }), SOON)
                    .await
            })
        };
        asked(&mut fake).await;
        // The distro is shut down: the stream ends with the request unanswered.
        drop(fake);
        assert_eq!(
            timeout(SOON, calling).await.unwrap().unwrap(),
            Err(CallError::Gone)
        );
        assert_eq!(timeout(SOON, served).await.unwrap().unwrap(), End::Closed);
        // The handle outlives the stream, and says so at once from then on.
        let started = Instant::now();
        assert_eq!(
            requests.call(ops::WHICH, Value::Null, SOON).await,
            Err(CallError::Gone)
        );
        assert!(started.elapsed() < Duration::from_secs(1));
    }

    #[tokio::test]
    async fn a_hook_is_acknowledged_and_decided_while_a_request_waits() {
        use serde_json::json;
        use vults_protocol::bridge::ops;
        let (mut fake, mut rx, _served, requests) = asking(bridge::VERSION).await;
        // A request the bridge takes its time with.
        let calling = {
            let requests = requests.clone();
            tokio::spawn(async move { requests.call(ops::WHICH, json!({ "names": [] }), SOON).await })
        };
        let (id, ..) = asked(&mut fake).await;
        // Meanwhile a card: heard, acknowledged and decided, each at once.
        let started = Instant::now();
        fake.send(Frame::HookOpen { conn: 4 }).await;
        fake.send(Frame::HookLine {
            conn: 4,
            data: event_line("card", true),
        })
        .await;
        let Some(Incoming::Request { reply, .. }) = timeout(SOON, rx.recv()).await.unwrap() else {
            panic!("a request")
        };
        assert!(reply.ack());
        assert!(matches!(fake.reply(4).await, Reply::Waiting { .. }));
        reply.decide(Decision::Allow);
        assert!(matches!(
            fake.reply(4).await,
            Reply::Decision {
                decision: Decision::Allow,
                ..
            }
        ));
        assert!(
            started.elapsed() < Duration::from_millis(500),
            "the card waited: {:?}",
            started.elapsed()
        );
        assert!(!calling.is_finished(), "the request is still waiting");
        fake.send(ok(id, json!("slow"))).await;
        assert_eq!(calling.await.unwrap(), Ok(json!("slow")));
    }

    #[tokio::test]
    async fn a_request_too_large_for_a_frame_is_refused_before_it_is_sent() {
        use vults_protocol::bridge::ops;
        let (_fake, _rx, _served, requests) = asking(bridge::VERSION).await;
        let large = Value::String("x".repeat(bridge::MAX_LINE));
        assert_eq!(
            requests.call(ops::WHICH, large, SOON).await,
            Err(CallError::Failed(bridge::ERR_TOO_LARGE.into()))
        );
    }

    #[tokio::test]
    async fn the_writer_puts_a_hook_frame_ahead_of_every_answer_that_waits() {
        const ANSWERS: u64 = 40;
        let (hooks, first) = mpsc::channel(8);
        let (answers, rest) = mpsc::channel(64);
        for id in 0..ANSWERS {
            let large = serde_json::Value::String("x".repeat(1000));
            answers
                .try_send(Frame::Res {
                    id,
                    ok: Some(large),
                    err: None,
                })
                .unwrap();
        }
        hooks.try_send(Frame::HookOpen { conn: 7 }).unwrap();
        // A stream that holds about one frame: the writer waits on the reader, as on a slow pipe.
        let (to, from) = tokio::io::duplex(1024);
        let writer = tokio::spawn(write_frames(to, first, rest));
        let mut frames = Frames::new(from);
        let mut next = async || match timeout(SOON, frames.next()).await.unwrap() {
            Read::Frame(frame) => Some(frame),
            Read::End => None,
            other => panic!("not a frame: {other:?}"),
        };
        // Queued after forty answers, written first.
        assert_eq!(next().await, Some(Frame::HookOpen { conn: 7 }));
        let mut seen = 0;
        for _ in 0..2 {
            assert!(matches!(next().await, Some(Frame::Res { .. })));
            seen += 1;
        }
        // One that arrives while answers are being written waits for the frame in hand at
        // most (and the one the writer may already have picked), never for the queue.
        hooks.send(Frame::HookClose { conn: 7 }).await.unwrap();
        let mut behind = 0;
        loop {
            match next().await {
                Some(Frame::HookClose { conn: 7 }) => break,
                Some(Frame::Res { .. }) => behind += 1,
                other => panic!("unexpected: {other:?}"),
            }
        }
        assert!(behind <= 2, "the hook frame waited behind {behind} answers");
        seen += behind;
        // The hook queue closes: what the other still holds is written, then the stream ends.
        drop(hooks);
        while let Some(frame) = next().await {
            assert!(matches!(frame, Frame::Res { .. }));
            seen += 1;
        }
        assert_eq!(seen, ANSWERS);
        timeout(SOON, writer).await.unwrap().unwrap();
    }
}
