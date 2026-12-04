//! Conversation listing, opening, renaming, deleting, forking, continuing, search, and marks.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};
use vults_chat::{Chat, Provider};
use vults_store::conversations::{self, ConversationId};

use crate::paths;

use super::actor::{ChatHost, ChatState, Live};
use super::engine_ops::{
    conversation_spec, engine_label, engine_provider, hand_over, reopen_engine, restore_conversation,
};
use super::models_ops::engine_allowed;
use super::routing::{Sync, front, sync};
use super::specialist_defaults::profile_access_key;
use super::waiting::WaitingView;

/// A saved conversation in the list.
#[derive(serde::Serialize)]
pub struct ConversationView {
    pub(crate) id: i64,
    pub(crate) title: String,
    pub(crate) provider: Provider,
    /// Who it talks to: Claude, Codex, or the API provider it was pinned to.
    pub(crate) label: String,
    /// The folder's name, or none for the chat's own.
    pub(crate) folder: Option<String>,
    #[serde(rename = "updatedMs")]
    pub(crate) updated_ms: i64,
    /// The one the chat is in now.
    pub(crate) current: bool,
    /// Still replying behind the one shown (R7).
    pub(crate) running: bool,
    /// Replying behind with a card waiting for the user's answer.
    pub(crate) waiting: bool,
    /// Kept at the top of the list (T2).
    pub(crate) pinned: bool,
    /// Put away: shown only under Archived (T2).
    pub(crate) archived: bool,
    /// Its folder is a worktree Vults made for it: deleting it offers to remove that too.
    pub(crate) worktree: bool,
    /// That worktree's repository (its main checkout), which Recent groups it under.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) project: Option<String>,
}

/// One line of a saved conversation, as the chat shows it.
#[derive(serde::Serialize, Clone)]
pub struct LineView {
    pub(crate) who: String,
    pub(crate) text: String,
    pub(crate) files: Vec<String>,
    /// When it was said (Unix ms), for the time the chat shows beside it; none for a live line.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) ms: Option<i64>,
}

/// A saved conversation, opened: what the chat needs to go on with it.
#[derive(serde::Serialize, Clone)]
pub struct Opened {
    pub(crate) generation: u32,
    /// A turn runs: what Zeca said so far, and the cards it waits on.
    pub(crate) busy: bool,
    pub(crate) tools: bool,
    pub(crate) partial: String,
    pub(crate) activity: vults_chat::activity::Activity,
    pub(crate) waiting: Vec<WaitingView>,
    pub(crate) provider: Provider,
    pub(crate) label: String,
    pub(crate) folder: Option<String>,
    pub(crate) started: bool,
    pub(crate) model: Option<String>,
    pub(crate) effort: Option<String>,
    pub(crate) lines: Vec<LineView>,
    #[serde(rename = "profileTitle", skip_serializing_if = "Option::is_none")]
    pub(crate) profile_title: Option<String>,
    #[serde(rename = "profileRevision", skip_serializing_if = "Option::is_none")]
    pub(crate) profile_revision: Option<u32>,
    #[serde(rename = "profileSpecies", skip_serializing_if = "Option::is_none")]
    pub(crate) profile_species: Option<String>,
    #[serde(rename = "profileLook", skip_serializing_if = "Option::is_none")]
    pub(crate) profile_look: Option<String>,
    /// Reopened with another engine, its own no longer here: the one it had.
    #[serde(rename = "handedFrom", skip_serializing_if = "Option::is_none")]
    pub(crate) handed_from: Option<String>,
    /// A switch back to an engine's own session with nothing said since it left: the conversation
    /// is just where it was, so the chat says nothing about who goes on.
    #[serde(rename = "sameSession", skip_serializing_if = "std::ops::Not::not")]
    pub(crate) same_session: bool,
    /// When this conversation was started or continued by a scheduled task (S11).
    #[serde(rename = "scheduleOrigin", skip_serializing_if = "Option::is_none")]
    pub(crate) schedule_origin: Option<crate::chat::specialist_ops::ScheduleOriginView>,
}

/// The line that starts a conversation made by *Continue in a new conversation*: the one it
/// continues, by id, and its title then.
#[derive(serde::Serialize, serde::Deserialize, Debug, PartialEq, Eq)]
pub(crate) struct Continued {
    pub(crate) id: i64,
    pub(crate) title: String,
}

