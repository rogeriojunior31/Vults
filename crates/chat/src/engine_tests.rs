//! Each engine's driver against what its CLI said in a recorded turn (`tests/fixtures`), played
//! through a launcher that starts nothing: subagents whose work must stay out of the reply and
//! must not end the turn, and a turn whose words sent mid-turn are never read back.

use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{Value, json};
use vults_agents::driver::{AgentDriver, Answer, Ask, BoxFuture, EndReason, Event, Input, Sink, Spec};

use crate::Provider;
use crate::launch::fake::Fake;
use crate::launch::{Launcher, Os};

/// A recording: for each message the app writes (`> type-or-method`), what the CLI answered.
fn sections(recording: &str) -> VecDeque<(String, Vec<String>)> {
    let mut sections = VecDeque::new();
    for line in recording
        .lines()
        .filter(|l| !l.trim().is_empty() && !l.starts_with('#'))
    {
        match line.strip_prefix("> ") {
            Some(on) => sections.push_back((on.trim().to_string(), Vec::new())),
            None => {
                serde_json::from_str::<Value>(line).unwrap_or_else(|e| panic!("{e}: {line}"));
                sections
                    .back_mut()
                    .expect("a line before any `>`")
                    .1
                    .push(line.to_string());
            }
        }
    }
    sections
}

/// Plays a recording: each message the app writes gets the next answer recorded for its kind,
/// with the request's own id on a response; a request with none recorded gets an empty result.
fn replay(recording: &str, read: Arc<Mutex<Vec<String>>>) -> impl Fn(&str) -> Vec<String> + Send + Sync {
    let sections = Mutex::new(sections(recording));
    move |line| {
        read.lock().unwrap().push(line.to_string());
        let sent: Value = serde_json::from_str(line).unwrap();
        let kind = sent["method"]
            .as_str()
            .or(sent["type"].as_str())
            .unwrap_or_default();
        let mut sections = sections.lock().unwrap();
        let Some(at) = sections.iter().position(|(on, _)| on == kind) else {
            return match (&sent["id"], sent["method"].is_string()) {
                (id, true) if !id.is_null() => vec![json!({"jsonrpc":"2.0","id":id,"result":{}}).to_string()],
                _ => Vec::new(),
            };
        };
        let (_, lines) = sections.remove(at).unwrap();
        lines
            .into_iter()
            .map(|l| {
                let mut v: Value = serde_json::from_str(&l).unwrap();
                if v.get("method").is_none() && (v.get("result").is_some() || v.get("error").is_some()) {
                    v["id"] = sent["id"].clone();
                }
                v.to_string()
            })
            .collect()
    }
}

#[derive(Default)]
struct Heard(Mutex<Vec<Event>>);

impl Heard {
    fn events(&self) -> Vec<Event> {
        self.0.lock().unwrap().clone()
    }

    fn text(&self) -> String {
        self.events()
            .iter()
            .filter_map(|e| match e {
                Event::Text(t) => Some(t.as_str()),
                _ => None,
            })
            .collect()
    }

    fn reasoning(&self) -> String {
        self.events()
            .iter()
            .filter_map(|e| match e {
                Event::Reasoning(t) => Some(t.as_str()),
                _ => None,
            })
            .collect()
    }
}

impl Sink for Heard {
    fn event(&self, event: Event) -> BoxFuture<'_, ()> {
        self.0.lock().unwrap().push(event);
        Box::pin(async {})
    }

    fn ask(&self, _: Ask) -> BoxFuture<'_, Answer> {
        Box::pin(async { Answer::Deny })
    }
}

fn spec() -> Spec {
    Spec::in_dir(PathBuf::from("/home/ana/site"))
}

fn input(text: &str) -> Input {
    Input {
        text: text.into(),
        ..Input::default()
    }
}

/// One turn of `driver`, which must end on its own well before a turn's idle limit.
async fn played(mut driver: Box<dyn AgentDriver>, heard: &Heard) -> Result<(), String> {
    tokio::time::timeout(Duration::from_secs(20), driver.send(&input("go"), heard))
        .await
        .expect("the turn ended")
}

