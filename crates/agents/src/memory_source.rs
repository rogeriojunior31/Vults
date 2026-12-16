//! Where the deep memory finds what was said on one machine (docs/adr/0009-deep-memory.md, L0):
//! every reader's sessions in one list, and one read of one of them from its cursor. The app
//! runs it for this computer; the WSL bridge for its distro (`MEM-16`), so both read the same
//! way. Reads only; nothing here redacts, the store does (and the bridge, before text crosses).

use std::path::{Path, PathBuf};

use crate::Dirs;
use crate::transcript::{self, Message};
use crate::transcript_db;
use crate::usage_scan::{self, Kind};

/// Most sessions of a database listed: the newest.
const DB_SESSIONS: usize = 500;

/// A session a reader can read, and when it last changed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Found {
    pub agent: String,
    pub session: String,
    /// Its transcript file; empty for a session read from its agent's database.
    pub path: String,
    pub modified_ms: i64,
    /// The folder it works in, when known before reading it; empty otherwise.
    pub root: String,
}

/// What one [`read`] took of a session.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Read {
    pub messages: Vec<Message>,
    /// The cursor after it: the same as asked when nothing was new.
    pub next: u64,
    pub outside: bool,
    pub cwd: Option<String>,
}

/// The folder name Grok keeps a working folder's sessions under: each run of other characters
/// than letters and digits becomes one `-` (compared without a leading or trailing one).
pub fn grok_folder(dir: &Path) -> String {
    let mut out = String::new();
    for c in dir.to_string_lossy().chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.ends_with('-') {
            out.push('-');
        }
    }
    out.trim_matches('-').to_owned()
}

fn modified_ms(path: &Path) -> Option<i64> {
    let at = std::fs::metadata(path).ok()?.modified().ok()?;
    let ms = at.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis();
    i64::try_from(ms).ok()
}

/// Every session changed at or after `since_ms`, newest first. `chat_dir` is the folder the
/// app's chat runs its CLIs in, when it has one there: a session under it is the chat's own,
/// even when its conversation was deleted.
pub fn list(dirs: &Dirs, data_home: &Path, since_ms: i64, chat_dir: Option<&Path>) -> Vec<Found> {
    let chat = chat_dir.map(grok_folder);
    let grok = transcript::grok_logs(dirs).into_iter().filter(|p| {
        let folder = p.ancestors().nth(3).and_then(|d| d.file_name());
        !folder
            .zip(chat.as_deref())
            .is_some_and(|(f, chat)| f.to_string_lossy().trim_start_matches('-').starts_with(chat))
    });
    // Its transcript lines carry no folder; its prompt history does.
    let agy_folders = crate::transcript_agy::workspaces(dirs);
    let files = usage_scan::machine_logs(dirs)
        .into_iter()
        .map(|(kind, p)| {
            let agent = match kind {
                Kind::Claude => "claude",
                Kind::Codex => "codex",
            };
            (agent, p)
        })
        .chain(grok.map(|p| ("grok", p)))
        .chain(
            crate::transcript_agy::logs(dirs)
                .into_iter()
                .map(|p| ("antigravity", p)),
        )
        .chain(
            crate::transcript_qwen::qwen_logs(dirs)
                .into_iter()
                .map(|p| ("qwen", p)),
        )
        .chain(
            crate::transcript_qwen::copilot_logs(dirs)
                .into_iter()
                .map(|p| ("copilot", p)),
        )
        .chain(
            crate::transcript_kimi::kimi_logs(dirs)
                .into_iter()
                .map(|p| ("kimi", p)),
        )
        .chain(
            crate::transcript_kimi::droid_logs(dirs)
                .into_iter()
                .map(|p| ("droid", p)),
        );
    let mut found: Vec<Found> = files
        .filter_map(|(agent, path)| {
            let session = transcript::session_id(agent, &path)?;
            let modified_ms = modified_ms(&path).filter(|m| *m >= since_ms)?;
            let root = if agent == "antigravity" {
                agy_folders.get(&session).cloned().unwrap_or_default()
            } else {
                String::new()
            };
            if chat_dir.is_some_and(|c| Path::new(&root).starts_with(c)) && !root.is_empty() {
                return None;
            }
            Some(Found {
                agent: agent.to_owned(),
                session,
                path: path.to_str()?.to_owned(),
                modified_ms,
                root,
            })
        })
        .collect();
    for db in transcript_db::machine(dirs, data_home) {
        let Ok(sessions) = db.sessions(since_ms, DB_SESSIONS) else {
            continue;
        };
        found.extend(sessions.into_iter().map(|s| Found {
            agent: db.agent().to_owned(),
            session: s.id,
            path: String::new(),
            modified_ms: s.updated_ms,
            root: s.cwd,
        }));
    }
    found.sort_by_key(|f| std::cmp::Reverse(f.modified_ms));
    found
}

