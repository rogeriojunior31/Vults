//! The Agent Client Protocol: one long-lived process per agent,
//! JSON-RPC 2.0 over stdio, one object per line (`initialize`, `session/new` or `session/load`,
//! `session/prompt`, `session/cancel`), for OpenCode, Qwen Code, Copilot CLI, Kimi Code and the
//! rest of the registry. Vults offers no file system and no terminal of its own: the agent uses its
//! own tools, and asks (`session/request_permission`) before each one that writes or runs. Each ask
//! is a card; an answer is only ever "this once", never the agent's "always", which would skip
//! every later card.

use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use crate::launch::{Launcher, Pipes, Running, Stdin, Stdout};
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

use crate::lines::Lines;
use vults_agents::driver::{
    AgentDriver, Ask, BoxFuture, EndReason, Event, Input, Interrupter, Sink, Spec, SteerOutcome, Usage,
};

use crate::acp_agy;
use crate::drivers::{Release, Stop};
use crate::{full, prompt, target};

/// An agent that speaks ACP, and how it is started.
#[derive(Debug)]
pub struct Agent {
    /// Its registry key: `opencode`, `qwen`…
    pub name: &'static str,
    /// What the Nest calls it.
    pub title: &'static str,
    /// The command a machine finds it by, and what it is started with: read by whoever asks
    /// another machine which agents it has.
    pub program: &'static str,
    pub(crate) args: &'static [&'static str],
    /// Added to its process alone, never written to its config.
    env: &'static [(&'static str, &'static str)],
    /// Its session's mode, set once the session starts.
    mode: Option<&'static str>,
}

/// The agents that speak ACP, as the agents' registry starts them.
pub fn agents() -> &'static [Agent] {
    static ALL: std::sync::LazyLock<Vec<Agent>> = std::sync::LazyLock::new(|| {
        vults_agents::registry::ALL
            .iter()
            .filter_map(|e| match e.run {
                vults_agents::registry::Run::Acp(a) => Some(Agent {
                    name: e.id,
                    title: e.name,
                    program: a.program,
                    args: a.args,
                    env: a.env,
                    mode: a.mode,
                }),
                _ => None,
            })
            .collect()
    });
    &ALL
}

/// The agent with this key.
pub fn agent(name: &str) -> Option<&'static Agent> {
    agents().iter().find(|a| a.name == name)
}

impl Agent {
    /// On the PATH the agent's terminal would have.
    pub fn installed(&self) -> bool {
        let path = vults_agents::shell_env()
            .into_iter()
            .find(|(k, _)| k == "PATH")
            .map(|(_, v)| v)
            .or_else(|| std::env::var_os("PATH"));
        path.is_some_and(|path| {
            std::env::split_paths(&path).any(|dir| {
                // On Windows the program is `agy.exe` or npm's `opencode.cmd`.
                ["", ".exe", ".cmd", ".bat"]
                    .iter()
                    .any(|ext| dir.join(format!("{}{ext}", self.program)).is_file())
            })
        })
    }
}

/// How long the agent has to start, and to answer a call outside a turn.
const CALL_WAIT: Duration = Duration::from_secs(60);
/// How long a cancelled turn has to end before its process is dropped.
const CANCEL_GRACE: Duration = Duration::from_secs(10);

/// What a message from the agent means.
#[derive(Debug, PartialEq)]
enum Msg {
    /// Its thinking, as it streams (`agent_thought_chunk`): for the activity only.
    Thought(String),
    /// Its plan, the whole list each time (`plan`).
    Plan(Vec<(String, String)>),
    Response {
        id: u64,
        result: Value,
    },
    Failure {
        id: u64,
        message: String,
    },
    /// The agent asks to run a tool. `ask` is none when the call can't be named whole: a no.
    Permission {
        id: Value,
        ask: Option<Ask>,
        /// `(optionId, kind)`, as the agent offers them.
        options: Vec<(String, String)>,
        /// The call as asked, for one that leaves out what it said before (see [`completed`]).
        call: Value,
    },
    /// Any other request of us (a file system or terminal we did not offer): refused.
    Request {
        id: Value,
    },
    Text(String),
    /// A tool call began or moved on: what it acts on (its command, its file) once the agent says,
    /// and its end (`Some(ok)`).
    Tool {
        id: String,
        tool: String,
        detail: Option<String>,
        end: Option<bool>,
        /// It writes or runs: it must have asked.
        mutates: bool,
        /// Its kind and its input, as far as this message says them.
        kind: Option<String>,
        input: Option<Value>,
        /// The change it makes, from its `diff` content, as the chat's diff lines.
        diff: Option<String>,
    },
    /// What `usage_update` says: the session's cost so far in US dollars, and how full its
    /// context is (tokens used, and the window), each when it says.
    Usage {
        cost: Option<f64>,
        used: Option<u64>,
        size: Option<u64>,
    },
    Other,
}

/// The session an update is about: an agent that runs a subtask in a session of its own may send
/// that one's updates on the same connection.
fn session_of(raw: &str) -> Option<String> {
    let v: Value = serde_json::from_str(raw).ok()?;
    (v["method"] == "session/update")
        .then(|| v["params"]["sessionId"].as_str().map(str::to_string))
        .flatten()
}

fn classify(raw: &str) -> Msg {
    let Ok(v) = serde_json::from_str::<Value>(raw) else {
        return Msg::Other;
    };
    let method = v.get("method").and_then(Value::as_str);
    match (v.get("id").filter(|id| !id.is_null()), method) {
        (Some(id), Some("session/request_permission")) => {
            let options = v["params"]["options"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|o| {
                    Some((
                        o["optionId"].as_str()?.to_string(),
                        o["kind"].as_str()?.to_string(),
                    ))
                })
                .collect();
            Msg::Permission {
                id: id.clone(),
                ask: ask_of(&v["params"]["toolCall"]),
                options,
                call: v["params"]["toolCall"].clone(),
            }
        }
        (Some(id), Some(_)) => Msg::Request { id: id.clone() },
        (Some(id), None) => {
            let id = id.as_u64().unwrap_or(0);
            match v.get("error") {
                Some(e) => Msg::Failure {
                    id,
                    message: e["message"].as_str().unwrap_or("error").to_string(),
                },
                None => Msg::Response {
                    id,
                    result: v.get("result").cloned().unwrap_or(Value::Null),
                },
            }
        }
        (None, Some("session/update")) => update(&v["params"]["update"]),
        _ => Msg::Other,
    }
}

fn update(u: &Value) -> Msg {
    let text = |k: &str| u[k].as_str().unwrap_or_default().to_string();
    match u["sessionUpdate"].as_str() {
        Some("plan") => Msg::Plan(
            u["entries"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|e| {
                    Some((
                        e["content"].as_str()?.to_string(),
                        e["status"].as_str().unwrap_or("pending").to_string(),
                    ))
                })
                .collect(),
        ),
        Some("agent_thought_chunk") => match u["content"]["text"].as_str() {
            Some(t) if !t.is_empty() => Msg::Thought(t.to_string()),
            _ => Msg::Other,
        },
        Some("agent_message_chunk") => match u["content"]["text"].as_str() {
            Some(t) if !t.is_empty() => Msg::Text(t.to_string()),
            _ => Msg::Other,
        },
        Some(kind @ ("tool_call" | "tool_call_update")) => {
            let raw = &u["rawInput"];
            let input = input_of(u);
            // What it acts on: the command or the file, which come with the call or a moment after
            // (OpenCode's first word is the tool's own name). A command's is its command only: the
            // folder it names first is not what it runs.
            // Antigravity names them in PascalCase (`CommandLine`, `AbsolutePath`, `TargetFile`).
            let fields: &[&str] = if u["kind"] == "execute" {
                &["command", "cmd", "CommandLine", "commandLine"]
            } else {
                &["AbsolutePath", "TargetFile", "filePath", "filepath", "file_path", "path", "url", "query", "pattern"]
            };
            let located = u["kind"] != "execute";
            let tool = tool_name(u["kind"].as_str().unwrap_or_default(), &text("title"));
            let detail = fields
                .iter()
                .find_map(|k| raw[*k].as_str())
                .or_else(|| located.then(|| u["locations"][0]["path"].as_str()).flatten())
                .map(str::trim)
                .filter(|d| !d.is_empty())
                .map(str::to_string)
                .or_else(|| acp_agy::extract_update_steps_summary(&tool, input.as_ref().unwrap_or(raw)));
            let end = match u["status"].as_str() {
                Some("completed") => Some(true),
                Some("failed") => Some(false),
                _ => None,
            };
            if kind == "tool_call_update" && detail.is_none() && end.is_none() && input.is_none() {
                return Msg::Other;
            }
            Msg::Tool {
                id: text("toolCallId"),
                tool,
                detail,
                end,
                mutates: matches!(u["kind"].as_str(), Some("edit" | "delete" | "move" | "execute")),
                kind: u["kind"].as_str().map(str::to_string),
                input,
                diff: change_of(u),
            }
        }
        Some("usage_update") => Msg::Usage {
            cost: (u["cost"]["currency"] == "USD")
                .then(|| u["cost"]["amount"].as_f64())
                .flatten()
                .filter(|a| a.is_finite() && *a >= 0.0),
            used: u["used"].as_u64().filter(|n| *n > 0),
            size: u["size"].as_u64().filter(|n| *n > 0),
        },
        _ => Msg::Other,
    }
}

