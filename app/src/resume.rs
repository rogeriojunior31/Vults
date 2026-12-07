//! After a usage limit (T7, a Lab): a conversation (Zeca's or a specialist's) whose turn stopped at its engine's usage
//! limit can wait for the limit's reset, then send *continue* once, in the same conversation and
//! session. The reset is the engine's own (its message, or its plan window as last read), never
//! guessed: without one nothing resumes by itself. One wait per conversation, in memory only: the
//! user cancels it, Stop or quitting cancels it, a restart drops it. Also settles conversations
//! left idle: their engine's process is released after the days chosen (nothing is deleted).

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use vults_chat::resume::{Waits, reset_after, settle_due, usage_limit};
use vults_core::labs::Lab;
use vults_store::conversations::ConversationId;

use crate::chat::ActorId;

/// What is sent when the reset comes: the user's word to go on, as if typed.
pub const CONTINUE: &str = "continue";

#[derive(Default)]
pub struct ResumeState {
    waits: Arc<Waits<i64>>,
    /// Conversations whose last turn stopped at a usage limit: the reset known then, and whether
    /// the conversation is Zeca's (turning him off ends only his).
    hits: Mutex<HashMap<i64, (Option<i64>, bool)>>,
}

/// What the chat shows on a conversation stopped at its limit (`chat-resume`). `at` is the reset
/// (epoch seconds), none when the engine did not say; `waiting` while a resume is set. `gone`:
/// nothing to show any more (the conversation went on, or the Lab is off).
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct View {
    pub conversation: i64,
    pub at: Option<i64>,
    pub waiting: bool,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub gone: bool,
}

pub fn on(app: &AppHandle) -> bool {
    crate::settings::lab(app, Lab::ResumeAfterLimit)
}

fn now() -> i64 {
    crate::usage::epoch_now()
}

fn view(app: &AppHandle, id: i64) -> Option<View> {
    let state = app.state::<ResumeState>();
    let (at, _) = *state.hits.lock().ok()?.get(&id)?;
    let waiting = state.waits.waiting(&id);
    Some(View {
        conversation: id,
        at: waiting.or(at),
        waiting: waiting.is_some(),
        gone: false,
    })
}

fn emit(app: &AppHandle, id: i64) {
    let v = view(app, id).unwrap_or(View {
        conversation: id,
        at: None,
        waiting: false,
        gone: true,
    });
    // Both windows: the island's Quick and the Nest show the same conversation.
    let _ = app.emit("chat-resume", v);
}

/// A turn ended in conversation `id`: a usage limit is noted with its reset; any
/// other ending (a reply, a stop, another error) ends the offer and any wait, as the user went on.
pub fn turn_ended(
    app: &AppHandle,
    id: ConversationId,
    zeca: bool,
    agent: Option<vults_core::AgentKind>,
    error: Option<&str>,
) {
    if !on(app) {
        return;
    }
    let state = app.state::<ResumeState>();
    match error.filter(|e| usage_limit(e)) {
        Some(message) => {
            let windows = agent
                .map(|a| crate::usage::plan_windows(app, a))
                .unwrap_or_default();
            let at = reset_after(message, &windows, now());
            if let Ok(mut hits) = state.hits.lock() {
                hits.insert(id.0, (at, zeca));
            }
        }
        None => {
            let had = state.hits.lock().is_ok_and(|mut h| h.remove(&id.0).is_some());
            let waited = state.waits.cancel(&id.0);
            if !had && !waited {
                return;
            }
        }
    }
    emit(app, id.0);
}

/// The conversation `actor` (Zeca when none) shows: a specialist's waits for its reset as Zeca's.
fn shown(app: &AppHandle, actor: Option<ActorId>) -> Option<i64> {
    let actor = actor.unwrap_or(ActorId::Zeca);
    app.state::<crate::chat::ChatHost>().0.front(&actor)?.current_id()
}

/// The front conversation's offer, for a window that opens or changes conversation.
#[tauri::command]
pub fn chat_resume_state(app: AppHandle, actor: Option<ActorId>) -> Option<View> {
    let id = shown(&app, actor)?;
    on(&app).then(|| view(&app, id)).flatten()
}

