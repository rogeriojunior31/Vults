//! Specialist conversation Tauri commands and view builders.

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};
use vults_chat::{Chat, Provider};
use vults_store::conversations::{self, ConversationId};

use crate::paths;

use super::actor::{ChatState, Draft, DraftView, Live, SpecialistChatState};
use super::drop_ops::{Dropped, MAX_ATTACHMENTS, PICKING, copy_dropped};
use super::engine_ops::{engine_label, engine_provider, restore_conversation};
use super::history_ops::{LineView, Opened, continued_handoff, history_owner, opened_specialist};
use super::routing::{Origin, Sync, specialist_sync};
use super::specialist_defaults::{
    check_specialist_state, new_specialist, profile_access_key, snapshot_revision, specialist_brief,
    specialist_project, specialist_route, specialist_runtime, specialist_snapshot, turn_profile,
};
use super::turn::{end_turn, send};
use super::waiting::{ChatAnswer, conversation_reply, decide_for};

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleOriginView {
    pub(crate) task_id: i64,
    pub(crate) task_name: String,
    pub(crate) schedule: String,
}

impl From<vults_store::routines::ScheduleOrigin> for ScheduleOriginView {
    fn from(o: vults_store::routines::ScheduleOrigin) -> Self {
        Self {
            task_id: o.task_id,
            task_name: o.task_name,
            schedule: o.schedule,
        }
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpecialistConversationView {
    pub(crate) id: i64,
    pub(crate) current: bool,
    pub(crate) title: String,
    pub(crate) provider: Provider,
    pub(crate) label: String,
    pub(crate) folder: Option<String>,
    pub(crate) updated_ms: i64,
    pub(crate) profile_title: String,
    pub(crate) profile_revision: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) schedule: Option<ScheduleOriginView>,
}

#[derive(serde::Serialize)]
pub struct SpecialistCurrent {
    pub(crate) generation: u32,
    pub(crate) choice: Option<vults_store::profiles::ExecutionDefaults>,
    pub(crate) conversation: Option<Opened>,
    #[serde(rename = "profileTitle")]
    pub(crate) profile_title: String,
    #[serde(rename = "profileRevision")]
    pub(crate) profile_revision: u32,
    #[serde(rename = "profileSpecies")]
    pub(crate) profile_species: String,
    #[serde(rename = "profileLook")]
    pub(crate) profile_look: String,
    pub(crate) draft: DraftView,
}

#[derive(serde::Serialize)]
pub struct SpecialistDeleted {
    current: bool,
    reset: Option<SpecialistReset>,
}

#[derive(serde::Serialize)]
pub struct SpecialistReset {
    pub(crate) provider: Provider,
    #[serde(flatten)]
    pub(crate) current: SpecialistCurrent,
}

#[derive(serde::Serialize)]
pub struct SpecialistFiles {
    generation: u32,
    #[serde(flatten)]
    files: Dropped,
}

struct Picking;
impl Drop for Picking {
    fn drop(&mut self) {
        PICKING.store(false, std::sync::atomic::Ordering::SeqCst);
    }
}

pub(crate) fn specialist_conversation_view(
    conversation: conversations::Conversation,
    profile: &str,
) -> Option<SpecialistConversationView> {
    let bound = conversation.profile.as_ref()?;
    if profile_access_key(bound) != profile {
        return None;
    }
    Some(SpecialistConversationView {
        current: false,
        provider: engine_provider(&conversation.engine)?,
        label: engine_label(&conversation.engine),
        id: conversation.id.0,
        title: conversation.title,
        folder: (!conversation.folder.is_empty()).then_some(conversation.folder),
        updated_ms: conversation.updated_ms,
        profile_title: bound.title.clone(),
        profile_revision: match &bound.source {
            vults_store::profiles::Source::Preset { revision, .. }
            | vults_store::profiles::Source::Custom { revision, .. } => *revision,
        },
        schedule: None,
    })
}

/// Specialist history is read only where its chat shows, and only for the selected profile.
#[tauri::command]
pub async fn specialist_chat_conversations(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
) -> Result<Vec<SpecialistConversationView>, String> {
    specialist_route(&window)?;
    let preset = vults_zeca::profiles::PRESETS
        .iter()
        .any(|entry| entry.id == profile);
    let custom_id = profile
        .strip_prefix("custom-")
        .and_then(|id| id.parse::<i64>().ok())
        .filter(|id| *id > 0 && format!("custom-{id}") == profile);
    if !preset && custom_id.is_none() {
        return Err("That profile is unavailable.".into());
    }
    let profile_key = profile.clone();
    let (known_custom, conversations, origins) = super::store(move |s| {
        let conversations = s.conversations(vults_store::conversations::KEEP as u32)?;
        let retained = custom_id.is_some_and(|_| {
            conversations.iter().any(|conversation| {
                conversation
                    .profile
                    .as_ref()
                    .is_some_and(|snapshot| profile_access_key(snapshot) == profile_key)
            })
        });
        let current = if let Some(id) = custom_id {
            s.agent_profiles()?.iter().any(|entry| entry.id == id)
        } else {
            false
        };
        let origins = s.scheduled_conversation_origins()?;
        Ok((retained || current, conversations, origins))
    })
    .await?;
    if !preset && !known_custom {
        return Err("That profile is unavailable.".into());
    }
    let current = app
        .state::<SpecialistChatState>()
        .existing(&profile)?
        .and_then(|state| state.current());
    Ok(conversations
        .into_iter()
        .filter_map(|conversation| specialist_conversation_view(conversation, &profile))
        .map(|mut view| {
            view.current = current == Some(ConversationId(view.id));
            view.schedule = origins.get(&view.id).cloned().map(ScheduleOriginView::from);
            view
        })
        .collect())
}

pub(crate) fn specialist_current_view(
    state: &ChatState,
    conversation: Option<Opened>,
) -> Result<SpecialistCurrent, String> {
    state.read_slot(|slot| {
        let profile = slot
            .profile
            .as_ref()
            .ok_or_else(|| "The conversation recipient is unavailable.".to_string())?;
        Ok(SpecialistCurrent {
            generation: slot.generation,
            choice: slot.specialist_choice.clone(),
            draft: DraftView {
                draft: slot.draft.clone(),
                generation: slot.generation,
            },
            profile_title: profile.title.clone(),
            profile_revision: snapshot_revision(profile),
            profile_species: profile.species.clone(),
            profile_look: profile.look.clone(),
            conversation,
        })
    })?
}

#[tauri::command]
pub async fn specialist_chat_current(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
) -> Result<SpecialistCurrent, String> {
    specialist_route(&window)?;
    let state = specialist_runtime(&app, &profile).await?;
    let (generation, id, live) = state.read_slot(|slot| {
        (
            slot.generation,
            slot.current,
            (
                slot.live.busy,
                slot.live.tools,
                slot.live.started,
                slot.live.sent.clone(),
                slot.live.text.clone(),
                slot.live.outside.clone(),
                slot.live.activity.clone(),
                slot.live.permissions.clone(),
            ),
        )
    })?;
    let Some(id) = id else {
        return specialist_current_view(&state, None);
    };
    let (busy, tools, started, sent, text, outside, activity, permissions) = live;
    let (c, lines, schedule_origin) = super::store(move |s| {
        Ok((
            s.conversation(id)?,
            s.conversation_messages(id)?,
            s.conversation_schedule_origin(id.0)?,
        ))
    })
    .await?;
    let Some(c) = c.filter(|c| {
        c.profile
            .as_ref()
            .is_some_and(|p| profile_access_key(p) == profile)
    }) else {
        return specialist_current_view(&state, None);
    };
    let pinned = c.profile.as_ref().expect("filtered specialist conversation");
    let profile_title = pinned.title.clone();
    let profile_revision = snapshot_revision(pinned);
    let mut opened = opened_specialist(c, lines, started).ok_or("That conversation's engine is unknown.")?;
    opened.profile_title = Some(profile_title);
    opened.profile_revision = Some(profile_revision);
    opened.schedule_origin = schedule_origin.map(ScheduleOriginView::from);
    if busy {
        if let Some((text, files)) = sent
            && !opened
                .lines
                .last()
                .is_some_and(|l| l.who == "you" && l.text == text)
        {
            opened.lines.push(LineView {
                who: "you".into(),
                text,
                files,
                ms: None,
            });
        }
        opened.busy = true;
        opened.tools = tools;
        opened.partial = text;
        opened.activity = activity;
        opened.waiting = state.waiting.shown();
        for waiting in &mut opened.waiting {
            if let Some(detail) = permissions.get(&waiting.id) {
                waiting.detail = detail.clone();
            }
            waiting.detail.outside.clone_from(&outside);
        }
    }
    state.check_generation(generation)?;
    opened.generation = generation;
    specialist_current_view(&state, Some(opened))
}

pub(crate) fn choice_editable(state: &ChatState, chat: &Chat, generation: u32) -> Result<(), String> {
    state.read_slot(|slot| {
        slot.check_generation(generation)?;
        if slot.profile.is_none() || !chat.is_specialist() {
            return Err("The conversation recipient does not match its runtime.".into());
        }
        if slot.current.is_some() || chat.started() {
            return Err("Start a new conversation before changing its executor or model.".into());
        }
        Ok(())
    })?
}

pub(crate) fn install_specialist_choice(
    state: &ChatState,
    chat: &mut Chat,
    fresh: Chat,
    choice: Option<vults_store::profiles::ExecutionDefaults>,
    generation: u32,
) -> Result<(), String> {
    let provider = fresh.provider();
    state.try_mutate_slot(|slot| {
        slot.check_generation(generation)?;
        let Some(snapshot) = slot.profile.as_ref() else {
            return Err("The conversation recipient is unavailable.".into());
        };
        if !chat.is_specialist() {
            return Err("The conversation recipient does not match its runtime.".into());
        }
        if slot.current.is_some() || chat.started() {
            return Err("Start a new conversation before changing its executor or model.".into());
        }
        turn_profile(&fresh, None, Some(snapshot))?;
        *chat = fresh;
        slot.specialist_choice = choice;
        slot.draft.provider = Some(provider);
        slot.generation = slot.generation.saturating_add(1);
        Ok(())
    })
}

#[tauri::command]
pub async fn specialist_chat_choice_set(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    generation: u32,
    choice: Option<vults_store::profiles::ExecutionDefaults>,
) -> Result<SpecialistCurrent, String> {
    specialist_route(&window)?;
    if let Some(choice) = &choice {
        crate::profiles::validate_defaults(choice)?;
    }
    let state = specialist_runtime(&app, &profile).await?;
    let mut chat = state.chat.try_lock().map_err(|_| "Chat is busy.")?;
    choice_editable(&state, &chat, generation)?;
    let key = profile.clone();
    let mut preferences = super::store(move |s| s.agent_profile_state(&key)).await?;
    if let Some(choice) = &choice {
        preferences.defaults = choice.clone();
    }
    check_specialist_state(&preferences)?;
    let (snapshot, folder) = state.read_slot(|slot| {
        let snapshot = slot
            .profile
            .clone()
            .ok_or_else(|| "The conversation recipient is unavailable.".to_string())?;
        Ok::<_, String>((snapshot, slot.draft.folder.clone()))
    })??;
    let dir = specialist_project(folder.as_deref(), &preferences.defaults, false, chat.folder())?;
    let fresh = if choice.is_some() {
        new_specialist(&app, &snapshot, &preferences.defaults, dir)?
    } else {
        Chat::specialist(
            vults_agents::driver::Spec::in_dir(dir),
            None,
            specialist_brief(&snapshot),
        )?
    };
    install_specialist_choice(&state, &mut chat, fresh, choice, generation)?;
    specialist_current_view(&state, None)
}

#[tauri::command]
pub async fn specialist_chat_draft_set(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    draft: Draft,
    generation: u32,
) -> Result<(), String> {
    specialist_route(&window)?;
    draft.validate()?;
    if !draft.mentions.is_empty() {
        return Err("Specialist conversations do not accept voice commands or flock mentions.".into());
    }
    let state = specialist_runtime(&app, &profile).await?;
    state.try_mutate_slot(|slot| {
        slot.check_generation(generation)?;
        slot.draft = draft;
        Ok(())
    })
}

#[tauri::command]
pub async fn specialist_chat_rename(
    window: tauri::Webview,
    profile: String,
    id: i64,
    title: String,
) -> Result<(), String> {
    specialist_route(&window)?;
    super::store(move |s| {
        history_owner(s, ConversationId(id), Some(&profile))?;
        s.conversation_rename(ConversationId(id), &title)
    })
    .await
}

#[tauri::command]
pub async fn specialist_chat_delete(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    id: i64,
) -> Result<SpecialistDeleted, String> {
    specialist_route(&window)?;
    let state = specialist_runtime(&app, &profile).await?;
    let mut chat = state.chat.try_lock().map_err(|_| "Chat is busy.")?;
    let current = state.current() == Some(ConversationId(id));
    let fresh = if current {
        let snapshot = specialist_snapshot(&profile).await?;
        let chat = Chat::specialist(
            vults_agents::driver::Spec::in_dir(paths::chat_dir()),
            None,
            specialist_brief(&snapshot),
        )?;
        let key = profile.clone();
        let preferences = super::store(move |s| s.agent_profile_state(&key)).await?;
        let provider = if matches!(
            preferences.defaults,
            vults_store::profiles::ExecutionDefaults::Api { .. }
        ) {
            Provider::ClaudeApi
        } else {
            Provider::Claude
        };
        Some((snapshot, chat, provider))
    } else {
        None
    };
    let key = profile.clone();
    let folder = super::store(move |s| {
        history_owner(s, ConversationId(id), Some(&key))?;
        let folder = s.conversation(ConversationId(id))?.map(|c| c.folder);
        s.conversation_delete(ConversationId(id))?;
        Ok(folder)
    })
    .await?;
    if let Some(folder) = folder.filter(|f| !f.is_empty()) {
        super::checkpoint_ops::delete_conversation_checkpoints(&app, ConversationId(id), &folder).await;
    }
    let reset = if let Some((snapshot, fresh, provider)) = fresh {
        *chat = fresh;
        state.waiting.close_all();
        state.waiting.clear_session_accept_edits();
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
                from: window.label().into(),
                provider,
                generation,
                draft: None,
            },
        );
        Some(SpecialistReset {
            provider,
            current: specialist_current_view(&state, None)?,
        })
    } else {
        None
    };
    Ok(SpecialistDeleted { current, reset })
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn specialist_chat_send(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    text: String,
    files: Vec<String>,
    generation: u32,
    folder: Option<String>,
    plan_mode: Option<bool>,
) -> Result<(), String> {
    specialist_route(&window)?;
    if text.trim().is_empty() && files.is_empty() {
        return Err("Write a message first.".into());
    }
    if text.len() > 1_000_000 {
        return Err("Message is too large.".into());
    }
    let state = specialist_runtime(&app, &profile).await?;
    send(
        app,
        state,
        Origin::SpecialistWindow(window.label().into(), generation, profile),
        text,
        files,
        folder,
        None,
        plan_mode.unwrap_or(false),
    )
    .await
}

