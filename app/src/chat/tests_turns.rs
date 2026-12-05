//! Unit tests for history, engine switching, models, picks, and turn lifecycle.

use std::path::Path;

use tokio::sync::oneshot;
use vults_chat::{Chat, Provider, Settings};
use vults_store::conversations;

use super::actor::{ChatState, TurnStop};
use super::engine_ops::{
    engine_name, engine_provider, new_conversation, reopen_choice, resumed_prompt, settings_name,
    settings_of, valid_session,
};
use super::history_ops::{Continued, continued_from, fork_lines, opened, successor};
use super::models_ops::{check_pick, effort_fits, engine, filled, folder_key};
use super::routing::cli_settings;
use super::turn::end_turn;
use super::workspace_ops::checked_folder;
use crate::{paths, settings};

#[test]
fn coming_back_with_nothing_said_since_is_the_same_session() {
    let line = |who: &str, text: &str| (who.to_string(), text.to_string());
    assert!(super::engine_ops::nothing_since(&[]));
    assert!(super::engine_ops::nothing_since(&[
        line("note", "Codex continues"),
        line("you", "  ")
    ]));
    assert!(!super::engine_ops::nothing_since(&[line(
        "you",
        "And the tests?"
    )]));
    assert!(!super::engine_ops::nothing_since(&[line(
        "activity",
        "{\"tools\":[]}"
    )]));
}

#[test]
fn a_chosen_folder_must_be_there() {
    let dir = std::env::temp_dir();
    assert!(checked_folder(&dir.to_string_lossy()).is_ok());
    assert!(checked_folder("relative/folder").is_err());
    assert!(checked_folder(&dir.join("vults-no-such-folder-9").to_string_lossy()).is_err());
    assert!(checked_folder("~").is_ok(), "the home is a folder");
}

#[test]
fn stop_during_preflight_cancels_once_and_failed_preflight_cleans_up() {
    let state = ChatState::new();
    let (tx, mut rx) = oneshot::channel();
    state.mutate_slot(|s| s.stop = Some(tx)).unwrap();
    let guard = TurnStop(&state);
    end_turn(&state);
    assert!(rx.try_recv().is_ok());
    drop(guard);
    let (tx, mut rx) = oneshot::channel();
    state.mutate_slot(|s| s.stop = Some(tx)).unwrap();
    drop(TurnStop(&state));
    assert!(matches!(rx.try_recv(), Err(oneshot::error::TryRecvError::Closed)));
}

#[test]
fn a_fork_keeps_the_lines_up_to_its_reply_with_the_notes_between() {
    let m = |who: &str| conversations::Message {
        who: who.into(),
        text: who.into(),
        files: vec![],
        ms: 0,
        engine: None,
    };
    let lines = vec![m("you"), m("zeca"), m("stopped"), m("you"), m("zeca")];
    let kept = fork_lines(&lines, 2).unwrap();
    assert_eq!(
        kept.iter().map(|l| l.who.as_str()).collect::<Vec<_>>(),
        ["you", "zeca"]
    );
    assert_eq!(fork_lines(&lines, 4).unwrap().len(), 5);
    assert!(fork_lines(&lines, 5).is_none());
    assert!(fork_lines(&lines, 0).is_none());
}

#[test]
fn a_reopened_conversation_keeps_its_engine_while_it_runs_here() {
    let codex_only = |p: Provider| p == Provider::Codex;
    assert_eq!(reopen_choice(Provider::Codex, None, codex_only), None);
    assert_eq!(
        reopen_choice(Provider::Claude, None, codex_only),
        Some(Provider::Codex)
    );
    let any = |p: Provider| p != Provider::Claude;
    assert_eq!(
        reopen_choice(Provider::Claude, Some(Provider::ClaudeApi), any),
        Some(Provider::ClaudeApi)
    );
    assert_eq!(
        reopen_choice(Provider::Claude, None, |_| false),
        None,
        "none other runs"
    );
}

#[test]
fn a_continued_conversation_names_the_one_it_continues_in_its_first_line() {
    let m = |who: &str, text: &str| conversations::Message {
        who: who.into(),
        text: text.into(),
        files: vec![],
        ms: 0,
        engine: None,
    };
    let link = serde_json::to_string(&Continued {
        id: 4,
        title: "Old".into(),
    })
    .unwrap();
    assert_eq!(
        continued_from(&[m("continued", &link), m("you", "go on")]),
        Some(Continued {
            id: 4,
            title: "Old".into()
        })
    );
    assert_eq!(continued_from(&[m("you", "hi"), m("continued", &link)]), None);
    assert_eq!(continued_from(&[m("continued", "4")]), None);
    assert_eq!(continued_from(&[]), None);
}

