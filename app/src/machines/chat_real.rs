//! The chat in a real distro, through the real bridge (docs/dev/wsl.md, E1, E2, E9, E12).
//! Ignored: it needs the WSL2 distro `archlinux`, a debug bridge and hook built for it, and for
//! the last part a Claude Code signed in there.
//!
//! **Nothing of the owner's is written, and no file of theirs is read here.** The bridge under
//! test is copied to `/tmp/vults-wsl8-<pid>/bin` (never `~/.vults/bin`, which holds the build in
//! use) and started from there with a socket folder and a folder for the app's own files under
//! the same place, so it takes no socket a real hook looks for and writes nothing in the home.
//! It runs as the distro's user with that user's home: the login shell is asked once (what makes
//! a CLI installed by mise findable), and Claude Code signs in with its own files, which this
//! test never opens. Everything is made under `/tmp/vults-wsl8-<pid>` and removed at the end.
//!
//! The turns of Claude Code spend the owner's subscription: three short ones, run only with
//! `VULTS_WSL8_TURNS=1` (or some of `reply,card,edit`).
//!
//! ```text
//! $env:VULTS_WSL8_BIN = "<folder with the debug vults-wsl and vults-hook for musl>"
//! $env:VULTS_WSL8_TURNS = "1"   # only to run the three real turns
//! cargo test -p vults-app --lib machines::chat_real -- --ignored --nocapture
//! ```

#![allow(clippy::unwrap_used)]

use std::path::PathBuf;
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::{mpsc, oneshot};
use vults_chat::launch::Launcher;
use vults_chat::{Answer, Approver, Chat, Delta, Provider};
use vults_core::MachineId;
use vults_ipc::Incoming;
use vults_ipc::bridge::{Exit, Processes, Start, connect};
use vults_protocol::bridge::{Agreement, ops};

use super::COLD_HELLO;
use super::agents::call;
use super::bridge::START_FLAGS;
use super::chat::DistroLauncher;
use super::install::{Distro as _, Wsl};

const SOON: Duration = Duration::from_secs(60);

