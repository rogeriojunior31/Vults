//! What restoring a checkpoint would change: a text diff where one can be shown, and a row for
//! every other path the restore touches (binary, large, symlink, folder, past the budget), so the
//! preview and its seen mark cover all of it.

use std::collections::{BTreeSet, HashMap};
use std::path::Path;

use vults_core::{Diff, FileDiff, Hunk};

use super::{
    TreeEntry, canonical_top, listed_paths, read_tree_entries, resolve_tree_oid, safe_rel_path,
    valid_checkpoint_ref,
};
use crate::git::{MAX_FILES, git_raw};

const FILE_BYTES: usize = 256 * 1024;
const TOTAL_BYTES: usize = 16 * 1024 * 1024;
const DIFF_LINES: usize = 16_000;
/// Most rows without a body one preview names; past it the preview says it was cut.
const MAX_SKIPPED: usize = 2000;

/// Why a path the restore touches has no text diff.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SkipReason {
    Binary,
    TooLarge,
    Symlink,
    Folder,
    /// Past the preview's line or byte budget.
    NotShown,
}

/// A path the restore changes, shown without a body.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkippedPath {
    pub path: String,
    pub reason: SkipReason,
    /// What the path holds in the checkpoint and now (object ids, a link's target), so the seen
    /// mark moves when either side does.
    pub stamp: String,
}

/// A restore preview. `skipped` defaults to empty, so a bridge that answers a bare `Diff` still
/// reads.
#[derive(Debug, Clone, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointPreview {
    #[serde(flatten)]
    pub diff: Diff,
    #[serde(default)]
    pub skipped: Vec<SkippedPath>,
}

/// The seen mark of a preview: every row, bodies and stamps included.
pub fn preview_mark(preview: &CheckpointPreview) -> String {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    serde_json::to_string(preview).unwrap_or_default().hash(&mut h);
    format!("{:016x}", h.finish())
}

struct Blobs {
    sizes: HashMap<String, usize>,
    /// Read within the budget; those missing from `texts` are binary.
    loaded: BTreeSet<String>,
    texts: HashMap<String, String>,
}

fn load_blobs(top: &Path, ids: &BTreeSet<String>) -> Result<Blobs, String> {
    let mut blobs = Blobs {
        sizes: HashMap::new(),
        loaded: BTreeSet::new(),
        texts: HashMap::new(),
    };
    if ids.is_empty() {
        return Ok(blobs);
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
        blobs.sizes.insert(p[0].to_string(), size);
        if size <= FILE_BYTES && budget.saturating_add(size) <= TOTAL_BYTES {
            budget += size;
            eligible.insert(p[0].to_string());
        }
    }
    if eligible.is_empty() {
        return Ok(blobs);
    }
    blobs.loaded.clone_from(&eligible);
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
            blobs.texts.insert(meta[0].to_string(), text.to_string());
        }
        at = at.checked_add(size + 1).ok_or("Blob offset overflow.")?;
    }
    Ok(blobs)
}

/// What a path holds in the working tree now.
enum Here {
    Absent,
    Dir,
    Link(String),
    File(u64),
    /// Reached through a symlink out of the repository: never read.
    Outside,
}

/// `real_top` is the root as `canonicalize` spells it, so the two compare.
fn here(real_top: &Path, full: &Path) -> Result<Here, String> {
    let meta = match std::fs::symlink_metadata(full) {
        Ok(m) => m,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Here::Absent),
        Err(_) => return Err("Could not inspect working-tree file.".into()),
    };
    if meta.file_type().is_symlink() {
        let target = std::fs::read_link(full).map_err(|_| "Could not read a symlink.".to_string())?;
        return Ok(Here::Link(target.to_string_lossy().replace('\\', "/")));
    }
    if meta.is_dir() {
        return Ok(Here::Dir);
    }
    if !full.canonicalize().is_ok_and(|c| c.starts_with(real_top)) {
        return Ok(Here::Outside);
    }
    Ok(Here::File(meta.len()))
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

/// A file whose change is decided by its object id: `always` when its kind changes too.
struct ByHash<'a> {
    path: String,
    target: Option<&'a TreeEntry>,
    reason: SkipReason,
    always: bool,
}

