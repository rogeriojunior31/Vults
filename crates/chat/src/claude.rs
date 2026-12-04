//! `claude -p` with stream-json both ways: the message goes in on stdin, text arrives as
//! `content_block_delta` events, and each permission arrives as a `control_request`
//! (`can_use_tool`, from `--permission-prompt-tool stdio`) answered on stdin. Stop is a
//! `control_request` too (`interrupt`): Claude Code answers it, ends the turn with an
//! `error_during_execution` result, and keeps the session (tested on 2.1.295).

use std::time::Duration;

use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;

use vults_agents::driver::{Answer, Ask, EndReason, Event, Sandbox, Settings, Sink, Spec, SteerOutcome};
use crate::drivers::{Stop, TakeSteers};
use crate::launch::{Launcher, Os, Pipes};
use crate::{Turn, Usage, file_dirs, full, prompt, target};

/// After an interrupt, how long Claude Code may take to end the turn before its process is ended.
const INTERRUPT_GRACE: Duration = Duration::from_secs(4);
/// How long the process may take to exit once its stdin is closed.
const EXIT_GRACE: Duration = Duration::from_secs(2);
/// Once the last background task ended after the turn's result, how long Claude Code may take to
/// start the turn it begins on its own (to report it) before the process is closed.
const WAKE_GRACE: Duration = Duration::from_secs(30);
/// After the turn's result, how long words sent mid-turn may wait to be read back (their own turn
/// starting) when no background task holds the process: past it the turn ends, and the app gives
/// the words that were never read back to the user.
const STEER_GRACE: Duration = Duration::from_secs(30);

/// What one stdout line means.
#[derive(Debug, PartialEq)]
pub(crate) enum Line {
    Session(String),
    Text(String),
    Reasoning(String),
    Permission {
        id: String,
        tool: String,
        input: Value,
        detail: String,
    },
    /// Tools that began (`tool_use` in an assistant message) or ended (`tool_result`).
    Tools(Vec<Event>),
    /// Work that may outlive the turn began: a subagent (`local_agent`) or a background command.
    TaskStarted {
        id: String,
        agent: bool,
        /// Run in the background: the tool call that launched it returned at once, so the task
        /// shows as its own row. A foreground one is already its tool call's row.
        background: bool,
        label: String,
        /// The tool call that launched it: its steps (`parent_tool_use_id`) gather under it.
        call: Option<String>,
    },
    /// Its progress, in the task's words.
    TaskProgress {
        id: String,
        text: String,
    },
    /// It ended (`task_notification`).
    TaskEnded {
        id: String,
        ok: bool,
    },
    /// A message of the user's read back (`--replay-user-messages`), by the id it was sent with.
    Replayed(String),
    Done(Option<Reported>),
    /// The turn ended early (`error_during_execution`): what an interrupt brings.
    /// Its usage, and the reason it gave (`errors`), if any.
    Stopped(Option<Reported>, Option<String>),
    Failed(String),
    Other,
}

/// The command on this computer, its instructions on the command line.
#[cfg(test)]
pub(crate) fn command(spec: &Spec, turn: &Turn, session: Option<&str>) -> Command {
    command_on(&crate::launch::Local, spec, turn, session, None)
}

/// `prompt`: the file holding the instructions, where they can't be an argument (see
/// [`crate::PromptFile`]); none puts them on the command line.
#[cfg(all(test, windows))]
fn command_with(
    spec: &Spec,
    turn: &Turn,
    session: Option<&str>,
    prompt: Option<&std::path::Path>,
) -> Command {
    command_on(&crate::launch::Local, spec, turn, session, prompt)
}

/// `claude` as `launcher`'s machine runs it. Every path in `spec` and `turn` is one of that
/// machine's.
pub(crate) fn command_on(
    launcher: &dyn Launcher,
    spec: &Spec,
    turn: &Turn,
    session: Option<&str>,
    prompt: Option<&std::path::Path>,
) -> Command {
    let mut cmd = launcher.command("claude");
    cmd.args([
        "-p",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
    ])
    .arg("--include-partial-messages")
    // Each message the user sent comes back once Claude Code read it: words sent mid-turn (X7)
    // are known to have reached it, or still to come.
    .arg("--replay-user-messages")
    .args(["--permission-prompt-tool", "stdio"]);
    // Flag settings beat the user's: one `--settings` with all of ours.
    let mut flags = serde_json::Map::new();
    match spec.settings {
        // No settings at all: no hooks and no permission rules that would skip asking. Not even
        // the project's: in a trusted folder its `.claude/settings.json` allow rules run commands
        // with no card (rule 2). Only our MCP servers, if any.
        Settings::Isolated => cmd.args(["--setting-sources", ""]).arg("--strict-mcp-config"),
        // A project's `.mcp.json` servers start a command each: not in a folder the user never
        // trusted, even if their settings approve every project's.
        Settings::User => {
            flags.insert("enableAllProjectMcpServers".into(), false.into());
            flags.insert("enabledMcpjsonServers".into(), serde_json::json!([]));
            cmd.args(["--setting-sources", "user"])
        }
        Settings::Project => cmd.args(["--setting-sources", "user,project,local"]),
    };
    if spec.sandbox == Sandbox::Native {
        // Every command in bubblewrap, and still a card before each: Claude Code would otherwise
        // run a sandboxed command unasked (rule 2). No way out of the sandbox, and no run at all
        // when it can't start, rather than a silent unsandboxed one.
        flags.insert(
            "sandbox".into(),
            serde_json::json!({
                "enabled": true,
                "autoAllowBashIfSandboxed": false,
                "allowUnsandboxedCommands": false,
                "failIfUnavailable": true,
            }),
        );
    }
    if !flags.is_empty() {
        cmd.arg("--settings")
            .arg(serde_json::Value::Object(flags).to_string());
    }
    if spec.full_access {
        // The user chose to be asked nothing: Claude Code's own mode, so no request is made. The
        // prompt tool stays: a question (AskUserQuestion) still reaches the user.
        cmd.args(["--permission-mode", "bypassPermissions"]);
    } else if spec.settings != Settings::Isolated {
        // The user's rules and MCPs, as in their terminal; but a `defaultMode` that skips the
        // cards (`acceptEdits`, `bypassPermissions`) never applies unless they chose full access.
        cmd.args(["--permission-mode", "default"]);
    }
    if let Some(mcp) = &spec.mcp_config {
        cmd.arg("--mcp-config").arg(mcp);
    }
    match prompt {
        Some(file) => {
            cmd.arg("--append-system-prompt-file").arg(file);
        }
        None => {
            cmd.args(["--append-system-prompt", &crate::instructions(spec)]);
        }
    }
    if let Some(model) = &spec.model {
        cmd.args(["--model", model]);
    }
    if let Some(effort) = spec.effort {
        cmd.args(["--effort", effort.name()]);
    }
    for d in spec.add_dirs.iter().cloned().chain(file_dirs(turn)) {
        cmd.arg("--add-dir").arg(d);
    }
    if let Some(id) = session {
        cmd.args(["--resume", id]);
    }
    cmd.envs(spec.env.iter().map(|(k, v)| (k, v)));
    if spec.role == vults_agents::driver::Role::Chat {
        // A hand-off (X11) answers its MCP call only after the card and the specialist's whole
        // run, with no progress on the way. Claude Code ends a stdio call silent for 30 minutes;
        // its wall clock (`MCP_TOOL_TIMEOUT`, about 28 hours) never comes near. A minute past
        // the host's own bound, so its own error reaches Zeca first.
        cmd.env(MCP_IDLE_ENV, mcp_idle_ms().to_string());
    }
    cmd.current_dir(&spec.dir);
    cmd
}

