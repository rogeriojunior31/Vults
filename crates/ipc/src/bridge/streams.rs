//! What crosses a bridge's stream besides hooks and requests (docs/dev/wsl.md, E1 and E12): the
//! processes the app starts in the distro, each with its standard streams, and the connections
//! a process of the distro opens back to the app through the bridge's relay socket.
//!
//! None of it is a request and an answer: bytes flow while the process lives. They travel in
//! chunks of [`bridge::PROC_CHUNK`] on the queue the requests use, behind every hook frame, and
//! each direction sends only what the other side said it took ([`bridge::PROC_WINDOW`]): a
//! process that prints without end waits at its own pipe, and a reader that stopped reading
//! holds one window, never the stream.

use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt, DuplexStream};
use tokio::sync::{Semaphore, mpsc, oneshot, watch};
use vults_protocol::bridge::{self, Frame, ProcStart};

/// How much of a process's stream sits between the frames and whoever reads or writes it here.
const PIPE: usize = 64 * 1024;

/// A program to start in the distro.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Start {
    /// The program and its arguments, each whole: no shell reads them. A bare name is looked
    /// for on the login shell's `PATH`.
    pub argv: Vec<String>,
    /// Added to what the login shell gives.
    pub env: Vec<(String, String)>,
    /// Taken from it.
    pub unset: Vec<String>,
    /// An absolute path of the distro.
    pub cwd: String,
    /// Whether it gets a standard input.
    pub stdin: bool,
    /// Whether its standard error is read here (else dropped in the distro).
    pub stderr: bool,
    /// Whether it starts with `env` only, beside the `PATH` it is found by: nothing of the
    /// bridge's or the login shell's other variables.
    pub clean: bool,
}

/// Why nothing started.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum StartError {
    /// The bridge's stream ended: the bridge or its distro stopped.
    Gone,
    /// The bridge is of another protocol: it must be updated first.
    Outdated,
    /// The program is nowhere on the login shell's `PATH`.
    NotFound,
    /// The bridge already runs as many processes as it takes.
    Limit,
    /// The working folder is not there.
    Cwd,
    /// No answer in time.
    TimedOut,
    /// Any other code the bridge gave.
    Failed(String),
}

/// How a process ended.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Exit {
    Code(i32),
    /// Ended by this signal (15 after a stop, 9 when it did not leave in time).
    Signal(i32),
    /// The bridge's stream ended first: the bridge ended the process with itself.
    Gone,
}

impl Exit {
    pub fn success(self) -> bool {
        self == Self::Code(0)
    }
}

/// Starts processes in a bridge's distro, from anywhere in the app, while the bridge is served.
/// Cheap to clone. It outlives the stream: once the bridge is gone every start answers
/// [`StartError::Gone`].
#[derive(Clone, Debug)]
pub struct Processes {
    pub(super) ctl: mpsc::Sender<Ctl>,
    pub(super) rest: mpsc::Sender<Frame>,
    pub(super) next: Arc<AtomicU64>,
    pub(super) full: bool,
}

/// What a handle tells the task that serves the stream.
#[derive(Debug)]
pub(super) enum Ctl {
    Open(u64, Proc),
}

/// One process, as the serving task knows it.
#[derive(Debug)]
pub(super) struct Proc {
    out: mpsc::UnboundedSender<Vec<u8>>,
    err: Option<mpsc::UnboundedSender<Vec<u8>>>,
    /// Bytes of standard input the bridge still takes.
    credit: Arc<Semaphore>,
    started: Option<oneshot::Sender<Result<u32, String>>>,
    exit: watch::Sender<Option<Exit>>,
    /// Bytes handed to this side's readers and not yet said to be read.
    held: Arc<AtomicU64>,
}

/// A process running in the distro. Dropping it stops the process: its group gets SIGTERM, then
/// SIGKILL after [`bridge::STOP_GRACE`].
#[derive(Debug)]
pub struct Child {
    pid: u32,
    /// What the process reads; dropping it (or shutting it down) ends its input.
    pub stdin: Option<DuplexStream>,
    /// What it writes, in order; the end comes once it exited and all of it was read.
    pub stdout: Option<DuplexStream>,
    pub stderr: Option<DuplexStream>,
    ch: u64,
    exit: watch::Receiver<Option<Exit>>,
    rest: mpsc::Sender<Frame>,
}

