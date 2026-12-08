//! A specialist's run on the wire (UX8-PROJ): while a profile's conversation runs a turn, that
//! turn is one session with the profile's identity, its name, species and look. The app tells it
//! from the chat's own stream, which knows the profile. The hook events the run's CLI may send are
//! marked as the chat's (`VULTS_ZECA`, [`crate::Input::Chat`]) and never make a second bird.
//!
//! When the turn ends the bird does not vanish at once (S8): a turn that went well shows done for
//! [`DONE_FOR`], one that failed stays failed until the user has seen it (its chat opened, or
//! dismissed), as a session's does. A turn ending while its chat is in view is no news: no sound,
//! no notification, and a failure leaves after [`DONE_FOR`] too.

use std::collections::VecDeque;
use std::time::{Duration, Instant};

use crate::{Activity, AgentKind, MachineId, Session, SessionKey, State, Status, Step, looks::Outfit};

/// Prefix of a specialist run's session id: no agent's own id has it, so a hook can never name one.
const PREFIX: &str = "vults-specialist/";
/// Longest profile name shown, in characters (as a session's own name).
const NAME: usize = crate::SESSION_NAME;
/// Longest step detail kept, in characters.
const DETAIL: usize = 200;
/// How long a run's bird stays after its turn ended well (or failed in view). Longer than the
/// island's wait before a finish is news (3 s), so the done pose shows.
pub const DONE_FOR: Duration = Duration::from_secs(10);

/// Who runs: the profile as the conversation pinned it, and where.
#[derive(Clone, Debug, PartialEq)]
pub struct Run {
    /// The profile's id (`custom-3`, or a preset's).
    pub profile: String,
    pub name: String,
    /// A species id of the renderer; one that is not falls back to a draw.
    pub species: String,
    pub look: Outfit,
    /// The executor's agent: Claude Code (also for the API), Codex, an ACP agent.
    pub engine: AgentKind,
    /// The conversation's folder.
    pub cwd: Option<String>,
}

/// What the run is doing, from the chat's stream.
#[derive(Clone, Debug, PartialEq)]
pub enum Event {
    /// The turn started: the bird arrives.
    Started,
    /// A tool started.
    Step { tool: String, detail: Option<String> },
    /// A permission waits in the chat (its card is the chat's own, never the island's).
    Waiting,
    /// Words again after a tool or an answer.
    Thinking,
    /// The turn ended: the bird shows how, then leaves (see the module).
    Ended(End),
}

/// How a run's turn ended.
#[derive(Clone, Debug, PartialEq)]
pub enum End {
    Done,
    /// With the error, as the chat showed it.
    Failed(Option<String>),
    /// The user stopped it, in its chat: they know, and the bird leaves at once.
    Stopped,
}

/// The identity a run's session keeps for the view.
#[derive(Clone, Debug, PartialEq)]
pub struct Identity {
    pub profile: String,
    pub name: String,
    pub species: &'static str,
    pub look: Outfit,
    /// When its turn ended; none while it runs.
    pub ended: Option<Instant>,
    /// Its chat was in view when the turn ended: the end is no news.
    pub seen: bool,
}

/// One session per profile: a profile runs one turn at a time.
pub fn key(run: &Run) -> SessionKey {
    SessionKey {
        agent: run.engine,
        session_id: format!("{PREFIX}{}", run.profile),
        machine: MachineId::local(),
    }
}

fn identity(run: &Run) -> Identity {
    let name: String = run
        .name
        .chars()
        .filter(|c| !crate::hidden(*c))
        .take(NAME)
        .collect();
    let name = name.trim();
    Identity {
        profile: run.profile.clone(),
        name: if name.is_empty() {
            run.profile.clone()
        } else {
            name.to_owned()
        },
        species: crate::flock::chosen(&run.species)
            .unwrap_or_else(|| crate::flock::drawn(&crate::flock::POOL, 0, &run.profile)),
        look: run.look,
        ended: None,
        seen: false,
    }
}

/// The profile of a run's session key; none for any other session.
pub fn profile_of(key: &SessionKey) -> Option<&str> {
    key.session_id.strip_prefix(PREFIX)
}

/// A window shows this profile's chat now (`Intent::SpecialistShown`).
pub fn in_view(state: &State, profile: &str) -> bool {
    state.specialist_shown.values().any(|p| p == profile)
}

fn ended(s: &crate::Session) -> bool {
    s.specialist.as_ref().is_some_and(|p| p.ended.is_some())
}

/// What a tool does, in the island's words; anything else is plain work.
fn activity(tool: &str) -> Activity {
    match tool.to_ascii_lowercase().as_str() {
        "read" | "read_file" | "view" | "notebookread" => Activity::Read,
        "grep" | "glob" | "search" | "ls" | "list" => Activity::Search,
        "edit" | "write" | "multiedit" | "notebookedit" | "apply_patch" | "patch" => Activity::Edit,
        "bash" | "shell" | "exec" | "exec_command" | "command" => Activity::Run,
        "webfetch" | "websearch" | "web_search" | "fetch" => Activity::Web,
        "task" | "agent" => Activity::Subagent,
        "todowrite" | "update_plan" | "exitplanmode" => Activity::Plan,
        _ => Activity::Work,
    }
}

