#![allow(clippy::unwrap_used)]

use super::*;
use crate::transcripts::{Role, Said, Session, Source};

fn store(name: &str) -> Store {
    Store::open(&crate::temp(name)).unwrap()
}

/// A session of `root` with `n` messages, quiet at `ms`; returns its transcript id.
fn session(s: &mut Store, id: &str, root: &str, n: usize, ms: i64) -> i64 {
    let said: Vec<Said> = (0..n)
        .map(|i| Said {
            role: if i % 2 == 0 { Role::User } else { Role::Agent },
            text: format!("message {i} about the sqlite migrations"),
            ms,
            outside: false,
        })
        .collect();
    let session = Session {
        machine: MachineId::local(),
        agent: "claude".into(),
        session: id.into(),
        root: root.into(),
        path: String::new(),
        source: Source::Reader,
    };
    s.transcript_append(&session, &said, 1, false, ms).unwrap();
    s.conn
        .query_row("SELECT id FROM transcripts WHERE session = ?1", [id], |r| {
            r.get(0)
        })
        .unwrap()
}

fn piece(transcript: i64, root: &str, to_seq: i64) -> Piece {
    Piece {
        transcript,
        machine: MachineId::local(),
        agent: "claude".into(),
        session: "s".into(),
        root: root.into(),
        from_seq: 1,
        to_seq,
        outside: false,
    }
}

fn add(kind: &str, text: &str) -> ItemOp {
    ItemOp::Add {
        kind: kind.into(),
        about_user: false,
        text: text.into(),
        keywords: vec!["sqlite".into()],
    }
}

fn active(s: &Store, root: &str) -> Vec<Item> {
    s.items_of(&MachineId::local(), root)
        .unwrap()
        .into_iter()
        .filter(|i| i.status == "active")
        .collect()
}

#[test]
fn a_digest_moves_the_mark_and_pending_follows_it() {
    let mut s = store("items-pending");
    let t = session(&mut s, "a", "/w/app", 4, 1_000);
    let pending = s.digest_pending(2_000, 0, 10).unwrap();
    assert_eq!(pending.len(), 1);
    assert_eq!(pending[0].upto_seq, 0);
    assert!(s.digest_pending(500, 0, 10).unwrap().is_empty(), "not quiet yet");

    let piece_text = s.digest_piece(t, 0, 80).unwrap();
    assert_eq!(piece_text.len(), 2, "cut to the budget");
    assert!(piece_text[0].user, "the first is the user's");

    s.items_apply(&piece(t, "/w/app", 4), &[], 3_000).unwrap();
    assert!(
        s.digest_pending(2_000, 0, 10).unwrap().is_empty(),
        "nothing left past the mark"
    );
}

#[test]
fn the_same_text_twice_is_one_item_with_two_sources() {
    let mut s = store("items-repeat");
    let t = session(&mut s, "a", "/w/app", 2, 1_000);
    let p = piece(t, "/w/app", 2);
    s.items_apply(&p, &[add("decision", "Migrations are append-only.")], 10)
        .unwrap();
    s.items_apply(&p, &[add("decision", "migrations  are APPEND-ONLY")], 20)
        .unwrap();
    let items = active(&s, "/w/app");
    assert_eq!(items.len(), 1);
    let sources: i64 = s
        .conn
        .query_row("SELECT COUNT(*) FROM memory_item_sources", [], |r| r.get(0))
        .unwrap();
    assert_eq!(sources, 2);
}

#[test]
fn supersede_and_close_keep_the_history() {
    let mut s = store("items-history");
    let t = session(&mut s, "a", "/w/app", 2, 1_000);
    let p = piece(t, "/w/app", 2);
    s.items_apply(
        &p,
        &[add("fact", "Tests run with nextest."), add("task", "Pin sqlite.")],
        10,
    )
    .unwrap();
    let id = |text: &str| active(&s, "/w/app").iter().find(|i| i.text == text).unwrap().id;
    let (task, fact) = (id("Pin sqlite."), id("Tests run with nextest."));
    let done = s
        .items_apply(
            &p,
            &[
                ItemOp::Supersede {
                    id: fact,
                    text: "Tests run with cargo test.".into(),
                    reason: "nextest dropped".into(),
                },
                ItemOp::Close {
                    id: task,
                    done: true,
                    reason: "pinned".into(),
                },
            ],
            20,
        )
        .unwrap();
    assert_eq!(done.applied, 2, "{:?}", done.refused);
    let all = s.items_of(&MachineId::local(), "/w/app").unwrap();
    let status = |id: i64| all.iter().find(|i| i.id == id).unwrap().status.clone();
    assert_eq!(status(fact), "superseded");
    assert_eq!(status(task), "done");
    let now: Vec<String> = active(&s, "/w/app").into_iter().map(|i| i.text).collect();
    assert_eq!(now, ["Tests run with cargo test."]);
    let by: i64 = s
        .conn
        .query_row(
            "SELECT superseded_by FROM memory_items WHERE id = ?1",
            [fact],
            |r| r.get(0),
        )
        .unwrap();
    assert!(by > fact);
}

