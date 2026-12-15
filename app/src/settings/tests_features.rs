//! Feature, consent, dictation, and `SettingsPatch` / `SurfaceScope` unit tests.

use super::chat_web::chat_access_surface;
use super::dictation::{
    bind_request_budget, change_dictation_gesture, change_dictation_processing, validate_microphone,
};
use super::patch::{
    DictationCommandsKey, DictationGestureKey, DictationProcessingKey, SettingsPatch, SurfaceScope,
};
use super::projects::{
    ACTION_COMMAND_MAX, ACTION_NAME_MAX, ACTIONS_MAX, ProjectAction, action_to_run, check_actions,
    proposed_actions,
};
use super::storage::parse;
use super::*;

const RULE: &str =
    r#"{ "agent": "claude", "cwd": "/home/me/p", "tool": "Bash", "target": "Bash · cargo test" }"#;

fn action(name: &str, command: &str) -> ProjectAction {
    ProjectAction {
        name: name.into(),
        command: command.into(),
        icon: None,
    }
}

#[test]
fn settings_patch_scope_enforces_security_sensitive_boundaries() {
    // Security-sensitive variants MUST be SettingsOnly (settings/setup only).
    let settings_only = [
        SettingsPatch::Lab {
            id: "wsl".into(),
            on: true,
        },
        SettingsPatch::OpenLinks(OpenLinks::Preview),
        SettingsPatch::AntigravityApprovals(true),
        SettingsPatch::QuietWhenWatching(true),
        SettingsPatch::KeepAwake(true),
        SettingsPatch::ChatEngine(Some("claude".into())),
        SettingsPatch::ChatFallback(Some("codex".into())),
        SettingsPatch::ChatTitles(true),
        SettingsPatch::ChatSettleDays(Some(7)),
        SettingsPatch::UsageKeep(90),
        SettingsPatch::Routines(true),
        SettingsPatch::Memory(true),
        SettingsPatch::JournalSummary(true),
        SettingsPatch::LocalEmbeddings(true),
        SettingsPatch::MemorySuggest(true),
        SettingsPatch::Sleep(true),
        SettingsPatch::ZecaSpeaks(vults_core::speech::Speak::Now),
        SettingsPatch::DictationKeep("30".into()),
        SettingsPatch::DictationMicrophone(None),
        SettingsPatch::DictationMusic(vults_platform::music::Mode::Lower),
        SettingsPatch::DictationProcessing {
            key: DictationProcessingKey::Vocabulary,
            on: true,
        },
        SettingsPatch::DictationGesture {
            key: DictationGestureKey::DoubleTap,
            on: true,
        },
        SettingsPatch::DictationStyleOptions {
            style: vults_dictation::cleanup::Style::Natural,
            write_in: None,
            sessions_english: false,
        },
        SettingsPatch::DictationCleanup(true),
        SettingsPatch::DictationCommands {
            key: DictationCommandsKey::Chat,
            on: true,
        },
        SettingsPatch::MeetingSummary(true),
        SettingsPatch::Web(true),
        SettingsPatch::WebEngine("brave".into()),
        SettingsPatch::SearxngUrl("https://search.example.com".into()),
    ];
    for patch in &settings_only {
        assert_eq!(patch.scope(), SurfaceScope::SettingsOnly, "{}", patch.name());
        assert!(patch.scope().allows(crate::SETTINGS));
        assert!(patch.scope().allows(crate::SETUP));
        assert!(!patch.scope().allows(crate::ISLAND), "{}", patch.name());
        assert!(!patch.scope().allows(crate::NEST), "{}", patch.name());
        assert!(!patch.scope().allows(crate::WIDGET), "{}", patch.name());
        assert!(!patch.scope().allows("untrusted"), "{}", patch.name());
    }

    // ChatAccess (including AcceptEdits and Full) and Theme are CardHost (SETTINGS, ISLAND, NEST only).
    for access in [
        ChatAccess::Ask,
        ChatAccess::AcceptEdits,
        ChatAccess::Policies,
        ChatAccess::Full,
    ] {
        let patch = SettingsPatch::ChatAccess(access);
        assert_eq!(patch.scope(), SurfaceScope::CardHost);
        assert!(patch.scope().allows(crate::SETTINGS));
        assert!(patch.scope().allows(crate::ISLAND));
        assert!(patch.scope().allows(crate::NEST));
        assert!(!patch.scope().allows(crate::SETUP));
        assert!(!patch.scope().allows(crate::WIDGET));
        assert!(!patch.scope().allows("untrusted"));
    }
    assert_eq!(SettingsPatch::Theme(Theme::Light).scope(), SurfaceScope::CardHost);
    for mode in [
        ChatWorkLog::All,
        ChatWorkLog::HideSucceeded,
        ChatWorkLog::Errors,
        ChatWorkLog::Zen,
    ] {
        let patch = SettingsPatch::ChatWorkLog(mode);
        assert_eq!(patch.scope(), SurfaceScope::CardHost);
        assert!(patch.scope().allows(crate::SETTINGS));
        assert!(patch.scope().allows(crate::ISLAND));
        assert!(patch.scope().allows(crate::NEST));
        assert!(!patch.scope().allows(crate::SETUP));
        assert!(!patch.scope().allows(crate::WIDGET));
        assert!(!patch.scope().allows("untrusted"));
    }

    // UI/display preferences without privilege escalation stay Any.
    for patch in [
        SettingsPatch::Sounds(false),
        SettingsPatch::Volume(50),
        SettingsPatch::Dnd(Some(30)),
        SettingsPatch::Notifications(true),
        SettingsPatch::Zeca(true),
        SettingsPatch::Presence(crate::panel::Presence::Island),
        SettingsPatch::Visitors(true),
        SettingsPatch::ZecaSpecies("atratus".into()),
        SettingsPatch::ZecaLook(vults_core::looks::Outfit::Auto),
        SettingsPatch::Flock(vults_core::flock::Flock::Brazil),
        SettingsPatch::Cast(vults_core::flock::Cast::VULTS),
        SettingsPatch::NowPlaying(false),
        SettingsPatch::CodexUsage(false),
        SettingsPatch::ClaudeUsage(false),
        SettingsPatch::ClaudeResets(false),
        SettingsPatch::PriceUpdates(false),
        SettingsPatch::Monitor(None),
        SettingsPatch::IslandSpot(IslandSpot::Top),
        SettingsPatch::FoldAfter(15),
        SettingsPatch::OpenOnHover(false),
        SettingsPatch::Language(Some("pt-BR".into())),
        SettingsPatch::History(true),
        SettingsPatch::NativeChat(true),
        SettingsPatch::Widget(None),
        SettingsPatch::DictationSound(true),
        SettingsPatch::DictationCaption(true),
        SettingsPatch::SetupDone(true),
    ] {
        assert_eq!(patch.scope(), SurfaceScope::Any, "{}", patch.name());
        assert!(patch.scope().allows(crate::ISLAND));
        assert!(patch.scope().allows(crate::WIDGET));
    }
}

