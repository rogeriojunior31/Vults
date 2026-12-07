//! Unit tests for specialist runtime isolation, choices, handoffs, and wire status.

use std::sync::Arc;

use tokio::sync::oneshot;
use vults_chat::{Chat, Provider, providers};
use vults_store::conversations::{self, ConversationId};
use vults_store::profiles::{ExecutionDefaults, ProfileState, SkillSnapshot, Snapshot, Source};

use super::actor::{ChatState, SpecialistChatState};
use super::engine_ops::{fallback_said, new_conversation, restore_conversation};
use super::handoff_ops::Handoff;
use super::history_ops::{history_owner, opened, opened_specialist};
use super::models_ops::Engines;
use super::routing::wire_end;
use super::specialist_defaults::{
    api_companion_tools_enabled, best_defaults, check_specialist_state, specialist_brief,
    specialist_from_defaults, specialist_project, turn_profile, zeca_switch_blocks_turn,
};
use super::specialist_ops::{
    SpecialistReset, choice_editable, install_specialist_choice, specialist_conversation_view,
    specialist_current_view,
};
use super::waiting::Asked;
use crate::paths;

#[test]
fn a_specialists_turn_ends_as_its_stream_said() {
    use vults_core::specialist::End;
    assert_eq!(
        wire_end(true, Some("x".into())),
        End::Stopped,
        "Stop is the user's own"
    );
    assert_eq!(
        wire_end(false, Some("Overloaded".into())),
        End::Failed(Some("Overloaded".into()))
    );
    assert_eq!(wire_end(false, None), End::Done);
}

#[test]
fn specialist_archive_blocks_new_turns_with_every_executor() {
    let mut state = ProfileState::default();
    assert!(check_specialist_state(&state).is_ok());
    for defaults in [
        ExecutionDefaults::Codex {
            model: Some("test-model".into()),
            effort: None,
        },
        ExecutionDefaults::Api {
            provider: "ollama".into(),
            model: None,
        },
    ] {
        state.defaults = defaults;
        assert!(check_specialist_state(&state).is_ok());
    }
    state.archived = true;
    assert!(check_specialist_state(&state).is_err());
    state.archived = false;
    assert!(check_specialist_state(&state).is_ok());
}

#[test]
fn a_specialist_with_no_model_runs_the_best_one_and_moves_to_codex_when_claude_is_not_ready() {
    let engines = |claude, codex| Engines {
        claude,
        codex,
        ..Engines::default()
    };
    let open = ExecutionDefaults::Claude {
        model: None,
        effort: None,
    };
    for ready in [None, Some(engines("signed-in", "signed-in"))] {
        assert_eq!(
            best_defaults(&open, ready.as_ref()),
            ExecutionDefaults::Claude {
                model: Some("opus".into()),
                effort: Some("high".into())
            }
        );
    }
    for claude in ["missing", "installed"] {
        assert_eq!(
            best_defaults(&open, Some(&engines(claude, "signed-in"))),
            ExecutionDefaults::Codex {
                model: None,
                effort: Some("high".into())
            }
        );
    }
    assert!(matches!(
        best_defaults(&open, Some(&engines("missing", "missing"))),
        ExecutionDefaults::Claude { .. }
    ));
    let named = ExecutionDefaults::Claude {
        model: Some("sonnet".into()),
        effort: Some("low".into()),
    };
    assert_eq!(
        best_defaults(&named, Some(&engines("missing", "signed-in"))),
        named
    );
    let codex = ExecutionDefaults::Codex {
        model: Some("gpt-x".into()),
        effort: None,
    };
    assert_eq!(
        best_defaults(&codex, None),
        ExecutionDefaults::Codex {
            model: Some("gpt-x".into()),
            effort: Some("high".into())
        }
    );
}

