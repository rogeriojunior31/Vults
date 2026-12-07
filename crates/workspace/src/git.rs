//! What changed in a session's folder during a turn, besides the edits its agent told of: its
//! commands write files too (`sed -i`, `mv`, a generator). Two looks at the folder's repository, at
//! the turn's start and at its end, compared by each file's size and modification time.
//!
//! Turn metadata only lists files from the index/ignore rules (`ls-files`). The on-demand
//! working-tree preview additionally reads raw Git objects and compares local text in-process.
//! Neither path runs worktree filters, fsmonitor or hooks, and the index is never written.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant, SystemTime};

/// Files a look lists, at most: past it the repository is too big to stat twice a turn, and the
/// turn gets nothing from it.
pub(crate) const MAX_FILES: usize = 100_000;

/// How long git may take: a folder on a hung share gives the look up instead of a thread.
pub(crate) const GIT_TIMEOUT: Duration = Duration::from_secs(10);

/// The repository's files at one moment, by their path in it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Look {
    top: PathBuf,
    /// Size and modification time; none for a file that is gone (a deleted tracked one).
    files: HashMap<String, Option<(u64, SystemTime)>>,
}

impl Look {
    /// How many files it lists: what keeping it costs.
    pub fn len(&self) -> usize {
        self.files.len()
    }

    pub fn is_empty(&self) -> bool {
        self.files.is_empty()
    }
}

/// The `git` this process runs, when it is not simply the one on its `PATH`.
static PROGRAM: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();

/// Names the `git` to run, once, before the first call: the bridge names the distro's own by
/// its file, since WSL also puts the Windows folders on its `PATH`.
pub fn use_program(git: PathBuf) {
    let _ = PROGRAM.set(git);
}

pub(crate) fn program() -> &'static Path {
    PROGRAM.get().map_or(Path::new("git"), PathBuf::as_path)
}

/// How long a commit may take: the repository's own hooks run in it.
const COMMIT_TIMEOUT: Duration = Duration::from_secs(120);

/// A mark of what a working-tree diff showed: a commit goes ahead only on the same mark, so it
/// takes exactly what the user saw (section 4, commit from Changes).
pub fn mark(diff: &vults_core::Diff) -> String {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    serde_json::to_string(diff).unwrap_or_default().hash(&mut h);
    format!("{:016x}", h.finish())
}

/// Commits everything uncommitted at `cwd` (`git add -A`, then `git commit`), as the user would in
/// a terminal: unlike every read here, the repository's hooks and signing run, because it is the
/// user's own commit, made by their click. Its short id.
pub fn commit_all(cwd: &Path, message: &str) -> Result<String, String> {
    let top = top(cwd).ok_or("This folder is not in a git repository.")?;
    git_write(&top, &["add", "-A"], None)?;
    git_write(&top, &["commit", "-q", "-F", "-"], Some(message))?;
    git(&top, &["rev-parse", "--short", "HEAD"])
        .map(|id| id.trim().to_owned())
        .ok_or_else(|| "The commit was made, but its id could not be read.".into())
}

/// Commit from Changes: everything uncommitted at `cwd`, only if it still reads as the diff the
/// user saw (`seen`, its [`mark`]). Errors `stale` when it moved, and `cut` when the diff left
/// something out (a binary, a large file, past the budget): `git add -A` would take what the user
/// never saw, and the mark does not cover it.
pub fn commit_seen(cwd: &Path, message: &str, seen: &str) -> Result<String, String> {
    commit_shown(cwd, message, seen, |diff| diff)
}

/// [`commit_seen`] where the diff was shown through `shown` (the bridge trims one to a frame,
/// [`crate::wire::fit`]): the same trim is applied before the marks are compared, and a diff it
/// had to cut is never committed.
pub fn commit_shown(
    cwd: &Path,
    message: &str,
    seen: &str,
    shown: impl Fn(vults_core::Diff) -> vults_core::Diff,
) -> Result<String, String> {
    let now = shown(workspace_diff(cwd).ok_or("The folder's changes could not be read.")?);
    if mark(&now) != seen {
        return Err("stale".into());
    }
    if now.cut {
        return Err("cut".into());
    }
    commit_all(cwd, message)
}

/// How many commits the checkout's branch has that its upstream lacks: none without an upstream.
pub fn ahead(cwd: &Path) -> Option<u32> {
    git(cwd, &["rev-list", "--count", "@{upstream}..HEAD"])?
        .trim()
        .parse()
        .ok()
}

/// Where a folder's project instructions and actions are kept: for a folder in a linked worktree,
/// the same place in the repository's main checkout, so every worktree shares them; any other
/// folder as it is.
pub fn project_root(folder: &Path) -> PathBuf {
    let linked = || -> Option<PathBuf> {
        let top = top(folder)?;
        let main = worktrees(&top)?.into_iter().next()?.path;
        let canon = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
        if canon(&main) == canon(&top) {
            return None;
        }
        // git spells paths with `/`; the app keys them as the OS spells them.
        let main = PathBuf::from(main.to_string_lossy().replace('/', std::path::MAIN_SEPARATOR_STR));
        let rel = folder.strip_prefix(&top).ok()?;
        Some(if rel.as_os_str().is_empty() {
            main
        } else {
            main.join(rel)
        })
    };
    linked().unwrap_or_else(|| folder.to_path_buf())
}

/// Pushes `branch` to `origin`, setting it as its upstream: the forge bar's *Push*, on the user's
/// click after a confirmation. Only the branch checked out at `cwd` goes, as the user would push
/// it from a terminal; credentials are git's own, and with none it fails instead of asking.
pub fn push(cwd: &Path, branch: &str) -> Result<(), String> {
    if !plain_branch(branch) {
        return Err("That is not a branch name git pushes as it is.".into());
    }
    let top = top(cwd).ok_or("This folder is not in a git repository.")?;
    let head = git(&top, &["rev-parse", "--abbrev-ref", "HEAD"]).map(|h| h.trim().to_owned());
    if head.as_deref() != Some(branch) {
        return Err("The folder is on another branch now: look again before pushing.".into());
    }
    git_write(&top, &["push", "--set-upstream", "origin", branch], None)
}

/// A git that may start others (ssh, a credential helper, a hook), with the Windows job that
/// ends them all when it is stopped or the app quits; a job that cannot be made leaves it as is.
struct Contained {
    child: std::process::Child,
    #[cfg(windows)]
    _job: Option<vults_peer::job::TreeJob>,
}

fn spawn_contained(cmd: &mut Command) -> std::io::Result<Contained> {
    #[cfg(windows)]
    {
        use std::os::windows::io::AsRawHandle;
        std::os::windows::process::CommandExt::creation_flags(cmd, vults_peer::job::SUSPENDED_NO_WINDOW);
        let mut child = cmd.spawn()?;
        match vults_peer::job::contain(child.as_raw_handle(), child.id()) {
            Ok(job) => Ok(Contained { child, _job: job }),
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                Err(e)
            }
        }
    }
    #[cfg(not(windows))]
    Ok(Contained { child: cmd.spawn()? })
}