impl Processes {
    /// Starts `start` and waits up to `wait` for the bridge to say it runs.
    pub async fn start(&self, start: Start, wait: Duration) -> Result<Child, StartError> {
        if !self.full {
            return Err(StartError::Outdated);
        }
        let ch = self.next.fetch_add(1, Ordering::Relaxed);
        let (stdin, wants_stderr) = (start.stdin, start.stderr);
        let frame = ProcStart {
            ch,
            argv: start.argv,
            env: start.env,
            unset: start.unset,
            cwd: start.cwd,
            stdin,
            stderr: wants_stderr,
            clean: start.clean,
        };
        if !frame.is_valid() || bridge::encode(&Frame::ProcStart(frame.clone())).is_none() {
            return Err(StartError::Failed(bridge::EXIT_ARGS.into()));
        }
        let (out, out_chunks) = mpsc::unbounded_channel();
        let (err, err_chunks) = mpsc::unbounded_channel();
        let credit = Arc::new(Semaphore::new(bridge::PROC_WINDOW));
        let (started, running) = oneshot::channel();
        let (exit, exited) = watch::channel(None);
        let held = Arc::new(AtomicU64::new(0));
        let proc = Proc {
            out,
            err: wants_stderr.then_some(err),
            credit: credit.clone(),
            started: Some(started),
            exit,
            held: held.clone(),
        };
        // Known to the serving task before the bridge can answer.
        self.ctl
            .send(Ctl::Open(ch, proc))
            .await
            .map_err(|_| StartError::Gone)?;
        self.rest
            .send(Frame::ProcStart(frame))
            .await
            .map_err(|_| StartError::Gone)?;
        let mut child = Child {
            pid: 0,
            stdin: None,
            stdout: None,
            stderr: None,
            ch,
            exit: exited,
            rest: self.rest.clone(),
        };
        // From here a failure drops `child`, which tells the bridge to stop whatever it started.
        child.pid = match tokio::time::timeout(wait, running).await {
            Err(_) => return Err(StartError::TimedOut),
            Ok(Err(_)) => return Err(StartError::Gone),
            Ok(Ok(Err(code))) => {
                return Err(match code.as_str() {
                    bridge::EXIT_NOT_FOUND => StartError::NotFound,
                    bridge::EXIT_LIMIT => StartError::Limit,
                    bridge::EXIT_CWD => StartError::Cwd,
                    _ => StartError::Failed(code),
                });
            }
            Ok(Ok(Ok(pid))) => pid,
        };
        let (reader, to_reader) = tokio::io::duplex(PIPE);
        tokio::spawn(output(ch, out_chunks, to_reader, self.rest.clone(), held.clone()));
        child.stdout = Some(reader);
        if wants_stderr {
            let (reader, to_reader) = tokio::io::duplex(PIPE);
            tokio::spawn(output(ch, err_chunks, to_reader, self.rest.clone(), held));
            child.stderr = Some(reader);
        }
        if stdin {
            let (writer, from_writer) = tokio::io::duplex(PIPE);
            tokio::spawn(input(ch, from_writer, credit, self.rest.clone()));
            child.stdin = Some(writer);
        }
        Ok(child)
    }

    /// Whether both are the handle of the same stream.
    pub fn same(&self, other: &Self) -> bool {
        self.ctl.same_channel(&other.ctl)
    }
}

impl Child {
    /// Its process id in the distro. It means nothing on this computer.
    pub fn pid(&self) -> u32 {
        self.pid
    }

    /// How it ended, once it did. Its output may still be waiting to be read.
    pub async fn wait(&mut self) -> Exit {
        loop {
            if let Some(exit) = *self.exit.borrow_and_update() {
                return exit;
            }
            if self.exit.changed().await.is_err() {
                return self.exit.borrow().unwrap_or(Exit::Gone);
            }
        }
    }

    /// How it ended, when it already has.
    pub fn exited(&self) -> Option<Exit> {
        *self.exit.borrow()
    }

    /// Asks the bridge to end it. Returns at once; [`Self::wait`] says when it is gone.
    pub fn stop(&self) {
        if self.exited().is_some() {
            return;
        }
        let frame = Frame::ProcStop { ch: self.ch };
        if let Err(mpsc::error::TrySendError::Full(frame)) = self.rest.try_send(frame) {
            // The queue is full of this stream's own traffic: the stop waits its turn.
            let rest = self.rest.clone();
            if let Ok(runtime) = tokio::runtime::Handle::try_current() {
                runtime.spawn(async move {
                    let _ = rest.send(frame).await;
                });
            }
        }
    }
}

impl Drop for Child {
    fn drop(&mut self) {
        self.stop();
    }
}

