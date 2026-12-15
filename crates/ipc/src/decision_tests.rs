#![allow(clippy::unwrap_used)]
use super::*;

/// A connection is of the machine its listener says, whatever its message holds: an event
/// and a waited request both carry it.
#[tokio::test]
async fn a_connection_carries_the_machine_its_listener_gave_it() {
    // A payload that names a machine names nothing.
    let line = |wants_reply: bool| {
        format!(
            r#"{{"kind":"event","v":{},"id":"r","agent":"claude","event":"PermissionRequest","wants_reply":{wants_reply},"payload":{{"machine":"wsl:Other"}}}}"#,
            protocol::VERSION
        ) + "\n"
    };
    let distro = MachineId::wsl("Ubuntu").unwrap();
    for machine in [MachineId::local(), distro] {
        for wants_reply in [false, true] {
            let (mut hook, conn) = tokio::io::duplex(4096);
            let (tx, mut rx) = mpsc::channel(4);
            let served = tokio::spawn(handle(conn, machine.clone(), tx));
            hook.write_all(line(wants_reply).as_bytes()).await.unwrap();
            let got = rx.recv().await.unwrap();
            assert_eq!(got.machine(), &machine);
            assert_eq!(matches!(got, Incoming::Request { .. }), wants_reply);
            drop((got, hook));
            served.await.unwrap();
        }
    }
}

/// Each answer a click can give reaches the hook, past the card's acknowledgement.
#[test]
fn every_kind_of_click_reaches_the_hook() {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_time()
        .build()
        .unwrap();
    for click in [
        Signal::Decide(Decision::Allow),
        Signal::Decide(Decision::Deny),
        Signal::AllowAcceptingEdits,
        Signal::DenyWith("Keep the old API.".into()),
        Signal::Answer(Vec::new()),
    ] {
        let name = format!("{click:?}");
        let (tx, mut rx) = mpsc::channel(4);
        tx.try_send(Signal::Ack).unwrap();
        tx.try_send(click).unwrap();
        let got = runtime.block_on(wait_for_decision(&mut rx, &mut tokio::io::sink(), "r1"));
        assert!(got.is_some(), "{name} never reached the hook");
    }
    let (tx, mut rx) = mpsc::channel(4);
    tx.try_send(Signal::Ack).unwrap();
    tx.try_send(Signal::Decline).unwrap();
    assert!(
        runtime
            .block_on(wait_for_decision(&mut rx, &mut tokio::io::sink(), "r1"))
            .is_none()
    );
}

/// An event that wants context gets the provider's text back; one that does not, or a provider
/// that is gone, slow or says nothing, gets no reply at all: the hook prints nothing.
#[tokio::test]
async fn context_comes_only_when_asked_and_given_in_time() {
    use tokio::io::AsyncReadExt;
    let line = |wants_context: bool| {
        format!(
            r#"{{"kind":"event","v":{},"id":"c","agent":"claude","event":"UserPromptSubmit","wants_reply":false,"wants_context":{wants_context},"payload":{{}}}}"#,
            protocol::VERSION
        ) + "\n"
    };
    let (asks_tx, mut asks) = mpsc::channel::<ContextAsk>(4);
    provide_context(Some(asks_tx));
    let answering = tokio::spawn(async move {
        while let Some(ask) = asks.recv().await {
            let text = ask.event.payload["say"]
                .as_str()
                .unwrap_or("a pitfall")
                .to_owned();
            let _ = ask.reply.send(text);
        }
    });
    let run = |line: String| async move {
        let (mut hook, app) = tokio::io::duplex(1 << 16);
        let (tx, mut rx) = mpsc::channel(4);
        let server = tokio::spawn(handle(app, MachineId::local(), tx));
        hook.write_all(line.as_bytes()).await.unwrap();
        let event = rx.recv().await.unwrap();
        assert!(
            matches!(event, Incoming::Event { .. }),
            "the event goes its usual way"
        );
        server.await.unwrap();
        let mut out = String::new();
        hook.read_to_string(&mut out).await.unwrap();
        out
    };
    let got: Reply = serde_json::from_str(run(line(true)).await.trim()).unwrap();
    assert_eq!(
        got,
        Reply::Context {
            v: protocol::VERSION,
            id: "c".into(),
            text: "a pitfall".into()
        }
    );
    assert_eq!(run(line(false)).await, "", "not asked, not given");
    let quiet = line(true).replace(r#""payload":{}"#, r#""payload":{"say":"  "}"#);
    assert_eq!(run(quiet).await, "", "an empty text is no reply");
    provide_context(None);
    answering.abort();
    assert_eq!(run(line(true)).await, "", "no provider, no reply");
}