#[tauri::command]
pub async fn specialist_chat_open(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    id: i64,
    generation: u32,
) -> Result<Opened, String> {
    specialist_route(&window)?;
    let state = specialist_runtime(&app, &profile).await?;
    let mut chat = state.navigation(generation)?;
    specialist_load(
        &app,
        &state,
        &mut chat,
        &profile,
        ConversationId(id),
        window.label(),
        None,
    )
    .await
}

/// Makes `state`'s conversation the saved one `id` of `profile`, as it was, and tells its windows;
/// with `draft`, that unsent draft stays (else it is cleared).
pub(crate) async fn specialist_load(
    app: &AppHandle,
    state: &ChatState,
    chat: &mut Chat,
    profile: &str,
    id: ConversationId,
    from: &str,
    draft: Option<Draft>,
) -> Result<Opened, String> {
    let (c, lines, schedule_origin) = super::store(move |s| {
        Ok((
            s.conversation(id)?,
            s.conversation_messages(id)?,
            s.conversation_schedule_origin(id.0)?,
        ))
    })
    .await?;
    let c = c.ok_or("That conversation is gone.")?;
    let pinned = c
        .profile
        .as_ref()
        .ok_or("That is not a specialist conversation.")?;
    if profile_access_key(pinned) != profile {
        return Err("That conversation belongs to another profile.".into());
    }
    let profile_title = pinned.title.clone();
    let profile_revision = snapshot_revision(pinned);
    if !c.folder.is_empty() && !Path::new(&c.folder).is_dir() {
        return Err("That conversation's runtime folder is gone.".into());
    }
    let spec = vults_agents::driver::Spec {
        model: c.model.clone(),
        effort: c.effort.as_deref().and_then(vults_chat::Effort::parse),
        ..vults_agents::driver::Spec::in_dir(if c.folder.is_empty() {
            paths::chat_dir()
        } else {
            PathBuf::from(&c.folder)
        })
    };
    let (restored, snapshot) = restore_conversation(
        &c,
        spec,
        c.engine
            .strip_prefix("api:")
            .map(|id| super::api_ops::provider(id).map(|p| (p, c.model.clone().unwrap_or_default())))
            .transpose()?,
    )?;
    state.waiting.close_all();
    state.waiting.clear_session_accept_edits();
    *chat = restored;
    chat.set_outside(c.outside.clone());
    let key = profile.to_owned();
    continued_handoff(chat, &lines, id, move |o| {
        o.profile.as_ref().is_some_and(|p| profile_access_key(p) == key)
    })
    .await?;
    let started = chat.started();
    let generation = state.mutate_slot(|slot| {
        slot.profile = snapshot;
        slot.set_current(Some(id));
        slot.draft = draft.clone().unwrap_or_default();
        slot.live = Live {
            started,
            ..Live::default()
        };
        slot.generation
    })?;
    let mut conversation =
        opened_specialist(c, lines, started).ok_or("That conversation's engine is unknown.")?;
    conversation.profile_title = Some(profile_title);
    conversation.profile_revision = Some(profile_revision);
    conversation.schedule_origin = schedule_origin.map(ScheduleOriginView::from);
    conversation.generation = generation;
    specialist_sync(
        app,
        profile,
        Sync::Opened {
            from: from.into(),
            conversation: Box::new(conversation.clone()),
            draft,
        },
    );
    Ok(conversation)
}

