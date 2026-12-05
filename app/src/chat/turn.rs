//! Turn execution, stop/steer commands, and shutdown cleanup.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::{mpsc, oneshot};
use vults_chat::{Approver, Chat, Delta, Provider, Turn};

use crate::delegate::Delegated;
use crate::paths;
use crate::settings;

use super::actor::{ChatHost, ChatState, Live, SpecialistChatState, Steer, TurnStop};
use super::api_ops::api_choice;
use super::drop_ops::inbox_files;
use super::engine_ops::{agent_kind, engine_label, engine_name, fallback_said, new_conversation};
use super::models_ops::{chat_engines, effort_fits, filled, folder_key, known_models, pick_for};
use super::routing::{
    Origin, SHARED_CHECKOUT, Sync, busy_folders, cli_settings, every_state, front, replying, route_delta,
    route_sync, specialist_sync, sync, wire_end, wire_run,
};
use super::specialist_defaults::{
    best_defaults, check_specialist_state, new_specialist, profile_access_key, specialist_brief,
    specialist_project, turn_profile, zeca_switch_blocks_turn,
};
use super::turn_stream::{
    EndedState, McpToolsConfig, SaidState, WireRunState, build_context, configure_mcp_and_tools,
    spawn_delta_forwarder,
};
use super::waiting::{Scope, unattended_access};

/// Streams the reply to the island as `chat` events: text, permissions to ask, then done or
/// error. `folder` (the focused session's project) is where a new conversation works.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn chat_send(
    app: AppHandle,
    window: tauri::Webview,
    text: String,
    files: Vec<String>,
    folder: Option<String>,
    mentions: Option<Vec<crate::mentions::Mention>>,
    plan_mode: Option<bool>,
    generation: u32,
) -> Result<(), String> {
    send(
        app,
        front(window.app_handle()),
        Origin::Window(window.label().into(), generation),
        text,
        files,
        folder,
        mentions,
        plan_mode.unwrap_or(false),
    )
    .await
}

