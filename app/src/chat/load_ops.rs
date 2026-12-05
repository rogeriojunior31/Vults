//! Loading a saved conversation into a front (ARCH-4): the same steps for Zeca's chat and a
//! specialist's. What only one of them has is marked where it happens: Zeca's memory and the
//! reopening on another engine when his is gone; a specialist's pinned profile and routine.

use std::path::{Path, PathBuf};

use tauri::AppHandle;
use vults_chat::Chat;
use vults_store::conversations::ConversationId;

use super::actor::{ActorId, ChatState, Draft, Live};
use super::engine_ops::{
    conversation_spec, engine_label, engine_provider, hand_over, reopen_engine, restore_conversation,
};
use super::history_ops::{LineView, Opened, continued_handoff, opened, opened_specialist};
use super::routing::{Sync, specialist_sync, sync};
use super::specialist_defaults::{profile_access_key, snapshot_revision};
use super::specialist_ops::ScheduleOriginView;
use crate::paths;

/// Whether `profile` (none for Zeca's) may open a conversation pinned to `pinned`.
fn owns(actor: &ActorId, pinned: Option<&vults_store::profiles::Snapshot>) -> Result<(), String> {
    match (actor, pinned) {
        (ActorId::Zeca, None) => Ok(()),
        (ActorId::Zeca, Some(_)) => Err("Specialist conversations are not available in Zeca's chat.".into()),
        (ActorId::Specialist(_), None) => Err("That is not a specialist conversation.".into()),
        (ActorId::Specialist(p), Some(s)) if profile_access_key(s) == *p => Ok(()),
        (ActorId::Specialist(_), Some(_)) => Err("That conversation belongs to another profile.".into()),
    }
}

/// Conversation `id` of `actor`'s, restored into `state`'s `chat` and told to the actor's other
/// windows (`from` is the one that asked). `draft` replaces the composer's when given; a
/// specialist's is cleared otherwise, Zeca's kept.
pub(crate) async fn load(
    app: &AppHandle,
    actor: &ActorId,
    state: &ChatState,
    chat: &mut Chat,
    id: ConversationId,
    from: &str,
    draft: Option<Draft>,
) -> Result<Opened, String> {
    let (c, lines, routine) = super::store(move |s| {
        Ok((
            s.conversation(id)?,
            s.conversation_messages(id)?,
            s.conversation_schedule_origin(id.0)?,
        ))
    })
    .await?;
    let c = c.ok_or("That conversation is gone.")?;
    owns(actor, c.profile.as_ref())?;
    let provider = engine_provider(&c.engine).ok_or("That conversation's engine is unknown.")?;
    let dir = if c.folder.is_empty() {
        paths::chat_dir()
    } else {
        PathBuf::from(&c.folder)
    };
    if !c.folder.is_empty() && !Path::new(&c.folder).is_dir() {
        return Err(format!("That conversation's folder is gone: {}", c.folder));
    }
    let api = c
        .engine
        .strip_prefix("api:")
        .map(|p| {
            super::api_ops::provider(p)
                .map(|p| (p, c.model.clone().unwrap_or_else(|| p.default_model.to_string())))
        })
        .transpose()?;
    let model = c.model.clone().filter(|_| api.is_none());
    let spec = conversation_spec(app, &c, provider, dir, model, c.effort.as_deref());
    let (restored, snapshot) = restore_conversation(&c, spec, api)?;
    state.waiting.close_all();
    state.waiting.clear_session_accept_edits();
    if *actor == ActorId::Zeca
        && !chat.is_specialist()
        && let Some(left) = state.current().filter(|l| *l != c.id)
    {
        crate::memory::conversation_ended(app, left, chat.outside().is_some());
    }
    crate::voice::cancel(app);
    *chat = restored;
    chat.set_outside(c.outside.clone());
    // Zeca's engine gone from this computer (or the distro): he goes on with one that is there.
    let mut handed_from = None;
    let reopen = match actor {
        ActorId::Zeca => reopen_engine(app, provider, &c.folder).await,
        ActorId::Specialist(_) => None,
    };
    let (c, lines) = match reopen {
        Some(to) => {
            hand_over(app, chat, id, to).await?;
            handed_from = Some(engine_label(&c.engine));
            let (c, lines) =
                super::store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
            (c.ok_or("That conversation is gone.")?, lines)
        }
        None => (c, lines),
    };
    let owner = actor.clone();
    continued_handoff(chat, &lines, id, move |o| {
        owns(&owner, o.profile.as_ref()).is_ok()
    })
    .await?;
    let started = chat.started();
    let specialist = matches!(actor, ActorId::Specialist(_));
    let generation = state.mutate_slot(|slot| {
        slot.profile = snapshot;
        slot.set_current(Some(id));
        if specialist || draft.is_some() {
            slot.draft = draft.clone().unwrap_or_default();
        }
        slot.live = Live {
            started,
            ..Live::default()
        };
        slot.generation
    })?;
    let mut conversation =
        record(actor, c, lines, routine, started).ok_or("That conversation's engine is unknown.")?;
    conversation.generation = generation;
    conversation.handed_from = handed_from;
    let opened = Sync::Opened {
        from: from.into(),
        conversation: Box::new(conversation.clone()),
        draft,
    };
    match actor {
        ActorId::Zeca => sync(app, opened),
        ActorId::Specialist(profile) => specialist_sync(app, profile, opened),
    }
    Ok(conversation)
}

/// What the chat shows of a saved conversation of `actor`'s: a specialist's with its pinned
/// profile and the routine that started it.
fn record(
    actor: &ActorId,
    c: vults_store::conversations::Conversation,
    lines: Vec<vults_store::conversations::Message>,
    routine: Option<vults_store::routines::ScheduleOrigin>,
    started: bool,
) -> Option<Opened> {
    let pinned = c
        .profile
        .as_ref()
        .map(|p| (p.title.clone(), snapshot_revision(p)));
    let mut opened = match actor {
        ActorId::Zeca => opened(c, lines, started),
        ActorId::Specialist(_) => opened_specialist(c, lines, started),
    }?;
    if let Some((title, revision)) = pinned {
        opened.profile_title = Some(title);
        opened.profile_revision = Some(revision);
        opened.schedule_origin = routine.map(ScheduleOriginView::from);
    }
    Some(opened)
}

/// `state`'s conversation as `actor`'s chat shows it, its reply so far included while one
/// runs (the turn's own message may not be written yet); none when it shows none of `actor`'s.
pub(crate) async fn shown(state: &ChatState, actor: &ActorId) -> Result<Option<Opened>, String> {
    let (generation, id, live) = state.read_slot(|slot| {
        let l = &slot.live;
        let turn = (
            l.tools,
            l.sent.clone(),
            l.text.clone(),
            l.outside.clone(),
            l.activity.clone(),
        );
        (
            slot.generation,
            slot.current,
            (l.busy, l.started, turn, l.permissions.clone()),
        )
    })?;
    let Some(id) = id else {
        return Ok(None);
    };
    let (busy, started, (tools, sent, text, outside, activity), permissions) = live;
    let (c, lines, routine) = super::store(move |s| {
        Ok((
            s.conversation(id)?,
            s.conversation_messages(id)?,
            s.conversation_schedule_origin(id.0)?,
        ))
    })
    .await?;
    let Some(c) = c.filter(|c| owns(actor, c.profile.as_ref()).is_ok()) else {
        return Ok(None);
    };
    let Some(mut opened) = record(actor, c, lines, routine, started) else {
        return Ok(None);
    };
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
                provider: None,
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
    Ok(Some(opened))
}
