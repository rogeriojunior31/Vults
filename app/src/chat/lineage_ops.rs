//! *Fork from this reply* and *Continue in a new conversation*, for Zeca and for a specialist.
//! A specialist's successor keeps its pinned profile, so its isolation goes along unchanged.

use tauri::AppHandle;
use vults_store::conversations::{self, ConversationId};

use super::actor::{ActorId, ChatState};
use super::checkpoint_ops::resolve_actor;
use super::conversation_ops::conversation_open;
use super::engine_ops::{engine_label, engine_provider};
use super::history_ops::{Continued, Opened, fork_lines, successor};
use super::models_ops::engine_allowed;
use super::specialist_defaults::profile_access_key;
use super::specialist_ops::specialist_load;

/// The conversation in front of `actor`, checked to be its own.
async fn source_of(
    state: &ChatState,
    actor: &ActorId,
    generation: u32,
) -> Result<(conversations::Conversation, Vec<conversations::Message>), String> {
    {
        let chat = state.navigation(generation)?;
        if chat.is_specialist() != matches!(actor, ActorId::Specialist(_)) {
            return Err("The conversation recipient does not match its runtime.".into());
        }
    }
    let source = state.current().ok_or("Start the conversation first.")?;
    let (c, lines) =
        super::store(move |s| Ok((s.conversation(source)?, s.conversation_messages(source)?))).await?;
    let c = c.ok_or("That conversation is gone.")?;
    let owned = match (actor, &c.profile) {
        (ActorId::Zeca, None) => true,
        (ActorId::Specialist(profile), Some(pinned)) => profile_access_key(pinned) == *profile,
        _ => false,
    };
    if !owned {
        return Err("That conversation belongs to another profile.".into());
    }
    Ok((c, lines))
}

/// Opens `id` in front of `actor`; a fork then hands its first turn what it holds (`handoff`).
async fn open_for(
    app: AppHandle,
    window: tauri::Webview,
    state: &ChatState,
    actor: &ActorId,
    id: ConversationId,
    generation: u32,
    handoff: Option<Option<String>>,
) -> Result<Opened, String> {
    match actor {
        ActorId::Zeca => {
            let opened = conversation_open(app, window, ActorId::Zeca, id.0, generation).await?;
            if let Some(handoff) = handoff {
                state
                    .chat
                    .try_lock()
                    .map_err(|_| "Chat is busy.")?
                    .set_handoff(handoff);
            }
            Ok(opened)
        }
        ActorId::Specialist(profile) => {
            let mut chat = state.navigation(generation)?;
            let opened = specialist_load(&app, state, &mut chat, profile, id, window.label(), None).await?;
            if let Some(handoff) = handoff {
                chat.set_handoff(handoff);
            }
            Ok(opened)
        }
    }
}

/// *Fork from this reply* (T4): a new conversation with the same engine, folder, model and
/// memory, holding what was said up to that reply; its first turn starts from it
/// ([`vults_chat::handoff`]). The original stays as it was.
#[tauri::command]
pub async fn chat_fork(
    app: AppHandle,
    window: tauri::Webview,
    keep: usize,
    generation: u32,
    actor: Option<ActorId>,
) -> Result<Opened, String> {
    let actor = actor.unwrap_or(ActorId::Zeca);
    let state = resolve_actor(&app, &window, &actor).await?;
    let (c, lines) = source_of(&state, &actor, generation).await?;
    let provider = engine_provider(&c.engine).ok_or("That conversation's engine is unknown.")?;
    engine_allowed(&app, provider)?;
    let kept = fork_lines(&lines, keep).ok_or("That reply is not in the conversation.")?;
    let said: Vec<(String, String)> = kept.iter().map(|l| (l.who.clone(), l.text.clone())).collect();
    let handoff = vults_chat::handoff(
        &engine_label(&c.engine),
        &said,
        vults_chat::handoff_budget(provider, c.model.as_deref()),
    );
    let fork = super::store(move |s| {
        let fork = successor(s, &c, crate::traces::now_ms())?;
        for l in &kept {
            s.conversation_say(fork, &l.who, &l.text, &l.files, l.ms)?;
        }
        Ok(fork)
    })
    .await?;
    open_for(app, window, &state, &actor, fork, generation, Some(handoff)).await
}

/// *Continue in a new conversation* (section 4, step 5): a new one in the same folder, with the
/// same engine, model and memory, whose first turn carries what was said in this one; its first
/// line links back, and opening it builds that handoff again. Nothing is sent until the user
/// sends. The original stays as it was.
#[tauri::command]
pub async fn chat_continue(
    app: AppHandle,
    window: tauri::Webview,
    generation: u32,
    actor: Option<ActorId>,
) -> Result<Opened, String> {
    let actor = actor.unwrap_or(ActorId::Zeca);
    let state = resolve_actor(&app, &window, &actor).await?;
    let (c, _) = source_of(&state, &actor, generation).await?;
    let provider = engine_provider(&c.engine).ok_or("That conversation's engine is unknown.")?;
    engine_allowed(&app, provider)?;
    let link = serde_json::to_string(&Continued {
        id: c.id.0,
        title: c.title.clone(),
    })
    .map_err(|e| e.to_string())?;
    let next = super::store(move |s| {
        let now = crate::traces::now_ms();
        let next = successor(s, &c, now)?;
        s.conversation_say(next, "continued", &link, &[], now)?;
        Ok(next)
    })
    .await?;
    open_for(app, window, &state, &actor, next, generation, None).await
}
