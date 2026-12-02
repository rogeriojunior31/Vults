//! Protocol 12 in a real distro, through the real bridge (docs/dev/wsl.md, *What protocol
//! 12 built*): the chat's own CLI told apart on the relay and asking a question, a distro's skills,
//! a roost's shared instructions file, a title asked of the distro's Claude Code, and GitLab's
//! `glab` run there for Connections. Ignored: it
//! needs the WSL2 distro `archlinux` and a debug bridge built for it.
//!
//! **Nothing of the owner's is read or written, and no real CLI is run.** The bridge under test
//! is copied to `/tmp/vults-c-<pid>/bin` (never `~/.vults/bin`, which holds the build in use)
//! and started from there with a home, a socket folder and a folder for the app's own files under
//! the same place. The `claude` it finds is a fixture in that home, and the chat's CLI is a
//! stand-in `python3` script: no sign-in and no account is touched. Everything is removed at the
//! end.
//!
//! ```text
//! $env:VULTS_P12_BRIDGE = "<folder>\vults-wsl"   # the debug x86_64 musl build
//! cargo test -p vults-app --lib machines::protocol12_real -- --ignored --nocapture
//! ```

#![allow(clippy::unwrap_used)]

use std::path::Path;
use std::process::Stdio;
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde::de::DeserializeOwned;
use tokio::io::AsyncBufReadExt;
use tokio::sync::mpsc;
use vults_core::MachineId;
use vults_ipc::bridge::{Exit, Processes, Requests, Start, connect};
use vults_protocol::bridge::{Agreement, ops};

use super::COLD_HELLO;
use super::agents::call;
use super::bridge::START_FLAGS;
use super::chat::DistroLauncher;
use super::install::{Distro as _, Wsl};

const SOON: Duration = Duration::from_secs(30);

async fn timed<T: DeserializeOwned>(
    requests: &Requests,
    op: ops::Op,
    args: &impl Serialize,
) -> (T, Duration) {
    let started = Instant::now();
    let answer: T = call(requests, op, args, SOON)
        .await
        .unwrap_or_else(|why| panic!("{}: {why:?}", op.name));
    (answer, started.elapsed())
}

/// A stand-in Claude Code: its version, and for a prompt the arguments it was given and a title.
const CLAUDE: &str = r#"#!/bin/sh
if [ "$1" = --version ]; then echo "2.1.332 (Claude Code)"; exit 0; fi
cat > /dev/null
printf 'Kestrel login fix\n'
printf '%s\n' "$*" > "$HOME/claude-args"
printf '%s\n' "$PWD" >> "$HOME/claude-args"
"#;

/// A stand-in for `glab`: says what it was given and what came on its input.
const GLAB: &str = r#"#!/bin/sh
printf 'args:'; for a in "$@"; do printf '[%s]' "$a"; done; printf '\n'
printf 'update:%s repo:%s\n' "$GLAB_CHECK_UPDATE" "$GITLAB_REPO"
printf 'stdin:'; cat; printf '\n'
"#;

