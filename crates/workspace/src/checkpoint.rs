//! Hidden-ref Git checkpoints (`refs/vults/checkpoints/<conversation_id>/<turn_seq>-<before|after>`)
//! and isolated-worktree file restoration (`RestoreSafety`).
//!
//! Uses only hardened `git` CLI invocations (no `gix` dependency, keeping static `musl` `vults-wsl`
//! intact), never writes `.git/index`, never creates commits on `HEAD` or user branches, and
//! disables hooks, fsmonitor, prompts, and GPG signing.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant, SystemTime};

use vults_core::{Diff, FileDiff, Hunk};

use crate::git::{GIT_TIMEOUT, MAX_FILES, git, git_raw, program, top, worktrees};

/// Folder inside `<git-common-dir>` holding temporary scratch index files.
const CHECKPOINTS_DIR: &str = "vults-checkpoints";
/// Prefix for scratch index files created by [`checkpoint_capture`].
const SCRATCH_PREFIX: &str = "idx-";
/// Scratch index files idle longer than 14 days are removed on capture.
const STALE_INDEX_AGE: Duration = Duration::from_secs(14 * 24 * 60 * 60);
/// Ref namespace for hidden checkpoints.
pub const REF_PREFIX: &str = "refs/vults/checkpoints/";

const FILE_BYTES: usize = 256 * 1024;
const TOTAL_BYTES: usize = 16 * 1024 * 1024;
const DIFF_LINES: usize = 16_000;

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

    let ref_name = format!("{REF_PREFIX}{conversation_id}/{turn_seq}-{}", stage.as_str());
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

    let idx_path = checkpoints_dir.join(format!(
        "{SCRATCH_PREFIX}{}-{conversation_id}",
        std::process::id()
    ));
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

fn read_tree_blobs(top: &Path, tree_oid: &str) -> Result<BTreeMap<String, String>, String> {
    let raw = git(top, &["ls-tree", "-rz", "--full-tree", tree_oid])
        .ok_or_else(|| "Could not inspect checkpoint tree.".to_string())?;
    let mut objects = BTreeMap::new();
    for entry in raw.split('\0').filter(|e| !e.is_empty()) {
        let Some((meta, path)) = entry.split_once('\t') else {
            continue;
        };
        let mut parts = meta.split_whitespace();
        let mode = parts.next().unwrap_or_default();
        let kind = parts.next().unwrap_or_default();
        let oid = parts.next().unwrap_or_default();
        if kind == "blob" && mode != "120000" && oid.bytes().all(|b| b.is_ascii_hexdigit()) {
            objects.insert(path.to_string(), oid.to_string());
        }
    }
    Ok(objects)
}

fn load_blobs(top: &Path, ids: &BTreeSet<String>) -> Result<HashMap<String, String>, String> {
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let input = ids
        .iter()
        .map(|s| format!("{s}\n"))
        .collect::<String>()
        .into_bytes();
    let sizes = git_raw(top, &["cat-file", "--batch-check"], Some(input), 16 * 1024 * 1024)
        .ok_or_else(|| "Could not check checkpoint object sizes.".to_string())?;
    let mut eligible = BTreeSet::new();
    let mut budget = 0usize;
    for line in std::str::from_utf8(&sizes)
        .map_err(|_| "Invalid git object metadata.".to_string())?
        .lines()
    {
        let p: Vec<_> = line.split_whitespace().collect();
        if p.len() != 3 || p[1] != "blob" {
            return Err("Unexpected git object type in checkpoint.".into());
        }
        let size: usize = p[2].parse().map_err(|_| "Invalid blob size.".to_string())?;
        if size <= FILE_BYTES && budget.saturating_add(size) <= TOTAL_BYTES {
            budget += size;
            eligible.insert(p[0].to_string());
        }
    }
    let mut blobs = HashMap::new();
    if eligible.is_empty() {
        return Ok(blobs);
    }
    let input = eligible
        .iter()
        .map(|s| format!("{s}\n"))
        .collect::<String>()
        .into_bytes();
    let raw = git_raw(
        top,
        &["cat-file", "--batch"],
        Some(input),
        TOTAL_BYTES + 16 * 1024 * 1024,
    )
    .ok_or_else(|| "Could not read checkpoint blobs.".to_string())?;
    let mut at = 0;
    while at < raw.len() {
        let end = at
            + raw[at..]
                .iter()
                .position(|b| *b == b'\n')
                .ok_or_else(|| "Truncated git cat-file header.".to_string())?;
        let meta: Vec<_> = std::str::from_utf8(&raw[at..end])
            .map_err(|_| "Invalid git cat-file header.".to_string())?
            .split_whitespace()
            .collect();
        if meta.len() != 3 || meta[1] != "blob" {
            return Err("Unexpected git cat-file object.".into());
        }
        let size: usize = meta[2]
            .parse()
            .map_err(|_| "Invalid git blob size.".to_string())?;
        at = end + 1;
        let bytes = raw
            .get(at..at.checked_add(size).ok_or("Blob offset overflow.")?)
            .ok_or("Truncated git blob payload.")?;
        if !bytes.contains(&0)
            && let Ok(text) = std::str::from_utf8(bytes)
        {
            blobs.insert(meta[0].to_string(), text.to_string());
        }
        at = at.checked_add(size + 1).ok_or("Blob offset overflow.")?;
    }
    Ok(blobs)
}

