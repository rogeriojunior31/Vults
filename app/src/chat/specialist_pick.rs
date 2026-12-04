//! A specialist's model and effort, changed in a conversation already going.

use tauri::AppHandle;
use vults_chat::Provider;

use super::specialist_defaults::{specialist_route, specialist_runtime};

/// A specialist's model and effort, changed midway as Zeca's are: its next turn runs with them,
/// with the same engine, brief and session. An API specialist keeps the model it started with.
#[tauri::command]
pub async fn specialist_chat_pick(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    generation: u32,
    model: Option<String>,
    effort: Option<String>,
) -> Result<(), String> {
    specialist_route(&window)?;
    let state = specialist_runtime(&app, &profile).await?;
    let mut chat = state.chat.try_lock().map_err(|_| "Chat is busy.")?;
    state.check_generation(generation)?;
    let id = state.current().filter(|_| chat.is_specialist() && chat.started());
    let id = id.ok_or("Start the conversation first.")?;
    if chat.provider() == Provider::ClaudeApi {
        return Err("An API specialist keeps the model it started with.".into());
    }
    super::models_ops::check_pick(None, model.as_deref(), effort.as_deref())?;
    let effort = effort
        .as_deref()
        .and_then(vults_chat::Effort::parse)
        .filter(|e| super::models_ops::effort_fits(chat.provider(), model.as_deref(), *e));
    chat.set_pick(model, effort);
    let model = chat.spec().model.clone();
    let effort = effort.map(|e| e.name());
    super::store(move |s| s.conversation_set_pick(id, model.as_deref(), effort)).await
}
