//! Dictation, voice consultation, realtime voice, and meeting summary preferences.

use std::collections::BTreeMap;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use super::{Settings, SettingsState, apply_change, edit, save};

pub(crate) fn dictation_wayland() -> bool {
    #[cfg(target_os = "linux")]
    return vults_platform::insert::wayland_available();
    #[cfg(not(target_os = "linux"))]
    false
}

pub(crate) fn dictation_insert_available() -> bool {
    #[cfg(target_os = "linux")]
    return vults_platform::insert::available();
    #[cfg(windows)]
    return vults_platform::focus::start();
    #[cfg(not(any(target_os = "linux", windows)))]
    false
}

#[cfg(any(target_os = "linux", windows))]
pub fn dictation_insert(app: &AppHandle) -> bool {
    app.state::<SettingsState>()
        .0
        .lock()
        .map(|s| s.dictation_insert)
        .unwrap_or(false)
}

pub(crate) fn validate_microphone(device: Option<&str>) -> Result<(), String> {
    if device
        .is_some_and(|name| name.trim().is_empty() || name.len() > 512 || name.chars().any(char::is_control))
    {
        return Err("Invalid microphone name.".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn dictation_microphones<R: tauri::Runtime>(
    window: tauri::Webview<R>,
) -> Result<Vec<String>, String> {
    crate::settings_page(&window)?;
    tauri::async_runtime::spawn_blocking(vults_audio::microphones)
        .await
        .map_err(|_| "Could not list microphones.")?
}

pub(crate) fn apply_dictation_microphone<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    device: Option<String>,
) -> Result<serde_json::Value, String> {
    validate_microphone(device.as_deref())?;
    crate::doctor::dictation::stop_mic(app);
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    next.dictation_microphone = device.clone();
    save(&next).map_err(|_| "Could not save the dictation microphone.")?;
    apply_change(app, &mut saved, |settings| *settings = next);
    drop(saved);
    #[cfg(any(target_os = "linux", windows))]
    crate::questions::invalidate_capture(app);
    Ok(serde_json::json!({ "dictationMicrophone": device }))
}

#[cfg(all(test, target_os = "linux"))]
pub(crate) fn set_dictation_microphone<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    device: Option<String>,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let delta = apply_dictation_microphone(&app, device)?;
    let _ = app.emit("settings", delta);
    Ok(())
}

pub(crate) fn apply_dictation_music<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    mode: vults_platform::music::Mode,
) -> Result<serde_json::Value, String> {
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    next.dictation_music = mode;
    save(&next).map_err(|_| "Could not save the dictation music choice.")?;
    *saved = next;
    Ok(serde_json::json!({ "dictationMusic": mode }))
}

#[cfg(all(test, target_os = "linux"))]
pub(crate) fn set_dictation_music<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    mode: vults_platform::music::Mode,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let delta = apply_dictation_music(&app, mode)?;
    let _ = app.emit("settings", delta);
    Ok(())
}

pub(crate) fn change_dictation_processing(
    settings: &mut Settings,
    key: &str,
    on: bool,
) -> Result<&'static str, String> {
    match key {
        "projectVocabulary" => {
            settings.dictation_project_vocabulary = on;
            Ok("dictationProjectVocabulary")
        }
        "vocabulary" => {
            settings.dictation_vocabulary = on;
            Ok("dictationVocabulary")
        }
        "cutRepeats" => {
            settings.dictation_cut_repeats = on;
            Ok("dictationCutRepeats")
        }
        "retryBase" => {
            settings.dictation_retry_base = on;
            Ok("dictationRetryBase")
        }
        "spokenCode" => {
            settings.dictation_spoken_code = on;
            Ok("dictationSpokenCode")
        }
        "cancelByVoice" => {
            settings.dictation_cancel_by_voice = on;
            Ok("dictationCancelByVoice")
        }
        _ => Err("Unknown dictation processing choice.".into()),
    }
}

pub(crate) fn apply_dictation_processing<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    key: &str,
    on: bool,
) -> Result<serde_json::Value, String> {
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    let field = change_dictation_processing(&mut next, key, on)?;
    save(&next).map_err(|_| "Could not save dictation processing choices.")?;
    *saved = next;
    Ok(serde_json::json!({ field: on }))
}