/// The change an edit call reports: each `diff` content's old and new text, under its path.
fn change_of(u: &Value) -> Option<String> {
    let parts: Vec<String> = u["content"]
        .as_array()?
        .iter()
        .filter(|c| c["type"] == "diff")
        .filter_map(|c| {
            // A file URI's path keeps its drive's slash (`/C:/…`, Antigravity): dropped.
            let path = c["path"].as_str().unwrap_or_default();
            let path = match path.as_bytes() {
                [b'/', d, b':', ..] if d.is_ascii_alphabetic() => &path[1..],
                _ => path,
            };
            crate::edit_diff(
                path,
                c["oldText"].as_str().unwrap_or_default(),
                c["newText"].as_str().unwrap_or_default(),
            )
        })
        .collect();
    crate::diff_bounded(&parts.join("\n"))
}

/// A call's input: its `rawInput`, or else the arguments it streams as its text before it runs
/// (Kimi Code's), once they are a whole JSON object. Never a finished call's text: its output.
fn input_of(u: &Value) -> Option<Value> {
    if u["rawInput"].is_object() {
        return Some(u["rawInput"].clone());
    }
    if !matches!(u["status"].as_str(), Some("pending" | "in_progress")) {
        return None;
    }
    u["content"]
        .as_array()?
        .iter()
        .filter(|c| c["type"] == "content")
        .find_map(|c| serde_json::from_str::<Value>(c["content"]["text"].as_str()?).ok())
        .filter(Value::is_object)
}

/// What each call of a turn said of itself, by id: its kind and its input.
#[derive(Debug, Default)]
struct Said(std::collections::HashMap<String, (Option<String>, Option<Value>)>);

impl Said {
    fn note(&mut self, id: &str, kind: Option<String>, input: Option<Value>) {
        let s = self.0.entry(id.to_string()).or_default();
        if kind.is_some() {
            s.0 = kind;
        }
        if input.is_some() {
            s.1 = input;
        }
    }

    /// The ask for a permission that leaves out its kind or its input (Kimi Code's names only its
    /// tool), with them as its call said them before it asked; `ask` as it came otherwise. The
    /// card never says less than the call does: what can't be named whole is still a no.
    fn ask(&self, call: &Value, ask: Option<Ask>) -> Option<Ask> {
        let Some((kind, input)) = call["toolCallId"].as_str().and_then(|id| self.0.get(id)) else {
            return ask;
        };
        let mut call = call.clone();
        let mut filled = false;
        if call["kind"].as_str().is_none_or(str::is_empty)
            && let Some(kind) = kind
        {
            call["kind"] = kind.clone().into();
            filled = true;
        }
        if !call["rawInput"].is_object()
            && let Some(input) = input
        {
            call["rawInput"] = input.clone();
            filled = true;
        }
        if filled { ask_of(&call) } else { ask }
    }
}

/// A tool's kind in the island's words (Claude Code's tool names, which cards and rules know).
fn tool_name(kind: &str, title: &str) -> String {
    match kind {
        "execute" => "Bash".into(),
        "edit" | "delete" | "move" => "Edit".into(),
        "read" => "Read".into(),
        "search" => "Grep".into(),
        "fetch" => "WebFetch".into(),
        _ if !title.trim().is_empty() => title.trim().to_string(),
        _ => "Tool".into(),
    }
}

/// A command's words as a shell would read them back: each part that needs it quoted.
fn shell_words(parts: &[Value]) -> Option<String> {
    let words: Vec<String> = parts
        .iter()
        .map(|p| p.as_str().map(str::to_string))
        .collect::<Option<_>>()?;
    let quoted: Vec<String> = words
        .iter()
        .map(|w| {
            let plain = !w.is_empty()
                && w.chars()
                    .all(|c| c.is_ascii_alphanumeric() || "-_./=:,+@%".contains(c));
            if plain {
                w.clone()
            } else {
                format!("'{}'", w.replace('\'', "'\\''"))
            }
        })
        .collect();
    Some(quoted.join(" "))
}

/// The keys a command's input may hold besides its command and its folder: anything else could
/// change what runs, unseen on the card.
const COMMAND_KEYS: &[&str] = &["command", "cmd", "cwd", "workdir", "dir_path", "directory", "description", "timeout", "is_background"];

/// The card for a permission, named whole: the command, or the file and its change, or the address.
/// None when it can't be (no command, input it doesn't know, no file or more than one, a path that
/// is not absolute, a move that writes where no card would say): the answer is then no, never a card
/// with less on it than what it allows.
fn ask_of(call: &Value) -> Option<Ask> {
    let id = call["toolCallId"].as_str()?.to_string();
    let raw = &call["rawInput"];
    let field = |keys: &[&str]| {
        keys.iter()
            .find_map(|k| raw[*k].as_str().map(str::trim).filter(|s| !s.is_empty()))
            .map(str::to_string)
    };
    match call["kind"].as_str().unwrap_or_default() {
        "execute" => {
            if raw
                .as_object()
                .is_some_and(|o| o.keys().any(|k| !COMMAND_KEYS.contains(&k.as_str())))
            {
                return None;
            }
            let command = field(&["command", "cmd"])
                .or_else(|| raw["command"].as_array().and_then(|parts| shell_words(parts)))?;
            (!command.trim().is_empty()).then_some(())?;
            Some(Ask {
                id,
                tool: "Bash".into(),
                target: target("Bash", &command),
                full: full(&command),
                input: json!({ "command": command, "cwd": field(&["cwd", "workdir", "dir_path", "directory"]) }),
            })
        }
        "move" => None,
        kind @ ("edit" | "delete") => {
            let diffs: Vec<Value> = call["content"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|c| c["type"] == "diff")
                .map(|c| {
                    json!({
                        "path": c["path"].as_str().unwrap_or_default(),
                        "oldText": c["oldText"].as_str().unwrap_or_default(),
                        "newText": c["newText"].as_str().unwrap_or_default(),
                    })
                })
                .collect();
            // Every place the call names a file: the diffs, its locations, its input. They must all
            // be one absolute path. Only the input may name it relative to the folder (OpenCode's):
            // a diff or a location named relative could be any file of that name.
            let mut paths: Vec<String> = diffs
                .iter()
                .filter_map(|d| d["path"].as_str().map(str::to_string))
                .collect();
            paths.extend(
                call["locations"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|l| l["path"].as_str().map(str::to_string)),
            );
            let named = paths.len();
            paths.extend(
                ["AbsolutePath", "TargetFile", "filePath", "filepath", "file_path", "path", "absolute_path"]
                    .iter()
                    .filter_map(|k| raw[*k].as_str().map(str::to_string)),
            );
            if paths.iter().any(|p| p.contains('\n')) {
                return None;
            }
            // One file, however it is spelled: `\` or `/`, a file URI's `/C:/`, or a name relative
            // to the folder (OpenCode's input) that the one absolute path ends with.
            let norm = |p: &str| {
                let p = p.replace('\\', "/");
                match p.as_bytes() {
                    [b'/', d, b':', ..] if d.is_ascii_alphabetic() => p[1..].to_string(),
                    _ => p,
                }
            };
            let mut absolute: Vec<String> = paths
                .iter()
                .map(|p| norm(p))
                .filter(|p| Path::new(p).is_absolute())
                .collect();
            absolute.sort();
            absolute.dedup();
            let [path] = absolute.as_slice() else {
                return None;
            };
            let same = |p: &String| {
                let p = norm(p);
                Path::new(&p).is_absolute() || path.ends_with(&format!("/{}", p.trim_start_matches("./")))
            };
            let relative_named = paths[..named].iter().any(|p| !Path::new(&norm(p)).is_absolute());
            if relative_named || !paths.iter().all(same) {
                return None;
            }
            let path = path.clone();
            Some(Ask {
                id,
                tool: "Edit".into(),
                target: target("Edit", &path),
                full: full(&path),
                input: json!({ "paths": [path], "diffs": diffs, "delete": kind == "delete" }),
            })
        }
        "fetch" => {
            let url = field(&["url", "uri"])?;
            Some(Ask {
                id,
                tool: "WebFetch".into(),
                target: target("WebFetch", &url),
                full: full(&url),
                input: json!({ "url": url }),
            })
        }
        // A tool of its own (an MCP tool, a mode switch): named by the agent's words under a tool
        // name no rule made for Claude Code's tools could match.
        _ => {
            let title = call["title"].as_str().map(str::trim).filter(|t| !t.is_empty())?;
            let tool = format!("acp:{title}");
            Some(Ask {
                id,
                target: target(&tool, ""),
                full: None,
                input: json!({ "title": title, "input": raw }),
                tool,
            })
        }
    }
}

