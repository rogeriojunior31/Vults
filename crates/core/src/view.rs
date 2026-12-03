//! What the UI renders. Plain data, serialized to the webview as-is.

use serde::Serialize;

use crate::{
    Activity, AgentKind, AlertLevel, Attention, Diff, Outcome, Question, SessionKey, State, Status, Terminal,
    i18n,
};

#[derive(Serialize, Clone, Debug, PartialEq)]
#[cfg_attr(test, derive(ts_rs::TS))]
// `ts(optional)` touches only the TypeScript: the lab's older states leave those fields out.
pub struct ViewModel {
    #[cfg_attr(test, ts(as = "Option<crate::chat::ChatView>", optional))]
    pub chat: crate::chat::ChatView,
    pub sessions: Vec<SessionView>,
    pub approval: Option<ApprovalView>,
    /// Every permission card waiting, in line order (deferred ones included): a surface can show
    /// the line and answer any of them, each still by a click (ADR 0002). Questions are left out:
    /// they are answered on their own card.
    #[cfg_attr(test, ts(as = "Option<Vec<ApprovalView>>", optional))]
    pub waiting: Vec<ApprovalView>,
    pub alerts: Vec<AlertView>,
    /// Actionable items, including deferred offers; surfaces only choose their presentation.
    #[cfg_attr(test, ts(as = "Option<Vec<crate::attention::AttentionItem>>", optional))]
    pub inbox: Vec<crate::attention::AttentionItem>,
    /// The most any session wants the user.
    #[cfg_attr(test, ts(as = "Option<Attention>", optional))]
    pub attention: Attention,
    /// The cards that left the line most recently and how, newest first: a surface tells the user
    /// what became of the card it showed.
    #[cfg_attr(test, ts(as = "Option<Vec<EndedView>>", optional))]
    pub ended: Vec<EndedView>,
    /// Each switched-on connector's card, once it has polled.
    #[cfg_attr(test, ts(as = "Option<Vec<crate::board::BoardView>>", optional))]
    pub boards: Vec<crate::board::BoardView>,
    /// What Zeca wears today (`crate::looks`), if anything.
    #[cfg_attr(test, ts(optional = nullable))]
    pub look: Option<crate::looks::Outfit>,
    /// The session the user put in front, if any.
    #[cfg_attr(test, ts(optional = nullable))]
    pub focus: Option<SessionRef>,
    /// The session in front by [`State::front`]'s rule: the card's, the user's, the first.
    #[cfg_attr(test, ts(optional = nullable))]
    pub front: Option<SessionRef>,
    /// Do not disturb: surfaces make no sound. Cards still show.
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub dnd: bool,
    /// The screen is locked: surfaces rest (no animation, no timers).
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub locked: bool,
    /// "While you were away", until dismissed.
    #[cfg_attr(test, ts(optional = nullable))]
    pub digest: Option<crate::away::DigestView>,
    /// Last week's recap, on Monday morning, until read.
    #[cfg_attr(test, ts(optional = nullable))]
    pub recap: Option<crate::recap::CardView>,
    /// What Zeca kept for the user's return, in Quick's news, until read (K2).
    #[cfg_attr(test, ts(optional = nullable))]
    pub debrief: Option<crate::speech::DebriefView>,
}

/// One session, by its key on the wire (`SessionView`'s `agent`, `id` and `machine`).
#[derive(Serialize, Clone, Debug, PartialEq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct SessionRef {
    #[cfg_attr(test, ts(as = "ts::AgentKind"))]
    pub agent: AgentKind,
    pub id: String,
    #[cfg_attr(test, ts(type = "string"))]
    pub machine: crate::MachineId,
}