/// Git that writes: no prompt and no editor, at most [`COMMIT_TIMEOUT`]; its error's last lines.
pub(crate) fn git_write(dir: &Path, args: &[&str], input: Option<&str>) -> Result<(), String> {
    let mut git = Command::new(program());
    git.arg("-C")
        .arg(dir)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_EDITOR", "true")
        .stdin(if input.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    let mut contained = spawn_contained(&mut git).map_err(|_| "git could not be started.".to_string())?;
    let child = &mut contained.child;
    if let (Some(text), Some(mut stdin)) = (input, child.stdin.take()) {
        let text = text.to_owned();
        std::thread::spawn(move || {
            let _ = stdin.write_all(text.as_bytes());
        });
    }
    let stderr = child.stderr.take();
    let reader = std::thread::spawn(move || {
        let mut out = String::new();
        if let Some(mut e) = stderr {
            let _ = e.by_ref().take(64 * 1024).read_to_string(&mut out);
        }
        out
    });
    let deadline = Instant::now() + COMMIT_TIMEOUT;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(20)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("git took too long and was stopped.".into());
            }
        }
    };
    let said = reader.join().unwrap_or_default();
    if status.success() {
        return Ok(());
    }
    let lines: Vec<&str> = said.lines().filter(|l| !l.trim().is_empty()).collect();
    let tail = lines[lines.len().saturating_sub(4)..].join(
        "
",
    );
    Err(if tail.is_empty() {
        format!("git {} failed.", args[0])
    } else {
        tail
    })
}