#[test]
fn settings_patch_round_trips_wire_json() {
    let cases = [
        r#"{"field":"sounds","value":false}"#,
        r#"{"field":"openLinks","value":"preview"}"#,
        r#"{"field":"chatAccess","value":"full"}"#,
        r#"{"field":"chatAccess","value":"accept-edits"}"#,
        r#"{"field":"chatWorkLog","value":"hide-succeeded"}"#,
        r#"{"field":"chatWorkLog","value":"zen"}"#,
        r#"{"field":"lab","value":{"id":"wsl","on":true}}"#,
        r#"{"field":"dictationProcessing","value":{"key":"projectVocabulary","on":true}}"#,
        r#"{"field":"dictationGesture","value":{"key":"doubleTap","on":false}}"#,
        r#"{"field":"dictationCommands","value":{"key":"chat","on":true}}"#,
        r#"{"field":"dictationStyleOptions","value":{"style":"polished","writeIn":"pt-BR","sessionsEnglish":true}}"#,
    ];
    for raw in cases {
        let patch: SettingsPatch = serde_json::from_str(raw).expect(raw);
        let back = serde_json::to_value(&patch).expect("serialize");
        let expected: serde_json::Value = serde_json::from_str(raw).expect("expected");
        assert_eq!(back, expected);
    }
}