/// The agent's option for a yes or a no: only ever its "once" ones. A yes it offers only as
/// "always" is not given (cancelled), nor is a no it has no option for.
fn outcome(options: &[(String, String)], allow: bool) -> Value {
    let want = if allow { "allow_once" } else { "reject_once" };
    match options.iter().find(|(_, kind)| kind == want) {
        Some((id, _)) => json!({ "outcome": { "outcome": "selected", "optionId": id } }),
        None => json!({ "outcome": { "outcome": "cancelled" } }),
    }
}

/// A prompt's `usage` (`inputTokens` leaves the cached ones out: added back, as every other engine
/// counts them).
fn usage_of(result: &Value) -> Option<Usage> {
    let u = &result["usage"];
    let n = |k: &str| u[k].as_u64().unwrap_or(0);
    let (read, write) = (n("cachedReadTokens"), n("cachedWriteTokens"));
    let usage = Usage {
        input: n("inputTokens") + read + write,
        output: n("outputTokens") + n("thoughtTokens"),
        cache_read: read,
        cache_write: write,
        ..Usage::default()
    };
    (!usage.is_empty()).then_some(usage)
}

/// The turn's own share of the session's running cost, as `claude::share` reckons it: nothing
/// known before it on a session this driver resumed; a total below the last is a new count.
fn cost_share(total: f64, seen: Option<f64>, fresh: bool) -> Option<f64> {
    match seen {
        Some(s) if total < s => Some(total),
        Some(s) => Some(total - s),
        None if fresh => Some(total),
        None => None,
    }
}

#[derive(Debug)]
struct Conn {
    /// Its process group (the agent and the commands it started), ended with it. Unix only.
    #[cfg_attr(not(unix), allow(dead_code))]
    group: Option<u32>,
    _child: Running,
    stdin: Stdin,
    lines: Lines<BufReader<Stdout>>,
    next_id: u64,
    /// The agent can resume a session (`loadSession`).
    load: bool,
    /// It resumes without replaying the history (`sessionCapabilities.resume`): preferred, since
    /// a load replays every tool call again (Antigravity).
    resume: bool,
    /// How it can sign in (`authMethods`), for a session it refuses until it does.
    auth: Vec<String>,
    /// It can close a session (`sessionCapabilities.close`): a probe's leaves nothing behind.
    close: bool,
    /// The config option its session takes a model by (`configOptions`, category `model`):
    /// newer agents' way (OpenCode); without it, `session/set_model`.
    model_option: Option<String>,
    /// The config option and allowed values for `thought_level`, when offered.
    thought_option: Option<(String, Vec<String>)>,
    /// Whether `initialize` advertises `_meta.antigravity.systemPrompt.append`.
    system_prompt_append: bool,
    /// The end of what it said on stderr, for the error when it stops.
    said: Arc<std::sync::Mutex<String>>,
}

/// Keeps the last line an agent wrote on stderr (read to the end: a full pipe would stall it).
fn tail_stderr(stderr: Stdout) -> Arc<std::sync::Mutex<String>> {
    let said = Arc::new(std::sync::Mutex::new(String::new()));
    let kept = said.clone();
    tokio::spawn(async move {
        let mut lines = BufReader::new(stderr).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            let line = line.trim();
            if !line.is_empty()
                && let Ok(mut s) = kept.lock()
            {
                *s = vults_core::redact::secrets(&line.chars().take(300).collect::<String>());
            }
        }
    });
    said
}

/// A refusal that means the agent wants its user signed in first.
fn wants_sign_in(error: &str) -> bool {
    let e = error.to_lowercase();
    ["auth", "sign in", "log in", "login", "credential"].iter().any(|w| e.contains(w))
}

impl Drop for Conn {
    fn drop(&mut self) {
        #[cfg(unix)]
        if let Some(group) = self.group.and_then(|g| i32::try_from(g).ok()) {
            // SAFETY: a signal to the group this process made; no memory is touched.
            unsafe {
                libc::kill(-group, libc::SIGKILL);
            }
        }
    }
}

impl Conn {
    async fn spawn(launcher: &dyn Launcher, agent: &Agent, spec: &Spec) -> Result<Self, String> {
        let mut cmd = launcher.command(agent.program);
        cmd.args(agent.args);
        cmd.envs(agent.env.iter().copied());
        cmd.envs(spec.env.iter().map(|(k, v)| (k, v)));
        // It asks on this channel: its own hooks ask nothing (two cards for one call).
        cmd.env(vults_protocol::RUN_ENV, "1");
        // Every ACP process is Vults' own (the chat, or the model list read in acp-models): its
        // hooks report Zeca's work, never a session in the flock.
        cmd.env(vults_protocol::ZECA_ENV, "1");
        cmd.current_dir(&spec.dir);
        // Its own process group: a command it left running goes with it.
        #[cfg(unix)]
        cmd.process_group(0);
        // Its own job on Windows, for the same reason; in a distro, the bridge's own group.
        // Its standard error is read to the end in the background, its last line kept for the
        // error.
        let mut child = launcher
            .start(&mut cmd, Pipes::IN_ERR)
            .await
            .map_err(|e| match e.kind() {
                std::io::ErrorKind::NotFound => format!("{} isn't installed.", agent.title),
                _ => format!("Can't start {}: {e}", agent.title),
            })?;
        let stdin = child.stdin.take().ok_or("no stdin")?;
        let stdout = child.stdout.take().ok_or("no stdout")?;
        let said = child.stderr.take().map(tail_stderr).unwrap_or_default();
        let mut conn = Self {
            group: child.id(),
            _child: child,
            stdin,
            lines: Lines::new(BufReader::new(stdout)),
            next_id: 1,
            load: false,
            resume: false,
            auth: Vec::new(),
            close: false,
            model_option: None,
            thought_option: None,
            system_prompt_append: false,
            said,
        };
        let init = conn
            .call(
                "initialize",
                json!({
                    "protocolVersion": 1,
                    // No file system and no terminal of ours: the agent's own tools, each asked.
                    "clientCapabilities": { "fs": { "readTextFile": false, "writeTextFile": false }, "terminal": false },
                    "clientInfo": { "name": "vults", "title": "Vults", "version": env!("CARGO_PKG_VERSION") },
                }),
            )
            .await?;
        if init["protocolVersion"].as_u64() != Some(1) {
            return Err(format!(
                "{} uses an unsupported ACP protocol version.",
                agent.title
            ));
        }
        conn.load = init["agentCapabilities"]["loadSession"] == true;
        conn.resume = init["agentCapabilities"]["sessionCapabilities"]["resume"].is_object();
        conn.close = init["agentCapabilities"]["sessionCapabilities"]["close"].is_object();
        conn.system_prompt_append = acp_agy::supports_system_prompt_append(&init);
        conn.auth = init["authMethods"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|m| m["id"].as_str().map(str::to_string))
            .collect();
        Ok(conn)
    }

    /// Notes how a session it opened takes a model and thinking level.
    fn opened(&mut self, session: &Value) {
        if let Some(id) = model_option(session) {
            self.model_option = Some(id);
        }
        if let Some(options) = session["configOptions"].as_array() {
            self.thought_option = acp_agy::parse_thought_level_options(options);
        }
    }

    /// Sets the session's `thought_level` config option when supported and mapped.
    async fn set_thought_level(
        &mut self,
        session: &str,
        effort: vults_agents::driver::Effort,
    ) -> Result<(), String> {
        let Some((config_id, allowed)) = &self.thought_option else {
            return Ok(());
        };
        let Some(value) = acp_agy::resolve_thought_level(effort, allowed) else {
            return Ok(());
        };
        self.call(
            "session/set_config_option",
            json!({ "sessionId": session, "configId": config_id, "value": value }),
        )
        .await
        .map(|_| ())
    }