/// A look at the repository `cwd` is in; none outside one, or when git can't tell.
pub fn look(cwd: &Path) -> Option<Look> {
    let top = top(cwd)?;
    let out = git(
        &top,
        &["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    )?;
    let names: Vec<&str> = out.split('\0').filter(|n| !n.is_empty()).collect();
    if names.len() > MAX_FILES {
        return None;
    }
    let files = names
        .into_iter()
        .map(|name| {
            let meta = std::fs::symlink_metadata(top.join(name))
                .ok()
                .and_then(|m| Some((m.len(), m.modified().ok()?)));
            (name.to_string(), meta)
        })
        .collect();
    Some(Look { top, files })
}

/// The repository's top, spelled from `cwd`: git resolves symlinks (`/home` on some systems), and
/// the agent names its files under the folder it was given.
pub(crate) fn top(cwd: &Path) -> Option<PathBuf> {
    let prefix = git(cwd, &["rev-parse", "--show-prefix"])?;
    let up = Path::new(prefix.trim_end()).components().count();
    let mut top = cwd.to_path_buf();
    for _ in 0..up {
        if !top.pop() {
            return None;
        }
    }
    Some(top)
}

/// The working tree `cwd` is in, as one path to compare: two folders of one checkout give the
/// same, two worktrees of one repository do not.
pub fn checkout(cwd: &Path) -> Option<PathBuf> {
    let top = top(cwd)?;
    Some(top.canonicalize().unwrap_or(top))
}

/// The absolute paths of the files that showed up or moved between the two looks, sorted; none
/// when the folder is in another repository since. A file left as it was, however dirty, is not
/// the turn's.
pub fn changed(before: &Look, after: &Look) -> Vec<String> {
    if before.top != after.top {
        return Vec::new();
    }
    let mut out: Vec<String> = after
        .files
        .iter()
        .filter(|(name, meta)| before.files.get(*name) != Some(meta))
        // Git names files with `/`: joined with the OS's separator, as the agents name them.
        .map(|(name, _)| {
            after
                .top
                .join(name.replace('/', std::path::MAIN_SEPARATOR_STR))
                .to_string_lossy()
                .into_owned()
        })
        .collect();
    out.sort();
    out
}

/// Git in `dir`, reading only: no prompt, no lock, nothing of the repository's config that runs a
/// program, and at most [`GIT_TIMEOUT`]. Its output, or none when it fails.
pub(crate) fn git(dir: &Path, args: &[&str]) -> Option<String> {
    git_raw(dir, args, None, 32 * 1024 * 1024).map(|out| String::from_utf8_lossy(&out).into_owned())
}

pub(crate) fn git_raw(dir: &Path, args: &[&str], input: Option<Vec<u8>>, cap: usize) -> Option<Vec<u8>> {
    let mut git = Command::new(program());
    // The app has no console: without this each look at a turn opens a console window.
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut git, 0x0800_0000);
    let mut child = git
        .arg("-C")
        .arg(dir)
        .args(["-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null"])
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_NO_LAZY_FETCH", "1")
        .stdin(if input.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    if let Some(input) = input {
        let mut stdin = child.stdin.take()?;
        std::thread::spawn(move || {
            let _ = stdin.write_all(&input);
        });
    }
    // Read on another thread: a full pipe would stop git before it exits.
    let stdout = child.stdout.take()?;
    let reader = std::thread::spawn(move || {
        let mut out = Vec::new();
        stdout.take(cap as u64 + 1).read_to_end(&mut out).map(|_| out)
    });
    let deadline = Instant::now() + GIT_TIMEOUT;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(10)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    };
    let out = reader.join().ok()?.ok()?;
    (status.success() && out.len() <= cap).then_some(out)
}

/// Current working-tree content against HEAD, including command/script edits and new files.
/// Raw Git objects only: never diff the worktree through Git (which can execute clean filters).
pub fn workspace_diff(cwd: &Path) -> Option<vults_core::Diff> {
    use std::collections::{BTreeMap, BTreeSet};
    use vults_core::{Diff, FileDiff, Hunk};
    const FILE_BYTES: usize = 256 * 1024;
    const TOTAL_BYTES: usize = 16 * 1024 * 1024;
    const LINES: usize = 16_000;
    let top = top(cwd)?.canonicalize().ok()?;
    let listed = git(
        &top,
        &["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    )?;
    let head = if git(&top, &["rev-parse", "--verify", "HEAD"]).is_some() {
        git(&top, &["ls-tree", "-rz", "--full-tree", "HEAD"])?
    } else {
        String::new()
    };
    let mut objects = BTreeMap::new();
    for entry in head.split('\0').filter(|e| !e.is_empty()) {
        let (meta, path) = entry.split_once('\t')?;
        let mut parts = meta.split_whitespace();
        let mode = parts.next()?;
        let kind = parts.next()?;
        let oid = parts.next()?;
        if kind == "blob" && mode != "120000" && oid.bytes().all(|b| b.is_ascii_hexdigit()) {
            objects.insert(path.to_string(), oid.to_string());
        }
    }
    let mut paths: BTreeSet<String> = listed
        .split('\0')
        .filter(|n| !n.is_empty())
        .map(str::to_owned)
        .collect();
    paths.extend(objects.keys().cloned());
    if paths.len() > MAX_FILES {
        return None;
    }
    let ids: BTreeSet<_> = objects.values().cloned().collect();
    let mut eligible = BTreeSet::new();
    let mut budget = 0usize;
    if !ids.is_empty() {
        let input = ids
            .iter()
            .map(|s| format!("{s}\n"))
            .collect::<String>()
            .into_bytes();
        let sizes = git_raw(
            &top,
            &["cat-file", "--batch-check"],
            Some(input),
            16 * 1024 * 1024,
        )?;
        for line in std::str::from_utf8(&sizes).ok()?.lines() {
            let p: Vec<_> = line.split_whitespace().collect();
            if p.len() != 3 || p[1] != "blob" {
                return None;
            }
            let size: usize = p[2].parse().ok()?;
            if size <= FILE_BYTES && budget.saturating_add(size) <= TOTAL_BYTES {
                budget += size;
                eligible.insert(p[0].to_string());
            }
        }
    }
    let mut blobs = HashMap::new();
    if !eligible.is_empty() {
        let input = eligible
            .iter()
            .map(|s| format!("{s}\n"))
            .collect::<String>()
            .into_bytes();
        let raw = git_raw(
            &top,
            &["cat-file", "--batch"],
            Some(input),
            TOTAL_BYTES + 16 * 1024 * 1024,
        )?;
        let mut at = 0;
        while at < raw.len() {
            let end = at + raw[at..].iter().position(|b| *b == b'\n')?;
            let meta: Vec<_> = std::str::from_utf8(&raw[at..end])
                .ok()?
                .split_whitespace()
                .collect();
            if meta.len() != 3 || meta[1] != "blob" {
                return None;
            }
            let size: usize = meta[2].parse().ok()?;
            at = end + 1;
            let bytes = raw.get(at..at.checked_add(size)?)?;
            if !bytes.contains(&0)
                && let Ok(text) = std::str::from_utf8(bytes)
            {
                blobs.insert(meta[0].to_string(), text.to_string());
            }
            at = at.checked_add(size + 1)?;
        }
    }
    let mut result = Diff::default();
    let mut kept = 0usize;
    let mut read = 0usize;
    for path in paths {
        if Path::new(&path)
            .components()
            .any(|p| !matches!(p, std::path::Component::Normal(_)))
        {
            result.cut = true;
            continue;
        }
        let before = match objects.get(&path) {
            Some(oid) => match blobs.get(oid) {
                Some(s) => s.as_str(),
                None => {
                    result.cut = true;
                    continue;
                }
            },
            None => "",
        };
        let file = top.join(&path);
        let after = match std::fs::symlink_metadata(&file) {
            Ok(meta) => {
                if !meta.is_file()
                    || meta.len() > FILE_BYTES as u64
                    || !file.canonicalize().ok()?.starts_with(&top)
                {
                    result.cut = true;
                    continue;
                }
                read = read.saturating_add(meta.len() as usize);
                if read > TOTAL_BYTES {
                    result.cut = true;
                    break;
                }
                let raw = std::fs::read(&file).ok()?;
                if raw.contains(&0) {
                    result.cut = true;
                    continue;
                }
                match String::from_utf8(raw) {
                    Ok(s) => s,
                    Err(_) => {
                        result.cut = true;
                        continue;
                    }
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
            Err(_) => return None,
        };
        // Line endings git converts on checkout (`core.autocrlf`) are not a change: a file that
        // differs from its blob only by them is left out, and one that changed shows its lines.
        let after = if after.contains("\r\n") && !before.contains('\r') {
            after.replace("\r\n", "\n")
        } else {
            after
        };
        if before == after {
            continue;
        }
        let patch = vults_agent_config::unified(before, &after, "file");
        let mut f = FileDiff {
            path,
            added: 0,
            removed: 0,
            hunks: Vec::new(),
        };
        for line in patch.lines().skip(2) {
            if let Some(header) = line.strip_prefix("@@ -") {
                let (old, rest) = header.split_once(" +")?;
                let (new, _) = rest.split_once(" @@")?;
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
                if kept < LINES {
                    if line.chars().count() > 5000 {
                        result.cut = true;
                    }
                    h.lines.push(line.chars().take(5000).collect());
                    kept += 1;
                } else {
                    result.cut = true;
                }
            }
        }
        result.files.push(f);
        if kept >= LINES {
            result.cut = true;
            break;
        }
    }
    Some(result)
}

/// What the branch checked out at `cwd` committed since it left its base (section 4, step 6): the
/// base (`origin/HEAD`, else `origin/main`/`origin/master`, else `main`/`master`), how many
/// commits it is ahead, and the diff from their merge base to HEAD. Read from git's objects only:
/// two commits are compared, no working file is opened, and external diff drivers and textconv are
/// off. None outside a repository or with no base to compare to.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct BranchDiff {
    pub base: String,
    pub ahead: u32,
    pub diff: vults_core::Diff,
}

pub fn branch_diff(cwd: &Path) -> Option<BranchDiff> {
    let top = top(cwd)?;
    let verify = |r: &str| git(&top, &["rev-parse", "--verify", "--quiet", r]).is_some();
    let base = git(&top, &["rev-parse", "--abbrev-ref", "origin/HEAD"])
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s != "origin/HEAD" && verify(s))
        .or_else(|| {
            ["origin/main", "origin/master", "main", "master"]
                .into_iter()
                .find(|r| verify(r))
                .map(str::to_string)
        })?;
    let merge_base = git(&top, &["merge-base", "HEAD", &base])?.trim().to_string();
    if !merge_base.bytes().all(|b| b.is_ascii_hexdigit()) || merge_base.is_empty() {
        return None;
    }
    let ahead = git(&top, &["rev-list", "--count", &format!("{merge_base}..HEAD")])?
        .trim()
        .parse()
        .ok()?;
    let patch = git(
        &top,
        &[
            "-c",
            "diff.external=",
            "diff",
            "--no-ext-diff",
            "--no-textconv",
            "--no-color",
            "--no-renames",
            "-U3",
            &merge_base,
            "HEAD",
            "--",
        ],
    )?;
    Some(BranchDiff {
        base,
        ahead,
        diff: parse_patch(&patch),
    })
}

/// git's unified diff, file by file, within the same budgets as the working-tree preview: a binary
/// file, an odd path or a diff past the budget sets `cut`.
pub(crate) fn parse_patch(patch: &str) -> vults_core::Diff {
    use vults_core::{Diff, FileDiff, Hunk};
    const LINES: usize = 16_000;
    let mut result = Diff::default();
    let mut kept = 0usize;
    for section in patch
        .split("\ndiff --git ")
        .map(|s| s.strip_prefix("diff --git ").unwrap_or(s))
    {
        if section.trim().is_empty() {
            continue;
        }
        let mut lines = section.lines();
        let mut path = None;
        let mut file = None;
        for line in lines.by_ref() {
            if line.starts_with("Binary files ") {
                result.cut = true;
                break;
            }
            if let Some(p) = line.strip_prefix("+++ b/") {
                path = Some(p.to_string());
            } else if line == "+++ /dev/null" {
                // Deleted: its name is on the --- line read before.
            } else if let Some(p) = line.strip_prefix("--- a/") {
                path = Some(p.to_string());
            }
            if line.starts_with("+++ ") {
                let name = path.take().unwrap_or_default();
                if name.is_empty()
                    || Path::new(&name)
                        .components()
                        .any(|c| !matches!(c, std::path::Component::Normal(_)))
                {
                    result.cut = true;
                    break;
                }
                file = Some(FileDiff {
                    path: name,
                    added: 0,
                    removed: 0,
                    hunks: Vec::new(),
                });
                break;
            }
        }
        let Some(mut f) = file else { continue };
        for line in lines {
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
                if kept < LINES {
                    h.lines.push(line.chars().take(5000).collect());
                    kept += 1;
                } else {
                    result.cut = true;
                }
            }
        }
        result.files.push(f);
    }
    result
}

/// The actions a repository proposes, as text: `.vults/actions.json` at the top of the checkout
/// `folder` is in (a worktree reads its own branch's file). None outside a repository or with no
/// such file. Only a regular file inside the checkout and under 64 KiB is read: never a link out
/// of it. Reading it runs nothing; what it proposes is kept only on the user's click.
pub fn actions_file(folder: &Path) -> Result<Option<String>, String> {
    const MAX: u64 = 64 * 1024;
    let Some(top) = top(folder).and_then(|t| t.canonicalize().ok()) else {
        return Ok(None);
    };
    let file = top.join(".vults").join("actions.json");
    let meta = match std::fs::symlink_metadata(&file) {
        Ok(meta) => meta,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err("unreadable".into()),
    };
    let inside = file.canonicalize().is_ok_and(|f| f.starts_with(&top));
    if !meta.is_file() || meta.len() > MAX || !inside {
        return Err("unreadable".into());
    }
    std::fs::read_to_string(&file)
        .map(Some)
        .map_err(|_| "unreadable".into())
}

/// One working tree of a repository, as `git worktree list` names it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Worktree {
    pub path: PathBuf,
    /// Its branch; none on a detached HEAD.
    pub branch: Option<String>,
}

/// The repository's working trees, the main one first. Git reads only its own metadata for this:
/// no worktree file is opened, so no filter runs.
pub fn worktrees(cwd: &Path) -> Option<Vec<Worktree>> {
    parse_worktrees(&git(cwd, &["worktree", "list", "--porcelain"])?)
}

fn parse_worktrees(out: &str) -> Option<Vec<Worktree>> {
    let mut list = Vec::new();
    for block in out.split("\n\n").filter(|b| !b.trim().is_empty()) {
        let mut path = None;
        let mut branch = None;
        let mut bare = false;
        for line in block.lines() {
            if let Some(p) = line.strip_prefix("worktree ") {
                path = Some(PathBuf::from(p));
            } else if let Some(b) = line.strip_prefix("branch ") {
                branch = Some(b.strip_prefix("refs/heads/").unwrap_or(b).to_string());
            } else if line == "bare" {
                bare = true;
            }
        }
        // A bare repository has no files to work in.
        if let (Some(path), false) = (path, bare) {
            list.push(Worktree { path, branch });
        }
    }
    Some(list)
}

/// A branch name git takes as it is: never an option, no `..`, a short plain spelling.
pub(crate) fn plain_branch(branch: &str) -> bool {
    !branch.is_empty()
        && branch.len() <= 200
        && !branch.starts_with('-')
        && !branch.contains("..")
        && !branch.ends_with('/')
        && branch
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | '-' | '_' | '.'))
}

