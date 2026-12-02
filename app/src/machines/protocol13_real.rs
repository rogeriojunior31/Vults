//! Protocol 13 in a real distro, through the real bridge (docs/dev/wsl.md, *What protocol 13
//! built*): a clean Codex whose home is made in the distro and whose sign-in, read from a made-up
//! `auth.json` on this computer, is handed to it in memory; and a specialist's Codex there,
//! reaching its tools through the relay with a card for its one write. Ignored: it needs the
//! WSL2 distro `archlinux` and a debug bridge built for it.
//!
//! **Nothing of the owner's is read or written, and no real CLI is run.** The bridge under test
//! is copied to `/tmp/vults-k-<pid>/bin` and started from there with a home, a socket folder and
//! a folder for the app's own files under the same place. The `codex` it finds is a `python3`
//! stand-in in that home that speaks just enough of the app-server's JSON-RPC, and the sign-in is
//! a made-up one in a throwaway folder of this computer (`CODEX_HOME` points there for this test
//! process). Everything is removed at the end.
//!
//! ```text
//! $env:VULTS_P13_BRIDGE = "<folder>\vults-wsl"   # the debug x86_64 musl build
//! cargo test -p vults-app --lib machines::protocol13_real -- --ignored --nocapture
//! ```

#![allow(clippy::unwrap_used)]

use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use tokio::io::AsyncReadExt;
use vults_chat::{Answer, Approver, Chat, Delta, Provider};
use vults_core::MachineId;
use vults_ipc::bridge::connect;
use vults_protocol::bridge::Agreement;

use super::COLD_HELLO;
use super::bridge::START_FLAGS;
use super::chat::DistroLauncher;
use super::install::{Distro as _, Wsl};

const SOON: Duration = Duration::from_secs(30);

/// A stand-in for Codex's app server. It proves what it was started with and what it was told
/// on its input, in `@ROOT@/proof.jsonl`: variable names, the homes, and the SHA-256 of the
/// access token it was handed (never the token). With a specialist's server among its
/// overrides, it runs that server and lists and calls its tools before ending its turn.
const CODEX: &str = r#"#!/usr/bin/env python3
import hashlib, json, os, subprocess, sys
PROOF = "@ROOT@/proof.jsonl"
def prove(entry):
    with open(PROOF, "a") as f:
        f.write(json.dumps(entry) + "\n")
args = sys.argv[1:]
over = {}
i = 0
while i < len(args):
    if args[i] == "-c" and i + 1 < len(args):
        key, _, value = args[i + 1].partition("=")
        over[key] = value
        i += 2
    else:
        i += 1
def config():
    servers = {}
    for key, value in over.items():
        parts = key.split(".")
        if len(parts) == 3 and parts[0] == "mcp_servers":
            servers.setdefault(parts[1], {})[parts[2]] = json.loads(value)
    c = {"mcp_servers": servers}
    if "project_doc_max_bytes" in over:
        c["project_doc_max_bytes"] = int(over["project_doc_max_bytes"])
    if "cli_auth_credentials_store" in over:
        c["cli_auth_credentials_store"] = json.loads(over["cli_auth_credentials_store"])
    return {"config": c}
def started_with():
    # What it was started with: Python itself may add a locale variable to os.environ.
    with open("/proc/self/environ", "rb") as f:
        return sorted(v.split(b"=", 1)[0].decode() for v in f.read().split(b"\0") if v)
prove({"env": started_with(), "home": os.environ.get("HOME"), "codex_home": os.environ.get("CODEX_HOME"), "strict": "--strict-config" in args, "cwd": os.getcwd()})
def say(message):
    sys.stdout.write(json.dumps(message) + "\n")
    sys.stdout.flush()