/// Claude Code's idle limit on an MCP tool call, in milliseconds (v2.1.187 and later).
const MCP_IDLE_ENV: &str = "CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT";

/// How long Zeca's CLI waits on a silent MCP call: the card, the run, and a minute.
fn mcp_idle_ms() -> u128 {
    (crate::DECISION_TIMEOUT + crate::HANDOFF + Duration::from_secs(60)).as_millis()
}

/// The part of a tool's input a card shows: its command, path, URL or pattern.
fn detail_of(input: &Value) -> Option<&str> {
    ["command", "file_path", "path", "url", "pattern"]
        .iter()
        .find_map(|k| input.get(*k).and_then(Value::as_str))
}

/// The prefix Claude Code gives Zeca's own MCP tools (M7).
const ZECA_TOOLS: &str = "mcp__vults-zeca__";

/// What a card shows for `tool`: for Zeca's own tools, what the call would do in words (a memory
/// proposal says add, replace or remove, and where); for any other, [`detail_of`].
fn detail(tool: &str, input: &Value) -> Option<String> {
    // Claude Code's own card for a hand-off (X11b) names who gets which task, as the host's does.
    if tool == "mcp__vults-specialist__specialist_ask" {
        let s = |k: &str| input[k].as_str().unwrap_or_default();
        return Some(format!("{}: {}", s("profile"), s("task")));
    }
    let Some(zeca) = tool.strip_prefix(ZECA_TOOLS) else {
        return detail_of(input).map(str::to_string);
    };
    let s = |k: &str| input[k].as_str().unwrap_or_default();
    match zeca {
        "memory_propose" => Some(match s("op") {
            "replace" => format!("replace ({}): {} -> {}", s("place"), s("old"), s("fact")),
            "remove" => format!("remove ({}): {}", s("place"), s("old")),
            op => format!("{op} ({}): {}", s("place"), s("fact")),
        }),
        "recall" => Some(s("query").to_string()),
        "journal_day" => Some(s("day").to_string()),
        _ => None,
    }
}

/// A subagent's step, its id under the call that launched it (`sub:<call>:<id>`): the chat shows it
/// inside that call's row.
fn nested(parent: &str, event: Event) -> Event {
    let under = |id: String| format!("sub:{parent}:{id}");
    match event {
        Event::ToolStart {
            id,
            tool,
            target,
            detail,
        } => Event::ToolStart {
            id: under(id),
            tool,
            target,
            detail,
        },
        Event::ToolEnd { id, ok } => Event::ToolEnd { id: under(id), ok },
        Event::ToolOutput { id, output } => Event::ToolOutput {
            id: under(id),
            output,
        },
        Event::ToolDiff { id, diff } => Event::ToolDiff { id: under(id), diff },
        other => other,
    }
}

pub(crate) fn parse(raw: &str) -> Line {
    let Ok(v) = serde_json::from_str::<Value>(raw) else {
        return Line::Other;
    };
    match v.get("type").and_then(Value::as_str) {
        Some("system") if v["subtype"] == "init" => v["session_id"]
            .as_str()
            .map_or(Line::Other, |s| Line::Session(s.to_string())),
        Some("system") if v["subtype"] == "task_started" => match v["task_id"].as_str() {
            Some(id) => Line::TaskStarted {
                id: id.to_string(),
                agent: v["task_type"] == "local_agent",
                background: v["is_backgrounded"] == true,
                label: v["description"].as_str().unwrap_or_default().to_string(),
                call: v["tool_use_id"].as_str().map(str::to_string),
            },
            None => Line::Other,
        },
        Some("system") if v["subtype"] == "task_progress" => match v["task_id"].as_str() {
            Some(id) => Line::TaskProgress {
                id: id.to_string(),
                text: ["description", "summary", "last_tool_name"]
                    .iter()
                    .find_map(|k| v[*k].as_str().filter(|t| !t.trim().is_empty()))
                    .unwrap_or_default()
                    .to_string(),
            },
            None => Line::Other,
        },
        Some("system") if v["subtype"] == "task_notification" => match v["task_id"].as_str() {
            Some(id) => Line::TaskEnded {
                id: id.to_string(),
                ok: v["status"] == "completed",
            },
            None => Line::Other,
        },
        // A subagent's own words are its work, not Zeca's reply: its steps still show.
        Some("stream_event") if v["parent_tool_use_id"].is_string() => Line::Other,
        Some("user") if v["isReplay"] == true => v["uuid"]
            .as_str()
            .map_or(Line::Other, |u| Line::Replayed(u.to_string())),
        Some("stream_event") => {
            let delta = &v["event"]["delta"];
            if v["event"]["type"] == "content_block_delta" && delta["type"] == "thinking_delta" {
                delta["thinking"]
                    .as_str()
                    .map_or(Line::Other, |t| Line::Reasoning(t.to_string()))
            } else if v["event"]["type"] == "content_block_delta" && delta["type"] == "text_delta" {
                delta["text"]
                    .as_str()
                    .map_or(Line::Other, |t| Line::Text(t.to_string()))
            } else {
                Line::Other
            }
        }
        Some("control_request") if v["request"]["subtype"] == "can_use_tool" => {
            let r = &v["request"];
            let input = r["input"].clone();
            let tool = r["tool_name"].as_str().unwrap_or("tool");
            let detail = detail(tool, &input)
                .or_else(|| r["description"].as_str().map(str::to_string))
                .unwrap_or_default();
            Line::Permission {
                id: v["request_id"].as_str().unwrap_or_default().to_string(),
                tool: tool.to_string(),
                input,
                detail,
            }
        }
        // Whole messages: the tools the assistant called, and their results coming back.
        Some("assistant") | Some("user") => {
            let blocks = v["message"]["content"]
                .as_array()
                .map(Vec::as_slice)
                .unwrap_or_default();
            let events: Vec<Event> = blocks
                .iter()
                .flat_map(|b| {
                    // A tool's result: its text first (for the user to read), then its end.
                    let output = (b["type"] == "tool_result")
                        .then(|| result_text(&b["content"]))
                        .flatten()
                        .map(|output| Event::ToolOutput {
                            id: b["tool_use_id"].as_str().unwrap_or_default().to_string(),
                            output,
                        });
                    output.into_iter().chain(event_of(b))
                })
                .collect();
            fn event_of(b: &Value) -> Vec<Event> {
                match b["type"].as_str() {
                    Some("tool_use") => {
                        let tool = b["name"].as_str().unwrap_or("tool");
                        let detail = detail(tool, &b["input"]).unwrap_or_default();
                        let id = b["id"].as_str().unwrap_or_default().to_string();
                        // An edit's change, right after it starts: what it does to the file.
                        let diff =
                            change(tool, &b["input"]).map(|diff| Event::ToolDiff { id: id.clone(), diff });
                        // Its todo list is the plan, shown as one.
                        let plan = (tool == "TodoWrite")
                            .then(|| b["input"]["todos"].as_array())
                            .flatten()
                            .map(|todos| {
                                Event::Plan(
                                    todos
                                        .iter()
                                        .filter_map(|t| {
                                            Some((
                                                t["content"].as_str()?.to_string(),
                                                t["status"].as_str().unwrap_or("pending").to_string(),
                                            ))
                                        })
                                        .collect(),
                                )
                            });
                        std::iter::once(Event::ToolStart {
                            id,
                            tool: tool.to_string(),
                            target: target(tool, &detail),
                            detail,
                        })
                        .chain(diff)
                        .chain(plan)
                        .collect()
                    }
                    Some("tool_result") => vec![Event::ToolEnd {
                        id: b["tool_use_id"].as_str().unwrap_or_default().to_string(),
                        ok: b["is_error"] != true,
                    }],
                    _ => vec![],
                }
            }
            // A subagent's steps: under the call that launched it, and its todo list is its own.
            let events: Vec<Event> = match v["parent_tool_use_id"].as_str() {
                Some(parent) => events
                    .into_iter()
                    .filter(|e| !matches!(e, Event::Plan(_)))
                    .map(|e| nested(parent, e))
                    .collect(),
                None => events,
            };
            if events.is_empty() {
                Line::Other
            } else {
                Line::Tools(events)
            }
        }
        // How Claude Code ends an interrupted turn (2.1.295); its usage still counts.
        Some("result") if v["subtype"] == "error_during_execution" => {
            let reason = v["errors"][0]
                .as_str()
                .or_else(|| v["result"].as_str())
                .map(|r| r.trim().chars().take(300).collect::<String>())
                .filter(|r| !r.is_empty());
            Line::Stopped(usage_of(&v), reason)
        }
        Some("result") if v["is_error"] == true => {
            Line::Failed(v["result"].as_str().unwrap_or("the turn failed").to_string())
        }
        Some("result") => Line::Done(usage_of(&v)),
        _ => Line::Other,
    }
}

