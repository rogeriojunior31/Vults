//! A worktree per conversation (section 4, step 8): the chat starts a conversation in a new
//! `git worktree` beside the repository, after showing where it goes and on which branch, and
//! offers to remove it with the conversation. Only worktrees Vults made are ever offered.

use std::path::{Path, PathBuf};

use tauri::AppHandle;

use crate::machines::workspace;
use crate::settings;

/// A new worktree, as the chat shows it before it is made.
#[derive(serde::Serialize)]
pub struct Plan {
    path: String,
    branch: String,
    base: Option<String>,
}

fn host(window: &tauri::Webview) -> Result<(), String> {
    if crate::runtime::card_host(window) {
        Ok(())
    } else {
        Err("Worktrees are made from the island or Nest.".into())
    }
}

/// The conversation's folder, where it is (this computer, or a WSL distro by its network path).
async fn project(app: &AppHandle, folder: &str) -> Result<workspace::Place, String> {
    workspace::chat_place(app, None, Some(folder.to_string()))
        .await?
        .ok_or_else(|| "The conversation has no project folder.".to_string())
}

/// The key a worktree is recorded under: its path without a trailing separator.
pub fn key(path: &Path) -> String {
    path.to_string_lossy().trim_end_matches(['/', '\\']).to_string()
}

/// Where a worktree of `folder`'s repository would go, and its branch; nothing is written.
#[tauri::command]
pub async fn chat_worktree_plan(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
) -> Result<Plan, String> {
    host(&window)?;
    let place = project(&app, &folder).await?;
    let (path, plan) = workspace::worktree_plan(&app, &place).await?;
    Ok(Plan {
        path,
        branch: plan.branch,
        base: plan.base,
    })
}

/// Makes the worktree the plan showed, on the user's click, and records it as Vults's own. Its
/// folder, where the new conversation works.
#[tauri::command]
pub async fn chat_worktree_add(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    path: String,
    branch: String,
) -> Result<String, String> {
    host(&window)?;
    let place = project(&app, &folder).await?;
    workspace::worktree_add(&app, &place, &path, &branch)
        .await
        .map_err(|failed| failed.why)?;
    tracing::info!(folder = %path, machine = %place.machine(), branch = %branch, "worktree made for a conversation");
    // As the conversation spells folders: a distro's worktree is recorded by its network path,
    // which names its distro.
    let recorded = key(Path::new(&path));
    settings::edit(&app, |s| {
        s.chat_worktrees.insert(recorded.clone());
    })?;
    Ok(recorded)
}

/// Whether any of `folders` is `dir` or inside it, compared by path components.
fn in_use<'a>(mut folders: impl Iterator<Item = &'a str>, dir: &Path) -> bool {
    folders.any(|f| !f.is_empty() && Path::new(f.trim_end_matches(['/', '\\'])).starts_with(dir))
}

/// The worktrees Vults made, as recorded.
pub fn worktrees(app: &AppHandle) -> std::collections::BTreeSet<String> {
    use tauri::Manager;
    let state = app.state::<settings::SettingsState>();
    state
        .0
        .lock()
        .map(|s| s.chat_worktrees.clone())
        .unwrap_or_default()
}

/// Removes a worktree Vults made, on the user's click: only one it recorded, with no turn running
/// in it and nothing uncommitted (otherwise it says so and keeps it). Its branch stays.
#[tauri::command]
pub async fn chat_worktree_remove(
    app: AppHandle,
    window: tauri::Webview,
    path: String,
) -> Result<(), String> {
    host(&window)?;
    let recorded = key(Path::new(&path));
    if !worktrees(&app).contains(&recorded) {
        return Err("Vults did not make that worktree, so it never removes it.".into());
    }
    let dir = PathBuf::from(&recorded);
    if crate::chat::busy_in(&app, &dir) {
        return Err("A conversation is working in that worktree: wait for its reply to end.".into());
    }
    // Offered after its own conversation is gone: one left there (a subfolder included) keeps it.
    let folders: Vec<String> = crate::chat::store(|s| s.conversations(u32::MAX))
        .await?
        .into_iter()
        .map(|c| c.folder)
        .collect();
    if in_use(folders.iter().map(String::as_str), &dir) {
        return Err("Another conversation still works in that worktree, so it stays.".into());
    }
    // Where the worktree is: a distro's is asked of the distro, never read from here.
    let place = workspace::place(&app, None, &recorded).await?;
    let there = match &place {
        workspace::Place::Local(dir) => dir.is_dir(),
        workspace::Place::Distro(_) => workspace::stat(&app, &place).await?.kind == "dir",
    };
    if there {
        workspace::worktree_remove(&app, &place)
            .await
            .map_err(|failed| failed.why)?;
        tracing::info!(folder = %recorded, machine = %place.machine(), "worktree removed with its conversation");
    }
    // Gone already (removed by hand): only the record goes.
    settings::edit(&app, |s| {
        s.chat_worktrees.remove(&recorded);
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_worktree_is_in_use_by_a_conversation_in_it_or_below_it() {
        let dir = std::env::temp_dir().join("repo-k3x9qa");
        let at = |p: &Path| p.to_string_lossy().into_owned();
        assert!(in_use([at(&dir)].iter().map(String::as_str), &dir));
        assert!(in_use([at(&dir.join("src"))].iter().map(String::as_str), &dir));
        assert!(in_use(
            [format!("{}/", at(&dir))].iter().map(String::as_str),
            &dir
        ));
        // A sibling whose name starts the same is another folder.
        let sibling = at(&dir.with_file_name("repo-k3x9qa2"));
        assert!(!in_use([sibling, String::new()].iter().map(String::as_str), &dir));
    }
}
