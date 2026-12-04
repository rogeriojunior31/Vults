//! Save a proposed Markdown plan into the active project folder safely.

use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Component, Path, PathBuf};

use serde::Serialize;
use tauri::AppHandle;

use crate::paths;

use super::workspace_ops::checked_folder;

const MAX_PLAN_BYTES: usize = 1_048_576;
const MAX_FILENAME_CHARS: usize = 240;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SavedPlan {
    pub path: String,
    pub relative_path: String,
}

fn validate_relative_plan_path(raw: &str) -> Result<(PathBuf, String), String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Enter a file name for the plan.".into());
    }
    if trimmed.chars().count() > MAX_FILENAME_CHARS || trimmed.chars().any(char::is_control) {
        return Err("Plan file name is invalid.".into());
    }
    if trimmed.starts_with(['/', '\\']) || trimmed.contains(':') {
        return Err("Plan file path must stay inside the project folder.".into());
    }
    let normalized = trimmed.replace('\\', "/");
    let parts: Vec<&str> = normalized.split('/').collect();
    if parts
        .iter()
        .any(|p| p.is_empty() || *p == "." || *p == ".." || p.eq_ignore_ascii_case(".git"))
    {
        return Err("Plan file path must stay inside the project folder.".into());
    }
    let rel = Path::new(&normalized);
    if rel.is_absolute() || !rel.components().all(|c| matches!(c, Component::Normal(_))) {
        return Err("Plan file path must stay inside the project folder.".into());
    }
    let ext_ok = rel
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("md"));
    if !ext_ok || rel.file_stem().and_then(|s| s.to_str()).is_none_or(str::is_empty) {
        return Err("Plan file name must end with .md.".into());
    }
    Ok((rel.to_path_buf(), parts.join("/")))
}

fn check_no_symlink_ancestors(root: &Path, target: &Path) -> Result<(), String> {
    let rel = target
        .strip_prefix(root)
        .map_err(|_| "Plan file path must stay inside the project folder.".to_string())?;
    let mut cur = root.to_path_buf();
    let mut deepest_existing = root.to_path_buf();
    for component in rel.components() {
        cur.push(component);
        match std::fs::symlink_metadata(&cur) {
            Ok(meta) => {
                if meta.file_type().is_symlink() {
                    return Err("Refusing to write through a symbolic link.".into());
                }
                if meta.is_dir() {
                    deepest_existing = cur.clone();
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => break,
            Err(e) => return Err(format!("Could not inspect target path: {e}")),
        }
    }
    let canonical_existing = std::fs::canonicalize(&deepest_existing)
        .map_err(|_| "Could not verify project folder boundary.".to_string())?;
    if !canonical_existing.starts_with(root) {
        return Err("Plan file path must stay inside the project folder.".into());
    }
    Ok(())
}

pub(crate) fn save_plan_to_folder(
    folder: &Path,
    filename: &str,
    content: &str,
    overwrite: bool,
) -> Result<SavedPlan, String> {
    if content.trim().is_empty() {
        return Err("The proposed plan is empty.".into());
    }
    if content.len() > MAX_PLAN_BYTES {
        return Err("The proposed plan is too large to save.".into());
    }
    if !folder.is_absolute() || !folder.is_dir() {
        return Err("Choose a project folder before saving a plan.".into());
    }
    let root = std::fs::canonicalize(folder).map_err(|_| "That folder doesn't exist.")?;
    let (rel, relative_path) = validate_relative_plan_path(filename)?;
    let target = root.join(&rel);
    check_no_symlink_ancestors(&root, &target)?;

    match std::fs::symlink_metadata(&target) {
        Ok(meta) => {
            if meta.file_type().is_symlink() || meta.is_dir() {
                return Err("Refusing to overwrite a directory or symbolic link.".into());
            }
            if !overwrite {
                return Err(format!(
                    "A file already exists at {relative_path}. Confirm overwrite to replace it."
                ));
            }
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(format!("Could not check existing file: {e}")),
    }

    let parent = target
        .parent()
        .ok_or_else(|| "Invalid plan target path.".to_string())?;
    std::fs::create_dir_all(parent).map_err(|e| format!("Could not create plan folder: {e}"))?;
    check_no_symlink_ancestors(&root, &target)?;

    let mut file = if overwrite {
        OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .open(&target)
    } else {
        OpenOptions::new().write(true).create_new(true).open(&target)
    }
    .map_err(|e| format!("Could not save plan: {e}"))?;
    file.write_all(content.as_bytes())
        .map_err(|e| format!("Could not write plan: {e}"))?;
    let _ = file.sync_all();

    Ok(SavedPlan {
        path: paths::simplified(target).to_string_lossy().into_owned(),
        relative_path,
    })
}

/// Saves a proposed Markdown plan into `<project>/<filename>` after path-traversal and overwrite checks.
#[tauri::command]
pub async fn chat_save_plan(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    filename: String,
    content: String,
    overwrite: Option<bool>,
) -> Result<SavedPlan, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Plans can only be saved from Chat.".into());
    }
    if crate::machines::workspace::in_a_distro(&app, None, folder.trim()) {
        return Err(
            "Saving plans directly to a WSL distro folder is not supported yet; copy the Markdown instead."
                .into(),
        );
    }
    let resolved = checked_folder(&folder)?;
    let dir = PathBuf::from(&resolved);
    if dir == paths::chat_dir() {
        return Err("Choose a project folder before saving a plan.".into());
    }
    let overwrite = overwrite.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || save_plan_to_folder(&dir, &filename, &content, overwrite))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_project(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-save-plan-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn saves_plan_inside_project_and_refuses_overwrite_without_confirmation() {
        let project = temp_project("happy");
        let saved =
            save_plan_to_folder(&project, "docs/plans/fix-auth.md", "# Plan\n\nStep 1\n", false).unwrap();
        assert_eq!(saved.relative_path, "docs/plans/fix-auth.md");
        assert_eq!(
            std::fs::read_to_string(project.join("docs/plans/fix-auth.md")).unwrap(),
            "# Plan\n\nStep 1\n"
        );

        let err = save_plan_to_folder(&project, "docs/plans/fix-auth.md", "# Updated\n", false).unwrap_err();
        assert!(err.contains("already exists"), "{err}");
        assert_eq!(
            std::fs::read_to_string(project.join("docs/plans/fix-auth.md")).unwrap(),
            "# Plan\n\nStep 1\n"
        );

        let overwritten =
            save_plan_to_folder(&project, "docs/plans/fix-auth.md", "# Updated\n", true).unwrap();
        assert_eq!(overwritten.relative_path, "docs/plans/fix-auth.md");
        assert_eq!(
            std::fs::read_to_string(project.join("docs/plans/fix-auth.md")).unwrap(),
            "# Updated\n"
        );
        let _ = std::fs::remove_dir_all(&project);
    }

    #[test]
    fn refuses_path_traversal_and_unsafe_paths() {
        let project = temp_project("traversal");
        for bad in [
            "",
            "   ",
            "../outside.md",
            "docs/../../outside.md",
            "/etc/passwd.md",
            "C:\\temp\\plan.md",
            "docs/.git/hooks/pre-commit.md",
            "docs/plans/notes.txt",
            ".md",
            "docs//plan.md",
        ] {
            assert!(
                save_plan_to_folder(&project, bad, "# Plan", false).is_err(),
                "expected refusal for {bad:?}"
            );
        }
        let _ = std::fs::remove_dir_all(&project);
    }
}
