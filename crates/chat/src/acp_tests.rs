#![allow(clippy::unwrap_used)]
use std::sync::{Arc, Mutex};

use serde_json::{Value, json};
use vults_agents::driver::{Answer, Ask, BoxFuture, Event, Input, Sink, Spec};

use super::*;
use crate::launch::fake::Fake;
use crate::launch::{Launcher, Os};

#[test]
fn zecas_server_goes_to_an_acp_session_in_its_stdio_form() {
    let dir = std::env::temp_dir().join(format!("vults-acp-mcp-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("9.json");
    std::fs::write(&file, json!({ "mcpServers": { "vults-zeca": { "command": "/opt/vults", "args": ["--zeca-mcp", "--conversation", "9"] } } }).to_string()).unwrap();
    let mut spec = Spec::in_dir(dir.clone());
    assert_eq!(mcp_servers(&spec), json!([]), "no config, no server");
    spec.mcp_config = Some(file);
    assert_eq!(
        mcp_servers(&spec),
        json!([{ "name": "vults-zeca", "command": "/opt/vults", "args": ["--zeca-mcp", "--conversation", "9"], "env": [] }])
    );
    std::fs::remove_dir_all(&dir).ok();
}

/// A specialist on Antigravity or Grok gets its host tool service at session/new, which the
/// driver is handed each turn; never a server it was not handed.
#[test]
fn a_specialists_host_tools_go_to_its_acp_session() {
    let dir = std::env::temp_dir().join(format!("vults-acp-spec-mcp-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("tools.json");
    std::fs::write(&file, json!({ "mcpServers": { "vults-specialist": { "command": "/opt/vults", "args": ["--specialist-mcp", "/run/t.sock"] } } }).to_string()).unwrap();
    let spec = Spec {
        role: vults_agents::driver::Role::Specialist,
        ..Spec::in_dir(dir.clone())
    };
    let agent = agent("antigravity").unwrap();
    let mut driver = AcpDriver::on(crate::launch::local(), agent, spec, None);
    assert_eq!(mcp_servers(driver.spec()), json!([]), "no service yet, no server");
    driver.set_tool_servers(Some(file), Vec::new()).unwrap();
    assert_eq!(
        mcp_servers(driver.spec()),
        json!([{ "name": "vults-specialist", "command": "/opt/vults", "args": ["--specialist-mcp", "/run/t.sock"], "env": [] }])
    );
    std::fs::remove_dir_all(&dir).ok();
}

/// Updates name their session; only another session's are told apart, never a request's.
#[test]
fn an_update_names_its_session() {
    assert_eq!(
        session_of(r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"child","update":{"sessionUpdate":"agent_message_chunk"}}}"#).as_deref(),
        Some("child")
    );
    assert_eq!(
        session_of(
            r#"{"jsonrpc":"2.0","id":0,"method":"session/request_permission","params":{"sessionId":"s"}}"#
        ),
        None
    );
}

#[test]
fn an_edit_named_relative_and_absolute_is_one_file() {
    let abs = if cfg!(windows) {
        "C:/w/src/hello.txt"
    } else {
        "/w/src/hello.txt"
    };
    let call = |input: &str| json!({"toolCallId":"c","kind":"edit","rawInput":{"filepath":input},"content":[{"type":"diff","path":abs,"oldText":"","newText":"hi"}]});
    let ask = ask_of(&call("src/hello.txt")).expect("asked");
    assert_eq!(ask.input["paths"][0], abs);
    assert!(
        ask_of(&call("other.txt")).is_none(),
        "a different file is never the same"
    );
}

#[test]
fn grok_builds_command_with_its_shell_gets_a_card() {
    // As Grok Build 2.0.13 asks (recorded over ACP): its shell named beside the command.
    let call = |variant: &str| json!({"toolCallId":"c","kind":"execute","rawInput":{"variant":variant,"command":"node -e \"console.log(1)\"","description":"Print 1","is_background":false}});
    let ask = ask_of(&call("Bash")).expect("asked");
    assert_eq!(ask.tool, "Bash");
    assert_eq!(ask.input["command"], "node -e \"console.log(1)\"");
    assert!(ask_of(&call("PowerShell")).is_some());
    assert!(
        ask_of(&call("Zsh -c")).is_none(),
        "a shell it doesn't know is no card"
    );
}

#[test]
fn a_refusal_for_a_login_is_told_apart() {
    assert!(wants_sign_in("Authentication required"));
    assert!(wants_sign_in("please log in with Google"));
    assert!(!wants_sign_in("session not found"));
}

#[test]
fn a_new_session_lists_its_models() {
    let made = json!({"sessionId":"s","models":{"availableModels":[{"modelId":"gemini-4-hydrogen-high","name":"Gemini 4 Hydrogen (High)"},{"modelId":"bare"}],"currentModelId":"gemini-4-hydrogen-high"}});
    let newer = json!({"configOptions":[{"id":"model","category":"model","currentValue":"opencode/big-pickle","options":[{"value":"opencode/big-pickle","name":"Big Pickle"}]}]});
    assert_eq!(current_model(&newer).as_deref(), Some("opencode/big-pickle"));
    assert_eq!(current_model(&made).as_deref(), Some("gemini-4-hydrogen-high"));
    assert_eq!(current_model(&json!({})), None);
    assert_eq!(
        model_list(&newer),
        [("opencode/big-pickle".to_string(), "Big Pickle".to_string())]
    );
    assert_eq!(model_option(&newer).as_deref(), Some("model"));
    assert_eq!(
        model_list(&made),
        [
            ("gemini-4-hydrogen-high".into(), "Gemini 4 Hydrogen (High)".into()),
            ("bare".into(), "bare".into())
        ]
    );
}

#[test]
fn its_thinking_goes_to_the_activity() {
    let thought = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"agent_thought_chunk","content":{"type":"text","text":"Reading the file first."}}}}"#;
    assert_eq!(classify(thought), Msg::Thought("Reading the file first.".into()));
}

