//! Qwen Code's and GitHub Copilot CLI's transcripts, as their own CLIs write them (Qwen Code
//! 0.30.3, Copilot CLI 1.0.127, recorded by `scripts/spike.sh` with a fake model):
//!
//! - Qwen Code: `<qwen>/projects/<folder>/chats/<id>.jsonl`, a line per record; the user's are
//!   `type: user` with `provenance: real_user`, the model's `type: assistant`, both with
//!   Gemini-style `message.parts`, and every line has `cwd`.
//! - Copilot CLI: `<copilot>/session-state/<id>/events.jsonl`, a line per event; `user.message`
//!   and `assistant.message` carry `data.content`, `session.start` the folder.

use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::Dirs;
use crate::transcript::{Message, Role, is_session_id};
use crate::usage_scan::time_ms;

/// Qwen Code's tools that read or change only this computer (0.30.3). `tool_call` runs a tool
/// it loads later, which may be a web or MCP one, so it is not here.
const QWEN_LOCAL_TOOLS: &[&str] = &[
    "artifact",
    "ask_user_question",
    "display_image",
    "edit",
    "enter_plan_mode",
    "exit_plan_mode",
    "glob",
    "grep_search",
    "list_directory",
    "read_file",
    "read_many_files",
    "run_shell_command",
    "save_memory",
    "skill",
    "todo_write",
    "tool_search",
    "write_file",
];

/// Copilot CLI's tools that read or change only this computer (1.0.127). A subagent (`task`),
/// its documentation fetch and an MCP server's tools are not here.
const COPILOT_LOCAL_TOOLS: &[&str] = &[
    "bash",
    "create",
    "edit",
    "glob",
    "grep",
    "list_bash",
    "read_bash",
    "report_intent",
    "session_store_sql",
    "skill",
    "sql",
    "stop_bash",
    "think",
    "update_todo",
    "view",
    "write_bash",
];

/// Where Qwen Code keeps its projects' chats.
pub fn qwen_root(dirs: &Dirs) -> PathBuf {
    dirs.agent("QWEN_HOME", ".qwen").join("projects")
}

/// Where Copilot CLI keeps its sessions.
pub fn copilot_root(dirs: &Dirs) -> PathBuf {
    dirs.agent("COPILOT_HOME", ".copilot").join("session-state")
}

fn entries(dir: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(dir)
        .map(|d| d.flatten().map(|e| e.path()).collect())
        .unwrap_or_default()
}

/// Qwen Code's transcripts: `<root>/<folder>/chats/<id>.jsonl` (its other files there are not).
pub fn qwen_logs(dirs: &Dirs) -> Vec<PathBuf> {
    entries(&qwen_root(dirs))
        .into_iter()
        .flat_map(|project| entries(&project.join("chats")))
        .filter(|p| p.extension().is_some_and(|x| x == "jsonl") && qwen_session(p).is_some())
        .collect()
}

/// Copilot CLI's transcripts: `<root>/<id>/events.jsonl`.
pub fn copilot_logs(dirs: &Dirs) -> Vec<PathBuf> {
    entries(&copilot_root(dirs))
        .into_iter()
        .map(|session| session.join("events.jsonl"))
        .filter(|p| p.is_file() && copilot_session(p).is_some())
        .collect()
}

pub(crate) fn qwen_session(path: &Path) -> Option<String> {
    let id = path.file_stem()?.to_str()?;
    is_session_id(id).then(|| id.to_owned())
}

pub(crate) fn copilot_session(path: &Path) -> Option<String> {
    if path.file_name()? != "events.jsonl" {
        return None;
    }
    let id = path.parent()?.file_name()?.to_str()?;
    is_session_id(id).then(|| id.to_owned())
}

pub(crate) fn cwd(agent: &str, v: &Value) -> Option<String> {
    let cwd = match agent {
        "qwen" => &v["cwd"],
        "copilot" if v["type"] == "session.start" => &v["data"]["context"]["cwd"],
        "copilot" if v["type"] == "session.context_changed" => &v["data"]["cwd"],
        _ => return None,
    };
    cwd.as_str().filter(|c| !c.is_empty()).map(str::to_owned)
}

pub(crate) fn outside(agent: &str, v: &Value) -> bool {
    let local = |name: &str, known: &[&str]| known.contains(&name);
    match agent {
        "qwen" => {
            v["type"] == "assistant"
                && v["message"]["parts"].as_array().is_some_and(|parts| {
                    parts.iter().any(|p| {
                        p["functionCall"]["name"]
                            .as_str()
                            .is_some_and(|n| !local(n, QWEN_LOCAL_TOOLS))
                    })
                })
        }
        "copilot" => {
            v["type"] == "assistant.message"
                && v["data"]["toolRequests"].as_array().is_some_and(|calls| {
                    calls
                        .iter()
                        .any(|c| c["name"].as_str().is_some_and(|n| !local(n, COPILOT_LOCAL_TOOLS)))
                })
        }
        _ => false,
    }
}

pub(crate) fn message(agent: &str, v: &Value) -> Option<Message> {
    let (role, text) = match agent {
        "qwen" => {
            let role = match (v["type"].as_str()?, v["provenance"].as_str()) {
                // Its other user-typed lines are its own: tool results, permission snapshots.
                ("user", Some("real_user")) => Role::User,
                ("assistant", _) => Role::Agent,
                _ => return None,
            };
            let text: Vec<&str> = v["message"]["parts"]
                .as_array()?
                .iter()
                .filter(|p| p["thought"] != true)
                .filter_map(|p| p["text"].as_str())
                .collect();
            (role, text.join("\n"))
        }
        // A subagent's words carry `parentToolCallId`: they stay with it.
        "copilot" if v["data"]["parentToolCallId"].is_null() => {
            let role = match v["type"].as_str()? {
                "user.message" => Role::User,
                "assistant.message" => Role::Agent,
                _ => return None,
            };
            (role, v["data"]["content"].as_str()?.to_owned())
        }
        _ => return None,
    };
    let text = text.trim();
    if text.is_empty() || text.starts_with('<') {
        return None;
    }
    Some(Message {
        role,
        text: text.to_owned(),
        ms: v["timestamp"].as_str().and_then(time_ms),
        outside: false,
    })
}

#[cfg(test)]
#[path = "transcript_qwen_tests.rs"]
mod tests;
