#![allow(clippy::unwrap_used)]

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