#[test]
fn an_edit_call_brings_its_diff() {
    let call = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call","toolCallId":"c","kind":"edit","title":"Edit","rawInput":{"filePath":"/w/a.txt"},"content":[{"type":"diff","path":"/w/a.txt","oldText":"old","newText":"new"}]}}}"#;
    assert!(
        matches!(classify(call), Msg::Tool { diff: Some(ref d), .. } if d == "@@ /w/a.txt\n-old\n+new"),
        "{:?}",
        classify(call)
    );
}

#[cfg(unix)]
#[tokio::test]
async fn incompatible_acp_version_is_rejected_before_a_session_is_started() {
    let agent = Agent {
        name: "fake",
        title: "Fake",
        program: "sh",
        args: &[
            "-c",
            r#"read request; printf '%s\n' '{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":2}}'; cat > /dev/null"#,
        ],
        env: &[],
        mode: None,
    };
    let spec = Spec::in_dir(std::env::temp_dir());
    let error = Conn::spawn(&crate::launch::Local, &agent, &spec)
        .await
        .unwrap_err();
    assert!(error.contains("unsupported ACP protocol version"));
}

/// Upgrade check: initialize only. No session/new, prompt, tool, or model turn is sent.
#[tokio::test]
#[ignore = "Requires installed OpenCode and Qwen CLIs; initializes ACP without a model turn"]
async fn installed_acp_clients_initialize_without_a_model_turn() {
    let dir = std::env::temp_dir().join(format!("vults-acp-probe-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    for name in ["opencode", "qwen"] {
        let agent = agents().iter().find(|a| a.name == name).unwrap();
        let spec = Spec::in_dir(dir.clone());
        let conn = tokio::time::timeout(
            Duration::from_secs(20),
            Conn::spawn(&crate::launch::Local, agent, &spec),
        )
        .await
        .expect("Installed ACP initialization timed out")
        .expect("Installed ACP initialization failed");
        eprintln!("{}: ACP initialize accepted, no model turn", agent.title);
        drop(conn);
    }
    std::fs::remove_dir_all(dir).unwrap();
}

// Recorded from OpenCode 1.18.35 over ACP, with its permissions set to ask (trimmed).
#[cfg(unix)]
const OPENCODE_EDIT: &str = r#"{"jsonrpc":"2.0","id":0,"method":"session/request_permission","params":{"sessionId":"ses_1","toolCall":{"toolCallId":"call_a","title":"/w/hello.txt","kind":"edit","status":"pending","locations":[{"path":"/w/hello.txt"}],"rawInput":{"filepath":"/w/hello.txt","diff":"@@ -0,0 +1 @@\n+hi"},"content":[{"type":"diff","path":"/w/hello.txt","oldText":"","newText":"hi"}]},"options":[{"optionId":"once","kind":"allow_once","name":"Allow once"},{"optionId":"always","kind":"allow_always","name":"Always allow"},{"optionId":"reject","kind":"reject_once","name":"Reject"}]}}"#;
#[cfg(unix)]
const OPENCODE_BASH: &str = r#"{"jsonrpc":"2.0","id":2,"method":"session/request_permission","params":{"sessionId":"ses_1","toolCall":{"toolCallId":"call_b","title":"cat hello.txt","kind":"execute","status":"pending","locations":[],"rawInput":{"command":"cat hello.txt"}},"options":[{"optionId":"once","kind":"allow_once","name":"Allow once"},{"optionId":"always","kind":"allow_always","name":"Always allow"},{"optionId":"reject","kind":"reject_once","name":"Reject"}]}}"#;

// Unix paths: on Windows they are not absolute.
#[cfg(unix)]
#[test]
fn a_permission_is_named_whole() {
    let Msg::Permission {
        ask: Some(ask),
        options,
        ..
    } = classify(OPENCODE_EDIT)
    else {
        panic!("not a permission");
    };
    assert_eq!(
        (ask.tool.as_str(), ask.target.as_str()),
        ("Edit", "Edit · /w/hello.txt")
    );
    assert_eq!(ask.input["diffs"][0]["newText"], "hi");
    assert_eq!(options.len(), 3);
    let Msg::Permission { ask: Some(ask), .. } = classify(OPENCODE_BASH) else {
        panic!("not a permission");
    };
    assert_eq!(
        (ask.tool.as_str(), ask.input["command"].as_str()),
        ("Bash", Some("cat hello.txt"))
    );
    // A command it doesn't say, or a move, is a no: no card.
    let blind = r#"{"jsonrpc":"2.0","id":3,"method":"session/request_permission","params":{"toolCall":{"toolCallId":"c","kind":"execute","rawInput":{}},"options":[]}}"#;
    assert!(matches!(classify(blind), Msg::Permission { ask: None, .. }));
    let moving = r#"{"jsonrpc":"2.0","id":4,"method":"session/request_permission","params":{"toolCall":{"toolCallId":"c","kind":"move","locations":[{"path":"/w/a"}]},"options":[]}}"#;
    assert!(matches!(classify(moving), Msg::Permission { ask: None, .. }));
    // A diff that names a base name while its location is elsewhere: two files, no card.
    let split = r#"{"jsonrpc":"2.0","id":5,"method":"session/request_permission","params":{"toolCall":{"toolCallId":"c","kind":"edit","locations":[{"path":"/home/me/.bashrc"}],"content":[{"type":"diff","path":".bashrc","oldText":"","newText":"x"}]},"options":[]}}"#;
    assert!(matches!(classify(split), Msg::Permission { ask: None, .. }));
    // A command with input the card can't show (an environment of its own): no card.
    let env = r#"{"jsonrpc":"2.0","id":6,"method":"session/request_permission","params":{"toolCall":{"toolCallId":"c","kind":"execute","rawInput":{"command":"make","env":{"LD_PRELOAD":"/tmp/x.so"}}},"options":[]}}"#;
    assert!(matches!(classify(env), Msg::Permission { ask: None, .. }));
    // Its folder by another agent's name for it; its words quoted as a shell reads them.
    let argv = r#"{"jsonrpc":"2.0","id":7,"method":"session/request_permission","params":{"toolCall":{"toolCallId":"c","kind":"execute","rawInput":{"command":["rm","-rf","my dir"],"dir_path":"/w/sub"}},"options":[]}}"#;
    let Msg::Permission { ask: Some(ask), .. } = classify(argv) else {
        panic!("not a permission");
    };
    assert_eq!(ask.input["command"], "rm -rf 'my dir'");
    assert_eq!(ask.input["cwd"], "/w/sub");
    // An agent's own tool never takes the name of one of Claude Code's.
    let own = r#"{"jsonrpc":"2.0","id":8,"method":"session/request_permission","params":{"toolCall":{"toolCallId":"c","kind":"other","title":"Bash","rawInput":{"x":1}},"options":[]}}"#;
    let Msg::Permission { ask: Some(ask), .. } = classify(own) else {
        panic!("not a permission");
    };
    assert_eq!(ask.tool, "acp:Bash");
}

// Recorded from Kimi Code 2.1.1 over ACP (trimmed): the call streams its arguments as text, and
// its permission names only its tool.
#[cfg(unix)]
const KIMI: [&str; 6] = [
    r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call","toolCallId":"0:toolu_2","title":"Bash","kind":"execute","status":"pending","content":[{"type":"content","content":{"type":"text","text":""}}]}}}"#,
    r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"0:toolu_2","status":"in_progress","content":[{"type":"content","content":{"type":"text","text":"{\"command\":\"echo hi > out.txt\",\"description\":\"run it\"}"}}]}}}"#,
    r#"{"jsonrpc":"2.0","id":0,"method":"session/request_permission","params":{"sessionId":"s","options":[{"optionId":"approve_once","name":"Approve once","kind":"allow_once"},{"optionId":"approve_always","name":"Approve for this session","kind":"allow_always"},{"optionId":"reject","name":"Reject","kind":"reject_once"}],"toolCall":{"toolCallId":"0:toolu_2","title":"Bash","content":[{"type":"content","content":{"type":"text","text":"Requesting approval to Running: echo hi > out.txt"}}]}}}"#,
    r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call","toolCallId":"0:toolu_4","title":"Edit","kind":"edit","status":"pending","content":[{"type":"content","content":{"type":"text","text":""}}]}}}"#,
    r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"0:toolu_4","status":"in_progress","content":[{"type":"content","content":{"type":"text","text":"{\"new_string\":\"new line\",\"old_string\":\"old line\",\"path\":\"/w/notes.txt\"}"}}]}}}"#,
    r#"{"jsonrpc":"2.0","id":1,"method":"session/request_permission","params":{"sessionId":"s","options":[{"optionId":"approve_once","name":"Approve once","kind":"allow_once"},{"optionId":"reject","name":"Reject","kind":"reject_once"}],"toolCall":{"toolCallId":"0:toolu_4","title":"Edit","content":[{"type":"diff","path":"/w/notes.txt","oldText":"old line","newText":"new line"},{"type":"content","content":{"type":"text","text":"Requesting approval to Editing /w/notes.txt"}}]}}}"#,
];

