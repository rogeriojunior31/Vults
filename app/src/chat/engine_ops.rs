//! Engine switching, conversation reset/restore, handoff, and idle settling/resume.

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};
use vults_chat::providers::{self, Provider as ApiProvider};
use vults_chat::{Chat, Provider};
use vults_store::conversations::{self, ConversationId};
use vults_store::profiles::Snapshot;

use crate::paths;

use super::actor::{ChatHost, ChatState, Live, Reset};
use super::history_ops::{Opened, opened};
use super::models_ops::{
    distro_engines, engine_allowed, files_engines, folder_key, folder_machine, new_engine,
};
use super::routing::{Origin, Sync, front, replying, sync};
use super::specialist_defaults::{profile_access_key, specialist_brief, turn_profile};
use super::turn::send;

/// A new conversation, optionally with the other provider. The one before stays saved.
#[tauri::command]
pub async fn chat_reset(
    window: tauri::Webview,
    host: tauri::State<'_, ChatHost>,
    provider: Option<Provider>,
    generation: u32,
) -> Result<Reset, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    // A conversation still replying goes on behind the new one (R7).
    let state = host.ready(generation)?;
    let mut chat = state.navigation(state.generation())?;
    state.waiting.close_all();
    state.waiting.clear_session_accept_edits();
    crate::voice::cancel(window.app_handle());
    // *New conversation* starts with the engine chosen in Settings, if any, else the one before.
    let provider = provider
        .or_else(|| {
            (!chat.is_specialist())
                .then(|| new_engine(window.app_handle()))
                .flatten()
        })
        .unwrap_or(chat.provider());
    let outside_before = chat.outside().is_some();
    let companion = !chat.is_specialist();
    *chat = Chat::new(provider, paths::chat_dir());
    // The one left may hold something worth remembering (M6).
    if companion && let Some(left) = state.current() {
        crate::memory::conversation_ended(window.app_handle(), left, outside_before);
    }
    let next_generation = state.mutate_slot(|slot| {
        slot.set_current(None);
        slot.profile = None;
        slot.live = Live::default();
        slot.generation
    })?;
    let from = window.label().to_string();
    sync(
        window.app_handle(),
        Sync::Reset {
            from,
            provider,
            generation: next_generation,
            draft: None,
        },
    );
    Ok(Reset {
        provider,
        generation: next_generation,
    })
}

/// Another engine takes the conversation over midway: its lines stay, and the new engine's first
/// turn starts with what was said so far ([`vults_chat::handoff`]). Zeca stays the one talking.
#[tauri::command]
pub async fn chat_switch_engine(
    app: AppHandle,
    window: tauri::Webview,
    provider: Provider,
    generation: u32,
) -> Result<Opened, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    engine_allowed(&app, provider)?;
    let state = front(&app);
    let mut chat = state.navigation(generation)?;
    if chat.is_specialist() {
        return Err("A specialist keeps its executor.".into());
    }
    let id = state.current().ok_or("Start the conversation first.")?;
    state.waiting.close_all();
    state.waiting.clear_session_accept_edits();
    crate::voice::cancel(&app);
    let same_session = hand_over(&app, &mut chat, id, provider).await?;
    let (c, lines) = super::store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
    let c = c.ok_or("That conversation is gone.")?;
    state.live(|l| {
        *l = Live {
            started: true,
            ..Live::default()
        }
    });
    let mut conversation = opened(c, lines, true).ok_or("That conversation's engine is unknown.")?;
    conversation.generation = state.generation();
    conversation.same_session = same_session;
    sync(
        &app,
        Sync::Opened {
            from: window.label().to_string(),
            conversation: Box::new(conversation.clone()),
            draft: None,
        },
    );
    Ok(conversation)
}

/// Lines an engine never saw carry no news: no words of the user's or Zeca's, no tool calls (a
/// note, an empty line). Coming back to its own session then, nothing is announced.
pub(crate) fn nothing_since(lines: &[(String, String)]) -> bool {
    lines
        .iter()
        .all(|(who, text)| !matches!(who.as_str(), "you" | "zeca" | "activity") || text.trim().is_empty())
}

/// What a fresh session starts with when the CLI lost the one it resumes: the record's lines,
/// only when the record is the running conversation's own kind (a specialist's carries the very
/// profile it runs, Zeca's none), so a specialist never hears Zeca's words or another's.
pub(crate) fn fallback_said(
    profile: Option<&Snapshot>,
    record: Option<&conversations::Conversation>,
    lines: &[conversations::Message],
    text: &str,
) -> Option<Vec<(String, String)>> {
    if record?.profile.as_ref() != profile {
        return None;
    }
    let mut said: Vec<(String, String)> = lines.iter().map(|l| (l.who.clone(), l.text.clone())).collect();
    // This turn's own message may be saved already: it goes as the turn, not twice.
    if said
        .last()
        .is_some_and(|(who, said)| who == "you" && said == text)
    {
        said.pop();
    }
    Some(said)
}

