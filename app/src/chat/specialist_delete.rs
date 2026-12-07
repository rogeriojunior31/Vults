//! Deleting a specialist the user made, for good: the user confirmed it in the Nest. Its
//! conversations, scheduled tasks and connector grants go with it; nothing is deleted while it
//! works or waits on a card.
use tauri::{AppHandle, Manager};

use super::actor::{ActorId, SpecialistChatState};

#[tauri::command]
pub async fn agent_profile_delete(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    version: u32,
) -> Result<(), String> {
    crate::profiles::page(&window)?;
    let actor = ActorId::Specialist(profile.clone());
    let hosts = app.state::<SpecialistChatState>().0.clone();
    for state in hosts.all(|a| a == &actor) {
        let busy = state.slot.lock().map_or(true, |slot| slot.live.busy);
        if busy || state.waiting.pending_count() > 0 {
            return Err("This specialist is working. Stop its turn before deleting it.".into());
        }
    }
    let key = profile.clone();
    let deleted = super::store(move |s| s.agent_profile_delete(&key, version)).await?;
    hosts.forget(&actor);
    for (id, folder) in deleted.conversations {
        crate::mcp::forget_config(id.0);
        if !folder.is_empty() {
            crate::machines::chat::forget(&app, &folder, id.0).await;
            super::checkpoint_ops::delete_conversation_checkpoints(&app, id, &folder).await;
        }
    }
    forget_grants(&app, &profile);
    use tauri::Emitter;
    let _ = app.emit_to(crate::NEST, "agent-profile-deleted", &profile);
    Ok(())
}

/// Its GitHub and connector grants: a key is never reused, but nothing it was given outlives it.
fn forget_grants(app: &AppHandle, profile: &str) {
    let state = app.state::<crate::settings::SettingsState>();
    let Ok(mut settings) = state.0.lock() else { return };
    let github = settings.specialist_github.contains_key(profile);
    if !github && !settings.specialist_connector_snapshots.contains_key(profile) {
        return;
    }
    let mut saved = settings.clone();
    saved.specialist_github.remove(profile);
    saved.specialist_connector_snapshots.remove(profile);
    if crate::settings::save(&saved).is_ok() {
        *settings = saved;
        if github {
            use vults_core::audit::{Act, Actor, Audit};
            crate::audit::keep(Audit::new(
                Actor::Human,
                Act::Deny,
                profile,
                "",
                "specialist_github",
                "deleted",
            ));
        }
    }
}