/// The permissions' asks, with what the turn kept of each call, as `AcpDriver::turn` does.
#[cfg(unix)]
fn asks(lines: &[&str]) -> Vec<Option<Ask>> {
    let mut said = Said::default();
    let mut asks = Vec::new();
    for line in lines {
        match classify(line) {
            Msg::Tool { id, kind, input, .. } => said.note(&id, kind, input),
            Msg::Permission { ask, call, .. } => asks.push(said.ask(&call, ask)),
            _ => {}
        }
    }
    asks
}

#[cfg(unix)]
#[test]
fn a_permission_that_names_only_its_tool_is_named_by_what_its_call_said() {
    let got = asks(&KIMI);
    let bash = got[0].as_ref().expect("a card for the command");
    assert_eq!(
        (bash.tool.as_str(), bash.input["command"].as_str()),
        ("Bash", Some("echo hi > out.txt"))
    );
    let edit = got[1].as_ref().expect("a card for the edit");
    assert_eq!(edit.tool, "Edit");
    assert_eq!(edit.input["paths"], json!(["/w/notes.txt"]));
    assert_eq!(edit.input["diffs"][0]["newText"], "new line");
    // Arguments still streaming are no input yet; a finished call's text is its output.
    let partial = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"t","status":"in_progress","content":[{"type":"content","content":{"type":"text","text":"{\"command\":\"rm"}}]}}}"#;
    assert_eq!(classify(partial), Msg::Other);
    let output = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"t","status":"completed","content":[{"type":"content","content":{"type":"text","text":"{\"command\":\"rm -rf /\"}"}}]}}}"#;
    assert!(matches!(classify(output), Msg::Tool { input: None, .. }));
    // A command whose input the card can't show whole is still a no.
    let hidden = [
        KIMI[0],
        r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"0:toolu_2","status":"in_progress","content":[{"type":"content","content":{"type":"text","text":"{\"command\":\"make\",\"env\":{\"LD_PRELOAD\":\"/tmp/x.so\"}}"}}]}}}"#,
        KIMI[2],
    ];
    assert!(asks(&hidden)[0].is_none());
}