fn read_worktree_text(top: &Path, file: &Path, read: &mut usize) -> Result<Option<String>, String> {
    let meta = match std::fs::symlink_metadata(file) {
        Ok(m) => m,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Some(String::new())),
        Err(_) => return Err("Could not inspect working-tree file.".into()),
    };
    if !meta.is_file()
        || meta.len() > FILE_BYTES as u64
        || !file.canonicalize().is_ok_and(|c| c.starts_with(top))
    {
        return Ok(None);
    }
    *read = read.saturating_add(meta.len() as usize);
    if *read > TOTAL_BYTES {
        return Err("budget".into());
    }
    let raw = std::fs::read(file).map_err(|_| "Could not read working-tree file.".to_string())?;
    Ok((!raw.contains(&0)).then(|| String::from_utf8(raw).ok()).flatten())
}

fn build_file_diff(path: String, before: &str, after: &str, kept: &mut usize, cut: &mut bool) -> FileDiff {
    let mut f = FileDiff {
        path,
        added: 0,
        removed: 0,
        hunks: Vec::new(),
    };
    for line in vults_agent_config::unified(before, after, "file").lines().skip(2) {
        if let Some(header) = line.strip_prefix("@@ -") {
            let Some((old, rest)) = header.split_once(" +") else {
                continue;
            };
            let new = rest.split_once(" @@").map_or(rest, |(n, _)| n);
            let start = |s: &str| s.split(',').next()?.parse::<u32>().ok();
            f.hunks.push(Hunk {
                old_start: start(old),
                new_start: start(new),
                lines: Vec::new(),
            });
        } else if !line.starts_with('\\')
            && let Some(h) = f.hunks.last_mut()
        {
            if line.starts_with('+') {
                f.added += 1;
            }
            if line.starts_with('-') {
                f.removed += 1;
            }
            if *kept < DIFF_LINES {
                if line.chars().count() > 5000 {
                    *cut = true;
                }
                h.lines.push(line.chars().take(5000).collect());
                *kept += 1;
            } else {
                *cut = true;
            }
        }
    }
    f
}

