//! Diff Viewer v2 and branch-guard helpers built on top of `git`'s hardened CLI wrappers.
//! Keeps `git.rs` under its line ceiling and avoids touching any other module's files.

use std::path::Path;

use serde::{Deserialize, Serialize};
use vults_core::{Diff, FileDiff, Hunk};

use crate::git;

/// Summary of one commit for the Diff Viewer's *Recent commits* picker.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitSummary {
    pub sha: String,
    pub short_sha: String,
    pub subject: String,
    pub author: String,
    pub timestamp: i64,
}

/// Which source Diff Viewer v2 is reading.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DiffSource {
    Uncommitted,
    Branch,
    Commit(String),
}

/// Diff Viewer v2 response payload.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffV2 {
    pub diff: Diff,
    pub mark: Option<String>,
    pub base: Option<String>,
    pub ahead: Option<u32>,
    pub commit: Option<CommitSummary>,
}

fn is_hex_sha(sha: &str) -> bool {
    !sha.is_empty() && sha.len() <= 64 && sha.bytes().all(|b| b.is_ascii_hexdigit())
}

fn parse_commit_line(record: &str) -> Option<CommitSummary> {
    let mut parts = record.trim().split('\x1f');
    let sha = parts.next()?.trim();
    if !is_hex_sha(sha) {
        return None;
    }
    let short_sha = parts.next()?.trim().to_string();
    let subject = parts.next()?.trim().to_string();
    let author = parts.next()?.trim().to_string();
    let timestamp = parts.next()?.trim().parse::<i64>().ok()?;
    Some(CommitSummary {
        sha: sha.to_string(),
        short_sha,
        subject,
        author,
        timestamp,
    })
}

/// Lists up to `limit` recent commits at `cwd` (newest first); empty in a repo with no commits.
pub fn recent_commits(cwd: &Path, limit: usize) -> Option<Vec<CommitSummary>> {
    let top = git::top(cwd)?;
    if git::git(&top, &["rev-parse", "--verify", "--quiet", "HEAD"]).is_none() {
        return Some(Vec::new());
    }
    let count = limit.clamp(1, 100).to_string();
    let out = git::git(
        &top,
        &[
            "log",
            "-n",
            &count,
            "--format=%H%x1f%h%x1f%s%x1f%an%x1f%ct%x1e",
            "--",
        ],
    )?;
    Some(
        out.split('\x1e')
            .filter(|r| !r.trim().is_empty())
            .filter_map(parse_commit_line)
            .collect(),
    )
}

/// Strips whitespace-only line changes from a working-tree `Diff` without invoking external tools.
pub fn strip_whitespace_changes(diff: Diff) -> Diff {
    let normalize = |line: &str| -> String {
        line.chars().filter(|c| !c.is_whitespace()).collect()
    };
    let mut files = Vec::new();
    for file in diff.files {
        let mut hunks = Vec::new();
        let mut added = 0u32;
        let mut removed = 0u32;
        for hunk in file.hunks {
            let mut next_lines = Vec::new();
            let mut i = 0;
            while i < hunk.lines.len() {
                if hunk.lines[i].starts_with('-') {
                    let del_start = i;
                    while i < hunk.lines.len() && hunk.lines[i].starts_with('-') {
                        i += 1;
                    }
                    let add_start = i;
                    while i < hunk.lines.len() && hunk.lines[i].starts_with('+') {
                        i += 1;
                    }
                    let dels = &hunk.lines[del_start..add_start];
                    let adds = &hunk.lines[add_start..i];
                    let del_norm: String = dels.iter().map(|l| normalize(&l[1..])).collect();
                    let add_norm: String = adds.iter().map(|l| normalize(&l[1..])).collect();
                    if !dels.is_empty() && dels.len() == adds.len() && del_norm == add_norm {
                        for l in adds {
                            next_lines.push(format!(" {}", &l[1..]));
                        }
                    } else if dels.len() == adds.len() {
                        for (d, a) in dels.iter().zip(adds.iter()) {
                            if normalize(&d[1..]) == normalize(&a[1..]) {
                                next_lines.push(format!(" {}", &a[1..]));
                            } else {
                                removed += 1;
                                added += 1;
                                next_lines.push(d.clone());
                                next_lines.push(a.clone());
                            }
                        }
                    } else {
                        removed += dels.len() as u32;
                        added += adds.len() as u32;
                        next_lines.extend(dels.iter().cloned());
                        next_lines.extend(adds.iter().cloned());
                    }
                } else {
                    let l = &hunk.lines[i];
                    if l.starts_with('+') {
                        added += 1;
                    }
                    next_lines.push(l.clone());
                    i += 1;
                }
            }
            if next_lines.iter().any(|l| l.starts_with('+') || l.starts_with('-')) {
                hunks.push(Hunk {
                    old_start: hunk.old_start,
                    new_start: hunk.new_start,
                    lines: next_lines,
                });
            }
        }
        if !hunks.is_empty() {
            files.push(FileDiff {
                path: file.path,
                added,
                removed,
                hunks,
            });
        }
    }
    Diff {
        files,
        cut: diff.cut,
    }
}

