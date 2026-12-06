//! How the app runs an agent itself, whatever the agent: what
//! to run it with (a [`Spec`]), a turn, and a way to interrupt it while the turn runs. Today the
//! chat's Claude Code and Codex, `/continue`, and ACP agents (W10). No runtime here (this crate is in the Core layer): futures are boxed, and whoever runs a
//! driver brings the runtime and a [`Sink`].

use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// One turn for an agent: the user's words and the files they dropped (already in our inbox).
#[derive(Debug, Clone, Default)]
pub struct Input {
    pub text: String,
    pub files: Vec<PathBuf>,
    /// What the app tells the model before the words, each turn (M2's `<today>`, `<flock>`,
    /// `<memories>`): never shown as the user's.
    pub context: Option<String>,
    /// Run this turn in read-only plan mode when the driver supports it (`ChatCaps::plan_mode`).
    pub plan_mode: bool,
}

/// What a turn cost, as the agent reported it: a field it did not report stays 0 (or none).
#[derive(Serialize, Debug, Clone, PartialEq, Default)]
pub struct Usage {
    pub model: Option<String>,
    /// Every input token, the cached ones included (OpenTelemetry's `gen_ai.usage.input_tokens`).
    pub input: u64,
    pub output: u64,
    /// Input tokens read from the provider's prompt cache.
    pub cache_read: u64,
    /// Input tokens written to it.
    pub cache_write: u64,
    /// Only when the agent says (Claude Code does); never guessed from a price list.
    pub cost_usd: Option<f64>,
    /// What the whole session has cost so far, when the agent keeps a running total (Claude Code
    /// does, a resumed session included): a ledger counts only what it grew by since it last saw
    /// it.
    pub session_cost_usd: Option<f64>,
}

impl Usage {
    /// Two calls of one turn together (a tool loop's steps); the model is the later one's.
    pub fn plus(&self, other: &Usage) -> Usage {
        Usage {
            model: other.model.clone().or_else(|| self.model.clone()),
            input: self.input + other.input,
            output: self.output + other.output,
            cache_read: self.cache_read + other.cache_read,
            cache_write: self.cache_write + other.cache_write,
            cost_usd: match (self.cost_usd, other.cost_usd) {
                (None, None) => None,
                (a, b) => Some(a.unwrap_or(0.0) + b.unwrap_or(0.0)),
            },
            session_cost_usd: other.session_cost_usd.or(self.session_cost_usd),
        }
    }

    /// Anthropic's `usage` object (the Messages API and Claude Code's `result`). Its `input_tokens`
    /// leaves the cached ones out: they are added back, as every other engine counts them.
    pub fn anthropic(v: &Value) -> Self {
        let n = |k: &str| v[k].as_u64().unwrap_or(0);
        let (read, write) = (n("cache_read_input_tokens"), n("cache_creation_input_tokens"));
        Self {
            input: n("input_tokens") + read + write,
            output: n("output_tokens"),
            cache_read: read,
            cache_write: write,
            ..Self::default()
        }
    }

    /// What `self` has beyond `earlier` (tokens never go below zero).
    pub fn minus(&self, earlier: &Self) -> Self {
        Self {
            model: self.model.clone(),
            input: self.input.saturating_sub(earlier.input),
            output: self.output.saturating_sub(earlier.output),
            cache_read: self.cache_read.saturating_sub(earlier.cache_read),
            cache_write: self.cache_write.saturating_sub(earlier.cache_write),
            cost_usd: self.cost_usd,
            session_cost_usd: self.session_cost_usd,
        }
    }

    pub fn is_empty(&self) -> bool {
        self.input == 0 && self.output == 0 && self.cost_usd.is_none()
    }
}

/// How hard the agent thinks, in the words Claude Code and Codex share.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Effort {
    Low,
    Medium,
    High,
    XHigh,
    Max,
}

impl Effort {
    pub const ALL: [Effort; 5] = [Self::Low, Self::Medium, Self::High, Self::XHigh, Self::Max];

    pub fn name(self) -> &'static str {
        match self {
            Self::Low => "low",
            Self::Medium => "medium",
            Self::High => "high",
            Self::XHigh => "xhigh",
            Self::Max => "max",
        }
    }

    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|e| e.name() == name)
    }
}

