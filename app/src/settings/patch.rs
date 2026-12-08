//! Exhaustive settings mutations, surface scope enforcement, and typed `"settings"` deltas.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use super::chat_web::{WEB_ENGINES, chat_access_surface, lab};
use super::dictation::{
    apply_dictation_cleanup, apply_dictation_commands, apply_dictation_gesture, apply_dictation_microphone,
    apply_dictation_music, apply_dictation_processing, apply_dictation_style_options, apply_meeting_summary,
};
use super::general::{epoch_now, resolve};
use super::{
    ChatAccess, ChatWorkLog, FOLD_AFTER, IslandSpot, OpenLinks, SettingsState, Theme, USAGE_KEEP_CHOICES,
    VOLUME_MAX, edit, save,
};

/// Which webview surfaces are permitted to apply a given [`SettingsPatch`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SurfaceScope {
    /// Only Settings (and first-run Setup) via `crate::settings_page`.
    SettingsOnly,
    /// Card hosts (`island`, `nest`) and Settings (`settings`).
    CardHost,
    /// Any app surface.
    Any,
}

impl SurfaceScope {
    pub fn allows(self, label: &str) -> bool {
        match self {
            Self::SettingsOnly => label == crate::SETTINGS || label == crate::SETUP,
            Self::CardHost => chat_access_surface(label),
            Self::Any => true,
        }
    }