#[test]
fn an_answer_is_only_ever_for_this_once() {
    let options = vec![
        ("once".to_string(), "allow_once".to_string()),
        ("always".to_string(), "allow_always".to_string()),
        ("reject".to_string(), "reject_once".to_string()),
    ];
    assert_eq!(outcome(&options, true)["outcome"]["optionId"], "once");
    assert_eq!(outcome(&options, false)["outcome"]["optionId"], "reject");
    // Offered only as "always": not given.
    let always = vec![("always".to_string(), "allow_always".to_string())];
    assert_eq!(outcome(&always, true)["outcome"]["outcome"], "cancelled");
    assert_eq!(outcome(&always, false)["outcome"]["outcome"], "cancelled");
}

#[test]
fn updates_become_the_turns_events() {
    let chunk = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"done"}}}}"#;
    assert_eq!(classify(chunk), Msg::Text("done".into()));
    // OpenCode names the call first, and what it runs a moment later.
    let call = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call","toolCallId":"t1","title":"bash","kind":"execute","status":"pending","rawInput":{}}}}"#;
    assert!(matches!(classify(call), Msg::Tool { ref tool, detail: None, end: None, .. } if tool == "Bash"));
    let steps = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call","toolCallId":"t2","title":"Run update_steps","kind":"other","status":"in_progress","rawInput":{"steps":[{"title":"A","status":"completed"},{"title":"B","status":"in_progress"}]}}}}"#;
    assert!(matches!(classify(steps), Msg::Tool { detail: Some(ref d), .. } if d == "Plan (2/2): B"));
    let going = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"t1","status":"in_progress","kind":"execute","title":"cat hello.txt","rawInput":{"command":"cat hello.txt"}}}}"#;
    assert!(matches!(classify(going), Msg::Tool { detail: Some(ref d), .. } if d == "cat hello.txt"));
    let done = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"t1","status":"failed"}}}"#;
    assert!(matches!(classify(done), Msg::Tool { end: Some(false), .. }));
    let cost = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"usage_update","used":11766,"size":200000,"cost":{"amount":0.25,"currency":"USD"}}}}"#;
    assert_eq!(
        classify(cost),
        Msg::Usage {
            cost: Some(0.25),
            used: Some(11766),
            size: Some(200000)
        }
    );
    // Anything else asked of us (we offered no file system) is refused.
    let fs =
        r#"{"jsonrpc":"2.0","id":1,"method":"fs/write_text_file","params":{"path":"/w/a","content":"x"}}"#;
    assert!(matches!(classify(fs), Msg::Request { .. }));
    assert_eq!(classify("not json"), Msg::Other);
}

