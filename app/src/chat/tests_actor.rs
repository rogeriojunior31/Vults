//! Unit tests for `ActorId`, `SessionSlot` monotonic `seq`, draft/queue atomicity, and `ChatHost`.

use std::sync::Arc;

use vults_chat::{Approver, Provider};
use vults_store::conversations::ConversationId;

use super::actor::{ActorId, ChatHost, ChatState, Draft, Live, Queued, SessionSlot};
use super::routing::busy_folders;
#[cfg(target_os = "linux")]
use super::routing::front;
#[cfg(target_os = "linux")]
use crate::settings::SettingsState;

#[test]
fn actor_id_serializes_with_kind_and_profile_tag() {
    let zeca = serde_json::to_value(ActorId::Zeca).unwrap();
    assert_eq!(zeca, serde_json::json!({ "kind": "zeca" }));
    assert_eq!(serde_json::from_value::<ActorId>(zeca).unwrap(), ActorId::Zeca);

    let spec = serde_json::to_value(ActorId::Specialist("developer".into())).unwrap();
    assert_eq!(
        spec,
        serde_json::json!({ "kind": "specialist", "profile": "developer" })
    );
    assert_eq!(
        serde_json::from_value::<ActorId>(spec).unwrap(),
        ActorId::Specialist("developer".into())
    );
}

#[test]
fn session_slot_seq_increments_monotonically_on_every_mutation() {
    let state = ChatState::new();
    assert_eq!(state.actor(), ActorId::Zeca);
    let s0 = state.seq();
    assert_eq!(s0, 0);

    state.set_saved(Some(ConversationId(10)));
    let s1 = state.seq();
    assert!(s1 > s0);

    state.live(|l| l.busy = true);
    let s2 = state.seq();
    assert!(s2 > s1);

    state
        .mutate_slot(|slot| {
            slot.draft.text = "hello".into();
        })
        .unwrap();
    let s3 = state.seq();
    assert!(s3 > s2);

    state.set_current(None);
    let s4 = state.seq();
    assert!(s4 > s3);
    assert_eq!(state.generation(), 2);

    // Failed mutations leave seq unchanged.
    let err = state.try_mutate_slot(|slot| {
        slot.check_generation(1)?;
        Ok(())
    });
    assert!(err.is_err());
    assert_eq!(state.seq(), s4);
}

#[test]
fn draft_queue_taking_is_atomic_and_rejects_stale_generation() {
    let mut slot = SessionSlot::new(ActorId::Zeca);
    slot.draft.queued = vec![
        Queued {
            text: "first".into(),
            ..Queued::default()
        },
        Queued {
            text: "second".into(),
            ..Queued::default()
        },
    ];
    let generation = slot.generation;
    assert!(slot.take_queued(generation + 1).is_err());
    assert_eq!(slot.draft.queued.len(), 2);
    assert_eq!(slot.seq, 0);

    let (first, after_first) = slot.take_queued(generation).unwrap().unwrap();
    assert_eq!(first.text, "first");
    assert_eq!(after_first.queued.len(), 1);
    assert_eq!(slot.seq, 1);

    let (second, after_second) = slot.take_queued(generation).unwrap().unwrap();
    assert_eq!(second.text, "second");
    assert!(after_second.queued.is_empty());
    assert_eq!(slot.seq, 2);

    assert!(slot.take_queued(generation).unwrap().is_none());
    assert_eq!(slot.seq, 2);
}

/// R7: a card a conversation behind the front waits on is shown in Recent, and opening that
/// conversation brings the card back to the front, still open for the user's answer.
#[test]
fn a_card_behind_the_front_is_marked_and_comes_back_answerable() {
    let host = ChatHost::new();
    let first = host.front();
    first.set_current(Some(ConversationId(7)));
    first.live(|l| l.busy = true);
    let mut answer = first.waiting.wait("r1", "Bash", "Bash · rm -rf build");
    let fresh = host.ready(first.generation()).unwrap();
    assert!(fresh.waiting.shown().is_empty(), "the front shows none of it");
    assert_eq!(host.waiting(), vec![ConversationId(7)]);
    assert_eq!(host.running(), vec![ConversationId(7)]);
    let back = host.bring(ConversationId(7)).unwrap();
    assert!(host.is_front(&back));
    let shown = host.front().waiting.shown();
    assert_eq!(shown.len(), 1);
    assert_eq!((shown[0].id.as_str(), shown[0].tool.as_str()), ("r1", "Bash"));
    assert!(matches!(
        answer.try_recv(),
        Err(tokio::sync::oneshot::error::TryRecvError::Empty)
    ));
    assert!(host.waiting().is_empty(), "in front, it is no longer behind");
}

