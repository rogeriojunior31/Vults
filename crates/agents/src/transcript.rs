//! What was said in an agent's session, read from the agent's own transcript: the one reader for
//! `@session` and for the deep memory (docs/adr/0009-deep-memory.md). Only the words of the user
//! and of the agent leave it: tool calls, their output, subagents and the blocks an agent injects
//! itself (`<environment_context>`, command output) stay behind. Nothing here redacts; whoever
//! keeps or shows the text does.

use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::Dirs;
use crate::usage_scan::new_lines;

/// How many directory entries the Codex search reads at most.
const WALK: usize = 20_000;

/// Who said it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    User,
    Agent,
}

/// One message of a session.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Message {
    pub role: Role,
    pub text: String,
    /// When, as the agent wrote it (RFC 3339); none when its line has no time.
    pub at: Option<String>,
}

/// What one [`step`] read.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Step {
    pub messages: Vec<Message>,
    /// Where the next step starts; the same as the offset asked when nothing was new.
    pub next: u64,
}

/// The agents whose transcript this reads, by registry id.
pub const AGENTS: [&str; 2] = ["claude", "codex"];

/// Whether `id` can name a session: it names a file, so anything but an id's characters is
/// refused.
pub fn is_session_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 128
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// The transcript of the agent's session `id`, where `dirs` says the agent keeps them.
pub fn file(dirs: &Dirs, agent: &str, id: &str) -> Option<PathBuf> {
    if !is_session_id(id) {
        return None;
    }
    match agent {
        "claude" => claude_file(dirs, id),
        "codex" => codex_file(dirs, id),
        _ => None,
    }
}

/// `<claude>/projects/<folder>/<id>.jsonl`, whichever folder holds it.
fn claude_file(dirs: &Dirs, id: &str) -> Option<PathBuf> {
    let root = dirs.agent("CLAUDE_CONFIG_DIR", ".claude").join("projects");
    std::fs::read_dir(root)
        .ok()?
        .flatten()
        .map(|d| d.path().join(format!("{id}.jsonl")))
        .find(|p| p.is_file())
}

/// `<codex>/sessions/YYYY/MM/DD/rollout-…-<id>.jsonl`.
fn codex_file(dirs: &Dirs, id: &str) -> Option<PathBuf> {
    // `rollout-<time>-<id>.jsonl`: the dash keeps a short id from matching another's end.
    let suffix = format!("-{id}.jsonl");
    let mut stack = vec![(crate::codex_home(dirs).join("sessions"), 0)];
    let mut read = 0;
    while let Some((dir, depth)) = stack.pop() {
        // A folder that can't be read is passed over, not the end of the search.
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            read += 1;
            if read > WALK {
                return None;
            }
            let path = entry.path();
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            if kind.is_dir() && depth < 4 {
                stack.push((path, depth + 1));
            } else if kind.is_file()
                && path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.ends_with(&suffix))
            {
                return Some(path);
            }
        }
    }
    None
}

/// The messages of a transcript's text, oldest first. A line that is not whole JSON (one cut at
/// the edge of a bounded read) is skipped.
pub fn messages(agent: &str, text: &str) -> Vec<Message> {
    text.lines().filter_map(|line| message(agent, line)).collect()
}

/// The messages added to the transcript at `path` after `offset`: the deep memory's scan reads a
/// session a piece at a time, and never again what it read. A line still being written waits for
/// the next step; a file shorter than `offset` was replaced and is read from its start.
pub fn step(agent: &str, path: &Path, offset: u64) -> std::io::Result<Step> {
    let (lines, next) = new_lines(path, offset)?;
    Ok(Step {
        messages: lines.iter().filter_map(|l| message(agent, l)).collect(),
        next,
    })
}

/// One line's message, if it is one.
pub fn message(agent: &str, line: &str) -> Option<Message> {
    let v: Value = serde_json::from_str(line).ok()?;
    let (role, content) = match agent {
        "claude" if v["isSidechain"] != true && v["isMeta"] != true => {
            (v["message"]["role"].as_str()?, &v["message"]["content"])
        }
        "codex" if v["type"] == "response_item" && v["payload"]["type"] == "message" => {
            (v["payload"]["role"].as_str()?, &v["payload"]["content"])
        }
        _ => return None,
    };
    let role = match role {
        "user" => Role::User,
        "assistant" => Role::Agent,
        _ => return None,
    };
    let text = text_of(content);
    let text = text.trim();
    // An agent's own injected block, never something the user or the model said.
    if text.is_empty() || text.starts_with('<') {
        return None;
    }
    Some(Message {
        role,
        text: text.to_owned(),
        at: v["timestamp"].as_str().map(str::to_owned),
    })
}

/// The text parts of a message's content; tool calls and their results are not text.
fn text_of(content: &Value) -> String {
    match content {
        Value::String(s) => s.clone(),
        Value::Array(parts) => parts
            .iter()
            .filter(|p| matches!(p["type"].as_str(), Some("text" | "input_text" | "output_text")))
            .filter_map(|p| p["text"].as_str())
            .collect::<Vec<_>>()
            .join("\n"),
        _ => String::new(),
    }
}

#[cfg(test)]
#[path = "transcript_tests.rs"]
mod tests;
