//! Each driver through a launcher that starts nothing: what it asks a machine to run, and a
//! whole turn played by a script. A launch in a WSL distro gets the Linux forms whatever this
//! was built for; a launch on this computer gets what it always got.

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use serde_json::{Value, json};
use vults_agents::driver::{Answer, Ask, BoxFuture, EndReason, Event, Input, Sink, Spec};

use crate::Provider;
use crate::launch::fake::Fake;
use crate::launch::{Launcher, Os, Pipes};

/// What a turn said and asked, with one answer for every card.
struct Heard {
    events: Mutex<Vec<Event>>,
    asks: Mutex<Vec<Ask>>,
    answer: Answer,
}

impl Heard {
    fn allowing() -> Self {
        Self {
            events: Mutex::default(),
            asks: Mutex::default(),
            answer: Answer::Allow,
        }
    }

    fn text(&self) -> String {
        self.events
            .lock()
            .unwrap()
            .iter()
            .filter_map(|e| match e {
                Event::Text(t) => Some(t.as_str()),
                _ => None,
            })
            .collect()
    }

    fn ended(&self) -> Option<EndReason> {
        self.events.lock().unwrap().iter().find_map(|e| match e {
            Event::TurnEnd(end) => Some(end.clone()),
            _ => None,
        })
    }
}

impl Sink for Heard {
    fn event(&self, event: Event) -> BoxFuture<'_, ()> {
        self.events.lock().unwrap().push(event);
        Box::pin(async {})
    }

    fn ask(&self, ask: Ask) -> BoxFuture<'_, Answer> {
        self.asks.lock().unwrap().push(ask);
        let answer = self.answer.clone();
        Box::pin(async move { answer })
    }
}

/// The user says yes to every card.
struct Yes;

impl crate::Approver for Yes {
    fn wait(&self, _: &str, _: &str, _: &str) -> tokio::sync::oneshot::Receiver<Answer> {
        let (tx, rx) = tokio::sync::oneshot::channel();
        let _ = tx.send(Answer::Allow);
        rx
    }
}

/// A conversation in a distro's folder, with every path as the distro names it.
fn distro_spec() -> Spec {
    Spec {
        env: vec![(vults_protocol::ZECA_ENV.into(), "1".into())],
        mcp_config: Some(PathBuf::from("/home/ana/.vults/chat/c7/mcp.json")),
        ..Spec::in_dir(PathBuf::from("/home/ana/site"))
    }
}

fn said(lines: &Arc<Mutex<Vec<String>>>) -> Vec<Value> {
    lines
        .lock()
        .unwrap()
        .iter()
        .map(|l| serde_json::from_str(l).unwrap())
        .collect()
}

