//! A roost's shared instructions file: whether Claude Code reads the repository's `AGENTS.md`,
//! and the import that makes it, as a diff the user sees, then writes with a click (rule 3). One
//! implementation for the app's own repositories and, through the bridge, a WSL distro's
//! (docs/dev/wsl.md, D13).

use std::path::{Path, PathBuf};
use std::time::SystemTime;

/// The repository already shares it, or has none to share.
pub const NOTHING_TO_SHARE: &str = "Claude Code already reads this project's AGENTS.md.";
/// The file named for the write is not the one a preview would name now.
pub const LOOK_AGAIN: &str = "That file is no longer the one Claude Code reads here: look again.";

/// Most of a `CLAUDE.md` read or edited: past this it is not one a person wrote by hand.
const MAX_CLAUDE_MD: u64 = 1024 * 1024;

/// The two `CLAUDE.md` Claude Code reads in `root`, with the import each needs: the top one imports
/// `AGENTS.md` beside it, `.claude/CLAUDE.md` the one a folder up.
pub fn claude_files(root: &Path) -> [(PathBuf, &'static str); 2] {
    [
        (root.join("CLAUDE.md"), "AGENTS.md"),
        (root.join(".claude").join("CLAUDE.md"), "../AGENTS.md"),
    ]
}

/// The one to edit: the top one, unless only `.claude/CLAUDE.md` exists.
pub fn claude_md(root: &Path) -> (PathBuf, &'static str) {
    let [top, inner] = claude_files(root);
    if !top.0.exists() && inner.0.exists() {
        inner
    } else {
        top
    }
}

/// A `CLAUDE.md` Vults may read and edit, whole: missing (empty), or a regular file of a sane size
/// that is not a link out of the repository, not a hard link, and not reached through a linked
/// folder. A FIFO planted there must not hang the reader; a link must not make the diff name one
/// file and the write change another.
pub fn editable(path: &Path, root: &Path) -> Result<String, String> {
    let refuse = || Err(format!("{} is not a file Vults edits", path.display()));
    let meta = match std::fs::symlink_metadata(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            // A new file: its folder must be the repository's own, not a link elsewhere.
            let dir = path.parent().unwrap_or(root);
            if dir.exists() && !inside(dir, root) {
                return refuse();
            }
            return Ok(String::new());
        }
        Err(e) => return Err(e.to_string()),
        Ok(m) => m,
    };
    #[cfg(unix)]
    let hard_linked = {
        use std::os::unix::fs::MetadataExt;
        meta.nlink() > 1
    };
    #[cfg(not(unix))]
    let hard_linked = false;
    if !meta.is_file() || meta.len() > MAX_CLAUDE_MD || hard_linked || !inside(path, root) {
        return refuse();
    }
    std::fs::read_to_string(path).map_err(|e| e.to_string())
}

/// Does `path`, every link followed, stay under `root`?
fn inside(path: &Path, root: &Path) -> bool {
    match (std::fs::canonicalize(path), std::fs::canonicalize(root)) {
        (Ok(p), Ok(r)) => p.starts_with(r),
        _ => false,
    }
}

/// Does this `CLAUDE.md` import `target` (`@AGENTS.md`, or `@./AGENTS.md`, anywhere in a line, as
/// Claude Code reads it), outside a fenced code block, where it reads no import?
pub fn imports(text: &str, target: &str) -> bool {
    let wanted = [format!("@{target}"), format!("@./{target}")];
    let mut fenced = false;
    for line in text.trim_start_matches('\u{feff}').lines() {
        if line.trim_start().starts_with("```") {
            fenced = !fenced;
            continue;
        }
        if !fenced
            && line.split_whitespace().any(|w| {
                wanted
                    .iter()
                    .any(|x| w.trim_end_matches(['.', ',', ';', ')']) == x)
            })
        {
            return true;
        }
    }
    false
}

/// Where the repository at `root` stands: `shared` (Claude Code reads its `AGENTS.md`), `offer`
/// (it has one Claude Code does not read) or empty (it has none).
pub fn sharing(root: &Path) -> &'static str {
    if !root.join("AGENTS.md").is_file() {
        return "";
    }
    // Claude Code reads both files: either one importing is enough.
    let shared = claude_files(root)
        .iter()
        .any(|(path, target)| editable(path, root).is_ok_and(|t| imports(&t, target)));
    if shared { "shared" } else { "offer" }
}

