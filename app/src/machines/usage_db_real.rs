//! The usage and live metrics in the agents' SQLite databases of a real distro, read there by
//! the real bridge through the app's own code (docs/dev/wsl.md, F4 and B10; bridge protocol 8).
//! Ignored: it needs the WSL2 distro `archlinux` and a debug bridge built for it.
//!
//! **Nothing of the owner's is read or written, and no request leaves this computer.** The
//! bridge under test is copied to `/tmp/vults-db-<pid>/bin` and started from there with a home
//! and a socket folder of its own under the same folder. OpenCode's database, an Antigravity
//! conversation and Hermes's state are made up here, on this computer, and copied into that
//! home; each holds a sentence "said" that must never come back. All of it is removed at the end.
//!
//! ```text
//! $env:VULTS_WSL_DB_BRIDGE = "<folder>\vults-wsl"   # a debug x86_64 musl build
//! cargo test -p vults-app --lib machines::usage_db_real -- --ignored --nocapture
//! ```

#![allow(clippy::unwrap_used)]

use std::process::Stdio;
use std::time::{Duration, Instant};

use rusqlite::Connection;
use tokio::io::AsyncReadExt;
use tokio::sync::mpsc;
use vults_core::MachineId;
use vults_ipc::bridge::connect;
use vults_protocol::bridge::{self, Agreement, ops};

use super::COLD_HELLO;
use super::agents::Unreachable;
use super::bridge::START_FLAGS;
use super::install::{Distro as _, Wsl};
use super::usage;

const SOON: Duration = Duration::from_secs(30);
const SAID: &str = "words the user said to the agent";

fn now_ms() -> i64 {
    crate::traces::now_ms()
}

/// Protobuf: a varint field and a length-delimited one.
fn varint(mut n: u64, out: &mut Vec<u8>) {
    while n >= 0x80 {
        out.push((n as u8) | 0x80);
        n >>= 7;
    }
    out.push(n as u8);
}
fn int(field: u64, n: u64) -> Vec<u8> {
    let mut out = Vec::new();
    varint(field << 3, &mut out);
    varint(n, &mut out);
    out
}
fn bytes(field: u64, b: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    varint((field << 3) | 2, &mut out);
    varint(b.len() as u64, &mut out);
    out.extend_from_slice(b);
    out
}