pub(crate) fn apply(state: &mut State, run: Run, event: Event, now: Instant) {
    let key = key(&run);
    if let Event::Ended(end) = event {
        finish(state, &key, end, now);
        return;
    }
    if event == Event::Started {
        // A run of the same profile under another engine is over: never two birds for it.
        state
            .sessions
            .retain(|k, s| *k == key || s.specialist.as_ref().is_none_or(|p| p.profile != run.profile));
        state.specialist_news.remove(&run.profile);
    } else if state.sessions.get(&key).is_none_or(ended) {
        // News of a run already ended (or never started) brings no bird back.
        return;
    }
    let identity = identity(&run);
    let session = state
        .sessions
        .entry(key.clone())
        .or_insert_with(|| Session::new(key, MachineId::local(), None, now, now));
    if let Some(cwd) = run.cwd.filter(|c| crate::project_name(c).is_some()) {
        session.project = crate::project_name(&cwd).unwrap_or_default();
        session.cwd = Some(cwd);
    } else if session.project.is_empty() {
        session.project.clone_from(&identity.name);
    }
    session.title = Some(identity.name.clone());
    session.specialist = Some(identity);
    session.updated = now;
    session.event_at = now;
    session.note = None;
    match event {
        Event::Started | Event::Thinking => {
            session.status = Status::Thinking;
            session.activity = None;
        }
        Event::Step { tool, detail } => {
            let activity = match (activity(&tool), detail.as_deref()) {
                (Activity::Run, Some(command)) => crate::shell::activity(command),
                (activity, _) => activity,
            };
            // The chat's detail is whole (a command, a path): the ticker keeps a line of it.
            let detail = detail
                .map(|d| {
                    d.chars()
                        .filter(|c| !crate::hidden(*c))
                        .take(DETAIL)
                        .collect::<String>()
                })
                .filter(|d| !d.trim().is_empty());
            session.status = Status::Working;
            session.activity = Some(activity);
            session.steps.push_back(Step {
                activity,
                tool,
                detail,
            });
            session.step_at.push_back(None);
            session.step_count += 1;
            trim(&mut session.steps, &mut session.step_at);
        }
        Event::Waiting => session.status = Status::Approval,
        Event::Ended(_) => {}
    }
}

fn finish(state: &mut State, key: &SessionKey, end: End, now: Instant) {
    let Some(profile) = state
        .sessions
        .get(key)
        .filter(|s| !ended(s))
        .and_then(|s| s.specialist.as_ref())
        .map(|p| p.profile.clone())
    else {
        return;
    };
    if end == End::Stopped {
        state.sessions.remove(key);
        return;
    }
    let seen = in_view(state, &profile);
    let quiet = state
        .sessions
        .get(key)
        .is_some_and(|s| !state.visible(s) || state.prefs(s).mute);
    let Some(session) = state.sessions.get_mut(key) else {
        return;
    };
    session.activity = None;
    session.updated = now;
    session.event_at = now;
    match end {
        End::Failed(error) => {
            session.status = Status::Failed;
            session.note = error.and_then(|e| {
                let e: String = e.chars().filter(|c| !crate::hidden(*c)).take(DETAIL).collect();
                let e = e.trim();
                (!e.is_empty()).then(|| e.to_owned())
            });
        }
        _ => session.status = Status::Finished,
    }
    if let Some(p) = session.specialist.as_mut() {
        p.ended = Some(now);
        p.seen = seen;
    }
    // A finish outlives its bird as news until it is seen: the notification stays (`notify`).
    if session.status == Status::Finished && !seen && !quiet {
        state.specialist_news.insert(
            profile,
            News {
                key: key.clone(),
                name: session.title.clone().unwrap_or_default(),
                at: now,
            },
        );
    }
}

/// A finished run not seen yet, kept after its bird left: what its notification says.
#[derive(Clone, Debug, PartialEq)]
pub struct News {
    pub key: SessionKey,
    pub name: String,
    pub at: Instant,
}

/// The user saw this profile's chat (opened it, or dismissed its bird): its ended run is no longer
/// news, and its bird leaves.
pub(crate) fn seen(state: &mut State, profile: &str) {
    state.specialist_news.remove(profile);
    state
        .sessions
        .retain(|_, s| !(ended(s) && s.specialist.as_ref().is_some_and(|p| p.profile == profile)));
}

/// A window shows this profile's chat now, or none. Coming into view is seeing it; staying there
/// is not seen again, so an end while in view keeps its short pose.
pub(crate) fn shown(state: &mut State, window: String, profile: Option<String>) {
    let before = state.specialist_shown.get(&window).cloned();
    match profile {
        Some(p) => {
            state.specialist_shown.insert(window, p.clone());
            if before.as_deref() != Some(p.as_str()) {
                seen(state, &p);
            }
        }
        None => {
            state.specialist_shown.remove(&window);
        }
    }
}

/// Birds whose short pose is over leave: a finish, or a failure seen as it happened.
pub(crate) fn sweep(state: &mut State, now: Instant) {
    state.sessions.retain(|_, s| {
        let Some(p) = s.specialist.as_ref() else {
            return true;
        };
        let over = p
            .ended
            .is_some_and(|at| now.saturating_duration_since(at) >= DONE_FOR);
        !(over && (s.status == Status::Finished || p.seen))
    });
}

fn trim(steps: &mut VecDeque<Step>, at: &mut VecDeque<Option<i64>>) {
    while steps.len() > crate::MAX_STEPS {
        steps.pop_front();
        at.pop_front();
    }
}
