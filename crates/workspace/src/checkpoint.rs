//! Hidden-ref Git checkpoints (`refs/vults/checkpoints/<conversation_id>/<turn_seq>-<before|after>`)
//! and isolated-worktree file restoration (`RestoreSafety`).
//!
//! Uses only hardened `git` CLI invocations (no `gix` dependency, keeping static `musl` `vults-wsl`
//! intact), never writes `.git/index`, never creates commits on `HEAD` or user branches, and
//! disables hooks, fsmonitor, prompts, and GPG signing.

use std::collections::{BTreeMap, BTreeSet};
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant, SystemTime};

use crate::git::{GIT_TIMEOUT, MAX_FILES, git, program, top, worktrees};

/// Folder inside `<git-common-dir>` holding temporary scratch index files.
const CHECKPOINTS_DIR: &str = "vults-checkpoints";
/// Prefix for scratch index files created by [`checkpoint_capture`].
const SCRATCH_PREFIX: &str = "idx-";
/// Scratch index files idle longer than 14 days are removed on capture.
const STALE_INDEX_AGE: Duration = Duration::from_secs(14 * 24 * 60 * 60);
/// Ref namespace for hidden checkpoints.
pub const REF_PREFIX: &str = "refs/vults/checkpoints/";

/// Which boundary of a chat turn a checkpoint captures.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CheckpointStage {
    Before,
    After,
}

impl CheckpointStage {
    fn as_str(self) -> &'static str {
        match self {
            Self::Before => "before",
            Self::After => "after",
        }
    }
}

/// A recorded hidden-ref checkpoint for a conversation turn.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Checkpoint {
    pub ref_name: String,
    pub oid: String,
    pub clean_head: bool,
}

/// Whether rewinding can safely restore files on disk, or must stay conversation-only.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RestoreSafety {
    ConversationOnly { reason: String },
    ConversationAndFiles,
}

struct ScratchGuard(PathBuf);

impl Drop for ScratchGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

/// Runs hardened `git` with optional `GIT_INDEX_FILE` and extra environment variables, capturing
/// stdout + tail stderr on failure.
fn run_git_env(
    dir: &Path,
    args: &[&str],
    index_file: Option<&Path>,
    extra_env: &[(&str, &str)],
) -> Result<String, String> {
    let mut cmd = Command::new(program());
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut cmd, 0x0800_0000);
    cmd.arg("-C")
        .arg(dir)
        .args([
            "-c",
            "core.fsmonitor=false",
            "-c",
            "core.hooksPath=/dev/null",
            "-c",
            "commit.gpgsign=false",
        ])
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_NO_LAZY_FETCH", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(idx) = index_file {
        cmd.env("GIT_INDEX_FILE", idx);
    }
    for (k, v) in extra_env {
        cmd.env(k, v);
    }
    let mut child = cmd.spawn().map_err(|_| "git could not be started.".to_string())?;
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let out_reader = std::thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(mut s) = stdout {
            let _ = s.by_ref().take(32 * 1024 * 1024).read_to_end(&mut buf);
        }
        buf
    });
    let err_reader = std::thread::spawn(move || {
        let mut buf = String::new();
        if let Some(mut e) = stderr {
            let _ = e.by_ref().take(64 * 1024).read_to_string(&mut buf);
        }
        buf
    });
    let deadline = Instant::now() + GIT_TIMEOUT;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(10)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("git took too long and was stopped.".into());
            }
        }
    };
    let out = out_reader.join().unwrap_or_default();
    let err = err_reader.join().unwrap_or_default();
    if status.success() {
        return Ok(String::from_utf8_lossy(&out).into_owned());
    }
    let tail: Vec<&str> = err.lines().filter(|l| !l.trim().is_empty()).collect();
    let msg = tail[tail.len().saturating_sub(4)..].join("\n");
    Err(if msg.is_empty() {
        format!("git {} failed.", args.first().copied().unwrap_or("command"))
    } else {
        msg
    })
}

fn common_dir(top: &Path) -> Result<PathBuf, String> {
    let raw = git(top, &["rev-parse", "--git-common-dir"])
        .ok_or_else(|| "Could not locate the repository git directory.".to_string())?;
    let p = PathBuf::from(raw.trim());
    Ok(if p.is_relative() { top.join(p) } else { p })
}