/// `text` with the import of `target` added at its end, after a blank line, in the file's own line
/// ends; the line alone for a new file.
pub fn with_import(text: &str, target: &str) -> String {
    let line = format!("@{target}");
    if text.trim().is_empty() {
        return format!("{line}\n");
    }
    let nl = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let mut out = text.trim_end_matches(['\n', '\r']).to_string();
    out.push_str(nl);
    out.push_str(nl);
    out.push_str(&line);
    out.push_str(nl);
    out
}

/// The change for the first of `roots` with an `AGENTS.md` its `CLAUDE.md` does not import: the
/// file, the diff and the fingerprint of the bytes it came from.
pub fn preview(roots: &[PathBuf]) -> Result<(PathBuf, vults_agent_config::Preview), String> {
    let root = roots
        .iter()
        .find(|r| sharing(r) == "offer")
        .ok_or(NOTHING_TO_SHARE)?;
    let (path, target) = claude_md(root);
    editable(&path, root)?;
    let preview =
        vults_agent_config::text::preview(&path, |t| with_import(t, target)).map_err(|e| e.to_string())?;
    Ok((path, preview))
}

/// Writes the change the user saw: only to `file` if it is still the one Claude Code reads in one
/// of `roots`, only over the bytes `fingerprint` came from, after a dated backup in `backups`
/// (never in the repository). Gives the backup, none for a new file.
pub fn apply(
    roots: &[PathBuf],
    file: &Path,
    fingerprint: &str,
    backups: &Path,
    now: SystemTime,
) -> Result<Option<PathBuf>, String> {
    let (root, target) = roots
        .iter()
        .find_map(|r| {
            let (path, target) = claude_md(r);
            (path == file).then(|| (r.clone(), target))
        })
        .ok_or(LOOK_AGAIN)?;
    editable(file, &root)?;
    vults_agent_config::text::apply(
        file,
        fingerprint,
        |t| with_import(t, target),
        backups,
        &label(&root),
        now,
    )
    .map_err(|e| e.to_string())
}

/// The backup's name for a repository: the folder's name and a few hex digits of its path, so two
/// `site` repositories never mix.
fn label(root: &Path) -> String {
    let hash = root.to_string_lossy().bytes().fold(0x811c_9dc5_u32, |h, b| {
        (h ^ u32::from(b)).wrapping_mul(0x0100_0193)
    });
    let name = root
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "project".into());
    format!("{name}-{hash:08x}")
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-share-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn the_import_is_previewed_then_written_only_over_the_bytes_seen() {
        let root = temp("repo");
        let backups = temp("backups");
        let roots = vec![root.clone()];
        assert_eq!(preview(&roots).unwrap_err(), NOTHING_TO_SHARE);
        std::fs::write(root.join("AGENTS.md"), "- Tests run with nextest.\n").unwrap();
        std::fs::write(root.join("CLAUDE.md"), "# Rules\n").unwrap();
        let (file, seen) = preview(&roots).unwrap();
        assert_eq!(file, root.join("CLAUDE.md"));
        assert!(seen.diff.contains("+@AGENTS.md"), "{}", seen.diff);
        // Another file than the one previewed, or other bytes than the ones seen: refused.
        assert_eq!(
            apply(
                &roots,
                &root.join("other.md"),
                &seen.fingerprint,
                &backups,
                SystemTime::now()
            )
            .unwrap_err(),
            LOOK_AGAIN
        );
        std::fs::write(root.join("CLAUDE.md"), "# Rules, edited\n").unwrap();
        assert!(apply(&roots, &file, &seen.fingerprint, &backups, SystemTime::now()).is_err());
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "# Rules, edited\n");
        let (_, seen) = preview(&roots).unwrap();
        let backup = apply(&roots, &file, &seen.fingerprint, &backups, SystemTime::now())
            .unwrap()
            .expect("the file was there: backed up");
        assert!(backup.starts_with(&backups), "never in the repository");
        assert_eq!(std::fs::read_to_string(&backup).unwrap(), "# Rules, edited\n");
        assert_eq!(
            std::fs::read_to_string(&file).unwrap(),
            "# Rules, edited\n\n@AGENTS.md\n"
        );
        assert_eq!(sharing(&root), "shared");
        assert_eq!(preview(&roots).unwrap_err(), NOTHING_TO_SHARE);
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&backups);
    }
}
