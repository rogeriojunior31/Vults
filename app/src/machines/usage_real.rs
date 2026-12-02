//! Usage, live metrics, a plan's windows and the sign-in read of a real distro, through the real
//! bridge and the app's own code (docs/dev/wsl.md, section F and B10). Ignored: it needs the
//! WSL2 distro `archlinux` and a debug bridge built for it.
//!
//! **Nothing of the owner's is read or written, and no request leaves this computer.** The
//! bridge under test is copied to `/tmp/vults-wsl10-<pid>/bin` and started from there with a
//! home and a socket folder of its own under the same folder: the transcripts, the Codex log,
//! the "sign-in" and the `claude` it finds are fixtures written there by this test (the sign-in
//! is a made-up word, the `claude` a shell script). The read of Claude's banked resets is walked
//! up to the request to Anthropic and stops before it. All of it is removed at the end.
//!
//! ```text
//! $env:VULTS_WSL10_BRIDGE = "<folder>\vults-wsl"   # a debug x86_64 musl build
//! cargo test -p vults-app --lib machines::usage_real -- --ignored --nocapture
//! ```

#![allow(clippy::unwrap_used)]

use std::path::Path;
use std::process::Stdio;
use std::sync::Arc;
use std::time::{Duration, Instant};

use tokio::io::AsyncReadExt;
use tokio::sync::mpsc;
use vults_core::MachineId;
use vults_ipc::bridge::{Processes, connect};
use vults_protocol::bridge::{Agreement, ops};

use super::COLD_HELLO;
use super::agents::Unreachable;
use super::bridge::START_FLAGS;
use super::chat::DistroLauncher;
use super::install::{Distro as _, Wsl};
use super::usage;

const SOON: Duration = Duration::from_secs(30);
/// The made-up sign-in of the fixture. It must never show up in a log or an error.
const FAKE_SIGN_IN: &str = "made-up-sign-in-of-the-test-distro";
const SAID: &str = "words the user said to the agent";
const CODEX_SESSION: &str = "019a8f3e-1111-7222-8333-444455556666";

fn reply(id: &str, input: u64) -> String {
    format!(
        r#"{{"type":"assistant","timestamp":"{}","requestId":"r","message":{{"id":"{id}","model":"claude-opus-5-5","content":[{{"type":"text","text":"{SAID}"}}],"usage":{{"input_tokens":{input},"output_tokens":2}}}}}}"#,
        now_stamp()
    ) + "\n"
}

/// Now, as the agents write it: the hours the scan adds must be inside the days kept.
fn now_stamp() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs();
    let (days, rest) = (secs / 86_400, secs % 86_400);
    // Days to a civil date (Howard Hinnant's algorithm).
    let z = days as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (d, m) = (
        doy - (153 * mp + 2) / 5 + 1,
        if mp < 10 { mp + 3 } else { mp - 9 },
    );
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.000Z",
        rest / 3600,
        rest % 3600 / 60,
        rest % 60
    )
}

/// A stand-in for Claude Code: its version, and one answer to each control request the app
/// sends (the reader keeps only the one it asked for).
const FAKE_CLAUDE: &str = r#"#!/bin/sh
if [ "$1" = "--version" ]; then
  echo "9.9.9 (Claude Code)"
  exit 0