/// What one of a process's output streams carries to its reader: each chunk in order, and only
/// then the word that it was taken.
async fn output(
    ch: u64,
    mut chunks: mpsc::UnboundedReceiver<Vec<u8>>,
    mut to: DuplexStream,
    rest: mpsc::Sender<Frame>,
    held: Arc<AtomicU64>,
) {
    let mut reading = true;
    while let Some(chunk) = chunks.recv().await {
        // A reader that left takes nothing more, and the process must not stall for it: what it
        // writes from here is taken and dropped.
        if reading && to.write_all(&chunk).await.is_err() {
            reading = false;
        }
        let n = chunk.len() as u64;
        held.fetch_sub(n.min(held.load(Ordering::Relaxed)), Ordering::Relaxed);
        if rest.send(Frame::ProcAck { ch, n }).await.is_err() {
            return;
        }
    }
    // Dropping `to` is the end the reader sees.
}

/// What is written to a process's standard input, as frames the bridge has room for.
async fn input(ch: u64, mut from: DuplexStream, credit: Arc<Semaphore>, rest: mpsc::Sender<Frame>) {
    let mut chunk = vec![0u8; bridge::PROC_CHUNK];
    loop {
        let n = match from.read(&mut chunk).await {
            Ok(0) | Err(_) => break,
            Ok(n) => n,
        };
        // Waits while the bridge has a full window it did not write yet. Closed: the process
        // exited.
        match credit.acquire_many(n as u32).await {
            Ok(permits) => permits.forget(),
            Err(_) => return,
        }
        let data = chunk[..n].to_vec();
        if rest.send(Frame::ProcIn { ch, data }).await.is_err() {
            return;
        }
    }
    let _ = rest.send(Frame::ProcEof { ch }).await;
}

/// A connection a process of the distro opened to the app through the bridge's relay socket.
#[derive(Debug)]
pub struct Relayed {
    /// The word it named itself with. The app knows which of its own it gave out; anything else
    /// is dropped.
    pub token: String,
    /// Its bytes, both ways. Dropping it closes the connection in the distro.
    pub stream: DuplexStream,
    /// Who asks, as the bridge read it: for a question-only connection ([`Frame::RelayAsk`],
    /// `token` is then [`bridge::QUESTIONS_WORD`]), or for the chat's own CLI under one of the
    /// app's words ([`Frame::RelayChat`]). Its stream ends when the bridge no longer finds that
    /// chain.
    pub asker: Option<bridge::Asker>,
}

/// The serving task's side of the processes and relayed connections of one stream.
#[derive(Debug)]
pub(super) struct Streams {
    procs: HashMap<u64, Proc>,
    relays: HashMap<u64, mpsc::Sender<Vec<u8>>>,
    /// Who takes the relayed connections; none: each is closed at once.
    accepting: Option<mpsc::Sender<Relayed>>,
    rest: mpsc::Sender<Frame>,
    finished: mpsc::UnboundedSender<u64>,
    finishes: mpsc::UnboundedReceiver<u64>,
}

impl Streams {
    pub(super) fn new(rest: mpsc::Sender<Frame>, accepting: Option<mpsc::Sender<Relayed>>) -> Self {
        let (finished, finishes) = mpsc::unbounded_channel();
        Self {
            procs: HashMap::new(),
            relays: HashMap::new(),
            accepting,
            rest,
            finished,
            finishes,
        }
    }

    pub(super) fn ctl(&mut self, ctl: Ctl) {
        match ctl {
            Ctl::Open(ch, proc) => {
                self.procs.insert(ch, proc);
            }
        }
    }

    /// A relayed connection whose pump ended; pending while there is none.
    pub(super) async fn finished(&mut self) -> u64 {
        match self.finishes.recv().await {
            Some(ch) => ch,
            None => std::future::pending().await,
        }
    }

    pub(super) fn forget_relay(&mut self, ch: u64) {
        self.relays.remove(&ch);
    }