/// What a `result` line reports. Its cost and `modelUsage` are running totals from the session's
/// start, a resumed session's earlier processes included; its `usage` is this turn's main loop
/// alone (no helper model, no subagent).
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Reported {
    pub total: Usage,
    pub turn: Usage,
}

/// The turn's own share of what Claude Code reported, given the totals seen after the driver's
/// previous turn. On the first turn of a session the driver resumed, nothing was seen: only the
/// main loop's tokens are known, and the cost is left to a ledger that kept the session's total.
/// Totals below the last ones are a process that counted from zero (it did not restore the
/// session's): they are the turn's whole.
pub(crate) fn share(r: &Reported, seen: Option<&Usage>, fresh: bool) -> Usage {
    let restarted = |s: &Usage| r.total.cost_usd.unwrap_or(0.0) < s.cost_usd.unwrap_or(0.0);
    let mut u = match seen {
        Some(s) if restarted(s) => r.total.clone(),
        Some(s) => {
            let mut u = r.total.minus(s);
            u.cost_usd = r.total.cost_usd.map(|c| (c - s.cost_usd.unwrap_or(0.0)).max(0.0));
            u
        }
        None if fresh => r.total.clone(),
        None => Usage {
            cost_usd: None,
            ..r.turn.clone()
        },
    };
    u.session_cost_usd = r.total.cost_usd;
    u
}

/// How full the context is: each request's start says what it read (the main thread's, not a
/// subagent's), the turn's result the model's window.
fn context(raw: &str) -> Option<Event> {
    if !raw.contains("message_start") && !raw.contains("contextWindow") {
        return None;
    }
    let v: Value = serde_json::from_str(raw).ok()?;
    match v["type"].as_str()? {
        "stream_event" if v["event"]["type"] == "message_start" && v["parent_tool_use_id"].is_null() => {
            let u = &v["event"]["message"]["usage"];
            let n = |k: &str| u[k].as_u64().unwrap_or(0);
            let used = n("input_tokens") + n("cache_read_input_tokens") + n("cache_creation_input_tokens");
            (used > 0).then_some(Event::Context {
                used: Some(used),
                window: None,
            })
        }
        "result" => v["modelUsage"]
            .as_object()?
            .values()
            .filter_map(|m| m["contextWindow"].as_u64())
            .max()
            .map(|window| Event::Context {
                used: None,
                window: Some(window),
            }),
        _ => None,
    }
}

/// A `result` line's usage, if it reports any.
fn usage_of(v: &Value) -> Option<Reported> {
    let turn = Usage::anthropic(&v["usage"]);
    let mut usage = turn.clone();
    usage.cost_usd = v["total_cost_usd"].as_f64();
    // `modelUsage` covers every model the turn used (a helper or a subagent too), as the
    // cost does: its sums are the turn's tokens, and the costliest model names it.
    if let Some(models) = v["modelUsage"].as_object().filter(|m| !m.is_empty()) {
        let n = |m: &Value, k: &str| m[k].as_u64().unwrap_or(0);
        let sum = |k: &str| models.values().map(|m| n(m, k)).sum::<u64>();
        let (read, write) = (sum("cacheReadInputTokens"), sum("cacheCreationInputTokens"));
        usage.input = sum("inputTokens") + read + write;
        usage.output = sum("outputTokens");
        usage.cache_read = read;
        usage.cache_write = write;
        let cost = |m: &Value| m["costUSD"].as_f64().unwrap_or(0.0);
        usage.model = models
            .iter()
            .max_by(|a, b| cost(a.1).total_cmp(&cost(b.1)))
            .map(|(k, _)| k.clone());
    }
    (!usage.is_empty()).then(|| Reported {
        turn: Usage {
            model: usage.model.clone(),
            ..turn
        },
        total: usage,
    })
}

/// The change Claude Code's editing tools make: Edit's and MultiEdit's replacements, Write's
/// whole content.
fn change(tool: &str, input: &Value) -> Option<String> {
    let path = input["file_path"].as_str().unwrap_or_default();
    let s = |v: &Value, k: &str| v[k].as_str().unwrap_or_default().to_string();
    match tool {
        "Edit" => crate::edit_diff(path, &s(input, "old_string"), &s(input, "new_string")),
        "Write" => crate::edit_diff(path, "", &s(input, "content")),
        "MultiEdit" => {
            let parts: Vec<String> = input["edits"]
                .as_array()?
                .iter()
                .filter_map(|e| crate::edit_diff(path, &s(e, "old_string"), &s(e, "new_string")))
                .collect();
            crate::diff_bounded(&parts.join("\n"))
        }
        _ => None,
    }
}

/// A tool result's text (a string, or the text blocks of a list), its last [`OUTPUT_TAIL`]
/// characters, secrets redacted; none when empty.
fn result_text(content: &Value) -> Option<String> {
    let text = match content {
        Value::String(s) => s.clone(),
        Value::Array(parts) => parts
            .iter()
            .filter_map(|p| p["text"].as_str())
            .collect::<Vec<_>>()
            .join("\n"),
        _ => return None,
    };
    crate::output_tail(&text)
}