impl From<&SessionKey> for SessionRef {
    fn from(k: &SessionKey) -> Self {
        SessionRef {
            agent: k.agent,
            id: k.session_id.clone(),
            machine: k.machine.clone(),
        }
    }
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct EndedView {
    pub request: String,
    #[cfg_attr(test, ts(as = "ts::AgentKind"))]
    pub agent: AgentKind,
    pub session: String,
    /// The session's machine: with `agent` and `session`, its key.
    #[cfg_attr(test, ts(type = "string"))]
    pub machine: crate::MachineId,
    pub outcome: Outcome,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct AlertView {
    pub key: String,
    /// New each time the news arrives: the island sounds an alert once per `seq`.
    pub seq: u64,
    pub connector: String,
    pub level: AlertLevel,
    pub title: String,
    pub detail: String,
    /// The alert opens something when clicked.
    pub link: bool,
    /// It may open the island by itself (Settings → Zeca, *When Zeca speaks unasked*).
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub speak: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[cfg_attr(test, derive(ts_rs::TS))]
// `ts(optional)`: as on `ViewModel`.
pub struct SessionView {
    pub id: String,
    /// Where its agent runs: `local`, or `wsl:<distro name>`. Part of its key, with `agent` and
    /// `id`: a command that names the session sends it back.
    #[cfg_attr(test, ts(type = "string"))]
    pub machine: crate::MachineId,
    /// The machine's name for people (a WSL distro's), when it is not this computer.
    #[cfg_attr(test, ts(optional = nullable))]
    pub machine_name: Option<String>,
    #[cfg_attr(test, ts(as = "ts::AgentKind"))]
    pub agent: AgentKind,
    /// Another tool's name (`AgentKind::Other`), taken from its session id: `<name>/<id>`.
    #[cfg_attr(test, ts(optional = nullable))]
    pub agent_name: Option<String>,
    pub project: String,
    /// The agent's own name for the session, shown beside its project.
    #[cfg_attr(test, ts(optional = nullable))]
    pub title: Option<String>,
    /// The user's own name for the session, shown before every other.
    #[cfg_attr(test, ts(optional = nullable))]
    pub named: Option<String>,
    /// The project folder, where the chat works when this session is in front.
    pub cwd: Option<String>,
    pub status: Status,
    /// None while busy; false during the first 30 seconds of rest, then true until work returns.
    #[cfg_attr(test, ts(optional = nullable))]
    pub rested: Option<bool>,
    /// What the status asks of the user.
    pub attention: Attention,
    /// The card first in line is this session's, and its status still waits on it: the island
    /// shows that card, with this session in front.
    pub card: bool,
    /// A card of this session waits, first in line or behind another.
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub waiting: bool,
    /// The next card this session can show; deferred cards keep their request id.
    #[cfg_attr(test, ts(optional = nullable))]
    pub request: Option<String>,
    /// All of this session's waiting cards were explicitly deferred.
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub skipped: bool,
    /// *Open terminal* can bring it forward (`platform::jump`): its multiplexer's pane, or on KDE
    /// its window. Elsewhere a quick action offers its folder instead (ADR 0006).
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub raise: bool,
    /// Its project is muted: no sound for it here, no desktop notification.
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub muted: bool,
    /// Its terminal was in front when its turn ended (FF3): the finish needs no sound or reveal.
    /// Never set while it holds a card, so a card always sounds and opens.
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub watched: bool,
    /// Its project is pinned: it comes first on the wire.
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub pinned: bool,
    /// Working with no news for a while: its bird is flagged (`crate::silence`).
    #[cfg_attr(test, ts(optional = nullable))]
    pub silent: Option<crate::silence::Silence>,
    pub activity: Option<Activity>,
    pub step: Option<String>,
    /// The latest steps, oldest first, for the island's step ticker.
    pub steps: Vec<String>,
    /// What each of `steps` changed, when it is a finished edit; the full diff comes from
    /// [`State::diff`] by its step number.
    #[cfg_attr(test, ts(as = "Option<Vec<Option<DiffSummary>>>", optional))]
    pub diffs: Vec<Option<DiffSummary>>,
    /// The finished edits the session keeps, oldest first, past the ticker's steps: the Nest's
    /// Changes.
    #[cfg_attr(test, ts(as = "Option<Vec<ChangeView>>", optional))]
    pub changes: Vec<ChangeView>,
    /// Every file it changed so far, the latest last (at most 200).
    #[cfg_attr(test, ts(as = "Option<Vec<TouchedView>>", optional))]
    pub touched: Vec<TouchedView>,
    /// When each of `steps` started, in Unix seconds; none before the app said the time.
    #[cfg_attr(test, ts(as = "Option<Vec<Option<f64>>>", optional))]
    pub step_at: Vec<Option<i64>>,
    /// How many steps the session has taken so far.
    pub step_count: u32,
    /// A request that went back to its terminal: the agent asks there until it moves on.
    #[cfg_attr(test, ts(optional = nullable))]
    pub returned: Option<crate::Returned>,
    pub subagents: u32,
    /// What each running subagent is doing now, as steps read (*Reading main.rs*).
    pub delegates: Vec<String>,
    /// What it has cost so far at API prices, when its agent says: a subscription is not charged it.
    #[cfg_attr(test, ts(optional = nullable))]
    pub cost_usd: Option<f64>,
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub cost_estimated: bool,
    #[cfg_attr(test, ts(as = "Option<crate::metrics::MetricInfo>", optional))]
    pub metric_info: crate::metrics::MetricInfo,
    #[cfg_attr(test, ts(as = "Option<f64>", optional = nullable))]
    pub cost_age_secs: Option<u64>,
    #[cfg_attr(test, ts(as = "Option<f64>", optional = nullable))]
    pub elapsed_age_secs: Option<u64>,
    #[cfg_attr(test, ts(as = "Option<f64>", optional = nullable))]
    pub context_age_secs: Option<u64>,
    #[cfg_attr(test, ts(as = "Option<f64>", optional = nullable))]
    pub price_checked_at: Option<i64>,
    /// Monotonic ages: telemetry never pretends to be an activity event.
    #[cfg_attr(test, ts(as = "Option<f64>", optional))]
    pub event_age_secs: u64,
    #[cfg_attr(test, ts(as = "Option<f64>", optional = nullable))]
    pub metrics_age_secs: Option<u64>,
    #[cfg_attr(test, ts(as = "Option<f64>", optional = nullable))]
    pub metrics_checked_age_secs: Option<u64>,
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub metrics_failed: bool,
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub cost_failed: bool,
    /// Running time in the CLI's last report, including resumed runs; not app uptime.
    #[cfg_attr(test, ts(as = "Option<f64>", optional = nullable))]
    pub elapsed_ms: Option<u64>,
    /// Current context occupancy in the CLI's last report; unknown is never zero.
    #[cfg_attr(test, ts(optional = nullable))]
    pub context_percent: Option<f64>,
    /// Tokens in the CLI's last context report, including cache; not cumulative usage.
    #[cfg_attr(test, ts(as = "Option<f64>", optional = nullable))]
    pub context_tokens: Option<u64>,
    /// The question, the last reply or the error that goes with the status.
    pub note: Option<String>,
    /// The editor whose terminal the session runs in ("Cursor", "VS Code").
    pub editor: Option<&'static str>,
    /// Its bird's species, by the renderer's id (`crate::flock`, `ui/src/character/flock/species.ts`).
    /// Zeca keeps his own.
    pub species: &'static str,
    /// The user chose its project's species (it is not the pool's draw).
    pub bird_chosen: bool,
    /// Its roost's key and name, from the folder's repository; none outside one.
    #[cfg_attr(test, ts(optional = nullable))]
    pub roost_key: Option<String>,
    #[cfg_attr(test, ts(optional = nullable))]
    pub roost: Option<String>,
    /// The branch its folder has checked out.
    #[cfg_attr(test, ts(optional = nullable))]
    pub branch: Option<String>,
    /// Local servers its tool output named, the latest first, to open from its card (B2).
    pub servers: Vec<String>,
    /// A specialist conversation's run (`crate::specialist`): its profile, named and dressed as
    /// the profile is. Its `species` is the profile's too.
    #[cfg_attr(test, ts(optional = nullable))]
    pub specialist: Option<SpecialistView>,
}

/// Who a specialist's run on the wire is.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct SpecialistView {
    pub profile: String,
    pub name: String,
    pub look: crate::looks::Outfit,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[cfg_attr(test, derive(ts_rs::TS))]
/// A finished edit's counts; the island gets its lines from `Bridge.stepDiff` by `step`.
pub struct DiffSummary {
    pub step: u32,
    pub added: u32,
    pub removed: u32,
    pub files: usize,
}

/// A kept edit, as the Changes list names it.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ChangeView {
    pub text: String,
    pub step: u32,
    pub added: u32,
    pub removed: u32,
    pub files: usize,
}

/// A file the session changed: from its folder when inside it, else its whole path.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TouchedView {
    pub path: String,
    pub added: u32,
    pub removed: u32,
    pub edits: u32,
    /// The step whose kept diff shows its latest edit; none once that diff is gone.
    #[cfg_attr(test, ts(optional = nullable))]
    pub step: Option<u32>,
    /// Its place in that diff's files, for opening it.
    #[cfg_attr(test, ts(optional = nullable))]
    pub file: Option<usize>,
    /// Seen changed in its folder, never in an edit the agent told of: a command wrote it.
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub outside: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ApprovalView {
    pub request: String,
    /// The operation folder shown on this card and included in its signed binding.
    #[cfg_attr(test, ts(optional = nullable))]
    pub cwd: Option<String>,
    #[cfg_attr(test, ts(as = "ts::AgentKind"))]
    pub agent: AgentKind,
    /// The session that asked, to put it in front.
    pub session: String,
    /// That session's machine: with `agent` and `session`, its key.
    #[cfg_attr(test, ts(type = "string"))]
    pub machine: crate::MachineId,
    /// The machine's name for people (a WSL distro's), when it is not this computer.
    #[cfg_attr(test, ts(optional = nullable))]
    pub machine_name: Option<String>,
    pub project: String,
    pub tool: String,
    pub target: String,
    /// The agent's own words for the action ("Run the test suite").
    pub description: Option<String>,
    /// The whole command, when `target` had to cut it.
    pub full: Option<String>,
    /// `target` is only the start of the call: no Always for it.
    pub cut: bool,
    /// Lines an edit adds and removes; both 0 when it is not an edit.
    pub added: u32,
    pub removed: u32,
    /// A question card's questions, in order; empty for a permission.
    pub questions: Vec<Question>,
    /// How many permissions and questions wait, this one included.
    pub queue: usize,
    /// Why it asks, when there is more to say: destructive, or a policy asks first.
    #[cfg_attr(test, ts(optional = nullable))]
    pub why: Option<crate::policies::AskWhy>,
    /// The worst the call can do, by the policies' fixed rules (K3); none for a question or a plan.
    #[cfg_attr(test, ts(optional = nullable))]
    pub risk: Option<crate::risk::Risk>,
    /// That risk as one whole sentence for the card.
    #[cfg_attr(test, ts(optional = nullable))]
    pub risk_line: Option<String>,
    /// What it acts on outside the session's project folder, when both are known; never a guess.
    #[cfg_attr(test, ts(optional = nullable))]
    pub outside: Option<String>,
    /// The reminders it has earned by waiting (the attention ladder): one more sound each.
    #[cfg_attr(test, ts(as = "Option<u32>", optional))]
    pub reminders: u32,
    /// When it goes back to its terminal, in Unix seconds (the hook's deadline less a grace), so
    /// every surface counts down to the same moment however late it opened. None until the app has
    /// told the core the wall clock.
    #[cfg_attr(test, ts(type = "number", optional = nullable))]
    pub expires_at: Option<i64>,
}

impl State {
    /// The next rest boundary: app wakes exactly then, even if no hook event arrives.
    pub fn next_rest(&self) -> Option<std::time::Instant> {
        self.sessions
            .values()
            .filter_map(|s| s.rest_since.map(|at| at + crate::REST_AFTER))
            .filter(|at| self.now.is_none_or(|now| *at > now))
            .min()
    }
    /// The diff of a session's step, while the step is kept.
    pub fn diff(&self, key: &SessionKey, step: u32) -> Option<&Diff> {
        let s = self.sessions.get(key)?;
        s.diffs.iter().find(|c| c.step == step).map(|c| &c.diff)
    }

    /// The sessions every surface shows, in their order: pinned projects first, then the first to
    /// arrive first. Hidden projects are left out unless a card of theirs waits. Next and previous
    /// move along it.
    pub fn ordered(&self) -> Vec<&crate::Session> {
        let mut sessions: Vec<_> = self.sessions.values().filter(|s| self.visible(s)).collect();
        sessions.sort_by(|a, b| {
            (!self.prefs(a).pin)
                .cmp(&!self.prefs(b).pin)
                .then_with(|| a.started.cmp(&b.started))
                .then_with(|| a.key.cmp(&b.key))
        });
        sessions
    }

    /// The session whose card is first in line, while its status still waits on it: the card is
    /// what the user must see. A question in the terminal is not the card: only one asked here is.
    pub(crate) fn active_card(&self) -> Option<&crate::Pending> {
        self.pending.iter().find(|p| !p.skipped)
    }

    pub(crate) fn card_session(&self) -> Option<&SessionKey> {
        let p = self.active_card()?;
        let s = self.sessions.get(&p.session)?;
        crate::shows(s, p).then_some(&p.session)
    }

    /// Who is in front: the session whose card waits, else the one the user chose, else the first.
    /// Work alone never moves it: the birds would trade places with every prompt. Every surface
    /// agrees on it (ADR 0006).
    pub fn front(&self) -> Option<&SessionKey> {
        self.card_session()
            .or(self.focus.as_ref())
            .or_else(|| self.ordered().first().map(|s| &s.key))
    }

    /// A waiting card as the surfaces draw it.
    fn approval_view(&self, p: &crate::Pending) -> ApprovalView {
        // A plan is read, not run: its card says what the plan does, not a tool's risk.
        let risk = (p.questions.is_empty() && p.tool != "ExitPlanMode")
            .then(|| crate::risk::of(&p.tool, &p.target, &p.ask));
        ApprovalView {
            request: p.request.0.clone(),
            agent: p.session.agent,
            session: p.session.session_id.clone(),
            machine: p.session.machine.clone(),
            machine_name: p.session.machine.distro().map(str::to_owned),
            project: self
                .sessions
                .get(&p.session)
                .map(|s| s.project.clone())
                .unwrap_or_default(),
            tool: p.tool.clone(),
            target: p.target.clone(),
            cwd: p.cwd.clone(),
            description: p.ask.description.clone(),
            full: p.ask.full.clone(),
            cut: p.ask.cut,
            added: p.ask.added,
            removed: p.ask.removed,
            questions: p.questions.clone(),
            queue: self.pending.len(),
            why: p
                .questions
                .is_empty()
                .then(|| {
                    let s = self.sessions.get(&p.session);
                    crate::policies::why_ask(
                        &self.policies,
                        &crate::policies::Call {
                            machine: &p.machine,
                            agent: p.session.agent,
                            root: s.and_then(|s| s.root.as_deref()),
                            cwd: p.cwd.as_deref(),
                            tool: &p.tool,
                            target: &p.target,
                            ask: &p.ask,
                        },
                    )
                })
                .flatten(),
            risk,
            risk_line: risk.map(|r| i18n::risk(self.lang, r)),
            outside: p
                .questions
                .is_empty()
                .then(|| {
                    let root = self.sessions.get(&p.session).and_then(|s| s.root.as_deref());
                    crate::risk::outside(root, p.cwd.as_deref(), &p.tool, &p.target, &p.ask)
                })
                .flatten(),
            reminders: p.reminders,
            expires_at: self.clock.map(|(at, unix)| {
                let deadline = p.since + crate::PENDING_TTL;
                let secs = |d: std::time::Duration| i64::try_from(d.as_secs()).unwrap_or(i64::MAX);
                match deadline.checked_duration_since(at) {
                    Some(ahead) => unix.saturating_add(secs(ahead)),
                    None => unix.saturating_sub(secs(at.saturating_duration_since(deadline))),
                }
            }),
        }
    }

    pub fn view(&self) -> ViewModel {
        let sessions = self.ordered();
        let species = crate::flock::species(
            self.flock,
            self.season,
            &self.breeds,
            &self.projects,
            self.sessions.values().filter(|s| s.specialist.is_none()),
        );
        let card = self.card_session();
        let sessions: Vec<SessionView> = sessions
            .into_iter()
            .map(|s| {
                let pending: Vec<_> = self
                    .pending
                    .iter()
                    .filter(|p| p.session == s.key && crate::shows(s, p))
                    .collect();
                SessionView {
                    id: s.key.session_id.clone(),
                    machine: s.key.machine.clone(),
                    machine_name: s.key.machine.distro().map(str::to_owned),
                    agent: s.key.agent,
                    agent_name: (s.key.agent == AgentKind::Other && s.specialist.is_none())
                        .then(|| s.key.session_id.split_once('/').map(|(name, _)| name.to_string()))
                        .flatten(),
                    project: s.project.clone(),
                    title: s.title.clone(),
                    named: s.named.clone(),
                    cwd: s.cwd.clone(),
                    status: s.status,
                    rested: s.rest_since.map(|at| {
                        self.now
                            .is_some_and(|now| now.saturating_duration_since(at) >= crate::REST_AFTER)
                    }),
                    // A loud quiet bird is worth a glance on every surface (ADR 0006), not news.
                    attention: match (s.status, s.watch.level) {
                        _ if s.returned.is_some() => Attention::NeedsYou,
                        (Status::Working, Some(crate::silence::Silence::Loud)) => Attention::Info,
                        _ => s.attention(),
                    },
                    card: card == Some(&s.key),
                    waiting: !pending.is_empty(),
                    request: pending
                        .iter()
                        .find(|p| !p.skipped)
                        .or_else(|| pending.first())
                        .map(|p| p.request.0.clone()),
                    skipped: !pending.is_empty() && pending.iter().all(|p| p.skipped),
                    // A distro's terminal is not a window this computer can find by its pid (B16).
                    raise: s.key.machine.is_local() && raises(&s.terminal),
                    muted: self.prefs(s).mute,
                    // A specialist's chat in view is its terminal in front: its end is no news.
                    watched: (self.watched.as_ref() == Some(&s.key)
                        || s.specialist
                            .as_ref()
                            .is_some_and(|p| p.seen || crate::specialist::in_view(self, &p.profile)))
                        && pending.is_empty(),
                    pinned: self.prefs(s).pin,
                    silent: s.watch.level.filter(|_| s.status == Status::Working),
                    activity: s.activity,
                    step: steps(self, s).pop(),
                    steps: steps(self, s),
                    diffs: diffs(s),
                    changes: changes(self, s),
                    touched: touched(s),
                    step_at: s.step_at.iter().copied().collect(),
                    step_count: s.step_count,
                    returned: s.returned.clone(),
                    subagents: s.subagents,
                    delegates: s
                        .delegates
                        .iter()
                        .map(|(_, st)| i18n::step(self.lang, st.activity, &st.tool, st.detail.as_deref()))
                        .collect(),
                    cost_usd: s.cost_usd,
                    cost_estimated: s.cost_estimated,
                    metric_info: s.metric_info.clone(),
                    cost_age_secs: s
                        .cost_at
                        .zip(self.now)
                        .map(|(at, now)| now.saturating_duration_since(at).as_secs()),
                    elapsed_age_secs: s
                        .elapsed_at
                        .zip(self.now)
                        .map(|(at, now)| now.saturating_duration_since(at).as_secs()),
                    context_age_secs: s
                        .context_at
                        .zip(self.now)
                        .map(|(at, now)| now.saturating_duration_since(at).as_secs()),
                    price_checked_at: s.price_checked_at,
                    event_age_secs: self
                        .now
                        .unwrap_or(s.event_at)
                        .saturating_duration_since(s.event_at)
                        .as_secs(),
                    metrics_age_secs: s
                        .metrics_at
                        .map(|at| self.now.unwrap_or(at).saturating_duration_since(at).as_secs()),
                    metrics_checked_age_secs: s
                        .metrics_checked_at
                        .map(|at| self.now.unwrap_or(at).saturating_duration_since(at).as_secs()),
                    metrics_failed: s.metrics_failed,
                    cost_failed: s.cost_failed,
                    elapsed_ms: s.elapsed_ms,
                    context_percent: s.context_percent,
                    context_tokens: s.context_tokens,
                    note: s.note.clone(),
                    editor: editor(&s.terminal),
                    species: s
                        .specialist
                        .as_ref()
                        .map_or_else(|| species[&s.key], |p| p.species),
                    specialist: s.specialist.as_ref().map(|p| SpecialistView {
                        profile: p.profile.clone(),
                        name: p.name.clone(),
                        look: p.look,
                    }),
                    bird_chosen: self
                        .prefs(s)
                        .species
                        .as_deref()
                        .and_then(crate::flock::chosen)
                        .is_some(),
                    roost_key: s.repo.as_ref().map(|r| r.key.clone()),
                    roost: s.repo.as_ref().map(|r| r.name.clone()),
                    branch: s.repo.as_ref().and_then(|r| r.branch.clone()),
                    servers: s.servers.clone(),
                }
            })
            .collect();
        let boards = crate::board::view(self);
        ViewModel {
            chat: crate::chat::view(&sessions, self.local_hour, self.lang),
            inbox: crate::attention::view(self, &boards),
            attention: sessions
                .iter()
                .map(|s| s.attention)
                .max()
                .unwrap_or(Attention::Quiet),
            sessions,
            approval: self.active_card().map(|p| self.approval_view(p)),
            waiting: self
                .pending
                .iter()
                .filter(|p| p.questions.is_empty())
                .map(|p| self.approval_view(p))
                .collect(),
            ended: self
                .ended
                .iter()
                .map(|e| EndedView {
                    request: e.request.0.clone(),
                    agent: e.session.agent,
                    session: e.session.session_id.clone(),
                    machine: e.session.machine.clone(),
                    outcome: e.outcome,
                })
                .collect(),
            alerts: self
                .alerts
                .iter()
                .map(|a| AlertView {
                    key: a.key.clone(),
                    seq: a.seq,
                    connector: a.connector.clone(),
                    level: a.level,
                    title: a.title.clone(),
                    detail: a.detail.clone(),
                    link: a.url.is_some(),
                    speak: self.speech.alert_speaks(a.seq),
                })
                .collect(),
            boards,
            look: self.outfit.worn(self.today),
            focus: self.focus.as_ref().map(SessionRef::from),
            front: self.front().map(SessionRef::from),
            dnd: self.dnd_until.is_some(),
            locked: self.locked,
            digest: crate::away::view(self),
            recap: crate::recap::card_view(self),
            debrief: crate::speech::view(self),
        }
    }
}

/// VS Code and its forks all set `TERM_PROGRAM=vscode`; the binary behind git's askpass names the fork.
pub(crate) fn editor(t: &Terminal) -> Option<&'static str> {
    let env = |k: &str| t.env.get(k).map(String::as_str);
    if env("TERM_PROGRAM") != Some("vscode") && env("VSCODE_PID").is_none() {
        // Claude Code's VS Code extension says so itself, with no editor terminal around it.
        return (env("CLAUDE_CODE_ENTRYPOINT") == Some("claude-vscode")).then_some("VS Code");
    }
    // The program's own name, on Windows too: a VS Code under a folder named after Cursor is VS Code.
    let binary = env("VSCODE_GIT_ASKPASS_NODE")
        .and_then(|p| p.rsplit(['/', '\\']).next())
        .unwrap_or_default()
        .to_ascii_lowercase();
    Some(
        if binary.starts_with("cursor") || env("CURSOR_TRACE_ID").is_some() {
            "Cursor"
        } else {
            "VS Code"
        },
    )
}

/// What `platform::jump` can act on: a multiplexer's pane (herdr, tmux, kitty/wezterm with their
/// sockets), or, with the agent's process known, a window on KDE or in an X11 session. Elsewhere
/// on Wayland `jump` still tries an XWayland window, but that is not promised (ADR 0006). Keep in
/// step with `platform::jump::methods`.
fn raises(t: &Terminal) -> bool {
    let has = |k: &str| t.env.get(k).is_some_and(|v| !v.trim().is_empty());
    let env = |k: &str| t.env.get(k).map_or("", String::as_str);
    let pane = ["HERDR_WORKSPACE_ID", "TMUX_PANE"].into_iter().any(has)
        || (has("KITTY_WINDOW_ID") && has("KITTY_LISTEN_ON"))
        || (env("WEZTERM_PANE").parse::<u64>().is_ok()
            && env("WEZTERM_UNIX_SOCKET").starts_with('/')
            && env("WEZTERM_UNIX_SOCKET").len() <= 107
            && !env("WEZTERM_UNIX_SOCKET").chars().any(char::is_control));
    let kde = env("XDG_CURRENT_DESKTOP")
        .split(':')
        .any(|d| d.eq_ignore_ascii_case("kde"));
    let x11 = env("XDG_SESSION_TYPE").eq_ignore_ascii_case("x11")
        || (!has("XDG_SESSION_TYPE") && !has("WAYLAND_DISPLAY") && has("DISPLAY"));
    pane || (t.pid.is_some() && (kde || x11))
}

/// The session's kept steps as text, oldest first; those a rule allowed say so.
fn steps(state: &State, s: &crate::Session) -> Vec<String> {
    // Step numbers count from 1; the kept ones are the last `steps.len()`.
    let first = s.step_count + 1 - s.steps.len() as u32;
    s.steps
        .iter()
        .enumerate()
        .map(|(i, st)| {
            let text = i18n::step(state.lang, st.activity, &st.tool, st.detail.as_deref());
            let n = first + i as u32;
            if s.ruled.contains(&n) {
                i18n::ruled_step(state.lang, &text)
            } else if s.policed.contains(&n) {
                i18n::policy_step(state.lang, &text)
            } else {
                text
            }
        })
        .collect()
}

/// One per kept step, in the same order as [`steps`].
fn diffs(s: &crate::Session) -> Vec<Option<DiffSummary>> {
    let first = s.step_count + 1 - s.steps.len() as u32;
    (0..s.steps.len() as u32)
        .map(|i| {
            let n = first + i;
            s.diffs.iter().find(|c| c.step == n).map(summary)
        })
        .collect()
}

fn summary(c: &crate::Change) -> DiffSummary {
    DiffSummary {
        step: c.step,
        added: c.diff.added(),
        removed: c.diff.removed(),
        files: c.diff.files.len(),
    }
}

fn changes(state: &State, s: &crate::Session) -> Vec<ChangeView> {
    s.diffs
        .iter()
        .map(|c| {
            let d = summary(c);
            ChangeView {
                text: i18n::step(state.lang, c.of.activity, &c.of.tool, c.of.detail.as_deref()),
                step: d.step,
                added: d.added,
                removed: d.removed,
                files: d.files,
            }
        })
        .collect()
}

fn touched(s: &crate::Session) -> Vec<TouchedView> {
    let base = s.root.as_deref().or(s.cwd.as_deref());
    s.touched
        .iter()
        .map(|t| {
            let file = s.diffs.iter().find(|c| c.step == t.step).and_then(|c| {
                let cwd = s.cwd.as_deref();
                c.diff
                    .files
                    .iter()
                    .position(|f| crate::full_path(cwd, &f.path) == t.path)
            });
            TouchedView {
                path: relative(base, &t.path).to_string(),
                added: t.added,
                removed: t.removed,
                edits: t.edits,
                step: file.map(|_| t.step),
                file,
                outside: t.outside,
            }
        })
        .collect()
}

/// `src/main.rs` for `/w/src/main.rs` in `/w`; any other path as it is.
fn relative<'a>(base: Option<&str>, path: &'a str) -> &'a str {
    base.map(|b| b.trim_end_matches(['/', '\\']))
        .filter(|b| !b.is_empty())
        .and_then(|b| path.strip_prefix(b))
        .and_then(|rest| rest.strip_prefix(['/', '\\']))
        .filter(|rest| !rest.is_empty())
        .unwrap_or(path)
}