/// A new worktree for a conversation (section 4, step 8): the folder it goes in, beside the
/// checkout, its new `vults/` branch, and what that branch starts from.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct WorktreePlan {
    pub path: PathBuf,
    pub branch: String,
    /// The branch the checkout is on; none on a detached HEAD (the new one starts at its commit).
    pub base: Option<String>,
}

/// Six letters and digits, different each call: a slug short enough to read in a folder name.
fn slug(round: u32) -> String {
    let nanos = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or_default();
    let mut n = (nanos ^ (u128::from(std::process::id()) << 40)).wrapping_add(u128::from(round) * 7919);
    let mut out = String::new();
    for _ in 0..6 {
        let d = (n % 36) as u32;
        out.push(char::from_digit(d, 36).unwrap_or('0'));
        n /= 36;
    }
    out
}

/// Where a new worktree of the checkout at `cwd` would go: `<repo>-<slug>` beside it, on
/// `vults/<slug>` from the branch checked out now. Reads only.
pub fn worktree_plan(cwd: &Path) -> Result<WorktreePlan, String> {
    let top = top(cwd).ok_or("This folder is not in a git repository.")?;
    git(&top, &["rev-parse", "--verify", "--quiet", "HEAD"])
        .ok_or("This repository has no commit yet: commit once before making a worktree.")?;
    // Named after the main checkout, so a worktree of a worktree does not grow its name.
    let main = worktrees(&top)
        .and_then(|list| list.into_iter().next())
        .map_or_else(|| top.clone(), |w| w.path);
    let name = main
        .file_name()
        .or_else(|| top.file_name())
        .map(|n| n.to_string_lossy().into_owned())
        .ok_or("This repository has no folder beside it for a worktree.")?;
    let parent = top
        .parent()
        .ok_or("This repository has no folder beside it for a worktree.")?;
    let base = git(&top, &["rev-parse", "--abbrev-ref", "HEAD"])
        .map(|h| h.trim().to_owned())
        .filter(|h| h != "HEAD" && !h.is_empty());
    for round in 0..16 {
        let s = slug(round);
        let path = parent.join(format!("{name}-{s}"));
        let branch = format!("vults/{s}");
        if !path.exists() && !branch_exists(&top, &branch) {
            return Ok(WorktreePlan { path, branch, base });
        }
    }
    Err("No free name for a worktree beside this one.".into())
}

pub(crate) fn branch_exists(top: &Path, branch: &str) -> bool {
    git(
        top,
        &[
            "rev-parse",
            "--verify",
            "--quiet",
            &format!("refs/heads/{branch}"),
        ],
    )
    .is_some()
}

/// Makes the worktree a plan named, on the user's click: `git worktree add -b <branch> <path>
/// HEAD` from the checkout at `cwd`. Only a plan's shape is taken: a sibling folder that does
/// not exist yet, a new `vults/` branch, neither spelled as an option.
pub fn worktree_add(cwd: &Path, path: &Path, branch: &str) -> Result<(), String> {
    let top = top(cwd).ok_or("This folder is not in a git repository.")?;
    if !branch.starts_with("vults/") || !plain_branch(branch) {
        return Err("That is not a branch Vults makes for a worktree.".into());
    }
    let leaf = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    if !path.is_absolute() || leaf.is_empty() || leaf.starts_with(['-', '.']) || path.parent() != top.parent()
    {
        return Err("A worktree goes in a new folder beside the repository's.".into());
    }
    if path.exists() {
        return Err("That folder exists already: look again for another name.".into());
    }
    if branch_exists(&top, branch) {
        return Err("That branch exists already: look again for another name.".into());
    }
    let spelled = path.to_string_lossy();
    git_write(
        &top,
        &["worktree", "add", "-q", "-b", branch, "--", &spelled, "HEAD"],
        None,
    )
}

