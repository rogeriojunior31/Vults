//! Workspace paths, folder checks, skills, git diffs, commits, and pushes.

use std::path::{Path, PathBuf};

use tauri::AppHandle;
use vults_core::audit::{Act, Actor, Audit};

use crate::paths;

/// A Claude Code skill the `/` menu offers: its name, and what its own description says.
pub use vults_agents::skills::Skill;

/// The folder's uncommitted work and the mark a commit of it must carry.
#[derive(serde::Serialize)]
pub struct FolderDiff {
    diff: vults_core::Diff,
    mark: String,
}

/// The conversation folder's branch against its base (section 4, step 6), for Changes' Branch.
#[derive(serde::Serialize)]
pub struct BranchWork {
    base: String,
    ahead: u32,
    diff: vults_core::Diff,
}

/// Files and folders of the conversation's folder that match what follows `@` in the draft: relative
/// paths only, never in the chat's own empty folder or a folder that is not there. A folder in a
/// WSL distro is searched in the distro.
#[tauri::command]
pub async fn chat_paths(
    app: AppHandle,
    folder: Option<String>,
    query: String,
    machine: Option<vults_core::MachineId>,
) -> Vec<vults_workspace::paths::Hit> {
    use crate::machines::workspace;
    let Ok(Some(place)) = workspace::chat_place(&app, machine.as_ref(), folder).await else {
        return Vec::new();
    };
    workspace::search(&app, &place, &query).await.unwrap_or_default()
}

/// What is uncommitted in the conversation's folder, from git itself (section 4, step 6): every
/// file against HEAD, new ones included. Read only, from raw git objects
/// (`vults_workspace::workspace_diff`), where the folder is; none outside a repository. An error
/// only for a WSL distro that could not be asked, as its sentence.
#[tauri::command]
pub async fn chat_folder_diff(
    app: AppHandle,
    folder: Option<String>,
    machine: Option<vults_core::MachineId>,
) -> Result<Option<FolderDiff>, String> {
    use crate::machines::workspace;
    let Some(place) = workspace::chat_place(&app, machine.as_ref(), folder).await? else {
        return Ok(None);
    };
    Ok(workspace::shown(&app, &place).await?.map(|shown| FolderDiff {
        diff: shown.diff,
        mark: shown.mark,
    }))
}

#[tauri::command]
pub async fn chat_branch_diff(
    app: AppHandle,
    folder: Option<String>,
    machine: Option<vults_core::MachineId>,
) -> Result<Option<BranchWork>, String> {
    use crate::machines::workspace;
    let Some(place) = workspace::chat_place(&app, machine.as_ref(), folder).await? else {
        return Ok(None);
    };
    Ok(workspace::branch(&app, &place).await?.map(|b| BranchWork {
        base: b.base,
        ahead: b.ahead,
        diff: b.diff,
    }))
}

/// A conversation's project folder for a git write: where it is, or why there is none.
async fn project_place(
    app: &AppHandle,
    machine: Option<&vults_core::MachineId>,
    folder: String,
) -> Result<crate::machines::workspace::Place, String> {
    crate::machines::workspace::chat_place(app, machine, Some(folder))
        .await?
        .ok_or_else(|| "The conversation has no project folder.".to_string())
}

