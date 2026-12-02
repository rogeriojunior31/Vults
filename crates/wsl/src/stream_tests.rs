//! The app's end and the bridge, joined by two pipes in memory, with processes that are tasks:
//! what a process's streams, a stop, the limits and a relayed connection do across the whole
//! path, with no distro. The real processes are in `tests/process.rs` (Linux).

use std::collections::HashMap;
use std::future::Future;
use std::pin::Pin;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt, DuplexStream};
use tokio::sync::{mpsc, watch};
use tokio::time::{Instant, timeout};
use vults_ipc::Incoming;
use vults_ipc::bridge::{Exit, Frames, Processes, Read, Relayed, Start, StartError};
use vults_protocol::MachineId;
use vults_protocol::bridge::{self, Frame, Hello, ProcStart, Welcome};

use crate::procs::{Control, Ended, Spawn, Spawned};
use crate::{Accepted, Config, Listener, Service, Stop, run};

const SOON: Duration = Duration::from_secs(10);

/// Processes that are tasks, named by their program: what the distro's would do, in memory.
#[derive(Default)]
struct Programs {
    next_pid: AtomicU32,
    /// What became of each process started: the signals its group got, in order.
    signals: Arc<Mutex<HashMap<u32, Vec<&'static str>>>>,
    /// What each start was asked with.
    starts: Mutex<Vec<ProcStart>>,
}

struct Task {
    pid: u32,
    ended: watch::Receiver<Option<Ended>>,
    signal: mpsc::UnboundedSender<bool>,
    signals: Arc<Mutex<HashMap<u32, Vec<&'static str>>>>,
}

impl Task {
    fn note(&self, what: &'static str) {
        self.signals
            .lock()
            .unwrap()
            .entry(self.pid)
            .or_default()
            .push(what);
    }
}

impl Control for Task {
    fn wait(&mut self) -> Pin<Box<dyn Future<Output = Ended> + Send + '_>> {
        Box::pin(async move {
            loop {
                if let Some(ended) = *self.ended.borrow_and_update() {
                    return ended;
                }
                if self.ended.changed().await.is_err() {
                    return Ended::default();
                }
            }
        })
    }

    fn signal(&mut self, kill: bool) {
        self.note(if kill { "kill" } else { "term" });
        let _ = self.signal.send(kill);
    }
}

impl Drop for Task {
    fn drop(&mut self) {
        self.note("dropped");
        let _ = self.signal.send(true);
    }
}

/// The bytes a flood writes: every byte's place can be told from its value and its neighbours.
fn pattern(len: usize) -> Vec<u8> {
    (0..len).map(|i| (i % 251) as u8).collect()
}

impl Service for Programs {
    fn answer(
        &self,
        _op: &str,
        _v: u32,
        _args: serde_json::Value,
    ) -> Result<serde_json::Value, &'static str> {
        Err(bridge::ERR_UNSUPPORTED)
    }

    fn prepare(&self, start: ProcStart) -> Result<Spawn, &'static str> {
        self.starts.lock().unwrap().push(start.clone());
        let program = start.argv[0].clone();
        if !["cat", "both", "flood", "sleep", "stubborn", "env"].contains(&program.as_str()) {
            return Err(bridge::EXIT_NOT_FOUND);
        }
        if start.cwd == "/gone" {
            return Err(bridge::EXIT_CWD);
        }
        let pid = 1000 + self.next_pid.fetch_add(1, Ordering::Relaxed);
        let signals = self.signals.clone();
        Ok(Box::new(move || {
            let (stdin, mut from_app) = tokio::io::duplex(64 * 1024);
            let (mut to_out, stdout) = tokio::io::duplex(64 * 1024);
            let (mut to_err, stderr) = tokio::io::duplex(64 * 1024);
            let (ended, has_ended) = watch::channel(None);
            let (signal, mut signalled) = mpsc::unbounded_channel();
            let code = |code| Ended {
                code: Some(code),
                signal: None,
            };
            let by = |signal| Ended {
                code: None,
                signal: Some(signal),
            };
            let argv = start.argv.clone();
            let said = format!("{}\n{:?}\n", start.cwd, start.env);
            tokio::spawn(async move {
                let body = async {
                    match program.as_str() {
                        "cat" => {
                            let mut chunk = [0u8; 8192];
                            while let Ok(n @ 1..) = from_app.read(&mut chunk).await {
                                if to_out.write_all(&chunk[..n]).await.is_err() {
                                    break;
                                }
                            }
                            code(0)
                        }
                        "both" => {
                            let _ = to_out.write_all(b"to out\n").await;
                            let _ = to_err.write_all(b"to err\n").await;
                            code(3)
                        }
                        "flood" => {
                            let len: usize = argv[1].parse().unwrap();
                            let _ = to_out.write_all(&pattern(len)).await;
                            code(0)
                        }
                        "env" => {
                            let _ = to_out.write_all(said.as_bytes()).await;
                            code(0)
                        }
                        _ => std::future::pending().await,
                    }
                };
                tokio::pin!(body);
                let how = loop {
                    tokio::select! {
                        how = &mut body => break how,
                        kill = signalled.recv() => match kill {
                            // One that does not leave when asked only leaves when killed.
                            Some(false) if program == "stubborn" => {}
                            Some(false) => break by(15),
                            Some(true) | None => break by(9),
                        },
                    }
                };
                let _ = ended.send(Some(how));
            });
            Ok(Spawned {
                pid,
                stdin: start.stdin.then(|| Box::pin(stdin) as _),
                stdout: Box::pin(stdout),
                stderr: start.stderr.then(|| Box::pin(stderr) as _),
                control: Box::new(Task {
                    pid,
                    ended: has_ended,
                    signal,
                    signals,
                }),
            })
        }))
    }
}

