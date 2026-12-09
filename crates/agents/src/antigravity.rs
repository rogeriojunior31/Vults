//! Antigravity (the `agy` CLI, the desktop app and the IDE share one hooks file):
//! `~/.gemini/config/hooks.json`, documented in agy's own `agy-customizations` skill.
//!
//! It has no `--agent` of its own on the wire: its sessions are another tool's, named
//! `antigravity` (violet, like any other tool). What differs from Claude Code's hook JSON:
//! - the payload does not name its event, so each entry passes it on the command line;
//! - camelCase fields: `conversationId`, `workspacePaths`, `toolCall: { name, args }` with
//!   PascalCase args (`CommandLine`, `AbsolutePath`);
//! - no session start or end: a session shows with its first event and leaves when quiet;
//! - the file's top-level keys name hooks; ours is one key, timeouts are in seconds;
//! - a hook that fails (exit status not 0) blocks the tool call, so every command ends in
//!   `|| exit 0`: a missing or broken hook binary must not stop the agent.
//!
//! agy has no permission request: it runs `PreToolUse` before its own permission check and takes
//! the hook's `decision`. With Settings → Agents → Antigravity → Approve commands from the island
//! (off by default), a `run_command` none of agy's own rules covers waits on a card (the app's
//! gate, with [`crate::AgyRules`]); only a click allows it, and no answer leaves agy's own prompt.

use std::path::{Path, PathBuf};

use serde_json::{Map, Value, json};
use vults_agent_config::{HookEntry, named};
use vults_core::{Activity, AgentEvent, AgentUpdate, RequestId, SessionKey, Step, SubagentInfo};
use vults_protocol::{AgentKind, Event};

use crate::{Agent, Dirs, MARKER, WindowsShell, detail, shell_hook_command, target};

const SHELL: WindowsShell = WindowsShell::Cmd;

/// The name its sessions go by, and the `--agent` its hooks run with.
pub(crate) const NAME: &str = "antigravity";
/// Our key in the hooks file.
const KEY: &str = vults_brand::SLUG;
/// Our key before the rename: install and remove take it out.
const LEGACY_KEY: &str = vults_brand::LEGACY_SLUG;

#[derive(Debug)]
pub struct Antigravity;

/// Events we register, with their timeout in seconds. `PostInvocation` says nothing new: the
/// next tool or the stop does. Hooks run in agy's loop, one after the other, so fewer is faster.
const EVENTS: &[(&str, u64)] = &[
    ("PreInvocation", 5),
    // Room for a card to wait for a click: the hook answers by 110 s, agy waits 120.
    ("PreToolUse", 120),
    ("PostToolUse", 5),
    ("Stop", 5),
];

/// Only tool events take a `matcher` group; the others are a flat list of handlers.
fn grouped(event: &str) -> bool {
    matches!(event, "PreToolUse" | "PostToolUse")
}

/// agy's PascalCase arguments under the names the island reads.
const ARGS: &[(&str, &str)] = &[
    ("CommandLine", "command"),
    ("AbsolutePath", "file_path"),
    ("TargetFile", "file_path"),
    ("Path", "file_path"),
    ("File", "file_path"),
    ("FilePath", "file_path"),
    ("DirectoryPath", "path"),
    ("SearchPath", "path"),
    ("Url", "url"),
    ("Query", "query"),
    ("Pattern", "pattern"),
    ("Description", "description"),
    ("Role", "description"),
];

impl Agent for Antigravity {
    fn kind(&self) -> AgentKind {
        AgentKind::Other
    }

