//! The deep memory's read of this distro's sessions (protocol 16, docs/dev/memory.md `MEM-16`):
//! the readers the app runs for its own computer (`vults_agents::memory_source`), run here where
//! the files are. Unlike the usage, what was said crosses: each text redacted here first and cut
//! at what the store keeps of a message. The app asks only with the user's memory and its
//! *Deep memory* lab on.

use std::path::Path;

use vults_agents::Dirs;
use vults_agents::memory_source;
use vults_agents::transcript::Role;
use vults_protocol::bridge::{self, ops};

/// The sessions changed since `asked.since_ms`, the newest [`ops::MAX_MEMORY_SESSIONS`].
pub fn sessions(dirs: &Dirs, data_home: &Path, asked: &ops::MemorySince) -> ops::MemorySessions {
    let mut found = memory_source::list(dirs, data_home, asked.since_ms, None);
    let more = found.len() > ops::MAX_MEMORY_SESSIONS;
    found.truncate(ops::MAX_MEMORY_SESSIONS);
    ops::MemorySessions {
        sessions: found
            .into_iter()
            .map(|f| ops::MemorySession {
                agent: f.agent,
                session: f.session,
                path: f.path,
                modified_ms: f.modified_ms,
                root: f.root,
            })
            .collect(),
        more,
    }
}

/// `text` without its secrets, cut at [`ops::MAX_MEMORY_TEXT`] characters.
fn crossing(text: &str) -> String {
    let clean = vults_core::redact::secrets(text);
    let end = clean
        .char_indices()
        .nth(ops::MAX_MEMORY_TEXT)
        .map_or(clean.len(), |(i, _)| i);
    clean[..end].to_owned()
}

/// What the session gained after `asked.cursor`. A transcript is read only when it is one
/// [`sessions`] could list; a database's session by its agent's own database.
pub fn read(dirs: &Dirs, data_home: &Path, asked: &ops::MemoryAt) -> Result<ops::MemoryStep, &'static str> {
    let file = !asked.path.is_empty();
    if file && !memory_source::is_listed(dirs, &asked.agent, &asked.session, &asked.path) {
        return Err(bridge::ERR_ARGS);
    }
    if !file && !matches!(asked.agent.as_str(), "opencode" | "hermes") {
        return Err(bridge::ERR_ARGS);
    }
    let read = memory_source::read(
        dirs,
        data_home,
        &asked.agent,
        &asked.session,
        &asked.path,
        asked.cursor,
        ops::MEMORY_CHUNK,
        ops::MEMORY_DB_MESSAGES,
    )
    .map_err(|_| bridge::ERR_FAILED)?;
    Ok(ops::MemoryStep {
        messages: read
            .messages
            .into_iter()
            .map(|m| ops::MemoryMessage {
                user: m.role == Role::User,
                text: crossing(&m.text),
                ms: m.ms,
                outside: m.outside,
            })
            .collect(),
        next: read.next,
        outside: read.outside,
        cwd: read.cwd,
    })
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn a_session_crosses_redacted_and_no_file_outside_the_agents_folders_is_read() {
        let home = std::env::temp_dir().join(format!("vults-wsl-memory-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&home);
        let project = home.join(".claude/projects/w");
        std::fs::create_dir_all(&project).unwrap();
        let key = format!("sk-ant-api03-{}", "a".repeat(40));
        std::fs::write(
            project.join("abc-1.jsonl"),
            format!(
                "{{\"type\":\"user\",\"cwd\":\"/w\",\"message\":{{\"role\":\"user\",\"content\":\"Use the key {key} for the deploy\"}}}}\n"
            ),
        )
        .unwrap();
        std::fs::write(home.join("notes.jsonl"), "{}\n").unwrap();
        let dirs = Dirs::new(&home, |_| None);
        let data = home.join("data");
        let listed = sessions(&dirs, &data, &ops::MemorySince { since_ms: 0 });
        assert_eq!(listed.sessions.len(), 1);
        let s = &listed.sessions[0];
        let at = ops::MemoryAt {
            agent: s.agent.clone(),
            session: s.session.clone(),
            path: s.path.clone(),
            cursor: 0,
        };
        let step = read(&dirs, &data, &at).unwrap();
        assert_eq!(step.messages.len(), 1);
        assert!(step.messages[0].user);
        assert!(
            !step.messages[0].text.contains(&key),
            "redacted before it crosses"
        );
        assert!(step.messages[0].text.contains("for the deploy"));
        assert_eq!(step.cwd.as_deref(), Some("/w"));

        let notes = ops::MemoryAt {
            path: home.join("notes.jsonl").to_string_lossy().into_owned(),
            session: "notes".into(),
            ..at.clone()
        };
        assert_eq!(read(&dirs, &data, &notes), Err(bridge::ERR_ARGS));
        let unknown_db = ops::MemoryAt {
            agent: "claude".into(),
            path: String::new(),
            ..at
        };
        assert_eq!(read(&dirs, &data, &unknown_db), Err(bridge::ERR_ARGS));
        let _ = std::fs::remove_dir_all(&home);
    }

    #[test]
    fn a_long_message_is_cut_where_the_store_cuts_it() {
        let long = "日".repeat(ops::MAX_MEMORY_TEXT + 10);
        assert_eq!(crossing(&long).chars().count(), ops::MAX_MEMORY_TEXT);
    }
}
