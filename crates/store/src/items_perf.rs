//! The deep memory's answer at a session's start and at a prompt on a 50,000-item store (MEM-43):
//! what the app does for each hook that asks, the store's open included. Ignored by default; run
//! with `cargo test --release -p vults-store items::perf -- --ignored --nocapture`.

#![allow(clippy::unwrap_used)]

use std::time::{Duration, Instant};

use rusqlite::params;

use crate::Store;

const ITEMS: usize = 50_000;
const PROJECTS: usize = 50;
const RUNS: usize = 200;
/// The plan's bound for the answer, at the 95th percentile.
const P95: Duration = Duration::from_millis(50);

const WORDS: &[&str] = &[
    "build",
    "migration",
    "cargo",
    "test",
    "release",
    "hook",
    "session",
    "plugin",
    "window",
    "socket",
    "deploy",
    "schema",
    "index",
    "cache",
    "token",
    "branch",
    "worktree",
    "commit",
    "review",
    "config",
    "sqlite",
    "vector",
    "prompt",
    "island",
    "flock",
    "budget",
    "gate",
    "relay",
    "bridge",
    "distro",
    "whisper",
    "cmake",
    "ninja",
    "webview",
    "layer",
    "input",
    "region",
    "tray",
    "shortcut",
    "theme",
    "sprite",
    "warrior",
    "card",
    "decision",
    "policy",
    "audit",
    "keyring",
    "secret",
    "phone",
    "pairing",
];
const KINDS: &[&str] = &["fact", "decision", "pitfall", "lesson", "preference", "task"];
/// The rest of an item's words: a vocabulary of a real size, its first words the commonest.
const RARE: usize = 3_000;

fn root(p: usize) -> String {
    format!("/work/project-{p:02}")
}

/// A store as a heavy user's might be after years: 50 projects of 1,000 items, every tenth about
/// the user, a tenth closed, and uses noted for some. Each item has two of the common words the
/// prompts use and ten of a larger vocabulary, as real text does.
fn fill(dir: &std::path::Path) {
    let store = Store::open(dir).unwrap();
    let tx = store.conn.unchecked_transaction().unwrap();
    let mut seed: u64 = 7;
    let mut next = move || {
        seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
        (seed >> 33) as usize
    };
    for i in 0..ITEMS {
        let mut text: Vec<String> = (0..2).map(|_| WORDS[next() % WORDS.len()].to_string()).collect();
        // Squaring skews the draw to the vocabulary's first words.
        text.extend((0..10).map(|_| {
            let r = next() % RARE;
            format!("term{}", r * r / RARE)
        }));
        let root = (i % 10 != 0).then(|| root(i % PROJECTS));
        let status = if i % 10 == 3 { "closed" } else { "active" };
        tx.execute(
            "INSERT INTO memory_items (machine, root, kind, status, origin, text, since_ms, outside)
             VALUES ('local', ?1, ?2, ?3, 'observed', ?4, ?5, ?6)",
            params![
                root,
                KINDS[i % KINDS.len()],
                status,
                format!("Item {i}: {}.", text.join(" ")),
                i64::try_from(i).unwrap(),
                i64::from(i % 17 == 0),
            ],
        )
        .unwrap();
        if i % 5 == 0 {
            tx.execute(
                "INSERT INTO memory_uses (ms, item, via, agent, session) VALUES (?1, ?2, 'push', 'claude', 's')",
                params![i64::try_from(i).unwrap(), i64::try_from(i + 1).unwrap()],
            )
            .unwrap();
        }
    }
    tx.commit().unwrap();
}

fn p95(mut took: Vec<Duration>) -> Duration {
    took.sort();
    took[took.len() * 95 / 100]
}

#[test]
#[ignore = "a benchmark: run in release"]
fn the_answer_on_a_50_000_item_store_stays_under_50_ms_at_p95() {
    let dir = crate::temp("items-perf");
    fill(&dir);
    let now = i64::try_from(ITEMS).unwrap() + 1_000;
    let prompts = [
        "why does the whisper build fail with a cmake cache made by ninja",
        "can I edit the old migration in the release branch",
        "where does the hook relay keep its socket on this distro",
        "the island window takes the input region of the tray shortcut",
    ];
    let mut start = Vec::with_capacity(RUNS);
    let mut prompt = Vec::with_capacity(RUNS);
    let (mut started, mut found) = (0, 0);
    for run in 0..RUNS {
        let folder = root(run % PROJECTS);
        // The app opens the store for each ask: that is part of the answer.
        let t = Instant::now();
        let store = Store::open(&dir).unwrap();
        started += store.items_for_folder(&folder, 50, now).unwrap().len();
        start.push(t.elapsed());
        let t = Instant::now();
        let store = Store::open(&dir).unwrap();
        found += store
            .items_about(prompts[run % prompts.len()], &folder, 10, now)
            .unwrap()
            .len();
        prompt.push(t.elapsed());
    }
    let (start, prompt) = (p95(start), p95(prompt));
    println!("p95 at a start: {start:?} ({started} items); at a prompt: {prompt:?} ({found} items)");
    assert!(started > 0 && found > 0, "the store answers something");
    assert!(start < P95, "a session's start took {start:?}");
    assert!(prompt < P95, "a prompt took {prompt:?}");
    let _ = std::fs::remove_dir_all(dir);
}