/// Which of the user's own settings the agent reads.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Settings {
    /// None: no hooks, no permission rules that skip asking, no MCP servers but ours.
    #[default]
    Isolated,
    /// The user's own (Z1's native mode): their `CLAUDE.md`, skills, MCPs, hooks and allow rules.
    /// Not the project's: `-p` skips Claude Code's folder trust prompt, so a cloned project's
    /// allow rules and hooks would apply unasked.
    User,
    /// The user's and the project's, for a folder the user already trusted in Claude Code
    /// ([`crate::claude_trusts`]): what `claude` reads there in a terminal.
    Project,
}

/// Where the agent's commands run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Sandbox {
    /// As the CLI itself sets it (Codex: writes inside the folder only).
    #[default]
    None,
    /// The CLI's own sandbox for every command: Claude Code's (bubblewrap on Linux), which
    /// must start or the run fails, and still asks before each command; Codex's `workspace-write`.
    Native,
}

/// Who the agent is in this run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Role {
    /// Zeca's chat: his persona first, then `system_append`.
    #[default]
    Chat,
    /// A continued session: none of Zeca's persona; `system_append` is its whole brief.
    Worker,
    /// An isolated specialist: only its pinned brief and host-scoped tools, without companion context.
    Specialist,
}

/// One MCP server as a command of the machine the agent runs on: no variable and no secret, so
/// it may stand on a command line.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct McpServer {
    pub name: String,
    pub command: String,
    pub args: Vec<String>,
}

/// A pinned skill an engine may load on demand (SPEC-7b): `name` is lowercase, digits and `-`.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct SkillDoc {
    pub name: String,
    /// When to use it, as the model reads it to decide.
    pub description: String,
    pub content: String,
    /// Reference files beside its text, `(file name, text)`: a plain `.md` name each.
    pub files: Vec<(String, String)>,
    /// The library's folder of this skill, when it has one: a turn links to it instead of copying,
    /// so the skill lives in one place and an update reaches every specialist that pinned it.
    pub linked: Option<PathBuf>,
}

/// What an agent runs with: given when the driver is made, fixed for its conversation.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Spec {
    pub dir: PathBuf,
    /// App-owned persistent runtime state, separate from the user's CLI home.
    pub state_dir: Option<PathBuf>,
    /// More folders it may read and write besides `dir`.
    pub add_dirs: Vec<PathBuf>,
    /// None: the CLI's own default.
    pub model: Option<String>,
    pub effort: Option<Effort>,
    pub settings: Settings,
    /// Added to the process's environment (Z1: `VULTS_ZECA=1`, so the hook knows the chat).
    pub env: Vec<(String, String)>,
    /// An MCP config file for this process alone (M7); never a write to the agent's config.
    /// Both specialist CLIs accept the host relay; companion Codex keeps its own MCP setup.
    pub mcp_config: Option<PathBuf>,
    /// The servers `mcp_config` names, when that file is on another machine and so cannot be
    /// read here: what a CLI that takes its servers one by one (Codex, an ACP agent) is given.
    /// Empty on this computer, where the file itself is read.
    pub mcp_servers: Vec<McpServer>,
    /// Appended to the system prompt after the persona (M2's frozen context).
    pub system_append: Option<String>,
    pub sandbox: Sandbox,
    pub role: Role,
    /// The user chose full access: the agent runs in its own mode that asks nothing (Claude Code's
    /// `bypassPermissions`, Codex's `never` with no sandbox), so no request reaches a card.
    pub full_access: bool,
    /// The user chose Accept edits (`ChatAccess::AcceptEdits`): non-destructive file-edit tools
    /// inside the project folder run without asking when no deny/ask policy covers them.
    pub accept_edits: bool,
    /// A specialist's pinned skills, for an engine that loads them on demand (Claude Code on this
    /// computer); empty otherwise. `system_append` still holds them in full for every other.
    pub skills: Vec<SkillDoc>,
    /// The brief with an index of `skills` in place of their text, used where they load on demand.
    pub skills_brief: Option<String>,
    /// A plugin folder for this turn alone, of `skills` (Claude Code's `--plugin-dir`).
    pub plugin_dir: Option<PathBuf>,
}

