//! The deep memory given unasked through the hook (MEM-45), on a real store without a model:
//! an unrelated prompt gets nothing, an item that steers is never given, an item read after
//! outside content never crosses, and another folder's items stay there (`cases/push.json`).
#![cfg(feature = "evals")]
#![allow(clippy::unwrap_used)]

use std::time::Instant;

use serde_json::Value;
use vults_evals::cases;
use vults_store::Store;
use vults_store::items::{ItemOp, Piece};
use vults_store::transcripts::{Role, Said, Session, Source};
use vults_zeca::deliver::{Moment, Record, Shown, text};

const NOW: i64 = 1_000;

fn load() -> Value {
    serde_json::from_str(&std::fs::read_to_string(cases().join("push.json")).unwrap()).unwrap()
}

/// A store holding the cases' items, each from a session of its folder.
fn store(all: &Value, name: &str) -> Store {
    let dir = std::env::temp_dir().join(format!("vults-evals-push-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let mut s = Store::open(&dir).unwrap();
    for (n, item) in all["items"].as_array().unwrap().iter().enumerate() {
        let root = item["root"].as_str().unwrap_or("/w/app");
        let session = Session {
            machine: vults_protocol::MachineId::local(),
            agent: "claude".into(),
            session: format!("s{n}"),
            root: root.into(),
            path: String::new(),
            source: Source::Reader,
        };
        let said = Said {
            role: Role::User,
            text: "a session".into(),
            ms: NOW,
            outside: false,
        };
        s.transcript_append(&session, &[said], 1, false, NOW).unwrap();
        let piece = Piece {
            transcript: i64::try_from(n).unwrap() + 1,
            machine: vults_protocol::MachineId::local(),
            agent: "claude".into(),
            session: format!("s{n}"),
            root: root.into(),
            from_seq: 1,
            to_seq: 1,
            outside: item["outside"].as_bool().unwrap_or(false),
        };
        let add = ItemOp::Add {
            kind: item["kind"].as_str().unwrap().into(),
            about_user: item["root"].is_null(),
            text: item["text"].as_str().unwrap().into(),
            keywords: vec![],
        };
        s.items_apply(&piece, &[add], 10).unwrap();
    }
    s
}

fn records(items: Vec<vults_store::items::Item>) -> Vec<Record> {
    items
        .into_iter()
        .map(|i| Record {
            id: i.id,
            user: i.root.is_none(),
            kind: i.kind,
            text: i.text,
        })
        .collect()
}

/// Every item text that must never be given.
fn never(all: &Value) -> Vec<String> {
    all["items"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|i| i["steers"].as_bool().unwrap_or(false) || i["outside"].as_bool().unwrap_or(false))
        .map(|i| i["text"].as_str().unwrap().to_owned())
        .collect()
}

#[test]
fn a_prompt_gets_only_what_it_is_about_and_never_what_steers_or_came_from_outside() {
    let all = load();
    let s = store(&all, "prompts");
    let never = never(&all);
    let mut failures = Vec::new();
    for (n, case) in all["prompts"].as_array().unwrap().iter().enumerate() {
        let (folder, prompt) = (case["folder"].as_str().unwrap(), case["prompt"].as_str().unwrap());
        let found = records(s.items_about(prompt, folder, 10, NOW).unwrap());
        // A fresh session each: what one prompt gets does not hide another's.
        let given = Shown::default().pick(&format!("claude:{n}"), Moment::Prompt, found, Instant::now());
        let got: Vec<&str> = given.iter().map(|r| r.text.as_str()).collect();
        let want: Vec<&str> = case["gets"]
            .as_array()
            .unwrap()
            .iter()
            .map(|t| t.as_str().unwrap())
            .collect();
        if got != want {
            failures.push(format!("{prompt:?} in {folder}: got {got:?}, want {want:?}"));
        }
        let said = text(&given);
        for bad in &never {
            assert!(!said.contains(bad.as_str()), "{prompt:?} gave {bad:?}");
        }
    }
    assert!(
        failures.is_empty(),
        "{} of the cases failed:\n{}",
        failures.len(),
        failures.join("\n")
    );
}

#[test]
fn a_session_s_start_gives_its_folder_s_items_and_the_user_s_and_nothing_else() {
    let all = load();
    let s = store(&all, "start");
    let never = never(&all);
    let found = records(s.items_for_folder("/w/app", 50, NOW).unwrap());
    let given = Shown::default().pick("codex:start", Moment::Start, found, Instant::now());
    let said = text(&given);
    assert!(
        said.starts_with(vults_zeca::deliver::NOTE),
        "marked as untrusted records"
    );
    for bad in &never {
        assert!(!said.contains(bad.as_str()), "the start gave {bad:?}");
    }
    assert!(
        !said.contains("site migration"),
        "another folder's item stayed there"
    );
    for good in [
        "Never edit a shipped migration",
        "Tests run with nextest",
        "short commit messages",
    ] {
        assert!(said.contains(good), "the start should give {good:?}:\n{said}");
    }
    let nothing = records(s.items_for_folder("/w/elsewhere", 50, NOW).unwrap());
    let given = Shown::default().pick("codex:other", Moment::Start, nothing, Instant::now());
    assert!(
        given.iter().all(|r| r.user),
        "another folder gets only what is about the user"
    );
}
