//! Per-project chat instructions and user-defined terminal actions.

use serde::{Deserialize, Serialize};
use tauri::AppHandle;

/// Instructions for a project, at most this many characters.
pub const INSTRUCTIONS_MAX: usize = 4000;

/// A folder's key for its instructions and actions, without a trailing separator: for a folder in
/// a linked worktree, its repository's main checkout, so every worktree shares them. Runs git.
pub fn project_key(folder: &str) -> String {
    let trimmed = folder.trim_end_matches(['/', '\\']);
    if trimmed.is_empty() {
        return String::new();
    }
    vults_workspace::project_root(std::path::Path::new(trimmed))
        .to_string_lossy()
        .trim_end_matches(['/', '\\'])
        .to_string()
}

/// [`project_key`] off the async runtime: git may take a moment. A folder inside a WSL distro is
/// keyed by the distro itself (`machines::workspace::project_key`): this computer's git never
/// reads it, and a folder on a mounted Windows drive keys as its Windows path, so it is the
/// Windows project (docs/dev/wsl.md, Q9).
pub async fn project_key_of(app: &AppHandle, folder: String) -> String {
    if let Some(key) = crate::machines::workspace::project_key(app, &folder).await {
        return key;
    }
    let fallback = folder.trim_end_matches(['/', '\\']).to_string();
    tauri::async_runtime::spawn_blocking(move || project_key(&folder))
        .await
        .unwrap_or(fallback)
}

/// The user's instructions for Zeca under a [`project_key`], when they wrote some. Reads the
/// project record (blocking).
pub fn project_instructions_at(_app: &AppHandle, key: &str) -> Option<String> {
    crate::projects::record(key)?
        .instructions
        .filter(|t| !t.trim().is_empty())
}

/// The user's instructions for Zeca in `folder`, when they wrote some. Runs git, where the folder
/// is.
pub async fn project_instructions(app: &AppHandle, folder: &str) -> Option<String> {
    let key = project_key_of(app, folder.to_string()).await;
    crate::projects::record_of(key)
        .await?
        .instructions
        .filter(|t| !t.trim().is_empty())
}

/// [`project_instructions`] from code that is not async (a conversation being reopened). Runs
/// git here for a folder of this computer, as it always did; a WSL distro's folder is asked of
/// its distro, which this waits for.
pub fn project_instructions_blocking(app: &AppHandle, folder: &str) -> Option<String> {
    if !crate::machines::workspace::in_a_distro(app, None, folder) {
        return project_instructions_at(app, &project_key(folder));
    }
    let key = tokio::task::block_in_place(|| {
        tauri::async_runtime::block_on(project_key_of(app, folder.to_string()))
    });
    project_instructions_at(app, &key)
}

/// A folder's instructions as the Project tab shows them, with the folder they are kept under.
#[derive(Serialize)]
pub struct ProjectNotes {
    text: String,
    root: String,
}

/// The Nest's Project tab: a folder's instructions for Zeca.
#[tauri::command]
pub async fn chat_project_instructions(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
) -> Result<ProjectNotes, String> {
    if window.label() != crate::NEST {
        return Err("Project instructions are read from the Nest.".into());
    }
    let root = project_key_of(&app, folder).await;
    let text = crate::projects::record_of(root.clone())
        .await
        .and_then(|r| r.instructions)
        .unwrap_or_default();
    Ok(ProjectNotes { text, root })
}

/// Saves a folder's instructions for Zeca; empty forgets them. They apply from the next
/// conversation there (a conversation's context is fixed when it starts).
#[tauri::command]
pub async fn set_chat_project_instructions(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    text: String,
) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("Project instructions are written from the Nest.".into());
    }
    let folder = project_key_of(&app, folder).await;
    if folder.is_empty() || !std::path::Path::new(&folder).is_absolute() {
        return Err("Choose the conversation's folder first.".into());
    }
    let text = text.trim().to_string();
    if text.chars().count() > INSTRUCTIONS_MAX {
        return Err(format!(
            "Keep the instructions under {INSTRUCTIONS_MAX} characters."
        ));
    }
    crate::projects::set(
        folder,
        vec![(vults_store::projects::Field::Instructions, Some(text))],
    )
    .await
}

/// One of a project's actions: what the button says, and the shell line it runs in a terminal.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct ProjectAction {
    pub name: String,
    pub command: String,
    /// A line icon's name from the UI's set; the UI draws a terminal for one it does not know.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
}

// The UI translates these limits' messages word for word (ui/src/surfaces/nest/project-actions.ts).
pub const ACTIONS_MAX: usize = 12;
pub const ACTION_NAME_MAX: usize = 40;
pub const ACTION_COMMAND_MAX: usize = 1000;