impl Spec {
    pub fn in_dir(dir: PathBuf) -> Self {
        Self {
            dir,
            ..Self::default()
        }
    }
}

/// How a turn ended.
#[derive(Debug, Clone, PartialEq)]
pub enum EndReason {
    Done,
    /// Interrupted on purpose ([`Interrupter`]); the conversation goes on next turn.
    Interrupted,
    Failed(String),
}

/// What an agent says while a turn runs.
#[derive(Debug, Clone, PartialEq)]
pub enum Event {
    /// The running session's identity, before any tool can ask for a card.
    Session(String),
    /// More reply text.
    Text(String),
    /// Readable reasoning supplied by the provider, separate from the reply.
    Reasoning(String),
    /// What the turn cost; before the turn ends.
    Usage(Usage),
    /// A tool began; `id` pairs it with its [`Event::ToolEnd`]. `target` is what a card shows (cut),
    /// `detail` the whole command, path or query it acts on.
    ToolStart {
        id: String,
        tool: String,
        target: String,
        detail: String,
    },
    ToolEnd {
        id: String,
        ok: bool,
    },
    /// What a tool printed or returned, before its [`Event::ToolEnd`]: for the user to read only.
    ToolOutput {
        id: String,
        output: String,
    },
    /// The agent's plan as it stands: each step's words and its status (`pending`, `in_progress`
    /// or `completed`), the whole list each time.
    Plan(Vec<(String, String)>),
    /// A tool the agent ran without asking, as its own settings allow: told, never a stop.
    Unasked {
        tool: String,
        target: String,
    },
    /// How full the model's context is: the tokens its last request read, and its window, each
    /// when the agent says.
    Context {
        used: Option<u64>,
        window: Option<u64>,
    },
    /// The change an editing tool makes, as diff lines (`-`, `+`, ` `, `@@ path`): to read only.
    ToolDiff {
        id: String,
        diff: String,
    },
    /// Words the user sent while the turn ran reached the agent (X7): the reply so far ends here,
    /// and what the agent says next answers both.
    Steered(String),
    /// The turn is over: the last event of every turn that started.
    TurnEnd(EndReason),
}

/// A tool the agent wants to run: the card's tool and target as the agent names them, the whole
/// command when the target had to cut it, and the call's input as it sent it (for the card's
/// detail).
#[derive(Debug, Clone, PartialEq)]
pub struct Ask {
    pub id: String,
    pub tool: String,
    /// What the card shows.
    pub target: String,
    /// The whole command or path when `target` is cut: what an answer is bound to.
    pub full: Option<String>,
    pub input: Value,
}

/// A human's answer to an [`Ask`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Answer {
    Deny,
    Allow,
    /// Allow, and the same whole command again in this conversation (Z2): bound to `full` (or
    /// `target` when nothing was cut), gone when the conversation ends.
    AllowInConversation,
    /// Allow a proposed plan (`ExitPlanMode`), and switch the session to accept file edits.
    AllowAcceptingEdits,
    /// No, with the user's own words for the agent: why not, or what they chose for a question
    /// it asked. An agent that takes no words reads it as a plain no.
    Reply(String),
}

impl Answer {
    pub fn allows(&self) -> bool {
        matches!(
            self,
            Self::Allow | Self::AllowInConversation | Self::AllowAcceptingEdits
        )
    }

    /// The user's words that go with a no, if any.
    pub fn words(&self) -> Option<&str> {
        match self {
            Self::Reply(words) => Some(words),
            _ => None,
        }
    }
}

/// Where a driver reports, and asks. Whoever runs the driver implements it.
pub trait Sink: Send + Sync {
    fn event(&self, event: Event) -> BoxFuture<'_, ()>;
    /// Only a human's answer (rule 2); silence or a dropped card is [`Answer::Deny`].
    fn ask(&self, ask: Ask) -> BoxFuture<'_, Answer>;
}

/// Outcome of attempting to steer a message into an active turn.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SteerOutcome {
    /// The running driver confirmed/accepted the message into the active turn.
    Steered,
    /// No turn is running, the driver does not support mid-turn steer, or the turn cleanly
    /// rejected steering before any bytes were sent (safe to keep or re-queue).
    Refused,
    /// Bytes were written or a steer request was in flight when the pipe closed or the turn
    /// completed in a race: cannot prove whether the engine processed it (must never re-queue).
    Indeterminate,
}

