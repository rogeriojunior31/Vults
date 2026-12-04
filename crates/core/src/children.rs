//! A session's subagents: one [`Child`] each, keyed by its id (or, before it has one, by the call
//! that spawned it). Only the main agent's events move the session; a child's move its child.
//!
//! Rules (each guards a leak seen live):
//! - the main agent's spawn call adds a `Spawning` child keyed by its call id;
//! - a subagent's start, or the first event of an id the session never heard, claims the child
//!   spawned by the same call, else the oldest `Spawning` one, else adds one;
//! - a stop acts only on a child it names (an id-less stop on the oldest id-less child): an
//!   unknown id is ignored, and so is an empty kind, Claude Code's internal helper that stops after
//!   the turn's Stop with no start;
//! - a spawn call's end retires its child only while nothing claimed it (a synchronous spawn, or an
//!   agent that sends no start); a claimed child that outlives its call runs in the background;
//! - a new prompt drops id-less `Spawning` children; a failed turn or a session's end closes all;
//! - a live child with no event of its own for [`CHILD_SILENT`] is counted out.

use std::time::{Duration, Instant};

use serde::Serialize;

use crate::{AgentEvent, Pending, Session, Status, Step, i18n};

/// Children a session keeps: finished ones go first, so a leak can never grow without end.
pub const CHILDREN_KEPT: usize = 8;
/// A live child silent this long is counted out: a stop that never came must not keep it running.
pub const CHILD_SILENT: Duration = crate::HELD_SILENT;
/// A child its agent's own records stopped listing still gets this long since its last event:
/// the records may lag behind the hooks.
const ALIVE_GRACE: Duration = Duration::from_secs(60);

/// What an agent said about one of its subagents, besides its id.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct SubagentInfo {
    /// Its type ("Explore"); `Some("")` is Claude Code's internal helper, never a child.
    pub kind: Option<String>,
    /// Its own transcript, when the agent names one.
    pub transcript: Option<String>,
    /// On a stop: its last reply, or the error it ended on, as one line.
    pub message: Option<String>,
    /// It ended on an error.
    pub failed: bool,
}

