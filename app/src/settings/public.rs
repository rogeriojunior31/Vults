//! Public read-only projection of settings for webviews.

use std::collections::BTreeMap;

use serde::Serialize;
use tauri::AppHandle;

use super::dictation::{dictation_insert_available, dictation_wayland};
use super::general::{epoch_now, resolve};
use super::storage::path;
use super::{
    ChatAccess, ChatWorkLog, FOLD_AFTER, IslandSpot, OpenLinks, Settings, SettingsState, Theme, VOLUME_MAX,
};

/// What the windows may read.
#[derive(Serialize, Clone)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(rename = "AppSettings"))]
pub struct Public {
    #[serde(rename = "questionAgents")]
    pub question_agents: bool,
    #[serde(rename = "antigravityApprovals")]
    pub antigravity_approvals: bool,
    /// The Labs turned on, by key.
    pub labs: BTreeMap<String, bool>,
    #[serde(rename = "dictationKeep")]
    pub dictation_keep: String,
    #[serde(rename = "dictationSound")]
    pub dictation_sound: bool,
    #[serde(rename = "dictationCommands")]
    pub dictation_commands: bool,
    #[serde(rename = "dictationCommandMedia")]
    pub dictation_command_media: bool,
    #[serde(rename = "dictationCommandApps")]
    pub dictation_command_apps: bool,
    #[serde(rename = "dictationCommandOutput")]
    pub dictation_command_output: bool,
    #[serde(rename = "dictationCleanup")]
    pub dictation_cleanup: bool,
    #[serde(rename = "meetingSummary")]
    pub meeting_summary: bool,
    #[serde(rename = "dictationStyle")]
    #[cfg_attr(test, ts(as = "crate::contracts::ts::DictationStyle"))]
    pub dictation_style: vults_dictation::cleanup::Style,
    #[serde(rename = "dictationWriteIn")]
    #[cfg_attr(test, ts(as = "Option<crate::contracts::ts::DictationOutputLanguage>"))]
    pub dictation_write_in: Option<vults_dictation::cleanup::Language>,
    #[serde(rename = "dictationSessionsEnglish")]
    pub dictation_sessions_english: bool,
    #[serde(rename = "dictationCommandChat")]
    pub dictation_command_chat: bool,
    #[serde(rename = "dictationCutRepeats")]
    pub dictation_cut_repeats: bool,
    #[serde(rename = "dictationVocabulary")]
    pub dictation_vocabulary: bool,
    #[serde(rename = "dictationProjectVocabulary")]
    pub dictation_project_vocabulary: bool,
    #[serde(rename = "dictationRetryBase")]
    pub dictation_retry_base: bool,
    #[serde(rename = "dictationMusic")]
    #[cfg_attr(test, ts(as = "crate::contracts::ts::DictationMusic"))]
    pub dictation_music: vults_platform::music::Mode,
    #[serde(rename = "dictationCancelByVoice")]
    pub dictation_cancel_by_voice: bool,
    #[serde(rename = "dictationSpokenCode")]
    pub dictation_spoken_code: bool,
    #[serde(rename = "dictationMicrophone")]
    pub dictation_microphone: Option<String>,
    #[serde(rename = "dictationDoubleTap")]
    pub dictation_double_tap: bool,
    #[serde(rename = "dictationSpaceLock")]
    pub dictation_space_lock: bool,
    #[serde(rename = "dictationEscapeCancel")]
    pub dictation_escape_cancel: bool,
    #[serde(rename = "dictationCaption")]
    pub dictation_caption: bool,
    #[serde(rename = "dictationInsert")]
    pub dictation_insert: bool,
    #[serde(rename = "dictationInsertAvailable")]
    pub dictation_insert_available: bool,
    #[serde(rename = "dictationWayland")]
    pub dictation_wayland: bool,
    pub sounds: bool,
    pub volume: u8,
    /// Starts with the desktop session (an XDG autostart entry on Linux).
    pub autostart: bool,
    #[serde(rename = "foldAfter")]
    pub fold_after: u32,
    #[serde(rename = "openOnHover")]
    pub open_on_hover: bool,
    pub monitor: Option<String>,
    #[serde(rename = "islandSpot")]
    #[cfg_attr(test, ts(as = "crate::contracts::ts::IslandSpot"))]
    pub island_spot: IslandSpot,
    #[serde(rename = "nowPlaying")]
    pub now_playing: bool,
    #[serde(rename = "codexUsage")]
    pub codex_usage: bool,
    #[serde(rename = "antigravityUsage")]
    pub antigravity_usage: bool,
    #[serde(rename = "grokUsage")]
    pub grok_usage: bool,
    #[serde(rename = "claudeUsage")]
    pub claude_usage: bool,
    #[serde(rename = "claudeResets")]
    pub claude_resets: bool,
    #[serde(rename = "priceUpdates")]
    pub price_updates: bool,
    #[serde(rename = "usageKeepDays")]
    pub usage_keep_days: u32,
    #[serde(rename = "priceOverrides")]
    #[cfg_attr(test, ts(as = "BTreeMap<String, crate::contracts::ts::PriceOverride>"))]
    pub price_overrides: BTreeMap<String, vults_agents::prices::Override>,
    #[serde(rename = "nativeChat")]
    pub native_chat: bool,
    #[serde(rename = "chatFallback")]
    #[cfg_attr(test, ts(type = "ChatProvider | null"))]
    pub chat_fallback: Option<String>,
    #[serde(rename = "chatEngine")]
    #[cfg_attr(test, ts(type = "ChatProvider | null"))]
    pub chat_engine: Option<String>,
    #[serde(rename = "chatTitles")]
    pub chat_titles: bool,
    #[serde(rename = "chatSettleDays")]
    pub chat_settle_days: Option<u32>,
    #[serde(rename = "chatAccess")]
    pub chat_access: ChatAccess,
    #[serde(rename = "chatWorkLog")]
    #[cfg_attr(test, ts(as = "crate::contracts::ts::ChatWorkLog"))]
    pub chat_work_log: ChatWorkLog,
    pub memory: bool,
    #[serde(rename = "journalSummary")]
    pub journal_summary: bool,
    #[serde(rename = "localEmbeddings")]
    pub local_embeddings: bool,
    #[serde(rename = "memorySuggest")]
    pub memory_suggest: bool,
    pub sleep: bool,
    #[serde(rename = "zecaSpeaks")]
    #[cfg_attr(test, ts(as = "crate::contracts::ts::ZecaSpeaks"))]
    pub zeca_speaks: vults_core::speech::Speak,
    pub routines: bool,
    #[serde(rename = "zecaSpecies")]
    pub zeca_species: String,
    #[serde(rename = "zecaLook")]
    #[cfg_attr(test, ts(type = "Outfit"))]
    pub zeca_look: vults_core::looks::Outfit,
    #[cfg_attr(test, ts(as = "crate::contracts::ts::Flock"))]
    pub flock: vults_core::flock::Flock,
    #[cfg_attr(test, ts(as = "crate::contracts::ts::Cast"))]
    pub cast: vults_core::flock::Cast,
    pub visitors: bool,
    #[cfg_attr(test, ts(as = "crate::contracts::ts::Presence"))]
    pub presence: crate::panel::Presence,
    pub notifications: bool,
    #[serde(rename = "quietWhenWatching")]
    pub quiet_when_watching: bool,
    #[serde(rename = "keepAwake")]
    pub keep_awake: bool,
    pub zeca: bool,
    /// Activity's local history (the island's gear reads it here, without the history itself).
    pub history: bool,
    pub widget: Option<crate::widget::Corner>,
    #[serde(rename = "openLinks")]
    #[cfg_attr(test, ts(as = "crate::contracts::ts::OpenLinks"))]
    pub open_links: OpenLinks,
    /// Do not disturb until then (epoch seconds), while it lasts.
    #[serde(rename = "dndUntil")]
    pub dnd_until: Option<u64>,
    /// The language chosen, or none to follow the system.
    #[serde(rename = "setupDone")]
    pub setup_done: bool,
    pub language: Option<String>,
    #[cfg_attr(test, ts(as = "crate::contracts::ts::Theme"))]
    pub theme: Theme,
    /// The language in use (`pt-BR`): the choice, or the system's.
    pub lang: String,
    /// Where the settings file and the app's data really are (XDG aware), `~` for $HOME.
    #[serde(rename = "settingsPath")]
    pub settings_path: String,
    #[serde(rename = "dataPath")]
    pub data_path: String,
}