/// The answer to a `can_use_tool` request.
/// A no may carry the user's words (why not, or what they chose for a question): Claude reads them.
pub(crate) fn decision(id: &str, allow: bool, input: &Value, words: Option<&str>) -> Value {
    let response = if allow {
        json!({ "behavior": "allow", "updatedInput": input })
    } else {
        json!({ "behavior": "deny", "message": words.unwrap_or("The user said no in Vults.") })
    };
    json!({ "type": "control_response", "response": { "subtype": "success", "request_id": id, "response": response } })
}

/// An interrupt, as Claude Code's control channel takes it.
fn interrupt_request() -> Value {
    json!({ "type": "control_request", "request_id": "vults-interrupt", "request": { "subtype": "interrupt" } })
}

/// One turn. The session id is written to `session` the moment Claude Code says it: a turn
/// dropped midway (after an interrupt that did not end it) still leaves the next one resuming.
/// `seen` is the session's totals after the driver's previous turn, so each turn reports its own
/// share.
pub(crate) async fn turn(
    launcher: &dyn Launcher,
    spec: &Spec,
    session: &mut Option<String>,
    seen: &mut Option<Usage>,
    turn: &Turn,
    sink: &dyn Sink,
    stop: &Stop,
) -> Result<(), String> {
    let result = match run(launcher, spec, session, seen, turn, sink, stop).await {
        Ok(_) if session.is_none() => Err("Claude returned no answer. Is it logged in?".to_string()),
        other => other,
    };
    let end = match &result {
        Ok(end) => end.clone(),
        Err(e) => EndReason::Failed(e.clone()),
    };
    sink.event(Event::TurnEnd(end)).await;
    result.map(|_| ())
}