#[tokio::test]
async fn claude_goes_on_with_its_own_report_when_a_background_subagent_ends_after_the_result() {
    let read = Arc::new(Mutex::new(Vec::new()));
    let fake = Fake::remote(
        Os::Linux,
        replay(
            include_str!("../tests/fixtures/claude-background-subagent.jsonl"),
            read,
        ),
    );
    let launcher: Arc<dyn Launcher> = fake;
    let driver = crate::drivers::resumed_on(launcher, Provider::Claude, spec(), None).unwrap();
    let heard = Heard::default();
    assert_eq!(played(driver, &heard).await, Ok(()));
    // The root's words, then Claude's own turn on what the subagent found, as one reply; the
    // subagent's words are its work, never the reply.
    assert_eq!(
        heard.text(),
        "I'll have a subagent scan the repository. It runs in the background.\n\nThe scan found four crates."
    );
    let events = heard.events();
    let ended = Event::ToolEnd {
        id: "task:toolu_scan01".into(),
        ok: true,
    };
    let at = events
        .iter()
        .position(|e| *e == ended)
        .expect("the subagent's row ends");
    assert!(events[at..].contains(&Event::Text("The scan found four crates.".into())));
    // Its steps show under the call that launched it.
    assert!(
        events
            .iter()
            .any(|e| matches!(e, Event::ToolStart { id, .. } if id.contains("toolu_read01"))),
        "{events:?}"
    );
    assert_eq!(events.last(), Some(&Event::TurnEnd(EndReason::Done)));
}

#[tokio::test]
async fn a_codex_subagents_thread_neither_speaks_in_the_reply_nor_ends_the_turn() {
    let read = Arc::new(Mutex::new(Vec::new()));
    let fake = Fake::remote(
        Os::Linux,
        replay(include_str!("../tests/fixtures/codex-child-thread.jsonl"), read),
    );
    let launcher: Arc<dyn Launcher> = fake;
    let driver = crate::drivers::resumed_on(launcher, Provider::Codex, spec(), None).unwrap();
    let heard = Heard::default();
    assert_eq!(played(driver, &heard).await, Ok(()));
    // Had the child's turn/completed ended the turn, the root's last words would be missing.
    assert_eq!(
        heard.text(),
        "Asking a helper to run the tests. All 212 tests pass."
    );
    assert!(!heard.reasoning().contains("helper plans"));
    let events = heard.events();
    assert_eq!(events.last(), Some(&Event::TurnEnd(EndReason::Done)));
    assert_eq!(
        events.iter().filter(|e| matches!(e, Event::TurnEnd(_))).count(),
        1
    );
    // The context is the root thread's, never the child's.
    assert!(
        !events
            .iter()
            .any(|e| matches!(e, Event::Context { used: Some(5200), .. })),
        "{events:?}"
    );
}

#[tokio::test]
async fn an_opencode_child_sessions_updates_never_speak_in_the_reply() {
    let read = Arc::new(Mutex::new(Vec::new()));
    let fake = Fake::remote(
        Os::Linux,
        replay(
            include_str!("../tests/fixtures/opencode-child-session.jsonl"),
            read,
        ),
    );
    let launcher: Arc<dyn Launcher> = fake;
    let driver = crate::drivers::acp_on(launcher, "opencode", spec(), None).unwrap();
    let heard = Heard::default();
    assert_eq!(played(driver, &heard).await, Ok(()));
    assert_eq!(heard.text(), "Delegating the search. It starts in src/main.rs.");
    assert!(heard.reasoning().is_empty(), "{}", heard.reasoning());
    let events = heard.events();
    // The child's plan is its own; the root keeps none.
    assert!(!events.iter().any(|e| matches!(e, Event::Plan(_))), "{events:?}");
    assert_eq!(events.last(), Some(&Event::TurnEnd(EndReason::Done)));
}