#[test]
fn an_engine_is_missing_installed_or_signed_in() {
    let gone = Path::new("/nonexistent/vults/auth.json");
    let here = std::env::current_exe().unwrap();
    assert_eq!(engine(false, &here), "missing");
    assert_eq!(engine(true, gone), "installed");
    assert_eq!(engine(true, &here), "signed-in");
}

#[test]
fn a_saved_conversation_names_its_engine_and_settings_the_way_back() {
    for p in [Provider::Claude, Provider::Codex, Provider::ClaudeApi] {
        let chat = Chat::new(p, paths::chat_dir());
        assert_eq!(engine_provider(&engine_name(&chat)), Some(p));
    }
    assert_eq!(engine_provider("gemini"), None);
    for s in [Settings::Isolated, Settings::User, Settings::Project] {
        assert_eq!(settings_of(settings_name(s)), s);
    }
    assert_eq!(settings_of("everything"), Settings::Isolated);
}

#[test]
fn a_saved_session_never_reads_as_a_flag() {
    assert!(valid_session("480b2798-5d6b-4fa2-9bcd-7fbe117db81b"));
    assert!(!valid_session("--dangerously-skip-permissions"));
    assert!(!valid_session("a b"));
    assert!(!valid_session(""));
}

#[test]
fn a_conversation_is_named_by_its_first_message_or_its_files() {
    let mut chat = Chat::new(Provider::ClaudeApi, paths::chat_dir());
    chat.set_api(&vults_chat::providers::PROVIDERS[1], "m-1".into());
    let new = new_conversation(&chat, "  ", &["shot.png".into()], None);
    assert_eq!(new.title, "shot.png");
    assert_eq!(
        new.engine,
        format!("api:{}", vults_chat::providers::PROVIDERS[1].id)
    );
    assert_eq!(new.model.as_deref(), Some("m-1"));
    assert_eq!(new.folder, "");
    assert_eq!(new_conversation(&chat, "Hi", &[], None).title, "Hi");
}

#[test]
fn a_pick_is_kept_by_folder_with_the_chats_own_as_empty() {
    assert_eq!(folder_key(None), "");
    assert_eq!(folder_key(Some(&paths::chat_dir())), "");
    assert_eq!(folder_key(Some(Path::new("/home/me/site"))), "/home/me/site");
}

#[test]
fn only_a_pick_the_cli_can_read_is_kept() {
    let site = std::env::temp_dir();
    assert!(check_pick(site.to_str(), Some("sonnet"), Some("high")).is_ok());
    assert!(check_pick(None, None, None).is_ok());
    assert!(check_pick(Some("site"), None, None).is_err());
    assert!(check_pick(None, Some("-x"), None).is_err());
    assert!(check_pick(None, None, Some("ultra")).is_err());
}

#[test]
fn an_effort_the_model_does_not_take_is_left_to_the_cli() {
    use vults_chat::Effort;
    assert!(effort_fits(Provider::Claude, Some("sonnet"), Effort::Max));
    assert!(!effort_fits(Provider::Claude, Some("haiku"), Effort::Max));
    assert!(effort_fits(Provider::Claude, None, Effort::Max));
    assert!(
        effort_fits(Provider::Claude, Some("claude-sonnet-5-5"), Effort::Low),
        "not listed: the CLI decides"
    );
}

#[test]
fn a_missing_pick_runs_the_default_the_picker_names() {
    let model = |id: &str, default: bool, effort: Option<&'static str>| vults_chat::ModelChoice {
        id: id.into(),
        label: id.into(),
        efforts: vec!["low", "medium", "high"],
        default,
        default_effort: effort,
    };
    let list = [
        model("opus", true, Some("medium")),
        model("sonnet", false, Some("high")),
    ];
    let none = settings::Pick::default();
    let pick = |m: Option<&str>, e: Option<&str>| settings::Pick {
        model: m.map(Into::into),
        effort: e.map(Into::into),
    };
    assert_eq!(
        filled(none.clone(), Some(&list)),
        pick(Some("opus"), Some("medium"))
    );
    assert_eq!(
        filled(pick(Some("sonnet"), None), Some(&list)),
        pick(Some("sonnet"), Some("high"))
    );
    assert_eq!(
        filled(pick(None, Some("low")), Some(&list)),
        pick(Some("opus"), Some("low"))
    );
    assert_eq!(
        filled(none.clone(), None),
        none,
        "a list not read yet leaves it to the CLI"
    );
    assert_eq!(
        filled(pick(Some("gone"), None), Some(&list)),
        pick(Some("gone"), None)
    );
}

