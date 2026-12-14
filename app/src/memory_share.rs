//! The deep memory's MCP entry in this computer's Claude Code and Codex (MEM-31): Settings shows
//! each agent's config, the diff of adding or removing `vults-memory`, and writes it only on the
//! user's click, with a dated backup (rule 3, `vults_agents::mcp_entry`). Adding needs the Lab.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::SystemTime;

use serde::Serialize;
use tauri::AppHandle;
use vults_agent_config as config;
use vults_agents::mcp_entry::{self, AGENTS, MEMORY};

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
    installed: bool,
    error: Option<String>,
}

#[derive(Serialize)]
pub struct Preview {
    diff: String,
    fingerprint: String,
}

fn target(agent: &str) -> Result<PathBuf, String> {
    if !AGENTS.contains(&agent) {
        return Err("This setup supports Claude Code and Codex.".into());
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
    Ok(AGENTS
        .into_iter()
        .filter_map(|agent| {
            let path = target(agent).ok()?;
            let (installed, error) = match mcp_entry::installed(&MEMORY, agent, &path, &program) {
                Ok(on) => (on, None),
                Err(e) => (false, Some(e)),
            };
            Some(Status {
                agent: agent.into(),
                path: path.display().to_string(),
                installed,
                error,
            })
        })
        .collect())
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
