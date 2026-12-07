//! Restoring a checkpoint's files in an isolated worktree, after saving the current ones to the
//! conversation's undo ref.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use super::{
    CHECKPOINTS_DIR, ScratchGuard, canonical_top, capture_into, checkpoint_undo_ref, common_dir,
    listed_paths, read_tree_entries, ref_conversation, resolve_tree_oid, run_git_env, safe_rel_path,
    valid_checkpoint_ref,
};

fn prune_empty_parents(top: &Path, file: &Path) {
    let mut cur = file.parent();
    while let Some(dir) = cur {
        if dir == top {
            break;
        }
        if std::fs::remove_dir(dir).is_err() {
            break;
        }
        cur = dir.parent();
    }
}

fn rel_of(top: &Path, full: &Path) -> String {
    full.strip_prefix(top)
        .unwrap_or(full)
        .components()
        .map(|c| c.as_os_str().to_string_lossy())
        .collect::<Vec<_>>()
        .join("/")
}

fn unsaved(rel: &str) -> String {
    format!(
        "Rewind would remove {rel}, which is ignored or was never saved in a checkpoint. Move it out of the way and try again."
    )
}

/// Every file under `dir` must be one a checkpoint saves (`listed`): an ignored or unlisted one
/// (build output, a nested repository, a submodule's checkout) would be lost for good.
fn guard_dir(top: &Path, dir: &Path, listed: &BTreeSet<String>) -> Result<(), String> {
    let mut stack = vec![dir.to_path_buf()];
    while let Some(cur) = stack.pop() {
        let entries =
            std::fs::read_dir(&cur).map_err(|e| format!("Could not read {}: {e}", cur.display()))?;
        for entry in entries.flatten() {
            let path = entry.path();
            let meta = std::fs::symlink_metadata(&path)
                .map_err(|e| format!("Could not inspect {}: {e}", path.display()))?;
            if meta.is_dir() {
                stack.push(path);
                continue;
            }
            let rel = rel_of(top, &path);
            if !listed.contains(&rel) {
                return Err(unsaved(&rel));
            }
        }
    }
    Ok(())
}

/// Restores tracked and non-ignored untracked files in `cwd` to match `ref_name`'s tree, without
/// touching `.git/index`, ignored files or submodules. The current files are saved first to
/// [`checkpoint_undo_ref`], so the rewind can itself be rewound.
pub fn checkpoint_restore_files(cwd: &Path, ref_name: &str) -> Result<(), String> {
    valid_checkpoint_ref(ref_name)?;
    let conversation = ref_conversation(ref_name).ok_or("Invalid checkpoint reference.")?;
    let top = canonical_top(cwd)?;
    // Resolved before the undo capture below, which may overwrite this very ref.
    let tree_oid = resolve_tree_oid(&top, ref_name)?;
    let listed = listed_paths(&top)?;
    let (entries, gitlinks) = read_tree_entries(&top, &tree_oid)?;

    // Everything is checked before anything changes on disk.
    let mut dirs: Vec<PathBuf> = Vec::new();
    for rel in entries.keys() {
        if !safe_rel_path(rel) {
            return Err("Checkpoint contains an unsafe path.".into());
        }
        let full = top.join(rel);
        match std::fs::symlink_metadata(&full) {
            Ok(m) if m.is_dir() => {
                guard_dir(&top, &full, &listed)?;
                dirs.push(full.clone());
            }
            Ok(_) if !listed.contains(rel) => return Err(unsaved(rel)),
            _ => {}
        }
        let mut ancestor = full.parent();
        while let Some(p) = ancestor {
            if p == top {
                break;
            }
            if std::fs::symlink_metadata(p).is_ok_and(|m| !m.is_dir()) && !listed.contains(&rel_of(&top, p)) {
                return Err(unsaved(&rel_of(&top, p)));
            }
            ancestor = p.parent();
        }
    }

    capture_into(
        &top,
        checkpoint_undo_ref(conversation),
        &format!("{conversation}-undo"),
    )?
    .ok_or_else(|| {
        "Could not save the current files before rewinding: the repository has too many files.".to_string()
    })?;

    // Listed files the checkpoint does not have go; ancestors in the way of a target path are
    // among them (a tree cannot hold both a file and a folder at one path).
    for rel in listed
        .iter()
        .filter(|r| safe_rel_path(r) && !entries.contains_key(*r) && !gitlinks.contains(*r))
    {
        let full = top.join(rel);
        if std::fs::symlink_metadata(&full).is_ok_and(|m| !m.is_dir()) {
            let _ = std::fs::remove_file(&full);
            prune_empty_parents(&top, &full);
        }
    }
    for dir in dirs {
        match std::fs::remove_dir_all(&dir) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("Could not replace directory {}: {e}", rel_of(&top, &dir))),
        }
    }

    if !entries.is_empty() {
        let checkpoints_dir = common_dir(&top)?.join(CHECKPOINTS_DIR);
        std::fs::create_dir_all(&checkpoints_dir)
            .map_err(|e| format!("Could not prepare checkpoint directory: {e}"))?;
        let idx_path = checkpoints_dir.join(format!("idx-restore-{}", std::process::id()));
        let _ = std::fs::remove_file(&idx_path);
        let _guard = ScratchGuard(idx_path.clone());
        run_git_env(&top, &["read-tree", &tree_oid], Some(&idx_path), &[])?;
        if !gitlinks.is_empty() {
            // Out of the scratch index, so checkout-index never touches a submodule's folder.
            let mut args = vec!["update-index", "--force-remove", "--"];
            args.extend(gitlinks.iter().map(String::as_str));
            run_git_env(&top, &args, Some(&idx_path), &[])?;
        }
        run_git_env(&top, &["checkout-index", "-a", "-f"], Some(&idx_path), &[])?;
    }
    Ok(())
}