    /// The session's model: by its config option when it has one, else `session/set_model`.
    async fn set_model(&mut self, session: &str, model: &str) -> Result<(), String> {
        match self.model_option.clone() {
            Some(config) => self
                .call(
                    "session/set_config_option",
                    json!({ "sessionId": session, "configId": config, "value": model }),
                )
                .await
                .map(|_| ()),
            None => self
                .call(
                    "session/set_model",
                    json!({ "sessionId": session, "modelId": model }),
                )
                .await
                .map(|_| ()),
        }
    }

    /// Tells the agent to use the login it keeps (each method it offers, in order, until one
    /// takes): Vults never sees or asks for the credentials.
    async fn sign_in(&mut self) -> bool {
        for method in self.auth.clone() {
            if self
                .call("authenticate", json!({ "methodId": method }))
                .await
                .is_ok()
            {
                return true;
            }
        }
        false
    }

    async fn write(&mut self, msg: &Value) -> Result<(), String> {
        let mut line = msg.to_string();
        line.push('\n');
        self.stdin
            .write_all(line.as_bytes())
            .await
            .map_err(|e| e.to_string())?;
        self.stdin.flush().await.map_err(|e| e.to_string())
    }

    async fn send(&mut self, method: &str, params: Value) -> Result<u64, String> {
        let id = self.next_id;
        self.next_id += 1;
        self.write(&json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }))
            .await?;
        Ok(id)
    }

    async fn refuse(&mut self, id: &Value) -> Result<(), String> {
        self.write(&json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": "not offered by Vults" } }))
            .await
    }

    async fn answer(&mut self, id: &Value, outcome: Value) -> Result<(), String> {
        self.write(&json!({ "jsonrpc": "2.0", "id": id, "result": outcome }))
            .await
    }

    async fn next(&mut self) -> Result<String, String> {
        self.lines
            .next_line()
            .await
            .map_err(|e| e.to_string())?
            .ok_or_else(|| {
                // What it said last on its way out tells why.
                let said = self.said.lock().map(|s| s.clone()).unwrap_or_default();
                if said.is_empty() {
                    "the agent stopped".to_string()
                } else {
                    format!("the agent stopped: {said}")
                }
            })
    }

    /// A call outside a turn: what streams meanwhile (a resumed session's history) is not news,
    /// and nothing is asked then.
    async fn call(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.send(method, params).await?;
        let reply = async {
            loop {
                let line = self.next().await?;
                match classify(&line) {
                    Msg::Response { id: got, result } if got == id => return Ok(result),
                    Msg::Failure { id: got, message } if got == id => return Err(message),
                    Msg::Permission { id: req, .. } => {
                        self.answer(&req, json!({ "outcome": { "outcome": "cancelled" } }))
                            .await?;
                    }
                    Msg::Request { id: req } => self.refuse(&req).await?,
                    _ => {}
                }
            }
        };
        tokio::time::timeout(CALL_WAIT, reply)
            .await
            .map_err(|_| format!("{method}: no answer"))?
    }
}

/// Zeca's own MCP server for this conversation, in ACP's stdio form, so the agent can read the
/// lines a handoff left out (`conversation_read`); it asks through `session/request_permission`
/// as for any tool. Empty for a specialist or with no config.
fn mcp_servers(spec: &Spec) -> Value {
    Value::Array(
        crate::codex_server::zeca_servers(spec)
            .into_iter()
            .map(|(name, command, args)| json!({ "name": name, "command": command, "args": args, "env": [] }))
            .collect(),
    )
}

/// The models an agent offers, `(id, name)`, as a session it opens in `dir` lists them, and the
/// one that session runs; that session is closed when the agent can, and its process goes with
/// the call.
pub async fn models(key: &str, dir: &Path) -> Result<(Vec<(String, String)>, Option<String>), String> {
    models_on(&crate::launch::Local, key, dir).await
}

/// [`models`], asked of the agent on `launcher`'s machine; `dir` is a folder there.
pub async fn models_on(
    launcher: &dyn Launcher,
    key: &str,
    dir: &Path,
) -> Result<(Vec<(String, String)>, Option<String>), String> {
    let agent = agent(key).ok_or("not an ACP agent")?;
    let mut conn = Conn::spawn(launcher, agent, &Spec::in_dir(dir.to_path_buf())).await?;
    let params = json!({ "cwd": dir.to_string_lossy(), "mcpServers": [] });
    let mut made = conn.call("session/new", params.clone()).await;
    if made.as_ref().is_err_and(|e| wants_sign_in(e)) && conn.sign_in().await {
        made = conn.call("session/new", params).await;
    }
    let made = made.map_err(|e| format!("{}: {e}", agent.title))?;
    let models = (model_list(&made), current_model(&made));
    if conn.close
        && let Some(id) = made["sessionId"].as_str()
    {
        let _ = conn.call("session/close", json!({ "sessionId": id })).await;
    }
    Ok(models)
}

fn config_option<'a>(v: &'a Value, category: &str) -> Option<&'a Value> {
    v["configOptions"].as_array()?.iter().find(|o| o["category"] == category)
}

/// The id of a session's model option (`configOptions`, category `model`), if it has one.
fn model_option(session: &Value) -> Option<String> {
    config_option(session, "model")?["id"].as_str().map(str::to_string)
}

/// The model a new session runs: its model option's value (newer agents), else
/// `models.currentModelId`.
fn current_model(made: &Value) -> Option<String> {
    config_option(made, "model")
        .and_then(|o| o["currentValue"].as_str())
        .or_else(|| made["models"]["currentModelId"].as_str())
        .map(str::to_string)
}

/// A new session's models, `(id, name)` each: its model option's choices (newer agents), else
/// `models.availableModels`.
fn model_list(made: &Value) -> Vec<(String, String)> {
    let (list, id, name) = match config_option(made, "model") {
        Some(o) => (&o["options"], "value", "name"),
        None => (&made["models"]["availableModels"], "modelId", "name"),
    };
    list.as_array()
        .into_iter()
        .flatten()
        .filter_map(|m| {
            let id = m[id].as_str()?.to_string();
            let name = m[name].as_str().unwrap_or(&id).to_string();
            Some((id, name))
        })
        .take(200)
        .collect()
}

/// A driver for an ACP agent: one process for the conversation, its session resumed by a new
/// process (`session/load`) when the old one is gone.
#[derive(Debug)]
pub struct AcpDriver {
    agent: &'static Agent,
    /// Where its process runs.
    launcher: Arc<dyn Launcher>,
    spec: Spec,
    session: Option<String>,
    conn: Option<Conn>,
    stop: Arc<Stop>,
    in_turn: bool,
    /// The brief went in this session's first prompt (ACP has no system prompt).
    primed: bool,
    /// The session began in this driver: its first cost is all its own.
    fresh: bool,
    /// The session's running cost after the last turn.
    seen_cost: Option<f64>,
    /// Another model was picked since the session took its own: told before the next prompt.
    repick: bool,
}

impl AcpDriver {
    pub fn new(agent: &'static Agent, spec: Spec, session: Option<String>) -> Self {
        Self::on(crate::launch::local(), agent, spec, session)
    }

    /// A driver whose agent runs on `launcher`'s machine; `spec`'s paths are that machine's.
    pub fn on(launcher: Arc<dyn Launcher>, agent: &'static Agent, spec: Spec, session: Option<String>) -> Self {
        Self {
            agent,
            launcher,
            spec,
            primed: session.is_some(),
            session,
            conn: None,
            stop: Arc::default(),
            in_turn: false,
            fresh: false,
            seen_cost: None,
            repick: false,
        }
    }