#[test]
fn the_store_refuses_what_no_answer_may_do() {
    let mut s = store("items-rules");
    let t = session(&mut s, "a", "/w/app", 2, 1_000);
    let other = session(&mut s, "b", "/w/other", 2, 1_000);
    s.items_apply(
        &piece(other, "/w/other", 2),
        &[add("fact", "Other project fact.")],
        10,
    )
    .unwrap();
    let foreign = s.items_of(&MachineId::local(), "/w/other").unwrap()[0].id;
    s.conn
        .execute(
            "INSERT INTO memory_items (machine, root, kind, status, origin, text, since_ms)
             VALUES ('local', '/w/app', 'preference', 'active', 'user', 'Answer in Portuguese.', 1)",
            [],
        )
        .unwrap();
    let mine = s.conn.last_insert_rowid();
    let done = s
        .items_apply(
            &piece(t, "/w/app", 2),
            &[
                ItemOp::Close {
                    id: foreign,
                    done: true,
                    reason: "x".into(),
                },
                ItemOp::Supersede {
                    id: mine,
                    text: "Answer in English.".into(),
                    reason: "x".into(),
                },
                ItemOp::Confirm { id: mine },
                add("fact", "export TOKEN=ghp_abcdefghijklmnopqrstuvwxyz0123456789"),
            ],
            20,
        )
        .unwrap();
    assert_eq!(done.applied, 2, "a confirm of the user's item and an add pass");
    assert_eq!(done.refused.len(), 2, "{:?}", done.refused);
    let texts: Vec<String> = active(&s, "/w/app").into_iter().map(|i| i.text).collect();
    assert!(texts.contains(&"Answer in Portuguese.".to_string()));
    assert!(
        texts.contains(&"export TOKEN=[redacted]".to_string()),
        "{texts:?}"
    );
}

#[test]
fn candidates_are_the_project_s_and_the_user_s_only() {
    let mut s = store("items-candidates");
    let t = session(&mut s, "a", "/w/app", 2, 1_000);
    let other = session(&mut s, "b", "/w/other", 2, 1_000);
    s.items_apply(
        &piece(t, "/w/app", 2),
        &[add("fact", "The app pins sqlite 3.46.")],
        10,
    )
    .unwrap();
    s.items_apply(
        &piece(t, "/w/app", 2),
        &[ItemOp::Add {
            kind: "preference".into(),
            about_user: true,
            text: "Prefers small commits.".into(),
            keywords: vec![],
        }],
        11,
    )
    .unwrap();
    s.items_apply(
        &piece(other, "/w/other", 2),
        &[add("fact", "Other pins sqlite too.")],
        12,
    )
    .unwrap();
    let found = s
        .item_candidates(&MachineId::local(), "/w/app", "which sqlite version", 10)
        .unwrap();
    let texts: Vec<&str> = found.iter().map(|i| i.text.as_str()).collect();
    assert_eq!(texts, ["The app pins sqlite 3.46.", "Prefers small commits."]);
}

#[test]
fn clear_history_drops_items_and_their_marks() {
    let mut s = store("items-clear");
    let t = session(&mut s, "a", "/w/app", 2, 1_000);
    s.items_apply(&piece(t, "/w/app", 2), &[add("fact", "A fact.")], 10)
        .unwrap();
    s.clear_all(&crate::temp("items-clear-dir")).unwrap();
    for table in [
        "memory_items",
        "memory_item_sources",
        "memory_digests",
        "memory_items_fts",
    ] {
        let n: i64 = s
            .conn
            .query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0, "{table}");
    }
}

