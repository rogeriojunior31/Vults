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
    // No pid: a made-up one is signalled as a process group when the connection drops, and -1
    // there is every process of the user (on CI, the runner itself).
    fn id(&self) -> Option<u32> {
        None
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
        serde_json::json!({ "threadId": "th-1", "expectedTurnId": "turn-1", "input": [{ "type": "text", "text": "first steer" }] })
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

#[tokio::test]
async fn antigravity_acp_steer_dispatches_concurrent_prompt_and_maps_outcomes() {
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
    let seen_prompts: Arc<Mutex<Vec<serde_json::Value>>> = Arc::default();
    let seen_methods: Arc<Mutex<Vec<String>>> = Arc::default();
    let seen_prompts_c = seen_prompts.clone();
    let seen_methods_c = seen_methods.clone();
    let launcher = Arc::new(CodexMockLauncher {
        script: Mutex::new(Some(Box::new(move |server_in, mut server_out| {
            tokio::spawn(async move {
                let mut lines = BufReader::new(server_in).lines();
                let mut prompt_ids = Vec::new();
                while let Ok(Some(line)) = lines.next_line().await {
                    let v: serde_json::Value = serde_json::from_str(&line).unwrap();
                    let id = v.get("id").and_then(|x| x.as_u64());
                    let method = v
                        .get("method")
                        .and_then(|x| x.as_str())
                        .unwrap_or_default()
                        .to_string();
                    seen_methods_c.lock().unwrap().push(method.clone());
                    match (id, method.as_str()) {
                        (Some(id), "initialize") => {
                            let _ = server_out.write_all(format!("{{\"jsonrpc\":\"2.0\",\"id\":{id},\"result\":{{\"protocolVersion\":1,\"agentCapabilities\":{{}}}}}}\n").as_bytes()).await;
                        }
                        (Some(id), "session/new") => {
                            let _ = server_out.write_all(format!("{{\"jsonrpc\":\"2.0\",\"id\":{id},\"result\":{{\"sessionId\":\"agy-ses-1\"}}}}\n").as_bytes()).await;
                        }
                        (Some(id), "session/set_mode") => {
                            let _ = server_out
                                .write_all(
                                    format!("{{\"jsonrpc\":\"2.0\",\"id\":{id},\"result\":{{}}}}\n")
                                        .as_bytes(),
                                )
                                .await;
                        }
                        (Some(id), "session/prompt") => {
                            seen_prompts_c.lock().unwrap().push(v.clone());
                            prompt_ids.push(id);
                            if prompt_ids.len() == 1 {
                                let _ = server_out.write_all(b"{\"jsonrpc\":\"2.0\",\"method\":\"session/update\",\"params\":{\"sessionId\":\"agy-ses-1\",\"update\":{\"sessionUpdate\":\"agent_message_chunk\",\"content\":{\"type\":\"text\",\"text\":\"part1\"}}}}\n").await;
                            } else {
                                let _ = server_out.write_all(b"{\"jsonrpc\":\"2.0\",\"method\":\"session/update\",\"params\":{\"sessionId\":\"agy-ses-1\",\"update\":{\"sessionUpdate\":\"agent_message_chunk\",\"content\":{\"type\":\"text\",\"text\":\"part2\"}}}}\n").await;
                                for pid in prompt_ids.drain(..) {
                                    let _ = server_out.write_all(format!("{{\"jsonrpc\":\"2.0\",\"id\":{pid},\"result\":{{\"stopReason\":\"end_turn\"}}}}\n").as_bytes()).await;
                                }
                            }
                        }
                        _ => {}
                    }
                }
            });
        }))),
    });

    let mut driver =
        drivers::acp_on(launcher, "antigravity", Spec::in_dir(std::env::temp_dir()), None).unwrap();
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
    assert_eq!(steer.steer("redirect".into()).await, SteerOutcome::Steered);
    let (_driver, res) = tokio::time::timeout(std::time::Duration::from_secs(10), turn)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(res, Ok(()));
    assert_eq!(steer.steer("too late".into()).await, SteerOutcome::Refused);

    assert!(
        !seen_methods.lock().unwrap().iter().any(|m| m == "session/cancel"),
        "steer must not cancel"
    );
    let prompts = seen_prompts.lock().unwrap().clone();
    assert_eq!(prompts.len(), 2);
    assert_eq!(prompts[1]["params"]["sessionId"], "agy-ses-1");
    assert_eq!(prompts[1]["params"]["prompt"][0]["text"], "redirect");

    let events = sink.0.lock().unwrap().clone();
    let p1 = events
        .iter()
        .position(|e| *e == Event::Text("part1".into()))
        .unwrap();
    let st = events
        .iter()
        .position(|e| *e == Event::Steered("redirect".into()))
        .unwrap();
    let p2 = events
        .iter()
        .position(|e| *e == Event::Text("part2".into()))
        .unwrap();
    assert!(p1 < st && st < p2, "{events:?}");
}

#[tokio::test]
async fn antigravity_acp_plan_mode_and_accept_edits_enforce_permissions() {
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
    struct AskSpy(Mutex<Vec<String>>);
    impl Sink for AskSpy {
        fn event(&self, _: Event) -> BoxFuture<'_, ()> {
            Box::pin(async {})
        }
        fn ask(&self, ask: Ask) -> BoxFuture<'_, Answer> {
            self.0.lock().unwrap().push(ask.tool);
            Box::pin(async { Answer::Deny })
        }
    }

    let root = std::env::temp_dir().join(format!("vults-agy-perm-{}", std::process::id()));
    let work = root.join("ws");
    std::fs::create_dir_all(&work).unwrap();
    let inside_file = work.join("a.rs").to_string_lossy().replace('\\', "/");
    let outside_file = root.join("outside.rs").to_string_lossy().replace('\\', "/");

    let decisions: Arc<Mutex<Vec<(u64, String)>>> = Arc::default();
    let decisions_c = decisions.clone();
    let in_f = inside_file.clone();
    let out_f = outside_file.clone();
    let launcher = Arc::new(CodexMockLauncher {
        script: Mutex::new(Some(Box::new(move |server_in, mut server_out| {
            tokio::spawn(async move {
                let mut lines = BufReader::new(server_in).lines();
                let mut turn_n = 0u32;
                let mut active_prompt = None::<u64>;
                let opts = serde_json::json!([
                    { "optionId": "once", "kind": "allow_once", "name": "Allow" },
                    { "optionId": "reject", "kind": "reject_once", "name": "Reject" }
                ]);
                while let Ok(Some(line)) = lines.next_line().await {
                    let v: serde_json::Value = serde_json::from_str(&line).unwrap();
                    let id = v.get("id").and_then(|x| x.as_u64());
                    let method = v.get("method").and_then(|x| x.as_str()).unwrap_or_default();
                    match (id, method) {
                        (Some(id), "initialize") => {
                            let _ = server_out.write_all(format!("{{\"jsonrpc\":\"2.0\",\"id\":{id},\"result\":{{\"protocolVersion\":1,\"agentCapabilities\":{{}}}}}}\n").as_bytes()).await;
                        }
                        (Some(id), "session/new") => {
                            let _ = server_out.write_all(format!("{{\"jsonrpc\":\"2.0\",\"id\":{id},\"result\":{{\"sessionId\":\"ses-p\"}}}}\n").as_bytes()).await;
                        }
                        (Some(id), "session/set_mode") => {
                            let _ = server_out
                                .write_all(
                                    format!("{{\"jsonrpc\":\"2.0\",\"id\":{id},\"result\":{{}}}}\n")
                                        .as_bytes(),
                                )
                                .await;
                        }
                        (Some(id), "session/prompt") => {
                            turn_n += 1;
                            active_prompt = Some(id);
                            let req = if turn_n == 1 {
                                serde_json::json!({"jsonrpc":"2.0","id":101,"method":"session/request_permission","params":{"sessionId":"ses-p","options":opts,"toolCall":{"toolCallId":"t1","title":"read_file","kind":"read"}}})
                            } else {
                                serde_json::json!({"jsonrpc":"2.0","id":201,"method":"session/request_permission","params":{"sessionId":"ses-p","options":opts,"toolCall":{"toolCallId":"t4","title":"replace_file_content","kind":"edit","rawInput":{"TargetFile":in_f}}}})
                            };
                            let _ = server_out.write_all(format!("{req}\n").as_bytes()).await;
                        }
                        (Some(rid), "") => {
                            let opt = v["result"]["outcome"]["optionId"]
                                .as_str()
                                .unwrap_or("cancelled")
                                .to_string();
                            decisions_c.lock().unwrap().push((rid, opt));
                            let next = match rid {
                                101 => Some(
                                    serde_json::json!({"jsonrpc":"2.0","id":102,"method":"session/request_permission","params":{"sessionId":"ses-p","options":opts,"toolCall":{"toolCallId":"t2","title":"edit_file","kind":"edit","rawInput":{"TargetFile":in_f}}}}),
                                ),
                                102 => Some(
                                    serde_json::json!({"jsonrpc":"2.0","id":103,"method":"session/request_permission","params":{"sessionId":"ses-p","options":opts,"toolCall":{"toolCallId":"t3","title":"run_command","kind":"execute","rawInput":{"command":"ls"}}}}),
                                ),
                                201 => Some(
                                    serde_json::json!({"jsonrpc":"2.0","id":202,"method":"session/request_permission","params":{"sessionId":"ses-p","options":opts,"toolCall":{"toolCallId":"t5","title":"write_file","kind":"edit","rawInput":{"TargetFile":out_f}}}}),
                                ),
                                202 => Some(
                                    serde_json::json!({"jsonrpc":"2.0","id":203,"method":"session/request_permission","params":{"sessionId":"ses-p","options":opts,"toolCall":{"toolCallId":"t6","title":"run_command","kind":"execute","rawInput":{"command":"echo hi"}}}}),
                                ),
                                _ => None,
                            };
                            if let Some(n) = next {
                                let _ = server_out.write_all(format!("{n}\n").as_bytes()).await;
                            } else if let Some(pid) = active_prompt.take() {
                                let _ = server_out.write_all(format!("{{\"jsonrpc\":\"2.0\",\"id\":{pid},\"result\":{{\"stopReason\":\"end_turn\"}}}}\n").as_bytes()).await;
                            }
                        }
                        _ => {}
                    }
                }
            });
        }))),
    });

    let mut spec = Spec::in_dir(work);
    spec.accept_edits = true;
    let mut driver = drivers::acp_on(launcher, "antigravity", spec, None).unwrap();
    let spy = AskSpy(Mutex::default());

    // Turn 1: plan_mode=true overrides accept_edits=true: read_file auto-allowed, edit & bash denied without human card.
    driver
        .send(
            &Input {
                text: "plan".into(),
                plan_mode: true,
                ..Input::default()
            },
            &spy,
        )
        .await
        .unwrap();
    assert!(
        spy.0.lock().unwrap().is_empty(),
        "plan mode must not open human card"
    );

    // Turn 2: plan_mode=false with accept_edits=true: the driver allows nothing itself; every edit and
    // command reaches the app (its Accept edits tier applies policies and audits), here a spy that says no.
    driver.set_accept_edits(true);
    driver
        .send(
            &Input {
                text: "edit".into(),
                plan_mode: false,
                ..Input::default()
            },
            &spy,
        )
        .await
        .unwrap();
    assert_eq!(
        *spy.0.lock().unwrap(),
        vec!["Edit".to_string(), "Edit".to_string(), "Bash".to_string()]
    );
    assert_eq!(
        *decisions.lock().unwrap(),
        vec![
            (101, "once".into()),
            (102, "reject".into()),
            (103, "reject".into()),
            (201, "reject".into()),
            (202, "reject".into()),
            (203, "reject".into()),
        ]
    );
    std::fs::remove_dir_all(&root).ok();
}