/// R7: a conversation still replying goes on behind the next one, comes back as it is, and
/// leaves once its turn ended; a first message not saved yet still waits.
#[test]
fn a_replying_conversation_goes_on_behind_and_comes_back() {
    let host = ChatHost::new();
    let first = host.front();
    let same = host.ready(first.generation()).unwrap();
    assert!(Arc::ptr_eq(&same.0, &first.0));
    first.live(|l| l.busy = true);
    assert!(Arc::ptr_eq(&host.ready(first.generation()).unwrap().0, &first.0));
    first.set_current(Some(ConversationId(7)));
    let fresh = host.ready(first.generation()).unwrap();
    assert!(!Arc::ptr_eq(&fresh.0, &first.0));
    assert!(host.is_front(&fresh) && !host.is_front(&first));
    assert_eq!(host.running(), vec![ConversationId(7)]);
    assert_eq!(host.all().len(), 2);
    assert!(host.ready(first.generation()).is_err());
    let back = host.bring(ConversationId(7)).unwrap();
    assert!(Arc::ptr_eq(&back.0, &first.0) && host.is_front(&first));
    assert!(host.running().is_empty());
    assert_eq!(host.all().len(), 1);
    let other = host.ready(first.generation()).unwrap();
    first.live(|l| l.busy = false);
    host.settle(&first);
    assert!(host.running().is_empty() && host.is_front(&other));
}

/// Section 4, step 8: a turn running behind is seen with its folder by any other conversation,
/// never by its own.
#[test]
fn a_turn_running_elsewhere_is_seen_with_its_folder() {
    let host = ChatHost::new();
    let first = host.front();
    first.set_current(Some(ConversationId(3)));
    let repo = std::env::temp_dir().join("vults-guard-repo");
    first.live(|l| {
        l.busy = true;
        l.folder = Some(repo.clone());
    });
    let second = host.ready(first.generation()).unwrap();
    assert!(
        busy_folders(&host.all(), Some(&first)).is_empty(),
        "never its own turn"
    );
    assert_eq!(busy_folders(&host.all(), Some(&second)), vec![repo.clone()]);
    assert_eq!(busy_folders(&host.all(), None), vec![repo]);
    first.live(|l| l.busy = false);
    assert!(
        busy_folders(&host.all(), Some(&second)).is_empty(),
        "an ended turn holds nothing"
    );
}

#[test]
fn navigation_never_waits_for_a_turn_or_accepts_an_obsolete_source() {
    let state = ChatState::new();
    state.set_current(Some(ConversationId(42)));
    state
        .mutate_slot(|s| s.draft.text = "Retain this draft".into())
        .unwrap();
    let generation = state.generation();
    let running = state.chat.try_lock().unwrap();
    assert_eq!(state.navigation(generation).err().unwrap(), "Chat is busy.");
    assert_eq!(state.current(), Some(ConversationId(42)));
    assert_eq!(
        state.read_slot(|s| s.draft.text.clone()).unwrap(),
        "Retain this draft"
    );
    drop(running);
    state.set_current(Some(ConversationId(43)));
    state
        .mutate_slot(|s| s.draft.text = "The newer source".into())
        .unwrap();
    assert!(state.navigation(generation).is_err());
    assert_eq!(state.current(), Some(ConversationId(43)));
    assert_eq!(
        state.read_slot(|s| s.draft.text.clone()).unwrap(),
        "The newer source"
    );
    assert!(state.navigation(state.generation()).is_ok());
}

#[test]
fn sends_stay_bound_across_empty_reset_open_and_first_save() {
    let state = ChatState::new();
    let initial = state.generation();
    assert!(state.check_generation(initial).is_ok());
    state.set_saved(Some(ConversationId(42)));
    assert!(state.check_generation(initial).is_ok());
    state.set_current(None);
    assert!(state.check_generation(initial).is_err());
    let empty = state.generation();
    state.set_current(None);
    assert!(state.check_generation(empty).is_err());
    let second_empty = state.generation();
    state.set_current(Some(ConversationId(42)));
    assert!(state.check_generation(second_empty).is_err());
    let opened = state.generation();
    state.set_current(Some(ConversationId(42)));
    assert!(state.check_generation(opened).is_err());
}