#[test]
fn recall_puts_an_item_before_the_session_lines_and_leaves_outside_ones() {
    use crate::recall::{Ask, Source};
    let mut s = store("items-recall");
    let t = session(&mut s, "a", "/w/app", 4, 1_000);
    let mut p = piece(t, "/w/app", 4);
    s.items_apply(
        &p,
        &[add("decision", "Keep the sqlite migrations append-only.")],
        10,
    )
    .unwrap();
    p.outside = true;
    s.items_apply(
        &p,
        &[add("fact", "The sqlite migrations live on a web page.")],
        11,
    )
    .unwrap();
    let ask = Ask {
        sessions: true,
        ..Default::default()
    };
    let hits = s.recall("sqlite migrations", ask, 10).unwrap();
    assert!(matches!(hits[0].source, Source::Item(_)), "{hits:?}");
    assert_eq!(hits[0].kind, "item decision");
    assert_eq!(
        hits.iter()
            .filter(|h| matches!(h.source, Source::Item(_)))
            .count(),
        1
    );
    assert!(hits.iter().any(|h| matches!(h.source, Source::Message(_))));
    let without = s.recall("sqlite migrations", Ask::default(), 10).unwrap();
    assert!(
        without.iter().all(|h| !matches!(h.source, Source::Item(_))),
        "only with the lab on"
    );
}

#[test]
fn the_user_drops_and_restores_but_never_revives_a_replaced_item() {
    let mut s = store("items-user-set");
    let t = session(&mut s, "a", "/w/app", 2, 1_000);
    let p = piece(t, "/w/app", 2);
    s.items_apply(&p, &[add("fact", "Tests run with nextest.")], 10)
        .unwrap();
    let id = active(&s, "/w/app")[0].id;
    s.items_apply(&p, &[ItemOp::Confirm { id }], 20).unwrap();
    let listed = s.items_listed(10).unwrap();
    assert_eq!((listed[0].agent.as_str(), listed[0].sources), ("claude", 2));

    assert!(s.item_user_set(id, UserSet::Drop, 30).unwrap());
    assert!(active(&s, "/w/app").is_empty());
    assert!(
        !s.item_user_set(id, UserSet::Drop, 31).unwrap(),
        "already dropped"
    );
    s.items_apply(&p, &[add("fact", "Tests run with nextest.")], 32)
        .unwrap();
    assert!(active(&s, "/w/app").is_empty(), "said again, it stays dropped");
    assert_eq!(s.items_listed(10).unwrap()[0].reason, "dropped by you");
    assert!(s.item_user_set(id, UserSet::Restore, 40).unwrap());
    assert_eq!(active(&s, "/w/app").len(), 1);

    s.items_apply(
        &p,
        &[ItemOp::Supersede {
            id,
            text: "Tests run with cargo test.".into(),
            reason: "nextest dropped".into(),
        }],
        50,
    )
    .unwrap();
    assert!(
        !s.item_user_set(id, UserSet::Restore, 60).unwrap(),
        "its successor is what is true"
    );
}

#[test]
fn an_agent_reads_its_folder_s_items_and_the_user_s_never_outside_ones() {
    assert!(in_folder("C:\\Users\\Me\\App", "c:/users/me/app/"));
    assert!(in_folder("/w/app/.claude/worktrees/x", "/w/app"));
    assert!(
        !in_folder("/w", "/w/app"),
        "a session above the project is not its"
    );
    assert!(!in_folder("/w/application", "/w/app"));
    let mut s = store("items-share");
    let t = session(&mut s, "a", "/w/app", 4, 1_000);
    let mut p = piece(t, "/w/app", 4);
    p.session = "a".into();
    s.items_apply(
        &p,
        &[
            add("decision", "Keep the migrations append-only."),
            add("pitfall", "Never edit a shipped migration."),
        ],
        10,
    )
    .unwrap();
    s.items_apply(
        &p,
        &[ItemOp::Add {
            kind: "preference".into(),
            about_user: true,
            text: "Answers in Portuguese.".into(),
            keywords: vec![],
        }],
        11,
    )
    .unwrap();
    p.outside = true;
    s.items_apply(
        &p,
        &[add("fact", "The migrations page says to run them twice.")],
        12,
    )
    .unwrap();
    let other = session(&mut s, "b", "/w", 2, 1_000);
    s.items_apply(
        &piece(other, "/w", 2),
        &[add("fact", "Home folder migrations note.")],
        13,
    )
    .unwrap();

    let read: Vec<String> = s
        .items_for_folder("/w/app", 10, 1_000)
        .unwrap()
        .into_iter()
        .map(|i| i.text)
        .collect();
    assert_eq!(
        read,
        [
            "Never edit a shipped migration.",
            "Answers in Portuguese.",
            "Keep the migrations append-only."
        ],
        "pitfalls, then preferences, then decisions; no outside item, no item from above"
    );
    let found: Vec<String> = s
        .items_search("migrations", 10, 1_000)
        .unwrap()
        .into_iter()
        .map(|i| i.text)
        .collect();
    assert!(!found.iter().any(|t| t.contains("twice")), "{found:?}");
    assert_eq!(found.len(), 3);

    let pitfall = s.items_for_folder("/w/app", 1, 1_000).unwrap()[0].id;
    let (it, evidence) = s.item_evidence(pitfall, 10_000).unwrap().unwrap();
    assert_eq!(it.id, pitfall);
    let evidence = evidence.unwrap();
    assert_eq!((evidence.agent.as_str(), evidence.said.len()), ("claude", 4));
    assert!(evidence.said[0].0, "the first is the user's");
    let outside = s.items_search("twice", 1, 1_000).unwrap();
    assert!(outside.is_empty());
}