/// A made-up database, built here by `make` and returned as its bytes.
fn database(name: &str, make: impl FnOnce(&Connection)) -> Vec<u8> {
    let dir = std::env::temp_dir().join(format!("vults-db-real-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join(name);
    let _ = std::fs::remove_file(&path);
    let db = Connection::open(&path).unwrap();
    make(&db);
    drop(db);
    let read = std::fs::read(&path).unwrap();
    std::fs::remove_file(&path).unwrap();
    read
}

/// OpenCode's database: its replies for the scan (`session_message`) and a session's for the
/// live metrics (`session`, `message`); `replies` completed replies, one a millisecond apart.
fn opencode(replies: i64) -> Vec<u8> {
    let at = now_ms();
    database("opencode.db", |db| {
        db.execute_batch(
            "CREATE TABLE session_message (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, type TEXT NOT NULL,
             seq INTEGER NOT NULL, time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL, data TEXT NOT NULL);
             CREATE TABLE session (id TEXT, cost REAL);
             CREATE TABLE message (id TEXT, session_id TEXT, time_created INTEGER, data TEXT);
             INSERT INTO session VALUES ('o1', 0.125);",
        )
        .unwrap();
        for n in 0..replies {
            let done = at + n;
            let reply = serde_json::json!({"time":{"created":done - 500,"completed":done},"text":SAID,
                "model":{"id":"big-pickle","providerID":"opencode"},"cost":0.5,
                "tokens":{"input":205,"output":22,"reasoning":7,"cache":{"read":11264,"write":3}}});
            db.execute(
                "INSERT INTO session_message VALUES (?1, 'o1', 'assistant', ?2, ?3, ?3, ?4)",
                rusqlite::params![format!("m{n}"), n, done, reply.to_string()],
            )
            .unwrap();
        }
        let message = serde_json::json!({"role":"assistant","text":SAID,"modelID":"big-pickle","providerID":"opencode",
            "time":{"created":at - 500,"completed":at},
            "tokens":{"input":166,"output":6,"reasoning":3,"cache":{"read":11776,"write":0}}});
        db.execute(
            "INSERT INTO message VALUES ('m0', 'o1', 1, ?1)",
            [message.to_string()],
        )
        .unwrap();
    })
}

/// An Antigravity conversation with two generations (input 100, output 20 each) and the step
/// that dates them.
fn conversation() -> Vec<u8> {
    database("c.db", |db| {
        db.execute_batch(
            "CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB, size INTEGER NOT NULL DEFAULT 0);
             CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER NOT NULL DEFAULT 0, metadata BLOB);",
        )
        .unwrap();
        let seconds = (now_ms() / 1000) as u64;
        db.execute(
            "INSERT INTO steps (idx, metadata) VALUES (4, ?1)",
            [bytes(1, &int(1, seconds))],
        )
        .unwrap();
        for (idx, request) in ["r1", "r2"].iter().enumerate() {
            let mut usage = int(2, 100);
            usage.extend(int(3, 20));
            let pair = |k: &str, v: &str| {
                let mut p = bytes(1, k.as_bytes());
                p.extend(bytes(2, v.as_bytes()));
                bytes(20, &p)
            };
            let mut g = bytes(2, SAID.as_bytes());
            g.extend(bytes(4, &usage));
            g.extend(bytes(19, b"gemini-4-neon"));
            g.extend(pair("request_id", request));
            g.extend(pair("last_step_index", "4"));
            db.execute(
                "INSERT INTO gen_metadata (idx, data) VALUES (?1, ?2)",
                rusqlite::params![idx as i64, bytes(1, &g)],
            )
            .unwrap();
        }
    })
}