/// Hooks and relayed connections arrive on channels instead of sockets.
struct Sockets {
    hooks: mpsc::Receiver<DuplexStream>,
    relays: mpsc::Receiver<(DuplexStream, Option<crate::Asking>)>,
}

impl Listener for Sockets {
    type Conn = DuplexStream;

    async fn accept(&mut self) -> Option<Accepted<DuplexStream>> {
        tokio::select! {
            hook = self.hooks.recv() => hook.map(Accepted::Hook),
            Some((relay, asking)) = self.relays.recv() => Some(Accepted::Relay(relay, asking)),
        }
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

/// A bridge and the app's end of its stream, both whole.
struct Joined {
    processes: Processes,
    programs: Arc<Programs>,
    hooks: mpsc::Sender<DuplexStream>,
    relays: mpsc::Sender<(DuplexStream, Option<crate::Asking>)>,
    incoming: mpsc::Receiver<Incoming>,
    relayed: mpsc::Receiver<Relayed>,
    bridge: tokio::task::JoinHandle<Stop>,
    app: tokio::task::JoinHandle<vults_ipc::bridge::End>,
}

async fn joined(config: Config) -> Joined {
    let (to_bridge, from_app) = tokio::io::duplex(256 * 1024);
    let (to_app, from_bridge) = tokio::io::duplex(256 * 1024);
    let (hooks, hook_conns) = mpsc::channel(64);
    let (relays, relay_conns) = mpsc::channel(64);
    let programs = Arc::new(Programs::default());
    let listener = Sockets {
        hooks: hook_conns,
        relays: relay_conns,
    };
    let bridge = tokio::spawn(run(from_app, to_app, listener, hello(), programs.clone(), config));
    let mut app = vults_ipc::bridge::connect(from_bridge, to_bridge, SOON)
        .await
        .unwrap();
    let processes = app.processes();
    let relayed = app.relayed().unwrap();
    let (tx, incoming) = mpsc::channel(64);
    let app = tokio::spawn(app.serve(MachineId::wsl("Ubuntu").unwrap(), tx));
    Joined {
        processes,
        programs,
        hooks,
        relays,
        incoming,
        relayed,
        bridge,
        app,
    }
}

fn start(argv: &[&str]) -> Start {
    Start {
        argv: argv.iter().map(|a| a.to_string()).collect(),
        cwd: "/home/ana/site".into(),
        stdin: true,
        stderr: true,
        ..Start::default()
    }
}

async fn all(stream: &mut DuplexStream) -> Vec<u8> {
    let mut bytes = Vec::new();
    timeout(SOON, stream.read_to_end(&mut bytes))
        .await
        .expect("the end in time")
        .unwrap();
    bytes
}

#[tokio::test]
async fn what_is_written_to_a_process_reaches_it_and_what_it_writes_comes_back_in_order() {
    let j = joined(Config::default()).await;
    let mut cat = j.processes.start(start(&["cat"]), SOON).await.unwrap();
    assert!(cat.pid() >= 1000);
    let mut stdin = cat.stdin.take().unwrap();
    let mut stdout = cat.stdout.take().unwrap();
    // A line, answered before the next one is sent: nothing waits in a buffer for more.
    stdin.write_all(b"{\"type\":\"user\"}\n").await.unwrap();
    let mut line = [0u8; 16];
    timeout(SOON, stdout.read_exact(&mut line))
        .await
        .unwrap()
        .unwrap();
    assert_eq!(&line, b"{\"type\":\"user\"}\n");
    // Then much more than a chunk and than a window, with bytes that are no text.
    let big = pattern(3 * bridge::PROC_WINDOW + 4321);
    let written = {
        let big = big.clone();
        tokio::spawn(async move {
            stdin.write_all(&big).await.unwrap();
            // Dropping it is the end the process reads.
        })
    };
    let back = all(&mut stdout).await;
    written.await.unwrap();
    assert_eq!(back.len(), big.len());
    assert!(back == big, "the bytes came back changed or out of order");
    assert_eq!(timeout(SOON, cat.wait()).await.unwrap(), Exit::Code(0));
}

#[tokio::test]
async fn both_streams_arrive_whole_before_the_exit_and_each_on_its_own() {
    let j = joined(Config::default()).await;
    let mut both = j.processes.start(start(&["both"]), SOON).await.unwrap();
    let mut stdout = both.stdout.take().unwrap();
    let mut stderr = both.stderr.take().unwrap();
    assert_eq!(all(&mut stdout).await, b"to out\n");
    assert_eq!(all(&mut stderr).await, b"to err\n");
    assert_eq!(timeout(SOON, both.wait()).await.unwrap(), Exit::Code(3));
    // Asked for no standard error: nothing of it crosses, and no stream stands for it.
    let quiet = Start {
        stderr: false,
        stdin: false,
        ..start(&["both"])
    };
    let mut quiet = j.processes.start(quiet, SOON).await.unwrap();
    assert!(quiet.stderr.is_none() && quiet.stdin.is_none());
    assert_eq!(all(quiet.stdout.as_mut().unwrap()).await, b"to out\n");
    assert_eq!(timeout(SOON, quiet.wait()).await.unwrap(), Exit::Code(3));
}

#[tokio::test]
async fn a_start_carries_its_folder_and_environment_and_says_why_it_did_not_run() {
    let j = joined(Config::default()).await;
    let asked = Start {
        env: vec![("VULTS_ZECA".into(), "1".into())],
        unset: vec!["DISPLAY".into()],
        ..start(&["env", "--flag", "two words"])
    };
    let mut env = j.processes.start(asked, SOON).await.unwrap();
    let said = String::from_utf8(all(env.stdout.as_mut().unwrap()).await).unwrap();
    assert_eq!(said, "/home/ana/site\n[(\"VULTS_ZECA\", \"1\")]\n");
    // What the bridge was asked: every argument whole, in order.
    let starts = j.programs.starts.lock().unwrap().clone();
    assert_eq!(starts[0].argv, ["env", "--flag", "two words"]);
    assert_eq!(starts[0].unset, ["DISPLAY"]);
    assert_eq!(
        j.processes
            .start(start(&["no-such-cli"]), SOON)
            .await
            .unwrap_err(),
        StartError::NotFound
    );
    let gone = Start {
        cwd: "/gone".into(),
        ..start(&["cat"])
    };
    assert_eq!(j.processes.start(gone, SOON).await.unwrap_err(), StartError::Cwd);
    // Not a start at all: refused here, and the bridge is asked nothing.
    let before = j.programs.starts.lock().unwrap().len();
    for bad in [
        Start {
            cwd: r"C:\site".into(),
            ..start(&["cat"])
        },
        Start {
            argv: Vec::new(),
            ..start(&["cat"])
        },
    ] {
        assert_eq!(
            j.processes.start(bad, SOON).await.unwrap_err(),
            StartError::Failed(bridge::EXIT_ARGS.into())
        );
    }
    assert_eq!(j.programs.starts.lock().unwrap().len(), before);
}

#[tokio::test]
async fn a_stop_asks_first_and_kills_what_does_not_leave() {
    let config = Config {
        stop_grace: Duration::from_millis(150),
        ..Config::default()
    };
    let j = joined(config).await;
    let mut sleep = j.processes.start(start(&["sleep"]), SOON).await.unwrap();
    sleep.stop();
    assert_eq!(timeout(SOON, sleep.wait()).await.unwrap(), Exit::Signal(15));
    let mut stubborn = j.processes.start(start(&["stubborn"]), SOON).await.unwrap();
    let asked = Instant::now();
    stubborn.stop();
    assert_eq!(timeout(SOON, stubborn.wait()).await.unwrap(), Exit::Signal(9));
    assert!(
        asked.elapsed() >= Duration::from_millis(150),
        "killed before its grace"
    );
    let signals = j.programs.signals.lock().unwrap().clone();
    assert_eq!(signals[&sleep.pid()][0], "term");
    assert_eq!(signals[&stubborn.pid()][..2], ["term", "kill"]);
    // Dropping the handle is a stop too.
    let dropped = j.processes.start(start(&["sleep"]), SOON).await.unwrap();
    let pid = dropped.pid();
    drop(dropped);
    let gone = async {
        while !j.programs.signals.lock().unwrap().contains_key(&pid) {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    };
    timeout(SOON, gone).await.expect("stopped when dropped");
}

#[tokio::test]
async fn only_so_many_run_at_once_and_a_place_frees_when_one_ends() {
    let config = Config {
        max_processes: 2,
        ..Config::default()
    };
    let j = joined(config).await;
    let mut first = j.processes.start(start(&["sleep"]), SOON).await.unwrap();
    let _second = j.processes.start(start(&["sleep"]), SOON).await.unwrap();
    assert_eq!(
        j.processes.start(start(&["sleep"]), SOON).await.unwrap_err(),
        StartError::Limit
    );
    first.stop();
    timeout(SOON, first.wait()).await.unwrap();
    // The bridge forgets it right after it said so: asked again until then.
    let third = async {
        loop {
            match j.processes.start(start(&["sleep"]), SOON).await {
                Ok(child) => return child,
                Err(StartError::Limit) => tokio::time::sleep(Duration::from_millis(10)).await,
                Err(other) => panic!("{other:?}"),
            }
        }
    };
    timeout(SOON, third).await.expect("a place freed");
}

#[tokio::test]
async fn a_flood_nobody_reads_stops_at_one_window_and_holds_no_hook_and_no_heartbeat() {
    let mut j = joined(Config::default()).await;
    // Sixteen windows of output, and the app reads none of it.
    let len = 16 * bridge::PROC_WINDOW;
    let mut flood = j
        .processes
        .start(start(&["flood", &len.to_string()]), SOON)
        .await
        .unwrap();
    tokio::time::sleep(Duration::from_millis(300)).await;
    // A hook's request crosses and is acknowledged while the flood stands still.
    let asked = Instant::now();
    let (mut hook, bridge_end) = tokio::io::duplex(64 * 1024);
    j.hooks.send(bridge_end).await.unwrap();
    let line = format!(
        r#"{{"kind":"event","v":{},"id":"card","agent":"claude","event":"PermissionRequest","wants_reply":true,"payload":{{}}}}"#,
        vults_protocol::VERSION
    );
    hook.write_all(format!("{line}\n").as_bytes()).await.unwrap();
    let Some(Incoming::Request { reply, .. }) = timeout(SOON, j.incoming.recv()).await.unwrap() else {
        panic!("a request")
    };
    assert!(reply.ack());
    let mut ack = Vec::new();
    while ack.last() != Some(&b'\n') {
        ack.push(timeout(SOON, hook.read_u8()).await.unwrap().unwrap());
    }
    let took = asked.elapsed();
    assert!(String::from_utf8_lossy(&ack).contains("waiting"));
    // The bound: a hook frame waits behind one frame of a stream at most (44 KiB). Here both
    // ends are in memory and that is well under a millisecond; the test allows 500 ms, inside
    // the acknowledgement's 800 ms, so a busy machine does not fail it.
    assert!(took < Duration::from_millis(500), "the card took {took:?}");
    // Now it is read: all of it arrives, in order, and only then the exit.
    let back = all(flood.stdout.as_mut().unwrap()).await;
    assert!(back == pattern(len), "{} of {len} bytes, or changed", back.len());
    assert_eq!(timeout(SOON, flood.wait()).await.unwrap(), Exit::Code(0));
}

/// The bridge alone, with the test as the app: what it sends without being told it was read.
struct RawApp {
    frames: Frames<DuplexStream>,
    to_bridge: DuplexStream,
}

impl RawApp {
    async fn send(&mut self, frame: Frame) {
        self.to_bridge
            .write_all(&bridge::encode(&frame).unwrap())
            .await
            .unwrap();
    }

    async fn hear(&mut self, wait: Duration) -> Option<Frame> {
        match timeout(wait, self.frames.next()).await {
            Ok(Read::Frame(frame)) => Some(frame),
            Ok(other) => panic!("not a frame: {other:?}"),
            Err(_) => None,
        }
    }
}

async fn raw(config: Config) -> (RawApp, Arc<Programs>, tokio::task::JoinHandle<Stop>) {
    let (to_bridge, from_app) = tokio::io::duplex(256 * 1024);
    let (to_app, from_bridge) = tokio::io::duplex(4 * 1024 * 1024);
    let (_hooks, hook_conns) = mpsc::channel::<DuplexStream>(1);
    let programs = Arc::new(Programs::default());
    let running = tokio::spawn(run(
        from_app,
        to_app,
        hook_conns,
        hello(),
        programs.clone(),
        config,
    ));
    let mut app = RawApp {
        frames: Frames::new(from_bridge),
        to_bridge,
    };
    assert!(matches!(app.hear(SOON).await, Some(Frame::Hello(_))));
    app.send(Frame::Welcome(Welcome {
        magic: bridge::MAGIC.into(),
        speak: bridge::VERSION,
        app: "test".into(),
    }))
    .await;
    // The hook channel's sender is dropped: the bridge then listens for none, and runs on.
    (app, programs, running)
}

fn proc_start(ch: u64, argv: &[&str]) -> Frame {
    Frame::ProcStart(ProcStart {
        ch,
        argv: argv.iter().map(|a| a.to_string()).collect(),
        cwd: "/w".into(),
        stdin: true,
        stderr: true,
        ..ProcStart::default()
    })
}

#[tokio::test]
async fn the_bridge_sends_one_window_and_no_more_until_the_app_says_it_read() {
    let (mut app, _programs, _running) = raw(Config::default()).await;
    let len = 4 * bridge::PROC_WINDOW;
    app.send(proc_start(7, &["flood", &len.to_string()])).await;
    assert!(matches!(
        app.hear(SOON).await,
        Some(Frame::ProcStarted { ch: 7, .. })
    ));
    // What it sends unasked: one window, less what the next chunk it read would overflow by, in
    // chunks no larger than allowed. Then nothing, however long the app waits.
    let window = async |app: &mut RawApp| {
        let mut got = 0usize;
        while got + bridge::PROC_CHUNK <= bridge::PROC_WINDOW {
            match app.hear(SOON).await {
                Some(Frame::ProcOut { ch: 7, fd: 1, data }) => {
                    assert!(data.len() <= bridge::PROC_CHUNK);
                    got += data.len();
                }
                other => panic!("unexpected: {other:?}"),
            }
        }
        while let Some(frame) = app.hear(Duration::from_millis(300)).await {
            let Frame::ProcOut { data, .. } = frame else {
                panic!("unexpected: {frame:?}")
            };
            got += data.len();
        }
        got
    };
    let got = window(&mut app).await;
    assert!(got <= bridge::PROC_WINDOW, "{got}");
    // The heartbeat is answered meanwhile.
    let asked = Instant::now();
    app.send(Frame::Ping { n: 9 }).await;
    assert_eq!(app.hear(SOON).await, Some(Frame::Pong { n: 9 }));
    assert!(asked.elapsed() < Duration::from_millis(500));
    // Saying more than was sent opens no more than a window.
    app.send(Frame::ProcAck { ch: 7, n: u64::MAX }).await;
    let more = window(&mut app).await;
    assert!(more <= bridge::PROC_WINDOW, "{more}");
}

#[tokio::test]
async fn a_start_that_is_none_or_one_too_many_is_answered_and_starts_nothing() {
    let config = Config {
        max_processes: 1,
        ..Config::default()
    };
    let (mut app, programs, _running) = raw(config).await;
    let exit_err = |frame: Option<Frame>| match frame {
        Some(Frame::ProcExit { ch, err, .. }) => (ch, err.unwrap()),
        other => panic!("unexpected: {other:?}"),
    };
    // A folder that is no path of the distro: the app's own check is not the only one.
    app.send(Frame::ProcStart(ProcStart {
        ch: 1,
        argv: vec!["cat".into()],
        cwd: "relative".into(),
        ..ProcStart::default()
    }))
    .await;
    assert_eq!(exit_err(app.hear(SOON).await), (1, bridge::EXIT_ARGS.into()));
    app.send(proc_start(2, &["sleep"])).await;
    assert!(matches!(
        app.hear(SOON).await,
        Some(Frame::ProcStarted { ch: 2, .. })
    ));
    app.send(proc_start(3, &["sleep"])).await;
    assert_eq!(exit_err(app.hear(SOON).await), (3, bridge::EXIT_LIMIT.into()));
    // The number of one that runs, used again: ignored, and the one running stays.
    app.send(proc_start(2, &["cat"])).await;
    assert_eq!(app.hear(Duration::from_millis(150)).await, None);
    assert_eq!(programs.starts.lock().unwrap().len(), 1);
    // Frames for a process that is not there break nothing.
    app.send(Frame::ProcIn {
        ch: 99,
        data: b"x".to_vec(),
    })
    .await;
    app.send(Frame::ProcStop { ch: 99 }).await;
    app.send(Frame::Ping { n: 1 }).await;
    assert_eq!(app.hear(SOON).await, Some(Frame::Pong { n: 1 }));
}

#[tokio::test]
async fn more_input_than_the_window_allows_stops_the_process() {
    let (mut app, programs, _running) = raw(Config::default()).await;
    app.send(proc_start(1, &["sleep"])).await;
    let Some(Frame::ProcStarted { pid, .. }) = app.hear(SOON).await else {
        panic!("started")
    };
    // It reads nothing, and the app ignores that it was told so.
    for _ in 0..(3 * bridge::PROC_WINDOW / bridge::PROC_CHUNK) {
        app.send(Frame::ProcIn {
            ch: 1,
            data: vec![0; bridge::PROC_CHUNK],
        })
        .await;
    }
    let ended = async {
        loop {
            if let Some(Frame::ProcExit { ch: 1, signal, .. }) = app.hear(SOON).await {
                return signal;
            }
        }
    };
    assert_eq!(timeout(SOON, ended).await.unwrap(), Some(15));
    assert_eq!(programs.signals.lock().unwrap()[&pid][0], "term");
}

#[tokio::test]
async fn every_process_ends_with_the_bridge() {
    let (mut app, programs, running) = raw(Config::default()).await;
    let mut pids = Vec::new();
    for ch in 1..=3 {
        app.send(proc_start(ch, &["stubborn"])).await;
        let Some(Frame::ProcStarted { pid, .. }) = app.hear(SOON).await else {
            panic!("started")
        };
        pids.push(pid);
    }
    // The app goes away: its end of the stream closes.
    drop(app);
    assert_eq!(timeout(SOON, running).await.unwrap().unwrap(), Stop::InputClosed);
    let signals = programs.signals.lock().unwrap().clone();
    for pid in pids {
        // Not asked to leave: ended, with its whole group, at once.
        assert_eq!(signals[&pid], ["dropped"], "process {pid}");
    }
}

#[tokio::test]
async fn the_app_going_away_ends_them_too_and_tells_who_waits() {
    let j = joined(Config::default()).await;
    let mut sleep = j.processes.start(start(&["sleep"]), SOON).await.unwrap();
    let pid = sleep.pid();
    let mut stdout = sleep.stdout.take().unwrap();
    // The app stops serving the stream (it quits): the bridge reads the end.
    j.app.abort();
    assert_eq!(timeout(SOON, j.bridge).await.unwrap().unwrap(), Stop::InputClosed);
    assert_eq!(j.programs.signals.lock().unwrap()[&pid], ["dropped"]);
    // Whoever read the process sees the end, and whoever waited hears it is gone.
    assert!(all(&mut stdout).await.is_empty());
    assert_eq!(timeout(SOON, sleep.wait()).await.unwrap(), Exit::Gone);
    assert_eq!(
        j.processes.start(start(&["cat"]), SOON).await.unwrap_err(),
        StartError::Gone
    );
}

#[tokio::test]
async fn a_relayed_connection_carries_lines_both_ways_under_the_word_it_gave() {
    let mut j = joined(Config::default()).await;
    // What `vults-wsl --mcp-relay` does: connect, say the word, then carry its standard streams.
    let (mut relay, bridge_end) = tokio::io::duplex(64 * 1024);
    j.relays.send((bridge_end, None)).await.unwrap();
    const ASK: &[u8] = b"{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\"}\n";
    relay.write_all(b"abc123\n").await.unwrap();
    relay.write_all(ASK).await.unwrap();
    let Relayed {
        token, mut stream, ..
    } = timeout(SOON, j.relayed.recv()).await.unwrap().unwrap();
    assert_eq!(token, "abc123");
    let mut asked = vec![0u8; ASK.len()];
    timeout(SOON, stream.read_exact(&mut asked))
        .await
        .unwrap()
        .unwrap();
    assert_eq!(asked, ASK);
    // An answer larger than a chunk comes back whole.
    let answer = format!(
        "{{\"jsonrpc\":\"2.0\",\"id\":1,\"result\":\"{}\"}}\n",
        "r".repeat(100_000)
    );
    stream.write_all(answer.as_bytes()).await.unwrap();
    let mut back = vec![0u8; answer.len()];
    timeout(SOON, relay.read_exact(&mut back)).await.unwrap().unwrap();
    assert!(back == answer.as_bytes());
    // The app closes it (the turn is over): the distro's process reads the end.
    drop(stream);
    let mut rest = Vec::new();
    timeout(SOON, relay.read_to_end(&mut rest))
        .await
        .unwrap()
        .unwrap();
    assert!(rest.is_empty());
    // The distro's process leaving is seen on the app's side the same way.
    let (mut relay, bridge_end) = tokio::io::duplex(64 * 1024);
    j.relays.send((bridge_end, None)).await.unwrap();
    relay.write_all(b"other9\n").await.unwrap();
    let Relayed {
        token, mut stream, ..
    } = timeout(SOON, j.relayed.recv()).await.unwrap().unwrap();
    assert_eq!(token, "other9");
    drop(relay);
    assert!(all(&mut stream).await.is_empty());
}

#[tokio::test]
async fn a_connection_that_names_no_word_is_dropped_and_never_reaches_the_app() {
    let config = Config {
        read_timeout: Duration::from_millis(150),
        ..Config::default()
    };
    let mut j = joined(config).await;
    for first in [&b"two words\n"[..], b"../../etc\n", b"\n", &[b'a'; 300][..]] {
        let (mut relay, bridge_end) = tokio::io::duplex(64 * 1024);
        j.relays.send((bridge_end, None)).await.unwrap();
        relay.write_all(first).await.unwrap();
        let mut rest = Vec::new();
        timeout(SOON, relay.read_to_end(&mut rest))
            .await
            .unwrap()
            .unwrap();
        assert!(rest.is_empty());
    }
    // Silent: closed when its time is up.
    let (mut silent, bridge_end) = tokio::io::duplex(64 * 1024);
    j.relays.send((bridge_end, None)).await.unwrap();
    let mut rest = Vec::new();
    timeout(SOON, silent.read_to_end(&mut rest))
        .await
        .unwrap()
        .unwrap();
    assert!(
        timeout(Duration::from_millis(100), j.relayed.recv())
            .await
            .is_err()
    );
}

/// A chain that stands until the test says it no longer does.
fn asking(standing: &Arc<std::sync::atomic::AtomicBool>) -> crate::Asking {
    let standing = standing.clone();
    crate::Asking {
        asker: bridge::Asker {
            relay: bridge::Process {
                pid: 900,
                started: 41,
            },
            client: bridge::Process {
                pid: 812,
                started: 40,
            },
        },
        launched: false,
        current: Box::new(move || standing.load(Ordering::Acquire)),
    }
}

#[tokio::test]
async fn a_question_connection_reaches_the_app_with_its_asker_and_ends_with_its_chain() {
    let mut j = joined(Config::default()).await;
    let standing = Arc::new(std::sync::atomic::AtomicBool::new(true));
    let (mut relay, bridge_end) = tokio::io::duplex(64 * 1024);
    j.relays
        .send((bridge_end, Some(asking(&standing))))
        .await
        .unwrap();
    relay.write_all(b"questions\n{\"id\":1}\n").await.unwrap();
    let Relayed {
        token,
        mut stream,
        asker,
    } = timeout(SOON, j.relayed.recv()).await.unwrap().unwrap();
    assert_eq!(token, bridge::QUESTIONS_WORD);
    let asker = asker.expect("who asks, as the bridge read it");
    assert_eq!(
        (asker.relay.pid, asker.client.pid, asker.client.started),
        (900, 812, 40)
    );
    let mut line = vec![0u8; 9];
    timeout(SOON, stream.read_exact(&mut line))
        .await
        .unwrap()
        .unwrap();
    assert_eq!(line, b"{\"id\":1}\n");
    stream.write_all(b"{\"id\":1,\"result\":{}}\n").await.unwrap();
    let mut back = vec![0u8; 21];
    timeout(SOON, relay.read_exact(&mut back)).await.unwrap().unwrap();
    assert_eq!(back, b"{\"id\":1,\"result\":{}}\n");
    // The agent left: the bridge closes the connection on both sides within its next look.
    let gone = Instant::now();
    standing.store(false, Ordering::Release);
    assert!(all(&mut stream).await.is_empty());
    assert!(gone.elapsed() < crate::relay::RECHECK * 4, "{:?}", gone.elapsed());
    let mut rest = Vec::new();
    timeout(SOON, relay.read_to_end(&mut rest))
        .await
        .unwrap()
        .unwrap();
    assert!(rest.is_empty());
}

#[tokio::test]
async fn a_question_connection_with_no_proof_or_a_gone_chain_never_reaches_the_app() {
    let mut j = joined(Config::default()).await;
    let gone = Arc::new(std::sync::atomic::AtomicBool::new(false));
    for proof in [None, Some(asking(&gone))] {
        let (mut relay, bridge_end) = tokio::io::duplex(64 * 1024);
        j.relays.send((bridge_end, proof)).await.unwrap();
        relay.write_all(b"questions\n").await.unwrap();
        let mut rest = Vec::new();
        timeout(SOON, relay.read_to_end(&mut rest))
            .await
            .unwrap()
            .unwrap();
        assert!(rest.is_empty());
    }
    // A word of the app's is relayed as before, whatever was read of its process.
    let (mut relay, bridge_end) = tokio::io::duplex(64 * 1024);
    j.relays.send((bridge_end, Some(asking(&gone)))).await.unwrap();
    relay.write_all(b"abc123\n").await.unwrap();
    let Relayed { token, asker, .. } = timeout(SOON, j.relayed.recv()).await.unwrap().unwrap();
    assert_eq!((token.as_str(), asker), ("abc123", None));
    assert!(
        timeout(Duration::from_millis(100), j.relayed.recv())
            .await
            .is_err(),
        "nothing else came"
    );
}

#[tokio::test]
async fn the_chats_own_cli_reaches_the_app_with_its_word_and_its_asker_and_ends_with_its_chain() {
    let mut j = joined(Config::default()).await;
    let standing = Arc::new(std::sync::atomic::AtomicBool::new(true));
    let mut launched = asking(&standing);
    launched.launched = true;
    let (mut relay, bridge_end) = tokio::io::duplex(64 * 1024);
    j.relays.send((bridge_end, Some(launched))).await.unwrap();
    relay.write_all(b"abc123\n").await.unwrap();
    let Relayed {
        token,
        mut stream,
        asker,
    } = timeout(SOON, j.relayed.recv()).await.unwrap().unwrap();
    assert_eq!(token, "abc123", "the app's word, kept");
    let asker = asker.expect("the chain the bridge read");
    assert_eq!((asker.relay.pid, asker.client.pid), (900, 812));
    // The CLI left: closed within the bridge's next look, as a question-only one is.
    let gone = Instant::now();
    standing.store(false, Ordering::Release);
    assert!(all(&mut stream).await.is_empty());
    assert!(gone.elapsed() < crate::relay::RECHECK * 4, "{:?}", gone.elapsed());
    // A launched client whose chain is already gone goes up as a plain word, never as the chat's.
    let mut stale = asking(&standing);
    stale.launched = true;
    let (mut relay, bridge_end) = tokio::io::duplex(64 * 1024);
    j.relays.send((bridge_end, Some(stale))).await.unwrap();
    relay.write_all(b"abc124\n").await.unwrap();
    let Relayed { token, asker, .. } = timeout(SOON, j.relayed.recv()).await.unwrap().unwrap();
    assert_eq!((token.as_str(), asker), ("abc124", None));
}