/// `ui/src/view.gen.ts`: these types as TypeScript, so the island cannot drift from them.
#[cfg(test)]
pub(crate) mod ts {
    use serde::Serialize;
    use ts_rs::{Config, TS};

    use super::*;
    use crate::board::{
        BoardView, CheckRun, CheckState, Checks, Facts, Group, Release, Reviewer, RowDiff, RowView, Said,
        Verdict,
    };
    use crate::{Choice, FileDiff, Hunk, looks::Outfit};

    const PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../ui/src/view.gen.ts");
    const REGEN: &str = "VULTS_REGEN=1 cargo test -p vults-core view_ts";

    /// `AgentKind` lives in the protocol crate, which stays free of ts-rs: a twin, held to it below.
    #[derive(Serialize, TS)]
    #[serde(rename_all = "lowercase")]
    pub(crate) enum AgentKind {
        Claude,
        Codex,
        OpenCode,
        Qwen,
        Copilot,
        Other,
    }

    #[test]
    fn agent_kind_twin_serializes_the_same() {
        use vults_protocol::AgentKind as Real;
        for real in [
            Real::Claude,
            Real::Codex,
            Real::OpenCode,
            Real::Qwen,
            Real::Copilot,
            Real::Other,
        ] {
            // Exhaustive: a new agent fails to build here until the twin has it.
            let twin = match real {
                Real::Claude => AgentKind::Claude,
                Real::Codex => AgentKind::Codex,
                Real::OpenCode => AgentKind::OpenCode,
                Real::Qwen => AgentKind::Qwen,
                Real::Copilot => AgentKind::Copilot,
                Real::Other => AgentKind::Other,
            };
            assert_eq!(
                serde_json::to_string(&real).expect("agent kind"),
                serde_json::to_string(&twin).expect("twin")
            );
        }
    }