/// True when the engine came back to its own session with nothing said since it left.
pub(crate) async fn hand_over(
    app: &AppHandle,
    chat: &mut Chat,
    id: ConversationId,
    provider: Provider,
) -> Result<bool, String> {
    let leaving = engine_name(chat);
    let from = engine_label(&leaving);
    let folder = chat.folder().to_path_buf();
    let outside = chat.outside();
    let (c, lines) = super::store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
    let c = c.ok_or("That conversation is gone.")?;
    let said: Vec<(String, String)> = lines.iter().map(|l| (l.who.clone(), l.text.clone())).collect();
    let mut next = Chat::new(provider, paths::chat_dir());
    if folder != paths::chat_dir() {
        next.set_folder(folder.clone());
    }
    let target = engine_name(&next);
    let kept = conversations::EngineSession {
        session: chat.session(),
        history: chat.history(),
        covered: said.len(),
    };
    let api = provider == Provider::ClaudeApi;
    let back = super::store(move |s| {
        s.engine_session_keep(id, &leaving, &kept)?;
        if api {
            Ok(None)
        } else {
            s.engine_session_take(id, &target)
        }
    })
    .await?
    .filter(|b| b.session.as_deref().is_some_and(valid_session) && b.covered <= said.len());
    let budget = vults_chat::handoff_budget(provider, None);
    let resumed = back.as_ref().and_then(|b| b.session.clone());
    let same_session = back.as_ref().is_some_and(|b| nothing_since(&said[b.covered..]));
    if let Some(b) = &back {
        // Resumed as a reopening would: the same system prompt, settings and Zeca's tools.
        let spec = conversation_spec(app, &c, provider, folder, None, None);
        next = Chat::resume(provider, spec, b.session.clone(), b.history.as_deref(), None);
        next.set_handoff(vults_chat::handoff_since(&from, &said[b.covered..], budget));
    } else {
        next.set_handoff(vults_chat::handoff(&from, &said, budget));
    }
    next.set_outside(outside.clone());
    *chat = next;
    let engine = engine_name(chat);
    super::store(move |s| {
        s.conversation_switch_engine(id, &engine, None, None)?;
        if let Some(session) = resumed.as_deref() {
            s.conversation_save(
                id,
                Some(session),
                None,
                outside.as_deref(),
                crate::traces::now_ms(),
            )?;
        }
        Ok(())
    })
    .await?;
    Ok(same_session)
}

/// The system prompt a saved conversation resumes with: the one it began with (M2); with the memory
/// off now, the same without his facts (off means none of it reaches a model) but still with the
/// project's instructions, which are the user's own words, not memory. None for a specialist.
pub(crate) fn resumed_prompt(
    frozen: Option<&str>,
    specialist: bool,
    memory: bool,
    dir: &Path,
    instructions: impl FnOnce() -> Option<String>,
) -> Option<String> {
    if specialist {
        return None;
    }
    let frozen = frozen?;
    if memory {
        return Some(frozen.to_owned());
    }
    Some(crate::context::with_instructions(
        crate::context::frozen(None, dir),
        instructions().as_deref(),
    ))
}

/// What a saved conversation of Zeca's resumes with: its folder, settings, model and effort, the
/// system prompt it began with, and his MCP server for Claude Code.
pub(crate) fn conversation_spec(
    app: &AppHandle,
    c: &conversations::Conversation,
    provider: Provider,
    dir: PathBuf,
    model: Option<String>,
    effort: Option<&str>,
) -> vults_agents::driver::Spec {
    vults_agents::driver::Spec {
        model: model.filter(|m| vults_chat::valid_model(m)),
        effort: effort.and_then(vults_chat::Effort::parse),
        settings: settings_of(&c.settings),
        system_append: resumed_prompt(
            c.frozen.as_deref(),
            c.profile.is_some(),
            crate::settings::memory(app),
            &dir,
            || crate::settings::project_instructions_blocking(app, &dir.to_string_lossy()),
        ),
        mcp_config: (c.profile.is_none() && provider != Provider::ClaudeApi)
            .then(|| crate::mcp::config_file(Some(c.id.0)))
            .flatten(),
        ..vults_agents::driver::Spec::in_dir(dir)
    }
}

