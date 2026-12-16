//! Antigravity's sessions for the deep memory (docs/adr/0009-deep-memory.md, MEM-15). Its CLI
//! writes a JSONL log of each conversation beside its protobuf store, at
//! `brain/<id>/.system_generated/logs/transcript.jsonl`: the user's requests (inside
//! `<USER_REQUEST>`) and the planner's replies are read, never tool output, thinking, its own
//! system messages or a subagent's conversation as a session of its own. `history.jsonl` says
//! each conversation's folder.

use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::Dirs;
use crate::transcript::{Message, Role};

/// Largest `history.jsonl` or subagent record read: they are small, a larger one is not theirs.
const MAX_SMALL: u64 = 8 * 1024 * 1024;

fn root(dirs: &Dirs) -> PathBuf {
    dirs.home().join(".gemini").join("antigravity-cli")
}

/// Where its conversations' logs are.
pub fn brain(dirs: &Dirs) -> PathBuf {
    root(dirs).join("brain")
}

fn read_small(path: &Path) -> Option<String> {
    let mut text = String::new();
    std::fs::File::open(path)
        .ok()?
        .take(MAX_SMALL + 1)
        .read_to_string(&mut text)
        .ok()?;
    (text.len() as u64 <= MAX_SMALL).then_some(text)
}

pub(crate) fn message(v: &Value) -> Option<Message> {
    let ms = v["created_at"].as_str().and_then(crate::usage_scan::time_ms);
    let (role, text) = match v["type"].as_str()? {
        "USER_INPUT" if v["source"] == "USER_EXPLICIT" => (Role::User, request(v["content"].as_str()?)?),
        "PLANNER_RESPONSE" if v["status"] == "DONE" => {
            (Role::Agent, v["content"].as_str()?.trim().to_owned())
        }
        _ => return None,
    };
    (!text.is_empty()).then_some(Message {
        role,
        text,
        ms,
        outside: false,
    })
}

/// Bytes from the end of a conversation's log read for its last request: a turn's start is near the
/// end when the hook asks.
const TAIL: u64 = 256 * 1024;

/// The last request the user typed in conversation `id`, for the context its next model call is
/// given (MEM-40). The log is found by the id, under `brain/`, never by a path the hook was sent.
pub fn last_request(dirs: &Dirs, id: &str) -> Option<String> {
    use std::io::{Seek, SeekFrom};
    if !crate::transcript::is_session_id(id) {
        return None;
    }
    let brain = brain(dirs).canonicalize().ok()?;
    let log = brain
        .join(id)
        .join(".system_generated")
        .join("logs")
        .join("transcript.jsonl")
        .canonicalize()
        .ok()?;
    if !log.starts_with(&brain) {
        return None;
    }
    let mut file = std::fs::File::open(&log).ok()?;
    let len = file.metadata().ok()?.len();
    file.seek(SeekFrom::Start(len.saturating_sub(TAIL))).ok()?;
    let mut bytes = Vec::new();
    file.take(TAIL).read_to_end(&mut bytes).ok()?;
    let text = String::from_utf8_lossy(&bytes);
    // A cut first line does not parse, and is skipped like any other that is not a request.
    text.lines()
        .rev()
        .filter_map(|line| serde_json::from_str::<Value>(line).ok())
        .filter_map(|v| message(&v))
        .find(|m| m.role == Role::User)
        .map(|m| m.text)
}

/// What the user typed, out of the `<USER_REQUEST>` block beside Antigravity's own metadata.
fn request(content: &str) -> Option<String> {
    const HEAD: &str = "<USER_REQUEST>";
    let rest = &content[content.find(HEAD)? + HEAD.len()..];
    let said = rest[..rest.find("</USER_REQUEST>").unwrap_or(rest.len())].trim();
    (!said.is_empty()).then(|| said.to_owned())
}

/// The conversations a conversation at `brain/<id>/…` handed work to.
fn subagents(brain_dir: &Path) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(brain_dir.join(".system_generated").join("subagents")) else {
        return Vec::new();
    };
    entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "json"))
        .filter_map(|p| {
            let v: Value = serde_json::from_str(&read_small(&p)?).ok()?;
            v["conversationId"]
                .as_str()
                .map(str::to_owned)
                .or_else(|| p.file_stem()?.to_str().map(str::to_owned))
        })
        .filter(|id| crate::transcript::is_session_id(id))
        .collect()
}

/// Whether a subagent of the conversation whose log is at `path` (down to `depth` levels) used a
/// tool that brings outside content.
pub(crate) fn subagents_outside(path: &Path, depth: u8) -> bool {
    let Some(dir) = path.ancestors().nth(3) else {
        return false;
    };
    let Some(brain) = dir.parent() else {
        return false;
    };
    subagents(dir).iter().any(|kid| {
        let log = brain
            .join(kid)
            .join(".system_generated")
            .join("logs")
            .join("transcript.jsonl");
        let Ok(text) = std::fs::read_to_string(&log) else {
            return false;
        };
        text.lines()
            .filter_map(|l| serde_json::from_str::<Value>(l).ok())
            .any(|v| {
                let calls = v["tool_calls"].as_array().cloned().unwrap_or_default();
                calls
                    .iter()
                    .any(|c| match c["name"].as_str().unwrap_or_default() {
                        "invoke_subagent" => depth > 1 && subagents_outside(&log, depth - 1),
                        name => !crate::transcript::AGY_LOCAL_TOOLS.contains(&name),
                    })
            })
    })
}

/// Antigravity's main conversations' logs: a subagent's conversation is read through its
/// parent's, never as a session of its own.
pub fn logs(dirs: &Dirs) -> Vec<PathBuf> {
    let brain = brain(dirs);
    let Ok(entries) = std::fs::read_dir(&brain) else {
        return Vec::new();
    };
    let dirs: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();
    let kids: HashSet<String> = dirs.iter().flat_map(|d| subagents(d)).collect();
    dirs.into_iter()
        .filter(|d| {
            d.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|id| crate::transcript::is_session_id(id) && !kids.contains(id))
        })
        .map(|d| d.join(".system_generated").join("logs").join("transcript.jsonl"))
        .filter(|p| p.is_file())
        .collect()
}

/// Each conversation's folder, from the prompt history (the last one said wins).
pub fn workspaces(dirs: &Dirs) -> HashMap<String, String> {
    read_small(&root(dirs).join("history.jsonl"))
        .unwrap_or_default()
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .filter_map(|v| {
            Some((
                v["conversationId"].as_str()?.to_owned(),
                v["workspace"].as_str()?.to_owned(),
            ))
        })
        .collect()
}

#[cfg(test)]
#[path = "transcript_agy_tests.rs"]
mod tests;