/// Removes scratch index files under `checkpoints_dir` whose modification time is older than
/// `max_age` relative to `now`.
pub fn cleanup_stale_scratch_indexes(checkpoints_dir: &Path, now: SystemTime, max_age: Duration) {
    let Ok(entries) = std::fs::read_dir(checkpoints_dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !name.starts_with(SCRATCH_PREFIX) {
            continue;
        }
        let Ok(meta) = std::fs::symlink_metadata(&path) else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        if let Ok(modified) = meta.modified()
            && now.duration_since(modified).is_ok_and(|age| age > max_age)
        {
            let _ = std::fs::remove_file(&path);
        }
    }
}

fn valid_checkpoint_ref(ref_name: &str) -> Result<(), String> {
    if !ref_name.starts_with(REF_PREFIX)
        || ref_name.len() <= REF_PREFIX.len()
        || ref_name.len() > 256
        || ref_name.contains("..")
        || ref_name.ends_with('/')
        || ref_name.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return Err("Invalid checkpoint reference.".into());
    }
    Ok(())
}

fn resolve_tree_oid(top: &Path, rev: &str) -> Result<String, String> {
    let oid = git(
        top,
        &["rev-parse", "--verify", "--quiet", &format!("{rev}^{{tree}}")],
    )
    .ok_or_else(|| "That checkpoint no longer exists in this repository.".to_string())?;
    let oid = oid.trim().to_string();
    if oid.is_empty() || !oid.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Invalid checkpoint tree object.".into());
    }
    Ok(oid)
}

fn safe_rel_path(rel: &str) -> bool {
    !rel.is_empty()
        && Path::new(rel)
            .components()
            .all(|c| matches!(c, Component::Normal(_)))
        && !rel.split('/').any(|seg| seg == ".git")
}

/// Captures a hidden-ref Git checkpoint of `cwd` for `conversation_id` / `turn_seq` at `stage`.
/// Returns `Ok(None)` outside a Git worktree or if the worktree exceeds `MAX_FILES`.
pub fn checkpoint_capture(
    cwd: &Path,
    conversation_id: i64,
    turn_seq: u32,
    stage: CheckpointStage,
) -> Result<Option<Checkpoint>, String> {
    if conversation_id <= 0 || !cwd.is_dir() {
        return Ok(None);
    }
    let Some(top) = top(cwd) else {
        return Ok(None);
    };
    let ref_name = format!("{REF_PREFIX}{conversation_id}/{turn_seq}-{}", stage.as_str());
    capture_into(&top, ref_name, &conversation_id.to_string())
}

/// The ref holding the working tree as it was right before the last file rewind of
/// `conversation_id`; restoring it undoes that rewind.
pub fn checkpoint_undo_ref(conversation_id: i64) -> String {
    format!("{REF_PREFIX}{conversation_id}/{UNDO_NAME}")
}

const UNDO_NAME: &str = "rewind-undo";

/// The conversation a checkpoint ref belongs to (`refs/vults/checkpoints/<id>/…`).
fn ref_conversation(ref_name: &str) -> Option<i64> {
    let id: i64 = ref_name
        .strip_prefix(REF_PREFIX)?
        .split('/')
        .next()?
        .parse()
        .ok()?;
    (id > 0).then_some(id)
}