/// Previews what restoring files to `ref_name` would change against the current working tree.
/// Gitlinks (submodules) are left out: the restore never touches them.
pub fn checkpoint_diff(cwd: &Path, ref_name: &str) -> Result<CheckpointPreview, String> {
    valid_checkpoint_ref(ref_name)?;
    let top = canonical_top(cwd)?;
    let tree_oid = resolve_tree_oid(&top, ref_name)?;
    let listed = listed_paths(&top)?;
    let (entries, gitlinks) = read_tree_entries(&top, &tree_oid)?;
    let mut paths = listed;
    paths.extend(entries.keys().cloned());
    if paths.len() > MAX_FILES {
        return Err("Repository has too many files to preview restore.".into());
    }
    let ids: BTreeSet<String> = entries.values().map(|e| e.oid.clone()).collect();
    let blobs = load_blobs(&top, &ids)?;
    let real_top = top.canonicalize().unwrap_or_else(|_| top.clone());

    let mut out = CheckpointPreview::default();
    let (mut kept, mut read) = (0usize, 0usize);
    let mut by_hash: Vec<ByHash> = Vec::new();
    let skip = |out: &mut CheckpointPreview, path: String, reason, target: Option<&TreeEntry>, now: &str| {
        let was = target.map_or("-", |t| t.oid.as_str());
        out.skipped.push(SkippedPath {
            path,
            reason,
            stamp: format!("{was}:{now}"),
        });
    };
    for path in paths {
        if gitlinks.contains(&path) {
            continue;
        }
        if !safe_rel_path(&path) || path.contains('\n') {
            out.diff.cut = true;
            continue;
        }
        let target = entries.get(&path);
        let now = here(&real_top, &top.join(&path))?;
        let target_link = target.is_some_and(|t| t.link);
        match now {
            Here::Absent | Here::Dir if target.is_none() => {}
            Here::Dir => skip(&mut out, path, SkipReason::Folder, target, "folder"),
            Here::Outside => skip(&mut out, path, SkipReason::NotShown, target, "outside"),
            Here::Link(link) => {
                let same = target_link && target.and_then(|t| blobs.texts.get(&t.oid)) == Some(&link);
                if !same {
                    skip(
                        &mut out,
                        path,
                        SkipReason::Symlink,
                        target,
                        &format!("link {link}"),
                    );
                }
            }
            Here::Absent if target_link => skip(&mut out, path, SkipReason::Symlink, target, "-"),
            Here::File(_) if target_link => by_hash.push(ByHash {
                path,
                target,
                reason: SkipReason::Symlink,
                always: true,
            }),
            Here::Absent | Here::File(_) => {
                let len = match now {
                    Here::File(len) => usize::try_from(len).unwrap_or(usize::MAX),
                    _ => 0,
                };
                let target_size = target.and_then(|t| blobs.sizes.get(&t.oid)).copied().unwrap_or(0);
                let after = match target {
                    None => Some(""),
                    Some(t) => blobs.texts.get(&t.oid).map(String::as_str),
                };
                let mut binary = target
                    .is_some_and(|t| blobs.loaded.contains(&t.oid) && !blobs.texts.contains_key(&t.oid));
                let readable =
                    len <= FILE_BYTES && read.saturating_add(len) <= TOTAL_BYTES && kept < DIFF_LINES;
                let before = if matches!(now, Here::Absent) {
                    Some(String::new())
                } else if readable && after.is_some() {
                    read += len;
                    let raw = std::fs::read(top.join(&path))
                        .map_err(|_| "Could not read working-tree file.".to_string())?;
                    let text = (!raw.contains(&0)).then(|| String::from_utf8(raw).ok()).flatten();
                    binary |= text.is_none();
                    text
                } else {
                    None
                };
                if let (Some(before), Some(after)) = (before, after)
                    && kept < DIFF_LINES
                {
                    let before = if before.contains("\r\n") && !after.contains('\r') {
                        before.replace("\r\n", "\n")
                    } else {
                        before
                    };
                    if before != after {
                        let file = build_file_diff(path, &before, after, &mut kept, &mut out.diff.cut);
                        out.diff.files.push(file);
                    }
                    continue;
                }
                let reason = if len > FILE_BYTES || target_size > FILE_BYTES {
                    SkipReason::TooLarge
                } else if binary {
                    SkipReason::Binary
                } else {
                    SkipReason::NotShown
                };
                if matches!(now, Here::Absent) {
                    skip(&mut out, path, reason, target, "-");
                } else {
                    by_hash.push(ByHash {
                        path,
                        target,
                        reason,
                        always: false,
                    });
                }
            }
        }
    }

    if !by_hash.is_empty() {
        let input = by_hash
            .iter()
            .map(|b| format!("{}\n", b.path))
            .collect::<String>()
            .into_bytes();
        let raw = git_raw(
            &top,
            &["hash-object", "--stdin-paths"],
            Some(input),
            4 * 1024 * 1024,
        )
        .ok_or_else(|| "Could not read working-tree files.".to_string())?;
        let oids: Vec<&str> = std::str::from_utf8(&raw)
            .map_err(|_| "Invalid git object id.".to_string())?
            .lines()
            .collect();
        if oids.len() != by_hash.len() {
            return Err("Could not read working-tree files.".into());
        }
        for (b, oid) in by_hash.into_iter().zip(oids) {
            if !b.always && b.target.is_some_and(|t| t.oid == oid) {
                continue;
            }
            skip(&mut out, b.path, b.reason, b.target, oid);
        }
    }
    out.skipped.sort_by(|a, b| a.path.cmp(&b.path));
    if out.skipped.len() > MAX_SKIPPED {
        out.skipped.truncate(MAX_SKIPPED);
        out.diff.cut = true;
    }
    Ok(out)
}