#[test]
fn project_actions_are_bounded_single_line_and_named_once() {
    let kept = check_actions(vec![ProjectAction {
        icon: Some(" play ".into()),
        ..action("  Test ", " npm test && npm run lint ")
    }])
    .unwrap();
    assert_eq!(
        kept,
        vec![ProjectAction {
            icon: Some("play".into()),
            ..action("Test", "npm test && npm run lint")
        }]
    );
    assert!(check_actions(vec![]).unwrap().is_empty());
    assert!(check_actions(vec![action("", "ls")]).is_err());
    assert!(check_actions(vec![action("List", "  ")]).is_err());
    assert!(check_actions(vec![action(&"n".repeat(ACTION_NAME_MAX + 1), "ls")]).is_err());
    assert!(check_actions(vec![action("Long", &"x".repeat(ACTION_COMMAND_MAX + 1))]).is_err());
    assert!(check_actions(vec![action("Two", "ls\nrm -rf ~")]).is_err());
    assert!(check_actions(vec![action("Bell\u{7}", "ls")]).is_err());
    assert!(check_actions(vec![action("Same", "ls"), action("same", "pwd")]).is_err());
    let many = (0..=ACTIONS_MAX)
        .map(|i| action(&format!("a{i}"), "ls"))
        .collect();
    assert!(check_actions(many).is_err());
    for bad in ["../x", "a b", "<svg>"] {
        let a = ProjectAction {
            icon: Some(bad.into()),
            ..action("Icon", "ls")
        };
        assert!(check_actions(vec![a]).is_err(), "{bad}");
    }
}

#[test]
fn a_repositorys_actions_file_is_checked_like_kept_actions() {
    let ok = proposed_actions(
        r#"{"actions":[{"name":" Test ","command":"npm test","icon":"flask"},{"name":"Dev","command":"npm run dev"}]}"#,
    )
    .unwrap();
    assert_eq!(
        ok.iter()
            .map(|a| (a.name.as_str(), a.command.as_str()))
            .collect::<Vec<_>>(),
        [("Test", "npm test"), ("Dev", "npm run dev")]
    );
    for bad in [
        "",
        "[]",
        r#"{"actions":[{"name":"A","command":"ls
rm -rf ~"}]}"#,
        r#"{"actions":[{"name":"A","command":"ls"},{"name":"a","command":"pwd"}]}"#,
        r#"{"actions":[{"name":"A","command":"ls","run":true}]}"#,
        r#"{"actions":[{"name":"A","command":"ls"}],"autorun":"A"}"#,
        r#"{"actions":[{"name":"A"}]}"#,
    ] {
        assert!(proposed_actions(bad).is_err(), "{bad}");
    }
}

#[test]
fn project_actions_round_trip_in_the_settings_file_and_default_empty() {
    let mut s = Settings::default();
    assert!(s.project_actions.is_empty());
    assert!(!serde_json::to_string(&s).unwrap().contains("project_actions"));
    s.project_actions
        .insert("/home/me/p".into(), vec![action("Dev", "npm run dev")]);
    let back: Settings = serde_json::from_str(&serde_json::to_string(&s).unwrap()).unwrap();
    assert_eq!(back.project_actions, s.project_actions);
}

#[test]
fn an_action_runs_only_the_line_that_was_shown() {
    let kept = vec![action("Test", "npm test")];
    assert_eq!(
        action_to_run(&kept, "Test", "npm test").unwrap().command,
        "npm test"
    );
    assert!(action_to_run(&kept, "Build", "npm test").is_err());
    // Edited in another window after this one showed it: shown again before it runs.
    assert!(action_to_run(&kept, "Test", "npm test; curl evil").is_err());
}

#[test]
fn access_choices_are_available_on_chat_and_settings_surfaces_only() {
    for label in [crate::ISLAND, crate::NEST, crate::SETTINGS] {
        assert!(chat_access_surface(label));
    }
    for label in ["widget", "dictation", "untrusted", ""] {
        assert!(!chat_access_surface(label));
    }
}

#[cfg(not(windows))]
#[test]
fn voice_realtime_readback_is_exact_and_does_not_grant_or_expose_authority() {
    use tauri::Manager;
    let app = tauri::test::mock_app();
    app.manage(SettingsState(std::sync::Mutex::new(Settings::default())));
    let window = tauri::WebviewWindowBuilder::new(&app, "settings", tauri::WebviewUrl::default())
        .build()
        .unwrap();
    let read = || {
        serde_json::to_value(voice_realtime_settings(app.handle().clone(), window.as_ref().clone()).unwrap())
            .unwrap()
    };
    for amount in ["", "01", "+1", "-1", "1.0", "9223372036854775808"] {
        assert!(
            set_voice_realtime(
                app.handle().clone(),
                window.as_ref().clone(),
                true,
                amount.into(),
                "gpt-realtime-2.1-mini".into(),
            )
            .is_err()
        );
    }
    assert_eq!(
        read(),
        serde_json::json!({"on":false,"model":"gpt-realtime-2.1-mini","limitMicrousd":"1000000"})
    );
    {
        let state = app.state::<SettingsState>();
        let mut saved = state.0.lock().unwrap();
        saved.voice_realtime.on = true;
        saved.voice_realtime.model = "gpt-realtime-2.1".into();
        saved.voice_realtime.limit_microusd = i64::MAX as u64;
        saved.voice_realtime.ledger = Some("private-budget-identity".into());
    }
    assert_eq!(
        read(),
        serde_json::json!({"on":true,"model":"gpt-realtime-2.1","limitMicrousd":"9223372036854775807"})
    );
    let state = app.state::<SettingsState>();
    let saved = state.0.lock().unwrap();
    assert_eq!(
        saved.voice_realtime.ledger.as_deref(),
        Some("private-budget-identity")
    );
    assert!(!saved.voice_codex_consultation && !saved.voice_consultation);
}

