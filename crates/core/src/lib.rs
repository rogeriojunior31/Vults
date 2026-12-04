//! The domain, with no IO, no async and no clock of its own: everything the app does flows
//! through [`reduce`], and the UI only renders [`State::view`].
//!
//! The rule that must never break: a permission is only answered because a human decided it
//! ([`Intent::Decide`]). Everything else can at most *release* a request, which leaves the
//! decision to the agent's terminal.

#![forbid(unsafe_code)]
pub mod assignments;
pub mod attention;
pub mod audit;
pub mod away;
pub mod board;
pub mod calendar;
pub mod chat;
pub mod flock;
pub mod fspath;
pub mod handoff;
pub mod i18n;
pub mod labs;
pub mod ledger;
pub mod looks;
pub mod metrics;
pub mod notify;
pub mod policies;
pub mod policy;
pub mod questions;
pub mod recap;
pub mod redact;
pub mod risk;
pub mod routines;
mod safe_url;
pub mod silence;
pub mod specialist;
pub mod speech;
pub mod turns;
mod view;

use std::collections::{BTreeMap, HashSet, VecDeque};
use std::time::{Duration, Instant};

pub use attention::{AttentionItem, AttentionSource};
pub use safe_url::SafeUrl;
use serde::{Deserialize, Serialize};
pub use view::{
    AlertView, ApprovalView, ChangeView, DiffSummary, EndedView, SessionRef, SessionView, SpecialistView,
    TouchedView, ViewModel,
};
pub use vults_protocol::{AgentKind, Answer, Decision, MachineId, Terminal};

/// Longest reply the user may type to a question.
pub const MAX_ANSWER_LEN: usize = 2_000;
/// Steps kept per session for the overview.
const MAX_STEPS: usize = 8;
/// Finished edits whose diff a session keeps: more than its steps, so an edit stays readable after
/// reads and commands push it off the ticker.
const MAX_DIFFS: usize = 32;
/// Files a session's ledger names; the one touched longest ago goes first.
const MAX_TOUCHED: usize = 200;
/// Files a session keeps as seen changed in its folder, never in an edit: a generator's output
/// must not push its agent's own edits out of the ledger.
const MAX_OUTSIDE: usize = 50;
/// Longest target a paired phone shows whole: past it the card is cut, and the phone may not make
/// a rule of what it did not show (`vults-link`'s card).
pub const MAX_PHONE_TARGET: usize = 16 * 1024;
/// Ended cards kept for the view, newest first.
const MAX_ENDED: usize = 8;
/// Connector alerts kept on the island, newest first.
const MAX_ALERTS: usize = 5;
/// A pending card is dropped once the hook gives up, less a grace for the answer's way back.
pub const PENDING_TTL: Duration =
    vults_protocol::limits::SERVER_DECISION_TIMEOUT.saturating_sub(ledger::GRACE);
// Old expiry intervals remain only as regression checkpoints: silence is not a closed session.
#[cfg(test)]
const SESSION_TTL: Duration = Duration::from_secs(30 * 60);
#[cfg(test)]
const FINISHED_TTL: Duration = Duration::from_secs(10 * 60);
/// A resting session keeps its recent green mark before it may take to the sky.
pub const REST_AFTER: Duration = Duration::from_secs(30);
/// A session whose process was never seen running (no pid, a wrapper that ended at once, a
/// process this computer cannot look up) leaves after this long with no event at all: nothing
/// else could ever retire it. One whose process was seen leaves only when it is gone.
pub const UNSEEN_SILENT: Duration = Duration::from_secs(24 * 60 * 60);
/// A session held open by its subagents after its main agent stopped finishes after this long
/// with no event at all: a subagent's stop that never came must not keep the bird working.
pub const HELD_SILENT: Duration = Duration::from_secs(30 * 60);
/// How many subagents' latest steps a session keeps for the island.
pub const DELEGATES_SHOWN: usize = 4;

/// What an agent is doing right now; each one has its own animation clip.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum Activity {
    Read,
    Search,
    Edit,
    Run,
    Web,
    Plan,
    Subagent,
    Think,
    /// Anything we cannot classify.
    Work,
}

/// The session's state machine; approval, question, done… are states, not activities.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum Status {
    Idle,
    Thinking,
    Working,
    Approval,
    Question,
    Finished,
    Failed,
    RateLimited,
}

/// A delivery-time check, never authority to answer a card.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DictationSafety {
    Ready,
    Waiting,
    Unavailable,
}

/// How much a session wants the user, in order: the higher, the more it does. Surfaces choose the
/// sound, the icon and the color; the level is the same for all of them (ADR 0006).
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum Attention {
    /// Working, thinking, idle: nothing to tell.
    Quiet,
    /// Worth a glance, not news (a rate limit it waits out by itself).
    Info,
    /// The turn ended well.
    Done,
    /// The turn ended on an error.
    Failed,
    /// A permission or a question waits for the user, here or in the terminal.
    NeedsYou,
}

impl Status {
    pub fn attention(self) -> Attention {
        match self {
            Status::Idle | Status::Thinking | Status::Working => Attention::Quiet,
            Status::RateLimited => Attention::Info,
            Status::Finished => Attention::Done,
            Status::Failed => Attention::Failed,
            Status::Approval | Status::Question => Attention::NeedsYou,
        }
    }
}

/// How a card left the line (ADR 0006). Information only: it answers nothing, it says what an
/// answer already did.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum Outcome {
    /// Allow or Always, here.
    Allowed,
    /// Deny, here.
    Denied,
    /// A question card answered here.
    Answered,
    /// Sent to the terminal from here ("Reply in the terminal").
    Released,
    /// The agent moved on, or its session ended: the user answered in the terminal.
    Terminal,
    /// Nobody answered in time: the terminal asks now.
    Expired,
    /// A rule the user had just made (an Always on an identical card) answered it.
    Rule,
}

/// How much the app shows (ADR 0006). Every preset but *Paused* opens the island on a card and
/// plays its sound; they differ only in what shows at rest.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
pub enum Presence {
    /// At the top of the screen, with the flock on it.
    #[default]
    Island,
    /// By the panel's tray, drawn only when opened.
    Panel,
    /// Only cards: nothing at rest.
    Quiet,
    /// As if the app were closed: cards go to the terminal at once, connectors stop.
    Paused,
}
impl Presence {
    pub const ALL: [Presence; 4] = [
        Presence::Island,
        Presence::Panel,
        Presence::Quiet,
        Presence::Paused,
    ];
}

/// A card that left the line, and how.
#[derive(Clone, Debug, PartialEq)]
pub struct Ended {
    pub request: RequestId,
    pub session: SessionKey,
    pub outcome: Outcome,
}

/// Sessions are keyed by agent too: Claude and Codex ids may collide. Another tool's session id
/// starts with its name (`my-tool/<id>`), so two tools never share one. And by machine: a WSL
/// distro's session may carry the id of one on this computer, and the two are never one session.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct SessionKey {
    pub agent: AgentKind,
    pub session_id: String,
    /// Where the agent runs, as the listener that heard it says (`ipc::Incoming`), never a hook's
    /// message: a driver leaves `local` and the app sets the listener's. Absent on the wire is
    /// this computer.
    #[serde(default, skip_serializing_if = "MachineId::is_local")]
    pub machine: MachineId,
}

impl SessionKey {
    /// The same agent and id, heard on `machine`.
    pub fn on(mut self, machine: &MachineId) -> Self {
        self.machine = machine.clone();
        self
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct RequestId(pub String);

/// One line of the session's log: what it did and on what.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Step {
    pub activity: Activity,
    /// The agent's tool name, shown when the activity is [`Activity::Work`].
    pub tool: String,
    /// The file, command or query, already shortened.
    pub detail: Option<String>,
}

/// A started edit awaiting the result of its own tool call.
#[derive(Clone, Debug, PartialEq)]
pub struct OpenEdit {
    pub step: u32,
    pub of: Step,
    pub agent_id: Option<String>,
    pub call_id: Option<String>,
}

/// An agent event, normalized by the `agents` crate.
#[derive(Clone, Debug, PartialEq)]
pub struct AgentUpdate {
    pub session: SessionKey,
    pub cwd: Option<String>,
    /// Where the agent runs, so a click can bring that terminal forward.
    pub terminal: Terminal,
    /// The subagent that sent it; `None` for the session's main agent. Parallel agents' events
    /// must not settle each other's pending permissions.
    pub agent_id: Option<String>,
    /// Native tool-call identity, distinct from a permission request or subagent identity.
    pub call_id: Option<String>,
    pub event: AgentEvent,
    /// When the hook's line was read, for a request it waits on (`ipc`); `None` counts as now. A
    /// card's offer lives from it, so a busy app never answers for a hook that already gave up.
    pub received: Option<Instant>,
}

/// What a permission card shows besides the target: the agent's own words for the action, the
/// whole command when the target had to cut it, and for an edit the lines it adds and removes.
#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct Ask {
    /// An explicit operation folder, as reported by the tool; separate from the session's folder.
    pub workdir: Option<String>,
    pub description: Option<String>,
    pub full: Option<String>,
    /// The target is only the start of what the call acts on (first line, 300 characters): an
    /// Always rule for it would allow every call that starts the same way.
    pub cut: bool,
    pub added: u32,
    pub removed: u32,
    pub diff: Option<Diff>,
}

impl Ask {
    /// The card shows all that Allow authorizes: a target that is the whole call, or a cut one
    /// with the whole command or plan below it. A `full` cut short ends in "…" and is not whole.
    /// A click answers only a whole card; an *Always* rule never answers a cut one.
    pub fn whole(&self) -> bool {
        !self.cut
            || self
                .full
                .as_deref()
                .is_some_and(|f| !f.is_empty() && !f.ends_with('…'))
    }
}

/// What a finished edit changed, file by file, for the island's diff card.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Default)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Diff {
    pub files: Vec<FileDiff>,
    /// The patch was longer than what reached us: the card says it stops short.
    pub cut: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct FileDiff {
    pub path: String,
    pub added: u32,
    pub removed: u32,
    pub hunks: Vec<Hunk>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Hunk {
    /// The hunk's first line in the old and the new file, when the agent said.
    pub old_start: Option<u32>,
    pub new_start: Option<u32>,
    /// Each line behind its mark: `+`, `-` or a space.
    pub lines: Vec<String>,
}

/// A finished edit the session keeps: its step, as it read, and what it changed.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Change {
    pub step: u32,
    pub of: Step,
    pub diff: Diff,
}

/// One file a session changed, summed over its edits.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Touched {
    pub path: String,
    pub added: u32,
    pub removed: u32,
    pub edits: u32,
    /// The step of its latest edit, whose diff may still be kept.
    pub step: u32,
    /// Seen changed in its folder, never in an edit the agent told of (a command wrote it).
    pub outside: bool,
}

impl Diff {
    pub fn added(&self) -> u32 {
        self.files.iter().map(|f| f.added).sum()
    }

    pub fn removed(&self) -> u32 {
        self.files.iter().map(|f| f.removed).sum()
    }
}

/// One question the agent asks the user, with its choices. The user may also answer in their own
/// words.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Question {
    pub question: String,
    /// A short tag for it ("Color").
    pub header: String,
    pub options: Vec<Choice>,
    /// Several choices may be picked.
    pub multi: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Choice {
    pub label: String,
    pub description: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum AgentEvent {
    SessionStarted,
    PromptSubmitted,
    ToolStarted(Step),
    ToolFinished {
        failed: bool,
        /// Same form as `PermissionRequested::target`, when the agent says which call finished.
        target: Option<String>,
        /// What an edit changed, when the agent sent its patch.
        diff: Option<Diff>,
    },
    /// An edit the agent tells of only once it is done (Cursor's `afterFileEdit`): its step and
    /// what it changed, together.
    Edited {
        step: Step,
        diff: Diff,
    },
    /// `target` is what Allow actually authorizes: `Bash · rm -rf build`, not just `Bash`.
    PermissionRequested {
        request: RequestId,
        tool: String,
        target: String,
        ask: Ask,
    },
    /// The agent asks something its terminal would otherwise ask; the island may answer.
    QuestionAsked {
        request: RequestId,
        /// Same form as `PermissionRequested::target`, so the call finishing settles the card.
        target: String,
        questions: Vec<Question>,
    },
    /// The agent asks something in its terminal; only the terminal can answer.
    Question {
        message: String,
    },
    RateLimited,
    /// The turn ended. `message` is the first paragraph of the agent's last reply as one plain
    /// line, when the agent sends it.
    Stopped {
        message: Option<String>,
    },
    /// The turn ended on an error (an API failure, not a failed tool).
    StopFailed {
        error: Option<String>,
    },
    SessionEnded,
    SubagentStarted,
    SubagentStopped,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum AlertLevel {
    Info,
    Ok,
    Warn,
    Error,
}

/// News from a connector (a pull request's checks failed, a review was requested…).
#[derive(Clone, Debug, PartialEq)]
pub struct Alert {
    /// Stable per news; the same key replaces the older alert.
    pub key: String,
    /// The story it belongs to (`pr:owner/repo#12:ci`): a newer alert of the same topic retires
    /// the older ones, so a pass does not sit next to the failure it fixed.
    pub topic: Option<String>,
    /// Set by the core on arrival, new each time: news that comes again (a review requested
    /// again) is news again, even under a key the island has shown.
    pub seq: u64,
    pub connector: String,
    pub level: AlertLevel,
    pub title: String,
    pub detail: String,
    /// Already checked: a link the app may open. Unsafe links are dropped, not shown.
    pub url: Option<SafeUrl>,
}

/// A permission the user chose to always allow: this exact tool and target, for this agent, in this
/// project, on this machine. Nothing broader: `cargo test` does not allow `cargo test && rm -rf
/// build`, and a rule made on this computer never answers a WSL distro (the same folder there too).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Rule {
    /// Where it answers. Absent in a file is this computer: every rule saved before machines.
    #[serde(default, skip_serializing_if = "MachineId::is_local")]
    pub machine: MachineId,
    pub agent: AgentKind,
    pub cwd: String,
    pub tool: String,
    pub target: String,
}

/// A project: a folder on a machine. A Windows folder seen from a WSL distro is the project of
/// this computer, by its Windows path (docs/dev/wsl.md, Q9); the same Linux path in two distros
/// is two projects.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ProjectKey {
    pub machine: MachineId,
    pub folder: String,
}

