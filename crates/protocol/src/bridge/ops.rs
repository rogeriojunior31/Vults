//! The request kinds of [`super::Frame::Req`]: what the app asks a bridge to do in its distro,
//! each with a name and its own version. A bridge that lacks a kind, or has it in another
//! version, answers [`super::ERR_UNSUPPORTED`]: the app then says the distro's bridge must be
//! updated, and nothing else on the stream changes.
//!
//! A request's `args` and its `ok` are the JSON of the types here. An `err` is a code
//! ([`super::ERR_ARGS`] and its neighbours), never a sentence. What a kind itself refuses (an
//! agent's file changed since its preview, a config that cannot be read) is not an `err`: it is
//! an [`Outcome::Refused`] inside `ok`, in the words the same refusal has on this computer.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// A request kind, in the version this build speaks.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Op {
    pub name: &'static str,
    pub v: u32,
}

/// How an agent's setup stands in the distro. Takes [`Agent`], gives the install status
/// (`vults_agents::install::Status`). Reads only.
pub const CONFIG_STATUS: Op = Op {
    name: "config.status",
    v: 1,
};
/// What installing or removing an agent's hooks would change. Takes [`Change`], gives the diff
/// and its fingerprint (`vults_agents::install::Preview`). Reads only.
pub const CONFIG_PREVIEW: Op = Op {
    name: "config.preview",
    v: 1,
};
/// Writes what a preview showed, after a dated backup. Takes [`Apply`], gives [`Applied`]. The
/// one kind that writes an agent's config: the bridge reads the files again and refuses when
/// they are no longer the ones `fingerprint` was computed from.
pub const CONFIG_APPLY: Op = Op {
    name: "config.apply",
    v: 1,
};
/// Where commands are, by the `PATH` of the user's login shell (a CLI installed by mise or nvm
/// is on no other). Takes [`Which`], gives [`Found`]. Runs none of the commands it finds.
pub const WHICH: Op = Op { name: "which", v: 1 };

// --- Git and files of a folder in the distro (docs/dev/wsl.md, section D) ---------------------
//
// Each runs whole inside the distro, with its own `git`, by the code the app runs for its own
// computer (`vults-workspace`). A folder is an absolute path of the distro. The reads run no
// hook, filter or fsmonitor; the writes happen only for the kind the user's click sent.

/// The repository a folder is in, read from its `.git`. Takes [`Folder`], gives the repository
/// with its worktree state and how far ahead of its upstream it is, or null.
pub const REPO_OF: Op = Op {
    name: "repo.of",
    v: 1,
};
/// A look at a folder's repository (each file's size and time), kept in the bridge. Takes
/// [`Folder`], gives [`Looked`].
pub const REPO_LOOK: Op = Op {
    name: "repo.look",
    v: 1,
};
/// The files that moved between two looks, which are then forgotten. Takes [`Looks`], gives the
/// files' paths in the distro, at most what one frame holds.
pub const REPO_CHANGED: Op = Op {
    name: "repo.changed",
    v: 1,
};
/// What is uncommitted in a folder against HEAD, and the mark a commit of it must carry. Takes
/// [`Folder`], gives the diff and its mark, or null. A diff past one frame loses whole files
/// from its end and is marked as cut.
pub const REPO_DIFF: Op = Op {
    name: "repo.diff",
    v: 1,
};
/// The folder's branch against its base. Takes [`Folder`], gives the base, the commits ahead and
/// the diff (cut the same way), or null.
pub const REPO_BRANCH: Op = Op {
    name: "repo.branch",
    v: 1,
};
/// How many files are not committed in a folder. Takes [`Folder`], gives [`Count`].
pub const REPO_CHANGES: Op = Op {
    name: "repo.changes",
    v: 1,
};
/// Commits everything uncommitted, only while it still reads as the diff with that mark. Takes
/// [`Commit`], gives [`Committed`] or the refusal (`stale`, `cut`, or git's own last lines).
pub const REPO_COMMIT: Op = Op {
    name: "repo.commit",
    v: 1,
};
/// Pushes the branch checked out in the folder to `origin`. Takes [`Push`], gives nothing or the
/// refusal. Git asks nothing: with no credential it fails.
pub const REPO_PUSH: Op = Op {
    name: "repo.push",
    v: 1,
};
/// The worktrees of a folder's repository, the main one first, the first few with their count
/// of changes. Takes [`Folder`].
pub const REPO_WORKTREES: Op = Op {
    name: "repo.worktrees",
    v: 1,
};
/// Where a new worktree would go and on which branch. Takes [`Folder`]. Reads only.
pub const REPO_WORKTREE_PLAN: Op = Op {
    name: "repo.worktree.plan",
    v: 1,
};
/// Makes the worktree a plan named. Takes [`WorktreeAdd`].
pub const REPO_WORKTREE_ADD: Op = Op {
    name: "repo.worktree.add",
    v: 1,
};
/// Removes a linked worktree, only while it is clean (never forced). Takes [`WorktreeRemove`].
pub const REPO_WORKTREE_REMOVE: Op = Op {
    name: "repo.worktree.remove",
    v: 1,
};
/// Where a folder's project record is kept: for a linked worktree, the same place in the main
/// checkout. Takes [`Folder`], gives [`Root`].
pub const REPO_PROJECT: Op = Op {
    name: "repo.project",
    v: 1,
};
/// The actions a repository proposes (`.vults/actions.json`), as text. Takes [`Folder`]. Read,
/// never run.
pub const REPO_ACTIONS: Op = Op {
    name: "repo.actions",
    v: 1,
};
/// The files and folders of a folder whose path matches a query: the chat's `@`. Takes
/// [`Search`], gives at most twelve relative paths. A bounded walk that follows no link.
pub const FILES_SEARCH: Op = Op {
    name: "files.search",
    v: 1,
};
/// What a path is: a folder, a file, or neither. Takes [`PathOf`].
pub const FILES_STAT: Op = Op {
    name: "files.stat",
    v: 1,
};
/// Paths between the two sides, by `wslpath` in the distro. Takes [`Translate`], gives
/// [`Translated`]: a path with no form on the other side (a drive that is not mounted) is null.
pub const PATH_TRANSLATE: Op = Op {
    name: "path.translate",
    v: 1,
};