/// The engine a reopened conversation goes on with when its own is no longer allowed (a Labs
/// engine turned off) or installed: the one chosen for new conversations, else Claude or Codex,
/// whichever is here. None while its own still runs, or when none other does.
pub(crate) async fn reopen_engine(app: &AppHandle, provider: Provider, folder: &str) -> Option<Provider> {
    let engines = match folder_machine(app, Some(folder)).await {
        Ok(Some((machine, _))) => distro_engines(app, &machine, None).await.ok()?,
        Ok(None) => files_engines().await,
        Err(_) => return None,
    };
    let ready = |p: Provider| {
        engine_allowed(app, p).is_ok()
            && match p {
                Provider::Claude => engines.claude != "missing",
                Provider::Codex => engines.codex != "missing",
                Provider::Acp(_) => engines.acp.iter().any(|e| e.id == p.name()),
                Provider::ClaudeApi => true,
            }
    };
    reopen_choice(provider, new_engine(app), ready)
}

pub(crate) fn reopen_choice(
    own: Provider,
    chosen: Option<Provider>,
    ready: impl Fn(Provider) -> bool,
) -> Option<Provider> {
    if ready(own) {
        return None;
    }
    chosen
        .into_iter()
        .chain([Provider::Claude, Provider::Codex])
        .find(|p| *p != own && ready(*p))
}

/// `claude`, `codex`, or `api:<provider>`: what a saved conversation runs on.
pub(crate) fn engine_name(chat: &Chat) -> String {
    match chat.provider() {
        Provider::Claude => "claude".into(),
        Provider::Codex => "codex".into(),
        Provider::ClaudeApi => format!("api:{}", chat.api().0.id),
        acp @ Provider::Acp(_) => acp.name(),
    }
}

/// The name the chat shows for a saved conversation's engine.
pub(crate) fn engine_label(engine: &str) -> String {
    match engine {
        "claude" => "Claude".into(),
        "codex" => "Codex".into(),
        e if e.starts_with("acp:") => Provider::parse(e)
            .and_then(|p| match p {
                Provider::Acp(key) => vults_chat::acp_title(key),
                _ => None,
            })
            .map_or_else(|| e.to_string(), str::to_string),
        e => e
            .strip_prefix("api:")
            .and_then(providers::find)
            .map_or_else(|| e.to_string(), |p| p.label.to_string()),
    }
}

pub(crate) fn engine_provider(engine: &str) -> Option<Provider> {
    match engine {
        "claude" => Some(Provider::Claude),
        "codex" => Some(Provider::Codex),
        e if e.starts_with("api:") => Some(Provider::ClaudeApi),
        e => Provider::parse(e),
    }
}

pub(crate) fn settings_name(s: vults_chat::Settings) -> &'static str {
    match s {
        vults_chat::Settings::Isolated => "isolated",
        vults_chat::Settings::User => "user",
        vults_chat::Settings::Project => "project",
    }
}

pub(crate) fn settings_of(name: &str) -> vults_chat::Settings {
    match name {
        "user" => vults_chat::Settings::User,
        "project" => vults_chat::Settings::Project,
        _ => vults_chat::Settings::Isolated,
    }
}

/// The record a conversation starts with, from its first message (or its files' names).
pub(crate) fn new_conversation(
    chat: &Chat,
    text: &str,
    files: &[String],
    profile: Option<Snapshot>,
) -> conversations::New {
    let (model, effort) = chat.pick();
    let model = match chat.provider() {
        Provider::ClaudeApi => Some(chat.api().1.to_string()),
        _ => model.map(str::to_string),
    };
    conversations::New {
        engine: engine_name(chat),
        folder: folder_key(Some(chat.folder())),
        title: if text.trim().is_empty() {
            files.join(", ")
        } else {
            text.to_string()
        },
        model,
        effort: effort.map(|e| e.name().to_string()),
        settings: settings_name(chat.settings()).into(),
        frozen: chat.frozen().map(str::to_string),
        profile,
    }
}