#[test]
fn each_use_is_noted_and_an_unused_old_item_ranks_after_its_kind() {
    use crate::items::Via;
    let mut s = store("items-uses");
    let t = session(&mut s, "s", "/w/app", 2, 1_000);
    s.items_apply(
        &piece(t, "/w/app", 2),
        &[add("pitfall", "Never edit a shipped migration.")],
        10,
    )
    .unwrap();
    s.items_apply(
        &piece(t, "/w/app", 2),
        &[add("pitfall", "Never skip the backup before a write.")],
        20,
    )
    .unwrap();
    let listed = s.items_for_folder("/w/app", 10, 1_000).unwrap();
    let (newest, older) = (listed[0].id, listed[1].id);
    let month = 31 * 24 * 60 * 60 * 1000;
    // A month on, neither was given: newest first still.
    assert_eq!(s.items_for_folder("/w/app", 10, month).unwrap()[0].id, newest);
    // The older one given to Codex twice in one answer and once by the chat: it comes first.
    s.items_used(&[older, older, 9_999], Via::Pull, "codex", None, month - 5)
        .unwrap();
    s.items_used(&[older], Via::Chat, "zeca", Some("c1"), month - 1)
        .unwrap();
    assert_eq!(s.items_for_folder("/w/app", 10, month).unwrap()[0].id, older);
    let uses = s.item_uses().unwrap();
    assert_eq!(uses.len(), 1, "an id that is no item leaves no row");
    let u = &uses[&older];
    assert_eq!(
        (u.count, u.last_ms, u.last_agent.as_str()),
        (2, month - 1, "zeca")
    );
    // Uses older than half a year go on their own too, with nothing new noted.
    s.item_uses_prune(month * 6).unwrap();
    assert!(s.item_uses().unwrap().contains_key(&older), "not yet half a year");
    s.item_uses_prune(month * 8).unwrap();
    assert!(!s.item_uses().unwrap().contains_key(&older));
    s.items_used(&[newest], Via::Pull, "claude", None, month * 8)
        .unwrap();
    s.clear_all(&crate::temp("items-uses-dir")).unwrap();
    assert!(s.item_uses().unwrap().is_empty());
}

#[test]
fn a_prompt_gets_only_the_items_it_is_about_in_its_folder() {
    let mut s = store("items-about");
    let t = session(&mut s, "a", "/w/app", 2, 1_000);
    s.items_apply(
        &piece(t, "/w/app", 2),
        &[
            add("pitfall", "Never edit a shipped migration; add a new one."),
            add("fact", "The release build signs the installer."),
        ],
        10,
    )
    .unwrap();
    let other = session(&mut s, "b", "/w/site", 2, 1_000);
    s.items_apply(
        &piece(other, "/w/site", 2),
        &[add("pitfall", "The site migration runs twice; edit carefully.")],
        10,
    )
    .unwrap();
    let about = |q: &str, folder: &str| -> Vec<String> {
        s.items_about(q, folder, 5, 1_000)
            .unwrap()
            .into_iter()
            .map(|i| i.text)
            .collect()
    };
    assert_eq!(
        about("can I edit the old migration file?", "/w/app"),
        ["Never edit a shipped migration; add a new one."]
    );
    assert!(
        about("can I edit the old migration file?", "/w/elsewhere").is_empty(),
        "another folder's items stay there"
    );
    assert!(
        about("fix the migration", "/w/app").is_empty(),
        "one shared word is not enough"
    );
    assert_eq!(
        about("migration", "/w/app").len(),
        1,
        "a one-word prompt needs its one word"
    );
    assert!(
        about("the and of", "/w/app").is_empty(),
        "stop words alone ask nothing"
    );
    let long = "without running anything or opening files, which colour should the dashboard \
                header use, reply briefly, tell me where you read it, and mention whether to edit \
                the migration notes";
    assert!(
        about(long, "/w/app").is_empty(),
        "two words of a long prompt match by chance"
    );
    assert_eq!(
        about(
            "without running anything, can I edit an old shipped migration in the release, answer \
             in one line",
            "/w/app"
        ),
        ["Never edit a shipped migration; add a new one."],
        "an item holding a long prompt's subject still goes"
    );
}