/// Whether processes of the distro still run: how the app learns that an agent whose terminal was
/// closed is gone, since a Linux pid means nothing on the Windows side. Takes [`Pids`], gives
/// [`Births`]. Reads `/proc` only.
pub const PROC_ALIVE: Op = Op {
    name: "proc.alive",
    v: 1,
};

// --- The app's own files in the distro (docs/dev/wsl.md, E9 and E12) ---------------------------
//
// What a chat's CLI must find beside it: the files the user attached, and the MCP config that
// names the bridge's relay. All under the app's own folder there (`~/.vults/`), one folder per
// conversation, private to the user. No agent's file is ever written by these.

/// A piece of a file of the app's own, appended at `at`. Takes [`Put`], gives [`PutDone`]. The
/// first piece (`at` 0) replaces a file of that name; a piece that does not start where the
/// file ends is [`super::ERR_ARGS`].
pub const OWN_PUT: Op = Op {
    name: "own.put",
    v: 1,
};
/// Removes a conversation's folder of the app's own files. Takes [`Own`], gives nothing.
pub const OWN_CLEAR: Op = Op {
    name: "own.clear",
    v: 1,
};
/// Writes the MCP config a chat's CLI reads for one conversation: each server is the bridge's
/// own relay ([`super::Frame::RelayOpen`]) under the word the app gave it. Takes [`McpConfig`],
/// gives [`PutDone`].
pub const CHAT_MCP: Op = Op {
    name: "chat.mcp",
    v: 1,
};

// --- Usage, metrics and the account of the distro's agents (docs/dev/wsl.md, section F) --------
//
// Read where the files are, by the code the app runs for its own computer (`vults_agents`).
// Only numbers cross: token counts, costs, a model's name. What was said stays in the agents'
// own files. The one exception is [`ACCOUNT_CLAUDE`], and only for the call it is asked for.

/// The usage logs of the distro's agents (Claude Code's transcripts, Codex's sessions) with
/// their sizes, in order, a page at a time. Takes [`UsageFrom`], gives [`UsageLogs`]. Reads no
/// file: the app compares each size with where it left that log.
pub const USAGE_LOGS: Op = Op {
    name: "usage.logs",
    v: 1,
};
/// The replies a log gained after an offset, as token counts. Takes [`UsageAt`], gives
/// [`UsageStep`]. Only a file [`USAGE_LOGS`] would list is read.
pub const USAGE_READ: Op = Op {
    name: "usage.read",
    v: 1,
};
/// The price catalog the distro's live metrics are estimated with, kept in the bridge's memory.
/// Takes [`Prices`], gives nothing.
pub const METRICS_PRICES: Op = Op {
    name: "metrics.prices",
    v: 1,
};
/// What the logs of running sessions say of their context, time and cost. Takes [`MetricsOf`],
/// gives [`MetricsRead`].
pub const METRICS_READ: Op = Op {
    name: "metrics.read",
    v: 1,
};
/// Claude Code's own sign-in in the distro, for one call to Anthropic that the app makes
/// through its network gate (docs/adr/0007-plan-resets.md). Takes [`ClaudeAsk`], gives
/// [`ClaudeSignIn`]. Read from Claude Code's file at that moment; the bridge keeps, logs and
/// writes none of it. The app asks only with the user's **Claude usage** switch on.
pub const ACCOUNT_CLAUDE: Op = Op {
    name: "account.claude",
    v: 1,
};
// --- The rest of the matrix (docs/dev/wsl.md, WSL-11): protocol 7 ------------------------------

/// What each CLI says its version is. Takes [`Names`], gives [`Versions`]. The one kind that
/// runs a program the app did not start for a chat: `<file> --version`, each found as [`WHICH`]
/// finds it, side by side, a few seconds at most each, with nothing on its standard input.
pub const CLI_VERSIONS: Op = Op {
    name: "cli.versions",
    v: 1,
};
/// What a diagnostic report says of the distro: the folders of the login shell's `PATH` (no
/// other variable's value) and git's version. Takes [`Nothing`], gives [`Diag`].
pub const MACHINE_DIAG: Op = Op {
    name: "machine.diag",
    v: 1,
};
/// Which of these ports something in the distro listens on, on its own loopback. Takes
/// [`Ports`], gives [`Listening`]. A connection is opened and closed at once: nothing is sent.
pub const NET_LISTENS: Op = Op {
    name: "net.listens",
    v: 1,
};
/// [`CHAT_MCP`], for a CLI that is told its MCP servers one by one (Codex, the ACP agents): the
/// same file is written, and each server comes back as the command that runs its relay from
/// that file, so the word is on no command line. Takes [`McpConfig`], gives [`McpServers`].
pub const CHAT_SERVERS: Op = Op {
    name: "chat.servers",
    v: 1,
};
/// The words a folder's repository suggests for dictation: its name and branch, the names in
/// its manifests, its modules and its root's file names (`vults_workspace::words`). Takes
/// [`Folder`], gives [`Words`]. Reads only; no file's body leaves the distro.
pub const FILES_WORDS: Op = Op {
    name: "files.words",
    v: 1,
};
// --- The usage in the agents' databases (docs/dev/wsl.md, F4): protocol 8 ----------------------
//
// OpenCode's database and Antigravity's conversations are SQLite, opened read-only here by the
// app's own readers (`vults_agents::usage_db`): as with the logs, only numbers cross.

/// The agents' databases with when each last changed, in order, a page at a time. Takes
/// [`UsageFrom`], gives [`UsageDbs`]. Opens none.
pub const USAGE_DBS: Op = Op {
    name: "usage.dbs",
    v: 1,
};
/// The replies a database gained since a mark, as token counts. Takes [`UsageDbAt`], gives
/// [`UsageDbStep`]. Only a file [`USAGE_DBS`] would list is opened.
pub const USAGE_DB: Op = Op {
    name: "usage.db",
    v: 1,
};

// --- The question-only MCP of an agent in the distro (docs/dev/wsl.md, C14): protocol 9 -------
//
// The entry `vults-questions` in Claude Code's or Codex's own config, which runs this bridge's
// file as `vults-wsl --questions-mcp` (`vults_agents::questions`, the edit the app makes for its
// own computer). Same rules as `config.*`: a write only for the fingerprint of a diff the user saw.

