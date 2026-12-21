//! Settings file schema migration, parsing, and persistence tests.

use std::collections::BTreeMap;

use super::general::{dnd_instant, epoch_now, resolve};
use super::storage::{before_usage, parse, read, too_new, upgrade_antigravity_usage, upgrade_usage};
use super::*;

const RULE: &str =
    r#"{ "agent": "claude", "cwd": "/home/me/p", "tool": "Bash", "target": "Bash · cargo test" }"#;

#[test]
fn open_on_hover_is_off_until_turned_on() {
    let (s, _) = parse(r#"{ "version": 10, "fold_after": 30 }"#);
    assert!(!s.open_on_hover, "a version 10 file has no key: off");
    let (s, clean) = parse(r#"{ "version": 11, "open_on_hover": true }"#);
    assert!(clean && s.open_on_hover);
}

#[test]
fn the_file_0_1_0_writes_loads_with_every_field() {
    use vults_core::{flock::Flock, looks::Outfit};
    let (s, aside) = read(include_str!("../../tests/fixtures/settings-0.1.0.json"));
    assert_eq!(aside, None);
    // A struct literal: a new field must be added here, and the old file gives its default.
    // The file becomes this version's, so a save marks the keys an older release would drop.
    let expected = Settings {
        version: VERSION,
        windows_shortcuts: BTreeMap::new(),
        connectors: BTreeMap::from([("github".into(), true)]),
        zeca_github_snapshot: true,
        zeca_connector_snapshots: BTreeMap::new(),
        specialist_connector_snapshots: BTreeMap::new(),
        zeca_github_work_item: false,
        sounds: false,
        volume: 50,
        fold_after: 30,
        open_on_hover: false,
        rules: vec![serde_json::from_str(RULE).unwrap()],
        machine_rules: Vec::new(),
        budget_daily_cents: None,
        budget_told: None,
        monitor: Some("Samsung Electric Company LS27AG32x".into()),
        island_spot: IslandSpot::Top,
        api_provider: "openrouter".into(),
        api_models: BTreeMap::from([("openrouter".into(), "anthropic/claude-opus-5.5".into())]),
        now_playing: true,
        voice_model: Some("small".into()),
        voice_language: Some("pt".into()),
        question_agents: false,
        antigravity_approvals: false,
        memory_context_off: Default::default(),
        labs: BTreeMap::new(),
        machines: std::collections::BTreeSet::new(),
        connector_machine: None,
        gitlab_machine: None,
        dictation_insert: false,
        dictation_caption: true,
        dictation_sound: true,
        dictation_commands: true,
        dictation_command_media: false,
        dictation_command_apps: false,
        dictation_command_output: false,
        dictation_cleanup: false,
        dictation_cleanup_budget: None,
        meeting_summary: false,
        meeting_summary_budget: None,
        voice_realtime: crate::realtime::Consent::default(),
        voice_consultation: false,
        voice_consultation_budget: None,
        voice_codex_consultation: false,
        voice_codex_consultation_budget: None,
        dictation_style: natural_style(),
        dictation_write_in: None,
        dictation_sessions_english: false,
        dictation_command_chat: false,
        dictation_microphone: None,
        dictation_cut_repeats: true,
        dictation_retry_base: true,
        dictation_vocabulary: false,
        dictation_project_vocabulary: false,
        dictation_spoken_code: true,
        dictation_cancel_by_voice: true,
        dictation_music: Default::default(),
        dictation_double_tap: true,
        dictation_space_lock: true,
        dictation_escape_cancel: true,
        dictation_keep: dictation_keep(),
        zeca_species: "papa".into(),
        zeca_look: Outfit::Sunglasses,
        flock: Flock::World,
        cast: vults_core::flock::Cast::VULTS,
        visitors: false,
        presence: crate::panel::Presence::Island,
        notifications: true,
        quiet_when_watching: true,
        keep_awake: true,
        widget: None,
        open_links: OpenLinks::System,
        session_names: Vec::new(),
        projects: BTreeMap::new(),
        machine_projects: BTreeMap::new(),
        dnd_until: None,
        history: true,
        recap_shown_week: None,
        language: None,
        theme: Theme::Dark,
        codex_usage: None,
        antigravity_usage: None,
        grok_usage: false,
        claude_usage: false,
        claude_resets: false,
        price_updates: false,
        usage_keep_days: USAGE_KEEP_DEFAULT,
        price_overrides: BTreeMap::new(),
        update_consent: crate::update::rules::Consent::Unasked,
        native_chat: true,
        chat_fallback: None,
        chat_engine: None,
        chat_titles: false,
        chat_settle_days: None,
        chat_access: ChatAccess::Ask,
        chat_work_log: ChatWorkLog::All,
        specialist_access: BTreeMap::new(),
        specialist_github: BTreeMap::new(),
        specialist_check: BTreeMap::new(),
        chat_picks: BTreeMap::new(),
        project_instructions: BTreeMap::new(),
        project_actions: BTreeMap::new(),
        chat_worktrees: Default::default(),
        nest_size: None,
        web: false,
        memory: false,
        journal_summary: false,
        journal_summary_since: None,
        local_embeddings: false,
        memory_suggest: false,
        sleep: false,
        zeca_speaks: Default::default(),
        debrief_told: None,
        routines: false,
        web_engine: web_engine(),
        searxng_url: None,
        phone: false,
        phone_transport: phone_transport(),
        phone_relay: None,
        phone_listen: None,
        setup_done: true,
    };
    assert_eq!(s, expected);
}

#[test]
fn the_chat_work_log_defaults_to_all_and_ignores_unknown_values() {
    assert_eq!(Settings::default().chat_work_log, ChatWorkLog::All);
    for (raw, expected) in [
        ("all", ChatWorkLog::All),
        ("hide-succeeded", ChatWorkLog::HideSucceeded),
        ("errors", ChatWorkLog::Errors),
        ("zen", ChatWorkLog::Zen),
    ] {
        let (s, clean) = parse(&format!(r#"{{ "version": 56, "chat_work_log": "{raw}" }}"#));
        assert!(clean);
        assert_eq!(s.chat_work_log, expected);
    }
    let (s, clean) = parse(r#"{ "version": 56, "chat_work_log": "future-mode" }"#);
    assert!(clean);
    assert_eq!(s.chat_work_log, ChatWorkLog::All);
    assert!(serde_json::to_value(&s).unwrap().get("chat_work_log").is_none());
}

#[test]
fn the_island_spot_is_kept_and_a_word_not_known_is_the_top() {
    let (s, _) = parse(r#"{ "version": 55, "island_spot": "taskbar-status" }"#);
    assert_eq!(s.island_spot, IslandSpot::TaskbarStatus);
    let saved = serde_json::to_value(&s).unwrap();
    assert_eq!(saved["island_spot"], "taskbar-status");
    let (s, _) = parse(r#"{ "version": 55, "island_spot": "taskbar-left" }"#);
    assert_eq!(s.island_spot, IslandSpot::Top);
    // The top is the default and is not written: an older release reads the file unchanged.
    assert!(serde_json::to_value(&s).unwrap().get("island_spot").is_none());
}

#[test]
fn an_upgrade_keeps_codex_usage_only_where_codex_is_installed() {
    let old = include_str!("../../tests/fixtures/settings-0.1.0.json");
    assert!(before_usage(old));
    let (mut s, _) = read(old);
    assert!(upgrade_usage(&mut s, true, || true));
    assert_eq!(s.codex_usage, Some(true));
    let (mut s, _) = read(old);
    assert!(upgrade_usage(&mut s, true, || false));
    assert_eq!(s.codex_usage, Some(false));
    // Decided once: the user's choice is never decided again, even with Codex installed later.
    assert!(!upgrade_usage(&mut s, true, || panic!("not asked again")));
    assert_eq!(s.codex_usage, Some(false));
    let (s, _) = read(&serde_json::to_string(&s).unwrap());
    assert_eq!(s.codex_usage, Some(false), "the choice is written to the file");
}

#[test]
fn an_upgrade_keeps_antigravity_usage_only_where_agy_is_installed() {
    let old = include_str!("../../tests/fixtures/settings-0.1.0.json");
    let (mut s, _) = read(old);
    assert!(upgrade_antigravity_usage(&mut s, true, || true));
    assert_eq!(s.antigravity_usage, Some(true));
    assert!(!upgrade_antigravity_usage(&mut s, true, || panic!(
        "decided once"
    )));
    let (mut s, _) = read(old);
    assert!(upgrade_antigravity_usage(&mut s, true, || false));
    assert_eq!(s.antigravity_usage, Some(false));
    let (mut s, _) = read("not json");
    upgrade_antigravity_usage(&mut s, false, || true);
    assert_eq!(
        s.antigravity_usage,
        Some(false),
        "an unreadable file never turns a request on"
    );
}

/// A file we could not read, or a version 16 one without the key, never turns it on.
#[test]
fn only_an_older_file_read_in_full_gets_codex_usage_on() {
    for text in [
        "not json",
        "[1]",
        r#"{ "version": 16 }"#,
        r#"{ "version": 3, "codex_usage": "yes" }"#,
    ] {
        let (mut s, aside) = read(text);
        let older = aside.is_none() && before_usage(text);
        upgrade_usage(&mut s, older, || true);
        assert_eq!(s.codex_usage, Some(false), "{text}");
    }
}

#[test]
fn a_version_4_file_in_panel_mode_keeps_it_as_the_panel_preset() {
    // What version 4 wrote, beside 0.1.0's keys: the place (now a preset) and notifications.
    let mut file: serde_json::Value =
        serde_json::from_str(include_str!("../../tests/fixtures/settings-0.1.0.json")).unwrap();
    file["version"] = 4.into();
    file["presence"] = "panel".into();
    file["notifications"] = false.into();
    let (s, aside) = read(&file.to_string());
    assert_eq!(aside, None, "nothing to keep aside: every key is understood");
    assert_eq!(s.version, VERSION);
    assert_eq!(s.presence, crate::panel::Presence::Panel);
    assert!(!s.notifications);
    assert_eq!(
        (s.zeca_look, s.fold_after),
        (vults_core::looks::Outfit::Sunglasses, 30)
    );
}

#[test]
fn a_newer_file_is_read_as_far_as_understood_and_kept_aside() {
    let (s, aside) = read(r#"{ "version": 90, "sounds": false, "from_the_future": [1] }"#);
    assert_eq!(
        aside.as_deref(),
        Some("v90"),
        "a save would drop its new keys: keep a copy"
    );
    assert!(!s.sounds);
    // Until `load` keeps the copy, the version stays newer and `save` refuses to write.
    assert_eq!(s.version, 90);
    assert!(too_new(&s));
    // A newer file with a field we can't read is still labelled by its version.
    let (s, aside) = read(r#"{ "version": 100, "sounds": false, "fold_after": "soon" }"#);
    assert_eq!(
        (aside.as_deref(), s.sounds, s.fold_after),
        (Some("v100"), false, 15)
    );
    let (_, aside) = read(r#"{ "version": 1, "fold_after": "soon" }"#);
    assert_eq!(aside.as_deref(), Some("bad"));
}

#[test]
fn a_good_file_is_read_whole_and_garbage_is_defaults() {
    let (s, clean) = parse(&format!(
        r#"{{ "version": 1, "rules": [{RULE}], "now_playing": true }}"#
    ));
    assert!(clean);
    assert!(s.now_playing && s.rules.len() == 1);
    let (s, clean) = parse("{ not json");
    assert!(!clean);
    assert_eq!(s, Settings::default());
}

#[test]
fn the_volume_is_read_and_defaults_to_how_loud_0_1_0_played() {
    let (s, _) = parse(r#"{ "version": 2, "volume": 80 }"#);
    assert_eq!(s.volume, 80);
    let (s, clean) = parse(r#"{ "version": 2, "volume": 300 }"#);
    assert_eq!((clean, s.volume), (false, 50), "out of a byte: the default");
    // Over 100 is still read; the app and `set_volume` play it at 100.
    let (s, clean) = parse(r#"{ "version": 2, "volume": 200 }"#);
    assert_eq!((clean, s.volume.min(VOLUME_MAX)), (true, 100));
    assert_eq!(Settings::default().volume, 50);
}

#[test]
fn the_flock_and_zecas_species_are_read_and_default() {
    use vults_core::looks::Outfit;
    let (s, clean) = parse(r#"{ "version": 1, "zeca_species": "papa", "flock": "world" }"#);
    assert!(clean);
    assert_eq!(
        (s.zeca_species.as_str(), s.flock),
        ("papa", vults_core::flock::Flock::World)
    );
    let (s, _) = parse(r#"{ "version": 1, "flock": "mars" }"#);
    assert_eq!(
        (s.zeca_species.as_str(), s.flock),
        ("atratus", vults_core::flock::Flock::Brazil)
    );
    assert_eq!(s.cast, vults_core::flock::Cast::VULTS, "the vultures by default");
    let (s, _) = parse(r#"{ "version": 1, "cast": "warriors" }"#);
    assert_eq!(s.cast.id(), "warriors");
    let (s, _) = parse(r#"{ "version": 1 }"#);
    assert!(s.visitors, "rare visitors are on until the user turns them off");
    let (s, _) = parse(r#"{ "version": 1, "visitors": false }"#);
    assert!(!s.visitors);
    assert_eq!(s.zeca_look, Outfit::Auto, "the calendar's look by default");
    let (s, _) = parse(r#"{ "version": 1, "zeca_look": "witch-hat" }"#);
    assert_eq!(s.zeca_look, Outfit::WitchHat);
    // A look this version does not draw falls back to the calendar, and only that field does.
    let (s, _) = parse(r#"{ "version": 1, "zeca_look": "top-hat", "visitors": false }"#);
    assert_eq!((s.zeca_look, s.visitors), (Outfit::Auto, false));
}

#[test]
fn the_preset_is_read_and_defaults_to_the_island() {
    use crate::panel::Presence;
    assert_eq!(Settings::default().presence, Presence::Island);
    // Version 4's two places are the first two presets, under the same key.
    for (word, presence) in [("island", Presence::Island), ("panel", Presence::Panel)] {
        let (s, aside) = read(&format!(r#"{{ "version": 4, "presence": "{word}" }}"#));
        assert_eq!((s.presence, s.version, aside), (presence, VERSION, None));
    }
    for (word, presence) in [("quiet", Presence::Quiet), ("paused", Presence::Paused)] {
        let (s, clean) = parse(&format!(r#"{{ "version": 5, "presence": "{word}" }}"#));
        assert!(clean);
        assert_eq!(s.presence, presence);
    }
    // A preset this version does not know falls back to the island, and only that field does.
    let (s, _) = parse(r#"{ "version": 5, "presence": "nest", "visitors": false }"#);
    assert_eq!((s.presence, s.visitors), (Presence::Island, false));
}

#[test]
fn chat_picks_round_trip_and_stay_out_when_empty() {
    let text =
        r#"{ "version": 16, "chat_picks": { "/w": { "claude": { "model": "sonnet", "effort": "high" } } } }"#;
    let (s, clean) = parse(text);
    assert!(clean);
    let pick = &s.chat_picks["/w"]["claude"];
    assert_eq!(
        (pick.model.as_deref(), pick.effort.as_deref()),
        (Some("sonnet"), Some("high"))
    );
    let back = serde_json::to_value(&s).unwrap();
    assert_eq!(back["chat_picks"]["/w"]["claude"]["effort"], "high");
    assert!(
        serde_json::to_value(Settings::default())
            .unwrap()
            .get("chat_picks")
            .is_none()
    );
}

#[test]
fn the_native_chat_is_on_until_turned_off() {
    assert!(Settings::default().native_chat);
    let (s, aside) = read(r#"{ "version": 16 }"#);
    assert!(
        s.native_chat && aside.is_none(),
        "a file from before the switch has it"
    );
    let (s, clean) = parse(r#"{ "version": 16, "native_chat": false }"#);
    assert!(clean && !s.native_chat);
}

#[test]
fn theme_defaults_to_dark_and_keeps_a_choice() {
    assert_eq!(Settings::default().theme, Theme::Dark);
    let (light, clean) = parse(r#"{ "version": 23, "theme": "light" }"#);
    assert!(clean && light.theme == Theme::Light);
    let encoded = serde_json::to_string(&light).unwrap();
    assert_eq!(parse(&encoded).0.theme, Theme::Light);
    assert_eq!(
        parse(r#"{ "version": 23, "theme": "unknown" }"#).0.theme,
        Theme::Dark
    );
    let garoa = serde_json::to_string(&Theme::SpNightGaroa).unwrap();
    assert_eq!(garoa, r#""sp-night-garoa""#);
    // Black, the name before version 45, reads as Dark.
    assert_eq!(
        parse(r#"{ "version": 44, "theme": "black" }"#).0.theme,
        Theme::Dark
    );
    assert_eq!(
        parse(r#"{ "version": 45, "theme": "sp-night-jaragua" }"#).0.theme,
        Theme::SpNightJaragua
    );
}

#[test]
fn the_chat_asks_until_the_user_chooses_otherwise() {
    assert_eq!(Settings::default().chat_access, ChatAccess::Ask);
    let (s, aside) = read(r#"{ "version": 21 }"#);
    assert!(s.chat_access == ChatAccess::Ask && aside.is_none());
    let (s, clean) = parse(r#"{ "version": 22, "chat_access": "full" }"#);
    assert!(clean && s.chat_access == ChatAccess::Full);
    // A value from another version reads as asking, never as more access.
    let (s, clean) = parse(r#"{ "version": 22, "chat_access": "everything" }"#);
    assert!(!clean && s.chat_access == ChatAccess::Ask);
}

#[test]
fn github_snapshot_choice_roundtrips_and_preserves_existing_defaults() {
    assert!(Settings::default().zeca_github_snapshot);
    assert!(!Settings::default().zeca_github_work_item);
    let (saved, clean) = parse(r#"{ "version": 23, "zeca_github_snapshot": false }"#);
    assert!(clean);
    assert!(!saved.zeca_github_snapshot);
    assert!(
        !parse(&serde_json::to_string(&saved).unwrap())
            .0
            .zeca_github_snapshot
    );
    assert!(
        !parse(r#"{ "version": 43, "zeca_github_snapshot": true }"#)
            .0
            .zeca_github_work_item
    );
    let mut live = saved;
    live.zeca_github_work_item = true;
    assert!(
        parse(&serde_json::to_string(&live).unwrap())
            .0
            .zeca_github_work_item
    );
}

#[test]
fn specialist_access_is_per_profile_and_defaults_to_ask() {
    assert!(Settings::default().specialist_access.is_empty());
    let (s, clean) =
        parse(r#"{ "version": 23, "specialist_access": { "reviewer": "full", "custom-4": "policies" } }"#);
    assert!(clean);
    assert_eq!(s.specialist_access["reviewer"], ChatAccess::Full);
    assert_eq!(s.specialist_access["custom-4"], ChatAccess::Policies);
    let encoded = serde_json::to_string(&s).unwrap();
    assert_eq!(parse(&encoded).0.specialist_access, s.specialist_access);
    let (invalid, clean) = parse(r#"{ "version": 23, "specialist_access": { "reviewer": "unrestricted" } }"#);
    assert!(!clean || invalid.specialist_access.is_empty());
}

#[test]
fn a_saved_zeca_switch_is_read_and_dropped() {
    // Zeca is always on now: the old switch, either way, reads cleanly and is not written back.
    for text in [
        r#"{ "version": 6, "zeca": false }"#,
        r#"{ "version": 6, "zeca": true }"#,
    ] {
        let (s, aside) = read(text);
        assert!(aside.is_none());
        assert!(!serde_json::to_string(&s).unwrap().contains("\"zeca\""));
    }
}

#[test]
fn links_open_in_the_system_browser_until_the_preview_is_chosen_and_its_lab_is_on() {
    let mut s = Settings::default();
    assert_eq!(s.open_links, OpenLinks::System);
    assert!(!s.links_in_preview());
    s.open_links = OpenLinks::Preview;
    assert!(!s.links_in_preview(), "chosen, but the Lab is off");
    s.labs.insert(vults_core::labs::Lab::Preview.id().into(), true);
    assert!(s.links_in_preview());
    s.labs.clear();
    assert!(
        !s.links_in_preview(),
        "the Lab off sends links back to the system browser"
    );
    assert_eq!(
        s.open_links,
        OpenLinks::Preview,
        "and the choice is kept for when it is on"
    );
    // Read and written: the default is not written, the preview is.
    let (s, clean) = parse(r#"{ "version": 54, "open_links": "preview", "labs": { "preview": true } }"#);
    assert!(clean && s.links_in_preview());
    assert!(
        !serde_json::to_string(&Settings::default())
            .unwrap()
            .contains("open_links")
    );
    // A value this version does not know: the system browser.
    let (s, _) = parse(r#"{ "version": 54, "open_links": "elsewhere" }"#);
    assert_eq!(s.open_links, OpenLinks::System);
}

#[test]
fn the_widget_is_off_until_a_corner_is_picked() {
    use crate::widget::Corner;
    assert_eq!(Settings::default().widget, None);
    let (s, aside) = read(r#"{ "version": 6, "zeca": false }"#);
    assert!(
        s.widget.is_none() && aside.is_none(),
        "a file from before it has none"
    );
    let (s, clean) = parse(r#"{ "version": 7, "widget": "top-left" }"#);
    assert!(clean);
    assert_eq!(s.widget, Some(Corner::TopLeft));
    // A corner this version does not know: no widget, and only that field falls back.
    let (s, _) = parse(r#"{ "version": 7, "widget": "middle", "visitors": false }"#);
    assert_eq!((s.widget, s.visitors), (None, false));
}

#[test]
fn the_enabled_machines_are_kept_and_an_older_file_has_none() {
    use vults_core::MachineId;
    // A file of the version before: read in full, nothing turned on, nothing added to it.
    let old = format!(r#"{{ "version": 53, "rules": [{RULE}], "labs": {{ "wsl": true }} }}"#);
    let (mut s, aside) = read(&old);
    assert!(aside.is_none(), "read in full");
    assert_eq!((s.version, s.rules.len()), (VERSION, 1));
    assert!(s.machines.is_empty() && s.machines_on().is_empty());
    let written = serde_json::to_value(&s).unwrap();
    assert!(written.get("machines").is_none(), "none on writes no key");
    // Turned on: kept by name, and held only while the Lab is on.
    let arch = MachineId::wsl("archlinux").unwrap();
    let ubuntu = MachineId::wsl("Ubuntu 24.04").unwrap();
    s.machines.extend([arch.clone(), ubuntu.clone()]);
    let written = serde_json::to_value(&s).unwrap();
    assert_eq!(
        written["machines"],
        serde_json::json!(["wsl:Ubuntu 24.04", "wsl:archlinux"])
    );
    let (back, aside) = read(&written.to_string());
    assert!(aside.is_none());
    assert_eq!(back.machines, s.machines);
    assert_eq!(back.machines_on().len(), 2);
    let mut off = back.clone();
    off.labs.clear();
    assert!(off.machines_on().is_empty(), "Lab off: no distro is held");
    assert_eq!(
        off.machines.len(),
        2,
        "and the choice is kept for when it is on again"
    );
    // This computer is never a machine to start, whatever the file says.
    let (odd, _) = read(r#"{ "version": 54, "labs": { "wsl": true }, "machines": ["local", "wsl:Debian"] }"#);
    assert_eq!(
        odd.machines_on().into_iter().collect::<Vec<_>>(),
        [MachineId::wsl("Debian").unwrap()]
    );
}

#[test]
fn forgetting_a_machine_removes_its_rules_and_projects_and_no_others() {
    use vults_core::{MachineId, ProjectKey, ProjectPrefs, Rule};
    let ubuntu = MachineId::wsl("Ubuntu").unwrap();
    let debian = MachineId::wsl("Debian").unwrap();
    let rule = |machine: &MachineId| Rule {
        machine: machine.clone(),
        agent: vults_protocol::AgentKind::Claude,
        cwd: "/home/me/site".into(),
        tool: "Bash".into(),
        target: "Bash · cargo test".into(),
    };
    let pinned = ProjectPrefs {
        pin: true,
        ..ProjectPrefs::default()
    };
    let project = |machine: &MachineId| ProjectKey {
        machine: machine.clone(),
        folder: "/home/me/site".into(),
    };
    let (mut s, _) = read(r#"{ "version": 54 }"#);
    s.set_rules(vec![rule(&MachineId::local()), rule(&ubuntu), rule(&debian)]);
    s.set_project_prefs(&BTreeMap::from([
        (project(&MachineId::local()), pinned.clone()),
        (project(&ubuntu), pinned.clone()),
        (project(&debian), pinned.clone()),
    ]));
    s.machines.insert(ubuntu.clone());
    s.forget_machine(&ubuntu);
    assert_eq!(s.all_rules(), [rule(&MachineId::local()), rule(&debian)]);
    assert_eq!(
        s.project_prefs().keys().cloned().collect::<Vec<_>>(),
        [project(&MachineId::local()), project(&debian)]
    );
    assert!(
        s.machines.contains(&ubuntu),
        "forgetting its rules does not turn it off"
    );
    // This computer is never forgotten.
    s.forget_machine(&MachineId::local());
    assert_eq!((s.rules.len(), s.projects.len()), (1, 1));
}

#[test]
fn a_file_from_before_machines_is_this_computers_and_is_written_as_it_was() {
    use vults_core::{MachineId, ProjectKey};
    let old = format!(
        r#"{{ "version": 52, "rules": [{RULE}], "projects": {{ "/home/me/site": {{ "pin": true }} }} }}"#
    );
    let (s, aside) = read(&old);
    assert!(aside.is_none(), "read in full");
    assert_eq!(s.version, VERSION);
    assert_eq!(s.rules.len(), 1);
    assert_eq!(s.rules[0].machine, MachineId::local());
    assert_eq!(s.all_rules(), s.rules);
    assert!(s.machine_rules.is_empty() && s.machine_projects.is_empty());
    let projects = s.project_prefs();
    assert_eq!(
        projects.keys().collect::<Vec<_>>(),
        [&ProjectKey::local("/home/me/site")]
    );
    assert!(projects[&ProjectKey::local("/home/me/site")].pin);
    // Written back with no machine anywhere: a release from before machines reads all of it.
    let text = serde_json::to_string(&s).unwrap();
    assert!(!text.contains("machine"), "{text}");
    let written: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(
        written["rules"][0],
        serde_json::from_str::<serde_json::Value>(RULE).unwrap()
    );
    assert_eq!(
        written["projects"],
        serde_json::json!({ "/home/me/site": { "pin": true } })
    );
    // What the core saves for this computer alone leaves the file the same.
    let mut again = s.clone();
    again.set_rules(s.all_rules());
    again.set_project_prefs(&projects);
    assert_eq!(again, s);
}

#[test]
fn another_machines_rules_and_projects_are_kept_apart_from_this_computers() {
    use vults_core::{MachineId, ProjectKey, ProjectPrefs};
    let ubuntu = MachineId::wsl("Ubuntu").unwrap();
    let here: vults_core::Rule = serde_json::from_str(RULE).unwrap();
    let there = vults_core::Rule {
        machine: ubuntu.clone(),
        ..here.clone()
    };
    let pinned = ProjectPrefs {
        pin: true,
        ..ProjectPrefs::default()
    };
    let muted = ProjectPrefs {
        mute: true,
        ..ProjectPrefs::default()
    };
    // The same folder path on both.
    let projects = BTreeMap::from([
        (ProjectKey::local("/home/me/site"), pinned),
        (
            ProjectKey {
                machine: ubuntu,
                folder: "/home/me/site".into(),
            },
            muted,
        ),
    ]);
    let mut s = Settings::default();
    s.set_rules(vec![there.clone(), here.clone()]);
    s.set_project_prefs(&projects);
    assert_eq!(
        (&s.rules, &s.machine_rules),
        (&vec![here.clone()], &vec![there.clone()])
    );
    assert_eq!(s.all_rules(), [here, there]);
    assert_eq!(s.project_prefs(), projects);
    // What a release from before machines reads (`rules`, `projects`) is this computer's only:
    // it never takes the distro's rule for one of its own.
    let text = serde_json::to_string(&s).unwrap();
    let written: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(written["rules"].as_array().unwrap().len(), 1);
    assert!(written["rules"][0].get("machine").is_none());
    assert_eq!(written["machine_rules"][0]["machine"], "wsl:Ubuntu");
    assert_eq!(
        written["projects"],
        serde_json::json!({ "/home/me/site": { "pin": true } })
    );
    assert_eq!(
        written["machine_projects"],
        serde_json::json!({ "wsl:Ubuntu": { "/home/me/site": { "mute": true } } })
    );
    let (back, clean) = parse(&text);
    assert!(clean);
    assert_eq!(back, s);
    // A machine this version cannot name: those rules fall back to none, never to this computer.
    let (odd, clean) = parse(&text.replace("wsl:Ubuntu", "elsewhere"));
    assert!(!clean);
    assert!(odd.machine_rules.is_empty() && odd.machine_projects.is_empty());
    assert_eq!(odd.rules, s.rules);
    // With the last of them gone, the keys are not written.
    s.set_rules(s.rules.clone());
    s.set_project_prefs(&BTreeMap::new());
    assert!(!serde_json::to_string(&s).unwrap().contains("machine"));
}

#[test]
fn project_prefs_are_read_by_folder_and_a_version_7_file_has_none() {
    let (s, aside) = read(r#"{ "version": 7, "widget": "top-left" }"#);
    assert!(s.projects.is_empty() && aside.is_none());
    let (s, clean) = parse(
        r#"{ "version": 8, "projects": { "/home/me/site": { "pin": true }, "/home/me/x": { "mute": true, "hide": true } } }"#,
    );
    assert!(clean);
    assert!(s.projects["/home/me/site"].pin);
    let x = &s.projects["/home/me/x"];
    assert!(x.mute && x.hide && !x.pin && x.species.is_none());
    // Only the choices that are on are written.
    let text = serde_json::to_string(&s).unwrap();
    assert!(text.contains(r#""/home/me/site":{"pin":true}"#), "{text}");
    assert!(
        !serde_json::to_string(&Settings::default())
            .unwrap()
            .contains("projects")
    );
}

#[test]
fn a_projects_bird_is_read_and_written_only_when_chosen() {
    let (s, clean) = parse(
        r#"{ "version": 12, "projects": { "/home/me/site": { "species": "vultur" }, "/home/me/x": { "pin": true } } }"#,
    );
    assert!(clean);
    assert_eq!(s.projects["/home/me/site"].species.as_deref(), Some("vultur"));
    let text = serde_json::to_string(&s).unwrap();
    assert!(text.contains(r#""/home/me/site":{"species":"vultur"}"#), "{text}");
    assert!(text.contains(r#""/home/me/x":{"pin":true}"#), "{text}");
}

#[test]
fn the_language_is_the_choice_else_the_systems() {
    use vults_core::i18n::Lang;
    assert_eq!(resolve(Some("es")), Lang::Es);
    assert_eq!(resolve(Some("pt-BR")), Lang::PtBr);
    let (s, clean) = parse(r#"{ "version": 15, "language": "zh" }"#);
    assert!(clean && s.language.as_deref() == Some("zh"));
    let (s, _) = parse(r#"{ "version": 14 }"#);
    assert!(s.language.is_none(), "a file from before follows the system");
}

#[test]
fn the_history_is_on_until_turned_off() {
    let (s, _) = parse(r#"{ "version": 12 }"#);
    assert!(s.history, "a file from before it keeps a history");
    let (s, clean) = parse(r#"{ "version": 13, "history": false }"#);
    assert!(clean && !s.history);
}

#[test]
fn do_not_disturb_is_read_and_a_past_one_is_off() {
    let (s, aside) = read(r#"{ "version": 8, "widget": "top-left" }"#);
    assert!(
        s.dnd_until.is_none() && aside.is_none(),
        "a file from before it has none"
    );
    let later = epoch_now() + 600;
    let (s, clean) = parse(&format!(r#"{{ "version": 9, "dnd_until": {later} }}"#));
    assert!(clean);
    assert_eq!(s.dnd_until, Some(later));
    assert!(dnd_instant(s.dnd_until).is_some());
    assert!(dnd_instant(Some(epoch_now() - 1)).is_none(), "past: off");
    assert!(
        !serde_json::to_string(&Settings::default())
            .unwrap()
            .contains("dnd")
    );
}

#[test]
fn the_speech_keys_of_0_1_5_are_dropped_quietly() {
    let (s, aside) =
        read(r#"{ "version": 10, "speak": true, "speak_voices": { "pt": "pf_dora" }, "visitors": false }"#);
    assert!(aside.is_none(), "no copy kept for keys we no longer have");
    assert!(!s.visitors);
}

#[test]
fn notifications_are_on_until_turned_off() {
    assert!(Settings::default().notifications);
    let (s, _) = parse(r#"{ "version": 3 }"#);
    assert!(s.notifications, "a file from before them gets them");
    let (s, clean) = parse(r#"{ "version": 4, "notifications": false }"#);
    assert!(clean && !s.notifications);
}
