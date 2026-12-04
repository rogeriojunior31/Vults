//! Diff Viewer v2, default-branch guard, branch creation, and project-override summary commands.

use tauri::AppHandle;
use vults_core::audit::{Act, Actor, Audit};
use vults_workspace::diff_opts::{self, CommitSummary, DiffSource, DiffV2};

use crate::machines::workspace::{Place, chat_place};

/// Recent commits for a conversation folder's git repository.
#[tauri::command]
pub async fn workspace_commits(
    app: AppHandle,
    folder: Option<String>,
    limit: Option<u32>,
    machine: Option<vults_core::MachineId>,
) -> Result<Vec<CommitSummary>, String> {
    let Some(place) = chat_place(&app, machine.as_ref(), folder).await? else {
        return Ok(Vec::new());
    };
    let Place::Local(path) = place else {
        return Err("Recent commits are not available for WSL distro folders yet.".into());
    };
    let count = limit.unwrap_or(20) as usize;
    tauri::async_runtime::spawn_blocking(move || diff_opts::recent_commits(&path, count))
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "This folder is not in a git repository.".into())
}

/// Diff Viewer v2 read: `uncommitted`, `branch`, or `{ commit: sha }`, with optional ignore-whitespace.
#[tauri::command]
pub async fn workspace_diff_v2(
    app: AppHandle,
    folder: Option<String>,
    source: DiffSource,
    ignore_whitespace: Option<bool>,
    machine: Option<vults_core::MachineId>,
) -> Result<Option<DiffV2>, String> {
    let Some(place) = chat_place(&app, machine.as_ref(), folder).await? else {
        return Ok(None);
    };
    let ignore_ws = ignore_whitespace.unwrap_or(false);
    let Place::Local(path) = place else {
        if matches!(source, DiffSource::Uncommitted) && !ignore_ws {
            return Ok(
                crate::machines::workspace::shown(&app, &place)
                    .await?
                    .map(|shown| DiffV2 {
                        diff: shown.diff,
                        mark: Some(shown.mark),
                        base: None,
                        ahead: None,
                        commit: None,
                    }),
            );
        }
        return Err("Extended diff options are not available for WSL distro folders yet.".into());
    };
    tauri::async_runtime::spawn_blocking(move || {
        diff_opts::workspace_diff_v2(&path, source, ignore_ws)
    })
    .await
    .map_err(|e| e.to_string())
}

/// Default branch info for the push guard (`main`, `master`, or `origin/HEAD` target).
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DefaultBranchInfo {
    pub default_branch: Option<String>,
    pub is_default: bool,
}

#[tauri::command]
pub async fn workspace_default_branch(
    app: AppHandle,
    folder: Option<String>,
    branch: String,
    machine: Option<vults_core::MachineId>,
) -> Result<DefaultBranchInfo, String> {
    let Some(place) = chat_place(&app, machine.as_ref(), folder).await? else {
        return Ok(DefaultBranchInfo {
            default_branch: None,
            is_default: matches!(branch.as_str(), "main" | "master"),
        });
    };
    let Place::Local(path) = place else {
        return Ok(DefaultBranchInfo {
            default_branch: None,
            is_default: matches!(branch.as_str(), "main" | "master"),
        });
    };
    tauri::async_runtime::spawn_blocking(move || DefaultBranchInfo {
        default_branch: diff_opts::default_branch(&path),
        is_default: diff_opts::is_default_branch(&path, &branch),
    })
    .await
    .map_err(|e| e.to_string())
}

/// Creates and checks out a new local branch on the human's click (used by the default-branch guard).
#[tauri::command]
pub async fn workspace_create_branch(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    branch: String,
    machine: Option<vults_core::MachineId>,
) -> Result<String, String> {
    if window.label() != crate::NEST {
        return Err("A branch is created from the Nest.".into());
    }
    let place = chat_place(&app, machine.as_ref(), Some(folder))
        .await?
        .ok_or_else(|| "The conversation has no project folder.".to_string())?;
    let shown = place.shown();
    let machine_id = place.machine();
    let Place::Local(path) = place else {
        return Err("Creating a branch is not supported for WSL distro folders yet.".into());
    };
    let branch_arg = branch.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        diff_opts::create_branch(&path, &branch_arg)
    })
    .await
    .map_err(|e| e.to_string())?;
    let outcome = match &result {
        Ok(created) => format!("branch {created} · ok"),
        Err(why) => format!("branch {branch} · failed: {why}"),
    };
    crate::audit::keep(
        Audit::new(
            Actor::Human,
            Act::ExternalWrite,
            "you",
            &shown,
            "git_branch_create",
            &outcome,
        )
        .on(&machine_id),
    );
    result
}

/// Summary of per-project overrides in the local `projects` table for Settings badges.
#[tauri::command]
pub async fn project_override_summary() -> Result<vults_store::projects::ProjectOverrideSummary, String> {
    super::store(|s| s.project_override_summary()).await
}