/// A Claude Code that takes words mid-turn but never reads them back: the turn's result comes,
/// and nothing after it.
fn deaf_to_steers(read: Arc<Mutex<Vec<String>>>) -> impl Fn(&str) -> Vec<String> + Send + Sync {
    move |line| {
        read.lock().unwrap().push(line.to_string());
        let v: Value = serde_json::from_str(line).unwrap();
        match (v["type"].as_str(), v["priority"].as_str()) {
            (Some("user"), None) => vec![
                json!({"type":"system","subtype":"init","session_id":"5d8e1f0a-2b7c-4e9d-8a31-6c0f2e4b7d19"}).to_string(),
                json!({"type":"stream_event","parent_tool_use_id":null,"event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"working"}}}).to_string(),
            ],
            (Some("user"), Some("next")) => vec![
                json!({"type":"result","subtype":"success","is_error":false,"result":"working"}).to_string(),
            ],
            _ => Vec::new(),
        }
    }
}

#[tokio::test(start_paused = true)]
async fn words_never_read_back_after_the_result_end_the_turn_after_a_grace() {
    let read = Arc::new(Mutex::new(Vec::new()));
    let fake = Fake::remote(Os::Linux, deaf_to_steers(read.clone()));
    let launcher: Arc<dyn Launcher> = fake;
    let mut driver = crate::drivers::resumed_on(launcher, Provider::Claude, spec(), None).unwrap();
    let steer = driver.interrupter();
    let heard = Arc::new(Heard::default());
    let turn = {
        let heard = heard.clone();
        tokio::spawn(async move { driver.send(&input("work"), &*heard).await })
    };
    while !heard.text().contains("working") {
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    assert_eq!(
        steer.steer("say ORANGE".into()).await,
        vults_agents::driver::SteerOutcome::Steered
    );
    let started = tokio::time::Instant::now();
    // Well under the turn's idle limit (15 minutes), which alone ended it before.
    let result = tokio::time::timeout(Duration::from_secs(120), turn)
        .await
        .expect("the turn ends without its words read back")
        .unwrap();
    assert_eq!(result, Ok(()));
    assert!(
        started.elapsed() >= Duration::from_secs(30),
        "the words had their grace"
    );
    let events = heard.events();
    assert!(
        !events.iter().any(|e| matches!(e, Event::Steered(_))),
        "{events:?}"
    );
    assert_eq!(events.last(), Some(&Event::TurnEnd(EndReason::Done)));
    assert!(read.lock().unwrap().iter().any(|l| l.contains("say ORANGE")));
}

/// A foreground task whose `task_notification` never comes holds nothing up after the result.
#[tokio::test(start_paused = true)]
async fn a_foreground_task_with_no_notification_does_not_hold_the_turn() {
    let read = Arc::new(Mutex::new(Vec::new()));
    let fake = Fake::remote(Os::Linux, move |line: &str| {
        read.lock().unwrap().push(line.to_string());
        if !line.contains(r#""type":"user""#) {
            return Vec::new();
        }
        vec![
            json!({"type":"system","subtype":"init","session_id":"5d8e1f0a-2b7c-4e9d-8a31-6c0f2e4b7d19"}).to_string(),
            json!({"type":"system","subtype":"task_started","task_id":"f1","task_type":"local_agent","description":"Check","tool_use_id":"toolu_fg1","is_backgrounded":false}).to_string(),
            json!({"type":"stream_event","parent_tool_use_id":null,"event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"checked"}}}).to_string(),
            json!({"type":"result","subtype":"success","is_error":false,"result":"checked"}).to_string(),
        ]
    });
    let launcher: Arc<dyn Launcher> = fake;
    let driver = crate::drivers::resumed_on(launcher, Provider::Claude, spec(), None).unwrap();
    let heard = Heard::default();
    let started = tokio::time::Instant::now();
    assert_eq!(played(driver, &heard).await, Ok(()));
    assert!(started.elapsed() < Duration::from_secs(5));
    assert_eq!(heard.text(), "checked");
}
