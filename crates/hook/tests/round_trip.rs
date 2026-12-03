//! The M0 milestone: the real hook binary against the real server.
#![allow(clippy::unwrap_used)]

use std::io::Write;
use std::process::{Command, Output, Stdio};
use std::time::{Duration, Instant};

const HOOK: &str = env!("CARGO_BIN_EXE_vults-hook");

fn run_hook(runtime_dir: &std::path::Path, args: &[&str], stdin: &str) -> Output {
    run_hook_with(runtime_dir, args, stdin, &[])
}

fn run_hook_with(runtime_dir: &std::path::Path, args: &[&str], stdin: &str, env: &[(&str, &str)]) -> Output {
    let mut command = Command::new(HOOK);
    #[cfg(all(windows, debug_assertions))]
    command.env("VULTS_HOOK_TEST_PIPE_SUFFIX", runtime_dir.file_name().unwrap());
    let mut child = command
        .args(args)
        .env("XDG_RUNTIME_DIR", runtime_dir)
        // Tests run from a chat would otherwise send Zeca's events.
        .env_remove(vults_protocol::ZECA_ENV)
        .envs(env.iter().copied())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    child.stdin.take().unwrap().write_all(stdin.as_bytes()).unwrap();
    child.wait_with_output().unwrap()
}

fn runtime_dir(name: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("vults-hook-{}-{name}", std::process::id()));
    // Like a real $XDG_RUNTIME_DIR: both sides refuse a socket folder others can open.
    let mut builder = std::fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
    builder.create(&dir).unwrap();
    dir
}

#[test]
#[cfg_attr(
    all(windows, not(debug_assertions)),
    ignore = "isolated pipe names require a debug hook"
)]
fn exits_fast_and_silent_without_the_app() {
    let dir = runtime_dir("absent");
    // Exclude Windows' first-launch executable scanning from the relay deadline check.
    #[cfg(windows)]
    let _ = run_hook(&dir, &[], "not json");
    let start = Instant::now();
    let out = run_hook(
        &dir,
        &["--agent", "claude"],
        r#"{"hook_event_name":"PermissionRequest"}"#,
    );
    assert!(
        start.elapsed() < Duration::from_millis(300),
        "took {:?}",
        start.elapsed()
    );
    assert!(out.status.success());
    assert!(out.stdout.is_empty());
}