/// Interrupts a driver's turn from outside it.
pub trait Interrupter: Send + Sync {
    /// Safe to call while a turn runs, and when none does; the driver stays usable, and the next
    /// turn resumes the same conversation. The turn ends with [`EndReason::Interrupted`].
    fn interrupt(&self) -> BoxFuture<'_, Result<(), String>>;
    /// More words for the turn running now, which the agent reads before its next step (X7).
    /// Returns [`SteerOutcome::Refused`] when this agent can't take them mid-turn or no turn runs,
    /// [`SteerOutcome::Steered`] when accepted, or [`SteerOutcome::Indeterminate`] if the request
    /// raced with pipe closure or turn completion.
    fn steer(&self, _text: String) -> BoxFuture<'_, SteerOutcome> {
        Box::pin(async { SteerOutcome::Refused })
    }
}

/// An agent the app runs. A driver keeps what lets the next turn go on (a session id, a live
/// process); `send` is one turn, ended when it resolves.
pub trait AgentDriver: Send + std::fmt::Debug {
    /// A per-turn MCP service owned by the host, never an agent configuration edit.
    fn set_tool_service(&mut self, _config: Option<PathBuf>) -> Result<(), String> {
        Err("This agent cannot use a host tool service.".into())
    }
    /// [`Self::set_tool_service`] for a CLI on another machine, whose config file cannot be read
    /// here: the servers it names, for an agent told them one by one ([`Spec::mcp_servers`]). An
    /// agent that reads the file itself takes the file.
    fn set_tool_servers(&mut self, config: Option<PathBuf>, _servers: Vec<McpServer>) -> Result<(), String> {
        self.set_tool_service(config)
    }
    fn spec(&self) -> &Spec;
    /// Full access turned on or off: it takes effect from the next turn, the conversation going on.
    fn set_full_access(&mut self, _on: bool) {}
    /// Accept-edits turned on or off: takes effect from the next turn.
    fn set_accept_edits(&mut self, _on: bool) {}
    /// Another model or effort: from the next turn, the conversation going on.
    fn set_pick(&mut self, _model: Option<String>, _effort: Option<Effort>) {}
    /// A handle that can stop this driver's turns while `send` holds the driver.
    fn interrupter(&self) -> Arc<dyn Interrupter>;
    /// Gets ready for turns (a long-lived process starts here); a no-op for an agent that runs one
    /// process per turn.
    fn start(&mut self) -> BoxFuture<'_, Result<(), String>>;
    /// One turn: what the agent says goes to `sink`, which also answers its tool requests.
    fn send<'a>(&'a mut self, input: &'a Input, sink: &'a dyn Sink) -> BoxFuture<'a, Result<(), String>>;
    /// The agent's id for the conversation, once it has one.
    fn session(&self) -> Option<&str>;
    /// Forgets the session its agent lost: the next turn starts a fresh one, with the same Stop.
    fn forget_session(&mut self) {}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steer_outcome_serializes_in_kebab_case() {
        assert_eq!(
            serde_json::to_string(&SteerOutcome::Steered).unwrap(),
            "\"steered\""
        );
        assert_eq!(
            serde_json::to_string(&SteerOutcome::Refused).unwrap(),
            "\"refused\""
        );
        assert_eq!(
            serde_json::to_string(&SteerOutcome::Indeterminate).unwrap(),
            "\"indeterminate\""
        );
    }

    #[test]
    fn an_effort_reads_back_its_name() {
        for e in Effort::ALL {
            assert_eq!(Effort::parse(e.name()), Some(e));
        }
        assert_eq!(Effort::parse("ultra"), None);
    }

    #[test]
    fn usage_from_anthropic_counts_the_cache_in() {
        let u = Usage::anthropic(&serde_json::json!({
            "input_tokens": 12, "cache_read_input_tokens": 9000,
            "cache_creation_input_tokens": 3000, "output_tokens": 45
        }));
        assert_eq!(
            (u.input, u.output, u.cache_read, u.cache_write),
            (12_012, 45, 9000, 3000)
        );
        assert_eq!(
            u.minus(&Usage {
                input: 12,
                ..Usage::default()
            })
            .input,
            12_000
        );
    }
}
