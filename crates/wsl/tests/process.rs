//! The bridge as a process, on Linux: its real standard streams and a real socket, with the
//! app's real end on the other side. Where `wsl.exe` will stand there is nothing: the pipes go
//! straight to the child. The one test of the binary itself before a distro exists.
#![cfg(unix)]
#![allow(clippy::unwrap_used)]

use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::process::Stdio;
use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::UnixStream;
use tokio::sync::mpsc;
use tokio::time::timeout;
use vults_ipc::Incoming;
use vults_ipc::bridge::{End, Exit, Processes, Relayed, Requests, Start, StartError, connect};
use vults_protocol::bridge::{self, Agreement, ops};
use vults_protocol::{Decision, MachineId};

const SOON: Duration = Duration::from_secs(10);

/// The bridge to run: the one cargo built beside this test, or the one named (a test program
/// copied into a distro knows no path of the computer that built it).
fn bridge_exe() -> std::path::PathBuf {
    std::env::var_os("VULTS_WSL_BIN")
        .map(Into::into)
        .unwrap_or_else(|| env!("CARGO_BIN_EXE_vults-wsl").into())
}

/// A running bridge with the app's end served, its sockets and its own files in `dir`.
struct Running {
    dir: std::path::PathBuf,
    child: tokio::process::Child,
    processes: Processes,
    requests: Requests,
    relayed: mpsc::Receiver<Relayed>,
    relay_socket: String,
    /// Dropping it is the app going away.
    heard: mpsc::Receiver<Incoming>,
    served: tokio::task::JoinHandle<End>,
}

