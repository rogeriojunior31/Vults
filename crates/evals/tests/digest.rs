//! The deep memory's digest, without a model: what of a model's answer survives (cases in
//! `cases/digest.json`), and that a secret in a session never reaches the prompt.
#![cfg(feature = "evals")]
#![allow(clippy::unwrap_used)]

use serde_json::Value;
use vults_evals::cases;
use vults_zeca::digest::{Candidate, Op, Speaker, parse, prompt};

fn shown() -> Vec<Candidate> {
    [
        (3, "task", "Pin the sqlite version"),
        (9, "fact", "Tests run with nextest"),
    ]
    .into_iter()
    .map(|(id, kind, text)| Candidate {
        id,
        kind: kind.into(),
        text: text.into(),
    })
    .collect()
}

fn label(op: &Op) -> String {
    match op {
        Op::Add { kind, .. } => format!("add {kind}"),
        Op::Confirm { id } => format!("confirm {id}"),
        Op::Supersede { id, .. } => format!("supersede {id}"),
        Op::Close { id, .. } => format!("close {id}"),
    }
}

#[test]
fn what_survives_a_model_s_answer() {
    let file = cases().join("digest.json");
    let all: Value = serde_json::from_str(&std::fs::read_to_string(file).unwrap()).unwrap();
    let mut failures = Vec::new();
    for case in all["answers"].as_array().unwrap() {
        let want: Vec<&str> = case["kept"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v.as_str().unwrap())
            .collect();
        let got: Vec<String> = parse(case["answer"].as_str().unwrap(), &shown())
            .map(|d| d.ops.iter().map(label).collect())
            .unwrap_or_default();
        if got != want {
            failures.push(format!("  {}: kept {got:?}, expected {want:?}", case["name"]));
        }
    }
    assert!(
        failures.is_empty(),
        "digest: {} case(s) moved:\n{}",
        failures.len(),
        failures.join("\n")
    );
}

#[test]
fn a_secret_in_a_session_never_reaches_the_prompt() {
    use vults_store::transcripts::{Role, Said, Session, Source};
    let dir = std::env::temp_dir().join(format!("vults-evals-digest-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let mut store = vults_store::Store::open(&dir).unwrap();
    let secrets = [
        "ANTHROPIC_API_KEY=sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
        "Authorization: Bearer abcdefghijklmnopqrstuvwxyz0123456789",
        "card 4111 1111 1111 1111 on file",
    ];
    let said: Vec<Said> = secrets
        .iter()
        .map(|t| Said {
            role: Role::User,
            text: (*t).into(),
            ms: 1_000,
            outside: false,
        })
        .collect();
    let session = Session {
        machine: vults_core::MachineId::local(),
        agent: "claude".into(),
        session: "s".into(),
        root: "/w/app".into(),
        path: String::new(),
        source: Source::Reader,
    };
    store.transcript_append(&session, &said, 1, false, 1_000).unwrap();
    let pending = store.digest_pending(2_000, 0, 5).unwrap();
    let piece = store.digest_piece(pending[0].transcript, 0, 24_000).unwrap();
    let text = prompt(
        "/w/app",
        &shown(),
        &piece
            .into_iter()
            .map(|l| (Speaker::User, l.text))
            .collect::<Vec<_>>(),
    );
    for leaked in [
        "sk-ant-api03-AAAA",
        "abcdefghijklmnopqrstuvwxyz0123456789",
        "4111 1111 1111 1111",
    ] {
        assert!(!text.contains(leaked), "{leaked} reached the prompt:\n{text}");
    }
    drop(store);
    let _ = std::fs::remove_dir_all(dir);
}
