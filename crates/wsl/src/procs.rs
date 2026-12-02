//! The processes the app starts in this distro (docs/dev/wsl.md, E1): a chat's CLI, with its
//! standard streams carried over the stream to the app as the `proc.*` frames.
//!
//! Nothing starts that the app did not ask for with a [`ProcStart`]. Each process is a session of
//! its own (so a process group, with no terminal): a stop signals the whole group, SIGTERM and
//! then SIGKILL, and every process still running when the relay ends is killed with its group.
//! Output is read only as far as the app said it took it ([`bridge::PROC_WINDOW`]): a process
//! that prints without end waits at its own pipe.

use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::sync::{Notify, Semaphore, mpsc, watch};
use vults_protocol::bridge::{self, Frame, ProcStart};

use crate::Service;

pub type BoxRead = Pin<Box<dyn AsyncRead + Send>>;
pub type BoxWrite = Pin<Box<dyn AsyncWrite + Send>>;

/// How a process ended: its exit code, or the signal that ended it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Ended {
    pub code: Option<i32>,
    pub signal: Option<i32>,
}

/// A started process, for as long as it is kept: dropping it kills its whole group.
pub trait Control: Send {
    /// Resolves once the process itself exited. Safe to drop mid-wait and ask again.
    fn wait(&mut self) -> Pin<Box<dyn Future<Output = Ended> + Send + '_>>;
    /// SIGTERM to its group, or SIGKILL when `kill`.
    fn signal(&mut self, kill: bool);
}

/// What a start gives.
pub struct Spawned {
    pub pid: u32,
    pub stdin: Option<BoxWrite>,
    pub stdout: BoxRead,
    pub stderr: Option<BoxRead>,
    pub control: Box<dyn Control>,
}

impl std::fmt::Debug for Spawned {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Spawned")
            .field("pid", &self.pid)
            .finish_non_exhaustive()
    }
}

/// The start itself, prepared off the relay's task ([`Service::prepare`]) and run on it.
pub type Spawn = Box<dyn FnOnce() -> Result<Spawned, &'static str> + Send>;

/// After a process exited, how long its pipes are still read with nothing coming: something it
/// started and left running may hold them open for ever.
const DRAIN: Duration = Duration::from_secs(2);

/// One process, as the relay's loop knows it.
pub(crate) struct Handle {
    input: mpsc::UnboundedSender<Option<Vec<u8>>>,
    /// Bytes of input queued here and not written to the process yet.
    queued: Arc<AtomicUsize>,
    /// Bytes of output the app still takes.
    credit: Arc<Semaphore>,
    stop: Arc<Notify>,
}

impl Handle {
    /// Bytes for its standard input. False when the app sent more than the window it was given:
    /// the process is then stopped.
    pub(crate) fn input(&self, data: Vec<u8>) -> bool {
        let queued = self.queued.fetch_add(data.len(), Ordering::Relaxed) + data.len();
        if queued > 2 * bridge::PROC_WINDOW {
            self.stop();
            return false;
        }
        let _ = self.input.send(Some(data));
        true
    }

    pub(crate) fn eof(&self) {
        let _ = self.input.send(None);
    }

    /// The app took `n` more bytes of output.
    pub(crate) fn ack(&self, n: u64) {
        let n = usize::try_from(n).unwrap_or(usize::MAX);
        // Never past the window, whatever the app says.
        let room = bridge::PROC_WINDOW.saturating_sub(self.credit.available_permits());
        self.credit.add_permits(n.min(room));
    }

    pub(crate) fn stop(&self) {
        // Kept until the task looks: a stop that comes before the process started still ends it.
        self.stop.notify_one();
    }
}

/// Starts `start` and carries its streams until it exits. Returns its channel once the app was
/// told how it ended.
pub(crate) fn start(
    start: ProcStart,
    service: Arc<dyn Service>,
    out: mpsc::Sender<Frame>,
    grace: Duration,
) -> (Handle, impl Future<Output = u64> + Send) {
    let (input, inputs) = mpsc::unbounded_channel();
    let handle = Handle {
        input,
        queued: Arc::default(),
        credit: Arc::new(Semaphore::new(bridge::PROC_WINDOW)),
        stop: Arc::default(),
    };
    let task = run(
        start,
        service,
        out,
        inputs,
        handle.queued.clone(),
        handle.credit.clone(),
        handle.stop.clone(),
        grace,
    );
    (handle, task)
}