impl ProjectKey {
    /// A folder of this computer.
    pub fn local(folder: impl Into<String>) -> Self {
        Self {
            machine: MachineId::local(),
            folder: folder.into(),
        }
    }
}

/// What the user chose for one project, by its folder (ADR 0006: sessions come and go in minutes,
/// a project stays). Kept in the settings; a project with every choice off is not kept.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct ProjectPrefs {
    /// No sounds and no desktop notifications from its sessions at rest; a card still opens the
    /// island with its sound and notification (ADR 0006).
    #[serde(default, skip_serializing_if = "is_false")]
    pub mute: bool,
    /// Its sessions come first on the wire.
    #[serde(default, skip_serializing_if = "is_false")]
    pub pin: bool,
    /// Its sessions are not shown, except while one has a card for you (ADR 0006).
    #[serde(default, skip_serializing_if = "is_false")]
    pub hide: bool,
    /// Its flock's species, chosen by the user from every species (a renderer id); absent, the
    /// pool draws it. One that is not a species, or the king's, is ignored (`flock::chosen`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub species: Option<String>,
}

fn is_false(b: &bool) -> bool {
    !b
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ProjectPref {
    Mute,
    Pin,
    Hide,
}

impl ProjectPrefs {
    pub fn set(&mut self, pref: ProjectPref, on: bool) {
        match pref {
            ProjectPref::Mute => self.mute = on,
            ProjectPref::Pin => self.pin = on,
            ProjectPref::Hide => self.hide = on,
        }
    }
}

/// What a human did in the UI.
#[derive(Clone, Debug, PartialEq)]
pub enum Intent {
    /// A click on Allow / Deny, or Y / N with the card visible.
    Decide {
        request: RequestId,
        decision: Decision,
    },
    /// A click on Always: allow this request and every identical one in this project.
    DecideAlways {
        request: RequestId,
    },
    /// On a Claude Code plan's card only: allow the plan, and the session accepts its edits
    /// without asking, as Claude Code's own terminal offers (ADR 0002).
    DecidePlan {
        request: RequestId,
    },
    /// On a Claude Code plan's card only: no to this plan, with what to change. Claude reads the
    /// words and plans again, as with its own terminal's "tell Claude what to change".
    RevisePlan {
        request: RequestId,
        feedback: String,
    },
    /// The user's replies to a question card, one per question.
    Answer {
        request: RequestId,
        answers: Vec<Answer>,
    },
    /// Defer this card without answering it or changing its deadline.
    Skip {
        request: RequestId,
    },
    /// Open this exact offer without answering it, including another card of the same session.
    Review {
        request: RequestId,
    },
    /// "Reply in the terminal": the card goes and the agent's terminal asks.
    Release {
        request: RequestId,
    },
    OpenAlert {
        key: String,
        /// Ctrl+click: the system browser, whatever Settings → General chose.
        system: bool,
    },
    /// A click on a session: bring its terminal forward.
    Jump {
        session: SessionKey,
    },
    DismissAlert {
        key: String,
    },
    /// A click on a row of a connector's card.
    OpenRow {
        connector: String,
        item: String,
        /// Ctrl+click: the system browser, whatever Settings → General chose.
        system: bool,
    },
    /// The user confirmed *Squash and merge* on a row of a connector's card: their own pull
    /// request, approved and green (`board::merge`). The app runs it through their login.
    MergeRow {
        connector: String,
        item: String,
    },
    /// Put this session in front (a click on its bird or row); `None` gives the choice back to
    /// [`State::front`]'s rule. A waiting card still comes first; the session's own card, waiting
    /// in line, moves to the front of it.
    Focus {
        session: Option<SessionKey>,
    },
    /// The next session after the one in front, in the view's order, wrapping (a shortcut).
    FocusNext,
    /// The one before it, wrapping.
    FocusPrevious,
    /// A quick action: the session's folder in the editor, or the file manager.
    OpenFolder {
        session: SessionKey,
    },
    /// A quick action: one file of a kept step's diff in the editor, at its first changed line.
    OpenFile {
        session: SessionKey,
        step: u32,
        file: usize,
    },
    /// The user's answer to a quiet bird: snooze its flag, keep going, or dismiss it for the run.
    /// It only changes the flag; nothing reaches the agent.
    Hush {
        session: SessionKey,
        hush: silence::Hush,
    },
    /// The digest ("While you were away") read: it goes.
    DismissDigest,
    /// Last week's recap card read (or opened in Settings): it goes, for good.
    DismissRecap,
    /// The debrief on return read (or seen and folded away): it goes, for good.
    DismissDebrief,
    /// A quick action: mute, pin or hide the session's project (its folder), or undo it.
    SetProjectPref {
        session: SessionKey,
        pref: ProjectPref,
        on: bool,
    },
    /// The session's project's bird, picked on the island; none goes back to the pool's draw.
    SetProjectBird {
        session: SessionKey,
        species: Option<String>,
    },
    /// The user's own name for a session, from its bird's menu; empty gives the name back to
    /// the agent. It names nothing but what is shown.
    Rename {
        session: SessionKey,
        name: String,
    },
    /// A window (`island`, `nest`) shows this specialist's chat now, or none (S8-S9). Shown is
    /// seen: the profile's ended run leaves, and an end while shown is no news.
    SpecialistShown {
        window: String,
        profile: Option<String>,
    },
    /// The user dismissed a specialist's ended run on its card: it leaves.
    SpecialistSeen {
        profile: String,
    },
}

/// The longest name a user gives a session, in characters.
pub const SESSION_NAME: usize = 60;
/// The most session names kept: the oldest go first.
pub const SESSION_NAMES: usize = 200;

impl Intent {
    /// Voice commands navigate and change project preferences; they never manage a card or merge.
    /// Exhaustive so a new intent needs an explicit decision at this boundary (ADR 0002).
    pub fn voice_command_allowed(&self) -> bool {
        match self {
            Self::Focus { .. }
            | Self::FocusNext
            | Self::FocusPrevious
            | Self::Jump { .. }
            | Self::OpenFolder { .. }
            | Self::SetProjectPref { .. } => true,
            Self::Decide { .. }
            | Self::DecideAlways { .. }
            | Self::DecidePlan { .. }
            | Self::RevisePlan { .. }
            | Self::Answer { .. }
            | Self::Release { .. }
            | Self::Skip { .. }
            | Self::Review { .. }
            | Self::OpenAlert { .. }
            | Self::DismissAlert { .. }
            | Self::OpenRow { .. }
            | Self::MergeRow { .. }
            | Self::OpenFile { .. }
            | Self::Hush { .. }
            | Self::DismissDigest
            | Self::DismissRecap
            | Self::DismissDebrief
            | Self::SetProjectBird { .. }
            | Self::Rename { .. }
            | Self::SpecialistShown { .. }
            | Self::SpecialistSeen { .. } => false,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Input {
    /// Observed process state, never an activity event or a permission decision.
    SessionPresence {
        session: SessionKey,
        pid: u32,
        alive: bool,
    },
    /// The agent's own title for a session it already reported (never one of its own making).
    SessionTitled {
        session: SessionKey,
        title: String,
    },
    /// An owned driver's whole turn ended, including any still-waiting subagent cards.
    RunEnded(AgentUpdate),
    Agent(AgentUpdate),
    /// An event from the chat's own CLI (marked by the hook, Z1's native mode): Zeca's work, never
    /// a session, a card or a bird. A specialist's CLI is marked the same way: its run's one bird
    /// comes from [`Input::Specialist`].
    Chat(AgentUpdate),
    /// A specialist conversation's turn, as its chat streams it: one session with the profile's
    /// identity while it runs (`specialist`). Never a card: its permissions are the chat's own.
    Specialist {
        run: specialist::Run,
        event: specialist::Event,
    },
    Connector(Alert),
    /// The session whose terminal is in front, read by the app from the active window when a
    /// turn ends (FF3); `None` when it is another window, unknown or the setting is off. It only
    /// quiets that session's finish in the renderer: a card always sounds and opens.
    Watched(Option<SessionKey>),
    /// Its reply transport left. Expire the offer without a user decision.
    RequestGone {
        request: RequestId,
    },
    /// A known local session's metrics source could not be read. Keep its last values, marked old.
    SessionMetricsUnavailable {
        session: SessionKey,
    },
    /// Native cost-only refresh; cannot erase context/time received on a separate hook channel.
    SessionCost {
        session: SessionKey,
        cost_usd: Option<f64>,
        info: metrics::MetricInfo,
    },
    SessionCostUnavailable {
        session: SessionKey,
    },
    /// A CLI's session metrics snapshot. Missing context stays unknown, not zero; no new session.
    SessionMetrics {
        session: SessionKey,
        info: metrics::MetricInfo,
        partial: bool,
        reset_context: bool,
        cost_usd: Option<f64>,
        cost_estimated: bool,
        price_checked_at: Option<i64>,
        elapsed_ms: Option<u64>,
        context_percent: Option<f64>,
        context_tokens: Option<u64>,
    },
    /// The repository a session's folder is in, read by the app from its `.git` (no network) for
    /// that `cwd`: dropped if the session has moved since. `None` when the folder is in none.
    Repo {
        session: SessionKey,
        cwd: String,
        repo: Option<Repo>,
    },
    /// The project a session of another machine belongs to, when its folder there is a folder of
    /// this computer (a Windows drive mounted in a WSL distro, as the distro itself translated
    /// it): its choices are then the Windows project's (docs/dev/wsl.md, Q9). For that `cwd`
    /// only; `None` when the folder is the machine's own. Rules and policies are not touched:
    /// they keep the machine a command runs on.
    Project {
        session: SessionKey,
        cwd: String,
        project: Option<ProjectKey>,
    },
    /// Local servers a session's tool output named (`http://localhost:5173`), as the app read them
    /// from a finished call: offered on its card to open (B2).
    Servers {
        session: SessionKey,
        urls: Vec<String>,
    },
    /// Files that changed in a session's folder during its last turn, by their absolute paths,
    /// as the app saw them (`Effect::Folder`): its agent's commands wrote some of them.
    FolderChanged {
        session: SessionKey,
        files: Vec<String>,
    },
    /// A connector's card after a good poll; `None` once it is switched off.
    Board {
        connector: String,
        rows: Option<Vec<board::Row>>,
    },
    User(Intent),
    /// A paired phone's answer (ADR 0002), opened and its signature checked by `link`: it redeems
    /// the card's offer like a click, but with the binding the phone signed and the device's
    /// counter. Only `Decide`, `DecideAlways`, `Answer` and `Release` count; anything else is dropped.
    Paired {
        device: String,
        counter: u64,
        binding: ledger::Binding,
        intent: Intent,
    },
    /// Each paired device's highest counter, from the database at start-up: a replay stays one
    /// after a restart.
    DeviceCounters(Vec<(String, u64)>),
    /// The saved rules: at start-up, and after the user removes one in the settings.
    SetRules(Vec<Rule>),
    /// The policies whose consent stands (`policies`): at start-up, and after the user accepts or
    /// revokes one. The app checks each consent before it sends it.
    SetPolicies(Vec<policies::Active>),
    /// The user chose another pool for the flock: sessions draw their birds again from it.
    SetFlock(flock::Flock),
    /// Zeca's look, as the user chose it in the settings.
    SetOutfit(looks::Outfit),
    /// The user's date, at start-up and on every tick: the seasonal looks follow it.
    Today(looks::Date),
    /// The wall clock in Unix seconds, from the app before each agent event and on every tick:
    /// each step keeps the time it started (`now` is monotonic, and stops through a suspend).
    Clock(i64),
    /// The desktop's local hour; the core never reads the system clock itself.
    LocalHour(u8),
    /// The preset the user chose. *Paused* sends every waiting card to its terminal.
    SetPresence(Presence),
    /// Do not disturb until then, or `None` to end it (Settings, the island).
    SetDnd(Option<Instant>),
    /// The screen locked, or unlocked (`org.freedesktop.ScreenSaver`). Unlocking brings the
    /// digest of what happened, with `missed`: sessions whose news the notifications held back.
    Locked {
        locked: bool,
        missed: Vec<SessionKey>,
    },
    /// The saved project choices, at start-up.
    SetProjects(BTreeMap<ProjectKey, ProjectPrefs>),
    /// The language the user reads (Settings → General, or the system's).
    SetLang(i18n::Lang),
    /// When Zeca's unasked lines may come forward (Settings → Zeca).
    SetSpeech(speech::Speak),
    /// A full-screen app is in front, or left: no unasked line comes forward meanwhile. Only
    /// where the system says so (Windows); elsewhere it never comes and nothing is full screen.
    FullScreen(bool),
    /// The debrief Zeca's last sleep wrote, not told yet (the app sends none it saved as told).
    Night {
        day: String,
        text: String,
    },
    /// Last week's recap is due (Monday morning, not shown yet, with turns): the island tells it.
    Recap {
        monday: String,
        headline: String,
    },
    /// One project's choices, changed in the settings (all off forgets it). Core saves them, so
    /// it is the only writer of the list.
    SetProject {
        machine: MachineId,
        cwd: String,
        prefs: ProjectPrefs,
    },
    /// A machine's hooks can no longer be heard (its bridge went away): each of its sessions ends
    /// as one whose process is gone, and its waiting cards end with it. Never this computer.
    MachineGone(MachineId),
    /// The app is quitting: each running turn ends at its last event, so it is kept rather than
    /// lost with the app's memory (an update, a restart).
    Closing,
    Tick,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Effect {
    /// The card for this request is on screen: the hook may wait for a human.
    AckPermission(RequestId),
    /// Only ever produced from [`Intent::Decide`], [`Intent::DecideAlways`], a saved rule a human
    /// made that matches the request exactly: agent, folder, tool and target (ADR 0002), or a
    /// policy whose consent stands (ADR 0002, `policies`).
    RespondPermission {
        request: RequestId,
        decision: Decision,
    },
    /// Only ever produced from [`Intent::DecidePlan`]: allow, and the session accepts its edits.
    RespondPlan {
        request: RequestId,
    },
    /// Only ever produced from [`Intent::RevisePlan`]: deny the plan, with the user's words.
    RevisePlan {
        request: RequestId,
        feedback: String,
    },
    /// Only ever produced from [`Intent::Answer`].
    AnswerQuestion {
        request: RequestId,
        answers: Vec<Answer>,
    },
    /// Nobody will decide this one here: the agent asks in its terminal.
    ReleasePermission(RequestId),
    /// Opens a link where Settings → General says (the system browser, or the preview window
    /// while its Lab is on); `system` forces the system browser.
    OpenUrl {
        url: SafeUrl,
        system: bool,
    },
    /// Merges this row of a connector's card on the user's behalf: only from their confirmed
    /// click on a row the card offers it for ([`Intent::MergeRow`]).
    MergeRow {
        connector: String,
        item: String,
        /// The head commit the card showed green; GitHub refuses if it moved.
        head: String,
    },
    JumpToTerminal(Terminal),
    /// A folder the agent works in, by its absolute path. The app checks it exists before it opens
    /// anything, and opens it without a shell.
    OpenFolder(String),
    /// A file an agent changed, by its absolute path, at a line when the diff says one.
    OpenFile {
        path: String,
        line: Option<u32>,
    },
    /// [`Effect::OpenFolder`] for a session of another machine: the path is that machine's. The
    /// app asks the machine how this computer names it before it opens anything.
    OpenFolderOn {
        machine: MachineId,
        path: String,
    },
    /// [`Effect::OpenFile`] for a session of another machine.
    OpenFileOn {
        machine: MachineId,
        path: String,
        line: Option<u32>,
    },
    /// The rules changed (a new Always): write them to the settings.
    SaveRules(Vec<Rule>),
    /// The project choices changed (a quick action): write them to the settings.
    SaveProjects(BTreeMap<ProjectKey, ProjectPrefs>),
    /// The user named a session, or gave its name back: write the names to the settings.
    SaveSessionNames(Vec<(SessionKey, String)>),
    /// The user named a session of an agent that keeps a name of its own (Claude Code): write it
    /// where the agent keeps it, on the session's machine, so the agent shows and keeps it too.
    NameAgentSession {
        session: SessionKey,
        name: String,
    },
    /// A turn ended: the app keeps it in the local history (counts only, docs/guide/activity.md).
    Turn(turns::Turn),
    /// A turn started (`end` false) or ended in a session's folder: the app looks at what is
    /// changed there, and at the end says what changed since (`Input::FolderChanged`).
    Folder {
        session: SessionKey,
        cwd: String,
        end: bool,
    },
    /// Last week's recap card was read: the app saves its Monday so it never comes back.
    RecapSeen(String),
    /// The night's debrief was told and read: the app saves its day so it never comes back.
    NightTold(String),
    /// A card was answered (or left): the app adds it to the audit log. Beside every answer.
    Audit(audit::Audit),
    /// A paired device used this counter: the app saves it, so none lower is taken after a restart.
    DeviceCounter {
        device: String,
        counter: u64,
    },
}

/// Local servers a session keeps on its card, at most.
pub const SERVERS_SHOWN: usize = 3;

#[derive(Clone, Debug, PartialEq)]
pub struct Session {
    pub key: SessionKey,
    /// Where its agent runs: the machine of the event that first reported it. Its rules, policies
    /// and project are that machine's.
    pub machine: MachineId,
    pub project: String,
    /// The agent's own name for the session (Claude Code's `/rename`, else the title it gave it);
    /// the island shows it with the project, which stays the folder's.
    pub title: Option<String>,
    /// The user's own name for it (`Intent::Rename`): shown before the agent's and the folder's.
    pub named: Option<String>,
    pub cwd: Option<String>,
    pub status: Status,
    pub activity: Option<Activity>,
    pub steps: VecDeque<Step>,
    /// When each kept step started (Unix seconds), none before the app said the time.
    pub step_at: VecDeque<Option<i64>>,
    /// Every step so far, not just the ones kept.
    pub step_count: u32,
    pub subagents: u32,
    /// The main agent stopped while subagents still worked: the session stays working until
    /// the last one ends (or [`HELD_SILENT`] passes without an event).
    pub held: bool,
    /// Subagent tool calls the main agent started that no subagent start has claimed yet, by
    /// tool name: an agent that sends no start event (Copilot, Cursor, Droid, Kimi, OpenCode,
    /// Antigravity) counts its subagents from them, and the call's end settles one.
    pub delegating: Vec<String>,
    /// Each running subagent's latest step, by its id (at most [`DELEGATES_SHOWN`]): what the
    /// island shows under the session while it delegates.
    pub delegates: Vec<(String, Step)>,
    pub updated: Instant,
    /// Last actual agent event; status changes and metric reads never advance it.
    pub event_at: Instant,
    pub process_gone: bool,
    /// Its process was seen running once: from then on only its going away retires it.
    pub seen_alive: bool,
    pub metrics_at: Option<Instant>,
    pub cost_at: Option<Instant>,
    pub elapsed_at: Option<Instant>,
    pub context_at: Option<Instant>,
    pub metric_info: metrics::MetricInfo,
    pub metrics_checked_at: Option<Instant>,
    pub metrics_failed: bool,
    pub cost_failed: bool,
    /// Idle and successful completion share one rest; metadata and navigation never restart it.
    pub rest_since: Option<Instant>,
    /// When the session first showed up: the oldest of a project is its king.
    pub started: Instant,
    pub terminal: Terminal,
    /// What the state is about, in the agent's words: the question asked, the last reply, the
    /// error. Shown on the island, never logged.
    pub note: Option<String>,
    /// Numbers (counted like `step_count`) of the latest steps one of the user's rules allowed.
    pub ruled: VecDeque<u32>,
    /// The same, for the steps one of the user's policies allowed.
    pub policed: VecDeque<u32>,
    /// The folder its session started in: what the user's policies hold in and reach (`cwd` follows
    /// the agent's `cd`). None for a session Vults first saw later: policies allow it nothing.
    pub root: Option<String>,
    /// Edit steps whose diff has not come yet, by number: a call may finish after its step left
    /// the ticker.
    pub open_edits: VecDeque<OpenEdit>,
    /// The latest finished edits with their diff, oldest first, by step number (counted like
    /// `step_count`).
    pub diffs: VecDeque<Change>,
    /// Every file the session changed, the latest last: its counts outlive the diffs.
    pub touched: Vec<Touched>,
    /// Whether it has gone quiet while working (`silence`).
    pub watch: silence::Watch,
    /// The turn being counted, from its prompt to its end (`turns`).
    pub turn: Option<turns::Draft>,
    /// What it has cost so far at API prices, when its agent says (`Input::SessionMetrics`).
    pub cost_usd: Option<f64>,
    /// A current public API-price equivalent rather than a native charge.
    pub cost_estimated: bool,
    pub price_checked_at: Option<i64>,
    /// The CLI's reported running time; never inferred from steps or app uptime.
    pub elapsed_ms: Option<u64>,
    /// The current context occupancy; absent until the CLI reports it.
    pub context_percent: Option<f64>,
    /// Tokens in the last reported context, including cached tokens; never cumulative usage.
    pub context_tokens: Option<u64>,
    /// The repository its folder is in (`Input::Repo`).
    pub repo: Option<Repo>,
    /// Its project when that is not its own machine's folder, with the folder it was read for
    /// (`Input::Project`).
    pub project_at: Option<(String, ProjectKey)>,
    /// Local servers its tool output named, the latest first (`Input::Servers`).
    pub servers: Vec<String>,
    /// A request that went back to its terminal unanswered: the agent asks there now.
    pub returned: Option<Returned>,
    /// A specialist's run (`specialist`): its profile's name, species and look.
    pub specialist: Option<specialist::Identity>,
}

impl Session {
    /// A session first heard now, its last event at `since`.
    pub(crate) fn new(
        key: SessionKey,
        machine: MachineId,
        named: Option<String>,
        now: Instant,
        since: Instant,
    ) -> Self {
        Self {
            key,
            machine,
            project: String::new(),
            title: None,
            named,
            cwd: None,
            status: Status::Idle,
            activity: None,
            steps: VecDeque::new(),
            step_at: VecDeque::new(),
            step_count: 0,
            subagents: 0,
            held: false,
            delegating: Vec::new(),
            delegates: Vec::new(),
            updated: now,
            event_at: since,
            process_gone: false,
            seen_alive: false,
            metrics_at: None,
            cost_at: None,
            elapsed_at: None,
            context_at: None,
            metric_info: Default::default(),
            metrics_checked_at: None,
            metrics_failed: false,
            cost_failed: false,
            rest_since: None,
            started: now,
            terminal: Terminal::default(),
            note: None,
            ruled: VecDeque::new(),
            policed: VecDeque::new(),
            root: None,
            open_edits: VecDeque::new(),
            diffs: VecDeque::new(),
            touched: Vec::new(),
            watch: silence::Watch::default(),
            turn: None,
            cost_usd: None,
            cost_estimated: false,
            price_checked_at: None,
            elapsed_ms: None,
            context_percent: None,
            context_tokens: None,
            repo: None,
            project_at: None,
            servers: Vec::new(),
            returned: None,
            specialist: None,
        }
    }

    /// What its state asks of the user: a request gone back to its terminal still waits on them.
    pub fn attention(&self) -> Attention {
        if self.returned.is_some() {
            Attention::NeedsYou
        } else {
            self.status.attention()
        }
    }
}

/// What a request that went back to its terminal asked, kept until the session moves on: without
/// it every surface would say the session works while it waits on the user in its terminal.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Returned {
    pub tool: String,
    pub target: String,
    pub description: Option<String>,
    pub full: Option<String>,
    /// The folder it asked about: where to answer when no terminal can be raised.
    pub cwd: Option<String>,
    /// A question rather than a permission: there is no command to copy.
    pub question: bool,
}

/// A session's repository, as its folder's `.git` claims it (an agent can write that file): good
/// for grouping and display, never proof of which repository it is.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Repo {
    /// The roost's key (`app/src/roosts.rs`): the same for every worktree of one repository.
    pub key: String,
    /// What the Nest calls the roost.
    pub name: String,
    /// The checked-out branch; none on a detached HEAD.
    pub branch: Option<String>,
}

/// Longest roost name or branch shown: enough for any real one, and a planted `.git` cannot flood
/// the view.
const REPO_TEXT: usize = 200;
/// Longest key kept. A key is never cut: a cut one could merge two roosts and would stop matching
/// the Nest's (`roosts::Repo::key`).
const REPO_KEY: usize = 4096;

/// Characters that change how the text around them reads without showing: controls, bidi
/// overrides and isolates, zero-width marks.
fn hidden(c: char) -> bool {
    c.is_control()
        || matches!(c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' | '\u{feff}')
}

impl Repo {
    /// Without hidden characters, trimmed, the name and branch cut; `None` when nothing names it
    /// or the key is too long to keep whole.
    fn tamed(self) -> Option<Self> {
        let tame = |s: &str| -> String {
            let s: String = s.chars().filter(|c| !hidden(*c)).take(REPO_TEXT).collect();
            s.trim().to_string()
        };
        if self.key.len() > REPO_KEY || self.key.chars().any(hidden) {
            return None;
        }
        let (key, name) = (self.key.trim().to_string(), tame(&self.name));
        if key.is_empty() || name.is_empty() {
            return None;
        }
        let branch = self.branch.map(|b| tame(&b)).filter(|b| !b.is_empty());
        Some(Self { key, name, branch })
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Pending {
    pub request: RequestId,
    pub session: SessionKey,
    /// Where the call would run: an *Always* is scoped to it, with the folder.
    pub machine: MachineId,
    /// The subagent that asked, if any.
    pub agent_id: Option<String>,
    /// Native tool-call identity, distinct from a permission request or subagent identity.
    pub call_id: Option<String>,
    pub tool: String,
    pub target: String,
    pub ask: Ask,
    /// A question card's questions; empty for a permission.
    pub questions: Vec<Question>,
    /// The session's folder when the card was offered: an *Always* is scoped to it, the folder the
    /// user saw, even if the agent moved since.
    pub cwd: Option<String>,
    pub since: Instant,
    /// How many reminders it has earned by waiting (`notify::reminders`), as of the last tick.
    pub reminders: u32,
    /// Hidden by an explicit Skip until the user reopens it. Its offer stays live.
    pub skipped: bool,
}

#[derive(Clone, Debug, Default)]
pub struct State {
    /// The latest monotonic time supplied to reduce; views never read the system clock.
    pub now: Option<Instant>,
    pub sessions: BTreeMap<SessionKey, Session>,
    /// The session whose terminal the user was looking at when a turn last ended (FF3).
    pub watched: Option<SessionKey>,
    /// Every permission or question waiting for a human, oldest first. The island shows the first; each one
    /// is answered only by its own click (or a rule), and each keeps its own deadline.
    pub pending: VecDeque<Pending>,
    /// Every waiting card is an offer here; a click redeems it (ADR 0002, `ledger`).
    pub ledger: ledger::Ledger,
    /// The cards that left the line most recently, newest first.
    pub ended: VecDeque<Ended>,
    pub alerts: VecDeque<Alert>,
    /// The last [`Alert::seq`] given.
    pub alert_seq: u64,
    /// Each connector's card, by connector id.
    pub boards: BTreeMap<String, Vec<board::Row>>,
    pub rules: Vec<Rule>,
    /// The user's policies whose consent stands (ADR 0002).
    pub policies: Vec<policies::Active>,
    /// Sessions that ended lately, newest first: `/continue` may resume one (W7).
    pub closed: VecDeque<handoff::Ended>,
    pub lang: i18n::Lang,
    /// Picked by the app at start-up (the core draws nothing itself): each season, a new flock.
    pub season: u64,
    /// The pool the flock draws from, as the user chose it.
    pub flock: flock::Flock,
    /// Each project's species while its sessions live (`flock::keep`).
    pub breeds: BTreeMap<ProjectKey, &'static str>,
    /// What Zeca wears, as the user chose it.
    pub outfit: looks::Outfit,
    /// The user's date, from the app; none until it says.
    pub today: Option<looks::Date>,
    /// The wall clock the app last said (`Input::Clock`), and when.
    pub clock: Option<(Instant, i64)>,
    pub local_hour: Option<u8>,
    /// The session the user put in front; forgotten when it leaves.
    pub focus: Option<SessionKey>,
    pub presence: Presence,
    /// The user's choices per project.
    pub projects: BTreeMap<ProjectKey, ProjectPrefs>,
    /// The user's own names for sessions, the latest last, at most [`SESSION_NAMES`]: a session
    /// that comes back (the app restarted, the agent resumed it) keeps its name.
    pub session_names: Vec<(SessionKey, String)>,
    /// Do not disturb until then: no sounds and no notifications at rest, no reminders; a card
    /// still opens the island with its sound and its notification (ADR 0006).
    pub dnd_until: Option<Instant>,
    /// The screen is locked: the scene and the connectors rest.
    pub locked: bool,
    /// Kept while the user is away (locked, or paused), for the digest.
    pub away: Option<away::Away>,
    /// "While you were away", until the user dismisses it.
    pub digest: Option<away::Digest>,
    pub digest_seq: u64,
    /// Last week's recap on the island, until it is read.
    pub recap_card: Option<recap::Card>,
    pub recap_seq: u64,
    /// The specialist chat each window shows, by window (`Intent::SpecialistShown`).
    pub specialist_shown: BTreeMap<String, String>,
    /// Specialists' finished runs not seen yet, by profile, after their birds left (`notify`).
    pub specialist_news: BTreeMap<String, specialist::News>,
    /// When Zeca's unasked lines come forward, their hour's budget and the debrief on return.
    pub speech: speech::Speech,
}

impl State {
    pub fn dictation_safety(&self, key: &SessionKey, captured: &Terminal) -> DictationSafety {
        let Some(session) = self.sessions.get(key) else {
            return DictationSafety::Unavailable;
        };
        if self.locked || session.terminal != *captured {
            return DictationSafety::Unavailable;
        }
        if matches!(session.status, Status::Approval | Status::Question)
            || self.pending.iter().any(|card| card.session == *key)
        {
            return DictationSafety::Waiting;
        }
        if matches!(session.status, Status::Failed | Status::RateLimited) {
            return DictationSafety::Unavailable;
        }
        DictationSafety::Ready
    }

    /// What the user chose for this session's project; nothing for one without a folder.
    pub fn prefs(&self, s: &Session) -> ProjectPrefs {
        project_of(s)
            .and_then(|project| self.projects.get(&project))
            .cloned()
            .unwrap_or_default()
    }

    /// Shown on every surface: not hidden, or hidden with a card waiting on it (ADR 0006).
    pub fn visible(&self, s: &Session) -> bool {
        !self.prefs(s).hide || self.pending.iter().any(|p| p.session == s.key && shows(s, p))
    }
}

/// The session's project: its folder, on its machine. None before a folder is seen.
fn project_of(s: &Session) -> Option<ProjectKey> {
    s.project_key()
}

impl Session {
    /// The session's project: its folder on its machine, or the folder of this computer that its
    /// machine says that folder is (`Input::Project`). None before a folder is seen.
    pub fn project_key(&self) -> Option<ProjectKey> {
        let cwd = self.cwd.as_deref()?;
        if let Some((at, project)) = &self.project_at
            && at == cwd
        {
            return Some(project.clone());
        }
        Some(ProjectKey {
            machine: self.machine.clone(),
            folder: cwd.to_owned(),
        })
    }
}

pub fn reduce(state: &mut State, input: Input, now: Instant) -> Vec<Effect> {
    state.now = Some(now);
    // A new turn forgets where the user was looking: only a read at its own end may quiet it.
    if let Input::Agent(u) = &input
        && matches!(u.event, AgentEvent::PromptSubmitted)
        && state.watched.as_ref() == Some(&u.session)
    {
        state.watched = None;
    }
    let effects = apply(state, input, now);
    if state
        .watched
        .as_ref()
        .is_some_and(|k| !state.sessions.contains_key(k))
    {
        state.watched = None;
    }
    for s in state.sessions.values_mut() {
        if matches!(s.status, Status::Idle | Status::Finished) {
            s.rest_since.get_or_insert(now);
        } else {
            s.rest_since = None;
        }
    }
    // A specialist's bird is its profile's: it never takes or shapes a project's breed.
    flock::keep(
        &mut state.breeds,
        state.flock,
        &state.projects,
        state.sessions.values().filter(|s| s.specialist.is_none()),
    );
    // A session that left, or that the user hid, is no longer in front.
    if state
        .focus
        .as_ref()
        .is_some_and(|k| state.sessions.get(k).is_none_or(|s| !state.visible(s)))
    {
        state.focus = None;
    }
    effects
}

fn apply(state: &mut State, input: Input, now: Instant) -> Vec<Effect> {
    match input {
        Input::Agent(update) => on_agent(state, update, now, false),
        Input::RunEnded(update) => on_agent(state, update, now, true),
        // What the chat read is told by its own stream, whole (`chat`), not by these events,
        // whose details are cut.
        Input::Chat(_) => Vec::new(),
        Input::Specialist { run, event } => {
            specialist::apply(state, run, event, now);
            Vec::new()
        }
        Input::Connector(mut alert) => {
            state
                .alerts
                .retain(|a| a.key != alert.key && (alert.topic.is_none() || a.topic != alert.topic));
            state.alert_seq += 1;
            alert.seq = state.alert_seq;
            let seq = alert.seq;
            state.alerts.push_front(alert);
            state.alerts.truncate(MAX_ALERTS);
            speech::alert(state, seq, now);
            Vec::new()
        }
        Input::Board { connector, rows } => {
            board::set(state, connector, rows);
            Vec::new()
        }
        Input::SessionTitled { session, title } => {
            if let Some(s) = state.sessions.get_mut(&session) {
                s.title = Some(title).filter(|t| !t.trim().is_empty());
            }
            Vec::new()
        }
        Input::SessionPresence { session, pid, alive } => {
            if let Some(s) = state.sessions.get_mut(&session)
                && s.terminal.pid == Some(pid)
            {
                s.process_gone = !alive;
                s.seen_alive |= alive;
            }
            Vec::new()
        }
        Input::SessionCost {
            session,
            cost_usd,
            info,
        } => {
            if let Some(s) = state.sessions.get_mut(&session) {
                s.cost_usd = cost_usd.filter(|n| n.is_finite() && *n >= 0.0);
                s.cost_estimated = false;
                let source = info.cost_source;
                s.metric_info.merge(info);
                s.metric_info.cost_source = source;
                s.cost_failed = false;
                s.cost_at = s.cost_usd.map(|_| now);
                s.price_checked_at = None;
                s.metrics_checked_at = Some(now);
                if s.cost_usd.is_some() {
                    s.metrics_at = Some(now);
                }
            }
            Vec::new()
        }
        Input::SessionCostUnavailable { session } => {
            if let Some(s) = state.sessions.get_mut(&session) {
                s.cost_failed = true;
            }
            Vec::new()
        }
        Input::SessionMetrics {
            session,
            info,
            partial,
            reset_context,
            cost_usd,
            cost_estimated,
            price_checked_at,
            elapsed_ms,
            context_percent,
            context_tokens,
        } => {
            if let Some(s) = state.sessions.get_mut(&session) {
                s.metrics_checked_at = Some(now);
                s.metrics_failed = false;
                let cost = cost_usd.filter(|n| n.is_finite() && *n >= 0.0);
                if cost.is_some()
                    || info.input_tokens.is_some()
                    || info.output_tokens.is_some()
                    || info.premium_requests.is_some()
                    || info.service_credits.is_some()
                    || elapsed_ms.is_some()
                    || context_tokens.is_some()
                    || context_percent.is_some_and(|n| (0.0..=100.0).contains(&n))
                {
                    s.metrics_at = Some(now);
                }
                if cost_estimated || cost.is_some() {
                    s.cost_usd = cost;
                    s.cost_estimated = cost_estimated;
                    s.price_checked_at = price_checked_at;
                }
                if partial {
                    s.metric_info.merge(info);
                } else {
                    s.metric_info = info;
                }
                if cost.is_some() {
                    s.cost_at = Some(now);
                }
                if elapsed_ms.is_some() {
                    s.elapsed_at = Some(now);
                }
                if context_tokens.is_some() || context_percent.is_some() {
                    s.context_at = Some(now);
                }
                if reset_context {
                    s.context_at = Some(now);
                }
                if !partial || elapsed_ms.is_some() {
                    s.elapsed_ms = elapsed_ms;
                }
                if reset_context || !partial || context_percent.is_some() {
                    s.context_percent = if reset_context {
                        None
                    } else {
                        context_percent.filter(|n| (0.0..=100.0).contains(n))
                    };
                }
                if reset_context || !partial || context_tokens.is_some() {
                    s.context_tokens = if reset_context { None } else { context_tokens };
                }
                if cost.is_some() {
                    s.cost_failed = false;
                }
            }
            Vec::new()
        }
        Input::Watched(session) => {
            state.watched = session.filter(|k| state.sessions.contains_key(k));
            Vec::new()
        }
        Input::RequestGone { request } => {
            let Some(p) = take_pending(state, |p| p.request == request) else {
                return Vec::new();
            };
            record_end(state, &p, Outcome::Expired);
            settle(state, &p.session, now);
            returned(state, &p);
            vec![
                audited(state, &p, audit::Actor::System, audit::Act::Expire),
                Effect::ReleasePermission(p.request),
            ]
        }
        Input::SessionMetricsUnavailable { session } => {
            if let Some(s) = state.sessions.get_mut(&session) {
                s.metrics_checked_at = Some(now);
                s.metrics_failed = true;
            }
            Vec::new()
        }
        Input::FolderChanged { session, files } => {
            // More than a turn's commands write by hand: a build or a generator, not worth a list.
            if files.len() > MAX_OUTSIDE {
                return Vec::new();
            }
            // Another session's reported edit is that session's, not a command of this one.
            let theirs: HashSet<String> = state
                .sessions
                .iter()
                .filter(|(k, _)| **k != session)
                .flat_map(|(_, s)| s.touched.iter().filter(|t| !t.outside))
                .filter_map(|t| fspath::key(&t.path))
                .collect();
            // Git names files with `/`, the agents with their OS's separator: compared keyed.
            let files: Vec<String> = files
                .into_iter()
                .filter(|p| fspath::key(p).is_some_and(|k| !theirs.contains(&k)))
                .map(|p| fspath::tidy(&p))
                .collect();
            if let Some(s) = state.sessions.get_mut(&session) {
                for path in files {
                    if s.touched.iter().any(|t| fspath::same(&t.path, &path)) {
                        continue;
                    }
                    // Only an older outside file makes room: the agent's own edits stay.
                    let outside = s.touched.iter().filter(|t| t.outside).count();
                    if outside == MAX_OUTSIDE || s.touched.len() == MAX_TOUCHED {
                        let Some(i) = s.touched.iter().position(|t| t.outside) else {
                            break;
                        };
                        s.touched.remove(i);
                    }
                    s.touched.push(Touched {
                        path,
                        added: 0,
                        removed: 0,
                        edits: 0,
                        step: 0,
                        outside: true,
                    });
                }
            }
            Vec::new()
        }
        Input::Servers { session, urls } => {
            if let Some(s) = state.sessions.get_mut(&session) {
                for url in urls.into_iter().rev() {
                    s.servers.retain(|u| *u != url);
                    s.servers.insert(0, url);
                }
                s.servers.truncate(SERVERS_SHOWN);
            }
            Vec::new()
        }
        Input::Repo { session, cwd, repo } => {
            if let Some(s) = state.sessions.get_mut(&session)
                && s.cwd.as_deref() == Some(cwd.as_str())
            {
                s.repo = repo.and_then(Repo::tamed);
            }
            Vec::new()
        }
        Input::Project {
            session,
            cwd,
            project,
        } => {
            // Only a session of another machine is ever re-homed, and only to this computer.
            if let Some(s) = state.sessions.get_mut(&session)
                && !s.machine.is_local()
                && s.cwd.as_deref() == Some(cwd.as_str())
            {
                s.project_at = project
                    .filter(|p| p.machine.is_local() && is_absolute(&p.folder))
                    .map(|p| (cwd, p));
            }
            Vec::new()
        }
        Input::User(Intent::OpenRow {
            connector,
            item,
            system,
        }) => board::url(state, &connector, &item)
            .map(|url| Effect::OpenUrl { url, system })
            .into_iter()
            .collect(),
        Input::User(Intent::MergeRow { connector, item }) => board::merge(state, &connector, &item)
            .map(|(item, head)| Effect::MergeRow {
                connector,
                item,
                head,
            })
            .into_iter()
            .collect(),
        Input::User(Intent::OpenAlert { key, system }) => {
            let Some(i) = state.alerts.iter().position(|a| a.key == key) else {
                return Vec::new();
            };
            // Opening is reading: the alert is done.
            let alert = state.alerts.remove(i);
            alert
                .and_then(|a| a.url)
                .map(|url| Effect::OpenUrl { url, system })
                .into_iter()
                .collect()
        }
        Input::User(
            intent @ (Intent::Decide { .. }
            | Intent::DecideAlways { .. }
            | Intent::DecidePlan { .. }
            | Intent::RevisePlan { .. }
            | Intent::Answer { .. }
            | Intent::Release { .. }),
        ) => answer(state, intent, &By::Island, now),
        Input::Paired {
            device,
            counter,
            binding,
            intent,
        } => {
            let by = By::Paired {
                device: device.clone(),
                counter,
                binding,
            };
            let mut effects = answer(state, intent, &by, now);
            // Every answer that did something redeemed an offer, and so took this counter.
            if !effects.is_empty() {
                effects.push(Effect::DeviceCounter { device, counter });
            }
            effects
        }
        Input::DeviceCounters(counters) => {
            for (device, counter) in counters {
                state.ledger.restore_counter(device, counter);
            }
            Vec::new()
        }
        Input::SetProjects(projects) => {
            state.projects = projects;
            Vec::new()
        }
        Input::User(Intent::SetProjectPref { session, pref, on }) => {
            let Some(project) = state.sessions.get(&session).and_then(project_of) else {
                return Vec::new();
            };
            let mut prefs = state.projects.get(&project).cloned().unwrap_or_default();
            prefs.set(pref, on);
            set_project(state, project, prefs)
        }
        Input::User(Intent::Rename { session, name }) => {
            // A specialist's run is named by its profile, and has no agent session to name.
            let Some(s) = state
                .sessions
                .get_mut(&session)
                .filter(|s| s.specialist.is_none())
            else {
                return Vec::new();
            };
            let name: String = name.split_whitespace().collect::<Vec<_>>().join(" ");
            let name: String = name.chars().take(SESSION_NAME).collect();
            s.named = Some(name.clone()).filter(|n| !n.is_empty());
            state.session_names.retain(|(key, _)| *key != session);
            if !name.is_empty() {
                state.session_names.push((session.clone(), name.clone()));
            }
            let over = state.session_names.len().saturating_sub(SESSION_NAMES);
            state.session_names.drain(..over);
            let mut effects = vec![Effect::SaveSessionNames(state.session_names.clone())];
            // Claude Code keeps a name of its own (`/rename`): it gets the same. Giving the name
            // back to the agent writes nothing there.
            if session.agent == AgentKind::Claude && !name.is_empty() {
                effects.push(Effect::NameAgentSession { session, name });
            }
            effects
        }
        Input::User(Intent::SetProjectBird { session, species }) => {
            let Some(project) = state.sessions.get(&session).and_then(project_of) else {
                return Vec::new();
            };
            let mut prefs = state.projects.get(&project).cloned().unwrap_or_default();
            // Only a species the flock can be: anything else keeps the draw.
            prefs.species = species.as_deref().and_then(flock::chosen).map(str::to_string);
            set_project(state, project, prefs)
        }
        Input::SetProject {
            machine,
            cwd,
            mut prefs,
        } => {
            prefs.species = prefs
                .species
                .as_deref()
                .and_then(flock::chosen)
                .map(str::to_string);
            set_project(state, ProjectKey { machine, folder: cwd }, prefs)
        }
        Input::Locked { locked, missed } => {
            if locked {
                away::leave(state, now);
            } else if state.locked || state.away.is_some() {
                // Still paused: the digest waits for the pause to end too.
                if state.presence != Presence::Paused {
                    away::back(state, &missed, now);
                    speech::returned(state);
                }
            }
            state.locked = locked;
            Vec::new()
        }
        Input::User(Intent::DismissDigest) => {
            state.digest = None;
            Vec::new()
        }
        Input::User(Intent::SpecialistShown { window, profile }) => {
            specialist::shown(state, window, profile);
            Vec::new()
        }
        Input::User(Intent::SpecialistSeen { profile }) => {
            specialist::seen(state, &profile);
            Vec::new()
        }
        Input::LocalHour(hour) => {
            state.local_hour = (hour < 24).then_some(hour);
            Vec::new()
        }
        Input::SetLang(lang) => {
            state.lang = lang;
            Vec::new()
        }
        Input::Recap { monday, headline } => {
            if state.recap_card.as_ref().is_none_or(|c| c.monday != monday) {
                state.recap_seq += 1;
                let card = recap::Card {
                    seq: state.recap_seq,
                    monday,
                    headline,
                    speak: false,
                };
                speech::recap(state, card, now);
            }
            Vec::new()
        }
        Input::SetSpeech(mode) => {
            speech::set_mode(state, mode);
            Vec::new()
        }
        Input::FullScreen(full) => {
            state.speech.full_screen = full;
            Vec::new()
        }
        Input::Night { day, text } => {
            speech::night(state, day, text);
            Vec::new()
        }
        Input::User(Intent::DismissDebrief) => {
            let (monday, night) = speech::dismiss(state);
            monday
                .map(Effect::RecapSeen)
                .into_iter()
                .chain(night.map(Effect::NightTold))
                .collect()
        }
        Input::User(Intent::DismissRecap) => state
            .recap_card
            .take()
            .map(|c| Effect::RecapSeen(c.monday))
            .into_iter()
            .collect(),
        Input::SetDnd(until) => {
            state.dnd_until = until.filter(|t| *t > now);
            Vec::new()
        }
        Input::User(Intent::Hush { session, hush }) => {
            if let Some(s) = state.sessions.get_mut(&session) {
                silence::hush(s, hush, now);
            }
            Vec::new()
        }
        Input::SetRules(rules) => {
            state.rules = rules;
            Vec::new()
        }
        Input::SetPolicies(policies) => {
            state.policies = policies;
            Vec::new()
        }
        Input::SetFlock(flock) => {
            // Another pool is a new flock: every project draws again from it.
            if flock != state.flock {
                state.breeds.clear();
            }
            state.flock = flock;
            Vec::new()
        }
        Input::SetOutfit(outfit) => {
            state.outfit = outfit;
            Vec::new()
        }
        Input::Today(date) => {
            state.today = Some(date);
            Vec::new()
        }
        Input::Clock(unix) => {
            state.clock = Some((now, unix));
            Vec::new()
        }
        Input::SetPresence(presence) => {
            // Paused is away too: back from it, the digest tells what happened meanwhile.
            if presence == Presence::Paused {
                away::leave(state, now);
            } else if state.presence == Presence::Paused && !state.locked {
                away::back(state, &[], now);
                speech::returned(state);
            }
            state.presence = presence;
            let mut effects = Vec::new();
            // Paused, no hook may wait for a card: the ones waiting go to their terminals now.
            if presence == Presence::Paused {
                while let Some(p) = state.pending.pop_front() {
                    state.ledger.withdraw(&p.request);
                    record_end(state, &p, Outcome::Released);
                    // Its terminal asks now: the same status as a request that comes paused.
                    let asks = if p.questions.is_empty() {
                        Status::Approval
                    } else {
                        Status::Question
                    };
                    set_status(state, &p.session, asks, now);
                    effects.push(audited(state, &p, audit::Actor::System, audit::Act::Release));
                    effects.push(Effect::ReleasePermission(p.request));
                }
            }
            effects
        }
        Input::User(Intent::Skip { request }) => {
            if let Some(i) = state
                .pending
                .iter()
                .position(|p| p.request == request && !p.skipped)
                && let Some(mut p) = state.pending.remove(i)
            {
                p.skipped = true;
                state.pending.push_back(p);
            }
            Vec::new()
        }
        Input::User(Intent::Review { request }) => {
            if let Some(i) = state.pending.iter().position(|p| {
                p.request == request && state.sessions.get(&p.session).is_some_and(|s| shows(s, p))
            }) && let Some(mut p) = state.pending.remove(i)
            {
                p.skipped = false;
                state.focus = Some(p.session.clone());
                state.pending.push_front(p);
            }
            Vec::new()
        }
        Input::User(Intent::Jump { session }) => state
            .sessions
            .get(&session)
            // A distro's terminal holds a Linux pid: on this computer it would name an unrelated
            // process, so nothing is brought forward for it (docs/dev/wsl.md, B16).
            .filter(|s| s.key.machine.is_local() && s.specialist.is_none())
            .map(|s| vec![Effect::JumpToTerminal(s.terminal.clone())])
            .unwrap_or_default(),
        Input::User(Intent::Focus { session }) => {
            if session.as_ref().is_none_or(|k| state.sessions.contains_key(k)) {
                // Its card, waiting in line, comes first: "go to the card". Only the order changes;
                // every card in line is already acknowledged and keeps its own deadline. Only a
                // card that would be drawn: one that would not must never push the shown one off
                // the island (ADR 0006).
                if let Some(k) = &session
                    && let Some(i) = state
                        .pending
                        .iter()
                        .position(|p| &p.session == k && state.sessions.get(k).is_some_and(|s| shows(s, p)))
                    && let Some(mut p) = state.pending.remove(i)
                {
                    p.skipped = false;
                    state.pending.push_front(p);
                }
                state.focus = session;
            }
            Vec::new()
        }
        // Another machine's folder is no path of this computer: the effect names the machine,
        // and the app asks it for the path (docs/dev/wsl.md, B18).
        Input::User(Intent::OpenFolder { session }) => state
            .sessions
            .get(&session)
            .and_then(|s| s.cwd.clone())
            .filter(|cwd| is_absolute(cwd))
            .map(|path| {
                if session.machine.is_local() {
                    Effect::OpenFolder(path)
                } else {
                    Effect::OpenFolderOn {
                        machine: session.machine.clone(),
                        path,
                    }
                }
            })
            .into_iter()
            .collect(),
        Input::User(Intent::OpenFile { session, step, file }) => {
            let cwd = state.sessions.get(&session).and_then(|s| s.cwd.as_deref());
            let Some(f) = state.diff(&session, step).and_then(|d| d.files.get(file)) else {
                return Vec::new();
            };
            // Some agents name the file from the project's folder.
            let path = match cwd {
                _ if is_absolute(&f.path) => f.path.clone(),
                Some(cwd) if is_absolute(cwd) => fspath::join(cwd, &f.path),
                _ => return Vec::new(),
            };
            // The hunk starts with context: the first changed line is past it.
            let line = f.hunks.first().and_then(|h| {
                let context = h.lines.iter().take_while(|l| l.starts_with(' ')).count() as u32;
                h.new_start.filter(|n| *n > 0).map(|n| n + context)
            });
            if session.machine.is_local() {
                vec![Effect::OpenFile { path, line }]
            } else {
                vec![Effect::OpenFileOn {
                    machine: session.machine.clone(),
                    path,
                    line,
                }]
            }
        }
        Input::User(Intent::FocusNext) => {
            step_focus(state, true);
            Vec::new()
        }
        Input::User(Intent::FocusPrevious) => {
            step_focus(state, false);
            Vec::new()
        }
        Input::User(Intent::DismissAlert { key }) => {
            state.alerts.retain(|a| a.key != key);
            Vec::new()
        }
        Input::MachineGone(machine) => {
            if machine.is_local() {
                return Vec::new();
            }
            let gone: Vec<SessionKey> = state
                .sessions
                .keys()
                .filter(|k| k.machine == machine)
                .cloned()
                .collect();
            let mut effects = Vec::new();
            for session in gone {
                effects.extend(on_agent(
                    state,
                    AgentUpdate {
                        session,
                        cwd: None,
                        terminal: Terminal::default(),
                        agent_id: None,
                        call_id: None,
                        event: AgentEvent::SessionEnded,
                        received: None,
                    },
                    now,
                    false,
                ));
            }
            effects
        }
        Input::Closing => state
            .sessions
            .values_mut()
            .filter_map(|s| turns::end(s, now, false))
            .map(Effect::Turn)
            .collect(),
        Input::Tick => {
            let mut effects = Vec::new();
            state.ledger.sweep(now);
            while let Some(p) = take_pending(state, |p| now.duration_since(p.since) >= PENDING_TTL) {
                record_end(state, &p, Outcome::Expired);
                settle(state, &p.session, now);
                returned(state, &p);
                effects.push(audited(state, &p, audit::Actor::System, audit::Act::Expire));
                effects.push(Effect::ReleasePermission(p.request));
            }
            let waiting: Vec<SessionKey> = state.pending.iter().map(|p| p.session.clone()).collect();
            // A session that leaves, or a turn gone silent for good, ends its turn at its last event.
            // Finishing a response or falling silent is not closing the conversation. Idle
            // birds keep their identity and can fly/rest; only confirmed disappearance removes them.
            let keeps = |key: &SessionKey, s: &Session| {
                waiting.contains(key)
                    || (!s.process_gone
                        && (s.seen_alive || now.saturating_duration_since(s.event_at) < UNSEEN_SILENT))
            };
            let gone: Vec<SessionKey> = state
                .sessions
                .iter()
                .filter(|(key, s)| !keeps(key, s))
                .map(|(key, _)| key.clone())
                .collect();
            for key in gone {
                if let Some(mut s) = state.sessions.remove(&key) {
                    effects.extend(end_turn(&mut s, now, false));
                }
            }
            for s in state.sessions.values_mut().filter(|s| turns::silent(s, now)) {
                effects.extend(end_turn(s, now, false));
            }
            for s in state
                .sessions
                .values_mut()
                .filter(|s| s.held && now.saturating_duration_since(s.event_at) >= HELD_SILENT)
            {
                s.subagents = 0;
                effects.extend(release_held(s, now));
            }
            for s in state.sessions.values_mut() {
                s.watch.level = silence::level(s, now);
            }
            // A waiting card climbs its ladder: each reminder is one more sound on the island.
            for p in state.pending.iter_mut() {
                p.reminders = notify::reminders(now.saturating_duration_since(p.since));
            }
            if state.dnd_until.is_some_and(|t| now >= t) {
                state.dnd_until = None;
            }
            specialist::sweep(state, now);
            effects
        }
    }
}

fn on_agent(state: &mut State, update: AgentUpdate, now: Instant, run_ended: bool) -> Vec<Effect> {
    let AgentUpdate {
        session: key,
        cwd,
        terminal,
        agent_id,
        call_id,
        event,
        received,
    } = update;
    // The session's machine is in its key: the same id heard from another machine is another
    // session, and only its own machine's rules and policies answer it.
    let machine = key.machine.clone();
    // One spelling per folder (Windows reports one as `c:\p`, `C:/p` or `C:\p\`): one project.
    let cwd = cwd.map(|c| fspath::tidy(&c));
    // Never later than now, whatever the caller's clock said.
    let since = received.map_or(now, |r| r.min(now));
    let mut effects = Vec::new();
    away::heard(state, &key, &event);

    // A request id already waiting (a hook reusing one) sends both to the terminal, before any rule
    // or card: a click aimed at the old card must never answer the new one, and a rule answering
    // the new one must not leave the old card waiting on a hook already answered.
    if let AgentEvent::PermissionRequested { request, .. } | AgentEvent::QuestionAsked { request, .. } =
        &event
        && let Some(old) = take_pending(state, |p| &p.request == request)
    {
        record_end(state, &old, Outcome::Released);
        effects.push(audited(state, &old, audit::Actor::System, audit::Act::Release));
        effects.push(Effect::ReleasePermission(request.clone()));
        // Nothing else of this event counts: it is a request we just refused to show.
        return effects;
    }

    // Parallel tool starts and subagent lifecycle events can arrive while a human is
    // still reading the permission. A finished call settles only its own target.
    if !matches!(
        event,
        AgentEvent::PermissionRequested { .. } | AgentEvent::QuestionAsked { .. }
    ) {
        let ended = run_ended || matches!(event, AgentEvent::SessionEnded);
        let settles = |p: &Pending| {
            p.session == key
                && (ended
                    || p.agent_id == agent_id
                        && match &event {
                            AgentEvent::ToolFinished { target, .. } => {
                                if call_id.is_some() || p.call_id.is_some() {
                                    call_id == p.call_id
                                } else {
                                    target.as_ref().is_none_or(|target| &p.target == target)
                                }
                            }
                            AgentEvent::ToolStarted(_)
                            | AgentEvent::Edited { .. }
                            | AgentEvent::SubagentStarted
                            | AgentEvent::SubagentStopped => false,
                            _ => true,
                        })
        };
        while let Some(p) = take_pending(state, settles) {
            record_end(state, &p, Outcome::Terminal);
            effects.push(Effect::ReleasePermission(p.request));
        }
    }

    // One process of Claude Code holds one conversation: a session it starts under another id
    // (`/clear`, a resume) ends the one it had, with no SessionEnd of its own for it. That bird
    // leaves, unless a card still waits on it.
    if matches!(event, AgentEvent::SessionStarted)
        && key.agent == AgentKind::Claude
        && let Some(pid) = terminal.pid
    {
        let older: Vec<SessionKey> = state
            .sessions
            .iter()
            .filter(|(other, s)| {
                **other != key
                    && other.agent == key.agent
                    && other.machine == key.machine
                    && s.terminal.pid == Some(pid)
                    && !state.pending.iter().any(|p| &p.session == *other)
            })
            .map(|(other, _)| other.clone())
            .collect();
        for other in older {
            if let Some(mut s) = state.sessions.remove(&other) {
                effects.extend(end_turn(&mut s, now, false));
            }
        }
    }

    // The wall clock now: the last one the app said, moved on by the monotonic clock since.
    let wall = state
        .clock
        .map(|(at, unix)| unix + i64::try_from(now.saturating_duration_since(at).as_secs()).unwrap_or(0));
    let named = state
        .session_names
        .iter()
        .find(|(named, _)| *named == key)
        .map(|(_, name)| name.clone());
    let session = state
        .sessions
        .entry(key.clone())
        .or_insert_with(|| Session::new(key.clone(), machine.clone(), named, now, since));
    session.process_gone = false;
    // The latest event knows best where the agent runs (it may have moved to another pane).
    if terminal != Terminal::default() {
        session.terminal = terminal;
    }
    // Where it started stays its folder for policies, wherever it `cd`s later; `/` too, which
    // allows nothing. A session first seen later (after a restart) never gets one: no allow.
    if matches!(event, AgentEvent::SessionStarted) && session.root.is_none() {
        session.root.clone_from(&cwd);
    }
    // Where this event's own agent works: what a rule or a policy is matched against, also for
    // a subagent in another folder than its session's.
    let here = cwd
        .clone()
        .filter(|c| project_name(c).is_some())
        .or_else(|| session.cwd.clone());
    // A subagent may work in a folder of its own (a worktree): the session stays where its main
    // agent is, or its name, bird and project would change with every event of a subagent.
    if (agent_id.is_none() || session.cwd.is_none())
        && let Some(name) = cwd.as_deref().and_then(project_name)
    {
        session.project = name;
        // Another folder may be another repository: the app reads it again.
        if session.cwd != cwd {
            session.repo = None;
        }
        session.cwd = cwd;
    }
    session.updated = now;
    session.event_at = session.event_at.max(since);
    silence::heard(session, &event);
    let idle = session.turn.is_none();
    turns::heard(session, &event, now);
    // Last among the effects: an ack must leave first.
    let look = (idle && session.turn.is_some())
        .then(|| folder(session, false))
        .flatten();
    // A note belongs to the state it explains; anything that changes the state drops it. The
    // session's own news also means the terminal's question was answered there.
    // A held session's subagents working on keep the main agent's last words.
    let held_work = session.held && agent_id.is_some();
    if !matches!(event, AgentEvent::SubagentStarted | AgentEvent::SubagentStopped) && !held_work {
        session.note = None;
        session.returned = None;
    }
    match event {
        AgentEvent::SessionStarted => session.status = Status::Idle,
        AgentEvent::PromptSubmitted => {
            session.held = false;
            session.status = Status::Thinking;
            session.activity = Some(Activity::Think);
        }
        AgentEvent::ToolStarted(step) => {
            session.status = Status::Working;
            session.activity = Some(step.activity);
            if let Some(id) = agent_id.as_deref() {
                session.delegates.retain(|(d, _)| d != id);
                session.delegates.push((id.to_string(), step.clone()));
                if session.delegates.len() > DELEGATES_SHOWN {
                    session.delegates.remove(0);
                }
            }
            if step.activity == Activity::Subagent && agent_id.is_none() {
                session.subagents += 1;
                session.delegating.push(step.tool.clone());
            }
            push_step(session, step, wall, agent_id.as_deref(), call_id.as_deref());
        }
        AgentEvent::Edited { step, diff } => {
            if !state.pending.iter().any(|p| p.session == key) {
                session.status = Status::Working;
            }
            session.activity = Some(Activity::Edit);
            push_step(session, step, wall, agent_id.as_deref(), call_id.as_deref());
            attach(session, diff, agent_id.as_deref(), call_id.as_deref());
        }
        // A parallel call may still wait for its answer: its card stays only while the session
        // says it needs approval.
        AgentEvent::ToolFinished { failed, diff, target } => {
            if !state.pending.iter().any(|p| p.session == key) {
                session.status = Status::Working;
            }
            // A subagent call the agent never announced a start for ends with its own call.
            let tool = target.as_deref().map(|t| t.split(" · ").next().unwrap_or(t));
            if agent_id.is_none()
                && let Some(i) = tool.and_then(|tool| session.delegating.iter().position(|d| d == tool))
            {
                session.delegating.remove(i);
                session.subagents = session.subagents.saturating_sub(1);
                effects.extend(release_held(session, now));
            }
            if let Some(diff) = diff.filter(|_| !failed) {
                attach(session, diff, agent_id.as_deref(), call_id.as_deref());
            }
        }
        AgentEvent::PermissionRequested {
            request,
            tool,
            target,
            ask,
        } => {
            // A cut target is never ruled, even if an old rule matches it word for word; nor is a
            // destructive one, which always asks (a rule saved before that was enforced included).
            let ruled = !ask.cut
                && !policies::destructive(&tool, &target, &ask)
                && ask.workdir.as_ref().or(here.as_ref()).is_some_and(|cwd| {
                    state.rules.iter().any(|r| {
                        r.machine == machine
                            && r.agent == key.agent
                            && fspath::same(&r.cwd, cwd)
                            && r.tool == tool
                            && r.target == target
                    })
                });
            let verdict = policies::decide(
                &state.policies,
                &policies::Call {
                    machine: &machine,
                    agent: key.agent,
                    root: session.root.as_deref(),
                    cwd: ask.workdir.as_deref().or(here.as_deref()),
                    tool: &tool,
                    target: &target,
                    ask: &ask,
                },
            );
            // A policy's deny beats even an older Always rule; its allow comes after the rules.
            let by_policy = match verdict {
                policies::Verdict::Deny { consent } => Some((consent, Decision::Deny)),
                policies::Verdict::Allow { consent } if !ruled => Some((consent, Decision::Allow)),
                _ => None,
            };
            if state.presence == Presence::Paused {
                // As if the app were closed: its terminal asks, rules and policies included, and
                // nothing here is acknowledged (ADR 0006).
                session.status = Status::Approval;
                effects.push(Effect::ReleasePermission(request));
            } else if let Some((consent, decision)) = by_policy {
                // A policy the user accepted answered: no card, on the record with its consent.
                let (act, outcome) = match decision {
                    Decision::Allow => (audit::Act::Allow, Outcome::Allowed),
                    Decision::Deny => (audit::Act::Deny, Outcome::Denied),
                };
                effects.push(Effect::Audit(
                    audit::Audit::new(
                        audit::Actor::Policy,
                        act,
                        key.agent.name(),
                        &session.project,
                        &tool,
                        &target,
                    )
                    .on(&machine)
                    .by_consent(consent),
                ));
                effects.push(Effect::AckPermission(request.clone()));
                effects.push(Effect::RespondPermission { request, decision });
                if let Some(s) = state.sessions.get_mut(&key) {
                    if decision == Decision::Allow {
                        mark(&mut s.policed, s.step_count);
                    }
                    turns::decided(s, outcome);
                }
            } else if ruled {
                // The user already said always: answer at once, no card; the step says so.
                effects.push(Effect::Audit(
                    audit::Audit::new(
                        audit::Actor::Rule,
                        audit::Act::Allow,
                        key.agent.name(),
                        &session.project,
                        &tool,
                        &target,
                    )
                    .on(&machine),
                ));
                effects.push(Effect::AckPermission(request.clone()));
                effects.push(Effect::RespondPermission {
                    request,
                    decision: Decision::Allow,
                });
                mark_ruled(state, &key);
                // The user's own rule answered: it counts as their Allow.
                if let Some(s) = state.sessions.get_mut(&key) {
                    turns::decided(s, Outcome::Allowed);
                }
            } else {
                session.status = Status::Approval;
                effects.push(Effect::AckPermission(request.clone()));
                let cwd = ask.workdir.clone().or(here);
                enqueue(
                    state,
                    Pending {
                        request,
                        session: key.clone(),
                        machine,
                        agent_id,
                        call_id,
                        tool,
                        target,
                        ask,
                        questions: Vec::new(),
                        cwd,
                        since,
                        reminders: 0,
                        skipped: false,
                    },
                );
            }
        }
        AgentEvent::QuestionAsked {
            request,
            target,
            questions,
        } => {
            session.status = Status::Question;
            session.note = questions.first().and_then(|q| note(q.question.clone()));
            if state.presence == Presence::Paused {
                effects.push(Effect::ReleasePermission(request));
                effects.extend(look);
                return effects;
            }
            effects.push(Effect::AckPermission(request.clone()));
            let cwd = session.cwd.clone();
            enqueue(
                state,
                Pending {
                    request,
                    session: key.clone(),
                    machine,
                    agent_id,
                    call_id,
                    tool: vults_protocol::QUESTION_TOOL.to_string(),
                    target,
                    ask: Ask::default(),
                    questions,
                    cwd,
                    since,
                    reminders: 0,
                    skipped: false,
                },
            );
        }
        AgentEvent::Question { message } => {
            session.status = Status::Question;
            session.note = note(message);
        }
        AgentEvent::RateLimited => session.status = Status::RateLimited,
        AgentEvent::Stopped { message } => {
            effects.extend(end_turn(session, now, false));
            session.note = message.and_then(note);
            if session.subagents > 0 {
                // Its subagents still work (background agents): delegating, not finished.
                session.held = true;
                session.status = Status::Working;
                session.activity = Some(Activity::Subagent);
            } else {
                session.status = Status::Finished;
                session.activity = None;
                session.delegating.clear();
                session.delegates.clear();
            }
        }
        AgentEvent::StopFailed { error } => {
            effects.extend(end_turn(session, now, true));
            session.status = Status::Failed;
            session.activity = None;
            session.held = false;
            session.subagents = 0;
            session.delegating.clear();
            session.delegates.clear();
            session.note = error.and_then(note);
        }
        AgentEvent::SessionEnded => {
            effects.extend(end_turn(session, now, false));
            // `/continue` reads this computer's transcripts: a distro's session is not offered
            // (docs/dev/wsl.md, B19).
            if let Some(s) = state.sessions.remove(&key)
                && key.machine.is_local()
            {
                handoff::ended(
                    &mut state.closed,
                    handoff::Ended {
                        key: key.clone(),
                        // Where it started, where its transcript is kept.
                        cwd: s.root.or(s.cwd),
                        pid: s.terminal.pid,
                        at: now,
                    },
                );
            }
        }
        // A start the main agent's subagent call already counted claims that call instead.
        AgentEvent::SubagentStarted => {
            if session.delegating.is_empty() {
                session.subagents += 1;
            } else {
                session.delegating.remove(0);
            }
        }
        AgentEvent::SubagentStopped => {
            session.subagents = session.subagents.saturating_sub(1);
            if let Some(id) = agent_id.as_deref() {
                session.delegates.retain(|(d, _)| d != id);
            }
            if session.subagents == 0 {
                session.delegating.clear();
                session.delegates.clear();
            }
            effects.extend(release_held(session, now));
        }
    }
    if let Some(pending) = state.pending.iter().find(|p| p.session == key)
        && let Some(session) = state.sessions.get_mut(&key)
    {
        session.status = if pending.questions.is_empty() {
            Status::Approval
        } else {
            Status::Question
        };
    }
    effects.extend(look);
    effects
}

/// Ends the session's turn, if one runs: its line for the history, and a last look at its folder.
/// A held session whose last subagent ended finishes now, with the main agent's last words.
fn release_held(session: &mut Session, now: Instant) -> Vec<Effect> {
    if !session.held || session.subagents > 0 {
        return Vec::new();
    }
    session.held = false;
    session.status = Status::Finished;
    session.activity = None;
    session.delegating.clear();
    session.delegates.clear();
    // The subagents' own steps opened a turn of their own after the stop.
    end_turn(session, now, false)
}

fn end_turn(session: &mut Session, now: Instant, failed: bool) -> Vec<Effect> {
    let Some(turn) = turns::end(session, now, failed) else {
        return Vec::new();
    };
    let mut effects = vec![Effect::Turn(turn)];
    effects.extend(folder(session, true));
    effects
}

/// A look at the session's folder, when the app found a repository there: outside one there is
/// nothing to ask git.
fn folder(session: &Session, end: bool) -> Option<Effect> {
    session.repo.as_ref()?;
    let cwd = session.cwd.clone().filter(|c| is_absolute(c))?;
    Some(Effect::Folder {
        session: session.key.clone(),
        cwd,
        end,
    })
}

/// A step under way; an edit's waits for its diff in `open_edits`.
fn push_step(
    session: &mut Session,
    step: Step,
    wall: Option<i64>,
    agent_id: Option<&str>,
    call_id: Option<&str>,
) {
    if session.steps.len() == MAX_STEPS {
        session.steps.pop_front();
        session.step_at.pop_front();
    }
    session.step_count += 1;
    if step.activity == Activity::Edit {
        if session.open_edits.len() == MAX_DIFFS {
            session.open_edits.pop_front();
        }
        session.open_edits.push_back(OpenEdit {
            step: session.step_count,
            of: step.clone(),
            agent_id: agent_id.map(str::to_string),
            call_id: call_id.map(str::to_string),
        });
    }
    session.steps.push_back(step);
    session.step_at.push_back(wall);
}

/// The diff goes to the latest edit of its file that has none yet: calls may finish out of order.
/// Its files count in the ledger even when no step of theirs is open (the agent sent none).
fn attach(session: &mut Session, diff: Diff, agent_id: Option<&str>, call_id: Option<&str>) {
    let Some(file) = diff.files.first().map(|f| file_name(&f.path)) else {
        return;
    };
    let open = session.open_edits.iter().rposition(|edit| {
        if edit.agent_id.as_deref() != agent_id {
            return false;
        }
        match call_id {
            Some(id) => edit.call_id.as_deref() == Some(id),
            None => edit
                .of
                .detail
                .as_deref()
                .is_some_and(|detail| detail == file || detail.starts_with(&format!("{file} +"))),
        }
    });
    let step = open.and_then(|i| session.open_edits.remove(i));
    let at = step.as_ref().map_or(0, |edit| edit.step);
    for f in &diff.files {
        let path = full_path(session.cwd.as_deref(), &f.path);
        touch(&mut session.touched, path, f, at);
    }
    if let Some(OpenEdit { step, of, .. }) = step {
        if session.diffs.len() == MAX_DIFFS {
            session.diffs.pop_front();
        }
        session.diffs.push_back(Change { step, of, diff });
    }
}

/// Adds an edit of `f` (at `path`) to the ledger and moves it last; `step` 0 when no step goes
/// with it.
fn touch(touched: &mut Vec<Touched>, path: String, f: &FileDiff, step: u32) {
    let mut t = match touched.iter().position(|t| t.path == path) {
        Some(i) => touched.remove(i),
        None => Touched {
            path,
            added: 0,
            removed: 0,
            edits: 0,
            step: 0,
            outside: false,
        },
    };
    t.outside = false;
    t.added = t.added.saturating_add(f.added);
    t.removed = t.removed.saturating_add(f.removed);
    t.edits += 1;
    if step != 0 {
        t.step = step;
    }
    if touched.len() == MAX_TOUCHED {
        touched.remove(0);
    }
    touched.push(t);
}

/// One path per file, whether the agent named it from its folder or whole.
pub(crate) fn full_path(cwd: Option<&str>, path: &str) -> String {
    match cwd {
        Some(cwd) if !is_absolute(path) && is_absolute(cwd) => fspath::join(cwd, path),
        _ => fspath::tidy(path),
    }
}

fn file_name(path: &str) -> &str {
    path.trim_end_matches(['/', '\\'])
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(path)
}

/// One reply per question: a choice or the user's own words, several only where several may be
/// picked, never blank.
fn fits(questions: &[Question], answers: &[Answer]) -> bool {
    let filled = |t: &String| !t.trim().is_empty() && t.len() <= MAX_ANSWER_LEN;
    !questions.is_empty()
        && questions.len() == answers.len()
        && questions.iter().zip(answers).all(|(q, a)| match a {
            Answer::One(t) => filled(t),
            Answer::Many(ts) => q.multi && !ts.is_empty() && ts.iter().all(filled),
        })
}

/// Moves the focus one session along from the one in front. A waiting card stays in front: the
/// focus walks behind it, from where it is, and takes over once the card is gone.
fn step_focus(state: &mut State, forward: bool) {
    let keys: Vec<SessionKey> = state.ordered().iter().map(|s| s.key.clone()).collect();
    let n = keys.len();
    if n == 0 {
        return;
    }
    let from = match state.card_session() {
        Some(card) => Some(state.focus.as_ref().unwrap_or(card)),
        None => state.front(),
    };
    let at = from.and_then(|f| keys.iter().position(|k| k == f));
    let i = match (at, forward) {
        (Some(i), true) => (i + 1) % n,
        (Some(i), false) => (i + n - 1) % n,
        // Only when the front is not on the wire, which `reduce` never leaves behind.
        (None, true) => 0,
        (None, false) => n - 1,
    };
    state.focus = Some(keys[i].clone());
}

/// A project's choices, and the list to save; a project with every choice off is forgotten.
fn set_project(state: &mut State, project: ProjectKey, prefs: ProjectPrefs) -> Vec<Effect> {
    if prefs == ProjectPrefs::default() {
        state.projects.remove(&project);
    } else {
        state.projects.insert(project, prefs);
    }
    vec![Effect::SaveProjects(state.projects.clone())]
}

/// Whether the session still waits on this card, so the island draws it: a permission, or a
/// question asked here (one in the terminal is not a card).
pub(crate) fn shows(s: &Session, p: &Pending) -> bool {
    s.status == Status::Approval || s.status == Status::Question && !p.questions.is_empty()
}

/// Who answers a card: the island, or a paired device (ADR 0002) with what it signed.
#[derive(Debug)]
enum By {
    Island,
    Paired {
        device: String,
        counter: u64,
        binding: ledger::Binding,
    },
}

impl By {
    fn actor(&self) -> audit::Actor {
        match self {
            Self::Island => audit::Actor::Human,
            Self::Paired { .. } => audit::Actor::Phone,
        }
    }
}

/// A human's answer to a card, from the island or a paired phone: each redeems the card's offer
/// first, so it counts only for that very request, once, in time.
fn answer(state: &mut State, intent: Intent, by: &By, now: Instant) -> Vec<Effect> {
    match intent {
        Intent::Decide { request, decision } => {
            // A click on a card that is gone (answered elsewhere, timed out) does nothing. Allow
            // would run a question with no answers: only Answer settles one.
            let Some(p) = redeem_here(
                state,
                by,
                |p| {
                    p.request == request
                        && p.questions.is_empty()
                        && p.ask.whole()
                        && !(matches!(by, By::Paired { .. }) && p.target.len() > MAX_PHONE_TARGET)
                },
                now,
            ) else {
                return Vec::new();
            };
            let outcome = match decision {
                Decision::Allow => Outcome::Allowed,
                Decision::Deny => Outcome::Denied,
            };
            record_end(state, &p, outcome);
            settle(state, &p.session, now);
            let act = match decision {
                Decision::Allow => audit::Act::Allow,
                Decision::Deny => audit::Act::Deny,
            };
            vec![
                Effect::RespondPermission { request, decision },
                audited(state, &p, by.actor(), act),
            ]
        }
        Intent::DecidePlan { request } => {
            // A plan's card, on the island: a phone has no such button, and no other card is a plan.
            let Some(p) = redeem_here(
                state,
                by,
                |p| {
                    matches!(by, By::Island)
                        && p.request == request
                        && p.questions.is_empty()
                        && p.ask.whole()
                        && p.session.agent == AgentKind::Claude
                        && p.tool == "ExitPlanMode"
                },
                now,
            ) else {
                return Vec::new();
            };
            record_end(state, &p, Outcome::Allowed);
            settle(state, &p.session, now);
            vec![
                Effect::RespondPlan { request },
                audited(state, &p, by.actor(), audit::Act::AllowAcceptingEdits),
            ]
        }
        Intent::RevisePlan { request, feedback } => {
            let feedback = feedback
                .trim()
                .chars()
                .take(vults_protocol::MAX_FIELD_LEN)
                .collect::<String>();
            if feedback.is_empty() {
                return Vec::new();
            }
            // The same card as DecidePlan's: a plan's, on the island, shown whole.
            let Some(p) = redeem_here(
                state,
                by,
                |p| {
                    matches!(by, By::Island)
                        && p.request == request
                        && p.questions.is_empty()
                        && p.ask.whole()
                        && p.session.agent == AgentKind::Claude
                        && p.tool == "ExitPlanMode"
                },
                now,
            ) else {
                return Vec::new();
            };
            record_end(state, &p, Outcome::Denied);
            settle(state, &p.session, now);
            vec![
                Effect::RevisePlan { request, feedback },
                audited(state, &p, by.actor(), audit::Act::RevisePlan),
            ]
        }
        Intent::Answer { request, answers } => {
            let Some(p) = redeem_here(
                state,
                by,
                |p| p.request == request && fits(&p.questions, &answers),
                now,
            ) else {
                return Vec::new();
            };
            record_end(state, &p, Outcome::Answered);
            settle(state, &p.session, now);
            vec![
                Effect::AnswerQuestion { request, answers },
                audited(state, &p, by.actor(), audit::Act::Answer),
            ]
        }
        Intent::Release { request } => {
            // Sending a card to the terminal answers nothing, so the island does it without the
            // ledger; from a paired device it is still a message that must be its own, in time.
            let p = match by {
                By::Island => take_pending(state, |p| p.request == request),
                By::Paired { .. } => redeem_here(state, by, |p| p.request == request, now),
            };
            let Some(p) = p else {
                return Vec::new();
            };
            record_end(state, &p, Outcome::Released);
            settle(state, &p.session, now);
            vec![
                Effect::ReleasePermission(request),
                audited(state, &p, by.actor(), audit::Act::Release),
            ]
        }
        Intent::DecideAlways { request } => {
            let Some(p) = redeem_here(
                state,
                by,
                |p| {
                    p.request == request
                        && p.questions.is_empty()
                        && !p.ask.cut
                        && !(matches!(by, By::Paired { .. }) && p.target.len() > MAX_PHONE_TARGET)
                },
                now,
            ) else {
                return Vec::new();
            };
            record_end(state, &p, Outcome::Allowed);
            // A destructive call always asks: Always is only this Allow, and saves no rule.
            let destructive = policies::destructive(&p.tool, &p.target, &p.ask);
            let act = if destructive {
                audit::Act::Allow
            } else {
                audit::Act::AlwaysAllow
            };
            let mut effects = vec![
                Effect::RespondPermission {
                    request,
                    decision: Decision::Allow,
                },
                audited(state, &p, by.actor(), act),
            ];
            // The folder the card was offered in, the one the user saw (not where the agent is now).
            let cwd = p.cwd.clone().filter(|cwd| !destructive && is_absolute(cwd));
            settle(state, &p.session, now);
            // Without a folder there is nothing to scope the rule to: it is a plain Allow.
            if let Some(cwd) = cwd {
                let rule = Rule {
                    machine: p.machine,
                    agent: p.session.agent,
                    cwd,
                    tool: p.tool,
                    target: p.target,
                };
                // The same request may already wait again (an agent retrying): the new rule
                // answers it too, as it will answer every identical one from now on.
                let same: Vec<RequestId> = state
                    .pending
                    .iter()
                    .filter(|q| {
                        let cwd = q.cwd.as_ref();
                        // A cut card is never ruled, as a new request would not be: its full
                        // command may go on past what the rule allows.
                        !q.ask.cut
                            && q.questions.is_empty()
                            && q.machine == rule.machine
                            && q.session.agent == rule.agent
                            && q.tool == rule.tool
                            && q.target == rule.target
                            && cwd.is_some_and(|c| fspath::same(c, &rule.cwd))
                    })
                    .map(|q| q.request.clone())
                    .collect();
                for id in same {
                    if let Some(q) = take_pending(state, |p| p.request == id) {
                        record_end(state, &q, Outcome::Rule);
                        mark_ruled(state, &q.session);
                        settle(state, &q.session, now);
                        effects.push(audited(state, &q, audit::Actor::Rule, audit::Act::Allow));
                        effects.push(Effect::RespondPermission {
                            request: q.request,
                            decision: Decision::Allow,
                        });
                    }
                }
                if !state.rules.contains(&rule) {
                    state.rules.push(rule);
                    effects.push(Effect::SaveRules(state.rules.clone()));
                }
            }
            effects
        }
        // Not an answer to a card: `apply` never sends one here.
        _ => Vec::new(),
    }
}

/// A card goes on the line, and its offer into the ledger: answerable until the hook stops waiting.
/// (A reused request id never gets here: `on_agent` sends it to the terminal first.)
fn enqueue(state: &mut State, p: Pending) {
    if let Some(s) = state.sessions.get_mut(&p.session) {
        s.returned = None;
    }
    state
        .ledger
        .offer(p.request.clone(), ledger::Binding::of(&p), p.since, PENDING_TTL);
    state.pending.push_back(p);
}

/// Takes a card off the line, whatever ended it; its offer goes with it.
fn take_pending(state: &mut State, matches: impl Fn(&Pending) -> bool) -> Option<Pending> {
    let i = state.pending.iter().position(matches)?;
    let p = state.pending.remove(i)?;
    state.ledger.withdraw(&p.request);
    Some(p)
}

/// A human's answer: the card that `matches`, only if its offer redeems (still open, in time, for
/// this very request; from a paired device, for the binding it signed and with a new counter).
/// Anything else takes nothing.
fn redeem_here(
    state: &mut State,
    by: &By,
    matches: impl Fn(&Pending) -> bool,
    now: Instant,
) -> Option<Pending> {
    let p = state
        .pending
        .iter()
        .find(|p| matches(p) && (!matches!(by, By::Island) || !p.skipped))?;
    let request = p.request.clone();
    let (binding, device) = match by {
        By::Island => (ledger::Binding::of(p), ledger::Device::Island),
        By::Paired {
            device,
            counter,
            binding,
        } => (
            *binding,
            ledger::Device::Paired {
                id: device.clone(),
                counter: *counter,
            },
        ),
    };
    state.ledger.redeem(&request, binding, &device, now).ok()?;
    take_pending(state, |p| p.request == request)
}

/// The audit log's line for a card that left the line.
fn audited(state: &State, p: &Pending, actor: audit::Actor, act: audit::Act) -> Effect {
    let project = state.sessions.get(&p.session).map_or("", |s| s.project.as_str());
    Effect::Audit(
        audit::Audit::new(actor, act, p.session.agent.name(), project, &p.tool, &p.target).on(&p.machine),
    )
}

/// Notes how a card left the line, for the view.
fn record_end(state: &mut State, p: &Pending, outcome: Outcome) {
    if let Some(s) = state.sessions.get_mut(&p.session) {
        turns::decided(s, outcome);
    }
    state.ended.push_front(Ended {
        request: p.request.clone(),
        session: p.session.clone(),
        outcome,
    });
    state.ended.truncate(MAX_ENDED);
}

/// A permission of this session was settled: it works again, unless another one still waits.
fn settle(state: &mut State, key: &SessionKey, now: Instant) {
    if !state.pending.iter().any(|p| &p.session == key) {
        set_status(state, key, Status::Working, now);
    }
}

/// A card's hook stopped waiting: its question is the terminal's now, until the session moves on.
fn returned(state: &mut State, p: &Pending) {
    if let Some(s) = state.sessions.get_mut(&p.session) {
        s.returned = Some(Returned {
            tool: p.tool.clone(),
            target: p.target.clone(),
            description: p.ask.description.clone(),
            full: p.ask.full.clone(),
            cwd: p.cwd.clone(),
            question: !p.questions.is_empty(),
        });
    }
}

/// The session's latest step ran because of one of the user's rules.
fn mark_ruled(state: &mut State, key: &SessionKey) {
    if let Some(s) = state.sessions.get_mut(key) {
        mark(&mut s.ruled, s.step_count);
    }
}

/// Notes the latest step in `marks`, keeping as many as the steps kept.
fn mark(marks: &mut VecDeque<u32>, step: u32) {
    if step > 0 && marks.back() != Some(&step) {
        marks.push_back(step);
        if marks.len() > MAX_STEPS {
            marks.pop_front();
        }
    }
}

/// Blank text is no note.
fn note(text: String) -> Option<String> {
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_string())
}

fn set_status(state: &mut State, key: &SessionKey, status: Status, now: Instant) {
    if let Some(s) = state.sessions.get_mut(key) {
        s.status = status;
        s.updated = now;
    }
}

/// `/home/me/p` or `C:\p`: never a path the editor would read as an option.
fn is_absolute(path: &str) -> bool {
    fspath::key(path).is_some()
}

fn project_name(cwd: &str) -> Option<String> {
    let path = cwd.trim_end_matches(['/', '\\']);
    let name = path.rsplit(['/', '\\']).next()?;
    if name.is_empty() {
        return None;
    }
    // A user's own folder says who, not what: `~`, as a shell names it.
    let parent = &path[..path.len() - name.len()];
    let windows_home = parent.len() == 9
        && parent
            .get(1..)
            .is_some_and(|p| p.eq_ignore_ascii_case(r":\Users\"));
    let home = path == "/root" || matches!(parent, "/home/" | "/Users/") || windows_home;
    Some(if home { "~".to_string() } else { name.to_string() })
}

#[cfg(test)]
mod tests;
