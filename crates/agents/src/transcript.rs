//! What was said in an agent's session, read from the agent's own transcript: the one reader for
//! `@session` and for the deep memory (docs/adr/0009-deep-memory.md). Only the words of the user
//! and of the agent leave it: tool calls, their output, subagents and the blocks an agent injects
//! itself (`<environment_context>`, command output) stay behind. Nothing here redacts; whoever
//! keeps or shows the text does.

use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::Dirs;
use crate::usage_scan::{CHUNK, new_lines_within, time_ms};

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
    /// When, in Unix milliseconds; none when its line has no time.
    pub ms: Option<i64>,
    /// An agent's words after the session, in this step, took in outside content; the user's
    /// own words never are.
    pub outside: bool,
}

/// What one [`step`] read.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Step {
    pub messages: Vec<Message>,
    /// Where the next step starts; the same as the offset asked when nothing was new.
    pub next: u64,
    /// The folder the session works in, when a line read says it.
    pub cwd: Option<String>,
    /// A line read shows the session took in outside content: a web page or search, or an MCP
    /// tool's answer. Its words may carry someone else's instructions.
    pub outside: bool,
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
    step_within(agent, path, offset, CHUNK)
}

/// [`step`], reading at most `chunk` bytes of the file.
pub fn step_within(agent: &str, path: &Path, offset: u64, chunk: u64) -> std::io::Result<Step> {
    let (lines, next) = new_lines_within(path, offset, chunk)?;
    let mut step = Step {
        next,
        ..Step::default()
    };
    // Read once a step, and only when the step calls a subagent.
    let mut helpers_outside: Option<bool> = None;
    for v in lines.iter().filter_map(|l| serde_json::from_str::<Value>(l).ok()) {
        if step.cwd.is_none() {
            step.cwd = cwd(agent, &v);
        }
        // The line's own words were written before what it calls came back.
        if let Some(mut m) = message_of(agent, &v) {
            m.outside = step.outside && m.role == Role::Agent;
            step.messages.push(m);
        }
        step.outside |= outside(agent, &v);
        // A subagent's answer carries what it read: when one of the session's subagents took in
        // outside content, what comes back from any of them counts as outside too.
        if agent == "claude" && calls_subagent(&v) {
            step.outside |= *helpers_outside.get_or_insert_with(|| subagents_outside(path));
        }
        if agent == "antigravity" && agy_calls_subagent(&v) {
            step.outside |=
                *helpers_outside.get_or_insert_with(|| crate::transcript_agy::subagents_outside(path, 3));
        }
    }
    Ok(step)
}

fn agy_calls_subagent(v: &Value) -> bool {
    v["tool_calls"]
        .as_array()
        .is_some_and(|calls| calls.iter().any(|c| c["name"] == "invoke_subagent"))
}

fn calls_subagent(v: &Value) -> bool {
    v["message"]["content"].as_array().is_some_and(|parts| {
        parts
            .iter()
            .any(|p| p["type"] == "tool_use" && matches!(p["name"].as_str(), Some("Agent" | "Task")))
    })
}

/// Whether a subagent of Claude Code's session at `path` (its transcripts in
/// `<session>/subagents/`) used a web tool or an MCP server's.
pub fn subagents_outside(path: &Path) -> bool {
    let Some(stem) = path.file_stem() else {
        return false;
    };
    let dir = path.with_file_name(stem).join("subagents");
    let Ok(entries) = std::fs::read_dir(dir) else {
        return false;
    };
    entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "jsonl"))
        .any(|p| {
            std::fs::read_to_string(p).is_ok_and(|text| {
                text.lines()
                    .filter_map(|l| serde_json::from_str::<Value>(l).ok())
                    .any(|v| outside("claude", &v))
            })
        })
}