/// One conversation found by its words (T5).
#[derive(serde::Serialize)]
pub struct SearchHit {
    id: i64,
    excerpt: String,
}

/// A Chat project's marks in the conversation list (section 4, steps 1 and 3).
#[derive(serde::Serialize)]
pub struct ProjectMark {
    root: String,
    pinned: bool,
    archived: bool,
    /// The name the user gave it in the Project tab; none shows its folder's name.
    #[serde(skip_serializing_if = "Option::is_none")]
    title: Option<String>,
}

pub(crate) fn history_owner(
    store: &vults_store::Store,
    id: ConversationId,
    profile: Option<&str>,
) -> Result<(), vults_store::Error> {
    use vults_store::Error;
    let record = store
        .conversation(id)?
        .ok_or(Error::Invalid("That conversation is gone."))?;
    match (record.profile.as_ref(), profile) {
        (None, None) => Ok(()),
        (Some(snapshot), Some(key)) if profile_access_key(snapshot) == key => Ok(()),
        _ => Err(Error::Invalid("That conversation belongs to another profile.")),
    }
}

/// The conversation the chat is in now, as saved, for a window that opens on it (the Nest).
#[tauri::command]
pub async fn chat_current(host: tauri::State<'_, ChatHost>) -> Result<Option<Opened>, String> {
    current_view(host.front()).await
}

/// What a window shows for `state`'s conversation: its saved lines and, while it replies, the
/// reply so far, its activity and the cards it waits on.
pub(crate) async fn current_view(state: ChatState) -> Result<Option<Opened>, String> {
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
        return Ok(None);
    };
    let (busy, tools, started, sent, text, outside, activity, permissions) = live;
    let (c, lines) = super::store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
    let Some(mut opened) = c.and_then(|c| opened(c, lines, started)) else {
        return Ok(None);
    };
    if busy {
        // The turn's own message may not be written yet.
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
        for w in &mut opened.waiting {
            if let Some(detail) = permissions.get(&w.id) {
                w.detail = detail.clone();
            }
            w.detail.outside.clone_from(&outside);
        }
    }
    state.check_generation(generation)?;
    opened.generation = generation;
    Ok(Some(opened))
}

/// The saved conversations, the latest used first.
#[tauri::command]
pub async fn chat_conversations(
    app: AppHandle,
    host: tauri::State<'_, ChatHost>,
) -> Result<Vec<ConversationView>, String> {
    let state = host.front();
    let current = state.current();
    let running = host.running();
    let waiting = host.waiting();
    let made = crate::worktree::worktrees(&app);
    // Every one kept (at most KEEP, plus the pinned): Archived and search need the older ones too.
    let list = super::store(|s| s.conversations(u32::MAX)).await?;
    // A worktree Vults made groups under its repository's main checkout in Recent's By project.
    let trees: Vec<String> = list
        .iter()
        .filter(|c| c.profile.is_none() && made.contains(&crate::worktree::key(Path::new(&c.folder))))
        .map(|c| c.folder.clone())
        .collect();
    let (theirs, ours): (Vec<String>, Vec<String>) = trees
        .into_iter()
        .partition(|f| crate::machines::workspace::in_a_distro(&app, None, f));
    let mut roots: HashMap<String, String> = tauri::async_runtime::spawn_blocking(move || {
        ours.into_iter()
            .map(|f| {
                let root = vults_workspace::project_root(Path::new(&f));
                (f, root.to_string_lossy().into_owned())
            })
            .collect()
    })
    .await
    .unwrap_or_default();
    for folder in theirs {
        if let Some(root) = crate::machines::workspace::project_key(&app, &folder).await {
            roots.insert(folder, root);
        }
    }
    Ok(list
        .into_iter()
        .filter_map(|c| {
            if c.profile.is_some() {
                return None;
            }
            Some(ConversationView {
                project: roots.get(&c.folder).filter(|r| **r != c.folder).cloned(),
                provider: engine_provider(&c.engine)?,
                label: engine_label(&c.engine),
                current: current == Some(c.id),
                running: running.contains(&c.id),
                waiting: waiting.contains(&c.id),
                id: c.id.0,
                title: c.title,
                worktree: made.contains(&crate::worktree::key(Path::new(&c.folder))),
                folder: (!c.folder.is_empty()).then_some(c.folder),
                updated_ms: c.updated_ms,
                pinned: c.pinned,
                archived: c.archived,
            })
        })
        .collect())
}