fn find_base_ref(top: &Path) -> Option<String> {
    let verify = |r: &str| git::git(top, &["rev-parse", "--verify", "--quiet", r]).is_some();
    git::git(top, &["rev-parse", "--abbrev-ref", "origin/HEAD"])
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s != "origin/HEAD" && verify(s))
        .or_else(|| {
            ["origin/main", "origin/master", "main", "master"]
                .into_iter()
                .find(|r| verify(r))
                .map(str::to_string)
        })
}

/// Reads a diff for `source` with optional whitespace-insensitive comparison.
pub fn workspace_diff_v2(
    cwd: &Path,
    source: DiffSource,
    ignore_whitespace: bool,
) -> Option<DiffV2> {
    let top = git::top(cwd)?;
    match source {
        DiffSource::Uncommitted => {
            let raw = git::workspace_diff(&top)?;
            let mark = (!ignore_whitespace).then(|| git::mark(&raw));
            let diff = if ignore_whitespace {
                strip_whitespace_changes(raw)
            } else {
                raw
            };
            Some(DiffV2 {
                diff,
                mark,
                base: None,
                ahead: None,
                commit: None,
            })
        }
        DiffSource::Branch => {
            let base = find_base_ref(&top)?;
            let merge_base = git::git(&top, &["merge-base", "HEAD", &base])?
                .trim()
                .to_string();
            if !is_hex_sha(&merge_base) {
                return None;
            }
            let ahead = git::git(&top, &["rev-list", "--count", &format!("{merge_base}..HEAD")])?
                .trim()
                .parse()
                .ok()?;
            let mut args = vec![
                "-c",
                "diff.external=",
                "diff",
                "--no-ext-diff",
                "--no-textconv",
                "--no-color",
                "--no-renames",
                "-U3",
            ];
            if ignore_whitespace {
                args.push("-w");
            }
            args.extend([merge_base.as_str(), "HEAD", "--"]);
            let patch = git::git(&top, &args)?;
            Some(DiffV2 {
                diff: git::parse_patch(&patch),
                mark: None,
                base: Some(base),
                ahead: Some(ahead),
                commit: None,
            })
        }
        DiffSource::Commit(sha) => {
            if !is_hex_sha(&sha) {
                return None;
            }
            let spec = format!("{sha}^{{commit}}");
            let resolved = git::git(&top, &["rev-parse", "--verify", "--quiet", &spec])?
                .trim()
                .to_string();
            if !is_hex_sha(&resolved) {
                return None;
            }
            let meta = git::git(
                &top,
                &[
                    "show",
                    "-s",
                    "--format=%H%x1f%h%x1f%s%x1f%an%x1f%ct",
                    &resolved,
                ],
            )?;
            let commit = parse_commit_line(&meta);
            let mut args = vec![
                "-c",
                "diff.external=",
                "show",
                "--no-ext-diff",
                "--no-textconv",
                "--no-color",
                "--no-renames",
                "--format=",
                "-U3",
            ];
            if ignore_whitespace {
                args.push("-w");
            }
            args.extend([resolved.as_str(), "--"]);
            let patch = git::git(&top, &args)?;
            Some(DiffV2 {
                diff: git::parse_patch(&patch),
                mark: None,
                base: None,
                ahead: None,
                commit,
            })
        }
    }
}