/// Restore the retained executor and source without importing companion context.
pub(crate) fn restore_conversation(
    c: &conversations::Conversation,
    mut spec: vults_agents::driver::Spec,
    api: Option<(&'static ApiProvider, String)>,
) -> Result<(Chat, Option<Snapshot>), String> {
    let provider = engine_provider(&c.engine).ok_or("That conversation's engine is unknown.")?;
    if let Some(profile) = &c.profile {
        spec.state_dir = Some(
            paths::data_dir()
                .join("specialists")
                .join(profile_access_key(profile))
                .join("codex"),
        );
        if !spec.dir.is_absolute()
            || c.frozen.is_some()
            || (provider != Provider::ClaudeApi && (c.history.is_some() || api.is_some()))
            || (provider == Provider::ClaudeApi
                && (api.is_none() || c.session.is_some() || c.effort.is_some() || !c.folder.is_empty()))
            || c.settings != "isolated"
            || c.session.as_ref().is_some_and(|id| !valid_session(id))
            || c.model
                .as_ref()
                .is_some_and(|model| !vults_chat::valid_model(model))
            || c.effort
                .as_deref()
                .is_some_and(|effort| vults_chat::Effort::parse(effort).is_none())
        {
            return Err("This profile conversation cannot be resumed by the isolated runtime.".into());
        }
        spec.model = if provider == Provider::ClaudeApi {
            None
        } else {
            c.model.clone()
        };
        spec.effort = c.effort.as_deref().and_then(vults_chat::Effort::parse);
        let mut chat = Chat::specialist_for(
            provider,
            spec,
            c.session.clone(),
            c.history.as_deref(),
            api,
            specialist_brief(profile),
        )?;
        chat.set_outside(c.outside.clone());
        turn_profile(&chat, Some(c), Some(profile))?;
        Ok((chat, Some(profile.clone())))
    } else {
        spec.role = vults_chat::Role::Chat;
        Ok((
            Chat::resume(
                provider,
                spec,
                c.session.clone().filter(|s| valid_session(s)),
                c.history.as_deref(),
                api,
            ),
            None,
        ))
    }
}

/// A CLI's session or thread id: letters, digits, `-` and `_`, never first a `-`.
pub(crate) fn valid_session(id: &str) -> bool {
    (1..=100).contains(&id.len())
        && !id.starts_with('-')
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// The agent a chat engine's plan windows are kept under, for a limit's reset (T7).
pub(crate) fn agent_kind(provider: Provider) -> Option<vults_core::AgentKind> {
    match provider {
        Provider::Claude => Some(vults_core::AgentKind::Claude),
        Provider::Codex => Some(vults_core::AgentKind::Codex),
        Provider::ClaudeApi | Provider::Acp(_) => None,
    }
}

/// T7: sends `text` into Zeca's conversation `id`, in its own session, when its limit reset.
pub(crate) async fn resume_turn(app: &AppHandle, id: ConversationId, text: &str) -> Result<(), String> {
    let host = app.state::<ChatHost>();
    let record = super::store(move |s| s.conversation(id))
        .await?
        .ok_or("That conversation is gone.")?;
    if record.profile.is_some() {
        return Err("Specialist conversations are not resumed.".into());
    }
    let folder = Some(record.folder.clone()).filter(|f| !f.is_empty());
    let state = match host.all().into_iter().find(|s| s.current() == Some(id)) {
        Some(s) if replying(&s) => return Err("That conversation is replying already.".into()),
        Some(s) => s,
        None => {
            let state = behind_state(app, &record).await?;
            host.behind
                .lock()
                .map_err(|_| "Chat is busy.")?
                .push(state.clone());
            state
        }
    };
    let generation = state.generation();
    let sent = send(
        app.clone(),
        state.clone(),
        Origin::Resume(generation),
        text.to_string(),
        Vec::new(),
        folder,
        None,
        false,
    )
    .await;
    if sent.is_err() && !host.is_front(&state) && !replying(&state) {
        host.settle(&state);
    }
    sent
}

/// A saved conversation of Zeca's, ready to go on, apart from the windows'.
async fn behind_state(app: &AppHandle, c: &conversations::Conversation) -> Result<ChatState, String> {
    let provider = engine_provider(&c.engine).ok_or("That conversation's engine is unknown.")?;
    if reopen_engine(app, provider, &c.folder).await.is_some() {
        return Err("That conversation's engine is not available here.".into());
    }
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
        app,
        c,
        provider,
        dir,
        c.model.clone().filter(|_| api.is_none()),
        c.effort.as_deref(),
    );
    let (mut chat, _) = restore_conversation(c, spec, api)?;
    chat.set_outside(c.outside.clone());
    let started = chat.started();
    let state = ChatState::new();
    *state.chat.try_lock().map_err(|_| "Chat is busy.")? = chat;
    state.mutate_slot(|slot| {
        slot.set_current(Some(c.id));
        slot.live = Live {
            started,
            ..Live::default()
        };
    })?;
    Ok(state)
}

/// Zeca's conversations with a live state and no turn running, with when each was last used.
pub(crate) async fn idle_conversations(app: &AppHandle) -> Vec<(ConversationId, i64)> {
    let ids: Vec<ConversationId> = app
        .state::<ChatHost>()
        .all()
        .iter()
        .filter(|s| !replying(s))
        .filter_map(ChatState::current)
        .collect();
    let mut out = Vec::new();
    for id in ids {
        if let Ok(Some(c)) = super::store(move |s| s.conversation(id)).await {
            out.push((id, c.updated_ms));
        }
    }
    out
}

/// Settles conversation `id`: its engine's process is released, its session kept.
pub(crate) async fn settle_idle(app: &AppHandle, id: ConversationId) -> bool {
    let Some(state) = app
        .state::<ChatHost>()
        .all()
        .into_iter()
        .find(|s| s.current() == Some(id) && !replying(s))
    else {
        return false;
    };
    let Ok(mut chat) = state.chat.try_lock() else {
        return false;
    };
    chat.settle()
}