/// Goes on with a saved conversation: the chat becomes that one, as it was.
#[tauri::command]
pub async fn chat_open(
    app: AppHandle,
    window: tauri::Webview,
    id: i64,
    generation: u32,
) -> Result<Opened, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    let id = ConversationId(id);
    let host = app.state::<ChatHost>();
    // Still replying behind the front: it comes back as it is, its reply going on (R7).
    host.front().check_generation(generation)?;
    if let Some(back) = host.bring(id) {
        crate::runtime::recheck(&app);
        return current_view(back)
            .await?
            .ok_or_else(|| "That conversation is gone.".to_string());
    }
    let state = host.ready(generation)?;
    let mut chat = state.navigation(state.generation())?;
    let (c, lines) = super::store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
    let c = c.ok_or("That conversation is gone.")?;
    if c.profile.is_some() {
        return Err("Specialist conversations are not available in Zeca's chat.".into());
    }
    let provider = engine_provider(&c.engine).ok_or("That conversation's engine is unknown.")?;
    let dir = if c.folder.is_empty() {
        paths::chat_dir()
    } else {
        PathBuf::from(&c.folder)
    };
    if !c.folder.is_empty() && !dir.is_dir() {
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
    let spec = conversation_spec(
        &app,
        &c,
        provider,
        dir,
        c.model.clone().filter(|_| api.is_none()),
        c.effort.as_deref(),
    );
    let restored = restore_conversation(&c, spec, api)?;
    state.waiting.close_all();
    state.waiting.clear_session_accept_edits();
    if !chat.is_specialist()
        && let Some(left) = state.current().filter(|l| *l != c.id)
    {
        crate::memory::conversation_ended(&app, left, chat.outside().is_some());
    }
    crate::voice::cancel(&app);
    *chat = restored.0;
    chat.set_outside(c.outside.clone());
    let mut handed_from = None;
    let (c, lines) = match reopen_engine(&app, provider, &c.folder).await {
        Some(to) => {
            let id = c.id;
            hand_over(&app, &mut chat, id, to).await?;
            handed_from = Some(engine_label(&c.engine));
            let (c, lines) =
                super::store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
            (c.ok_or("That conversation is gone.")?, lines)
        }
        None => (c, lines),
    };
    if !chat.started()
        && let Some(source) = continued_from(&lines)
    {
        let source = ConversationId(source.id);
        let (old, said) =
            super::store(move |s| Ok((s.conversation(source)?, s.conversation_messages(source)?))).await?;
        if let Some(old) = old.filter(|o| o.profile.is_none() && o.id != c.id) {
            let said: Vec<(String, String)> = said.into_iter().map(|l| (l.who, l.text)).collect();
            let budget = vults_chat::handoff_budget(chat.provider(), chat.spec().model.as_deref());
            chat.set_handoff(vults_chat::handoff(&engine_label(&old.engine), &said, budget));
        }
    }
    let started = chat.started();
    let new_gen = state.mutate_slot(|slot| {
        slot.profile = restored.1;
        slot.set_current(Some(c.id));
        slot.live = Live {
            started,
            ..Live::default()
        };
        slot.generation
    })?;
    let mut conversation = opened(c, lines, started).ok_or("That conversation's engine is unknown.")?;
    conversation.generation = new_gen;
    conversation.handed_from = handed_from;
    let from = window.label().to_string();
    sync(
        &app,
        Sync::Opened {
            from,
            conversation: Box::new(conversation.clone()),
            draft: None,
        },
    );
    Ok(conversation)
}

/// A saved conversation as the chat shows it.
pub(crate) fn opened(
    c: conversations::Conversation,
    lines: Vec<conversations::Message>,
    started: bool,
) -> Option<Opened> {
    if c.profile.is_some() {
        return None;
    }
    opened_record(c, lines, started)
}

pub(crate) fn opened_specialist(
    c: conversations::Conversation,
    lines: Vec<conversations::Message>,
    started: bool,
) -> Option<Opened> {
    let profile = c.profile.as_ref()?;
    let species = profile.species.clone();
    let look = profile.look.clone();
    let mut opened = opened_record(c, lines, started)?;
    opened.profile_species = Some(species);
    opened.profile_look = Some(look);
    Some(opened)
}