#[allow(clippy::too_many_arguments)]
pub(crate) async fn send(
    app: AppHandle,
    state: ChatState,
    origin: Origin,
    text: String,
    files: Vec<String>,
    folder: Option<String>,
    mentions: Option<Vec<crate::mentions::Mention>>,
    plan_mode: bool,
) -> Result<(), String> {
    origin.check(&app)?;
    let reserved = origin.reserve(&state)?;
    #[cfg(any(target_os = "linux", windows))]
    let voice_source = if let Some(chat) = &reserved {
        let draft = state
            .read_slot(|slot| slot.draft.clone())
            .map_err(|_| "Chat draft is busy.")?;
        super::routing::check_voice_source(&state, &draft, chat.provider())?;
        Some(draft)
    } else {
        None
    };
    #[cfg(any(target_os = "linux", windows))]
    let folder = voice_source
        .as_ref()
        .and_then(|draft| draft.folder.clone())
        .or(folder);

    use crate::flock_tools::Source as _;
    let mentions = mentions.unwrap_or_default();
    let targets = crate::mentions::resolve(&text, mentions.clone(), &app.view().unwrap_or_default())?;
    let source: Arc<dyn crate::flock_tools::Source> = match &targets {
        Some(targets) => Arc::new(crate::mentions::Source {
            source: Arc::new(app.clone()),
            targets: targets.clone(),
        }),
        None => Arc::new(app.clone()),
    };
    let files = inbox_files(&paths::inbox_dir(), &files)?;
    let (tx, rx) = mpsc::channel::<Delta>(64);
    let ended: EndedState = Arc::new(std::sync::Mutex::new((None, "ok")));
    let said: SaidState = Arc::new(std::sync::Mutex::new((String::new(), None)));
    let on_wire: WireRunState = Arc::new(std::sync::Mutex::new(None));
    let forward = spawn_delta_forwarder(
        app.clone(),
        state.clone(),
        origin.specialist_profile().map(str::to_owned),
        rx,
        ended.clone(),
        said.clone(),
        on_wire.clone(),
    );

    let mut chat = match reserved {
        Some(chat) => chat,
        None => state.chat.lock().await,
    };
    match &origin {
        Origin::Window(_, generation) => state.check_generation(*generation)?,
        Origin::SpecialistWindow(_, generation, _) | Origin::Delegated(generation, ..) => {
            state.check_generation(*generation)?
        }
        Origin::Resume(generation) => state.check_companion(*generation)?,
        #[cfg(any(target_os = "linux", windows))]
        Origin::Voice(_, generation) => state.check_companion(*generation)?,
    }
    let (stop_tx, mut stop) = oneshot::channel();
    state
        .mutate_slot(|slot| {
            slot.stop = Some(stop_tx);
        })
        .map_err(|_| "Chat is busy.")?;
    let stop_guard = TurnStop(&state);
    let record = if let Some(id) = state.current() {
        super::store(move |s| s.conversation(id)).await?
    } else {
        None
    };
    let expected_profile = state.profile()?;
    let profile = turn_profile(&chat, record.as_ref(), expected_profile.as_ref())?;
    let companion = profile.is_none();
    if let Some(profile) = &profile {
        let key = profile_access_key(profile);
        let mut preferences = super::store(move |s| s.agent_profile_state(&key)).await?;
        if record.is_none()
            && !chat.started()
            && let Some(choice) = state
                .read_slot(|slot| slot.specialist_choice.clone())
                .map_err(|_| "Chat is busy.")?
        {
            preferences.defaults = choice;
        }
        check_specialist_state(&preferences)?;
        let selected = specialist_project(
            folder.as_deref(),
            &preferences.defaults,
            record.is_some() || chat.started(),
            chat.folder(),
        )?;
        if record.is_none() && !chat.started() {
            let ready = if matches!(
                preferences.defaults,
                vults_store::profiles::ExecutionDefaults::Claude { model: None, .. }
            ) {
                let place = selected.to_str().map(str::to_owned);
                Some(chat_engines(app.clone(), place).await.unwrap_or_default())
            } else {
                None
            };
            let defaults = best_defaults(&preferences.defaults, ready.as_ref());
            *chat = new_specialist(&app, profile, &defaults, selected)?;
        }
    }
    if !companion && (origin.is_voice() || !mentions.is_empty()) {
        return Err("Specialist conversations do not accept voice commands or flock mentions.".into());
    }
    if zeca_switch_blocks_turn(crate::settings::zeca(&app), !companion) {
        return Err("Zeca is off (Settings → Flock & Zeca).".into());
    }
    let memories = if companion {
        crate::recall::passages(&app, &text, crate::recall::PREFETCH, true).await
    } else {
        Vec::new()
    };
    origin.check(&app)?;
    if zeca_switch_blocks_turn(crate::settings::zeca(&app), !companion) {
        return Err("Zeca is off (Settings → Flock & Zeca).".into());
    }
    if !chat.started() && companion {
        let (api, model) = api_choice(&app);
        chat.set_api(api, model);
    }
    if companion {
        if !chat.started()
            && let Some(f) = folder.as_deref()
            && Path::new(f).is_absolute()
            && !Path::new(f).is_dir()
        {
            return Err("That folder no longer exists. Choose another one.".into());
        }
        let dir = folder
            .map(PathBuf::from)
            .filter(|d| d.is_absolute())
            .unwrap_or_else(|| {
                let own = paths::chat_dir();
                let _ = std::fs::create_dir_all(&own);
                own
            });
        chat.set_folder(dir);
    }
    let distro = if chat.provider() != Provider::ClaudeApi {
        crate::machines::chat::machine_of(&app, chat.folder()).await?
    } else {
        None
    };
    let left_distro = companion && distro.is_none() && chat.is_remote();
    let machine = distro
        .as_ref()
        .map_or_else(vults_core::MachineId::local, |(machine, _)| machine.clone());
    if companion || chat.provider() != Provider::ClaudeApi {
        chat.set_machine(
            distro
                .as_ref()
                .map(|(machine, dir)| crate::machines::chat::launch(&app, machine, dir)),
        );
    }
    let access = match profile.as_ref() {
        Some(p) => settings::specialist_chat_access(&app, &profile_access_key(p)),
        None => settings::chat_access(&app),
    };
    let unattended = state.waiting.unattended();
    let access = unattended_access(access, unattended);
    let policies = crate::policies::active();
    let has_verb = |verb| {
        policies
            .iter()
            .any(|a| a.policy.lines.iter().any(|l| l.verb == verb))
    };
    let (denies, asks) = (
        has_verb(vults_core::policies::Verb::Deny),
        has_verb(vults_core::policies::Verb::Ask),
    );
    let caps = vults_agents::caps::chat_caps(&engine_name(&chat));
    let plan_mode = plan_mode && caps.plan_mode;
    let accept = access == settings::ChatAccess::AcceptEdits
        || (access == settings::ChatAccess::Ask && state.waiting.session_accept_edits());
    chat.set_full_access(access == settings::ChatAccess::Full && !denies && unattended.is_none());
    chat.set_accept_edits(
        caps.accept_edits && !plan_mode && !denies && !asks && unattended.is_none() && accept,
    );
    if companion {
        let pick = pick_for(&app, chat.folder(), chat.provider()).await;
        let pick = filled(
            pick,
            known_models(&app, chat.provider(), chat.folder())
                .await
                .as_deref(),
        );
        let effort = pick.effort.as_deref().and_then(vults_chat::Effort::parse);
        let effort = effort.filter(|e| effort_fits(chat.provider(), pick.model.as_deref(), *e));
        chat.set_pick(pick.model, effort);
    }
    let others = busy_folders(&every_state(&app), Some(&state));
    if !others.is_empty() {
        let mine = crate::machines::workspace::checkout(&app, chat.folder()).await;
        let mut shared = false;
        if mine.is_some() {
            for other in &others {
                if crate::machines::workspace::checkout(&app, other).await == mine {
                    shared = true;
                    break;
                }
            }
        }
        if shared {
            return Err(SHARED_CHECKOUT.into());
        }
    }
    if !chat.started() && companion {
        let native = settings::native_chat(&app);
        let dir = chat.folder().to_path_buf();
        let state_file = vults_agents::claude_state_file(&paths::agent_dirs());
        let read = tauri::async_runtime::spawn_blocking(move || cli_settings(native, &dir, &state_file));
        let settings = match &distro {
            Some(_) if native => vults_chat::Settings::User,
            Some(_) => vults_chat::Settings::Isolated,
            None => read.await.unwrap_or_default(),
        };
        chat.set_settings(settings);
        let clean_codex = chat.provider() == Provider::Codex && settings == vults_chat::Settings::Isolated;
        chat.set_state_dir(clean_codex.then(|| paths::data_dir().join("chat").join("codex")));
        let folder = chat.folder().to_path_buf();
        let memory = crate::settings::memory(&app).then(paths::memory_dir);
        let instructions = crate::settings::project_instructions(&app, &folder.to_string_lossy()).await;
        let frozen = tauri::async_runtime::spawn_blocking(move || {
            crate::context::with_instructions(
                crate::context::frozen(memory.as_deref(), &folder),
                instructions.as_deref(),
            )
        });
        chat.set_frozen(frozen.await.ok());
    }
    let names: Vec<String> = files
        .iter()
        .filter_map(|f| f.file_name().map(|n| n.to_string_lossy().into_owned()))
        .collect();
    let conversation = match state.current() {
        Some(id) if !chat.started() => {
            let new = new_conversation(&chat, &text, &names, profile.clone());
            let saved = super::store(move |s| s.conversation_restart(id, &new)).await;
            if !companion {
                saved?;
            }
            Some(id)
        }
        Some(id) => Some(id),
        None => {
            let new = new_conversation(&chat, &text, &names, profile.clone());
            let made = tauri::async_runtime::spawn_blocking(move || {
                vults_store::Store::open(&crate::history::dir())
                    .and_then(|mut s| s.conversation_new(&new, crate::traces::now_ms()))
            })
            .await;
            match made {
                Ok(Ok(id)) => {
                    state.set_saved(Some(id));
                    Some(id)
                }
                _ => {
                    if !companion {
                        return Err("Could not save the specialist conversation. Try again.".into());
                    }
                    tracing::warn!("conversation not saved");
                    None
                }
            }
        }
    };
    let unattended_run = state.waiting.unattended_config();
    if let (Some(u), Some(id)) = (&unattended_run, conversation)
        && let Some(run_id) = u.run_id
    {
        let _ = super::store(move |s| s.scheduled_run_conversation(run_id, id.0)).await;
    }
    configure_mcp_and_tools(
        &app,
        &mut chat,
        McpToolsConfig {
            companion,
            profile: profile.as_ref(),
            distro: distro.as_ref(),
            left_distro,
            conversation,
            source: &source,
            targets: targets.as_deref(),
        },
    )
    .await?;
    let shown: Vec<String> = files.iter().map(|f| f.to_string_lossy().into_owned()).collect();
    let sent_files = match &distro {
        Some((machine, _)) if !files.is_empty() => {
            if conversation.is_none() {
                crate::machines::chat::clear_unsaved(&app, machine).await;
            }
            let key = crate::machines::chat::key(conversation.map(|c| c.0));
            crate::machines::chat::attach(&app, machine, &key, &files).await?
        }
        _ => files.clone(),
    };
    let (model, effort) = chat.pick();
    if !companion && state.current() != conversation {
        return Err("The profile conversation changed before the turn started.".into());
    }
    origin.check(&app)?;
    #[cfg(any(target_os = "linux", windows))]
    if let Some(expected) = &voice_source {
        super::routing::check_voice_source(&state, expected, chat.provider())?;
    }
    if !matches!(stop.try_recv(), Err(oneshot::error::TryRecvError::Empty)) {
        return Err("Chat turn was stopped before sending.".into());
    }
    super::models_ops::engine_allowed(&app, chat.provider())?;
    state.live(|l| {
        l.busy = true;
        l.started = true;
        l.folder = Some(chat.folder().to_path_buf());
        l.sent = Some((text.clone(), shown.clone()));
        l.text.clear();
    });
    let wire = origin.specialist_profile().zip(profile.as_ref()).map(|(id, p)| {
        let mut run = wire_run(id, p, chat.provider(), chat.folder());
        if let Some(u) = &unattended_run {
            if let Some(species) = u.species.as_deref().filter(|s| !s.is_empty()) {
                run.species = species.to_owned();
            }
            if let Some(look) = u.look.as_deref().filter(|l| !l.is_empty())
                && let Ok(outfit) = serde_json::from_value::<vults_core::looks::Outfit>(
                    serde_json::Value::String(look.to_owned()),
                )
            {
                run.look = outfit;
            }
        }
        run
    });
    if let Some(run) = &wire {
        crate::runtime::specialist(&app, run.clone(), vults_core::specialist::Event::Started).await;
        if let Ok(mut r) = on_wire.lock() {
            *r = Some(run.clone());
        }
    }
    let turn_seq = if let Some(id) = conversation {
        crate::writer::flush().await;
        let seq = super::store(move |s| s.conversation_turn_count(id))
            .await
            .unwrap_or(0);
        let now = crate::traces::now_ms();
        crate::writer::send(crate::writer::Job::Say(id, "you", text.clone(), names, now));
        u32::try_from(seq).unwrap_or(u32::MAX)
    } else {
        0
    };
    let to_windows = !matches!(origin, Origin::Resume(_)) || app.state::<ChatHost>().is_front(&state);
    if to_windows {
        route_sync(
            &app,
            origin.specialist_profile(),
            Sync::Sent {
                from: origin.label().to_string(),
                text: text.clone(),
                files: shown,
                provider: chat.provider(),
                folder: Some(folder_key(Some(chat.folder()))).filter(|f| !f.is_empty()),
                model: if chat.provider() == Provider::ClaudeApi {
                    Some(chat.api().1.to_string())
                } else {
                    model.map(str::to_string)
                },
                effort: effort.map(|e| e.name().to_string()),
                mentions: mentions.clone(),
            },
        );
    }
    if let Ok(mut scope) = state.waiting.2.lock() {
        let agent = match chat.provider() {
            Provider::Codex => vults_core::AgentKind::Codex,
            Provider::Acp(key) => serde_json::from_value(serde_json::Value::String(key.into()))
                .unwrap_or(vults_core::AgentKind::Other),
            Provider::Claude | Provider::ClaudeApi => vults_core::AgentKind::Claude,
        };
        let place = match &distro {
            Some((machine, dir)) => Some((machine.clone(), dir.clone())),
            None => chat
                .folder()
                .to_str()
                .map(|folder| (vults_core::MachineId::local(), folder.to_owned())),
        };
        *scope = place.map(|(machine, folder)| Scope {
            app: app.clone(),
            machine,
            folder,
            agent,
            accept_edits_cap: caps.accept_edits,
            profile_key: profile.as_ref().map(profile_access_key),
            profile_access: profile
                .as_ref()
                .map(|profile| settings::specialist_chat_access(&app, &profile_access_key(profile))),
        });
    }
    let approver: Arc<dyn Approver> = state.waiting.clone();
    tracing::info!(provider = ?chat.provider(), files = files.len(), "chat turn");
    let (provider, trace_model) = chat.engine();
    let turn = Arc::new(crate::traces::Turn::start(provider, trace_model).on(&machine));
    if let Ok(mut t) = state.waiting.1.lock() {
        *t = Some(turn.clone());
    }
    let context = build_context(
        companion,
        chat.frozen().is_some(),
        &source,
        targets.as_deref(),
        &memories,
    )
    .await;
    if companion {
        crate::journal::chat(&app, "you", (chat.folder(), &machine), &text, false);
    }
    #[cfg(any(target_os = "linux", windows))]
    if let Origin::Voice(ticket, _) = &origin {
        super::routing::voice_result(&app, ticket, &text, vults_core::i18n::VoiceFeedback::SentToChat);
    }
    if chat.session().is_some()
        && let Some(id) = conversation
    {
        let from = engine_label(&engine_name(&chat));
        let record = super::store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?)))
            .await
            .ok();
        let said_prev =
            record.and_then(|(c, lines)| fallback_said(profile.as_ref(), c.as_ref(), &lines, &text));
        let budget = vults_chat::handoff_budget(chat.provider(), chat.spec().model.as_deref());
        chat.set_fallback(said_prev.and_then(|said| vults_chat::handoff(&from, &said, budget)));
    }
    let _ = state.mutate_slot(|slot| {
        slot.steer = chat.interrupter().map(Steer);
    });
    if let Some(id) = conversation {
        let (ckpt_dir, ckpt_machine) = match &distro {
            Some((m, d)) => (Path::new(d.as_str()), Some(m)),
            None => (chat.folder(), None),
        };
        super::checkpoint_ops::capture_turn_checkpoint(
            &app,
            id,
            ckpt_dir,
            ckpt_machine,
            turn_seq,
            vults_workspace::CheckpointStage::Before,
        )
        .await;
    }
    let sent = Turn {
        text,
        files: sent_files,
        context,
        plan_mode,
    };
    chat.send(sent, tx, approver, stop).await;
    let _ = state.mutate_slot(|slot| {
        slot.steer = None;
    });
    drop(stop_guard);
    let (session, history, outside) = (chat.session(), chat.history(), chat.outside());
    let started = chat.started();
    let folder = chat.folder().to_path_buf();
    if let Some(id) = conversation {
        let (ckpt_dir, ckpt_machine) = match &distro {
            Some((m, d)) => (Path::new(d.as_str()), Some(m)),
            None => (folder.as_path(), None),
        };
        super::checkpoint_ops::capture_turn_checkpoint(
            &app,
            id,
            ckpt_dir,
            ckpt_machine,
            turn_seq,
            vults_workspace::CheckpointStage::After,
        )
        .await;
    }
    let claude = chat.provider() == Provider::Claude;
    if companion && claude {
        crate::memory::changed(&app);
    }
    let terminal = forward.await.ok().flatten();
    if let Some(run) = wire {
        let stopped = ended.lock().is_ok_and(|e| e.1 == "stopped");
        let error = said.lock().ok().and_then(|s| s.1.clone());
        let end = wire_end(stopped, error);
        crate::runtime::specialist(&app, run, vults_core::specialist::Event::Ended(end)).await;
    }
    if let Origin::Delegated(_, _, kept) = &origin
        && let Ok(mut kept) = kept.lock()
    {
        let (reply, error) = said.lock().map(|s| s.clone()).unwrap_or_default();
        let stopped = ended.lock().is_ok_and(|e| e.1 == "stopped");
        *kept = Some(Delegated::of(reply, error, stopped));
    }
    if let Some(id) = conversation {
        let now = crate::traces::now_ms();
        let (reply, error) = said.lock().map(|s| s.clone()).unwrap_or_default();
        if companion && !reply.is_empty() {
            crate::journal::chat(&app, "zeca", (&folder, &machine), &reply, outside.is_some());
        }
        let replied = !reply.is_empty();
        let stopped = ended.lock().is_ok_and(|e| e.1 == "stopped");
        let mut lines = state.read_slot(|slot| slot.live.lines()).unwrap_or_default();
        if lines.is_empty() && !reply.is_empty() {
            lines.push(("zeca", reply));
        }
        let error_text = error.clone();
        lines.extend(error.map(|e| ("error", e)));
        if stopped {
            lines.push(("stopped", String::new()));
        }
        for (who, text) in lines {
            crate::writer::send(crate::writer::Job::Say(id, who, text, Vec::new(), now));
        }
        crate::writer::send(crate::writer::Job::Save(id, session, history, outside, now));
        if companion {
            let failed = error_text.as_deref().filter(|_| !stopped);
            crate::resume::turn_ended(&app, id, agent_kind(chat.provider()), failed);
        }
        if companion && replied {
            crate::titles::after_reply(&app, id);
        }
    }
    if !companion {
        crate::writer::flush().await;
    }
    state.live(|l| {
        *l = Live {
            started,
            ..Live::default()
        }
    });
    if let Ok(mut t) = state.waiting.1.lock() {
        *t = None;
    }
    if let Ok(e) = ended.lock() {
        turn.end(e.0.as_ref(), e.1);
    }
    if let Some(terminal) = terminal {
        route_delta(&app, &state, origin.specialist_profile(), &terminal);
    }
    if companion {
        let host = app.state::<ChatHost>();
        if !host.is_front(&state) {
            host.settle(&state);
            if let Some(id) = state.current() {
                crate::memory::conversation_ended(&app, id, chat.outside().is_some());
            }
            let _ = app.emit(
                "chat-behind",
                serde_json::json!({ "conversation": state.current().map(|c| c.0), "ended": true }),
            );
        }
    }
    if let Some(profile) = origin.specialist_profile() {
        let specialists = app.state::<SpecialistChatState>();
        if !specialists.is_front(profile, &state) {
            specialists.settle(&state);
            let _ = app.emit(
                "chat-behind",
                serde_json::json!({ "profile": profile, "conversation": state.current().map(|c| c.0), "ended": true }),
            );
        }
    }
    crate::runtime::recheck(&app);
    drop(chat);
    Ok(())
}