/// Writes a checkpoint of the worktree at `top` (tracked and non-ignored untracked files) to
/// `ref_name`. `Ok(None)` past `MAX_FILES`.
fn capture_into(top: &Path, ref_name: String, scratch: &str) -> Result<Option<Checkpoint>, String> {
    let top = top.to_path_buf();
    let listed = git(
        &top,
        &["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    )
    .ok_or_else(|| "Could not list files in this repository.".to_string())?;
    if listed.split('\0').filter(|n| !n.is_empty()).count() > MAX_FILES {
        return Ok(None);
    }
    let checkpoints_dir = common_dir(&top)?.join(CHECKPOINTS_DIR);
    std::fs::create_dir_all(&checkpoints_dir)
        .map_err(|e| format!("Could not prepare checkpoint directory: {e}"))?;
    cleanup_stale_scratch_indexes(&checkpoints_dir, SystemTime::now(), STALE_INDEX_AGE);

    let status = run_git_env(&top, &["status", "--porcelain=v1", "-z"], None, &[])?;
    if status.is_empty()
        && let Some(tree_oid) = git(&top, &["rev-parse", "--verify", "--quiet", "HEAD^{tree}"])
    {
        let oid = tree_oid.trim().to_string();
        if !oid.is_empty() && oid.bytes().all(|b| b.is_ascii_hexdigit()) {
            run_git_env(&top, &["update-ref", &ref_name, &oid], None, &[])?;
            return Ok(Some(Checkpoint {
                ref_name,
                oid,
                clean_head: true,
            }));
        }
    }

    let idx_path = checkpoints_dir.join(format!("{SCRATCH_PREFIX}{}-{scratch}", std::process::id()));
    let _ = std::fs::remove_file(&idx_path);
    let _guard = ScratchGuard(idx_path.clone());

    if git(&top, &["rev-parse", "--verify", "--quiet", "HEAD"]).is_some() {
        run_git_env(&top, &["read-tree", "HEAD"], Some(&idx_path), &[])?;
    }
    run_git_env(&top, &["add", "-A"], Some(&idx_path), &[])?;
    let tree_oid = run_git_env(&top, &["write-tree"], Some(&idx_path), &[])?
        .trim()
        .to_string();
    let commit_env = [
        ("GIT_AUTHOR_NAME", "Vults Checkpoint"),
        ("GIT_AUTHOR_EMAIL", "checkpoint@vults.local"),
        ("GIT_AUTHOR_DATE", "1970-01-01T00:00:00Z"),
        ("GIT_COMMITTER_NAME", "Vults Checkpoint"),
        ("GIT_COMMITTER_EMAIL", "checkpoint@vults.local"),
        ("GIT_COMMITTER_DATE", "1970-01-01T00:00:00Z"),
    ];
    let commit_oid = run_git_env(
        &top,
        &["commit-tree", &tree_oid, "-m", "vults checkpoint"],
        None,
        &commit_env,
    )?
    .trim()
    .to_string();
    run_git_env(&top, &["update-ref", &ref_name, &commit_oid], None, &[])?;
    Ok(Some(Checkpoint {
        ref_name,
        oid: commit_oid,
        clean_head: false,
    }))
}

/// Checks whether rewinding can safely restore worktree files in `cwd`.
pub fn check_restore_safety(
    cwd: &Path,
    active_other_conversations_in_cwd: bool,
    has_live_subagent: bool,
) -> RestoreSafety {
    if active_other_conversations_in_cwd {
        return RestoreSafety::ConversationOnly {
            reason: "Another active conversation is working in this folder. Only conversation history can be rewound.".into(),
        };
    }
    if has_live_subagent {
        return RestoreSafety::ConversationOnly {
            reason: "A subagent is still running in this folder. Only conversation history can be rewound."
                .into(),
        };
    }
    if !cwd.is_dir() {
        return RestoreSafety::ConversationOnly {
            reason:
                "This conversation's folder is no longer available. Only conversation history can be rewound."
                    .into(),
        };
    }
    let Some(top) = top(cwd) else {
        return RestoreSafety::ConversationOnly {
            reason: "This folder is not in a Git repository. Only conversation history can be rewound."
                .into(),
        };
    };
    let dot_git_is_file = std::fs::symlink_metadata(top.join(".git")).is_ok_and(|m| m.is_file());
    let Some(list) = worktrees(&top) else {
        return RestoreSafety::ConversationOnly {
            reason: "Could not verify worktree isolation for this folder. Only conversation history can be rewound.".into(),
        };
    };
    let canon = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    let here = canon(&top);
    let main = list.first().map(|w| canon(&w.path));
    let is_linked = dot_git_is_file
        && list.len() >= 2
        && main.as_ref().is_some_and(|m| *m != here)
        && list.iter().skip(1).any(|w| canon(&w.path) == here);
    if !is_linked {
        return RestoreSafety::ConversationOnly {
            reason:
                "File restore is only enabled inside an isolated linked Git worktree, not the main checkout."
                    .into(),
        };
    }
    RestoreSafety::ConversationAndFiles
}

/// One non-gitlink entry of a checkpoint tree.
#[derive(Debug, Clone, PartialEq, Eq)]
struct TreeEntry {
    oid: String,
    link: bool,
}

/// A checkpoint tree's blobs and symlinks by path, and its gitlinks (submodules) apart: a
/// rewind never deletes, replaces or checks out a submodule.
fn read_tree_entries(
    top: &Path,
    tree_oid: &str,
) -> Result<(BTreeMap<String, TreeEntry>, BTreeSet<String>), String> {
    let raw = git(top, &["ls-tree", "-rz", "--full-tree", tree_oid])
        .ok_or_else(|| "Could not inspect checkpoint tree.".to_string())?;
    let (mut entries, mut gitlinks) = (BTreeMap::new(), BTreeSet::new());
    for entry in raw.split('\0').filter(|e| !e.is_empty()) {
        let Some((meta, path)) = entry.split_once('\t') else {
            continue;
        };
        let mut parts = meta.split_whitespace();
        let mode = parts.next().unwrap_or_default();
        let kind = parts.next().unwrap_or_default();
        let oid = parts.next().unwrap_or_default();
        if mode == "160000" || kind == "commit" {
            gitlinks.insert(path.to_string());
        } else if kind == "blob" && !oid.is_empty() && oid.bytes().all(|b| b.is_ascii_hexdigit()) {
            entries.insert(
                path.to_string(),
                TreeEntry {
                    oid: oid.to_string(),
                    link: mode == "120000",
                },
            );
        }
    }
    Ok((entries, gitlinks))
}

/// Tracked and non-ignored untracked paths of the worktree at `top`: what a checkpoint saves.
fn listed_paths(top: &Path) -> Result<BTreeSet<String>, String> {
    let listed = git(
        top,
        &["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    )
    .ok_or_else(|| "Could not list working-tree files.".to_string())?;
    Ok(listed
        .split('\0')
        .filter(|n| !n.is_empty())
        .map(str::to_owned)
        .collect())
}

/// The repository root of `cwd`, canonical.
fn canonical_top(cwd: &Path) -> Result<PathBuf, String> {
    let top = top(cwd)
        .ok_or_else(|| "This folder is not in a Git repository.".to_string())?
        .canonicalize()
        .map_err(|_| "Could not resolve repository root.".to_string())?;
    // git cannot lock files under a verbatim `\\?\C:\` path (GIT_INDEX_FILE, the undo capture).
    #[cfg(windows)]
    if let Some(plain) = top.to_str().and_then(|s| s.strip_prefix(r"\\?\"))
        && !plain.starts_with("UNC\\")
    {
        return Ok(PathBuf::from(plain));
    }
    Ok(top)
}

#[path = "checkpoint_preview.rs"]
mod preview;
#[path = "checkpoint_restore.rs"]
mod restore;
pub use preview::{CheckpointPreview, SkipReason, SkippedPath, checkpoint_diff, preview_mark};
pub use restore::checkpoint_restore_files;

/// Deletes all hidden checkpoint refs under `refs/vults/checkpoints/<conversation_id>/`.
pub fn checkpoint_delete_conversation(cwd: &Path, conversation_id: i64) -> Result<(), String> {
    if conversation_id <= 0 || !cwd.is_dir() {
        return Ok(());
    }
    let Some(top) = top(cwd) else {
        return Ok(());
    };
    let prefix = format!("{REF_PREFIX}{conversation_id}/");
    let refs = git(&top, &["for-each-ref", "--format=%(refname)", &prefix]).unwrap_or_default();
    for r in refs.lines().map(str::trim).filter(|r| !r.is_empty()) {
        run_git_env(&top, &["update-ref", "-d", r], None, &[])?;
    }
    if let Ok(common) = common_dir(&top) {
        cleanup_stale_scratch_indexes(&common.join(CHECKPOINTS_DIR), SystemTime::now(), STALE_INDEX_AGE);
    }
    Ok(())
}

#[cfg(test)]
#[path = "checkpoint_tests.rs"]
mod tests;