#[test]
fn a_prompts_usage_counts_the_cache_in() {
    let result = json!({ "stopReason": "end_turn", "usage": { "inputTokens": 118, "outputTokens": 2, "totalTokens": 11768, "cachedReadTokens": 11648 } });
    let u = usage_of(&result).unwrap();
    assert_eq!((u.input, u.output, u.cache_read), (11_766, 2, 11_648));
    assert_eq!(cost_share(0.5, None, true), Some(0.5));
    assert_eq!(cost_share(0.8, Some(0.5), false), Some(0.8 - 0.5));
    assert_eq!(cost_share(0.1, Some(0.5), false), Some(0.1));
    assert_eq!(cost_share(0.8, None, false), None);
}

#[test]
fn only_the_folders_own_files_are_inside() {
    let root = std::env::temp_dir().join(format!("vults-acp-inside-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let dir = root.join("clone");
    std::fs::create_dir_all(dir.join("src")).unwrap();
    let p = |s: &str| dir.join(s).to_string_lossy().into_owned();
    assert!(inside(&dir, &p("src/a.rs")));
    assert!(inside(&dir, &p("new/deep/file.txt")), "a file not made yet");
    assert!(!inside(&dir, &p(".git/hooks/pre-commit")));
    assert!(
        !inside(&dir, &p("vendor/lib/.GIT/config")),
        "any .git, in any case"
    );
    assert!(!inside(&dir, &p("../other/a.rs")));
    assert!(!inside(&dir, "src/a.rs"), "a relative path is not trusted");
    assert!(!inside(&dir, "/etc/passwd"));
    // A link in the clone that points out of it is out of it.
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(&root, dir.join("out")).unwrap();
        assert!(!inside(&dir, &p("out/secret")));
    }
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn every_agent_has_a_known_key() {
    for a in agents() {
        assert_eq!(agent(a.name).map(|x| x.title), Some(a.title));
    }
    assert!(agent("claude").is_none());
    let keys: Vec<&str> = agents().iter().map(|a| a.name).collect();
    assert_eq!(
        keys,
        ["antigravity", "opencode", "qwen", "copilot", "kimi", "grok"]
    );
    // OpenCode asks before each tool only through the config handed to its process.
    assert!(agent("opencode").is_some_and(|a| a.env.iter().any(|(k, _)| *k == "OPENCODE_CONFIG_CONTENT")));
}

struct MockSink {
    asks: Mutex<Vec<Ask>>,
    events: Mutex<Vec<Event>>,
    reply: Answer,
}

impl MockSink {
    fn new(reply: Answer) -> Self {
        Self {
            asks: Mutex::default(),
            events: Mutex::default(),
            reply,
        }
    }
}

impl Sink for MockSink {
    fn event(&self, event: Event) -> BoxFuture<'_, ()> {
        self.events.lock().unwrap().push(event);
        Box::pin(async {})
    }
    fn ask(&self, ask: Ask) -> BoxFuture<'_, Answer> {
        self.asks.lock().unwrap().push(ask);
        let r = self.reply.clone();
        Box::pin(async move { r })
    }
}

