//! The question-only MCP of an agent in a real distro, through the real bridge (docs/dev/wsl.md,
//! C14): the entry written into a throwaway home's configs by the bridge, `vults-wsl
//! --questions-mcp` started under a stand-in agent, the bridge's proof of who asks, a question
//! answered by the app's own question code, and the chain that ends it. Ignored: it needs the
//! WSL2 distro `archlinux` and a debug bridge built for it.
//!
//! **Nothing of the owner's is read or written, and no real agent is run.** The bridge under test
//! is copied to `/tmp/vults-q-<pid>/bin` and started from there with a home, a socket folder and a
//! folder for the app's own files under the same place: the configs it edits are that home's,
//! and the relay it starts is told the test's socket folder, so it can never reach the bridge
//! the owner's app runs. The stand-in agent is `timeout`, which starts the relay and waits for it.
//! Everything is removed at the end.
//!
//! ```text
//! $env:VULTS_WSL_Q_BRIDGE = "<folder>\vults-wsl"   # the debug x86_64 musl build
//! cargo test -p vults-app --lib machines::questions_real -- --ignored --nocapture
//! ```

#![allow(clippy::unwrap_used)]

use std::process::Stdio;
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt};
use tokio::sync::mpsc;
use vults_core::MachineId;
use vults_ipc::bridge::{Child, Start, connect};
use vults_protocol::bridge::{Agreement, ops};

use super::COLD_HELLO;
use super::agents::call;
use super::bridge::START_FLAGS;
use super::install::{Distro as _, Wsl};
use crate::questions::{Command, Questions};

const SOON: Duration = Duration::from_secs(30);

/// Connects to the relay socket as a process that is not the bridge's file, and says the word.
const STRANGER: &str = "import socket, sys
s = socket.socket(socket.AF_UNIX)
s.connect(sys.argv[1])
s.sendall(b'questions' + bytes([10]) + b'{}' + bytes([10]))
s.settimeout(5)
print('closed' if s.recv(64) == b'' else 'answered')
";

/// The stand-in agent's MCP client: one line out, one line back.
struct Agent {
    child: Child,
    to: tokio::io::DuplexStream,
    from: tokio::io::Lines<tokio::io::BufReader<tokio::io::DuplexStream>>,
}

impl Agent {
    async fn ask(&mut self, message: Value) -> Value {
        self.send(message).await;
        self.read().await
    }
    async fn send(&mut self, message: Value) {
        self.to
            .write_all(format!("{message}\n").as_bytes())
            .await
            .unwrap();
    }
    async fn read(&mut self) -> Value {
        let line = tokio::time::timeout(SOON, self.from.next_line())
            .await
            .expect("an answer in time")
            .unwrap()
            .expect("the relay is still there");
        serde_json::from_str(&line).unwrap()
    }
}

/// Hands each relayed connection to the app's question code, as `relay::serve` does, with the
/// test's own question runtime and the user's consent given.
fn serve(
    machine: MachineId,
    mut relayed: mpsc::Receiver<vults_ipc::bridge::Relayed>,
    tx: mpsc::Sender<Command>,
    opened: mpsc::UnboundedSender<vults_protocol::bridge::Asker>,
) {
    tokio::spawn(async move {
        while let Some(connection) = relayed.recv().await {
            let Some(asker) = connection.asker else {
                continue;
            };
            let _ = opened.send(asker);
            crate::questions::transport::serve_relayed(
                machine.clone(),
                asker,
                connection.stream,
                tx.clone(),
                || true,
            );
        }
    });
}