async fn run(
    launcher: &dyn Launcher,
    spec: &Spec,
    id: &mut Option<String>,
    seen: &mut Option<Usage>,
    turn: &Turn,
    sink: &dyn Sink,
    stop: &Stop,
) -> Result<EndReason, String> {
    // A new session counts from zero: its first totals are its first turn's.
    let fresh = id.is_none();
    // Where the CLI is a Windows program the instructions go in a file; anywhere else, a CLI in
    // a WSL distro included, on its command line. By the machine it runs on, not this build's.
    let instructions = prompt_file(launcher, spec)?;
    let mut cmd = command_on(
        launcher,
        spec,
        turn,
        id.as_deref(),
        instructions.as_ref().map(|file| file.path()),
    );
    // Its standard error is read to the end (a full pipe would stall the CLI), its last line kept.
    let mut child = launcher
        .start(&mut cmd, Pipes::IN_ERR)
        .await
        .map_err(|e| match e.kind() {
            std::io::ErrorKind::NotFound => "The Claude CLI isn't installed.".to_string(),
            _ => format!("Can't start Claude: {e}"),
        })?;
    let last_error = child.stderr.take().map(|stderr| {
        tokio::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            let mut last = String::new();
            while let Ok(Some(line)) = lines.next_line().await {
                if !line.trim().is_empty() {
                    last = line.trim().chars().take(300).collect();
                }
            }
            last
        })
    });
    let mut stdin = child.stdin.take().ok_or("no stdin")?;
    let message = json!({ "type": "user", "message": { "role": "user", "content": prompt(turn, None) } });
    write(&mut stdin, &message).await?;

    let mut lines = crate::lines::Lines::new(BufReader::new(child.stdout.take().ok_or("no stdout")?));
    // Once Stop was pressed and the interrupt sent: Claude Code has this long to end the turn.
    let mut deadline: Option<tokio::time::Instant> = None;
    // Work the turn started that runs on its own (background subagents and commands), by task id:
    // it lives in this process, so the process stays until it ends.
    // Each with its own row's id, for background ones (`task:<the call that launched it>`).
    let mut tasks = std::collections::HashMap::<String, Option<String>>::new();
    // The turn's result came while tasks still ran: their end brings a turn Claude Code starts on
    // its own, read as more of this reply.
    let mut waiting = false;
    // After the last task ended, how long that turn may take to start.
    let mut wake: Option<tokio::time::Instant> = None;
    // That turn's first words open a paragraph of their own.
    let mut woke = false;
    // Words sent mid-turn (X7) not read back yet: a result before they are is not the end, their
    // own turn comes after it.
    let mut unread = std::collections::HashMap::<String, String>::new();
    // When those words stop being waited for (see [`STEER_GRACE`]).
    let mut unread_wait: Option<tokio::time::Instant> = None;
    // A task with a row of its own runs in the background; a foreground one ended with its call,
    // so a notification it never sends holds nothing up.
    let background =
        |tasks: &std::collections::HashMap<String, Option<String>>| tasks.values().any(Option::is_some);
    let mut sent = 0u32;
    let mut cut = false;
    let _steers = TakeSteers::new(stop);
    let end = loop {
        let next = tokio::select! {
            biased;
            () = stop.wait(), if deadline.is_none() => {
                // A process already gone can't take it: the turn ends all the same.
                stop.refuse_pending_steers();
                let _ = write(&mut stdin, &interrupt_request()).await;
                deadline = Some(tokio::time::Instant::now() + INTERRUPT_GRACE);
                continue;
            }
            () = sleep_until(deadline) => break EndReason::Interrupted,
            () = sleep_until(wake), if deadline.is_none() => break EndReason::Done,
            () = sleep_until(unread_wait), if deadline.is_none() => break EndReason::Done,
            req = stop.next_steer(), if deadline.is_none() => {
                sent += 1;
                let id = format!("00000000-0000-4000-8000-{sent:012}");
                let message = json!({ "type": "user", "uuid": id, "priority": "next",
                    "message": { "role": "user", "content": req.text } });
                let ok = write(&mut stdin, &message).await.is_ok();
                let _ = req.reply.send(if ok { SteerOutcome::Steered } else { SteerOutcome::Indeterminate });
                if ok {
                    unread.insert(id, req.text);
                    wake = None;
                    if waiting && !background(&tasks) { unread_wait = Some(tokio::time::Instant::now() + STEER_GRACE); }
                }
                continue;
            }
            line = lines.next_line() => line,
        };
        let Ok(Some(raw)) = next else {
            // Output ended with no result and no Stop: the CLI died mid-turn (a crash, a kill, its
            // distro gone). After a result it only ends work that was already reported.
            cut = deadline.is_none() && !waiting;
            break if deadline.is_some() {
                EndReason::Interrupted
            } else {
                EndReason::Done
            };
        };
        if let Some(context) = context(&raw) {
            sink.event(context).await;
        }
        let line = parse(&raw);
        // Anything after the last task ended is the turn Claude Code began to report it.
        if wake.is_some() && !matches!(line, Line::Other) {
            wake = None;
        }
        // A turn runs again (the words' own, most likely): its result decides whether to wait more.
        if matches!(
            line,
            Line::Replayed(_) | Line::Text(_) | Line::Reasoning(_) | Line::Tools(_) | Line::Permission { .. }
        ) {
            unread_wait = None;
        }
        match line {
            Line::Session(s) => {
                *id = Some(s.clone());
                sink.event(Event::Session(s)).await;
            }
            Line::Text(t) => {
                if waiting && !woke {
                    woke = true;
                    sink.event(Event::Text("\n\n".into())).await;
                }
                sink.event(Event::Text(t)).await;
            }
            Line::Reasoning(t) => sink.event(Event::Reasoning(t)).await,
            Line::TaskStarted {
                id,
                agent,
                background,
                label,
                call,
            } => {
                let row = background.then(|| format!("task:{}", call.as_deref().unwrap_or(&id)));
                tasks.insert(id.clone(), row.clone());
                if let Some(row) = row {
                    let tool = if agent { "Agent" } else { "Background" };
                    sink.event(Event::ToolStart {
                        id: row,
                        tool: tool.to_string(),
                        target: target(tool, &label),
                        detail: label,
                    })
                    .await;
                }
            }
            Line::TaskProgress { id, text } => {
                if let Some(Some(row)) = tasks.get(&id)
                    && !text.is_empty()
                {
                    sink.event(Event::ToolOutput {
                        id: row.clone(),
                        output: text,
                    })
                    .await;
                }
            }
            // Read now: what Claude says from here answers it, so the reply so far ends here.
            Line::Replayed(id) => {
                if let Some(text) = unread.remove(&id) {
                    woke = true;
                    sink.event(Event::Steered(text)).await;
                }
            }
            Line::TaskEnded { id, ok } => {
                if let Some(Some(row)) = tasks.remove(&id) {
                    sink.event(Event::ToolEnd { id: row, ok }).await;
                }
                if waiting && !background(&tasks) && deadline.is_none() {
                    wake = Some(tokio::time::Instant::now() + WAKE_GRACE);
                }
            }
            Line::Tools(events) => {
                for e in events {
                    sink.event(e).await;
                }
            }
            Line::Permission {
                id: req,
                tool,
                input,
                detail,
            } => {
                // After Stop no card is shown: a request already on its way is a no.
                let answer = if deadline.is_some() {
                    None
                } else {
                    let ask = Ask {
                        id: req.clone(),
                        target: target(&tool, &detail),
                        full: full(&detail),
                        tool,
                        input: input.clone(),
                    };
                    // Stop while a card waits: that card is a no, and the turn is interrupted.
                    tokio::select! {
                        biased;
                        () = stop.wait() => None,
                        answer = sink.ask(ask) => Some(answer),
                    }
                };
                let allow = answer.as_ref().is_some_and(Answer::allows);
                let words = answer.as_ref().and_then(Answer::words);
                let written = write(&mut stdin, &decision(&req, allow, &input, words)).await;
                if answer.is_none() {
                    if deadline.is_none() {
                        let _ = write(&mut stdin, &interrupt_request()).await;
                        deadline = Some(tokio::time::Instant::now() + INTERRUPT_GRACE);
                    }
                } else {
                    written?;
                }
            }
            Line::Stopped(reported, _) if deadline.is_some() => {
                if let Some(r) = reported {
                    let usage = share(&r, seen.as_ref(), fresh);
                    *seen = Some(r.total);
                    sink.event(Event::Usage(usage)).await;
                }
                break EndReason::Interrupted;
            }
            // Not after a Stop: Claude Code ended the turn itself, and says why when it can.
            Line::Stopped(_, reason) => {
                return Err(match reason {
                    Some(reason) => format!("Claude: {reason}"),
                    None => "Claude: the turn stopped".into(),
                });
            }
            Line::Failed(_) if deadline.is_some() => break EndReason::Interrupted,
            Line::Failed(m) => return Err(format!("Claude: {m}")),
            Line::Done(reported) => {
                if let Some(r) = reported {
                    let usage = share(&r, seen.as_ref(), fresh);
                    *seen = Some(r.total);
                    sink.event(Event::Usage(usage)).await;
                }
                // Its subagents still run in this process: closing it would end them. Words sent
                // mid-turn and not read yet get a turn of their own after this one.
                let held = background(&tasks);
                if (held || !unread.is_empty()) && deadline.is_none() {
                    waiting = true;
                    woke = false;
                    // Only words to wait for: Claude reads them at once or never will.
                    unread_wait = (!held).then(|| tokio::time::Instant::now() + STEER_GRACE);
                    continue;
                }
                break if deadline.is_some() {
                    EndReason::Interrupted
                } else {
                    EndReason::Done
                };
            }
            Line::Other => {}
        }
    };
    drop(_steers);
    // Closing stdin ends the process; one that won't is ended.
    drop(stdin);
    let exit = tokio::time::timeout(EXIT_GRACE, child.wait()).await;
    // A process whose end could not be read: its distro stopped under it, say so.
    let lost = match &exit {
        Ok(Err(e)) => Some(e.to_string()),
        _ => None,
    };
    if exit.is_err() {
        let _ = child.kill().await;
    }
    if cut {
        if let Some(lost) = lost {
            return Err(lost);
        }
        let said = match last_error {
            Some(task) => match tokio::time::timeout(EXIT_GRACE, task).await {
                Ok(Ok(said)) => said,
                _ => String::new(),
            },
            None => String::new(),
        };
        return Err(if said.is_empty() {
            "Claude stopped before finishing its reply.".to_string()
        } else {
            format!("Claude stopped: {said}")
        });
    }
    // No session means Claude Code never started the turn: what it said is the reason (a missing
    // Git Bash on Windows, a command line too long, a bad flag), not a login hint.
    if id.is_none()
        && let Some(task) = last_error
        && let Ok(Ok(said)) = tokio::time::timeout(EXIT_GRACE, task).await
        && !said.is_empty()
    {
        return Err(format!("Claude stopped: {said}"));
    }
    Ok(end)
}

/// Pending forever when there is no deadline.
async fn sleep_until(deadline: Option<tokio::time::Instant>) {
    match deadline {
        Some(at) => tokio::time::sleep_until(at).await,
        None => std::future::pending().await,
    }
}

/// The instructions in a file of their own, where the CLI is a Windows program on this computer
/// (see [`crate::PromptFile`]).
fn prompt_file(launcher: &dyn Launcher, spec: &Spec) -> Result<Option<crate::PromptFile>, String> {
    if launcher.os() == Os::Windows && launcher.is_local() {
        crate::PromptFile::write(&crate::instructions(spec)).map(Some)
    } else {
        Ok(None)
    }
}

