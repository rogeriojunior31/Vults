//! The flock's choices in Settings: its pool and what its birds are drawn as. Each reaches the core
//! and the settings file together, or neither does. And a file a session changed, opened from the Nest.
use tauri::{AppHandle, Emitter};
use vults_core as core;

use super::{Inbox, Msg};

/// The pool the flock draws from: saved, and the sessions' birds are drawn again from it.
#[tauri::command]
pub async fn set_flock(
    app: AppHandle,
    flock: core::flock::Flock,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), String> {
    // Sent while the settings are locked, so the core sees choices in the order the file does.
    let mut sent = Ok(());
    crate::settings::edit(&app, |s| {
        sent = inbox.0.try_send(Msg::Flock(flock));
        // Saved only once the core has it: a full inbox leaves both as they were.
        if sent.is_ok() {
            s.flock = flock;
        }
    })?;
    sent.map_err(|_| "the app is busy".to_string())?;
    // Every page that shows it (Settings, the island's gear) follows.
    let _ = app.emit("settings", serde_json::json!({ "flock": flock }));
    Ok(())
}

/// What the birds are drawn as: saved, and every project draws its bird again (as `set_flock`).
#[tauri::command]
pub async fn set_cast(
    app: AppHandle,
    cast: core::flock::Cast,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), String> {
    let mut sent = Ok(());
    crate::settings::edit(&app, |s| {
        sent = inbox.0.try_send(Msg::Cast(cast));
        if sent.is_ok() {
            s.cast = cast;
        }
    })?;
    sent.map_err(|_| "the app is busy".to_string())?;
    let _ = app.emit("settings", serde_json::json!({ "cast": cast }));
    Ok(())
}

/// A file the session changed, a command's too, in the editor: the core opens only a path that
/// session recorded.
#[tauri::command]
pub async fn session_open_touched(
    agent: vults_protocol::AgentKind,
    id: String,
    machine: Option<core::MachineId>,
    path: String,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    let session = core::SessionKey {
        machine: machine.unwrap_or_default(),
        agent,
        session_id: id,
    };
    let open = core::Intent::OpenTouched { session, path };
    inbox.0.send(Msg::User(open)).await.map_err(|_| ())
}