/// A stand-in for the chat's CLI: starts the relay it is given as its MCP server, and says what
/// the server answers to `initialize`, `tools/list` and one `ask_user`, a line each.
const AGENT: &str = r#"import json, subprocess, sys
relay = subprocess.Popen(sys.argv[1:], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
def say(message):
    relay.stdin.write((json.dumps(message) + "\n").encode())
    relay.stdin.flush()
    if "id" in message:
        print(relay.stdout.readline().decode().strip(), flush=True)
say({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}})
say({"jsonrpc": "2.0", "method": "notifications/initialized"})
say({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
say({"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "ask_user", "arguments": {"question": "Which branch?"}}})
relay.stdin.close()
relay.wait()
"#;

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore = "needs the WSL2 distro archlinux on this computer, and VULTS_P12_BRIDGE"]
async fn a_real_distro_answers_protocol_12_with_fixtures_only() {
    let built = std::env::var_os("VULTS_P12_BRIDGE").expect("VULTS_P12_BRIDGE names the built vults-wsl");
    let bridge_bytes = std::fs::read(&built).expect("the built bridge");
    for marker in [&b"VULTS_WSL_TEST_RUNTIME_DIR"[..], b"VULTS_WSL_TEST_OWN_DIR"] {
        assert!(
            bridge_bytes.windows(marker.len()).any(|w| w == marker),
            "VULTS_P12_BRIDGE must be a debug build: a release bridge takes the real sockets and home"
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
    let root = format!("/tmp/vults-c-{}", std::process::id());
    let home = format!("{root}/home");
    let repo = format!("{root}/repos/kestrel");
    let git = format!("env GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 git -C {repo}");
    sh(
        format!(
            "umask 077; rm -rf {root}; mkdir -p {root}/bin {home}/.local/bin {home}/.claude/skills/review {repo}/.claude/skills/deploy {root}/run {root}/own"
        ),
        None,
    )
    .await;
    for (path, bytes) in [
        (format!("{root}/bin/vults-wsl"), bridge_bytes.clone()),
        (format!("{home}/.local/bin/claude"), CLAUDE.as_bytes().to_vec()),
        (format!("{home}/.local/bin/glab"), GLAB.as_bytes().to_vec()),
        (format!("{root}/bin/agent.py"), AGENT.as_bytes().to_vec()),
    ] {
        sh(format!("cat > {path}; chmod 755 {path}"), Some(bytes)).await;
    }
    for (path, text) in [
        (
            format!("{home}/.claude/skills/review/SKILL.md"),
            "---\nname: review\ndescription: Reviews a change\n---\nPRIVATE_SKILL_BODY\n",
        ),
        (
            format!("{repo}/.claude/skills/deploy/SKILL.md"),
            "---\nname: deploy\ndescription: Ships the site\n---\nbody\n",
        ),
        (format!("{repo}/AGENTS.md"), "- Run the tests first.\n"),
        (format!("{repo}/CLAUDE.md"), "# Kestrel\n"),
    ] {
        sh(format!("cat > {path}"), Some(text.as_bytes().to_vec())).await;
    }
    sh(format!("{git} init -q -b main"), None).await;

    let mut child = tokio::process::Command::new(vults_platform::wsl::exe().unwrap())
        .args([
            "--distribution",
            "archlinux",
            "--cd",
            "~",
            "--exec",
            "/usr/bin/env",
            &format!("HOME={home}"),
            &format!("VULTS_WSL_TEST_RUNTIME_DIR={root}/run"),
            &format!("VULTS_WSL_TEST_OWN_DIR={root}/own"),
            "GIT_CONFIG_GLOBAL=/dev/null",
            &format!("{root}/bin/vults-wsl"),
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
        "hello after {:?}: build {} bridge protocol {}",
        started.elapsed(),
        hello.build,
        hello.bridge
    );
    assert_eq!(hello.bridge, 12);
    assert!(matches!(bridge.agreement(), Agreement::Full { .. }));
    assert!(
        !hello.sockets.is_empty()
            && hello.sockets.iter().all(|s| s.starts_with(&root))
            && hello.busy.is_empty(),
        "the bridge under test listens in its own folder and nowhere else: {:?}",
        hello.sockets
    );
    let (requests, processes) = (bridge.requests(), bridge.processes());
    let words = super::relay::Words::default();
    tokio::spawn(super::relay::serve(
        machine.clone(),
        words.clone(),
        bridge.relayed().unwrap(),
    ));
    let (questions, mut asked) = mpsc::channel(8);
    crate::questions::transport::hand_over(questions);
    let (incoming, _heard) = mpsc::channel(8);
    let serving = tokio::spawn(bridge.serve(machine.clone(), incoming));

    // --- skills.list (D14): the home's and the folder's, names and descriptions only.
    let folder = ops::Folder { cwd: repo.clone() };
    let (found, took) = timed::<ops::Skills>(&requests, ops::SKILLS_LIST, &folder).await;
    println!("skills.list ({took:?}): {:?}", found.skills);
    let skills = super::chat::skills_of(found.clone());
    let names: Vec<_> = skills.iter().map(|s| s.name.as_str()).collect();
    assert_eq!(names, ["deploy", "review"]);
    assert!(!format!("{found:?}").contains("PRIVATE"), "never a skill's body");

    // --- roost.share.* (D13): offered, previewed, refused for another file, written once.
    let (sharing, took) = timed::<ops::Sharing>(&requests, ops::ROOST_SHARE, &folder).await;
    println!("roost.share ({took:?}): {:?}", sharing.agents);
    assert_eq!(sharing.agents, "offer");
    let (seen, took) =
        timed::<ops::Outcome<ops::SharePreview>>(&requests, ops::ROOST_SHARE_PREVIEW, &folder).await;
    let seen = seen.into_result().unwrap();
    println!("roost.share.preview ({took:?}): {} {:?}", seen.file, seen.diff);
    assert_eq!(seen.file, format!("{repo}/CLAUDE.md"));
    assert!(seen.diff.contains("+@AGENTS.md"));
    let named = super::share::file_of(&machine, &seen.file);
    assert_eq!(
        super::share::parse(&named),
        Some((machine.clone(), seen.file.clone()))
    );
    let apply = |file: &str, fingerprint: &str| ops::ShareApply {
        cwd: repo.clone(),
        file: file.into(),
        fingerprint: fingerprint.into(),
    };
    let (other, _) = timed::<ops::Outcome<ops::Applied>>(
        &requests,
        ops::ROOST_SHARE_APPLY,
        &apply(&format!("{repo}/AGENTS.md"), &seen.fingerprint),
    )
    .await;
    assert_eq!(
        other.into_result().unwrap_err(),
        vults_workspace::share::LOOK_AGAIN
    );
    let (stale, _) =
        timed::<ops::Outcome<ops::Applied>>(&requests, ops::ROOST_SHARE_APPLY, &apply(&seen.file, "00ff"))
            .await;
    assert!(stale.into_result().is_err(), "a fingerprint never shown");
    let (done, took) = timed::<ops::Outcome<ops::Applied>>(
        &requests,
        ops::ROOST_SHARE_APPLY,
        &apply(&seen.file, &seen.fingerprint),
    )
    .await;
    let done = done.into_result().unwrap();
    println!(
        "roost.share.apply ({took:?}): {} backup {:?}",
        done.path, done.backup
    );
    let backup = done.backup.expect("the file was there: backed up");
    assert!(backup.starts_with(&format!("{home}/.vults/backups/")), "{backup}");
    let written = sh(format!("cat {repo}/CLAUDE.md; cat {backup}"), None).await;
    assert_eq!(written, "# Kestrel\n\n@AGENTS.md\n# Kestrel\n");
    let (sharing, _) = timed::<ops::Sharing>(&requests, ops::ROOST_SHARE, &folder).await;
    assert_eq!(sharing.agents, "shared");

    // --- E11: the title asked of the distro's Claude Code, through the launcher the chat uses.
    let launcher = {
        let processes: Processes = processes.clone();
        Arc::new(DistroLauncher::with(machine.clone(), move || {
            Ok(processes.clone())
        }))
    };
    let (_stop, mut cancel) = tokio::sync::watch::channel(false);
    let t = Instant::now();
    let answer = vults_chat::summary::question_on(
        launcher.as_ref(),
        "Name it.",
        "User: the login fails",
        Path::new(&repo),
        &mut cancel,
    )
    .await
    .unwrap();
    let title = crate::titles::clean(&answer);
    let args = sh(format!("cat {home}/claude-args"), None).await;
    println!(
        "a title by the distro's Claude Code ({:?}): {title:?}; it ran with {args:?}",
        t.elapsed()
    );
    assert_eq!(title.as_deref(), Some("Kestrel login fix"));
    assert!(
        args.contains("--model haiku") && args.contains("--tools"),
        "{args}"
    );
    assert!(
        args.trim_end().ends_with(&repo),
        "in the folder as the distro names it: {args}"
    );

    // --- G2: GitLab's `glab` run in the distro, as Connections' runner runs it.
    let mut glab = tokio::process::Command::new("glab");
    glab.args(["api", "graphql", "--hostname", "gitlab.com", "--input", "-"])
        .env("GLAB_CHECK_UPDATE", "false")
        .env_remove("GITLAB_REPO");
    let t = Instant::now();
    let ran = super::gh::run_on(
        super::gh::GLAB,
        launcher.as_ref(),
        Path::new(&home),
        &glab,
        Some(br#"{"query":"query { currentUser { username } }"}"#),
        64 * 1024,
    )
    .await
    .unwrap();
    let out = String::from_utf8_lossy(&ran.stdout).into_owned();
    println!(
        "glab in the distro ({:?}): {}",
        t.elapsed(),
        out.trim().replace('\n', " | ")
    );
    assert!(ran.success && !ran.cut);
    assert!(
        out.contains("args:[api][graphql][--hostname][gitlab.com][--input][-]"),
        "{out}"
    );
    assert!(
        out.contains("update:false repo:"),
        "its variables, one removed: {out}"
    );
    assert!(
        out.contains(r#"stdin:{"query":"query { currentUser { username } }"}"#),
        "{out}"
    );
    let missing = super::gh::run_on(
        super::gh::GLAB,
        launcher.as_ref(),
        Path::new(&home),
        &tokio::process::Command::new("glab-that-is-not-there"),
        None,
        1024,
    )
    .await;
    assert!(
        matches!(&missing, Err(vults_connectors::Error::Unavailable(why)) if why == super::gh::GLAB_NOT_INSTALLED),
        "{missing:?}"
    );

    // --- relay.chat (C14 for the chat's own CLI): a process the bridge started asks a question.
    let token = words
        .give(super::relay::Served {
            machine: machine.clone(),
            conversation: None,
            folder: std::env::temp_dir(),
        })
        .unwrap();
    let config = ops::McpConfig {
        key: "c12".into(),
        servers: vec![ops::McpServer {
            name: crate::mcp::NAME.into(),
            token,
        }],
    };
    let (done, _) = timed::<ops::McpServers>(&requests, ops::CHAT_SERVERS, &config).await;
    let relay = super::chat::servers_of(done).remove(0);
    let mut relay_argv = vec![relay.command.clone()];
    relay_argv.extend(relay.args.iter().cloned());
    let agent = |argv: Vec<String>| Start {
        argv,
        cwd: repo.clone(),
        stdin: true,
        stderr: true,
        ..Start::default()
    };
    let mut argv = vec!["python3".to_string(), format!("{root}/bin/agent.py")];
    argv.extend(relay_argv.iter().cloned());
    let t = Instant::now();
    let mut cli = processes.start(agent(argv), SOON).await.unwrap();
    drop(cli.stdin.take());
    let mut lines = tokio::io::BufReader::new(cli.stdout.take().unwrap()).lines();
    let mut next = async || -> serde_json::Value {
        let line = tokio::time::timeout(SOON, lines.next_line())
            .await
            .expect("a line in time")
            .unwrap()
            .expect("the stand-in still runs");
        serde_json::from_str(&line).unwrap()
    };
    assert_eq!(next().await["result"]["serverInfo"]["name"], crate::mcp::NAME);
    let tools = next().await;
    let tool_names: Vec<String> = tools["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|t| t["name"].as_str().map(str::to_string))
        .collect();
    assert!(
        tool_names.iter().any(|n| n == "ask_user") && tool_names.iter().any(|n| n == "flock_list"),
        "{tool_names:?}"
    );
    let crate::questions::Command::Open {
        proof,
        question,
        reply,
        ..
    } = tokio::time::timeout(SOON, asked.recv()).await.unwrap().unwrap()
    else {
        panic!("a question opens")
    };
    println!(
        "relay.chat: tools {tool_names:?}; the question reached the app {:?} after the start, client pid {} ({})",
        t.elapsed(),
        proof.client().pid,
        if proof.launched_by(std::process::id()) {
            "the chat's own"
        } else {
            "external"
        }
    );
    assert_eq!(question, "Which branch?");
    assert!(proof.launched_by(std::process::id()), "the chat's own CLI");
    assert_eq!(proof.machine(), Some(&machine));
    reply.send(Ok("main".into())).unwrap();
    let answer = next().await;
    assert_eq!(answer["result"]["content"][0]["text"], "main");
    assert_eq!(answer["result"]["isError"], false);
    let delivered = tokio::time::timeout(SOON, asked.recv()).await.unwrap().unwrap();
    assert!(
        matches!(delivered, crate::questions::Command::Delivered(_, true)),
        "{delivered:?}"
    );
    assert_eq!(cli.wait().await, Exit::Code(0));
    // Once it left, the bridge closed its connection: that proof stands no more.
    let gone = Instant::now();
    while proof.launched_by(std::process::id()) && gone.elapsed() < Duration::from_secs(5) {
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    assert!(!proof.launched_by(std::process::id()));
    println!("the stand-in gone: its proof fell after {:?}", gone.elapsed());

    // The same stand-in under a shell that stays: its client is not the bridge's child, so the
    // connection goes up as a plain word: Zeca's tools, and no question tool.
    let mut argv = vec![
        "/bin/sh".to_string(),
        "-c".to_string(),
        format!("python3 {root}/bin/agent.py \"$@\"; true"),
        "sh".to_string(),
    ];
    argv.extend(relay_argv.iter().cloned());
    let mut outside = processes.start(agent(argv), SOON).await.unwrap();
    drop(outside.stdin.take());
    let mut lines = tokio::io::BufReader::new(outside.stdout.take().unwrap()).lines();
    let mut next = async || -> serde_json::Value {
        let line = tokio::time::timeout(SOON, lines.next_line())
            .await
            .expect("a line in time")
            .unwrap()
            .expect("the stand-in still runs");
        serde_json::from_str(&line).unwrap()
    };
    let _ = next().await;
    let tools = next().await;
    let tool_names: Vec<String> = tools["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|t| t["name"].as_str().map(str::to_string))
        .collect();
    assert!(
        tool_names.iter().any(|n| n == "flock_list") && !tool_names.iter().any(|n| n == "ask_user"),
        "{tool_names:?}"
    );
    assert_eq!(next().await["result"]["isError"], true, "no question asked");
    assert_eq!(outside.wait().await, Exit::Code(0));
    // The first connection's end may still be on its way; no question is.
    while let Ok(Some(command)) = tokio::time::timeout(Duration::from_millis(300), asked.recv()).await {
        assert!(
            !matches!(command, crate::questions::Command::Open { .. }),
            "the app's question runtime heard no question of it"
        );
    }
    println!("under a shell: {tool_names:?}, and its ask_user refused without reaching the app");

    // --- The app goes: nothing of the test's is left running, and its folder is removed.
    serving.abort();
    let _ = serving.await;
    let status = tokio::time::timeout(SOON, child.wait())
        .await
        .expect("wsl.exe exits")
        .unwrap();
    let left = sh(
        format!("pgrep -u $(id -u) -f {root}/bin/vults-ws[l] | wc -l; pgrep -u $(id -u) -f {root}/bin/agent.p[y] | wc -l"),
        None,
    )
    .await;
    let left: Vec<&str> = left.split_whitespace().collect();
    println!("the app gone: wsl.exe ended ({status}); left running: {left:?}");
    assert_eq!(left, ["0", "0"]);
    sh(format!("rm -rf {root}"), None).await;
    let still = sh(format!("ls -d {root} 2>/dev/null | wc -l"), None).await;
    assert_eq!(still.trim(), "0", "the test's folder is removed");
}