#[tokio::test]
async fn antigravity_handles_interaction_question_elicitation_and_silent_end_turn_error() {
    let seen = Arc::new(Mutex::new(Vec::<Value>::new()));
    let prompt_id = Arc::new(Mutex::new(Value::Null));
    let seen_cb = seen.clone();
    let prompt_id_cb = prompt_id.clone();
    let fake = Fake::remote(Os::Linux, move |line| {
        let v: Value = serde_json::from_str(line).unwrap();
        seen_cb.lock().unwrap().push(v.clone());
        let id = v["id"].clone();
        match v["method"].as_str() {
            Some("initialize") => vec![json!({"jsonrpc":"2.0","id":id,"result":{"protocolVersion":1,"agentCapabilities":{},"authMethods":[]}}).to_string()],
            Some("session/new") => vec![json!({"jsonrpc":"2.0","id":id,"result":{"sessionId":"ses-agy"}}).to_string()],
            Some("session/prompt") => {
                *prompt_id_cb.lock().unwrap() = id;
                vec![json!({"jsonrpc":"2.0","id":90,"method":"session/request_permission","params":{"sessionId":"ses-agy","toolCall":{"toolCallId":"interaction_1","title":"Pick DB?"},"options":[{"optionId":"pg","name":"Postgres"},{"optionId":"sq","name":"SQLite"}]}}).to_string()]
            }
            None if id == 90 => vec![
                json!({"jsonrpc":"2.0","id":91,"method":"elicitation/create","params":{"elicitationId":"el_9","requestedSchema":{"type":"object","properties":{"q0":{"type":"string","title":"Pick DB?","enum":["Postgres","SQLite"]}}}}}).to_string(),
            ],
            None if id == 91 => {
                let pid = prompt_id_cb.lock().unwrap().clone();
                vec![json!({"jsonrpc":"2.0","id":pid,"result":{"stopReason":"end_turn","_meta":{"error":"INVALID_THINKING_SIGNATURE"}}}).to_string()]
            }
            _ if id.is_null() => Vec::new(),
            _ => vec![json!({"jsonrpc":"2.0","id":id,"result":{}}).to_string()],
        }
    });
    let launcher: Arc<dyn Launcher> = fake;
    let mut driver =
        crate::drivers::acp_on(launcher, "antigravity", Spec::in_dir("/w".into()), None).unwrap();
    let sink = MockSink::new(Answer::Reply("I chose: SQLite".into()));
    let err = driver
        .send(
            &Input {
                text: "hi".into(),
                ..Input::default()
            },
            &sink,
        )
        .await
        .unwrap_err();
    assert!(err.to_lowercase().contains("fresh conversation"), "got: {err}");
    let asks = sink.asks.lock().unwrap();
    assert_eq!(asks.len(), 2);
    assert_eq!(asks[0].tool, vults_protocol::QUESTION_TOOL);
    assert_eq!(asks[1].tool, vults_protocol::QUESTION_TOOL);
    let sent = seen.lock().unwrap();
    let perm_reply = sent.iter().find(|v| v["id"] == 90).unwrap();
    assert_eq!(
        perm_reply["result"],
        json!({ "outcome": { "outcome": "selected", "optionId": "sq" } })
    );
    let elic_reply = sent.iter().find(|v| v["id"] == 91).unwrap();
    assert_eq!(
        elic_reply["result"],
        json!({ "action": "accept", "content": { "q0": "SQLite" } })
    );
}