    async fn connect(&mut self) -> Result<(), String> {
        if self.conn.is_some() {
            return Ok(());
        }
        let mut conn = Conn::spawn(self.launcher.as_ref(), self.agent, &self.spec).await?;
        let cwd = self.spec.dir.to_string_lossy().into_owned();
        // An agent that can't resume a session starts a new one, its brief sent again. One that
        // resumes without replaying is asked that way: a load replays every tool call again.
        let resume = self.session.clone().filter(|_| conn.load || conn.resume);
        let method = if conn.resume { "session/resume" } else { "session/load" };
        let resumed = match resume {
            Some(id) => {
                let params = json!({ "sessionId": id, "cwd": cwd, "mcpServers": mcp_servers(&self.spec) });
                let mut got = conn.call(method, params.clone()).await;
                if got.as_ref().is_err_and(|e| wants_sign_in(e)) && conn.sign_in().await {
                    got = conn.call(method, params).await;
                }
                got.map_err(|e| format!("{} can't resume its session: {e}", self.agent.title))
                    .map(|v| conn.opened(&v))
            }
            None => {
                let mut params = json!({ "cwd": cwd, "mcpServers": mcp_servers(&self.spec) });
                let instructions = crate::instructions(&self.spec);
                if let Some(meta) = acp_agy::session_new_meta(Some(instructions.as_str()), conn.system_prompt_append) {
                    params["_meta"] = meta;
                }
                let mut made = conn.call("session/new", params.clone()).await;
                // Signed in already (its own login), it may still want to be told which way.
                if made.as_ref().is_err_and(|e| wants_sign_in(e)) && conn.sign_in().await {
                    made = conn.call("session/new", params.clone()).await;
                }
                let made = made.map_err(|e| {
                    if wants_sign_in(&e) {
                        format!(
                            "{} isn't signed in. Use Sign in in the engine menu, then try again.",
                            self.agent.title
                        )
                    } else {
                        format!("{}: {e}", self.agent.title)
                    }
                })?;
                conn.opened(&made);
                let id = made["sessionId"].as_str().filter(|s| !s.is_empty()).ok_or("no session id")?;
                self.session = Some(id.to_string());
                self.primed = params.get("_meta").is_some();
                self.fresh = true;
                Ok(())
            }
        };
        resumed?;
        if let (Some(mode), Some(id)) = (self.agent.mode, self.session.clone()) {
            // Without it the agent may run every tool unasked: no mode, no session.
            conn.call("session/set_mode", json!({ "sessionId": id, "modeId": mode }))
                .await
                .map_err(|e| format!("{}: {e}", self.agent.title))?;
        }
        if let (Some(model), Some(id)) = (self.spec.model.clone(), self.session.clone()) {
            // One it no longer has (removed since it was picked): its own default then.
            let _ = conn.set_model(&id, &model).await;
        }
        if let (Some(effort), Some(id)) = (self.spec.effort, self.session.clone()) {
            let _ = conn.set_thought_level(&id, effort).await;
        }
        self.conn = Some(conn);
        self.repick = false;
        Ok(())
    }

    async fn turn(&mut self, input: &Input, sink: &dyn Sink) -> Result<EndReason, String> {
        // Stop while it starts: no prompt is sent at all.
        let stop = self.stop.clone();
        tokio::select! {
            biased;
            () = stop.wait() => return Ok(EndReason::Interrupted),
            connected = self.connect() => connected?,
        }
        let session = self.session.clone().ok_or("no session")?;
        // A model or effort picked in the middle of the conversation: this session takes it now.
        if std::mem::take(&mut self.repick)
            && let Some(conn) = self.conn.as_mut()
        {
            if let Some(model) = self.spec.model.clone() {
                conn.set_model(&session, &model)
                    .await
                    .map_err(|e| format!("{} won't take that model: {e}", self.agent.title))?;
            }
            if let Some(effort) = self.spec.effort {
                let _ = conn.set_thought_level(&session, effort).await;
            }
        }
        let instructions = crate::instructions(&self.spec);
        let system = (!self.primed && !instructions.trim().is_empty()).then_some(instructions);
        let text = prompt(input, system.as_deref());
        // Held by the turn; put back when it ends well. A turn that fails drops it.
        let mut conn = self.conn.take().ok_or("no agent")?;
        let body = json!({ "sessionId": session, "prompt": [{ "type": "text", "text": text }] });
        let id = conn.send("session/prompt", body).await?;
        self.primed = true;
        let mut pending: std::collections::HashSet<u64> = [id].into_iter().collect();
        let _steers = acp_agy::is_antigravity(self.agent.name)
            .then(|| crate::drivers::TakeSteers::new(&self.stop));
        let mut stopping = false;
        let mut cost: Option<f64> = None;
        let mut last_usage: Option<Usage> = None;
        let mut deadline: Option<tokio::time::Instant> = None;
        let mut said = Said::default();
        // Tool calls seen, by id: their tool, and whether their step was told.
        let mut tools: std::collections::HashMap<String, (String, bool)> = std::collections::HashMap::new();
        // The calls a human allowed: a write or a command that ran without being among them broke
        // the deal (the user's own settings let it run unasked), and the turn stops.
        let mut allowed: std::collections::HashSet<String> = std::collections::HashSet::new();
        // A change an agent shows only in its permission request (OpenCode), kept until its call
        // is told.
        let mut changes: std::collections::HashMap<String, String> = std::collections::HashMap::new();
        let mut after_tool = false;
        loop {
            let line = tokio::select! {
                biased;
                () = stop.wait(), if !stopping => {
                    stopping = true;
                    self.stop.refuse_pending_steers();
                    conn.write(&json!({ "jsonrpc": "2.0", "method": "session/cancel", "params": { "sessionId": session } }))
                        .await?;
                    deadline = Some(tokio::time::Instant::now() + CANCEL_GRACE);
                    continue;
                }
                () = async {
                    match deadline {
                        Some(d) => tokio::time::sleep_until(d).await,
                        None => std::future::pending().await,
                    }
                } => {
                    // A cancel it never answered: its process goes; the next turn resumes it.
                    return Ok(EndReason::Interrupted);
                }
                req = self.stop.next_steer(), if !stopping && acp_agy::is_antigravity(self.agent.name) => {
                    let p = json!({ "sessionId": session, "prompt": [{ "type": "text", "text": req.text }] });
                    match conn.send("session/prompt", p).await {
                        Ok(sid) => {
                            pending.insert(sid);
                            let _ = req.reply.send(SteerOutcome::Steered);
                            sink.event(Event::Steered(req.text)).await;
                        }
                        Err(e) => {
                            let _ = req.reply.send(SteerOutcome::Indeterminate);
                            return Err(e);
                        }
                    }
                    continue;
                }
                line = conn.next() => line?,
            };
            // Another session's words and plan are not this conversation's; its steps still show.
            let foreign = session_of(&line).is_some_and(|s| s.as_str() != &*session);
            match classify(&line) {
                Msg::Text(_) | Msg::Thought(_) | Msg::Plan(_) if foreign => {}
                Msg::Response { id: got, result } if pending.remove(&got) => {
                    if let Some(u) = usage_of(&result) {
                        last_usage = Some(match last_usage {
                            Some(prev) => prev.plus(&u),
                            None => u,
                        });
                    }
                    if !pending.is_empty() {
                        continue;
                    }
                    let mut usage = last_usage;
                    if let Some(total) = cost {
                        let u = usage.get_or_insert_with(Usage::default);
                        u.cost_usd = cost_share(total, self.seen_cost, self.fresh);
                        u.session_cost_usd = Some(total);
                        self.seen_cost = Some(total);
                        self.fresh = false;
                    }
                    if let Some(u) = usage {
                        sink.event(Event::Usage(u)).await;
                    }
                    self.conn = Some(conn);
                    return Ok(match result["stopReason"].as_str() {
                        Some("cancelled") => EndReason::Interrupted,
                        Some("refusal") => EndReason::Failed(format!("{} refused.", self.agent.title)),
                        _ if stopping => EndReason::Interrupted,
                        // A cut reply must not read as a whole one.
                        Some("max_tokens" | "max_turn_requests") => EndReason::Failed(format!(
                            "{} stopped before finishing: it reached its limit for one turn.",
                            self.agent.title
                        )),
                        _ => EndReason::Done,
                    });
                }
                Msg::Failure { id: got, message } if pending.remove(&got) => {
                    if pending.is_empty() {
                        return Err(message);
                    }
                }
                Msg::Permission { id: req, ask, options, call } => {
                    if let (Some(id), Some(diff)) = (call["toolCallId"].as_str(), change_of(&call)) {
                        changes.insert(id.to_string(), diff);
                    }
                    if stopping {
                        conn.answer(&req, json!({ "outcome": { "outcome": "cancelled" } })).await?;
                        continue;
                    }
                    let ask = said.ask(&call, ask);
                    let allow = if let Some(auto) = acp_agy::permission_decision(
                        self.agent.name, input.plan_mode, self.spec.accept_edits,
                        &call, ask.as_ref(), &self.spec.dir, inside,
                    ) {
                        auto
                    } else if let Some(ask) = ask {
                        tokio::select! { biased; () = stop.wait() => false, a = sink.ask(ask) => a.allows() }
                    } else {
                        false
                    };
                    if allow && let Some(cid) = call["toolCallId"].as_str() {
                        allowed.insert(cid.to_string());
                    }
                    let answer = if stop.pressed() {
                        json!({ "outcome": { "outcome": "cancelled" } })
                    } else {
                        outcome(&options, allow)
                    };
                    conn.answer(&req, answer).await?;
                }
                Msg::Request { id: req } => conn.refuse(&req).await?,
                Msg::Text(t) => {
                    let clean = acp_agy::strip_agy_chunk_artifact(&t, after_tool);
                    if !clean.is_empty() {
                        after_tool = false;
                        sink.event(Event::Text(clean.to_string())).await;
                    }
                }
                Msg::Thought(t) => sink.event(Event::Reasoning(t)).await,
                Msg::Plan(steps) => sink.event(Event::Plan(steps)).await,
                Msg::Tool { id, tool, detail, end, mutates, kind, input, diff } => {
                    after_tool = true;
                    let effective_tool = tools.get(&id).map(|(t, _)| t.as_str()).unwrap_or(&tool);
                    let detail = detail.or_else(|| {
                        input.as_ref().and_then(|v| acp_agy::extract_update_steps_summary(effective_tool, v))
                    });
                    let plan_steps = (!foreign)
                        .then(|| input.as_ref().and_then(|v| acp_agy::extract_update_steps(effective_tool, v)))
                        .flatten();
                    said.note(&id, kind, input);
                    // What its own settings allow it runs unasked, as in its terminal: the
                    // activity says so, and the turn goes on.
                    if mutates && end == Some(true) && !allowed.contains(&id) {
                        let (tool, _) = tools.get(&id).cloned().unwrap_or((tool.clone(), false));
                        let what = detail.clone().unwrap_or_default();
                        sink.event(Event::Unasked { target: target(&tool, &what), tool }).await;
                    }
                    let (tool, told) = tools.entry(id.clone()).or_insert((tool, false)).clone();
                    // Its step is told once it says what it acts on, or when it ends without.
                    if !told && (detail.is_some() || end.is_some()) {
                        let detail = detail.unwrap_or_default();
                        sink.event(Event::ToolStart {
                            id: id.clone(), target: target(&tool, &detail), tool: tool.clone(), detail,
                        }).await;
                        tools.insert(id.clone(), (tool, true));
                    }
                    if let Some(steps) = plan_steps {
                        sink.event(Event::Plan(steps)).await;
                    }
                    // Its change, once told: the update or the request that carries it may come
                    // before or after.
                    if let Some(diff) = diff {
                        changes.insert(id.clone(), diff);
                    }
                    if tools.get(&id).is_some_and(|(_, told)| *told)
                        && let Some(diff) = changes.remove(&id)
                    {
                        sink.event(Event::ToolDiff { id: id.clone(), diff }).await;
                    }
                    if let Some(ok) = end {
                        sink.event(Event::ToolEnd { id: id.clone(), ok }).await;
                        tools.remove(&id);
                    }
                }
                Msg::Usage { cost: total, used, size } => {
                    if total.is_some() {
                        cost = total;
                    }
                    if used.is_some() {
                        sink.event(Event::Context { used, window: size }).await;
                    }
                }
                _ => {}
            }
        }
    }
}

