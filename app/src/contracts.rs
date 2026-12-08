//! Wire contracts shared between `app` and `ui/src/contracts.gen.ts`.
//! Keeps Tauri event names, public settings, and partial settings deltas in one Rust source of truth.

/// Canonical Tauri event channel names emitted by `app` and listened to by `ui/src/bridge.ts`.
#[allow(dead_code)]
pub mod events {
    pub const AGENT_PROFILE_STATE: &str = "agent-profile-state";
    pub const AWAY: &str = "away";
    pub const CHAT: &str = "chat";
    pub const CHAT_BEHIND: &str = "chat-behind";
    pub const CHAT_RESUME: &str = "chat-resume";
    pub const CHAT_SYNC: &str = "chat-sync";
    pub const CHAT_TITLED: &str = "chat-titled";
    pub const DICTATION: &str = "dictation";
    pub const DICTATION_HISTORY: &str = "dictation-history";
    pub const DICTATION_OVERLAY_READY: &str = "dictation-overlay-ready";
    pub const DICTATION_PERMISSION: &str = "dictation-permission";
    pub const DICTATION_STYLES: &str = "dictation-styles";
    pub const DRAG: &str = "drag";
    pub const FILE_DROP_READY: &str = "file-drop-ready";
    pub const FILES: &str = "files";
    pub const JUMP_FAILED: &str = "jump-failed";
    pub const MACHINES: &str = "machines";
    pub const MEDIA: &str = "media";
    pub const MEDIA_AUDIO_CLEARED: &str = "media-audio-cleared";
    pub const MEETING_ARCHIVE_ERASED: &str = "meeting-archive-erased";
    pub const MEMORY: &str = "memory";
    pub const MODEL_PRICES: &str = "model-prices";
    pub const MONITORS: &str = "monitors";
    pub const NEST_FULL: &str = "nest-full";
    pub const NEST_HOLDS: &str = "nest-holds";
    pub const NEST_OPEN: &str = "nest-open";
    pub const NEST_TAB: &str = "nest-tab";
    pub const OPEN_CHAT: &str = "open-chat";
    pub const OPEN_ISLAND: &str = "open-island";
    pub const OPEN_NOW: &str = "open-now";
    pub const PHONE: &str = "phone";
    pub const PLACE: &str = "place";
    pub const POINTER: &str = "pointer";
    pub const PREVIEW_HISTORY: &str = "preview-history";
    pub const PREVIEW_PAGE: &str = "preview-page";
    pub const PREVIEW_REFUSED: &str = "preview-refused";
    pub const PREVIEW_TITLE: &str = "preview-title";
    pub const ROUTINES: &str = "routines";
    pub const ROW_MERGED: &str = "row-merged";
    pub const SETTINGS: &str = "settings";
    pub const SETTINGS_MODAL: &str = "settings-modal";
    pub const SETTINGS_SECTION: &str = "settings-section";
    pub const SHORTCUT: &str = "shortcut";
    pub const SHORTCUT_KEYS: &str = "shortcut-keys";
    pub const SPECIALIST_CHAT: &str = "specialist-chat";
    pub const SPECIALIST_CHAT_SYNC: &str = "specialist-chat-sync";
    pub const SPEND_CHANGED: &str = "spend-changed";
    pub const TEXT_QUESTION: &str = "text-question";
    pub const UPDATE_NOTICE: &str = "update-notice";
    pub const USAGE: &str = "usage";
    pub const VIEW: &str = "view";
    pub const VOICE_DOWNLOAD: &str = "voice-download";
    pub const VOICE_LEVEL: &str = "voice-level";
    pub const VOICE_PARTIAL: &str = "voice-partial";
    pub const VOICE_SILENCE: &str = "voice-silence";
    pub const WINDOWS_SHORTCUTS: &str = "windows-shortcuts";

