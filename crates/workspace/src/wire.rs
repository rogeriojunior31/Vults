//! Whole answers, as one call gives them: the app builds them here for this computer, and the
//! bridge builds them in a distro and sends them as JSON (docs/dev/wsl.md, section D: whole
//! functions run where the folder is, never a round trip per file).
//!
//! An answer that crosses the bridge's stream must fit one frame. The diffs are the only ones
//! that can outgrow it, and [`fit`] trims them file by file, marking the diff as cut: a cut diff
//! is shown as such and is never committed.

use std::path::Path;

use serde::{Deserialize, Serialize};
use vults_core::Diff;

use crate::git;
use crate::repo::{self, Repo};

/// Most bytes of a diff inside one frame: under the bridge's line limit (about 1.39 MiB) with
/// room for the frame around it. Counted as the frame writes it, in ASCII alone.
pub const ANSWER_BYTES: usize = 1024 * 1024;

/// Most changed files one answer names, and most bytes of their paths.
pub const MAX_CHANGED: usize = 2000;
const CHANGED_BYTES: usize = 512 * 1024;

/// The bytes `json` takes in a frame: a character above 127 travels as a `\u` escape (two of
/// them outside the basic plane).
pub fn framed_len(json: &str) -> usize {
    json.chars()
        .map(|c| match c.len_utf8() {
            1 => 1,
            2 | 3 => 6,
            _ => 12,
        })
        .sum()
}

/// `diff` within `budget` bytes of a frame: whole files are dropped from its end until it fits,
/// and it is then marked as cut. A diff that fits comes back as it was.
pub fn fit(mut diff: Diff, budget: usize) -> Diff {
    // The object around the files, with room for `cut`.
    let mut total = 64usize;
    let mut keep = diff.files.len();
    for (i, file) in diff.files.iter().enumerate() {
        let size = serde_json::to_string(file).map_or(usize::MAX, |json| framed_len(&json) + 1);
        if total.saturating_add(size) > budget {
            keep = i;
            break;
        }
        total += size;
    }
    if keep < diff.files.len() {
        diff.files.truncate(keep);
        diff.cut = true;
    }
    diff
}

/// A folder's repository with what the workspace bar adds to it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RepoAt {
    pub repo: Repo,
    /// The folder is a linked worktree, not the main checkout.
    pub linked: bool,
    /// Commits on the branch that its upstream lacks; none without an upstream.
    #[serde(default)]
    pub ahead: Option<u32>,
}

/// The repository `dir` is in (never `stop` or above it), its worktree state and how far ahead of
/// its upstream it is.
pub fn repo_at(dir: &Path, stop: &Path) -> Option<RepoAt> {
    let repo = repo::repo_within(dir, stop)?;
    Some(RepoAt {
        linked: repo.linked(),
        ahead: git::ahead(&repo.root),
        repo,
    })
}

/// What is uncommitted, and the mark a commit of it must carry.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Shown {
    pub diff: Diff,
    pub mark: String,
}

/// The working tree at `cwd` against HEAD, with its mark. `budget` trims it to a frame
/// ([`fit`]); the mark is of what is shown, so [`commit`] with the same budget compares alike.
pub fn shown(cwd: &Path, budget: Option<usize>) -> Option<Shown> {
    let diff = git::workspace_diff(cwd)?;
    let diff = match budget {
        Some(budget) => fit(diff, budget),
        None => diff,
    };
    Some(Shown {
        mark: git::mark(&diff),
        diff,
    })
}

/// Commit from Changes of what [`shown`] showed with the same `budget`.
pub fn commit(cwd: &Path, message: &str, seen: &str, budget: Option<usize>) -> Result<String, String> {
    git::commit_shown(cwd, message, seen, |diff| match budget {
        Some(budget) => fit(diff, budget),
        None => diff,
    })
}

/// The branch against its base, its diff within `budget`.
pub fn branch(cwd: &Path, budget: Option<usize>) -> Option<git::BranchDiff> {
    let mut branch = git::branch_diff(cwd)?;
    if let Some(budget) = budget {
        branch.diff = fit(branch.diff, budget);
    }
    Some(branch)
}

/// One row of the branch chip's list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TreeRow {
    /// The worktree's folder, as its machine spells it.
    pub path: String,
    pub branch: Option<String>,
    /// The folder asked about is in this one.
    pub current: bool,
    /// Files not committed in it; none when it was not read (past the first few, or failed).
    pub changes: Option<usize>,
}

/// Worktrees whose changes are counted: each count reads that tree's text files.
const COUNTED: usize = 8;