    pub fn enforce<R: tauri::Runtime>(self, window: &tauri::Webview<R>) -> Result<(), String> {
        if self.allows(window.label()) {
            Ok(())
        } else {
            Err(match self {
                Self::SettingsOnly => "only Settings can do this".into(),
                Self::CardHost => "Chat access is available in Chat or Settings only.".into(),
                Self::Any => unreachable!(),
            })
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum DictationProcessingKey {
    CutRepeats,
    RetryBase,
    SpokenCode,
    CancelByVoice,
    Vocabulary,
    ProjectVocabulary,
}

impl DictationProcessingKey {
    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::CutRepeats => "cutRepeats",
            Self::RetryBase => "retryBase",
            Self::SpokenCode => "spokenCode",
            Self::CancelByVoice => "cancelByVoice",
            Self::Vocabulary => "vocabulary",
            Self::ProjectVocabulary => "projectVocabulary",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum DictationGestureKey {
    DoubleTap,
    SpaceLock,
    EscapeCancel,
}

impl DictationGestureKey {
    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::DoubleTap => "doubleTap",
            Self::SpaceLock => "spaceLock",
            Self::EscapeCancel => "escapeCancel",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum DictationCommandsKey {
    Enabled,
    Chat,
    Media,
    Applications,
    Output,
}

impl DictationCommandsKey {
    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::Enabled => "enabled",
            Self::Chat => "chat",
            Self::Media => "media",
            Self::Applications => "applications",
            Self::Output => "output",
        }
    }
}

/// Typed, exhaustive settings patch routed through [`settings_apply`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "field", content = "value", rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum SettingsPatch {
    Sounds(bool),
    Volume(u8),
    Dnd(Option<u32>),
    QuietWhenWatching(bool),
    Notifications(bool),
    Zeca(bool),
    OpenLinks(#[cfg_attr(test, ts(as = "crate::contracts::ts::OpenLinks"))] OpenLinks),
    KeepAwake(bool),
    Presence(#[cfg_attr(test, ts(as = "crate::contracts::ts::Presence"))] crate::panel::Presence),
    Visitors(bool),
    ZecaSpecies(String),
    ZecaLook(#[cfg_attr(test, ts(type = "Outfit"))] vults_core::looks::Outfit),
    Flock(#[cfg_attr(test, ts(as = "crate::contracts::ts::Flock"))] vults_core::flock::Flock),
    Cast(#[cfg_attr(test, ts(as = "crate::contracts::ts::Cast"))] vults_core::flock::Cast),
    NowPlaying(bool),
    CodexUsage(bool),
    AntigravityUsage(bool),
    GrokUsage(bool),
    ClaudeUsage(bool),
    ClaudeResets(bool),
    PriceUpdates(bool),
    Monitor(Option<String>),
    IslandSpot(#[cfg_attr(test, ts(as = "crate::contracts::ts::IslandSpot"))] IslandSpot),
    FoldAfter(u32),
    OpenOnHover(bool),
    Theme(#[cfg_attr(test, ts(as = "crate::contracts::ts::Theme"))] Theme),
    Language(Option<String>),
    History(bool),
    NativeChat(bool),
    ChatFallback(#[cfg_attr(test, ts(type = "ChatProvider | null"))] Option<String>),
    ChatEngine(#[cfg_attr(test, ts(type = "ChatProvider | null"))] Option<String>),
    ChatAccess(ChatAccess),
    ChatWorkLog(#[cfg_attr(test, ts(as = "crate::contracts::ts::ChatWorkLog"))] ChatWorkLog),
    ChatTitles(bool),
    ChatSettleDays(Option<u32>),
    UsageKeep(u32),
    Routines(bool),
    Memory(bool),
    JournalSummary(bool),
    LocalEmbeddings(bool),
    MemorySuggest(bool),
    Sleep(bool),
    ZecaSpeaks(#[cfg_attr(test, ts(as = "crate::contracts::ts::ZecaSpeaks"))] vults_core::speech::Speak),
    AntigravityApprovals(bool),
    Lab {
        id: String,
        on: bool,
    },
    Widget(Option<crate::widget::Corner>),
    DictationKeep(String),
    DictationMicrophone(Option<String>),
    DictationMusic(
        #[cfg_attr(test, ts(as = "crate::contracts::ts::DictationMusic"))] vults_platform::music::Mode,
    ),
    DictationProcessing {
        key: DictationProcessingKey,
        on: bool,
    },
    DictationGesture {
        key: DictationGestureKey,
        on: bool,
    },
    DictationStyleOptions {
        #[cfg_attr(test, ts(as = "crate::contracts::ts::DictationStyle"))]
        style: vults_dictation::cleanup::Style,
        #[cfg_attr(test, ts(as = "Option<crate::contracts::ts::DictationOutputLanguage>"))]
        #[serde(rename = "writeIn")]
        write_in: Option<vults_dictation::cleanup::Language>,
        #[serde(rename = "sessionsEnglish")]
        sessions_english: bool,
    },
    DictationCleanup(bool),
    DictationCommands {
        key: DictationCommandsKey,
        on: bool,
    },
    DictationSound(bool),
    DictationCaption(bool),
    MeetingSummary(bool),
    SetupDone(bool),
    Web(bool),
    WebEngine(#[cfg_attr(test, ts(type = "\"brave\" | \"tavily\" | \"searxng\""))] String),
    SearxngUrl(String),
}

impl SettingsPatch {
    pub const fn name(&self) -> &'static str {
        match self {
            Self::Sounds(_) => "sounds",
            Self::Volume(_) => "volume",
            Self::Dnd(_) => "dnd",
            Self::QuietWhenWatching(_) => "quietWhenWatching",
            Self::Notifications(_) => "notifications",
            Self::Zeca(_) => "zeca",
            Self::OpenLinks(_) => "openLinks",
            Self::KeepAwake(_) => "keepAwake",
            Self::Presence(_) => "presence",
            Self::Visitors(_) => "visitors",
            Self::ZecaSpecies(_) => "zecaSpecies",
            Self::ZecaLook(_) => "zecaLook",
            Self::Flock(_) => "flock",
            Self::Cast(_) => "cast",
            Self::NowPlaying(_) => "nowPlaying",
            Self::CodexUsage(_) => "codexUsage",
            Self::AntigravityUsage(_) => "antigravityUsage",
            Self::GrokUsage(_) => "grokUsage",
            Self::ClaudeUsage(_) => "claudeUsage",
            Self::ClaudeResets(_) => "claudeResets",
            Self::PriceUpdates(_) => "priceUpdates",
            Self::Monitor(_) => "monitor",
            Self::IslandSpot(_) => "islandSpot",
            Self::FoldAfter(_) => "foldAfter",
            Self::OpenOnHover(_) => "openOnHover",
            Self::Theme(_) => "theme",
            Self::Language(_) => "language",
            Self::History(_) => "history",
            Self::NativeChat(_) => "nativeChat",
            Self::ChatFallback(_) => "chatFallback",
            Self::ChatEngine(_) => "chatEngine",
            Self::ChatAccess(_) => "chatAccess",
            Self::ChatWorkLog(_) => "chatWorkLog",
            Self::ChatTitles(_) => "chatTitles",
            Self::ChatSettleDays(_) => "chatSettleDays",
            Self::UsageKeep(_) => "usageKeep",
            Self::Routines(_) => "routines",
            Self::Memory(_) => "memory",
            Self::JournalSummary(_) => "journalSummary",
            Self::LocalEmbeddings(_) => "localEmbeddings",
            Self::MemorySuggest(_) => "memorySuggest",
            Self::Sleep(_) => "sleep",
            Self::ZecaSpeaks(_) => "zecaSpeaks",
            Self::AntigravityApprovals(_) => "antigravityApprovals",
            Self::Lab { .. } => "lab",
            Self::Widget(_) => "widget",
            Self::DictationKeep(_) => "dictationKeep",
            Self::DictationMicrophone(_) => "dictationMicrophone",
            Self::DictationMusic(_) => "dictationMusic",
            Self::DictationProcessing { .. } => "dictationProcessing",
            Self::DictationGesture { .. } => "dictationGesture",
            Self::DictationStyleOptions { .. } => "dictationStyleOptions",
            Self::DictationCleanup(_) => "dictationCleanup",
            Self::DictationCommands { .. } => "dictationCommands",
            Self::DictationSound(_) => "dictationSound",
            Self::DictationCaption(_) => "dictationCaption",
            Self::MeetingSummary(_) => "meetingSummary",
            Self::SetupDone(_) => "setupDone",
            Self::Web(_) => "web",
            Self::WebEngine(_) => "webEngine",
            Self::SearxngUrl(_) => "searxngUrl",
        }
    }

    pub const fn scope(&self) -> SurfaceScope {
        match self {
            Self::QuietWhenWatching(_)
            | Self::OpenLinks(_)
            | Self::KeepAwake(_)
            | Self::ChatFallback(_)
            | Self::ChatEngine(_)
            | Self::ChatTitles(_)
            | Self::ChatSettleDays(_)
            | Self::UsageKeep(_)
            | Self::Routines(_)
            | Self::Memory(_)
            | Self::JournalSummary(_)
            | Self::LocalEmbeddings(_)
            | Self::MemorySuggest(_)
            | Self::Sleep(_)
            | Self::ZecaSpeaks(_)
            | Self::AntigravityApprovals(_)
            | Self::Lab { .. }
            | Self::DictationKeep(_)
            | Self::DictationMicrophone(_)
            | Self::DictationMusic(_)
            | Self::DictationProcessing { .. }
            | Self::DictationGesture { .. }
            | Self::DictationStyleOptions { .. }
            | Self::DictationCleanup(_)
            | Self::DictationCommands { .. }
            | Self::MeetingSummary(_)
            | Self::Web(_)
            | Self::WebEngine(_)
            | Self::SearxngUrl(_) => SurfaceScope::SettingsOnly,
            Self::ChatAccess(_) | Self::ChatWorkLog(_) | Self::Theme(_) => SurfaceScope::CardHost,
            Self::Sounds(_)
            | Self::Volume(_)
            | Self::Dnd(_)
            | Self::Notifications(_)
            | Self::Zeca(_)
            | Self::Presence(_)
            | Self::Visitors(_)
            | Self::ZecaSpecies(_)
            | Self::ZecaLook(_)
            | Self::Flock(_)
            | Self::Cast(_)
            | Self::NowPlaying(_)
            | Self::CodexUsage(_)
            | Self::AntigravityUsage(_)
            | Self::GrokUsage(_)
            | Self::ClaudeUsage(_)
            | Self::ClaudeResets(_)
            | Self::PriceUpdates(_)
            | Self::Monitor(_)
            | Self::IslandSpot(_)
            | Self::FoldAfter(_)
            | Self::OpenOnHover(_)
            | Self::Language(_)
            | Self::History(_)
            | Self::NativeChat(_)
            | Self::Widget(_)
            | Self::DictationSound(_)
            | Self::DictationCaption(_)
            | Self::SetupDone(_) => SurfaceScope::Any,
        }
    }
}

/// Applies one typed settings patch from any authorized surface.
#[tauri::command]
pub async fn settings_apply(
    app: AppHandle,
    window: tauri::Webview,
    patch: SettingsPatch,
) -> Result<(), String> {
    patch.scope().enforce(&window)?;
    crate::flight::record(crate::flight::Kind::Command, "settings_apply", patch.name());
    match patch {
        SettingsPatch::DictationKeep(value) => {
            crate::dictation_history::set_dictation_keep(app, window, value).await
        }
        SettingsPatch::Flock(flock) => {
            let inbox = app.state::<crate::runtime::Inbox>();
            crate::runtime::flock::set_flock(app.clone(), flock, inbox).await
        }
        SettingsPatch::Cast(cast) => {
            let inbox = app.state::<crate::runtime::Inbox>();
            crate::runtime::flock::set_cast(app.clone(), cast, inbox).await
        }
        SettingsPatch::ZecaLook(look) => {
            let inbox = app.state::<crate::runtime::Inbox>();
            crate::runtime::set_zeca_look(app.clone(), look, inbox).await
        }
        other => apply_sync_patch(&app, other),
    }
}

pub(crate) fn apply_sync_patch(app: &AppHandle, patch: SettingsPatch) -> Result<(), String> {
    if let Some(delta) = apply_sync_inner(app, patch)? {
        let _ = app.emit("settings", delta);
    }
    Ok(())
}

fn apply_sync_inner(app: &AppHandle, patch: SettingsPatch) -> Result<Option<serde_json::Value>, String> {
    match patch {
        SettingsPatch::Sounds(on) => {
            edit(app, |s| s.sounds = on)?;
            Ok(Some(serde_json::json!({ "sounds": on })))
        }
        SettingsPatch::Volume(percent) => {
            let percent = percent.min(VOLUME_MAX);
            edit(app, |s| s.volume = percent)?;
            Ok(Some(serde_json::json!({ "volume": percent })))
        }
        SettingsPatch::Dnd(minutes) => {
            let until = minutes
                .filter(|m| *m > 0)
                .map(|m| epoch_now() + u64::from(m.min(24 * 60)) * 60);
            // As `set_presence`: the core and the file change together, or neither does.
            let mut sent = Ok(());
            edit(app, |s| {
                sent = crate::runtime::set_dnd(app, until);
                if sent.is_ok() {
                    s.dnd_until = until;
                }
            })?;
            sent?;
            tracing::info!(minutes, "do not disturb");
            Ok(Some(serde_json::json!({ "dndUntil": until })))
        }
        SettingsPatch::QuietWhenWatching(on) => {
            edit(app, |s| s.quiet_when_watching = on)?;
            Ok(None)
        }
        SettingsPatch::Notifications(on) => {
            edit(app, |s| s.notifications = on)?;
            crate::runtime::recheck(app);
            Ok(None)
        }
        SettingsPatch::Zeca(on) => {
            edit(app, |s| s.zeca = on)?;
            tracing::info!(on, "Zeca");
            if !on {
                crate::chat::stop(app);
                crate::voice::cancel(app);
            }
            crate::tray::refresh_menu(app);
            crate::runtime::recheck(app);
            Ok(Some(serde_json::json!({ "zeca": on })))
        }
        SettingsPatch::OpenLinks(to) => {
            if to == OpenLinks::Preview && !lab(app, vults_core::labs::Lab::Preview) {
                return Err("Turn on the preview window in Settings → Labs first.".into());
            }
            edit(app, |s| s.open_links = to)?;
            Ok(Some(serde_json::json!({ "openLinks": to })))
        }
        SettingsPatch::KeepAwake(on) => {
            edit(app, |s| s.keep_awake = on)?;
            Ok(None)
        }
        SettingsPatch::Presence(presence) => {
            // `panel::set` runs runtime, widget, connectors, tray updates and emits `"settings"`.
            crate::panel::set(app, presence)?;
            Ok(None)
        }
        SettingsPatch::Visitors(on) => {
            edit(app, |s| s.visitors = on)?;
            Ok(Some(serde_json::json!({ "visitors": on })))
        }
        SettingsPatch::ZecaSpecies(id) => {
            edit(app, |s| s.zeca_species = id.clone())?;
            Ok(Some(serde_json::json!({ "zecaSpecies": id })))
        }
        SettingsPatch::NowPlaying(on) => {
            edit(app, |s| s.now_playing = on)?;
            #[cfg(any(target_os = "linux", windows))]
            if let Some(worker) = app.try_state::<crate::dictation::State>() {
                worker.cancel_commands();
            }
            crate::media::apply(app, on);
            Ok(None)
        }
        SettingsPatch::CodexUsage(on) => {
            edit(app, |s| s.codex_usage = Some(on))?;
            if !on {
                crate::usage::set(app, vults_agents::usage::PlanAgent::Codex, Vec::new());
            }
            crate::usage::wake();
            Ok(None)
        }
        SettingsPatch::AntigravityUsage(on) => {
            edit(app, |s| s.antigravity_usage = Some(on))?;
            if !on {
                crate::usage::set(app, vults_agents::usage::PlanAgent::Antigravity, Vec::new());
            }
            crate::usage::wake();
            Ok(None)
        }
        SettingsPatch::GrokUsage(on) => {
            edit(app, |s| s.grok_usage = on)?;
            if !on {
                crate::usage::set(app, vults_agents::usage::PlanAgent::Grok, Vec::new());
            }
            crate::usage::wake();
            Ok(None)
        }
        SettingsPatch::ClaudeUsage(on) => {
            edit(app, |s| s.claude_usage = on)?;
            crate::usage::wake();
            // The banked resets follow this switch: read now, or forget what was read.
            if on {
                crate::resets::wake();
            } else {
                crate::resets::forget_claude();
            }
            Ok(None)
        }
        SettingsPatch::ClaudeResets(on) => {
            edit(app, |s| s.claude_resets = on)?;
            if on {
                crate::resets::wake();
            } else {
                crate::resets::forget_claude();
            }
            Ok(None)
        }
        SettingsPatch::PriceUpdates(on) => {
            edit(app, |s| s.price_updates = on)?;
            crate::pricing::wake();
            Ok(None)
        }
        SettingsPatch::Monitor(name) => {
            edit(app, |s| s.monitor = name)?;
            crate::place_surfaces(app);
            Ok(None)
        }
        SettingsPatch::IslandSpot(spot) => {
            edit(app, |s| s.island_spot = spot)?;
            crate::place_surfaces(app);
            Ok(None)
        }
        SettingsPatch::FoldAfter(seconds) => {
            let seconds = seconds.clamp(*FOLD_AFTER.start(), *FOLD_AFTER.end());
            edit(app, |s| s.fold_after = seconds)?;
            Ok(Some(serde_json::json!({ "foldAfter": seconds })))
        }
        SettingsPatch::OpenOnHover(on) => {
            edit(app, |s| s.open_on_hover = on)?;
            Ok(Some(serde_json::json!({ "openOnHover": on })))
        }
        SettingsPatch::Theme(theme) => {
            edit(app, |s| s.theme = theme)?;
            Ok(Some(serde_json::json!({ "theme": theme })))
        }
        SettingsPatch::Language(language) => {
            use vults_core::i18n::Lang;
            let language = language.filter(|l| {
                [Lang::En, Lang::PtBr, Lang::Es, Lang::Zh]
                    .iter()
                    .any(|k| k.code() == l)
            });
            edit(app, |s| s.language = language.clone())?;
            let lang = resolve(language.as_deref());
            crate::runtime::set_lang(app, lang);
            crate::tray::refresh_menu(app);
            Ok(Some(
                serde_json::json!({ "language": language, "lang": lang.code() }),
            ))
        }
        SettingsPatch::History(on) => {
            edit(app, |s| s.history = on)?;
            Ok(Some(serde_json::json!({ "history": on })))
        }
        SettingsPatch::NativeChat(on) => {
            edit(app, |s| s.native_chat = on)?;
            Ok(Some(serde_json::json!({ "nativeChat": on })))
        }
        SettingsPatch::ChatFallback(engine) => {
            if engine
                .as_deref()
                .is_some_and(|e| !matches!(e, "claude" | "codex" | "api"))
            {
                return Err("That engine can't be a fallback.".into());
            }
            edit(app, |s| s.chat_fallback = engine.clone())?;
            Ok(Some(serde_json::json!({ "chatFallback": engine })))
        }
        SettingsPatch::ChatEngine(engine) => {
            if engine
                .as_deref()
                .is_some_and(|e| !matches!(e, "claude" | "codex" | "api"))
            {
                return Err("New conversations can't start with that engine.".into());
            }
            edit(app, |s| s.chat_engine = engine.clone())?;
            Ok(Some(serde_json::json!({ "chatEngine": engine })))
        }
        SettingsPatch::ChatAccess(access) => {
            let state = app.state::<SettingsState>();
            let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
            let mut next = saved.clone();
            next.chat_access = access;
            save(&next).map_err(|e| format!("can't save the settings: {e}"))?;
            *saved = next;
            drop(saved);
            tracing::info!(?access, "chat access changed");
            Ok(Some(serde_json::json!({ "chatAccess": access })))
        }
        SettingsPatch::ChatWorkLog(mode) => {
            edit(app, |s| s.chat_work_log = mode)?;
            Ok(Some(serde_json::json!({ "chatWorkLog": mode })))
        }
        SettingsPatch::ChatTitles(on) => {
            edit(app, |s| s.chat_titles = on)?;
            Ok(Some(serde_json::json!({ "chatTitles": on })))
        }
        SettingsPatch::ChatSettleDays(days) => {
            if days.is_some_and(|d| !(1..=90).contains(&d)) {
                return Err("Choose between 1 and 90 days.".into());
            }
            edit(app, |s| s.chat_settle_days = days)?;
            Ok(Some(serde_json::json!({ "chatSettleDays": days })))
        }
        SettingsPatch::UsageKeep(days) => {
            if !USAGE_KEEP_CHOICES.contains(&days) {
                return Err("Usage is kept for 30, 90, 180 or 365 days.".into());
            }
            edit(app, |s| s.usage_keep_days = days)?;
            Ok(None)
        }
        SettingsPatch::Routines(on) => {
            edit(app, |s| s.routines = on)?;
            Ok(Some(serde_json::json!({ "routines": on })))
        }
        SettingsPatch::Memory(on) => {
            edit(app, |s| s.memory = on)?;
            crate::memory::refresh_attention(app);
            Ok(Some(serde_json::json!({ "memory": on })))
        }
        SettingsPatch::JournalSummary(on) => {
            let today = crate::history::today().iso();
            edit(app, |s| {
                s.journal_summary = on;
                s.journal_summary_since = on.then_some(today);
            })?;
            Ok(Some(serde_json::json!({ "journalSummary": on })))
        }
        SettingsPatch::LocalEmbeddings(on) => {
            edit(app, |s| s.local_embeddings = on)?;
            Ok(Some(serde_json::json!({ "localEmbeddings": on })))
        }
        SettingsPatch::MemorySuggest(on) => {
            edit(app, |s| s.memory_suggest = on)?;
            Ok(Some(serde_json::json!({ "memorySuggest": on })))
        }
        SettingsPatch::Sleep(on) => {
            edit(app, |s| s.sleep = on)?;
            Ok(Some(serde_json::json!({ "sleep": on })))
        }
        SettingsPatch::ZecaSpeaks(speaks) => {
            let mut sent = Ok(());
            edit(app, |s| {
                sent = crate::runtime::set_speech(app, speaks);
                if sent.is_ok() {
                    s.zeca_speaks = speaks;
                }
            })?;
            sent?;
            Ok(Some(serde_json::json!({ "zecaSpeaks": speaks })))
        }
        SettingsPatch::AntigravityApprovals(on) => {
            edit(app, |s| s.antigravity_approvals = on)?;
            Ok(Some(serde_json::json!({ "antigravityApprovals": on })))
        }
        SettingsPatch::Lab { id, on } => {
            if vults_core::labs::Lab::of(&id).is_none() {
                return Err("Not a Labs feature.".into());
            }
            let mut labs = BTreeMap::new();
            edit(app, |s| {
                if on {
                    s.labs.insert(id.clone(), true);
                } else {
                    s.labs.remove(&id);
                }
                labs = s.labs.clone();
            })?;
            // Emit before side effects, matching legacy `set_lab`.
            let _ = app.emit("settings", serde_json::json!({ "labs": labs }));
            // Off, every distro's bridge stops at once; on, the ones turned on start.
            if id == vults_core::labs::Lab::Wsl.id() {
                crate::machines::page::lab_changed(app);
            }
            // Off, the preview window goes and links open in the system browser again.
            if id == vults_core::labs::Lab::Preview.id() && !on {
                crate::preview::close(app);
            }
            // Off, no wait for a limit's reset goes on (T7).
            if id == vults_core::labs::Lab::ResumeAfterLimit.id() && !on {
                crate::resume::cancel_all(app);
            }
            Ok(None)
        }
        SettingsPatch::Widget(corner) => {
            edit(app, |s| s.widget = corner)?;
            crate::widget::apply(app);
            Ok(Some(serde_json::json!({ "widget": corner })))
        }
        SettingsPatch::DictationMicrophone(device) => apply_dictation_microphone(app, device).map(Some),
        SettingsPatch::DictationMusic(mode) => apply_dictation_music(app, mode).map(Some),
        SettingsPatch::DictationProcessing { key, on } => {
            apply_dictation_processing(app, key.as_str(), on).map(Some)
        }
        SettingsPatch::DictationGesture { key, on } => {
            apply_dictation_gesture(app, key.as_str(), on).map(Some)
        }
        SettingsPatch::DictationStyleOptions {
            style,
            write_in,
            sessions_english,
        } => apply_dictation_style_options(app, style, write_in, sessions_english).map(Some),
        SettingsPatch::DictationCleanup(on) => apply_dictation_cleanup(app, on).map(Some),
        SettingsPatch::DictationCommands { key, on } => {
            apply_dictation_commands(app, key.as_str(), on).map(Some)
        }
        SettingsPatch::DictationSound(on) => {
            edit(app, |s| s.dictation_sound = on)?;
            Ok(Some(serde_json::json!({ "dictationSound": on })))
        }
        SettingsPatch::DictationCaption(on) => {
            edit(app, |s| s.dictation_caption = on)?;
            Ok(Some(serde_json::json!({ "dictationCaption": on })))
        }
        SettingsPatch::MeetingSummary(on) => apply_meeting_summary(app, on).map(Some),
        SettingsPatch::SetupDone(done) => {
            edit(app, |s| s.setup_done = done)?;
            Ok(None)
        }
        SettingsPatch::Web(on) => {
            edit(app, |s| s.web = on)?;
            Ok(None)
        }
        SettingsPatch::WebEngine(engine) => {
            let engine = WEB_ENGINES
                .into_iter()
                .find(|e| *e == engine)
                .ok_or("Unknown search engine.")?;
            edit(app, |s| s.web_engine = engine.to_string())?;
            Ok(None)
        }
        SettingsPatch::SearxngUrl(url) => {
            let url = url.trim().trim_end_matches('/').to_string();
            let ok = (url.starts_with("https://") || url.starts_with("http://"))
                && url.len() <= 300
                && !url.chars().any(char::is_whitespace);
            if !ok {
                return Err("Give an address that starts with https://.".into());
            }
            edit(app, |s| s.searxng_url = Some(url))?;
            Ok(None)
        }
        SettingsPatch::DictationKeep(_)
        | SettingsPatch::Flock(_)
        | SettingsPatch::Cast(_)
        | SettingsPatch::ZecaLook(_) => {
            unreachable!("handled asynchronously in settings_apply")
        }
    }
}