/// Stop on the chat: ends the turn running now. Whatever it was waiting on is a no.
#[tauri::command]
pub fn chat_stop(app: AppHandle, host: tauri::State<'_, ChatHost>) {
    let state = host.front();
    end_turn(&state);
    if let Some(id) = state.current_id() {
        crate::resume::cancel(&app, id);
    }
}

/// Zeca switched off: ends the turn running now, then drops the conversation, and with it the
/// Codex app-server a chat may keep alive.
pub fn stop(app: &AppHandle) {
    crate::resume::cancel_all(app);
    for state in app.state::<ChatHost>().all() {
        end_turn(&state);
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let state = front(&app);
        let mut chat = state.chat.lock().await;
        let provider = chat.provider();
        *chat = Chat::new(provider, paths::chat_dir());
        let (draft, generation) = state
            .mutate_slot(|slot| {
                let draft = slot.draft.clone();
                slot.current = None;
                slot.specialist_choice = None;
                slot.profile = None;
                slot.live = Live::default();
                slot.generation = slot.generation.saturating_add(1);
                (draft, slot.generation)
            })
            .unwrap_or_default();
        sync(
            &app,
            Sync::Reset {
                from: "settings".into(),
                provider,
                generation,
                draft: Some(draft),
            },
        );
    });
}