/// The session id a transcript's file name holds: Claude Code's `<id>.jsonl`, Codex's
/// `rollout-<YYYY-MM-DDTHH-MM-SS>-<id>.jsonl`.
pub fn session_id(agent: &str, path: &Path) -> Option<String> {
    let stem = path.file_stem()?.to_str()?;
    let id = match agent {
        "claude" => stem,
        "codex" => stem.strip_prefix("rollout-")?.get(20..)?,
        "grok" => stem,
        // `brain/<id>/.system_generated/logs/transcript.jsonl`
        "antigravity" => path.ancestors().nth(3)?.file_name()?.to_str()?,
        "qwen" => return crate::transcript_qwen::qwen_session(path),
        "copilot" => return crate::transcript_qwen::copilot_session(path),
        "kimi" => return crate::transcript_kimi::kimi_session(path),
        "droid" => return crate::transcript_kimi::droid_session(path),
        _ => return None,
    };
    is_session_id(id).then(|| id.to_owned())
}

fn cwd(agent: &str, v: &Value) -> Option<String> {
    let cwd = match agent {
        "claude" => &v["cwd"],
        "codex" if matches!(v["type"].as_str(), Some("session_meta" | "turn_context")) => {
            &v["payload"]["cwd"]
        }
        "qwen" | "copilot" => return crate::transcript_qwen::cwd(agent, v),
        "kimi" | "droid" => return crate::transcript_kimi::cwd(agent, v),
        _ => return None,
    };
    cwd.as_str().filter(|c| !c.is_empty()).map(str::to_owned)
}

fn outside(agent: &str, v: &Value) -> bool {
    match agent {
        "claude" => v["message"]["content"].as_array().is_some_and(|parts| {
            parts.iter().any(|p| {
                p["type"] == "tool_use"
                    && p["name"]
                        .as_str()
                        .is_some_and(|n| matches!(n, "WebFetch" | "WebSearch") || n.starts_with("mcp__"))
            })
        }),
        // Codex's MCP calls are not told apart from its own tools in the log yet: only search.
        "codex" => v["type"] == "response_item" && v["payload"]["type"] == "web_search_call",
        // Grok's tools go by other names than its docs give, so any tool not known to stay on
        // this computer counts: its web tools, an MCP server's (CallDynamicTool), a subagent.
        "grok" => v["message"]["content"].as_array().is_some_and(|parts| {
            parts.iter().any(|p| {
                p["type"] == "tool_use" && !p["name"].as_str().is_some_and(|n| GROK_LOCAL_TOOLS.contains(&n))
            })
        }),
        "antigravity" => v["tool_calls"].as_array().is_some_and(|calls| {
            calls.iter().any(|c| {
                let name = c["name"].as_str().unwrap_or_default();
                name != "invoke_subagent" && !AGY_LOCAL_TOOLS.contains(&name)
            })
        }),
        "qwen" | "copilot" => crate::transcript_qwen::outside(agent, v),
        "kimi" | "droid" => crate::transcript_kimi::outside(agent, v),
        _ => false,
    }
}

/// One line's message, if it is one.
pub fn message(agent: &str, line: &str) -> Option<Message> {
    message_of(agent, &serde_json::from_str(line).ok()?)
}