async fn write(stdin: &mut crate::launch::Stdin, msg: &Value) -> Result<(), String> {
    let mut line = msg.to_string();
    line.push('\n');
    stdin
        .write_all(line.as_bytes())
        .await
        .map_err(|e| e.to_string())?;
    stdin.flush().await.map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_request_start_says_how_full_the_context_is_and_the_result_its_window() {
        let start = r#"{"type":"stream_event","parent_tool_use_id":null,"event":{"type":"message_start","message":{"usage":{"input_tokens":5,"cache_read_input_tokens":40000,"cache_creation_input_tokens":2000}}}}"#;
        assert_eq!(
            context(start),
            Some(Event::Context {
                used: Some(42005),
                window: None
            })
        );
        let sub = start.replace("null", "\"t1\"");
        assert_eq!(context(&sub), None, "a subagent's request is its own context");
        let result =
            r#"{"type":"result","modelUsage":{"claude-x":{"inputTokens":1,"contextWindow":200000}}}"#;
        assert_eq!(
            context(result),
            Some(Event::Context {
                used: None,
                window: Some(200000)
            })
        );
    }

    #[test]
    fn a_todo_list_is_the_plan() {
        let line = r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t3","name":"TodoWrite","input":{"todos":[{"content":"Read the code","status":"completed"},{"content":"Fix it","status":"in_progress"}]}}]}}"#;
        let Line::Tools(events) = parse(line) else {
            panic!("tools")
        };
        assert!(events.contains(&Event::Plan(vec![
            ("Read the code".into(), "completed".into()),
            ("Fix it".into(), "in_progress".into())
        ])));
    }

    #[test]
    fn an_edit_brings_its_change_after_its_start() {
        let line = r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t2","name":"Edit","input":{"file_path":"/w/a.txt","old_string":"old","new_string":"new"}}]}}"#;
        let Line::Tools(events) = parse(line) else {
            panic!("tools")
        };
        assert!(matches!(&events[0], Event::ToolStart { id, .. } if id == "t2"));
        assert_eq!(
            events[1],
            Event::ToolDiff {
                id: "t2".into(),
                diff: "@@ /w/a.txt\n-old\n+new".into()
            }
        );
    }

    #[test]
    fn a_tool_result_brings_its_output_before_its_end() {
        let line = r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","is_error":false,"content":[{"type":"text","text":"test result: ok. 3 passed"}]}]}}"#;
        let Line::Tools(events) = parse(line) else {
            panic!("tools")
        };
        assert_eq!(
            events,
            vec![
                Event::ToolOutput {
                    id: "t1".into(),
                    output: "test result: ok. 3 passed".into()
                },
                Event::ToolEnd {
                    id: "t1".into(),
                    ok: true
                },
            ]
        );
        assert_eq!(result_text(&serde_json::json!("  ")), None);
        let long = "x".repeat(crate::OUTPUT_TAIL + 10);
        assert_eq!(
            result_text(&serde_json::json!(long)).unwrap().chars().count(),
            crate::OUTPUT_TAIL + 1
        );
    }

    // Lines recorded from claude 2.1.285.
    #[test]
    fn thinking_stream_is_separate_from_reply_text() {
        assert_eq!(
            parse(
                r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"Inspect the files."}}}"#
            ),
            Line::Reasoning("Inspect the files.".into())
        );
    }

    /// Work that outlives the turn: a background subagent's start, progress and end, as Claude
    /// Code reports them; a subagent's own words are not the reply.
    #[test]
    fn task_lines_and_a_subagents_words() {
        assert_eq!(
            parse(
                r#"{"type":"system","subtype":"task_started","task_id":"t9","task_type":"local_agent","description":"scan the repo","is_backgrounded":true}"#
            ),
            Line::TaskStarted {
                id: "t9".into(),
                agent: true,
                background: true,
                label: "scan the repo".into(),
                call: None
            }
        );
        assert_eq!(
            parse(
                r#"{"type":"system","subtype":"task_started","task_id":"b1","task_type":"local_bash","description":"npm run dev"}"#
            ),
            Line::TaskStarted {
                id: "b1".into(),
                agent: false,
                background: false,
                label: "npm run dev".into(),
                call: None
            }
        );
        assert_eq!(
            parse(
                r#"{"type":"system","subtype":"task_progress","task_id":"t9","description":"reading src"}"#
            ),
            Line::TaskProgress {
                id: "t9".into(),
                text: "reading src".into()
            }
        );
        assert_eq!(
            parse(r#"{"type":"system","subtype":"task_notification","task_id":"t9","status":"failed"}"#),
            Line::TaskEnded {
                id: "t9".into(),
                ok: false
            }
        );
        assert_eq!(
            parse(
                r#"{"type":"stream_event","parent_tool_use_id":"a1","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"sub says"}}}"#
            ),
            Line::Other
        );
        // A subagent's steps: under the call that launched it.
        assert_eq!(
            parse(
                r#"{"type":"assistant","parent_tool_use_id":"a1","message":{"content":[{"type":"tool_use","id":"r1","name":"Read","input":{"file_path":"/w/a.rs"}}]}}"#
            ),
            Line::Tools(vec![Event::ToolStart {
                id: "sub:a1:r1".into(),
                tool: "Read".into(),
                target: "Read · /w/a.rs".into(),
                detail: "/w/a.rs".into()
            }])
        );
    }

    #[test]
    fn stream_lines() {
        assert_eq!(
            parse(r#"{"type":"system","subtype":"init","session_id":"fb2e2e41-1"}"#),
            Line::Session("fb2e2e41-1".into())
        );
        assert_eq!(
            parse(
                r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"hi"}}}"#
            ),
            Line::Text("hi".into())
        );
        assert_eq!(
            parse(
                r#"{"type":"control_request","request_id":"fc62","request":{"subtype":"can_use_tool","tool_name":"Bash","input":{"command":"touch perm-test.txt","description":"Create it"},"description":"Create it"}}"#
            ),
            Line::Permission {
                id: "fc62".into(),
                tool: "Bash".into(),
                input: json!({ "command": "touch perm-test.txt", "description": "Create it" }),
                detail: "touch perm-test.txt".into(),
            }
        );
        assert_eq!(
            parse(r#"{"type":"result","subtype":"success","is_error":false,"result":"ok"}"#),
            Line::Done(None)
        );
        assert_eq!(
            parse(r#"{"type":"result","is_error":true,"result":"Credit balance is too low"}"#),
            Line::Failed("Credit balance is too low".into())
        );
    }

    #[test]
    fn tools_pair_up_and_an_interrupt_is_not_a_failure_line() {
        assert_eq!(
            parse(
                r#"{"type":"assistant","message":{"content":[{"type":"text","text":"x"},{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"cargo test"}}]}}"#
            ),
            Line::Tools(vec![Event::ToolStart {
                id: "t1".into(),
                tool: "Bash".into(),
                target: "Bash · cargo test".into(),
                detail: "cargo test".into(),
            }])
        );
        assert_eq!(
            parse(
                r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","is_error":false,"content":"ok"}]}}"#
            ),
            Line::Tools(vec![
                Event::ToolOutput {
                    id: "t1".into(),
                    output: "ok".into()
                },
                Event::ToolEnd {
                    id: "t1".into(),
                    ok: true
                }
            ])
        );
        assert_eq!(
            parse(
                r#"{"type":"user","message":{"content":[{"type":"text","text":"[Request interrupted by user]"}]}}"#
            ),
            Line::Other
        );
        // Claude Code 2.1.295 after an interrupt: an error result, read as the end of the turn.
        assert!(matches!(
            parse(r#"{"type":"result","subtype":"error_during_execution","is_error":true,"session_id":"s"}"#),
            Line::Stopped(None, None)
        ));
    }

    /// The login shell's folders go to the CLI; the spec's own variables win over them.
    #[test]
    fn the_shells_folders_reach_the_cli() {
        vults_agents::set_shell_env(|| vec![("VULTS_SHELL_ENV_TEST".into(), "1".into())]);
        let spec = Spec {
            env: vec![("VULTS_SHELL_ENV_TEST".into(), "spec".into())],
            ..Spec::in_dir("/w".into())
        };
        let env = |spec: &Spec| {
            command(spec, &Turn::default(), None)
                .as_std()
                .get_envs()
                .filter(|(k, _)| *k == "VULTS_SHELL_ENV_TEST")
                .filter_map(|(_, v)| v.map(|v| v.to_string_lossy().into_owned()))
                .last()
        };
        assert_eq!(env(&Spec::in_dir("/w".into())).as_deref(), Some("1"));
        assert_eq!(env(&spec).as_deref(), Some("spec"));
    }

    /// A line break in an argument can't reach `claude.cmd`: the instructions go in a file.
    #[cfg(windows)]
    #[test]
    fn windows_instructions_go_in_a_file_that_goes_with_the_turn() {
        let text = "line one\nline two";
        let prompt = crate::PromptFile::write(text).unwrap();
        assert_eq!(std::fs::read_to_string(&prompt.0).unwrap(), text);
        let args: Vec<String> = command_with(
            &Spec::in_dir("/w".into()),
            &Turn::default(),
            None,
            Some(&prompt.0),
        )
        .as_std()
        .get_args()
        .map(|a| a.to_string_lossy().into_owned())
        .collect();
        assert!(args.iter().all(|a| !a.contains('\n')), "{args:?}");
        let at = args
            .iter()
            .position(|a| a == "--append-system-prompt-file")
            .unwrap();
        assert_eq!(args[at + 1], prompt.0.to_string_lossy());
        assert!(!args.iter().any(|a| a == "--append-system-prompt"));
        let path = prompt.0.clone();
        drop(prompt);
        assert!(!path.exists());
    }

    #[test]
    fn the_spec_reaches_the_command_line() {
        use vults_agents::driver::Effort;
        let spec = Spec {
            model: Some("claude-sonnet-5-5".into()),
            effort: Some(Effort::High),
            settings: Settings::Project,
            env: vec![("VULTS_ZECA".into(), "1".into())],
            mcp_config: Some("/run/vults/mcp.json".into()),
            system_append: Some("Frozen context.".into()),
            add_dirs: vec!["/extra".into()],
            ..Spec::in_dir("/w".into())
        };
        let cmd = command(&spec, &Turn::default(), None);
        let args: Vec<String> = cmd
            .as_std()
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        for pair in [
            ["--model", "claude-sonnet-5-5"],
            ["--effort", "high"],
            ["--setting-sources", "user,project,local"],
            ["--permission-mode", "default"],
            ["--mcp-config", "/run/vults/mcp.json"],
            ["--add-dir", "/extra"],
        ] {
            assert!(args.windows(2).any(|w| w == pair), "{pair:?} in {args:?}");
        }
        // The user's own MCP servers join ours.
        assert!(!args.contains(&"--strict-mcp-config".to_string()));
        let system = args
            .windows(2)
            .find(|w| w[0] == "--append-system-prompt")
            .unwrap();
        assert!(system[1].ends_with("Frozen context."));
        let envs: Vec<_> = cmd.as_std().get_envs().collect();
        assert!(envs.contains(&(
            std::ffi::OsStr::new("VULTS_ZECA"),
            Some(std::ffi::OsStr::new("1"))
        )));
        assert_eq!(cmd.as_std().get_current_dir(), Some(std::path::Path::new("/w")));
    }

    #[test]
    fn zecas_turns_wait_on_a_silent_mcp_call_as_long_as_a_hand_off_may_run() {
        let idle = |spec: &Spec| {
            command(spec, &Turn::default(), None)
                .as_std()
                .get_envs()
                .find(|(k, _)| *k == MCP_IDLE_ENV)
                .and_then(|(_, v)| v.map(|v| v.to_string_lossy().into_owned()))
        };
        let zeca = Spec::in_dir("/w".into());
        // Ten minutes for the card, an hour for the run, a minute past the host's own end.
        assert_eq!(idle(&zeca).as_deref(), Some("4260000"));
        assert!(
            mcp_idle_ms() > 30 * 60 * 1000,
            "past Claude Code's own 30 minutes"
        );
        // A specialist's own tools answer after a card at most: its CLI keeps the default.
        let specialist = Spec {
            role: vults_agents::driver::Role::Specialist,
            ..Spec::in_dir("/w".into())
        };
        assert_eq!(idle(&specialist), None);
    }

    #[test]
    fn a_continued_session_runs_sandboxed_still_asking_and_without_zecas_persona() {
        let spec = Spec {
            settings: Settings::User,
            sandbox: vults_agents::driver::Sandbox::Native,
            role: vults_agents::driver::Role::Worker,
            system_append: Some("Continuation brief.".into()),
            ..Spec::in_dir("/w".into())
        };
        let args: Vec<String> = command(&spec, &Turn::default(), None)
            .as_std()
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        let settings: Vec<&String> = args
            .windows(2)
            .filter(|w| w[0] == "--settings")
            .map(|w| &w[1])
            .collect();
        assert_eq!(settings.len(), 1, "one --settings, all of ours in it");
        let flags: Value = serde_json::from_str(settings[0]).unwrap();
        assert_eq!(flags["sandbox"]["enabled"], true);
        assert_eq!(
            flags["sandbox"]["autoAllowBashIfSandboxed"], false,
            "a card before each command"
        );
        assert_eq!(flags["sandbox"]["allowUnsandboxedCommands"], false);
        assert_eq!(flags["sandbox"]["failIfUnavailable"], true);
        assert_eq!(
            flags["enableAllProjectMcpServers"], false,
            "the user settings' own guard stays"
        );
        let system = args
            .windows(2)
            .find(|w| w[0] == "--append-system-prompt")
            .unwrap();
        assert_eq!(
            system[1], "Continuation brief.",
            "a worker gets its brief, not Zeca"
        );
    }

    #[test]
    fn only_the_users_own_settings_outside_a_trusted_folder() {
        let spec = Spec {
            settings: Settings::User,
            ..Spec::in_dir("/w".into())
        };
        let args: Vec<String> = command(&spec, &Turn::default(), None)
            .as_std()
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        assert!(
            args.windows(2).any(|w| w == ["--setting-sources", "user"]),
            "{args:?}"
        );
        let settings = args.windows(2).find(|w| w[0] == "--settings").unwrap();
        let settings: Value = serde_json::from_str(&settings[1]).unwrap();
        assert_eq!(settings["enableAllProjectMcpServers"], false);
        assert_eq!(settings["enabledMcpjsonServers"], json!([]));
        assert!(
            args.windows(2).any(|w| w == ["--permission-mode", "default"]),
            "{args:?}"
        );
    }

    #[test]
    fn answers() {
        let input = json!({ "command": "ls" });
        let yes = decision("r1", true, &input, None);
        assert_eq!(yes["response"]["request_id"], "r1");
        assert_eq!(yes["response"]["response"]["behavior"], "allow");
        assert_eq!(yes["response"]["response"]["updatedInput"], input);
        assert_eq!(
            decision("r1", false, &input, None)["response"]["response"]["behavior"],
            "deny"
        );
    }

    /// M2: a first turn and a `--resume` send the same system text.
    #[test]
    fn the_appended_system_prompt_is_the_same_on_a_resume() {
        let spec = Spec {
            system_append: Some("# Your memory".into()),
            ..Spec::in_dir("/w".into())
        };
        let system = |session| {
            let args: Vec<String> = command(&spec, &Turn::default(), session)
                .as_std()
                .get_args()
                .map(|a| a.to_string_lossy().into_owned())
                .collect();
            args.windows(2)
                .find(|w| w[0] == "--append-system-prompt")
                .map(|w| w[1].clone())
                .unwrap()
        };
        assert_eq!(system(None), system(Some("abc")));
        assert!(system(None).ends_with("\n\n# Your memory"));
    }

    #[test]
    fn full_access_is_claude_codes_own_mode_and_questions_still_come() {
        let mode = |full_access, settings| {
            let spec = Spec {
                full_access,
                settings,
                ..Spec::in_dir("/w".into())
            };
            let args: Vec<String> = command(&spec, &Turn::default(), None)
                .as_std()
                .get_args()
                .map(|a| a.to_string_lossy().into_owned())
                .collect();
            assert!(
                args.windows(2)
                    .any(|w| w == ["--permission-prompt-tool", "stdio"])
            );
            args.windows(2)
                .find(|w| w[0] == "--permission-mode")
                .map(|w| w[1].clone())
        };
        for settings in [Settings::Isolated, Settings::User, Settings::Project] {
            assert_eq!(mode(true, settings).as_deref(), Some("bypassPermissions"));
        }
        assert_eq!(mode(false, Settings::User).as_deref(), Some("default"));
        assert_eq!(mode(false, Settings::Isolated), None);
    }

    #[test]
    fn args() {
        let turn = Turn {
            text: "-x?".into(),
            files: vec!["/inbox/a.txt".into()],
            ..Turn::default()
        };
        let args: Vec<String> = command(&Spec::in_dir("/w".into()), &turn, Some("abc"))
            .as_std()
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        for pair in [
            ["--resume", "abc"],
            ["--add-dir", "/inbox"],
            ["--permission-prompt-tool", "stdio"],
        ] {
            assert!(args.windows(2).any(|w| w == pair), "{pair:?}");
        }
        assert!(args.contains(&"--strict-mcp-config".to_string()));
        assert!(
            args.windows(2).any(|w| w == ["--setting-sources", ""]),
            "no settings source: a project's allow rules would skip the card"
        );
        assert!(!args.contains(&"--permission-mode".to_string()));
        assert!(
            !args.contains(&"--tools".to_string()),
            "the chat may use every tool, each one asked"
        );
    }

    // A result line as Claude Code 2.1 writes it (trimmed).
    #[test]
    fn a_result_says_what_the_turn_cost() {
        // A helper model ran first; the main one cost the most.
        let line = r#"{"type":"result","subtype":"success","is_error":false,"result":"ok","total_cost_usd":0.0123,"usage":{"input_tokens":12,"cache_creation_input_tokens":3000,"cache_read_input_tokens":9000,"output_tokens":45},"modelUsage":{"claude-haiku-5-5":{"inputTokens":300,"outputTokens":20,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"costUSD":0.0003},"claude-sonnet-5-5":{"inputTokens":12,"outputTokens":45,"cacheReadInputTokens":9000,"cacheCreationInputTokens":3000,"costUSD":0.012}}}"#;
        assert_eq!(
            parse(line),
            Line::Done(Some(Reported {
                total: Usage {
                    model: Some("claude-sonnet-5-5".into()),
                    input: 312 + 9000 + 3000,
                    output: 65,
                    cache_read: 9000,
                    cache_write: 3000,
                    cost_usd: Some(0.0123),
                    session_cost_usd: None,
                },
                turn: Usage {
                    model: Some("claude-sonnet-5-5".into()),
                    input: 12 + 9000 + 3000,
                    output: 45,
                    cache_read: 9000,
                    cache_write: 3000,
                    ..Usage::default()
                },
            }))
        );
        // Without modelUsage, the main loop's own usage, the cache counted in.
        let bare = r#"{"type":"result","is_error":false,"result":"ok","usage":{"input_tokens":12,"cache_read_input_tokens":9000,"output_tokens":45}}"#;
        assert!(matches!(
            parse(bare),
            Line::Done(Some(Reported {
                total: Usage { input: 9012, .. },
                ..
            }))
        ));
    }

    // Claude Code's cost and modelUsage are running totals, a resumed session's earlier
    // processes included (checked live with 2.1.x: 66 then 93 output tokens over two turns).
    #[test]
    fn each_turn_reports_its_own_share_of_the_running_totals() {
        let reported = |output, cost: f64, turn_output| Reported {
            total: Usage {
                output,
                cost_usd: Some(cost),
                ..Usage::default()
            },
            turn: Usage {
                output: turn_output,
                ..Usage::default()
            },
        };
        let first = reported(66, 0.0002, 66);
        // A new session: its first totals are the turn's.
        let u = share(&first, None, true);
        assert_eq!(
            (u.output, u.cost_usd, u.session_cost_usd),
            (66, Some(0.0002), Some(0.0002))
        );
        // The next turn: only what the totals grew by.
        let second = reported(93, 0.0010, 27);
        let u = share(&second, Some(&first.total), false);
        assert_eq!(u.output, 27);
        assert!((u.cost_usd.unwrap() - 0.0008).abs() < 1e-12);
        assert_eq!(u.session_cost_usd, Some(0.0010));
        // A process that did not restore the session's totals: what it reports is the turn's.
        let u = share(&reported(10, 0.0001, 10), Some(&second.total), false);
        assert_eq!((u.output, u.cost_usd), (10, Some(0.0001)));
        // A session resumed by a new driver: its earlier cost is not this turn's.
        let u = share(&second, None, false);
        assert_eq!(
            (u.output, u.cost_usd, u.session_cost_usd),
            (27, None, Some(0.0010))
        );
    }

    #[test]
    fn a_memory_proposal_s_card_says_what_it_does_and_where() {
        let tool = "mcp__vults-zeca__memory_propose";
        let add =
            serde_json::json!({ "place": "user", "op": "add", "fact": "Uses fish.", "reason": "said so" });
        assert_eq!(detail(tool, &add).as_deref(), Some("add (user): Uses fish."));
        let removal = serde_json::json!({ "place": "project", "op": "remove", "old": "zsh" });
        assert_eq!(detail(tool, &removal).as_deref(), Some("remove (project): zsh"));
        let change =
            serde_json::json!({ "place": "user", "op": "replace", "old": "zsh", "fact": "Uses fish." });
        assert_eq!(
            detail(tool, &change).as_deref(),
            Some("replace (user): zsh -> Uses fish.")
        );
        let handoff = serde_json::json!({ "profile": "reviewer", "task": "Review the diff." });
        assert_eq!(
            detail("mcp__vults-specialist__specialist_ask", &handoff).as_deref(),
            Some("reviewer: Review the diff.")
        );
        // Another tool's query stays as it was: no card text for it.
        assert_eq!(
            detail("mcp__other__search", &serde_json::json!({ "query": "x" })),
            None
        );
    }
}