#[tokio::test]
async fn antigravity_acp_steer_indeterminate_on_pipe_failure_and_opencode_refused() {
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
    let make_launcher = |close_after_prompt: bool| {
        Arc::new(CodexMockLauncher {
            script: Mutex::new(Some(Box::new(move |server_in, mut server_out| {
                tokio::spawn(async move {
                    let mut lines = BufReader::new(server_in).lines();
                    while let Ok(Some(line)) = lines.next_line().await {
                        let v: serde_json::Value = serde_json::from_str(&line).unwrap();
                        let id = v.get("id").and_then(|x| x.as_u64());
                        let method = v.get("method").and_then(|x| x.as_str()).unwrap_or_default();
                        match (id, method) {
                            (Some(id), "initialize") => {
                                let _ = server_out.write_all(format!("{{\"jsonrpc\":\"2.0\",\"id\":{id},\"result\":{{\"protocolVersion\":1,\"agentCapabilities\":{{}}}}}}\n").as_bytes()).await;
                            }
                            (Some(id), "session/new") => {
                                let _ = server_out.write_all(format!("{{\"jsonrpc\":\"2.0\",\"id\":{id},\"result\":{{\"sessionId\":\"s1\"}}}}\n").as_bytes()).await;
                            }
                            (Some(id), "session/set_mode") => {
                                let _ = server_out
                                    .write_all(
                                        format!("{{\"jsonrpc\":\"2.0\",\"id\":{id},\"result\":{{}}}}\n")
                                            .as_bytes(),
                                    )
                                    .await;
                            }
                            (Some(id), "session/prompt") => {
                                let _ = server_out.write_all(b"{\"jsonrpc\":\"2.0\",\"method\":\"session/update\",\"params\":{\"sessionId\":\"s1\",\"update\":{\"sessionUpdate\":\"agent_message_chunk\",\"content\":{\"type\":\"text\",\"text\":\"ready\"}}}}\n").await;
                                if close_after_prompt {
                                    drop(lines);
                                    tokio::time::sleep(std::time::Duration::from_millis(200)).await;
                                    break;
                                } else {
                                    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
                                    let _ = server_out.write_all(format!("{{\"jsonrpc\":\"2.0\",\"id\":{id},\"result\":{{\"stopReason\":\"end_turn\"}}}}\n").as_bytes()).await;
                                }
                            }
                            _ => {}
                        }
                    }
                });
            }))),
        })
    };

    // Non-antigravity ACP agent refuses mid-turn steer.
    let mut oc = drivers::acp_on(
        make_launcher(false),
        "opencode",
        Spec::in_dir(std::env::temp_dir()),
        None,
    )
    .unwrap();
    let oc_steer = oc.interrupter();
    let oc_sink = Arc::new(Record::default());
    let oc_s2 = oc_sink.clone();
    let oc_turn = tokio::spawn(async move {
        oc.send(
            &Input {
                text: "hi".into(),
                ..Input::default()
            },
            &*oc_s2,
        )
        .await
    });
    for _ in 0..200 {
        if s2_has(&oc_sink, "ready") {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(5)).await;
    }
    assert_eq!(oc_steer.steer("nope".into()).await, SteerOutcome::Refused);
    assert_eq!(oc_turn.await.unwrap(), Ok(()));

    // Antigravity returns Indeterminate when stdin pipe closes mid-flight before/during steer write.
    let mut agy = drivers::acp_on(
        make_launcher(true),
        "antigravity",
        Spec::in_dir(std::env::temp_dir()),
        None,
    )
    .unwrap();
    let agy_steer = agy.interrupter();
    let agy_sink = Arc::new(Record::default());
    let agy_s2 = agy_sink.clone();
    let agy_turn = tokio::spawn(async move {
        agy.send(
            &Input {
                text: "hi".into(),
                ..Input::default()
            },
            &*agy_s2,
        )
        .await
    });
    for _ in 0..200 {
        if s2_has(&agy_sink, "ready") {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(5)).await;
    }
    tokio::time::sleep(std::time::Duration::from_millis(30)).await;
    assert_eq!(agy_steer.steer("lost".into()).await, SteerOutcome::Indeterminate);
    let _ = agy_turn.await.unwrap();
}