#[cfg(all(test, target_os = "linux"))]
pub(crate) fn set_dictation_processing<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    key: String,
    on: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let delta = apply_dictation_processing(&app, &key, on)?;
    let _ = app.emit("settings", delta);
    Ok(())
}

pub(crate) fn change_dictation_gesture(
    settings: &mut Settings,
    key: &str,
    on: bool,
) -> Result<&'static str, String> {
    match key {
        "doubleTap" => {
            settings.dictation_double_tap = on;
            Ok("dictationDoubleTap")
        }
        "spaceLock" => {
            settings.dictation_space_lock = on;
            Ok("dictationSpaceLock")
        }
        "escapeCancel" => {
            settings.dictation_escape_cancel = on;
            Ok("dictationEscapeCancel")
        }
        _ => Err("Unknown dictation gesture.".into()),
    }
}

pub(crate) fn apply_dictation_gesture<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    key: &str,
    on: bool,
) -> Result<serde_json::Value, String> {
    let settings = app.state::<SettingsState>();
    let mut saved = settings.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    let field = change_dictation_gesture(&mut next, key, on)?;
    save(&next).map_err(|_| "Could not save dictation gestures.")?;
    #[cfg(any(target_os = "linux", windows))]
    if let Some(worker) = app.try_state::<crate::dictation::State>() {
        worker.configure(next.dictation_options());
    }
    *saved = next;
    Ok(serde_json::json!({ field: on }))
}

#[cfg(all(test, target_os = "linux"))]
pub(crate) fn set_dictation_gesture<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    key: String,
    on: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let delta = apply_dictation_gesture(&app, &key, on)?;
    let _ = app.emit("settings", delta);
    Ok(())
}

pub(crate) fn bind_request_budget(
    expected: &mut Option<String>,
    store: &vults_store::Store,
) -> Result<(), &'static str> {
    let identity = store
        .request_budget_id()
        .map_err(|_| "Could not read model request budget.")?;
    if expected.as_ref().is_some_and(|saved| *saved != identity) {
        return Err("The model request budget is unavailable.");
    }
    *expected = Some(identity);
    Ok(())
}

#[tauri::command]
pub fn set_voice_consultation<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    on: bool,
) -> Result<(), String> {
    save_consultation(app, window, on, false)
}

#[tauri::command]
pub fn set_voice_codex_consultation<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    on: bool,
) -> Result<(), String> {
    save_consultation(app, window, on, true)
}

fn save_consultation<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    on: bool,
    codex: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    if codex && on && !vults_chat::consult_codex::SUBSCRIPTION_AUTH_QUALIFIED {
        return Err(vults_chat::consult_codex::UNAVAILABLE.into());
    }
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    let identity = if codex {
        &mut next.voice_codex_consultation_budget
    } else {
        &mut next.voice_consultation_budget
    };
    if on {
        let store = if identity.is_some() {
            vults_store::Store::open_current(&crate::history::dir())
        } else {
            vults_store::Store::open(&crate::history::dir())
        }
        .map_err(|_| "Could not read model request budget.")?;
        bind_request_budget(identity, &store)?;
    }
    if codex {
        next.voice_codex_consultation = on;
    } else {
        next.voice_consultation = on;
    }
    save(&next).map_err(|_| "Could not save voice consultation choice.")?;
    crate::realtime::invalidate(&app);
    *saved = next;
    drop(saved);
    let key = if codex {
        "voiceCodexConsultation"
    } else {
        "voiceConsultation"
    };
    let _ = app.emit("settings", serde_json::json!({(key):on}));
    Ok(())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceRealtimeSettings {
    on: bool,
    model: String,
    // JSON numbers cannot represent every persisted microdollar limit exactly.
    limit_microusd: String,
}

#[tauri::command]
pub fn voice_realtime_settings<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
) -> Result<VoiceRealtimeSettings, String> {
    crate::settings_page(&window)?;
    let state = app.state::<SettingsState>();
    let saved = state.0.lock().map_err(|_| "settings are busy")?;
    Ok(VoiceRealtimeSettings {
        on: saved.voice_realtime.on,
        model: saved.voice_realtime.model.clone(),
        limit_microusd: saved.voice_realtime.limit_microusd.to_string(),
    })
}

