#![allow(clippy::unwrap_used)]
use super::*;

fn store(name: &str) -> Store {
    Store::open(&crate::temp(name)).unwrap()
}

fn new(text: &str) -> New {
    New {
        engine: "claude".into(),
        folder: "/w".into(),
        title: text.into(),
        settings: "user".into(),
        ..New::default()
    }
}

#[test]
fn a_conversation_goes_on_where_it_stopped() {
    let mut s = store("conv-resume");
    let id = s
        .conversation_new(&new("\n  What is this project?\nMore"), 1)
        .unwrap();
    s.conversation_say(id, "you", "What is this project?", &["a.png".into()], 2)
        .unwrap();
    s.conversation_say(id, "zeca", "A desktop app.", &[], 3).unwrap();
    s.conversation_save(id, Some("session-1"), None, None, 4).unwrap();
    // A later save without a session keeps the one it had.
    s.conversation_save(id, None, None, None, 5).unwrap();
    s.conversation_save(id, None, None, Some("WebFetch"), 6).unwrap();
    s.conversation_save(id, None, None, Some("mcp__x"), 7).unwrap();
    let c = s.conversation(id).unwrap().unwrap();
    // The first tool that read from outside stays the one named.
    assert_eq!(c.outside.as_deref(), Some("WebFetch"));
    assert_eq!(c.title, "What is this project?");
    assert_eq!(c.session.as_deref(), Some("session-1"));
    assert_eq!((c.created_ms, c.updated_ms), (1, 7));
    let said = s.conversation_messages(id).unwrap();
    assert_eq!(said.len(), 2);
    assert_eq!(said[0].files, ["a.png"]);
    assert_eq!(said[1].who, "zeca");
}

#[test]
fn the_frozen_context_comes_back_and_follows_a_restart_only_before_a_reply() {
    let mut s = store("conv-frozen");
    let id = s
        .conversation_new(
            &New {
                frozen: Some("memory as it began".into()),
                ..new("hi")
            },
            1,
        )
        .unwrap();
    assert_eq!(
        s.conversation(id).unwrap().unwrap().frozen.as_deref(),
        Some("memory as it began")
    );
    let moved = New {
        frozen: Some("rebuilt before the first reply".into()),
        ..new("hi")
    };
    s.conversation_restart(id, &moved).unwrap();
    assert_eq!(
        s.conversation(id).unwrap().unwrap().frozen.as_deref(),
        Some("rebuilt before the first reply")
    );
    s.conversation_save(id, Some("session"), None, None, 2).unwrap();
    s.conversation_restart(
        id,
        &New {
            frozen: Some("never".into()),
            ..new("hi")
        },
    )
    .unwrap();
    assert_eq!(
        s.conversation(id).unwrap().unwrap().frozen.as_deref(),
        Some("rebuilt before the first reply")
    );
}

#[test]
fn the_latest_used_comes_first_and_a_title_is_cut() {
    let mut s = store("conv-list");
    let a = s.conversation_new(&new("first"), 10).unwrap();
    let b = s.conversation_new(&new(&"x".repeat(200)), 20).unwrap();
    s.conversation_save(a, None, None, None, 30).unwrap();
    let list = s.conversations(10).unwrap();
    assert_eq!(list.iter().map(|c| c.id).collect::<Vec<_>>(), [a, b]);
    assert_eq!(list[1].title.chars().count(), MAX_TITLE + 1);
    s.conversation_rename(b, "  Renamed  ").unwrap();
    s.conversation_rename(b, "   ").unwrap();
    assert_eq!(s.conversation(b).unwrap().unwrap().title, "Renamed");
}

#[test]
fn deleting_takes_what_was_said_and_nothing_is_added_after() {
    let mut s = store("conv-delete");
    let id = s.conversation_new(&new("x"), 1).unwrap();
    s.conversation_say(id, "you", "secret", &[], 2).unwrap();
    s.conversation_delete(id).unwrap();
    assert!(s.conversation(id).unwrap().is_none());
    assert!(s.conversation_messages(id).unwrap().is_empty());
    // A turn that ends after the delete writes nothing.
    s.conversation_say(id, "zeca", "late", &[], 3).unwrap();
    assert!(s.conversation_messages(id).unwrap().is_empty());
}