/// The folder each agent's transcripts are in, for [`is_listed`].
fn files_root(dirs: &Dirs, agent: &str) -> Option<PathBuf> {
    let (claude, codex) = usage_scan::roots(dirs);
    match agent {
        "claude" => Some(claude),
        "codex" => Some(codex),
        "grok" => Some(transcript::grok_root(dirs)),
        "antigravity" => Some(crate::transcript_agy::brain(dirs)),
        "qwen" => Some(crate::transcript_qwen::qwen_root(dirs)),
        "copilot" => Some(crate::transcript_qwen::copilot_root(dirs)),
        "kimi" => Some(crate::transcript_kimi::kimi_root(dirs)),
        "droid" => Some(crate::transcript_kimi::droid_root(dirs)),
        _ => None,
    }
}

/// Whether `path` is a transcript of `agent`'s session `session` that [`list`] could list: a
/// `.jsonl` file inside that agent's own folder, links resolved. The bridge reads no other.
pub fn is_listed(dirs: &Dirs, agent: &str, session: &str, path: &str) -> bool {
    let Some(root) = files_root(dirs, agent).and_then(|r| r.canonicalize().ok()) else {
        return false;
    };
    let Ok(file) = Path::new(path).canonicalize() else {
        return false;
    };
    file.starts_with(&root)
        && file.extension().is_some_and(|x| x == "jsonl")
        && file.is_file()
        && transcript::session_id(agent, Path::new(path)).as_deref() == Some(session)
}

/// What the session gained after `cursor`: at most `chunk` bytes of a transcript, or `limit`
/// messages of a database.
#[allow(clippy::too_many_arguments)]
pub fn read(
    dirs: &Dirs,
    data_home: &Path,
    agent: &str,
    session: &str,
    path: &str,
    cursor: u64,
    chunk: u64,
    limit: usize,
) -> Result<Read, String> {
    if path.is_empty() {
        let db = transcript_db::machine(dirs, data_home)
            .into_iter()
            .find(|d| d.agent() == agent)
            .ok_or("no database")?;
        let step = db.step(session, cursor, limit, false)?;
        return Ok(Read {
            messages: step.messages,
            next: step.next,
            outside: step.outside,
            cwd: None,
        });
    }
    let step = transcript::step_within(agent, Path::new(path), cursor, chunk).map_err(|e| e.to_string())?;
    Ok(Read {
        messages: step.messages,
        next: step.next,
        outside: step.outside,
        cwd: step.cwd,
    })
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn grok_names_a_folder_by_its_letters_and_digits() {
        assert_eq!(
            grok_folder(Path::new(r"C:\Users\me\AppData\Local\Vults\chat")),
            "C-Users-me-AppData-Local-Vults-chat"
        );
        assert_eq!(
            grok_folder(Path::new("/home/me/.local/share/vults/chat")),
            "home-me-local-share-vults-chat"
        );
    }

    #[test]
    fn a_session_is_listed_newest_first_and_only_its_own_file_may_be_read() {
        let home = std::env::temp_dir().join(format!("vults-memory-source-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&home);
        let project = home.join(".claude/projects/w");
        std::fs::create_dir_all(&project).unwrap();
        let path = project.join("abc-1.jsonl");
        std::fs::write(
            &path,
            "{\"type\":\"user\",\"cwd\":\"/w\",\"message\":{\"role\":\"user\",\"content\":\"Rename the folder\"}}\n",
        )
        .unwrap();
        std::fs::write(home.join("elsewhere.jsonl"), "{}\n").unwrap();
        let dirs = Dirs::new(&home, |_| None);
        let found = list(&dirs, &home.join("data"), 0, None);
        assert_eq!(
            found
                .iter()
                .map(|f| (f.agent.as_str(), f.session.as_str()))
                .collect::<Vec<_>>(),
            [("claude", "abc-1")]
        );
        assert!(
            list(&dirs, &home.join("data"), i64::MAX, None).is_empty(),
            "nothing changed since"
        );
        let file = found[0].path.as_str();
        assert!(is_listed(&dirs, "claude", "abc-1", file));
        assert!(
            !is_listed(&dirs, "claude", "abc-2", file),
            "another session's name"
        );
        assert!(
            !is_listed(&dirs, "codex", "abc-1", file),
            "another agent's folder"
        );
        let outside = home.join("elsewhere.jsonl");
        assert!(!is_listed(
            &dirs,
            "claude",
            "elsewhere",
            outside.to_str().unwrap()
        ));
        let read = read(&dirs, &home.join("data"), "claude", "abc-1", file, 0, 1 << 20, 10).unwrap();
        assert_eq!(read.messages[0].text, "Rename the folder");
        assert_eq!(read.cwd.as_deref(), Some("/w"));
        let _ = std::fs::remove_dir_all(&home);
    }
}
