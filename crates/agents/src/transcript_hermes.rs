//! What was said in Hermes Agent's sessions, for the deep memory (docs/adr/0009-deep-memory.md,
//! MEM-15): Hermes keeps them in its `state.db` (SQLite), opened read-only. Only `sessions` and
//! `messages` are read: the user's messages and the agent's replies, never tool output, reasoning,
//! a delegated session, a message rewound away, or the notes Hermes writes as the user's
//! (`[System note: …]`). Nothing here redacts; the store does.

use std::path::{Path, PathBuf};

use rusqlite::{Connection, params};

use crate::transcript::{Message, Role};
use crate::transcript_db::{Session, SessionDb, Step};

/// Hermes' own tools that read or change only the user's machine (0.22.5). Any other (its web
/// tools, an MCP server's) brings outside content.
const LOCAL_TOOLS: &[&str] = &[
    "clarify",
    "execute_code",
    "memory",
    "patch",
    "process_manage",
    "read_file",
    "search_files",
    "session_search",
    "setup_beat",
    "skill_manage",
    "skill_view",
    "skills_list",
    "terminal",
    "todo",
    "tool_describe",
    "tool_search",
    "write_file",
];
/// The tool that hands work to a delegated session: its answer is outside when that session read
/// outside content.
const DELEGATE: &str = "delegate_task";

/// Where Hermes keeps its database.
pub fn database(dirs: &crate::Dirs) -> PathBuf {
    crate::hermes::home(dirs).join("state.db")
}

/// Hermes' database, opened read-only.
#[derive(Debug)]
pub struct Hermes(Connection);

fn sql(e: rusqlite::Error) -> String {
    e.to_string()
}

fn is_local(tool: &str) -> bool {
    LOCAL_TOOLS.contains(&tool)
}

impl Hermes {
    /// None when it does not exist or can't be opened.
    pub fn open(path: &Path) -> Option<Self> {
        path.is_file()
            .then(|| crate::metrics::database(path))
            .flatten()
            .map(Self)
    }
}

impl SessionDb for Hermes {
    fn agent(&self) -> &'static str {
        "hermes"
    }

    /// The main sessions active at or after `since_ms`, newest first.
    fn sessions(&self, since_ms: i64, limit: usize) -> Result<Vec<Session>, String> {
        let mut stmt = self
            .0
            .prepare(
                "SELECT id, COALESCE(cwd, ''), CAST(COALESCE(last_activity_at, started_at) * 1000 AS INTEGER) AS at
                 FROM sessions WHERE parent_session_id IS NULL AND COALESCE(last_activity_at, started_at) * 1000 >= ?1
                 ORDER BY at DESC LIMIT ?2",
            )
            .map_err(sql)?;
        let rows = stmt
            .query_map(params![since_ms, i64::try_from(limit).unwrap_or(i64::MAX)], |r| {
                Ok(Session {
                    id: r.get(0)?,
                    cwd: r.get(1)?,
                    updated_ms: r.get(2)?,
                })
            })
            .map_err(sql)?;
        rows.collect::<Result<_, _>>().map_err(sql)
    }

    /// The session's messages after `after` (a message id), at most `limit`; `outside` says the
    /// session already took in outside content before them.
    fn step(&self, session: &str, after: u64, limit: usize, outside: bool) -> Result<Step, String> {
        let mut stmt = self
            .0
            .prepare(
                "SELECT id, role, COALESCE(content, ''), COALESCE(tool_name, ''), CAST(timestamp * 1000 AS INTEGER),
                        COALESCE(active, 1), COALESCE(display_kind, '')
                 FROM messages WHERE session_id = ?1 AND id > ?2 ORDER BY id LIMIT ?3",
            )
            .map_err(sql)?;
        type Row = (i64, String, String, String, i64, i64, String);
        let rows: Vec<Row> = stmt
            .query_map(
                params![
                    session,
                    i64::try_from(after).unwrap_or(i64::MAX),
                    i64::try_from(limit).unwrap_or(i64::MAX)
                ],
                |r| {
                    Ok((
                        r.get(0)?,
                        r.get(1)?,
                        r.get(2)?,
                        r.get(3)?,
                        r.get(4)?,
                        r.get(5)?,
                        r.get(6)?,
                    ))
                },
            )
            .map_err(sql)?
            .collect::<Result<_, _>>()
            .map_err(sql)?;
        let mut step = Step {
            next: after,
            ..Step::default()
        };
        let mut tainted = outside;
        let mut helpers_outside: Option<bool> = None;
        for (id, role, content, tool, ms, active, display) in rows {
            step.next = u64::try_from(id).unwrap_or(step.next);
            let text = content.trim();
            let shown = active != 0 && !matches!(display.as_str(), "hidden" | "process_complete");
            match role.as_str() {
                "user" if shown && !text.is_empty() && !text.starts_with("[System note:") => {
                    step.messages.push(Message {
                        role: Role::User,
                        text: text.to_owned(),
                        ms: Some(ms),
                        outside: false,
                    });
                }
                "assistant" if shown && !text.is_empty() => step.messages.push(Message {
                    role: Role::Agent,
                    text: text.to_owned(),
                    ms: Some(ms),
                    outside: tainted,
                }),
                // A tool's answer: what the agent says after it carries what it brought.
                "tool" => {
                    let brought = if tool == DELEGATE {
                        match helpers_outside {
                            Some(o) => o,
                            None => *helpers_outside.insert(self.children_outside(session)?),
                        }
                    } else {
                        !is_local(&tool)
                    };
                    if brought {
                        tainted = true;
                        step.outside = true;
                    }
                }
                _ => {}
            }
        }
        Ok(step)
    }

    /// Whether a session this one delegated to (at any depth) used a tool that brings outside
    /// content.
    fn children_outside(&self, session: &str) -> Result<bool, String> {
        let mut stmt = self
            .0
            .prepare(
                "WITH RECURSIVE kids(id) AS (
                     SELECT id FROM sessions WHERE parent_session_id = ?1
                     UNION SELECT s.id FROM sessions s JOIN kids k ON s.parent_session_id = k.id)
                 SELECT DISTINCT COALESCE(tool_name, '') FROM messages
                 WHERE role = 'tool' AND session_id IN (SELECT id FROM kids)",
            )
            .map_err(sql)?;
        let names = stmt
            .query_map([session], |r| r.get::<_, String>(0))
            .map_err(sql)?;
        Ok(names.flatten().any(|n| !is_local(&n) && n != DELEGATE))
    }
}

#[cfg(test)]
#[path = "transcript_hermes_tests.rs"]
mod tests;