/// Resolves the repository's default branch name (`main`, `master`, or `origin/HEAD` target).
pub fn default_branch(cwd: &Path) -> Option<String> {
    let top = git::top(cwd)?;
    let verify = |r: &str| git::git(&top, &["rev-parse", "--verify", "--quiet", r]).is_some();
    if let Some(origin_head) = git::git(&top, &["symbolic-ref", "--short", "refs/remotes/origin/HEAD"])
        .or_else(|| git::git(&top, &["rev-parse", "--abbrev-ref", "origin/HEAD"]))
    {
        let trimmed = origin_head.trim();
        if !trimmed.is_empty() && trimmed != "origin/HEAD" && verify(trimmed) {
            return Some(trimmed.strip_prefix("origin/").unwrap_or(trimmed).to_string());
        }
    }
    if verify("refs/remotes/origin/main") || verify("refs/heads/main") {
        return Some("main".to_string());
    }
    if verify("refs/remotes/origin/master") || verify("refs/heads/master") {
        return Some("master".to_string());
    }
    None
}

/// Whether `branch` is considered the repository's default branch.
pub fn is_default_branch(cwd: &Path, branch: &str) -> bool {
    match default_branch(cwd) {
        Some(def) => def == branch,
        None => matches!(branch, "main" | "master"),
    }
}