    fn parse(&self, e: &Event) -> Option<AgentUpdate> {
        let p = &e.payload;
        let text = |k: &str| p.get(k).and_then(Value::as_str).unwrap_or_default();
        let id = text("conversationId");
        if id.is_empty() {
            return None;
        }
        // Inside a subagent agy names the conversation it serves: the child's events join that
        // session as its subagent, not a bird of their own.
        let root = crate::filled(text("rootConversationId")).filter(|root| root != id);
        let tool = p
            .pointer("/toolCall/name")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let input = input(p.pointer("/toolCall/args"));

        let event = match e.event.as_str() {
            // Before every model call: the bird thinks between tools too.
            "PreInvocation" if root.is_some() => AgentEvent::SubagentStarted(SubagentInfo::default()),
            "PreInvocation" => AgentEvent::PromptSubmitted,
            // agy waits on the user in its terminal: a question to see, never one the island answers.
            "PreToolUse" if is_question(tool) => AgentEvent::Question {
                message: first_question(&input).unwrap_or_default(),
            },
            "PreToolUse" => AgentEvent::ToolStarted(Step {
                activity: crate::shell_step(activity(tool), &input),
                detail: if tool == "update_steps" {
                    active_step_title(p)
                        .or_else(|| detail(&input))
                        .or_else(|| summary(p))
                } else {
                    detail(&input).or_else(|| summary(p))
                },
                tool: tool.to_string(),
            }),
            "PostToolUse" => AgentEvent::ToolFinished {
                failed: !text("error").is_empty(),
                target: Some(target(tool, &input)),
                diff: p
                    .pointer("/toolCall/args")
                    .and_then(|args| crate::diff::antigravity(tool, args)),
            },
            "Stop" if root.is_some() => {
                let error = crate::filled(text("error"));
                AgentEvent::SubagentStopped(SubagentInfo {
                    failed: error.is_some(),
                    message: error,
                    ..SubagentInfo::default()
                })
            }
            "Stop" => match crate::filled(text("error")) {
                Some(error) => AgentEvent::StopFailed { error: Some(error) },
                None => AgentEvent::Stopped { message: None },
            },
            _ => return None,
        };

        Some(AgentUpdate {
            terminal: e.terminal.clone(),
            agent_id: root.is_some().then(|| id.to_string()),
            call_id: None,
            session: SessionKey {
                machine: vults_core::MachineId::local(),
                agent: AgentKind::Other,
                session_id: format!("{NAME}/{}", root.as_deref().unwrap_or(id)),
            },
            // The hook runs in the hooks file's folder; the workspace is where agy works.
            cwd: p
                .pointer("/workspacePaths/0")
                .and_then(Value::as_str)
                .filter(|c| !c.is_empty())
                .map(str::to_string)
                .or_else(|| e.terminal.cwd.clone()),
            event,
            received: None,
        })
    }

    fn config_file(&self, dirs: &Dirs) -> PathBuf {
        // Antigravity's own folder, which Gemini CLI's GEMINI_CLI_HOME does not move.
        dirs.home().join(".gemini").join("config").join("hooks.json")
    }

    fn hook_entries(&self, hook_exe: &Path) -> Vec<HookEntry> {
        EVENTS
            .iter()
            .map(|&(event, timeout)| HookEntry {
                event,
                // `cmd /s /c` on Windows (seen with agy 1.5.8), which reads `||` too.
                command: format!("{} || exit 0", shell_hook_command(SHELL, hook_exe, NAME, event)),
                timeout,
                status_message: None,
            })
            .collect()
    }

    fn install(&self, config: &Value, hook_exe: &Path) -> Value {
        let config = named::remove_ours(config, LEGACY_KEY, MARKER);
        named::with_ours(&config, KEY, MARKER, self.ours(hook_exe))
    }

    fn install_blocked(&self, config: &Value) -> Option<String> {
        named::taken(config, KEY, MARKER).then(|| {
            format!("A hook named \"{KEY}\" that does not run ours is already in this file. Rename or remove it, then install.")
        })
    }

    fn uninstall(&self, config: &Value) -> Value {
        named::remove_ours(&named::remove_ours(config, LEGACY_KEY, MARKER), KEY, MARKER)
    }

    fn installed(&self, config: &Value) -> bool {
        named::has_ours(config, KEY, MARKER) || named::has_ours(config, LEGACY_KEY, MARKER)
    }

    fn up_to_date(&self, config: &Value, hook_exe: &Path) -> bool {
        named::ours_match(config, KEY, &self.ours(hook_exe)) && !named::has_ours(config, LEGACY_KEY, MARKER)
    }