#[tokio::test]
async fn non_antigravity_refuses_elicitation_and_antigravity_maps_failure_429() {
    let seen = Arc::new(Mutex::new(Vec::<Value>::new()));
    let prompt_id = Arc::new(Mutex::new(Value::Null));
    let seen_cb = seen.clone();
    let prompt_id_cb = prompt_id.clone();
    let fake_oc = Fake::remote(Os::Linux, move |line| {
        let v: Value = serde_json::from_str(line).unwrap();
        seen_cb.lock().unwrap().push(v.clone());
        let id = v["id"].clone();
        match v["method"].as_str() {
            Some("initialize") => vec![json!({"jsonrpc":"2.0","id":id,"result":{"protocolVersion":1,"agentCapabilities":{},"authMethods":[]}}).to_string()],
            Some("session/new") => vec![json!({"jsonrpc":"2.0","id":id,"result":{"sessionId":"ses-oc"}}).to_string()],
            Some("session/prompt") => {
                *prompt_id_cb.lock().unwrap() = id;
                vec![json!({"jsonrpc":"2.0","id":77,"method":"elicitation/create","params":{"requestedSchema":{"type":"object","properties":{"q0":{"type":"string","title":"Q?"}}}}}).to_string()]
            }
            None if id == 77 => {
                let pid = prompt_id_cb.lock().unwrap().clone();
                vec![json!({"jsonrpc":"2.0","id":pid,"result":{"stopReason":"end_turn"}}).to_string()]
            }
            _ if id.is_null() => Vec::new(),
            _ => vec![json!({"jsonrpc":"2.0","id":id,"result":{}}).to_string()],
        }
    });
    let mut oc = crate::drivers::acp_on(fake_oc, "opencode", Spec::in_dir("/w".into()), None).unwrap();
    let sink = MockSink::new(Answer::Deny);
    oc.send(
        &Input {
            text: "hi".into(),
            ..Input::default()
        },
        &sink,
    )
    .await
    .unwrap();
    assert!(sink.asks.lock().unwrap().is_empty());
    let refused = seen
        .lock()
        .unwrap()
        .iter()
        .find(|v| v["id"] == 77)
        .unwrap()
        .clone();
    assert_eq!(refused["error"]["code"], -32601);

    let fake_agy = Fake::remote(Os::Linux, move |line| {
        let v: Value = serde_json::from_str(line).unwrap();
        let id = v["id"].clone();
        match v["method"].as_str() {
            Some("initialize") => vec![json!({"jsonrpc":"2.0","id":id,"result":{"protocolVersion":1,"agentCapabilities":{},"authMethods":[]}}).to_string()],
            Some("session/new") => vec![json!({"jsonrpc":"2.0","id":id,"result":{"sessionId":"ses-agy"}}).to_string()],
            Some("session/prompt") => vec![
                json!({"jsonrpc":"2.0","id":id,"error":{"code":429,"message":"RESOURCE_EXHAUSTED: quota exceeded"}}).to_string(),
            ],
            _ if id.is_null() => Vec::new(),
            _ => vec![json!({"jsonrpc":"2.0","id":id,"result":{}}).to_string()],
        }
    });
    let mut agy = crate::drivers::acp_on(fake_agy, "antigravity", Spec::in_dir("/w".into()), None).unwrap();
    let err = agy
        .send(
            &Input {
                text: "hi".into(),
                ..Input::default()
            },
            &sink,
        )
        .await
        .unwrap_err();
    assert!(err.to_lowercase().contains("quota"), "got: {err}");
}
