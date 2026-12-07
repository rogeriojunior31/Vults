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
    // A fresh front is made before anything is deleted: if it cannot be, nothing is.
    let fresh = if current {
        let now = (chat.provider(), chat.is_specialist());
        Some(fresh(&app, &actor, now, Some(now.0)).await?)
    } else {
        None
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
    let Some(fresh) = fresh else {
        return Ok(SpecialistDeleted { current, reset: None });
    };
    let provider = fresh.provider;
    // Nothing of a deleted conversation is remembered.
    install(&app, &actor, &state, &mut chat, fresh, window.label(), false)?;
    let reset = match actor {
        ActorId::Zeca => None,
        ActorId::Specialist(_) => Some(SpecialistReset {
            provider,
            current: specialist_current_view(&state, None)?,
        }),
    };
    Ok(SpecialistDeleted { current, reset })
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

/// Zeca's chat with him off, or a specialist that is off or archived: no files go in.
async fn may_attach(app: &AppHandle, actor: &ActorId) -> Result<(), String> {
    match actor {
        ActorId::Zeca if !crate::settings::zeca(app) => Err("Zeca is off (Settings → Flock & Zeca).".into()),
        ActorId::Zeca => Ok(()),
        ActorId::Specialist(profile) => {
            let key = profile.clone();
            let preferences = super::store(move |s| s.agent_profile_state(&key)).await?;
            super::specialist_defaults::check_specialist_state(&preferences)
        }
    }
}

/// Clears the one-chooser flag however the pick ends, a cancel or an error included.
struct Picking;
impl Drop for Picking {
    fn drop(&mut self) {
        super::drop_ops::PICKING.store(false, std::sync::atomic::Ordering::SeqCst);
    }
}

/// The system's file chooser for `actor`'s conversation; the chosen files are copied in and
/// handed back to the window that asked, only while it still shows the same conversation.
#[tauri::command]
pub async fn conversation_pick_files(
    app: AppHandle,
    window: tauri::Webview,
    actor: ActorId,
    generation: u32,
    title: String,
) -> Result<super::specialist_ops::SpecialistFiles, String> {
    use super::drop_ops::{MAX_ATTACHMENTS, PICKING, copy_dropped};
    use tauri_plugin_dialog::DialogExt;
    let state = resolve_actor(&app, &window, &actor).await?;
    let to = if window.label() == crate::ISLAND {
        crate::ISLAND
    } else {
        crate::NEST
    };
    state.check_generation(generation)?;
    may_attach(&app, &actor).await?;
    // One chooser at a time: a double click would open two, both able to hand files in.
    if PICKING.swap(true, std::sync::atomic::Ordering::SeqCst) {
        return Err("A file chooser is already open.".into());
    }
    let picking = Picking;
    // Its title is the page's own words, in the user's language; kept short.
    let title: String = title.chars().filter(|c| !c.is_control()).take(80).collect();
    let chooser = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let _picking = picking;
        chooser
            .dialog()
            .file()
            .set_title(title)
            .blocking_pick_files()
            .unwrap_or_default()
            .into_iter()
            .filter_map(|p| p.into_path().ok())
            .collect::<Vec<_>>()
    })
    .await
    .map_err(|_| "Could not choose files. Your draft stays here.")?;
    state.check_generation(generation)?;
    may_attach(&app, &actor).await?;
    if picked.len() > MAX_ATTACHMENTS {
        return Err("Attach at most 16 files and 20 MB in total.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let files = copy_dropped(&picked, to);
        // The conversation changed while copying: what was copied for it goes.
        if let Err(error) = state.check_generation(generation) {
            for copy in files.copied {
                let _ = std::fs::remove_file(copy);
            }
            return Err(error);
        }
        Ok(super::specialist_ops::SpecialistFiles { generation, files })
    })
    .await
    .map_err(|_| "Could not choose files. Your draft stays here.".to_owned())?
}

