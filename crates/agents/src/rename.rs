//! A session's name, written where the agent keeps it, so the agent itself shows it and keeps it
//! across restarts. Claude Code: the line its own `/rename` appends to the session's transcript,
//! `{"type":"custom-title","customTitle":…,"sessionId":…}`. Only that one line is ever appended;
//! nothing else of the transcript is read or changed. The app runs this for this computer, the
//! WSL bridge for a distro.

use std::io::Write;
use std::path::{Path, PathBuf};

use crate::Dirs;

/// Why a name was not written.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Unwritten {
    /// The id or the name may not be written (not a session id, empty, too long).
    Args,
    /// No transcript of that session in Claude Code's folder (yet).
    NotFound,
    /// The file could not be appended to.
    Failed,
}

/// The longest name written, in characters (Vults' own limit).
pub const MAX_NAME: usize = 60;

/// Claude Code's session ids are UUIDs: only those name a file.
fn is_session_id(id: &str) -> bool {
    id.len() == 36 && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')
}

/// The transcript of `session` under Claude Code's folder: `projects/<folder>/<session>.jsonl`,
/// a plain file (never through a link).
fn transcript(claude: &Path, session: &str) -> Option<PathBuf> {
    let projects = claude.join("projects");
    let name = format!("{session}.jsonl");
    std::fs::read_dir(&projects)
        .ok()?
        .filter_map(Result::ok)
        .filter(|entry| entry.file_type().is_ok_and(|t| t.is_dir()))
        .map(|entry| entry.path().join(&name))
        .find(|path| std::fs::symlink_metadata(path).is_ok_and(|m| m.is_file()))
}

/// Appends Claude Code's own rename line for `session` to its transcript. Returns the file.
pub fn claude_rename(dirs: &Dirs, session: &str, name: &str) -> Result<PathBuf, Unwritten> {
    let name: String = name.split_whitespace().collect::<Vec<_>>().join(" ");
    if !is_session_id(session) || name.is_empty() || name.chars().count() > MAX_NAME {
        return Err(Unwritten::Args);
    }
    let path = transcript(&dirs.agent("CLAUDE_CONFIG_DIR", ".claude"), session).ok_or(Unwritten::NotFound)?;
    let line = serde_json::json!({ "type": "custom-title", "customTitle": name, "sessionId": session });
    let mut file = std::fs::OpenOptions::new()
        .append(true)
        .open(&path)
        .map_err(|_| Unwritten::Failed)?;
    // A transcript whose last line is not ended yet gets its own line, never a joined one.
    let ended = std::fs::read(&path)
        .ok()
        .and_then(|bytes| bytes.last().copied())
        .is_none_or(|b| b == b'\n');
    let text = format!("{}{line}\n", if ended { "" } else { "\n" });
    // One write: an append this small is not interleaved with the agent's own lines.
    file.write_all(text.as_bytes()).map_err(|_| Unwritten::Failed)?;
    Ok(path)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    const ID: &str = "3fe4437c-1619-442d-af79-01d889263629";

    fn home(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-rename-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join(".claude").join("projects").join("-work-site")).unwrap();
        dir
    }

    #[test]
    fn the_name_is_the_line_claude_codes_own_rename_writes() {
        let home = home("write");
        let dirs = Dirs::new(&home, |_| None);
        let file = home
            .join(".claude/projects/-work-site")
            .join(format!("{ID}.jsonl"));
        std::fs::write(&file, "{\"type\":\"user\"}").unwrap();
        assert_eq!(claude_rename(&dirs, ID, "  Login   fix ").unwrap(), file);
        let text = std::fs::read_to_string(&file).unwrap();
        assert_eq!(
            text,
            format!(
                "{{\"type\":\"user\"}}\n{{\"type\":\"custom-title\",\"customTitle\":\"Login fix\",\"sessionId\":\"{ID}\"}}\n"
            )
        );
        // The hook reads it back as the session's title.
        let tail = text.as_bytes();
        assert!(tail.ends_with(b"\n"));
        std::fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn nothing_is_written_for_another_session_a_path_or_an_empty_name() {
        let home = home("refuse");
        let dirs = Dirs::new(&home, |_| None);
        assert_eq!(claude_rename(&dirs, ID, "x"), Err(Unwritten::NotFound));
        for id in ["", "../../etc/passwd", "abc", &format!("{ID}/x")] {
            assert_eq!(claude_rename(&dirs, id, "x"), Err(Unwritten::Args), "{id}");
        }
        std::fs::write(
            home.join(".claude/projects/-work-site")
                .join(format!("{ID}.jsonl")),
            "",
        )
        .unwrap();
        assert_eq!(claude_rename(&dirs, ID, "   "), Err(Unwritten::Args));
        assert_eq!(claude_rename(&dirs, ID, &"x".repeat(61)), Err(Unwritten::Args));
        std::fs::remove_dir_all(home).unwrap();
    }
}