#[test]
fn draft_roundtrip_keeps_multiline_text_files_and_context() {
    let draft = Draft {
        text: "Review this change\nThen run its tests".into(),
        files: vec!["/inbox/change.patch".into()],
        folder: Some("/project".into()),
        provider: Some(Provider::Codex),
        mentions: vec![crate::mentions::Mention {
            token: "@\"site\"".into(),
            target: crate::mentions::Target::Session {
                agent: "codex".into(),
                id: "exact-session".into(),
            },
        }],
        queued: vec![Queued {
            text: "Then update the docs".into(),
            ..Queued::default()
        }],
        ..Draft::default()
    };
    draft.validate().unwrap();
    let restored: Draft = serde_json::from_str(&serde_json::to_string(&draft).unwrap()).unwrap();
    assert_eq!(restored.queued.len(), 1, "the queue is kept with the draft");
    assert_eq!(restored.queued[0].text, "Then update the docs");
    assert_eq!(restored.text, draft.text);
    assert_eq!(restored.files, draft.files);
    assert_eq!(restored.folder, draft.folder);
    assert_eq!(restored.provider, draft.provider);
    assert_eq!(restored.mentions, draft.mentions);
    let old: Draft =
        serde_json::from_str(r#"{"text":"old draft","files":[],"folder":null,"provider":null}"#).unwrap();
    assert!(old.mentions.is_empty());
    assert!(
        old.queued.is_empty(),
        "a draft from before the queue reads with none"
    );
    assert!(
        Draft {
            queued: vec![Queued::default(); 21],
            ..Draft::default()
        }
        .validate()
        .is_err(),
        "the queue is bounded"
    );
    assert!(
        Draft {
            text: "x".repeat(1024 * 1024 + 1),
            ..Draft::default()
        }
        .validate()
        .is_err()
    );
    assert!(
        Draft {
            files: vec!["file".into(); 257],
            ..Draft::default()
        }
        .validate()
        .is_err()
    );
}

#[test]
fn a_turn_saves_its_activity_and_words_in_the_order_they_came() {
    use vults_chat::activity::Event;
    let start = |id: &str| Event::Start {
        id: id.into(),
        tool: "Bash".into(),
        detail: "ls".into(),
    };
    let mut live = Live::default();
    live.say("Let me look. ");
    live.note(&start("a"));
    live.say("Found it. ");
    live.note(&Event::End {
        id: "a".into(),
        ok: true,
    });
    live.note(&start("b"));
    live.say("Done.");
    let who: Vec<&str> = live.lines().iter().map(|(w, _)| *w).collect();
    assert_eq!(who, ["zeca", "activity", "zeca", "activity", "zeca"]);
    assert_eq!(live.lines()[2].1, "Found it. ");
    assert_eq!(
        live.text, "Let me look. Found it. Done.",
        "the whole reply stays for the live view"
    );
    assert!(!live.activity.is_empty());
    assert_eq!(live.segments[1].0.tools[0].ok, Some(true));
}

#[cfg(target_os = "linux")]
#[test]
fn voice_handoff_rechecks_opt_in_draft_ticket_and_never_queues() {
    use tauri::Manager;
    let app = tauri::test::mock_app();
    app.manage(SettingsState(std::sync::Mutex::new(
        crate::settings::Settings::default(),
    )));
    app.manage(ChatHost::new());
    let ticket = crate::dictation::worker::Ticket::test_command();
    let origin = super::routing::Origin::Voice(ticket.clone(), front(app.handle()).generation());
    assert!(origin.check(app.handle()).is_err(), "No implicit model grant");
    let settings = app.state::<SettingsState>();
    settings.0.lock().unwrap().dictation_command_chat = true;
    assert!(origin.check(app.handle()).is_ok());
    let chat = front(app.handle());
    let reserved = origin.reserve(&chat).unwrap().unwrap();
    assert!(
        origin.reserve(&chat).is_err(),
        "A busy Chat cannot queue a voice turn"
    );
    drop(reserved);
    for draft in [
        Draft {
            text: "unfinished".into(),
            ..Draft::default()
        },
        Draft {
            files: vec!["/inbox/file".into()],
            ..Draft::default()
        },
        serde_json::from_value::<Draft>(serde_json::json!({
            "text":"", "files":[], "folder":null,"provider":null,
            "mentions":[{"token":"@api", "target":{"kind":"session", "agent":"codex", "id":"a"}}]
        }))
        .unwrap(),
    ] {
        chat.mutate_slot(|s| s.draft = draft).unwrap();
        assert!(
            origin.check(app.handle()).is_err(),
            "Never inherit a composer draft"
        );
    }
    chat.mutate_slot(|s| s.draft = Draft::default()).unwrap();
    settings.0.lock().unwrap().zeca = false;
    assert!(origin.check(app.handle()).is_err());
    settings.0.lock().unwrap().zeca = true;
    settings.0.lock().unwrap().dictation_commands = false;
    assert!(origin.check(app.handle()).is_err());
    settings.0.lock().unwrap().dictation_commands = true;
    assert!(origin.check(app.handle()).is_ok());
    chat.set_current(None);
    assert!(
        origin.check(app.handle()).is_err(),
        "An identical empty composer is a different recipient generation"
    );
    let origin = super::routing::Origin::Voice(ticket.clone(), chat.generation());
    assert!(origin.check(app.handle()).is_ok());
    ticket.test_cancel();
    assert!(
        origin.check(app.handle()).is_err(),
        "A later grant cannot revive a cancelled ticket"
    );
    assert!(!chat.read_slot(|s| s.live.busy).unwrap());
    assert_eq!(chat.current(), None);
}

#[cfg(target_os = "linux")]
#[test]
fn voice_preflight_keeps_the_selected_folder_and_rejects_changed_sources() {
    let state = ChatState::new();
    let expected = Draft {
        folder: Some("/work/api".into()),
        provider: Some(Provider::Codex),
        ..Draft::default()
    };
    state.mutate_slot(|s| s.draft = expected.clone()).unwrap();
    assert!(super::routing::check_voice_source(&state, &expected, Provider::Codex).is_ok());
    assert!(super::routing::check_voice_source(&state, &expected, Provider::Claude).is_err());
    state
        .mutate_slot(|s| s.draft.folder = Some("/work/web".into()))
        .unwrap();
    assert!(super::routing::check_voice_source(&state, &expected, Provider::Codex).is_err());
    state.mutate_slot(|s| s.draft = expected.clone()).unwrap();
    state
        .mutate_slot(|s| s.draft.provider = Some(Provider::Claude))
        .unwrap();
    assert!(super::routing::check_voice_source(&state, &expected, Provider::Codex).is_err());
}

#[test]
fn companion_actions_reject_stale_sources_and_specialist_ownership() {
    use vults_store::profiles::{Snapshot, Source};
    let state = ChatState::new();
    let generation = state.generation();
    let held = state.companion_command(generation, None).unwrap();
    assert!(
        state.chat.try_lock().is_err(),
        "Keep the recipient until the action completes"
    );
    assert!(
        state.companion_command(generation, None).is_err(),
        "Do not queue local actions"
    );
    drop(held);
    state.set_current(None);
    assert!(state.companion_command(generation, None).is_err());
    assert!(state.check_companion(generation).is_err());
    let generation = state.generation();
    let profile = Snapshot {
        source: Source::Preset {
            id: "developer".into(),
            revision: 1,
        },
        title: "Developer".into(),
        about: "Description".into(),
        instructions: "Pinned instructions".into(),
        species: "atratus".into(),
        look: "none".into(),
        skills: vec![],
    };
    let dir = std::env::temp_dir();
    *state.chat.try_lock().unwrap() = vults_chat::Chat::resume(
        Provider::Claude,
        vults_agents::driver::Spec::in_dir(dir.clone()),
        Some("retained-session".into()),
        None,
        None,
    );
    assert!(state.chat.try_lock().unwrap().started());
    assert!(state.companion_command(generation, dir.to_str()).is_ok());
    assert!(
        state
            .companion_command(generation, Some("/different-project"))
            .is_err()
    );
    state.set_profile(Some(profile.clone()));
    assert!(state.companion_command(generation, None).is_err());
    assert!(state.check_companion(generation).is_err());
    state.set_profile(None);
    *state.chat.try_lock().unwrap() = vults_chat::Chat::specialist(
        vults_agents::driver::Spec::in_dir(std::env::temp_dir()),
        None,
        profile.instructions.into(),
    )
    .unwrap();
    assert!(
        state.companion_command(generation, None).is_err(),
        "Inconsistent metadata never grants companion access"
    );
}

#[test]
fn a_specialists_resume_goes_to_its_own_windows_and_waits_for_no_zeca() {
    use super::routing::Origin;
    let zeca = Origin::Resume(3, None);
    let specialist = Origin::Resume(3, Some("developer".into()));
    assert_eq!(zeca.specialist_profile(), None);
    assert_eq!(specialist.specialist_profile(), Some("developer"));
    assert_eq!(specialist.label(), "resume");
    // Neither queues behind a running turn: the user went on, and a resume has nothing to add.
    let state = ChatState::new_with_actor(ActorId::Specialist("developer".into()));
    let held = state.chat.try_lock().unwrap();
    assert!(specialist.reserve(&state).is_err());
    assert!(zeca.reserve(&state).is_err());
    drop(held);
}
