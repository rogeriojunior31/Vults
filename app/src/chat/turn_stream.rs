//! Streaming delta forwarding, MCP/tool setup, and volatile context assembly for turns.

use std::sync::Arc;

use tauri::AppHandle;
use tokio::sync::mpsc;
use vults_chat::{Chat, Delta, Provider};
use vults_store::conversations::ConversationId;

use crate::paths;

use super::actor::ChatState;
use super::routing::{route_delta, wire_event};
use super::specialist_defaults::{api_companion_tools_enabled, profile_access_key};

pub(crate) type EndedState = Arc<std::sync::Mutex<(Option<vults_chat::Usage>, &'static str)>>;
pub(crate) type SaidState = Arc<std::sync::Mutex<(String, Option<String>)>>;
pub(crate) type WireRunState = Arc<std::sync::Mutex<Option<vults_core::specialist::Run>>>;

pub(crate) fn spawn_delta_forwarder(
    app: AppHandle,
    state: ChatState,
    specialist: Option<String>,
    mut rx: mpsc::Receiver<Delta>,
    ended: EndedState,
    said: SaidState,
    on_wire: WireRunState,
) -> tauri::async_runtime::JoinHandle<Option<Delta>> {
    tauri::async_runtime::spawn(async move {
        let mut terminal = None;
        while let Some(delta) = rx.recv().await {
            if let Some(event) = wire_event(&delta)
                && let Some(run) = on_wire.lock().ok().and_then(|r| r.clone())
            {
                crate::runtime::specialist_step(&app, run, event);
            }
            // Words the user sent mid-turn reached the engine (X7): what was said so far is
            // saved, then their message, and the reply goes on after it.
            if let Delta::Steered { text } = &delta
                && let Some(id) = state.current()
            {
                let now = crate::traces::now_ms();
                let before = state
                    .mutate_slot(|slot| {
                        let lines = slot.live.lines();
                        slot.live.segments.clear();
                        slot.live.text.clear();
                        slot.live.sent = Some((text.clone(), Vec::new()));
                        lines
                    })
                    .unwrap_or_default();
                for (who, line) in before {
                    crate::writer::send(crate::writer::Job::Say(id, who, line, Vec::new(), now));
                }
                crate::writer::send(crate::writer::Job::Say(id, "you", text.clone(), Vec::new(), now));
                if let Ok(mut s) = said.lock() {
                    s.0.clear();
                }
            }
            if let Ok(mut s) = said.lock() {
                match &delta {
                    Delta::Text { text } => {
                        s.0.push_str(text);
                        state.live(|l| l.say(text));
                    }
                    Delta::ToolState { active } => state.live(|l| l.tools = *active),
                    Delta::Error { message } => s.1 = Some(message.clone()),
                    _ => {}
                }
            }
            if let Ok(mut e) = ended.lock() {
                match &delta {
                    Delta::Usage(u) => {
                        e.0 = Some(u.clone());
                        continue;
                    }
                    Delta::Error { .. } => e.1 = "error",
                    Delta::Stopped => e.1 = "stopped",
                    _ => {}
                }
            }
            state.live(|l| match &delta {
                Delta::Activity { event } => l.note(event),
                Delta::Allowed { tool, target } => l.note(&vults_chat::activity::Event::Decision {
                    tool: tool.clone(),
                    target: target.clone(),
                    answer: "allow".into(),
                    by: "conversation".into(),
                }),
                Delta::Settled {
                    tool,
                    target,
                    allow,
                    by,
                } => l.note(&vults_chat::activity::Event::Decision {
                    tool: tool.clone(),
                    target: target.clone(),
                    answer: if *allow { "allow" } else { "deny" }.into(),
                    by: match by {
                        vults_chat::SettledBy::Policy => "policy",
                        vults_chat::SettledBy::AcceptEdits => "accept-edits",
                        vults_chat::SettledBy::FullAccess => "full-access",
                    }
                    .into(),
                }),
                _ => {}
            });
            if let Delta::Permission { id, detail, .. } = &delta {
                let outside = detail.outside.clone();
                state.live(|l| {
                    l.outside = outside;
                    l.permissions.insert(id.clone(), detail.clone());
                });
            }
            if matches!(
                delta,
                Delta::Permission { .. } | Delta::Done | Delta::Error { .. } | Delta::Stopped
            ) {
                crate::runtime::recheck(&app);
            }
            if matches!(delta, Delta::Done | Delta::Stopped | Delta::Error { .. }) {
                if !matches!(terminal.as_ref(), Some(Delta::Error { .. } | Delta::Stopped)) {
                    terminal = Some(delta);
                }
            } else {
                route_delta(&app, &state, specialist.as_deref(), &delta);
            }
        }
        terminal
    })
}

pub(crate) struct McpToolsConfig<'a> {
    pub(crate) companion: bool,
    pub(crate) profile: Option<&'a vults_store::profiles::Snapshot>,
    pub(crate) distro: Option<&'a (vults_core::MachineId, String)>,
    pub(crate) left_distro: bool,
    pub(crate) conversation: Option<ConversationId>,
    pub(crate) source: &'a Arc<dyn crate::flock_tools::Source>,
    pub(crate) targets: Option<&'a [crate::mentions::Target]>,
}