/// Hermes's state: one session with its cost and tokens.
fn hermes() -> Vec<u8> {
    database("state.db", |db| {
        db.execute_batch(
            "CREATE TABLE sessions (id TEXT, actual_cost_usd REAL, estimated_cost_usd REAL, cost_status TEXT,
             model TEXT, billing_provider TEXT, input_tokens INTEGER, output_tokens INTEGER,
             cache_read_tokens INTEGER, cache_write_tokens INTEGER, ended_at REAL, title TEXT);",
        )
        .unwrap();
        db.execute(
            "INSERT INTO sessions VALUES ('h1', 0.25, 0.2, 'actual', 'hermes-model', 'openrouter', 1000, 50, 200, 10, NULL, ?1)",
            [SAID],
        )
        .unwrap();
    })
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore = "needs the WSL2 distro archlinux on this computer, and VULTS_WSL_DB_BRIDGE"]
async fn a_real_distro_gives_the_numbers_of_its_agents_databases_and_nothing_said() {
    let built =
        std::env::var_os("VULTS_WSL_DB_BRIDGE").expect("VULTS_WSL_DB_BRIDGE names the built vults-wsl");
    let bridge_bytes = std::fs::read(&built).expect("the built bridge");
    // Only a debug bridge listens in the folder it is given: a release one would go for the
    // sockets the owner's real hooks look for.
    let marker = b"VULTS_WSL_TEST_RUNTIME_DIR";
    assert!(
        bridge_bytes.windows(marker.len()).any(|w| w == marker),
        "VULTS_WSL_DB_BRIDGE must be a debug build: a release bridge takes the real sockets"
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

    let root = format!("/tmp/vults-db-{}", std::process::id());
    let home = format!("{root}/home");
    let data = format!("{home}/.local/share/opencode");
    let conversations = format!("{home}/.gemini/antigravity-cli/conversations");
    let opencode_db = format!("{data}/opencode.db");
    let conversation_db = format!("{conversations}/c.db");
    let hermes_db = format!("{home}/.hermes/state.db");
    sh(
        format!(
            "umask 077; rm -rf {root}; mkdir -p {root}/bin {root}/run {data} {conversations} {home}/.hermes"
        ),
        None,
    )
    .await;
    sh(
        format!("cat > {root}/bin/vults-wsl; chmod 755 {root}/bin/vults-wsl"),
        Some(bridge_bytes),
    )
    .await;
    sh(format!("cat > {opencode_db}"), Some(opencode(1))).await;
    sh(format!("cat > {conversation_db}"), Some(conversation())).await;
    sh(format!("cat > {hermes_db}"), Some(hermes())).await;
    // A database that is no agent's, beside a conversation only by a link.
    sh(format!("cat > {root}/outside.db"), Some(conversation())).await;
    sh(format!("ln -s {root}/outside.db {conversations}/link.db"), None).await;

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
    let connected = connect(from, to, COLD_HELLO).await.unwrap();
    let hello = connected.hello().clone();
    println!(
        "hello after {:?}: bridge protocol {} home {}",
        started.elapsed(),
        hello.bridge,
        hello.home
    );
    assert_eq!(hello.bridge, bridge::VERSION);
    assert!(
        !hello.sockets.is_empty() && hello.sockets.iter().all(|s| s.starts_with(&root)),
        "the bridge under test listens in its own folder and nowhere else"
    );
    assert!(matches!(connected.agreement(), Agreement::Full { .. }));
    let requests = connected.requests();
    let (incoming, _heard) = mpsc::channel(8);
    let serving = tokio::spawn(connected.serve(machine.clone(), incoming));

    // F4: the databases, listed with when each changed; none is opened yet. The bridge reads
    // the home it was given: checked before a database is read.
    let at = Instant::now();
    let dbs = usage::dbs(&requests, None).await.unwrap();
    println!("usage.dbs ({:?}): {:?}", at.elapsed(), dbs.dbs);
    assert!(
        dbs.dbs.iter().all(|d| d.path.starts_with(&root)),
        "the bridge under test must read its throwaway home only"
    );
    let listed: Vec<_> = dbs.dbs.iter().map(|d| (d.kind, d.path.as_str())).collect();
    assert_eq!(
        listed,
        [
            (ops::DbKind::Antigravity, conversation_db.as_str()),
            (ops::DbKind::Opencode, opencode_db.as_str()),
        ],
        "the link out of the folder is no conversation"
    );

    // What crosses for a database is numbers and a model's name: never what was said.
    for (kind, path) in [("opencode", &opencode_db), ("antigravity", &conversation_db)] {
        let at = Instant::now();
        let raw = requests
            .call(
                ops::USAGE_DB,
                serde_json::json!({ "kind": kind, "path": path, "since": 0 }),
                SOON,
            )
            .await
            .unwrap();
        println!("usage.db {kind} ({:?}): {raw}", at.elapsed());
        let sent = raw.to_string();
        assert!(!sent.contains(SAID), "the answer holds usage only: {sent}");
    }
    // A file that is no agent's database, or one under the other agent's name, is refused.
    for (kind, path) in [
        (ops::DbKind::Opencode, hermes_db.clone()),
        (ops::DbKind::Opencode, conversation_db.clone()),
        (ops::DbKind::Antigravity, format!("{conversations}/link.db")),
        (ops::DbKind::Antigravity, format!("{root}/outside.db")),
        (ops::DbKind::Antigravity, "/etc/passwd".to_string()),
        (
            ops::DbKind::Antigravity,
            format!("{conversations}/../../../../outside.db"),
        ),
    ] {
        let at = ops::UsageDbAt {
            kind,
            path: path.clone(),
            since: 0,
            skip: 0,
        };
        assert_eq!(
            usage::db(&requests, &at).await,
            Err(Unreachable::Failed),
            "{path}"
        );
    }

    // The app's own pass, into a store of this test: counted once, under the distro.
    let store_dir = std::env::temp_dir().join(format!("vults-db-real-store-{}", std::process::id()));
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
            let started = Instant::now();
            let files = crate::usage_scan::scan_distro_dbs(
                &mut store,
                &machine,
                &bridge,
                0,
                Instant::now() + Duration::from_secs(60),
            )
            .unwrap();
            let mut hours: Vec<_> = store
                .usage_hours(0, i64::MAX)
                .unwrap()
                .into_iter()
                .map(|h| {
                    (
                        h.machine.to_string(),
                        h.provider,
                        h.model,
                        h.input,
                        h.output,
                        h.replies,
                    )
                })
                .collect();
            hours.sort();
            (files, hours, started.elapsed())
        })
    };
    let expected = |opencode_replies: u64| {
        let antigravity = (
            "wsl:archlinux".to_string(),
            "antigravity".to_string(),
            "gemini-4-neon".to_string(),
            200,
            40,
            2,
        );
        let opencode = (
            "wsl:archlinux".to_string(),
            "opencode".to_string(),
            "opencode/big-pickle".to_string(),
            205 * opencode_replies,
            29 * opencode_replies,
            opencode_replies,
        );
        vec![antigravity, opencode]
    };
    let (files, hours, took) = pass(requests.clone()).await.unwrap();
    println!("first pass ({took:?}): {files} databases, {hours:?}");
    assert_eq!((files, hours), (2, expected(1)));
    let (files, hours, took) = pass(requests.clone()).await.unwrap();
    println!("second pass ({took:?}): {files} databases");
    assert_eq!((files, hours), (0, expected(1)), "nothing is counted twice");
    // OpenCode goes on: only the new reply is added.
    sh(format!("cat > {opencode_db}"), Some(opencode(2))).await;
    let (files, hours, took) = pass(requests.clone()).await.unwrap();
    println!("third pass ({took:?}): {files} databases, {hours:?}");
    assert_eq!((files, hours), (1, expected(2)));
    let _ = std::fs::remove_dir_all(&store_dir);

    // B10: a running OpenCode session's and a Hermes session's numbers, from their databases.
    let asked = ops::MetricsOf {
        sessions: vec![
            ops::MetricsSession {
                agent: "opencode".into(),
                id: "o1".into(),
            },
            ops::MetricsSession {
                agent: "other".into(),
                id: "hermes/h1".into(),
            },
            ops::MetricsSession {
                agent: "opencode".into(),
                id: "no-such-session".into(),
            },
        ],
    };
    let at = Instant::now();
    let read = usage::metrics(&requests, &asked).await.unwrap();
    let sent = serde_json::json!(read.reports).to_string();
    println!("metrics.read ({:?}): {sent}", at.elapsed());
    assert!(!sent.contains(SAID), "numbers only: {sent}");
    let report = |n: usize| -> vults_agents::metrics::Snapshot {
        serde_json::from_value(read.reports[n].clone()).unwrap()
    };
    let opencode = report(0);
    assert_eq!(opencode.cost_usd, Some(0.125));
    assert_eq!(opencode.context_tokens, Some(166 + 6 + 3 + 11776));
    assert_eq!(opencode.info.model.as_deref(), Some("big-pickle"));
    let hermes = report(1);
    assert_eq!(hermes.cost_usd, Some(0.25));
    assert_eq!(hermes.info.model.as_deref(), Some("hermes-model"));
    assert_eq!(hermes.info.output_tokens, Some(50));
    assert!(
        read.reports[2].is_null() || report(2).cost_usd.is_none(),
        "a session it does not hold: no cost"
    );

    // The end: the stream closes, the bridge leaves, and its log never held what was said.
    drop(requests);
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
        !said.contains(SAID),
        "the bridge's log holds nothing that was said"
    );
    let left = sh(
        // The bracket keeps this command from finding itself.
        format!(
            "pgrep -f [v]ults-db-{}/bin > /dev/null && echo running || echo none",
            std::process::id()
        ),
        None,
    )
    .await;
    assert_eq!(left.trim(), "none");
    sh(format!("rm -rf {root}"), None).await;
    let _ =
        std::fs::remove_dir_all(std::env::temp_dir().join(format!("vults-db-real-{}", std::process::id())));
}
