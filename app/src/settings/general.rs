//! General, sound, display, language, and usage preferences.

use std::collections::BTreeMap;

use tauri::{AppHandle, Manager};

#[cfg(windows)]
use super::IslandSpot;
use super::{SettingsState, USAGE_KEEP_CHOICES, USAGE_KEEP_DEFAULT, edit};

pub(crate) fn epoch_now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// The saved do-not-disturb as the core's clock reads it; none once it has passed.
pub fn dnd_instant(until: Option<u64>) -> Option<std::time::Instant> {
    // Wall-clock seconds left, read again each minute (`runtime`): a suspend stops the monotonic
    // clock, never the end the user saw.
    let left = until?.checked_sub(epoch_now()).filter(|s| *s > 0)?;
    Some(std::time::Instant::now() + std::time::Duration::from_secs(left))
}

pub fn links_in_preview(app: &AppHandle) -> bool {
    app.try_state::<SettingsState>()
        .is_some_and(|st| st.0.lock().is_ok_and(|s| s.links_in_preview()))
}

pub fn zeca(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.zeca).unwrap_or(true)
}

/// The saved end of do not disturb, epoch seconds.
pub fn dnd_until(app: &AppHandle) -> Option<u64> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.dnd_until)
}

/// The daily budget, in cents (W9).
pub fn budget_cents(app: &AppHandle) -> Option<u32> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.budget_daily_cents)
}

pub fn budget_told(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.budget_told.clone())
}

pub fn notifications(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.notifications).unwrap_or(true)
}

pub fn now_playing(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.now_playing).unwrap_or(false)
}

/// The language as chosen: a code, `auto`, or none to follow the system.
pub fn voice_language(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.voice_language.clone())
}

pub fn voice_model(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.voice_model.clone())
}

/// The language in use: the one chosen, else the system's, else English.
pub fn resolve(chosen: Option<&str>) -> vults_core::i18n::Lang {
    chosen
        .map(vults_core::i18n::Lang::from_code)
        .or_else(|| vults_platform::system_language().map(|l| vults_core::i18n::Lang::from_code(&l)))
        .unwrap_or_default()
}

pub fn lang(app: &AppHandle) -> vults_core::i18n::Lang {
    let state = app.state::<SettingsState>();
    resolve(state.0.lock().ok().and_then(|s| s.language.clone()).as_deref())
}

/// Whether the setup opens by itself at start: a new install, until it is finished or skipped.
pub fn setup_due(app: &AppHandle) -> bool {
    app.try_state::<SettingsState>()
        .and_then(|s| s.0.lock().ok().map(|s| !s.setup_done))
        .unwrap_or(false)
}

/// The Monday of the last recap card read.
pub fn recap_shown_week(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.recap_shown_week.clone())
}

/// Whether finished turns go to the local history.
pub fn history(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.history).unwrap_or(true)
}

/// Is the Codex usage read switched on? The network gate asks before each read.
pub fn codex_usage(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.codex_usage).unwrap_or(false)
}

/// Is the Antigravity usage read (`agy usage`) switched on?
pub fn antigravity_usage(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state
        .0
        .lock()
        .ok()
        .and_then(|s| s.antigravity_usage)
        .unwrap_or(false)
}

/// Is the Grok Build usage read (`grok usage`) switched on?
pub fn grok_usage(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| s.grok_usage)
}

/// Independent opt-in: statusLine stays local and works even with this switch off.
pub fn claude_usage(app: &AppHandle) -> bool {
    app.state::<SettingsState>()
        .0
        .lock()
        .is_ok_and(|s| s.claude_usage)
}

/// Claude's banked resets (ADR 0007): they follow **Claude usage**, as the plan's windows do.
/// Off, Claude Code's sign-in is never read.
pub fn claude_resets(app: &AppHandle) -> bool {
    claude_usage(app)
}

pub fn price_updates(app: &AppHandle) -> bool {
    app.state::<SettingsState>()
        .0
        .lock()
        .is_ok_and(|s| s.price_updates)
}

pub fn update_consent(app: &AppHandle) -> crate::update::rules::Consent {
    app.state::<SettingsState>()
        .0
        .lock()
        .map(|s| s.update_consent)
        .unwrap_or_default()
}