/// Opens `actor`'s conversation `id` in its front. One still replying behind comes back as it is,
/// its reply going on (R7); otherwise a front replying goes behind and the saved one is loaded.
#[tauri::command]
pub async fn conversation_open(
    app: AppHandle,
    window: tauri::Webview,
    actor: ActorId,
    id: i64,
    generation: u32,
) -> Result<super::history_ops::Opened, String> {
    use tauri::Manager;
    let id = ConversationId(id);
    resolve_actor(&app, &window, &actor)
        .await?
        .check_generation(generation)?;
    let host = app.state::<super::ChatHost>();
    let specialists = app.state::<super::SpecialistChatState>();
    let back = match &actor {
        ActorId::Zeca => host.bring(id),
        ActorId::Specialist(profile) => specialists.bring(profile, id),
    };
    if let Some(back) = back {
        crate::runtime::recheck(&app);
        let shown = super::load_ops::shown(&back, &actor).await?;
        return shown.ok_or_else(|| "That conversation is gone.".to_string());
    }
    let state = match &actor {
        ActorId::Zeca => host.ready(generation)?,
        ActorId::Specialist(profile) => specialists.ready(profile, generation)?,
    };
    let mut chat = state.navigation(state.generation())?;
    super::load_ops::load(&app, &actor, &state, &mut chat, id, window.label(), None).await
}

/// What a fresh front starts with: its chat, the engine it shows and a specialist's profile.
pub(crate) struct Fresh {
    chat: Chat,
    provider: Provider,
    profile: Option<vults_store::profiles::Snapshot>,
}