#[tauri::command]
pub async fn specialist_chat_reset(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    generation: u32,
) -> Result<SpecialistReset, String> {
    specialist_route(&window)?;
    let key = profile.clone();
    let preferences = super::store(move |s| s.agent_profile_state(&key)).await?;
    check_specialist_state(&preferences)?;
    let state = specialist_runtime(&app, &profile).await?;
    let mut chat = state.navigation(generation)?;
    let snapshot = specialist_snapshot(&profile).await?;
    *chat = Chat::specialist(
        vults_agents::driver::Spec::in_dir(paths::chat_dir()),
        None,
        specialist_brief(&snapshot),
    )?;
    let provider = if matches!(
        preferences.defaults,
        vults_store::profiles::ExecutionDefaults::Api { .. }
    ) {
        Provider::ClaudeApi
    } else {
        Provider::Claude
    };
    state.waiting.close_all();
    state.waiting.clear_session_accept_edits();
    let next_generation = state.mutate_slot(|slot| {
        slot.profile = Some(snapshot);
        slot.set_current(None);
        slot.live = Live::default();
        slot.generation
    })?;
    specialist_sync(
        &app,
        &profile,
        Sync::Reset {
            from: window.label().into(),
            provider,
            generation: next_generation,
            draft: None,
        },
    );
    Ok(SpecialistReset {
        provider,
        current: specialist_current_view(&state, None)?,
    })
}