def tools(server):
    relay = subprocess.Popen([server["command"]] + server["args"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    out = []
    for m in [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
        {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "github_issue_close", "arguments": {"number": 7}}},
    ]:
        relay.stdin.write((json.dumps(m) + "\n").encode())
        relay.stdin.flush()
        out.append(json.loads(relay.stdout.readline()))
    relay.stdin.close()
    relay.wait()
    return out
for line in sys.stdin:
    m = json.loads(line)
    method, mid = m.get("method"), m.get("id")
    if method == "initialize":
        say({"id": mid, "result": {}})
    elif method == "config/read":
        say({"id": mid, "result": config()})
    elif method == "account/login/start":
        p = m.get("params", {})
        prove({"login": hashlib.sha256(p.get("accessToken", "").encode()).hexdigest(), "keys": sorted(p.keys())})
        say({"id": mid, "result": {}})
    elif method == "thread/start":
        say({"id": mid, "result": {"thread": {"id": "t-1"}}})
    elif method == "turn/start":
        server = config()["config"]["mcp_servers"].get("vults-specialist")
        if server:
            prove({"tools": tools(server)})
        say({"id": mid, "result": {"turn": {"id": "u-1"}}})
        say({"method": "item/agentMessage/delta", "params": {"threadId": "t-1", "turnId": "u-1", "itemId": "i", "delta": "ok"}})
        say({"method": "turn/completed", "params": {"threadId": "t-1", "turn": {"id": "u-1", "items": [], "status": "completed", "error": None}}})
    elif mid is not None:
        say({"id": mid, "result": {}})
"#;

/// The user, saying yes to every card and counting them.
struct Yes(AtomicUsize);

impl Approver for Yes {
    fn wait(&self, _: &str, _: &str, _: &str) -> tokio::sync::oneshot::Receiver<Answer> {
        self.0.fetch_add(1, Ordering::SeqCst);
        let (tx, rx) = tokio::sync::oneshot::channel();
        let _ = tx.send(Answer::Allow);
        rx
    }
}

/// A specialist's write, run only after its card.
#[derive(Debug)]
struct Close(Arc<AtomicUsize>);

impl vults_chat::tools::Tool for Close {
    fn name(&self) -> &str {
        "github_issue_close"
    }
    fn description(&self) -> &str {
        "Close one issue after human approval."
    }
    fn schema(&self) -> Value {
        json!({"type": "object"})
    }
    fn call<'a>(&'a self, _: &'a Value) -> vults_agents::driver::BoxFuture<'a, Result<String, String>> {
        Box::pin(async { Err("Approval required.".into()) })
    }
    fn approval<'a>(
        &'a self,
        _: &'a Value,
    ) -> Option<vults_agents::driver::BoxFuture<'a, Result<vults_chat::tools::ToolApproval, String>>> {
        Some(Box::pin(async {
            Ok(vults_chat::tools::ToolApproval {
                target: "org/repo #7".into(),
                description: "Close the issue".into(),
                full: "Close issue 7".into(),
                context: json!({"exact": 7}),
            })
        }))
    }
    fn call_approved<'a>(
        &'a self,
        _: &'a Value,
        _: &'a Value,
    ) -> vults_agents::driver::BoxFuture<'a, Result<String, String>> {
        Box::pin(async move {
            self.0.fetch_add(1, Ordering::SeqCst);
            Ok("Closed".into())
        })
    }
}