/// A new conversation for `actor`. Zeca's talks to `provider`, else the engine chosen in
/// Settings for new ones, else the one `now` has (its engine, and whether it is a specialist's); a specialist's to its profile's defaults.
async fn fresh(
    app: &AppHandle,
    actor: &ActorId,
    now: (Provider, bool),
    provider: Option<Provider>,
) -> Result<Fresh, String> {
    let (current, specialist) = now;
    match actor {
        ActorId::Zeca => {
            let chosen = || {
                (!specialist)
                    .then(|| super::models_ops::new_engine(app))
                    .flatten()
            };
            let provider = provider.or_else(chosen).unwrap_or(current);
            Ok(Fresh {
                chat: Chat::new(provider, paths::chat_dir()),
                provider,
                profile: None,
            })
        }
        ActorId::Specialist(profile) => {
            let snapshot = specialist_snapshot(profile).await?;
            let chat = Chat::specialist(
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
            Ok(Fresh {
                chat,
                provider,
                profile: Some(snapshot),
            })
        }
    }
}

/// Puts `fresh` in `state`'s front and tells `actor`'s other windows (`from` asked). The
/// conversation left, when `remember`, may hold something worth Zeca's memory (M6).
fn install(
    app: &AppHandle,
    actor: &ActorId,
    state: &super::actor::ChatState,
    chat: &mut Chat,
    fresh: Fresh,
    from: &str,
    remember: bool,
) -> Result<u32, String> {
    state.waiting.close_all();
    state.waiting.clear_session_accept_edits();
    crate::voice::cancel(app);
    let outside = chat.outside().is_some();
    let companion = *actor == ActorId::Zeca && !chat.is_specialist();
    *chat = fresh.chat;
    if remember
        && companion
        && let Some(left) = state.current()
    {
        crate::memory::conversation_ended(app, left, outside);
    }
    let generation = state.mutate_slot(|slot| {
        slot.profile = fresh.profile;
        slot.set_current(None);
        slot.live = Live::default();
        slot.generation
    })?;
    let reset = Sync::Reset {
        from: from.into(),
        provider: fresh.provider,
        generation,
        draft: None,
    };
    match actor {
        ActorId::Zeca => sync(app, reset),
        ActorId::Specialist(profile) => specialist_sync(app, profile, reset),
    }
    Ok(generation)
}

/// A new conversation's start: Zeca's engine and generation, or a specialist's whole view.
#[derive(serde::Serialize)]
#[serde(untagged)]
pub enum Started {
    Zeca(super::actor::Reset),
    Specialist(Box<SpecialistReset>),
}

/// *New conversation* for `actor`: one still replying goes on behind it (R7).
#[tauri::command]
pub async fn conversation_reset(
    app: AppHandle,
    window: tauri::Webview,
    actor: ActorId,
    provider: Option<Provider>,
    generation: u32,
) -> Result<Started, String> {
    use tauri::Manager;
    resolve_actor(&app, &window, &actor).await?;
    let state = match &actor {
        ActorId::Zeca => app.state::<super::ChatHost>().ready(generation)?,
        ActorId::Specialist(profile) => {
            let key = profile.clone();
            let preferences = super::store(move |s| s.agent_profile_state(&key)).await?;
            super::specialist_defaults::check_specialist_state(&preferences)?;
            app.state::<super::SpecialistChatState>()
                .ready(profile, generation)?
        }
    };
    let mut chat = state.navigation(state.generation())?;
    let now = (chat.provider(), chat.is_specialist());
    let fresh = fresh(&app, &actor, now, provider).await?;
    let provider = fresh.provider;
    let generation = install(&app, &actor, &state, &mut chat, fresh, window.label(), true)?;
    Ok(match actor {
        ActorId::Zeca => Started::Zeca(super::actor::Reset { provider, generation }),
        ActorId::Specialist(_) => Started::Specialist(Box::new(SpecialistReset {
            provider,
            current: specialist_current_view(&state, None)?,
        })),
    })
}

/// What a window shows when it opens: Zeca's conversation, if any, or a specialist's whole view.
#[derive(serde::Serialize)]
#[serde(untagged)]
pub enum Current {
    Zeca(Option<Box<super::history_ops::Opened>>),
    Specialist(Box<super::specialist_ops::SpecialistCurrent>),
}

/// `actor`'s conversation in front, its reply so far included while one runs.
#[tauri::command]
pub async fn conversation_current(
    app: AppHandle,
    window: tauri::Webview,
    actor: ActorId,
) -> Result<Current, String> {
    let state = resolve_actor(&app, &window, &actor).await?;
    let shown = super::load_ops::shown(&state, &actor).await?;
    Ok(match actor {
        ActorId::Zeca => Current::Zeca(shown.map(Box::new)),
        ActorId::Specialist(_) => Current::Specialist(Box::new(specialist_current_view(&state, shown)?)),
    })
}

/// A message to `actor`'s conversation in front, from the window that shows it at `generation`.
/// Flock mentions are Zeca's: a specialist's conversation refuses them.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn conversation_send(
    app: AppHandle,
    window: tauri::Webview,
    actor: ActorId,
    text: String,
    files: Vec<String>,
    folder: Option<String>,
    mentions: Option<Vec<crate::mentions::Mention>>,
    plan_mode: Option<bool>,
    generation: u32,
) -> Result<(), String> {
    use super::routing::Origin;
    let state = resolve_actor(&app, &window, &actor).await?;
    let from = window.label().to_owned();
    let (origin, mentions) = match actor {
        ActorId::Zeca => (Origin::Window(from, generation), mentions),
        ActorId::Specialist(profile) => {
            if mentions.is_some_and(|m| !m.is_empty()) {
                return Err(
                    "Specialist conversations do not accept voice commands or flock mentions.".into(),
                );
            }
            if text.trim().is_empty() && files.is_empty() {
                return Err("Write a message first.".into());
            }
            if text.len() > 1_000_000 {
                return Err("Message is too large.".into());
            }
            (Origin::SpecialistWindow(from, generation, profile), None)
        }
    };
    super::turn::send(
        app,
        state,
        origin,
        text,
        files,
        folder,
        mentions,
        plan_mode.unwrap_or(false),
    )
    .await
}