/// Why a start never ran, as the frame that says so.
pub(crate) fn refused(ch: u64, code: &str) -> Frame {
    Frame::ProcExit {
        ch,
        code: None,
        signal: None,
        err: Some(code.into()),
    }
}

#[allow(clippy::too_many_arguments)]
async fn run(
    start: ProcStart,
    service: Arc<dyn Service>,
    out: mpsc::Sender<Frame>,
    mut inputs: mpsc::UnboundedReceiver<Option<Vec<u8>>>,
    queued: Arc<AtomicUsize>,
    credit: Arc<Semaphore>,
    stop: Arc<Notify>,
    grace: Duration,
) -> u64 {
    let ch = start.ch;
    // The login shell may have to be asked first, and files are looked at: off this task.
    let prepared = tokio::task::spawn_blocking(move || service.prepare(start)).await;
    // The start itself on this task: what ties the process's life to the bridge's is tied to the
    // thread that started it, and only the runtime's own threads live as long as the bridge.
    let spawned = match prepared {
        Ok(Ok(spawn)) => spawn(),
        Ok(Err(code)) => Err(code),
        Err(_) => Err(bridge::EXIT_FAILED),
    };
    let spawned = match spawned {
        Ok(spawned) => spawned,
        Err(code) => {
            let _ = out.send(refused(ch, code)).await;
            return ch;
        }
    };
    let mut control = spawned.control;
    if out
        .send(Frame::ProcStarted { ch, pid: spawned.pid })
        .await
        .is_err()
    {
        return ch;
    }
    let (exited, has_exited) = watch::channel(false);
    let stdout = pump(ch, 1, spawned.stdout, &credit, &out, has_exited.clone());
    let stderr = async {
        if let Some(stderr) = spawned.stderr {
            pump(ch, 2, stderr, &credit, &out, has_exited.clone()).await;
        }
    };
    let pumps = async { tokio::join!(stdout, stderr) };
    let feed = feed(ch, spawned.stdin, &mut inputs, &queued, &out);
    tokio::pin!(pumps, feed);
    let (mut pumped, mut fed) = (false, false);
    // Once the app asked for the end: when SIGKILL follows SIGTERM.
    let mut kill_at: Option<tokio::time::Instant> = None;
    let mut killed = false;
    let ended = loop {
        tokio::select! {
            ended = control.wait() => break ended,
            _ = &mut pumps, if !pumped => pumped = true,
            () = &mut feed, if !fed => fed = true,
            () = stop.notified(), if kill_at.is_none() => {
                control.signal(false);
                kill_at = Some(tokio::time::Instant::now() + grace);
                // Whatever it still prints is nobody's: the pumps stop taking it.
                credit.close();
            }
            () = sleep_until(kill_at), if !killed => {
                control.signal(true);
                killed = true;
            }
        }
    };
    let _ = exited.send(true);
    // Its group goes with it, as a CLI's job does on Windows: a command it left running does not
    // outlive it, nor hold its pipes open.
    control.signal(true);
    // What it wrote before it left is still the app's to read, in order, before its exit.
    if !pumped {
        tokio::select! {
            _ = &mut pumps => {}
            // A stop while the app reads the rest drops the rest.
            () = stop.notified(), if kill_at.is_none() => credit.close(),
        }
    }
    drop(control);
    let _ = out
        .send(Frame::ProcExit {
            ch,
            code: ended.code,
            signal: ended.signal,
            err: None,
        })
        .await;
    ch
}

async fn sleep_until(at: Option<tokio::time::Instant>) {
    match at {
        Some(at) => tokio::time::sleep_until(at).await,
        None => std::future::pending().await,
    }
}

/// One output stream of a process, as frames, each sent only once the app has room for it.
async fn pump(
    ch: u64,
    fd: u8,
    mut from: BoxRead,
    credit: &Semaphore,
    out: &mpsc::Sender<Frame>,
    mut exited: watch::Receiver<bool>,
) {
    let mut chunk = vec![0u8; bridge::PROC_CHUNK];
    loop {
        let read = if *exited.borrow() {
            match tokio::time::timeout(DRAIN, from.read(&mut chunk)).await {
                Ok(read) => read,
                Err(_) => return,
            }
        } else {
            tokio::select! {
                read = from.read(&mut chunk) => read,
                _ = exited.changed() => continue,
            }
        };
        let n = match read {
            Ok(0) | Err(_) => return,
            Ok(n) => n,
        };
        // Waits here, with the process's pipe filling behind it, while the app has a whole
        // window it did not read. Closed: the process was stopped.
        match credit.acquire_many(n as u32).await {
            Ok(permits) => permits.forget(),
            Err(_) => return,
        }
        let data = chunk[..n].to_vec();
        if out.send(Frame::ProcOut { ch, fd, data }).await.is_err() {
            return;
        }
    }
}