/// The worktrees of the repository `folder` is in, the main one first.
pub fn tree_rows(folder: &Path, stop: &Path) -> Vec<TreeRow> {
    let here = repo::repo_within(folder, stop).map(|r| r.root.canonicalize().unwrap_or(r.root));
    let list = git::worktrees(folder).unwrap_or_default();
    list.into_iter()
        .enumerate()
        .map(|(i, w)| {
            let canon = w.path.canonicalize().unwrap_or_else(|_| w.path.clone());
            let counted = (i < COUNTED && canon.is_dir())
                .then(|| git::changes(&canon))
                .flatten();
            TreeRow {
                // The folder as this system spells it (git writes `/` on Windows too).
                path: canon.to_string_lossy().trim_start_matches(r"\\?\").to_string(),
                branch: w.branch,
                current: here.as_deref() == Some(canon.as_path()),
                changes: counted,
            }
        })
        .collect()
}

/// The files a turn moved, as many as one answer holds.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Changed {
    pub files: Vec<String>,
    /// More files moved than are named here.
    #[serde(default)]
    pub cut: bool,
}

/// [`git::changed`] within what one answer holds.
pub fn changed(before: &git::Look, after: &git::Look) -> Changed {
    let mut files = git::changed(before, after);
    let mut bytes = 0usize;
    let mut keep = files.len().min(MAX_CHANGED);
    for (i, file) in files.iter().take(keep).enumerate() {
        bytes += framed_len(file) + 4;
        if bytes > CHANGED_BYTES {
            keep = i;
            break;
        }
    }
    let cut = keep < files.len();
    files.truncate(keep);
    Changed { files, cut }
}

/// What a path is, for a caller that only asks whether a folder or a file is there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Stat {
    /// `dir`, `file`, or `none` (not there, or neither).
    pub kind: String,
    /// The path as the system resolves it; the path asked about when it is not there.
    pub real: String,
}

/// What `path` is. Follows links, as opening it would.
pub fn stat(path: &Path) -> Stat {
    let kind = match std::fs::metadata(path) {
        Ok(meta) if meta.is_dir() => "dir",
        Ok(meta) if meta.is_file() => "file",
        _ => "none",
    };
    let real = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    Stat {
        kind: kind.into(),
        real: real.to_string_lossy().trim_start_matches(r"\\?\").to_string(),
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;
    use vults_core::{FileDiff, Hunk};

    fn file(path: &str, line: &str, lines: usize) -> FileDiff {
        FileDiff {
            path: path.into(),
            added: lines as u32,
            removed: 0,
            hunks: vec![Hunk {
                old_start: Some(1),
                new_start: Some(1),
                lines: vec![format!("+{line}"); lines],
            }],
        }
    }

    #[test]
    fn a_diff_past_the_frame_loses_whole_files_from_its_end_and_says_so() {
        let diff = Diff {
            files: vec![
                file("a.rs", "one", 10),
                file("b.rs", "two", 10),
                file("c.rs", "three", 10),
            ],
            cut: false,
        };
        // Roomy: untouched, and so is its mark.
        let whole = fit(diff.clone(), ANSWER_BYTES);
        assert_eq!(whole, diff);
        assert_eq!(git::mark(&whole), git::mark(&diff));
        // Room for two files: the third goes, and the diff says it stops short.
        let two = serde_json::to_string(&diff.files[0]).unwrap().len()
            + serde_json::to_string(&diff.files[1]).unwrap().len()
            + 64
            + 2;
        let cut = fit(diff.clone(), two);
        assert_eq!(cut.files.len(), 2);
        assert!(cut.cut);
        assert_ne!(git::mark(&cut), git::mark(&diff));
        // No room at all: nothing but the flag.
        let none = fit(diff, 10);
        assert!(none.files.is_empty() && none.cut);
    }

    #[test]
    fn the_size_is_counted_as_the_frame_writes_it() {
        assert_eq!(framed_len("abc"), 3);
        // Two bytes of UTF-8 or three: one escape of six. Four: a surrogate pair.
        assert_eq!(framed_len("\u{e9}"), 6);
        assert_eq!(framed_len("\u{4e2d}"), 6);
        assert_eq!(framed_len("\u{1f426}"), 12);
        // A diff of non-ASCII text is cut by its escaped size, not its UTF-8 one.
        let wide = Diff {
            files: vec![file("a.txt", &"\u{4e2d}".repeat(100), 100)],
            cut: false,
        };
        let utf8 = serde_json::to_string(&wide).unwrap().len();
        assert!(fit(wide.clone(), utf8 + 64).cut, "three bytes each become six");
        assert!(!fit(wide, utf8 * 2 + 128).cut);
    }

    #[test]
    fn a_stat_tells_a_folder_from_a_file_from_nothing() {
        let dir = std::env::temp_dir().join(format!("vults-workspace-stat-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("f"), "x").unwrap();
        assert_eq!(stat(&dir).kind, "dir");
        assert_eq!(stat(&dir.join("f")).kind, "file");
        let gone = stat(&dir.join("gone"));
        assert_eq!(gone.kind, "none");
        assert!(gone.real.ends_with("gone"));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