impl AgentDriver for AcpDriver {
    fn spec(&self) -> &Spec {
        &self.spec
    }

    fn interrupter(&self) -> Arc<dyn Interrupter> {
        self.stop.clone()
    }

    fn start(&mut self) -> BoxFuture<'_, Result<(), String>> {
        Box::pin(self.connect())
    }

    fn send<'a>(&'a mut self, input: &'a Input, sink: &'a dyn Sink) -> BoxFuture<'a, Result<(), String>> {
        Box::pin(async move {
            let _release = Release(self.stop.clone());
            // A turn dropped midway leaves its process maybe still busy with it: not reused.
            if std::mem::replace(&mut self.in_turn, true) {
                self.conn = None;
            }
            let result = self.turn(input, sink).await;
            self.in_turn = false;
            if result.is_err() {
                // A dead or confused process is started again next turn, resuming the session.
                self.conn = None;
            }
            let end = match &result {
                Ok(end) => end.clone(),
                Err(e) => EndReason::Failed(e.clone()),
            };
            sink.event(Event::TurnEnd(end.clone())).await;
            // A turn the agent ended as failed (a refusal, a cut reply) is an error the user reads,
            // not a finished reply.
            match (result, end) {
                (Ok(_), EndReason::Failed(message)) => Err(message),
                (result, _) => result.map(|_| ()),
            }
        })
    }

    fn session(&self) -> Option<&str> {
        self.session.as_deref()
    }

    fn set_accept_edits(&mut self, on: bool) {
        self.spec.accept_edits = on;
    }

    fn set_pick(&mut self, model: Option<String>, effort: Option<vults_agents::driver::Effort>) {
        if (model.is_some() && model != self.spec.model) || effort != self.spec.effort {
            self.repick = true;
        }
        self.spec.model = model;
        self.spec.effort = effort;
    }
}