    pub const ALL: &[&str] = &[
        AGENT_PROFILE_STATE,
        AWAY,
        CHAT,
        CHAT_BEHIND,
        CHAT_RESUME,
        CHAT_SYNC,
        CHAT_TITLED,
        DICTATION,
        DICTATION_HISTORY,
        DICTATION_OVERLAY_READY,
        DICTATION_PERMISSION,
        DICTATION_STYLES,
        DRAG,
        FILE_DROP_READY,
        FILES,
        JUMP_FAILED,
        MACHINES,
        MEDIA,
        MEDIA_AUDIO_CLEARED,
        MEETING_ARCHIVE_ERASED,
        MEMORY,
        MODEL_PRICES,
        MONITORS,
        NEST_FULL,
        NEST_HOLDS,
        NEST_OPEN,
        NEST_TAB,
        OPEN_CHAT,
        OPEN_ISLAND,
        OPEN_NOW,
        PHONE,
        PLACE,
        POINTER,
        PREVIEW_HISTORY,
        PREVIEW_PAGE,
        PREVIEW_REFUSED,
        PREVIEW_TITLE,
        ROUTINES,
        ROW_MERGED,
        SETTINGS,
        SETTINGS_MODAL,
        SETTINGS_SECTION,
        SHORTCUT,
        SHORTCUT_KEYS,
        SPECIALIST_CHAT,
        SPECIALIST_CHAT_SYNC,
        SPEND_CHANGED,
        TEXT_QUESTION,
        UPDATE_NOTICE,
        USAGE,
        VIEW,
        VOICE_DOWNLOAD,
        VOICE_LEVEL,
        VOICE_PARTIAL,
        VOICE_SILENCE,
        WINDOWS_SHORTCUTS,
    ];
}

/// `ui/src/contracts.gen.ts`: app-level wire types generated from Rust so TS cannot drift from them.
#[cfg(test)]
pub(crate) mod ts {
    use std::collections::{BTreeMap, BTreeSet};

    use serde::Serialize;
    use ts_rs::{Config, TS};

    use super::events;
    use crate::chat::ApiStatus;
    use crate::settings::{
        ChatAccess, DictationCommandsKey, DictationGestureKey, DictationProcessingKey, Public, SettingsPatch,
    };
    use crate::widget::Corner;

    const PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../ui/src/contracts.gen.ts");
    const REGEN: &str = "VULTS_REGEN=1 cargo test -p vults-app contracts_ts";

    // Lower crates stay free of ts-rs, and settings enums with `serde(other)` / `serde(alias)`
    // avoid proc-macro warnings via twin enums held to the real types by exhaustive match tests.

    #[derive(Serialize, TS)]
    #[serde(rename_all = "kebab-case")]
    pub(crate) enum Theme {
        Light,
        SpNightPaulista,
        SpNightGaroa,
        SpNightJaragua,
        Dark,
    }

    #[derive(Serialize, TS)]
    #[serde(rename_all = "kebab-case")]
    pub(crate) enum IslandSpot {
        TaskbarCenter,
        TaskbarStatus,
        Top,
    }

    #[derive(Serialize, TS)]
    #[serde(rename_all = "kebab-case")]
    pub(crate) enum OpenLinks {
        Preview,
        System,
    }

    #[derive(Serialize, TS)]
    #[serde(rename_all = "kebab-case")]
    pub(crate) enum ChatWorkLog {
        All,
        HideSucceeded,
        Errors,
        Zen,
    }

    #[derive(Serialize, TS)]
    #[serde(rename_all = "kebab-case")]
    pub(crate) enum SteerOutcome {
        Steered,
        Refused,
        Indeterminate,
    }

    #[derive(Serialize, TS)]
    #[serde(rename_all = "lowercase")]
    pub(crate) enum DictationStyle {
        Verbatim,
        Natural,
        Polished,
        Prompt,
    }

    #[derive(Serialize, TS)]
    pub(crate) enum DictationOutputLanguage {
        #[serde(rename = "en")]
        English,
        #[serde(rename = "pt-BR")]
        BrazilianPortuguese,
        #[serde(rename = "es")]
        Spanish,
        #[serde(rename = "zh")]
        SimplifiedChinese,
    }

    #[derive(Serialize, TS)]
    #[serde(rename_all = "lowercase")]
    pub(crate) enum DictationMusic {
        Lower,
        Pause,
        Leave,
    }