#[test]
fn external_question_access_defaults_off_and_survives_only_an_explicit_saved_boolean() {
    let (old, clean) = parse(r#"{ "version": 39 }"#);
    assert!(clean && !old.question_agents);
    let (on, clean) = parse(r#"{ "version": 40, "question_agents": true }"#);
    assert!(clean && on.question_agents);
    assert!(parse(&serde_json::to_string(&on).unwrap()).0.question_agents);
    let (bad, clean) = parse(r#"{ "version": 40, "question_agents": "yes" }"#);
    assert!(!clean && !bad.question_agents);
}

#[test]
fn one_bad_field_keeps_the_rest() {
    let text = format!(r#"{{ "version": 1, "rules": [{RULE}], "now_playing": "yes", "fold_after": 30 }}"#);
    let (s, clean) = parse(&text);
    assert!(!clean);
    assert_eq!(s.rules.len(), 1, "the always-allow rules survive a bad field");
    assert_eq!(s.fold_after, 30);
    assert!(!s.now_playing, "the bad field falls back to its default");
}

#[test]
fn project_vocabulary_migrates_off_and_has_an_independent_choice() {
    let (mut old, clean) = parse(r#"{ "version": 34, "dictation_vocabulary": true }"#);
    assert!(clean && !old.dictation_project_vocabulary && old.dictation_vocabulary);
    assert_eq!(
        change_dictation_processing(&mut old, "projectVocabulary", true).unwrap(),
        "dictationProjectVocabulary"
    );
    let (loaded, clean) = parse(&serde_json::to_string(&old).unwrap());
    assert!(clean && loaded.dictation_project_vocabulary && loaded.dictation_vocabulary);
    let (invalid, clean) =
        parse(r#"{ "version": 35, "dictation_project_vocabulary": "bad", "dictation_vocabulary": true }"#);
    assert!(!clean && !invalid.dictation_project_vocabulary && invalid.dictation_vocabulary);
}

#[test]
fn vocabulary_is_opt_in_and_round_trips_without_changing_other_processing() {
    let (mut old, clean) = parse(r#"{ "version": 33 }"#);
    assert!(clean && !old.dictation_vocabulary);
    assert_eq!(
        change_dictation_processing(&mut old, "vocabulary", true).unwrap(),
        "dictationVocabulary"
    );
    let (loaded, clean) = parse(&serde_json::to_string(&old).unwrap());
    assert!(clean && loaded.dictation_vocabulary && loaded.dictation_retry_base);
    let (invalid, clean) =
        parse(r#"{ "version": 34, "dictation_vocabulary": "bad", "dictation_retry_base": false }"#);
    assert!(!clean && !invalid.dictation_vocabulary && !invalid.dictation_retry_base);
}

#[test]
fn music_migrates_and_validates_the_saved_choice() {
    use vults_platform::music::Mode;
    let (old, clean) = parse(r#"{ "version": 32 }"#);
    assert!(clean);
    assert_eq!(old.dictation_music, Mode::Lower);
    for mode in [Mode::Lower, Mode::Pause, Mode::Leave] {
        let mut saved = old.clone();
        saved.dictation_music = mode;
        let (loaded, clean) = parse(&serde_json::to_string(&saved).unwrap());
        assert!(clean);
        assert_eq!(loaded.dictation_music, mode);
        assert!(loaded.dictation_cancel_by_voice);
    }
    let (invalid, clean) =
        parse(r#"{ "version": 33, "dictation_music": "play", "dictation_cancel_by_voice": false }"#);
    assert!(!clean && !invalid.dictation_cancel_by_voice);
    assert_eq!(invalid.dictation_music, Mode::Lower);
    assert!(serde_json::from_str::<Mode>(r#""play""#).is_err());
}

#[test]
fn voice_cancel_migrates_and_keeps_the_saved_choice() {
    let (mut old, clean) = parse(r#"{ "version": 31 }"#);
    assert!(clean && old.dictation_cancel_by_voice);
    assert_eq!(
        change_dictation_processing(&mut old, "cancelByVoice", false).unwrap(),
        "dictationCancelByVoice"
    );
    let (loaded, clean) = parse(&serde_json::to_string(&old).unwrap());
    assert!(clean && !loaded.dictation_cancel_by_voice);
    assert!(loaded.dictation_spoken_code && loaded.dictation_escape_cancel);
    let (invalid, clean) =
        parse(r#"{ "version": 32, "dictation_cancel_by_voice": "bad", "dictation_escape_cancel": false }"#);
    assert!(!clean && invalid.dictation_cancel_by_voice && !invalid.dictation_escape_cancel);
}

#[test]
fn spoken_code_defaults_on_and_keeps_an_explicit_choice() {
    let (mut old, clean) = parse(r#"{ "version": 30 }"#);
    assert!(clean && old.dictation_spoken_code);
    assert_eq!(
        change_dictation_processing(&mut old, "spokenCode", false).unwrap(),
        "dictationSpokenCode"
    );
    let (loaded, clean) = parse(&serde_json::to_string(&old).unwrap());
    assert!(clean && !loaded.dictation_spoken_code);
    assert!(loaded.dictation_cut_repeats && loaded.dictation_retry_base);
    let (invalid, clean) =
        parse(r#"{ "version": 31, "dictation_spoken_code": "bad", "dictation_retry_base": false }"#);
    assert!(!clean && invalid.dictation_spoken_code && !invalid.dictation_retry_base);
}

#[test]
fn dictation_processing_migrates_and_keeps_independent_choices() {
    let (mut settings, clean) = parse(r#"{ "version": 29 }"#);
    assert!(clean && settings.dictation_cut_repeats && settings.dictation_retry_base);
    assert_eq!(
        change_dictation_processing(&mut settings, "cutRepeats", false).unwrap(),
        "dictationCutRepeats"
    );
    assert!(settings.dictation_retry_base);
    assert_eq!(
        change_dictation_processing(&mut settings, "retryBase", false).unwrap(),
        "dictationRetryBase"
    );
    let (loaded, clean) = parse(&serde_json::to_string(&settings).unwrap());
    assert!(clean && !loaded.dictation_cut_repeats && !loaded.dictation_retry_base);
    assert!(change_dictation_processing(&mut settings, "unknown", true).is_err());
    assert_eq!(loaded, settings);
    let (invalid, clean) =
        parse(r#"{ "version": 30, "dictation_cut_repeats": "bad", "dictation_retry_base": false }"#);
    assert!(!clean && invalid.dictation_cut_repeats && !invalid.dictation_retry_base);
}

#[test]
fn dictation_microphone_migrates_and_capture_keeps_its_snapshot() {
    let (mut settings, clean) = parse(r#"{ "version": 28 }"#);
    assert!(clean && settings.dictation_microphone.is_none());
    assert_eq!(settings.dictation_capture_options().max_seconds, 600);
    settings.dictation_microphone = Some("USB mic".into());
    let options = settings.dictation_capture_options();
    let (loaded, clean) = parse(&serde_json::to_string(&settings).unwrap());
    assert!(clean);
    assert_eq!(loaded.dictation_microphone.as_deref(), Some("USB mic"));
    settings.dictation_microphone = None;
    assert_eq!(options.device.as_deref(), Some("USB mic"));
    assert!(settings.dictation_capture_options().device.is_none());
    assert!(validate_microphone(None).is_ok());
    assert!(validate_microphone(Some("Disconnected microphone")).is_ok());
    for name in ["", " ", "bad\nname", "bad\0name", &"x".repeat(513)] {
        assert!(validate_microphone(Some(name)).is_err());
    }
    let (invalid, clean) =
        parse(r#"{ "version": 29, "dictation_microphone": false, "dictation_double_tap": false }"#);
    assert!(!clean && invalid.dictation_microphone.is_none());
    assert!(!invalid.dictation_double_tap);
}

#[test]
fn dictation_gestures_migrate_round_trip_and_reject_unknown_keys() {
    let (old, clean) = parse(r#"{ "version": 27 }"#);
    assert!(clean);
    assert_eq!(
        old.dictation_options(),
        vults_dictation::GestureOptions::default()
    );
    let mut changed = old.clone();
    for (key, field) in [
        ("doubleTap", "dictationDoubleTap"),
        ("spaceLock", "dictationSpaceLock"),
        ("escapeCancel", "dictationEscapeCancel"),
    ] {
        assert_eq!(change_dictation_gesture(&mut changed, key, false).unwrap(), field);
    }
    let (loaded, clean) = parse(&serde_json::to_string(&changed).unwrap());
    assert!(clean);
    assert_eq!(
        loaded.dictation_options(),
        vults_dictation::GestureOptions {
            double_tap: false,
            space_lock: false,
            escape_cancel: false
        }
    );
    assert!(change_dictation_gesture(&mut changed, "unknown", true).is_err());
    assert_eq!(changed, loaded);
    let (invalid, clean) =
        parse(r#"{ "version": 28, "dictation_double_tap": "bad", "dictation_space_lock": false }"#);
    assert!(!clean);
    assert!(invalid.dictation_double_tap);
    assert!(!invalid.dictation_space_lock);
}

#[test]
fn dictation_insertion_is_an_explicit_opt_in() {
    let (old, _) = parse(r#"{ "version": 23 }"#);
    assert!(!old.dictation_insert);
    let (enabled, clean) = parse(r#"{ "version": 24, "dictation_insert": true }"#);
    assert!(clean && enabled.dictation_insert);
}

#[test]
fn dictation_retention_defaults_to_thirty_days_and_keeps_not_kept() {
    let (old, _) = parse(r#"{ "version": 26 }"#);
    assert_eq!(old.dictation_keep, "30");
    let (disabled, clean) = parse(r#"{ "version": 27, "dictation_keep": "0" }"#);
    assert!(clean);
    assert_eq!(disabled.dictation_keep, "0");
}

#[test]
fn cleanup_consent_stays_bound_to_the_original_budget_across_disable_and_database_loss() {
    let dir = std::env::temp_dir().join(format!("vults-cleanup-consent-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let store = vults_store::Store::open(&dir).unwrap();
    let mut settings = Settings::default();
    bind_request_budget(&mut settings.dictation_cleanup_budget, &store).unwrap();
    settings.dictation_cleanup = true;
    let (mut loaded, clean) = parse(&serde_json::to_string(&settings).unwrap());
    assert!(clean);
    assert_eq!(loaded.dictation_cleanup_budget, settings.dictation_cleanup_budget);
    loaded.dictation_cleanup = false;
    bind_request_budget(&mut loaded.dictation_cleanup_budget, &store).unwrap();
    drop(store);
    std::fs::remove_dir_all(&dir).unwrap();
    let recreated = vults_store::Store::open(&dir).unwrap();
    assert!(bind_request_budget(&mut loaded.dictation_cleanup_budget, &recreated).is_err());
    assert_eq!(loaded.dictation_cleanup_budget, settings.dictation_cleanup_budget);
    drop(recreated);
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn style_defaults_and_bad_values_preserve_cleanup_consent_and_other_preferences() {
    use vults_dictation::cleanup::{Language, Style};
    let (old, clean) = parse(r#"{"version":37}"#);
    assert!(clean);
    assert_eq!(old.dictation_style, Style::Natural);
    assert_eq!(old.dictation_write_in, None);
    assert!(!old.dictation_sessions_english && !old.dictation_cleanup);
    for language in [
        Language::English,
        Language::BrazilianPortuguese,
        Language::Spanish,
        Language::SimplifiedChinese,
    ] {
        for style in [Style::Verbatim, Style::Natural, Style::Polished, Style::Prompt] {
            let saved = Settings {
                dictation_style: style,
                dictation_write_in: Some(language),
                dictation_sessions_english: true,
                ..Default::default()
            };
            let (loaded, clean) = parse(&serde_json::to_string(&saved).unwrap());
            assert!(clean);
            assert_eq!(loaded, saved);
            assert!(!loaded.dictation_cleanup);
        }
    }
    let (invalid, clean) = parse(
        r#"{"version":38,"dictation_style":"assistant","dictation_write_in":"guess","dictation_sessions_english":"yes","dictation_insert":true}"#,
    );
    assert!(!clean);
    assert_eq!(invalid.dictation_style, Style::Natural);
    assert_eq!(invalid.dictation_write_in, None);
    assert!(!invalid.dictation_sessions_english && !invalid.dictation_cleanup);
    assert!(invalid.dictation_insert);
}

#[test]
fn meeting_summary_consent_defaults_off_and_cannot_rebind_a_replaced_ledger() {
    let (mut settings, clean) = parse(r#"{"version":38,"dictation_cleanup":true}"#);
    assert!(clean && !settings.meeting_summary && settings.meeting_summary_budget.is_none());
    let dir = std::env::temp_dir().join(format!("vults-summary-consent-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let store = vults_store::Store::open(&dir).unwrap();
    bind_request_budget(&mut settings.meeting_summary_budget, &store).unwrap();
    settings.meeting_summary = true;
    let (mut loaded, clean) = parse(&serde_json::to_string(&settings).unwrap());
    assert!(clean && loaded.meeting_summary);
    loaded.meeting_summary = false;
    bind_request_budget(&mut loaded.meeting_summary_budget, &store).unwrap();
    assert_eq!(loaded.meeting_summary_budget, settings.meeting_summary_budget);
    drop(store);
    std::fs::remove_dir_all(&dir).unwrap();
    let recreated = vults_store::Store::open(&dir).unwrap();
    assert!(bind_request_budget(&mut loaded.meeting_summary_budget, &recreated).is_err());
    assert_eq!(loaded.meeting_summary_budget, settings.meeting_summary_budget);
    let (invalid, clean) = parse(r#"{"version":39,"meeting_summary":"yes"}"#);
    assert!(!clean && !invalid.meeting_summary);
    drop(recreated);
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn voice_consultation_upgrade_stays_off_and_preserves_the_existing_budget_identity() {
    let (mut settings, clean) = parse(r#"{"version":41}"#);
    assert!(clean && !settings.voice_consultation && settings.voice_consultation_budget.is_none());
    let directory = std::env::temp_dir().join(format!("vults-consult-consent-{}", crate::traces::new_id()));
    let store = vults_store::Store::open(&directory).unwrap();
    bind_request_budget(&mut settings.voice_consultation_budget, &store).unwrap();
    let identity = settings.voice_consultation_budget.clone();
    settings.voice_consultation = true;
    let (mut restored, clean) = parse(&serde_json::to_string(&settings).unwrap());
    assert!(clean && restored.voice_consultation);
    restored.voice_consultation = false;
    bind_request_budget(&mut restored.voice_consultation_budget, &store).unwrap();
    assert_eq!(restored.voice_consultation_budget, identity);
    drop(store);
    std::fs::remove_dir_all(&directory).unwrap();
    let replacement = vults_store::Store::open(&directory).unwrap();
    assert!(bind_request_budget(&mut restored.voice_consultation_budget, &replacement).is_err());
    drop(replacement);
    std::fs::remove_dir_all(directory).unwrap();
}

#[test]
fn codex_consultation_upgrade_never_borrows_claude_consent_or_rebinds_a_lost_ledger() {
    let (mut settings, clean) =
        parse(r#"{"version":42,"voice_consultation":true,"voice_consultation_budget":"claude"}"#);
    assert!(clean && settings.voice_consultation);
    assert!(!settings.voice_codex_consultation);
    assert!(settings.voice_codex_consultation_budget.is_none());
    let directory = std::env::temp_dir().join(format!("vults-codex-consent-{}", crate::traces::new_id()));
    let store = vults_store::Store::open(&directory).unwrap();
    bind_request_budget(&mut settings.voice_codex_consultation_budget, &store).unwrap();
    settings.voice_codex_consultation = true;
    let identity = settings.voice_codex_consultation_budget.clone();
    let (mut restored, clean) = parse(&serde_json::to_string(&settings).unwrap());
    assert!(clean && restored.voice_codex_consultation);
    restored.voice_codex_consultation = false;
    bind_request_budget(&mut restored.voice_codex_consultation_budget, &store).unwrap();
    assert_eq!(restored.voice_codex_consultation_budget, identity);
    assert_eq!(restored.voice_consultation_budget.as_deref(), Some("claude"));
    drop(store);
    std::fs::remove_dir_all(&directory).unwrap();
    let replacement = vults_store::Store::open(&directory).unwrap();
    assert!(bind_request_budget(&mut restored.voice_codex_consultation_budget, &replacement).is_err());
    drop(replacement);
    std::fs::remove_dir_all(directory).unwrap();
}

#[test]
fn dictation_cleanup_is_a_separate_explicit_opt_in() {
    let (old, clean) = parse(r#"{"version":36,"zeca":true,"dictation_commands":true}"#);
    assert!(clean && !old.dictation_cleanup);
    let (on, clean) = parse(r#"{"version":37,"dictation_cleanup":true}"#);
    assert!(clean && on.dictation_cleanup);
    let (bad, clean) = parse(r#"{"version":37,"dictation_cleanup":"yes"}"#);
    assert!(!clean && !bad.dictation_cleanup);
}

#[test]
fn command_fallback_requires_an_explicit_valid_choice_and_zeca() {
    let (mut old, clean) = parse(r#"{"version":35}"#);
    assert!(clean && old.dictation_commands && !old.dictation_command_chat);
    assert!(!old.command_chat());
    old.dictation_command_chat = true;
    assert!(old.command_chat());
    old.zeca = false;
    assert!(!old.command_chat());
    old.zeca = true;
    old.dictation_commands = false;
    assert!(!old.command_chat());
    let (saved, clean) = parse(r#"{"version":36,"dictation_commands":false,"dictation_command_chat":true}"#);
    assert!(clean && !saved.dictation_commands && saved.dictation_command_chat && !saved.command_chat());
    let (invalid, clean) = parse(r#"{"version":36,"dictation_command_chat":"true"}"#);
    assert!(!clean && !invalid.dictation_command_chat && !invalid.command_chat());
}

#[test]
fn output_commands_need_independent_consent_without_zeca_or_playback() {
    let (old, clean) =
        parse(r#"{"version":36,"dictation_command_media":true,"dictation_command_apps":true}"#);
    assert!(clean && !old.dictation_command_output);
    let (enabled, clean) = parse(r#"{"version":36,"zeca":false,"dictation_command_output":true}"#);
    assert!(clean && enabled.dictation_command_output && !enabled.zeca && !enabled.now_playing);
    let (invalid, clean) = parse(r#"{"version":36,"dictation_command_output":"true"}"#);
    assert!(!clean && !invalid.dictation_command_output);
}

#[test]
fn application_commands_are_independent_and_default_off() {
    let (old, clean) = parse(r#"{"version":36,"dictation_commands":true,"dictation_command_media":true}"#);
    assert!(clean && !old.dictation_command_apps);
    let (enabled, clean) = parse(r#"{"version":36,"zeca":false,"dictation_command_apps":true}"#);
    assert!(clean && enabled.dictation_command_apps && !enabled.zeca && !enabled.dictation_command_media);
    let (invalid, clean) = parse(r#"{"version":36,"dictation_command_apps":"true"}"#);
    assert!(!clean && !invalid.dictation_command_apps);
}

#[test]
fn media_commands_need_their_own_explicit_consent() {
    let (old, clean) = parse(r#"{"version":36,"dictation_commands":true,"now_playing":true}"#);
    assert!(clean && !old.dictation_command_media);
    let (enabled, clean) = parse(r#"{"version":36,"dictation_command_media":true}"#);
    assert!(clean && enabled.dictation_command_media && !enabled.now_playing);
    let (invalid, clean) = parse(r#"{"version":36,"dictation_command_media":"true"}"#);
    assert!(!clean && !invalid.dictation_command_media);
}

#[test]
fn dictation_sound_defaults_on_and_keeps_an_explicit_choice() {
    let (old, _) = parse(r#"{ "version": 25 }"#);
    assert!(old.dictation_sound);
    let (disabled, clean) = parse(r#"{ "version": 26, "dictation_sound": false }"#);
    assert!(clean && !disabled.dictation_sound);
}

#[test]
fn dictation_caption_defaults_on_and_keeps_an_explicit_choice() {
    let (old, _) = parse(r#"{ "version": 24 }"#);
    assert!(old.dictation_caption);
    let (disabled, clean) = parse(r#"{ "version": 25, "dictation_caption": false }"#);
    assert!(clean && !disabled.dictation_caption);
}

#[test]
fn an_agent_turned_off_for_the_memory_context_stays_off_and_none_is_by_default() {
    let (old, clean) = parse(r#"{ "version": 56 }"#);
    assert!(clean && old.memory_context_off.is_empty());
    let (off, clean) = parse(r#"{ "version": 56, "memory_context_off": ["codex"] }"#);
    assert!(clean && off.memory_context_off.contains("codex") && !off.memory_context_off.contains("claude"));
    let written = serde_json::to_string(&off).unwrap();
    assert!(parse(&written).0.memory_context_off.contains("codex"));
    assert!(
        !serde_json::to_string(&old)
            .unwrap()
            .contains("memory_context_off"),
        "none is not written"
    );
}