/// Whether the entry is in the agent's config. Takes [`Agent`], gives [`QuestionsEntry`].
pub const QUESTIONS_STATUS: Op = Op {
    name: "questions.status",
    v: 1,
};
/// What installing or removing the entry would change. Takes [`Change`], gives [`Diff`].
pub const QUESTIONS_PREVIEW: Op = Op {
    name: "questions.preview",
    v: 1,
};
/// Writes what the preview with that fingerprint showed, after a dated backup. Takes [`Apply`],
/// gives [`Applied`] (with the agent's config as `path`).
pub const QUESTIONS_APPLY: Op = Op {
    name: "questions.apply",
    v: 1,
};
/// A session's name, written where its agent keeps it (`vults_agents::rename`): Claude Code's own
/// rename line in its transcript there. Takes [`SessionName`], gives [`Nothing`].
pub const SESSION_NAME: Op = Op {
    name: "session.name",
    v: 1,
};

/// Whether an Antigravity shell command goes on a card: agy's hook there waits long enough and
/// agy's own rules there say nothing of it (`vults_agents::agy_card`). Takes [`AgyCard`], gives
/// [`Card`]. Reads agy's hooks file and rules only.
pub const AGY_CARD: Op = Op {
    name: "agy.card",
    v: 1,
};

// --- Protocol 12 (docs/dev/wsl.md, D13 and D14) ---------------------------------------------

/// The Claude Code skills a conversation in a folder of the distro can run: the user's own in
/// the distro's home, then the folder's (`vults_agents::skills`). Takes [`Folder`], gives
/// [`Skills`]. Names and descriptions only, never a skill's body.
pub const SKILLS_LIST: Op = Op {
    name: "skills.list",
    v: 1,
};

/// Whether Claude Code reads the `AGENTS.md` of the repository a folder of the distro is in
/// (`vults_workspace::share`). Takes [`Folder`], gives [`Sharing`]. Reads only.
pub const ROOST_SHARE: Op = Op {
    name: "roost.share",
    v: 1,
};
/// What importing that `AGENTS.md` into the repository's `CLAUDE.md` would change. Takes
/// [`Folder`], gives [`SharePreview`], or [`Outcome::Refused`]. Reads only.
pub const ROOST_SHARE_PREVIEW: Op = Op {
    name: "roost.share.preview",
    v: 1,
};
/// Writes what that preview showed, after a dated backup in the distro's `~/.vults/backups`,
/// only to the very file previewed and over the very bytes its fingerprint was computed from.
/// Takes [`ShareApply`], gives [`Applied`], or [`Outcome::Refused`].
pub const ROOST_SHARE_APPLY: Op = Op {
    name: "roost.share.apply",
    v: 1,
};
/// Which accounts the distro's Claude Code and Codex are signed in to, as marks that name none
/// (`vults_agents::accounts`): the app reads no plan twice for one account. Takes [`Nothing`],
/// gives `vults_agents::accounts::Marks`. Reads one id from each agent's file, hashed there.
pub const ACCOUNT_MARKS: Op = Op {
    name: "account.marks",
    v: 1,
};

/// Most skills one [`Skills`] carries.
pub const MAX_SKILLS: usize = 200;

/// One skill: its name and the start of its description.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Skill {
    pub name: String,
    #[serde(default)]
    pub about: String,
}

/// What a [`SKILLS_LIST`] found, sorted by name.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Skills {
    #[serde(default)]
    pub skills: Vec<Skill>,
}

/// What a [`ROOST_SHARE`] read: `shared`, `offer` or empty, as the Nest's roost has it.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Sharing {
    #[serde(default)]
    pub agents: String,
}

/// [`ROOST_SHARE_PREVIEW`]'s change: the file, as the distro names it, and the diff with the
/// fingerprint of the bytes it came from.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct SharePreview {
    pub file: String,
    pub diff: String,
    pub fingerprint: String,
}

/// [`ROOST_SHARE_APPLY`]: the folder, the file its preview named and that preview's fingerprint.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ShareApply {
    pub cwd: String,
    pub file: String,
    pub fingerprint: String,
}

/// [`AGY_CARD`]: the command and the folder its session works in, the distro's own path.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct AgyCard {
    pub command: String,
    pub cwd: String,
}

/// [`AGY_CARD`]'s answer.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Card {
    pub card: bool,
}

/// [`SESSION_NAME`]: whose session, and its name.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct SessionName {
    /// Only `claude` today.
    pub agent: String,
    pub session: String,
    pub name: String,
}

pub use super::checkpoint::{
    CHECKPOINT_OPS, CheckpointCapture, CheckpointDelete, CheckpointRef, CheckpointSafety, CheckpointStageArg,
    REPO_CHECKPOINT_CAPTURE, REPO_CHECKPOINT_DELETE, REPO_CHECKPOINT_DIFF, REPO_CHECKPOINT_RESTORE,
    REPO_CHECKPOINT_SAFETY,
};
/// Every kind this build has.
pub const ALL: [Op; 53] = [
    CONFIG_STATUS,
    CONFIG_PREVIEW,
    CONFIG_APPLY,
    WHICH,
    REPO_OF,
    REPO_LOOK,
    REPO_CHANGED,
    REPO_DIFF,
    REPO_BRANCH,
    REPO_CHANGES,
    REPO_COMMIT,
    REPO_PUSH,
    REPO_WORKTREES,
    REPO_WORKTREE_PLAN,
    REPO_WORKTREE_ADD,
    REPO_WORKTREE_REMOVE,
    REPO_PROJECT,
    REPO_ACTIONS,
    FILES_SEARCH,
    FILES_STAT,
    PATH_TRANSLATE,
    PROC_ALIVE,
    OWN_PUT,
    OWN_CLEAR,
    CHAT_MCP,
    USAGE_LOGS,
    USAGE_READ,
    METRICS_PRICES,
    METRICS_READ,
    ACCOUNT_CLAUDE,
    CLI_VERSIONS,
    MACHINE_DIAG,
    NET_LISTENS,
    CHAT_SERVERS,
    FILES_WORDS,
    USAGE_DBS,
    USAGE_DB,
    QUESTIONS_STATUS,
    QUESTIONS_PREVIEW,
    QUESTIONS_APPLY,
    SESSION_NAME,
    AGY_CARD,
    SKILLS_LIST,
    ROOST_SHARE,
    ROOST_SHARE_PREVIEW,
    ROOST_SHARE_APPLY,
    CODEX_HOME,
    ACCOUNT_MARKS,
    REPO_CHECKPOINT_CAPTURE,
    REPO_CHECKPOINT_SAFETY,
    REPO_CHECKPOINT_DIFF,
    REPO_CHECKPOINT_RESTORE,
    REPO_CHECKPOINT_DELETE,
];

