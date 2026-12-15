//! Chat access, web tools, Zeca memory, labs, and scheduled task preferences.

use serde::Serialize;
use tauri::{AppHandle, Manager};

use super::{ChatAccess, SettingsState, save};

pub(crate) const WEB_ENGINES: [&str; 3] = ["brave", "tavily", "searxng"];

/// Are Zeca's web tools on?
pub fn web(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.web).unwrap_or(false)
}

/// The web tools as Settings shows them: whether a key is saved, never the key.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebView {
    on: bool,
    engine: String,
    searxng_url: Option<String>,
    has_key: bool,
}

#[tauri::command]
pub async fn web_settings(app: AppHandle) -> WebView {
    let s = app
        .state::<SettingsState>()
        .0
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();
    let engine = WEB_ENGINES
        .into_iter()
        .find(|e| *e == s.web_engine)
        .unwrap_or("brave");
    let has_key = engine != "searxng"
        && tauri::async_runtime::spawn_blocking(move || {
            vults_secrets::has(vults_secrets::Secret::WebKey(engine))
        })
        .await
        .unwrap_or(false);
    WebView {
        on: s.web,
        engine: engine.to_string(),
        searxng_url: s.searxng_url,
        has_key,
    }
}

/// Saves a search engine's key in the keyring, the only place it is ever written.
#[tauri::command]
pub async fn set_web_key(window: tauri::Webview, engine: String, key: String) -> Result<(), String> {
    crate::settings_page(&window)?;
    let engine = ["brave", "tavily"]
        .into_iter()
        .find(|e| *e == engine)
        .ok_or("Unknown search engine.")?;
    let key = key.trim().to_string();
    if key.is_empty() || key.len() > 200 {
        return Err("Paste the key as the engine gave it.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        vults_secrets::set(vults_secrets::Secret::WebKey(engine), &key)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn clear_web_key(window: tauri::Webview, engine: String) -> Result<(), String> {
    crate::settings_page(&window)?;
    let engine = ["brave", "tavily"]
        .into_iter()
        .find(|e| *e == engine)
        .ok_or("Unknown search engine.")?;
    tauri::async_runtime::spawn_blocking(move || vults_secrets::delete(vults_secrets::Secret::WebKey(engine)))
        .await
        .map_err(|e| e.to_string())?
}

/// Does the chat read the user's own Claude Code and Codex setup?
pub fn native_chat(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.native_chat).unwrap_or(true)
}

/// Who answers the chat's permissions now.
pub fn chat_access(app: &AppHandle) -> ChatAccess {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.chat_access).unwrap_or_default()
}

pub fn specialist_chat_access(app: &AppHandle, profile: &str) -> ChatAccess {
    let state = app.state::<SettingsState>();
    state
        .0
        .lock()
        .ok()
        .and_then(|s| s.specialist_access.get(profile).copied())
        .unwrap_or_default()
}

pub(crate) fn chat_access_surface(label: &str) -> bool {
    [crate::SETTINGS, crate::ISLAND, crate::NEST].contains(&label)
}

pub fn memory(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.memory).unwrap_or(false)
}

/// The day the daily summary was turned on, while it and the memory are both on.
pub fn journal_summary_since(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| {
        (s.memory && s.journal_summary)
            .then(|| s.journal_summary_since.clone())
            .flatten()
    })
}

/// Recall by meaning through a local Ollama: its switch, and only with the memory on.
pub fn local_embeddings(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| s.memory && s.local_embeddings)
}

/// Suggestions after a conversation: their switch, and only with the memory on.
pub fn memory_suggest(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| s.memory && s.memory_suggest)
}

/// Whether `agent` takes the deep memory's context at each prompt: the Lab, and not turned off.
pub fn memory_context(app: &AppHandle, agent: &str) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| {
        s.memory
            && vults_core::labs::on(&s.labs, vults_core::labs::Lab::MemoryContext)
            && !s.memory_context_off.contains(agent)
    })
}

/// Whether Antigravity's uncovered shell commands wait on a card.
pub fn antigravity_approvals(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| s.antigravity_approvals)
}

/// Whether a Labs feature is on.
pub fn lab(app: &AppHandle, lab: vults_core::labs::Lab) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| vults_core::labs::on(&s.labs, lab))
}

/// The sleep's model pass: its switch, and only with the memory on.
pub fn sleep(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| s.memory && s.sleep)
}

/// The day of the last nightly debrief told, if any.
pub fn debrief_told(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.debrief_told.clone())
}

/// Scheduled runs (with their Lab): the switch the network gate reads for each run.
pub fn routines(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| s.routines)
}

pub fn chat_titles(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.chat_titles).unwrap_or(false)
}

/// The days after which an idle conversation is settled (T7); none, off.
pub fn chat_settle_days(app: &AppHandle) -> Option<u32> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.chat_settle_days)
}

/// Who checks `profile`'s answers before they go back (SPEC-2); none when it is off.
pub fn specialist_check(app: &AppHandle, profile: &str) -> Option<String> {
    let state = app.state::<SettingsState>();
    state
        .0
        .lock()
        .ok()
        .and_then(|s| s.specialist_check.get(profile).cloned())
}

/// Saves *Check before done* for `profile`: `None` turns it off.
pub(crate) fn save_specialist_check(
    app: &AppHandle,
    profile: String,
    checker: Option<String>,
) -> Result<(), String> {
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    match checker {
        Some(checker) => next.specialist_check.insert(profile, checker),
        None => next.specialist_check.remove(&profile),
    };
    save(&next).map_err(|e| format!("can't save the settings: {e}"))?;
    *saved = next;
    Ok(())
}

/// Publish profile authority only after the explicit choice is saved successfully.
pub(crate) fn save_specialist_access(
    app: &AppHandle,
    profile: String,
    access: ChatAccess,
) -> Result<(), String> {
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    if access == ChatAccess::Ask {
        next.specialist_access.remove(&profile);
    } else {
        next.specialist_access.insert(profile, access);
    }
    save(&next).map_err(|e| format!("can't save the settings: {e}"))?;
    *saved = next;
    Ok(())
}