/// Runs a script in the distro and gives what it printed. The script goes in on standard input
/// (`sh -s`), so whatever it holds reaches the shell as written: `wsl.exe` rewrites quotes in an
/// argument. Never through a login shell: the user's own may start what a test must not.
async fn sh(script: String) -> String {
    let mut child = tokio::process::Command::new(vults_platform::wsl::exe().unwrap())
        .args([
            "--distribution",
            "archlinux",
            "--cd",
            "~",
            "--exec",
            "/bin/sh",
            "-s",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .creation_flags(START_FLAGS)
        .spawn()
        .unwrap();
    let mut stdin = child.stdin.take().unwrap();
    stdin.write_all(script.as_bytes()).await.unwrap();
    stdin.write_all(b"\n").await.unwrap();
    drop(stdin);
    let out = tokio::time::timeout(SOON, child.wait_with_output())
        .await
        .unwrap_or_else(|_| panic!("the distro took too long: {script}"))
        .unwrap();
    assert!(out.status.success(), "the distro refused: {script}");
    String::from_utf8_lossy(&out.stdout).into_owned()
}

async fn all(stream: &mut tokio::io::DuplexStream) -> String {
    let mut bytes = Vec::new();
    tokio::time::timeout(SOON, stream.read_to_end(&mut bytes))
        .await
        .expect("the end in time")
        .unwrap();
    String::from_utf8_lossy(&bytes).into_owned()
}

fn start(argv: &[&str], cwd: &str) -> Start {
    Start {
        argv: argv.iter().map(|a| a.to_string()).collect(),
        cwd: cwd.into(),
        stdin: true,
        stderr: true,
        ..Start::default()
    }
}

/// The user says yes to every card, and what was asked is kept.
#[derive(Default)]
struct Yes(Mutex<Vec<(String, String)>>);

impl Approver for Yes {
    fn wait(&self, _id: &str, tool: &str, target: &str) -> oneshot::Receiver<Answer> {
        self.0.lock().unwrap().push((tool.into(), target.into()));
        let (tx, rx) = oneshot::channel();
        let _ = tx.send(Answer::Allow);
        rx
    }
}

/// One turn of `chat`: what it said, how it ended, when its first word came and how long it took.
async fn turn(
    chat: &mut Chat,
    approver: Arc<Yes>,
    text: &str,
) -> (String, Option<String>, Duration, Duration) {
    let (out, mut deltas) = mpsc::channel(256);
    let (_stop, stopped) = oneshot::channel();
    let started = Instant::now();
    let input = vults_chat::Turn {
        text: text.into(),
        ..vults_chat::Turn::default()
    };
    let (mut said, mut error, mut first) = (String::new(), None, None);
    let run = chat.send(input, out, approver, stopped);
    tokio::pin!(run);
    let mut running = true;
    loop {
        tokio::select! {
            () = &mut run, if running => running = false,
            delta = deltas.recv() => match delta {
                Some(Delta::Text { text }) => {
                    first.get_or_insert_with(|| started.elapsed());
                    said.push_str(&text);
                }
                Some(Delta::Error { message }) => error = Some(message),
                Some(_) => {}
                None => break,
            },
        }
    }
    (said, error, first.unwrap_or_default(), started.elapsed())
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore = "needs the WSL2 distro archlinux on this computer, and VULTS_WSL8_BIN"]
async fn a_real_distro_runs_processes_copies_attachments_relays_mcp_and_chats() {
    let built = PathBuf::from(
        std::env::var_os("VULTS_WSL8_BIN").expect("VULTS_WSL8_BIN names the built pair's folder"),
    );
    let bridge_bytes = std::fs::read(built.join("vults-wsl")).expect("the built bridge");
    let hook_bytes = std::fs::read(built.join("vults-hook")).expect("the built hook");
    // Only a debug bridge listens in the folder it is given and keeps the app's files where it
    // is told: a release one would go for the real sockets and the real home.
    for marker in [&b"VULTS_WSL_TEST_RUNTIME_DIR"[..], b"VULTS_WSL_TEST_OWN_DIR"] {
        assert!(
            bridge_bytes.windows(marker.len()).any(|w| w == marker),
            "VULTS_WSL8_BIN must hold a debug build: a release bridge takes the real sockets and home"
        );
    }
    let machine = MachineId::wsl("archlinux").unwrap();
    let distro = Wsl(machine.clone());
    // A file's bytes go in on standard input, behind a script with no quote in it.
    let put = |path: String, bytes: Vec<u8>| {
        let distro = distro.clone();
        async move {
            distro
                .run(&format!("cat > {path}; chmod 755 {path}"), Some(&bytes), SOON)
                .await
                .unwrap_or_else(|()| panic!("the distro refused {path}"));
        }
    };
    let root = format!("/tmp/vults-wsl8-{}", std::process::id());
    let work = format!("{root}/work");
    sh(format!(
        "umask 077; rm -rf {root}; mkdir -p {root}/bin {root}/run {root}/own {work}"
    ))
    .await;
    for (name, bytes) in [("vults-wsl", &bridge_bytes), ("vults-hook", &hook_bytes)] {
        put(format!("{root}/bin/{name}"), bytes.clone()).await;
    }
    let agents_before = sh("pgrep -c -u $(id -u) ssh-agent || true".into()).await;

    let mut child = tokio::process::Command::new(vults_platform::wsl::exe().unwrap())
        .args([
            "--distribution",
            "archlinux",
            "--cd",
            "~",
            "--exec",
            "/usr/bin/env",
            &format!("VULTS_WSL_TEST_RUNTIME_DIR={root}/run"),
            &format!("VULTS_WSL_TEST_OWN_DIR={root}/own"),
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
        "hello after {:?}: bridge protocol {}, sockets {:?}, relay {:?}",
        started.elapsed(),
        hello.bridge,
        hello.sockets,
        hello.relay
    );
    assert!(matches!(bridge.agreement(), Agreement::Full { .. }));
    assert!(
        hello.sockets.iter().all(|s| s.starts_with(&root)) && hello.busy.is_empty(),
        "the bridge under test listens in its own folder only"
    );
    assert_eq!(
        hello.relay.as_deref(),
        Some(format!("{root}/run/vults-relay.sock").as_str())
    );
    let (requests, processes) = (bridge.requests(), bridge.processes());
    let words = super::relay::Words::default();
    tokio::spawn(super::relay::serve(
        machine.clone(),
        words.clone(),
        bridge.relayed().unwrap(),
    ));
    let (incoming, mut heard) = mpsc::channel(8);
    let serving = tokio::spawn(bridge.serve(machine.clone(), incoming));

    // --- Harmless processes, by their file: fed, read on both streams, stopped.
    let t = Instant::now();
    let mut cat = processes.start(start(&["/bin/cat"], &work), SOON).await.unwrap();
    let spawned = t.elapsed();
    let mut stdin = cat.stdin.take().unwrap();
    stdin.write_all(b"one\ntwo\n").await.unwrap();
    drop(stdin);
    assert_eq!(all(cat.stdout.as_mut().unwrap()).await, "one\ntwo\n");
    assert_eq!(cat.wait().await, Exit::Code(0));
    println!(
        "/bin/cat: started in {spawned:?}, fed, read and exited in {:?}",
        t.elapsed()
    );

    let t = Instant::now();
    let script = "echo \"to out in $PWD\"; echo to err >&2; exit 3";
    let mut both = processes
        .start(start(&["/bin/sh", "-c", script], &work), SOON)
        .await
        .unwrap();
    assert_eq!(
        all(both.stdout.as_mut().unwrap()).await,
        format!("to out in {work}\n")
    );
    assert_eq!(all(both.stderr.as_mut().unwrap()).await, "to err\n");
    assert_eq!(both.wait().await, Exit::Code(3));
    println!("/bin/sh -c on both streams, exit 3: {:?}", t.elapsed());

    let mut long = processes
        .start(
            start(&["/bin/sh", "-c", "sleep 300 & echo $!; wait"], &work),
            SOON,
        )
        .await
        .unwrap();
    let mut out = long.stdout.take().unwrap();
    let mut number = Vec::new();
    while number.last() != Some(&b'\n') {
        number.push(out.read_u8().await.unwrap());
    }
    let grandchild = String::from_utf8(number).unwrap().trim().to_string();
    let t = Instant::now();
    long.stop();
    assert_eq!(long.wait().await, Exit::Signal(15));
    let stopped = t.elapsed();
    let left = sh(format!("kill -0 {grandchild} 2>/dev/null && echo alive || echo gone; kill -0 {} 2>/dev/null && echo alive || echo gone", long.pid()))
    .await;
    assert_eq!(left.split_whitespace().collect::<Vec<_>>(), ["gone", "gone"]);
    println!("a long-running shell and the sleep it started: stopped in {stopped:?}, both gone");

    // --- How fast bytes cross, each way: ten mebibytes out of a process, and ten into one.
    let t = Instant::now();
    let mut flood = processes
        .start(
            start(&["/bin/sh", "-c", "head -c 10485760 /dev/zero"], &work),
            SOON,
        )
        .await
        .unwrap();
    let mut got = Vec::new();
    flood.stdout.take().unwrap().read_to_end(&mut got).await.unwrap();
    assert_eq!(got.len(), 10 << 20);
    assert_eq!(flood.wait().await, Exit::Code(0));
    let out_took = t.elapsed();
    let t = Instant::now();
    let mut sink = processes
        .start(start(&["/bin/sh", "-c", "wc -c"], &work), SOON)
        .await
        .unwrap();
    let mut stdin = sink.stdin.take().unwrap();
    stdin.write_all(&got).await.unwrap();
    drop(stdin);
    assert_eq!(all(sink.stdout.as_mut().unwrap()).await.trim(), "10485760");
    println!(
        "ten mebibytes out of a process in {out_took:?}, and into one in {:?}",
        t.elapsed()
    );

    // --- A CLI found through the login shell's environment, asked once and kept.
    let which = ops::Which {
        names: vec!["claude".into(), "codex".into(), "git".into()],
        fresh: false,
    };
    let t = Instant::now();
    let found: ops::Found = call(&requests, ops::WHICH, &which, SOON).await.unwrap();
    let first = t.elapsed();
    let t = Instant::now();
    let again: ops::Found = call(&requests, ops::WHICH, &which, SOON).await.unwrap();
    println!(
        "which (login shell answered: {}): {:?} in {first:?}, then {:?} kept",
        found.login,
        found.paths.keys().collect::<Vec<_>>(),
        t.elapsed()
    );
    assert_eq!(found, again);
    let has_claude = found.paths.contains_key("claude");

    // The launcher the chat uses, with this bridge's handle: a bare name runs by the login
    // shell's PATH, in the folder given, with only the variables the command named.
    let launcher = {
        let processes: Processes = processes.clone();
        Arc::new(DistroLauncher::with(machine.clone(), move || {
            Ok(processes.clone())
        }))
    };
    let mut command = launcher.command("sh");
    command
        .args(["-c", "echo \"$VULTS_ZECA|$PWD|${VULTS_WSL_TEST_OWN_DIR:-unset}\""])
        .env(vults_protocol::ZECA_ENV, "1")
        .current_dir(&work);
    let mut ran = launcher
        .start(&mut command, vults_chat::launch::Pipes::NONE)
        .await
        .unwrap();
    let mut said = String::new();
    ran.stdout
        .take()
        .unwrap()
        .read_to_string(&mut said)
        .await
        .unwrap();
    assert_eq!(said, format!("1|{work}|unset\n"));
    assert!(ran.wait().await.unwrap().success());
    let mut missing = launcher.command("vults-no-such-cli");
    missing.current_dir(&work);
    let error = launcher
        .start(&mut missing, vults_chat::launch::Pipes::NONE)
        .await
        .unwrap_err();
    assert_eq!(error.kind(), std::io::ErrorKind::NotFound);
    println!("the launcher: sh by its bare name in {work}, and a CLI that is not there says so");

    // --- The chat's own CLI is never a session: its hook, started with what the chat's CLI
    // gets, reports itself as Zeca's through this bridge.
    let hook = format!("{root}/bin/vults-hook");
    let mut reported = Start {
        env: vec![
            (vults_protocol::ZECA_ENV.into(), "1".into()),
            ("XDG_RUNTIME_DIR".into(), format!("{root}/run")),
        ],
        ..start(&[&hook, "--agent", "claude", "SessionStart"], &work)
    };
    reported.stderr = false;
    let mut hooked = processes.start(reported, SOON).await.unwrap();
    let mut stdin = hooked.stdin.take().unwrap();
    stdin
        .write_all(br#"{"session_id":"s-zeca","cwd":"/tmp","hook_event_name":"SessionStart"}"#)
        .await
        .unwrap();
    drop(stdin);
    assert_eq!(hooked.wait().await, Exit::Code(0));
    let event = tokio::time::timeout(SOON, heard.recv()).await.unwrap().unwrap();
    let (Incoming::Event { machine: from, event }
    | Incoming::Request {
        machine: from, event, ..
    }) = event;
    assert_eq!(from, machine);
    assert!(event.zeca, "the distro's hook marks the chat's own CLI as Zeca's");
    println!("the distro's hook under VULTS_ZECA=1: relayed as {from}, marked as Zeca's (never a session)");

    // --- Attachments: copied into the conversation's own folder, whole; against the mount.
    let here = std::env::temp_dir().join(format!("vults-wsl8-{}", std::process::id()));
    std::fs::create_dir_all(&here).unwrap();
    let mut files = Vec::new();
    for (name, len) in [
        ("empty.txt", 0usize),
        ("small.txt", 1024),
        ("one mib.bin", 1 << 20),
        ("ten mib.bin", 10 << 20),
    ] {
        let bytes: Vec<u8> = (0..len).map(|i| (i * 31 % 251) as u8).collect();
        let path = here.join(name);
        std::fs::write(&path, &bytes).unwrap();
        files.push((path, bytes));
    }
    for (path, bytes) in &files {
        let t = Instant::now();
        let there = super::chat::copy(&requests, "c7", std::slice::from_ref(path))
            .await
            .unwrap();
        let took = t.elapsed();
        let there = there[0].to_string_lossy().into_owned();
        assert!(there.starts_with(&format!("{root}/own/inbox/c7/")), "{there}");
        let sum = sh(format!("sha256sum < '{there}'; stat -c %a '{there}'")).await;
        let mut parts = sum.split_whitespace();
        let (sum, mode) = (parts.next().unwrap(), parts.last().unwrap());
        assert_eq!(sum, sha256(bytes), "{there}");
        assert_eq!(mode, "600");
        // The same file read by the distro through its mount of this drive, when it has one.
        let mounted: ops::Translated = call(
            &requests,
            ops::PATH_TRANSLATE,
            &ops::Translate {
                to: ops::Side::Distro,
                paths: vec![path.to_string_lossy().into_owned()],
            },
            SOON,
        )
        .await
        .unwrap();
        let through = match mounted.paths.first().cloned().flatten() {
            Some(mount) => {
                let ns = sh(format!(
                    "a=$(date +%s%N); cat '{mount}' > /dev/null; b=$(date +%s%N); echo $((b-a))"
                ))
                .await;
                format!(
                    "{:?} read through {mount}",
                    Duration::from_nanos(ns.trim().parse().unwrap())
                )
            }
            None => "no mount of this drive".into(),
        };
        println!(
            "attachment of {} bytes: copied in {took:?}; {through}",
            bytes.len()
        );
    }
    let cleared: ops::Nothing = call(
        &requests,
        ops::OWN_CLEAR,
        &ops::Own {
            area: ops::Area::Inbox,
            key: "c7".into(),
        },
        SOON,
    )
    .await
    .unwrap();
    let _ = cleared;
    assert_eq!(sh(format!("ls {root}/own/inbox")).await.trim(), "");
    let _ = std::fs::remove_dir_all(&here);

    // --- Zeca's MCP server, relayed: the config the bridge writes, started as a CLI starts it.
    let token = words
        .give(super::relay::Served {
            machine: machine.clone(),
            conversation: None,
            folder: std::env::temp_dir(),
        })
        .unwrap();
    let config: ops::PutDone = call(
        &requests,
        ops::CHAT_MCP,
        &ops::McpConfig {
            key: "c7".into(),
            servers: vec![ops::McpServer {
                name: crate::mcp::NAME.into(),
                token,
            }],
        },
        SOON,
    )
    .await
    .unwrap();
    assert_eq!(config.path, format!("{root}/own/chat/c7/mcp.json"));
    let text = sh(format!("cat {}", config.path)).await;
    let read: serde_json::Value = serde_json::from_str(&text).unwrap();
    let server = &read["mcpServers"][crate::mcp::NAME];
    let mut argv = vec![server["command"].as_str().unwrap().to_string()];
    argv.extend(
        server["args"]
            .as_array()
            .unwrap()
            .iter()
            .map(|a| a.as_str().unwrap().to_string()),
    );
    let relay = Start {
        argv,
        env: server["env"]
            .as_object()
            .unwrap()
            .iter()
            .map(|(k, v)| (k.clone(), v.as_str().unwrap().to_string()))
            .collect(),
        cwd: work.clone(),
        stdin: true,
        stderr: true,
        ..Start::default()
    };
    let t = Instant::now();
    let mut relay = processes.start(relay, SOON).await.unwrap();
    let mut to_relay = relay.stdin.take().unwrap();
    let mut from_relay = tokio::io::BufReader::new(relay.stdout.take().unwrap());
    let mut ask = async |message: serde_json::Value| -> serde_json::Value {
        use tokio::io::AsyncBufReadExt;
        to_relay
            .write_all(format!("{message}\n").as_bytes())
            .await
            .unwrap();
        let mut line = String::new();
        tokio::time::timeout(SOON, from_relay.read_line(&mut line))
            .await
            .expect("an answer in time")
            .unwrap();
        serde_json::from_str(&line).unwrap()
    };
    let init = ask(serde_json::json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}})).await;
    assert_eq!(init["result"]["serverInfo"]["name"], crate::mcp::NAME);
    let first = t.elapsed();
    let t = Instant::now();
    let tools = ask(serde_json::json!({"jsonrpc":"2.0","id":2,"method":"tools/list"})).await;
    let names: Vec<&str> = tools["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|tool| tool["name"].as_str())
        .collect();
    assert!(names.contains(&"flock_list"), "{names:?}");
    println!(
        "the MCP relay: initialize answered by the app in {first:?} (start included), tools/list in {:?}: {names:?}",
        t.elapsed()
    );
    drop(ask);
    drop(to_relay);
    assert_eq!(relay.wait().await, Exit::Code(0));

    // --- Claude Code itself, through the chat: three short turns, only when asked for.
    let mut turns = 0;
    if std::env::var_os("VULTS_WSL8_TURNS").is_some() && has_claude {
        sh(format!(
                "cd {work} && env GIT_CONFIG_GLOBAL=/dev/null git init -q -b main . && printf 'hello\\n' > README.md"
            ))
        .await;
        let mut chat = Chat::new(Provider::Claude, std::env::temp_dir());
        assert!(chat.set_machine(Some((launcher.clone(), PathBuf::from(&work)))));
        // Zeca's tools, through the relay, as a conversation in a distro gets them.
        let token = words
            .give(super::relay::Served {
                machine: machine.clone(),
                conversation: None,
                folder: std::env::temp_dir(),
            })
            .unwrap();
        let config: ops::PutDone = call(
            &requests,
            ops::CHAT_MCP,
            &ops::McpConfig {
                key: "c8".into(),
                servers: vec![ops::McpServer {
                    name: crate::mcp::NAME.into(),
                    token,
                }],
            },
            SOON,
        )
        .await
        .unwrap();
        chat.replace_mcp_config(Some(PathBuf::from(config.path)));
        // The smallest model: these turns only prove the path.
        chat.set_pick(Some("haiku".into()), None);
        let approver = Arc::new(Yes::default());
        // Which turns run: `reply`, `card`, `edit`, or any of them separated by commas.
        let wanted = std::env::var("VULTS_WSL8_TURNS").unwrap_or_default();
        let all = wanted == "1";
        for (name, prompt, expect) in [
            ("reply", "Reply with the single word ok.", "ok"),
            // Not a command Claude Code runs unasked (it does `echo` and other plain reads): one
            // that makes something, so it must ask first.
            (
                "card",
                "Run the shell command `mkdir made-by-a-card` with your Bash tool. Then reply with the single word made.",
                "made",
            ),
            (
                "edit",
                "Use your Write tool to create the file note.txt in the current folder containing exactly the word vults. Then reply with the single word done.",
                "done",
            ),
        ] {
            if !all && !wanted.split(',').any(|w| w == name) {
                continue;
            }
            turns += 1;
            let asked_before = approver.0.lock().unwrap().len();
            let (said, error, first, took) = turn(&mut chat, approver.clone(), prompt).await;
            let asked: Vec<(String, String)> = approver.0.lock().unwrap()[asked_before..].to_vec();
            println!(
                "turn {name}: first word after {first:?}, done in {took:?}; said {:?}; cards {:?}; error {error:?}",
                said.trim(),
                asked
            );
            assert_eq!(error, None);
            assert!(said.to_lowercase().contains(expect), "{said}");
            // Each act crossed as a card and happened in the distro only after its yes.
            match name {
                "card" => {
                    assert!(
                        asked
                            .iter()
                            .any(|(tool, target)| tool == "Bash" && target.contains("mkdir made-by-a-card")),
                        "{asked:?}"
                    );
                    assert_eq!(
                        sh(format!("test -d {work}/made-by-a-card && echo there"))
                            .await
                            .trim(),
                        "there"
                    );
                }
                "edit" => {
                    assert!(
                        asked.iter().any(|(_, target)| target.contains("note.txt")),
                        "{asked:?}"
                    );
                    assert_eq!(sh(format!("cat {work}/note.txt")).await.trim(), "vults");
                }
                _ => assert!(asked.is_empty(), "{asked:?}"),
            }
        }
        assert!(chat.session().is_some());
        // Its own settings were not read, so no hook of the user's ran: nothing reached the flock.
        assert!(heard.try_recv().is_err(), "the chat's CLI showed up on the flock");
        drop(chat);
    }
    println!("real Claude Code turns spent: {turns}");

    // --- The app goes away: the bridge leaves, and nothing it started stays.
    let mut left_running = processes
        .start(
            start(&["/bin/sh", "-c", "sleep 300 & echo $!; wait"], &work),
            SOON,
        )
        .await
        .unwrap();
    let mut out = left_running.stdout.take().unwrap();
    let mut number = Vec::new();
    while number.last() != Some(&b'\n') {
        number.push(out.read_u8().await.unwrap());
    }
    let (shell, sleep) = (
        left_running.pid(),
        String::from_utf8(number).unwrap().trim().to_string(),
    );
    std::mem::forget(left_running);
    let t = Instant::now();
    serving.abort();
    let _ = serving.await;
    let status = tokio::time::timeout(SOON, child.wait())
        .await
        .expect("wsl.exe exits")
        .unwrap();
    let gone = sh(format!(
            "for p in {shell} {sleep}; do kill -0 $p 2>/dev/null && echo alive || echo gone; done; pgrep -u $(id -u) -f {root}/bin/ | wc -l"
        ))
    .await;
    println!(
        "the app gone: wsl.exe ended ({status}) in {:?}; the shell, its sleep, and processes of the test's bridge left: {:?}",
        t.elapsed(),
        gone.split_whitespace().collect::<Vec<_>>()
    );
    assert_eq!(gone.split_whitespace().collect::<Vec<_>>(), ["gone", "gone", "0"]);
    let agents_after = sh("pgrep -c -u $(id -u) ssh-agent || true".into()).await;
    println!(
        "ssh-agent processes of the user before and after (the login shell was asked once): {} and {}",
        agents_before.trim(),
        agents_after.trim()
    );
    sh(format!("rm -rf {root}")).await;
}

fn sha256(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}