/// What a [`QUESTIONS_STATUS`] read: the config file, as the distro names it, and whether the
/// entry is in it.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct QuestionsEntry {
    pub path: String,
    pub installed: bool,
}

/// A config change as a unified diff, and the fingerprint of the bytes it was computed from.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Diff {
    pub diff: String,
    pub fingerprint: String,
}

/// Most logs one [`UsageLogs`] names, most replies one [`UsageStep`] holds, and the longest
/// model name or reply key kept of one (a longer one is cut: a frame must hold the answer).
pub const MAX_USAGE_LOGS: usize = 400;
pub const MAX_USAGE_RECORDS: usize = 1000;
pub const MAX_USAGE_TEXT: usize = 160;
/// Longest state a log carries between two reads.
pub const MAX_USAGE_STATE: usize = 4096;
/// Most sessions one [`MetricsOf`] asks about, and the longest id of one.
pub const MAX_METRICS_SESSIONS: usize = 64;
pub const MAX_SESSION_ID: usize = 256;

/// Whose log a file is.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum LogKind {
    Claude,
    Codex,
}

/// [`USAGE_LOGS`]: the page after this path; none for the first.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct UsageFrom {
    #[serde(default)]
    pub after: Option<String>,
}

/// One log: its path in the distro and its size now.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct UsageLog {
    pub kind: LogKind,
    pub path: String,
    pub size: u64,
}

/// What a [`USAGE_LOGS`] found, in the order of their paths.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct UsageLogs {
    #[serde(default)]
    pub logs: Vec<UsageLog>,
    /// There are logs after the last one here.
    #[serde(default)]
    pub more: bool,
}

/// [`USAGE_READ`]: a log, and where the app left it.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct UsageAt {
    pub kind: LogKind,
    pub path: String,
    pub offset: u64,
    /// What the last [`UsageStep`] of this log gave back; empty at its start.
    #[serde(default)]
    pub state: String,
}

/// One reply's usage: numbers and the model's name, nothing of what was said.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct UsageRecord {
    pub at_ms: i64,
    pub model: String,
    /// What makes the reply unique across files, where the log has it.
    #[serde(default)]
    pub key: Option<String>,
    #[serde(default)]
    pub input: u64,
    #[serde(default)]
    pub cache_read: u64,
    #[serde(default)]
    pub cache_write_5m: u64,
    #[serde(default)]
    pub cache_write_1h: u64,
    #[serde(default)]
    pub output: u64,
    #[serde(default)]
    pub reasoning: u64,
    /// A cost the agent wrote itself, in US dollars.
    #[serde(default)]
    pub cost: Option<f64>,
}

/// What a [`USAGE_READ`] read: at most [`MAX_USAGE_RECORDS`] replies, and where the next read
/// starts. `next` equal to the offset asked means nothing new.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct UsageStep {
    #[serde(default)]
    pub records: Vec<UsageRecord>,
    pub next: u64,
    #[serde(default)]
    pub state: String,
}

/// Whose database a file is.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DbKind {
    /// OpenCode's one database: its mark is the last reply's update time read.
    Opencode,
    /// One Antigravity conversation: its mark is the file's modification time at the last read.
    Antigravity,
}

/// One database: its path in the distro and when it last changed (milliseconds), with its
/// write-ahead log.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct UsageDb {
    pub kind: DbKind,
    pub path: String,
    pub modified: u64,
}

/// What a [`USAGE_DBS`] found, in the order of their paths.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct UsageDbs {
    #[serde(default)]
    pub dbs: Vec<UsageDb>,
    /// There are databases after the last one here.
    #[serde(default)]
    pub more: bool,
}

/// [`USAGE_DB`]: a database, the mark the app kept for it, and how many of its replies since
/// that mark the app already has from this read (an Antigravity conversation of more than
/// [`MAX_USAGE_RECORDS`] replies comes in pages).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct UsageDbAt {
    pub kind: DbKind,
    pub path: String,
    pub since: u64,
    #[serde(default)]
    pub skip: u64,
}

/// What a [`USAGE_DB`] read: at most [`MAX_USAGE_RECORDS`] replies and the mark to keep once
/// every page is in. `next` equal to the mark asked, with no records, means nothing new.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct UsageDbStep {
    #[serde(default)]
    pub records: Vec<UsageRecord>,
    pub next: u64,
    /// More replies of this read come after these: ask again with `skip` past them.
    #[serde(default)]
    pub more: bool,
}

/// [`METRICS_PRICES`]: the catalog (`vults_agents::prices::Catalog` as JSON), or null for none.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Prices {
    #[serde(default)]
    pub catalog: serde_json::Value,
}

/// One running session, as the distro's hook named it.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct MetricsSession {
    /// The agent's wire name (`codex`, `qwen`, `copilot`, `other`).
    pub agent: String,
    pub id: String,
}

/// [`METRICS_READ`].
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct MetricsOf {
    pub sessions: Vec<MetricsSession>,
}

/// What a [`METRICS_READ`] read, one per session asked, in order: its numbers
/// (`vults_agents::metrics::Snapshot` as JSON), or null when its log could not be read.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct MetricsRead {
    #[serde(default)]
    pub reports: Vec<serde_json::Value>,
    /// When the catalog the bridge holds was checked (its `checked_at`); none when it holds
    /// none, so the app sends its own.
    #[serde(default)]
    pub prices: Option<i64>,
}