#[tauri::command]
pub fn set_voice_realtime<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    on: bool,
    limit_microusd: String,
    model: String,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let limit_microusd = limit_microusd
        .parse::<u64>()
        .ok()
        .filter(|value| value.to_string() == limit_microusd)
        .ok_or("Invalid realtime voice budget or model.")?;
    if limit_microusd > i64::MAX as u64 || vults_chat::realtime::Plan::new(&model, 8192, 1024).is_err() {
        return Err("Invalid realtime voice budget or model.".into());
    }
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    if on {
        let store = if saved.voice_realtime.ledger.is_some() {
            vults_store::Store::open_current(&crate::history::dir())
        } else {
            vults_store::Store::open(&crate::history::dir())
        }
        .map_err(|_| "Could not read model request budget.")?;
        bind_request_budget(&mut next.voice_realtime.ledger, &store)?;
    }
    next.voice_realtime.on = on;
    next.voice_realtime.model = model;
    next.voice_realtime.limit_microusd = limit_microusd;
    save(&next).map_err(|_| "Could not save realtime voice choice.")?;
    crate::realtime::invalidate(&app);
    *saved = next;
    drop(saved);
    let _ = app.emit("settings", serde_json::json!({"voiceRealtime":on}));
    Ok(())
}

pub(crate) fn apply_meeting_summary<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    on: bool,
) -> Result<serde_json::Value, String> {
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    if on {
        let store = if saved.meeting_summary_budget.is_some() {
            vults_store::Store::open_current(&crate::history::dir())
        } else {
            vults_store::Store::open(&crate::history::dir())
        }
        .map_err(|_| "Could not read meeting summary budget.")?;
        bind_request_budget(&mut next.meeting_summary_budget, &store)?;
    }
    next.meeting_summary = on;
    save(&next).map_err(|_| "Could not save meeting summary choice.")?;
    *saved = next;
    drop(saved);
    crate::meetings::summary::invalidate(app);
    Ok(serde_json::json!({"meetingSummary": on}))
}

#[cfg(all(test, target_os = "linux"))]
pub(crate) fn set_meeting_summary<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    on: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let delta = apply_meeting_summary(&app, on)?;
    let _ = app.emit("settings", delta);
    Ok(())
}

pub(crate) fn apply_dictation_cleanup<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    on: bool,
) -> Result<serde_json::Value, String> {
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    if on {
        let store = if saved.dictation_cleanup_budget.is_some() {
            vults_store::Store::open_current(&crate::history::dir())
        } else {
            vults_store::Store::open(&crate::history::dir())
        }
        .map_err(|_| "Could not read dictation cleanup budget.")?;
        bind_request_budget(&mut next.dictation_cleanup_budget, &store)?;
        #[cfg(any(target_os = "linux", windows))]
        if let Some(state) = app.try_state::<crate::dictation::cleanup::State>() {
            state.reload_styles(&store);
        }
    }
    next.dictation_cleanup = on;
    save(&next).map_err(|_| "Could not save dictation cleanup choice.")?;
    #[cfg(any(target_os = "linux", windows))]
    crate::dictation::cleanup::invalidate(app);
    *saved = next;
    drop(saved);
    #[cfg(any(target_os = "linux", windows))]
    crate::dictation::cleanup::ensure_focus(app);
    Ok(serde_json::json!({"dictationCleanup": on}))
}

#[cfg(all(test, target_os = "linux"))]
pub(crate) fn set_dictation_cleanup<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    on: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let delta = apply_dictation_cleanup(&app, on)?;
    let _ = app.emit("settings", delta);
    Ok(())
}

pub(crate) fn apply_dictation_style_options<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    style: vults_dictation::cleanup::Style,
    write_in: Option<vults_dictation::cleanup::Language>,
    sessions_english: bool,
) -> Result<serde_json::Value, String> {
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    next.dictation_style = style;
    next.dictation_write_in = write_in;
    next.dictation_sessions_english = sessions_english;
    save(&next).map_err(|_| "Could not save dictation style choices.")?;
    *saved = next;
    Ok(serde_json::json!({
        "dictationStyle": style,
        "dictationWriteIn": write_in,
        "dictationSessionsEnglish": sessions_english,
    }))
}