/// A Claude Code that answers a message with a word, asks to run a command and ends.
fn claude_script(read: Arc<Mutex<Vec<String>>>) -> impl Fn(&str) -> Vec<String> + Send + Sync {
    move |line| {
        read.lock().unwrap().push(line.to_string());
        let v: Value = serde_json::from_str(line).unwrap();
        match v["type"].as_str() {
            Some("user") => vec![
                json!({"type":"system","subtype":"init","session_id":"s-1"}).to_string(),
                json!({"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"ok"}}})
                    .to_string(),
                json!({"type":"control_request","request_id":"r1","request":{"subtype":"can_use_tool","tool_name":"Bash","input":{"command":"echo hi"}}})
                    .to_string(),
            ],
            Some("control_response") => vec![
                json!({"type":"result","subtype":"success","is_error":false,"result":"ok","usage":{"input_tokens":1,"output_tokens":1}})
                    .to_string(),
                "<exit>".into(),
            ],
            _ => Vec::new(),
        }
    }
}

#[tokio::test]
async fn claude_in_a_distro_is_asked_for_by_name_with_linux_forms_and_plays_a_whole_turn() {
    let read = Arc::new(Mutex::new(Vec::new()));
    let fake = Fake::remote(Os::Linux, claude_script(read.clone()));
    let launcher: Arc<dyn Launcher> = fake.clone();
    let mut driver = crate::drivers::resumed_on(launcher, Provider::Claude, distro_spec(), None).unwrap();
    let heard = Heard::allowing();
    let turn = Input {
        text: "run it".into(),
        files: vec![PathBuf::from("/home/ana/.vults/inbox/c7/shot.png")],
        ..Input::default()
    };
    driver.send(&turn, &heard).await.unwrap();

    let asked = fake.asked();
    assert_eq!(asked.len(), 1);
    let asked = &asked[0];
    // The bare name: the distro finds it on its login shell's PATH. No Windows file, no shim.
    assert_eq!(asked.program, "claude");
    // The instructions on the command line, as on Linux, whatever this was built for.
    assert!(asked.args.iter().any(|a| a == "--append-system-prompt"));
    assert!(!asked.args.iter().any(|a| a == "--append-system-prompt-file"));
    // Its folder, its MCP config and the attachment's folder are the distro's own paths, untouched.
    assert_eq!(asked.cwd.as_deref(), Some("/home/ana/site"));
    assert!(asked.has(["--mcp-config", "/home/ana/.vults/chat/c7/mcp.json"]));
    assert!(asked.has(["--add-dir", "/home/ana/.vults/inbox/c7"]));
    // Nothing of this computer's environment is sent: only what marks the chat's own CLI, so the
    // distro's hook reports it as Zeca's and never as a session, and how long a hand-off may wait.
    assert_eq!(
        asked.env,
        [
            (
                "CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT".to_string(),
                Some("4260000".to_string())
            ),
            (vults_protocol::ZECA_ENV.to_string(), Some("1".to_string())),
        ]
    );
    assert_eq!(asked.pipes, Pipes::IN_ERR);

    // The turn itself: the message went in, the card came out and its answer went back.
    let lines = said(&read);
    assert_eq!(lines[0]["type"], "user");
    let message = lines[0]["message"]["content"].as_str().unwrap();
    assert!(
        message.contains("/home/ana/.vults/inbox/c7/shot.png"),
        "{message}"
    );
    assert!(message.ends_with("run it"));
    assert_eq!(lines[1]["response"]["response"]["behavior"], "allow");
    assert_eq!(heard.text(), "ok");
    let asks = heard.asks.lock().unwrap();
    assert_eq!(asks.len(), 1);
    assert_eq!(asks[0].tool, "Bash");
    assert_eq!(asks[0].input["command"], "echo hi");
    assert_eq!(heard.ended(), Some(EndReason::Done));
    assert_eq!(driver.session(), Some("s-1"));
}

#[tokio::test]
async fn claude_on_windows_still_gets_its_instructions_in_a_file_that_goes_with_the_turn() {
    let read = Arc::new(Mutex::new(Vec::new()));
    let fake = Arc::new(Fake {
        local: true,
        ..Arc::try_unwrap(Fake::remote(Os::Windows, claude_script(read))).unwrap()
    });
    let spec = Spec::in_dir(std::env::temp_dir());
    let heard = Heard::allowing();
    let (mut session, mut seen) = (None, None);
    crate::claude::turn(
        fake.as_ref(),
        &spec,
        &mut session,
        &mut seen,
        &Input {
            text: "hi".into(),
            ..Input::default()
        },
        &heard,
        &crate::drivers::Stop::default(),
    )
    .await
    .unwrap();
    let asked = &fake.asked()[0];
    let at = asked
        .args
        .iter()
        .position(|a| a == "--append-system-prompt-file")
        .expect("a file on Windows");
    assert!(!asked.args.iter().any(|a| a == "--append-system-prompt"));
    let file = PathBuf::from(&asked.args[at + 1]);
    assert!(file.starts_with(std::env::temp_dir()));
    assert!(!file.exists(), "the file goes when the turn ends");
    // And the same Windows CLI on a Linux or macOS machine of its own is not a case: a local
    // launch there keeps the command line.
    let linux = Fake::remote(Os::Linux, |_| vec!["<exit>".into()]);
    let cmd = crate::claude::command_on(linux.as_ref(), &spec, &Input::default(), None, None);
    assert!(cmd.as_std().get_args().any(|a| a == "--append-system-prompt"));
}

#[tokio::test]
async fn a_cli_that_is_not_in_the_distro_says_so() {
    let fake = Arc::new(Fake {
        installed: false,
        ..Arc::try_unwrap(Fake::remote(Os::Linux, |_| Vec::new())).unwrap()
    });
    let heard = Heard::allowing();
    let (mut session, mut seen) = (None, None);
    let error = crate::claude::turn(
        fake.as_ref(),
        &distro_spec(),
        &mut session,
        &mut seen,
        &Input::default(),
        &heard,
        &crate::drivers::Stop::default(),
    )
    .await
    .unwrap_err();
    assert_eq!(error, "The Claude CLI isn't installed.");
}

/// A Codex app-server that opens a thread and answers a turn with a word.
fn codex_script(read: Arc<Mutex<Vec<String>>>) -> impl Fn(&str) -> Vec<String> + Send + Sync {
    move |line| {
        read.lock().unwrap().push(line.to_string());
        let v: Value = serde_json::from_str(line).unwrap();
        let id = v["id"].clone();
        match v["method"].as_str() {
            Some("initialize") => vec![json!({"id":id,"result":{}}).to_string()],
            Some("thread/start") => vec![json!({"id":id,"result":{"thread":{"id":"t-1"}}}).to_string()],
            Some("turn/start") => vec![
                json!({"id":id,"result":{"turn":{"id":"u-1"}}}).to_string(),
                json!({"method":"item/agentMessage/delta","params":{"threadId":"t-1","turnId":"u-1","itemId":"i","delta":"ok"}})
                    .to_string(),
                json!({"method":"turn/completed","params":{"threadId":"t-1","turn":{"id":"u-1","items":[],"status":"completed","error":null}}})
                    .to_string(),
            ],
            _ => Vec::new(),
        }
    }
}

#[tokio::test]
async fn codex_in_a_distro_runs_its_app_server_there_in_the_distros_folder() {
    let read = Arc::new(Mutex::new(Vec::new()));
    let fake = Fake::remote(Os::Linux, codex_script(read.clone()));
    let launcher: Arc<dyn Launcher> = fake.clone();
    let mut driver = crate::drivers::resumed_on(launcher, Provider::Codex, distro_spec(), None).unwrap();
    let heard = Heard::allowing();
    let turn = Input {
        text: "say ok".into(),
        files: vec![PathBuf::from("/home/ana/.vults/inbox/c7/shot.png")],
        ..Input::default()
    };
    driver.send(&turn, &heard).await.unwrap();
    let asked = &fake.asked()[0];
    assert_eq!(asked.program, "codex");
    assert_eq!(asked.args[0], "app-server");
    // No user hooks: the chat never shows up on the distro's flock as a session.
    assert!(asked.has(["-c", "features.hooks=false"]));
    assert_eq!(asked.cwd.as_deref(), Some("/home/ana/site"));
    assert_eq!(asked.var(vults_protocol::ZECA_ENV), Some("1"));
    assert_eq!(asked.pipes, Pipes::IN);
    let lines = said(&read);
    let start = lines.iter().find(|l| l["method"] == "thread/start").unwrap();
    assert_eq!(start["params"]["cwd"], "/home/ana/site");
    let turn = lines.iter().find(|l| l["method"] == "turn/start").unwrap();
    // The image is named by its path in the distro, where the copy is.
    assert_eq!(
        turn["params"]["input"][1],
        json!({"type":"localImage","path":"/home/ana/.vults/inbox/c7/shot.png"})
    );
    assert_eq!(heard.text(), "ok");
    assert_eq!(heard.ended(), Some(EndReason::Done));
    assert_eq!(driver.session(), Some("t-1"));
}

/// A made-up sign-in of this computer's Codex, in a throwaway folder, for this thread's tests:
/// an access token shaped as Codex's (a JWT naming a user), its account, and the refresh token
/// and API key that must never leave this computer.
struct MadeUpLogin {
    dir: PathBuf,
    token: String,
}

impl MadeUpLogin {
    fn new(name: &str) -> Self {
        use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
        let dir = std::env::temp_dir().join(format!("vults-made-up-login-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let claims = json!({"https://api.openai.com/auth": {"chatgpt_user_id": "user-made-up"}});
        let token = format!(
            "e30.{}.made-up-signature",
            URL_SAFE_NO_PAD.encode(claims.to_string())
        );
        let file = dir.join("auth.json");
        std::fs::write(
            &file,
            json!({"OPENAI_API_KEY": "NEVER_SENT_KEY", "tokens": {"access_token": token, "refresh_token": "NEVER_SENT_REFRESH", "account_id": "account-made-up"}})
                .to_string(),
        )
        .unwrap();
        crate::codex_isolation::TEST_AUTH.with(|path| *path.borrow_mut() = Some(file));
        Self { dir, token }
    }
}

impl Drop for MadeUpLogin {
    fn drop(&mut self) {
        crate::codex_isolation::TEST_AUTH.with(|path| *path.borrow_mut() = None);
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

/// A managed Codex app-server: its config as a clean one reports it (with the servers it was
/// given), a login taken in memory, a thread and a turn.
fn managed_codex_script(
    read: Arc<Mutex<Vec<String>>>,
    servers: &'static [&'static str],
) -> impl Fn(&str) -> Vec<String> + Send + Sync {
    move |line| {
        read.lock().unwrap().push(line.to_string());
        let v: Value = serde_json::from_str(line).unwrap();
        let id = v["id"].clone();
        let mcp: serde_json::Map<String, Value> =
            servers.iter().map(|s| (s.to_string(), json!({}))).collect();
        match v["method"].as_str() {
            Some("config/read") => vec![
                json!({"id":id,"result":{"config":{"project_doc_max_bytes":0,"cli_auth_credentials_store":"ephemeral","mcp_servers":mcp}}})
                    .to_string(),
            ],
            Some("account/login/start") => vec![json!({"id":id,"result":{"type":"chatgptAuthTokens"}}).to_string()],
            _ => codex_script(Arc::default())(line),
        }
    }
}

#[tokio::test]
async fn a_clean_codex_in_a_distro_gets_a_home_there_and_this_computers_sign_in_in_memory_only() {
    let login = MadeUpLogin::new("clean");
    let read = Arc::new(Mutex::new(Vec::new()));
    let fake = Fake::remote(Os::Linux, managed_codex_script(read.clone(), &["vults-zeca"]));
    // The home this computer keeps for clean conversations: never made here for a distro's.
    let here = login.dir.join("chat").join("codex");
    let spec = Spec {
        settings: vults_agents::driver::Settings::Isolated,
        state_dir: Some(here.clone()),
        mcp_servers: vec![vults_agents::driver::McpServer {
            name: "vults-zeca".into(),
            command: "/home/ana/.vults/bin/vults-wsl".into(),
            args: vec![
                "--mcp-relay".into(),
                "/home/ana/.vults/chat/c7/mcp.json".into(),
                "vults-zeca".into(),
            ],
        }],
        ..distro_spec()
    };
    let launcher: Arc<dyn Launcher> = fake.clone();
    let mut driver = crate::drivers::resumed_on(launcher, Provider::Codex, spec, None).unwrap();
    let heard = Heard::allowing();
    driver
        .send(
            &Input {
                text: "say ok".into(),
                ..Input::default()
            },
            &heard,
        )
        .await
        .unwrap();
    assert_eq!(heard.text(), "ok");
    assert_eq!(driver.session(), Some("t-1"));

    // The home, asked of the distro by the place this computer keeps it and the login's hash;
    // then the new thread recorded there as its own.
    let homes = fake.homes.lock().unwrap().clone();
    assert_eq!(homes.len(), 2, "{homes:?}");
    assert!(homes[0].scope.starts_with('s') && homes[0].scope.len() == 17);
    assert_eq!(homes[0].account.len(), 64);
    assert_eq!((homes[0].thread.as_deref(), homes[0].own), (None, false));
    assert_eq!((homes[1].thread.as_deref(), homes[1].own), (Some("t-1"), true));
    assert_eq!(
        (&homes[1].scope, &homes[1].account),
        (&homes[0].scope, &homes[0].account)
    );
    let root = format!(
        "/home/ana/.vults/codex/{}/accounts/{}",
        homes[0].scope, homes[0].account
    );

    // Started with nothing of where it starts, its home the distro's, every option of a clean one.
    let asked = &fake.asked()[0];
    assert_eq!(asked.program, "codex");
    assert_eq!(asked.pipes, crate::launch::Pipes::IN_CLEAN);
    assert_eq!(asked.var("CODEX_HOME"), Some(root.as_str()));
    assert_eq!(asked.var("HOME"), Some(format!("{root}/home").as_str()));
    assert_eq!(
        asked.var("XDG_CONFIG_HOME"),
        Some(format!("{root}/home/.config").as_str())
    );
    assert_eq!(asked.var("PATH"), None, "the distro's own PATH, set there");
    assert!(asked.args.iter().any(|a| a == "--strict-config"));
    assert!(asked.has(["-c", "cli_auth_credentials_store=\"ephemeral\""]));
    assert!(asked.has(["-c", "project_doc_max_bytes=0"]));
    assert!(
        asked
            .args
            .iter()
            .any(|a| a == "mcp_servers.vults-zeca.command=\"/home/ana/.vults/bin/vults-wsl\"")
    );
    // The sign-in is on no command line and in no variable.
    let everything = format!("{:?} {:?}", asked.args, asked.env);
    assert!(!everything.contains(&login.token) && !everything.contains("NEVER_SENT"));

    // It crossed once, on the CLI's input: the access token and the account, nothing else.
    let lines = read.lock().unwrap().clone();
    let logins: Vec<&String> = lines.iter().filter(|l| l.contains(&login.token)).collect();
    assert_eq!(logins.len(), 1, "{lines:?}");
    let sent: Value = serde_json::from_str(logins[0]).unwrap();
    assert_eq!(sent["method"], "account/login/start");
    assert_eq!(
        sent["params"],
        json!({"type":"chatgptAuthTokens","accessToken":login.token,"chatgptAccountId":"account-made-up"})
    );
    assert!(!lines.iter().any(|l| l.contains("NEVER_SENT")));
    // Its config was read before and after the login, and held to the clean one.
    assert_eq!(lines.iter().filter(|l| l.contains("config/read")).count(), 2);
    // Nothing was made on this computer for it.
    assert!(!here.exists());
}

#[tokio::test]
async fn a_clean_codex_in_a_distro_goes_on_only_with_a_thread_its_home_opened() {
    let _login = MadeUpLogin::new("resume");
    // The distro says the thread is none of this home's.
    struct Lost(Arc<Fake>);
    impl std::fmt::Debug for Lost {
        fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("Lost")
        }
    }
    impl Launcher for Lost {
        fn os(&self) -> Os {
            Os::Linux
        }
        fn is_local(&self) -> bool {
            false
        }
        fn command(&self, program: &str) -> tokio::process::Command {
            self.0.command(program)
        }
        fn start<'a>(
            &'a self,
            command: &'a mut tokio::process::Command,
            pipes: Pipes,
        ) -> std::pin::Pin<
            Box<dyn std::future::Future<Output = std::io::Result<crate::launch::Running>> + Send + 'a>,
        > {
            self.0.start(command, pipes)
        }
        fn codex_home<'a>(
            &'a self,
            ask: crate::launch::HomeAsk,
        ) -> std::pin::Pin<
            Box<
                dyn std::future::Future<Output = Result<crate::launch::Home, crate::launch::HomeError>>
                    + Send
                    + 'a,
            >,
        > {
            let lost = ask.thread.is_some();
            Box::pin(async move {
                if lost {
                    Err(crate::launch::HomeError::Unfit(
                        vults_agents::codex_runtime::Unfit::Lost,
                    ))
                } else {
                    Err(crate::launch::HomeError::Said("unreachable".into()))
                }
            })
        }
    }
    let fake = Fake::remote(Os::Linux, |_| Vec::new());
    let lost = Lost(fake.clone());
    let spec = Spec {
        settings: vults_agents::driver::Settings::Isolated,
        state_dir: Some(std::env::temp_dir().join("vults-clean-resume")),
        ..distro_spec()
    };
    let refused = crate::codex_server::AppServer::start(&lost, &spec, Some("t-9"))
        .await
        .unwrap_err();
    assert!(
        refused.starts_with("This Codex conversation belongs to another login"),
        "{refused}"
    );
    assert!(fake.asked().is_empty(), "nothing started");
    // A machine that makes no home at all (a launcher's default): its sentence, nothing started.
    let bare = Fake::remote(Os::Linux, |_| Vec::new());
    struct Bare(Arc<Fake>);
    impl std::fmt::Debug for Bare {
        fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("Bare")
        }
    }
    impl Launcher for Bare {
        fn os(&self) -> Os {
            Os::Linux
        }
        fn is_local(&self) -> bool {
            false
        }
        fn command(&self, program: &str) -> tokio::process::Command {
            self.0.command(program)
        }
        fn start<'a>(
            &'a self,
            command: &'a mut tokio::process::Command,
            pipes: Pipes,
        ) -> std::pin::Pin<
            Box<dyn std::future::Future<Output = std::io::Result<crate::launch::Running>> + Send + 'a>,
        > {
            self.0.start(command, pipes)
        }
    }
    let refused = crate::codex_server::AppServer::start(&Bare(bare.clone()), &spec, None)
        .await
        .unwrap_err();
    assert_eq!(refused, "A clean Codex runs on this computer only.");
    assert!(bare.asked().is_empty());
}