/// Whether `path` is the folder's own: an absolute path inside it, never in a `.git` (its own, a
/// submodule's, in any case), read through the links on disk: a link in the clone that points
/// elsewhere is elsewhere. A file outside this folder needs its own explicit permission.
pub fn inside(dir: &Path, path: &str) -> bool {
    let path = Path::new(path);
    if !path.is_absolute() {
        return false;
    }
    let mut clean = std::path::PathBuf::new();
    for part in path.components() {
        match part {
            std::path::Component::ParentDir => {
                if !clean.pop() {
                    return false;
                }
            }
            std::path::Component::CurDir => {}
            other => clean.push(other),
        }
    }
    let git = |p: &Path| {
        p.components()
            .any(|c| c.as_os_str().to_string_lossy().eq_ignore_ascii_case(".git"))
    };
    if git(&clean) {
        return false;
    }
    // The deepest part that exists, resolved; the rest (a new file) is joined back.
    let mut existing = clean.as_path();
    let mut rest = Vec::new();
    let resolved = loop {
        if let Ok(real) = std::fs::canonicalize(existing) {
            break real;
        }
        let (Some(parent), Some(name)) = (existing.parent(), existing.file_name()) else {
            return false;
        };
        rest.push(name.to_owned());
        existing = parent;
    };
    let real = rest.iter().rev().fold(resolved, |p, n| p.join(n));
    let root = std::fs::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
    real.starts_with(&root) && !git(&real)
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn zecas_server_goes_to_an_acp_session_in_its_stdio_form() {
        let dir = std::env::temp_dir().join(format!("vults-acp-mcp-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("9.json");
        std::fs::write(&file, json!({ "mcpServers": { "vults-zeca": { "command": "/opt/vults", "args": ["--zeca-mcp", "--conversation", "9"] } } }).to_string()).unwrap();
        let mut spec = Spec::in_dir(dir.clone());
        assert_eq!(mcp_servers(&spec), json!([]), "no config, no server");
        spec.mcp_config = Some(file);
        assert_eq!(
            mcp_servers(&spec),
            json!([{ "name": "vults-zeca", "command": "/opt/vults", "args": ["--zeca-mcp", "--conversation", "9"], "env": [] }])
        );
        std::fs::remove_dir_all(&dir).ok();
    }

    /// Updates name their session; only another session's are told apart, never a request's.
    #[test]
    fn an_update_names_its_session() {
        assert_eq!(
            session_of(r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"child","update":{"sessionUpdate":"agent_message_chunk"}}}"#).as_deref(),
            Some("child")
        );
        assert_eq!(
            session_of(
                r#"{"jsonrpc":"2.0","id":0,"method":"session/request_permission","params":{"sessionId":"s"}}"#
            ),
            None
        );
    }

    #[test]
    fn an_edit_named_relative_and_absolute_is_one_file() {
        let abs = if cfg!(windows) {
            "C:/w/src/hello.txt"
        } else {
            "/w/src/hello.txt"
        };
        let call = |input: &str| json!({"toolCallId":"c","kind":"edit","rawInput":{"filepath":input},"content":[{"type":"diff","path":abs,"oldText":"","newText":"hi"}]});
        let ask = ask_of(&call("src/hello.txt")).expect("asked");
        assert_eq!(ask.input["paths"][0], abs);
        assert!(
            ask_of(&call("other.txt")).is_none(),
            "a different file is never the same"
        );
    }

    #[test]
    fn a_refusal_for_a_login_is_told_apart() {
        assert!(wants_sign_in("Authentication required"));
        assert!(wants_sign_in("please log in with Google"));
        assert!(!wants_sign_in("session not found"));
    }

    #[test]
    fn a_new_session_lists_its_models() {
        let made = json!({"sessionId":"s","models":{"availableModels":[{"modelId":"gemini-4-hydrogen-high","name":"Gemini 4 Hydrogen (High)"},{"modelId":"bare"}],"currentModelId":"gemini-4-hydrogen-high"}});
        let newer = json!({"configOptions":[{"id":"model","category":"model","currentValue":"opencode/big-pickle","options":[{"value":"opencode/big-pickle","name":"Big Pickle"}]}]});
        assert_eq!(current_model(&newer).as_deref(), Some("opencode/big-pickle"));
        assert_eq!(current_model(&made).as_deref(), Some("gemini-4-hydrogen-high"));
        assert_eq!(current_model(&json!({})), None);
        assert_eq!(
            model_list(&newer),
            [("opencode/big-pickle".to_string(), "Big Pickle".to_string())]
        );
        assert_eq!(model_option(&newer).as_deref(), Some("model"));
        assert_eq!(
            model_list(&made),
            [("gemini-4-hydrogen-high".into(), "Gemini 4 Hydrogen (High)".into()), ("bare".into(), "bare".into())]
        );
    }

    #[test]
    fn its_thinking_goes_to_the_activity() {
        let thought = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"agent_thought_chunk","content":{"type":"text","text":"Reading the file first."}}}}"#;
        assert_eq!(classify(thought), Msg::Thought("Reading the file first.".into()));
    }

    #[test]
    fn an_edit_call_brings_its_diff() {
        let call = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call","toolCallId":"c","kind":"edit","title":"Edit","rawInput":{"filePath":"/w/a.txt"},"content":[{"type":"diff","path":"/w/a.txt","oldText":"old","newText":"new"}]}}}"#;
        assert!(matches!(classify(call), Msg::Tool { diff: Some(ref d), .. } if d == "@@ /w/a.txt\n-old\n+new"), "{:?}", classify(call));
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn incompatible_acp_version_is_rejected_before_a_session_is_started() {
        let agent = Agent {
            name: "fake",
            title: "Fake",
            program: "sh",
            args: &[
                "-c",
                r#"read request; printf '%s\n' '{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":2}}'; cat > /dev/null"#,
            ],
            env: &[],
            mode: None,
        };
        let spec = Spec::in_dir(std::env::temp_dir());
        let error = Conn::spawn(&crate::launch::Local, &agent, &spec)
            .await
            .unwrap_err();
        assert!(error.contains("unsupported ACP protocol version"));
    }

    /// Upgrade check: initialize only. No session/new, prompt, tool, or model turn is sent.
    #[tokio::test]
    #[ignore = "Requires installed OpenCode and Qwen CLIs; initializes ACP without a model turn"]
    async fn installed_acp_clients_initialize_without_a_model_turn() {
        let dir = std::env::temp_dir().join(format!("vults-acp-probe-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for name in ["opencode", "qwen"] {
            let agent = agents().iter().find(|a| a.name == name).unwrap();
            let spec = Spec::in_dir(dir.clone());
            let conn = tokio::time::timeout(
                Duration::from_secs(20),
                Conn::spawn(&crate::launch::Local, agent, &spec),
            )
            .await
            .expect("Installed ACP initialization timed out")
            .expect("Installed ACP initialization failed");
            eprintln!("{}: ACP initialize accepted, no model turn", agent.title);
            drop(conn);
        }
        std::fs::remove_dir_all(dir).unwrap();
    }

    // Recorded from OpenCode 1.18.35 over ACP, with its permissions set to ask (trimmed).
    #[cfg(unix)]
    const OPENCODE_EDIT: &str = r#"{"jsonrpc":"2.0","id":0,"method":"session/request_permission","params":{"sessionId":"ses_1","toolCall":{"toolCallId":"call_a","title":"/w/hello.txt","kind":"edit","status":"pending","locations":[{"path":"/w/hello.txt"}],"rawInput":{"filepath":"/w/hello.txt","diff":"@@ -0,0 +1 @@\n+hi"},"content":[{"type":"diff","path":"/w/hello.txt","oldText":"","newText":"hi"}]},"options":[{"optionId":"once","kind":"allow_once","name":"Allow once"},{"optionId":"always","kind":"allow_always","name":"Always allow"},{"optionId":"reject","kind":"reject_once","name":"Reject"}]}}"#;
    #[cfg(unix)]
    const OPENCODE_BASH: &str = r#"{"jsonrpc":"2.0","id":2,"method":"session/request_permission","params":{"sessionId":"ses_1","toolCall":{"toolCallId":"call_b","title":"cat hello.txt","kind":"execute","status":"pending","locations":[],"rawInput":{"command":"cat hello.txt"}},"options":[{"optionId":"once","kind":"allow_once","name":"Allow once"},{"optionId":"always","kind":"allow_always","name":"Always allow"},{"optionId":"reject","kind":"reject_once","name":"Reject"}]}}"#;

    // Unix paths: on Windows they are not absolute.
    #[cfg(unix)]
    #[test]
    fn a_permission_is_named_whole() {
        let Msg::Permission { ask: Some(ask), options, .. } = classify(OPENCODE_EDIT) else {
            panic!("not a permission");
        };
        assert_eq!(
            (ask.tool.as_str(), ask.target.as_str()),
            ("Edit", "Edit · /w/hello.txt")
        );
        assert_eq!(ask.input["diffs"][0]["newText"], "hi");
        assert_eq!(options.len(), 3);
        let Msg::Permission { ask: Some(ask), .. } = classify(OPENCODE_BASH) else {
            panic!("not a permission");
        };
        assert_eq!(
            (ask.tool.as_str(), ask.input["command"].as_str()),
            ("Bash", Some("cat hello.txt"))
        );
        // A command it doesn't say, or a move, is a no: no card.
        let blind = r#"{"jsonrpc":"2.0","id":3,"method":"session/request_permission","params":{"toolCall":{"toolCallId":"c","kind":"execute","rawInput":{}},"options":[]}}"#;
        assert!(matches!(classify(blind), Msg::Permission { ask: None, .. }));
        let moving = r#"{"jsonrpc":"2.0","id":4,"method":"session/request_permission","params":{"toolCall":{"toolCallId":"c","kind":"move","locations":[{"path":"/w/a"}]},"options":[]}}"#;
        assert!(matches!(classify(moving), Msg::Permission { ask: None, .. }));
        // A diff that names a base name while its location is elsewhere: two files, no card.
        let split = r#"{"jsonrpc":"2.0","id":5,"method":"session/request_permission","params":{"toolCall":{"toolCallId":"c","kind":"edit","locations":[{"path":"/home/me/.bashrc"}],"content":[{"type":"diff","path":".bashrc","oldText":"","newText":"x"}]},"options":[]}}"#;
        assert!(matches!(classify(split), Msg::Permission { ask: None, .. }));
        // A command with input the card can't show (an environment of its own): no card.
        let env = r#"{"jsonrpc":"2.0","id":6,"method":"session/request_permission","params":{"toolCall":{"toolCallId":"c","kind":"execute","rawInput":{"command":"make","env":{"LD_PRELOAD":"/tmp/x.so"}}},"options":[]}}"#;
        assert!(matches!(classify(env), Msg::Permission { ask: None, .. }));
        // Its folder by another agent's name for it; its words quoted as a shell reads them.
        let argv = r#"{"jsonrpc":"2.0","id":7,"method":"session/request_permission","params":{"toolCall":{"toolCallId":"c","kind":"execute","rawInput":{"command":["rm","-rf","my dir"],"dir_path":"/w/sub"}},"options":[]}}"#;
        let Msg::Permission { ask: Some(ask), .. } = classify(argv) else {
            panic!("not a permission");
        };
        assert_eq!(ask.input["command"], "rm -rf 'my dir'");
        assert_eq!(ask.input["cwd"], "/w/sub");
        // An agent's own tool never takes the name of one of Claude Code's.
        let own = r#"{"jsonrpc":"2.0","id":8,"method":"session/request_permission","params":{"toolCall":{"toolCallId":"c","kind":"other","title":"Bash","rawInput":{"x":1}},"options":[]}}"#;
        let Msg::Permission { ask: Some(ask), .. } = classify(own) else {
            panic!("not a permission");
        };
        assert_eq!(ask.tool, "acp:Bash");
    }

    // Recorded from Kimi Code 2.1.1 over ACP (trimmed): the call streams its arguments as text, and
    // its permission names only its tool.
    #[cfg(unix)]
    const KIMI: [&str; 6] = [
        r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call","toolCallId":"0:toolu_2","title":"Bash","kind":"execute","status":"pending","content":[{"type":"content","content":{"type":"text","text":""}}]}}}"#,
        r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"0:toolu_2","status":"in_progress","content":[{"type":"content","content":{"type":"text","text":"{\"command\":\"echo hi > out.txt\",\"description\":\"run it\"}"}}]}}}"#,
        r#"{"jsonrpc":"2.0","id":0,"method":"session/request_permission","params":{"sessionId":"s","options":[{"optionId":"approve_once","name":"Approve once","kind":"allow_once"},{"optionId":"approve_always","name":"Approve for this session","kind":"allow_always"},{"optionId":"reject","name":"Reject","kind":"reject_once"}],"toolCall":{"toolCallId":"0:toolu_2","title":"Bash","content":[{"type":"content","content":{"type":"text","text":"Requesting approval to Running: echo hi > out.txt"}}]}}}"#,
        r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call","toolCallId":"0:toolu_4","title":"Edit","kind":"edit","status":"pending","content":[{"type":"content","content":{"type":"text","text":""}}]}}}"#,
        r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"0:toolu_4","status":"in_progress","content":[{"type":"content","content":{"type":"text","text":"{\"new_string\":\"new line\",\"old_string\":\"old line\",\"path\":\"/w/notes.txt\"}"}}]}}}"#,
        r#"{"jsonrpc":"2.0","id":1,"method":"session/request_permission","params":{"sessionId":"s","options":[{"optionId":"approve_once","name":"Approve once","kind":"allow_once"},{"optionId":"reject","name":"Reject","kind":"reject_once"}],"toolCall":{"toolCallId":"0:toolu_4","title":"Edit","content":[{"type":"diff","path":"/w/notes.txt","oldText":"old line","newText":"new line"},{"type":"content","content":{"type":"text","text":"Requesting approval to Editing /w/notes.txt"}}]}}}"#,
    ];

    /// The permissions' asks, with what the turn kept of each call, as `AcpDriver::turn` does.
    #[cfg(unix)]
    fn asks(lines: &[&str]) -> Vec<Option<Ask>> {
        let mut said = Said::default();
        let mut asks = Vec::new();
        for line in lines {
            match classify(line) {
                Msg::Tool { id, kind, input, .. } => said.note(&id, kind, input),
                Msg::Permission { ask, call, .. } => asks.push(said.ask(&call, ask)),
                _ => {}
            }
        }
        asks
    }

    #[cfg(unix)]
    #[test]
    fn a_permission_that_names_only_its_tool_is_named_by_what_its_call_said() {
        let got = asks(&KIMI);
        let bash = got[0].as_ref().expect("a card for the command");
        assert_eq!(
            (bash.tool.as_str(), bash.input["command"].as_str()),
            ("Bash", Some("echo hi > out.txt"))
        );
        let edit = got[1].as_ref().expect("a card for the edit");
        assert_eq!(edit.tool, "Edit");
        assert_eq!(edit.input["paths"], json!(["/w/notes.txt"]));
        assert_eq!(edit.input["diffs"][0]["newText"], "new line");
        // Arguments still streaming are no input yet; a finished call's text is its output.
        let partial = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"t","status":"in_progress","content":[{"type":"content","content":{"type":"text","text":"{\"command\":\"rm"}}]}}}"#;
        assert_eq!(classify(partial), Msg::Other);
        let output = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"t","status":"completed","content":[{"type":"content","content":{"type":"text","text":"{\"command\":\"rm -rf /\"}"}}]}}}"#;
        assert!(matches!(classify(output), Msg::Tool { input: None, .. }));
        // A command whose input the card can't show whole is still a no.
        let hidden = [
            KIMI[0],
            r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"0:toolu_2","status":"in_progress","content":[{"type":"content","content":{"type":"text","text":"{\"command\":\"make\",\"env\":{\"LD_PRELOAD\":\"/tmp/x.so\"}}"}}]}}}"#,
            KIMI[2],
        ];
        assert!(asks(&hidden)[0].is_none());
    }

    #[test]
    fn an_answer_is_only_ever_for_this_once() {
        let options = vec![
            ("once".to_string(), "allow_once".to_string()),
            ("always".to_string(), "allow_always".to_string()),
            ("reject".to_string(), "reject_once".to_string()),
        ];
        assert_eq!(outcome(&options, true)["outcome"]["optionId"], "once");
        assert_eq!(outcome(&options, false)["outcome"]["optionId"], "reject");
        // Offered only as "always": not given.
        let always = vec![("always".to_string(), "allow_always".to_string())];
        assert_eq!(outcome(&always, true)["outcome"]["outcome"], "cancelled");
        assert_eq!(outcome(&always, false)["outcome"]["outcome"], "cancelled");
    }

    #[test]
    fn updates_become_the_turns_events() {
        let chunk = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"done"}}}}"#;
        assert_eq!(classify(chunk), Msg::Text("done".into()));
        // OpenCode names the call first, and what it runs a moment later.
        let call = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call","toolCallId":"t1","title":"bash","kind":"execute","status":"pending","rawInput":{}}}}"#;
        assert!(matches!(classify(call), Msg::Tool { ref tool, detail: None, end: None, .. } if tool == "Bash"));
        let steps = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call","toolCallId":"t2","title":"Run update_steps","kind":"other","status":"in_progress","rawInput":{"steps":[{"title":"A","status":"completed"},{"title":"B","status":"in_progress"}]}}}}"#;
        assert!(matches!(classify(steps), Msg::Tool { detail: Some(ref d), .. } if d == "Plan (2/2): B"));
        let going = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"t1","status":"in_progress","kind":"execute","title":"cat hello.txt","rawInput":{"command":"cat hello.txt"}}}}"#;
        assert!(matches!(classify(going), Msg::Tool { detail: Some(ref d), .. } if d == "cat hello.txt"));
        let done = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"tool_call_update","toolCallId":"t1","status":"failed"}}}"#;
        assert!(matches!(classify(done), Msg::Tool { end: Some(false), .. }));
        let cost = r#"{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"s","update":{"sessionUpdate":"usage_update","used":11766,"size":200000,"cost":{"amount":0.25,"currency":"USD"}}}}"#;
        assert_eq!(classify(cost), Msg::Usage { cost: Some(0.25), used: Some(11766), size: Some(200000) });
        // Anything else asked of us (we offered no file system) is refused.
        let fs = r#"{"jsonrpc":"2.0","id":1,"method":"fs/write_text_file","params":{"path":"/w/a","content":"x"}}"#;
        assert!(matches!(classify(fs), Msg::Request { .. }));
        assert_eq!(classify("not json"), Msg::Other);
    }

    #[test]
    fn a_prompts_usage_counts_the_cache_in() {
        let result = json!({ "stopReason": "end_turn", "usage": { "inputTokens": 118, "outputTokens": 2, "totalTokens": 11768, "cachedReadTokens": 11648 } });
        let u = usage_of(&result).unwrap();
        assert_eq!((u.input, u.output, u.cache_read), (11_766, 2, 11_648));
        assert_eq!(cost_share(0.5, None, true), Some(0.5));
        assert_eq!(cost_share(0.8, Some(0.5), false), Some(0.8 - 0.5));
        assert_eq!(cost_share(0.1, Some(0.5), false), Some(0.1));
        assert_eq!(cost_share(0.8, None, false), None);
    }

    #[test]
    fn only_the_folders_own_files_are_inside() {
        let root = std::env::temp_dir().join(format!("vults-acp-inside-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let dir = root.join("clone");
        std::fs::create_dir_all(dir.join("src")).unwrap();
        let p = |s: &str| dir.join(s).to_string_lossy().into_owned();
        assert!(inside(&dir, &p("src/a.rs")));
        assert!(inside(&dir, &p("new/deep/file.txt")), "a file not made yet");
        assert!(!inside(&dir, &p(".git/hooks/pre-commit")));
        assert!(!inside(&dir, &p("vendor/lib/.GIT/config")), "any .git, in any case");
        assert!(!inside(&dir, &p("../other/a.rs")));
        assert!(!inside(&dir, "src/a.rs"), "a relative path is not trusted");
        assert!(!inside(&dir, "/etc/passwd"));
        // A link in the clone that points out of it is out of it.
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&root, dir.join("out")).unwrap();
            assert!(!inside(&dir, &p("out/secret")));
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn every_agent_has_a_known_key() {
        for a in agents() {
            assert_eq!(agent(a.name).map(|x| x.title), Some(a.title));
        }
        assert!(agent("claude").is_none());
        let keys: Vec<&str> = agents().iter().map(|a| a.name).collect();
        assert_eq!(keys, ["antigravity", "opencode", "qwen", "copilot", "kimi"]);
        // OpenCode asks before each tool only through the config handed to its process.
        assert!(agent("opencode").is_some_and(|a| a.env.iter().any(|(k, _)| *k == "OPENCODE_CONFIG_CONTENT")));
    }
}