/// [`ACCOUNT_CLAUDE`]: whether the call needs the organisation too (only using a reset does).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ClaudeAsk {
    #[serde(default)]
    pub organization: bool,
}

/// Claude Code's sign-in as its own files hold it. Never printed: its `Debug` says only what
/// is there.
#[derive(Serialize, Deserialize, Clone, Default, PartialEq, Eq)]
pub struct ClaudeSignIn {
    /// The access token; none when signed out.
    #[serde(default)]
    pub token: Option<String>,
    /// The organisation's id; none when not asked for or not there.
    #[serde(default)]
    pub organization: Option<String>,
    /// A file was there and could not be read: not the same as signed out.
    #[serde(default)]
    pub unreadable: bool,
}

impl std::fmt::Debug for ClaudeSignIn {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ClaudeSignIn")
            .field("token", &self.token.as_ref().map(|_| "<kept out>"))
            .field("organization", &self.organization.as_ref().map(|_| "<kept out>"))
            .field("unreadable", &self.unreadable)
            .finish()
    }
}

/// [`CLI_VERSIONS`]: command names, each a bare file name ([`is_command_name`]), at most
/// [`MAX_NAMES`].
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Names {
    pub names: Vec<String>,
}

/// Longest version line kept.
pub const MAX_VERSION: usize = 80;

/// What a [`CLI_VERSIONS`] heard: the first line each CLI printed. A name not here is not on
/// the `PATH`, failed, or took too long.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Versions {
    #[serde(default)]
    pub versions: BTreeMap<String, String>,
}

/// What a [`MACHINE_DIAG`] read.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Diag {
    /// Whether the login shell gave its `PATH`.
    #[serde(default)]
    pub login: bool,
    /// The folders commands are looked for in, in order, without the Windows host's.
    #[serde(default)]
    pub path: Vec<String>,
    /// What `git --version` printed; none with no git.
    #[serde(default)]
    pub git: Option<String>,
    /// The kernel's release and the processor, as the hello says them.
    #[serde(default)]
    pub kernel: String,
    #[serde(default)]
    pub arch: String,
}

/// Most ports one [`Ports`] may ask about.
pub const MAX_PORTS: usize = 16;

/// [`NET_LISTENS`].
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Ports {
    pub ports: Vec<u16>,
}

/// What a [`NET_LISTENS`] found: the ports of those asked that took a connection.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Listening {
    #[serde(default)]
    pub open: Vec<u16>,
}

/// What a [`CHAT_SERVERS`] wrote and how each server is started.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct McpServers {
    /// The config file, as the distro names it.
    pub path: String,
    pub servers: Vec<McpCommand>,
}

/// One relayed MCP server as a command of the distro: the bridge's own file and the arguments
/// that name the config and the server in it. No word and no variable.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct McpCommand {
    pub name: String,
    pub command: String,
    pub args: Vec<String>,
}

/// What a [`FILES_WORDS`] read: no root outside a repository.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Words {
    /// The repository's root, as the distro names it.
    #[serde(default)]
    pub root: Option<String>,
    /// What the Nest calls the repository.
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub words: Vec<String>,
}

/// The most bytes of one [`Put`], before base64: a request of 44 KiB, as a chunk of a process's
/// stream is. Not more: measured on a distro, a frame over 64 KiB written to `wsl.exe` took a
/// flat 100 ms to arrive, whatever it asked, so pieces of 256 KiB copied a file at 2.5 MiB a
/// second.
pub const MAX_PUT: usize = 32 * 1024;
/// The largest file [`OWN_PUT`] builds, as the app's own inbox takes.
pub const MAX_OWN_FILE: u64 = 64 * 1024 * 1024;

/// Which of the app's own folders in the distro.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Area {
    /// `~/.vults/inbox/<key>/`: what the user attached to a conversation.
    Inbox,
    /// `~/.vults/chat/<key>/`: what the app itself gives a conversation's CLI.
    Chat,
}

impl Area {
    pub fn folder(self) -> &'static str {
        match self {
            Self::Inbox => "inbox",
            Self::Chat => "chat",
        }
    }
}

/// One conversation's folder in an [`Area`].
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Own {
    pub area: Area,
    /// [`is_own_key`].
    pub key: String,
}

/// One piece of a file ([`OWN_PUT`]).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Put {
    pub area: Area,
    pub key: String,
    /// [`is_file_name`].
    pub name: String,
    /// Where this piece starts in the file.
    pub at: u64,
    /// The piece, in base64 ([`super::base64`]), at most [`MAX_PUT`] bytes.
    pub data: String,
}

/// Where the file is, as the distro names it, and how long it is now.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct PutDone {
    pub path: String,
    pub size: u64,
}

/// The servers of one conversation's MCP config ([`CHAT_MCP`]).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct McpConfig {
    pub key: String,
    pub servers: Vec<McpServer>,
}

/// One relayed MCP server: its name in the CLI, and the word its relay names itself with.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct McpServer {
    /// [`is_own_key`].
    pub name: String,
    /// [`is_token`].
    pub token: String,
}

/// Whether `key` may name a folder or a server: letters, digits, `-` and `_`, at most 64.
pub fn is_own_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= 64
        && key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
}

/// Whether `name` may name a file there: one path component, no control character, at most 255
/// bytes.
pub fn is_file_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 255
        && name != "."
        && name != ".."
        && !name.chars().any(|c| c == '/' || c == '\\' || c.is_control())
}

/// Whether `token` may name a relayed connection: letters and digits, at most
/// [`super::MAX_TOKEN`].
pub fn is_token(token: &str) -> bool {
    !token.is_empty() && token.len() <= super::MAX_TOKEN && token.chars().all(|c| c.is_ascii_alphanumeric())
}

/// Most process ids one [`Pids`] may ask about.
pub const MAX_PIDS: usize = 256;

/// [`PROC_ALIVE`]: process ids, as the distro's hooks reported them.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Pids {
    pub pids: Vec<u32>,
}

/// What a [`PROC_ALIVE`] found. A pid the bridge could tell about is here: with its start time
/// while it runs (a pid given to another process later has another), with none once it is gone.
/// A pid that is not here could not be told (another user's process, an unreadable entry) and
/// proves nothing.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Births {
    #[serde(default)]
    pub births: BTreeMap<u32, Option<u64>>,
}

