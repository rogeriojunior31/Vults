//! Push-to-talk for the chat. Off until the user downloads a model in Settings; then the chat's
//! mic records into memory and whisper.cpp transcribes it here. The text goes into the chat's
//! input for the user to read before sending.

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use vults_voice::{AutoStop, MODELS, Recorder, Transcriber, VAD};

use crate::{paths, settings};

/// A recording going: its conversation's generation, the specialist it is for (Zeca's when none).
type Recording = (u32, Option<String>, Recorder);

#[derive(Debug, Default)]
pub struct VoiceState {
    recording: Mutex<Option<(String, Recording)>>,
    /// The loaded model, by id: loading it again for every question would cost more than the
    /// transcription.
    loaded: Mutex<Option<(String, Arc<Transcriber>)>>,
    /// Held while a model loads (see `transcriber`).
    loading: Mutex<()>,
    /// Models downloading now: a second click on one must not write the same file twice.
    downloading: Mutex<HashSet<String>>,
}

/// What the user speaks, as whisper takes it: the setting, else the system's language.
/// None lets whisper detect it, which misses on short phrases.
pub(crate) fn language(app: &AppHandle) -> Option<String> {
    match settings::voice_language(app).as_deref() {
        Some("auto") => None,
        Some(code) => Some(code.to_string()),
        None => system_language(),
    }
}

fn system_language() -> Option<String> {
    vults_platform::system_language().and_then(|locale| language_of(&locale))
}

/// `pt` from `pt_BR.UTF-8`; none for `C` / `POSIX`.
fn language_of(locale: &str) -> Option<String> {
    let code: String = locale.chars().take_while(char::is_ascii_alphabetic).collect();
    (code.len() == 2).then(|| code.to_lowercase())
}

#[cfg(test)]
mod tests {
    use super::{language_of, take_recording};
    use std::sync::Mutex;

    #[test]
    fn a_locale_names_its_language() {
        assert_eq!(language_of("pt_BR.UTF-8").as_deref(), Some("pt"));
        assert_eq!(language_of("en_US").as_deref(), Some("en"));
        assert_eq!(language_of("C.UTF-8"), None);
        assert_eq!(language_of("POSIX"), None);
    }

    #[test]
    fn only_the_recording_webview_can_stop_or_cancel_it() {
        let recording = Mutex::new(Some((crate::NEST.to_owned(), 7)));
        assert_eq!(take_recording(&recording, crate::ISLAND), None);
        assert_eq!(take_recording(&recording, crate::NEST), Some(7));
        assert_eq!(take_recording(&recording, crate::NEST), None);
    }
}

fn take_recording<T>(recording: &Mutex<Option<(String, T)>>, target: &str) -> Option<T> {
    recording
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take_if(|(owner, _)| owner == target)
        .map(|(_, recorder)| recorder)
}

pub(crate) fn models_dir() -> PathBuf {
    paths::data_dir().join("voice")
}

#[derive(Serialize)]
pub struct ModelView {
    id: &'static str,
    label: &'static str,
    size: u64,
    installed: bool,
}

#[derive(Serialize)]
pub struct VoiceStatus {
    models: Vec<ModelView>,
    selected: Option<String>,
    /// As chosen: a code, `auto`, or none (the system's).
    language: Option<String>,
    /// The system's language, to name the default.
    system: Option<String>,
    downloading: Vec<String>,
    /// A model is chosen and on disk: the island shows the mic.
    ready: bool,
}

pub fn ready(app: &AppHandle) -> bool {
    let selected = settings::voice_model(app);
    selected.is_some_and(|id| vults_voice::installed(&models_dir()).contains(&id.as_str()))
}

#[tauri::command]
pub fn voice_status(app: AppHandle) -> VoiceStatus {
    // The island asks this as it loads: voice already on from before the VAD gets it now.
    let ready = ready(&app);
    if ready {
        tauri::async_runtime::spawn(fetch_vad());
    }
    let installed = vults_voice::installed(&models_dir());
    VoiceStatus {
        models: MODELS
            .iter()
            .map(|m| ModelView {
                id: m.id,
                label: m.label,
                size: m.size,
                installed: installed.contains(&m.id),
            })
            .collect(),
        selected: settings::voice_model(&app),
        language: settings::voice_language(&app),
        system: system_language(),
        downloading: app
            .state::<VoiceState>()
            .downloading
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .iter()
            .cloned()
            .collect(),
        ready,
    }
}

