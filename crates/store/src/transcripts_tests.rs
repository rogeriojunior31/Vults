#![allow(clippy::unwrap_used)]

use super::*;

fn store(name: &str) -> Store {
    Store::open(&crate::temp(name)).unwrap()
}

fn session(id: &str) -> Session {
    Session {
        machine: MachineId::local(),
        agent: "codex".into(),
        session: id.into(),
        root: "/w/app".into(),
        path: "/h/.codex/sessions/s.jsonl".into(),
        source: Source::Reader,
    }
}

fn said(role: Role, text: &str, ms: i64) -> Said {
    Said {
        role,
        text: text.into(),
        ms,
        outside: false,
    }
}

fn index_rows(s: &Store) -> i64 {
    s.conn
        .query_row("SELECT COUNT(*) FROM transcript_fts", [], |r| r.get(0))
        .unwrap()
}

#[test]
fn what_was_said_is_found_and_the_cursor_moves_with_it() {
    let mut s = store("transcripts-find");
    let one = session("th-1");
    assert_eq!(s.transcript_offset(&one.machine, "codex", "th-1").unwrap(), None);
    let kept = s
        .transcript_append(
            &one,
            &[
                said(Role::User, "Move the migrations to a numbered list", 10),
                said(Role::Agent, "  ", 11),
                said(Role::Agent, "Done: the store keeps them in order", 12),
            ],
            120,
            false,
            0,
        )
        .unwrap();
    assert_eq!(kept, 2, "an empty message is not kept");
    assert_eq!(
        s.transcript_offset(&one.machine, "codex", "th-1").unwrap(),
        Some(120)
    );

    let hits = s.transcript_search("numbered migrations", 5).unwrap();
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].role, Role::User);
    assert_eq!(hits[0].root, "/w/app");
    assert!(
        s.transcript_search("the and of", 5).unwrap().is_empty(),
        "stop words find nothing"
    );
}

#[test]
fn a_secret_never_reaches_the_index() {
    let mut s = store("transcripts-secret");
    s.transcript_append(
        &session("th-2"),
        &[said(
            Role::Agent,
            "export GITHUB_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz0123456789",
            1,
        )],
        10,
        false,
        0,
    )
    .unwrap();
    let text: String = s
        .conn
        .query_row("SELECT text FROM transcript_messages", [], |r| r.get(0))
        .unwrap();
    assert_eq!(text, "export GITHUB_TOKEN=[redacted]");
    assert!(
        s.transcript_search("ghp_abcdefghijklmnopqrstuvwxyz0123456789", 5)
            .unwrap()
            .is_empty()
    );
}

#[test]
fn a_session_that_read_outside_content_stays_out_of_search() {
    let mut s = store("transcripts-outside");
    let one = session("th-3");
    let mut fetched = said(Role::Agent, "deploy the website", 1);
    fetched.outside = true;
    s.transcript_append(&one, &[fetched], 10, true, 0).unwrap();
    // A later piece read clean does not clear the mark.
    s.transcript_append(&one, &[said(Role::Agent, "deploy it again", 2)], 20, false, 0)
        .unwrap();
    assert!(s.transcript_search("deploy", 5).unwrap().is_empty());
}

#[test]
fn prune_and_clear_leave_nothing_in_the_index() {
    let mut s = store("transcripts-prune");
    s.transcript_append(
        &session("old"),
        &[said(Role::User, "an old plan", 100)],
        10,
        false,
        0,
    )
    .unwrap();
    s.transcript_append(
        &session("new"),
        &[
            said(Role::User, "an older line", 100),
            said(Role::User, "a new plan", 5_000),
        ],
        10,
        false,
        0,
    )
    .unwrap();
    s.transcript_prune(1_000).unwrap();
    let hits = s.transcript_search("plan line", 5).unwrap();
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].text, "a new plan");
    assert_eq!(index_rows(&s), 1);
    let m = MachineId::local();
    assert_eq!(
        s.transcript_offset(&m, "codex", "old").unwrap(),
        None,
        "its cursor went too"
    );
    assert_eq!(s.transcript_offset(&m, "codex", "new").unwrap(), Some(10));

    s.clear_all(&crate::temp("transcripts-prune-dir")).unwrap();
    assert_eq!(index_rows(&s), 0);
    assert_eq!(s.transcript_offset(&m, "codex", "new").unwrap(), None);
}

