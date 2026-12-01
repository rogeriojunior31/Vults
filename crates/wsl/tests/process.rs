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
use vults_ipc::bridge::{End, connect};
use vults_protocol::bridge::Agreement;
use vults_protocol::{Decision, MachineId};

const SOON: Duration = Duration::from_secs(10);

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
    let mut child = tokio::process::Command::new(env!("CARGO_BIN_EXE_vults-wsl"))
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