/// A project's actions as they may be kept: trimmed, bounded, single-line, each name once (a run
/// names its action).
pub fn check_actions(actions: Vec<ProjectAction>) -> Result<Vec<ProjectAction>, String> {
    if actions.len() > ACTIONS_MAX {
        return Err("Keep at most 12 actions.".into());
    }
    let mut out: Vec<ProjectAction> = Vec::with_capacity(actions.len());
    for a in actions {
        let name = a.name.trim().to_string();
        let command = a.command.trim().to_string();
        if name.is_empty() || command.is_empty() {
            return Err("Each action needs a name and a command.".into());
        }
        if name.chars().count() > ACTION_NAME_MAX {
            return Err("Keep each action's name under 40 characters.".into());
        }
        if command.chars().count() > ACTION_COMMAND_MAX {
            return Err("Keep each command under 1,000 characters.".into());
        }
        if name.chars().chain(command.chars()).any(char::is_control) {
            return Err("An action is one line, with no control characters.".into());
        }
        let icon = a.icon.map(|i| i.trim().to_string()).filter(|i| !i.is_empty());
        if icon
            .as_deref()
            .is_some_and(|i| i.len() > 32 || !i.chars().all(|c| c.is_ascii_alphanumeric()))
        {
            return Err("That icon is not known.".into());
        }
        if out.iter().any(|o| o.name.to_lowercase() == name.to_lowercase()) {
            return Err("Two actions have the same name.".into());
        }
        out.push(ProjectAction { name, command, icon });
    }
    Ok(out)
}

/// The actions kept under a [`project_key`], in its project record.
async fn project_actions(key: String) -> Vec<ProjectAction> {
    crate::projects::actions(crate::projects::record_of(key).await.as_ref())
}

/// The Nest's Project tab and the Chat's bar: a folder's actions.
#[tauri::command]
pub async fn chat_project_actions(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
) -> Result<Vec<ProjectAction>, String> {
    if window.label() != crate::NEST {
        return Err("Project actions are read from the Nest.".into());
    }
    Ok(project_actions(project_key_of(&app, folder).await).await)
}

/// What `.vults/actions.json` says, checked as kept actions are: `{"actions":[{name, command,
/// icon?}]}`. Unknown fields are refused, so a file never carries more than the diff shows.
pub fn proposed_actions(text: &str) -> Result<Vec<ProjectAction>, String> {
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct One {
        name: String,
        command: String,
        #[serde(default)]
        icon: Option<String>,
    }
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct File {
        actions: Vec<One>,
    }
    let file: File = serde_json::from_str(text).map_err(|_| "invalid".to_string())?;
    check_actions(
        file.actions
            .into_iter()
            .map(|a| ProjectAction {
                name: a.name,
                command: a.command,
                icon: a.icon,
            })
            .collect(),
    )
}

/// The actions the folder's repository proposes in `.vults/actions.json` (section 4): read and
/// checked, never kept or run here. The Project tab shows them as a diff against the user's own,
/// and only a click there saves them, through [`set_chat_project_actions`]. None with no file.
#[tauri::command]
pub async fn chat_project_actions_file(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
) -> Result<Option<Vec<ProjectAction>>, String> {
    if window.label() != crate::NEST {
        return Err("Project actions are read from the Nest.".into());
    }
    use crate::machines::workspace;
    // Read where the folder is: a WSL distro's file is read in the distro.
    let place = workspace::place(&app, None, &folder).await?;
    if place.local().is_some_and(|dir| !dir.is_absolute()) {
        return Ok(None);
    }
    match workspace::actions_file(&app, &place).await? {
        Some(text) => proposed_actions(&text).map(Some),
        None => Ok(None),
    }
}

/// Saves a folder's actions; an empty list forgets them. Saving runs nothing.
#[tauri::command]
pub async fn set_chat_project_actions(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    actions: Vec<ProjectAction>,
) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("Project actions are written from the Nest.".into());
    }
    let folder = project_key_of(&app, folder).await;
    if folder.is_empty() || !std::path::Path::new(&folder).is_absolute() {
        return Err("Choose the conversation's folder first.".into());
    }
    let actions = check_actions(actions)?;
    let json = if actions.is_empty() {
        None
    } else {
        Some(serde_json::to_string(&actions).map_err(|e| e.to_string())?)
    };
    crate::projects::set(folder, vec![(vults_store::projects::Field::Actions, json)]).await
}

/// The kept action named `name`, if it still runs exactly the line the user was shown.
pub(crate) fn action_to_run<'a>(
    kept: &'a [ProjectAction],
    name: &str,
    shown: &str,
) -> Result<&'a ProjectAction, String> {
    let action = kept
        .iter()
        .find(|a| a.name == name)
        .ok_or("That action is gone.")?;
    if action.command != shown {
        return Err("The action changed since it was shown. Look at it again.".into());
    }
    Ok(action)
}

/// Runs a project action on the user's click: a terminal opens in the folder with the line it
/// was shown, so it runs in plain sight and its output stays there. Vults reads none of it.
#[tauri::command]
pub async fn chat_project_action_run(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    name: String,
    command: String,
) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("Project actions run from the Nest.".into());
    }
    // Kept under the repository's main checkout, run where the conversation works (its worktree).
    let dir = folder.trim_end_matches(['/', '\\']).to_string();
    let kept = project_actions(project_key_of(&app, folder).await).await;
    let action = action_to_run(&kept, &name, &command)?;
    // A folder inside a WSL distro: a terminal of that distro, in the folder as the distro
    // names it, on the same click after the same line was shown (docs/dev/wsl.md, E10). A
    // terminal of this computer would run the line on Windows.
    if let Some((machine, there)) =
        crate::machines::chat::machine_of(&app, std::path::Path::new(&dir)).await?
    {
        return crate::machines::chat::run_in_terminal(&app, &machine, Some(&there), &action.command).await;
    }
    vults_platform::terminal::run_in(std::path::Path::new(&dir), &action.command)
}