#[cfg(all(test, target_os = "linux"))]
pub(crate) fn set_dictation_style_options<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    style: vults_dictation::cleanup::Style,
    write_in: Option<vults_dictation::cleanup::Language>,
    sessions_english: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let delta = apply_dictation_style_options(&app, style, write_in, sessions_english)?;
    let _ = app.emit("settings", delta);
    Ok(())
}

#[tauri::command]
pub fn dictation_styles<R: tauri::Runtime>(
    window: tauri::Webview<R>,
) -> Result<BTreeMap<String, String>, String> {
    crate::settings_page(&window)?;
    vults_store::Store::open(&crate::history::dir())
        .and_then(|s| s.dictation_styles())
        .map_err(|_| "Could not read dictation styles.".into())
}

#[tauri::command]
pub fn set_dictation_app_style<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    identity: String,
    style: Option<vults_dictation::cleanup::Style>,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let identity =
        vults_dictation::styles::app_id(&identity).ok_or("Choose a valid application identity.")?;
    let settings = app.state::<SettingsState>();
    let _saved = settings.0.lock().map_err(|_| "settings are busy")?;
    let store =
        vults_store::Store::open(&crate::history::dir()).map_err(|_| "Could not save dictation style.")?;
    store
        .dictation_style_set(&identity, style.map(|s| s.id()))
        .map_err(|_| "Could not save dictation style.")?;
    #[cfg(any(target_os = "linux", windows))]
    if let Some(state) = app.try_state::<crate::dictation::cleanup::State>() {
        state.reload_styles(&store);
    }
    drop(_saved);
    let _ = app.emit("dictation-styles", ());
    Ok(())
}

pub(crate) fn apply_dictation_commands<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    key: &str,
    on: bool,
) -> Result<serde_json::Value, String> {
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    let field = match key {
        "enabled" => {
            next.dictation_commands = on;
            "dictationCommands"
        }
        "output" => {
            next.dictation_command_output = on;
            "dictationCommandOutput"
        }
        "applications" => {
            next.dictation_command_apps = on;
            "dictationCommandApps"
        }
        "media" => {
            next.dictation_command_media = on;
            "dictationCommandMedia"
        }
        "chat" => {
            next.dictation_command_chat = on;
            "dictationCommandChat"
        }
        _ => return Err("Unknown voice command setting.".into()),
    };
    save(&next).map_err(|_| "Could not save voice command choices.")?;
    crate::realtime::invalidate(app);
    #[cfg(any(target_os = "linux", windows))]
    {
        // Cancel even when re-enabled: no ticket may inherit a later grant.
        if let Some(worker) = app.try_state::<crate::dictation::State>() {
            worker.cancel_commands();
        }
        crate::runtime::cancel_voice_commands(app);
    }
    *saved = next;
    drop(saved);
    #[cfg(windows)]
    if matches!(key, "enabled" | "media") {
        crate::media::windows_audio::clear(app);
    }
    Ok(serde_json::json!({ field: on }))
}

/// Both choices are privileged: the fallback authorizes a Chat model request.
#[cfg(all(test, target_os = "linux"))]
pub(crate) fn set_dictation_commands<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    key: String,
    on: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let delta = apply_dictation_commands(&app, &key, on)?;
    let _ = app.emit("settings", delta);
    Ok(())
}

#[tauri::command]
pub async fn set_dictation_insert(
    app: AppHandle,
    window: tauri::Webview,
    on: bool,
) -> Result<Option<String>, String> {
    if window.label() != crate::SETTINGS {
        return Err("Dictation insertion is changed in Settings.".into());
    }
    if on && !dictation_insert_available() {
        #[cfg(windows)]
        return Err("Windows focus tracking is unavailable.".into());
        #[cfg(not(windows))]
        return Err("Dictation insertion requires native X11 or Plasma Wayland.".into());
    }
    #[cfg(any(target_os = "linux", windows))]
    {
        if !on {
            crate::dictation::permission::revoke(&app);
        }
        crate::dictation::cancel(&app, false);
    }
    edit(&app, |s| s.dictation_insert = on)?;
    let _ = app.emit("settings", serde_json::json!({ "dictationInsert": on }));
    #[cfg(any(target_os = "linux", windows))]
    return Ok(crate::dictation::permission::configure(app, on, true).await.err());
    #[cfg(not(any(target_os = "linux", windows)))]
    Ok(None)
}
