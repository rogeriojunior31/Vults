use super::*;
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

fn manifest(spec: Value) -> Manifest {
    let auth = spec.get("auth").is_some();
    let mut permissions = vec![json!("net:forge.example")];
    if auth {
        permissions.push(json!("secret:forge-notes"));
    }
    let text = json!({
        "schema": 1, "id": "forge-notes", "kind": "connector", "version": "1.0.0",
        "title": "Forge notes", "author": "Example", "license": "MIT", "files": {},
        "permissions": permissions, "connector": spec,
    });
    vults_packs::parse(&text.to_string()).expect("a valid connector pack")
}

fn spec() -> Value {
    json!({
        "base": "https://forge.example/api/v1/",
        "auth": { "header": "Authorization", "prefix": "token " },
        "interval": 300,
        "lists": [{
            "id": "notes", "path": "notifications?all=false", "items": "", "pages": 2,
            "key": "/id", "title": "/subject/title", "url": "/subject/html_url",
            "watch": ["/unread"], "label": "Notifications"
        }]
    })
}

/// Admits `left` requests and records each one's outcome.
#[derive(Default)]
struct Budget {
    left: AtomicUsize,
    done: Mutex<Vec<(String, bool)>>,
}
impl Gate for Budget {
    fn allow(&self, _: &str) -> bool {
        self.left
            .try_update(Ordering::SeqCst, Ordering::SeqCst, |n| n.checked_sub(1))
            .is_ok()
    }
    fn done(&self, id: &str, ok: bool, _: Duration) {
        self.done.lock().unwrap().push((id.into(), ok));
    }
}
fn budget(n: usize) -> Arc<Budget> {
    Arc::new(Budget {
        left: AtomicUsize::new(n),
        ..Default::default()
    })
}

/// A loopback server answering each request in turn; returns its base and the request lines.
async fn server(replies: Vec<(u16, Value)>) -> (String, Arc<Mutex<Vec<String>>>) {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}/api/v1/", listener.local_addr().unwrap());
    let seen = Arc::new(Mutex::new(Vec::new()));
    let log = seen.clone();
    tokio::spawn(async move {
        for (status, body) in replies {
            let (mut stream, _) = listener.accept().await.unwrap();
            let mut bytes = vec![0; 16384];
            let mut len = 0;
            while !bytes[..len].ends_with(b"\r\n\r\n") {
                len += stream.read(&mut bytes[len..]).await.unwrap();
            }
            log.lock()
                .unwrap()
                .push(String::from_utf8_lossy(&bytes[..len]).into_owned());
            // A JSON string is sent as it is: a raw body, not JSON.
            let body = match body {
                Value::String(s) => s,
                v => v.to_string(),
            };
            let to = if status == 302 {
                "Location: http://127.0.0.1:1/elsewhere\r\n"
            } else {
                ""
            };
            let head = format!(
                "HTTP/1.1 {status} Reply\r\nConnection: close\r\n{to}Content-Length: {}\r\n\r\n",
                body.len()
            );
            let _ = stream.write_all(format!("{head}{body}").as_bytes()).await;
        }
    });
    (base, seen)
}

fn note(id: u64, title: &str, unread: bool, url: &str) -> Value {
    json!({"id": id, "unread": unread, "subject": {"title": title, "html_url": url}})
}

async fn connector(
    replies: Vec<(u16, Value)>,
    token: Option<&str>,
) -> (Declarative, Arc<Mutex<Vec<String>>>) {
    let (base, seen) = server(replies).await;
    let mut c = Declarative::new(&manifest(spec())).unwrap();
    c.fixture = Some((base, token.map(str::to_owned)));
    (c, seen)
}

#[tokio::test]
async fn it_reads_every_page_through_the_gate_with_the_token() {
    let page1 = json!([
        note(
            1,
            "Build broke",
            true,
            "https://forge.example/api/v1/me/app/issues/1"
        ),
        note(2, "Hello", false, "https://elsewhere.example/x")
    ]);
    let (c, seen) = connector(vec![(200, page1), (200, json!([]))], Some("synthetic-token")).await;
    let gate = budget(5);
    let s = c.poll_admitted(gate.clone()).await.unwrap();
    assert_eq!(s.len(), 2);
    assert_eq!(s["notes:1"]["title"], "Build broke");
    assert_eq!(
        s["notes:1"]["url"],
        "https://forge.example/api/v1/me/app/issues/1"
    );
    // A link off the service's own base is dropped, never followed.
    assert!(s["notes:2"]["url"].is_null());
    let seen = seen.lock().unwrap();
    assert!(seen[0].starts_with("GET /api/v1/notifications?all=false&page=1 "));
    assert!(seen[1].starts_with("GET /api/v1/notifications?all=false&page=2 "));
    assert!(seen.iter().all(|r| {
        r.to_ascii_lowercase()
            .contains("authorization: token synthetic-token\r\n")
    }));
    let done = gate.done.lock().unwrap();
    assert_eq!(
        *done,
        vec![
            ("pack:forge-notes".to_owned(), true),
            ("pack:forge-notes".to_owned(), true)
        ]
    );
}