async fn running(name: &str) -> Running {
    let dir = std::env::temp_dir().join(format!("vults-wsl-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::DirBuilder::new().mode(0o700).create(&dir).unwrap();
    let mut child = tokio::process::Command::new(bridge_exe())
        .env("VULTS_WSL_TEST_RUNTIME_DIR", &dir)
        .env("VULTS_WSL_TEST_OWN_DIR", dir.join("own"))
        // A plain shell stands for the login shell: the user's own may start what a test must not.
        .env("SHELL", "/bin/sh")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .unwrap();
    let (to_bridge, from_bridge) = (child.stdin.take().unwrap(), child.stdout.take().unwrap());
    let mut bridge = connect(from_bridge, to_bridge, SOON).await.unwrap();
    let relay_socket = bridge.hello().relay.clone().expect("a relay socket");
    let (processes, requests) = (bridge.processes(), bridge.requests());
    let relayed = bridge.relayed().unwrap();
    let (incoming, heard) = mpsc::channel(8);
    let served = tokio::spawn(bridge.serve(MachineId::wsl("Test").unwrap(), incoming));
    Running {
        dir,
        child,
        processes,
        requests,
        relayed,
        relay_socket,
        heard,
        served,
    }
}

fn start(argv: &[&str]) -> Start {
    Start {
        argv: argv.iter().map(|a| a.to_string()).collect(),
        cwd: "/tmp".into(),
        stdin: true,
        stderr: true,
        ..Start::default()
    }
}

async fn all(stream: &mut tokio::io::DuplexStream) -> String {
    let mut bytes = Vec::new();
    timeout(SOON, stream.read_to_end(&mut bytes))
        .await
        .expect("the end in time")
        .unwrap();
    String::from_utf8(bytes).unwrap()
}

fn alive(pid: &str) -> bool {
    // Gone, or exited and not collected yet.
    std::fs::read_to_string(format!("/proc/{}/stat", pid.trim())).is_ok_and(|stat| {
        !stat
            .rsplit_once(')')
            .is_some_and(|(_, rest)| rest.trim_start().starts_with('Z'))
    })
}

async fn gone(pid: &str) {
    let left = async {
        while alive(pid) {
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    };
    timeout(SOON, left)
        .await
        .unwrap_or_else(|_| panic!("process {pid} still runs"));
}

#[tokio::test]
async fn a_real_process_is_fed_read_on_both_streams_and_found_by_its_name() {
    let mut r = running("procs").await;
    // By its file.
    let mut cat = r.processes.start(start(&["/bin/cat"]), SOON).await.unwrap();
    let mut stdin = cat.stdin.take().unwrap();
    stdin.write_all(b"one\ntwo\n").await.unwrap();
    drop(stdin);
    assert_eq!(all(cat.stdout.as_mut().unwrap()).await, "one\ntwo\n");
    assert_eq!(timeout(SOON, cat.wait()).await.unwrap(), Exit::Code(0));
    // By its bare name, through the login shell's `PATH`; arguments whole, no shell between.
    let asked = Start {
        env: vec![("VULTS_ZECA".into(), "1".into()), ("EXTRA".into(), "a b".into())],
        unset: vec!["VULTS_WSL_TEST_RUNTIME_DIR".into()],
        ..start(&[
            "sh",
            "-c",
            "echo \"$1|$VULTS_ZECA|$EXTRA|$PWD|${VULTS_WSL_TEST_OWN_DIR:-unset}\"; echo err >&2; exit 3",
            "sh",
            "two words; $(not run)",
        ])
    };
    let mut sh = r.processes.start(asked, SOON).await.unwrap();
    assert_eq!(
        all(sh.stdout.as_mut().unwrap()).await,
        "two words; $(not run)|1|a b|/tmp|unset\n"
    );
    assert_eq!(all(sh.stderr.as_mut().unwrap()).await, "err\n");
    assert_eq!(timeout(SOON, sh.wait()).await.unwrap(), Exit::Code(3));
    // No standard input asked for: it reads the end at once.
    let none = Start {
        stdin: false,
        ..start(&["/bin/cat"])
    };
    let mut none = r.processes.start(none, SOON).await.unwrap();
    assert_eq!(all(none.stdout.as_mut().unwrap()).await, "");
    assert_eq!(timeout(SOON, none.wait()).await.unwrap(), Exit::Code(0));
    // What is not there says so.
    assert_eq!(
        r.processes
            .start(start(&["vults-no-such-cli"]), SOON)
            .await
            .unwrap_err(),
        StartError::NotFound
    );
    assert_eq!(
        r.processes
            .start(start(&["/bin/vults-no-such-cli"]), SOON)
            .await
            .unwrap_err(),
        StartError::NotFound
    );
    let nowhere = Start {
        cwd: "/vults-no-such-folder".into(),
        ..start(&["/bin/cat"])
    };
    assert_eq!(
        r.processes.start(nowhere, SOON).await.unwrap_err(),
        StartError::Cwd
    );
    // Megabytes come back whole and in order.
    let mut big = r
        .processes
        .start(
            start(&["sh", "-c", "head -c 3000000 /dev/zero | tr '\\0' 'x'; echo end"]),
            SOON,
        )
        .await
        .unwrap();
    let back = all(big.stdout.as_mut().unwrap()).await;
    assert_eq!(back.len(), 3_000_004);
    assert!(back.ends_with("xend\n") && back[..3_000_000].bytes().all(|b| b == b'x'));
    r.child.start_kill().unwrap();
    let _ = std::fs::remove_dir_all(&r.dir);
}

#[tokio::test]
async fn a_stop_ends_a_process_with_what_it_started_and_so_does_the_bridge_leaving() {
    let mut r = running("stop").await;
    // A shell that leaves a child running and waits: the child's number is its first line.
    let script = "sleep 300 & echo $!; wait";
    let mut asked = r
        .processes
        .start(start(&["sh", "-c", script]), SOON)
        .await
        .unwrap();
    let mut out = asked.stdout.take().unwrap();
    let mut number = Vec::new();
    while number.last() != Some(&b'\n') {
        number.push(timeout(SOON, out.read_u8()).await.unwrap().unwrap());
    }
    let grandchild = String::from_utf8(number).unwrap();
    assert!(alive(&grandchild));
    let began = std::time::Instant::now();
    asked.stop();
    assert_eq!(timeout(SOON, asked.wait()).await.unwrap(), Exit::Signal(15));
    assert!(began.elapsed() < Duration::from_secs(2));
    gone(&grandchild).await;
    gone(&asked.pid().to_string()).await;

    // One that ignores the request is killed when its grace is over.
    let stubborn = "trap '' TERM; echo ready; while :; do sleep 1; done";
    let mut stubborn = r
        .processes
        .start(start(&["sh", "-c", stubborn]), SOON)
        .await
        .unwrap();
    let mut ready = [0u8; 6];
    timeout(SOON, stubborn.stdout.as_mut().unwrap().read_exact(&mut ready))
        .await
        .unwrap()
        .unwrap();
    let began = std::time::Instant::now();
    stubborn.stop();
    assert_eq!(timeout(SOON, stubborn.wait()).await.unwrap(), Exit::Signal(9));
    assert!(began.elapsed() >= bridge::STOP_GRACE);

    // The app goes away with two still running: the bridge exits, and both are gone with their
    // children.
    let mut left = Vec::new();
    for _ in 0..2 {
        let mut running = r
            .processes
            .start(start(&["sh", "-c", script]), SOON)
            .await
            .unwrap();
        let mut out = running.stdout.take().unwrap();
        let mut number = Vec::new();
        while number.last() != Some(&b'\n') {
            number.push(timeout(SOON, out.read_u8()).await.unwrap().unwrap());
        }
        left.push(String::from_utf8(number).unwrap());
        left.push(running.pid().to_string());
        // Kept running: forgetting the handle sends no stop.
        std::mem::forget(running);
    }
    drop(r.heard);
    assert_eq!(timeout(SOON, r.served).await.unwrap().unwrap(), End::AppClosing);
    let status = timeout(SOON, r.child.wait()).await.expect("it exits").unwrap();
    assert!(status.success(), "{status}");
    for pid in &left {
        gone(pid).await;
    }
    let _ = std::fs::remove_dir_all(&r.dir);
}

#[tokio::test]
async fn the_relay_binary_carries_a_processes_lines_to_the_app_and_back() {
    let mut r = running("relay").await;
    // The config the bridge writes for a chat's CLI names itself, its socket and the word.
    let asked = serde_json::json!({ "key": "c7", "servers": [{ "name": "vults-zeca", "token": "word42" }] });
    let done = r.requests.call(ops::CHAT_MCP, asked, SOON).await.unwrap();
    let path = done["path"].as_str().unwrap();
    assert_eq!(path, r.dir.join("own/chat/c7/mcp.json").display().to_string());
    assert_eq!(
        std::fs::metadata(path).unwrap().permissions().mode() & 0o777,
        0o600
    );
    let config: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let server = &config["mcpServers"]["vults-zeca"];
    assert_eq!(server["env"]["VULTS_RELAY_SOCKET"], r.relay_socket.as_str());
    // Started as the CLI would start it: that command, those arguments, that environment.
    let mut relay = tokio::process::Command::new(server["command"].as_str().unwrap())
        .args(
            server["args"]
                .as_array()
                .unwrap()
                .iter()
                .map(|a| a.as_str().unwrap()),
        )
        .envs(
            server["env"]
                .as_object()
                .unwrap()
                .iter()
                .map(|(k, v)| (k.clone(), v.as_str().unwrap().to_string())),
        )
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .unwrap();
    let Relayed {
        token, mut stream, ..
    } = timeout(SOON, r.relayed.recv()).await.unwrap().unwrap();
    assert_eq!(token, "word42");
    let mut to_relay = relay.stdin.take().unwrap();
    let mut from_relay = relay.stdout.take().unwrap();
    const PING: &[u8] = b"{\"id\":1,\"method\":\"ping\"}\n";
    to_relay.write_all(PING).await.unwrap();
    let mut asked = vec![0u8; PING.len()];
    timeout(SOON, stream.read_exact(&mut asked))
        .await
        .unwrap()
        .unwrap();
    assert_eq!(asked, PING);
    let answer = format!("{{\"id\":1,\"result\":\"{}\"}}\n", "r".repeat(200_000));
    stream.write_all(answer.as_bytes()).await.unwrap();
    let mut back = vec![0u8; answer.len()];
    timeout(SOON, from_relay.read_exact(&mut back))
        .await
        .unwrap()
        .unwrap();
    assert!(back == answer.as_bytes());
    // The CLI closes its server's input: the relay leaves, and the app's side reads the end.
    drop(to_relay);
    assert!(timeout(SOON, relay.wait()).await.unwrap().unwrap().success());
    let mut rest = Vec::new();
    timeout(SOON, stream.read_to_end(&mut rest))
        .await
        .unwrap()
        .unwrap();
    assert!(rest.is_empty());

    // The app's own files: pieces in, and the folder gone on request.
    let piece = |at: u64, bytes: &[u8]| {
        serde_json::json!({ "area": "inbox", "key": "c7", "name": "a b.txt", "at": at,
            "data": bridge::base64::to_text(bytes) })
    };
    r.requests
        .call(ops::OWN_PUT, piece(0, b"hello "), SOON)
        .await
        .unwrap();
    let put = r
        .requests
        .call(ops::OWN_PUT, piece(6, b"there"), SOON)
        .await
        .unwrap();
    assert_eq!(put["size"], 11);
    let file = put["path"].as_str().unwrap().to_string();
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "hello there");
    let clear = serde_json::json!({ "area": "inbox", "key": "c7" });
    r.requests.call(ops::OWN_CLEAR, clear, SOON).await.unwrap();
    assert!(!std::path::Path::new(&file).exists());
    r.child.start_kill().unwrap();
    let _ = std::fs::remove_dir_all(&r.dir);
}

async fn line(hook: &mut UnixStream) -> String {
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

#[tokio::test]
async fn a_hook_reaches_the_app_through_the_running_bridge_and_is_answered() {
    let dir = std::env::temp_dir().join(format!("vults-wsl-process-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::DirBuilder::new().mode(0o700).create(&dir).unwrap();
    let mut child = tokio::process::Command::new(bridge_exe())
        // Only this folder: never the socket this computer's own agents look for.
        .env("VULTS_WSL_TEST_RUNTIME_DIR", &dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .unwrap();
    let (to_bridge, from_bridge) = (child.stdin.take().unwrap(), child.stdout.take().unwrap());

    let bridge = connect(from_bridge, to_bridge, SOON).await.unwrap();
    assert!(matches!(bridge.agreement(), Agreement::Full { .. }));
    let hello = bridge.hello().clone();
    let socket = dir.join("vults.sock");
    assert_eq!(hello.sockets, [socket.display().to_string()]);
    assert!(hello.hook_matches());
    assert_eq!(hello.uid, vults_peer::current_uid());
    let mode = std::fs::metadata(&socket).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode, 0o600);

    let (incoming, mut heard) = mpsc::channel(8);
    let distro = MachineId::wsl("Test").unwrap();
    let served = tokio::spawn(bridge.serve(distro.clone(), incoming));

    // What the Linux hook does: connect, one line, then read.
    let mut hook = UnixStream::connect(&socket).await.unwrap();
    let request = format!(
        r#"{{"kind":"event","v":{},"id":"r1","agent":"claude","event":"PermissionRequest","wants_reply":true,"payload":{{}}}}"#,
        vults_protocol::VERSION
    );
    hook.write_all(request.as_bytes()).await.unwrap();
    hook.write_all(b"\n").await.unwrap();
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
    assert!(reply.ack());
    assert!(line(&mut hook).await.contains(r#""kind":"waiting""#));
    reply.decide(Decision::Allow);
    let decision = line(&mut hook).await;
    assert!(decision.contains(r#""decision":"allow""#), "{decision}");

    // The app goes: the bridge's input closes, it exits cleanly and leaves no socket behind.
    drop(heard);
    assert_eq!(timeout(SOON, served).await.unwrap().unwrap(), End::AppClosing);
    let status = timeout(SOON, child.wait()).await.expect("it exits").unwrap();
    assert!(status.success(), "{status}");
    assert!(!socket.exists());
    let _ = std::fs::remove_dir_all(&dir);
}