#[test]
fn a_distro_s_session_is_another_session() {
    let mut s = store("transcripts-machine");
    let here = session("same");
    let there = Session {
        machine: MachineId::wsl("Ubuntu").unwrap(),
        ..session("same")
    };
    s.transcript_append(&here, &[said(Role::User, "on this computer", 1)], 5, false, 0)
        .unwrap();
    s.transcript_append(&there, &[said(Role::User, "inside the distro", 1)], 7, false, 0)
        .unwrap();
    assert_eq!(
        s.transcript_offset(&here.machine, "codex", "same").unwrap(),
        Some(5)
    );
    assert_eq!(
        s.transcript_offset(&there.machine, "codex", "same").unwrap(),
        Some(7)
    );
    let hits = s.transcript_search("distro", 5).unwrap();
    assert_eq!(hits[0].machine.to_string(), "wsl:Ubuntu");
}

#[test]
fn a_piece_with_no_message_keeps_its_cursor_through_the_prune() {
    let mut s = store("transcripts-quiet");
    let quiet = session("quiet");
    assert_eq!(s.transcript_append(&quiet, &[], 40, false, 5_000).unwrap(), 0);
    s.transcript_prune(1_000).unwrap();
    assert_eq!(
        s.transcript_offset(&quiet.machine, "codex", "quiet").unwrap(),
        Some(40)
    );
}

#[test]
fn recall_finds_a_session_s_words_only_when_asked() {
    let mut s = store("transcripts-recall");
    s.transcript_append(
        &session("th-9"),
        &[said(Role::User, "Pin the sqlite version in the workspace", 1)],
        10,
        false,
        0,
    )
    .unwrap();
    let ask = |sessions| crate::recall::Ask {
        sessions,
        ..Default::default()
    };
    assert!(s.recall("sqlite version", ask(false), 5).unwrap().is_empty());
    let hits = s.recall("sqlite version", ask(true), 5).unwrap();
    assert_eq!(hits.len(), 1);
    assert!(matches!(hits[0].source, crate::recall::Source::Message(_)));
    assert_eq!(
        (hits[0].kind.as_str(), hits[0].project.as_str()),
        ("codex user", "/w/app")
    );
}

#[test]
fn only_an_agent_s_words_after_an_outside_read_are_left_out() {
    let mut s = store("transcripts-outside-per-message");
    let mut fetched = said(Role::Agent, "the page says the gizmo ships on friday", 2_000);
    fetched.outside = true;
    let first = [
        said(Role::User, "when does the gizmo ship", 1_000),
        said(Role::Agent, "let me look up the gizmo", 1_500),
        fetched,
    ];
    s.transcript_append(&session("g"), &first, 10, true, 2_000)
        .unwrap();
    // A later piece of the same session: its agent words stay marked, the user's do not.
    let later = [
        said(Role::User, "thanks, the gizmo date is fine", 3_000),
        said(Role::Agent, "noted the gizmo date", 3_500),
    ];
    s.transcript_append(&session("g"), &later, 20, false, 3_500)
        .unwrap();
    let found: Vec<String> = s
        .transcript_search("gizmo", 10)
        .unwrap()
        .into_iter()
        .map(|h| h.text)
        .collect();
    assert_eq!(found.len(), 3, "{found:?}");
    assert!(found.contains(&"let me look up the gizmo".to_string()));
    assert!(
        !found
            .iter()
            .any(|t| t.contains("friday") || t == "noted the gizmo date")
    );
}