/// The turn's deltas until its end: the text it said and how it ended.
async fn turn(chat: &mut Chat, approver: Arc<dyn Approver>) -> (String, Delta) {
    let (out, mut deltas) = tokio::sync::mpsc::channel(256);
    let (_stop, stopped) = tokio::sync::oneshot::channel();
    let input = vults_chat::Turn {
        text: "say ok".into(),
        ..vults_chat::Turn::default()
    };
    tokio::time::timeout(SOON * 2, chat.send(input, out, approver, stopped))
        .await
        .expect("the turn ends in time");
    let (mut text, mut last) = (String::new(), None);
    while let Ok(delta) = deltas.try_recv() {
        if let Delta::Text { text: t } = &delta {
            text.push_str(t);
        }
        last = Some(delta);
    }
    (text, last.unwrap())
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore = "needs the WSL2 distro archlinux on this computer, and VULTS_P13_BRIDGE"]
async fn a_real_distro_runs_a_clean_codex_and_a_specialist_with_a_sign_in_in_memory_only() {
    use sha2::Digest as _;
    let built = std::env::var_os("VULTS_P13_BRIDGE").expect("VULTS_P13_BRIDGE names the built vults-wsl");
    let bridge_bytes = std::fs::read(&built).expect("the built bridge");
    for marker in [&b"VULTS_WSL_TEST_RUNTIME_DIR"[..], b"VULTS_WSL_TEST_OWN_DIR"] {
        assert!(
            bridge_bytes.windows(marker.len()).any(|w| w == marker),
            "VULTS_P13_BRIDGE must be a debug build: a release bridge takes the real sockets and home"
        );
    }
    // This computer's Codex sign-in, made up, in a throwaway folder: what `credentials` reads.
    assert!(
        !vults_agents::shell_env()
            .iter()
            .any(|(k, _)| k == "CODEX_HOME" || k == "HOME"),
        "no shell environment of the app in a test"
    );
    let here = std::env::temp_dir().join(format!("vults-p13-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&here);
    let codex_dir = here.join("codex-login");
    std::fs::create_dir_all(&codex_dir).unwrap();
    let claims = json!({"https://api.openai.com/auth": {"chatgpt_user_id": "user-made-up"}});
    // A JWT's payload: base64 of the URL alphabet, no padding.
    let payload: String = vults_protocol::bridge::base64::to_text(claims.to_string().as_bytes())
        .trim_end_matches('=')
        .chars()
        .map(|c| match c {
            '+' => '-',
            '/' => '_',
            c => c,
        })
        .collect();
    let token = format!("e30.{payload}.made-up-signature");
    let refresh = "made-up-refresh-never-sent";
    std::fs::write(
        codex_dir.join("auth.json"),
        json!({"OPENAI_API_KEY": "made-up-key-never-sent", "tokens": {"access_token": token, "refresh_token": refresh, "account_id": "account-made-up"}})
            .to_string(),
    )
    .unwrap();
    // SAFETY: set before any thread of this test reads the environment; this ignored test runs
    // alone, by its name.
    unsafe { std::env::set_var("CODEX_HOME", &codex_dir) };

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
    let root = format!("/tmp/vults-k-{}", std::process::id());
    let home = format!("{root}/home");
    let repo = format!("{root}/repos/kestrel");
    sh(
        format!(
            "umask 077; rm -rf {root}; mkdir -p {root}/bin {home}/.local/bin {repo} {root}/run {root}/own"
        ),
        None,
    )
    .await;
    for (path, bytes) in [
        (format!("{root}/bin/vults-wsl"), bridge_bytes.clone()),
        (
            format!("{home}/.local/bin/codex"),
            CODEX.replace("@ROOT@", &root).into_bytes(),
        ),
    ] {
        sh(format!("cat > {path}; chmod 755 {path}"), Some(bytes)).await;
    }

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
            // What a clean start must not take with it.
            "OPENAI_API_KEY=made-up-bridge-variable",
            &format!("{root}/bin/vults-wsl"),
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .creation_flags(START_FLAGS)
        .spawn()
        .unwrap();
    // The bridge's own log, kept whole to look for the sign-in in it.
    let mut log_pipe = child.stderr.take().unwrap();
    let log = tokio::spawn(async move {
        let mut all = Vec::new();
        let _ = log_pipe.read_to_end(&mut all).await;
        all
    });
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
    assert_eq!(hello.bridge, 13);
    assert!(matches!(bridge.agreement(), Agreement::Full { .. }));
    assert!(hello.sockets.iter().all(|s| s.starts_with(&root)));
    let (requests, processes) = (bridge.requests(), bridge.processes());
    let words = super::relay::Words::default();
    tokio::spawn(super::relay::serve(
        machine.clone(),
        words.clone(),
        bridge.relayed().unwrap(),
    ));
    let (incoming, _heard) = tokio::sync::mpsc::channel(8);
    let serving = tokio::spawn(bridge.serve(machine.clone(), incoming));
    let launcher: Arc<DistroLauncher> = {
        let processes = processes.clone();
        Arc::new(
            DistroLauncher::with(machine.clone(), move || Ok(processes.clone()))
                .asking(requests.clone(), words.clone()),
        )
    };
    let expected = format!("{:x}", sha2::Sha256::digest(token.as_bytes()));
    let proof = || {
        let sh = sh.clone();
        let root = root.clone();
        async move {
            sh(
                format!("cat {root}/proof.jsonl 2>/dev/null; rm -f {root}/proof.jsonl"),
                None,
            )
            .await
            .lines()
            .map(|l| serde_json::from_str::<Value>(l).unwrap())
            .collect::<Vec<_>>()
        }
    };

    // --- E3: a clean Codex in the distro's folder, its home made there.
    let mut chat = Chat::new(Provider::Codex, here.clone());
    assert!(chat.set_settings(vults_chat::Settings::Isolated));
    assert!(chat.set_state_dir(Some(here.join("data").join("chat").join("codex"))));
    assert!(chat.set_machine(Some((launcher.clone(), PathBuf::from(&repo)))));
    let yes = Arc::new(Yes(AtomicUsize::new(0)));
    let t = Instant::now();
    let (text, end) = turn(&mut chat, yes.clone()).await;
    println!(
        "a clean Codex's turn in the distro ({:?}): {text:?}, {end:?}",
        t.elapsed()
    );
    assert_eq!((text.as_str(), &end), ("ok", &Delta::Done));
    let seen = proof().await;
    println!("what the stand-in proved: {seen:?}");
    let start = &seen[0];
    let codex_root = start["codex_home"].as_str().unwrap().to_string();
    assert!(
        codex_root.starts_with(&format!("{root}/own/codex/s")) && codex_root.contains("/accounts/"),
        "{codex_root}"
    );
    assert_eq!(start["home"], format!("{codex_root}/home"));
    assert_eq!(start["cwd"], repo);
    assert_eq!(start["strict"], true);
    assert_eq!(
        start["env"],
        json!(["CODEX_HOME", "HOME", "PATH", "XDG_CONFIG_HOME", "XDG_DATA_HOME"]),
        "nothing of the bridge's or the login shell's but the PATH"
    );
    assert_eq!(
        seen[1]["login"], expected,
        "the access token arrived on its input"
    );
    assert_eq!(
        seen[1]["keys"],
        json!(["accessToken", "chatgptAccountId", "type"])
    );
    assert_eq!(seen.len(), 2, "one login, once");
    let files = sh(
        format!("cd {codex_root} && find . | sort; stat -c %a:%n . home threads {root}/own/codex"),
        None,
    )
    .await;
    println!("the clean home in the distro: {}", files.replace('\n', " | "));
    assert!(files.contains("./threads/t-1"), "{files}");
    assert!(!files.contains("auth.json"), "{files}");
    for line in [
        "700:.".to_string(),
        "700:home".to_string(),
        "700:threads".to_string(),
        format!("700:{root}/own/codex"),
    ] {
        assert!(files.lines().any(|l| l == line), "{line}: {files}");
    }
    assert!(
        !here.join("data").exists(),
        "nothing made on this computer for it"
    );

    // --- E13: a specialist's Codex in the distro's folder, its tool reached through the relay.
    let closed = Arc::new(AtomicUsize::new(0));
    let spec = vults_agents::driver::Spec {
        state_dir: Some(
            here.join("data")
                .join("specialists")
                .join("reviewer")
                .join("codex"),
        ),
        ..vults_agents::driver::Spec::in_dir(here.clone())
    };
    let mut specialist =
        Chat::specialist_for(Provider::Codex, spec, None, None, None, "Review only.".into()).unwrap();
    assert!(specialist.set_tools(vec![Arc::new(Close(closed.clone()))]));
    assert!(specialist.set_machine(Some((launcher.clone(), PathBuf::from(&repo)))));
    let yes = Arc::new(Yes(AtomicUsize::new(0)));
    let t = Instant::now();
    let (text, end) = turn(&mut specialist, yes.clone()).await;
    println!(
        "a specialist's turn in the distro ({:?}): {text:?}, {end:?}",
        t.elapsed()
    );
    assert_eq!((text.as_str(), &end), ("ok", &Delta::Done));
    let seen = proof().await;
    let start = &seen[0];
    let specialist_root = start["codex_home"].as_str().unwrap();
    assert_ne!(specialist_root, codex_root, "a home of its own");
    assert_eq!(seen[1]["login"], expected);
    let tools = seen[2]["tools"].as_array().unwrap();
    println!("the specialist's server through the relay: {tools:?}");
    assert_eq!(tools[0]["result"]["serverInfo"]["name"], "vults-specialist");
    assert_eq!(tools[1]["result"]["tools"][0]["name"], "github_issue_close");
    assert_eq!(tools[2]["result"]["content"][0]["text"], "Closed");
    assert_eq!(yes.0.load(Ordering::SeqCst), 1, "its write asked first (rule 2)");
    assert_eq!(closed.load(Ordering::SeqCst), 1);
    // Its word and its config's folder went with the turn.
    let left = sh(format!("ls {root}/own/chat 2>/dev/null | wc -l"), None).await;
    let waited = Instant::now();
    let mut left = left.trim().to_string();
    while left != "0" && waited.elapsed() < Duration::from_secs(5) {
        tokio::time::sleep(Duration::from_millis(100)).await;
        left = sh(format!("ls {root}/own/chat 2>/dev/null | wc -l"), None)
            .await
            .trim()
            .to_string();
    }
    assert_eq!(left, "0", "the turn's MCP config is gone");

    // --- The sign-in: nowhere in the distro's files and nowhere in the bridge's log.
    drop(chat);
    drop(specialist);
    let secrets = format!("{token}\n{refresh}\nmade-up-key-never-sent\n");
    let found = sh(
        format!("grep -rlF -f /dev/stdin {root} 2>/dev/null | wc -l"),
        Some(secrets.into_bytes()),
    )
    .await;
    println!("files in the distro holding the sign-in: {}", found.trim());
    assert_eq!(found.trim(), "0");
    serving.abort();
    let _ = serving.await;
    let status = tokio::time::timeout(SOON, child.wait())
        .await
        .expect("wsl.exe exits")
        .unwrap();
    let log = String::from_utf8_lossy(&log.await.unwrap()).into_owned();
    println!("the bridge's log: {} lines", log.lines().count());
    for secret in [
        token.as_str(),
        refresh,
        "made-up-key-never-sent",
        "account-made-up",
    ] {
        assert!(!log.contains(secret), "the bridge's log holds no sign-in");
    }
    let left = sh(
        format!("pgrep -u $(id -u) -f {root}/bin/vults-ws[l] | wc -l; pgrep -u $(id -u) -f {home}/.local/bin/code[x] | wc -l"),
        None,
    )
    .await;
    let left: Vec<&str> = left.split_whitespace().collect();
    println!("the app gone: wsl.exe ended ({status}); left running: {left:?}");
    assert_eq!(left, ["0", "0"]);
    sh(format!("rm -rf {root}"), None).await;
    let still = sh(format!("ls -d {root} 2>/dev/null | wc -l"), None).await;
    assert_eq!(still.trim(), "0", "the test's folder is removed");
    // SAFETY: as above.
    unsafe { std::env::remove_var("CODEX_HOME") };
    std::fs::remove_dir_all(&here).unwrap();
}