    fn our_command<'a>(&self, config: &'a Value) -> Option<&'a str> {
        named::our_command(config, KEY, MARKER).or_else(|| named::our_command(config, LEGACY_KEY, MARKER))
    }
}

impl Antigravity {
    /// Our key's value: `{ "<Event>": [ … ] }`, one handler per event.
    fn ours(&self, hook_exe: &Path) -> Value {
        let mut events = Map::new();
        for entry in self.hook_entries(hook_exe) {
            let handler = json!({ "type": "command", "command": entry.command, "timeout": entry.timeout });
            let list = if grouped(entry.event) {
                json!([{ "matcher": "*", "hooks": [handler] }])
            } else {
                json!([handler])
            };
            events.insert(entry.event.into(), list);
        }
        Value::Object(events)
    }
}

/// The CLI's numeric status line lives in settings, separately from the shared hooks file.
/// One review covers both configs and the separately namespaced previous command.
pub fn metrics_files(
    dirs: &Dirs,
    hook: &Path,
    install: bool,
) -> Result<Vec<(PathBuf, Value, Value)>, vults_agent_config::Error> {
    use vults_agent_config::{read_json, status_line};
    let hooks = Antigravity.config_file(dirs);
    let settings = dirs.home().join(".gemini/antigravity-cli/settings.json");
    let previous = hook.with_file_name("statusline-antigravity-previous.json");
    let current_hooks = read_json(&hooks)?;
    if install && Antigravity.install_blocked(&current_hooks).is_some() {
        return Err(vults_agent_config::Error::Foreign { path: hooks });
    }
    let current = read_json(&settings)?;
    if current
        .get("statusLine")
        .is_some_and(|v| !v.is_null() && !v.is_object())
    {
        return Err(vults_agent_config::Error::NotAnObject { path: settings });
    }
    let saved_value = read_json(&previous)?;
    let saved = (!saved_value.as_object().is_some_and(|o| o.is_empty())).then_some(&saved_value);
    let (mut next, line) = if install {
        status_line::install(
            &current,
            saved,
            &shell_hook_command(SHELL, hook, NAME, "--statusline"),
            MARKER,
        )
    } else {
        status_line::uninstall(&current, saved, MARKER)
    };
    if install && line.is_none() {
        next["statusLine"]["stack_with_default"] = true.into();
    }
    // refreshInterval is Claude Code's timer: agy drops the unknown key whenever it saves its
    // settings, and our status then read outdated again on every start. One the user set stays.
    let theirs = current
        .get("statusLine")
        .and_then(|l| l.get("refreshInterval"))
        .is_some();
    if install
        && !theirs
        && let Some(l) = next.get_mut("statusLine").and_then(Value::as_object_mut)
    {
        l.shift_remove("refreshInterval");
    }
    Ok(vec![
        (
            hooks,
            current_hooks.clone(),
            if install {
                Antigravity.install(&current_hooks, hook)
            } else {
                Antigravity.uninstall(&current_hooks)
            },
        ),
        (settings, current, next),
        (previous, saved_value, line.unwrap_or_else(|| json!({}))),
    ])
}

/// The tool's arguments with agy's names copied to the ones the island reads.
/// agy's shell tool, under its plain name or a server-qualified one.
fn is_run_command(tool: &str) -> bool {
    tool == "run_command" || tool.ends_with(":run_command")
}

/// The command line of an agy `PreToolUse` about to run a shell command; None for any other event.
pub fn command(e: &Event) -> Option<String> {
    let tool = e.payload.pointer("/toolCall/name").and_then(Value::as_str)?;
    if e.event != "PreToolUse" || !is_run_command(tool) {
        return None;
    }
    let input = input(e.payload.pointer("/toolCall/args"));
    input["command"]
        .as_str()
        .map(str::trim)
        .filter(|c| !c.is_empty())
        .map(str::to_owned)
}