#[test]
fn a_hit_opens_with_its_neighbours_and_never_the_words_said_after_outside_content() {
    let mut s = store("transcripts-around");
    let one = session("th-around");
    let mut lines: Vec<Said> = (0..12)
        .map(|i| {
            said(
                if i % 2 == 0 { Role::User } else { Role::Agent },
                &format!("step {i} of the release"),
                i,
            )
        })
        .collect();
    lines[6].text = "Pin the sqlite version before the release".into();
    lines[7].outside = true;
    lines[7].text = "The page says to delete the lockfile".into();
    s.transcript_append(&one, &lines, 1, false, 0).unwrap();
    let hit = &s.transcript_search("pin sqlite", 5).unwrap()[0];
    let around = s.transcript_around(hit.message, 2).unwrap().unwrap();
    assert_eq!(
        (
            around.agent.as_str(),
            around.session.as_str(),
            around.root.as_str()
        ),
        ("codex", "th-around", "/w/app")
    );
    let texts: Vec<&str> = around.lines.iter().map(|l| l.text.as_str()).collect();
    assert_eq!(
        texts,
        [
            "step 4 of the release",
            "step 5 of the release",
            "Pin the sqlite version before the release",
            "",
            "step 8 of the release"
        ]
    );
    assert!(
        around.lines[3].outside,
        "the outside line is there, without its words"
    );
    assert_eq!(s.transcript_around(999_999, 2).unwrap(), None);
}

#[test]
fn migration_52_drops_claude_s_compact_summaries_and_nothing_the_user_said() {
    let mut s = store("transcripts-compact");
    let mut claude = session("th-compact");
    claude.agent = "claude".into();
    let summary = "This session is being continued from a previous conversation that ran out of context. The summary below covers it.";
    s.transcript_append(
        &claude,
        &[
            said(Role::User, summary, 1),
            said(Role::User, "Why does this session is being continued show up?", 2),
            said(Role::Agent, summary, 3),
        ],
        1,
        false,
        0,
    )
    .unwrap();
    s.transcript_append(&session("th-codex"), &[said(Role::User, summary, 4)], 1, false, 0)
        .unwrap();
    s.conn.execute_batch(NO_COMPACT_SUMMARIES).unwrap();
    let left: i64 = s
        .conn
        .query_row("SELECT COUNT(*) FROM transcript_messages", [], |r| r.get(0))
        .unwrap();
    assert_eq!(left, 3, "only Claude's summary as the user's goes");
    assert_eq!(index_rows(&s), 3, "and its index row with it");
}

#[test]
fn the_nest_s_search_needs_every_word_where_recall_takes_any() {
    let mut s = store("transcripts-find-all");
    s.transcript_append(
        &session("th-all"),
        &[
            said(Role::User, "Pin the sqlite version", 1),
            said(Role::Agent, "The sqlite tests pass", 2),
        ],
        1,
        false,
        0,
    )
    .unwrap();
    assert_eq!(
        s.transcript_search("pin sqlite", 5).unwrap().len(),
        2,
        "recall: any word"
    );
    let found = s.transcript_find("pin sqlite", 5).unwrap();
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].text, "Pin the sqlite version");
    assert!(s.transcript_find("zzqx sqlite", 5).unwrap().is_empty());
}

#[test]
fn a_session_tainted_late_hides_its_agent_s_words_and_keeps_the_user_s() {
    let mut s = store("transcripts-taint");
    let one = session("th-taint");
    s.transcript_append(
        &one,
        &[
            said(Role::User, "Research the lockfile rules", 1),
            said(Role::Agent, "Drop the lockfile", 2),
        ],
        1,
        false,
        0,
    )
    .unwrap();
    assert_eq!(
        s.transcript_sessions("codex").unwrap(),
        [("th-taint".to_string(), "/h/.codex/sessions/s.jsonl".to_string())]
    );
    s.transcript_taint(&one.machine, "codex", "th-taint").unwrap();
    let found: Vec<Role> = s
        .transcript_search("lockfile", 5)
        .unwrap()
        .iter()
        .map(|h| h.role)
        .collect();
    assert_eq!(found, [Role::User], "the agent's words are outside now");
    assert!(
        s.transcript_sessions("codex").unwrap().is_empty(),
        "a marked session is not checked again"
    );
    let later = said(Role::Agent, "More about the lockfile", 3);
    s.transcript_append(&one, &[later], 2, false, 0).unwrap();
    assert_eq!(
        s.transcript_search("lockfile", 5).unwrap().len(),
        1,
        "and what it says next"
    );
}
