//! A conversation's commands for whoever speaks (ARCH-4): Zeca's chat or a specialist's, one
//! command each, keyed by [`ActorId`]. What differs between them (the window that may ask, the
//! runtime a reset makes) is decided here, once, rather than in two copies that drift.

use tauri::AppHandle;
use vults_chat::{Chat, Provider};
use vults_store::conversations::ConversationId;

use super::actor::{ActorId, Draft, Live};
use super::checkpoint_ops::resolve_actor;
use super::history_ops::history_owner;
use super::routing::{Sync, specialist_sync, sync};
use super::specialist_defaults::{specialist_brief, specialist_snapshot};
use super::specialist_ops::{SpecialistDeleted, SpecialistReset, specialist_current_view};
use crate::paths;

/// Deletes one of `actor`'s conversations, never another's, with what it left behind: its MCP
/// config, its record in a WSL distro and its checkpoints. The one shown starts over empty, a
/// specialist's with its pinned profile (`reset`).
#[tauri::command]
pub async fn conversation_delete(
    app: AppHandle,
    window: tauri::Webview,
    actor: ActorId,
    id: i64,
) -> Result<SpecialistDeleted, String> {
    let state = resolve_actor(&app, &window, &actor).await?;
    let id = ConversationId(id);
    let mut chat = state.chat.try_lock().map_err(|_| "Chat is busy.")?;
    let current = state.current() == Some(id);
    // A specialist's fresh runtime is made before anything is deleted: if it cannot be, nothing is.
    let fresh = match (&actor, current) {
        (ActorId::Specialist(profile), true) => {
            let snapshot = specialist_snapshot(profile).await?;
            let fresh = Chat::specialist(
                vults_agents::driver::Spec::in_dir(paths::chat_dir()),
                None,
                specialist_brief(&snapshot),
            )?;
            let key = profile.clone();
            let preferences = super::store(move |s| s.agent_profile_state(&key)).await?;
            let api = matches!(
                preferences.defaults,
                vults_store::profiles::ExecutionDefaults::Api { .. }
            );
            let provider = if api {
                Provider::ClaudeApi
            } else {
                Provider::Claude
            };
            Some((snapshot, fresh, provider))
        }
        _ => None,
    };
    let owner = match &actor {
        ActorId::Zeca => None,
        ActorId::Specialist(profile) => Some(profile.clone()),
    };
    let folder = super::store(move |s| {
        history_owner(s, id, owner.as_deref())?;
        let folder = s.conversation(id)?.map(|c| c.folder);
        s.conversation_delete(id)?;
        Ok(folder)
    })
    .await?;
    crate::mcp::forget_config(id.0);
    if let Some(folder) = folder.filter(|f| !f.is_empty()) {
        crate::machines::chat::forget(&app, &folder, id.0).await;
        super::checkpoint_ops::delete_conversation_checkpoints(&app, id, &folder).await;
    }
    if !current {
        return Ok(SpecialistDeleted { current, reset: None });
    }
    state.waiting.close_all();
    state.waiting.clear_session_accept_edits();
    crate::voice::cancel(&app);
    let from = window.label().to_owned();
    match (actor, fresh) {
        (ActorId::Specialist(profile), Some((snapshot, fresh, provider))) => {
            *chat = fresh;
            let generation = state.mutate_slot(|slot| {
                slot.profile = Some(snapshot);
                slot.set_current(None);
                slot.live = Live::default();
                slot.generation
            })?;
            specialist_sync(
                &app,
                &profile,
                Sync::Reset {
                    from,
                    provider,
                    generation,
                    draft: None,
                },
            );
            let reset = SpecialistReset {
                provider,
                current: specialist_current_view(&state, None)?,
            };
            Ok(SpecialistDeleted {
                current,
                reset: Some(reset),
            })
        }
        _ => {
            let provider = chat.provider();
            *chat = Chat::new(provider, paths::chat_dir());
            let generation = state.mutate_slot(|slot| {
                slot.set_current(None);
                slot.profile = None;
                slot.live = Live::default();
                slot.generation
            })?;
            sync(
                &app,
                Sync::Reset {
                    from,
                    provider,
                    generation,
                    draft: None,
                },
            );
            Ok(SpecialistDeleted { current, reset: None })
        }
    }
}

/// The draft of `actor`'s conversation, kept while the app runs. A specialist's takes no flock
/// mentions; Zeca's other windows hear of it.
#[tauri::command]
pub async fn conversation_draft_set(
    app: AppHandle,
    window: tauri::Webview,
    actor: ActorId,
    draft: Draft,
    generation: u32,
) -> Result<(), String> {
    draft.validate()?;
    if matches!(actor, ActorId::Specialist(_)) && !draft.mentions.is_empty() {
        return Err("Specialist conversations do not accept voice commands or flock mentions.".into());
    }
    let state = resolve_actor(&app, &window, &actor).await?;
    state.try_mutate_slot(|slot| {
        slot.check_generation(generation)?;
        slot.draft = draft.clone();
        Ok(())
    })?;
    if actor == ActorId::Zeca {
        sync(
            &app,
            Sync::Draft {
                generation,
                from: window.label().into(),
                draft,
            },
        );
    }
    Ok(())
}

/// What a list of `actor`'s conversations says about each: Zeca's carry their project and
/// worktree for Recent's By project, a specialist's the routine that started them.
#[derive(serde::Serialize)]
#[serde(untagged)]
pub enum Listed {
    Zeca(Vec<super::history_ops::ConversationView>),
    Specialist(Vec<super::specialist_ops::SpecialistConversationView>),
}

/// `actor`'s conversations, newest first; never another's.
#[tauri::command]
pub async fn conversation_list(
    app: AppHandle,
    window: tauri::Webview,
    actor: ActorId,
) -> Result<Listed, String> {
    match actor {
        ActorId::Zeca => super::history_ops::zeca_conversations(app)
            .await
            .map(Listed::Zeca),
        ActorId::Specialist(profile) => {
            super::specialist_defaults::specialist_route(&window)?;
            super::specialist_ops::specialist_conversations(app, profile)
                .await
                .map(Listed::Specialist)
        }
    }
}