/// Commits everything uncommitted in the conversation's folder, with the user's message, on their
/// click under the diff they saw: `mark` must still match it, or nothing is committed (section 4).
/// In a WSL distro's folder the commit is made in the distro, by its own git and identity.
#[tauri::command]
pub async fn chat_commit(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    message: String,
    mark: String,
    machine: Option<vults_core::MachineId>,
) -> Result<String, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Not allowed here.".into());
    }
    let place = project_place(&app, machine.as_ref(), folder).await?;
    let message = message.trim().to_owned();
    if message.is_empty() {
        return Err("Write a commit message first.".into());
    }
    let result = crate::machines::workspace::commit(&app, &place, &message, &mark).await;
    // Every git write from the Nest is audited with how it went (section 4, step 9), and where.
    let outcome = match &result {
        Ok(id) => format!("commit {id} · ok"),
        Err(failed) => failed.outcome(),
    };
    crate::audit::keep(
        Audit::new(
            Actor::Human,
            Act::ExternalWrite,
            "you",
            &place.shown(),
            "git_commit",
            &outcome,
        )
        .on(&place.machine()),
    );
    if let Ok(id) = &result {
        tracing::info!(folder = %place.shown(), machine = %place.machine(), commit = %id, "committed from Changes");
    }
    result.map_err(|failed| failed.why)
}

/// The forge bar's *Push* (section 4, step 9): the conversation folder's branch to `origin`, on
/// the user's click after a confirmation, through the GitHub connector's gate and trace. From a
/// WSL distro's folder the push leaves the distro, with its own git and credentials.
#[tauri::command]
pub async fn chat_push(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    branch: String,
    machine: Option<vults_core::MachineId>,
) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("A branch is pushed from the Nest.".into());
    }
    let place = project_place(&app, machine.as_ref(), folder).await?;
    let request = crate::gate::connector_request(&app, "github")
        .ok_or("The GitHub connector is off or its daily request limit is spent.")?;
    let pushed = crate::machines::workspace::push(&app, &place, &branch).await;
    let outcome = match &pushed {
        Ok(()) => format!("{branch} -> origin · ok"),
        Err(failed) => format!("{branch} -> origin · {}", failed.outcome()),
    };
    crate::audit::keep(
        Audit::new(
            Actor::Human,
            Act::ExternalWrite,
            "you",
            &place.shown(),
            "git_push",
            &outcome,
        )
        .on(&place.machine()),
    );
    if pushed.is_ok() {
        tracing::info!(folder = %place.shown(), machine = %place.machine(), branch = %branch, "pushed from the forge bar");
    }
    request.finish(pushed.is_ok());
    pushed.map_err(|failed| failed.why)
}

/// A folder for the chat to work in: absolute (`~/` is the home), there, and spelled as the
/// system resolves it.
pub(crate) fn checked_folder(path: &str) -> Result<String, String> {
    let path = path.trim().trim_matches('"');
    let path = match path.strip_prefix("~/").or_else(|| path.strip_prefix("~\\")) {
        Some(rest) => paths::home().join(rest),
        None if path == "~" => paths::home(),
        None => PathBuf::from(path),
    };
    if !path.is_absolute() || !path.is_dir() {
        return Err("That folder doesn't exist.".into());
    }
    let real = std::fs::canonicalize(&path).map_err(|_| "That folder doesn't exist.")?;
    Ok(paths::simplified(real).to_string_lossy().into_owned())
}

/// A typed or pasted folder, checked before the chat takes it.
#[tauri::command]
pub async fn chat_check_folder(app: AppHandle, path: String) -> Result<String, String> {
    checked_folder_of(&app, &path).await
}

/// [`checked_folder`], for a folder that may be inside a WSL distro (`\\wsl.localhost\…`): that
/// one is checked by the distro itself, through its bridge, and never read from this computer.
/// It comes back as the distro's `wslpath` spells it for Windows, so one folder has one name;
/// a folder on a mounted Windows drive comes back as its Windows path, and is then this
/// computer's own (docs/dev/wsl.md, D5 and Q9). A distro that is not connected is a sentence.
pub(crate) async fn checked_folder_of(app: &AppHandle, path: &str) -> Result<String, String> {
    use crate::machines::workspace;
    let typed = path.trim().trim_matches('"');
    if !workspace::in_a_distro(app, None, typed) {
        return checked_folder(path);
    }
    let place = workspace::place(app, None, typed).await?;
    let workspace::Place::Distro(distro) = &place else {
        return checked_folder(path);
    };
    let stat = workspace::stat(app, &place).await?;
    if stat.kind != "dir" {
        return Err("That folder doesn't exist.".into());
    }
    let spelled = workspace::to_windows(app, &distro.machine, vec![stat.real])
        .await?
        .pop()
        .flatten()
        .ok_or("That folder doesn't exist.")?;
    if workspace::drive_path(&spelled) {
        return checked_folder(&spelled);
    }
    Ok(spelled.trim_end_matches('\\').to_string())
}