/// Previews what restoring files to `ref_name` would change against the current working tree.
pub fn checkpoint_diff(cwd: &Path, ref_name: &str) -> Result<Diff, String> {
    valid_checkpoint_ref(ref_name)?;
    let top = top(cwd)
        .ok_or_else(|| "This folder is not in a Git repository.".to_string())?
        .canonicalize()
        .map_err(|_| "Could not resolve repository root.".to_string())?;
    let tree_oid = resolve_tree_oid(&top, ref_name)?;
    let listed = git(
        &top,
        &["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    )
    .ok_or_else(|| "Could not list working-tree files.".to_string())?;
    let objects = read_tree_blobs(&top, &tree_oid)?;
    let mut paths: BTreeSet<String> = listed
        .split('\0')
        .filter(|n| !n.is_empty())
        .map(str::to_owned)
        .collect();
    paths.extend(objects.keys().cloned());
    if paths.len() > MAX_FILES {
        return Err("Repository has too many files to preview restore.".into());
    }
    let ids: BTreeSet<String> = objects.values().cloned().collect();
    let blobs = load_blobs(&top, &ids)?;

    let (mut result, mut kept, mut read) = (Diff::default(), 0usize, 0usize);
    for path in paths {
        if !safe_rel_path(&path) {
            result.cut = true;
            continue;
        }
        let after = match objects.get(&path) {
            Some(oid) => match blobs.get(oid) {
                Some(s) => s.as_str(),
                None => {
                    result.cut = true;
                    continue;
                }
            },
            None => "",
        };
        let before = match read_worktree_text(&top, &top.join(&path), &mut read) {
            Ok(Some(text)) => text,
            Ok(None) => {
                result.cut = true;
                continue;
            }
            Err(e) if e == "budget" => {
                result.cut = true;
                break;
            }
            Err(e) => return Err(e),
        };
        let before = if before.contains("\r\n") && !after.contains('\r') {
            before.replace("\r\n", "\n")
        } else {
            before
        };
        if before == after {
            continue;
        }
        result
            .files
            .push(build_file_diff(path, &before, after, &mut kept, &mut result.cut));
        if kept >= DIFF_LINES {
            result.cut = true;
            break;
        }
    }
    Ok(result)
}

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

/// Restores tracked and non-ignored untracked files in `cwd` to match `ref_name`'s tree without
/// touching `.git/index` or ignored files.
pub fn checkpoint_restore_files(cwd: &Path, ref_name: &str) -> Result<(), String> {
    valid_checkpoint_ref(ref_name)?;
    let top = top(cwd)
        .ok_or_else(|| "This folder is not in a Git repository.".to_string())?
        .canonicalize()
        .map_err(|_| "Could not resolve repository root.".to_string())?;
    let tree_oid = resolve_tree_oid(&top, ref_name)?;
    let listed = git(
        &top,
        &["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    )
    .ok_or_else(|| "Could not list working-tree files.".to_string())?;
    let tree_raw = git(&top, &["ls-tree", "-rz", "--full-tree", "--name-only", &tree_oid])
        .ok_or_else(|| "Could not inspect checkpoint tree.".to_string())?;
    let target_paths: BTreeSet<String> = tree_raw
        .split('\0')
        .filter(|n| !n.is_empty())
        .map(str::to_owned)
        .collect();

    for rel in listed
        .split('\0')
        .filter(|n| !n.is_empty())
        .filter(|r| safe_rel_path(r) && !target_paths.contains(*r))
    {
        let full = top.join(rel);
        if std::fs::symlink_metadata(&full).is_ok_and(|m| m.is_file() || m.file_type().is_symlink()) {
            let _ = std::fs::remove_file(&full);
            prune_empty_parents(&top, &full);
        }
    }
    // Clear path-type conflicts (e.g. a file where a directory is needed, or vice versa).
    for rel in &target_paths {
        if !safe_rel_path(rel) {
            return Err("Checkpoint contains an unsafe path.".into());
        }
        let full = top.join(rel);
        if std::fs::symlink_metadata(&full).is_ok_and(|m| m.is_dir()) {
            std::fs::remove_dir_all(&full).map_err(|e| format!("Could not replace directory {rel}: {e}"))?;
        }
        let mut ancestor = full.parent();
        while let Some(p) = ancestor {
            if p == top {
                break;
            }
            if std::fs::symlink_metadata(p).is_ok_and(|m| m.is_file() || m.file_type().is_symlink()) {
                std::fs::remove_file(p)
                    .map_err(|e| format!("Could not replace file at {}: {e}", p.display()))?;
            }
            ancestor = p.parent();
        }
    }

    if !target_paths.is_empty() {
        let checkpoints_dir = common_dir(&top)?.join(CHECKPOINTS_DIR);
        std::fs::create_dir_all(&checkpoints_dir)
            .map_err(|e| format!("Could not prepare checkpoint directory: {e}"))?;
        let idx_path = checkpoints_dir.join(format!("idx-restore-{}", std::process::id()));
        let _ = std::fs::remove_file(&idx_path);
        let _guard = ScratchGuard(idx_path.clone());
        run_git_env(&top, &["read-tree", &tree_oid], Some(&idx_path), &[])?;
        run_git_env(&top, &["checkout-index", "-a", "-f"], Some(&idx_path), &[])?;
    }
    Ok(())
}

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
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    fn temp_repo(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-ckpt-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let run = |args: &[&str]| {
            let out = Command::new("git")
                .arg("-C")
                .arg(&dir)
                .args(args)
                .output()
                .unwrap();
            assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
        };
        run(&["init", "-q", "-b", "main"]);
        std::fs::write(dir.join("kept.rs"), "fn kept() {}\n").unwrap();
        std::fs::write(dir.join(".gitignore"), "ignored/\n*.log\n").unwrap();
        run(&["add", "."]);
        run(&[
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "commit",
            "-qm",
            "init",
        ]);
        dir
    }

    #[test]
    fn clean_head_fast_path_leaves_head_and_index_untouched() {
        let dir = temp_repo("clean-head");
        let head_before = git(&dir, &["rev-parse", "HEAD"]).unwrap();
        let index_bytes_before = std::fs::read(dir.join(".git/index")).unwrap();

        let ckpt = checkpoint_capture(&dir, 42, 0, CheckpointStage::Before)
            .unwrap()
            .unwrap();
        assert!(ckpt.clean_head);
        assert_eq!(ckpt.ref_name, "refs/vults/checkpoints/42/0-before");
        assert_eq!(git(&dir, &["rev-parse", "HEAD"]).unwrap(), head_before);
        assert_eq!(std::fs::read(dir.join(".git/index")).unwrap(), index_bytes_before);
        assert_eq!(
            git(&dir, &["rev-parse", "--verify", &ckpt.ref_name])
                .unwrap()
                .trim(),
            ckpt.oid
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn dirty_and_untracked_capture_never_touches_index_or_branch() {
        let dir = temp_repo("dirty-untracked");
        let head_before = git(&dir, &["rev-parse", "HEAD"]).unwrap();
        let count_before = git(&dir, &["rev-list", "--count", "HEAD"]).unwrap();
        let index_bytes_before = std::fs::read(dir.join(".git/index")).unwrap();

        std::fs::write(dir.join("kept.rs"), "fn kept() { /* dirty */ }\n").unwrap();
        std::fs::write(dir.join("untracked.txt"), "hello\n").unwrap();
        std::fs::create_dir_all(dir.join("ignored")).unwrap();
        std::fs::write(dir.join("ignored/out.bin"), "keep me").unwrap();

        let ckpt = checkpoint_capture(&dir, 7, 1, CheckpointStage::Before)
            .unwrap()
            .unwrap();
        assert!(!ckpt.clean_head);
        assert_eq!(ckpt.ref_name, "refs/vults/checkpoints/7/1-before");
        assert_eq!(git(&dir, &["rev-parse", "HEAD"]).unwrap(), head_before);
        assert_eq!(git(&dir, &["rev-list", "--count", "HEAD"]).unwrap(), count_before);
        assert_eq!(std::fs::read(dir.join(".git/index")).unwrap(), index_bytes_before);

        // Verify the captured tree holds tracked edits + untracked non-ignored, and excludes ignored.
        let tree_files = git(
            &dir,
            &[
                "ls-tree",
                "-rz",
                "--name-only",
                &format!("{}^ {{tree}}", ckpt.ref_name).replace("^ {", "^{"),
            ],
        )
        .unwrap();
        assert!(tree_files.contains("untracked.txt"));
        assert!(!tree_files.contains("ignored/out.bin"));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn main_checkout_refuses_file_restore_and_linked_worktree_allows_and_restores() {
        let dir = temp_repo("worktree-restore");
        assert!(matches!(
            check_restore_safety(&dir, false, false),
            RestoreSafety::ConversationOnly { .. }
        ));

        let wt = dir.with_file_name(format!("{}-wt", dir.file_name().unwrap().to_string_lossy()));
        let _ = std::fs::remove_dir_all(&wt);
        let out = Command::new("git")
            .arg("-C")
            .arg(&dir)
            .args([
                "worktree",
                "add",
                "-q",
                "-b",
                "vults/test-wt",
                &wt.to_string_lossy(),
                "HEAD",
            ])
            .output()
            .unwrap();
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));

        assert_eq!(
            check_restore_safety(&wt, false, false),
            RestoreSafety::ConversationAndFiles
        );
        assert!(matches!(
            check_restore_safety(&wt, true, false),
            RestoreSafety::ConversationOnly { .. }
        ));
        assert!(matches!(
            check_restore_safety(&wt, false, true),
            RestoreSafety::ConversationOnly { .. }
        ));

        // Capture turn 0 before (clean) and turn 0 after (edited + untracked + ignored).
        std::fs::write(wt.join("untracked-before.txt"), "kept\n").unwrap();
        let before = checkpoint_capture(&wt, 9, 0, CheckpointStage::Before)
            .unwrap()
            .unwrap();
        // Turn modifies kept.rs, deletes untracked-before.txt, adds new-after.txt, writes ignored log.
        std::fs::write(wt.join("kept.rs"), "fn changed() {}\n").unwrap();
        std::fs::remove_file(wt.join("untracked-before.txt")).unwrap();
        std::fs::write(wt.join("new-after.txt"), "discard me\n").unwrap();
        std::fs::write(wt.join("app.log"), "ignored log\n").unwrap();

        let diff = checkpoint_diff(&wt, &before.ref_name).unwrap();
        let changed_paths: Vec<&str> = diff.files.iter().map(|f| f.path.as_str()).collect();
        assert_eq!(
            changed_paths,
            ["kept.rs", "new-after.txt", "untracked-before.txt"]
        );

        let wt_index_before = std::fs::read(
            dir.join(".git/worktrees")
                .join(wt.file_name().unwrap())
                .join("index"),
        )
        .unwrap();
        checkpoint_restore_files(&wt, &before.ref_name).unwrap();
        assert_eq!(
            std::fs::read_to_string(wt.join("kept.rs")).unwrap(),
            "fn kept() {}\n"
        );
        assert_eq!(
            std::fs::read_to_string(wt.join("untracked-before.txt")).unwrap(),
            "kept\n"
        );
        assert!(!wt.join("new-after.txt").exists());
        assert_eq!(
            std::fs::read_to_string(wt.join("app.log")).unwrap(),
            "ignored log\n"
        );
        assert_eq!(
            std::fs::read(
                dir.join(".git/worktrees")
                    .join(wt.file_name().unwrap())
                    .join("index")
            )
            .unwrap(),
            wt_index_before
        );

        checkpoint_delete_conversation(&wt, 9).unwrap();
        assert!(git(&wt, &["rev-parse", "--verify", "--quiet", &before.ref_name]).is_none());

        let _ = std::fs::remove_dir_all(&wt);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn stale_scratch_indexes_older_than_14_days_are_cleaned() {
        let dir = temp_repo("stale-idx");
        let ckpt_dir = dir.join(".git").join(CHECKPOINTS_DIR);
        std::fs::create_dir_all(&ckpt_dir).unwrap();
        let stale = ckpt_dir.join("idx-999-1");
        let fresh = ckpt_dir.join("idx-999-2");
        let other = ckpt_dir.join("keep.txt");
        std::fs::write(&stale, "old").unwrap();
        std::fs::write(&fresh, "new").unwrap();
        std::fs::write(&other, "other").unwrap();

        let now = SystemTime::now();
        let fifteen_days = Duration::from_secs(15 * 24 * 60 * 60);
        let file = std::fs::File::options().write(true).open(&stale).unwrap();
        file.set_modified(now - fifteen_days).unwrap();
        drop(file);

        cleanup_stale_scratch_indexes(&ckpt_dir, now, STALE_INDEX_AGE);
        assert!(!stale.exists());
        assert!(fresh.exists());
        assert!(other.exists());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn outside_git_repo_returns_none() {
        let dir = std::env::temp_dir().join(format!("vults-ckpt-{}-outside", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(
            checkpoint_capture(&dir, 1, 0, CheckpointStage::Before).unwrap(),
            None
        );
        assert!(matches!(
            check_restore_safety(&dir, false, false),
            RestoreSafety::ConversationOnly { .. }
        ));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