#[test]
#[cfg_attr(
    all(windows, not(debug_assertions)),
    ignore = "isolated pipe names require a debug hook"
)]
fn stdin_left_open_never_holds_the_agent() {
    // A host that writes its event and never closes stdin: the hook still exits 0, silent.
    let dir = runtime_dir("open-stdin");
    let mut command = Command::new(HOOK);
    #[cfg(all(windows, debug_assertions))]
    command.env("VULTS_HOOK_TEST_PIPE_SUFFIX", dir.file_name().unwrap());
    let mut child = command
        .args(["--agent", "claude"])
        .env("XDG_RUNTIME_DIR", &dir)
        .env_remove(vults_protocol::ZECA_ENV)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut stdin = child.stdin.take().unwrap();
    stdin.write_all(br#"{"hook_event_name":"Stop"}"#).unwrap();
    stdin.flush().unwrap();
    let start = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().unwrap() {
            break status;
        }
        if start.elapsed() > Duration::from_secs(10) {
            let _ = child.kill();
            panic!("the hook waited on an open stdin");
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    drop(stdin);
    assert!(status.success());
    assert!(
        start.elapsed() < Duration::from_secs(5),
        "took {:?}",
        start.elapsed()
    );
}

#[test]
fn garbage_on_stdin_is_ignored() {
    let out = run_hook(&runtime_dir("garbage"), &[], "not json");
    assert!(out.status.success());
    assert!(out.stdout.is_empty());
}

// The trigger exists only in debug builds.
#[test]
#[cfg_attr(not(debug_assertions), ignore)]
fn a_panic_exits_zero_and_silent() {
    let mut child = Command::new(HOOK)
        .env("XDG_RUNTIME_DIR", runtime_dir("panic"))
        .env("VULTS_HOOK_TEST_PANIC", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    drop(child.stdin.take());
    let out = child.wait_with_output().unwrap();
    assert_eq!(out.status.code(), Some(0));
    assert!(out.stdout.is_empty());
    assert!(out.stderr.is_empty(), "{}", String::from_utf8_lossy(&out.stderr));
}

#[cfg(all(windows, debug_assertions))]
mod windows_pipe {
    use super::*;
    use tokio::sync::mpsc;
    use vults_ipc::{Endpoint, Incoming};

    async fn start(
        label: &str,
    ) -> (
        std::path::PathBuf,
        mpsc::Receiver<Incoming>,
        tokio::task::JoinHandle<std::io::Result<()>>,
    ) {
        let dir = runtime_dir(label);
        let sid = vults_peer::current_user_sid().unwrap();
        let name = format!(
            "{}-test-{}",
            vults_protocol::pipe_name(&sid),
            dir.file_name().unwrap().to_str().unwrap()
        );
        let (tx, rx) = mpsc::channel(8);
        let server = tokio::spawn(vults_ipc::serve(Endpoint::Pipe(name.clone()), tx));
        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            if tokio::net::windows::named_pipe::ClientOptions::new()
                .open(&name)
                .is_ok()
            {
                break;
            }
            assert!(Instant::now() < deadline, "isolated pipe did not start");
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
        (dir, rx, server)
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn native_events_reach_the_same_user_pipe_without_waiting() {
        let (dir, mut rx, server) = start("native-event").await;
        let output = tokio::task::spawn_blocking(move || {
            run_hook(
                &dir,
                &["--agent", "codex", "PostToolUse"],
                r#"{"session_id":"isolated","cwd":"C:/work"}"#,
            )
        })
        .await
        .unwrap();
        assert!(output.status.success());
        assert!(output.stdout.is_empty());
        let event = tokio::time::timeout(Duration::from_secs(5), rx.recv())
            .await
            .unwrap()
            .unwrap();
        // The listener says where its hooks run, never the hook: this pipe is this computer's.
        assert_eq!(event.machine(), &vults_protocol::MachineId::local());
        assert!(
            matches!(event, Incoming::Event { event, .. } if event.event == "PostToolUse" && event.payload["session_id"] == "isolated")
        );
        server.abort();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn native_permission_decisions_round_trip_without_the_desktop_app() {
        for (label, decision, expected) in [
            ("native-allow", vults_protocol::Decision::Allow, "allow"),
            ("native-deny", vults_protocol::Decision::Deny, "deny"),
        ] {
            let (dir, mut rx, server) = start(label).await;
            let hook = tokio::task::spawn_blocking(move || {
                run_hook(
                    &dir,
                    &["--agent", "codex", "PermissionRequest"],
                    r#"{"session_id":"isolated","tool_name":"Bash"}"#,
                )
            });
            let incoming = tokio::time::timeout(Duration::from_secs(5), rx.recv())
                .await
                .unwrap()
                .unwrap();
            assert_eq!(incoming.machine(), &vults_protocol::MachineId::local());
            let Incoming::Request { reply, .. } = incoming else {
                panic!("expected a permission request")
            };
            reply.ack();
            reply.decide(decision);
            let output = tokio::time::timeout(Duration::from_secs(5), hook)
                .await
                .unwrap()
                .unwrap();
            assert!(output.status.success());
            let value: serde_json::Value = serde_json::from_slice(&output.stdout).unwrap();
            assert_eq!(value["hookSpecificOutput"]["decision"]["behavior"], expected);
            server.abort();
        }
    }
}

/// The hook copied into its own folder, with the installer's sidecar beside it.
#[cfg(unix)]
fn hook_with_previous(name: &str, saved: Option<&str>) -> std::path::PathBuf {
    // Beside the build, so the hook can be a link, not a copy: a copy is open for writing
    // while another test forks, and running it then fails with "text file busy".
    let dir =
        std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("hook-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let hook = dir.join("vults-hook");
    if std::fs::hard_link(HOOK, &hook).is_err() {
        std::fs::copy(HOOK, &hook).unwrap();
    }
    if let Some(saved) = saved {
        std::fs::write(dir.join("statusline-previous.json"), saved).unwrap();
    }
    hook
}

/// Claude Code's status line: the user's own keeps showing, and nothing breaks without one.
#[cfg(unix)]
#[test]
fn the_status_line_runs_the_users_own() {
    let run = |hook: &std::path::Path, stdin: &str| {
        let mut child = Command::new(hook)
            .args(["--agent", "claude", "--statusline"])
            .env("XDG_RUNTIME_DIR", hook.parent().unwrap())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        child.stdin.take().unwrap().write_all(stdin.as_bytes()).unwrap();
        child.wait_with_output().unwrap()
    };
    let input = r#"{"session_id":"s","rate_limits":{"five_hour":{"used_percentage":5}}}"#;
    let mine = r#"{"type":"command","command":"printf 'mine: '; cat","padding":0}"#;
    let out = run(&hook_with_previous("sl-mine", Some(mine)), input);
    assert!(out.status.success());
    assert_eq!(String::from_utf8_lossy(&out.stdout), format!("mine: {input}"));
    // Bad JSON on stdin still reaches the user's line, which decides what to make of it.
    let out = run(&hook_with_previous("sl-garbage", Some(mine)), "not json");
    assert_eq!(out.stdout, b"mine: not json");
    // A command that is gone, or no sidecar at all: silent, exit 0.
    let gone = r#"{"type":"command","command":"/no/such/line.sh"}"#;
    for hook in [
        hook_with_previous("sl-gone", Some(gone)),
        hook_with_previous("sl-none", None),
    ] {
        let out = run(&hook, input);
        assert!(out.status.success());
        assert!(out.stdout.is_empty());
    }
}

#[cfg(unix)]
mod with_server {
    use super::*;
    use tokio::sync::mpsc;
    use vults_ipc::{Endpoint, Incoming};
    use vults_protocol::{AgentKind, Decision};

    async fn start(name: &str) -> (std::path::PathBuf, mpsc::Receiver<Incoming>) {
        let dir = runtime_dir(name);
        let (tx, rx) = mpsc::channel(8);
        tokio::spawn(vults_ipc::serve(Endpoint::Unix(dir.join("vults.sock")), tx));
        while !dir.join("vults.sock").exists() {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
        (dir, rx)
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn permission_round_trip() {
        let (dir, mut rx) = start("allow").await;
        let hook = tokio::task::spawn_blocking(move || {
            run_hook(
                &dir,
                &["--agent", "claude"],
                r#"{"hook_event_name":"PermissionRequest","tool_name":"Bash"}"#,
            )
        });

        let Some(Incoming::Request { event, reply, .. }) = rx.recv().await else {
            panic!("expected a request")
        };
        assert_eq!(event.agent, AgentKind::Claude);
        assert_eq!(event.payload["tool_name"], "Bash");
        reply.ack();
        reply.decide(Decision::Allow);

        let out = hook.await.unwrap();
        assert!(out.status.success());
        assert_eq!(
            String::from_utf8(out.stdout).unwrap(),
            "{\"hookSpecificOutput\":{\"hookEventName\":\"PermissionRequest\",\"decision\":{\"behavior\":\"allow\"}}}\n"
        );
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn codex_gets_its_deny_too() {
        let (dir, mut rx) = start("codex").await;
        let hook = tokio::task::spawn_blocking(move || {
            run_hook(
                &dir,
                &["--agent", "codex", "PermissionRequest"],
                r#"{"hook_event_name":"PermissionRequest","session_id":"s","tool_name":"Bash","tool_input":{"command":"rm -rf /"}}"#,
            )
        });
        let Some(Incoming::Request { event, reply, .. }) = rx.recv().await else {
            panic!("expected a request")
        };
        assert_eq!(event.agent, AgentKind::Codex);
        reply.ack();
        reply.decide(Decision::Deny);
        let out = hook.await.unwrap();
        assert_eq!(
            String::from_utf8(out.stdout).unwrap(),
            "{\"hookSpecificOutput\":{\"hookEventName\":\"PermissionRequest\",\"decision\":{\"behavior\":\"deny\",\"message\":\"Denied from Vults\"}}}\n"
        );
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn events_are_fire_and_forget() {
        let (dir, mut rx) = start("event").await;
        let out = tokio::task::spawn_blocking(move || {
            run_hook(&dir, &["--agent", "codex", "PostToolUse"], r#"{"cwd":"/work"}"#)
        })
        .await
        .unwrap();
        assert!(out.stdout.is_empty());

        let Some(Incoming::Event { event, .. }) = rx.recv().await else {
            panic!("expected an event")
        };
        assert_eq!(event.agent, AgentKind::Codex);
        assert_eq!(event.event, "PostToolUse");
        assert_eq!(event.terminal.cwd.as_deref(), Some("/work"));
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_human_may_take_longer_than_the_waiting_deadline() {
        let (dir, mut rx) = start("slow").await;
        let hook = tokio::task::spawn_blocking(move || {
            run_hook(
                &dir,
                &["--agent", "claude"],
                r#"{"hook_event_name":"PermissionRequest"}"#,
            )
        });
        let Some(Incoming::Request { reply, .. }) = rx.recv().await else {
            panic!("expected a request")
        };
        reply.ack();
        tokio::time::sleep(vults_protocol::limits::WAITING_TIMEOUT + Duration::from_millis(500)).await;
        reply.decide(Decision::Allow);
        let out = hook.await.unwrap();
        assert!(
            String::from_utf8(out.stdout)
                .unwrap()
                .contains("\"behavior\":\"allow\"")
        );
    }

    #[test]
    fn a_frozen_app_holds_a_permission_only_briefly() {
        use std::os::unix::net::UnixListener;
        // Accepts (as the kernel does for a stopped process) and never says a word.
        let dir = runtime_dir("frozen");
        let listener = UnixListener::bind(dir.join("vults.sock")).unwrap();
        let held = std::thread::spawn(move || listener.accept().map(|(conn, _)| conn));
        let start = Instant::now();
        let out = run_hook(
            &dir,
            &["--agent", "claude"],
            r#"{"hook_event_name":"PermissionRequest"}"#,
        );
        assert!(out.status.success() && out.stdout.is_empty());
        let took = start.elapsed();
        assert!(
            took >= vults_protocol::limits::WAITING_TIMEOUT && took < Duration::from_secs(5),
            "{took:?}"
        );
        drop(held.join());
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn the_chats_permission_is_marked_and_never_waits() {
        let (dir, mut rx) = start("zeca").await;
        let hook = tokio::task::spawn_blocking(move || {
            run_hook_with(
                &dir,
                &["--agent", "claude"],
                r#"{"hook_event_name":"PermissionRequest","session_id":"s","tool_name":"Bash","tool_input":{"command":"ls"}}"#,
                &[(vults_protocol::ZECA_ENV, "1")],
            )
        });
        let Some(Incoming::Event { event, .. }) = rx.recv().await else {
            panic!("expected an event nobody answers")
        };
        assert!(event.zeca && !event.wants_reply);
        let out = hook.await.unwrap();
        assert!(out.status.success() && out.stdout.is_empty());
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_decline_lets_the_terminal_ask() {
        let (dir, mut rx) = start("decline").await;
        let hook = tokio::task::spawn_blocking(move || {
            run_hook(&dir, &[], r#"{"hook_event_name":"PermissionRequest"}"#)
        });
        let Some(Incoming::Request { reply, .. }) = rx.recv().await else {
            panic!("expected a request")
        };
        reply.decline();
        let out = hook.await.unwrap();
        assert!(out.status.success());
        assert!(out.stdout.is_empty());
    }
}