#[test]
fn an_id_never_comes_back_and_clear_history_takes_them_all() {
    let dir = crate::temp("conv-ids");
    let mut s = Store::open(&dir).unwrap();
    let first = s.conversation_new(&new("a"), 1).unwrap();
    s.conversation_delete(first).unwrap();
    let second = s.conversation_new(&new("b"), 2).unwrap();
    assert_ne!(first, second);
    s.conversation_say(second, "you", "b", &[], 3).unwrap();
    s.clear_all(&dir).unwrap();
    assert!(s.conversations(10).unwrap().is_empty());
    assert!(s.conversation_messages(second).unwrap().is_empty());
}

#[test]
fn a_conversation_with_no_reply_follows_where_it_moved() {
    let mut s = store("conv-restart");
    let id = s.conversation_new(&new("x"), 1).unwrap();
    let moved = New {
        folder: "/other".into(),
        model: Some("opus".into()),
        ..new("ignored")
    };
    s.conversation_restart(id, &moved).unwrap();
    let c = s.conversation(id).unwrap().unwrap();
    assert_eq!(
        (c.folder.as_str(), c.model.as_deref(), c.title.as_str()),
        ("/other", Some("opus"), "x")
    );
    // Once it replied, it stays where it was.
    s.conversation_save(id, Some("s"), None, None, 2).unwrap();
    s.conversation_restart(
        id,
        &New {
            folder: "/third".into(),
            ..moved
        },
    )
    .unwrap();
    assert_eq!(s.conversation(id).unwrap().unwrap().folder, "/other");
}

#[test]
fn past_the_cap_the_one_left_alone_longest_goes() {
    let mut s = store("conv-cap");
    let oldest = s.conversation_new(&new("old"), 0).unwrap();
    s.conversation_say(oldest, "you", "old", &[], 0).unwrap();
    for i in 1..=KEEP {
        s.conversation_new(&new("n"), i).unwrap();
    }
    assert!(s.conversation(oldest).unwrap().is_none());
    assert!(s.conversation_messages(oldest).unwrap().is_empty());
    assert_eq!(s.conversations(u32::MAX).unwrap().len() as i64, KEEP);
}

#[test]
fn search_finds_words_said_once_per_conversation_with_an_excerpt() {
    let mut s = store("conv-search");
    let a = s.conversation_new(&new("a"), 0).unwrap();
    s.conversation_say(a, "you", "How do I fix the Updater channel?", &[], 1)
        .unwrap();
    s.conversation_say(a, "zeca", "The updater reads its channel from Settings.", &[], 2)
        .unwrap();
    let b = s.conversation_new(&new("b"), 3).unwrap();
    s.conversation_say(b, "you", "100% sure_thing", &[], 4).unwrap();
    s.conversation_say(b, "error", "updater failed", &[], 5).unwrap();
    let hits = s.conversation_search("updater", 10).unwrap();
    assert_eq!(hits.len(), 1, "one conversation, once; errors are not searched");
    assert_eq!(hits[0].id, a);
    assert!(hits[0].excerpt.contains("updater reads"), "{}", hits[0].excerpt);
    // LIKE's own wildcards are taken as plain characters.
    assert_eq!(s.conversation_search("0%", 10).unwrap()[0].id, b);
    assert!(
        s.conversation_search("sur_", 10).unwrap().is_empty(),
        "_ is not a wildcard"
    );
    assert_eq!(s.conversation_search("e_th", 10).unwrap()[0].id, b);
    assert!(
        s.conversation_search("x", 10).unwrap().is_empty(),
        "one letter is not a search"
    );
    let long = format!("{} needle {}", "a ".repeat(80), "b ".repeat(80));
    let e = excerpt(&long, "needle");
    assert!(e.starts_with('…') && e.ends_with('…') && e.contains("needle"));
    assert!(e.chars().count() < 120);
    assert_eq!(excerpt("caf\u{e9} caf\u{e9}", "zz"), "caf\u{e9} caf\u{e9}");
}