/// That `PreToolUse` as the island's permission card, for the app to show once its gate said so.
pub fn permission(e: &Event) -> Option<AgentUpdate> {
    command(e)?;
    let mut update = Antigravity.parse(e)?;
    let input = input(e.payload.pointer("/toolCall/args"));
    update.event = AgentEvent::PermissionRequested {
        request: RequestId(e.id.clone()),
        target: target("run_command", &input),
        ask: crate::ask("run_command", &input),
        tool: "run_command".into(),
    };
    Some(update)
}

/// agy's tool that asks the user, alone or behind an MCP server's prefix (`server:ask_question`).
fn is_question(tool: &str) -> bool {
    tool == "ask_question" || tool.ends_with(":ask_question")
}

/// The first question's text, in either spelling agy uses for its arguments.
fn first_question(input: &Value) -> Option<String> {
    let questions = input.get("questions").or_else(|| input.get("Questions"))?;
    let first = questions.get(0)?;
    let text = first
        .get("question")
        .or_else(|| first.get("Question"))
        .and_then(Value::as_str)
        .or_else(|| first.as_str())?;
    crate::filled(text)
}

fn input(args: Option<&Value>) -> Value {
    let Some(Value::Object(args)) = args else {
        return Value::Null;
    };
    let mut input = args.clone();
    for (from, to) in ARGS {
        if let Some(v) = args.get(*from).filter(|_| !input.contains_key(*to)) {
            input.insert((*to).into(), v.clone());
        }
    }
    Value::Object(input)
}

/// agy's own words for the step (`View rec.sh`), when no argument says what it acts on.
fn summary(p: &Value) -> Option<String> {
    let s = p.pointer("/toolCall/args/toolSummary")?.as_str()?;
    crate::filled(s).map(|s| crate::shorten(&s, 40))
}

/// First `in_progress` step title from `update_steps` (`toolCall/args/steps`).
fn active_step_title(p: &Value) -> Option<String> {
    let steps = p
        .pointer("/toolCall/args/steps")
        .or_else(|| p.pointer("/toolCall/args/Steps"))?
        .as_array()?;
    steps.iter().find_map(|step| {
        let status = step.get("status").or_else(|| step.get("Status"))?.as_str()?;
        if status != "in_progress" {
            return None;
        }
        let title = step.get("title").or_else(|| step.get("Title"))?.as_str()?;
        crate::filled(title).map(|s| crate::shorten(&s, 40))
    })
}

/// Tool names are agy's step types, lowercased (`CORTEX_STEP_TYPE_VIEW_FILE` is `view_file`);
/// the model's own names for a few of them are here too.
fn activity(tool: &str) -> Activity {
    match tool {
        "read_file" | "view_file" | "view_file_outline" | "view_code_item" | "view_content_chunk"
        | "list_dir" | "list_directory" | "read_resource" | "list_resources" | "read_notebook"
        | "read_terminal" | "command_status" => Activity::Read,
        "grep_search"
        | "find"
        | "find_by_name"
        | "code_search"
        | "codebase_search"
        | "search_in_file"
        | "find_all_references"
        | "internal_search"
        | "tool_search" => Activity::Search,
        "code_action"
        | "file_change"
        | "propose_code"
        | "edit_file"
        | "write_file"
        | "write_to_file"
        | "replace_file_content"
        | "multi_replace_file_content"
        | "write_blob"
        | "edit_notebook"
        | "move"
        | "delete_directory" => Activity::Edit,
        "run_command" | "shell_exec" | "send_command_input" | "execute_notebook" | "compile"
        | "restart_dev_server" | "git_commit" => Activity::Run,
        "search_web" | "read_url_content" | "read_browser_page" | "open_browser_url" | "mcp_tool" => {
            Activity::Web
        }
        "plan_input" | "task_boundary" | "update_steps" => Activity::Plan,
        "invoke_subagent" | "browser_subagent" | "swarm" | "manage_subagents" | "send_message"
        | "read_board" | "post_message" | "swarm_wait" => Activity::Subagent,
        t if t.starts_with("browser_") => Activity::Web,
        _ => Activity::Work,
    }
}

#[cfg(test)]
#[path = "antigravity_tests.rs"]
mod tests;