/// The system's folder chooser, for where the chat works; none when cancelled.
#[tauri::command]
pub async fn chat_pick_folder(
    app: AppHandle,
    window: tauri::Webview,
    title: String,
) -> Result<Option<String>, String> {
    use std::sync::atomic::Ordering;
    use tauri_plugin_dialog::DialogExt;
    // Settings → Projects adds a project folder with it too.
    if !crate::runtime::card_host(&window) && window.label() != crate::SETTINGS {
        return Err("The folder chooser belongs to the chat and Settings.".into());
    }
    // One chooser at a time, shared with the file chooser.
    if super::drop_ops::PICKING.swap(true, Ordering::SeqCst) {
        return Ok(None);
    }
    let title: String = title.chars().filter(|c| !c.is_control()).take(80).collect();
    let dialog = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        dialog.dialog().file().set_title(title).blocking_pick_folder()
    })
    .await
    .ok()
    .flatten();
    super::drop_ops::PICKING.store(false, Ordering::SeqCst);
    let Some(picked) = picked.and_then(|p| p.into_path().ok()) else {
        return Ok(None);
    };
    let picked = picked.to_string_lossy().into_owned();
    // A folder picked inside a WSL distro that cannot be asked says why; any other folder that
    // does not check is no choice, as before.
    if crate::machines::workspace::in_a_distro(&app, None, &picked) {
        return checked_folder_of(&app, &picked).await.map(Some);
    }
    Ok(checked_folder(&picked).ok())
}

/// The skills a Claude Code conversation started with your setup can run (t3code's *skills in the
/// slash menu*): `~/.claude/skills/*/SKILL.md`, then the folder's own `.claude/skills`. Reads
/// only, each file bounded; a name the CLI could not take is left out. For a folder in a WSL
/// distro, the distro's own, read there by its bridge (docs/dev/wsl.md, D14): its CLI runs there.
#[tauri::command]
pub async fn chat_skills(app: AppHandle, folder: Option<String>) -> Result<Vec<Skill>, String> {
    if let Some(spelled) = folder.as_deref()
        && crate::machines::workspace::in_a_distro(&app, None, spelled)
    {
        return crate::machines::chat::skills(&app, spelled).await;
    }
    let folder = folder
        .as_deref()
        .and_then(|f| checked_folder(f).ok())
        .map(PathBuf::from);
    let dirs = vults_agents::skills::dirs(&paths::home(), folder.as_deref());
    tauri::async_runtime::spawn_blocking(move || vults_agents::skills::read(&dirs))
        .await
        .map_err(|e| e.to_string())
}

/// The folders the chat last worked in, newest first, those still there. A folder inside a WSL
/// distro stays listed without being looked at: looking would start a stopped distro, and it is
/// checked when it is chosen (docs/dev/wsl.md, D6).
#[tauri::command]
pub async fn chat_recent_folders(app: AppHandle) -> Result<Vec<String>, String> {
    let saved = super::store(|s| s.conversations(200)).await?;
    let mut seen = std::collections::HashSet::new();
    let chat_dir = paths::chat_dir();
    Ok(saved
        .into_iter()
        .map(|c| c.folder)
        .filter(|f| {
            !f.is_empty()
                && Path::new(f) != chat_dir
                && seen.insert(f.clone())
                && (crate::machines::workspace::in_a_distro(&app, None, f) || Path::new(f).is_dir())
        })
        .take(10)
        .collect())
}