#[test]
fn a_pinned_conversation_outlives_the_cap_and_archiving_unpins_it() {
    let mut s = store("conv-pin");
    let kept = s.conversation_new(&new("kept"), 0).unwrap();
    s.conversation_mark(kept, Some(true), None).unwrap();
    for i in 1..=KEEP {
        s.conversation_new(&new("n"), i).unwrap();
    }
    let c = s
        .conversation(kept)
        .unwrap()
        .expect("a pinned one is never pruned");
    assert!(c.pinned && !c.archived);
    assert_eq!(c.updated_ms, 0, "marking does not count as using it");
    s.conversation_mark(kept, None, Some(true)).unwrap();
    let c = s.conversation(kept).unwrap().unwrap();
    assert!(c.archived && !c.pinned);
    s.conversation_mark(kept, None, Some(false)).unwrap();
    assert!(!s.conversation(kept).unwrap().unwrap().archived);
}
#[test]
fn a_conversation_keeps_its_exact_profile_after_edits_restart_and_reopen() {
    use crate::profiles::{Profile, Snapshot, Source};
    let dir = crate::temp("conv-profile");
    let mut s = Store::open(&dir).unwrap();
    let mut profile = s
        .agent_profile_save(&Profile {
            id: 0,
            revision: 0,
            title: "My developer".into(),
            instructions: "Original instructions".into(),
            preset: "developer".into(),
            preset_revision: 1,
            species: "atratus".into(),
            look: "none".into(),
            about: "Description".into(),
            skills: vec![crate::profiles::SkillSnapshot {
                id: "verify-change".into(),
                revision: 1,
                title: "Verify the change".into(),
                about: String::new(),
                content: "Run focused checks".into(),
                files: Vec::new(),
            }],
        })
        .unwrap();
    let pinned = Snapshot::from(profile.clone());
    let request = New {
        profile: Some(pinned.clone()),
        ..new("A specialist conversation")
    };
    let id = s.conversation_new(&request, 1).unwrap();
    profile.title = "Edited name".into();
    profile.instructions = "Edited instructions".into();
    profile.species = "vultur".into();
    profile.look = "crown".into();
    profile.skills.clear();
    let edited = s.agent_profile_save(&profile).unwrap();
    assert_eq!(edited.revision, 2);
    assert_eq!(
        s.agent_profile_revision(profile.id, 1)
            .unwrap()
            .unwrap()
            .instructions,
        "Original instructions"
    );
    assert_eq!(s.conversation(id).unwrap().unwrap().profile, Some(pinned.clone()));
    assert_eq!(
        s.agent_profile_revision(profile.id, 1).unwrap().unwrap().skills,
        pinned.skills
    );
    s.conversation_restart(
        id,
        &New {
            folder: "/another".into(),
            ..request.clone()
        },
    )
    .unwrap();
    assert!(s.conversation_restart(id, &new("Zeca")).is_err());
    assert!(
        s.conversation_restart(
            id,
            &New {
                profile: Some(Snapshot::from(edited)),
                ..request.clone()
            }
        )
        .is_err()
    );
    assert!(
        s.conversation_new(
            &New {
                frozen: Some("Zeca private memory".into()),
                ..request.clone()
            },
            2
        )
        .is_err()
    );
    let mut changed_skill = pinned.clone();
    changed_skill.skills[0].content = "Different content".into();
    assert!(
        s.conversation_new(
            &New {
                profile: Some(changed_skill),
                ..new("Forged skill")
            },
            2
        )
        .is_err()
    );
    let mut forged = pinned.clone();
    forged.instructions = "Forged revision".into();
    assert!(
        s.conversation_new(
            &New {
                profile: Some(forged),
                ..new("Forged")
            },
            2
        )
        .is_err()
    );
    let mut missing = pinned.clone();
    missing.source = Source::Custom {
        id: profile.id,
        revision: 999,
    };
    assert!(
        s.conversation_new(
            &New {
                profile: Some(missing),
                ..new("Missing")
            },
            2
        )
        .is_err()
    );
    assert!(
        s.conn
            .execute("UPDATE conversations SET profile=NULL WHERE id=?1", [id.0])
            .is_err()
    );
    assert_eq!(
        s.conversations(50).unwrap().len(),
        1,
        "Failed binding does not create a partial conversation"
    );
    s.conversation_save(id, Some("session-1"), None, None, 3).unwrap();
    s.conversation_rename(id, "Renamed").unwrap();
    drop(s);
    let mut s = Store::open(&dir).unwrap();
    assert_eq!(s.conversation(id).unwrap().unwrap().profile, Some(pinned));
    s.conversation_delete(id).unwrap();
    assert!(s.conversation(id).unwrap().is_none());
    assert_eq!(
        s.agent_profiles().unwrap().len(),
        1,
        "Deleting a conversation preserves the user profile"
    );
}