#[tokio::test]
async fn a_refused_request_is_never_sent() {
    let (c, seen) = connector(
        vec![(200, json!([note(1, "x", true, "")]))],
        Some("synthetic-token"),
    )
    .await;
    assert_eq!(c.poll_admitted(budget(0)).await, Err(Error::Budget));
    assert!(seen.lock().unwrap().is_empty());
}

#[tokio::test]
async fn bad_answers_fail_closed() {
    for body in [
        json!({"not": "a list"}),
        json!([{"id": 1, "unread": true}]),
        json!([note(1, "a", true, ""), note(1, "b", true, "")]),
        json!([note(1, "line\nbreak", true, "")]),
        json!([{"id": {"nested": 1}, "subject": {"title": "t"}}]),
        json!([{"id": 1, "unread": {"deep": true}, "subject": {"title": "t"}}]),
    ] {
        let (c, _) = connector(vec![(200, body.clone())], Some("synthetic-token")).await;
        assert!(
            matches!(c.poll_admitted(budget(5)).await, Err(Error::Partial(_))),
            "{body}"
        );
    }
    let (c, _) = connector(vec![(401, json!({}))], Some("synthetic-token")).await;
    assert!(matches!(c.poll_admitted(budget(5)).await, Err(Error::Auth(_))));
    let (c, _) = connector(vec![(429, json!({}))], Some("synthetic-token")).await;
    assert!(matches!(
        c.poll_admitted(budget(5)).await,
        Err(Error::RateLimited { .. })
    ));
    // A connector that sends a token never asks without one.
    let (c, seen) = connector(vec![(200, json!([]))], None).await;
    assert!(matches!(c.poll_admitted(budget(5)).await, Err(Error::Auth(_))));
    assert!(seen.lock().unwrap().is_empty());
}

#[test]
fn news_is_a_new_item_or_a_watched_change() {
    let c = Declarative::new(&manifest(spec())).unwrap();
    let item = |unread: bool| json!({"title": "Build broke", "url": null, "label": "Notifications", "watch": {"/unread": unread}});
    let before: Snapshot = [("notes:1".to_owned(), item(true))].into();
    let after: Snapshot = [
        ("notes:1".to_owned(), item(false)),
        ("notes:2".to_owned(), item(true)),
    ]
    .into();
    let news = c.diff(&before, &after);
    let keys: Vec<_> = news.iter().map(|e| e.key.as_str()).collect();
    assert_eq!(keys, ["notes:1:/unread=false", "notes:2:new"]);
    assert!(news.iter().all(|e| e.connector == "pack:forge-notes"
        && e.title == "Build broke"
        && e.detail == "Notifications"));
    assert!(c.diff(&after, &after).is_empty());
}

#[test]
fn only_a_connector_pack_makes_one() {
    let mut m = manifest(spec());
    m.kind = Kind::Skills;
    assert!(Declarative::new(&m).is_err());
    assert_eq!(
        Declarative::new(&manifest(spec())).unwrap().id(),
        "pack:forge-notes"
    );
    assert!(crate::is_connector("pack:forge-notes"));
    assert!(crate::is_connector("gitea"));
    assert!(!crate::is_connector("pack:"));
    assert!(!crate::is_connector("pack:../x"));
    assert!(!crate::is_connector("web"));
}

#[tokio::test]
async fn redirects_big_answers_and_text_that_hides_are_refused() {
    let big = Value::String(format!("[{}1]", "1,".repeat(MAX_BYTES / 2)));
    let hidden = json!([note(1, "Build \u{202e}broke", true, "")]);
    // The request fails on a redirect or a big answer; text that hides fails the snapshot only.
    for (status, body, sent) in [(302, json!([]), false), (200, big, false), (200, hidden, true)] {
        let (c, seen) = connector(vec![(status, body)], Some("synthetic-token")).await;
        let gate = budget(5);
        assert!(c.poll_admitted(gate.clone()).await.is_err());
        // One request: the redirect was not followed.
        assert_eq!(seen.lock().unwrap().len(), 1);
        assert_eq!(
            *gate.done.lock().unwrap(),
            vec![("pack:forge-notes".to_owned(), sent)]
        );
    }
}

#[test]
fn only_public_addresses_are_reached() {
    for ip in [
        "127.0.0.1",
        "10.0.0.2",
        "192.168.1.1",
        "169.254.169.254",
        "100.64.0.1",
        "0.0.0.0",
        "::1",
        "fd00::1",
        "fe80::1",
        "::ffff:127.0.0.1",
        "::10.0.0.1",
        "::ffff:0:10.0.0.1",
        "64:ff9b::10.0.0.1",
        "64:ff9b:1::a00:1",
        "2002:a00:1::",
        "198.18.0.1",
        "192.0.0.8",
    ] {
        assert!(!public(ip.parse().unwrap()), "{ip}");
    }
    for ip in ["1.1.1.1", "140.82.112.3", "2606:4700::1111"] {
        assert!(public(ip.parse().unwrap()), "{ip}");
    }
}

#[test]
fn a_hand_built_manifest_is_checked_again() {
    let mut m = manifest(spec());
    m.permissions = vec!["net:elsewhere.example".into(), "secret:forge-notes".into()];
    assert!(Declarative::new(&m).is_err());
    let mut m = manifest(spec());
    m.id = "-bad-".into();
    m.permissions = vec!["net:forge.example".into(), "secret:-bad-".into()];
    assert!(Declarative::new(&m).is_err());
}