/// Longest path, query or branch one request carries, the longest commit message, and most
/// paths of one [`Translate`].
pub const MAX_PATH: usize = 4096;
pub const MAX_MESSAGE_TEXT: usize = 64 * 1024;
pub const MAX_PATHS: usize = 256;

/// A folder of the distro, by its absolute path.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Folder {
    pub cwd: String,
}

/// [`REPO_LOOK`]: the look's number in this bridge; none outside a repository, or one too large.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Looked {
    #[serde(default)]
    pub look: Option<u64>,
}

/// [`REPO_CHANGED`]: two looks, by their numbers.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Looks {
    pub before: u64,
    pub after: u64,
}

/// [`REPO_CHANGES`]: none when it could not be told.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Count {
    #[serde(default)]
    pub count: Option<u64>,
}

/// [`REPO_COMMIT`]: the message, and the mark of the diff the user saw.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Commit {
    pub cwd: String,
    pub message: String,
    pub mark: String,
}

/// What a [`REPO_COMMIT`] made: the commit's short id.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Committed {
    pub id: String,
}

/// [`REPO_PUSH`]: the branch the user confirmed; refused when another one is checked out.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Push {
    pub cwd: String,
    pub branch: String,
}

/// A kind that gives nothing back but that it was done.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Nothing {}

/// [`REPO_WORKTREE_ADD`]: what the plan named.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct WorktreeAdd {
    pub cwd: String,
    pub path: String,
    pub branch: String,
}

/// [`REPO_WORKTREE_REMOVE`]: the worktree's folder.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct WorktreeRemove {
    pub path: String,
}

/// [`REPO_PROJECT`]: the folder the project's record is kept under.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Root {
    pub root: String,
}

/// [`FILES_SEARCH`].
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Search {
    pub folder: String,
    pub query: String,
}

/// [`FILES_STAT`].
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct PathOf {
    pub path: String,
}

/// Which side a [`Translate`] wants the paths for.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    /// A path of the distro as Windows names it: a drive path under a mounted drive, else the
    /// distro's own network path.
    Windows,
    /// A Windows path as the distro names it: under the drive's mount, or the distro's own path
    /// for its network path.
    Distro,
}

/// [`PATH_TRANSLATE`].
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Translate {
    pub to: Side,
    pub paths: Vec<String>,
}

/// What a [`PATH_TRANSLATE`] found, one per path asked, in order.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Translated {
    pub paths: Vec<Option<String>>,
}

/// Whether `path` is a path a request may name in the distro: absolute, of a sane length, with
/// no control character.
pub fn is_distro_path(path: &str) -> bool {
    path.starts_with('/') && path.len() <= MAX_PATH && !path.chars().any(char::is_control)
}

/// Most names one [`Which`] may ask for, and the longest of them.
pub const MAX_NAMES: usize = 64;
pub const MAX_NAME: usize = 64;

/// What a kind answers inside `ok`: its result, or why it refused, as a sentence the installer
/// wrote (shown after the app's own sentence, as a local refusal is).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Outcome<T> {
    Done(T),
    Refused(String),
}

impl<T> Outcome<T> {
    pub fn of(result: Result<T, String>) -> Self {
        match result {
            Ok(done) => Self::Done(done),
            Err(why) => Self::Refused(why),
        }
    }

    pub fn into_result(self) -> Result<T, String> {
        match self {
            Self::Done(done) => Ok(done),
            Self::Refused(why) => Err(why),
        }
    }
}

/// [`CONFIG_STATUS`]: the agent, by the name its hooks run with (`claude`, `codex`…).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Agent {
    pub agent: String,
}

/// [`CONFIG_PREVIEW`]: install the agent's hooks, or take them out.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Change {
    pub agent: String,
    pub install: bool,
}

/// [`CONFIG_APPLY`]: the change, and the fingerprint of the preview the user saw.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Apply {
    pub agent: String,
    pub install: bool,
    pub fingerprint: String,
}

/// What a [`CONFIG_APPLY`] wrote, as paths in the distro.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Applied {
    /// The file written: the agent's config, or the first file of its plugin.
    pub path: String,
    /// The dated backup beside it; none when there was no file to back up.
    #[serde(default)]
    pub backup: Option<String>,
}

/// [`WHICH`]: command names, each a bare file name.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Which {
    pub names: Vec<String>,
    /// Ask the login shell again instead of using what it said before (the page's *Check
    /// again*: a CLI was installed since).
    #[serde(default)]
    pub fresh: bool,
}

/// What a [`WHICH`] found.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Found {
    /// Each name that is on the `PATH`, with the file it names. A name not here was not found.
    #[serde(default)]
    pub paths: BTreeMap<String, String>,
    /// Whether the login shell gave its `PATH`. When it did not (it failed, or took too long),
    /// the bridge's own `PATH` and the usual per-user folders were searched instead.
    #[serde(default)]
    pub login: bool,
}