    fn typescript() -> String {
        // `seq` is a u64 but stays far below 2^53: a plain number, as JSON delivers it.
        let cfg = Config::new().with_large_int("number");
        let decls = [
            AgentKind::decl(&cfg),
            Status::decl(&cfg),
            Attention::decl(&cfg),
            Activity::decl(&cfg),
            AlertLevel::decl(&cfg),
            Outfit::decl(&cfg),
            crate::Returned::decl(&cfg),
            ViewModel::decl(&cfg),
            crate::chat::ChatView::decl(&cfg),
            crate::chat::ChatSuggestion::decl(&cfg),
            crate::chat::ChatFollowup::decl(&cfg),
            crate::AttentionItem::decl(&cfg),
            crate::AttentionSource::decl(&cfg),
            crate::metrics::TimeKind::decl(&cfg),
            crate::metrics::CostSource::decl(&cfg),
            crate::metrics::MetricInfo::decl(&cfg),
            SessionView::decl(&cfg),
            SpecialistView::decl(&cfg),
            DiffSummary::decl(&cfg),
            ChangeView::decl(&cfg),
            TouchedView::decl(&cfg),
            ApprovalView::decl(&cfg),
            EndedView::decl(&cfg),
            SessionRef::decl(&cfg),
            Outcome::decl(&cfg),
            crate::silence::Silence::decl(&cfg),
            crate::policies::AskWhy::decl(&cfg),
            crate::risk::Risk::decl(&cfg),
            crate::away::DigestView::decl(&cfg),
            crate::recap::WeekView::decl(&cfg),
            crate::recap::ProjectWeek::decl(&cfg),
            crate::recap::GridDay::decl(&cfg),
            crate::recap::CardView::decl(&cfg),
            crate::speech::DebriefView::decl(&cfg),
            Question::decl(&cfg),
            Choice::decl(&cfg),
            AlertView::decl(&cfg),
            BoardView::decl(&cfg),
            RowView::decl(&cfg),
            Group::decl(&cfg),
            Checks::decl(&cfg),
            Verdict::decl(&cfg),
            Facts::decl(&cfg),
            RowDiff::decl(&cfg),
            Reviewer::decl(&cfg),
            Said::decl(&cfg),
            CheckRun::decl(&cfg),
            CheckState::decl(&cfg),
            Release::decl(&cfg),
            Diff::decl(&cfg),
            FileDiff::decl(&cfg),
            Hunk::decl(&cfg),
        ];
        let mut out = format!("// Generated from crates/core by `{REGEN}`. Do not edit.\n");
        for d in decls {
            out.push('\n');
            // A declaration starts with `type`, or with its doc comment and then `type`.
            let d = match d.strip_prefix("type ") {
                Some(rest) => format!("export type {rest}"),
                None => d.replacen("\ntype ", "\nexport type ", 1),
            };
            // ts-rs leaves trailing spaces; an editor trimming them must not make the file stale.
            for line in d.lines() {
                out.push_str(line.trim_end());
                out.push('\n');
            }
        }
        out
    }

    #[test]
    fn view_ts_is_up_to_date() {
        let ts = typescript();
        if std::env::var_os("VULTS_REGEN").is_some() {
            std::fs::write(PATH, &ts).expect("write ui/src/view.gen.ts");
        }
        let on_disk = std::fs::read_to_string(PATH).unwrap_or_default();
        assert!(on_disk == ts, "ui/src/view.gen.ts is stale: run `{REGEN}`");
    }
}
