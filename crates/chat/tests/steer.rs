//! Words sent while a Claude turn runs (X7) reach the CLI as a priority message and split the
//! reply where Claude reads them, against a stand-in `claude` on the PATH. One test: it changes
//! PATH. A batch stand-in on Windows, a bash one elsewhere.
#![allow(clippy::unwrap_used)]
use std::sync::{Arc, Mutex};
use vults_agents::driver::{Answer, Ask, BoxFuture, EndReason, Event, Input, Sink, Spec, SteerOutcome};
use vults_chat::launch::{Launcher, Os, Pipes, Process, Running, Stdin, Stdout};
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
    assert_eq!(
        steer.steer("too early".into()).await,
        SteerOutcome::Refused,
        "no turn runs: nothing to steer"
    );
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
    assert_eq!(steer.steer("say ORANGE".into()).await, SteerOutcome::Steered);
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

struct MockProc;
impl Process for MockProc {
    fn id(&self) -> Option<u32> {
        Some(1)
    }
    fn wait(
        &mut self,
    ) -> std::pin::Pin<
        Box<dyn std::future::Future<Output = std::io::Result<vults_chat::launch::Exit>> + Send + '_>,
    > {
        Box::pin(async { Ok(vults_chat::launch::Exit { code: Some(0) }) })
    }
    fn start_kill(&mut self) {}
}

type ScriptFn = Box<dyn FnOnce(tokio::io::DuplexStream, tokio::io::DuplexStream) + Send>;

struct CodexMockLauncher {
    script: Mutex<Option<ScriptFn>>,
}

impl std::fmt::Debug for CodexMockLauncher {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("CodexMockLauncher")
    }
}

impl Launcher for CodexMockLauncher {
    fn os(&self) -> Os {
        Os::Linux
    }
    fn command(&self, program: &str) -> tokio::process::Command {
        tokio::process::Command::new(program)
    }
    fn start<'a>(
        &'a self,
        _cmd: &'a mut tokio::process::Command,
        _pipes: Pipes,
    ) -> BoxFuture<'a, std::io::Result<Running>> {
        let script = self.script.lock().unwrap().take();
        Box::pin(async move {
            let (client_in, server_in) = tokio::io::duplex(8192);
            let (server_out, client_out) = tokio::io::duplex(8192);
            if let Some(run) = script {
                run(server_in, server_out);
            }
            Ok(Running::new(
                Box::new(MockProc),
                Some(Stdin::new(client_in)),
                Some(Stdout::new(client_out)),
                None,
            ))
        })
    }
}

#[tokio::test]
async fn codex_app_server_steer_maps_steered_refused_and_indeterminate() {
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
    let seen_steers: Arc<Mutex<Vec<serde_json::Value>>> = Arc::default();
    let seen_clone = seen_steers.clone();
    let launcher = Arc::new(CodexMockLauncher {
        script: Mutex::new(Some(Box::new(move |server_in, mut server_out| {
            tokio::spawn(async move {
                let mut lines = BufReader::new(server_in).lines();
                let mut steer_n = 0u32;
                while let Ok(Some(line)) = lines.next_line().await {
                    let v: serde_json::Value = serde_json::from_str(&line).unwrap();
                    let id = v.get("id").and_then(|x| x.as_u64());
                    let method = v.get("method").and_then(|x| x.as_str());
                    match (id, method) {
                        (Some(id), Some("initialize")) => {
                            let _ = server_out
                                .write_all(format!("{{\"id\":{id},\"result\":{{}}}}\n").as_bytes())
                                .await;
                        }
                        (Some(id), Some("thread/start")) => {
                            let _ = server_out
                                .write_all(
                                    format!(
                                        "{{\"id\":{id},\"result\":{{\"thread\":{{\"id\":\"th-1\"}}}}}}\n"
                                    )
                                    .as_bytes(),
                                )
                                .await;
                        }
                        (Some(id), Some("turn/start")) => {
                            let _ = server_out
                                .write_all(
                                    format!(
                                        "{{\"id\":{id},\"result\":{{\"turn\":{{\"id\":\"turn-1\"}}}}}}\n"
                                    )
                                    .as_bytes(),
                                )
                                .await;
                            let _ = server_out.write_all(b"{\"method\":\"item/agentMessage/delta\",\"params\":{\"delta\":\"part1\"}}\n").await;
                        }
                        (Some(id), Some("turn/steer")) => {
                            steer_n += 1;
                            seen_clone.lock().unwrap().push(v.clone());
                            if steer_n == 1 {
                                let _ = server_out
                                    .write_all(format!("{{\"id\":{id},\"result\":{{}}}}\n").as_bytes())
                                    .await;
                                let _ = server_out.write_all(b"{\"method\":\"item/agentMessage/delta\",\"params\":{\"delta\":\"part2\"}}\n").await;
                            } else if steer_n == 2 {
                                let _ = server_out.write_all(format!("{{\"id\":{id},\"error\":{{\"code\":-32000,\"message\":\"rejected\"}}}}\n").as_bytes()).await;
                            } else {
                                // Simulate turn completing while steer #3 is in flight (race!).
                                let _ = server_out.write_all(b"{\"method\":\"turn/completed\",\"params\":{\"threadId\":\"th-1\",\"turn\":{\"id\":\"turn-1\",\"status\":\"completed\",\"error\":null}}}\n").await;
                                break;
                            }
                        }
                        _ => {}
                    }
                }
            });
        }))),
    });
    let mut spec = Spec::in_dir(std::env::temp_dir());
    spec.settings = vults_agents::driver::Settings::User;
    let mut driver = drivers::resumed_on(launcher, Provider::Codex, spec, None).unwrap();
    let steer = driver.interrupter();
    assert_eq!(steer.steer("too early".into()).await, SteerOutcome::Refused);

    let sink = Arc::new(Record::default());
    let s2 = sink.clone();
    let turn = tokio::spawn(async move {
        let r = driver
            .send(
                &Input {
                    text: "go".into(),
                    ..Input::default()
                },
                &*s2,
            )
            .await;
        (driver, r)
    });
    for _ in 0..200 {
        if s2_has(&sink, "part1") {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
    }
    assert_eq!(steer.steer("first steer".into()).await, SteerOutcome::Steered);
    assert_eq!(steer.steer("second steer".into()).await, SteerOutcome::Refused);
    assert_eq!(
        steer.steer("raced steer".into()).await,
        SteerOutcome::Indeterminate
    );

    let (_driver, res) = tokio::time::timeout(std::time::Duration::from_secs(10), turn)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(res, Ok(()));
    assert_eq!(steer.steer("too late".into()).await, SteerOutcome::Refused);

    let sent = seen_steers.lock().unwrap().clone();
    assert_eq!(sent.len(), 3);
    assert_eq!(
        sent[0]["params"],
        serde_json::json!({ "threadId": "th-1", "turnId": "turn-1", "input": [{ "type": "text", "text": "first steer" }] })
    );

    let events = sink.0.lock().unwrap().clone();
    let p1 = events
        .iter()
        .position(|e| *e == Event::Text("part1".into()))
        .unwrap();
    let st = events
        .iter()
        .position(|e| *e == Event::Steered("first steer".into()))
        .unwrap();
    let p2 = events
        .iter()
        .position(|e| *e == Event::Text("part2".into()))
        .unwrap();
    assert!(p1 < st && st < p2, "{events:?}");
    assert!(!events.iter().any(|e| *e == Event::Steered("second steer".into())));
    assert!(!events.iter().any(|e| *e == Event::Steered("raced steer".into())));
}