#[tauri::command]
pub fn specialist_chat_stop(app: AppHandle, window: tauri::Webview, profile: String) -> Result<(), String> {
    specialist_route(&window)?;
    if let Some(state) = app.state::<SpecialistChatState>().existing(&profile)? {
        end_turn(&state);
    }
    Ok(())
}

#[tauri::command]
pub async fn specialist_chat_steer(
    window: tauri::Webview,
    app: AppHandle,
    profile: String,
    text: String,
    generation: u32,
) -> Result<vults_agents::driver::SteerOutcome, String> {
    super::waiting::conversation_steer(
        window,
        app,
        super::actor::ActorId::Specialist(profile),
        text,
        generation,
    )
    .await
}

#[tauri::command]
pub fn specialist_chat_decide(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    id: String,
    answer: ChatAnswer,
) -> Result<(), String> {
    specialist_route(&window)?;
    let Some(state) = app.state::<SpecialistChatState>().existing(&profile)? else {
        return Ok(());
    };
    decide_for(&app, &window, &state, &id, answer, &profile, None);
    Ok(())
}

#[tauri::command]
pub fn specialist_chat_reply(
    window: tauri::Webview,
    app: AppHandle,
    profile: String,
    id: String,
    text: String,
) -> Result<(), String> {
    conversation_reply(window, app, super::actor::ActorId::Specialist(profile), id, text)
}

