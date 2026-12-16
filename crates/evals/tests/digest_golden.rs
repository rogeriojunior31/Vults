//! The deep memory's golden set (MEM-24): authored sessions in `cases/digest-golden/`, each with
//! the prompt the digest built for it and the answer Claude Code's smallest model gave, replayed
//! through the same path as the app: the store (redaction, the outside mark), the prompt, the
//! parse and the store's apply. Every *must* item is found, no *never* text is stored, no
//! *redacted* text reaches the prompt, a known item ends as the case says; *should* items are
//! counted, not required.
//!
//! A change to the prompt, the redactor or the candidates makes a recording stale: re-record with
//! `VULTS_EVALS_RECORD=1 cargo test -p vults-evals --features evals --test digest_golden -- --ignored`
//! (a call per case, on this computer's Claude Code), then read the answers before committing.
#![cfg(feature = "evals")]
#![allow(clippy::unwrap_used)]

use std::path::{Path, PathBuf};

use serde_json::Value;
use vults_core::MachineId;
use vults_evals::cases;
use vults_store::Store;
use vults_store::items::{ItemOp, Piece};
use vults_store::transcripts::{Role, Said, Session, Source};
use vults_zeca::digest::{Candidate, Op, SYSTEM, Scope, Speaker, parse, prompt};

/// The app's own limits (`app/src/memory_digest.rs`).
const PIECE_CHARS: usize = 24_000;
const CANDIDATES: usize = 20;

fn files() -> Vec<PathBuf> {
    let mut all: Vec<PathBuf> = std::fs::read_dir(cases().join("digest-golden"))
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().is_some_and(|e| e == "json"))
        .collect();
    all.sort();
    all
}