#[tauri::command]
pub fn app_settings(app: AppHandle, state: tauri::State<'_, SettingsState>) -> Public {
    use tauri_plugin_autostart::ManagerExt;
    let s = state.0.lock().map(|s| s.clone()).unwrap_or_default();
    let autostart = app.autolaunch().is_enabled().unwrap_or(false);
    public(s, autostart)
}

/// What a fresh install has (U: *Restore default* on a row): the same view as [`app_settings`], of
/// the default settings, so Settings never keeps a second copy of them.
#[tauri::command]
pub fn settings_defaults() -> Public {
    public(Settings::default(), false)
}

fn public(s: Settings, autostart: bool) -> Public {
    Public {
        question_agents: s.question_agents,
        antigravity_approvals: s.antigravity_approvals,
        labs: s.labs.clone(),
        dictation_caption: s.dictation_caption,
        dictation_sound: s.dictation_sound,
        dictation_commands: s.dictation_commands,
        dictation_command_media: s.dictation_command_media,
        dictation_command_apps: s.dictation_command_apps,
        dictation_command_output: s.dictation_command_output,
        dictation_cleanup: s.dictation_cleanup,
        meeting_summary: s.meeting_summary,
        dictation_style: s.dictation_style,
        dictation_write_in: s.dictation_write_in,
        dictation_sessions_english: s.dictation_sessions_english,
        dictation_command_chat: s.dictation_command_chat,
        dictation_microphone: s.dictation_microphone.clone(),
        dictation_cut_repeats: s.dictation_cut_repeats,
        dictation_retry_base: s.dictation_retry_base,
        dictation_vocabulary: s.dictation_vocabulary,
        dictation_project_vocabulary: s.dictation_project_vocabulary,
        dictation_spoken_code: s.dictation_spoken_code,
        dictation_cancel_by_voice: s.dictation_cancel_by_voice,
        dictation_music: s.dictation_music,
        dictation_double_tap: s.dictation_double_tap,
        dictation_space_lock: s.dictation_space_lock,
        dictation_escape_cancel: s.dictation_escape_cancel,
        dictation_keep: s.dictation_keep.clone(),
        dictation_wayland: dictation_wayland(),
        dictation_insert: s.dictation_insert,
        dictation_insert_available: dictation_insert_available(),
        sounds: s.sounds,
        volume: s.volume.min(VOLUME_MAX),
        monitor: s.monitor,
        island_spot: s.island_spot,
        now_playing: s.now_playing,
        codex_usage: s.codex_usage.unwrap_or(false),
        antigravity_usage: s.antigravity_usage.unwrap_or(false),
        grok_usage: s.grok_usage,
        claude_usage: s.claude_usage,
        claude_resets: s.claude_resets,
        price_updates: s.price_updates,
        usage_keep_days: s.usage_keep_days,
        price_overrides: s.price_overrides.clone(),
        native_chat: s.native_chat,
        chat_fallback: s.chat_fallback.clone(),
        chat_engine: s.chat_engine.clone(),
        chat_titles: s.chat_titles,
        chat_settle_days: s.chat_settle_days,
        chat_access: s.chat_access,
        chat_work_log: s.chat_work_log,
        memory: s.memory,
        journal_summary: s.journal_summary,
        local_embeddings: s.local_embeddings,
        memory_suggest: s.memory_suggest,
        sleep: s.sleep,
        zeca_speaks: s.zeca_speaks,
        routines: s.routines,
        fold_after: s.fold_after.clamp(*FOLD_AFTER.start(), *FOLD_AFTER.end()),
        open_on_hover: s.open_on_hover,
        zeca_species: s.zeca_species,
        zeca_look: s.zeca_look,
        flock: s.flock,
        cast: s.cast,
        visitors: s.visitors,
        presence: s.presence,
        notifications: s.notifications,
        quiet_when_watching: s.quiet_when_watching,
        keep_awake: s.keep_awake,
        zeca: s.zeca,
        history: s.history,
        widget: s.widget,
        open_links: s.open_links,
        dnd_until: s.dnd_until.filter(|t| *t > epoch_now()),
        lang: resolve(s.language.as_deref()).code().to_string(),
        setup_done: s.setup_done,
        language: s.language,
        theme: s.theme,
        settings_path: crate::paths::shown(&path()),
        // The trailing separator marks a folder, in the platform's own separator.
        data_path: crate::paths::shown(&crate::paths::data_dir().join("")),
        // The OS is the source of truth: the user may remove the entry by hand.
        autostart,
    }
}

/// Before the rename the login entry was `Vultures AI.desktop`, running the old binary: swap it
/// for ours, so an upgrade keeps starting at login and the old app never starts again.
#[cfg(target_os = "linux")]
pub fn move_legacy_autostart(app: &AppHandle) {
    use tauri_plugin_autostart::ManagerExt;
    // The same folder the autostart plugin writes to (it ignores XDG_CONFIG_HOME).
    let old = crate::paths::home()
        .join(".config/autostart")
        .join(format!("{}.desktop", vults_brand::LEGACY_NAME));
    if old.is_file()
        && std::fs::remove_file(&old).is_ok()
        && let Err(e) = app.autolaunch().enable()
    {
        tracing::warn!("can't move the old autostart entry: {e}");
    }
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, on: bool) -> Result<(), String> {
    use tauri_plugin_autostart::ManagerExt;
    let launcher = app.autolaunch();
    if on { launcher.enable() } else { launcher.disable() }
        .map_err(|e| format!("can't change autostart: {e}"))
}