fn message_of(agent: &str, v: &Value) -> Option<Message> {
    let (role, content) = match agent {
        // Only its turn lines: other kinds (a request's copy, a title) repeat or describe them.
        "claude"
            if matches!(v["type"].as_str(), Some("user" | "assistant"))
                && v["isSidechain"] != true
                && v["isMeta"] != true
                // A compacted session's summary, written as the user's: Claude Code's words.
                && v["isCompactSummary"] != true =>
        {
            (v["message"]["role"].as_str()?, &v["message"]["content"])
        }
        "codex" if v["type"] == "response_item" && v["payload"]["type"] == "message" => {
            (v["payload"]["role"].as_str()?, &v["payload"]["content"])
        }
        "antigravity" => return crate::transcript_agy::message(v),
        "qwen" | "copilot" => return crate::transcript_qwen::message(agent, v),
        "kimi" | "droid" => return crate::transcript_kimi::message(agent, v),
        "grok" => {
            let content = &v["message"]["content"];
            return match v["role"].as_str()? {
                "user" => grok_query(&text_of(content)).map(|text| Message {
                    role: Role::User,
                    text,
                    ms: None,
                    outside: false,
                }),
                "assistant" => Some(text_of(content).trim().to_owned())
                    .filter(|t| !t.is_empty())
                    .map(|text| Message {
                        role: Role::Agent,
                        text,
                        ms: None,
                        outside: false,
                    }),
                _ => None,
            };
        }
        _ => return None,
    };
    let role = match role {
        "user" => Role::User,
        "assistant" => Role::Agent,
        _ => return None,
    };
    let text = if role == Role::User && has_tool_result(content) {
        // A tool's return: text beside it was added by the client, save what the user typed
        // mid-turn, which arrives there inside a wrapper.
        mid_turn(&text_of(content))?
    } else {
        text_of(content)
    };
    let text = text.trim();
    // An agent's own injected block or note, never something the user or the model said.
    if text.is_empty() || text.starts_with('<') || text.starts_with("[Request interrupted by user") {
        return None;
    }
    Some(Message {
        role,
        text: text.to_owned(),
        ms: v["timestamp"].as_str().and_then(time_ms),
        outside: false,
    })
}

/// Antigravity's tools that read or change only this computer (as its transcripts name them).
/// Any other (`search_web`, an MCP server's `mcp_*`) brings outside content.
pub(crate) const AGY_LOCAL_TOOLS: &[&str] = &[
    "ask_question",
    "edit_file",
    "generate_image",
    "manage_subagents",
    "manage_task",
    "read_file",
    "run_command",
    "send_message",
    "update_steps",
    "write_file",
];

/// Grok Build's tools that read or change only this computer (2.0.13, as its transcripts name them).
const GROK_LOCAL_TOOLS: &[&str] = &[
    "Delete",
    "Edit",
    "GetDynamicTools",
    "Glob",
    "Grep",
    "LS",
    "Read",
    "Shell",
    "StrReplace",
    "TodoWrite",
    "Write",
];

/// What the user typed, out of the `<user_query>` Grok wraps it in beside its own blocks.
fn grok_query(text: &str) -> Option<String> {
    const HEAD: &str = "<user_query>";
    let rest = &text[text.find(HEAD)? + HEAD.len()..];
    let said = rest[..rest.find("</user_query>").unwrap_or(rest.len())].trim();
    (!said.is_empty()).then(|| said.to_owned())
}

/// Where Grok Build keeps its projects' transcripts.
pub fn grok_root(dirs: &Dirs) -> PathBuf {
    dirs.agent("GROK_HOME", ".grok")
        .join("agent-host")
        .join("projects")
}

/// Grok Build's transcripts: `<grok>/agent-host/projects/<folder>/agent-transcripts/<id>/<id>.jsonl`.
pub fn grok_logs(dirs: &Dirs) -> Vec<PathBuf> {
    let root = grok_root(dirs);
    let dirs_in = |p: PathBuf| -> Vec<PathBuf> {
        std::fs::read_dir(p)
            .map(|d| d.flatten().map(|e| e.path()).collect())
            .unwrap_or_default()
    };
    dirs_in(root)
        .into_iter()
        .flat_map(|project| dirs_in(project.join("agent-transcripts")))
        .filter_map(|session| {
            let id = session.file_name()?.to_str()?.to_owned();
            let file = session.join(format!("{id}.jsonl"));
            (is_session_id(&id) && file.is_file()).then_some(file)
        })
        .collect()
}

fn has_tool_result(content: &Value) -> bool {
    content
        .as_array()
        .is_some_and(|parts| parts.iter().any(|p| p["type"] == "tool_result"))
}

/// What the user typed while a Claude Code turn ran, out of the wrapper that carries it.
fn mid_turn(text: &str) -> Option<String> {
    const HEAD: &str = "The user sent a new message while you were working:";
    const TAIL: &str = "\n\nThis is how Claude Code surfaces";
    let rest = &text[text.find(HEAD)? + HEAD.len()..];
    Some(rest[..rest.find(TAIL).unwrap_or(rest.len())].to_owned())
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