#[test]
fn a_lost_specialist_session_goes_on_only_from_its_own_record() {
    let profile = Snapshot {
        source: Source::Preset {
            id: "developer".into(),
            revision: 1,
        },
        title: "Developer".into(),
        about: "Description".into(),
        instructions: "PINNED_ONLY".into(),
        species: "atratus".into(),
        look: "none".into(),
        skills: Vec::new(),
    };
    let chat = Chat::new(Provider::Claude, paths::chat_dir());
    let directory = std::env::temp_dir().join(format!("vults-lost-specialist-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&directory);
    let mut store = vults_store::Store::open(&directory).unwrap();
    let own = store
        .conversation_new(&new_conversation(&chat, "Review", &[], Some(profile.clone())), 1)
        .unwrap();
    let zeca = store
        .conversation_new(&new_conversation(&chat, "Hello", &[], None), 1)
        .unwrap();
    let line = |who: &str, text: &str| conversations::Message {
        who: who.into(),
        text: text.into(),
        files: Vec::new(),
        ms: 1,
        engine: None,
    };
    let lines = [
        line("you", "Review"),
        line("zeca", "Looks fine"),
        line("you", "And now?"),
    ];
    let record = store.conversation(own).unwrap().unwrap();
    assert_eq!(
        fallback_said(Some(&profile), Some(&record), &lines, "And now?"),
        Some(vec![
            ("you".into(), "Review".into()),
            ("zeca".into(), "Looks fine".into())
        ])
    );
    let companion = store.conversation(zeca).unwrap().unwrap();
    assert_eq!(fallback_said(Some(&profile), Some(&companion), &lines, ""), None);
    let other = Snapshot {
        instructions: "OTHER".into(),
        ..profile.clone()
    };
    assert_eq!(fallback_said(Some(&other), Some(&record), &lines, ""), None);
    assert_eq!(fallback_said(None, Some(&record), &lines, ""), None);
    assert_eq!(fallback_said(Some(&profile), None, &lines, ""), None);
    assert!(fallback_said(None, Some(&companion), &lines, "").is_some());
    drop(store);
    let _ = std::fs::remove_dir_all(&directory);
}

#[test]
fn specialist_api_resume_pins_provider_model_messages_and_profile() {
    let profile = Snapshot {
        source: Source::Preset {
            id: "developer".into(),
            revision: 1,
        },
        title: "Developer".into(),
        about: "Description".into(),
        instructions: "PINNED_ONLY".into(),
        species: "atratus".into(),
        look: "none".into(),
        skills: Vec::new(),
    };
    let dir = std::env::temp_dir();
    let defaults = ExecutionDefaults::Api {
        provider: "ollama".into(),
        model: Some("local-model".into()),
    };
    let chat = specialist_from_defaults(&profile, &defaults, paths::chat_dir(), Some("other-model")).unwrap();
    assert_eq!(chat.api().0.id, "ollama");
    assert_eq!(chat.api().1, "local-model");
    assert!(chat.frozen().is_none());
    let directory = std::env::temp_dir().join(format!("vults-specialist-api-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&directory);
    let mut store = vults_store::Store::open(&directory).unwrap();
    let id = store
        .conversation_new(&new_conversation(&chat, "Hello", &[], Some(profile.clone())), 1)
        .unwrap();
    store
        .conversation_save(
            id,
            None,
            Some(r#"[{"role":"user","content":"own"},{"role":"assistant","content":"answer"}]"#),
            None,
            2,
        )
        .unwrap();
    let record = store.conversation(id).unwrap().unwrap();
    let (restored, pinned) = restore_conversation(
        &record,
        vults_agents::driver::Spec::in_dir(paths::chat_dir()),
        Some((providers::find("ollama").unwrap(), "local-model".into())),
    )
    .unwrap();
    assert!(restored.started());
    assert_eq!(pinned, Some(profile.clone()));
    assert_eq!(
        turn_profile(&restored, Some(&record), Some(&profile)).unwrap(),
        Some(profile)
    );
    let mut changed = record.clone();
    changed.engine = "api:openai".into();
    assert!(turn_profile(&restored, Some(&changed), pinned.as_ref()).is_err());
    changed = record.clone();
    changed.frozen = Some("PRIVATE".into());
    assert!(
        restore_conversation(
            &changed,
            vults_agents::driver::Spec::in_dir(dir.clone()),
            Some((providers::find("ollama").unwrap(), "local-model".into()))
        )
        .is_err()
    );
    assert!(specialist_project(Some("relative"), &ExecutionDefaults::default(), false, &dir).is_err());
    assert!(
        specialist_project(
            Some("/nonexistent-vults-project"),
            &ExecutionDefaults::default(),
            false,
            &dir
        )
        .is_err()
    );
    let canonical = paths::simplified(std::fs::canonicalize(&dir).unwrap());
    assert_eq!(
        specialist_project(dir.to_str(), &ExecutionDefaults::default(), false, &dir).unwrap(),
        canonical
    );
    assert!(specialist_project(Some("/"), &ExecutionDefaults::default(), true, &canonical).is_err());
    assert!(specialist_project(dir.to_str(), &defaults, false, &dir).is_err());
    assert!(
        specialist_from_defaults(
            pinned.as_ref().unwrap(),
            &ExecutionDefaults::Api {
                provider: "unknown".into(),
                model: Some("model".into())
            },
            dir,
            None
        )
        .is_err()
    );
    drop(store);
    std::fs::remove_dir_all(directory).unwrap();
}

#[test]
fn conversation_choices_preserve_the_draft_and_profile_and_fence_old_actions() {
    let profile = Snapshot {
        source: Source::Preset {
            id: "developer".into(),
            revision: 1,
        },
        title: "Developer".into(),
        about: "Description".into(),
        instructions: "Pinned".into(),
        species: "atratus".into(),
        look: "none".into(),
        skills: Vec::new(),
    };
    let defaults = ExecutionDefaults::Codex {
        model: Some("codex-test-model".into()),
        effort: Some("high".into()),
    };
    let codex = specialist_from_defaults(&profile, &defaults, paths::chat_dir(), None).unwrap();
    assert_eq!(codex.provider(), Provider::Codex);
    let grok = ExecutionDefaults::Grok {
        model: None,
        effort: None,
    };
    assert_eq!(
        best_defaults(&grok, None),
        grok,
        "Grok Build keeps its own default model"
    );
    let grok = specialist_from_defaults(&profile, &grok, paths::chat_dir(), None).unwrap();
    assert_eq!(grok.provider(), Provider::Acp("grok"));
    let directory = std::env::temp_dir().join(format!("vults-codex-profile-resume-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&directory);
    let mut store = vults_store::Store::open(&directory).unwrap();
    let record = new_conversation(&codex, "Codex question", &[], Some(profile.clone()));
    assert_eq!(record.engine, "codex");
    assert_eq!(record.profile, Some(profile.clone()));
    let id = store.conversation_new(&record, 1).unwrap();
    store
        .conversation_save(id, Some("codex-profile-thread"), None, None, 2)
        .unwrap();
    let saved = store.conversation(id).unwrap().unwrap();
    let (restored, pinned) = restore_conversation(
        &saved,
        vults_agents::driver::Spec::in_dir(paths::chat_dir()),
        None,
    )
    .unwrap();
    assert_eq!(restored.provider(), Provider::Codex);
    assert_eq!(restored.session().as_deref(), Some("codex-profile-thread"));
    assert_eq!(pinned, Some(profile.clone()));
    assert_eq!(
        restored.specialist_brief(),
        Some(specialist_brief(&profile).as_str())
    );
    drop(store);
    std::fs::remove_dir_all(directory).unwrap();
    let state = ChatState::specialist(&profile).unwrap();
    state
        .mutate_slot(|s| s.draft.text = "Keep my words".into())
        .unwrap();
    let choice = ExecutionDefaults::Api {
        provider: "ollama".into(),
        model: Some("local-model".into()),
    };
    let fresh = specialist_from_defaults(&profile, &choice, paths::chat_dir(), None).unwrap();
    let generation = state.generation();
    let mut chat = state.chat.try_lock().unwrap();
    install_specialist_choice(&state, &mut chat, fresh, Some(choice.clone()), generation).unwrap();
    assert_eq!(state.profile().unwrap(), Some(profile.clone()));
    assert_eq!(
        state.read_slot(|s| s.draft.text.clone()).unwrap(),
        "Keep my words"
    );
    assert_eq!(
        state.read_slot(|s| s.specialist_choice.clone()).unwrap().as_ref(),
        Some(&choice)
    );
    assert_eq!(chat.provider(), Provider::ClaudeApi);
    assert!(choice_editable(&state, &chat, generation).is_err());
    assert!(choice_editable(&state, &chat, state.generation()).is_ok());
    state.set_saved(Some(ConversationId(99)));
    assert!(
        choice_editable(&state, &chat, state.generation()).is_err(),
        "A failed first model turn still binds the saved executor"
    );
    state.set_current(None);
    assert!(
        state
            .read_slot(|s| s.specialist_choice.clone())
            .unwrap()
            .is_none()
    );
    assert!(state.read_slot(|s| s.draft.text.is_empty()).unwrap());
    let mut other = profile.clone();
    other.instructions = "Other source".into();
    let foreign = Chat::specialist(
        vults_agents::driver::Spec::in_dir(paths::chat_dir()),
        None,
        specialist_brief(&other),
    )
    .unwrap();
    assert!(install_specialist_choice(&state, &mut chat, foreign, None, state.generation()).is_err());
    assert_eq!(
        chat.provider(),
        Provider::ClaudeApi,
        "A rejected source cannot replace the existing runtime"
    );
    let companion = ChatState::new();
    assert!(
        choice_editable(
            &companion,
            &companion.chat.try_lock().unwrap(),
            companion.generation()
        )
        .is_err()
    );
}

#[test]
fn specialist_empty_runtime_keeps_its_generation_and_exact_brief() {
    let profile = Snapshot {
        source: Source::Preset {
            id: "developer".into(),
            revision: 1,
        },
        title: "Developer".into(),
        about: "Description".into(),
        instructions: "Pinned brief".into(),
        species: "atratus".into(),
        look: "none".into(),
        skills: vec![],
    };
    let registry = SpecialistChatState::default();
    let first = registry.runtime("developer", &profile).unwrap();
    first.set_current(None);
    let mut edited = profile.clone();
    edited.instructions = "Later brief".into();
    let second = registry.runtime("developer", &edited).unwrap();
    assert!(Arc::ptr_eq(&first.0, &second.0));
    let view = specialist_current_view(&second, None).unwrap();
    assert_eq!(view.generation, first.generation());
    let reset = serde_json::to_value(SpecialistReset {
        provider: Provider::Claude,
        current: view,
    })
    .unwrap();
    assert_eq!(reset["generation"], first.generation());
    assert_eq!(reset["profileSpecies"], "atratus");
    assert_eq!(reset["profileLook"], "none");
    assert_eq!(reset["profileRevision"], 1);
    assert_eq!(reset["provider"], "claude");
    assert!(reset["conversation"].is_null());
    assert_eq!(second.profile().unwrap(), Some(profile.clone()));
    let chat = second.chat.try_lock().unwrap();
    assert!(turn_profile(&chat, None, Some(&edited)).is_err());
    assert_eq!(turn_profile(&chat, None, Some(&profile)).unwrap(), Some(profile));
}

#[test]
fn specialist_brief_includes_exact_pinned_skill_content() {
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
        skills: vec![SkillSnapshot {
            id: "verify-change".into(),
            revision: 2,
            title: "Verify".into(),
            about: String::new(),
            content: "Pinned check text".into(),
            files: Vec::new(),
        }],
    };
    let brief = specialist_brief(&profile);
    assert!(brief.text.starts_with("Pinned instructions\n\nPinned skills:"));
    assert!(brief.text.contains("## Verify (revision 2)\nPinned check text"));
}

#[test]
fn zeca_off_blocks_only_companion_turns() {
    assert!(zeca_switch_blocks_turn(false, false));
    assert!(!zeca_switch_blocks_turn(false, true));
    assert!(!zeca_switch_blocks_turn(true, false));
    assert!(!zeca_switch_blocks_turn(true, true));
}

#[test]
fn built_in_api_tools_require_a_supported_companion_provider() {
    assert!(api_companion_tools_enabled(true, Provider::ClaudeApi, true));
    assert!(!api_companion_tools_enabled(true, Provider::ClaudeApi, false));
    assert!(!api_companion_tools_enabled(false, Provider::ClaudeApi, true));
    assert!(!api_companion_tools_enabled(true, Provider::Claude, true));
    assert!(!api_companion_tools_enabled(true, Provider::Codex, true));
}

#[test]
fn specialist_records_are_hidden_from_zeca_and_listed_only_under_their_profile() {
    let dir = std::env::temp_dir().join(format!("vults-chat-profile-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let mut store = vults_store::Store::open(&dir).unwrap();
    let chat = Chat::new(Provider::Claude, dir.clone());
    let mut request = new_conversation(&chat, "Hello", &[], None);
    assert!(request.profile.is_none());
    let normal = store.conversation_new(&request, 1).unwrap();
    assert!(opened(store.conversation(normal).unwrap().unwrap(), vec![], false).is_some());
    request.frozen = None;
    request.profile = Some(Snapshot {
        source: Source::Preset {
            id: "developer".into(),
            revision: 1,
        },
        title: "Developer".into(),
        about: "Description".into(),
        instructions: "Implement changes".into(),
        species: "gyps-rueppelli".into(),
        look: "crown".into(),
        skills: vec![],
    });
    let specialist = store.conversation_new(&request, 2).unwrap();
    assert!(history_owner(&store, normal, None).is_ok());
    assert!(history_owner(&store, normal, Some("developer")).is_err());
    assert!(history_owner(&store, specialist, Some("developer")).is_ok());
    assert!(history_owner(&store, specialist, Some("researcher")).is_err());
    assert!(history_owner(&store, specialist, None).is_err());
    assert!(history_owner(&store, ConversationId(i64::MAX), None).is_err());
    let retained = store.conversation(specialist).unwrap().unwrap();
    assert!(opened(retained.clone(), vec![], false).is_none());
    let opened = opened_specialist(retained.clone(), vec![], false).unwrap();
    assert_eq!(opened.profile_species.as_deref(), Some("gyps-rueppelli"));
    assert_eq!(opened.profile_look.as_deref(), Some("crown"));
    let listed = specialist_conversation_view(retained.clone(), "developer").unwrap();
    assert_eq!(listed.id, specialist.0);
    assert_eq!(listed.profile_title, "Developer");
    assert_eq!(listed.profile_revision, 1);
    assert!(specialist_conversation_view(retained, "researcher").is_none());
    assert!(
        specialist_conversation_view(store.conversation(normal).unwrap().unwrap(), "developer").is_none()
    );
    drop(store);
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn native_restore_and_turn_keep_the_exact_specialist_recipient_and_source() {
    let dir = std::env::temp_dir().join(format!("vults-native-profile-source-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let mut store = vults_store::Store::open(&dir).unwrap();
    let profile = Snapshot {
        source: Source::Preset {
            id: "developer".into(),
            revision: 1,
        },
        title: "Developer".into(),
        about: "Description".into(),
        instructions: "Pinned specialist instructions".into(),
        species: "atratus".into(),
        look: "none".into(),
        skills: vec![],
    };
    let id = store
        .conversation_new(
            &conversations::New {
                engine: "claude".into(),
                folder: dir.to_string_lossy().into_owned(),
                title: "Specialist".into(),
                model: Some("sonnet".into()),
                settings: "isolated".into(),
                profile: Some(profile.clone()),
                ..Default::default()
            },
            1,
        )
        .unwrap();
    let mut record = store.conversation(id).unwrap().unwrap();
    record.outside = Some("External evidence".into());
    let unsafe_spec = vults_agents::driver::Spec {
        settings: vults_chat::Settings::Project,
        system_append: Some("PRIVATE_MEMORY".into()),
        mcp_config: Some("private-memory.json".into()),
        ..vults_agents::driver::Spec::in_dir(dir.clone())
    };
    let (chat, expected) = restore_conversation(&record, unsafe_spec, None).unwrap();
    assert!(chat.is_specialist());
    assert_eq!(chat.outside().as_deref(), Some("External evidence"));
    assert_eq!(chat.frozen(), None);
    assert_eq!(chat.settings(), vults_chat::Settings::Isolated);
    assert_eq!(
        turn_profile(&chat, Some(&record), expected.as_ref()).unwrap(),
        Some(profile.clone())
    );
    assert_eq!(
        turn_profile(&chat, None, expected.as_ref()).unwrap(),
        Some(profile.clone())
    );
    let started = Chat::specialist(
        vults_agents::driver::Spec::in_dir(dir.clone()),
        Some("session-1".into()),
        specialist_brief(&profile),
    )
    .unwrap();
    assert!(turn_profile(&started, None, expected.as_ref()).is_err());
    let fresh = Chat::specialist(
        vults_agents::driver::Spec::in_dir(dir.clone()),
        None,
        specialist_brief(&profile),
    )
    .unwrap();
    assert_eq!(
        turn_profile(&fresh, None, Some(&profile)).unwrap(),
        Some(profile.clone())
    );
    let plain = Chat::new(Provider::Claude, dir.clone());
    assert!(turn_profile(&plain, Some(&record), None).is_err());
    assert!(turn_profile(&chat, Some(&record), None).is_err());
    let state = ChatState::new();
    state.set_profile(expected.clone());
    assert_eq!(state.profile().unwrap(), expected);
    state.set_profile(None);
    assert!(state.profile().unwrap().is_none());
    let saved = new_conversation(&chat, "Hello", &[], Some(profile.clone()));
    assert_eq!(saved.profile, Some(profile));
    assert!(saved.frozen.is_none());
    store.conversation_restart(id, &saved).unwrap();
    for field in [
        "identity",
        "revision",
        "title",
        "appearance",
        "brief",
        "source",
        "model",
        "effort",
        "session",
        "frozen",
        "history",
        "engine",
    ] {
        let mut changed = record.clone();
        match field {
            "identity" => {
                changed.profile.as_mut().unwrap().source = Source::Preset {
                    id: "reviewer".into(),
                    revision: 1,
                }
            }
            "revision" => {
                changed.profile.as_mut().unwrap().source = Source::Preset {
                    id: "developer".into(),
                    revision: 2,
                }
            }
            "title" => changed.profile.as_mut().unwrap().title = "Changed name".into(),
            "appearance" => changed.profile.as_mut().unwrap().look = "crown".into(),
            "brief" => changed.profile.as_mut().unwrap().instructions = "Changed".into(),
            "source" => changed.folder = "different-source".into(),
            "model" => changed.model = Some("different-model".into()),
            "effort" => changed.effort = Some("max".into()),
            "session" => changed.session = Some("different-session".into()),
            "frozen" => changed.frozen = Some("PRIVATE_MEMORY".into()),
            "history" => changed.history = Some("PRIVATE_HISTORY".into()),
            _ => changed.engine = "codex".into(),
        }
        assert!(
            turn_profile(&chat, Some(&changed), expected.as_ref()).is_err(),
            "{field}"
        );
    }
    let mut invalid = record.clone();
    invalid.session = Some("--wrong".into());
    assert!(restore_conversation(&invalid, vults_agents::driver::Spec::in_dir(dir.clone()), None).is_err());
    invalid = record.clone();
    invalid.frozen = Some("PRIVATE_MEMORY".into());
    assert!(restore_conversation(&invalid, vults_agents::driver::Spec::in_dir(dir.clone()), None).is_err());
    drop(store);
    std::fs::remove_dir_all(dir).unwrap();
}

fn reviewer() -> Snapshot {
    Snapshot {
        source: Source::Preset {
            id: "reviewer".into(),
            revision: 1,
        },
        title: "Reviewer".into(),
        about: "Reviews.".into(),
        instructions: "Review.".into(),
        species: "atratus".into(),
        look: "none".into(),
        skills: Vec::new(),
    }
}

fn fresh(profile: &Snapshot) -> Chat {
    Chat::specialist(
        vults_agents::driver::Spec::in_dir(paths::chat_dir()),
        None,
        specialist_brief(profile),
    )
    .unwrap()
}

#[test]
fn a_handoff_keeps_the_open_conversation_the_draft_and_the_setup() {
    let profile = reviewer();
    let state = ChatState::specialist(&profile).unwrap();
    state.set_current(Some(ConversationId(7)));
    state
        .mutate_slot(|s| {
            s.draft.text = "Half a sentence the user was writing".into();
            s.specialist_choice = Some(ExecutionDefaults::Api {
                provider: "ollama".into(),
                model: Some("m".into()),
            });
        })
        .unwrap();
    let mut chat = state.chat.try_lock().unwrap();
    let kept = Handoff::start(&state, &mut chat, fresh(&profile), profile.clone(), "Reviewer").unwrap();
    drop(chat);
    assert_eq!(kept.previous, Some(ConversationId(7)));
    assert_eq!(
        state.read_slot(|s| s.draft.text.clone()).unwrap(),
        "Half a sentence the user was writing"
    );
    assert_eq!(kept.draft.text, "Half a sentence the user was writing");
    assert!(kept.choice.is_some());
    assert!(
        state
            .read_slot(|s| s.specialist_choice.clone())
            .unwrap()
            .is_none()
    );
    assert_eq!(state.current(), None);
    let generation = state.generation();
    assert!(Handoff::goes_back(&state, generation));
    state.set_current(Some(ConversationId(9)));
    assert!(!Handoff::goes_back(&state, generation));
}

#[test]
fn a_handoff_waits_for_a_card_and_never_drops_an_unsaved_conversation() {
    let profile = reviewer();
    let state = ChatState::specialist(&profile).unwrap();
    state.set_current(Some(ConversationId(7)));
    state.mutate_slot(|s| s.draft.text = "keep me".into()).unwrap();
    let (answer, _rx) = oneshot::channel();
    state.waiting.0.lock().unwrap().insert(
        "c1".into(),
        Asked {
            answer,
            tool: "Bash".into(),
            target: "Bash · ls".into(),
            since_ms: 0,
            turn: None,
        },
    );
    let mut chat = state.chat.try_lock().unwrap();
    let refused = Handoff::start(&state, &mut chat, fresh(&profile), profile.clone(), "Reviewer");
    assert!(refused.unwrap_err().contains("waiting on you"));
    assert_eq!(state.current(), Some(ConversationId(7)));
    assert_eq!(state.read_slot(|s| s.draft.text.clone()).unwrap(), "keep me");
    state.waiting.close_all();
    state.set_current(None);
    *chat = Chat::specialist(
        vults_agents::driver::Spec::in_dir(paths::chat_dir()),
        Some("s1".into()),
        specialist_brief(&profile),
    )
    .unwrap();
    let refused = Handoff::start(&state, &mut chat, fresh(&profile), profile.clone(), "Reviewer");
    assert!(refused.unwrap_err().contains("not saved yet"));
    assert!(chat.started());
}

#[test]
fn a_specialist_conversation_forked_or_continued_stays_the_specialists() {
    let profile = Snapshot {
        source: Source::Preset {
            id: "developer".into(),
            revision: 3,
        },
        title: "Developer".into(),
        about: "Description".into(),
        instructions: "PINNED_ONLY".into(),
        species: "atratus".into(),
        look: "none".into(),
        skills: Vec::new(),
    };
    let directory = std::env::temp_dir().join(format!("vults-specialist-successor-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&directory);
    let mut store = vults_store::Store::open(&directory).unwrap();
    let chat = Chat::new(Provider::Claude, paths::chat_dir());
    let own = store
        .conversation_new(&new_conversation(&chat, "Review", &[], Some(profile.clone())), 1)
        .unwrap();
    let c = store.conversation(own).unwrap().unwrap();
    let next = super::history_ops::successor(&mut store, &c, 2).unwrap();
    // Same pinned revision: the fork runs with the same brief and isolation, never as Zeca's.
    assert_eq!(store.conversation(next).unwrap().unwrap().profile, Some(profile));
    let _ = std::fs::remove_dir_all(&directory);
}