pub(crate) async fn configure_mcp_and_tools(
    app: &AppHandle,
    chat: &mut Chat,
    cfg: McpToolsConfig<'_>,
) -> Result<(), String> {
    let McpToolsConfig {
        companion,
        profile,
        distro,
        left_distro,
        conversation,
        source,
        targets,
    } = cfg;
    if api_companion_tools_enabled(companion, chat.provider(), chat.api().0.supports_tools) {
        let mut tools = crate::flock_tools::all(source.clone());
        tools.extend(crate::connector_snapshots::tools(app));
        tools.extend(crate::recall::tools(app));
        tools.extend(crate::memory::tools(app, chat.folder()));
        if crate::settings::web(app) {
            tools.extend(crate::web_tools::all(Arc::new(crate::web_tools::AppNet(
                app.clone(),
            ))));
        }
        if crate::settings::lab(app, vults_core::labs::Lab::SpecialistAsk) {
            tools.extend(crate::delegate::tools(app).await);
        }
        chat.set_tools(tools);
    }
    if companion && matches!(chat.provider(), Provider::Claude | Provider::Codex) {
        let tools = if crate::settings::lab(app, vults_core::labs::Lab::SpecialistAsk) {
            crate::delegate::tools(app).await
        } else {
            Vec::new()
        };
        chat.set_tools(tools);
    }
    if !companion {
        // Antigravity takes no per-turn tool service (see Chat::turn): its connectors wait.
        let tools = profile
            .filter(|_| !matches!(chat.provider(), Provider::Acp(_)))
            .filter(|_| chat.provider() != Provider::ClaudeApi || chat.api().0.supports_tools)
            .map(|p| {
                let key = profile_access_key(p);
                let mut tools = crate::specialist_github::tools(app, &key);
                if api_companion_tools_enabled(true, chat.provider(), chat.api().0.supports_tools) {
                    tools.extend(crate::specialist_snapshots::tools(app, &key));
                }
                tools
            })
            .unwrap_or_default();
        chat.set_tools(tools);
    }
    if companion && chat.provider() == Provider::Claude {
        crate::mcp::keep_scope(targets)?;
    }
    match distro.filter(|_| companion) {
        Some((machine, _)) if chat.provider() == Provider::Claude => {
            let config =
                crate::machines::chat::mcp_config(app, machine, conversation.map(|c| c.0), chat.folder())
                    .await;
            chat.replace_mcp_config(config);
        }
        Some((machine, _)) if matches!(chat.provider(), Provider::Codex | Provider::Acp(_)) => {
            match crate::machines::chat::mcp_servers(app, machine, conversation.map(|c| c.0), chat.folder())
                .await
            {
                Some((config, servers)) => chat.replace_mcp_servers(Some(config), servers),
                None => chat.replace_mcp_servers(None, Vec::new()),
            }
        }
        Some(_) => chat.replace_mcp_config(None),
        None if left_distro && chat.provider() != Provider::ClaudeApi => {
            chat.replace_mcp_config(crate::mcp::config_file(conversation.map(|c| c.0)));
        }
        None if companion && !chat.started() && chat.provider() != Provider::ClaudeApi => {
            chat.set_mcp_config(crate::mcp::config_file(conversation.map(|c| c.0)));
        }
        None => {}
    }
    Ok(())
}

pub(crate) async fn build_context(
    companion: bool,
    has_frozen: bool,
    source: &Arc<dyn crate::flock_tools::Source>,
    targets: Option<&[crate::mentions::Target]>,
    memories: &[vults_zeca::context::Passage],
) -> Option<String> {
    let context = (companion && (has_frozen || targets.is_some()))
        .then(|| crate::context::volatile(source.as_ref(), memories));
    let sessions: Vec<(String, String)> = targets
        .iter()
        .copied()
        .flatten()
        .filter_map(|t| match t {
            crate::mentions::Target::Session { agent, id } => Some((agent.clone(), id.clone())),
            crate::mentions::Target::Project { .. } => None,
        })
        .collect();
    let said_there = if sessions.is_empty() {
        Vec::new()
    } else {
        tauri::async_runtime::spawn_blocking(move || {
            let dirs = paths::agent_dirs();
            sessions
                .iter()
                .filter_map(|(agent, id)| crate::session_transcript::excerpt(&dirs, agent, id))
                .collect::<Vec<_>>()
        })
        .await
        .unwrap_or_default()
    };
    match (context, said_there.is_empty()) {
        (context, true) => context,
        (Some(context), false) => Some(format!("{context}\n\n{}", said_there.join("\n\n"))),
        (None, false) => Some(said_there.join("\n\n")),
    }
}