#[tokio::test]
async fn a_specialists_codex_in_a_distro_reaches_its_tools_through_the_relay() {
    let _login = MadeUpLogin::new("specialist");
    let read = Arc::new(Mutex::new(Vec::new()));
    let fake = Fake::remote(
        Os::Linux,
        managed_codex_script(read.clone(), &["vults-specialist"]),
    );
    let spec = Spec {
        state_dir: Some(
            std::env::temp_dir()
                .join("vults-specialist-made-up")
                .join("codex"),
        ),
        ..Spec::in_dir(std::env::temp_dir())
    };
    let mut chat =
        crate::Chat::specialist_for(Provider::Codex, spec, None, None, None, "Review only.".into()).unwrap();
    assert!(chat.set_machine(Some((fake.clone(), PathBuf::from("/home/ana/site")))));
    assert!(chat.is_remote());
    let (out, mut deltas) = tokio::sync::mpsc::channel(64);
    let (_stop, stopped) = tokio::sync::oneshot::channel();
    chat.send(
        Input {
            text: "look".into(),
            ..Input::default()
        },
        out,
        Arc::new(Yes),
        stopped,
    )
    .await;
    let mut last = None;
    while let Ok(delta) = deltas.try_recv() {
        last = Some(delta);
    }
    assert_eq!(last, Some(crate::Delta::Done));
    // The turn's service on this computer was published for the distro once.
    assert_eq!(fake.published.lock().unwrap().len(), 1);
    let asked = &fake.asked()[0];
    assert_eq!(asked.cwd.as_deref(), Some("/home/ana/site"));
    assert_eq!(asked.pipes, crate::launch::Pipes::IN_CLEAN);
    assert!(
        asked
            .args
            .iter()
            .any(|a| a == "mcp_servers.vults-specialist.command=\"/home/ana/.vults/bin/vults-wsl\"")
    );
    assert!(asked.args.iter().any(|a| a
        == r#"mcp_servers.vults-specialist.args=["--mcp-relay","/home/ana/.vults/chat/s1/mcp.json","vults-specialist"]"#));
    // No server of Zeca's, and no other.
    assert!(!asked.args.iter().any(|a| a.contains("vults-zeca")));
}

#[tokio::test]
async fn a_specialists_claude_code_in_a_distro_reads_the_relays_config_there() {
    let read = Arc::new(Mutex::new(Vec::new()));
    let fake = Fake::remote(Os::Linux, claude_script(read));
    let mut chat = crate::Chat::specialist_for(
        Provider::Claude,
        Spec::in_dir(std::env::temp_dir()),
        None,
        None,
        None,
        "Review only.".into(),
    )
    .unwrap();
    assert!(chat.set_machine(Some((fake.clone(), PathBuf::from("/home/ana/site")))));
    let (out, mut deltas) = tokio::sync::mpsc::channel(64);
    let (_stop, stopped) = tokio::sync::oneshot::channel();
    chat.send(
        Input {
            text: "look".into(),
            ..Input::default()
        },
        out,
        Arc::new(Yes),
        stopped,
    )
    .await;
    let mut last = None;
    while let Ok(delta) = deltas.try_recv() {
        last = Some(delta);
    }
    assert_eq!(last, Some(crate::Delta::Done));
    let asked = &fake.asked()[0];
    assert_eq!(asked.program, "claude");
    assert!(asked.has(["--mcp-config", "/home/ana/.vults/chat/s1/mcp.json"]));
    assert!(asked.args.iter().any(|a| a == "--strict-mcp-config"));
    assert!(asked.has(["--setting-sources", ""]));
    assert_eq!(fake.published.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn codex_exec_takes_its_prompt_by_the_machine_it_runs_on() {
    let lines = vec![
        json!({"type":"thread.started","thread_id":"t-9"}).to_string(),
        json!({"type":"item.completed","item":{"id":"i","type":"agent_message","text":"ok"}}).to_string(),
    ];
    let with = |os, local| {
        Arc::new(Fake {
            local,
            greeting: lines.clone(),
            ..Arc::try_unwrap(Fake::remote(os, |_| vec!["<exit>".into()])).unwrap()
        })
    };
    let turn = Input {
        text: "two\nlines".into(),
        ..Input::default()
    };
    // In a distro: an argument, as on Linux, and no standard input at all.
    let distro = with(Os::Linux, false);
    let heard = Heard::allowing();
    let mut session = None;
    crate::codex::turn(
        distro.as_ref(),
        &distro_spec(),
        &mut session,
        &turn,
        &heard,
        &crate::drivers::Stop::default(),
    )
    .await
    .unwrap();
    let asked = &distro.asked()[0];
    assert_eq!(asked.program, "codex");
    assert_eq!(asked.pipes, Pipes::NONE);
    assert!(asked.args.last().unwrap().ends_with("two\nlines"));
    assert_eq!(asked.args[asked.args.len() - 2], "--");
    assert_eq!(asked.cwd.as_deref(), Some("/home/ana/site"));
    assert_eq!(session.as_deref(), Some("t-9"));
    assert_eq!(heard.text(), "ok");
    // A Windows CLI of this computer: `-`, and the prompt written to its standard input.
    let windows = with(Os::Windows, true);
    let mut session = None;
    crate::codex::turn(
        windows.as_ref(),
        &Spec::in_dir(std::env::temp_dir()),
        &mut session,
        &turn,
        &Heard::allowing(),
        &crate::drivers::Stop::default(),
    )
    .await
    .unwrap();
    let asked = &windows.asked()[0];
    assert_eq!(asked.args[asked.args.len() - 2..], ["--", "-"]);
    assert_eq!(asked.pipes, Pipes::IN);
}

/// An ACP agent that opens a session and answers a prompt with a word.
fn acp_script(read: Arc<Mutex<Vec<String>>>) -> impl Fn(&str) -> Vec<String> + Send + Sync {
    move |line| {
        read.lock().unwrap().push(line.to_string());
        let v: Value = serde_json::from_str(line).unwrap();
        let id = v["id"].clone();
        match v["method"].as_str() {
            Some("initialize") => vec![
                json!({"jsonrpc":"2.0","id":id,"result":{"protocolVersion":1,"agentCapabilities":{},"authMethods":[]}})
                    .to_string(),
            ],
            Some("session/new") => vec![json!({"jsonrpc":"2.0","id":id,"result":{"sessionId":"ses-1"}}).to_string()],
            Some("session/prompt") => vec![
                json!({"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"ses-1","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"ok"}}}})
                    .to_string(),
                json!({"jsonrpc":"2.0","id":id,"result":{"stopReason":"end_turn"}}).to_string(),
            ],
            _ if id.is_null() => Vec::new(),
            _ => vec![json!({"jsonrpc":"2.0","id":id,"result":{}}).to_string()],
        }
    }
}

#[tokio::test]
async fn an_acp_agent_in_a_distro_is_started_there_and_opens_its_session_in_the_distros_folder() {
    let read = Arc::new(Mutex::new(Vec::new()));
    let fake = Fake::remote(Os::Linux, acp_script(read.clone()));
    let launcher: Arc<dyn Launcher> = fake.clone();
    let spec = Spec {
        mcp_config: None,
        ..distro_spec()
    };
    let mut driver = crate::drivers::acp_on(launcher, "opencode", spec, None).unwrap();
    let heard = Heard::allowing();
    let turn = Input {
        text: "say ok".into(),
        ..Input::default()
    };
    driver.send(&turn, &heard).await.unwrap();
    let asked = &fake.asked()[0];
    let agent = crate::acp::agent("opencode").unwrap();
    // The registry's program by its bare name, with the registry's own arguments.
    assert_eq!(asked.program, agent.program);
    assert_eq!(asked.args, agent.args);
    assert_eq!(asked.cwd.as_deref(), Some("/home/ana/site"));
    // Its hooks ask nothing and report Zeca's work, in the distro as here.
    assert_eq!(asked.var(vults_protocol::RUN_ENV), Some("1"));
    assert_eq!(asked.var(vults_protocol::ZECA_ENV), Some("1"));
    assert_eq!(asked.pipes, Pipes::IN_ERR);
    let lines = said(&read);
    let new = lines.iter().find(|l| l["method"] == "session/new").unwrap();
    assert_eq!(new["params"]["cwd"], "/home/ana/site");
    assert_eq!(heard.text(), "ok");
    assert_eq!(heard.ended(), Some(EndReason::Done));
    assert_eq!(driver.session(), Some("ses-1"));
    // Dropping the driver ends the agent's process, wherever it runs.
    drop(driver);
    let ended = async {
        while fake.killed.load(std::sync::atomic::Ordering::SeqCst) == 0 {
            tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        }
    };
    tokio::time::timeout(std::time::Duration::from_secs(5), ended)
        .await
        .expect("ended with its driver");
}

#[tokio::test]
async fn a_conversation_on_another_machine_gives_its_cli_that_machines_folder_and_keeps_its_own() {
    let read = Arc::new(Mutex::new(Vec::new()));
    let fake = Fake::remote(Os::Linux, claude_script(read));
    // The folder as this computer names it: what the app shows, keys and reads by.
    let here = std::env::temp_dir();
    let mut chat = crate::Chat::new(Provider::Claude, here.clone());
    assert!(!chat.is_remote());
    assert!(chat.set_machine(Some((fake.clone(), PathBuf::from("/home/ana/site")))));
    assert!(chat.is_remote());
    assert_eq!(chat.folder(), here);
    let (out, mut deltas) = tokio::sync::mpsc::channel(64);
    let (_stop, stopped) = tokio::sync::oneshot::channel();
    let turn = Input {
        text: "hi".into(),
        ..Input::default()
    };
    chat.send(turn, out, Arc::new(Yes), stopped).await;
    let mut last = None;
    while let Ok(delta) = deltas.try_recv() {
        last = Some(delta);
    }
    assert_eq!(last, Some(crate::Delta::Done));
    assert_eq!(fake.asked()[0].cwd.as_deref(), Some("/home/ana/site"));
    assert_eq!(chat.folder(), here);
    assert_eq!(chat.session().as_deref(), Some("s-1"));
    // The same machine again (the app says it before every turn) changes nothing.
    assert!(chat.set_machine(Some((fake.clone(), PathBuf::from("/home/ana/site")))));
    assert_eq!(chat.session().as_deref(), Some("s-1"));
    // Its folder's machine is gone (the Lab was turned off): it goes on here, with its session
    // for this computer's CLI to find or to lose.
    assert!(chat.set_machine(None));
    assert!(!chat.is_remote());
    assert_eq!(chat.session().as_deref(), Some("s-1"));
    // And the config of its tools moves with where they are written.
    chat.replace_mcp_config(Some(PathBuf::from("/home/ana/.vults/chat/c7/mcp.json")));
    assert_eq!(
        chat.spec().mcp_config.as_deref(),
        Some(std::path::Path::new("/home/ana/.vults/chat/c7/mcp.json"))
    );
    // For an engine told its servers one by one, they come with the file, and the conversation
    // goes on with its session; a plain config again takes them away.
    let relay = vults_agents::driver::McpServer {
        name: "vults-zeca".into(),
        command: "/home/ana/.vults/bin/vults-wsl".into(),
        args: vec!["--mcp-relay".into()],
    };
    chat.replace_mcp_servers(
        Some(PathBuf::from("/home/ana/.vults/chat/c7/mcp.json")),
        vec![relay.clone()],
    );
    assert_eq!(chat.spec().mcp_servers, [relay]);
    assert_eq!(chat.session().as_deref(), Some("s-1"));
    chat.replace_mcp_config(None);
    assert!(chat.spec().mcp_servers.is_empty() && chat.spec().mcp_config.is_none());
    assert_eq!(chat.session().as_deref(), Some("s-1"));
    // A specialist's CLI runs on its folder's machine too, when its brief is whole.
    let specialist = |brief: Option<&str>| {
        crate::drivers::resumed_on(
            Fake::remote(Os::Linux, |_| Vec::new()),
            Provider::Claude,
            Spec {
                role: vults_agents::driver::Role::Specialist,
                settings: vults_agents::driver::Settings::Isolated,
                system_append: brief.map(str::to_owned),
                ..Spec::in_dir(here.clone())
            },
            None,
        )
    };
    assert!(specialist(Some("brief")).is_some());
    assert!(specialist(None).is_none());
}

/// The user's answer to every card, as given.
struct Said(Answer);

impl crate::Approver for Said {
    fn wait(&self, _: &str, _: &str, _: &str) -> tokio::sync::oneshot::Receiver<Answer> {
        let (tx, rx) = tokio::sync::oneshot::channel();
        let _ = tx.send(self.0.clone());
        rx
    }
}

/// Zeca's Claude Code in a distro's folder (X11c): his turn's config there names his own server
/// and the host's, and a host tool its relay calls runs only after the card on this computer.
#[cfg(any(target_os = "linux", windows))]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn zecas_claude_code_in_a_distro_gets_the_host_tools_beside_his_own_through_the_relay() {
    let own = PathBuf::from("/home/ana/.vults/chat/c7/mcp.json");
    for (answer, runs) in [(Answer::Deny, 0), (Answer::Allow, 1)] {
        let fake_at = Arc::new(std::sync::OnceLock::<Arc<Fake>>::new());
        let called = Arc::new(Mutex::new(None::<Value>));
        let script = {
            let (fake_at, called) = (fake_at.clone(), called.clone());
            move |line: &str| {
                let v: Value = serde_json::from_str(line).unwrap();
                if v["type"] != "user" {
                    return Vec::new();
                }
                // What the app runs for a line the bridge's relay hands it under the turn's tools
                // word (`machines::relay`): the turn's own service answers, its card first.
                let published = fake_at.get().unwrap().published.lock().unwrap().clone();
                if let Some(service) = published.first() {
                    let call = json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"github_issue_close","arguments":{}}});
                    *called.lock().unwrap() =
                        crate::specialist_mcp_answer(service, call.to_string().as_bytes());
                }
                vec![
                    json!({"type":"system","subtype":"init","session_id":"s-1"}).to_string(),
                    json!({"type":"result","subtype":"success","is_error":false,"result":"ok","usage":{"input_tokens":1,"output_tokens":1}}).to_string(),
                    "<exit>".into(),
                ]
            }
        };
        let fake = Fake::remote(Os::Linux, script);
        fake_at.set(fake.clone()).unwrap();
        let mut chat = crate::Chat::new(Provider::Claude, std::env::temp_dir());
        assert!(chat.set_machine(Some((fake.clone(), PathBuf::from("/home/ana/site")))));
        chat.replace_mcp_config(Some(own.clone()));
        let calls = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        chat.set_tools(vec![Arc::new(crate::tools::tests::ApprovedWrite(calls.clone()))]);
        let (out, mut deltas) = tokio::sync::mpsc::channel(64);
        let (_stop, stopped) = tokio::sync::oneshot::channel();
        chat.send(Input::default(), out, Arc::new(Said(answer)), stopped)
            .await;
        // Published once, asked to name his own config beside the host's.
        assert_eq!(*fake.beside.lock().unwrap(), [Some(own.clone())]);
        assert!(fake.asked()[0].has(["--mcp-config", "/home/ana/.vults/chat/s1/mcp.json"]));
        // One card on this computer, and the tool ran only when it was allowed.
        let mut cards = 0;
        while let Ok(delta) = deltas.try_recv() {
            cards += usize::from(matches!(delta, crate::Delta::Permission { .. }));
        }
        assert_eq!(cards, 1);
        assert_eq!(calls.load(std::sync::atomic::Ordering::SeqCst), runs);
        let reply = called.lock().unwrap().clone().unwrap();
        assert_eq!(reply["result"]["isError"], runs == 0);
        // The next turn without host tools reads his own config again.
        chat.set_tools(Vec::new());
        let (out, _deltas) = tokio::sync::mpsc::channel(64);
        let (_stop, stopped) = tokio::sync::oneshot::channel();
        chat.send(Input::default(), out, Arc::new(Yes), stopped).await;
        assert!(fake.asked()[1].has(["--mcp-config", "/home/ana/.vults/chat/c7/mcp.json"]));
        assert_eq!(fake.beside.lock().unwrap().len(), 1);
    }
}
