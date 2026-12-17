//! Kimi Code's and Factory Droid's transcripts, as their own CLIs write them (Kimi Code 2.10.1,
//! Factory Droid 1.35.0, recorded by `scripts/spike.sh` with a fake model):
//!
//! - Kimi Code: `<kimi>/sessions/<folder>/<id>/agents/main/wire.jsonl`, a line per event; the
//!   user's prompt is `turn.prompt` from `origin.kind: user`, the model's words `content.part`
//!   text inside `context.append_loop_event`, its folder `changeNotifier.snapshot`'s workspace.
//!   A subagent writes its own `agents/<name>/wire.jsonl`, which is not read.
//! - Factory Droid: `<home>/.factory/sessions/<folder>/<id>.jsonl`, Claude-style `message` lines
//!   (`role`, `content` parts); its hooks' records have empty content, `session_start` the folder.

use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::Dirs;
use crate::transcript::{Message, Role, is_session_id};
use crate::usage_scan::time_ms;

/// Kimi Code's tools that read or change only this computer (2.10.1). Its subagents (`Agent`,
/// `AgentSwarm`), `FetchURL` and an MCP server's tools are not here.
const KIMI_LOCAL_TOOLS: &[&str] = &[
    "AskUserQuestion",
    "Bash",
    "CreateGoal",
    "CronCreate",
    "CronDelete",
    "CronList",
    "Edit",
    "ExitPlanMode",
    "GetGoal",
    "Glob",
    "Grep",
    "Read",
    "ReadMediaFile",
    "SetGoalBudget",
    "Skill",
    "TaskList",
    "TaskOutput",
    "TaskStop",
    "TodoList",
    "UpdateGoal",
    "Write",
];

/// Factory Droid's tools that read or change only this computer (1.35.0's `exec`). A subagent
/// (`Task`), its web tools and an MCP server's are not here; nor is a tool its TUI adds that the
/// recording did not see, so it counts as outside until one is recorded.
const DROID_LOCAL_TOOLS: &[&str] = &[
    "Create",
    "Edit",
    "Execute",
    "Glob",
    "Grep",
    "LS",
    "Read",
    "Skill",
    "TaskOutput",
    "TaskStop",
    "ToolSearch",
];

/// Where Kimi Code keeps its sessions.
pub fn kimi_root(dirs: &Dirs) -> PathBuf {
    dirs.agent("KIMI_CODE_HOME", ".kimi-code").join("sessions")
}

/// Where Factory Droid keeps its sessions (`FACTORY_HOME_OVERRIDE` stands for the home).
pub fn droid_root(dirs: &Dirs) -> PathBuf {
    let home = dirs.var("FACTORY_HOME_OVERRIDE").unwrap_or(dirs.home());
    home.join(".factory").join("sessions")
}

fn entries(dir: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(dir)
        .map(|d| d.flatten().map(|e| e.path()).collect())
        .unwrap_or_default()
}

/// Kimi Code's transcripts: the main agent's `wire.jsonl` of each session.
pub fn kimi_logs(dirs: &Dirs) -> Vec<PathBuf> {
    entries(&kimi_root(dirs))
        .into_iter()
        .flat_map(|folder| entries(&folder))
        .map(|session| session.join("agents").join("main").join("wire.jsonl"))
        .filter(|p| p.is_file() && kimi_session(p).is_some())
        .collect()
}

/// Factory Droid's transcripts: `<root>/<folder>/<id>.jsonl` (its `.settings.json` are not).
pub fn droid_logs(dirs: &Dirs) -> Vec<PathBuf> {
    entries(&droid_root(dirs))
        .into_iter()
        .flat_map(|folder| entries(&folder))
        .filter(|p| p.extension().is_some_and(|x| x == "jsonl") && droid_session(p).is_some())
        .collect()
}

pub(crate) fn kimi_session(path: &Path) -> Option<String> {
    let agent = path.parent()?;
    if path.file_name()? != "wire.jsonl"
        || agent.file_name()? != "main"
        || agent.parent()?.file_name()? != "agents"
    {
        return None;
    }
    let id = path.ancestors().nth(3)?.file_name()?.to_str()?;
    (id.starts_with("session_") && is_session_id(id)).then(|| id.to_owned())
}

pub(crate) fn droid_session(path: &Path) -> Option<String> {
    let id = path.file_stem()?.to_str()?;
    is_session_id(id).then(|| id.to_owned())
}

pub(crate) fn cwd(agent: &str, v: &Value) -> Option<String> {
    let cwd = match agent {
        // Its one workspace's folder; the session's state.json has it too.
        "kimi" if v["type"] == "changeNotifier.snapshot" => {
            v["workspacePrimaryByWorkspace"].as_object()?.values().next()?
        }
        "droid" if v["type"] == "session_start" => &v["cwd"],
        _ => return None,
    };
    cwd.as_str().filter(|c| !c.is_empty()).map(str::to_owned)
}

pub(crate) fn outside(agent: &str, v: &Value) -> bool {
    match agent {
        "kimi" => {
            let e = &v["event"];
            v["type"] == "context.append_loop_event"
                && e["type"] == "tool.call"
                && e["name"].as_str().is_some_and(|n| !KIMI_LOCAL_TOOLS.contains(&n))
        }
        "droid" => {
            v["type"] == "message"
                && v["message"]["content"].as_array().is_some_and(|parts| {
                    parts.iter().any(|p| {
                        p["type"] == "tool_use"
                            && p["name"]
                                .as_str()
                                .is_some_and(|n| !DROID_LOCAL_TOOLS.contains(&n))
                    })
                })
        }
        _ => false,
    }
}

/// The text parts of a content list, each without the agent's own `<…>` notes.
fn texts(parts: &Value) -> String {
    let text: Vec<&str> = parts
        .as_array()
        .into_iter()
        .flatten()
        .filter(|p| p["type"] == "text")
        .filter_map(|p| p["text"].as_str())
        .filter(|t| !t.trim_start().starts_with('<'))
        .collect();
    text.join("\n")
}

pub(crate) fn message(agent: &str, v: &Value) -> Option<Message> {
    let (role, text, ms) = match agent {
        "kimi" if v["agentId"] == "main" => match v["type"].as_str()? {
            // Its reminders and injections come as other origins.
            "turn.prompt" if v["origin"]["kind"] == "user" => {
                (Role::User, texts(&v["input"]), v["time"].as_i64())
            }
            "context.append_loop_event" if v["event"]["type"] == "content.part" => {
                let part = &v["event"]["part"];
                if part["type"] != "text" {
                    return None;
                }
                (Role::Agent, part["text"].as_str()?.to_owned(), v["time"].as_i64())
            }
            _ => return None,
        },
        "droid" if v["type"] == "message" && v["message"]["hookEventName"].is_null() => {
            let role = match v["message"]["role"].as_str()? {
                "user" => Role::User,
                "assistant" => Role::Agent,
                _ => return None,
            };
            let ms = v["timestamp"].as_str().and_then(time_ms);
            (role, texts(&v["message"]["content"]), ms)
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
        ms,
        outside: false,
    })
}

#[cfg(test)]
#[path = "transcript_kimi_tests.rs"]
mod tests;