/// Removes a worktree Vults made, on the user's click, only while it has nothing uncommitted:
/// `git worktree remove` (never `--force`) from its main checkout. Its branch stays, with
/// whatever was committed on it.
pub fn worktree_remove(path: &Path) -> Result<(), String> {
    if !path.is_dir() {
        return Err("That worktree is gone already.".into());
    }
    let list = worktrees(path).ok_or("That folder is not a git worktree.")?;
    let canon = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    let mine = canon(path);
    let main = list
        .first()
        .map(|w| canon(&w.path))
        .ok_or("That folder is not a git worktree.")?;
    if main == mine || !list.iter().skip(1).any(|w| canon(&w.path) == mine) {
        return Err("Only a linked worktree is removed, never the main checkout.".into());
    }
    match changes(path) {
        Some(0) => {}
        Some(_) => {
            return Err(
                "The worktree has uncommitted changes, so it stays. Commit or discard them first.".into(),
            );
        }
        None => return Err("Vults could not tell whether the worktree is clean, so it stays.".into()),
    }
    // `git worktree remove` deletes ignored files too (a .env, local config): those stay with it.
    let ignored = git(
        path,
        &[
            "ls-files",
            "-z",
            "--others",
            "--ignored",
            "--exclude-standard",
            "--directory",
        ],
    )
    .ok_or("Vults could not tell whether the worktree is clean, so it stays.")?;
    if ignored.split('\0').any(|n| !n.is_empty()) {
        return Err(
            "The worktree holds ignored files, such as a .env or build output, so it stays. Remove them first, or remove the worktree from a terminal."
                .into(),
        );
    }
    let spelled = path.to_string_lossy();
    // Git has the last word: it may count a file as changed that reads the same here (line
    // endings under `core.autocrlf`). It then removes nothing, and the sentence says why.
    git_write(&main, &["worktree", "remove", "--", &spelled], None).map_err(|e| {
        if e.contains("contains modified or untracked files") {
            "The worktree has uncommitted changes, so it stays. Commit or discard them first.".to_string()
        } else {
            e
        }
    })
}

/// Largest file whose text is compared with its blob when only its time moved; a bigger one counts.
const COMPARE_BYTES: u64 = 1024 * 1024;

/// How many files are not committed in the working tree at `cwd`: staged, modified, deleted or new.
/// Git's own stat data in the index says which files may have moved; only those are read and
/// compared with their blob here, so no filter, fsmonitor or hook runs and the index is not written.
pub fn changes(cwd: &Path) -> Option<usize> {
    let top = top(cwd)?;
    let mut changed = std::collections::BTreeSet::new();
    // Staged: the index against HEAD, which reads no working file (none on a repository with no commit).
    if let Some(out) = git(&top, &["diff-index", "-z", "--cached", "--name-only", "HEAD"]) {
        changed.extend(out.split('\0').filter(|n| !n.is_empty()).map(str::to_owned));
    }
    let untracked = git(&top, &["ls-files", "-z", "--others", "--exclude-standard"])?;
    changed.extend(untracked.split('\0').filter(|n| !n.is_empty()).map(str::to_owned));
    let entries = parse_index(&git(&top, &["ls-files", "-z", "--stage", "--debug"])?)?;
    if entries.len() > MAX_FILES {
        return None;
    }
    let mut suspects = Vec::new();
    for e in entries {
        // A submodule's commit is its own repository's business.
        if e.mode == "160000" || changed.contains(&e.path) {
            continue;
        }
        let Ok(meta) = std::fs::symlink_metadata(top.join(&e.path)) else {
            changed.insert(e.path);
            continue;
        };
        let mtime = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(SystemTime::UNIX_EPOCH).ok());
        // A git built without nanosecond times writes 0 for them.
        let same_time = mtime
            .is_some_and(|t| t.as_secs() == e.mtime.0 && (e.mtime.1 == 0 || t.subsec_nanos() == e.mtime.1));
        if meta.len() == e.size && same_time {
            continue;
        }
        if e.mode == "120000" || !meta.is_file() || meta.len() > COMPARE_BYTES {
            changed.insert(e.path);
        } else {
            suspects.push(e);
        }
    }
    if !suspects.is_empty() {
        let input = suspects
            .iter()
            .map(|e| format!("{}\n", e.oid))
            .collect::<String>()
            .into_bytes();
        let raw = git_raw(
            &top,
            &["cat-file", "--batch"],
            Some(input),
            suspects.len() * (COMPARE_BYTES as usize + 128),
        )?;
        let mut at = 0;
        for e in suspects {
            let end = at + raw.get(at..)?.iter().position(|b| *b == b'\n')?;
            let size: usize = std::str::from_utf8(&raw[at..end])
                .ok()?
                .split_whitespace()
                .nth(2)?
                .parse()
                .ok()?;
            let blob = raw.get(end + 1..end + 1 + size)?;
            at = end + 1 + size + 1;
            let file = std::fs::read(top.join(&e.path)).unwrap_or_default();
            // Line endings git converts on checkout (`core.autocrlf`) are not a change.
            let plain = |b: &[u8]| b.iter().copied().filter(|c| *c != b'\r').collect::<Vec<_>>();
            if file != blob && plain(&file) != plain(blob) {
                changed.insert(e.path);
            }
        }
    }
    Some(changed.len())
}

/// One index entry with what `changes` compares: its mode, blob, path, modification time and size.
struct Entry {
    mode: String,
    oid: String,
    path: String,
    mtime: (u64, u32),
    size: u64,
}

