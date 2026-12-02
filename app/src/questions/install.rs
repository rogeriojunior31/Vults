//! The Settings-only diff/backup/click path for the question-only MCP entry, on this computer
//! (`vults_agents::questions`, the app as the server) or in a WSL distro (the same edit made by
//! its bridge, `vults-wsl --questions-mcp` as the server: docs/dev/wsl.md, C14).
use serde::Serialize;
#[cfg(test)]
use serde_json::Value;
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::Mutex,
    time::SystemTime,
};
use tauri::{AppHandle, Manager};
use vults_agent_config as config;
use vults_agents::questions as entry;
#[cfg(test)]
use vults_agents::questions::{ARG, NAME};

#[derive(Default)]
pub(crate) struct Plans(Mutex<BTreeMap<String, Plan>>);
struct Plan {
    path: PathBuf,
    program: PathBuf,
    install: bool,
    preview: config::Preview,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Status {
    agent: String,
    path: String,
    installed: bool,
    error: Option<String>,
    /// The WSL distro whose agent this is; none for this computer's.
    #[serde(skip_serializing_if = "Option::is_none")]
    machine: Option<String>,
}
#[derive(Serialize)]
pub(crate) struct Preview {
    diff: String,
    fingerprint: String,
}
fn target(agent: &str) -> Result<PathBuf, String> {
    entry::target(agent, &crate::paths::agent_dirs())
}
fn preview_at(agent: &str, path: &Path, program: &Path, install: bool) -> Result<config::Preview, String> {
    entry::preview(agent, path, program, install)
}
fn apply_at(agent: &str, plan: Plan) -> Result<Option<PathBuf>, String> {
    entry::apply(
        agent,
        &plan.path,
        &plan.program,
        plan.install,
        &plan.preview,
        SystemTime::now(),
    )
}
pub(crate) fn clear(app: &AppHandle) {
    if let Some(state) = app.try_state::<Plans>()
        && let Ok(mut plans) = state.0.lock()
    {
        plans.clear();
    }
}
#[tauri::command]
pub(crate) async fn question_install_status(window: tauri::Webview) -> Result<Vec<Status>, String> {
    crate::settings_page(&window)?;
    let program = crate::mcp::program();
    let mut all: Vec<Status> = entry::AGENTS
        .into_iter()
        .map(|agent| {
            let path = target(agent).expect("supported question agent");
            let (installed, error) = match preview_at(agent, &path, &program, false) {
                Ok(p) => (!p.is_noop(), None),
                Err(error) => (false, Some(error)),
            };
            Status {
                agent: agent.into(),
                path: path.display().to_string(),
                installed,
                error,
                machine: None,
            }
        })
        .collect();
    for (distro, rows) in crate::machines::questions::statuses(window.app_handle()).await {
        all.extend(rows.into_iter().map(|row| Status {
            agent: row.agent,
            path: row.path,
            installed: row.installed,
            error: row.error,
            machine: Some(distro.clone()),
        }));
    }
    Ok(all)
}
/// A plan's key: the agent, and the distro when it is one's.
fn key(agent: &str, machine: Option<&str>) -> String {
    match machine {
        Some(distro) => format!("{agent}@wsl:{distro}"),
        None => agent.to_string(),
    }
}
#[tauri::command]
pub(crate) async fn question_install_preview(
    app: AppHandle,
    window: tauri::Webview,
    agent: String,
    install: bool,
    machine: Option<String>,
) -> Result<Preview, String> {
    crate::settings_page(&window)?;
    let key = key(&agent, machine.as_deref());
    if let Ok(mut plans) = app.state::<Plans>().0.lock() {
        plans.remove(&key);
    }
    if install && !super::external_enabled(&app) {
        return Err("Enable agent questions before installing.".into());
    }
    if let Some(distro) = machine {
        // The distro's bridge reads the file again at the apply: nothing is kept here but the
        // fingerprint the user saw, which the bridge checks.
        let preview = crate::machines::questions::preview(&app, &distro, &agent, install).await?;
        return Ok(Preview {
            diff: preview.diff,
            fingerprint: preview.fingerprint,
        });
    }
    let state = app.state::<Plans>();
    let mut plans = state.0.lock().map_err(|_| "Question setup is busy.")?;
    let path = target(&agent)?;
    let program = crate::mcp::program();
    let preview = preview_at(&agent, &path, &program, install)?;
    let view = Preview {
        diff: preview.diff.clone(),
        fingerprint: preview.fingerprint.clone(),
    };
    plans.insert(
        key,
        Plan {
            path,
            program,
            install,
            preview,
        },
    );
    Ok(view)
}
#[tauri::command]
pub(crate) async fn question_install_apply(
    app: AppHandle,
    window: tauri::Webview,
    agent: String,
    install: bool,
    fingerprint: String,
    machine: Option<String>,
) -> Result<Option<String>, String> {
    crate::settings_page(&window)?;
    if install && !super::external_enabled(&app) {
        return Err("Agent questions are off. Nothing was changed.".into());
    }
    if let Some(distro) = machine {
        return crate::machines::questions::apply(&app, &distro, &agent, install, &fingerprint).await;
    }
    let plan = app
        .state::<Plans>()
        .0
        .lock()
        .map_err(|_| "Question setup is busy.")?
        .remove(&agent)
        .ok_or("Review the configuration diff before applying.")?;
    if plan.install != install || plan.preview.fingerprint != fingerprint {
        return Err("Review the configuration diff again before applying.".into());
    }
    apply_at(&agent, plan).map(|backup| backup.map(|p| p.display().to_string()))
}

#[cfg(test)]
mod tests;
