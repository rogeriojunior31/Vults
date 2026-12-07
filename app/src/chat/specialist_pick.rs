//! A specialist's engine, model and effort, changed in a conversation already going.

use tauri::AppHandle;
use vults_chat::Provider;
use vults_store::profiles::ExecutionDefaults;

use super::engine_ops::{engine_label, engine_name, nothing_since, trade_sessions};
use super::history_ops::Opened;
use super::specialist_defaults::{
    check_specialist_state, new_specialist, specialist_route, specialist_runtime,
};
use super::specialist_ops::specialist_load;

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
    // A saved conversation, even one whose new engine has not spoken yet.
    let id = state.current().filter(|_| chat.is_specialist());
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

/// A specialist's conversation goes on with another executor, as Zeca's goes on with another
/// engine: the same profile, brief, folder and messages; the new engine's first turn carries what
/// was said, or only what it missed when it comes back to its own session. The new executor
/// starts with its own default model.
#[tauri::command]
pub async fn specialist_chat_switch(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    generation: u32,
    executor: ExecutionDefaults,
) -> Result<Opened, String> {
    specialist_route(&window)?;
    crate::profiles::validate_defaults(&executor)?;
    let state = specialist_runtime(&app, &profile).await?;
    let mut chat = state.navigation(generation)?;
    // A saved conversation, even one whose new engine has not spoken yet.
    let id = state.current().filter(|_| chat.is_specialist());
    let id = id.ok_or("Start the conversation first.")?;
    let snapshot = state
        .profile()?
        .ok_or("The conversation recipient is unavailable.")?;
    let key = profile.clone();
    check_specialist_state(&super::store(move |s| s.agent_profile_state(&key)).await?)?;
    let (c, lines) = super::store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
    let c = c.ok_or("That conversation is gone.")?;
    let api = matches!(executor, ExecutionDefaults::Api { .. });
    if api && !c.folder.is_empty() {
        return Err("An API specialist works without a project. Start a new conversation to use it.".into());
    }
    // Built only to learn what the record keeps: reopening it below makes the one that runs.
    let next = new_specialist(&app, &snapshot, &executor, chat.folder().to_path_buf())?;
    super::models_ops::engine_allowed(&app, next.provider())?;
    let engine = engine_name(&next);
    if engine == c.engine {
        return Err("This conversation already runs there.".into());
    }
    let model = if api {
        Some(next.api().1.to_owned())
    } else {
        next.spec().model.clone()
    };
    let effort = next.spec().effort.filter(|_| !api).map(|e| e.name());
    let said: Vec<(String, String)> = lines.into_iter().map(|l| (l.who, l.text)).collect();
    state.waiting.close_all();
    state.waiting.clear_session_accept_edits();
    crate::voice::cancel(&app);
    // Coming back to an engine it had: its own session resumes, told only what it missed.
    let back = trade_sessions(&chat, id, said.len(), engine.clone()).await?;
    let from = engine_label(&c.engine);
    let budget = vults_chat::handoff_budget(next.provider(), model.as_deref());
    let handoff = match &back {
        Some(b) => vults_chat::handoff_since(&from, &said[b.covered..], budget),
        None => vults_chat::handoff(&from, &said, budget),
    };
    let same_session = back.as_ref().is_some_and(|b| nothing_since(&said[b.covered..]));
    let resumed = back.and_then(|b| b.session);
    super::store(move |s| {
        s.conversation_switch_engine(id, &engine, model.as_deref(), effort)?;
        if let Some(session) = resumed.as_deref() {
            s.conversation_save(id, Some(session), None, None, crate::traces::now_ms())?;
        }
        Ok(())
    })
    .await?;
    let mut opened = specialist_load(&app, &state, &mut chat, &profile, id, window.label(), None).await?;
    chat.set_handoff(handoff);
    // Started though its new engine has no session yet: picks and switches go on as Zeca's.
    state.live(|l| l.started = true);
    opened.started = true;
    opened.same_session = same_session;
    Ok(opened)
}