/// Whether `name` may be looked for: a bare file name, nothing a path or a shell would read.
pub fn is_command_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= MAX_NAME
        && name != "."
        && name != ".."
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '+'))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn what_a_bridge_read_of_processes_tells_running_gone_and_unknown_apart() {
        let births: Births = serde_json::from_str(r#"{"births":{"842":5120,"900":null}}"#).unwrap();
        assert_eq!(
            births.births.get(&842),
            Some(&Some(5120)),
            "running, with its start time"
        );
        assert_eq!(births.births.get(&900), Some(&None), "gone");
        assert_eq!(births.births.get(&7), None, "not told: nothing is concluded");
        assert_eq!(
            serde_json::to_value(Pids { pids: vec![842] }).unwrap(),
            json!({ "pids": [842] })
        );
        assert!(ALL.contains(&PROC_ALIVE));
    }

    #[test]
    fn the_kinds_and_their_wire_names() {
        let names: Vec<_> = ALL.iter().map(|op| (op.name, op.v)).collect();
        assert_eq!(
            names,
            [
                ("config.status", 1),
                ("config.preview", 1),
                ("config.apply", 1),
                ("which", 1),
                ("repo.of", 1),
                ("repo.look", 1),
                ("repo.changed", 1),
                ("repo.diff", 1),
                ("repo.branch", 1),
                ("repo.changes", 1),
                ("repo.commit", 1),
                ("repo.push", 1),
                ("repo.worktrees", 1),
                ("repo.worktree.plan", 1),
                ("repo.worktree.add", 1),
                ("repo.worktree.remove", 1),
                ("repo.project", 1),
                ("repo.actions", 1),
                ("files.search", 1),
                ("files.stat", 1),
                ("path.translate", 1),
                ("proc.alive", 1),
                ("own.put", 1),
                ("own.clear", 1),
                ("chat.mcp", 1),
                ("usage.logs", 1),
                ("usage.read", 1),
                ("metrics.prices", 1),
                ("metrics.read", 1),
                ("account.claude", 1),
                ("cli.versions", 1),
                ("machine.diag", 1),
                ("net.listens", 1),
                ("chat.servers", 1),
                ("files.words", 1),
                ("usage.dbs", 1),
                ("usage.db", 1),
                ("questions.status", 1),
                ("questions.preview", 1),
                ("questions.apply", 1),
                ("session.name", 1),
                ("agy.card", 1),
                ("skills.list", 1),
                ("roost.share", 1),
                ("roost.share.preview", 1),
                ("roost.share.apply", 1),
                ("codex.home", 1),
                ("account.marks", 1),
                ("repo.checkpoint.capture", 1),
                ("repo.checkpoint.safety", 1),
                ("repo.checkpoint.diff", 1),
                ("repo.checkpoint.restore", 1),
                ("repo.checkpoint.delete", 1),
            ]
        );
        let unique: std::collections::BTreeSet<_> = ALL.iter().map(|op| op.name).collect();
        assert_eq!(unique.len(), ALL.len(), "no two kinds share a name");
    }

    #[test]
    fn the_apps_own_files_are_named_by_words_that_are_no_path() {
        for key in ["c7", "conversation-12", "a_b", &"k".repeat(64)] {
            assert!(is_own_key(key), "{key}");
        }
        for key in ["", ".", "..", "a/b", "a b", "a.b", &"k".repeat(65)] {
            assert!(!is_own_key(key), "{key}");
        }
        for name in ["notes.txt", "a b.png", ".env", "caf\u{e9}.md"] {
            assert!(is_file_name(name), "{name}");
        }
        for name in ["", ".", "..", "a/b", "a\\b", "a\nb", &"n".repeat(256)] {
            assert!(!is_file_name(name), "{name:?}");
        }
        assert!(is_token("abc123XYZ"));
        for token in ["", "a b", "a-b", "a/b", &"t".repeat(crate::bridge::MAX_TOKEN + 1)] {
            assert!(!is_token(token), "{token}");
        }
        assert_eq!(
            serde_json::to_value(Put {
                area: Area::Inbox,
                key: "c7".into(),
                name: "notes.txt".into(),
                at: 0,
                data: "aGk=".into(),
            })
            .unwrap(),
            json!({ "area": "inbox", "key": "c7", "name": "notes.txt", "at": 0, "data": "aGk=" })
        );
        assert_eq!(Area::Chat.folder(), "chat");
        // The largest piece is a request that fits a frame.
        let piece = Put {
            area: Area::Inbox,
            key: "k".repeat(64),
            name: "n".repeat(255),
            at: MAX_OWN_FILE,
            data: crate::bridge::base64::to_text(&vec![0xff; MAX_PUT]),
        };
        let frame = crate::bridge::Frame::Req {
            id: u64::MAX,
            op: OWN_PUT.name.into(),
            v: OWN_PUT.v,
            args: serde_json::to_value(piece).unwrap(),
        };
        assert!(crate::bridge::encode(&frame).is_some());
    }

    #[test]
    fn the_workspace_kinds_arguments_as_json() {
        assert_eq!(
            serde_json::to_value(Commit {
                cwd: "/home/ana/proj".into(),
                message: "fix".into(),
                mark: "00ff".into()
            })
            .unwrap(),
            json!({ "cwd": "/home/ana/proj", "message": "fix", "mark": "00ff" })
        );
        assert_eq!(
            serde_json::to_value(Translate {
                to: Side::Windows,
                paths: vec!["/mnt/c/proj".into()]
            })
            .unwrap(),
            json!({ "to": "windows", "paths": ["/mnt/c/proj"] })
        );
        let back: Translated = serde_json::from_value(json!({ "paths": ["C:\\proj", null] })).unwrap();
        assert_eq!(back.paths, [Some("C:\\proj".to_string()), None]);
        assert_eq!(serde_json::to_value(Nothing {}).unwrap(), json!({}));
        // A look outside a repository is an answer, not a failure.
        let none: Looked = serde_json::from_value(json!({})).unwrap();
        assert_eq!(none.look, None);
        assert_eq!(
            serde_json::to_value(Outcome::<Nothing>::Refused("stale".into())).unwrap(),
            json!({ "refused": "stale" })
        );
    }

    #[test]
    fn a_sign_in_is_never_printed_and_a_full_page_of_usage_fits_a_frame() {
        let sign_in = ClaudeSignIn {
            token: Some("oauth-token".into()),
            organization: Some("org-id".into()),
            unreadable: false,
        };
        let printed = format!("{sign_in:?}");
        assert!(
            !printed.contains("oauth-token") && !printed.contains("org-id"),
            "{printed}"
        );
        let back: ClaudeSignIn = serde_json::from_value(json!({})).unwrap();
        assert_eq!(back, ClaudeSignIn::default(), "signed out");

        let record = UsageRecord {
            at_ms: i64::MAX,
            model: "m".repeat(MAX_USAGE_TEXT),
            key: Some("k".repeat(MAX_USAGE_TEXT)),
            input: u64::MAX,
            cache_read: u64::MAX,
            cache_write_5m: u64::MAX,
            cache_write_1h: u64::MAX,
            output: u64::MAX,
            reasoning: u64::MAX,
            cost: Some(123_456.789_012_345),
        };
        let page = UsageDbStep {
            records: vec![record.clone(); MAX_USAGE_RECORDS],
            next: u64::MAX,
            more: true,
        };
        let step = UsageStep {
            records: vec![record; MAX_USAGE_RECORDS],
            next: u64::MAX,
            state: "s".repeat(MAX_USAGE_STATE),
        };
        let res = |ok| crate::bridge::Frame::Res {
            id: u64::MAX,
            ok: Some(ok),
            err: None,
        };
        assert!(crate::bridge::encode(&res(serde_json::to_value(step).unwrap())).is_some());
        assert!(crate::bridge::encode(&res(serde_json::to_value(page).unwrap())).is_some());
        let dbs = UsageDbs {
            dbs: vec![
                UsageDb {
                    kind: DbKind::Antigravity,
                    path: "p".repeat(1024),
                    modified: u64::MAX,
                };
                MAX_USAGE_LOGS
            ],
            more: true,
        };
        assert!(crate::bridge::encode(&res(serde_json::to_value(dbs).unwrap())).is_some());
        assert_eq!(serde_json::to_value(DbKind::Opencode).unwrap(), json!("opencode"));
        let logs = UsageLogs {
            logs: vec![
                UsageLog {
                    kind: LogKind::Codex,
                    path: "p".repeat(1024),
                    size: u64::MAX,
                };
                MAX_USAGE_LOGS
            ],
            more: true,
        };
        assert!(crate::bridge::encode(&res(serde_json::to_value(logs).unwrap())).is_some());
        assert_eq!(serde_json::to_value(LogKind::Claude).unwrap(), json!("claude"));
    }

    #[test]
    fn a_distro_path_is_absolute_and_plain() {
        assert!(is_distro_path("/home/ana/my proj"));
        assert!(is_distro_path("/"));
        let long = format!("/{}", "a".repeat(MAX_PATH));
        for path in [
            "",
            "home/ana",
            "C:\\proj",
            "\\\\wsl.localhost\\x",
            "/a\nb",
            "/a\0b",
            &long,
        ] {
            assert!(!is_distro_path(path), "{path:?}");
        }
    }

    #[test]
    fn arguments_and_answers_as_json() {
        assert_eq!(
            serde_json::to_value(Apply {
                agent: "claude".into(),
                install: true,
                fingerprint: "00ff".into()
            })
            .unwrap(),
            json!({ "agent": "claude", "install": true, "fingerprint": "00ff" })
        );
        let done = Outcome::Done(Applied {
            path: "/home/ana/.claude/settings.json".into(),
            backup: None,
        });
        assert_eq!(
            serde_json::to_value(&done).unwrap(),
            json!({ "done": { "path": "/home/ana/.claude/settings.json", "backup": null } })
        );
        let refused: Outcome<Applied> = serde_json::from_value(json!({ "refused": "changed" })).unwrap();
        assert_eq!(refused.into_result(), Err("changed".to_string()));
        // An older bridge's answer without a field added later still reads.
        let found: Found = serde_json::from_value(json!({ "paths": { "claude": "/bin/claude" } })).unwrap();
        assert_eq!(found.paths["claude"], "/bin/claude");
        assert!(!found.login);
    }

    #[test]
    fn a_command_name_is_a_bare_file_name() {
        for name in ["claude", "agy", "cursor-agent", "qwen_code", "python3.12", "g++"] {
            assert!(is_command_name(name), "{name}");
        }
        let long = "a".repeat(MAX_NAME + 1);
        for name in [
            "",
            ".",
            "..",
            "a/b",
            "/bin/sh",
            "a b",
            "a;b",
            "$(x)",
            "a\nb",
            "caf\u{e9}",
            &long,
        ] {
            assert!(!is_command_name(name), "{name:?}");
        }
    }
}