#[cfg(target_os = "linux")]
pub fn keep_awake(app: &AppHandle) -> bool {
    app.try_state::<SettingsState>()
        .is_some_and(|st| st.0.lock().is_ok_and(|s| s.keep_awake))
}

pub fn quiet_when_watching(app: &AppHandle) -> bool {
    app.state::<SettingsState>()
        .0
        .lock()
        .is_ok_and(|s| s.quiet_when_watching)
}

/// How long the local usage scan keeps what it read; a value Settings never offers is the default.
pub fn usage_keep_days(app: &AppHandle) -> u32 {
    let state = app.state::<SettingsState>();
    state
        .0
        .lock()
        .map(|s| s.usage_keep_days)
        .ok()
        .filter(|d| USAGE_KEEP_CHOICES.contains(d))
        .unwrap_or(USAGE_KEEP_DEFAULT)
}

/// The user's prices, as the Usage page applies them.
pub fn price_overrides(app: &AppHandle) -> BTreeMap<String, vults_agents::prices::Override> {
    let state = app.state::<SettingsState>();
    state
        .0
        .lock()
        .map(|s| s.price_overrides.clone())
        .unwrap_or_default()
}

/// Sets, replaces or (with none) removes the user's price for `model`.
#[tauri::command]
pub fn set_price_override(
    app: AppHandle,
    window: tauri::Webview,
    model: String,
    price: Option<vults_agents::prices::Override>,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let model = model.trim().to_string();
    if model.is_empty() || model.len() > 100 || model.chars().any(char::is_control) {
        return Err("Name the model as its agent does.".into());
    }
    if price
        .as_ref()
        .is_some_and(|p| !p.valid() || p.like.as_deref() == Some(model.as_str()))
    {
        return Err("Give an input and an output price, or the model it is priced like.".into());
    }
    edit(&app, |s| match &price {
        Some(p) => {
            s.price_overrides.insert(model.clone(), p.clone());
        }
        None => {
            s.price_overrides.remove(&model);
        }
    })
}

#[derive(serde::Serialize, Clone)]
pub struct Monitor {
    /// What `SettingsPatch::Monitor` takes.
    pub name: String,
    pub label: String,
}

/// The connected monitors. GTK is read on its own thread.
#[tauri::command]
pub async fn monitors(app: AppHandle) -> Vec<Monitor> {
    #[cfg(target_os = "linux")]
    {
        let (tx, rx) = tokio::sync::oneshot::channel();
        let _ = app.run_on_main_thread(move || {
            let list = vults_platform::linux::monitor_names();
            let _ = tx.send(
                list.into_iter()
                    .map(|(name, label)| Monitor { name, label })
                    .collect(),
            );
        });
        rx.await.unwrap_or_default()
    }
    #[cfg(windows)]
    {
        // The saved choice stays the device name; people read the monitor's own (`DELL U2720Q`),
        // with its number when two share one.
        let friendly = vults_platform::windows_displays::friendly_names();
        let names: Vec<String> = app
            .available_monitors()
            .unwrap_or_default()
            .into_iter()
            .filter_map(|m| m.name().cloned())
            .collect();
        let shown = |name: &String| friendly.get(name).cloned().unwrap_or_else(|| name.clone());
        names
            .iter()
            .map(|name| {
                let label = shown(name);
                let twins = names.iter().filter(|other| shown(other) == label).count();
                let number = name.trim_start_matches(r"\\.\DISPLAY");
                Monitor {
                    label: if twins > 1 && friendly.contains_key(name) {
                        format!("{label} ({number})")
                    } else {
                        label
                    },
                    name: name.clone(),
                }
            })
            .collect()
    }
    #[cfg(not(any(target_os = "linux", windows)))]
    {
        let _ = app;
        Vec::new()
    }
}

#[cfg(windows)]
pub fn island_spot(app: &AppHandle) -> IslandSpot {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.island_spot).unwrap_or_default()
}

#[cfg(any(target_os = "linux", windows))]
pub fn monitor(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.monitor.clone())
}
