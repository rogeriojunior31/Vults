//! The deep memory's MCP entry in this computer's agents (MEM-31, MEM-32): Settings shows each
//! agent's config, the diff of adding or removing `vults-memory`, and writes it only on the user's
//! click, with a dated backup (rule 3, `vults_agents::mcp_entry`). Adding needs the Lab. Claude
//! Code and Codex are always listed; another agent once its config folder is here, and one with
//! no entry to write only for its switch of the memory's context.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::SystemTime;

use serde::Serialize;
use tauri::{AppHandle, Manager};
use vults_agent_config as config;
use vults_agents::caps::{MemoryPush, memory_caps};
use vults_agents::mcp_entry::{self, MEMORY, MEMORY_AGENTS};

/// How the agent's hook can give the memory's context (MEM-41, MEM-40); none when it cannot.
fn push(agent: &str) -> Option<MemoryPush> {
    memory_caps(agent)
        .map(|m| m.push)
        .filter(|p| *p != MemoryPush::No)
}

struct Plan {
    path: PathBuf,
    program: PathBuf,
    install: bool,
    preview: config::Preview,
}

/// The diff each agent was shown, until its click or the next review.
static PLANS: Mutex<BTreeMap<String, Plan>> = Mutex::new(BTreeMap::new());

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    agent: String,
    path: String,
    /// Whether its config takes the `vults-memory` entry; without it, the row is only its switch.
    mcp: bool,
    installed: bool,
    error: Option<String>,
    /// Whether it takes the memory's context at each prompt; none with Lab `memory-context` off.
    context: Option<bool>,
    /// Whether that context also comes when a session starts (its hook takes it then).
    context_at_start: bool,
}

#[derive(Serialize)]
pub struct Preview {
    diff: String,
    fingerprint: String,
}

fn target(agent: &str) -> Result<PathBuf, String> {
    if !MEMORY_AGENTS.contains(&agent) {
        return Err("This agent's config does not take a Vults server.".into());
    }
    mcp_entry::target(agent, &crate::paths::agent_dirs())
}

fn shared(app: &AppHandle) -> bool {
    crate::settings::memory(app) && crate::settings::lab(app, vults_core::labs::Lab::DeepMemoryShare)
}

#[tauri::command]
pub async fn memory_agents_status(window: tauri::Webview) -> Result<Vec<Status>, String> {
    crate::settings_page(&window)?;
    let program = crate::mcp::program();
    let lab = crate::settings::lab(window.app_handle(), vults_core::labs::Lab::MemoryContext);
    let context = |agent: &str| {
        (lab && push(agent).is_some()).then(|| crate::settings::memory_context(window.app_handle(), agent))
    };
    let at_start = |agent: &str| push(agent) == Some(MemoryPush::StartAndPrompt);
    let mut rows: Vec<Status> = MEMORY_AGENTS
        .into_iter()
        .filter_map(|agent| {
            let path = target(agent).ok()?;
            let here =
                matches!(agent, "claude" | "codex") || path.parent().is_some_and(std::path::Path::is_dir);
            if !here {
                return None;
            }
            let (installed, error) = match mcp_entry::installed(&MEMORY, agent, &path, &program) {
                Ok(on) => (on, None),
                Err(e) => (false, Some(e)),
            };
            Some(Status {
                agent: agent.into(),
                path: path.display().to_string(),
                mcp: true,
                installed,
                error,
                context: context(agent),
                context_at_start: at_start(agent),
            })
        })
        .collect();
    // Only with the Lab: without it such a row would have nothing to show.
    let dirs = crate::paths::agent_dirs();
    let only_context = vults_agents::registry::ALL
        .iter()
        .map(|e| e.id)
        .filter(|agent| lab && !MEMORY_AGENTS.contains(agent) && push(agent).is_some())
        .filter_map(|agent| {
            let file = vults_agents::installable(agent)
                .map(|a| a.config_file(&dirs))
                .or_else(|| vults_agents::toml_agent(agent).map(|t| (t.file)(&dirs)))?;
            file.parent()
                .is_some_and(std::path::Path::is_dir)
                .then(|| Status {
                    agent: agent.into(),
                    path: file.display().to_string(),
                    mcp: false,
                    installed: false,
                    error: None,
                    context: context(agent),
                    context_at_start: at_start(agent),
                })
        });
    rows.extend(only_context);
    Ok(rows)
}

#[tauri::command]
pub async fn memory_agents_preview(
    app: AppHandle,
    window: tauri::Webview,
    agent: String,
    install: bool,
) -> Result<Preview, String> {
    crate::settings_page(&window)?;
    let mut plans = PLANS.lock().map_err(|_| "The setup is busy.")?;
    plans.remove(&agent);
    if install && !shared(&app) {
        return Err("Turn on Deep memory for your agents in Labs before adding it.".into());
    }
    let path = target(&agent)?;
    let program = crate::mcp::program();
    let preview = mcp_entry::preview(&MEMORY, &agent, &path, &program, install)?;
    let view = Preview {
        diff: preview.diff.clone(),
        fingerprint: preview.fingerprint.clone(),
    };
    plans.insert(
        agent,
        Plan {
            path,
            program,
            install,
            preview,
        },
    );
    Ok(view)
}

/// Writes the diff the user saw; the dated backup's path when there was a file.
#[tauri::command]
pub async fn memory_agents_apply(
    app: AppHandle,
    window: tauri::Webview,
    agent: String,
    install: bool,
    fingerprint: String,
) -> Result<Option<String>, String> {
    crate::settings_page(&window)?;
    if install && !shared(&app) {
        return Err("Turn on Deep memory for your agents in Labs before adding it.".into());
    }
    let plan = PLANS
        .lock()
        .map_err(|_| "The setup is busy.")?
        .remove(&agent)
        .ok_or("Review the configuration diff before applying.")?;
    if plan.install != install || plan.preview.fingerprint != fingerprint {
        return Err("Review the configuration diff again before applying.".into());
    }
    mcp_entry::apply(
        &MEMORY,
        &agent,
        &plan.path,
        &plan.program,
        plan.install,
        &plan.preview,
        SystemTime::now(),
    )
    .map(|backup| backup.map(|p| p.display().to_string()))
}

/// Turns the memory's context at each prompt on or off for one agent; the Lab stays as it is.
#[tauri::command]
pub async fn memory_context_set(
    app: AppHandle,
    window: tauri::Webview,
    agent: String,
    on: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    if push(&agent).is_none() {
        return Err("This agent does not take the memory's context.".into());
    }
    crate::settings::edit(&app, |s| {
        if on {
            s.memory_context_off.remove(&agent);
        } else {
            s.memory_context_off.insert(agent.clone());
        }
    })
}