    /// Takes a frame of these families; gives back any other.
    pub(super) fn frame(&mut self, frame: Frame) -> Option<Frame> {
        match frame {
            Frame::ProcStarted { ch, pid } => {
                if let Some(started) = self.procs.get_mut(&ch).and_then(|p| p.started.take()) {
                    let _ = started.send(Ok(pid));
                }
            }
            Frame::ProcOut { ch, fd, data } => {
                let proc = self.procs.get(&ch)?;
                // A bridge that sends past the window it was given is not trusted with memory.
                let held = proc.held.fetch_add(data.len() as u64, Ordering::Relaxed) + data.len() as u64;
                if held > 2 * bridge::PROC_WINDOW as u64 {
                    self.end(ch, Exit::Gone);
                    let _ = self.rest.try_send(Frame::ProcStop { ch });
                    return None;
                }
                let n = data.len() as u64;
                let sent = match fd {
                    2 => proc.err.as_ref().is_some_and(|err| err.send(data).is_ok()),
                    _ => proc.out.send(data).is_ok(),
                };
                if !sent {
                    // Nobody reads that stream here: taken at once, so the process never stalls.
                    proc.held.fetch_sub(n, Ordering::Relaxed);
                    let _ = self.rest.try_send(Frame::ProcAck { ch, n });
                }
            }
            Frame::ProcAck { ch, n } => {
                if let Some(proc) = self.procs.get(&ch) {
                    let n = usize::try_from(n).unwrap_or(usize::MAX);
                    // Never past the window, whatever the bridge says.
                    let room = bridge::PROC_WINDOW.saturating_sub(proc.credit.available_permits());
                    proc.credit.add_permits(n.min(room));
                }
            }
            Frame::ProcExit {
                ch,
                code,
                signal,
                err,
            } => {
                let mut proc = self.procs.remove(&ch)?;
                match (proc.started.take(), err) {
                    (Some(started), err) => {
                        // It never ran, or ended before the app heard it started.
                        let _ = started.send(Err(err.unwrap_or_else(|| bridge::EXIT_FAILED.into())));
                    }
                    (None, _) => {
                        let exit = match (code, signal) {
                            (Some(code), _) => Exit::Code(code),
                            (None, Some(signal)) => Exit::Signal(signal),
                            (None, None) => Exit::Gone,
                        };
                        let _ = proc.exit.send(Some(exit));
                    }
                }
                // Nothing more to write to it; dropping its senders ends its readers after what
                // is already queued.
                proc.credit.close();
            }
            Frame::RelayOpen { ch, token } => self.open_relay(ch, token, None),
            Frame::RelayAsk { ch, asker } => self.open_relay(ch, bridge::QUESTIONS_WORD.into(), Some(asker)),
            Frame::RelayChat { ch, token, asker } => self.open_relay(ch, token, Some(asker)),
            Frame::RelayData { ch, data } => {
                // A connection that floods loses itself, as a hook's does.
                if self
                    .relays
                    .get(&ch)
                    .is_some_and(|chunks| chunks.try_send(data).is_err())
                {
                    self.relays.remove(&ch);
                    let _ = self.rest.try_send(Frame::RelayClose { ch });
                }
            }
            Frame::RelayClose { ch } => {
                self.relays.remove(&ch);
            }
            other => return Some(other),
        }
        None
    }

    fn open_relay(&mut self, ch: u64, token: String, asker: Option<bridge::Asker>) {
        let taken = self.relays.len() < bridge::MAX_RELAYS
            && !self.relays.contains_key(&ch)
            && self.accepting.as_ref().is_some_and(|accepting| {
                let (ours, theirs) = tokio::io::duplex(PIPE);
                let relayed = Relayed {
                    token,
                    stream: theirs,
                    asker,
                };
                if accepting.try_send(relayed).is_err() {
                    return false;
                }
                let (chunks, from_bridge) = mpsc::channel(64);
                self.relays.insert(ch, chunks);
                tokio::spawn(relay(
                    ch,
                    ours,
                    from_bridge,
                    self.rest.clone(),
                    self.finished.clone(),
                ));
                true
            });
        if !taken {
            let _ = self.rest.try_send(Frame::RelayClose { ch });
        }
    }

    fn end(&mut self, ch: u64, exit: Exit) {
        if let Some(mut proc) = self.procs.remove(&ch) {
            if let Some(started) = proc.started.take() {
                let _ = started.send(Err(bridge::EXIT_FAILED.into()));
            }
            let _ = proc.exit.send(Some(exit));
            proc.credit.close();
        }
    }
}

/// One relayed connection: the distro's bytes to whoever answers here, and the answers back in
/// chunks. Ends when either side is done.
async fn relay(
    ch: u64,
    ours: DuplexStream,
    mut from_bridge: mpsc::Receiver<Vec<u8>>,
    rest: mpsc::Sender<Frame>,
    finished: mpsc::UnboundedSender<u64>,
) {
    let (mut from_app, mut to_app) = tokio::io::split(ours);
    let mut chunk = vec![0u8; bridge::PROC_CHUNK];
    loop {
        tokio::select! {
            data = from_bridge.recv() => {
                // No sender: the distro's process left, or the stream ended.
                let Some(data) = data else { return };
                if to_app.write_all(&data).await.is_err() {
                    break;
                }
            }
            read = from_app.read(&mut chunk) => {
                let Ok(n @ 1..) = read else { break };
                if rest.send(Frame::RelayData { ch, data: chunk[..n].to_vec() }).await.is_err() {
                    return;
                }
            }
        }
    }
    let _ = rest.send(Frame::RelayClose { ch }).await;
    let _ = finished.send(ch);
}
