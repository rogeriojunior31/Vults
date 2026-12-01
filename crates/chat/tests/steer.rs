//! Words sent while a Claude turn runs (X7) reach the CLI as a priority message and split the
//! reply where Claude reads them, against a stand-in `claude` on the PATH. One test: it changes
//! PATH. A batch stand-in on Windows, a bash one elsewhere.
#![allow(clippy::unwrap_used)]
use std::sync::{Arc, Mutex};
use vults_agents::driver::{Answer, Ask, BoxFuture, EndReason, Event, Input, Sink, Spec};
use vults_chat::{Provider, drivers};

#[derive(Default)]
struct Record(Mutex<Vec<Event>>);
impl Sink for Record {
    fn event(&self, event: Event) -> BoxFuture<'_, ()> {
        self.0.lock().unwrap().push(event);
        Box::pin(async {})
    }
    fn ask(&self, _: Ask) -> BoxFuture<'_, Answer> {
        Box::pin(std::future::pending())
    }
}

// The stand-in reads the first message, says a word, waits for the steer line, echoes it as
// Claude Code does with --replay-user-messages, then answers both in one result.
#[cfg(unix)]
const SCRIPT: &str = r#"#!/usr/bin/env bash
IFS= read -r -t 10 _first
echo '{"type":"system","subtype":"init","session_id":"sess-1"}'
echo '{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"working"}}}'
IFS= read -r -t 10 second
printf '%s
' "$second" > steer.txt
echo '{"type":"user","isReplay":true,"uuid":"00000000-0000-4000-8000-000000000001","message":{"role":"user","content":"say ORANGE"}}'
echo '{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"ORANGE"}}}'
echo '{"type":"result","subtype":"success","is_error":false,"result":"ORANGE"}'
while IFS= read -r -t 5 _line; do :; done
"#;
#[cfg(windows)]
const SCRIPT: &str = "@echo off\r\nset /p first=\r\necho {\"type\":\"system\",\"subtype\":\"init\",\"session_id\":\"sess-1\"}\r\necho {\"type\":\"stream_event\",\"event\":{\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_delta\",\"text\":\"working\"}}}\r\nset /p second=\r\necho %second% > steer.txt\r\necho {\"type\":\"user\",\"isReplay\":true,\"uuid\":\"00000000-0000-4000-8000-000000000001\",\"message\":{\"role\":\"user\",\"content\":\"say ORANGE\"}}\r\necho {\"type\":\"stream_event\",\"event\":{\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_delta\",\"text\":\"ORANGE\"}}}\r\necho {\"type\":\"result\",\"subtype\":\"success\",\"is_error\":false,\"result\":\"ORANGE\"}\r\nmore >nul\r\n";

#[tokio::test]
async fn words_sent_mid_turn_reach_claude_and_split_the_reply() {
    let root = std::env::temp_dir().join(format!("vults-steer-{}", std::process::id()));
    let bin = root.join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    #[cfg(windows)]
    let path = {
        std::fs::write(bin.join("claude.cmd"), SCRIPT).unwrap();
        format!("{};{}", bin.display(), std::env::var("PATH").unwrap_or_default())
    };
    #[cfg(unix)]
    let path = {
        use std::os::unix::fs::PermissionsExt;
        std::fs::write(bin.join("claude"), SCRIPT).unwrap();
        std::fs::set_permissions(bin.join("claude"), std::fs::Permissions::from_mode(0o755)).unwrap();
        format!("{}:{}", bin.display(), std::env::var("PATH").unwrap_or_default())
    };
    // SAFETY: this binary's only test, before any other thread reads the environment.
    unsafe { std::env::set_var("PATH", path) };
    let work = root.join("w");
    std::fs::create_dir_all(&work).unwrap();
    let mut driver = drivers::for_cli(Provider::Claude, Spec::in_dir(work.clone())).unwrap();
    let steer = driver.interrupter();
    assert!(!steer.steer("too early".into()), "no turn runs: nothing to steer");
    let sink = Arc::new(Record::default());
    let s2 = sink.clone();
    let turn = tokio::spawn(async move {
        let r = driver
            .send(
                &Input {
                    text: "work".into(),
                    ..Input::default()
                },
                &*s2,
            )
            .await;
        (driver, r)
    });
    for _ in 0..200 {
        if s2_has(&sink, "working") {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    assert!(steer.steer("say ORANGE".into()));
    let (_driver, result) = tokio::time::timeout(std::time::Duration::from_secs(20), turn)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(result, Ok(()));
    let events = sink.0.lock().unwrap().clone();
    let sent = std::fs::read_to_string(work.join("steer.txt")).unwrap();
    std::fs::remove_dir_all(&root).ok();
    assert!(
        sent.contains("\"priority\":\"next\"") && sent.contains("say ORANGE"),
        "{sent}"
    );
    let steered = events
        .iter()
        .position(|e| *e == Event::Steered("say ORANGE".into()))
        .unwrap();
    let orange = events
        .iter()
        .position(|e| *e == Event::Text("ORANGE".into()))
        .unwrap();
    assert!(steered < orange);
    assert_eq!(events.last(), Some(&Event::TurnEnd(EndReason::Done)));
}

fn s2_has(sink: &Record, text: &str) -> bool {
    sink.0
        .lock()
        .unwrap()
        .iter()
        .any(|e| *e == Event::Text(text.into()))
}