#[test]
fn the_cli_reads_a_projects_settings_only_where_claude_code_trusts_it() {
    let tmp = std::env::temp_dir().join(format!("vults-cli-settings-{}", std::process::id()));
    let real = tmp.join("real");
    std::fs::create_dir_all(&real).unwrap();
    let real = real.canonicalize().unwrap();
    let state = tmp.join(".claude.json");
    let trusted =
        serde_json::json!({ "projects": { real.to_str().unwrap(): { "hasTrustDialogAccepted": true } } });
    std::fs::write(&state, trusted.to_string()).unwrap();
    assert_eq!(cli_settings(false, &real, &state), Settings::Isolated);
    assert_eq!(cli_settings(true, &real, &state), Settings::Project);
    #[cfg(unix)]
    {
        let link = tmp.join("link");
        std::os::unix::fs::symlink(&real, &link).unwrap();
        assert_eq!(cli_settings(true, &link, &state), Settings::Project);
    }
    assert_eq!(cli_settings(true, &tmp, &state), Settings::User);
    std::fs::write(&state, "not json").unwrap();
    assert_eq!(cli_settings(true, &real, &state), Settings::User);
    assert_eq!(
        cli_settings(true, &real, &tmp.join("missing.json")),
        Settings::User
    );
    std::fs::remove_dir_all(&tmp).unwrap();
}

#[test]
fn a_conversation_continued_or_forked_keeps_its_outside_taint() {
    let dir = std::env::temp_dir().join(format!("vults-chat-successor-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let mut store = vults_store::Store::open(&dir).unwrap();
    let new = conversations::New {
        engine: "claude".into(),
        folder: dir.to_string_lossy().into_owned(),
        title: "Long one".into(),
        settings: "isolated".into(),
        frozen: Some("ctx".into()),
        ..Default::default()
    };
    let clean = store.conversation_new(&new, 1).unwrap();
    let tainted = store.conversation_new(&new, 2).unwrap();
    store
        .conversation_save(tainted, None, None, Some("WebFetch"), 3)
        .unwrap();
    let c = store.conversation(tainted).unwrap().unwrap();
    let next = successor(&mut store, &c, 4).unwrap();
    let next = store.conversation(next).unwrap().unwrap();
    assert_eq!(next.outside.as_deref(), Some("WebFetch"));
    assert_eq!(next.title, "\u{21b3} Long one");
    assert_eq!(next.frozen.as_deref(), Some("ctx"));
    let c = store.conversation(clean).unwrap().unwrap();
    let next = successor(&mut store, &c, 5).unwrap();
    assert_eq!(store.conversation(next).unwrap().unwrap().outside, None);
    drop(store);
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn a_reopened_conversation_keeps_its_project_instructions_with_the_memory_off() {
    let dir = std::env::temp_dir();
    let said = || Some("Use pnpm.".to_string());
    let off = resumed_prompt(Some("ctx and facts"), false, false, &dir, said).unwrap();
    assert!(
        off.contains("<project_instructions>") && off.contains("Use pnpm."),
        "{off}"
    );
    assert!(
        !off.contains("ctx and facts"),
        "the memory off rebuilds it without his facts"
    );
    assert_eq!(
        resumed_prompt(Some("as it began"), false, true, &dir, said).as_deref(),
        Some("as it began")
    );
    assert_eq!(
        resumed_prompt(Some("x"), true, false, &dir, said),
        None,
        "a specialist"
    );
    assert_eq!(
        resumed_prompt(None, false, false, &dir, said),
        None,
        "began without one"
    );
    let _ = opened;
}

#[tokio::test]
async fn steer_for_respects_generation_and_maps_interrupter_outcome() {
    use std::sync::Arc;
    use vults_agents::driver::{BoxFuture, Interrupter, SteerOutcome};
    struct Stub(SteerOutcome);
    impl Interrupter for Stub {
        fn interrupt(&self) -> BoxFuture<'_, Result<(), String>> {
            Box::pin(async { Ok(()) })
        }
        fn steer(&self, _text: String) -> BoxFuture<'_, SteerOutcome> {
            let outcome = self.0;
            Box::pin(async move { outcome })
        }
    }
    let state = ChatState::new();
    let generation = state.generation();
    assert_eq!(
        super::waiting::steer_for(&state, "hi".into(), generation).await,
        SteerOutcome::Refused
    );
    state
        .mutate_slot(|s| s.steer = Some(super::actor::Steer(Arc::new(Stub(SteerOutcome::Steered)))))
        .unwrap();
    assert_eq!(
        super::waiting::steer_for(&state, "   ".into(), generation).await,
        SteerOutcome::Refused
    );
    assert_eq!(
        super::waiting::steer_for(&state, "hi".into(), generation + 1).await,
        SteerOutcome::Refused
    );
    assert_eq!(
        super::waiting::steer_for(&state, "hi".into(), generation).await,
        SteerOutcome::Steered
    );
    state
        .mutate_slot(|s| s.steer = Some(super::actor::Steer(Arc::new(Stub(SteerOutcome::Indeterminate)))))
        .unwrap();
    assert_eq!(
        super::waiting::steer_for(&state, "hi".into(), generation).await,
        SteerOutcome::Indeterminate
    );
}