/// *Resume when it resets*: the front conversation waits for its reset, then sends *continue*.
/// Only a click calls this; with no reset known there is nothing to wait for.
#[tauri::command]
pub fn chat_resume_wait(
    app: AppHandle,
    window: tauri::Webview,
    actor: Option<ActorId>,
) -> Result<View, String> {
    if !crate::runtime::card_host(&window) {
        return Err("The chat's resume belongs to the island or the Nest.".into());
    }
    if !on(&app) {
        return Err("Turn on Resume after a usage limit in Settings, Labs.".into());
    }
    let id = shown(&app, actor).ok_or("This conversation has no limit to wait for.")?;
    let state = app.state::<ResumeState>();
    let at = state
        .hits
        .lock()
        .ok()
        .and_then(|h| h.get(&id).copied())
        .ok_or("This conversation has no limit to wait for.")?
        .0
        .ok_or("The engine did not say when its limit resets, so Vults cannot wait for it.")?;
    let fire = {
        let app = app.clone();
        move || async move { fire(app, id).await }
    };
    state
        .waits
        .start(id, at, now(), fire)
        .map_err(|_| "That limit has reset already: send your message now.".to_string())?;
    tracing::info!(conversation = id, at, "resume set for the limit's reset");
    emit(&app, id);
    view(&app, id).ok_or_else(|| "This conversation has no limit to wait for.".into())
}

/// Cancels the front conversation's wait.
#[tauri::command]
pub fn chat_resume_cancel(
    app: AppHandle,
    window: tauri::Webview,
    actor: Option<ActorId>,
) -> Result<(), String> {
    if !crate::runtime::card_host(&window) {
        return Err("The chat's resume belongs to the island or the Nest.".into());
    }
    if let Some(id) = shown(&app, actor) {
        cancel(&app, id);
    }
    Ok(())
}

/// Ends `id`'s wait, if it has one (Stop on that conversation).
pub fn cancel(app: &AppHandle, id: i64) {
    if app.state::<ResumeState>().waits.cancel(&id) {
        tracing::info!(conversation = id, "resume cancelled");
        emit(app, id);
    }
}

/// Every wait ends: quitting, the Lab off.
pub fn cancel_all(app: &AppHandle) {
    let state = app.state::<ResumeState>();
    state.waits.cancel_all();
    let ids: Vec<i64> = state
        .hits
        .lock()
        .map(|mut h| h.drain().map(|(id, _)| id).collect())
        .unwrap_or_default();
    for id in ids {
        emit(app, id);
    }
}

/// Zeca turned off: his conversations' waits end; a specialist's, which works without him, go on.
pub fn cancel_zeca(app: &AppHandle) {
    let state = app.state::<ResumeState>();
    let ids: Vec<i64> = state
        .hits
        .lock()
        .map(|mut h| {
            let ids: Vec<i64> = h
                .iter()
                .filter(|(_, (_, zeca))| *zeca)
                .map(|(id, _)| *id)
                .collect();
            h.retain(|_, (_, zeca)| !*zeca);
            ids
        })
        .unwrap_or_default();
    for id in ids {
        state.waits.cancel(&id);
        emit(app, id);
    }
}

/// The reset came: *continue*, once, in that conversation. The Lab turned off meanwhile sends
/// nothing; a conversation already replying (the user went on) is left as it is.
async fn fire(app: AppHandle, id: i64) {
    if !on(&app) {
        return;
    }
    tracing::info!(conversation = id, "limit reset: resuming");
    if let Err(e) = crate::chat::resume_turn(&app, ConversationId(id), CONTINUE).await {
        tracing::warn!(conversation = id, "resume not sent: {e}");
    }
    emit(&app, id);
}

/// How often idle conversations are looked at.
const SETTLE_EVERY: Duration = Duration::from_secs(3600);

/// Settles, every hour, each live conversation idle for the days chosen: its engine's process is
/// released, its session kept, so the next message resumes it as reopening one does.
pub fn start_settling(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut tick = tokio::time::interval(SETTLE_EVERY);
        tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        loop {
            tick.tick().await;
            let days = crate::settings::chat_settle_days(&app);
            if !on(&app) || days.is_none() {
                continue;
            }
            for (id, last_ms) in crate::chat::idle_conversations(&app).await {
                if settle_due(last_ms, crate::traces::now_ms(), days)
                    && crate::chat::settle_idle(&app, id).await
                {
                    tracing::info!(conversation = id.0, "idle conversation settled");
                }
            }
        }
    });
}
