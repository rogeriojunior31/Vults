//! A worktree per conversation (section 4, step 8): the chat starts a conversation in a new
//! `git worktree` beside the repository, after showing where it goes and on which branch, and
//! offers to remove it with the conversation. Only worktrees Vults made are ever offered.

use std::path::{Path, PathBuf};

use tauri::AppHandle;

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

fn project(folder: &str) -> Result<PathBuf, String> {
    let dir = PathBuf::from(folder);
    if dir.is_absolute() && dir.is_dir() {
        Ok(dir)
    } else {
        Err("The conversation has no project folder.".into())
    }
}

/// The key a worktree is recorded under: its path without a trailing separator.
pub fn key(path: &Path) -> String {
    path.to_string_lossy().trim_end_matches(['/', '\\']).to_string()
}

/// Where a worktree of `folder`'s repository would go, and its branch; nothing is written.
#[tauri::command]
pub async fn chat_worktree_plan(window: tauri::Webview, folder: String) -> Result<Plan, String> {
    host(&window)?;
    let dir = project(&folder)?;
    let plan = tauri::async_runtime::spawn_blocking(move || vults_workspace::worktree_plan(&dir))
        .await
        .map_err(|_| "The repository could not be read.".to_string())??;
    Ok(Plan {
        path: plan.path.to_string_lossy().into_owned(),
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
    let dir = project(&folder)?;
    let target = PathBuf::from(&path);
    let made = target.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = vults_workspace::worktree_add(&dir, &made, &branch);
        if result.is_ok() {
            tracing::info!(folder = %made.display(), branch = %branch, "worktree made for a conversation");
        }
        result
    })
    .await
    .map_err(|_| "git could not be started.".to_string())??;
    let recorded = key(&target);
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
    if dir.is_dir() {
        let gone = dir.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let result = vults_workspace::worktree_remove(&gone);
            if result.is_ok() {
                tracing::info!(folder = %gone.display(), "worktree removed with its conversation");
            }
            result
        })
        .await
        .map_err(|_| "git could not be started.".to_string())??;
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