#[tauri::command]
pub async fn specialist_chat_pick_files(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    generation: u32,
    title: String,
) -> Result<SpecialistFiles, String> {
    use tauri_plugin_dialog::DialogExt;
    specialist_route(&window)?;
    let state = specialist_runtime(&app, &profile).await?;
    state.check_generation(generation)?;
    let key = profile.clone();
    let preferences = super::store(move |s| s.agent_profile_state(&key)).await?;
    check_specialist_state(&preferences)?;
    if PICKING.swap(true, std::sync::atomic::Ordering::SeqCst) {
        return Err("A file chooser is already open.".into());
    }
    let picking = Picking;
    let title: String = title.chars().filter(|c| !c.is_control()).take(80).collect();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let _picking = picking;
        app.dialog()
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
    let preferences = super::store(move |s| s.agent_profile_state(&profile)).await?;
    check_specialist_state(&preferences)?;
    if picked.len() > MAX_ATTACHMENTS {
        return Err("Attach at most 16 files and 20 MB in total.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        state.check_generation(generation)?;
        let files = copy_dropped(&picked, crate::NEST);
        if let Err(error) = state.check_generation(generation) {
            for copy in files.copied {
                let _ = std::fs::remove_file(copy);
            }
            return Err(error);
        }
        Ok(SpecialistFiles { generation, files })
    })
    .await
    .map_err(|_| "Could not choose files. Your draft stays here.".to_owned())?
}