/// Creates and checks out a new local branch at `cwd`, preserving uncommitted work.
pub fn create_branch(cwd: &Path, branch: &str) -> Result<String, String> {
    let branch = branch.trim();
    if !git::plain_branch(branch) {
        return Err("Enter a plain branch name (letters, numbers, /, -, _, .).".into());
    }
    let top = git::top(cwd).ok_or("This folder is not in a git repository.")?;
    if git::branch_exists(&top, branch) {
        return Err(format!("Branch '{branch}' already exists."));
    }
    git::git_write(&top, &["checkout", "-b", branch], None)?;
    Ok(branch.to_string())
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;
    use std::path::PathBuf;
    use std::process::Command;

    fn temp_repo(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-diff-opts-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        run_git(&dir, &["init", "-b", "main"]);
        run_git(&dir, &["config", "user.name", "Tester"]);
        run_git(&dir, &["config", "user.email", "tester@example.com"]);
        run_git(&dir, &["config", "commit.gpgsign", "false"]);
        dir
    }

    fn run_git(dir: &Path, args: &[&str]) -> String {
        let out = Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(args)
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "git {:?} failed: {}",
            args,
            String::from_utf8_lossy(&out.stderr)
        );
        String::from_utf8_lossy(&out.stdout).into_owned()
    }

    #[test]
    fn diff_source_serde_matches_wire_shape() {
        assert_eq!(
            serde_json::from_str::<DiffSource>(r#""uncommitted""#).unwrap(),
            DiffSource::Uncommitted
        );
        assert_eq!(
            serde_json::from_str::<DiffSource>(r#""branch""#).unwrap(),
            DiffSource::Branch
        );
        assert_eq!(
            serde_json::from_str::<DiffSource>(r#"{"commit":"abc123"}"#).unwrap(),
            DiffSource::Commit("abc123".into())
        );
    }

    #[test]
    fn recent_commits_and_per_commit_diffs() {
        let dir = temp_repo("commits");
        assert_eq!(recent_commits(&dir, 10), Some(Vec::new()));

        std::fs::write(dir.join("a.txt"), "one\ntwo\n").unwrap();
        run_git(&dir, &["add", "a.txt"]);
        run_git(&dir, &["commit", "-m", "Initial commit"]);

        std::fs::write(dir.join("a.txt"), "one\nchanged\n").unwrap();
        run_git(&dir, &["add", "a.txt"]);
        run_git(&dir, &["commit", "-m", "Second commit"]);

        let commits = recent_commits(&dir, 10).unwrap();
        assert_eq!(commits.len(), 2);
        assert_eq!(commits[0].subject, "Second commit");
        assert_eq!(commits[0].author, "Tester");
        assert_eq!(commits[1].subject, "Initial commit");
        assert_eq!(recent_commits(&dir, 1).unwrap().len(), 1);

        let second = workspace_diff_v2(&dir, DiffSource::Commit(commits[0].sha.clone()), false).unwrap();
        assert_eq!(second.diff.files.len(), 1);
        assert_eq!(second.diff.files[0].path, "a.txt");
        assert_eq!(second.diff.files[0].added, 1);
        assert_eq!(second.diff.files[0].removed, 1);
        assert_eq!(second.commit.as_ref().unwrap().sha, commits[0].sha);

        // Root commit diff shows initial file addition.
        let root = workspace_diff_v2(&dir, DiffSource::Commit(commits[1].sha.clone()), false).unwrap();
        assert_eq!(root.diff.files[0].added, 2);

        // Rejects non-hex refs or flags.
        assert!(workspace_diff_v2(&dir, DiffSource::Commit("--stat".into()), false).is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn ignore_whitespace_hides_indentation_only_edits() {
        let dir = temp_repo("ws");
        std::fs::write(dir.join("code.rs"), "fn main() {\n    let x = 1;\n}\n").unwrap();
        run_git(&dir, &["add", "code.rs"]);
        run_git(&dir, &["commit", "-m", "Init"]);

        // Uncommitted indentation-only edit.
        std::fs::write(dir.join("code.rs"), "fn main() {\n        let x = 1;\n}\n").unwrap();
        let raw = workspace_diff_v2(&dir, DiffSource::Uncommitted, false).unwrap();
        assert_eq!(raw.diff.files.len(), 1);
        assert!(raw.mark.is_some());

        let ws = workspace_diff_v2(&dir, DiffSource::Uncommitted, true).unwrap();
        assert!(ws.diff.files.is_empty(), "whitespace-only edit is hidden with ignore_whitespace");
        assert!(ws.mark.is_none(), "commit mark is withheld when whitespace changes are hidden");

        // Committed indentation edit with -w on commit diff.
        run_git(&dir, &["add", "code.rs"]);
        run_git(&dir, &["commit", "-m", "Indent only"]);
        let head = recent_commits(&dir, 1).unwrap().pop().unwrap();
        let c_raw = workspace_diff_v2(&dir, DiffSource::Commit(head.sha.clone()), false).unwrap();
        assert_eq!(c_raw.diff.files.len(), 1);
        let c_ws = workspace_diff_v2(&dir, DiffSource::Commit(head.sha), true).unwrap();
        assert!(c_ws.diff.files.is_empty());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn default_branch_detection_and_branch_creation() {
        let dir = temp_repo("branch");
        std::fs::write(dir.join("a.txt"), "hello\n").unwrap();
        run_git(&dir, &["add", "a.txt"]);
        run_git(&dir, &["commit", "-m", "Init"]);

        assert_eq!(default_branch(&dir).as_deref(), Some("main"));
        assert!(is_default_branch(&dir, "main"));
        assert!(!is_default_branch(&dir, "feat/x"));

        // Preserves uncommitted changes when creating a new branch.
        std::fs::write(dir.join("a.txt"), "hello world\n").unwrap();
        assert_eq!(create_branch(&dir, "feat/work").unwrap(), "feat/work");
        assert_eq!(
            run_git(&dir, &["rev-parse", "--abbrev-ref", "HEAD"]).trim(),
            "feat/work"
        );
        assert_eq!(
            std::fs::read_to_string(dir.join("a.txt")).unwrap(),
            "hello world\n"
        );
        assert!(!is_default_branch(&dir, "feat/work"));
        assert!(create_branch(&dir, "feat/work").is_err());
        assert!(create_branch(&dir, "--bad").is_err());

        let _ = std::fs::remove_dir_all(&dir);
    }
}