    #[derive(Serialize, TS)]
    #[serde(rename_all = "kebab-case")]
    pub(crate) enum ZecaSpeaks {
        Now,
        Debrief,
        Never,
    }

    #[derive(Serialize, TS)]
    #[serde(rename_all = "lowercase")]
    pub(crate) enum Flock {
        Brazil,
        Americas,
        World,
    }

    /// A cast's id ("vults", or a drawn cast's folder name under ui/src/character/casts).
    #[derive(Serialize, TS)]
    pub(crate) struct Cast(pub(crate) String);

    #[derive(Serialize, TS)]
    #[serde(rename_all = "lowercase")]
    pub(crate) enum Presence {
        Island,
        Panel,
        Quiet,
        Paused,
    }

    #[derive(Serialize, TS)]
    #[serde(rename_all = "camelCase")]
    pub(crate) struct PriceOverride {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        pub like: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        pub input: Option<f64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        pub output: Option<f64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        pub cache_read: Option<f64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        pub cache_write: Option<f64>,
    }

    #[derive(Serialize, TS)]
    pub(crate) struct ProjectPrefs {
        #[serde(default, skip_serializing_if = "is_false")]
        #[ts(optional)]
        pub mute: Option<bool>,
        #[serde(default, skip_serializing_if = "is_false")]
        #[ts(optional)]
        pub pin: Option<bool>,
        #[serde(default, skip_serializing_if = "is_false")]
        #[ts(optional)]
        pub hide: Option<bool>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        pub species: Option<String>,
    }

    fn is_false(v: &Option<bool>) -> bool {
        !matches!(v, Some(true))
    }

    /// Partial settings delta emitted on `events::SETTINGS`.
    #[derive(Serialize, TS)]
    #[serde(rename_all = "camelCase")]
    struct SettingsChange {
        #[ts(optional)]
        labs: Option<BTreeMap<String, bool>>,
        #[ts(optional)]
        question_agents: Option<bool>,
        #[ts(optional)]
        antigravity_approvals: Option<bool>,
        #[ts(optional)]
        theme: Option<Theme>,
        #[ts(optional)]
        sounds: Option<bool>,
        #[ts(optional)]
        volume: Option<u8>,
        #[ts(optional)]
        api: Option<ApiStatus>,
        #[ts(optional)]
        fold_after: Option<u32>,
        #[ts(optional)]
        open_on_hover: Option<bool>,
        #[ts(optional)]
        voice: Option<bool>,
        #[ts(optional)]
        zeca_species: Option<String>,
        #[ts(optional)]
        visitors: Option<bool>,
        #[ts(optional)]
        presence: Option<Presence>,
        #[ts(optional)]
        zeca: Option<bool>,
        #[ts(optional)]
        native_chat: Option<bool>,
        #[ts(optional = nullable, type = "ChatProvider | null")]
        chat_fallback: Option<String>,
        #[ts(optional = nullable, type = "ChatProvider | null")]
        chat_engine: Option<String>,
        #[ts(optional)]
        chat_titles: Option<bool>,
        #[ts(optional = nullable)]
        chat_settle_days: Option<u32>,
        #[ts(optional)]
        dictation_keep: Option<String>,
        #[ts(optional)]
        dictation_sound: Option<bool>,
        #[ts(optional)]
        dictation_commands: Option<bool>,
        #[ts(optional)]
        dictation_command_media: Option<bool>,
        #[ts(optional)]
        dictation_command_apps: Option<bool>,
        #[ts(optional)]
        dictation_command_output: Option<bool>,
        #[ts(optional)]
        dictation_cleanup: Option<bool>,
        #[ts(optional)]
        meeting_summary: Option<bool>,
        #[ts(optional)]
        voice_realtime: Option<bool>,
        #[ts(optional)]
        voice_consultation: Option<bool>,
        #[ts(optional)]
        voice_codex_consultation: Option<bool>,
        #[ts(optional)]
        dictation_style: Option<DictationStyle>,
        #[ts(optional = nullable)]
        dictation_write_in: Option<DictationOutputLanguage>,
        #[ts(optional)]
        dictation_sessions_english: Option<bool>,
        #[ts(optional)]
        dictation_command_chat: Option<bool>,
        #[ts(optional)]
        dictation_music: Option<DictationMusic>,
        #[ts(optional)]
        dictation_cancel_by_voice: Option<bool>,
        #[ts(optional)]
        dictation_spoken_code: Option<bool>,
        #[ts(optional)]
        dictation_cut_repeats: Option<bool>,
        #[ts(optional)]
        dictation_retry_base: Option<bool>,
        #[ts(optional)]
        dictation_vocabulary: Option<bool>,
        #[ts(optional)]
        dictation_project_vocabulary: Option<bool>,
        #[ts(optional = nullable)]
        dictation_microphone: Option<String>,
        #[ts(optional)]
        dictation_double_tap: Option<bool>,
        #[ts(optional)]
        dictation_space_lock: Option<bool>,
        #[ts(optional)]
        dictation_escape_cancel: Option<bool>,
        #[ts(optional)]
        dictation_caption: Option<bool>,
        #[ts(optional)]
        dictation_insert: Option<bool>,
        #[ts(optional)]
        chat_access: Option<ChatAccess>,
        #[ts(optional)]
        chat_work_log: Option<ChatWorkLog>,
        #[ts(optional)]
        memory: Option<bool>,
        #[ts(optional)]
        journal_summary: Option<bool>,
        #[ts(optional)]
        local_embeddings: Option<bool>,
        #[ts(optional)]
        memory_suggest: Option<bool>,
        #[ts(optional)]
        sleep: Option<bool>,
        #[ts(optional)]
        zeca_speaks: Option<ZecaSpeaks>,
        #[ts(optional)]
        routines: Option<bool>,
        #[ts(optional, type = "Outfit")]
        zeca_look: Option<vults_core::looks::Outfit>,
        #[ts(optional = nullable)]
        widget: Option<Corner>,
        #[ts(optional)]
        open_links: Option<OpenLinks>,
        #[ts(optional)]
        projects: Option<BTreeMap<String, ProjectPrefs>>,
        #[ts(optional = nullable)]
        dnd_until: Option<u64>,
        #[ts(optional = nullable)]
        language: Option<String>,
        #[ts(optional)]
        lang: Option<String>,
        #[ts(optional)]
        history: Option<bool>,
        #[ts(optional)]
        flock: Option<Flock>,
        #[ts(optional)]
        cast: Option<Cast>,
    }