/// What the app sends for a process's standard input, written in order; each piece written is
/// said to the app, which then may send as much again.
async fn feed(
    ch: u64,
    stdin: Option<BoxWrite>,
    inputs: &mut mpsc::UnboundedReceiver<Option<Vec<u8>>>,
    queued: &AtomicUsize,
    out: &mpsc::Sender<Frame>,
) {
    let Some(mut stdin) = stdin else { return };
    while let Some(Some(data)) = inputs.recv().await {
        let n = data.len();
        let written = stdin.write_all(&data).await.is_ok() && stdin.flush().await.is_ok();
        queued.fetch_sub(n.min(queued.load(Ordering::Relaxed)), Ordering::Relaxed);
        // A process that closed its input takes no more: the rest is dropped as it comes.
        if !written {
            break;
        }
        if out.send(Frame::ProcAck { ch, n: n as u64 }).await.is_err() {
            return;
        }
    }
    // Dropping `stdin` is the end the process reads.
}

/// Starts the program for real: a session of its own, the given environment and nothing else.
#[cfg(unix)]
pub fn spawn(
    program: &std::path::Path,
    args: &[String],
    env: &[(std::ffi::OsString, std::ffi::OsString)],
    cwd: &std::path::Path,
    stdin: bool,
    stderr: bool,
) -> Result<Spawned, &'static str> {
    use std::process::Stdio;
    let mut command = tokio::process::Command::new(program);
    command
        .args(args)
        .env_clear()
        .envs(env.iter().map(|(k, v)| (k, v)))
        .current_dir(cwd)
        .stdin(if stdin { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped())
        .stderr(if stderr { Stdio::piped() } else { Stdio::null() });
    // SAFETY: `setsid` and `prctl` are async-signal-safe and touch nothing of this process's
    // memory.
    unsafe {
        command.pre_exec(|| {
            // A session of its own: a process group to signal whole, and no terminal.
            libc::setsid();
            // And gone with the bridge even when the bridge is killed with no chance to signal.
            #[cfg(target_os = "linux")]
            libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL);
            Ok(())
        });
    }
    let mut child = command.spawn().map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => bridge::EXIT_NOT_FOUND,
        _ => bridge::EXIT_FAILED,
    })?;
    let pid = child.id().ok_or(bridge::EXIT_FAILED)?;
    let stdout: BoxRead = Box::pin(child.stdout.take().ok_or(bridge::EXIT_FAILED)?);
    let stdin = child.stdin.take().map(|s| Box::pin(s) as BoxWrite);
    let stderr = child.stderr.take().map(|s| Box::pin(s) as BoxRead);
    Ok(Spawned {
        pid,
        stdin,
        stdout,
        stderr,
        control: Box::new(Group {
            child,
            group: libc::pid_t::try_from(pid).ok(),
        }),
    })
}

/// A process started by [`spawn`], with the group it leads.
#[cfg(unix)]
struct Group {
    child: tokio::process::Child,
    group: Option<libc::pid_t>,
}

#[cfg(unix)]
impl Group {
    fn kill(&self, signal: libc::c_int) {
        if let Some(group) = self.group.filter(|group| *group > 1) {
            // SAFETY: a signal to the process group this bridge made for the process.
            unsafe { libc::kill(-group, signal) };
        }
    }
}

#[cfg(unix)]
impl Control for Group {
    fn wait(&mut self) -> Pin<Box<dyn Future<Output = Ended> + Send + '_>> {
        Box::pin(async move {
            use std::os::unix::process::ExitStatusExt;
            match self.child.wait().await {
                Ok(status) => Ended {
                    code: status.code(),
                    signal: status.signal(),
                },
                Err(_) => Ended::default(),
            }
        })
    }

    fn signal(&mut self, kill: bool) {
        self.kill(if kill { libc::SIGKILL } else { libc::SIGTERM });
    }
}

#[cfg(unix)]
impl Drop for Group {
    fn drop(&mut self) {
        // The group, exited leader or not: what it started must not stay. Its number names no
        // other group this soon after its leader.
        self.kill(libc::SIGKILL);
        let _ = self.child.start_kill();
    }
}