#[tauri::command]
pub fn voice_language_set(app: AppHandle, language: Option<String>) -> Result<(), String> {
    settings::edit(&app, |s| s.voice_language = language)
}

/// Downloads a model (Settings' button). The first one is used at once; another waits for "Use".
#[tauri::command]
pub async fn voice_download(app: AppHandle, id: String) -> Result<(), String> {
    // The VAD downloads on its own (`fetch_vad`), never as a model to choose.
    if vults_voice::model(&id).is_none() {
        return Err(format!("unknown voice model {id}"));
    }
    let started = app
        .state::<VoiceState>()
        .downloading
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(id.clone());
    if !started {
        return Err("This model is already downloading.".into());
    }
    let progress = app.clone();
    let model = id.clone();
    let result = vults_voice::download(&models_dir(), &id, move |done, total| {
        let _ = progress.emit(
            "voice-download",
            serde_json::json!({ "id": model, "done": done, "total": total }),
        );
    })
    .await;
    app.state::<VoiceState>()
        .downloading
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(&id);
    result?;
    // No model ready yet: this one. Otherwise the user picks it with "Use".
    if !ready(&app) {
        return voice_select(app, id);
    }
    tauri::async_runtime::spawn(fetch_vad());
    Ok(())
}

/// Removes a downloaded model to free its space; the one in use stays (choose another first), and
/// one downloading can't be removed. Downloading it again is a click.
#[tauri::command]
pub fn voice_remove(app: AppHandle, window: tauri::Webview, id: String) -> Result<(), String> {
    crate::settings_page(&window)?;
    let model = vults_voice::model(&id).ok_or_else(|| format!("unknown voice model {id}"))?;
    if settings::voice_model(&app).as_deref() == Some(id.as_str()) {
        return Err("This model is in use. Choose another first.".into());
    }
    let downloading = app
        .state::<VoiceState>()
        .downloading
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .contains(&id);
    if downloading {
        return Err("This model is still downloading.".into());
    }
    match std::fs::remove_file(vults_voice::model_path(&models_dir(), model)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn voice_select(app: AppHandle, id: String) -> Result<(), String> {
    settings::edit(&app, |s| s.voice_model = Some(id))?;
    announce(&app);
    tauri::async_runtime::spawn(fetch_vad());
    Ok(())
}

/// The Silero VAD (under 1 MB) comes with the whisper models: whenever voice is on and it is
/// missing (a model from before it, a fetch that failed offline), in the background. Until it lands
/// voice works as before: a loudness gate trims, and only a click stops the mic.
async fn fetch_vad() {
    static FETCHING: AtomicBool = AtomicBool::new(false);
    let dir = models_dir();
    if vults_voice::vad_path(&dir).is_some() || FETCHING.swap(true, Ordering::SeqCst) {
        return;
    }
    if let Err(e) = vults_voice::download(&dir, VAD.id, |_, _| {}).await {
        tracing::warn!("voice: the VAD model: {e}");
    }
    FETCHING.store(false, Ordering::SeqCst);
}

/// Turns voice off: the mic goes from the island; downloaded models stay on disk.
#[tauri::command]
pub fn voice_off(app: AppHandle) -> Result<(), String> {
    #[cfg(any(target_os = "linux", windows))]
    crate::dictation::cancel(&app, true);
    settings::edit(&app, |s| s.voice_model = None)?;
    let model = app
        .state::<VoiceState>()
        .loaded
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take();
    // Freeing a model waits for any whisper work under way: not on the main thread.
    tauri::async_runtime::spawn_blocking(move || drop(model));
    announce(&app);
    Ok(())
}

fn announce(app: &AppHandle) {
    let _ = app.emit("settings", serde_json::json!({ "voice": ready(app) }));
}

/// `tap`: started by a click, so it ends by itself when the user stops talking (`voice-silence`
/// tells the recording's webview, which stops it as a click would). Held down: only the key ends it.
#[tauri::command]
pub fn voice_start(
    app: AppHandle,
    window: tauri::Webview,
    tap: Option<bool>,
    generation: u32,
    profile: Option<String>,
) -> Result<(), String> {
    // Whose conversation the words go to: Zeca's, or the specialist's open in this window.
    let owner = profile;
    if !crate::runtime::card_host(&window) {
        return Err("Chat voice belongs to the island or Nest.".into());
    }
    crate::chat::voice_still(&app, owner.as_deref(), generation)?;
    #[cfg(any(target_os = "linux", windows))]
    if crate::questions::active(&app) {
        return Err("Use the physical dictation key to edit the question before sending.".into());
    }

    crate::doctor::dictation::stop_mic(&app);
    // Zeca's chat needs him on; a specialist's runs without him, as its turns do.
    if owner.is_none() && !crate::settings::zeca(&app) {
        return Err("Zeca is off (Settings → Flock & Zeca).".into());
    }
    if !ready(&app) {
        return Err("Choose a voice model in Settings → Dictation → Voice first.".into());
    }
    // Never waited on: this recording goes without it, the next one has it.
    tauri::async_runtime::spawn(fetch_vad());
    let target = window.label().to_string();
    let auto = vults_voice::vad_path(&models_dir())
        .filter(|_| tap == Some(true))
        .map(|vad| {
            let (events, target, owner) = (app.clone(), target.clone(), owner.clone());
            AutoStop {
                vad,
                ended: Box::new(move || {
                    if crate::chat::voice_still(&events, owner.as_deref(), generation).is_ok() {
                        let _ = events.emit_to(target.as_str(), "voice-silence", ());
                    }
                }),
            }
        });
    #[cfg(any(target_os = "linux", windows))]
    crate::dictation::cancel(&app, false);
    // A recording still going is dropped first, so its preview never shows in this one.
    cancel(&app);
    let (levels, levels_owner) = (app.clone(), owner.clone());
    let levels_target = target.clone();
    #[cfg(any(target_os = "linux", windows))]
    let grant = crate::questions::admit_ordinary(&app, |stop| stop)
        .ok_or("Use the physical dictation key to edit the question before sending.")?;
    #[cfg(not(any(target_os = "linux", windows)))]
    let grant = Arc::new(AtomicBool::new(false));
    let live = grant.clone();
    let mut recorder = Recorder::start_guarded(
        move |level| {
            if crate::chat::voice_still(&levels, levels_owner.as_deref(), generation).is_ok() {
                let _ = levels.emit_to(levels_target.as_str(), "voice-level", level);
            }
        },
        auto,
        move || !live.load(Ordering::Acquire),
    )?;
    let preview_model = settings::voice_model(&app);
    let preview_language = language(&app);
    let register = || {
        if grant.load(Ordering::Acquire) {
            return Err("The recording was cancelled.".into());
        }

        crate::chat::voice_still(&app, owner.as_deref(), generation)?;
        // The text so far, dimmed, while the user speaks (on a GPU only); the final text replaces it.
        if let Some(id) = preview_model {
            let (loader, events, owner) = (app.clone(), app.clone(), owner.clone());
            recorder.preview(
                move || transcriber(&loader, &id),
                preview_language,
                move |text| {
                    if crate::chat::voice_still(&events, owner.as_deref(), generation).is_ok() {
                        let _ = events.emit_to(target.as_str(), "voice-partial", text);
                    }
                },
            );
        }
        *app.state::<VoiceState>()
            .recording
            .lock()
            .unwrap_or_else(|e| e.into_inner()) =
            Some((window.label().to_owned(), (generation, owner.clone(), recorder)));
        Ok(())
    };
    #[cfg(any(target_os = "linux", windows))]
    {
        crate::questions::admit_ordinary(&app, |_| register())
            .unwrap_or_else(|| Err("The recording was cancelled.".into()))
    }
    #[cfg(not(any(target_os = "linux", windows)))]
    {
        register()
    }
}

/// How long Settings' *Test* records.
const TEST_SECONDS: u64 = 4;

/// Settings' *Test* on an installed model: a few seconds from the microphone, transcribed in memory
/// with that model and the chosen language, the text returned. Nothing is saved.
#[tauri::command]
pub async fn voice_test(app: AppHandle, window: tauri::Webview, id: String) -> Result<String, String> {
    crate::settings_page(&window)?;
    // The microphone test and any recording going would hold the microphone.
    crate::doctor::dictation::stop_mic(&app);
    cancel(&app);
    let language = language(&app);
    let vad = vults_voice::vad_path(&models_dir());
    let worker = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        // Loaded first, so the seconds recorded are all the user's.
        let transcriber = transcriber(&worker, &id)?;
        let recorder = Recorder::start_guarded(|_| {}, None, || true)?;
        std::thread::sleep(std::time::Duration::from_secs(TEST_SECONDS));
        let pcm = recorder.finish()?;
        transcriber.transcribe(&pcm, language.as_deref(), vad.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Stops recording and returns what was said.
#[tauri::command]
pub async fn voice_stop(app: AppHandle, window: tauri::Webview) -> Result<String, String> {
    let recorder = take_recording(&app.state::<VoiceState>().recording, window.label());
    let Some((generation, owner, recorder)) = recorder else {
        return Ok(String::new());
    };
    crate::chat::voice_still(&app, owner.as_deref(), generation)?;
    let id = settings::voice_model(&app).ok_or("No voice model is chosen.")?;
    let language = language(&app);
    let vad = vults_voice::vad_path(&models_dir());
    // Seconds of CPU, and a cold model takes seconds to load: off the async workers.
    let worker = app.clone();
    let text = tauri::async_runtime::spawn_blocking(move || {
        let transcriber = transcriber(&worker, &id)?;
        let pcm = recorder.finish()?;
        transcriber.transcribe(&pcm, language.as_deref(), vad.as_deref())
    })
    .await
    .map_err(|e| e.to_string())??;
    crate::chat::voice_still(&app, owner.as_deref(), generation)?;
    Ok(text)
}

#[tauri::command]
pub fn voice_cancel(app: AppHandle, window: tauri::Webview) {
    // Dropping the recorder stops it and throws the audio away.
    drop(take_recording(
        &app.state::<VoiceState>().recording,
        window.label(),
    ));
}

pub fn recording(app: &AppHandle) -> bool {
    app.try_state::<VoiceState>()
        .is_some_and(|s| s.recording.lock().map_or(true, |r| r.is_some()))
}

/// Zeca off, or a new recording: stop the microphone regardless of its surface.
pub fn cancel(app: &AppHandle) {
    drop(
        app.state::<VoiceState>()
            .recording
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .take(),
    );
}

#[cfg(target_os = "linux")]
pub(crate) fn cached_transcriber(app: &AppHandle, id: &str) -> Option<Arc<Transcriber>> {
    app.state::<VoiceState>()
        .loaded
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .as_ref()
        .filter(|(have, _)| have == id)
        .map(|(_, model)| model.clone())
}

pub(crate) fn transcriber(app: &AppHandle, id: &str) -> Result<Arc<Transcriber>, String> {
    let state = app.state::<VoiceState>();
    let cached = || {
        state
            .loaded
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .as_ref()
            .filter(|(have, _)| have == id)
            .map(|(_, t)| t.clone())
    };
    if let Some(t) = cached() {
        return Ok(t);
    }
    // One load at a time (the preview and the stop both ask), but never under `loaded`: voice_off
    // runs on the main thread and would wait seconds for a big model.
    let _loading = state.loading.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(t) = cached() {
        return Ok(t);
    }
    let model = vults_voice::model(id).ok_or("unknown voice model")?;
    let t = Arc::new(Transcriber::load(
        &vults_voice::model_path(&models_dir(), model),
        model.prompt,
    )?);
    // Voice turned off (or another model chosen) meanwhile: used once, not kept.
    if settings::voice_model(app).as_deref() == Some(id) {
        *state.loaded.lock().unwrap_or_else(|e| e.into_inner()) = Some((id.to_string(), t.clone()));
    }
    Ok(t)
}