// --- Protocol 13 (docs/dev/wsl.md, E3 and E13) ----------------------------------------------

/// A clean Codex's own home in the distro, under the app's own folder there
/// (`~/.vults/codex/<scope>/accounts/<account>`, private to the user; `vults_agents::codex_runtime`):
/// made when it is not there, refused when it holds a config, hooks or rules Codex would read,
/// and with a thread checked, or recorded, as one it opened. Takes [`CodexHome`], gives
/// [`CodexHomeAt`], or [`Outcome::Refused`] with [`HOME_EXTERNAL`], [`HOME_LOST`] or
/// [`HOME_FAILED`]. No sign-in is ever written there: the app hands it to the CLI in memory.
pub const CODEX_HOME: Op = Op {
    name: "codex.home",
    v: 1,
};

/// [`CODEX_HOME`]'s refusals: the home holds another config; the thread is not one it opened;
/// it could not be made.
pub const HOME_EXTERNAL: &str = "external";
pub const HOME_LOST: &str = "lost";
pub const HOME_FAILED: &str = "failed";

/// [`CODEX_HOME`]: whose home (the place the app keeps it on Windows, as a word), the sign-in's
/// identity (a hash, never the sign-in), and a thread to check, or with `own` to record first.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct CodexHome {
    pub scope: String,
    pub account: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thread: Option<String>,
    #[serde(default)]
    pub own: bool,
}

impl CodexHome {
    /// Whether its words may name folders: no path in either.
    pub fn is_valid(&self) -> bool {
        is_own_key(&self.scope) && is_own_key(&self.account)
    }
}

/// Where that home is, as the distro names it: `CODEX_HOME`, and the folder `HOME` points at.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct CodexHomeAt {
    pub root: String,
    pub home: String,
}

#[cfg(test)]
mod protocol_13 {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_codex_home_is_asked_by_words_and_never_by_a_path() {
        let ask = CodexHome {
            scope: "s0011aabb".into(),
            account: "ab".repeat(32),
            thread: None,
            own: false,
        };
        assert!(ask.is_valid());
        assert_eq!(
            serde_json::to_value(&ask).unwrap(),
            json!({ "scope": "s0011aabb", "account": "ab".repeat(32), "own": false })
        );
        for (scope, account) in [("../x", "a1"), ("s1", "a/b"), ("", "a1"), ("s1", "")] {
            let bad = CodexHome {
                scope: scope.into(),
                account: account.into(),
                ..ask.clone()
            };
            assert!(!bad.is_valid(), "{scope:?} {account:?}");
        }
        assert!(ALL.contains(&CODEX_HOME));
    }
}