/// `git ls-files -z --stage --debug`: `mode oid stage\tpath\0` then indented stat lines ending at
/// `flags:`.
fn parse_index(out: &str) -> Option<Vec<Entry>> {
    let mut list = Vec::new();
    let mut rest = out;
    while let Some(nul) = rest.find('\0') {
        let head = &rest[..nul];
        rest = &rest[nul + 1..];
        let (meta, path) = head.split_once('\t')?;
        let mut m = meta.split_whitespace();
        let (mode, oid) = (m.next()?.to_string(), m.next()?.to_string());
        let mut mtime = (0, 0);
        let mut size = u64::MAX;
        loop {
            let (line, after) = rest.split_once('\n').unwrap_or((rest, ""));
            rest = after;
            let line = line.trim();
            if let Some(v) = line.strip_prefix("mtime:") {
                let (s, n) = v.trim().split_once(':')?;
                mtime = (s.parse().ok()?, n.parse().ok()?);
            } else if let Some(v) = line.strip_prefix("size:") {
                size = v.split_whitespace().next()?.parse().ok()?;
            }
            if line.contains("flags:") || rest.is_empty() {
                break;
            }
        }
        list.push(Entry {
            mode,
            oid,
            path: path.to_string(),
            mtime,
            size,
        });
    }
    Some(list)
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn changes_counts_edits_new_deleted_and_staged_but_not_a_rewrite_with_the_same_text() {
        let dir = repo("changes-count");
        let marker = dir.join(".git").join("filter-ran");
        // `sh` reads `\` as an escape: the marker's path with `/`, on Windows too.
        let filter = format!(
            "sh -c 'touch {}; cat'",
            marker.display().to_string().replace('\\', "/")
        );
        assert!(
            Command::new("git")
                .arg("-C")
                .arg(&dir)
                .args(["config", "filter.x.clean", &filter])
                .status()
                .unwrap()
                .success()
        );
        std::fs::write(
            dir.join(".git/info/attributes"),
            "* filter=x
",
        )
        .unwrap();
        assert_eq!(changes(&dir), Some(0));
        // Written again with the same text: its time moved, its content did not.
        std::thread::sleep(Duration::from_millis(20));
        std::fs::write(
            dir.join("kept.rs"),
            "a
",
        )
        .unwrap();
        assert_eq!(changes(&dir), Some(0));
        std::fs::write(
            dir.join("dirty.rs"),
            "b
",
        )
        .unwrap();
        std::fs::write(
            dir.join("new.rs"),
            "n
",
        )
        .unwrap();
        std::fs::remove_file(dir.join(".gitignore")).unwrap();
        assert_eq!(changes(&dir), Some(3));
        // (`git add` below runs the filter itself: checked before it.)
        assert!(!marker.exists(), "counting changes ran a clean filter");
        let staged = dir.join("staged.rs");
        std::fs::write(
            &staged, "s
",
        )
        .unwrap();
        assert!(
            Command::new("git")
                .arg("-C")
                .arg(&dir)
                .args(["add", "staged.rs"])
                .status()
                .unwrap()
                .success()
        );
        assert_eq!(changes(&dir), Some(4));
    }

    #[test]
    fn worktree_list_reads_branches_detached_and_skips_bare() {
        let out = "worktree /src/vults\nHEAD 1111\nbranch refs/heads/main\n\nworktree /src/vults-wt\nHEAD 2222\ndetached\n\nworktree /src/bare.git\nbare\n\nworktree /src/vults-fix\nHEAD 3333\nbranch refs/heads/fix/a\nprunable gitdir file points to non-existent location\n";
        let list = parse_worktrees(out).unwrap();
        assert_eq!(list.len(), 3);
        assert_eq!(list[0].branch.as_deref(), Some("main"));
        assert_eq!(list[1].branch, None);
        assert_eq!(list[2].path, PathBuf::from("/src/vults-fix"));
        assert_eq!(list[2].branch.as_deref(), Some("fix/a"));
    }

    fn repo(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-folder-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let run = |args: &[&str]| {
            let ok = Command::new("git")
                .arg("-C")
                .arg(&dir)
                .args(args)
                .output()
                .unwrap();
            assert!(ok.status.success(), "{}", String::from_utf8_lossy(&ok.stderr));
        };
        run(&["init", "-q"]);
        std::fs::write(dir.join("kept.rs"), "a\n").unwrap();
        std::fs::write(dir.join("dirty.rs"), "a\n").unwrap();
        std::fs::write(dir.join(".gitignore"), "target/\n").unwrap();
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

    /// A checkout under `core.autocrlf`: every file ends its lines in CRLF, its blob in LF.
    #[test]
    fn line_endings_git_converts_are_not_a_change_and_a_real_one_shows_its_lines_only() {
        let dir = repo("crlf-diff");
        std::fs::write(dir.join("kept.rs"), "a\r\n").unwrap();
        std::fs::write(dir.join("dirty.rs"), "a\r\nb\r\n").unwrap();
        let diff = workspace_diff(&dir).unwrap();
        let files: Vec<_> = diff
            .files
            .iter()
            .map(|f| (f.path.as_str(), f.added, f.removed))
            .collect();
        assert_eq!(files, [("dirty.rs", 1, 0)]);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_repositorys_actions_file_is_read_only_from_inside_the_checkout() {
        let dir = repo("actions-file");
        assert_eq!(actions_file(&dir), Ok(None), "no file, no proposal");
        std::fs::create_dir_all(dir.join(".vults")).unwrap();
        std::fs::write(dir.join(".vults/actions.json"), r#"{"actions":[]}"#).unwrap();
        assert_eq!(actions_file(&dir).unwrap().as_deref(), Some(r#"{"actions":[]}"#));
        assert_eq!(
            actions_file(&dir.join(".vults")).unwrap().as_deref(),
            Some(r#"{"actions":[]}"#),
            "from a subfolder too"
        );
        std::fs::write(dir.join(".vults/actions.json"), vec![b' '; 64 * 1024 + 1]).unwrap();
        assert!(actions_file(&dir).is_err(), "a file past the limit is not read");
        std::fs::remove_file(dir.join(".vults/actions.json")).unwrap();
        std::fs::create_dir(dir.join(".vults/actions.json")).unwrap();
        assert!(actions_file(&dir).is_err(), "only a regular file");
        let outside = std::env::temp_dir().join(format!("vults-actions-none-{}", std::process::id()));
        std::fs::create_dir_all(&outside).unwrap();
        assert_eq!(
            actions_file(&outside),
            Ok(None),
            "outside a repository nothing is proposed"
        );
        std::fs::remove_dir_all(&outside).ok();
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn a_branch_is_compared_with_its_base_from_gits_objects() {
        let dir = repo("branch-diff");
        let run = |args: &[&str]| {
            assert!(
                Command::new("git")
                    .arg("-C")
                    .arg(&dir)
                    .args(["-c", "user.name=t", "-c", "user.email=t@t"])
                    .args(args)
                    .status()
                    .unwrap()
                    .success()
            )
        };
        run(&["branch", "-M", "main"]);
        assert!(
            branch_diff(&dir).is_some_and(|b| b.ahead == 0 && b.diff.files.is_empty()),
            "on its base: nothing ahead"
        );
        run(&["checkout", "-q", "-b", "feat/x"]);
        std::fs::write(
            dir.join("kept.rs"),
            "a
b
",
        )
        .unwrap();
        std::fs::write(
            dir.join("new.rs"),
            "new
",
        )
        .unwrap();
        std::fs::write(dir.join("blob.bin"), [0u8, 1, 2]).unwrap();
        run(&["add", "-A"]);
        run(&["commit", "-qm", "one"]);
        std::fs::remove_file(dir.join("dirty.rs")).unwrap();
        run(&["commit", "-qam", "two"]);
        // Uncommitted work is not the branch's.
        std::fs::write(
            dir.join("new.rs"),
            "changed after
",
        )
        .unwrap();
        let b = branch_diff(&dir).unwrap();
        assert_eq!((b.base.as_str(), b.ahead), ("main", 2));
        let paths: Vec<_> = b.diff.files.iter().map(|f| f.path.as_str()).collect();
        assert_eq!(paths, ["dirty.rs", "kept.rs", "new.rs"], "{paths:?}");
        assert!(b.diff.cut, "the binary is left out and says so");
        let new = b.diff.files.iter().find(|f| f.path == "new.rs").unwrap();
        assert_eq!((new.added, new.removed), (1, 0));
        assert!(new.hunks[0].lines.iter().any(|l| l == "+new"));
        assert_eq!(
            b.diff
                .files
                .iter()
                .find(|f| f.path == "dirty.rs")
                .unwrap()
                .removed,
            1,
            "a deletion keeps its name"
        );
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn push_sends_only_the_branch_checked_out_to_origin() {
        let dir = repo("push");
        let bare = dir.with_file_name(format!(
            "{}-remote.git",
            dir.file_name().unwrap().to_string_lossy()
        ));
        let _ = std::fs::remove_dir_all(&bare);
        let run = |at: &std::path::Path, args: &[&str]| {
            assert!(
                Command::new("git")
                    .arg("-C")
                    .arg(at)
                    .args(args)
                    .status()
                    .unwrap()
                    .success()
            )
        };
        std::fs::create_dir_all(&bare).unwrap();
        run(&bare, &["init", "-q", "--bare"]);
        run(&dir, &["remote", "add", "origin", &bare.to_string_lossy()]);
        run(&dir, &["checkout", "-q", "-b", "feat/x"]);
        assert!(push(&dir, "main").is_err(), "not the branch checked out");
        assert!(push(&dir, "--force").is_err(), "never an option");
        push(&dir, "feat/x").unwrap();
        assert!(
            git(&bare, &["rev-parse", "--verify", "refs/heads/feat/x"]).is_some(),
            "the branch is on the remote"
        );
        assert_eq!(
            git(&dir, &["rev-parse", "--abbrev-ref", "feat/x@{upstream}"])
                .unwrap()
                .trim(),
            "origin/feat/x"
        );
        std::fs::remove_dir_all(&dir).ok();
        std::fs::remove_dir_all(&bare).ok();
    }

    #[test]
    fn a_worktree_is_planned_beside_made_on_its_branch_and_removed_only_when_clean() {
        let dir = repo("wt");
        let plan = worktree_plan(&dir).unwrap();
        let name = dir.file_name().unwrap().to_string_lossy().into_owned();
        let leaf = plan.path.file_name().unwrap().to_string_lossy().into_owned();
        assert!(leaf.starts_with(&format!("{name}-")), "{leaf}");
        assert_eq!(plan.path.parent(), dir.parent(), "beside the checkout");
        assert_eq!(plan.branch, format!("vults/{}", &leaf[name.len() + 1..]));
        assert!(plan.base.is_some(), "from the branch checked out");

        // Never an option, never outside the repository's folder, never a branch of the user's.
        assert!(worktree_add(&dir, &plan.path, "--detach").is_err());
        assert!(worktree_add(&dir, &plan.path, "main").is_err());
        assert!(worktree_add(&dir, &dir.join("inside"), &plan.branch).is_err());
        let dashed = dir.with_file_name("-x");
        assert!(worktree_add(&dir, &dashed, &plan.branch).is_err());
        assert!(
            worktree_add(&dir, &dir, &plan.branch).is_err(),
            "an existing folder"
        );

        worktree_add(&dir, &plan.path, &plan.branch).unwrap();
        assert!(plan.path.join("kept.rs").is_file(), "the tree is checked out");
        assert_eq!(
            git(&plan.path, &["rev-parse", "--abbrev-ref", "HEAD"])
                .unwrap()
                .trim(),
            plan.branch
        );
        assert!(
            worktree_add(&dir, &plan.path, &plan.branch).is_err(),
            "the same plan twice"
        );
        // A plan from inside it names its siblings after the main checkout.
        let again = worktree_plan(&plan.path).unwrap();
        assert!(
            !again.path.file_name().unwrap().to_string_lossy().contains(&leaf),
            "{}",
            again.path.display()
        );

        assert!(worktree_remove(&dir).is_err(), "never the main checkout");
        // The bytes git checked out: with `core.autocrlf` on they end in CRLF, and writing LF
        // back would be a change to git.
        let checked_out = std::fs::read(plan.path.join("kept.rs")).unwrap();
        std::fs::write(plan.path.join("kept.rs"), "changed\n").unwrap();
        assert!(worktree_remove(&plan.path).is_err(), "kept while it has changes");
        assert!(plan.path.is_dir());
        std::fs::write(plan.path.join("kept.rs"), &checked_out).unwrap();
        // Instructions and actions of a worktree are its main checkout's.
        let canon = |p: &Path| p.canonicalize().unwrap();
        assert_eq!(canon(&project_root(&plan.path)), canon(&dir));
        std::fs::create_dir_all(plan.path.join("sub")).unwrap();
        assert_eq!(project_root(&plan.path.join("sub")).file_name().unwrap(), "sub");
        assert_eq!(
            canon(project_root(&plan.path.join("sub")).parent().unwrap()),
            canon(&dir)
        );
        assert_eq!(project_root(&dir), dir, "the main checkout keys as itself");
        std::fs::remove_dir_all(plan.path.join("sub")).unwrap();
        // An ignored file (git would delete it with the worktree) keeps it.
        std::fs::create_dir_all(plan.path.join("target")).unwrap();
        std::fs::write(plan.path.join("target").join(".env"), "SECRET=1\n").unwrap();
        assert!(
            worktree_remove(&plan.path).is_err(),
            "kept while it holds ignored files"
        );
        assert!(plan.path.join("target").join(".env").is_file());
        std::fs::remove_dir_all(plan.path.join("target")).unwrap();
        worktree_remove(&plan.path).unwrap();
        assert!(!plan.path.exists(), "removed once clean");
        assert!(branch_exists(&dir, &plan.branch), "its branch stays");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn no_worktree_outside_a_repository_or_before_a_commit() {
        let dir = std::env::temp_dir().join(format!("vults-folder-{}-wt-none", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        assert!(worktree_plan(&dir).is_err());
        assert!(
            Command::new("git")
                .arg("-C")
                .arg(&dir)
                .args(["init", "-q"])
                .status()
                .unwrap()
                .success()
        );
        assert!(worktree_plan(&dir).is_err(), "no commit yet");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn commit_all_takes_every_change_and_the_mark_follows_the_tree() {
        let dir = repo("commit-all");
        for (k, v) in [
            ("user.name", "t"),
            ("user.email", "t@t"),
            ("commit.gpgsign", "false"),
        ] {
            assert!(
                Command::new("git")
                    .arg("-C")
                    .arg(&dir)
                    .args(["config", k, v])
                    .status()
                    .unwrap()
                    .success()
            );
        }
        std::fs::write(
            dir.join("kept.rs"),
            "b
",
        )
        .unwrap();
        std::fs::write(
            dir.join("new.rs"),
            "new
",
        )
        .unwrap();
        let seen = mark(&workspace_diff(&dir).unwrap());
        assert_eq!(seen, mark(&workspace_diff(&dir).unwrap()), "same tree, same mark");
        std::fs::write(
            dir.join("new.rs"),
            "newer
",
        )
        .unwrap();
        assert_ne!(
            seen,
            mark(&workspace_diff(&dir).unwrap()),
            "an edit after the preview moves the mark"
        );
        let id = commit_all(
            &dir,
            "Two files

with a body",
        )
        .unwrap();
        assert!(!id.is_empty());
        assert!(
            workspace_diff(&dir).unwrap().files.is_empty(),
            "nothing left uncommitted"
        );
        assert_eq!(
            git(&dir, &["log", "-1", "--format=%B"]).unwrap().trim(),
            "Two files

with a body"
        );
        assert!(
            commit_all(&dir, "empty").is_err(),
            "nothing to commit is git's error, said back"
        );
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn a_commit_from_changes_takes_only_what_the_diff_showed() {
        let dir = repo("commit-seen");
        for (k, v) in [
            ("user.name", "t"),
            ("user.email", "t@t"),
            ("commit.gpgsign", "false"),
        ] {
            assert!(
                Command::new("git")
                    .arg("-C")
                    .arg(&dir)
                    .args(["config", k, v])
                    .status()
                    .unwrap()
                    .success()
            );
        }
        std::fs::write(dir.join("kept.rs"), "b\n").unwrap();
        let seen = mark(&workspace_diff(&dir).unwrap());
        // A binary the diff cannot show shows up after the preview: nothing is committed.
        std::fs::write(dir.join("blob.bin"), [0u8, 1, 2, 3]).unwrap();
        assert!(workspace_diff(&dir).unwrap().cut);
        assert_eq!(commit_seen(&dir, "m", &seen), Err("stale".into()));
        // Seen with it, it is still refused: the diff never listed it.
        let now = mark(&workspace_diff(&dir).unwrap());
        assert_eq!(commit_seen(&dir, "m", &now), Err("cut".into()));
        std::fs::remove_file(dir.join("blob.bin")).unwrap();
        // So is a file past the size a diff reads.
        std::fs::write(dir.join("big.txt"), "x\n".repeat(200 * 1024)).unwrap();
        let now = mark(&workspace_diff(&dir).unwrap());
        assert_eq!(commit_seen(&dir, "m", &now), Err("cut".into()));
        assert!(git(&dir, &["log", "-1", "--format=%s"]).unwrap().trim() == "init");
        std::fs::remove_file(dir.join("big.txt")).unwrap();
        let now = mark(&workspace_diff(&dir).unwrap());
        assert!(commit_seen(&dir, "m", &now).is_ok());
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn ahead_counts_commits_the_upstream_lacks() {
        let dir = repo("ahead");
        assert_eq!(ahead(&dir), None, "no upstream");
        let remote = dir.with_file_name(format!("{}-remote", dir.file_name().unwrap().to_string_lossy()));
        let _ = std::fs::remove_dir_all(&remote);
        let run = |at: &Path, args: &[&str]| {
            let out = Command::new("git").arg("-C").arg(at).args(args).output().unwrap();
            assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
        };
        run(&dir, &["init", "-q", "--bare", &remote.to_string_lossy()]);
        run(&dir, &["remote", "add", "origin", &remote.to_string_lossy()]);
        let branch = git(&dir, &["rev-parse", "--abbrev-ref", "HEAD"]).unwrap();
        run(&dir, &["push", "-q", "--set-upstream", "origin", branch.trim()]);
        assert_eq!(ahead(&dir), Some(0));
        run(
            &dir,
            &[
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@t",
                "commit",
                "-q",
                "--allow-empty",
                "-m",
                "two",
            ],
        );
        assert_eq!(ahead(&dir), Some(1));
        std::fs::remove_dir_all(&dir).ok();
        std::fs::remove_dir_all(&remote).ok();
    }

    #[test]
    fn workspace_preview_finds_script_edits_adds_and_deletes_without_running_filters() {
        let dir = repo("workspace-preview");
        let marker = dir.join("filter-ran");
        let filter = format!("sh -c 'touch {}; cat'", marker.display());
        assert!(
            Command::new("git")
                .arg("-C")
                .arg(&dir)
                .args(["config", "filter.x.clean", &filter])
                .status()
                .unwrap()
                .success()
        );
        std::fs::write(dir.join(".gitattributes"), "* filter=x\n").unwrap();
        std::fs::write(dir.join("kept.rs"), "changed by a script\n").unwrap();
        std::fs::remove_file(dir.join("dirty.rs")).unwrap();
        std::fs::write(dir.join("new.rs"), "new file\n").unwrap();
        std::fs::write(dir.join("image.bin"), [0, 1, 2]).unwrap();
        let diff = workspace_diff(&dir).unwrap();
        assert!(!marker.exists(), "Raw object reads never invoke a clean filter");
        let kept = diff.files.iter().find(|f| f.path == "kept.rs").unwrap();
        assert_eq!((kept.added, kept.removed), (1, 1));
        assert!(kept.hunks[0].lines.iter().any(|l| l == "+changed by a script"));
        assert_eq!(
            diff.files.iter().find(|f| f.path == "dirty.rs").unwrap().removed,
            1
        );
        assert_eq!(diff.files.iter().find(|f| f.path == "new.rs").unwrap().added, 1);
        assert!(!diff.files.iter().any(|f| f.path == "image.bin"));
        assert!(diff.cut);
        let clean = repo("workspace-clean");
        assert!(workspace_diff(&clean).unwrap().files.is_empty());
        let _ = std::fs::remove_dir_all(dir);
        let _ = std::fs::remove_dir_all(clean);
    }

    #[test]
    fn a_turn_sees_what_its_commands_wrote_and_not_what_was_dirty() {
        let dir = repo("turn");
        std::fs::write(dir.join("dirty.rs"), "before the turn\n").unwrap();
        let before = look(&dir.join(".")).unwrap();
        std::fs::write(dir.join("kept.rs"), "a longer line\n").unwrap();
        std::fs::write(dir.join("new.rs"), "x\n").unwrap();
        std::fs::create_dir_all(dir.join("target")).unwrap();
        std::fs::write(dir.join("target/out.o"), "x\n").unwrap();
        let after = look(&dir).unwrap();
        let at = |name: &str| after.top.join(name).to_string_lossy().into_owned();
        assert_eq!(changed(&before, &after), [at("kept.rs"), at("new.rs")]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_planted_fsmonitor_never_runs() {
        let dir = repo("planted");
        let mark = dir.join("ran");
        let hook = format!("touch {}", mark.display());
        let ok = Command::new("git")
            .arg("-C")
            .arg(&dir)
            .args(["config", "core.fsmonitor", &hook])
            .status()
            .unwrap();
        assert!(ok.success());
        std::fs::write(dir.join("kept.rs"), "b\n").unwrap();
        assert!(look(&dir).is_some());
        assert!(!mark.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_planted_clean_filter_never_runs() {
        let dir = repo("filter");
        let mark = dir.join("ran");
        std::fs::write(dir.join(".gitattributes"), "* filter=x\n").unwrap();
        let clean = format!("sh -c 'touch {}; cat'", mark.display());
        let ok = Command::new("git")
            .arg("-C")
            .arg(&dir)
            .args(["config", "filter.x.clean", &clean])
            .status()
            .unwrap();
        assert!(ok.success());
        // A racy entry: the file is no older than the index, so a stat compare reads it.
        let now = std::time::SystemTime::now();
        for f in [dir.join("kept.rs"), dir.join(".git/index")] {
            std::fs::File::options()
                .append(true)
                .open(&f)
                .unwrap()
                .set_modified(now)
                .unwrap();
        }
        assert!(look(&dir).is_some());
        assert!(!mark.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn a_folder_reached_through_a_symlink_keeps_its_spelling() {
        let dir = repo("link");
        let link = dir.with_file_name(format!("{}-to", dir.file_name().unwrap().to_string_lossy()));
        let _ = std::fs::remove_file(&link);
        std::os::unix::fs::symlink(&dir, &link).unwrap();
        let before = look(&link).unwrap();
        std::fs::write(dir.join("kept.rs"), "changed\n").unwrap();
        let after = look(&link).unwrap();
        assert_eq!(changed(&before, &after), [format!("{}/kept.rs", link.display())]);
        let _ = std::fs::remove_file(&link);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn outside_a_repository_there_is_no_look() {
        let dir = std::env::temp_dir().join(format!("vults-folder-{}-none", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        assert!(look(&dir).is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