impl SubagentInfo {
    fn helper(&self) -> bool {
        self.kind.as_deref() == Some("")
    }
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum ChildState {
    /// Its spawn call started; no event of its own yet.
    Spawning,
    Running,
    /// One of its cards waits for the user.
    Waiting,
    Done,
    Failed,
    /// Counted out without a stop of its own: silent too long, or its session failed or ended.
    Stopped,
}

impl ChildState {
    pub fn live(self) -> bool {
        matches!(self, Self::Spawning | Self::Running | Self::Waiting)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Child {
    pub id: Option<String>,
    /// The main agent's call that spawned it, when the agent names its calls.
    pub spawn_call: Option<String>,
    /// That call's tool: an id-less call's end is matched by it.
    pub tool: String,
    pub kind: Option<String>,
    /// What the spawn call said it is for.
    pub label: Option<String>,
    pub transcript: Option<String>,
    /// It outlived its spawn call, or its main agent's stop.
    pub background: bool,
    pub state: ChildState,
    pub started: Instant,
    pub last_event: Instant,
    pub last_step: Option<Step>,
    pub steps: u32,
    /// Its last words, from its stop.
    pub said: Option<String>,
}

impl Child {
    fn new(tool: String, now: Instant) -> Self {
        Self {
            id: None,
            spawn_call: None,
            tool,
            kind: None,
            label: None,
            transcript: None,
            background: false,
            state: ChildState::Running,
            started: now,
            last_event: now,
            last_step: None,
            steps: 0,
            said: None,
        }
    }
}

/// A child as the island and the Nest show it.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ChildView {
    /// Stable while it lives: its id, else its spawn call's, else its place.
    pub key: String,
    pub kind: Option<String>,
    pub label: Option<String>,
    pub state: ChildState,
    /// Its latest step as read (*Reading main.rs*), or its last words once it ended.
    pub doing: Option<String>,
    pub steps: u32,
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub background: bool,
    /// When it started, in Unix seconds; none before the app said the time.
    #[cfg_attr(test, ts(as = "Option<f64>"))]
    pub since: Option<i64>,
}

impl Session {
    /// Its live subagents.
    pub fn subagents(&self) -> u32 {
        u32::try_from(self.children.iter().filter(|c| c.state.live()).count()).unwrap_or(u32::MAX)
    }
}

/// A subagent's own lifecycle is its child's, never the session's: an agent that reports a
/// child's start or stop as plain session events (one conversation per subagent) is read so.
pub(crate) fn as_child(agent_id: Option<&str>, event: AgentEvent) -> AgentEvent {
    if agent_id.is_none() {
        return event;
    }
    match event {
        AgentEvent::SessionStarted | AgentEvent::PromptSubmitted => {
            AgentEvent::SubagentStarted(SubagentInfo::default())
        }
        AgentEvent::Stopped { message } => AgentEvent::SubagentStopped(SubagentInfo {
            message,
            ..SubagentInfo::default()
        }),
        AgentEvent::StopFailed { error } => AgentEvent::SubagentStopped(SubagentInfo {
            message: error,
            failed: true,
            ..SubagentInfo::default()
        }),
        AgentEvent::SessionEnded => AgentEvent::SubagentStopped(SubagentInfo::default()),
        e => e,
    }
}

/// The main agent started a subagent call.
pub(crate) fn spawn(session: &mut Session, call_id: Option<&str>, step: &Step, now: Instant) {
    let mut child = Child::new(step.tool.clone(), now);
    child.spawn_call = call_id.map(str::to_string);
    child.label.clone_from(&step.detail);
    child.state = ChildState::Spawning;
    session.children.push(child);
    trim(session);
}

/// The main agent's call ended: its child, if nothing claimed it, ended with it. True when a
/// live child was counted out.
pub(crate) fn call_ended(
    session: &mut Session,
    call_id: Option<&str>,
    tool: Option<&str>,
    now: Instant,
) -> bool {
    let at = match call_id {
        Some(call) => session
            .children
            .iter()
            .position(|c| c.spawn_call.as_deref() == Some(call)),
        None => session.children.iter().position(|c| {
            c.state == ChildState::Spawning && c.spawn_call.is_none() && Some(c.tool.as_str()) == tool
        }),
    };
    let Some(child) = at.map(|i| &mut session.children[i]) else {
        return false;
    };
    match child.state {
        ChildState::Spawning => {
            child.state = ChildState::Done;
            child.last_event = now;
            true
        }
        s if s.live() => {
            child.background = true;
            false
        }
        _ => false,
    }
}

/// The child an event of `id` belongs to, claimed or added as the rules say.
fn claim(session: &mut Session, id: Option<&str>, call_id: Option<&str>, now: Instant) -> usize {
    let known = id.and_then(|id| session.children.iter().rposition(|c| c.id.as_deref() == Some(id)));
    if let Some(i) = known {
        return i;
    }
    let spawning = |c: &Child| c.state == ChildState::Spawning && c.id.is_none();
    let by_call = call_id.and_then(|call| {
        session
            .children
            .iter()
            .position(|c| spawning(c) && c.spawn_call.as_deref() == Some(call))
    });
    // An id names the oldest child heard without one (an id-less start); no id claims only a spawn.
    let unnamed = |c: &Child| c.id.is_none() && if id.is_some() { c.state.live() } else { spawning(c) };
    let i = match by_call.or_else(|| session.children.iter().position(unnamed)) {
        Some(i) => i,
        None => {
            session.children.push(Child::new(String::new(), now));
            trim(session);
            session.children.len() - 1
        }
    };
    let child = &mut session.children[i];
    child.id = id.map(str::to_string);
    child.state = ChildState::Running;
    i
}

/// A subagent's start.
pub(crate) fn started(
    session: &mut Session,
    id: Option<&str>,
    call_id: Option<&str>,
    info: SubagentInfo,
    now: Instant,
) {
    if info.helper() {
        return;
    }
    let i = claim(session, id, call_id, now);
    let child = &mut session.children[i];
    if !child.state.live() {
        child.state = ChildState::Running;
    }
    child.last_event = now;
    if info.kind.is_some() {
        child.kind = info.kind;
    }
    if info.transcript.is_some() {
        child.transcript = info.transcript;
    }
}

/// A subagent's stop. True when it closed a live child.
pub(crate) fn stopped(session: &mut Session, id: Option<&str>, info: SubagentInfo, now: Instant) -> bool {
    if info.helper() {
        return false;
    }
    let at = match id {
        Some(id) => session
            .children
            .iter()
            .rposition(|c| c.state.live() && c.id.as_deref() == Some(id)),
        None => session
            .children
            .iter()
            .position(|c| c.state.live() && c.id.is_none()),
    };
    let Some(child) = at.map(|i| &mut session.children[i]) else {
        return false;
    };
    child.state = if info.failed {
        ChildState::Failed
    } else {
        ChildState::Done
    };
    child.last_event = now;
    child.said = info.message.or(child.said.take());
    if info.kind.is_some() {
        child.kind = info.kind;
    }
    true
}

/// Any other event of a subagent: its child is running, and says what it does.
pub(crate) fn heard(
    session: &mut Session,
    id: &str,
    call_id: Option<&str>,
    event: &AgentEvent,
    now: Instant,
) {
    // Its start may never come (agy, Copilot): the first event stands for it.
    let i = claim(session, Some(id), call_id, now);
    let child = &mut session.children[i];
    child.state = ChildState::Running;
    child.last_event = now;
    if let AgentEvent::ToolStarted(step) | AgentEvent::Edited { step, .. } = event {
        child.last_step = Some(step.clone());
        child.steps = child.steps.saturating_add(1);
    }
}

/// The session says it delegates only while its main agent is idle and a child runs; the last
/// child's stop then finishes it (`release_held`).
pub(crate) fn delegating(session: &mut Session) {
    if session.subagents() > 0 && matches!(session.status, Status::Idle | Status::Finished) {
        session.held = true;
        session.status = Status::Working;
        session.activity = Some(crate::Activity::Subagent);
    }
}

/// The main agent stopped: every child still live runs on its own now.
pub(crate) fn main_stopped(session: &mut Session) {
    for c in session.children.iter_mut().filter(|c| c.state.live()) {
        c.background = true;
    }
}

/// A new prompt: spawn calls nothing claimed never will be; ended children are old news.
pub(crate) fn prompt(session: &mut Session) {
    session
        .children
        .retain(|c| c.state.live() && !(c.state == ChildState::Spawning && c.id.is_none()));
}

/// The turn failed, or the session ended: nothing of it runs on.
pub(crate) fn close_all(session: &mut Session, now: Instant) {
    for c in session.children.iter_mut().filter(|c| c.state.live()) {
        c.state = ChildState::Stopped;
        c.last_event = now;
    }
}

/// Counts out each live child silent too long. True when one was.
pub(crate) fn sweep(session: &mut Session, now: Instant) -> bool {
    let mut closed = false;
    for c in session.children.iter_mut().filter(|c| c.state.live()) {
        if now.saturating_duration_since(c.last_event) >= CHILD_SILENT {
            c.state = ChildState::Stopped;
            closed = true;
        }
    }
    closed
}

/// The agent's own records list the children alive now (Antigravity's `conversation_summaries`
/// and `subagents/*.json`): one they no longer list is counted out, one only they know is added.
/// True when a live child was counted out.
pub(crate) fn reconcile(session: &mut Session, alive: &[String], now: Instant) -> bool {
    let mut closed = false;
    for c in session.children.iter_mut().filter(|c| c.state.live()) {
        let listed = c.id.as_ref().is_some_and(|id| alive.contains(id));
        if listed {
            // Alive by its own records: not a silent one to count out.
            c.last_event = c.last_event.max(now);
        } else if c.id.is_some() && now.saturating_duration_since(c.last_event) >= ALIVE_GRACE {
            c.state = ChildState::Done;
            closed = true;
        }
    }
    for id in alive {
        if !session.children.iter().any(|c| c.id.as_ref() == Some(id)) {
            claim(session, Some(id), None, now);
        }
    }
    closed
}

/// Finished children leave first; a leak of live ones is capped too.
fn trim(session: &mut Session) {
    while session.children.len() > CHILDREN_KEPT {
        let i = session.children.iter().position(|c| !c.state.live()).unwrap_or(0);
        session.children.remove(i);
    }
}

/// What a card's subagent goes by: its kind, else its label, else empty (still a subagent's).
pub(crate) fn name(session: Option<&Session>, p: &Pending) -> Option<String> {
    let id = p.agent_id.as_deref()?;
    let child = session.and_then(|s| s.children.iter().rfind(|c| c.id.as_deref() == Some(id)));
    Some(
        child
            .and_then(|c| {
                c.kind
                    .clone()
                    .filter(|k| !k.is_empty())
                    .or_else(|| c.label.clone())
            })
            .unwrap_or_default(),
    )
}

pub(crate) fn view(state: &crate::State, s: &Session) -> Vec<ChildView> {
    let unix = |at: Instant| {
        state.clock.map(|(clock, unix)| {
            let secs = |d: Duration| i64::try_from(d.as_secs()).unwrap_or(i64::MAX);
            match at.checked_duration_since(clock) {
                Some(ahead) => unix.saturating_add(secs(ahead)),
                None => unix.saturating_sub(secs(clock.saturating_duration_since(at))),
            }
        })
    };
    s.children
        .iter()
        .enumerate()
        .map(|(i, c)| {
            let waiting = c.state.live()
                && state
                    .pending
                    .iter()
                    .any(|p| p.session == s.key && p.agent_id.is_some() && p.agent_id == c.id);
            ChildView {
                key: c
                    .id
                    .clone()
                    .or_else(|| c.spawn_call.clone())
                    .unwrap_or_else(|| format!("#{i}")),
                kind: c.kind.clone().filter(|k| !k.is_empty()),
                label: c.label.clone(),
                state: if waiting { ChildState::Waiting } else { c.state },
                doing: match (&c.last_step, c.state.live()) {
                    (Some(st), true) => Some(i18n::step(
                        state.lang,
                        st.activity,
                        &st.tool,
                        st.detail.as_deref(),
                    )),
                    _ => c.said.clone(),
                },
                steps: c.steps,
                background: c.background,
                since: unix(c.started),
            }
        })
        .collect()
}