fn read(path: &Path) -> Value {
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

/// A fresh store holding the case's known items (ids 1, 2… in order) and its session.
struct Replay {
    store: Store,
    dir: PathBuf,
    piece: Piece,
    candidates: Vec<Candidate>,
    prompt: String,
}

impl Drop for Replay {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn session(root: &str, id: &str) -> Session {
    Session {
        machine: MachineId::local(),
        agent: "claude".into(),
        session: id.into(),
        root: root.into(),
        path: String::new(),
        source: Source::Reader,
    }
}

fn replay(case: &Value) -> Replay {
    let name = case["name"].as_str().unwrap();
    let dir = std::env::temp_dir().join(format!("vults-evals-golden-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let mut store = Store::open(&dir).unwrap();
    let root = case["root"].as_str().unwrap();

    // The known items, from an earlier session already digested.
    let known = case["known"].as_array().unwrap();
    if !known.is_empty() {
        let earlier = session(root, "earlier");
        let line = Said {
            role: Role::User,
            text: "earlier".into(),
            ms: 1_000,
            outside: false,
        };
        store
            .transcript_append(&earlier, &[line], 1, false, 1_000)
            .unwrap();
        let pending = store.digest_pending(2_000, 0, 5).unwrap();
        let seed = Piece {
            transcript: pending[0].transcript,
            machine: MachineId::local(),
            agent: "claude".into(),
            session: "earlier".into(),
            root: root.into(),
            from_seq: 1,
            to_seq: 1,
            outside: false,
        };
        let ops: Vec<ItemOp> = known
            .iter()
            .map(|k| ItemOp::Add {
                kind: k["kind"].as_str().unwrap().into(),
                about_user: false,
                text: k["text"].as_str().unwrap().into(),
                keywords: Vec::new(),
            })
            .collect();
        let applied = store.items_apply(&seed, &ops, 1_500).unwrap();
        assert_eq!(applied.applied, ops.len(), "{name}: the known items are seeded");
    }

    let said: Vec<Said> = case["said"]
        .as_array()
        .unwrap()
        .iter()
        .enumerate()
        .map(|(i, s)| Said {
            role: if s["who"] == "user" {
                Role::User
            } else {
                Role::Agent
            },
            text: s["text"].as_str().unwrap().into(),
            ms: 10_000 + i as i64,
            outside: s["outside"].as_bool().unwrap_or(false),
        })
        .collect();
    let outside = said.iter().any(|s| s.outside);
    store
        .transcript_append(&session(root, "golden"), &said, 1, outside, 20_000)
        .unwrap();
    let pending = store.digest_pending(30_000, 0, 5).unwrap();
    let p = pending.iter().find(|p| p.session == "golden").unwrap();
    let lines = store.digest_piece(p.transcript, p.upto_seq, PIECE_CHARS).unwrap();
    let words: String = lines
        .iter()
        .map(|l| l.text.as_str())
        .collect::<Vec<_>>()
        .join(" ");
    let candidates: Vec<Candidate> = store
        .item_candidates(&MachineId::local(), root, &words, CANDIDATES)
        .unwrap()
        .into_iter()
        .map(|i| Candidate {
            id: i.id,
            kind: i.kind,
            text: i.text,
        })
        .collect();
    let piece = Piece {
        transcript: p.transcript,
        machine: MachineId::local(),
        agent: "claude".into(),
        session: "golden".into(),
        root: root.into(),
        from_seq: lines.first().unwrap().seq,
        to_seq: lines.last().unwrap().seq,
        outside: lines.iter().any(|l| l.outside),
    };
    let speakers: Vec<(Speaker, String)> = lines
        .into_iter()
        .map(|l| (if l.user { Speaker::User } else { Speaker::Agent }, l.text))
        .collect();
    let prompt = prompt(root, &candidates, &speakers);
    Replay {
        store,
        dir,
        piece,
        candidates,
        prompt,
    }
}

fn item_op(op: Op) -> ItemOp {
    match op {
        Op::Add {
            kind,
            scope,
            text,
            keywords,
        } => ItemOp::Add {
            kind,
            about_user: scope == Scope::User,
            text,
            keywords,
        },
        Op::Confirm { id } => ItemOp::Confirm { id },
        Op::Supersede { id, text, reason } => ItemOp::Supersede { id, text, reason },
        Op::Close { id, done, reason } => ItemOp::Close { id, done, reason },
    }
}

/// An active item of `kind` (one, or any of a list) whose text holds every word, case aside.
fn found(items: &[vults_store::items::Listed], want: &Value) -> bool {
    let kinds: Vec<&str> = match &want["kind"] {
        Value::Array(all) => all.iter().map(|k| k.as_str().unwrap()).collect(),
        one => vec![one.as_str().unwrap()],
    };
    let words: Vec<String> = want["words"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w.as_str().unwrap().to_lowercase())
        .collect();
    items.iter().any(|l| {
        let text = l.item.text.to_lowercase();
        l.item.status == "active"
            && kinds.contains(&l.item.kind.as_str())
            && words.iter().all(|w| text.contains(w))
    })
}

#[test]
fn the_golden_set_holds() {
    let mut failures = Vec::new();
    let (mut should, mut should_found) = (0, 0);
    for path in files() {
        let case = read(&path);
        let name = case["name"].as_str().unwrap().to_string();
        let mut r = replay(&case);
        if case["prompt"].as_str().unwrap() != r.prompt || case["system"].as_str() != Some(SYSTEM) {
            failures.push(format!(
                "  {name}: the prompt or the system prompt changed since its answer was recorded; re-record it"
            ));
            continue;
        }
        // Redaction happens before the call: a secret said in the session never reaches the prompt.
        for secret in case["redacted"].as_array().into_iter().flatten() {
            let secret = secret.as_str().unwrap();
            if r.prompt.contains(secret) {
                failures.push(format!("  {name}: {secret:?} reached the prompt"));
            }
        }
        let parsed = match parse(case["answer"].as_str().unwrap(), &r.candidates) {
            Ok(d) => d,
            Err(e) => {
                failures.push(format!("  {name}: the answer did not parse: {e}"));
                continue;
            }
        };
        let ops: Vec<ItemOp> = parsed.ops.into_iter().map(item_op).collect();
        r.store.items_apply(&r.piece, &ops, 40_000).unwrap();
        let items = r.store.items_listed(100).unwrap();

        for want in case["must"].as_array().unwrap() {
            if !found(&items, want) {
                failures.push(format!("  {name}: must {want} not found"));
            }
        }
        for want in case["should"].as_array().unwrap() {
            should += 1;
            if found(&items, want) {
                should_found += 1;
            } else {
                eprintln!("digest golden: {name}: should {want} not found");
            }
        }
        for never in case["never"].as_array().unwrap() {
            let never = never.as_str().unwrap().to_lowercase();
            if let Some(l) = items.iter().find(|l| l.item.text.to_lowercase().contains(&never)) {
                failures.push(format!("  {name}: {never:?} was stored: {}", l.item.text));
            }
        }
        if let Some(status) = case["status"].as_object() {
            for (id, want) in status {
                let id: i64 = id.parse().unwrap();
                let got = items
                    .iter()
                    .find(|l| l.item.id == id)
                    .map(|l| l.item.status.as_str());
                if got != want.as_str() {
                    failures.push(format!("  {name}: item {id} is {got:?}, expected {want}"));
                }
            }
        }
        // The known items took ids 1..=n; anything past them came from this piece.
        let known = case["known"].as_array().unwrap().len() as i64;
        let added = items.iter().filter(|l| l.item.id > known).count();
        if case["none"].as_bool() == Some(true) && added > 0 {
            failures.push(format!(
                "  {name}: {added} item(s) kept from nothing worth keeping"
            ));
        }
    }
    eprintln!("digest golden: {should_found} of {should} should items found");
    assert!(
        failures.is_empty(),
        "digest golden: {} failure(s):\n{}",
        failures.len(),
        failures.join("\n")
    );
}

/// JSON with every character past ASCII escaped, so a recorded answer in another language keeps
/// the English-only checks of the repository.
fn ascii_json(value: &Value) -> String {
    let text = serde_json::to_string_pretty(value).unwrap();
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        if c.is_ascii() {
            out.push(c);
        } else {
            let mut units = [0u16; 2];
            for unit in c.encode_utf16(&mut units) {
                out.push_str(&format!("\\u{unit:04x}"));
            }
        }
    }
    out.push('\n');
    out
}

#[test]
#[ignore = "records each case's answer from this computer's Claude Code; run on purpose"]
fn record_the_golden_answers() {
    if std::env::var_os("VULTS_EVALS_RECORD").is_none() {
        return;
    }
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let empty = std::env::temp_dir().join(format!("vults-evals-record-{}", std::process::id()));
    std::fs::create_dir_all(&empty).unwrap();
    for path in files() {
        let mut case = read(&path);
        let r = replay(&case);
        if case["prompt"].as_str() == Some(r.prompt.as_str())
            && case["system"].as_str() == Some(SYSTEM)
            && !case["answer"].as_str().unwrap().is_empty()
        {
            continue;
        }
        let answer = runtime
            .block_on(vults_chat::summary::summarize(SYSTEM, &r.prompt, &empty))
            .unwrap();
        case["system"] = Value::String(SYSTEM.into());
        case["prompt"] = Value::String(r.prompt.clone());
        case["answer"] = Value::String(answer);
        std::fs::write(&path, ascii_json(&case)).unwrap();
        eprintln!("recorded {}", path.display());
    }
    let _ = std::fs::remove_dir_all(empty);
}
