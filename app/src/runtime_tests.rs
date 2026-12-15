use std::sync::{Arc, Mutex};

use tauri::{Listener, Manager, WebviewUrl, WebviewWindowBuilder};

use super::*;

#[test]
fn requests_must_still_have_a_live_transport_and_ack_budget() {
    let now = Instant::now();
    let (reply, held) = ReplyHandle::local();
    assert!(request_live(&reply, now, now));
    assert!(!request_live(
        &reply,
        now,
        now + vults_protocol::limits::ACK_TIMEOUT
    ));
    drop(held);
    assert!(!request_live(&reply, now, now));
}

#[test]
fn early_metrics_wait_for_their_session_and_expire_without_creating_one() {
    let mut early = EarlyMetrics::default();
    let now = Instant::now();
    let key = |id: &str| core::SessionKey {
        machine: vults_core::MachineId::local(),
        agent: vults_protocol::AgentKind::Claude,
        session_id: id.into(),
    };
    let report = vults_agents::metrics::Snapshot {
        context_percent: Some(42.0),
        ..Default::default()
    };
    early.remember(key("first"), report.clone(), now);
    assert_eq!(early.take(&key("other"), now), None);
    assert_eq!(early.take(&key("first"), now), Some(report.clone()));
    assert_eq!(early.take(&key("first"), now), None);
    for id in 0..129 {
        early.remember(key(&id.to_string()), report.clone(), now);
    }
    assert_eq!(early.0.len(), 128);
    assert_eq!(early.take(&key("0"), now + Duration::from_secs(60)), None);
    early.remember(key("fresh"), report.clone(), now + Duration::from_secs(61));
    assert_eq!(early.0.len(), 1);
    assert_eq!(
        early.take(&key("fresh"), now + Duration::from_secs(62)),
        Some(report)
    );
}

/// What each window heard, as (event, payload).
type Heard = Arc<Mutex<Vec<(String, String)>>>;

fn window(app: &tauri::App<tauri::test::MockRuntime>, label: &str) -> Heard {
    let win = WebviewWindowBuilder::new(app, label, WebviewUrl::default())
        .build()
        .unwrap();
    let heard: Heard = Arc::default();
    for event in ["view", "pointer"] {
        let heard = heard.clone();
        win.listen(event, move |e| {
            heard
                .lock()
                .unwrap()
                .push((event.to_string(), e.payload().to_string()));
        });
    }
    heard
}

#[test]
fn every_surface_gets_the_same_view_and_island_events_stay_on_the_island() {
    let app = tauri::test::mock_app();
    app.manage(LastView::default());
    let island = window(&app, ISLAND);
    let other = window(&app, "test-surface");
    // Like a page's plain `listen` (bridge.ts): it hears every target, so it counts copies.
    let copies = Arc::new(Mutex::new(0));
    let count = copies.clone();
    app.listen_any("view", move |_| *count.lock().unwrap() += 1);

    let view = State::default().view();
    publish_view(app.handle(), &view);
    assert_eq!(
        *copies.lock().unwrap(),
        1,
        "one view per change, however many windows"
    );
    let _ = app.emit_to(ISLAND, "pointer", true);

    let payload = serde_json::to_string(&view).unwrap();
    let island = island.lock().unwrap().clone();
    let other = other.lock().unwrap().clone();
    assert_eq!(
        island,
        vec![
            ("view".into(), payload.clone()),
            ("pointer".into(), "true".into())
        ]
    );
    assert_eq!(
        other,
        vec![("view".into(), payload)],
        "one view, no island-only event"
    );
    // A surface that opens later asks for the view it missed.
    assert_eq!(current_view(app.state::<LastView>()), Some(view));
}

#[test]
fn the_chats_own_request_is_never_a_card() {
    let event = |zeca: bool| vults_protocol::Event {
        v: vults_protocol::VERSION,
        id: "r".into(),
        agent: vults_protocol::AgentKind::Claude,
        agent_name: None,
        event: "PermissionRequest".into(),
        wants_reply: true,
        wants_context: false,
        zeca,
        terminal: Default::default(),
        payload: serde_json::json!({
            "hook_event_name": "PermissionRequest",
            "session_id": "s",
            "tool_name": "Bash",
            "tool_input": { "command": "ls" },
        }),
    };
    let session = parse(&event(false), &vults_protocol::MachineId::local());
    assert!(matches!(session, Some(Input::Agent(_))) && is_card(&session));
    // Even one that says it waits (a hand-written line): declined, the terminal asks.
    let chat = parse(&event(true), &vults_protocol::MachineId::local());
    assert!(matches!(chat, Some(Input::Chat(_))) && !is_card(&chat));
}