fn opened_record(
    c: conversations::Conversation,
    lines: Vec<conversations::Message>,
    started: bool,
) -> Option<Opened> {
    Some(Opened {
        generation: 0,
        busy: false,
        tools: false,
        partial: String::new(),
        activity: Default::default(),
        waiting: Vec::new(),
        provider: engine_provider(&c.engine)?,
        label: engine_label(&c.engine),
        folder: (!c.folder.is_empty()).then_some(c.folder),
        started,
        model: c.model,
        effort: c.effort,
        lines: lines
            .into_iter()
            .map(|l| LineView {
                who: l.who,
                text: l.text,
                files: l.files,
                ms: Some(l.ms),
            })
            .collect(),
        profile_title: None,
        profile_revision: None,
        profile_species: None,
        profile_look: None,
        handed_from: None,
        same_session: false,
        schedule_origin: None,
    })
}

#[tauri::command]
pub async fn chat_rename(window: tauri::Webview, id: i64, title: String) -> Result<(), String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    super::store(move |s| {
        history_owner(s, ConversationId(id), None)?;
        s.conversation_rename(ConversationId(id), &title)
    })
    .await
}

/// The lines of a conversation up to its `keep`-th message (yours or Zeca's), with the notes
/// between them; none when it has fewer.
pub(crate) fn fork_lines(
    lines: &[conversations::Message],
    keep: usize,
) -> Option<Vec<conversations::Message>> {
    let mut said = 0;
    for (i, l) in lines.iter().enumerate() {
        if matches!(l.who.as_str(), "you" | "zeca") {
            said += 1;
            if said == keep {
                return Some(lines[..=i].to_vec());
            }
        }
    }
    None
}

/// *Fork from this reply* (T4): a new conversation with the same engine, folder, model and
/// memory, holding what was said up to that reply; its first turn starts from it ([`handoff`]).
/// The original stays as it was.
#[tauri::command]
pub async fn chat_fork(
    app: AppHandle,
    window: tauri::Webview,
    keep: usize,
    generation: u32,
) -> Result<Opened, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    let state = front(&app);
    if state.navigation(generation)?.is_specialist() {
        return Err("A specialist's conversation cannot be forked.".into());
    }
    let source = state.current().ok_or("Start the conversation first.")?;
    let (c, lines) =
        super::store(move |s| Ok((s.conversation(source)?, s.conversation_messages(source)?))).await?;
    let c = c.ok_or("That conversation is gone.")?;
    if c.profile.is_some() {
        return Err("A specialist's conversation cannot be forked.".into());
    }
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
    let opened = chat_open(app.clone(), window, fork.0, generation).await?;
    state
        .chat
        .try_lock()
        .map_err(|_| "Chat is busy.")?
        .set_handoff(handoff);
    Ok(opened)
}

/// A new conversation going on from `c` (*Fork from this reply*, *Continue in a new conversation*):
/// its engine, folder, model, settings and memory, titled with a mark. Its outside-content taint
/// (Z8) goes along: what it carries over may hold that content, so memory and the journal keep
/// leaving it out.
pub(crate) fn successor(
    s: &mut vults_store::Store,
    c: &conversations::Conversation,
    now: i64,
) -> Result<ConversationId, vults_store::Error> {
    let new = conversations::New {
        engine: c.engine.clone(),
        folder: c.folder.clone(),
        // A mark, not a word: the title reads the same in every language.
        title: format!("\u{21b3} {}", c.title),
        model: c.model.clone(),
        effort: c.effort.clone(),
        settings: c.settings.clone(),
        frozen: c.frozen.clone(),
        profile: None,
    };
    let next = s.conversation_new(&new, now)?;
    if let Some(outside) = c.outside.as_deref() {
        s.conversation_save(next, None, None, Some(outside), now)?;
    }
    Ok(next)
}

pub(crate) fn continued_from(lines: &[conversations::Message]) -> Option<Continued> {
    lines
        .first()
        .filter(|l| l.who == "continued")
        .and_then(|l| serde_json::from_str(&l.text).ok())
}

/// *Continue in a new conversation* (section 4, step 5): a new one in the same folder, with the
/// same engine, model and memory, whose first turn carries what was said in this one
/// ([`vults_chat::handoff`], its budget from the model); its first line links back. Nothing is
/// sent until the user sends. The original stays as it was.
#[tauri::command]
pub async fn chat_continue(
    app: AppHandle,
    window: tauri::Webview,
    generation: u32,
) -> Result<Opened, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    let state = front(&app);
    if state.navigation(generation)?.is_specialist() {
        return Err("A specialist's conversation cannot be continued in a new one.".into());
    }
    let source = state.current().ok_or("Start the conversation first.")?;
    let c = super::store(move |s| s.conversation(source))
        .await?
        .ok_or("That conversation is gone.")?;
    if c.profile.is_some() {
        return Err("A specialist's conversation cannot be continued in a new one.".into());
    }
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
    chat_open(app, window, next.0, generation).await
}