pub(crate) fn end_turn(state: &ChatState) {
    tracing::info!("chat turn stopped");
    state.waiting.close_all();
    if let Ok(Some(tx)) = state.mutate_slot(|slot| slot.stop.take()) {
        let _ = tx.send(());
    }
}

/// A chat turn runs now (the sleep waits for it, M8).
pub fn busy(app: &AppHandle) -> bool {
    app.state::<ChatHost>().all().iter().any(replying)
}

/// Quitting while a turn runs: what it said so far is kept in its conversation, marked as stopped.
pub async fn keep_cut_turns(app: &AppHandle) {
    if app.try_state::<crate::resume::ResumeState>().is_some() {
        crate::resume::cancel_all(app);
    }
    let mut states: Vec<ChatState> = app.try_state::<ChatHost>().map(|h| h.all()).unwrap_or_default();
    if let Some(specialists) = app.try_state::<SpecialistChatState>() {
        states.extend(specialists.all());
    }
    let now = crate::traces::now_ms();
    for state in states {
        let cut = state
            .read_slot(|slot| {
                let id = slot.current?;
                slot.live.busy.then(|| (id, slot.live.lines()))
            })
            .ok()
            .flatten();
        let Some((id, mut lines)) = cut else {
            continue;
        };
        lines.push(("stopped", String::new()));
        for (who, text) in lines {
            crate::writer::send(crate::writer::Job::Say(id, who, text, Vec::new(), now));
        }
    }
    crate::writer::flush().await;
}