async fn next(rx: &mut mpsc::Receiver<Command>) -> Command {
    tokio::time::timeout(SOON, rx.recv())
        .await
        .expect("the question runtime is told in time")
        .unwrap()
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore = "needs the WSL2 distro archlinux on this computer, and VULTS_WSL_Q_BRIDGE"]
async fn a_real_distro_agent_asks_through_its_bridge_and_the_app_decides() {
    let built = std::env::var_os("VULTS_WSL_Q_BRIDGE").expect("VULTS_WSL_Q_BRIDGE names the built vults-wsl");
    let bridge_bytes = std::fs::read(&built).expect("the built bridge");
    // Only a debug bridge listens in the folder it is given: a release one would take the real
    // sockets, and its relay would look for the real bridge's.
    for marker in [&b"VULTS_WSL_TEST_RUNTIME_DIR"[..], b"VULTS_WSL_TEST_OWN_DIR"] {
        assert!(
            bridge_bytes.windows(marker.len()).any(|w| w == marker),
            "VULTS_WSL_Q_BRIDGE must be a debug build"
        );
    }
    let machine = MachineId::wsl("archlinux").unwrap();
    let distro = Wsl(machine.clone());
    let sh = |script: String, input: Option<Vec<u8>>| {
        let distro = distro.clone();
        async move {
            distro
                .run(&script, input.as_deref(), SOON)
                .await
                .unwrap_or_else(|()| panic!("the distro refused: {script}"))
        }
    };
    let root = format!("/tmp/vults-q-{}", std::process::id());
    let home = format!("{root}/home");
    let run = format!("{root}/run");
    let exe = format!("{root}/bin/vults-wsl");
    sh(
        format!("umask 077; rm -rf {root}; mkdir -p {root}/bin {home}/.codex {run} {root}/own"),
        None,
    )
    .await;
    sh(
        format!("cat > {exe}; chmod 755 {exe}"),
        Some(bridge_bytes.clone()),
    )
    .await;
    sh(
        format!("cat > {root}/stranger.py"),
        Some(STRANGER.as_bytes().to_vec()),
    )
    .await;
    // An agent's own config with something of its own in it, which must stay.
    sh(
        format!("cat > {home}/.claude.json"),
        Some(br#"{"theme":"dark","mcpServers":{"other":{"command":"other"}}}"#.to_vec()),
    )
    .await;

    let mut child = tokio::process::Command::new(vults_platform::wsl::exe().unwrap())
        .args([
            "--distribution",
            "archlinux",
            "--cd",
            "~",
            "--exec",
            "/usr/bin/env",
            &format!("HOME={home}"),
            &format!("CODEX_HOME={home}/.codex"),
            &format!("VULTS_WSL_TEST_RUNTIME_DIR={run}"),
            &format!("VULTS_WSL_TEST_OWN_DIR={root}/own"),
            &exe,
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .creation_flags(START_FLAGS)
        .spawn()
        .unwrap();
    let (to, from) = (child.stdin.take().unwrap(), child.stdout.take().unwrap());
    let started = Instant::now();
    let mut bridge = connect(from, to, COLD_HELLO).await.unwrap();
    let hello = bridge.hello().clone();
    println!(
        "hello after {:?}: bridge protocol {}, sockets {:?}, relay {:?}",
        started.elapsed(),
        hello.bridge,
        hello.sockets,
        hello.relay
    );
    assert_eq!(hello.bridge, vults_protocol::bridge::VERSION);
    assert!(matches!(bridge.agreement(), Agreement::Full { .. }));
    assert!(
        hello.sockets.iter().all(|s| s.starts_with(&root))
            && hello.relay.as_deref().is_some_and(|r| r.starts_with(&root)),
        "the bridge under test listens in its own folder and nowhere else"
    );
    let relay_socket = hello.relay.clone().unwrap();
    let (requests, processes) = (bridge.requests(), bridge.processes());
    let (tx, mut rx) = mpsc::channel(16);
    let (opened, mut asked_by) = mpsc::unbounded_channel();
    serve(machine.clone(), bridge.relayed().unwrap(), tx, opened);
    let (incoming, _heard) = mpsc::channel(8);
    let serving = tokio::spawn(bridge.serve(machine.clone(), incoming));

    // --- questions.status / preview / apply: the entry in each agent's config, by the bridge.
    for agent in ["claude", "codex"] {
        let asked = ops::Agent { agent: agent.into() };
        let t = Instant::now();
        let status: ops::Outcome<ops::QuestionsEntry> = call(&requests, ops::QUESTIONS_STATUS, &asked, SOON)
            .await
            .unwrap();
        let status = status.into_result().unwrap();
        println!("questions.status {agent} ({:?}): {status:?}", t.elapsed());
        assert!(!status.installed);
        let change = ops::Change {
            agent: agent.into(),
            install: true,
        };
        let t = Instant::now();
        let preview: ops::Outcome<ops::Diff> = call(&requests, ops::QUESTIONS_PREVIEW, &change, SOON)
            .await
            .unwrap();
        let preview = preview.into_result().unwrap();
        println!("questions.preview {agent} ({:?})", t.elapsed());
        assert!(
            preview.diff.contains("--questions-mcp") && preview.diff.contains(&exe),
            "{}",
            preview.diff
        );
        // A fingerprint the user never saw writes nothing.
        let stale = ops::Apply {
            agent: agent.into(),
            install: true,
            fingerprint: "ab".repeat(16),
        };
        let refused: ops::Outcome<ops::Applied> =
            call(&requests, ops::QUESTIONS_APPLY, &stale, SOON).await.unwrap();
        assert!(refused.into_result().is_err());
        let apply = ops::Apply {
            agent: agent.into(),
            install: true,
            fingerprint: preview.fingerprint,
        };
        let t = Instant::now();
        let applied: ops::Outcome<ops::Applied> =
            call(&requests, ops::QUESTIONS_APPLY, &apply, SOON).await.unwrap();
        let applied = applied.into_result().unwrap();
        println!("questions.apply {agent} ({:?}): {applied:?}", t.elapsed());
        let status: ops::Outcome<ops::QuestionsEntry> = call(&requests, ops::QUESTIONS_STATUS, &asked, SOON)
            .await
            .unwrap();
        assert!(status.into_result().unwrap().installed);
    }
    let claude = sh(format!("cat {home}/.claude.json"), None).await;
    let claude: Value = serde_json::from_str(&claude).unwrap();
    assert_eq!(claude["theme"], "dark", "the agent's own settings stay");
    assert_eq!(claude["mcpServers"]["other"]["command"], "other");
    let entry = &claude["mcpServers"]["vults-questions"];
    assert_eq!(entry["command"], exe.as_str());
    assert_eq!(entry["args"], json!(["--questions-mcp"]));
    let backups = sh(format!("ls -a {home} | grep -c bak"), None).await;
    assert_eq!(
        backups.trim(),
        "1",
        "a dated backup beside the config that was there"
    );

    // --- The relay under a stand-in agent: `setsid` starts it in a session of its own and waits,
    // as an agent would; the shell around it stays, so the relay keeps its standard streams
    // when the agent dies and only the bridge's look at the chain can end it.
    let start = Start {
        argv: vec![
            "timeout".into(),
            "120".into(),
            "sh".into(),
            "-c".into(),
            format!("setsid -f -w {exe} --questions-mcp; sleep 60"),
        ],
        // Told the test's socket folder: it can never find the owner's bridge.
        env: vec![("VULTS_WSL_TEST_RUNTIME_DIR".into(), run.clone())],
        cwd: root.clone(),
        stdin: true,
        stderr: false,
        ..Start::default()
    };
    let t = Instant::now();
    let mut child_agent = processes.start(start, SOON).await.unwrap();
    let agent_pid = child_agent.pid();
    let (to_relay, from_relay) = (
        child_agent.stdin.take().unwrap(),
        child_agent.stdout.take().unwrap(),
    );
    let mut agent = Agent {
        child: child_agent,
        to: to_relay,
        from: tokio::io::BufReader::new(from_relay).lines(),
    };
    let init = agent
        .ask(json!({"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}))
        .await;
    assert_eq!(init["result"]["serverInfo"]["name"], "vults-questions");
    let asker = asked_by.try_recv().expect("the bridge said who asks");
    let client_pid = asker.client.pid;
    let named = sh(
        format!("cat /proc/{client_pid}/comm /proc/{}/comm", asker.relay.pid),
        None,
    )
    .await;
    println!(
        "relay.ask after {:?}: relay {:?}, client {:?} ({}); the process started for the test is pid {agent_pid}",
        t.elapsed(),
        asker.relay,
        asker.client,
        named.split_whitespace().collect::<Vec<_>>().join(" above ")
    );
    assert_eq!(
        named.split_whitespace().collect::<Vec<_>>(),
        ["setsid", "vults-wsl"],
        "the agent right above the relay, as /proc says"
    );
    let births: ops::Births = call(
        &requests,
        ops::PROC_ALIVE,
        &ops::Pids {
            pids: vec![client_pid, asker.relay.pid],
        },
        SOON,
    )
    .await
    .unwrap();
    assert_eq!(births.births[&client_pid], Some(asker.client.started));
    assert_eq!(births.births[&asker.relay.pid], Some(asker.relay.started));
    agent
        .send(json!({"jsonrpc":"2.0","method":"notifications/initialized"}))
        .await;
    let tools = agent
        .ask(json!({"jsonrpc":"2.0","id":1,"method":"tools/list"}))
        .await;
    let names: Vec<&str> = tools["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|tool| tool["name"].as_str())
        .collect();
    assert_eq!(names, ["ask_user", "vults_dictate"]);

    // --- A question, answered by the human's Send through the app's own question code.
    let mut hub = Questions::default();
    hub.allow_external(true, None);
    let t = Instant::now();
    agent
        .send(json!({"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"ask_user","arguments":{"question":"Which branch?"}}}))
        .await;
    let open = next(&mut rx).await;
    println!("the question reached the app in {:?}", t.elapsed());
    hub.handle(open, crate::ISLAND, false, true);
    let view = serde_json::to_value(hub_view(&hub)).unwrap();
    assert_eq!(view["offer"]["distro"], "archlinux");
    assert_eq!(view["offer"]["clientPid"], client_pid);
    let token = view["offer"]["token"].as_str().unwrap().to_string();
    let (reply, sent) = tokio::sync::oneshot::channel();
    let work = hub.handle(
        Command::Act {
            surface: crate::ISLAND.into(),
            token: token.clone(),
            action: "send".into(),
            text: "main".into(),
            capture: None,
            reply,
        },
        crate::ISLAND,
        false,
        true,
    );
    let (connection, audits) = work.expect("a confirmed reply is audited first");
    assert!(audits.iter().all(|audit| audit.machine == machine));
    hub.handle(Command::Audited(connection, true), crate::ISLAND, false, true);
    let answer = agent.read().await;
    assert_eq!(answer["id"], 2);
    assert_eq!(answer["result"]["content"][0]["text"], "main");
    loop {
        let command = next(&mut rx).await;
        let delivered = matches!(command, Command::Delivered(_, true));
        hub.handle(command, crate::ISLAND, false, true);
        if delivered {
            break;
        }
    }
    assert_eq!(sent.await.unwrap(), Ok(()));
    println!(
        "answered: the agent read the reply and acknowledged it {:?} after asking",
        t.elapsed()
    );

    // --- The agent dies and its relay lives on: the chain is not the one read, so the bridge
    // closes the connection and what was asked is unavailable.
    agent
        .send(json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"ask_user","arguments":{"question":"Still there?"}}}))
        .await;
    // What the first question's connection said as it ended comes first.
    loop {
        let command = next(&mut rx).await;
        let open = matches!(command, Command::Open { .. });
        hub.handle(command, crate::ISLAND, false, true);
        if open {
            break;
        }
    }
    assert!(hub.active());
    let killed = Instant::now();
    sh(format!("kill -9 {client_pid}"), None).await;
    let relay_alive = sh(format!("kill -0 {} && echo alive", asker.relay.pid), None).await;
    let deadline = Instant::now() + Duration::from_secs(10);
    while hub.active() && Instant::now() < deadline {
        tokio::time::sleep(Duration::from_millis(25)).await;
        while let Ok(command) = rx.try_recv() {
            hub.handle(command, crate::ISLAND, false, true);
        }
        hub.handle(Command::Tick, crate::ISLAND, false, true);
    }
    let gone = killed.elapsed();
    let phase = serde_json::to_value(hub_view(&hub)).unwrap()["phase"].clone();
    println!(
        "agent killed with its relay {}: the question was {phase} after {gone:?}",
        if relay_alive.contains("alive") {
            "still running"
        } else {
            "gone too"
        }
    );
    assert!(!hub.active());
    assert_eq!(phase, "unavailable");
    assert!(
        relay_alive.contains("alive"),
        "only the bridge's look at the chain ended it"
    );
    sh(format!("kill -9 {} 2>/dev/null; true", asker.relay.pid), None).await;
    agent.child.stop();
    let _ = tokio::time::timeout(SOON, agent.child.wait()).await;

    // --- A process that is not the bridge's file says the word: the app hears nothing.
    let said = sh(format!("python3 {root}/stranger.py {relay_socket}"), None).await;
    println!("a stranger on the relay socket: {}", said.trim());
    assert_eq!(said.trim(), "closed");
    assert!(asked_by.try_recv().is_err(), "nothing reached the app");

    // --- Removal: the entry goes, the agent's own settings stay.
    for agent in ["claude", "codex"] {
        let change = ops::Change {
            agent: agent.into(),
            install: false,
        };
        let preview: ops::Outcome<ops::Diff> = call(&requests, ops::QUESTIONS_PREVIEW, &change, SOON)
            .await
            .unwrap();
        let apply = ops::Apply {
            agent: agent.into(),
            install: false,
            fingerprint: preview.into_result().unwrap().fingerprint,
        };
        let applied: ops::Outcome<ops::Applied> =
            call(&requests, ops::QUESTIONS_APPLY, &apply, SOON).await.unwrap();
        applied.into_result().unwrap();
    }
    let claude: Value = serde_json::from_str(&sh(format!("cat {home}/.claude.json"), None).await).unwrap();
    assert!(claude["mcpServers"].get("vults-questions").is_none());
    assert_eq!(claude["theme"], "dark");

    // --- The app goes: nothing of the test's is left running, and its folder is removed.
    serving.abort();
    let _ = serving.await;
    let status = tokio::time::timeout(SOON, child.wait())
        .await
        .expect("wsl.exe exits")
        .unwrap();
    let left = sh(
        format!("pgrep -u $(id -u) -f {root}/bin/vults-ws[l] | wc -l"),
        None,
    )
    .await;
    println!(
        "the app gone: wsl.exe ended ({status}); the test's processes left running: {}",
        left.trim()
    );
    assert_eq!(left.trim(), "0");
    sh(format!("rm -rf {root}"), None).await;
    let still = sh(format!("ls -d {root} 2>/dev/null | wc -l"), None).await;
    assert_eq!(still.trim(), "0", "the test's folder is removed");
}

fn hub_view(hub: &Questions) -> &crate::questions::View {
    hub.view()
}
