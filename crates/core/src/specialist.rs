//! A specialist's run on the wire (UX8-PROJ): while a profile's conversation runs a turn, that
//! turn is one session with the profile's identity, its name, species and look. The app tells it
//! from the chat's own stream, which knows the profile. The hook events the run's CLI may send are
//! marked as the chat's (`VULTS_ZECA`, [`crate::Input::Chat`]) and never make a second bird.

use std::collections::VecDeque;
use std::time::Instant;

use crate::{Activity, AgentKind, MachineId, Session, SessionKey, State, Status, Step, looks::Outfit};

/// Prefix of a specialist run's session id: no agent's own id has it, so a hook can never name one.
const PREFIX: &str = "vults-specialist/";
/// Longest profile name shown, in characters (as a session's own name).
const NAME: usize = crate::SESSION_NAME;
/// Longest step detail kept, in characters.
const DETAIL: usize = 200;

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
    /// The turn ended, however: the bird leaves.
    Ended,
}

/// The identity a run's session keeps for the view.
#[derive(Clone, Debug, PartialEq)]
pub struct Identity {
    pub profile: String,
    pub name: String,
    pub species: &'static str,
    pub look: Outfit,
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
    }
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
    if event == Event::Ended {
        state.sessions.remove(&key);
        return;
    }
    if event == Event::Started {
        // A run of the same profile under another engine is over: never two birds for it.
        state
            .sessions
            .retain(|k, s| *k == key || s.specialist.as_ref().is_none_or(|p| p.profile != run.profile));
    } else if !state.sessions.contains_key(&key) {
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
            let activity = activity(&tool);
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
        Event::Ended => {}
    }
}

fn trim(steps: &mut VecDeque<Step>, at: &mut VecDeque<Option<i64>>) {
    while steps.len() > crate::MAX_STEPS {
        steps.pop_front();
        at.pop_front();
    }
}
