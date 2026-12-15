//! What was said in OpenCode's sessions, for the deep memory (docs/adr/0009-deep-memory.md,
//! MEM-15): OpenCode keeps them in its one SQLite database, opened read-only. Only the session
//! tables are read: the user's messages and the agent's text parts, never its reasoning, tool
//! output, subagent sessions or the notices OpenCode adds itself. Nothing here redacts; the store
//! does.

use std::path::Path;

use rusqlite::{Connection, params};
use serde_json::Value;

use crate::transcript::{Message, Role};

/// OpenCode's own tools that read or change only the user's machine. Any other (its web tools, an
/// MCP server's) brings outside content: what the agent says after it may carry someone else's
/// instructions.
const LOCAL_TOOLS: &[&str] = &[
    "apply_patch",
    "bash",
    "edit",
    "execute",
    "glob",
    "grep",
    "invalid",
    "list",
    "lsp",
    "multiedit",
    "patch",
    "question",
    "read",
    "shell",
    "skill",
    "subagent",
    "task",
    "todoread",
    "todowrite",
    "write",
];

/// A main session, as the reader lists them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Session {
    pub id: String,
    /// The folder it works in.
    pub cwd: String,
    pub updated_ms: i64,
}

/// What one [`OpenCode::step`] read of a session.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Step {
    pub messages: Vec<Message>,
    /// The last message read, by its `seq`: where the next step starts. The same as asked when
    /// nothing was new.
    pub next: u64,
    /// The session took in outside content in this step.
    pub outside: bool,
}

/// OpenCode's database, opened read-only.
#[derive(Debug)]
pub struct OpenCode(Connection);

impl OpenCode {
    /// None when it does not exist or can't be opened.
    pub fn open(path: &Path) -> Option<Self> {
        path.is_file()
            .then(|| crate::metrics::database(path))
            .flatten()
            .map(Self)
    }

    /// The main sessions updated at or after `since_ms`, newest first.
    pub fn sessions(&self, since_ms: i64, limit: usize) -> Result<Vec<Session>, String> {
        let mut stmt = self
            .0
            .prepare(
                "SELECT id, directory, time_updated FROM session_v2
                 WHERE parent_id IS NULL AND time_updated >= ?1 ORDER BY time_updated DESC LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![since_ms, i64::try_from(limit).unwrap_or(i64::MAX)], |r| {
                Ok(Session {
                    id: r.get(0)?,
                    cwd: r.get(1)?,
                    updated_ms: r.get(2)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<_, _>>().map_err(|e| e.to_string())
    }

    /// The session's messages after `after` (a `seq`), at most `limit`; `outside` says the
    /// session already took in outside content before them. A reply still being written stops
    /// the step before it, so its words are read once it is whole.
    pub fn step(&self, session: &str, after: u64, limit: usize, outside: bool) -> Result<Step, String> {
        let mut stmt = self
            .0
            .prepare(
                "SELECT id, seq, type, data FROM session_message
                 WHERE session_id = ?1 AND seq > ?2 ORDER BY seq LIMIT ?3",
            )
            .map_err(|e| e.to_string())?;
        let rows: Vec<(String, i64, String, String)> = stmt
            .query_map(
                params![
                    session,
                    i64::try_from(after).unwrap_or(i64::MAX),
                    i64::try_from(limit).unwrap_or(i64::MAX)
                ],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .map_err(|e| e.to_string())?
            .collect::<Result<_, _>>()
            .map_err(|e| e.to_string())?;
        let mut step = Step {
            next: after,
            ..Step::default()
        };
        let mut tainted = outside;
        // Read once a step, and only when the step calls a subagent.
        let mut helpers_outside: Option<bool> = None;
        for (id, seq, kind, data) in rows {
            let data: Value = serde_json::from_str(&data).unwrap_or_default();
            let ms = data.pointer("/time/created").and_then(Value::as_i64);
            match kind.as_str() {
                "user" => {
                    if let Some(text) = data["text"].as_str().map(str::trim).filter(|t| !t.is_empty()) {
                        step.messages.push(Message {
                            role: Role::User,
                            text: text.to_owned(),
                            ms,
                            outside: false,
                        });
                    }
                }
                "assistant" => {
                    if data.pointer("/time/completed").is_none() {
                        break;
                    }
                    for part in self.parts(&id)? {
                        match part["type"].as_str() {
                            Some("text") => {
                                if let Some(text) =
                                    part["text"].as_str().map(str::trim).filter(|t| !t.is_empty())
                                {
                                    step.messages.push(Message {
                                        role: Role::Agent,
                                        text: text.to_owned(),
                                        ms,
                                        outside: tainted,
                                    });
                                }
                            }
                            Some("tool") => {
                                let name = part["name"].as_str().unwrap_or_default();
                                // A subagent's answer carries what its own session read.
                                let brought = if matches!(name, "subagent" | "task") {
                                    match helpers_outside {
                                        Some(o) => o,
                                        None => *helpers_outside.insert(self.children_outside(session)?),
                                    }
                                } else {
                                    !LOCAL_TOOLS.contains(&name)
                                };
                                if brought {
                                    tainted = true;
                                    step.outside = true;
                                }
                            }
                            _ => {}
                        }
                    }
                }
                // Its own notices (a restart, new skills, idle): not the user's words or the agent's.
                _ => {}
            }
            step.next = u64::try_from(seq).unwrap_or(step.next);
        }
        Ok(step)
    }

    /// Whether a session this one started (at any depth) used a tool that brings outside content.
    pub fn children_outside(&self, session: &str) -> Result<bool, String> {
        let mut stmt = self
            .0
            .prepare(
                "WITH RECURSIVE kids(id) AS (
                     SELECT id FROM session_v2 WHERE parent_id = ?1
                     UNION SELECT s.id FROM session_v2 s JOIN kids k ON s.parent_id = k.id)
                 SELECT DISTINCT json_extract(p.data, '$.name') FROM session_part p
                 WHERE p.type = 'tool' AND p.session_id IN (SELECT id FROM kids)",
            )
            .map_err(|e| e.to_string())?;
        let names = stmt
            .query_map([session], |r| r.get::<_, Option<String>>(0))
            .map_err(|e| e.to_string())?;
        Ok(names.flatten().any(|n| {
            n.is_none_or(|n| !LOCAL_TOOLS.contains(&n.as_str()) && !matches!(n.as_str(), "subagent" | "task"))
        }))
    }

    fn parts(&self, message: &str) -> Result<Vec<Value>, String> {
        let mut stmt = self
            .0
            .prepare("SELECT data FROM session_part WHERE message_id = ?1 ORDER BY ordinal")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([message], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        Ok(rows
            .flatten()
            .map(|d| serde_json::from_str(&d).unwrap_or_default())
            .collect())
    }
}

#[cfg(test)]
#[path = "transcript_opencode_tests.rs"]
mod tests;