#[test]
fn preset_snapshots_are_retained_and_corrupt_snapshots_never_fall_back_to_zeca() {
    use crate::profiles::{Snapshot, Source};
    let dir = crate::temp("conv-preset-profile");
    let mut s = Store::open(&dir).unwrap();
    let preset = Snapshot {
        source: Source::Preset {
            id: "reviewer".into(),
            revision: 1,
        },
        title: "Reviewer".into(),
        about: "Review changes".into(),
        instructions: "Review the changes".into(),
        species: "gypaetus".into(),
        look: "none".into(),
        skills: vec![],
    };
    let legacy = s.conversation_new(&new("Zeca"), 1).unwrap();
    assert!(s.conversation(legacy).unwrap().unwrap().profile.is_none());
    let id = s
        .conversation_new(
            &New {
                profile: Some(preset.clone()),
                ..new("Review")
            },
            2,
        )
        .unwrap();
    assert_eq!(s.conversation(id).unwrap().unwrap().profile, Some(preset));
    s.conn.execute("INSERT INTO conversations(engine,folder,title,settings,created_ms,updated_ms,profile) VALUES('claude','','Broken','isolated',3,3,'{}')",[]).unwrap();
    let broken = ConversationId(s.conn.last_insert_rowid());
    assert!(s.conversation(broken).is_err());
    assert!(s.conversations(50).is_err());
    s.conversation_delete(broken).unwrap();
    s.clear_all(&dir).unwrap();
    assert!(s.conversations(50).unwrap().is_empty());
}
#[test]
fn adding_profile_snapshots_preserves_legacy_conversation_context() {
    let dir = crate::temp("conv-profile-migration");
    let s = Store::connect(&dir).unwrap();
    for sql in &crate::MIGRATIONS[..30] {
        s.conn.execute_batch(sql).unwrap();
    }
    s.conn.pragma_update(None, "user_version", 30).unwrap();
    s.conn
        .execute(
            "INSERT INTO conversations(id,engine,folder,title,settings,created_ms,updated_ms,frozen,session)
        VALUES(1,'claude','','Legacy','isolated',1,2,'original frozen context','legacy-session')",
            [],
        )
        .unwrap();
    drop(s);
    let s = Store::open(&dir).unwrap();
    let legacy = s.conversation(ConversationId(1)).unwrap().unwrap();
    assert!(legacy.profile.is_none());
    assert_eq!(legacy.frozen.as_deref(), Some("original frozen context"));
    assert_eq!(legacy.session.as_deref(), Some("legacy-session"));
}

#[test]
fn a_reply_keeps_the_engine_that_wrote_it_after_a_switch() {
    let mut s = store("conv-line-engine");
    let id = s.conversation_new(&new("Which engine?"), 1).unwrap();
    s.conversation_say(id, "zeca", "From Claude.", &[], 2).unwrap();
    s.conversation_switch_engine(id, "codex", None, None).unwrap();
    s.conversation_say(id, "zeca", "From Codex.", &[], 3).unwrap();
    let engines: Vec<_> = s
        .conversation_messages(id)
        .unwrap()
        .into_iter()
        .map(|m| m.engine)
        .collect();
    assert_eq!(engines, [Some("claude".to_string()), Some("codex".to_string())]);
}