/// *Search every conversation* (T5): what was said in Zeca's saved conversations, read locally.
#[tauri::command]
pub async fn chat_search(window: tauri::Webview, query: String) -> Result<Vec<SearchHit>, String> {
    if window.label() != crate::NEST {
        return Err("Conversations are searched from the Nest.".into());
    }
    let hits = super::store(move |s| s.conversation_search(&query, 50)).await?;
    Ok(hits
        .into_iter()
        .map(|h| SearchHit {
            id: h.id.0,
            excerpt: h.excerpt,
        })
        .collect())
}

/// Pins or unpins a saved conversation, archives it or brings it back (T2).
#[tauri::command]
pub async fn chat_mark(
    window: tauri::Webview,
    id: i64,
    pinned: Option<bool>,
    archived: Option<bool>,
) -> Result<(), String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    super::store(move |s| {
        history_owner(s, ConversationId(id), None)?;
        s.conversation_mark(ConversationId(id), pinned, archived)
    })
    .await
}

/// The projects the user pinned, archived or named, for *By project* in the conversation list.
#[tauri::command]
pub async fn chat_projects(window: tauri::Webview) -> Result<Vec<ProjectMark>, String> {
    if window.label() != crate::NEST {
        return Err("Projects are listed in the Nest.".into());
    }
    super::store(|s| s.projects()).await.map(|list| {
        list.into_iter()
            .map(|p| ProjectMark {
                root: p.root,
                pinned: p.pinned,
                archived: p.archived,
                title: p.title,
            })
            .collect()
    })
}

/// Pins or unpins a project, archives it or brings it back. `root` is the key the list groups
/// by: the repository's main checkout, or the folder itself. Its conversations are not touched.
#[tauri::command]
pub async fn chat_project_mark(
    window: tauri::Webview,
    root: String,
    pinned: Option<bool>,
    archived: Option<bool>,
) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("Projects are marked in the Nest.".into());
    }
    let root = root.trim_end_matches(['/', '\\']).to_string();
    if root.is_empty() || root.len() > 4096 || !std::path::Path::new(&root).is_absolute() {
        return Err("That is not a project's folder.".into());
    }
    let now_ms = i64::try_from(
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_millis()),
    )
    .unwrap_or(i64::MAX);
    super::store(move |s| s.project_mark(&root, pinned, archived, now_ms)).await
}

/// Deletes a saved conversation; clears the runtime only after the database succeeds.
#[tauri::command]
pub async fn chat_delete(
    window: tauri::Webview,
    host: tauri::State<'_, ChatHost>,
    id: i64,
) -> Result<bool, String> {
    let state = host.front();
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    let id = ConversationId(id);
    let mut chat = state.chat.try_lock().map_err(|_| "Chat is busy.")?;
    let was_current = state.current() == Some(id);
    let folder = super::store(move |s| {
        history_owner(s, id, None)?;
        let folder = s.conversation(id)?.map(|c| c.folder);
        s.conversation_delete(id)?;
        Ok(folder)
    })
    .await?;
    crate::mcp::forget_config(id.0);
    if let Some(folder) = folder.filter(|f| !f.is_empty()) {
        crate::machines::chat::forget(window.app_handle(), &folder, id.0).await;
        super::checkpoint_ops::delete_conversation_checkpoints(window.app_handle(), id, &folder).await;
    }
    if was_current {
        state.waiting.close_all();
        state.waiting.clear_session_accept_edits();
        crate::voice::cancel(window.app_handle());
        let provider = chat.provider();
        *chat = Chat::new(provider, paths::chat_dir());
        let generation = state.mutate_slot(|slot| {
            slot.set_current(None);
            slot.profile = None;
            slot.live = Live::default();
            slot.generation
        })?;
        sync(
            window.app_handle(),
            Sync::Reset {
                from: window.label().into(),
                provider,
                generation,
                draft: None,
            },
        );
    }
    Ok(was_current)
}
