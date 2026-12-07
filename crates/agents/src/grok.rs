//! Grok Build (xAI's `grok` CLI): Claude Code's hook JSON, from a hooks file of ours in
//! `$GROK_HOME/hooks/` (`~/.grok/hooks/vults.json`), which Grok reads in Claude Code's own shape.
//! The user's `config.toml` is never touched: its hooks are `[[hooks.<Event>]]` groups, and the
//! JSON file needs nothing but the installer every Claude-shaped agent already goes through.
//!
//! Its sessions are another tool's, named `grok`, and the island only watches them: its
//! `PreToolUse` runs before every tool, asked or not, and an `allow` there "does not auto-approve
//! a call the user would otherwise be asked about" (its hooks guide), so a card could only ever
//! deny. Grok asks in its own prompt; its `permission_prompt` notification says one waits.
//! What differs from Claude Code: its tool names (`run_terminal_command`, `read_file`,
//! `search_replace`…), `path` for `file_path` in some tools, a subagent's events under the
//! subagent's own session, and `StopCancelled` for a turn that ended without completing.
//! Grok also runs Claude Code's and Cursor's hook files; `vults-hook` drops those copies.

use std::path::{Path, PathBuf};

use serde_json::Value;
use vults_agent_config::HookEntry;
use vults_core::{AgentEvent, AgentUpdate};
use vults_protocol::{AgentKind, Event};

use crate::{Agent, Dirs, WindowsShell, shell_hook_command};

/// The name its sessions go by, and the `--agent` its hooks run with.
pub(crate) const NAME: &str = "grok";

#[derive(Debug)]
pub struct Grok;

/// Events we register, with their timeout in seconds; none of them waits for an answer. Its
/// `Stop` runs on the turn's path (Grok waits for it), so every timeout stays short.
const EVENTS: &[(&str, u64)] = &[
    ("SessionStart", 5),
    ("SessionEnd", 5),
    ("UserPromptSubmit", 5),
    ("PreToolUse", 5),
    ("PostToolUse", 5),
    ("PostToolUseFailure", 5),
    ("Notification", 5),
    ("Stop", 5),
    ("StopFailure", 5),
    ("StopCancelled", 5),
    ("SubagentStart", 5),
    ("SubagentStop", 5),
];

/// Grok's tool names (its own toolset, the hashline one, and its Cursor preset's) under Claude
/// Code's, from its hooks guide's alias table.
const TOOLS: &[(&str, &str)] = &[
    ("run_terminal_command", "Bash"),
    ("Shell", "Bash"),
    ("read_file", "Read"),
    ("hashline_read", "Read"),
    ("list_dir", "LS"),
    ("List", "LS"),
    ("grep", "Grep"),
    ("search_replace", "Edit"),
    ("hashline_edit", "Edit"),
    ("StrReplace", "Edit"),
    ("EditNotebook", "NotebookEdit"),
    ("write", "Write"),
    ("write_file", "Write"),
    ("web_search", "WebSearch"),
    ("web_fetch", "WebFetch"),
    ("Fetch", "WebFetch"),
    ("spawn_subagent", "Task"),
];

/// Its tool arguments under Claude Code's names (the Cursor preset's `path` and `contents`).
const ARGS: &[(&str, &str)] = &[("path", "file_path"), ("contents", "content")];

impl Agent for Grok {
    fn kind(&self) -> AgentKind {
        AgentKind::Other
    }

    fn parse(&self, e: &Event) -> Option<AgentUpdate> {
        let mut e = e.clone();
        let p = &mut e.payload;
        let subagent = p.get("subagentType").and_then(Value::as_str).map(str::to_string);
        // A subagent runs in a session of its own, which would be a bird of its own: only its
        // start and stop are the parent's to show.
        if subagent.is_some() && !matches!(e.event.as_str(), "SubagentStart" | "SubagentStop") {
            return None;
        }
        if let Some(kind) = subagent.filter(|_| p.get("agent_type").is_none()) {
            p["agent_type"] = kind.into();
        }
        if let Some(tool) = p.get("tool_name").and_then(Value::as_str) {
            let claude = TOOLS.iter().find(|(g, _)| *g == tool).map(|(_, c)| c.to_string());
            // An MCP tool is `<server>__<tool>`, Claude Code's `mcp__<server>__<tool>`.
            let mcp = (tool.contains("__") && !tool.starts_with("mcp__")).then(|| format!("mcp__{tool}"));
            if let Some(name) = claude.or(mcp) {
                p["tool_name"] = name.into();
            }
        }
        if let Some(input) = p.get_mut("tool_input").and_then(Value::as_object_mut) {
            for (from, to) in ARGS {
                if let Some(v) = input.get(*from).cloned().filter(|_| !input.contains_key(*to)) {
                    input.insert((*to).into(), v);
                }
            }
        }
        // A prompt waiting in its terminal: the session and folder are read as for any event,
        // the event is the question. Its text is display text, so only its type is trusted.
        let waiting = (e.event == "Notification"
            && p.get("notification_type").and_then(Value::as_str) == Some("permission_prompt"))
        .then(|| p.get("message").and_then(Value::as_str).and_then(crate::filled))
        .flatten();
        match e.event.as_str() {
            _ if waiting.is_some() => e.event = "UserPromptSubmit".into(),
            // Interrupted, a permission declined, a hook's stop: the turn is over all the same.
            "StopCancelled" => e.event = "Stop".into(),
            _ => {}
        }
        let mut update = crate::other::as_claude(&e, NAME)?;
        if let Some(message) = waiting {
            update.event = AgentEvent::Question { message };
        }
        Some(update)
    }

    fn config_file(&self, dirs: &Dirs) -> PathBuf {
        dirs.agent("GROK_HOME", ".grok")
            .join("hooks")
            .join(format!("{}.json", vults_brand::SLUG))
    }

    fn hook_entries(&self, hook_exe: &Path) -> Vec<HookEntry> {
        EVENTS
            .iter()
            .map(|&(event, timeout)| HookEntry {
                event,
                // Grok's Windows hook shell is pwsh, Windows PowerShell or Git Bash: the plain
                // path every one of them reads, else PowerShell's `& '…'`.
                command: shell_hook_command(WindowsShell::PowerShell, hook_exe, NAME, event),
                timeout,
                // Grok reports a `statusMessage` as a field it does not support.
                status_message: None,
            })
            .collect()
    }
}

#[cfg(test)]
#[path = "grok_tests.rs"]
mod tests;