    #[test]
    fn theme_twin_serializes_the_same() {
        use crate::settings::Theme as Real;
        for real in [
            Real::Light,
            Real::SpNightPaulista,
            Real::SpNightGaroa,
            Real::SpNightJaragua,
            Real::Dark,
        ] {
            let twin = match real {
                Real::Light => Theme::Light,
                Real::SpNightPaulista => Theme::SpNightPaulista,
                Real::SpNightGaroa => Theme::SpNightGaroa,
                Real::SpNightJaragua => Theme::SpNightJaragua,
                Real::Dark => Theme::Dark,
            };
            assert_eq!(
                serde_json::to_string(&real).expect("theme"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn island_spot_twin_serializes_the_same() {
        use crate::settings::IslandSpot as Real;
        for real in [Real::TaskbarCenter, Real::TaskbarStatus, Real::Top] {
            let twin = match real {
                Real::TaskbarCenter => IslandSpot::TaskbarCenter,
                Real::TaskbarStatus => IslandSpot::TaskbarStatus,
                Real::Top => IslandSpot::Top,
            };
            assert_eq!(
                serde_json::to_string(&real).expect("island spot"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn open_links_twin_serializes_the_same() {
        use crate::settings::OpenLinks as Real;
        for real in [Real::Preview, Real::System] {
            let twin = match real {
                Real::Preview => OpenLinks::Preview,
                Real::System => OpenLinks::System,
            };
            assert_eq!(
                serde_json::to_string(&real).expect("open links"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn chat_work_log_twin_serializes_the_same() {
        use crate::settings::ChatWorkLog as Real;
        for real in [Real::All, Real::HideSucceeded, Real::Errors, Real::Zen] {
            let twin = match real {
                Real::All => ChatWorkLog::All,
                Real::HideSucceeded => ChatWorkLog::HideSucceeded,
                Real::Errors => ChatWorkLog::Errors,
                Real::Zen => ChatWorkLog::Zen,
            };
            assert_eq!(
                serde_json::to_string(&real).expect("chat work log"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn dictation_style_twin_serializes_the_same() {
        use vults_dictation::cleanup::Style as Real;
        for real in [Real::Verbatim, Real::Natural, Real::Polished, Real::Prompt] {
            let twin = match real {
                Real::Verbatim => DictationStyle::Verbatim,
                Real::Natural => DictationStyle::Natural,
                Real::Polished => DictationStyle::Polished,
                Real::Prompt => DictationStyle::Prompt,
            };
            assert_eq!(
                serde_json::to_string(&real).expect("style"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn dictation_output_language_twin_serializes_the_same() {
        use vults_dictation::cleanup::Language as Real;
        for real in [
            Real::English,
            Real::BrazilianPortuguese,
            Real::Spanish,
            Real::SimplifiedChinese,
        ] {
            let twin = match real {
                Real::English => DictationOutputLanguage::English,
                Real::BrazilianPortuguese => DictationOutputLanguage::BrazilianPortuguese,
                Real::Spanish => DictationOutputLanguage::Spanish,
                Real::SimplifiedChinese => DictationOutputLanguage::SimplifiedChinese,
            };
            assert_eq!(
                serde_json::to_string(&real).expect("language"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn dictation_music_twin_serializes_the_same() {
        use vults_platform::music::Mode as Real;
        for real in [Real::Lower, Real::Pause, Real::Leave] {
            let twin = match real {
                Real::Lower => DictationMusic::Lower,
                Real::Pause => DictationMusic::Pause,
                Real::Leave => DictationMusic::Leave,
            };
            assert_eq!(
                serde_json::to_string(&real).expect("music"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn zeca_speaks_twin_serializes_the_same() {
        use vults_core::speech::Speak as Real;
        for real in [Real::Now, Real::Debrief, Real::Never] {
            let twin = match real {
                Real::Now => ZecaSpeaks::Now,
                Real::Debrief => ZecaSpeaks::Debrief,
                Real::Never => ZecaSpeaks::Never,
            };
            assert_eq!(
                serde_json::to_string(&real).expect("speak"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn cast_twin_serializes_the_same() {
        use vults_core::flock::Cast as Real;
        for (real, twin) in Real::all().map(|c| (c, Cast(c.id().into()))) {
            assert_eq!(
                serde_json::to_string(&real).expect("cast"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn flock_twin_serializes_the_same() {
        use vults_core::flock::Flock as Real;
        for real in [Real::Brazil, Real::Americas, Real::World] {
            let twin = match real {
                Real::Brazil => Flock::Brazil,
                Real::Americas => Flock::Americas,
                Real::World => Flock::World,
            };
            assert_eq!(
                serde_json::to_string(&real).expect("flock"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn presence_twin_serializes_the_same() {
        use vults_core::Presence as Real;
        for real in Real::ALL {
            let twin = match real {
                Real::Island => Presence::Island,
                Real::Panel => Presence::Panel,
                Real::Quiet => Presence::Quiet,
                Real::Paused => Presence::Paused,
            };
            assert_eq!(
                serde_json::to_string(&real).expect("presence"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn price_override_twin_serializes_the_same() {
        use vults_agents::prices::Override as Real;
        let samples = [
            Real {
                like: Some("claude-sonnet-4".into()),
                input: None,
                output: None,
                cache_read: None,
                cache_write: None,
            },
            Real {
                like: None,
                input: Some(3.0),
                output: Some(15.0),
                cache_read: Some(0.3),
                cache_write: Some(3.75),
            },
        ];
        for real in samples {
            let Real {
                like,
                input,
                output,
                cache_read,
                cache_write,
            } = real.clone();
            let twin = PriceOverride {
                like,
                input,
                output,
                cache_read,
                cache_write,
            };
            assert_eq!(
                serde_json::to_string(&real).expect("override"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn project_prefs_twin_serializes_the_same() {
        use vults_core::ProjectPrefs as Real;
        for (mute, pin, hide, species) in [
            (false, false, false, None),
            (true, false, true, Some("aura".to_string())),
        ] {
            let real = Real {
                mute,
                pin,
                hide,
                species: species.clone(),
            };
            let twin = ProjectPrefs {
                mute: Some(real.mute),
                pin: Some(real.pin),
                hide: Some(real.hide),
                species: real.species.clone(),
            };
            assert_eq!(
                serde_json::to_string(&real).expect("project prefs"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn steer_outcome_twin_serializes_the_same() {
        use vults_agents::driver::SteerOutcome as Real;
        for real in [Real::Steered, Real::Refused, Real::Indeterminate] {
            let twin = match real {
                Real::Steered => SteerOutcome::Steered,
                Real::Refused => SteerOutcome::Refused,
                Real::Indeterminate => SteerOutcome::Indeterminate,
            };
            assert_eq!(
                serde_json::to_string(&real).expect("steer outcome"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    #[test]
    fn chat_provider_matches_crate() {
        use vults_chat::Provider as Real;
        assert_eq!(Real::Claude.name(), "claude");
        assert_eq!(Real::Codex.name(), "codex");
        assert_eq!(Real::ClaudeApi.name(), "api");
        assert_eq!(Real::Acp("opencode").name(), "acp:opencode");
    }

    #[test]
    fn events_list_is_unique() {
        let unique: BTreeSet<&str> = events::ALL.iter().copied().collect();
        assert_eq!(unique.len(), events::ALL.len());
    }

    fn typescript() -> String {
        let cfg = Config::new().with_large_int("number");
        let decls = [
            Theme::decl(&cfg),
            IslandSpot::decl(&cfg),
            ChatAccess::decl(&cfg),
            ChatWorkLog::decl(&cfg),
            SteerOutcome::decl(&cfg),
            OpenLinks::decl(&cfg),
            Corner::decl(&cfg),
            DictationStyle::decl(&cfg),
            DictationOutputLanguage::decl(&cfg),
            DictationMusic::decl(&cfg),
            ZecaSpeaks::decl(&cfg),
            Flock::decl(&cfg),
            Cast::decl(&cfg),
            Presence::decl(&cfg),
            PriceOverride::decl(&cfg),
            ProjectPrefs::decl(&cfg),
            ApiStatus::decl(&cfg),
            Public::decl(&cfg),
            SettingsChange::decl(&cfg),
            DictationProcessingKey::decl(&cfg),
            DictationGestureKey::decl(&cfg),
            DictationCommandsKey::decl(&cfg),
            SettingsPatch::decl(&cfg),
        ];
        let mut out = format!(
            "// Generated from app/src/contracts.rs by `{REGEN}`. Do not edit.\n\
             import type {{ Outfit }} from \"./view.gen\";\n\n\
             /** Who the chat talks through: a CLI, or a provider's API with the user's key (or a local model). */\n\
             export type ChatProvider = \"claude\" | \"codex\" | \"api\" | `acp:${{string}}`;\n"
        );
        for d in decls {
            out.push('\n');
            let d = match d.strip_prefix("type ") {
                Some(rest) => format!("export type {rest}"),
                None => d.replacen("\ntype ", "\nexport type ", 1),
            };
            for line in d.lines() {
                out.push_str(line.trim_end());
                out.push('\n');
            }
        }
        let event_union = events::ALL
            .iter()
            .map(|name| format!("{name:?}"))
            .collect::<Vec<_>>()
            .join(" | ");
        out.push('\n');
        out.push_str(&format!("export type EventName = {event_union};\n"));
        out
    }

    #[test]
    fn contracts_ts_is_up_to_date() {
        let ts = typescript();
        if std::env::var_os("VULTS_REGEN").is_some() {
            std::fs::write(PATH, &ts).expect("write ui/src/contracts.gen.ts");
        }
        let on_disk = std::fs::read_to_string(PATH).unwrap_or_default();
        assert!(on_disk == ts, "ui/src/contracts.gen.ts is stale: run `{REGEN}`");
    }
}