fi
read line
printf '%s\n' '{"type":"control_response","response":{"request_id":"vults-account-usage","subtype":"success","response":{"rate_limits_available":true,"rate_limits":{"five_hour":{"utilization":37},"seven_day":{"utilization":12}}}}}'
printf '%s\n' '{"type":"control_response","response":{"request_id":"vults-initialize","subtype":"success","response":{"account":{"subscriptionType":"max"}}}}'
cat > /dev/null
"#;

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore = "needs the WSL2 distro archlinux on this computer, and VULTS_WSL10_BRIDGE"]
async fn a_real_distro_gives_its_usage_metrics_plan_and_sign_in_from_a_throwaway_home() {
    let built = std::env::var_os("VULTS_WSL10_BRIDGE").expect("VULTS_WSL10_BRIDGE names the built vults-wsl");
    let bridge_bytes = std::fs::read(&built).expect("the built bridge");
    // Only a debug bridge listens in the folder it is given: a release one would go for the
    // sockets the owner's real hooks look for. Told from the file, before anything is started.
    let marker = b"VULTS_WSL_TEST_RUNTIME_DIR";
    assert!(
        bridge_bytes.windows(marker.len()).any(|w| w == marker),
        "VULTS_WSL10_BRIDGE must be a debug build: a release bridge takes the real sockets"
    );
    let machine = MachineId::wsl("archlinux").unwrap();
    let distro = Wsl(machine.clone());
    // A script holds no quote and no backslash; what a file holds goes on standard input.
    let sh = |script: String, input: Option<Vec<u8>>| {
        let distro = distro.clone();
        async move {
            distro
                .run(&script, input.as_deref(), SOON)
                .await
                .unwrap_or_else(|()| panic!("the distro refused: {script}"))
        }
    };

    let root = format!("/tmp/vults-wsl10-{}", std::process::id());
    let home = format!("{root}/home");
    let project = format!("{home}/.claude/projects/-home-ana-proj");
    let day = format!("{home}/.codex/sessions/2026/12/01");
    let transcript = format!("{project}/s1.jsonl");
    let rollout = format!("{day}/rollout-2026-12-01T10-00-00-{CODEX_SESSION}.jsonl");
    sh(
        format!("umask 077; rm -rf {root}; mkdir -p {root}/bin {root}/run {project} {day} {home}/.local/bin"),
        None,
    )
    .await;
    sh(
        format!("cat > {root}/bin/vults-wsl; chmod 755 {root}/bin/vults-wsl"),
        Some(bridge_bytes.clone()),
    )
    .await;
    // Two replies and one of them a second time (Claude Code writes a line per content block).
    let lines = reply("m1", 7) + &reply("m1", 7) + &reply("m2", 5);
    sh(format!("cat > {transcript}"), Some(lines.into_bytes())).await;
    let codex = format!(
        "{}\n{}\n",
        r#"{"timestamp":"STAMP","type":"turn_context","payload":{"model":"gpt-6.2"}}"#,
        r#"{"timestamp":"STAMP","type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":{"input_tokens":2000,"cached_input_tokens":500,"output_tokens":100,"reasoning_output_tokens":10},"last_token_usage":{"total_tokens":2100},"model_context_window":200000}}}"#
    )
    .replace("STAMP", &now_stamp());
    sh(format!("cat > {rollout}"), Some(codex.into_bytes())).await;
    let fake_sign_in = format!(r#"{{"claudeAiOauth":{{"accessToken":"{FAKE_SIGN_IN}"}}}}"#);
    sh(
        format!("cat > {home}/.claude/.credentials.json"),
        Some(fake_sign_in.into_bytes()),
    )
    .await;
    sh(
        format!("cat > {home}/.claude.json"),
        Some(br#"{"oauthAccount":{"organizationUuid":"org-of-the-test-distro"}}"#.to_vec()),
    )
    .await;
    sh(
        format!("cat > {home}/.local/bin/claude; chmod 755 {home}/.local/bin/claude"),
        Some(FAKE_CLAUDE.as_bytes().to_vec()),
    )
    .await;

    // The bridge, from its own folder, with a home and a socket folder of its own. Its log
    // (standard error) is kept, to prove what it never says.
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
            &format!("{root}/bin/vults-wsl"),
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .creation_flags(START_FLAGS)
        .spawn()
        .unwrap();
    let (to, from) = (child.stdin.take().unwrap(), child.stdout.take().unwrap());
    let mut stderr = child.stderr.take().unwrap();
    let log = tokio::spawn(async move {
        let mut said = Vec::new();
        let _ = stderr.read_to_end(&mut said).await;
        String::from_utf8_lossy(&said).into_owned()
    });
    let started = Instant::now();
    let bridge = connect(from, to, COLD_HELLO).await.unwrap();
    let hello = bridge.hello().clone();
    println!(
        "hello after {:?}: bridge protocol {} home {} sockets {:?}",
        started.elapsed(),
        hello.bridge,
        hello.home,
        hello.sockets
    );
    assert_eq!(hello.bridge, vults_protocol::bridge::VERSION);
    assert!(
        !hello.sockets.is_empty()
            && hello.sockets.iter().all(|s| s.starts_with(&root))
            && hello.busy.is_empty(),
        "the bridge under test listens in its own folder and nowhere else"
    );
    assert!(matches!(bridge.agreement(), Agreement::Full { .. }));
    let (requests, processes) = (bridge.requests(), bridge.processes());
    let (incoming, _heard) = mpsc::channel(8);
    let serving = tokio::spawn(bridge.serve(machine.clone(), incoming));

    // F3: the logs, listed with their sizes; nothing is read yet.
    let at = Instant::now();
    let logs = usage::logs(&requests, None).await.unwrap();
    // The bridge reads the home it was given (`HOME`), not the account's: checked before a
    // path is printed or a file is read.
    assert!(
        logs.logs.iter().all(|l| l.path.starts_with(&root)),
        "the bridge under test must read its throwaway home only"
    );
    println!("usage.logs ({:?}): {:?}", at.elapsed(), logs.logs);
    let listed: Vec<_> = logs.logs.iter().map(|l| (l.kind, l.path.as_str())).collect();
    assert_eq!(
        listed,
        [
            (ops::LogKind::Claude, transcript.as_str()),
            (ops::LogKind::Codex, rollout.as_str()),
        ]
    );
    assert!(!logs.more);

    // What crosses for a log is numbers and a model's name: never what was said.
    let raw = requests
        .call(
            ops::USAGE_READ,
            serde_json::json!({ "kind": "claude", "path": transcript, "offset": 0 }),
            SOON,
        )
        .await
        .unwrap();
    let sent = raw.to_string();
    assert!(
        !sent.contains(SAID) && !sent.contains("content"),
        "the answer holds usage only: {sent}"
    );
    assert_eq!(raw["records"].as_array().unwrap().len(), 3);
    // A path that is no log of the agents is refused, the sign-in file first of all.
    for path in [
        format!("{home}/.claude/.credentials.json"),
        format!("{home}/.claude.json"),
        format!("{project}/../../.credentials.json"),
        "/etc/passwd".to_string(),
    ] {
        let at = ops::UsageAt {
            kind: ops::LogKind::Claude,
            path: path.clone(),
            offset: 0,
            state: String::new(),
        };
        assert_eq!(
            usage::read(&requests, &at).await,
            Err(Unreachable::Failed),
            "{path}"
        );
    }

    // The app's own pass, into a store of this test: counted once, under the distro.
    let store_dir = std::env::temp_dir().join(format!("vults-wsl10-store-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&store_dir);
    let pass = |requests: vults_ipc::bridge::Requests| {
        let (machine, store_dir) = (machine.clone(), store_dir.clone());
        let runtime = tokio::runtime::Handle::current();
        tokio::task::spawn_blocking(move || {
            let mut store = vults_store::Store::open(&store_dir).unwrap();
            let bridge = crate::usage_scan::Bridge {
                runtime: &runtime,
                requests: &requests,
            };
            let mut left = crate::usage_scan::PASS_BYTES;
            let started = Instant::now();
            let files = crate::usage_scan::scan_distro(
                &mut store,
                &machine,
                &bridge,
                &mut left,
                0,
                Instant::now() + Duration::from_secs(60),
            )
            .unwrap();
            let hours: Vec<_> = store
                .usage_hours(0, i64::MAX)
                .unwrap()
                .into_iter()
                .map(|h| {
                    (
                        h.machine.to_string(),
                        h.provider,
                        h.model,
                        h.input,
                        h.cache_read,
                        h.output,
                        h.replies,
                    )
                })
                .collect();
            (files, hours, started.elapsed())
        })
    };
    let (files, hours, took) = pass(requests.clone()).await.unwrap();
    println!("first pass ({took:?}): {files} logs, {hours:?}");
    assert_eq!(files, 2);
    let expected = |claude_input: u64, claude_replies: u64| {
        vec![
            (
                "wsl:archlinux".to_string(),
                "claude".to_string(),
                "claude-opus-5-5".to_string(),
                claude_input,
                0,
                2 * claude_replies,
                claude_replies,
            ),
            (
                "wsl:archlinux".to_string(),
                "codex".to_string(),
                "gpt-6.2".to_string(),
                1500,
                500,
                100,
                1,
            ),
        ]
    };
    assert_eq!(hours, expected(12, 2), "a reply written twice is counted once");
    // Again, as after a restart of the app (the store is opened anew): nothing is added.
    let (files, hours, took) = pass(requests.clone()).await.unwrap();
    println!("second pass ({took:?}): {files} logs");
    assert_eq!((files, hours), (0, expected(12, 2)));
    // The agent goes on: only the new reply is read and added.
    sh(format!("cat >> {transcript}"), Some(reply("m3", 4).into_bytes())).await;
    let (files, hours, took) = pass(requests.clone()).await.unwrap();
    println!("third pass ({took:?}): {files} logs, {hours:?}");
    assert_eq!((files, hours), (1, expected(16, 3)));
    let _ = std::fs::remove_dir_all(&store_dir);

    // B10: a running Codex session's numbers, read from its log there.
    let key = |id: &str| {
        (
            vults_core::SessionKey {
                agent: vults_protocol::AgentKind::Codex,
                session_id: id.to_string(),
                machine: machine.clone(),
            },
            Instant::now(),
            Instant::now(),
        )
    };
    let asked = ops::MetricsOf {
        sessions: vec![
            ops::MetricsSession {
                agent: "codex".into(),
                id: CODEX_SESSION.into(),
            },
            ops::MetricsSession {
                agent: "codex".into(),
                id: "019a8f3e-0000-0000-0000-000000000000".into(),
            },
        ],
    };
    let at = Instant::now();
    let read = usage::metrics(&requests, &asked).await.unwrap();
    println!(
        "metrics.read ({:?}): {}",
        at.elapsed(),
        serde_json::json!(read.reports)
    );
    let report: vults_agents::metrics::Snapshot = serde_json::from_value(read.reports[0].clone()).unwrap();
    assert_eq!(report.context_tokens, Some(2100));
    assert!((report.context_percent.unwrap() - 1.05).abs() < 1e-9);
    assert_eq!(report.info.model.as_deref(), Some("gpt-6.2"));
    assert!(
        read.reports[1].is_null(),
        "a session with no log: unknown, not zero"
    );
    assert_eq!(read.prices, None, "no catalog yet");
    let catalog = vults_agents::prices::Catalog {
        checked_at: 1_790_000_000,
        ..Default::default()
    };
    usage::prices(&requests, &catalog).await.unwrap();
    let again = usage::metrics(&requests, &asked).await.unwrap();
    assert_eq!(again.prices, Some(1_790_000_000));
    let _ = key;

    // F5: the plan of the account signed in there, asked of the distro's own Claude Code
    // through the launcher the chat uses (here the stand-in script, found on the login PATH).
    let launcher = {
        let processes: Processes = processes.clone();
        Arc::new(DistroLauncher::with(machine.clone(), move || {
            Ok(processes.clone())
        }))
    };
    let dir = Path::new(&home);
    let at = Instant::now();
    let version = vults_chat::claude_resets::version(&*launcher, dir).await.unwrap();
    println!("claude --version in the distro ({:?}): {version}", at.elapsed());
    assert_eq!(version, "9.9.9");
    let at = Instant::now();
    let windows = vults_chat::claude_usage_on(&*launcher, dir).await.unwrap();
    println!("the plan's windows ({:?}): {windows:?}", at.elapsed());
    let figures: Vec<_> = windows.iter().map(|w| (w.minutes, w.used_percent)).collect();
    assert_eq!(figures, [(300, 37), (10080, 12)]);
    let plan = vults_chat::claude_plan_on(&*launcher, dir).await;
    println!("the plan's name: {plan:?}");
    assert!(plan.is_some());

    // F6, up to the request: the version above, then the sign-in read there for the call.
    let at = Instant::now();
    let count = usage::sign_in(&requests, false).await.unwrap();
    println!("account.claude ({:?}): {count:?}", at.elapsed());
    assert_eq!(count.token.as_deref(), Some(FAKE_SIGN_IN));
    assert_eq!(
        count.organization, None,
        "reading the count never opens the account file"
    );
    assert!(!format!("{count:?}").contains(FAKE_SIGN_IN));
    let spend = usage::sign_in(&requests, true).await.unwrap();
    assert_eq!(spend.organization.as_deref(), Some("org-of-the-test-distro"));
    // Here the app would ask its gate under `claude-resets-read@wsl:archlinux` and send the one
    // request to Anthropic. This test stops: nothing leaves this computer.
    // Ids of another shape send nothing; a file that cannot be read says only that.
    assert_eq!(
        vults_chat::claude_resets::redeem(&version, spend, "Bad Grant", "r-1").await,
        vults_agents::resets::ResetOutcome::NoCredit
    );
    sh(
        format!("cat > {home}/.claude/.credentials.json"),
        Some(b"not json".to_vec()),
    )
    .await;
    assert_eq!(
        usage::sign_in(&requests, false).await,
        Err("Could not read Claude Code's sign-in.")
    );
    sh(format!("rm {home}/.claude/.credentials.json"), None).await;
    assert_eq!(
        usage::sign_in(&requests, true).await.unwrap(),
        vults_agents::resets::SignIn::default(),
        "signed out"
    );

    // The end: the stream closes, the bridge leaves, and its log never held the sign-in.
    drop(requests);
    drop(processes);
    drop(launcher);
    serving.abort();
    let _ = serving.await;
    let gone = Instant::now();
    let _ = tokio::time::timeout(Duration::from_secs(10), child.wait()).await;
    println!("wsl.exe ended after {:?}", gone.elapsed());
    let said = tokio::time::timeout(Duration::from_secs(5), log)
        .await
        .unwrap()
        .unwrap();
    println!("the bridge's log:\n{said}");
    assert!(
        !said.contains(FAKE_SIGN_IN) && !said.contains("org-of-the-test-distro") && !said.contains(SAID),
        "the bridge's log holds no sign-in and nothing that was said"
    );
    let left = sh(
        // The bracket keeps this command from finding itself.
        format!(
            "pgrep -f [v]ults-wsl10-{}/bin > /dev/null && echo running || echo none",
            std::process::id()
        ),
        None,
    )
    .await;
    assert_eq!(left.trim(), "none");
    sh(format!("rm -rf {root}"), None).await;
}