/// A turn runs in Zeca's chat or in any specialist's: quitting now would cut it.
pub fn any_busy(app: &AppHandle) -> bool {
    busy(app)
        || app
            .try_state::<SpecialistChatState>()
            .is_some_and(|s| s.all().iter().any(replying))
}

/// The saved record of the chat's conversation was removed (Clear history): the next message
/// saves it anew rather than into a record that is gone.
pub async fn forget_current(app: &AppHandle) {
    front(app).set_saved(None);
    let runtimes = app
        .state::<SpecialistChatState>()
        .0
        .lock()
        .map(|states| {
            states
                .iter()
                .map(|(key, state)| (key.clone(), state.clone()))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    for (_, state) in &runtimes {
        end_turn(state);
    }
    for (profile, state) in runtimes {
        let mut chat = state.chat.lock().await;
        if let Ok(Some(snapshot)) = state.profile()
            && let Ok(fresh) = Chat::specialist(
                vults_agents::driver::Spec::in_dir(paths::chat_dir()),
                None,
                specialist_brief(&snapshot),
            )
        {
            *chat = fresh;
        }
        let generation = state
            .mutate_slot(|slot| {
                slot.set_current(None);
                slot.live = Live::default();
                slot.generation
            })
            .unwrap_or(1);
        specialist_sync(
            app,
            &profile,
            Sync::Reset {
                from: "history".into(),
                provider: Provider::Claude,
                generation,
                draft: None,
            },
        );
    }
}
