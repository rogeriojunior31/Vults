//! Chat from the island, and the files dropped on it.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, SystemTime};
use vults_core::audit::{Act, Actor, Audit};

use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::{Mutex, mpsc, oneshot};
use vults_chat::providers::{self, Provider as ApiProvider};
use vults_chat::{Approver, Chat, Delta, Provider, Turn};
use vults_secrets as secrets;
use vults_store::conversations::{self, ConversationId};
use vults_store::profiles::Snapshot;

use crate::delegate::Delegated;
use crate::settings::{self, SettingsState};
use crate::{ISLAND, paths};

/// Dropped files bigger than this are refused: the model would not read them whole anyway.
const MAX_FILE: u64 = 20 * 1024 * 1024;
const MAX_ATTACHMENTS: usize = 16;
/// Inbox copies older than this are deleted at start-up.
const INBOX_KEEP: Duration = Duration::from_secs(7 * 24 * 3600);

/// One conversation at a time; a turn holds the lock until it ends. Permissions the turn is
/// waiting on live outside that lock, so a click can answer them meanwhile.
#[derive(Debug, Clone)]
pub struct ChatState(Arc<ChatInner>);

/// The running turn's handle for words sent mid-turn (X7).
#[derive(Clone)]
struct Steer(Arc<dyn vults_agents::driver::Interrupter>);

impl std::fmt::Debug for Steer {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Steer")
    }
}

#[derive(Debug)]
pub struct ChatInner {
    chat: Mutex<Chat>,
    waiting: Arc<Waiting>,
    /// Stops the turn running now, if one is.
    stop: std::sync::Mutex<Option<oneshot::Sender<()>>>,
    /// Steers the turn running now (X7): more words its engine reads before its next step.
    steer: std::sync::Mutex<Option<Steer>>,
    /// The saved conversation the chat is in; none until its first message.
    current: std::sync::Mutex<Option<ConversationId>>,
    generation: std::sync::atomic::AtomicU32,
    /// Pinned recipient, changed under the conversation lock alongside the runtime.
    profile: std::sync::Mutex<Option<Snapshot>>,
    /// An unsent conversation may override the profile defaults without changing its revision.
    specialist_choice: std::sync::Mutex<Option<vults_store::profiles::ExecutionDefaults>>,
    /// What a window opening now must show, read without waiting on a turn (which holds `chat`).
    live: std::sync::Mutex<Live>,
    /// Unsent composer state, shared by the island and disposable Nest, never saved to disk.
    draft: std::sync::Mutex<Draft>,
}

impl std::ops::Deref for ChatState {
    type Target = ChatInner;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

#[derive(Debug, Default)]
pub struct SpecialistChatState(std::sync::Mutex<HashMap<String, ChatState>>);

impl SpecialistChatState {
    fn runtime(&self, profile: &str, snapshot: &Snapshot) -> Result<ChatState, String> {
        let mut runtimes = self.0.lock().map_err(|_| "Specialist Chat is busy.")?;
        if let Some(state) = runtimes.get(profile) {
            return Ok(state.clone());
        }
        let state = ChatState::specialist(snapshot)?;
        runtimes.insert(profile.to_owned(), state.clone());
        Ok(state)
    }

    fn existing(&self, profile: &str) -> Result<Option<ChatState>, String> {
        self.0
            .lock()
            .map(|runtimes| runtimes.get(profile).cloned())
            .map_err(|_| "Specialist Chat is busy.".into())
    }

    fn pending_count(&self) -> usize {
        self.0
            .lock()
            .map(|runtimes| runtimes.values().map(|state| state.waiting.pending_count()).sum())
            .unwrap_or_default()
    }
}

async fn specialist_snapshot(profile: &str) -> Result<Snapshot, String> {
    if let Some(preset) = vults_zeca::profiles::PRESETS.iter().find(|p| p.id == profile) {
        return Ok(Snapshot {
            source: vults_store::profiles::Source::Preset {
                id: preset.id.into(),
                revision: preset.revision,
            },
            title: preset.title.into(),
            about: preset.about.into(),
            instructions: preset.instructions.into(),
            species: preset.species.into(),
            look: "none".into(),
            skills: Vec::new(),
        });
    }
    let id = profile
        .strip_prefix("custom-")
        .and_then(|id| id.parse::<i64>().ok())
        .filter(|id| *id > 0 && format!("custom-{id}") == profile)
        .ok_or("That profile is unavailable.")?;
    store(move |s| s.agent_profiles())
        .await?
        .into_iter()
        .find(|p| p.id == id)
        .map(Snapshot::from)
        .ok_or_else(|| "That profile is unavailable.".into())
}

/// Quick and the Nest talk to a specialist through the same runtime (UX8-QS): one owner of its
/// conversation, draft and cards, whichever window shows it.
fn specialist_route(window: &tauri::Webview) -> Result<(), String> {
    if crate::runtime::card_host(window) {
        Ok(())
    } else {
        Err("Specialist Chat is available in the island and the Nest only.".into())
    }
}

async fn specialist_runtime(app: &AppHandle, profile: &str) -> Result<ChatState, String> {
    let snapshot = specialist_snapshot(profile).await?;
    app.state::<SpecialistChatState>().runtime(profile, &snapshot)
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct Draft {
    text: String,
    files: Vec<String>,
    folder: Option<String>,
    provider: Option<Provider>,
    #[serde(default)]
    mentions: Vec<crate::mentions::Mention>,
    /// Messages written while a turn ran, in order: kept with the draft so leaving a window or
    /// opening the other keeps them, and taken one at a time (`chat_take_queued`) so only one
    /// window sends each.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    queued: Vec<Queued>,
}

/// A message waiting for the turn that runs to end.
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct Queued {
    text: String,
    #[serde(default)]
    files: Vec<String>,
    #[serde(default)]
    mentions: Vec<crate::mentions::Mention>,
}

impl Draft {
    #[cfg(any(target_os = "linux", windows))]
    fn has_content(&self) -> bool {
        !self.text.trim().is_empty() || !self.files.is_empty() || !self.mentions.is_empty()
    }

    fn validate(&self) -> Result<(), String> {
        if self.text.len() > 1024 * 1024
            || self.files.len() > 256
            || self.files.iter().any(|f| f.len() > 4096)
            || self.folder.as_ref().is_some_and(|f| f.len() > 4096)
            || self.queued.len() > 20
            || self.queued.iter().any(|q| {
                q.text.len() > 1024 * 1024 || q.files.len() > 256 || q.files.iter().any(|f| f.len() > 4096)
            })
        {
            return Err("Chat draft is too large.".into());
        }
        crate::mentions::validate(&self.mentions)?;
        self.queued
            .iter()
            .try_for_each(|q| crate::mentions::validate(&q.mentions))
    }
}

#[tauri::command]
pub fn chat_draft(host: tauri::State<'_, ChatHost>) -> Result<DraftView, String> {
    let state = host.front();
    let draft = state.draft.lock().map_err(|e| e.to_string())?;
    Ok(DraftView {
        draft: draft.clone(),
        generation: state.generation(),
    })
}

#[derive(serde::Serialize)]
pub struct DraftView {
    #[serde(flatten)]
    draft: Draft,
    generation: u32,
}

#[tauri::command]
pub fn chat_draft_set(
    window: tauri::Webview,
    host: tauri::State<'_, ChatHost>,
    draft: Draft,
    generation: u32,
) -> Result<(), String> {
    let state = host.front();
    if !crate::runtime::card_host(&window) {
        return Err("Chat draft belongs to the island or Nest.".into());
    }
    draft.validate()?;
    {
        let mut saved = state.draft.lock().map_err(|e| e.to_string())?;
        state.check_generation(generation)?;
        *saved = draft.clone();
    }
    sync(
        window.app_handle(),
        Sync::Draft {
            generation,
            from: window.label().into(),
            draft,
        },
    );
    Ok(())
}

/// The next queued message, taken out of the saved draft: the window that gets it sends it, and
/// the other window, told by the sync, does not. None when the queue is empty (taken already).
#[tauri::command]
pub fn chat_take_queued(
    window: tauri::Webview,
    host: tauri::State<'_, ChatHost>,
    generation: u32,
) -> Result<Option<Queued>, String> {
    let state = host.front();
    if !crate::runtime::card_host(&window) {
        return Err("Chat draft belongs to the island or Nest.".into());
    }
    let (next, draft) = {
        let mut saved = state.draft.lock().map_err(|e| e.to_string())?;
        state.check_generation(generation)?;
        if saved.queued.is_empty() {
            return Ok(None);
        }
        let next = saved.queued.remove(0);
        (next, saved.clone())
    };
    sync(
        window.app_handle(),
        Sync::Draft {
            generation,
            from: window.label().into(),
            draft,
        },
    );
    Ok(Some(next))
}

/// Preparing a question never resets a conversation or grants permission to send it.
#[tauri::command]
pub fn chat_prepare_zeca(
    app: AppHandle,
    window: tauri::Webview,
    host: tauri::State<'_, ChatHost>,
    generation: u32,
) -> Result<(), String> {
    let state = host.front();
    if !crate::runtime::card_host(&window) {
        return Err("Chat draft belongs to the island or Nest.".into());
    }
    if !crate::settings::zeca(&app) {
        return Err("Zeca is off (Settings → Flock & Zeca).".into());
    }
    state.check_companion(generation)
}

/// The chat as it is this moment.
#[derive(Debug, Default)]
struct Live {
    /// A turn runs.
    busy: bool,
    tools: bool,
    activity: vults_chat::activity::Activity,
    permissions: HashMap<String, vults_chat::Detail>,
    started: bool,
    /// The turn's message and what Zeca has said in it so far: not saved until the turn ends.
    sent: Option<(String, Vec<String>)>,
    text: String,
    /// What the turn's cards say the conversation read from outside (Z8), for cards rebuilt there.
    outside: Option<String>,
    /// The turn in the order it happened: each stretch of activity and the words after it, saved
    /// as such so a conversation reopens as it ran.
    segments: Vec<(vults_chat::activity::Activity, String)>,
    /// Where the running turn works, for the guard against two turns in one checkout.
    folder: Option<PathBuf>,
}

impl Live {
    /// Activity, after words: a new stretch starts.
    fn note(&mut self, event: &vults_chat::activity::Event) {
        use vults_chat::activity::Event;
        self.activity.apply(event);
        // A tool's end, output or change belongs to the stretch it started in.
        if let Event::End { id, .. } | Event::Output { id, .. } | Event::Diff { id, .. } = event {
            if let Some((activity, _)) = self
                .segments
                .iter_mut()
                .rev()
                .find(|(a, _)| a.tools.iter().any(|t| t.id == *id))
            {
                activity.apply(event);
            }
            return;
        }
        if self
            .segments
            .last()
            .is_none_or(|(_, text)| !text.trim().is_empty())
        {
            self.segments.push(Default::default());
        }
        if let Some((activity, _)) = self.segments.last_mut() {
            activity.apply(event);
        }
    }

    fn say(&mut self, text: &str) {
        self.text.push_str(text);
        match self.segments.last_mut() {
            Some((_, said)) => said.push_str(text),
            None => self.segments.push((Default::default(), text.to_string())),
        }
    }

    /// What the turn saves, in order: `activity` lines (as history JSON) and `zeca` lines.
    fn lines(&self) -> Vec<(&'static str, String)> {
        self.segments
            .iter()
            .flat_map(|(activity, text)| {
                let activity = (!activity.is_empty())
                    .then(|| serde_json::to_string(&activity.for_history()).ok())
                    .flatten()
                    .map(|a| ("activity", a));
                let text = (!text.trim().is_empty()).then(|| ("zeca", text.clone()));
                activity.into_iter().chain(text)
            })
            .collect()
    }
}

/// A card the chat waits on: its answer's channel, and what it asks (for the audit log).
#[derive(Debug)]
struct Asked {
    answer: oneshot::Sender<vults_chat::Answer>,
    tool: String,
    target: String,
    /// When the card came up (Unix ms), and the turn it came in, for the tool's trace span.
    since_ms: i64,
    turn: Option<Arc<crate::traces::Turn>>,
}

/// The cards waiting, and the turn running now: a card keeps the turn it came in, so a late click
/// never files it under the next one. Then where the turn works, for what the user chose to
/// answer before a card (ADR 0002).
#[derive(Debug, Default)]
struct Waiting(
    std::sync::Mutex<HashMap<String, Asked>>,
    std::sync::Mutex<Option<Arc<crate::traces::Turn>>>,
    std::sync::Mutex<Option<Scope>>,
    std::sync::Mutex<Option<Unattended>>,
);

/// A scheduled task's run (S6): nobody is at the window. Its access is capped
/// ([`vults_core::routines::cap`]) and each card it raises waits for a person until its deadline,
/// then is refused and the run stops. Nothing here ever answers a card yes.
#[derive(Clone)]
struct Unattended {
    /// The user chose full access for this task, on a diff they clicked.
    full_access: bool,
    card_wait: std::time::Duration,
    /// A card waited past the deadline (its id): refuse it and end the turn.
    expired: Arc<dyn Fn(&str) + Send + std::marker::Sync>,
}

impl std::fmt::Debug for Unattended {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Unattended")
            .field("full_access", &self.full_access)
            .field("card_wait", &self.card_wait)
            .finish()
    }
}

/// In an unattended run a destructive call waits for a person whatever the access: only a deny
/// is answered without one.
fn unattended_settled(
    settled: Option<vults_chat::Settled>,
    destructive: bool,
) -> Option<vults_chat::Settled> {
    match settled {
        Some(s) if destructive && s.answer.allows() => None,
        other => other,
    }
}

/// What a specialist's access becomes in an unattended run: never more than it has, and full
/// access only when the task has it too. `full`: none in a run with a person at the window.
fn unattended_access(access: settings::ChatAccess, full: Option<bool>) -> settings::ChatAccess {
    use settings::ChatAccess as A;
    use vults_core::routines::Access as R;
    let Some(full) = full else {
        return access;
    };
    let of = match access {
        A::Ask => R::Ask,
        A::Policies => R::Policies,
        A::Full => R::Full,
    };
    match vults_core::routines::cap(of, full) {
        R::Ask => A::Ask,
        R::Policies => A::Policies,
        R::Full => A::Full,
    }
}

/// Where the turn running now works, and which agent the chat's CLI is.
#[derive(Debug)]
struct Scope {
    app: AppHandle,
    /// Where the chat's CLI runs: this computer, or the WSL distro its folder is in.
    machine: vults_core::MachineId,
    /// The folder as that machine names it: what a policy's root is compared with.
    folder: String,
    agent: vults_core::AgentKind,
    profile_access: Option<settings::ChatAccess>,
    profile_key: Option<String>,
}

impl Waiting {
    /// In an unattended run, whether its task has full access; none with a person at the window.
    fn unattended(&self) -> Option<bool> {
        self.3.lock().ok().and_then(|u| u.as_ref().map(|u| u.full_access))
    }

    fn set_unattended(&self, unattended: Option<Unattended>) {
        if let Ok(mut u) = self.3.lock() {
            *u = unattended;
        }
    }

    /// A card still waiting past its deadline: taken out and dropped, which the CLI reads as a
    /// no. None when a person answered it in time (or it is gone).
    fn expire(&self, id: &str) -> Option<(String, String)> {
        let asked = self.0.lock().ok().and_then(|mut m| {
            m.get(id)
                .is_some_and(|a| !a.answer.is_closed())
                .then(|| m.remove(id))
                .flatten()
        })?;
        if let Some(turn) = &asked.turn {
            crate::traces::tool(turn, &asked.tool, &asked.target, asked.since_ms, "expired");
        }
        Some((asked.tool, asked.target))
    }

    /// The machine the turn running now works on, for the audit's lines.
    fn machine(&self) -> vults_core::MachineId {
        self.2
            .lock()
            .ok()
            .and_then(|scope| scope.as_ref().map(|scope| scope.machine.clone()))
            .unwrap_or_else(vults_core::MachineId::local)
    }

    fn subject(&self) -> String {
        self.2
            .lock()
            .ok()
            .and_then(|scope| scope.as_ref().and_then(|scope| scope.profile_key.clone()))
            .unwrap_or_else(|| "zeca".into())
    }
    fn pending_count(&self) -> usize {
        self.0
            .lock()
            .map(|m| m.values().filter(|a| !a.answer.is_closed()).count())
            .unwrap_or_default()
    }

    fn shown(&self) -> Vec<WaitingView> {
        self.0
            .lock()
            .map(|m| {
                m.iter()
                    .filter(|(_, a)| !a.answer.is_closed())
                    .map(|(id, a)| WaitingView {
                        id: id.clone(),
                        tool: a.tool.clone(),
                        target: a.target.clone(),
                        detail: Default::default(),
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    /// Every card still waiting is closed unanswered (a no, for the CLI); each gets its span.
    fn close_all(&self) {
        let closed: Vec<Asked> = self
            .0
            .lock()
            .map(|mut m| m.drain().map(|(_, a)| a).collect())
            .unwrap_or_default();
        for a in closed {
            if let Some(turn) = &a.turn {
                crate::traces::tool(turn, &a.tool, &a.target, a.since_ms, "stopped");
            }
        }
    }
}

impl Approver for Waiting {
    fn wait(&self, id: &str, tool: &str, target: &str) -> oneshot::Receiver<vults_chat::Answer> {
        let (answer, rx) = oneshot::channel();
        if let Ok(mut map) = self.0.lock() {
            let asked = Asked {
                answer,
                tool: tool.to_owned(),
                target: target.to_owned(),
                since_ms: crate::traces::now_ms(),
                turn: self.1.lock().ok().and_then(|t| t.clone()),
            };
            map.insert(id.to_string(), asked);
        }
        // Unattended, the card waits for a person until its deadline, never longer.
        if let Some(u) = self.3.lock().ok().and_then(|u| u.clone()) {
            let id = id.to_owned();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(u.card_wait).await;
                (u.expired)(&id);
            });
        }
        rx
    }

    /// The user's rule for this conversation answered: on the record as the rule's, with its span.
    fn ruled(&self, tool: &str, target: &str) {
        crate::audit::keep(
            Audit::new(Actor::Rule, Act::Allow, &self.subject(), "", tool, target).on(&self.machine()),
        );
        if let Some(turn) = self.1.lock().ok().and_then(|t| t.clone()) {
            let now = crate::traces::now_ms();
            crate::traces::tool(&turn, tool, target, now, "ok");
        }
    }

    /// The user's choice for the chat, read now: a change in Settings holds for the next call.
    fn settle(&self, ask: &vults_agents::driver::Ask, outside: bool) -> Option<vults_chat::Settled> {
        let scope = self.2.lock().ok()?;
        let scope = scope.as_ref()?;
        let access = settings::chat_access(&scope.app);
        let profile_access = scope
            .profile_key
            .as_deref()
            .map(|key| settings::specialist_chat_access(&scope.app, key))
            .or(scope.profile_access);
        // An unattended run never has more than its specialist, nor full access unless its task
        // has it too.
        let unattended = self.unattended();
        let profile_access = Some(unattended_access(profile_access.unwrap_or(access), unattended));
        let settled = settle_in_route(
            profile_access,
            &crate::policies::active(),
            access,
            (&scope.machine, &scope.folder),
            scope.agent,
            ask,
            outside,
        );
        if unattended.is_none() {
            return settled;
        }
        let core_ask = vults_agents::ask(&ask.tool, &ask.input);
        unattended_settled(
            settled,
            vults_core::policies::destructive(&ask.tool, &ask.target, &core_ask),
        )
    }

    fn settled(&self, tool: &str, target: &str, s: vults_chat::Settled) {
        let (actor, act) = match (s.by, s.answer.allows()) {
            (vults_chat::SettledBy::Policy, true) => (Actor::Policy, Act::Allow),
            (vults_chat::SettledBy::Policy, false) => (Actor::Policy, Act::Deny),
            (vults_chat::SettledBy::FullAccess, allow) => {
                (Actor::FullAccess, if allow { Act::Allow } else { Act::Deny })
            }
        };
        let audit = Audit::new(actor, act, &self.subject(), "", tool, target).on(&self.machine());
        crate::audit::keep(match s.consent {
            Some(consent) => audit.by_consent(consent),
            None => audit,
        });
        if let Some(turn) = self.1.lock().ok().and_then(|t| t.clone()) {
            let status = if s.answer.allows() { "ok" } else { "denied" };
            crate::traces::tool(&turn, tool, target, crate::traces::now_ms(), status);
        }
    }
}

fn settle_in_route(
    profile_access: Option<settings::ChatAccess>,
    policies: &[vults_core::policies::Active],
    access: settings::ChatAccess,
    (machine, folder): (&vults_core::MachineId, &str),
    agent: vults_core::AgentKind,
    ask: &vults_agents::driver::Ask,
    outside: bool,
) -> Option<vults_chat::Settled> {
    // The agent asking the user something is for the user, whatever the access: never answered here.
    if ask.tool == vults_protocol::QUESTION_TOOL {
        return None;
    }
    let access = profile_access.unwrap_or(access);
    if access == settings::ChatAccess::Ask {
        return None;
    }
    settle(policies, access, (machine, folder), agent, ask, outside)
}

/// What the user's choice answers before a card. Their policies speak first, as on the island: a
/// deny denies, an allow allows. Full access is the user's choice to be asked nothing: it allows
/// every other call, whatever it is and whatever the conversation read; only a policy of theirs
/// that denies still denies.
fn settle(
    policies: &[vults_core::policies::Active],
    access: settings::ChatAccess,
    (machine, folder): (&vults_core::MachineId, &str),
    agent: vults_core::AgentKind,
    ask: &vults_agents::driver::Ask,
    _outside: bool,
) -> Option<vults_chat::Settled> {
    use vults_chat::{Answer, Settled, SettledBy};
    use vults_core::policies::{self, Verdict};
    // Read from the call's whole input, as the island reads an agent's: the whole command, and
    // whether the card's text cut it.
    let core_ask = vults_agents::ask(&ask.tool, &ask.input);
    // Where the chat's CLI runs: a policy answers on the machine it was written for.
    let call = policies::Call {
        machine,
        agent,
        root: Some(folder),
        cwd: Some(folder),
        tool: &ask.tool,
        target: &ask.target,
        ask: &core_ask,
    };
    let by_policy = |answer, consent| Settled {
        answer,
        by: SettledBy::Policy,
        consent: Some(consent),
    };
    match policies::decide(policies, &call) {
        Verdict::Deny { consent } => Some(by_policy(Answer::Deny, consent)),
        Verdict::Allow { consent } => Some(by_policy(Answer::Allow, consent)),
        Verdict::Ask if access == settings::ChatAccess::Full => Some(Settled {
            answer: Answer::Allow,
            by: SettledBy::FullAccess,
            consent: None,
        }),
        Verdict::Ask => None,
    }
}

/// Zeca's chat: the conversation in front, which the windows show, and those whose turn goes on
/// behind it after the user opened another (R7). Each is its own [`ChatState`], as a specialist's.
#[derive(Debug)]
pub struct ChatHost {
    front: std::sync::Mutex<ChatState>,
    behind: std::sync::Mutex<Vec<ChatState>>,
}

impl ChatHost {
    pub fn new() -> Self {
        Self {
            front: std::sync::Mutex::new(ChatState::new()),
            behind: std::sync::Mutex::new(Vec::new()),
        }
    }

    pub fn front(&self) -> ChatState {
        match self.front.lock() {
            Ok(f) => f.clone(),
            Err(poisoned) => poisoned.into_inner().clone(),
        }
    }

    pub(crate) fn is_front(&self, state: &ChatState) -> bool {
        Arc::ptr_eq(&self.front().0, &state.0)
    }

    /// Every conversation with a live state: the front's, then those behind it.
    pub fn all(&self) -> Vec<ChatState> {
        let mut all = vec![self.front()];
        if let Ok(behind) = self.behind.lock() {
            all.extend(behind.iter().cloned());
        }
        all
    }

    /// The front, ready for another conversation: one that is replying goes on behind it and a
    /// fresh chat takes the front. `generation` is the window's, checked against the front first.
    fn ready(&self, generation: u32) -> Result<ChatState, String> {
        let mut front = self.front.lock().map_err(|_| "Chat is busy.")?;
        front.check_generation(generation)?;
        // A first message not saved yet has no conversation to come back to: it waits.
        if !replying(&front) || front.current().is_none() {
            return Ok(front.clone());
        }
        let fresh = ChatState::new();
        let left = std::mem::replace(&mut *front, fresh.clone());
        self.behind.lock().map_err(|_| "Chat is busy.")?.push(left);
        Ok(fresh)
    }

    /// The conversation `id`, replying behind the front, comes back to it; the front goes behind
    /// if it is replying too.
    fn bring(&self, id: ConversationId) -> Option<ChatState> {
        let mut behind = self.behind.lock().ok()?;
        let i = behind.iter().position(|s| s.current() == Some(id))?;
        let back = behind.remove(i);
        let mut front = self.front.lock().ok()?;
        let old = std::mem::replace(&mut *front, back.clone());
        if replying(&old) {
            behind.push(old);
        }
        Some(back)
    }

    /// A turn behind the front ended: its state goes.
    fn settle(&self, state: &ChatState) {
        if let Ok(mut behind) = self.behind.lock() {
            behind.retain(|s| !Arc::ptr_eq(&s.0, &state.0));
        }
    }

    /// The conversations replying behind the front.
    pub(crate) fn running(&self) -> Vec<ConversationId> {
        self.behind
            .lock()
            .map(|b| {
                b.iter()
                    .filter(|s| replying(s))
                    .filter_map(ChatState::current)
                    .collect()
            })
            .unwrap_or_default()
    }

    /// Those of them a card waits on: shown in Recent, so the user can open it and answer
    /// before the card times out (no one answers it for them).
    pub(crate) fn waiting(&self) -> Vec<ConversationId> {
        self.behind
            .lock()
            .map(|b| {
                b.iter()
                    .filter(|s| replying(s) && s.waiting.pending_count() > 0)
                    .filter_map(ChatState::current)
                    .collect()
            })
            .unwrap_or_default()
    }
}

/// Said word for word when a turn would start in a checkout another turn works in: the chat offers
/// *Continue in a new worktree* on it.
pub(crate) const SHARED_CHECKOUT: &str = "Another conversation is working in this checkout. Wait for its reply to end, or continue in a new worktree.";

/// Every conversation with a live state, Zeca's and the specialists'.
fn every_state<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> Vec<ChatState> {
    let mut all = app.state::<ChatHost>().all();
    if let Ok(specialists) = app.state::<SpecialistChatState>().0.lock() {
        all.extend(specialists.values().cloned());
    }
    all
}

/// The folders where a conversation other than `except` has a turn running now.
fn busy_folders(states: &[ChatState], except: Option<&ChatState>) -> Vec<PathBuf> {
    states
        .iter()
        .filter(|s| except.is_none_or(|e| !Arc::ptr_eq(&s.0, &e.0)))
        .filter_map(|s| {
            s.live
                .lock()
                .ok()
                .filter(|l| l.busy)
                .and_then(|l| l.folder.clone())
        })
        .collect()
}

/// Whether a turn runs in `folder` now, in any conversation: a worktree is not removed under it.
pub(crate) fn busy_in<R: tauri::Runtime>(app: &tauri::AppHandle<R>, folder: &Path) -> bool {
    busy_folders(&every_state(app), None)
        .iter()
        .any(|f| f.starts_with(folder))
}

fn replying(state: &ChatState) -> bool {
    state.live.lock().is_ok_and(|l| l.busy)
}

/// The conversation the windows show.
pub(crate) fn front<R: tauri::Runtime>(app: &AppHandle<R>) -> ChatState {
    app.state::<ChatHost>().front()
}

impl ChatState {
    pub fn new() -> Self {
        Self(Arc::new(ChatInner {
            chat: Mutex::new(Chat::new(Provider::Claude, paths::chat_dir())),
            waiting: Arc::default(),
            stop: std::sync::Mutex::new(None),
            steer: std::sync::Mutex::new(None),
            current: std::sync::Mutex::new(None),
            generation: std::sync::atomic::AtomicU32::new(1),
            profile: Default::default(),
            specialist_choice: Default::default(),
            live: Default::default(),
            draft: Default::default(),
        }))
    }

    fn specialist(profile: &Snapshot) -> Result<Self, String> {
        let state = Self::new();
        let dir = paths::chat_dir();
        let spec = vults_agents::driver::Spec::in_dir(dir);
        *state.chat.try_lock().map_err(|_| "Specialist Chat is busy.")? =
            Chat::specialist(spec, None, specialist_brief(profile))?;
        state.set_profile(Some(profile.clone()));
        Ok(state)
    }

    fn live(&self, change: impl FnOnce(&mut Live)) {
        if let Ok(mut live) = self.live.lock() {
            change(&mut live);
        }
    }

    fn current(&self) -> Option<ConversationId> {
        self.current.lock().ok().and_then(|c| *c)
    }

    /// The saved conversation it is in, by id, for code outside the chat (T7's resume).
    pub(crate) fn current_id(&self) -> Option<i64> {
        self.current().map(|c| c.0)
    }

    fn profile(&self) -> Result<Option<Snapshot>, String> {
        self.profile
            .lock()
            .map(|p| p.clone())
            .map_err(|_| "The conversation recipient is unavailable.".into())
    }

    fn set_profile(&self, profile: Option<Snapshot>) {
        if let Ok(mut current) = self.profile.lock() {
            *current = profile;
        }
    }

    fn generation(&self) -> u32 {
        self.generation.load(std::sync::atomic::Ordering::SeqCst)
    }

    fn check_generation(&self, expected: u32) -> Result<(), String> {
        if self.generation() != expected {
            return Err("The conversation changed before sending. Review your draft and try again.".into());
        }
        Ok(())
    }

    fn navigation(&self, generation: u32) -> Result<tokio::sync::MutexGuard<'_, Chat>, String> {
        let chat = self.chat.try_lock().map_err(|_| "Chat is busy.")?;
        self.check_generation(generation)?;
        Ok(chat)
    }

    pub(crate) fn check_companion(&self, generation: u32) -> Result<(), String> {
        self.check_generation(generation)?;
        if self.profile()?.is_some() || self.chat.try_lock().is_ok_and(|chat| chat.is_specialist()) {
            return Err("This action belongs to Zeca's conversation. Open Zeca before trying again.".into());
        }
        Ok(())
    }

    pub(crate) fn companion_command(
        &self,
        generation: u32,
        folder: Option<&str>,
    ) -> Result<tokio::sync::MutexGuard<'_, Chat>, String> {
        let chat = self.chat.try_lock().map_err(|_| "Chat is busy.")?;
        self.check_companion(generation)?;
        if chat.is_specialist() {
            return Err("This action belongs to Zeca's conversation. Open Zeca before trying again.".into());
        }
        if chat.started() && folder_key(folder.map(Path::new)) != folder_key(Some(chat.folder())) {
            return Err("The conversation changed before sending. Review your draft and try again.".into());
        }
        Ok(chat)
    }

    fn set_current(&self, id: Option<ConversationId>) {
        // A startup draft read must observe its owner and contents together.
        if let Ok(mut draft) = self.draft.lock() {
            self.set_saved(id);
            *draft = Draft::default();
            if let Ok(mut choice) = self.specialist_choice.lock() {
                *choice = None;
            }
            self.generation.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        }
    }

    fn set_saved(&self, id: Option<ConversationId>) {
        if let Ok(mut c) = self.current.lock() {
            *c = id;
        }
    }
}

pub(crate) fn attention(app: &AppHandle) -> Option<vults_core::AttentionItem> {
    let count = app
        .try_state::<ChatHost>()?
        .all()
        .iter()
        .map(|s| s.waiting.pending_count())
        .sum::<usize>()
        + app
            .try_state::<SpecialistChatState>()
            .map_or(0, |state| state.pending_count());
    (count > 0).then_some(vults_core::AttentionItem {
        level: vults_core::Attention::NeedsYou,
        source: vults_core::AttentionSource::Chat { count },
    })
}

/// To both of the chat's windows: the island and the Nest (if it is open).
fn emit_chat<S: serde::Serialize + Clone>(app: &AppHandle, event: &str, payload: &S) {
    // Once, to every page: a page's `listen` takes events sent to any target, so one copy sent
    // to the island and one to the Nest reached each page twice (every word doubled).
    let _ = app.emit(event, payload.clone());
}

/// What one of the chat's windows did, for the other to show too (`chat-sync`): each window
/// skips its own.
#[derive(serde::Serialize, Clone)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum Sync {
    Draft {
        generation: u32,
        from: String,
        draft: Draft,
    },
    /// With where the turn runs, so a window that had not started shows it as it is.
    Sent {
        from: String,
        text: String,
        files: Vec<String>,
        provider: Provider,
        folder: Option<String>,
        model: Option<String>,
        effort: Option<String>,
        mentions: Vec<crate::mentions::Mention>,
    },
    Reset {
        draft: Option<Draft>,
        generation: u32,
        from: String,
        provider: Provider,
    },
    Opened {
        from: String,
        // Boxed: a conversation with its activity outweighs every other sync.
        conversation: Box<Opened>,
        /// The unsent draft it opens with, when it keeps one (a hand-off's way back, X11).
        #[serde(skip_serializing_if = "Option::is_none")]
        draft: Option<Draft>,
    },
    Answered {
        from: String,
        id: String,
        answer: ChatAnswer,
    },
}

fn sync(app: &AppHandle, s: Sync) {
    if !matches!(s, Sync::Draft { .. }) {
        crate::runtime::recheck(app);
    }
    emit_chat(app, "chat-sync", &s);
}

fn specialist_sync(app: &AppHandle, profile: &str, s: Sync) {
    if !matches!(s, Sync::Draft { .. }) {
        crate::runtime::recheck(app);
    }
    let payload = serde_json::json!({ "profile": profile, "sync": s });
    // Once, to every page: the island and the Nest each show the profile's conversation.
    let _ = app.emit("specialist-chat-sync", payload);
}

fn route_sync(app: &AppHandle, profile: Option<&str>, s: Sync) {
    if let Some(profile) = profile {
        specialist_sync(app, profile, s);
    } else {
        sync(app, s);
    }
}

fn route_delta(app: &AppHandle, state: &ChatState, profile: Option<&str>, delta: &Delta) {
    // A conversation replying behind the front: not the windows' chat, only its working mark.
    if profile.is_none() && !app.state::<ChatHost>().is_front(state) {
        let _ = app.emit(
            "chat-behind",
            serde_json::json!({ "conversation": state.current().map(|c| c.0), "waiting": matches!(delta, Delta::Permission { .. }) }),
        );
        return;
    }
    if let Some(profile) = profile {
        let _ = app.emit(
            "specialist-chat",
            serde_json::json!({ "profile": profile, "delta": delta }),
        );
    } else {
        emit_chat(app, "chat", delta);
    }
}

/// Streams the reply to the island as `chat` events: text, permissions to ask, then done or
/// error. `folder` (the focused session's project) is where a new conversation works.
#[tauri::command]
pub async fn chat_send(
    app: AppHandle,
    window: tauri::Webview,
    text: String,
    files: Vec<String>,
    folder: Option<String>,
    mentions: Option<Vec<crate::mentions::Mention>>,
    generation: u32,
) -> Result<(), String> {
    send(
        app,
        front(window.app_handle()),
        Origin::Window(window.label().into(), generation),
        text,
        files,
        folder,
        mentions,
    )
    .await
}

enum Origin {
    Window(String, u32),
    SpecialistWindow(String, u32, String),
    /// *Continue* sent by T7's resume when a usage limit reset, at the conversation's generation.
    Resume(u32),
    /// A task Zeca handed to a specialist after the user's click (X11): a specialist's turn like
    /// one sent from its window, its reply kept for Zeca.
    Delegated(u32, String, Arc<std::sync::Mutex<Option<Delegated>>>),
    #[cfg(any(target_os = "linux", windows))]
    Voice(crate::dictation::worker::Ticket, u32),
}

impl Origin {
    fn label(&self) -> &str {
        match self {
            Self::Window(label, _) | Self::SpecialistWindow(label, ..) => label,
            Self::Resume(_) => "resume",
            Self::Delegated(..) => "zeca",
            #[cfg(any(target_os = "linux", windows))]
            Self::Voice(..) => "voice-command",
        }
    }

    fn is_voice(&self) -> bool {
        match self {
            Self::Window(..) | Self::SpecialistWindow(..) | Self::Resume(_) | Self::Delegated(..) => false,
            #[cfg(any(target_os = "linux", windows))]
            Self::Voice(..) => true,
        }
    }

    fn specialist_profile(&self) -> Option<&str> {
        match self {
            Self::SpecialistWindow(_, _, profile) | Self::Delegated(_, profile, _) => Some(profile),
            Self::Window(..) | Self::Resume(_) => None,
            #[cfg(any(target_os = "linux", windows))]
            Self::Voice(..) => None,
        }
    }

    fn reserve<'a>(&self, state: &'a ChatState) -> Result<Option<tokio::sync::MutexGuard<'a, Chat>>, String> {
        // A resume never queues behind a turn either: the user went on, and it has nothing to add.
        if self.is_voice() || self.specialist_profile().is_some() || matches!(self, Self::Resume(_)) {
            state
                .chat
                .try_lock()
                .map(Some)
                .map_err(|_| "Chat is busy.".into())
        } else {
            Ok(None)
        }
    }

    fn check<R: tauri::Runtime>(&self, app: &tauri::AppHandle<R>) -> Result<(), String> {
        let settings = app.state::<SettingsState>();
        let saved = settings.0.lock().map_err(|_| "settings are busy")?;
        // Window sends resolve their recipient before checking the Zeca switch: profile Chat has
        // its own availability. Voice commands always target the companion.
        if !saved.zeca && (self.is_voice() || matches!(self, Self::Resume(_))) {
            return Err("Zeca is off (Settings → Flock & Zeca).".into());
        }
        #[cfg(any(target_os = "linux", windows))]
        if let Self::Voice(ticket, generation) = self {
            front(app).check_companion(*generation)?;
            if !saved.command_chat() || crate::lock::locked(app) || ticket.dispatch(|| ()).is_none() {
                return Err("Voice command handoff was cancelled.".into());
            }
            let state = front(app);
            let draft = state.draft.lock().map_err(|_| "Chat draft is busy.")?;
            if draft.has_content() {
                return Err("Finish the Chat draft before sending a voice command.".into());
            }
        }
        Ok(())
    }
}

#[cfg(any(target_os = "linux", windows))]
pub(crate) fn voice_command(app: AppHandle, text: String, ticket: crate::dictation::worker::Ticket) {
    let generation = front(&app).generation();
    tauri::async_runtime::spawn(async move {
        let origin = Origin::Voice(ticket.clone(), generation);
        if send(
            app.clone(),
            front(&app),
            origin,
            text.clone(),
            Vec::new(),
            None,
            None,
        )
        .await
        .is_err()
        {
            voice_result(
                &app,
                &ticket,
                &text,
                vults_core::i18n::VoiceFeedback::ChatUnavailable,
            );
        }
    });
}

#[cfg(any(target_os = "linux", windows))]
fn voice_result(
    app: &AppHandle,
    ticket: &crate::dictation::worker::Ticket,
    heard: &str,
    feedback: vults_core::i18n::VoiceFeedback,
) {
    let lang = crate::settings::lang(app);
    crate::dictation::command_result(
        app,
        ticket,
        heard,
        crate::voice_commands::Report {
            feedback,
            text: vults_core::i18n::voice_feedback(lang, feedback).into(),
            choices: Vec::new(),
            effects: Vec::new(),
            desktop: Vec::new(),
        },
        None,
    );
}

#[cfg(any(target_os = "linux", windows))]
fn check_voice_source(state: &ChatState, expected: &Draft, provider: Provider) -> Result<(), String> {
    let current = state.draft.lock().map_err(|_| "Chat draft is busy.")?;
    if current.folder != expected.folder
        || current.provider != expected.provider
        || expected.provider.is_some_and(|picked| picked != provider)
    {
        return Err("Chat source changed. Say the voice command again.".into());
    }
    Ok(())
}

async fn send(
    app: AppHandle,
    state: ChatState,
    origin: Origin,
    text: String,
    files: Vec<String>,
    folder: Option<String>,
    mentions: Option<Vec<crate::mentions::Mention>>,
) -> Result<(), String> {
    origin.check(&app)?;
    // Voice never queues behind a turn or a conversation change, including local memory reads.
    let reserved = origin.reserve(&state)?;
    #[cfg(any(target_os = "linux", windows))]
    let voice_source = if let Some(chat) = &reserved {
        let draft = state.draft.lock().map_err(|_| "Chat draft is busy.")?.clone();
        check_voice_source(&state, &draft, chat.provider())?;
        Some(draft)
    } else {
        None
    };
    #[cfg(any(target_os = "linux", windows))]
    let folder = voice_source
        .as_ref()
        .and_then(|draft| draft.folder.clone())
        .or(folder);

    use crate::flock_tools::Source as _;
    let mentions = mentions.unwrap_or_default();
    let targets = crate::mentions::resolve(&text, mentions.clone(), &app.view().unwrap_or_default())?;
    let source: Arc<dyn crate::flock_tools::Source> = match &targets {
        Some(targets) => Arc::new(crate::mentions::Source {
            source: Arc::new(app.clone()),
            targets: targets.clone(),
        }),
        None => Arc::new(app.clone()),
    };
    // Renderer paths are untrusted even when they look like inbox paths.
    let files = inbox_files(&paths::inbox_dir(), &files)?;
    let (tx, mut rx) = mpsc::channel::<Delta>(64);
    // What the turn cost and how it ended, for its trace span; the usage never reaches the chat.
    let ended = Arc::new(std::sync::Mutex::new((None::<vults_chat::Usage>, "ok")));
    // What Zeca said, and the error if one came, for the saved conversation.
    let said = Arc::new(std::sync::Mutex::new((String::new(), None::<String>)));
    // A specialist's run on the wire (UX8-PROJ), known once the turn starts: its steps follow.
    let on_wire = Arc::new(std::sync::Mutex::new(None::<vults_core::specialist::Run>));
    let forward = {
        let app = app.clone();
        let ended = ended.clone();
        let said = said.clone();
        let state = state.clone();
        let specialist = origin.specialist_profile().map(str::to_owned);
        let on_wire = on_wire.clone();
        tauri::async_runtime::spawn(async move {
            let mut terminal = None;
            while let Some(delta) = rx.recv().await {
                if let Some(event) = wire_event(&delta)
                    && let Some(run) = on_wire.lock().ok().and_then(|r| r.clone())
                {
                    crate::runtime::specialist_step(&app, run, event);
                }
                // Words the user sent mid-turn reached the engine (X7): what was said so far is
                // saved, then their message, and the reply goes on after it.
                if let Delta::Steered { text } = &delta
                    && let Some(id) = state.current()
                {
                    let now = crate::traces::now_ms();
                    let before = state
                        .live
                        .lock()
                        .map(|mut l| {
                            let lines = l.lines();
                            l.segments.clear();
                            l.text.clear();
                            l.sent = Some((text.clone(), Vec::new()));
                            lines
                        })
                        .unwrap_or_default();
                    for (who, line) in before {
                        crate::writer::send(crate::writer::Job::Say(id, who, line, Vec::new(), now));
                    }
                    crate::writer::send(crate::writer::Job::Say(id, "you", text.clone(), Vec::new(), now));
                    if let Ok(mut s) = said.lock() {
                        s.0.clear();
                    }
                }
                if let Ok(mut s) = said.lock() {
                    match &delta {
                        Delta::Text { text } => {
                            s.0.push_str(text);
                            state.live(|l| l.say(text));
                        }
                        Delta::ToolState { active } => state.live(|l| l.tools = *active),
                        Delta::Error { message } => s.1 = Some(message.clone()),
                        _ => {}
                    }
                }
                if let Ok(mut e) = ended.lock() {
                    match &delta {
                        Delta::Usage(u) => {
                            e.0 = Some(u.clone());
                            continue;
                        }
                        Delta::Error { .. } => e.1 = "error",
                        Delta::Stopped => e.1 = "stopped",
                        _ => {}
                    }
                }
                state.live(|l| match &delta {
                    Delta::Activity { event } => l.note(event),
                    Delta::Allowed { tool, target } => l.note(&vults_chat::activity::Event::Decision {
                        tool: tool.clone(),
                        target: target.clone(),
                        answer: "allow".into(),
                        by: "conversation".into(),
                    }),
                    Delta::Settled {
                        tool,
                        target,
                        allow,
                        by,
                    } => l.note(&vults_chat::activity::Event::Decision {
                        tool: tool.clone(),
                        target: target.clone(),
                        answer: if *allow { "allow" } else { "deny" }.into(),
                        by: match by {
                            vults_chat::SettledBy::Policy => "policy",
                            vults_chat::SettledBy::FullAccess => "full-access",
                        }
                        .into(),
                    }),
                    _ => {}
                });
                if let Delta::Permission { id, detail, .. } = &delta {
                    let outside = detail.outside.clone();
                    state.live(|l| {
                        l.outside = outside;
                        l.permissions.insert(id.clone(), detail.clone());
                    });
                }
                if matches!(
                    delta,
                    Delta::Permission { .. } | Delta::Done | Delta::Error { .. } | Delta::Stopped
                ) {
                    crate::runtime::recheck(&app);
                }
                if matches!(delta, Delta::Done | Delta::Stopped | Delta::Error { .. }) {
                    if !matches!(terminal.as_ref(), Some(Delta::Error { .. } | Delta::Stopped)) {
                        terminal = Some(delta);
                    }
                } else {
                    route_delta(&app, &state, specialist.as_deref(), &delta);
                }
            }
            terminal
        })
    };
    // Keep the recipient stable before any memory read, including asynchronous recall.
    let mut chat = match reserved {
        Some(chat) => chat,
        None => state.chat.lock().await,
    };
    match &origin {
        Origin::Window(_, generation) => state.check_generation(*generation)?,
        Origin::SpecialistWindow(_, generation, _) | Origin::Delegated(generation, ..) => {
            state.check_generation(*generation)?
        }
        Origin::Resume(generation) => state.check_companion(*generation)?,
        #[cfg(any(target_os = "linux", windows))]
        Origin::Voice(_, generation) => state.check_companion(*generation)?,
    }
    let (stop_tx, mut stop) = oneshot::channel();
    *state.stop.lock().map_err(|_| "Chat is busy.")? = Some(stop_tx);
    let stop_guard = TurnStop(&state);
    let record = if let Some(id) = state.current() {
        store(move |s| s.conversation(id)).await?
    } else {
        None
    };
    let expected_profile = state.profile()?;
    let profile = turn_profile(&chat, record.as_ref(), expected_profile.as_ref())?;
    let companion = profile.is_none();
    if let Some(profile) = &profile {
        let key = profile_access_key(profile);
        let mut preferences = store(move |s| s.agent_profile_state(&key)).await?;
        if record.is_none()
            && !chat.started()
            && let Some(choice) = state
                .specialist_choice
                .lock()
                .map_err(|_| "Chat is busy.")?
                .clone()
        {
            preferences.defaults = choice;
        }
        check_specialist_state(&preferences)?;
        let selected = specialist_project(
            folder.as_deref(),
            &preferences.defaults,
            record.is_some() || chat.started(),
            chat.folder(),
        )?;
        if record.is_none() && !chat.started() {
            let ready = if matches!(
                preferences.defaults,
                vults_store::profiles::ExecutionDefaults::Claude { model: None, .. }
            ) {
                let place = selected.to_str().map(str::to_owned);
                Some(chat_engines(app.clone(), place).await.unwrap_or_default())
            } else {
                None
            };
            let defaults = best_defaults(&preferences.defaults, ready.as_ref());
            *chat = new_specialist(&app, profile, &defaults, selected)?;
        }
    }
    if !companion && (origin.is_voice() || !mentions.is_empty()) {
        return Err("Specialist conversations do not accept voice commands or flock mentions.".into());
    }
    if zeca_switch_blocks_turn(crate::settings::zeca(&app), !companion) {
        return Err("Zeca is off (Settings → Flock & Zeca).".into());
    }
    let memories = if companion {
        crate::recall::passages(&app, &text, crate::recall::PREFETCH, true).await
    } else {
        Vec::new()
    };
    origin.check(&app)?;
    // Turned off while this turn waited for the lock: `stop` found no turn to end.
    // Profile Chat has its own opt-in and identity; only Zeca's chat follows his switch.
    if zeca_switch_blocks_turn(crate::settings::zeca(&app), !companion) {
        return Err("Zeca is off (Settings → Flock & Zeca).".into());
    }
    // A conversation keeps the provider and model it began with, as a CLI keeps its pick.
    if !chat.started() && companion {
        let (api, model) = api_choice(&app);
        chat.set_api(api, model);
    }
    // Ignored once the conversation has started: it stays where it began. None is the chat's own
    // folder, so a pick made for it (and shown) is the one that runs.
    if companion {
        // A folder chosen but gone since (moved, deleted): said, never swapped for another.
        if !chat.started()
            && let Some(f) = folder.as_deref()
            && Path::new(f).is_absolute()
            && !Path::new(f).is_dir()
        {
            return Err("That folder no longer exists. Choose another one.".into());
        }
        let dir = folder
            .map(PathBuf::from)
            .filter(|d| d.is_absolute())
            .unwrap_or_else(|| {
                let own = paths::chat_dir();
                let _ = std::fs::create_dir_all(&own);
                own
            });
        chat.set_folder(dir);
    }
    // A folder inside a WSL distro: the conversation's CLI runs there, started by the distro's
    // bridge (docs/dev/wsl.md, E1). Asked every turn, so the conversation follows where its
    // folder is; a distro that cannot be asked now fails the turn with its sentence, rather
    // than run this computer's CLI against the distro's files. An API engine runs in the app. A
    // specialist's CLI runs there too, its tools relayed and a Codex's home made there (E13).
    let distro = if chat.provider() != Provider::ClaudeApi {
        crate::machines::chat::machine_of(&app, chat.folder()).await?
    } else {
        None
    };
    // It ran in a distro until now and no longer does (the Lab was turned off): what it was
    // given there is no path of this computer.
    let left_distro = companion && distro.is_none() && chat.is_remote();
    // The machine this turn runs on, from its folder now: what its journal lines and its trace
    // (its cost among them) are kept under.
    let machine = distro
        .as_ref()
        .map_or_else(vults_core::MachineId::local, |(machine, _)| machine.clone());
    if companion || chat.provider() != Provider::ClaudeApi {
        chat.set_machine(
            distro
                .as_ref()
                .map(|(machine, dir)| crate::machines::chat::launch(&app, machine, dir)),
        );
    }
    // After the folder: the memory's tool proposes for the roost the conversation is in.
    // The API chat reads the flock through Zeca's own tools (Z9); the CLIs bring theirs.
    if api_companion_tools_enabled(companion, chat.provider(), chat.api().0.supports_tools) {
        let mut tools = crate::flock_tools::all(source.clone());
        tools.extend(crate::connector_snapshots::tools(&app));
        tools.extend(crate::recall::tools(&app));
        tools.extend(crate::memory::tools(&app, chat.folder()));
        // The web only while the user has it on: off, the model is never offered it (Z7).
        if crate::settings::web(&app) {
            tools.extend(crate::web_tools::all(Arc::new(crate::web_tools::AppNet(
                app.clone(),
            ))));
        }
        // Handing a task to a specialist only while its Lab is on (X11).
        if crate::settings::lab(&app, vults_core::labs::Lab::SpecialistAsk) {
            tools.extend(crate::delegate::tools(&app).await);
        }
        chat.set_tools(tools);
    }
    // Zeca's CLI is offered the hand-off beside his own server (X11b); in a distro's folder
    // through its bridge's relay, the card still on this computer (X11c). Set every turn, so the
    // Lab turned off takes it away.
    if companion && matches!(chat.provider(), Provider::Claude | Provider::Codex) {
        let tools = if crate::settings::lab(&app, vults_core::labs::Lab::SpecialistAsk) {
            crate::delegate::tools(&app).await
        } else {
            Vec::new()
        };
        chat.set_tools(tools);
    }
    if !companion {
        let tools = profile
            .as_ref()
            .filter(|_| chat.provider() != Provider::ClaudeApi || chat.api().0.supports_tools)
            .map(|p| {
                let key = profile_access_key(p);
                let mut tools = crate::specialist_github::tools(&app, &key);
                if api_companion_tools_enabled(true, chat.provider(), chat.api().0.supports_tools) {
                    tools.extend(crate::specialist_snapshots::tools(&app, &key));
                }
                tools
            })
            .unwrap_or_default();
        chat.set_tools(tools);
    }
    if companion && chat.provider() == Provider::Claude {
        crate::mcp::keep_scope(targets.as_deref())?;
    }
    // Full access runs the agent in its own mode that asks nothing. A policy line that denies keeps
    // the app answering instead, so that deny still holds (the agent's own mode would skip it).
    let access = match profile.as_ref() {
        Some(p) => settings::specialist_chat_access(&app, &profile_access_key(p)),
        None => settings::chat_access(&app),
    };
    // A scheduled run's CLI never gets its ask-nothing mode unless its task has full access.
    // Nor any run with no person: the app answers each call, so a destructive one still waits.
    let unattended = state.waiting.unattended();
    let access = unattended_access(access, unattended);
    let denies = crate::policies::active().iter().any(|a| {
        a.policy
            .lines
            .iter()
            .any(|l| l.verb == vults_core::policies::Verb::Deny)
    });
    chat.set_full_access(access == settings::ChatAccess::Full && !denies && unattended.is_none());
    // The model and effort picked for this folder, every turn: changed midway, the next turn uses them.
    if companion {
        let pick = pick_for(&app, chat.folder(), chat.provider()).await;
        // What the picker shows when nothing was picked is the CLI's own default, named; it is
        // sent as such, so the conversation runs what the user sees.
        let pick = filled(
            pick,
            known_models(&app, chat.provider(), chat.folder())
                .await
                .as_deref(),
        );
        let effort = pick.effort.as_deref().and_then(vults_chat::Effort::parse);
        let effort = effort.filter(|e| effort_fits(chat.provider(), pick.model.as_deref(), *e));
        chat.set_pick(pick.model, effort);
    }
    // Two agents writing one checkout at once undo each other's work: the send waits, and the
    // chat offers a worktree of its own (section 4, step 8). Git is asked only when one runs.
    let others = busy_folders(&every_state(&app), Some(&state));
    if !others.is_empty() {
        // Each checkout is read where its folder is: a WSL distro's in the distro.
        let mine = crate::machines::workspace::checkout(&app, chat.folder()).await;
        let mut shared = false;
        if mine.is_some() {
            for other in &others {
                if crate::machines::workspace::checkout(&app, other).await == mine {
                    shared = true;
                    break;
                }
            }
        }
        if shared {
            return Err(SHARED_CHECKOUT.into());
        }
    }
    if !chat.started() && companion {
        let native = settings::native_chat(&app);
        let dir = chat.folder().to_path_buf();
        let state = vults_agents::claude_state_file(&paths::agent_dirs());
        let read = tauri::async_runtime::spawn_blocking(move || cli_settings(native, &dir, &state));
        let settings = match &distro {
            // Which folders Claude Code trusts in a distro is in the distro's own state file,
            // which Vults does not read: the user's own setup there at most, never a project's.
            Some(_) if native => vults_chat::Settings::User,
            Some(_) => vults_chat::Settings::Isolated,
            None => read.await.unwrap_or_default(),
        };
        chat.set_settings(settings);
        // A clean Codex gets a home of its own; with the user's environment, theirs. In a
        // distro that home is made there, and this computer's sign-in is handed to the distro's
        // Codex in memory at each start (docs/dev/wsl.md, E3).
        let clean_codex = chat.provider() == Provider::Codex && settings == vults_chat::Settings::Isolated;
        chat.set_state_dir(clean_codex.then(|| paths::data_dir().join("chat").join("codex")));
        // His memory as it is now, fixed for the whole conversation (M2).
        let folder = chat.folder().to_path_buf();
        let memory = crate::settings::memory(&app).then(paths::memory_dir);
        // The user's instructions for this project, fixed with the rest (section 4, step 2).
        // A worktree's are its repository's (the key runs git where the folder is, so awaited).
        let instructions = crate::settings::project_instructions(&app, &folder.to_string_lossy()).await;
        let frozen = tauri::async_runtime::spawn_blocking(move || {
            crate::context::with_instructions(
                crate::context::frozen(memory.as_deref(), &folder),
                instructions.as_deref(),
            )
        });
        chat.set_frozen(frozen.await.ok());
    }
    let names: Vec<String> = files
        .iter()
        .filter_map(|f| f.file_name().map(|n| n.to_string_lossy().into_owned()))
        .collect();
    let conversation = match state.current() {
        // Moved before its first reply (a failed first turn): the record follows.
        Some(id) if !chat.started() => {
            let new = new_conversation(&chat, &text, &names, profile.clone());
            let saved = store(move |s| s.conversation_restart(id, &new)).await;
            if !companion {
                saved?;
            }
            Some(id)
        }
        Some(id) => Some(id),
        None => {
            let new = new_conversation(&chat, &text, &names, profile.clone());
            let made = tauri::async_runtime::spawn_blocking(move || {
                vults_store::Store::open(&crate::history::dir())
                    .and_then(|mut s| s.conversation_new(&new, crate::traces::now_ms()))
            })
            .await;
            match made {
                Ok(Ok(id)) => {
                    state.set_saved(Some(id));
                    Some(id)
                }
                // The chat still works; it just won't be there after a restart.
                _ => {
                    if !companion {
                        return Err("Could not save the specialist conversation. Try again.".into());
                    }
                    tracing::warn!("conversation not saved");
                    None
                }
            }
        }
    };
    // Zeca's own tools for Claude Code (M7), told which conversation they serve, so
    // `conversation_read` reads this one and no other. Never a specialist's: its tools are its
    // own, given each turn.
    match distro.as_ref().filter(|_| companion) {
        // In a distro Zeca's server is the bridge's relay, under a word the app keeps with the
        // conversation (docs/dev/wsl.md, E12). Written again every turn: the word lives only
        // while the app runs, and the file's place in the distro stays the same.
        Some((machine, _)) if chat.provider() == Provider::Claude => {
            let config =
                crate::machines::chat::mcp_config(&app, machine, conversation.map(|c| c.0), chat.folder())
                    .await;
            chat.replace_mcp_config(config);
        }
        // Codex and the ACP engines are told their MCP servers one by one: the same relay, as
        // the command that reads its word from that file in the distro. Never a config of
        // this computer's.
        Some((machine, _)) if matches!(chat.provider(), Provider::Codex | Provider::Acp(_)) => {
            match crate::machines::chat::mcp_servers(&app, machine, conversation.map(|c| c.0), chat.folder())
                .await
            {
                Some((config, servers)) => chat.replace_mcp_servers(Some(config), servers),
                None => chat.replace_mcp_servers(None, Vec::new()),
            }
        }
        Some(_) => chat.replace_mcp_config(None),
        None if left_distro && chat.provider() != Provider::ClaudeApi => {
            chat.replace_mcp_config(crate::mcp::config_file(conversation.map(|c| c.0)));
        }
        None if companion && !chat.started() && chat.provider() != Provider::ClaudeApi => {
            chat.set_mcp_config(crate::mcp::config_file(conversation.map(|c| c.0)));
        }
        None => {}
    }
    let shown: Vec<String> = files.iter().map(|f| f.to_string_lossy().into_owned()).collect();
    // What the user attached is in this computer's inbox: a CLI in a distro reads the copies
    // made for it there, in the conversation's own folder (docs/dev/wsl.md, E9). Before the
    // turn shows as running: a copy that fails sends nothing.
    let sent_files = match &distro {
        Some((machine, _)) if !files.is_empty() => {
            if conversation.is_none() {
                crate::machines::chat::clear_unsaved(&app, machine).await;
            }
            let key = crate::machines::chat::key(conversation.map(|c| c.0));
            crate::machines::chat::attach(&app, machine, &key, &files).await?
        }
        _ => files.clone(),
    };
    let (model, effort) = chat.pick();
    if !companion && state.current() != conversation {
        return Err("The profile conversation changed before the turn started.".into());
    }
    // Preflight can await local IO; an old recording cannot inherit a later opt-in.
    origin.check(&app)?;
    #[cfg(any(target_os = "linux", windows))]
    if let Some(expected) = &voice_source {
        check_voice_source(&state, expected, chat.provider())?;
    }
    if !matches!(stop.try_recv(), Err(oneshot::error::TryRecvError::Empty)) {
        return Err("Chat turn was stopped before sending.".into());
    }
    // Refused before the turn is marked started: past that point an early return would leave the
    // conversation busy, its folder held and the other window spinning.
    engine_allowed(&app, chat.provider())?;
    state.live(|l| {
        l.busy = true;
        l.started = true;
        l.folder = Some(chat.folder().to_path_buf());
        l.sent = Some((text.clone(), shown.clone()));
        l.text.clear();
    });
    // From here the turn always reaches its end below, where the bird leaves.
    let wire = origin
        .specialist_profile()
        .zip(profile.as_ref())
        .map(|(id, p)| wire_run(id, p, chat.provider(), chat.folder()));
    if let Some(run) = &wire {
        crate::runtime::specialist(&app, run.clone(), vults_core::specialist::Event::Started).await;
        if let Ok(mut r) = on_wire.lock() {
            *r = Some(run.clone());
        }
    }
    if let Some(id) = conversation {
        let now = crate::traces::now_ms();
        crate::writer::send(crate::writer::Job::Say(id, "you", text.clone(), names, now));
    }
    // A resume into a conversation behind the front is not what the windows show.
    let to_windows = !matches!(origin, Origin::Resume(_)) || app.state::<ChatHost>().is_front(&state);
    if to_windows {
        route_sync(
            &app,
            origin.specialist_profile(),
            Sync::Sent {
                from: origin.label().to_string(),
                text: text.clone(),
                files: shown,
                provider: chat.provider(),
                folder: Some(folder_key(Some(chat.folder()))).filter(|f| !f.is_empty()),
                model: if chat.provider() == Provider::ClaudeApi {
                    Some(chat.api().1.to_string())
                } else {
                    model.map(str::to_string)
                },
                effort: effort.map(|e| e.name().to_string()),
                mentions: mentions.clone(),
            },
        );
    }
    if let Ok(mut scope) = state.waiting.2.lock() {
        let agent = match chat.provider() {
            Provider::Codex => vults_core::AgentKind::Codex,
            // An ACP agent is the one the policies know by its key (OpenCode, Qwen…), else Other.
            Provider::Acp(key) => serde_json::from_value(serde_json::Value::String(key.into()))
                .unwrap_or(vults_core::AgentKind::Other),
            // The API chat asks nothing; Claude Code is the agent the policies know whole.
            Provider::Claude | Provider::ClaudeApi => vults_core::AgentKind::Claude,
        };
        // In a distro, the machine and the folder as the distro names it: what a policy written
        // for that machine is compared with.
        let place = match &distro {
            Some((machine, dir)) => Some((machine.clone(), dir.clone())),
            None => chat
                .folder()
                .to_str()
                .map(|folder| (vults_core::MachineId::local(), folder.to_owned())),
        };
        *scope = place.map(|(machine, folder)| Scope {
            app: app.clone(),
            machine,
            folder,
            agent,
            profile_key: profile.as_ref().map(profile_access_key),
            profile_access: profile
                .as_ref()
                .map(|profile| settings::specialist_chat_access(&app, &profile_access_key(profile))),
        });
    }
    let approver: Arc<dyn Approver> = state.waiting.clone();
    tracing::info!(provider = ?chat.provider(), files = files.len(), "chat turn");
    let (provider, model) = chat.engine();
    let turn = Arc::new(crate::traces::Turn::start(provider, model).on(&machine));
    if let Ok(mut t) = state.waiting.1.lock() {
        *t = Some(turn.clone());
    }
    // Older conversations omit general context; an explicit reference still carries its scope.
    let context = (companion && (chat.frozen().is_some() || targets.is_some()))
        .then(|| crate::context::volatile(source.as_ref(), &memories));
    // A session referenced with @ brings what was said in it, from its agent's own transcript.
    let sessions: Vec<(String, String)> = targets
        .iter()
        .flatten()
        .filter_map(|t| match t {
            crate::mentions::Target::Session { agent, id } => Some((agent.clone(), id.clone())),
            crate::mentions::Target::Project { .. } => None,
        })
        .collect();
    let said_there = if sessions.is_empty() {
        Vec::new()
    } else {
        tauri::async_runtime::spawn_blocking(move || {
            let home = paths::home();
            sessions
                .iter()
                .filter_map(|(agent, id)| crate::session_transcript::excerpt(&home, agent, id))
                .collect::<Vec<_>>()
        })
        .await
        .unwrap_or_default()
    };
    let context = match (context, said_there.is_empty()) {
        (context, true) => context,
        (Some(context), false) => Some(format!(
            "{context}

{}",
            said_there.join(
                "

"
            )
        )),
        (None, false) => Some(said_there.join(
            "

",
        )),
    };
    // The journal keeps the words (M4), redacted and cut by the store, when they are said.
    if companion {
        crate::journal::chat(&app, "you", (chat.folder(), &machine), &text, false);
    }
    #[cfg(any(target_os = "linux", windows))]
    if let Origin::Voice(ticket, _) = &origin {
        voice_result(&app, ticket, &text, vults_core::i18n::VoiceFeedback::SentToChat);
    }
    // A resumed session its CLI may have lost: what was said so far, kept for a fresh one.
    if chat.session().is_some()
        && let Some(id) = conversation
    {
        let from = engine_label(&engine_name(&chat));
        let record = store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?)))
            .await
            .ok();
        let said = record.and_then(|(c, lines)| fallback_said(profile.as_ref(), c.as_ref(), &lines, &text));
        let budget = vults_chat::handoff_budget(chat.provider(), chat.spec().model.as_deref());
        chat.set_fallback(said.and_then(|said| vults_chat::handoff(&from, &said, budget)));
    }
    if let Ok(mut steer) = state.steer.lock() {
        *steer = chat.interrupter().map(Steer);
    }
    let sent = Turn {
        text,
        files: sent_files,
        context,
    };
    chat.send(sent, tx, approver, stop).await;
    if let Ok(mut steer) = state.steer.lock() {
        *steer = None;
    }
    drop(stop_guard);
    let (session, history, outside) = (chat.session(), chat.history(), chat.outside());
    let started = chat.started();
    let folder = chat.folder().to_path_buf();
    let claude = chat.provider() == Provider::Claude;
    // Keep the runtime reserved until its session and transcript are persisted.
    // Zeca's MCP server may have kept a proposal during the turn: the Memory tab reads again.
    if companion && claude {
        crate::memory::changed(&app);
    }
    let terminal = forward.await.ok().flatten();
    if let Some(run) = wire {
        let stopped = ended.lock().is_ok_and(|e| e.1 == "stopped");
        let error = said.lock().ok().and_then(|s| s.1.clone());
        let end = wire_end(stopped, error);
        crate::runtime::specialist(&app, run, vults_core::specialist::Event::Ended(end)).await;
    }
    if let Origin::Delegated(_, _, kept) = &origin
        && let Ok(mut kept) = kept.lock()
    {
        let (reply, error) = said.lock().map(|s| s.clone()).unwrap_or_default();
        let stopped = ended.lock().is_ok_and(|e| e.1 == "stopped");
        *kept = Some(Delegated::of(reply, error, stopped));
    }
    if let Some(id) = conversation {
        let now = crate::traces::now_ms();
        let (reply, error) = said.lock().map(|s| s.clone()).unwrap_or_default();
        if companion && !reply.is_empty() {
            crate::journal::chat(&app, "zeca", (&folder, &machine), &reply, outside.is_some());
        }
        let replied = !reply.is_empty();
        let stopped = ended.lock().is_ok_and(|e| e.1 == "stopped");
        // The turn as it ran: its stretches of activity and words in order, then how it ended.
        let mut lines = state.live.lock().map(|l| l.lines()).unwrap_or_default();
        if lines.is_empty() && !reply.is_empty() {
            lines.push(("zeca", reply));
        }
        let error_text = error.clone();
        lines.extend(error.map(|e| ("error", e)));
        if stopped {
            lines.push(("stopped", String::new()));
        }
        for (who, text) in lines {
            crate::writer::send(crate::writer::Job::Say(id, who, text, Vec::new(), now));
        }
        crate::writer::send(crate::writer::Job::Save(id, session, history, outside, now));
        // A usage limit offers *Resume when it resets*; any other ending clears the offer (T7).
        if companion {
            let failed = error_text.as_deref().filter(|_| !stopped);
            crate::resume::turn_ended(&app, id, agent_kind(chat.provider()), failed);
        }
        // Its first reply names it, when the user turned titles by a model on (T3); the engine
        // it talks to is chosen in titles.rs.
        if companion && replied {
            crate::titles::after_reply(&app, id);
        }
    }
    if !companion {
        crate::writer::flush().await;
    }
    state.live(|l| {
        *l = Live {
            started,
            ..Live::default()
        }
    });
    if let Ok(mut t) = state.waiting.1.lock() {
        *t = None;
    }
    if let Ok(e) = ended.lock() {
        turn.end(e.0.as_ref(), e.1);
    }
    if let Some(terminal) = terminal {
        route_delta(&app, &state, origin.specialist_profile(), &terminal);
    }
    // Done behind the front: its state goes, and what it held is worth remembering (M6).
    if companion {
        let host = app.state::<ChatHost>();
        if !host.is_front(&state) {
            host.settle(&state);
            if let Some(id) = state.current() {
                crate::memory::conversation_ended(&app, id, chat.outside().is_some());
            }
            let _ = app.emit(
                "chat-behind",
                serde_json::json!({ "conversation": state.current().map(|c| c.0), "ended": true }),
            );
        }
    }
    crate::runtime::recheck(&app);
    drop(chat);
    Ok(())
}

/// A specialist's run as the wire shows it: the profile pinned for the turn, where it works.
fn wire_run(
    profile: &str,
    snapshot: &Snapshot,
    provider: Provider,
    folder: &Path,
) -> vults_core::specialist::Run {
    vults_core::specialist::Run {
        profile: profile.to_owned(),
        name: snapshot.title.clone(),
        species: snapshot.species.clone(),
        look: serde_json::from_value(serde_json::Value::String(snapshot.look.clone())).unwrap_or_default(),
        engine: match provider {
            Provider::Codex => vults_core::AgentKind::Codex,
            Provider::Acp(key) => serde_json::from_value(serde_json::Value::String(key.into()))
                .unwrap_or(vults_core::AgentKind::Other),
            Provider::Claude | Provider::ClaudeApi => vults_core::AgentKind::Claude,
        },
        // The chat's own empty folder is no project: the bird then takes the profile's name.
        cwd: Some(folder_key(Some(folder))).filter(|f| !f.is_empty()),
    }
}

/// How a specialist's turn ended, for its bird (S8): Stop is the user's own, an error a failure.
fn wire_end(stopped: bool, error: Option<String>) -> vults_core::specialist::End {
    use vults_core::specialist::End;
    if stopped {
        End::Stopped
    } else if let Some(error) = error {
        End::Failed(Some(error))
    } else {
        End::Done
    }
}

/// What a delta of a specialist's turn says its bird does; most say nothing new.
fn wire_event(delta: &Delta) -> Option<vults_core::specialist::Event> {
    use vults_chat::activity::Event as Seen;
    use vults_core::specialist::Event;
    match delta {
        Delta::Activity {
            event: Seen::Start { tool, detail, .. },
        } => Some(Event::Step {
            tool: tool.clone(),
            detail: Some(detail.clone()),
        }),
        Delta::Tool { tool } => Some(Event::Step {
            tool: tool.clone(),
            detail: None,
        }),
        Delta::Permission { .. } => Some(Event::Waiting),
        Delta::Activity {
            event: Seen::End { .. } | Seen::Decision { .. },
        } => Some(Event::Thinking),
        _ => None,
    }
}

/// What the chat's CLI reads: nothing of the user's, their own setup, or with it the project's
/// where Claude Code already trusts the folder (as `claude` there in a terminal would).
/// `state` is Claude Code's state file ([`vults_agents::claude_state_file`]).
pub(crate) fn cli_settings(native: bool, dir: &Path, state: &Path) -> vults_chat::Settings {
    use vults_chat::Settings;
    if !native {
        return Settings::Isolated;
    }
    let state = std::fs::read(state)
        .ok()
        .and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok());
    // Claude Code keys its projects by the real path.
    let dir = dir.canonicalize().unwrap_or_else(|_| dir.to_path_buf());
    if state.is_some_and(|s| vults_agents::claude_trusts(&s, &dir)) {
        Settings::Project
    } else {
        Settings::User
    }
}

/// Where a pick is kept: the folder, or `""` for the chat's own empty one.
fn folder_key(dir: Option<&Path>) -> String {
    match dir {
        Some(d) if d != paths::chat_dir() => d.to_string_lossy().into_owned(),
        _ => String::new(),
    }
}

fn engine_key(provider: Provider) -> Option<&'static str> {
    match provider {
        Provider::Claude => Some("claude"),
        Provider::Codex => Some("codex"),
        Provider::ClaudeApi | Provider::Acp(_) => None,
    }
}

/// The engine chosen in Settings for new conversations.
fn new_engine(app: &AppHandle) -> Option<Provider> {
    let state = app.state::<SettingsState>();
    let engine = state.0.lock().ok()?.chat_engine.clone()?;
    match engine.as_str() {
        "claude" => Some(Provider::Claude),
        "codex" => Some(Provider::Codex),
        "api" => Some(Provider::ClaudeApi),
        _ => None,
    }
}

/// The model and effort a new conversation in `dir` starts with: the one picked for this folder,
/// else its project's default when that is for this engine.
async fn pick_for(app: &AppHandle, dir: &Path, provider: Provider) -> settings::Pick {
    let Some(engine) = engine_key(provider) else {
        return settings::Pick::default();
    };
    folder_picks(app, folder_key(Some(dir)))
        .await
        .remove(engine)
        .unwrap_or_default()
}

/// The picks for a folder by engine, each engine its project's default lacks a pick of its own.
async fn folder_picks(app: &AppHandle, key: String) -> std::collections::BTreeMap<String, settings::Pick> {
    let mut picks = crate::projects::picks(crate::projects::record_of(key.clone()).await.as_ref());
    // The chat's own folder belongs to no project.
    if !key.is_empty() {
        let root = settings::project_key_of(app, key).await;
        let defaults = crate::projects::Defaults::of(crate::projects::record_of(root).await.as_ref());
        if let Some(engine) = defaults.engine.clone()
            && let Some(pick) = defaults.pick_for(&engine)
        {
            picks.entry(engine).or_insert(pick);
        }
    }
    picks
}

/// Whether the model takes the effort, as far as its list says (a hand-edited or stale pick would
/// fail every turn); a model not listed, or a list not read yet, is let through to the CLI.
fn effort_fits(provider: Provider, model: Option<&str>, effort: vults_chat::Effort) -> bool {
    let Some(model) = model else { return true };
    let known = match provider {
        Provider::Claude => Some(vults_chat::claude_models()),
        Provider::Codex => CODEX_MODELS.lock().ok().and_then(|m| m.clone()),
        Provider::ClaudeApi | Provider::Acp(_) => None,
    };
    known
        .and_then(|list| list.into_iter().find(|m| m.id == model))
        .is_none_or(|m| m.efforts.contains(&effort.name()))
}

/// A pick the settings may keep: an absolute folder, a model name the CLI can only read as one,
/// and a known effort.
fn check_pick(folder: Option<&str>, model: Option<&str>, effort: Option<&str>) -> Result<(), String> {
    if folder.is_some_and(|f| !Path::new(f).is_absolute()) {
        return Err("Unknown folder.".into());
    }
    if model.is_some_and(|m| !vults_chat::valid_model(m)) {
        return Err("Unknown model.".into());
    }
    if effort.is_some_and(|e| vults_chat::Effort::parse(e).is_none()) {
        return Err("Unknown effort.".into());
    }
    Ok(())
}

/// What the user's Codex lists, asked once per run: each ask starts an app-server.
static CODEX_MODELS: std::sync::Mutex<Option<Vec<vults_chat::ModelChoice>>> = std::sync::Mutex::new(None);
/// What the user's Claude Code lists, once a session asks; kept until the app quits.
static CLAUDE_MODELS: std::sync::Mutex<Option<Vec<vults_chat::ModelChoice>>> = std::sync::Mutex::new(None);
/// What each ACP agent lists, by its key; kept until the app quits.
static ACP_MODELS: std::sync::LazyLock<std::sync::Mutex<HashMap<String, Vec<vults_chat::ModelChoice>>>> =
    std::sync::LazyLock::new(Default::default);
/// Model lists by distro and engine.
type DistroModels = HashMap<(String, String), Vec<vults_chat::ModelChoice>>;
/// What a distro's CLIs list, by distro and engine; kept until the app quits.
static DISTRO_MODELS: std::sync::LazyLock<std::sync::Mutex<DistroModels>> =
    std::sync::LazyLock::new(Default::default);

/// The models already read for `provider` where `dir` runs; never asks a CLI.
async fn known_models(
    app: &AppHandle,
    provider: Provider,
    dir: &Path,
) -> Option<Vec<vults_chat::ModelChoice>> {
    let place = folder_machine(app, Some(&dir.to_string_lossy())).await.ok()?;
    if let Some((machine, _)) = place {
        return DISTRO_MODELS
            .lock()
            .ok()?
            .get(&(machine.to_string(), provider.name()))
            .cloned();
    }
    match provider {
        Provider::Claude => CLAUDE_MODELS.lock().ok()?.clone(),
        Provider::Codex => CODEX_MODELS.lock().ok()?.clone(),
        Provider::Acp(key) => ACP_MODELS.lock().ok()?.get(key).cloned(),
        Provider::ClaudeApi => None,
    }
}

/// `pick` with what it leaves out taken from the CLI's defaults in `models`: its default model,
/// and that model's effort. A list not read yet leaves the pick as it is.
fn filled(mut pick: settings::Pick, models: Option<&[vults_chat::ModelChoice]>) -> settings::Pick {
    let Some(models) = models else { return pick };
    let model = match &pick.model {
        Some(id) => models.iter().find(|m| &m.id == id),
        None => models.iter().find(|m| m.default),
    };
    if let Some(model) = model {
        pick.model.get_or_insert_with(|| model.id.clone());
        if pick.effort.is_none() {
            pick.effort = model.default_effort.map(str::to_string);
        }
    }
    pick
}

/// The models the chat's CLI offers: Claude Code's aliases, or the user's Codex's own list (asked
/// when the picker first opens with Codex; the codex they logged into fetches it).
#[tauri::command]
pub async fn chat_models(
    app: AppHandle,
    provider: Provider,
    folder: Option<String>,
) -> Result<Vec<vults_chat::ModelChoice>, String> {
    // A conversation in a WSL distro's folder runs the distro's CLI: its models are that CLI's.
    if let Some((machine, dir)) = folder_machine(&app, folder.as_deref()).await? {
        return distro_models(&app, machine, dir, provider).await;
    }
    match provider {
        // The user's Claude Code lists its own, once a session asks; kept until the app quits.
        Provider::Claude => {
            if let Some(known) = CLAUDE_MODELS.lock().ok().and_then(|m| m.clone()) {
                return Ok(known);
            }
            let models =
                vults_chat::claude_models_listed_on(&vults_chat::launch::Local, &paths::chat_dir()).await;
            // A read that failed shows the aliases now and is asked again next time.
            if models.is_empty() {
                return Ok(vults_chat::claude_models());
            }
            if let Ok(mut m) = CLAUDE_MODELS.lock() {
                *m = Some(models.clone());
            }
            Ok(models)
        }
        Provider::Codex => {
            if let Some(known) = CODEX_MODELS.lock().ok().and_then(|m| m.clone()) {
                return Ok(known);
            }
            let models = vults_chat::codex_models(&paths::chat_dir()).await?;
            if let Ok(mut m) = CODEX_MODELS.lock() {
                *m = Some(models.clone());
            }
            Ok(models)
        }
        // An ACP agent lists its own, from a session it opens in a folder of Vults' own; kept
        // until the app quits.
        Provider::Acp(key) => {
            if let Some(known) = ACP_MODELS.lock().ok().and_then(|m| m.get(key).cloned()) {
                return Ok(known);
            }
            let dir = paths::chat_dir().join("acp-models");
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let models = vults_chat::acp_models(key, &dir).await?;
            if let Ok(mut m) = ACP_MODELS.lock() {
                m.insert(key.to_string(), models.clone());
            }
            Ok(models)
        }
        Provider::ClaudeApi => Ok(Vec::new()),
    }
}

/// Where the CLI of a conversation in `folder` runs, when that is a WSL distro: the distro and
/// the folder as it names it. None for this computer; an error is the sentence for a distro
/// that cannot be asked now.
async fn folder_machine(
    app: &AppHandle,
    folder: Option<&str>,
) -> Result<Option<(vults_core::MachineId, String)>, String> {
    match folder.filter(|f| !f.trim().is_empty()) {
        Some(folder) => crate::machines::chat::machine_of(app, Path::new(folder)).await,
        None => Ok(None),
    }
}

/// The models a distro's CLI offers, asked of it there and kept by distro and engine until the
/// app quits.
async fn distro_models(
    app: &AppHandle,
    machine: vults_core::MachineId,
    dir: String,
    provider: Provider,
) -> Result<Vec<vults_chat::ModelChoice>, String> {
    let key = (machine.to_string(), provider.name());
    if let Some(known) = DISTRO_MODELS.lock().ok().and_then(|m| m.get(&key).cloned()) {
        return Ok(known);
    }
    let launcher = crate::machines::chat::DistroLauncher::new(app, machine);
    let dir = Path::new(&dir);
    let models = match provider {
        Provider::Claude => {
            let listed = vults_chat::claude_models_listed_on(&launcher, dir).await;
            if listed.is_empty() {
                return Ok(vults_chat::claude_models());
            }
            listed
        }
        Provider::Codex => vults_chat::codex_models_on(&launcher, dir).await?,
        Provider::Acp(key) => vults_chat::acp_models_on(&launcher, key, dir).await?,
        Provider::ClaudeApi => Vec::new(),
    };
    if let Ok(mut m) = DISTRO_MODELS.lock() {
        m.insert(key, models.clone());
    }
    Ok(models)
}

/// The picks for a folder (none: the chat's own), by engine, its project's default among them.
#[tauri::command]
pub async fn chat_pick(
    app: AppHandle,
    folder: Option<String>,
) -> Result<std::collections::BTreeMap<String, settings::Pick>, String> {
    let key = folder_key(folder.as_deref().map(Path::new));
    Ok(folder_picks(&app, key).await)
}

/// Remembers the model and effort for new conversations in `folder` with `provider`.
#[tauri::command]
pub async fn set_chat_pick(
    folder: Option<String>,
    provider: Provider,
    model: Option<String>,
    effort: Option<String>,
) -> Result<(), String> {
    let engine = engine_key(provider).ok_or("The API chat's model is chosen in Settings → Chat & voice.")?;
    check_pick(folder.as_deref(), model.as_deref(), effort.as_deref())?;
    let key = folder_key(folder.as_deref().map(Path::new));
    store(move |s| {
        let mut picks = crate::projects::picks(s.project(&key)?.as_ref());
        if model.is_none() && effort.is_none() {
            picks.remove(engine);
        } else {
            picks.insert(engine.to_string(), settings::Pick { model, effort });
        }
        let json = crate::projects::picks_json(&picks);
        s.project_set(
            &key,
            &[(vults_store::projects::Field::Picks, json.as_deref())],
            crate::traces::now_ms(),
        )
    })
    .await
}

/// A click on the chat's card.
#[derive(Debug, Clone, Copy, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ChatAnswer {
    Deny,
    Allow,
    /// *Always in this conversation*: this whole command again, until the conversation ends.
    Always,
}

/// The user's answer to a permission card. Only a click calls this.
#[tauri::command]
pub fn chat_decide(window: tauri::Webview, host: tauri::State<'_, ChatHost>, id: String, answer: ChatAnswer) {
    let state = host.front();
    // Like an agent's card, the chat's is answered on the island or in the Nest (ADR 0006).
    if !crate::runtime::card_host(&window) {
        return;
    }
    decide_for(window.app_handle(), &window, &state, &id, answer, "zeca", None);
}

/// A no with the user's own words, typed while a card waits or picked for the agent's question:
/// the agent reads them (Claude Code); one that takes no words gets a plain no. The words are never
/// kept in the audit log, only that the user said no.
#[tauri::command]
pub fn chat_reply(window: tauri::Webview, host: tauri::State<'_, ChatHost>, id: String, text: String) {
    let state = host.front();
    if !crate::runtime::card_host(&window) {
        return;
    }
    let text: String = text.trim().chars().take(4000).collect();
    let words = (!text.is_empty()).then_some(text);
    decide_for(
        window.app_handle(),
        &window,
        &state,
        &id,
        ChatAnswer::Deny,
        "zeca",
        words,
    );
}

fn decide_for(
    app: &AppHandle,
    window: &tauri::Webview,
    state: &ChatState,
    id: &str,
    answer: ChatAnswer,
    subject: &str,
    words: Option<String>,
) {
    tracing::info!(?answer, "chat permission answered");
    let asked = state.waiting.0.lock().ok().and_then(|mut m| m.remove(id));
    if let Some(asked) = asked {
        let (reply, act) = match answer {
            ChatAnswer::Deny if words.is_some() => {
                (vults_chat::Answer::Reply(words.unwrap_or_default()), Act::Deny)
            }
            ChatAnswer::Deny => (vults_chat::Answer::Deny, Act::Deny),
            ChatAnswer::Allow => (vults_chat::Answer::Allow, Act::Allow),
            ChatAnswer::Always => (vults_chat::Answer::AllowInConversation, Act::AllowInConversation),
        };
        let allow = reply.allows();
        let full_target = state
            .live
            .lock()
            .ok()
            .and_then(|mut l| l.permissions.remove(id))
            .and_then(|d| d.full)
            .unwrap_or_else(|| asked.target.clone());
        state.live(|l| {
            l.note(&vults_chat::activity::Event::Decision {
                tool: asked.tool.clone(),
                target: full_target,
                answer: match answer {
                    ChatAnswer::Deny => "deny",
                    ChatAnswer::Allow => "allow",
                    ChatAnswer::Always => "always",
                }
                .into(),
                by: "human".into(),
            })
        });
        let _ = asked.answer.send(reply);
        route_sync(
            app,
            (subject != "zeca").then_some(subject),
            Sync::Answered {
                from: window.label().to_string(),
                id: id.to_owned(),
                answer,
            },
        );
        // The chat's own CLI asked: Zeca's, not one of the flock's sessions.
        crate::audit::keep(
            Audit::new(Actor::Human, act, subject, "", &asked.tool, &asked.target)
                .on(&state.waiting.machine()),
        );
        if let Some(turn) = &asked.turn {
            let status = if allow { "ok" } else { "denied" };
            crate::traces::tool(turn, &asked.tool, &asked.target, asked.since_ms, status);
        }
    }
}

/// A message the user sends while Zeca replies, read by his engine before its next step instead
/// of waiting for the reply to end (X7). False when the engine can't take it now: it stays queued.
#[tauri::command]
pub fn chat_steer(
    window: tauri::Webview,
    host: tauri::State<'_, ChatHost>,
    text: String,
    generation: u32,
) -> bool {
    if !crate::runtime::card_host(&window) || text.trim().is_empty() {
        return false;
    }
    let state = host.front();
    if state.check_generation(generation).is_err() {
        return false;
    }
    let steer = state.steer.lock().ok().and_then(|s| s.clone());
    steer.is_some_and(|s| s.0.steer(text))
}

/// The saved conversations whose reply goes on behind the one shown (R7), for Recent's mark.
#[tauri::command]
pub fn chat_running(host: tauri::State<'_, ChatHost>) -> Vec<i64> {
    host.running().into_iter().map(|c| c.0).collect()
}

/// Stop on the chat: ends the turn running now. Whatever it was waiting on is a no.
#[tauri::command]
pub fn chat_stop(app: AppHandle, host: tauri::State<'_, ChatHost>) {
    let state = host.front();
    end_turn(&state);
    // Stop also ends a wait for the limit's reset (T7).
    if let Some(id) = state.current_id() {
        crate::resume::cancel(&app, id);
    }
}

/// Zeca switched off: ends the turn running now, then drops the conversation, and with it the
/// Codex app-server a chat may keep alive.
pub fn stop(app: &AppHandle) {
    crate::resume::cancel_all(app);
    // Every conversation's turn, those replying behind the front too.
    for state in app.state::<ChatHost>().all() {
        end_turn(&state);
    }
    // An open Nest stays (ADR 0006): it hides its Chat tab when it hears Zeca is off.
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let state = front(&app);
        let mut chat = state.chat.lock().await;
        let provider = chat.provider();
        *chat = Chat::new(provider, paths::chat_dir());
        let draft = state.draft.lock().ok().map(|d| d.clone());
        state.set_current(None);
        if let Some(draft) = &draft
            && let Ok(mut saved) = state.draft.lock()
        {
            *saved = draft.clone();
        }
        state.set_profile(None);
        state.live(|l| *l = Live::default());
        sync(
            &app,
            Sync::Reset {
                from: "settings".into(),
                provider,
                generation: state.generation(),
                draft,
            },
        );
    });
}

fn end_turn(state: &ChatState) {
    tracing::info!("chat turn stopped");
    state.waiting.close_all();
    if let Some(tx) = state.stop.lock().ok().and_then(|mut s| s.take()) {
        let _ = tx.send(());
    }
}

// A failed preflight must not leave a stop sender that can cancel a later turn.
struct TurnStop<'a>(&'a ChatState);
impl Drop for TurnStop<'_> {
    fn drop(&mut self) {
        if let Ok(mut stop) = self.0.stop.lock() {
            *stop = None;
        }
    }
}

/// A chat turn runs now (the sleep waits for it, M8).
pub fn busy(app: &AppHandle) -> bool {
    app.state::<ChatHost>().all().iter().any(replying)
}

/// Quitting while a turn runs: what it said so far is kept in its conversation, marked as stopped,
/// so reopening it shows where it was cut and a message carries on from there. Waits until written.
pub async fn keep_cut_turns(app: &AppHandle) {
    // A wait for a limit's reset lives only while Vults runs: quitting ends it (T7).
    if app.try_state::<crate::resume::ResumeState>().is_some() {
        crate::resume::cancel_all(app);
    }
    let mut states: Vec<ChatState> = app.try_state::<ChatHost>().map(|h| h.all()).unwrap_or_default();
    if let Some(specialists) = app.try_state::<SpecialistChatState>()
        && let Ok(runtimes) = specialists.0.lock()
    {
        states.extend(runtimes.values().cloned());
    }
    let now = crate::traces::now_ms();
    for state in states {
        let id = state.current.lock().ok().and_then(|c| *c);
        let lines = state.live.lock().ok().filter(|l| l.busy).map(|l| l.lines());
        let (Some(id), Some(mut lines)) = (id, lines) else {
            continue;
        };
        lines.push(("stopped", String::new()));
        for (who, text) in lines {
            crate::writer::send(crate::writer::Job::Say(id, who, text, Vec::new(), now));
        }
    }
    crate::writer::flush().await;
}

/// A turn runs in Zeca's chat or in any specialist's: quitting now would cut it.
pub fn any_busy(app: &AppHandle) -> bool {
    busy(app)
        || app.try_state::<SpecialistChatState>().is_some_and(|s| {
            s.0.lock()
                .is_ok_and(|r| r.values().any(|c| c.live.lock().is_ok_and(|l| l.busy)))
        })
}

/// The saved record of the chat's conversation was removed (Clear history): the next message
/// saves it anew rather than into a record that is gone.
pub async fn forget_current(app: &AppHandle) {
    front(app).set_saved(None);
    let runtimes = app
        .state::<SpecialistChatState>()
        .0
        .lock()
        .map(|states| {
            states
                .iter()
                .map(|(key, state)| (key.clone(), state.clone()))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    for (_, state) in &runtimes {
        end_turn(state);
    }
    for (profile, state) in runtimes {
        let mut chat = state.chat.lock().await;
        if let Ok(Some(snapshot)) = state.profile()
            && let Ok(fresh) = Chat::specialist(
                vults_agents::driver::Spec::in_dir(paths::chat_dir()),
                None,
                specialist_brief(&snapshot),
            )
        {
            *chat = fresh;
        }
        state.set_current(None);
        state.live(|live| *live = Live::default());
        specialist_sync(
            app,
            &profile,
            Sync::Reset {
                from: "history".into(),
                provider: Provider::Claude,
                generation: state.generation(),
                draft: None,
            },
        );
    }
}

#[derive(serde::Serialize)]
pub struct Reset {
    provider: Provider,
    generation: u32,
}

/// A new conversation, optionally with the other provider. The one before stays saved.
#[tauri::command]
pub async fn chat_reset(
    window: tauri::Webview,
    host: tauri::State<'_, ChatHost>,
    provider: Option<Provider>,
    generation: u32,
) -> Result<Reset, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    // A conversation still replying goes on behind the new one (R7).
    let state = host.ready(generation)?;
    let mut chat = state.navigation(state.generation())?;
    state.waiting.close_all();
    crate::voice::cancel(window.app_handle());
    // *New conversation* starts with the engine chosen in Settings, if any, else the one before.
    let provider = provider
        .or_else(|| {
            (!chat.is_specialist())
                .then(|| new_engine(window.app_handle()))
                .flatten()
        })
        .unwrap_or(chat.provider());
    let outside_before = chat.outside().is_some();
    let companion = !chat.is_specialist();
    *chat = Chat::new(provider, paths::chat_dir());
    // The one left may hold something worth remembering (M6).
    if companion && let Some(left) = state.current() {
        crate::memory::conversation_ended(window.app_handle(), left, outside_before);
    }
    state.set_current(None);
    state.set_profile(None);
    *state.draft.lock().map_err(|_| "Chat draft is busy.")? = Draft::default();
    state.live(|l| *l = Live::default());
    let from = window.label().to_string();
    sync(
        window.app_handle(),
        Sync::Reset {
            from,
            provider,
            generation: state.generation(),
            draft: None,
        },
    );
    Ok(Reset {
        provider,
        generation: state.generation(),
    })
}

/// Another engine takes the conversation over midway: its lines stay, and the new engine's first
/// turn starts with what was said so far ([`vults_chat::handoff`]). Zeca stays the one talking.
#[tauri::command]
pub async fn chat_switch_engine(
    app: AppHandle,
    window: tauri::Webview,
    provider: Provider,
    generation: u32,
) -> Result<Opened, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    engine_allowed(&app, provider)?;
    let state = front(&app);
    let mut chat = state.navigation(generation)?;
    if chat.is_specialist() {
        return Err("A specialist keeps its executor.".into());
    }
    let id = state.current().ok_or("Start the conversation first.")?;
    state.waiting.close_all();
    crate::voice::cancel(&app);
    let same_session = hand_over(&app, &mut chat, id, provider).await?;
    let (c, lines) = store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
    let c = c.ok_or("That conversation is gone.")?;
    state.live(|l| {
        *l = Live {
            started: true,
            ..Live::default()
        }
    });
    let mut conversation = opened(c, lines, true).ok_or("That conversation's engine is unknown.")?;
    conversation.generation = state.generation();
    conversation.same_session = same_session;
    sync(
        &app,
        Sync::Opened {
            from: window.label().to_string(),
            conversation: Box::new(conversation.clone()),
            draft: None,
        },
    );
    Ok(conversation)
}

/// Handoff v2, for a switch midway and a reopening alike: the engine leaving keeps its own
/// session; one coming back resumes its own and hears only what was said since it left; any other
/// starts with what was said so far ([`vults_chat::handoff`]). The API keeps its history in the
/// conversation. The saved record follows.
/// Lines an engine never saw carry no news: no words of the user's or Zeca's, no tool calls (a
/// note, an empty line). Coming back to its own session then, nothing is announced.
fn nothing_since(lines: &[(String, String)]) -> bool {
    lines
        .iter()
        .all(|(who, text)| !matches!(who.as_str(), "you" | "zeca" | "activity") || text.trim().is_empty())
}

/// What a fresh session starts with when the CLI lost the one it resumes: the record's lines,
/// only when the record is the running conversation's own kind (a specialist's carries the very
/// profile it runs, Zeca's none), so a specialist never hears Zeca's words or another's.
fn fallback_said(
    profile: Option<&Snapshot>,
    record: Option<&conversations::Conversation>,
    lines: &[conversations::Message],
    text: &str,
) -> Option<Vec<(String, String)>> {
    if record?.profile.as_ref() != profile {
        return None;
    }
    let mut said: Vec<(String, String)> = lines.iter().map(|l| (l.who.clone(), l.text.clone())).collect();
    // This turn's own message may be saved already: it goes as the turn, not twice.
    if said
        .last()
        .is_some_and(|(who, said)| who == "you" && said == text)
    {
        said.pop();
    }
    Some(said)
}

/// True when the engine came back to its own session with nothing said since it left.
async fn hand_over(
    app: &AppHandle,
    chat: &mut Chat,
    id: ConversationId,
    provider: Provider,
) -> Result<bool, String> {
    let leaving = engine_name(chat);
    let from = engine_label(&leaving);
    let folder = chat.folder().to_path_buf();
    let outside = chat.outside();
    let (c, lines) = store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
    let c = c.ok_or("That conversation is gone.")?;
    let said: Vec<(String, String)> = lines.iter().map(|l| (l.who.clone(), l.text.clone())).collect();
    let mut next = Chat::new(provider, paths::chat_dir());
    if folder != paths::chat_dir() {
        next.set_folder(folder.clone());
    }
    let target = engine_name(&next);
    let kept = conversations::EngineSession {
        session: chat.session(),
        history: chat.history(),
        covered: said.len(),
    };
    let api = provider == Provider::ClaudeApi;
    let back = store(move |s| {
        s.engine_session_keep(id, &leaving, &kept)?;
        if api {
            Ok(None)
        } else {
            s.engine_session_take(id, &target)
        }
    })
    .await?
    .filter(|b| b.session.as_deref().is_some_and(valid_session) && b.covered <= said.len());
    let budget = vults_chat::handoff_budget(provider, None);
    let resumed = back.as_ref().and_then(|b| b.session.clone());
    let same_session = back.as_ref().is_some_and(|b| nothing_since(&said[b.covered..]));
    if let Some(b) = &back {
        // Resumed as a reopening would: the same system prompt, settings and Zeca's tools.
        let spec = conversation_spec(app, &c, provider, folder, None, None);
        next = Chat::resume(provider, spec, b.session.clone(), b.history.as_deref(), None);
        next.set_handoff(vults_chat::handoff_since(&from, &said[b.covered..], budget));
    } else {
        next.set_handoff(vults_chat::handoff(&from, &said, budget));
    }
    next.set_outside(outside.clone());
    *chat = next;
    let engine = engine_name(chat);
    store(move |s| {
        s.conversation_switch_engine(id, &engine, None, None)?;
        // Coming back, the conversation resumes the engine's own session.
        if let Some(session) = resumed.as_deref() {
            s.conversation_save(
                id,
                Some(session),
                None,
                outside.as_deref(),
                crate::traces::now_ms(),
            )?;
        }
        Ok(())
    })
    .await?;
    Ok(same_session)
}

/// The system prompt a saved conversation resumes with: the one it began with (M2); with the memory
/// off now, the same without his facts (off means none of it reaches a model) but still with the
/// project's instructions, which are the user's own words, not memory. None for a specialist.
fn resumed_prompt(
    frozen: Option<&str>,
    specialist: bool,
    memory: bool,
    dir: &Path,
    instructions: impl FnOnce() -> Option<String>,
) -> Option<String> {
    if specialist {
        return None;
    }
    let frozen = frozen?;
    if memory {
        return Some(frozen.to_owned());
    }
    Some(crate::context::with_instructions(
        crate::context::frozen(None, dir),
        instructions().as_deref(),
    ))
}

/// What a saved conversation of Zeca's resumes with: its folder, settings, model and effort, the
/// system prompt it began with, and his MCP server for Claude Code.
fn conversation_spec(
    app: &AppHandle,
    c: &conversations::Conversation,
    provider: Provider,
    dir: PathBuf,
    model: Option<String>,
    effort: Option<&str>,
) -> vults_agents::driver::Spec {
    vults_agents::driver::Spec {
        model: model.filter(|m| vults_chat::valid_model(m)),
        effort: effort.and_then(vults_chat::Effort::parse),
        settings: settings_of(&c.settings),
        system_append: resumed_prompt(
            c.frozen.as_deref(),
            c.profile.is_some(),
            crate::settings::memory(app),
            &dir,
            || crate::settings::project_instructions_blocking(app, &dir.to_string_lossy()),
        ),
        mcp_config: (c.profile.is_none() && provider != Provider::ClaudeApi)
            .then(|| crate::mcp::config_file(Some(c.id.0)))
            .flatten(),
        ..vults_agents::driver::Spec::in_dir(dir)
    }
}

/// The engine a reopened conversation goes on with when its own is no longer allowed (a Labs
/// engine turned off) or installed: the one chosen for new conversations, else Claude or Codex,
/// whichever is here. None while its own still runs, or when none other does.
async fn reopen_engine(app: &AppHandle, provider: Provider, folder: &str) -> Option<Provider> {
    // The engines of the machine the conversation's folder is on. A distro that cannot be
    // asked now says nothing about what it has: the conversation keeps its engine.
    let engines = match folder_machine(app, Some(folder)).await {
        Ok(Some((machine, _))) => distro_engines(app, &machine, None).await.ok()?,
        Ok(None) => files_engines().await,
        Err(_) => return None,
    };
    let ready = |p: Provider| {
        engine_allowed(app, p).is_ok()
            && match p {
                Provider::Claude => engines.claude != "missing",
                Provider::Codex => engines.codex != "missing",
                Provider::Acp(_) => engines.acp.iter().any(|e| e.id == p.name()),
                Provider::ClaudeApi => true,
            }
    };
    reopen_choice(provider, new_engine(app), ready)
}

fn reopen_choice(
    own: Provider,
    chosen: Option<Provider>,
    ready: impl Fn(Provider) -> bool,
) -> Option<Provider> {
    if ready(own) {
        return None;
    }
    chosen
        .into_iter()
        .chain([Provider::Claude, Provider::Codex])
        .find(|p| *p != own && ready(*p))
}

/// The conversation the chat is in now, as saved, for a window that opens on it (the Nest).
#[tauri::command]
pub async fn chat_current(host: tauri::State<'_, ChatHost>) -> Result<Option<Opened>, String> {
    current_view(host.front()).await
}

/// What a window shows for `state`'s conversation: its saved lines and, while it replies, the
/// reply so far, its activity and the cards it waits on.
async fn current_view(state: ChatState) -> Result<Option<Opened>, String> {
    let generation = state.generation();
    let Some(id) = state.current() else {
        return Ok(None);
    };
    // Never the chat's lock: a turn holds it until it ends.
    let (busy, tools, started, sent, text, outside, activity, permissions) = state
        .live
        .lock()
        .map(|l| {
            (
                l.busy,
                l.tools,
                l.started,
                l.sent.clone(),
                l.text.clone(),
                l.outside.clone(),
                l.activity.clone(),
                l.permissions.clone(),
            )
        })
        .unwrap_or_default();
    let (c, lines) = store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
    let Some(mut opened) = c.and_then(|c| opened(c, lines, started)) else {
        return Ok(None);
    };
    if busy {
        // The turn's own message may not be written yet.
        if let Some((text, files)) = sent
            && !opened
                .lines
                .last()
                .is_some_and(|l| l.who == "you" && l.text == text)
        {
            opened.lines.push(LineView {
                who: "you".into(),
                text,
                files,
                ms: None,
            });
        }
        opened.busy = true;
        opened.tools = tools;
        opened.partial = text;
        opened.activity = activity;
        opened.waiting = state.waiting.shown();
        for w in &mut opened.waiting {
            if let Some(detail) = permissions.get(&w.id) {
                w.detail = detail.clone();
            }
            w.detail.outside.clone_from(&outside);
        }
    }
    state.check_generation(generation)?;
    opened.generation = generation;
    Ok(Some(opened))
}

/// A saved conversation in the list.
#[derive(serde::Serialize)]
pub struct ConversationView {
    id: i64,
    title: String,
    provider: Provider,
    /// Who it talks to: Claude, Codex, or the API provider it was pinned to.
    label: String,
    /// The folder's name, or none for the chat's own.
    folder: Option<String>,
    #[serde(rename = "updatedMs")]
    updated_ms: i64,
    /// The one the chat is in now.
    current: bool,
    /// Still replying behind the one shown (R7).
    running: bool,
    /// Replying behind with a card waiting for the user's answer.
    waiting: bool,
    /// Kept at the top of the list (T2).
    pinned: bool,
    /// Put away: shown only under Archived (T2).
    archived: bool,
    /// Its folder is a worktree Vults made for it: deleting it offers to remove that too.
    worktree: bool,
    /// That worktree's repository (its main checkout), which Recent groups it under.
    #[serde(skip_serializing_if = "Option::is_none")]
    project: Option<String>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpecialistConversationView {
    id: i64,
    current: bool,
    title: String,
    provider: Provider,
    label: String,
    folder: Option<String>,
    updated_ms: i64,
    profile_title: String,
    profile_revision: u32,
}

fn specialist_conversation_view(
    conversation: conversations::Conversation,
    profile: &str,
) -> Option<SpecialistConversationView> {
    let bound = conversation.profile.as_ref()?;
    if profile_access_key(bound) != profile {
        return None;
    }
    Some(SpecialistConversationView {
        current: false,
        provider: engine_provider(&conversation.engine)?,
        label: engine_label(&conversation.engine),
        id: conversation.id.0,
        title: conversation.title,
        folder: (!conversation.folder.is_empty()).then_some(conversation.folder),
        updated_ms: conversation.updated_ms,
        profile_title: bound.title.clone(),
        profile_revision: match &bound.source {
            vults_store::profiles::Source::Preset { revision, .. }
            | vults_store::profiles::Source::Custom { revision, .. } => *revision,
        },
    })
}

/// A card the chat waits on, for a window that opens while it waits.
#[derive(serde::Serialize, Clone)]
pub struct WaitingView {
    id: String,
    tool: String,
    target: String,
    #[serde(flatten)]
    detail: vults_chat::Detail,
}

/// One line of a saved conversation, as the chat shows it.
#[derive(serde::Serialize, Clone)]
pub struct LineView {
    who: String,
    text: String,
    files: Vec<String>,
    /// When it was said (Unix ms), for the time the chat shows beside it; none for a live line.
    #[serde(skip_serializing_if = "Option::is_none")]
    ms: Option<i64>,
}

/// A saved conversation, opened: what the chat needs to go on with it.
#[derive(serde::Serialize, Clone)]
pub struct Opened {
    generation: u32,
    /// A turn runs: what Zeca said so far, and the cards it waits on.
    busy: bool,
    tools: bool,
    partial: String,
    activity: vults_chat::activity::Activity,
    waiting: Vec<WaitingView>,
    provider: Provider,
    label: String,
    folder: Option<String>,
    started: bool,
    model: Option<String>,
    effort: Option<String>,
    lines: Vec<LineView>,
    #[serde(rename = "profileTitle", skip_serializing_if = "Option::is_none")]
    profile_title: Option<String>,
    #[serde(rename = "profileRevision", skip_serializing_if = "Option::is_none")]
    profile_revision: Option<u32>,
    #[serde(rename = "profileSpecies", skip_serializing_if = "Option::is_none")]
    profile_species: Option<String>,
    #[serde(rename = "profileLook", skip_serializing_if = "Option::is_none")]
    profile_look: Option<String>,
    /// Reopened with another engine, its own no longer here: the one it had.
    #[serde(rename = "handedFrom", skip_serializing_if = "Option::is_none")]
    handed_from: Option<String>,
    /// A switch back to an engine's own session with nothing said since it left: the conversation
    /// is just where it was, so the chat says nothing about who goes on.
    #[serde(rename = "sameSession", skip_serializing_if = "std::ops::Not::not")]
    same_session: bool,
}

/// `claude`, `codex`, or `api:<provider>`: what a saved conversation runs on.
fn engine_name(chat: &Chat) -> String {
    match chat.provider() {
        Provider::Claude => "claude".into(),
        Provider::Codex => "codex".into(),
        Provider::ClaudeApi => format!("api:{}", chat.api().0.id),
        acp @ Provider::Acp(_) => acp.name(),
    }
}

/// The name the chat shows for a saved conversation's engine.
fn engine_label(engine: &str) -> String {
    match engine {
        "claude" => "Claude".into(),
        "codex" => "Codex".into(),
        e if e.starts_with("acp:") => Provider::parse(e)
            .and_then(|p| match p {
                Provider::Acp(key) => vults_chat::acp_title(key),
                _ => None,
            })
            .map_or_else(|| e.to_string(), str::to_string),
        e => e
            .strip_prefix("api:")
            .and_then(providers::find)
            .map_or_else(|| e.to_string(), |p| p.label.to_string()),
    }
}

fn engine_provider(engine: &str) -> Option<Provider> {
    match engine {
        "claude" => Some(Provider::Claude),
        "codex" => Some(Provider::Codex),
        e if e.starts_with("api:") => Some(Provider::ClaudeApi),
        e => Provider::parse(e),
    }
}

fn settings_name(s: vults_chat::Settings) -> &'static str {
    match s {
        vults_chat::Settings::Isolated => "isolated",
        vults_chat::Settings::User => "user",
        vults_chat::Settings::Project => "project",
    }
}

fn settings_of(name: &str) -> vults_chat::Settings {
    match name {
        "user" => vults_chat::Settings::User,
        "project" => vults_chat::Settings::Project,
        _ => vults_chat::Settings::Isolated,
    }
}

/// The record a conversation starts with, from its first message (or its files' names).
fn new_conversation(
    chat: &Chat,
    text: &str,
    files: &[String],
    profile: Option<Snapshot>,
) -> conversations::New {
    let (model, effort) = chat.pick();
    let model = match chat.provider() {
        Provider::ClaudeApi => Some(chat.api().1.to_string()),
        _ => model.map(str::to_string),
    };
    conversations::New {
        engine: engine_name(chat),
        folder: folder_key(Some(chat.folder())),
        title: if text.trim().is_empty() {
            files.join(", ")
        } else {
            text.to_string()
        },
        model,
        effort: effort.map(|e| e.name().to_string()),
        settings: settings_name(chat.settings()).into(),
        frozen: chat.frozen().map(str::to_string),
        profile,
    }
}

/// A specialist turn must still belong to the exact retained recipient, source and executor.
fn turn_profile(
    chat: &Chat,
    record: Option<&conversations::Conversation>,
    expected: Option<&Snapshot>,
) -> Result<Option<Snapshot>, String> {
    if !chat.is_specialist() {
        if expected.is_some() || record.is_some_and(|c| c.profile.is_some()) {
            return Err("The conversation recipient does not match its runtime.".into());
        }
        return Ok(None);
    }
    let Some(c) = record else {
        return if !chat.started()
            && expected
                .is_some_and(|profile| chat.specialist_brief() == Some(specialist_brief(profile).as_str()))
        {
            expected
                .cloned()
                .ok_or_else(|| "The conversation recipient does not match its runtime.".into())
                .map(Some)
        } else {
            Err("The profile conversation is gone.".into())
        };
    };
    let profile = c
        .profile
        .as_ref()
        .ok_or("The profile conversation has no recipient.")?;
    if expected != Some(profile)
        || c.engine != engine_name(chat)
        || c.frozen.is_some()
        || (chat.provider() != Provider::ClaudeApi && c.history.is_some())
        || (chat.provider() == Provider::ClaudeApi && c.session.is_some())
        || c.settings != "isolated"
        || chat.specialist_brief() != Some(specialist_brief(profile).as_str())
        || folder_key(Some(chat.folder())) != c.folder
        || c.model.as_deref()
            != if chat.provider() == Provider::ClaudeApi {
                Some(chat.api().1)
            } else {
                chat.pick().0
            }
        || c.effort.as_deref().and_then(vults_chat::Effort::parse) != chat.pick().1
        || c.session
            .as_ref()
            .is_some_and(|id| Some(id.as_str()) != chat.session().as_deref())
    {
        return Err("The profile conversation does not match its pinned runtime.".into());
    }
    Ok(Some(profile.clone()))
}

fn check_specialist_state(state: &vults_store::profiles::ProfileState) -> Result<(), String> {
    if state.archived {
        return Err("This agent is archived. Restore it before sending a new message.".into());
    }
    Ok(())
}

fn specialist_project(
    folder: Option<&str>,
    defaults: &vults_store::profiles::ExecutionDefaults,
    bound: bool,
    current: &Path,
) -> Result<PathBuf, String> {
    if matches!(defaults, vults_store::profiles::ExecutionDefaults::Api { .. }) && !bound && folder.is_some()
    {
        return Err(
            "API specialists cannot access projects. Start a new conversation to clear the project.".into(),
        );
    }
    let selected = match folder {
        Some(folder) if Path::new(folder).is_absolute() && Path::new(folder).is_dir() => {
            paths::simplified(std::fs::canonicalize(folder).map_err(|_| "That project is unavailable.")?)
        }
        Some(_) => return Err("That project is unavailable.".into()),
        None => paths::chat_dir(),
    };
    // A conversation bound before paths were simplified keeps its `\\?\` spelling.
    if bound && selected != paths::simplified(current.to_path_buf()) {
        return Err(
            "The conversation project changed. Start a new conversation to choose another project.".into(),
        );
    }
    Ok(selected)
}

fn specialist_from_defaults(
    profile: &Snapshot,
    defaults: &vults_store::profiles::ExecutionDefaults,
    dir: PathBuf,
    api_model: Option<&str>,
) -> Result<Chat, String> {
    use vults_store::profiles::ExecutionDefaults;
    let mut spec = vults_agents::driver::Spec::in_dir(dir);
    spec.state_dir = Some(
        paths::data_dir()
            .join("specialists")
            .join(profile_access_key(profile))
            .join("codex"),
    );
    let (provider, api) = match defaults {
        ExecutionDefaults::Claude { model, effort } => {
            spec.model = model.clone();
            spec.effort = effort.as_deref().and_then(vults_chat::Effort::parse);
            if spec
                .effort
                .is_some_and(|e| !effort_fits(Provider::Claude, model.as_deref(), e))
            {
                return Err("The saved effort is not supported by this model.".into());
            }
            (Provider::Claude, None)
        }
        ExecutionDefaults::Api { provider, model } => {
            let provider = self::provider(provider)?;
            let model = model.as_deref().or(api_model).unwrap_or(provider.default_model);
            if !vults_chat::valid_model(model) {
                return Err("Choose a model in this agent's conversation defaults.".into());
            }
            (Provider::ClaudeApi, Some((provider, model.to_owned())))
        }
        ExecutionDefaults::Codex { model, effort } => {
            spec.model = model.clone();
            spec.effort = effort.as_deref().and_then(vults_chat::Effort::parse);
            if spec
                .effort
                .is_some_and(|e| !effort_fits(Provider::Codex, model.as_deref(), e))
            {
                return Err("The saved effort is not supported by this model.".into());
            }
            (Provider::Codex, None)
        }
    };
    Chat::specialist_for(provider, spec, None, None, api, specialist_brief(profile))
}

/// The model a specialist runs when its profile names none: the most capable of each engine.
const BEST_CLAUDE: &str = "opus";
/// The effort a specialist runs at when its profile names none.
const BEST_EFFORT: vults_chat::Effort = vults_chat::Effort::High;

/// What a specialist runs on when its profile leaves a choice open: Claude's most capable model
/// (Codex's default is already the one it recommends), at a high effort. A profile on the default engine (Claude with no
/// model) whose Claude Code is not ready (missing or signed out) where it works goes to Codex
/// when that one is: a specialist starts on the best engine there is instead of failing. What
/// the profile names is kept as it is.
fn best_defaults(
    defaults: &vults_store::profiles::ExecutionDefaults,
    ready: Option<&Engines>,
) -> vults_store::profiles::ExecutionDefaults {
    use vults_store::profiles::ExecutionDefaults;
    let effort = |provider: Provider, model: Option<&str>, effort: &Option<String>| {
        effort
            .clone()
            .or_else(|| effort_fits(provider, model, BEST_EFFORT).then(|| BEST_EFFORT.name().to_string()))
    };
    match defaults {
        ExecutionDefaults::Claude {
            model: None,
            effort: e,
        } if ready.is_some_and(|r| r.claude != "signed-in" && r.codex == "signed-in") => {
            // No model: Codex's own default, which is the one it recommends.
            ExecutionDefaults::Codex {
                effort: effort(Provider::Codex, None, e),
                model: None,
            }
        }
        ExecutionDefaults::Claude { model, effort: e } => {
            let model = model.clone().or_else(|| Some(BEST_CLAUDE.to_string()));
            ExecutionDefaults::Claude {
                effort: effort(Provider::Claude, model.as_deref(), e),
                model,
            }
        }
        ExecutionDefaults::Codex { model, effort: e } => ExecutionDefaults::Codex {
            effort: effort(Provider::Codex, model.as_deref(), e),
            model: model.clone(),
        },
        api @ ExecutionDefaults::Api { .. } => api.clone(),
    }
}

fn new_specialist(
    app: &AppHandle,
    profile: &Snapshot,
    defaults: &vults_store::profiles::ExecutionDefaults,
    dir: PathBuf,
) -> Result<Chat, String> {
    if dir == paths::chat_dir() {
        std::fs::create_dir_all(&dir).map_err(|_| "Could not prepare the agent conversation folder.")?;
    }
    let model = if let vults_store::profiles::ExecutionDefaults::Api { provider, .. } = defaults {
        app.state::<SettingsState>()
            .0
            .lock()
            .ok()
            .and_then(|s| s.api_models.get(provider).cloned())
    } else {
        None
    };
    // As in the chat: nothing chosen runs the CLI's default by the name its picker shows.
    let defaults = &filled_defaults(defaults);
    specialist_from_defaults(profile, defaults, dir, model.as_deref())
}

/// A specialist's executor defaults with what they leave out taken from the models already read
/// on this computer (see [`filled`]); an API executor, or a list not read yet, is kept as it is.
fn filled_defaults(
    defaults: &vults_store::profiles::ExecutionDefaults,
) -> vults_store::profiles::ExecutionDefaults {
    use vults_store::profiles::ExecutionDefaults as D;
    let (models, model, effort) = match defaults {
        D::Claude { model, effort } => (CLAUDE_MODELS.lock().ok().and_then(|m| m.clone()), model, effort),
        D::Codex { model, effort } => (CODEX_MODELS.lock().ok().and_then(|m| m.clone()), model, effort),
        D::Api { .. } => return defaults.clone(),
    };
    let pick = filled(
        settings::Pick {
            model: model.clone(),
            effort: effort.clone(),
        },
        models.as_deref(),
    );
    match defaults {
        D::Claude { .. } => D::Claude {
            model: pick.model,
            effort: pick.effort,
        },
        _ => D::Codex {
            model: pick.model,
            effort: pick.effort,
        },
    }
}

fn profile_access_key(profile: &Snapshot) -> String {
    match &profile.source {
        vults_store::profiles::Source::Preset { id, .. } => id.clone(),
        vults_store::profiles::Source::Custom { id, .. } => format!("custom-{id}"),
    }
}

fn snapshot_revision(profile: &Snapshot) -> u32 {
    match &profile.source {
        vults_store::profiles::Source::Preset { revision, .. }
        | vults_store::profiles::Source::Custom { revision, .. } => *revision,
    }
}

fn api_companion_tools_enabled(companion: bool, provider: Provider, supports_tools: bool) -> bool {
    companion && provider == Provider::ClaudeApi && supports_tools
}

fn zeca_switch_blocks_turn(zeca_on: bool, specialist: bool) -> bool {
    !zeca_on && !specialist
}

/// Restore the retained executor and source without importing companion context.
fn restore_conversation(
    c: &conversations::Conversation,
    mut spec: vults_agents::driver::Spec,
    api: Option<(&'static ApiProvider, String)>,
) -> Result<(Chat, Option<Snapshot>), String> {
    let provider = engine_provider(&c.engine).ok_or("That conversation's engine is unknown.")?;
    if let Some(profile) = &c.profile {
        spec.state_dir = Some(
            paths::data_dir()
                .join("specialists")
                .join(profile_access_key(profile))
                .join("codex"),
        );
        if !spec.dir.is_absolute()
            || c.frozen.is_some()
            || (provider != Provider::ClaudeApi && (c.history.is_some() || api.is_some()))
            || (provider == Provider::ClaudeApi
                && (api.is_none() || c.session.is_some() || c.effort.is_some() || !c.folder.is_empty()))
            || c.settings != "isolated"
            || c.session.as_ref().is_some_and(|id| !valid_session(id))
            || c.model
                .as_ref()
                .is_some_and(|model| !vults_chat::valid_model(model))
            || c.effort
                .as_deref()
                .is_some_and(|effort| vults_chat::Effort::parse(effort).is_none())
        {
            return Err("This profile conversation cannot be resumed by the isolated runtime.".into());
        }
        spec.model = if provider == Provider::ClaudeApi {
            None
        } else {
            c.model.clone()
        };
        spec.effort = c.effort.as_deref().and_then(vults_chat::Effort::parse);
        let mut chat = Chat::specialist_for(
            provider,
            spec,
            c.session.clone(),
            c.history.as_deref(),
            api,
            specialist_brief(profile),
        )?;
        chat.set_outside(c.outside.clone());
        turn_profile(&chat, Some(c), Some(profile))?;
        Ok((chat, Some(profile.clone())))
    } else {
        spec.role = vults_chat::Role::Chat;
        Ok((
            Chat::resume(
                provider,
                spec,
                c.session.clone().filter(|s| valid_session(s)),
                c.history.as_deref(),
                api,
            ),
            None,
        ))
    }
}

pub(crate) fn specialist_brief(profile: &Snapshot) -> String {
    let mut brief = profile.instructions.clone();
    if !profile.skills.is_empty() {
        brief.push_str("\n\nPinned skills:\n");
        for skill in &profile.skills {
            brief.push_str(&format!(
                "\n## {} (revision {})\n{}\n",
                skill.title, skill.revision, skill.content
            ));
        }
    }
    brief
}

/// One thing done with the database, off the async runtime.
pub(crate) async fn store<T: Send + 'static>(
    work: impl FnOnce(&mut vults_store::Store) -> Result<T, vults_store::Error> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        vults_store::Store::open(&crate::history::dir()).and_then(|mut s| work(&mut s))
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

/// The saved conversations, the latest used first.
#[tauri::command]
pub async fn chat_conversations(
    app: AppHandle,
    host: tauri::State<'_, ChatHost>,
) -> Result<Vec<ConversationView>, String> {
    let state = host.front();
    let current = state.current();
    let running = host.running();
    let waiting = host.waiting();
    let made = crate::worktree::worktrees(&app);
    // Every one kept (at most KEEP, plus the pinned): Archived and search need the older ones too.
    let list = store(|s| s.conversations(u32::MAX)).await?;
    // A worktree Vults made groups under its repository's main checkout in Recent's By project.
    let trees: Vec<String> = list
        .iter()
        .filter(|c| c.profile.is_none() && made.contains(&crate::worktree::key(Path::new(&c.folder))))
        .map(|c| c.folder.clone())
        .collect();
    // A WSL distro's worktree is asked of its distro (none when it is not connected: the
    // conversation then lists under its own folder); this computer's git reads only its own.
    let (theirs, ours): (Vec<String>, Vec<String>) = trees
        .into_iter()
        .partition(|f| crate::machines::workspace::in_a_distro(&app, None, f));
    let mut roots: HashMap<String, String> = tauri::async_runtime::spawn_blocking(move || {
        ours.into_iter()
            .map(|f| {
                let root = vults_workspace::project_root(Path::new(&f));
                (f, root.to_string_lossy().into_owned())
            })
            .collect()
    })
    .await
    .unwrap_or_default();
    for folder in theirs {
        if let Some(root) = crate::machines::workspace::project_key(&app, &folder).await {
            roots.insert(folder, root);
        }
    }
    Ok(list
        .into_iter()
        .filter_map(|c| {
            if c.profile.is_some() {
                return None;
            }
            Some(ConversationView {
                project: roots.get(&c.folder).filter(|r| **r != c.folder).cloned(),
                provider: engine_provider(&c.engine)?,
                label: engine_label(&c.engine),
                current: current == Some(c.id),
                running: running.contains(&c.id),
                waiting: waiting.contains(&c.id),
                id: c.id.0,
                title: c.title,
                worktree: made.contains(&crate::worktree::key(Path::new(&c.folder))),
                folder: (!c.folder.is_empty()).then_some(c.folder),
                updated_ms: c.updated_ms,
                pinned: c.pinned,
                archived: c.archived,
            })
        })
        .collect())
}

/// Specialist history is read only where its chat shows, and only for the selected profile.
#[tauri::command]
pub async fn specialist_chat_conversations(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
) -> Result<Vec<SpecialistConversationView>, String> {
    specialist_route(&window)?;
    let preset = vults_zeca::profiles::PRESETS
        .iter()
        .any(|entry| entry.id == profile);
    let custom_id = profile
        .strip_prefix("custom-")
        .and_then(|id| id.parse::<i64>().ok())
        .filter(|id| *id > 0 && format!("custom-{id}") == profile);
    if !preset && custom_id.is_none() {
        return Err("That profile is unavailable.".into());
    }
    let profile_key = profile.clone();
    let (known_custom, conversations) = store(move |s| {
        let conversations = s.conversations(vults_store::conversations::KEEP as u32)?;
        let retained = custom_id.is_some_and(|_| {
            conversations.iter().any(|conversation| {
                conversation
                    .profile
                    .as_ref()
                    .is_some_and(|snapshot| profile_access_key(snapshot) == profile_key)
            })
        });
        let current = if let Some(id) = custom_id {
            s.agent_profiles()?.iter().any(|entry| entry.id == id)
        } else {
            false
        };
        Ok((retained || current, conversations))
    })
    .await?;
    if !preset && !known_custom {
        return Err("That profile is unavailable.".into());
    }
    let current = app
        .state::<SpecialistChatState>()
        .existing(&profile)?
        .and_then(|state| state.current());
    Ok(conversations
        .into_iter()
        .filter_map(|conversation| specialist_conversation_view(conversation, &profile))
        .map(|mut view| {
            view.current = current == Some(ConversationId(view.id));
            view
        })
        .collect())
}

#[derive(serde::Serialize)]
pub struct SpecialistCurrent {
    generation: u32,
    choice: Option<vults_store::profiles::ExecutionDefaults>,
    conversation: Option<Opened>,
    #[serde(rename = "profileTitle")]
    profile_title: String,
    #[serde(rename = "profileRevision")]
    profile_revision: u32,
    #[serde(rename = "profileSpecies")]
    profile_species: String,
    #[serde(rename = "profileLook")]
    profile_look: String,
    draft: DraftView,
}

fn specialist_current_view(
    state: &ChatState,
    conversation: Option<Opened>,
) -> Result<SpecialistCurrent, String> {
    let profile = state
        .profile()?
        .ok_or("The conversation recipient is unavailable.")?;
    let draft = state.draft.lock().map_err(|_| "Chat draft is busy.")?;
    Ok(SpecialistCurrent {
        generation: state.generation(),
        choice: state
            .specialist_choice
            .lock()
            .map_err(|_| "Chat is busy.")?
            .clone(),
        draft: DraftView {
            draft: draft.clone(),
            generation: state.generation(),
        },
        profile_title: profile.title.clone(),
        profile_revision: snapshot_revision(&profile),
        profile_species: profile.species.clone(),
        profile_look: profile.look.clone(),
        conversation,
    })
}

#[tauri::command]
pub async fn specialist_chat_current(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
) -> Result<SpecialistCurrent, String> {
    specialist_route(&window)?;
    let state = specialist_runtime(&app, &profile).await?;
    let Some(id) = state.current() else {
        return specialist_current_view(&state, None);
    };
    let generation = state.generation();
    let (busy, tools, started, sent, text, outside, activity, permissions) = state
        .live
        .lock()
        .map(|l| {
            (
                l.busy,
                l.tools,
                l.started,
                l.sent.clone(),
                l.text.clone(),
                l.outside.clone(),
                l.activity.clone(),
                l.permissions.clone(),
            )
        })
        .unwrap_or_default();
    let (c, lines) = store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
    let Some(c) = c.filter(|c| {
        c.profile
            .as_ref()
            .is_some_and(|p| profile_access_key(p) == profile)
    }) else {
        return specialist_current_view(&state, None);
    };
    let pinned = c.profile.as_ref().expect("filtered specialist conversation");
    let profile_title = pinned.title.clone();
    let profile_revision = snapshot_revision(pinned);
    let mut opened = opened_specialist(c, lines, started).ok_or("That conversation's engine is unknown.")?;
    opened.profile_title = Some(profile_title);
    opened.profile_revision = Some(profile_revision);
    if busy {
        if let Some((text, files)) = sent
            && !opened
                .lines
                .last()
                .is_some_and(|l| l.who == "you" && l.text == text)
        {
            opened.lines.push(LineView {
                who: "you".into(),
                text,
                files,
                ms: None,
            });
        }
        opened.busy = true;
        opened.tools = tools;
        opened.partial = text;
        opened.activity = activity;
        opened.waiting = state.waiting.shown();
        for waiting in &mut opened.waiting {
            if let Some(detail) = permissions.get(&waiting.id) {
                waiting.detail = detail.clone();
            }
            waiting.detail.outside.clone_from(&outside);
        }
    }
    state.check_generation(generation)?;
    opened.generation = generation;
    specialist_current_view(&state, Some(opened))
}

fn choice_editable(state: &ChatState, chat: &Chat, generation: u32) -> Result<(), String> {
    state.check_generation(generation)?;
    if state.profile()?.is_none() || !chat.is_specialist() {
        return Err("The conversation recipient does not match its runtime.".into());
    }
    if state.current().is_some() || chat.started() {
        return Err("Start a new conversation before changing its executor or model.".into());
    }
    Ok(())
}

fn install_specialist_choice(
    state: &ChatState,
    chat: &mut Chat,
    fresh: Chat,
    choice: Option<vults_store::profiles::ExecutionDefaults>,
    generation: u32,
) -> Result<(), String> {
    choice_editable(state, chat, generation)?;
    let snapshot = state
        .profile()?
        .ok_or("The conversation recipient is unavailable.")?;
    turn_profile(&fresh, None, Some(&snapshot))?;
    let mut draft = state.draft.lock().map_err(|_| "Chat draft is busy.")?;
    let mut selected = state.specialist_choice.lock().map_err(|_| "Chat is busy.")?;
    *chat = fresh;
    *selected = choice;
    draft.provider = Some(chat.provider());
    state.generation.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    Ok(())
}

#[tauri::command]
pub async fn specialist_chat_choice_set(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    generation: u32,
    choice: Option<vults_store::profiles::ExecutionDefaults>,
) -> Result<SpecialistCurrent, String> {
    specialist_route(&window)?;
    if let Some(choice) = &choice {
        crate::profiles::validate_defaults(choice)?;
    }
    let state = specialist_runtime(&app, &profile).await?;
    let mut chat = state.chat.try_lock().map_err(|_| "Chat is busy.")?;
    choice_editable(&state, &chat, generation)?;
    let key = profile.clone();
    let mut preferences = store(move |s| s.agent_profile_state(&key)).await?;
    if let Some(choice) = &choice {
        preferences.defaults = choice.clone();
    }
    // Clearing an override may restore unavailable defaults, but never executes them.
    check_specialist_state(&preferences)?;
    let snapshot = state
        .profile()?
        .ok_or("The conversation recipient is unavailable.")?;
    let folder = state
        .draft
        .lock()
        .map_err(|_| "Chat draft is busy.")?
        .folder
        .clone();
    let dir = specialist_project(folder.as_deref(), &preferences.defaults, false, chat.folder())?;
    let fresh = if choice.is_some() {
        new_specialist(&app, &snapshot, &preferences.defaults, dir)?
    } else {
        Chat::specialist(
            vults_agents::driver::Spec::in_dir(dir),
            None,
            specialist_brief(&snapshot),
        )?
    };
    install_specialist_choice(&state, &mut chat, fresh, choice, generation)?;
    specialist_current_view(&state, None)
}

#[tauri::command]
pub async fn specialist_chat_draft_set(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    draft: Draft,
    generation: u32,
) -> Result<(), String> {
    specialist_route(&window)?;
    draft.validate()?;
    if !draft.mentions.is_empty() {
        return Err("Specialist conversations do not accept voice commands or flock mentions.".into());
    }
    let state = specialist_runtime(&app, &profile).await?;
    let mut saved = state.draft.lock().map_err(|_| "Chat draft is busy.")?;
    state.check_generation(generation)?;
    *saved = draft;
    Ok(())
}

fn history_owner(
    store: &vults_store::Store,
    id: ConversationId,
    profile: Option<&str>,
) -> Result<(), vults_store::Error> {
    use vults_store::Error;
    let record = store
        .conversation(id)?
        .ok_or(Error::Invalid("That conversation is gone."))?;
    match (record.profile.as_ref(), profile) {
        (None, None) => Ok(()),
        (Some(snapshot), Some(key)) if profile_access_key(snapshot) == key => Ok(()),
        _ => Err(Error::Invalid("That conversation belongs to another profile.")),
    }
}

#[tauri::command]
pub async fn specialist_chat_rename(
    window: tauri::Webview,
    profile: String,
    id: i64,
    title: String,
) -> Result<(), String> {
    specialist_route(&window)?;
    store(move |s| {
        history_owner(s, ConversationId(id), Some(&profile))?;
        s.conversation_rename(ConversationId(id), &title)
    })
    .await
}

#[derive(serde::Serialize)]
pub struct SpecialistDeleted {
    current: bool,
    reset: Option<SpecialistReset>,
}

#[tauri::command]
pub async fn specialist_chat_delete(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    id: i64,
) -> Result<SpecialistDeleted, String> {
    specialist_route(&window)?;
    let state = specialist_runtime(&app, &profile).await?;
    let mut chat = state.chat.try_lock().map_err(|_| "Chat is busy.")?;
    let current = state.current() == Some(ConversationId(id));
    // Prepare the replacement before deleting; archived history can still be removed.
    let fresh = if current {
        let snapshot = specialist_snapshot(&profile).await?;
        let chat = Chat::specialist(
            vults_agents::driver::Spec::in_dir(paths::chat_dir()),
            None,
            specialist_brief(&snapshot),
        )?;
        let key = profile.clone();
        let preferences = store(move |s| s.agent_profile_state(&key)).await?;
        let provider = if matches!(
            preferences.defaults,
            vults_store::profiles::ExecutionDefaults::Api { .. }
        ) {
            Provider::ClaudeApi
        } else {
            Provider::Claude
        };
        Some((snapshot, chat, provider))
    } else {
        None
    };
    let key = profile.clone();
    store(move |s| {
        history_owner(s, ConversationId(id), Some(&key))?;
        s.conversation_delete(ConversationId(id))
    })
    .await?;
    let reset = if let Some((snapshot, fresh, provider)) = fresh {
        *chat = fresh;
        state.waiting.close_all();
        state.set_profile(Some(snapshot));
        state.set_current(None);
        state.live(|l| *l = Live::default());
        specialist_sync(
            &app,
            &profile,
            Sync::Reset {
                from: window.label().into(),
                provider,
                generation: state.generation(),
                draft: None,
            },
        );
        Some(SpecialistReset {
            provider,
            current: specialist_current_view(&state, None)?,
        })
    } else {
        None
    };
    Ok(SpecialistDeleted { current, reset })
}

#[tauri::command]
pub async fn specialist_chat_send(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    text: String,
    files: Vec<String>,
    generation: u32,
    folder: Option<String>,
) -> Result<(), String> {
    specialist_route(&window)?;
    if text.trim().is_empty() && files.is_empty() {
        return Err("Write a message first.".into());
    }
    if text.len() > 1_000_000 {
        return Err("Message is too large.".into());
    }
    let state = specialist_runtime(&app, &profile).await?;
    send(
        app,
        state,
        Origin::SpecialistWindow(window.label().into(), generation, profile),
        text,
        files,
        folder,
        None,
    )
    .await
}

/// The specialists Zeca may hand a task to (X11): every profile not archived, as `(id, title,
/// about)`.
pub(crate) async fn delegates() -> Vec<(String, String, String)> {
    let custom = store(|s| s.agent_profiles()).await.unwrap_or_default();
    let all = vults_zeca::profiles::PRESETS
        .iter()
        .map(|p| (p.id.to_string(), p.title.to_string(), p.about.to_string()))
        .chain(
            custom
                .into_iter()
                .map(|p| (format!("custom-{}", p.id), p.title, p.about)),
        );
    let mut ready = Vec::new();
    for (id, title, about) in all {
        let key = id.clone();
        if store(move |s| s.agent_profile_state(&key))
            .await
            .is_ok_and(|state| check_specialist_state(&state).is_ok())
        {
            ready.push((id, title, about));
        }
    }
    ready
}

/// One task Zeca handed to a specialist, after the user allowed it on its card (X11): a new
/// conversation of that specialist's own, run as if the user had sent the task from its window
/// (its profile, engine and access, never Zeca's memory), its reply kept for Zeca. One run at a
/// time per profile: a turn or a card there makes this fail. What the user had open there comes
/// back when the run ends ([`Handoff`]).
pub(crate) async fn delegate(app: &AppHandle, profile: &str, task: String) -> Result<Delegated, String> {
    hand_off(app, profile, task, None, None).await.map(|(run, _)| run)
}

/// What a scheduled task's run is given (S6): its access on the task, its card deadline, and a
/// flag the run sets when a card waited past it.
pub(crate) struct Scheduled {
    pub full_access: bool,
    pub card_wait: std::time::Duration,
    pub timed_out: Arc<std::sync::atomic::AtomicBool>,
}

/// Whether a specialist runs a turn or waits on a card now: a scheduled run waits for it.
pub(crate) fn specialist_busy(app: &AppHandle, profile: &str) -> bool {
    app.state::<SpecialistChatState>()
        .existing(profile)
        .ok()
        .flatten()
        .is_some_and(|state| {
            state.waiting.pending_count() > 0
                || state.live.lock().is_ok_and(|l| l.busy)
                || state.chat.try_lock().is_err()
        })
}

/// A scheduled task's run (S6): the specialist's turn as a hand-off is, with no window. Its access
/// is capped and its cards wait until the task's deadline, then the run stops. Returns how it
/// ended and the conversation it ran in.
pub(crate) async fn scheduled(
    app: &AppHandle,
    profile: &str,
    prompt: String,
    folder: Option<String>,
    run: Scheduled,
) -> Result<(Delegated, Option<i64>), String> {
    hand_off(app, profile, prompt, folder, Some(run)).await
}

async fn hand_off(
    app: &AppHandle,
    profile: &str,
    task: String,
    folder: Option<String>,
    scheduled: Option<Scheduled>,
) -> Result<(Delegated, Option<i64>), String> {
    let key = profile.to_owned();
    let preferences = store(move |s| s.agent_profile_state(&key)).await?;
    check_specialist_state(&preferences)?;
    let snapshot = specialist_snapshot(profile).await?;
    let title = snapshot.title.clone();
    let state = specialist_runtime(app, profile).await?;
    let handoff = {
        let mut chat = state
            .chat
            .try_lock()
            .map_err(|_| format!("{title} is already working on something. One task at a time."))?;
        let fresh = Chat::specialist(
            vults_agents::driver::Spec::in_dir(paths::chat_dir()),
            None,
            specialist_brief(&snapshot),
        )?;
        Handoff::start(&state, &mut chat, fresh, snapshot, &title)?
    };
    // Set before the turn's first call can ask, cleared when it ends however it ends.
    if let Some(run) = scheduled {
        let (expired_state, timed_out) = (state.clone(), run.timed_out);
        state.waiting.set_unattended(Some(Unattended {
            full_access: run.full_access,
            card_wait: run.card_wait,
            expired: Arc::new(move |id| {
                if let Some((tool, target)) = expired_state.waiting.expire(id) {
                    timed_out.store(true, std::sync::atomic::Ordering::SeqCst);
                    // On the record as the app's: nobody answered, and the call was refused.
                    let waiting = &expired_state.waiting;
                    crate::audit::keep(
                        Audit::new(Actor::System, Act::Expire, &waiting.subject(), "", &tool, &target)
                            .on(&waiting.machine()),
                    );
                    end_turn(&expired_state);
                }
            }),
        }));
    }
    let provider = if matches!(
        preferences.defaults,
        vults_store::profiles::ExecutionDefaults::Api { .. }
    ) {
        Provider::ClaudeApi
    } else {
        Provider::Claude
    };
    let generation = state.generation();
    specialist_sync(
        app,
        profile,
        Sync::Reset {
            from: "zeca".into(),
            provider,
            generation,
            draft: Some(handoff.draft.clone()),
        },
    );
    let kept = Arc::new(std::sync::Mutex::new(None));
    let origin = Origin::Delegated(generation, profile.to_owned(), kept.clone());
    // Zeca's turn stopped drops this future: the specialist's turn is told to stop and ends on
    // its own, so its conversation is saved and its bird leaves as after any Stop.
    struct StopOnDrop(Option<ChatState>);
    impl Drop for StopOnDrop {
        fn drop(&mut self) {
            if let Some(state) = self.0.take() {
                state.waiting.set_unattended(None);
                end_turn(&state);
            }
        }
    }
    let mut guard = StopOnDrop(Some(state.clone()));
    // The way back runs with the turn, so a Stop of Zeca's that drops this future still takes it.
    let (back, profile_key) = (app.clone(), profile.to_owned());
    let run = tauri::async_runtime::spawn(async move {
        let sent = send(
            back.clone(),
            state.clone(),
            origin,
            task,
            Vec::new(),
            folder,
            None,
        )
        .await;
        state.waiting.set_unattended(None);
        let conversation = state.current().map(|c| c.0);
        handoff
            .end(&back, &state, &profile_key, generation, provider)
            .await;
        sent.map(|()| conversation)
    });
    let sent = run
        .await
        .map_err(|_| "The specialist's run ended unexpectedly.".to_string());
    guard.0 = None;
    let conversation = sent??;
    kept.lock()
        .ok()
        .and_then(|mut k| k.take())
        .map(|run| (run, conversation))
        .ok_or_else(|| "The specialist's run ended without a reply.".into())
}

/// What a hand-off keeps of the specialist's window (X11): the conversation it had open, its
/// unsent draft and its unsent conversation setup. The run itself starts on the profile's own
/// defaults, and all of it comes back when the run ends.
#[derive(Debug)]
struct Handoff {
    previous: Option<ConversationId>,
    draft: Draft,
    choice: Option<vults_store::profiles::ExecutionDefaults>,
}

impl Handoff {
    /// Readies `state` for the run: refused while a card waits there, or while it holds a
    /// conversation not saved yet (it could not come back). `chat` is its lock, already taken.
    fn start(
        state: &ChatState,
        chat: &mut Chat,
        fresh: Chat,
        snapshot: Snapshot,
        title: &str,
    ) -> Result<Self, String> {
        if state.waiting.pending_count() > 0 || state.live.lock().is_ok_and(|l| l.busy) {
            return Err(format!(
                "{title} is waiting on you in its own conversation. Answer it there first."
            ));
        }
        let previous = state.current();
        if previous.is_none() && chat.started() {
            return Err(format!(
                "{title}'s open conversation is not saved yet. Start a new one there first."
            ));
        }
        let draft = state.draft.lock().map_err(|_| "Chat draft is busy.")?.clone();
        let choice = state
            .specialist_choice
            .lock()
            .map_err(|_| "Chat is busy.")?
            .clone();
        *chat = fresh;
        state.waiting.close_all();
        state.set_profile(Some(snapshot));
        // A new conversation clears the draft: the user's words stay where they were.
        state.set_current(None);
        *state.draft.lock().map_err(|_| "Chat draft is busy.")? = draft.clone();
        state.live(|l| *l = Live::default());
        Ok(Self {
            previous,
            draft,
            choice,
        })
    }

    /// Whether the window is still on the run's conversation: one the user opened or started
    /// meanwhile is theirs, and stays.
    fn goes_back(state: &ChatState, generation: u32) -> bool {
        state.generation() == generation
    }

    /// Back to what the user had open, with the draft and setup as they are now in the window.
    async fn end(
        self,
        app: &AppHandle,
        state: &ChatState,
        profile: &str,
        generation: u32,
        provider: Provider,
    ) {
        if !Self::goes_back(state, generation) {
            return;
        }
        let Ok(mut chat) = state.chat.try_lock() else {
            return;
        };
        let draft = state.draft.lock().map(|d| d.clone()).unwrap_or(self.draft);
        let back = match self.previous {
            Some(id) => specialist_load(app, state, &mut chat, profile, id, "zeca", Some(draft.clone()))
                .await
                .is_ok(),
            None => false,
        };
        if !back {
            if let Ok(Some(snapshot)) = state.profile()
                && let Ok(fresh) = Chat::specialist(
                    vults_agents::driver::Spec::in_dir(paths::chat_dir()),
                    None,
                    specialist_brief(&snapshot),
                )
            {
                *chat = fresh;
            }
            state.set_current(None);
            if let Ok(mut d) = state.draft.lock() {
                *d = draft.clone();
            }
            state.live(|l| *l = Live::default());
            specialist_sync(
                app,
                profile,
                Sync::Reset {
                    from: "zeca".into(),
                    provider,
                    generation: state.generation(),
                    draft: Some(draft),
                },
            );
        }
        // After the new current conversation, which clears it.
        if let Ok(mut c) = state.specialist_choice.lock() {
            *c = self.choice;
        }
    }
}

#[tauri::command]
pub async fn specialist_chat_open(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    id: i64,
    generation: u32,
) -> Result<Opened, String> {
    specialist_route(&window)?;
    let state = specialist_runtime(&app, &profile).await?;
    let mut chat = state.navigation(generation)?;
    specialist_load(
        &app,
        &state,
        &mut chat,
        &profile,
        ConversationId(id),
        window.label(),
        None,
    )
    .await
}

/// Makes `state`'s conversation the saved one `id` of `profile`, as it was, and tells its windows;
/// with `draft`, that unsent draft stays (else it is cleared).
async fn specialist_load(
    app: &AppHandle,
    state: &ChatState,
    chat: &mut Chat,
    profile: &str,
    id: ConversationId,
    from: &str,
    draft: Option<Draft>,
) -> Result<Opened, String> {
    let (c, lines) = store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
    let c = c.ok_or("That conversation is gone.")?;
    let pinned = c
        .profile
        .as_ref()
        .ok_or("That is not a specialist conversation.")?;
    if profile_access_key(pinned) != profile {
        return Err("That conversation belongs to another profile.".into());
    }
    let profile_title = pinned.title.clone();
    let profile_revision = snapshot_revision(pinned);
    if !c.folder.is_empty() && !Path::new(&c.folder).is_dir() {
        return Err("That conversation's runtime folder is gone.".into());
    }
    let spec = vults_agents::driver::Spec {
        model: c.model.clone(),
        effort: c.effort.as_deref().and_then(vults_chat::Effort::parse),
        ..vults_agents::driver::Spec::in_dir(if c.folder.is_empty() {
            paths::chat_dir()
        } else {
            PathBuf::from(&c.folder)
        })
    };
    let (restored, snapshot) = restore_conversation(
        &c,
        spec,
        c.engine
            .strip_prefix("api:")
            .map(|id| self::provider(id).map(|p| (p, c.model.clone().unwrap_or_default())))
            .transpose()?,
    )?;
    state.waiting.close_all();
    *chat = restored;
    chat.set_outside(c.outside.clone());
    state.set_profile(snapshot);
    state.set_current(Some(id));
    *state.draft.lock().map_err(|e| e.to_string())? = draft.clone().unwrap_or_default();
    let started = chat.started();
    state.live(|l| {
        *l = Live {
            started,
            ..Live::default()
        }
    });
    let mut conversation =
        opened_specialist(c, lines, started).ok_or("That conversation's engine is unknown.")?;
    conversation.profile_title = Some(profile_title);
    conversation.profile_revision = Some(profile_revision);
    conversation.generation = state.generation();
    specialist_sync(
        app,
        profile,
        Sync::Opened {
            from: from.into(),
            conversation: Box::new(conversation.clone()),
            draft,
        },
    );
    Ok(conversation)
}

#[derive(serde::Serialize)]
pub struct SpecialistReset {
    provider: Provider,
    #[serde(flatten)]
    current: SpecialistCurrent,
}

#[tauri::command]
pub async fn specialist_chat_reset(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    generation: u32,
) -> Result<SpecialistReset, String> {
    specialist_route(&window)?;
    let key = profile.clone();
    let preferences = store(move |s| s.agent_profile_state(&key)).await?;
    check_specialist_state(&preferences)?;
    let state = specialist_runtime(&app, &profile).await?;
    let mut chat = state.navigation(generation)?;
    let snapshot = specialist_snapshot(&profile).await?;
    *chat = Chat::specialist(
        vults_agents::driver::Spec::in_dir(paths::chat_dir()),
        None,
        specialist_brief(&snapshot),
    )?;
    let provider = if matches!(
        preferences.defaults,
        vults_store::profiles::ExecutionDefaults::Api { .. }
    ) {
        Provider::ClaudeApi
    } else {
        Provider::Claude
    };
    state.waiting.close_all();
    state.set_profile(Some(snapshot));
    state.set_current(None);
    *state.draft.lock().map_err(|e| e.to_string())? = Draft::default();
    state.live(|l| *l = Live::default());
    specialist_sync(
        &app,
        &profile,
        Sync::Reset {
            from: window.label().into(),
            provider,
            generation: state.generation(),
            draft: None,
        },
    );
    Ok(SpecialistReset {
        provider,
        current: specialist_current_view(&state, None)?,
    })
}

#[tauri::command]
pub fn specialist_chat_stop(app: AppHandle, window: tauri::Webview, profile: String) -> Result<(), String> {
    specialist_route(&window)?;
    if let Some(state) = app.state::<SpecialistChatState>().existing(&profile)? {
        end_turn(&state);
    }
    Ok(())
}

#[tauri::command]
pub fn specialist_chat_decide(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    id: String,
    answer: ChatAnswer,
) -> Result<(), String> {
    specialist_route(&window)?;
    let Some(state) = app.state::<SpecialistChatState>().existing(&profile)? else {
        return Ok(());
    };
    decide_for(&app, &window, &state, &id, answer, &profile, None);
    Ok(())
}

/// Goes on with a saved conversation: the chat becomes that one, as it was.
#[tauri::command]
pub async fn chat_open(
    app: AppHandle,
    window: tauri::Webview,
    id: i64,
    generation: u32,
) -> Result<Opened, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    let id = ConversationId(id);
    let host = app.state::<ChatHost>();
    // Still replying behind the front: it comes back as it is, its reply going on (R7).
    host.front().check_generation(generation)?;
    if let Some(back) = host.bring(id) {
        crate::runtime::recheck(&app);
        return current_view(back)
            .await?
            .ok_or_else(|| "That conversation is gone.".to_string());
    }
    let state = host.ready(generation)?;
    let mut chat = state.navigation(state.generation())?;
    let (c, lines) = store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
    let c = c.ok_or("That conversation is gone.")?;
    if c.profile.is_some() {
        return Err("Specialist conversations are not available in Zeca's chat.".into());
    }
    let provider = engine_provider(&c.engine).ok_or("That conversation's engine is unknown.")?;
    let dir = if c.folder.is_empty() {
        paths::chat_dir()
    } else {
        PathBuf::from(&c.folder)
    };
    // Never brought back: a folder the user removed stays removed.
    if !c.folder.is_empty() && !dir.is_dir() {
        return Err(format!("That conversation's folder is gone: {}", c.folder));
    }
    let api = c
        .engine
        .strip_prefix("api:")
        .map(|p| {
            self::provider(p).map(|p| (p, c.model.clone().unwrap_or_else(|| p.default_model.to_string())))
        })
        .transpose()?;
    let spec = conversation_spec(
        &app,
        &c,
        provider,
        dir,
        c.model.clone().filter(|_| api.is_none()),
        c.effort.as_deref(),
    );
    // A session id reaches Claude Code as `--resume`'s value: never anything that reads as a flag.
    let restored = restore_conversation(&c, spec, api)?;
    state.waiting.close_all();
    if !chat.is_specialist()
        && let Some(left) = state.current().filter(|l| *l != c.id)
    {
        crate::memory::conversation_ended(&app, left, chat.outside().is_some());
    }
    crate::voice::cancel(&app);
    *chat = restored.0;
    state.set_profile(restored.1);
    // It read from outside before: its cards still say so.
    chat.set_outside(c.outside.clone());
    state.set_current(Some(c.id));
    *state.draft.lock().map_err(|e| e.to_string())? = Draft::default();
    // Its engine no longer runs here: another goes on with it, handed over as a switch is
    // (section 4, step 5).
    let mut handed_from = None;
    let (c, lines) = match reopen_engine(&app, provider, &c.folder).await {
        Some(to) => {
            let id = c.id;
            hand_over(&app, &mut chat, id, to).await?;
            handed_from = Some(engine_label(&c.engine));
            let (c, lines) = store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
            (c.ok_or("That conversation is gone.")?, lines)
        }
        None => (c, lines),
    };
    // *Continue in a new conversation*: until its first reply, its first turn carries what was
    // said in the one it continues.
    if !chat.started()
        && let Some(source) = continued_from(&lines)
    {
        let source = ConversationId(source.id);
        let (old, said) =
            store(move |s| Ok((s.conversation(source)?, s.conversation_messages(source)?))).await?;
        if let Some(old) = old.filter(|o| o.profile.is_none() && o.id != c.id) {
            let said: Vec<(String, String)> = said.into_iter().map(|l| (l.who, l.text)).collect();
            let budget = vults_chat::handoff_budget(chat.provider(), chat.spec().model.as_deref());
            chat.set_handoff(vults_chat::handoff(&engine_label(&old.engine), &said, budget));
        }
    }
    let started = chat.started();
    state.live(|l| {
        *l = Live {
            started,
            ..Live::default()
        }
    });
    let mut conversation = opened(c, lines, started).ok_or("That conversation's engine is unknown.")?;
    conversation.generation = state.generation();
    conversation.handed_from = handed_from;
    let from = window.label().to_string();
    sync(
        &app,
        Sync::Opened {
            from,
            conversation: Box::new(conversation.clone()),
            draft: None,
        },
    );
    Ok(conversation)
}

/// A saved conversation as the chat shows it.
fn opened(
    c: conversations::Conversation,
    lines: Vec<conversations::Message>,
    started: bool,
) -> Option<Opened> {
    if c.profile.is_some() {
        return None;
    }
    opened_record(c, lines, started)
}

fn opened_specialist(
    c: conversations::Conversation,
    lines: Vec<conversations::Message>,
    started: bool,
) -> Option<Opened> {
    let profile = c.profile.as_ref()?;
    let species = profile.species.clone();
    let look = profile.look.clone();
    let mut opened = opened_record(c, lines, started)?;
    opened.profile_species = Some(species);
    opened.profile_look = Some(look);
    Some(opened)
}

fn opened_record(
    c: conversations::Conversation,
    lines: Vec<conversations::Message>,
    started: bool,
) -> Option<Opened> {
    Some(Opened {
        generation: 0,
        busy: false,
        tools: false,
        partial: String::new(),
        activity: Default::default(),
        waiting: Vec::new(),
        provider: engine_provider(&c.engine)?,
        label: engine_label(&c.engine),
        folder: (!c.folder.is_empty()).then_some(c.folder),
        started,
        model: c.model,
        effort: c.effort,
        lines: lines
            .into_iter()
            .map(|l| LineView {
                who: l.who,
                text: l.text,
                files: l.files,
                ms: Some(l.ms),
            })
            .collect(),
        profile_title: None,
        profile_revision: None,
        profile_species: None,
        profile_look: None,
        handed_from: None,
        same_session: false,
    })
}

/// A CLI's session or thread id: letters, digits, `-` and `_`, never first a `-`.
pub(crate) fn valid_session(id: &str) -> bool {
    (1..=100).contains(&id.len())
        && !id.starts_with('-')
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

#[tauri::command]
pub async fn chat_rename(window: tauri::Webview, id: i64, title: String) -> Result<(), String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    store(move |s| {
        history_owner(s, ConversationId(id), None)?;
        s.conversation_rename(ConversationId(id), &title)
    })
    .await
}

/// The lines of a conversation up to its `keep`-th message (yours or Zeca's), with the notes
/// between them; none when it has fewer.
fn fork_lines(lines: &[conversations::Message], keep: usize) -> Option<Vec<conversations::Message>> {
    let mut said = 0;
    for (i, l) in lines.iter().enumerate() {
        if matches!(l.who.as_str(), "you" | "zeca") {
            said += 1;
            if said == keep {
                return Some(lines[..=i].to_vec());
            }
        }
    }
    None
}

/// *Fork from this reply* (T4): a new conversation with the same engine, folder, model and
/// memory, holding what was said up to that reply; its first turn starts from it ([`handoff`]).
/// The original stays as it was.
#[tauri::command]
pub async fn chat_fork(
    app: AppHandle,
    window: tauri::Webview,
    keep: usize,
    generation: u32,
) -> Result<Opened, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    let state = front(&app);
    if state.navigation(generation)?.is_specialist() {
        return Err("A specialist's conversation cannot be forked.".into());
    }
    let source = state.current().ok_or("Start the conversation first.")?;
    let (c, lines) = store(move |s| Ok((s.conversation(source)?, s.conversation_messages(source)?))).await?;
    let c = c.ok_or("That conversation is gone.")?;
    if c.profile.is_some() {
        return Err("A specialist's conversation cannot be forked.".into());
    }
    let provider = engine_provider(&c.engine).ok_or("That conversation's engine is unknown.")?;
    engine_allowed(&app, provider)?;
    let kept = fork_lines(&lines, keep).ok_or("That reply is not in the conversation.")?;
    let said: Vec<(String, String)> = kept.iter().map(|l| (l.who.clone(), l.text.clone())).collect();
    let handoff = vults_chat::handoff(
        &engine_label(&c.engine),
        &said,
        vults_chat::handoff_budget(provider, c.model.as_deref()),
    );
    let fork = store(move |s| {
        let fork = successor(s, &c, crate::traces::now_ms())?;
        for l in &kept {
            s.conversation_say(fork, &l.who, &l.text, &l.files, l.ms)?;
        }
        Ok(fork)
    })
    .await?;
    let opened = chat_open(app.clone(), window, fork.0, generation).await?;
    // The fork has no session of its own yet: its first turn carries what was said.
    state
        .chat
        .try_lock()
        .map_err(|_| "Chat is busy.")?
        .set_handoff(handoff);
    Ok(opened)
}

/// A new conversation going on from `c` (*Fork from this reply*, *Continue in a new conversation*):
/// its engine, folder, model, settings and memory, titled with a mark. Its outside-content taint
/// (Z8) goes along: what it carries over may hold that content, so memory and the journal keep
/// leaving it out.
fn successor(
    s: &mut vults_store::Store,
    c: &conversations::Conversation,
    now: i64,
) -> Result<ConversationId, vults_store::Error> {
    let new = conversations::New {
        engine: c.engine.clone(),
        folder: c.folder.clone(),
        // A mark, not a word: the title reads the same in every language.
        title: format!("\u{21b3} {}", c.title),
        model: c.model.clone(),
        effort: c.effort.clone(),
        settings: c.settings.clone(),
        frozen: c.frozen.clone(),
        profile: None,
    };
    let next = s.conversation_new(&new, now)?;
    if let Some(outside) = c.outside.as_deref() {
        s.conversation_save(next, None, None, Some(outside), now)?;
    }
    Ok(next)
}

/// The line that starts a conversation made by *Continue in a new conversation*: the one it
/// continues, by id, and its title then.
#[derive(serde::Serialize, serde::Deserialize, Debug, PartialEq, Eq)]
struct Continued {
    id: i64,
    title: String,
}

fn continued_from(lines: &[conversations::Message]) -> Option<Continued> {
    lines
        .first()
        .filter(|l| l.who == "continued")
        .and_then(|l| serde_json::from_str(&l.text).ok())
}

/// *Continue in a new conversation* (section 4, step 5): a new one in the same folder, with the
/// same engine, model and memory, whose first turn carries what was said in this one
/// ([`vults_chat::handoff`], its budget from the model); its first line links back. Nothing is
/// sent until the user sends. The original stays as it was.
#[tauri::command]
pub async fn chat_continue(
    app: AppHandle,
    window: tauri::Webview,
    generation: u32,
) -> Result<Opened, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    let state = front(&app);
    if state.navigation(generation)?.is_specialist() {
        return Err("A specialist's conversation cannot be continued in a new one.".into());
    }
    let source = state.current().ok_or("Start the conversation first.")?;
    let c = store(move |s| s.conversation(source))
        .await?
        .ok_or("That conversation is gone.")?;
    if c.profile.is_some() {
        return Err("A specialist's conversation cannot be continued in a new one.".into());
    }
    let provider = engine_provider(&c.engine).ok_or("That conversation's engine is unknown.")?;
    engine_allowed(&app, provider)?;
    let link = serde_json::to_string(&Continued {
        id: c.id.0,
        title: c.title.clone(),
    })
    .map_err(|e| e.to_string())?;
    let next = store(move |s| {
        let now = crate::traces::now_ms();
        let next = successor(s, &c, now)?;
        s.conversation_say(next, "continued", &link, &[], now)?;
        Ok(next)
    })
    .await?;
    chat_open(app, window, next.0, generation).await
}

/// One conversation found by its words (T5).
#[derive(serde::Serialize)]
pub struct SearchHit {
    id: i64,
    excerpt: String,
}

/// *Search every conversation* (T5): what was said in Zeca's saved conversations, read locally.
#[tauri::command]
pub async fn chat_search(window: tauri::Webview, query: String) -> Result<Vec<SearchHit>, String> {
    if window.label() != crate::NEST {
        return Err("Conversations are searched from the Nest.".into());
    }
    let hits = store(move |s| s.conversation_search(&query, 50)).await?;
    Ok(hits
        .into_iter()
        .map(|h| SearchHit {
            id: h.id.0,
            excerpt: h.excerpt,
        })
        .collect())
}

/// Pins or unpins a saved conversation, archives it or brings it back (T2).
#[tauri::command]
pub async fn chat_mark(
    window: tauri::Webview,
    id: i64,
    pinned: Option<bool>,
    archived: Option<bool>,
) -> Result<(), String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    store(move |s| {
        history_owner(s, ConversationId(id), None)?;
        s.conversation_mark(ConversationId(id), pinned, archived)
    })
    .await
}

/// The agent a chat engine's plan windows are kept under, for a limit's reset (T7).
fn agent_kind(provider: Provider) -> Option<vults_core::AgentKind> {
    match provider {
        Provider::Claude => Some(vults_core::AgentKind::Claude),
        Provider::Codex => Some(vults_core::AgentKind::Codex),
        Provider::ClaudeApi | Provider::Acp(_) => None,
    }
}

/// T7: sends `text` into Zeca's conversation `id`, in its own session, when its limit reset. The
/// conversation shown goes on in place; one the user left is opened behind the front, as a
/// conversation replying there is, and leaves it when the turn ends. Never one replying already,
/// nor one whose engine no longer runs here (that would hand it to another).
pub(crate) async fn resume_turn(app: &AppHandle, id: ConversationId, text: &str) -> Result<(), String> {
    let host = app.state::<ChatHost>();
    let record = store(move |s| s.conversation(id))
        .await?
        .ok_or("That conversation is gone.")?;
    if record.profile.is_some() {
        return Err("Specialist conversations are not resumed.".into());
    }
    let folder = Some(record.folder.clone()).filter(|f| !f.is_empty());
    let state = match host.all().into_iter().find(|s| s.current() == Some(id)) {
        Some(s) if replying(&s) => return Err("That conversation is replying already.".into()),
        Some(s) => s,
        None => {
            let state = behind_state(app, &record).await?;
            host.behind
                .lock()
                .map_err(|_| "Chat is busy.")?
                .push(state.clone());
            state
        }
    };
    let generation = state.generation();
    let sent = send(
        app.clone(),
        state.clone(),
        Origin::Resume(generation),
        text.to_string(),
        Vec::new(),
        folder,
        None,
    )
    .await;
    // Refused before its turn ran: a state opened for it goes.
    if sent.is_err() && !host.is_front(&state) && !replying(&state) {
        host.settle(&state);
    }
    sent
}

/// A saved conversation of Zeca's, ready to go on, apart from the windows' (as `chat_open` makes
/// one, without handing it to another engine).
async fn behind_state(app: &AppHandle, c: &conversations::Conversation) -> Result<ChatState, String> {
    let provider = engine_provider(&c.engine).ok_or("That conversation's engine is unknown.")?;
    if reopen_engine(app, provider, &c.folder).await.is_some() {
        return Err("That conversation's engine is not available here.".into());
    }
    let dir = if c.folder.is_empty() {
        paths::chat_dir()
    } else {
        PathBuf::from(&c.folder)
    };
    if !c.folder.is_empty() && !dir.is_dir() {
        return Err(format!("That conversation's folder is gone: {}", c.folder));
    }
    let api = c
        .engine
        .strip_prefix("api:")
        .map(|p| {
            self::provider(p).map(|p| (p, c.model.clone().unwrap_or_else(|| p.default_model.to_string())))
        })
        .transpose()?;
    let spec = conversation_spec(
        app,
        c,
        provider,
        dir,
        c.model.clone().filter(|_| api.is_none()),
        c.effort.as_deref(),
    );
    let (mut chat, _) = restore_conversation(c, spec, api)?;
    chat.set_outside(c.outside.clone());
    let started = chat.started();
    let state = ChatState::new();
    *state.chat.try_lock().map_err(|_| "Chat is busy.")? = chat;
    state.set_current(Some(c.id));
    state.live(|l| {
        *l = Live {
            started,
            ..Live::default()
        }
    });
    Ok(state)
}

/// Zeca's conversations with a live state and no turn running, with when each was last used.
pub(crate) async fn idle_conversations(app: &AppHandle) -> Vec<(ConversationId, i64)> {
    let ids: Vec<ConversationId> = app
        .state::<ChatHost>()
        .all()
        .iter()
        .filter(|s| !replying(s))
        .filter_map(ChatState::current)
        .collect();
    let mut out = Vec::new();
    for id in ids {
        if let Ok(Some(c)) = store(move |s| s.conversation(id)).await {
            out.push((id, c.updated_ms));
        }
    }
    out
}

/// Settles conversation `id`: its engine's process is released, its session kept. Never while a
/// turn runs or the chat is in use; whether it was settled.
pub(crate) async fn settle_idle(app: &AppHandle, id: ConversationId) -> bool {
    let Some(state) = app
        .state::<ChatHost>()
        .all()
        .into_iter()
        .find(|s| s.current() == Some(id) && !replying(s))
    else {
        return false;
    };
    let Ok(mut chat) = state.chat.try_lock() else {
        return false;
    };
    chat.settle()
}

/// A Chat project's marks in the conversation list (section 4, steps 1 and 3).
#[derive(serde::Serialize)]
pub struct ProjectMark {
    root: String,
    pinned: bool,
    archived: bool,
    /// The name the user gave it in the Project tab; none shows its folder's name.
    #[serde(skip_serializing_if = "Option::is_none")]
    title: Option<String>,
}

/// The projects the user pinned, archived or named, for *By project* in the conversation list.
#[tauri::command]
pub async fn chat_projects(window: tauri::Webview) -> Result<Vec<ProjectMark>, String> {
    if window.label() != crate::NEST {
        return Err("Projects are listed in the Nest.".into());
    }
    store(|s| s.projects()).await.map(|list| {
        list.into_iter()
            .map(|p| ProjectMark {
                root: p.root,
                pinned: p.pinned,
                archived: p.archived,
                title: p.title,
            })
            .collect()
    })
}

/// Pins or unpins a project, archives it or brings it back. `root` is the key the list groups
/// by: the repository's main checkout, or the folder itself. Its conversations are not touched.
#[tauri::command]
pub async fn chat_project_mark(
    window: tauri::Webview,
    root: String,
    pinned: Option<bool>,
    archived: Option<bool>,
) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("Projects are marked in the Nest.".into());
    }
    let root = root.trim_end_matches(['/', '\\']).to_string();
    if root.is_empty() || root.len() > 4096 || !std::path::Path::new(&root).is_absolute() {
        return Err("That is not a project's folder.".into());
    }
    let now_ms = i64::try_from(
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_millis()),
    )
    .unwrap_or(i64::MAX);
    store(move |s| s.project_mark(&root, pinned, archived, now_ms)).await
}

/// Deletes a saved conversation; clears the runtime only after the database succeeds.
#[tauri::command]
pub async fn chat_delete(
    window: tauri::Webview,
    host: tauri::State<'_, ChatHost>,
    id: i64,
) -> Result<bool, String> {
    let state = host.front();
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    let id = ConversationId(id);
    let mut chat = state.chat.try_lock().map_err(|_| "Chat is busy.")?;
    let was_current = state.current() == Some(id);
    let folder = store(move |s| {
        history_owner(s, id, None)?;
        let folder = s.conversation(id)?.map(|c| c.folder);
        s.conversation_delete(id)?;
        Ok(folder)
    })
    .await?;
    crate::mcp::forget_config(id.0);
    // What the conversation kept in a WSL distro (its attachments' copies, its MCP config) goes
    // with it, when the distro can be asked now.
    if let Some(folder) = folder.filter(|f| !f.is_empty()) {
        crate::machines::chat::forget(window.app_handle(), &folder, id.0).await;
    }
    if was_current {
        state.waiting.close_all();
        crate::voice::cancel(window.app_handle());
        let provider = chat.provider();
        *chat = Chat::new(provider, paths::chat_dir());
        state.set_current(None);
        state.set_profile(None);
        state.live(|l| *l = Live::default());
        sync(
            window.app_handle(),
            Sync::Reset {
                from: window.label().into(),
                provider,
                generation: state.generation(),
                draft: None,
            },
        );
    }
    Ok(was_current)
}

/// The API chat as the island sees it: usable now (a key saved, or a local server), and by whom.
#[derive(serde::Serialize, Clone)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ApiStatus {
    pub(crate) ready: bool,
    pub(crate) label: &'static str,
}

/// One provider in Settings → Chat. Whether a key is saved, never the key itself.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiProviderView {
    #[serde(flatten)]
    provider: &'static ApiProvider,
    has_key: bool,
    model: String,
}

#[derive(serde::Serialize)]
pub struct ApiProviders {
    selected: &'static str,
    providers: Vec<ApiProviderView>,
}

fn provider(id: &str) -> Result<&'static ApiProvider, String> {
    providers::find(id).ok_or_else(|| format!("Unknown provider {id}."))
}

/// The selected provider and its model, from the settings.
pub(crate) fn api_choice(app: &AppHandle) -> (&'static ApiProvider, String) {
    let state = app.state::<SettingsState>();
    let s = state.0.lock().map(|s| s.clone()).unwrap_or_default();
    let p = providers::find(&s.api_provider).unwrap_or(&providers::PROVIDERS[0]);
    let model = s
        .api_models
        .get(p.id)
        .cloned()
        .unwrap_or_else(|| p.default_model.to_string());
    (p, model)
}

async fn has_key(p: &'static ApiProvider) -> bool {
    p.local
        || tauri::async_runtime::spawn_blocking(move || secrets::has(p.secret()))
            .await
            .unwrap_or(false)
}

#[tauri::command]
pub async fn api_key_status(app: AppHandle) -> ApiStatus {
    let (p, _) = api_choice(&app);
    ApiStatus {
        ready: has_key(p).await,
        label: p.label,
    }
}

/// How each CLI engine of the chat stands, for its menu: `missing` off the PATH the chat starts
/// it with, `signed-in` with its login file there (only looked for, never read), else
/// `installed`.
#[derive(serde::Serialize, Debug, Default, PartialEq, Eq)]
pub struct Engines {
    claude: &'static str,
    codex: &'static str,
    /// The ACP agents installed here (OpenCode, Qwen Code…), by key and title.
    acp: Vec<AcpEngine>,
    /// The WSL distro these are the engines of; none for this computer's.
    #[serde(skip_serializing_if = "Option::is_none")]
    distro: Option<String>,
}

#[derive(serde::Serialize, Debug, PartialEq, Eq)]
pub struct AcpEngine {
    id: String,
    title: &'static str,
}

/// An engine still in Labs is offered and run only once the user turned it on there.
fn engine_allowed(app: &AppHandle, provider: Provider) -> Result<(), String> {
    match provider {
        Provider::Acp(key) => match vults_core::labs::Lab::of_acp(key) {
            Some(lab) if !crate::settings::lab(app, lab) => Err(format!(
                "{} is in Labs: turn it on in Settings → Labs to use it in the chat.",
                vults_chat::acp_title(key).unwrap_or(key)
            )),
            _ => Ok(()),
        },
        _ => Ok(()),
    }
}

#[tauri::command]
pub async fn chat_engines(app: AppHandle, folder: Option<String>) -> Result<Engines, String> {
    // A conversation in a WSL distro's folder runs the distro's CLIs: the menu offers those.
    let mut engines = match folder_machine(&app, folder.as_deref()).await? {
        Some((machine, dir)) => distro_engines(&app, &machine, Some(&dir)).await?,
        None => local_engines().await,
    };
    // One still in Labs only once it is turned on there.
    engines.acp.retain(|e| {
        e.id.strip_prefix("acp:")
            .and_then(vults_core::labs::Lab::of_acp)
            .is_none_or(|lab| crate::settings::lab(&app, lab))
    });
    Ok(engines)
}

/// The engines of a WSL distro: each CLI its login shell's `PATH` has. With `dir` (a folder
/// there), Claude Code and Codex are also asked whether they are signed in, by their own
/// `auth status`: no file of theirs is looked for or read from here. A CLI that does not say
/// is taken as signed in: its first turn says otherwise in its own words.
async fn distro_engines(
    app: &AppHandle,
    machine: &vults_core::MachineId,
    dir: Option<&str>,
) -> Result<Engines, String> {
    let found = crate::machines::chat::engines(app, machine).await?;
    let has = |program: &str| found.iter().any(|name| name == program);
    let launcher = crate::machines::chat::DistroLauncher::new(app, machine.clone());
    let state = async |provider: Provider, program: &str| -> &'static str {
        if !has(program) {
            return "missing";
        }
        let Some(dir) = dir else {
            return "installed";
        };
        match vults_chat::signed_in_on(&launcher, provider, Path::new(dir)).await {
            Some(false) => "installed",
            Some(true) | None => "signed-in",
        }
    };
    let (claude, codex) = tokio::join!(state(Provider::Claude, "claude"), state(Provider::Codex, "codex"));
    Ok(Engines {
        claude,
        codex,
        distro: machine.distro().map(str::to_owned),
        acp: vults_chat::acp::agents()
            .iter()
            .filter(|agent| has(agent.program))
            .map(|agent| AcpEngine {
                id: format!("acp:{}", agent.name),
                title: agent.title,
            })
            .collect(),
    })
}

/// This computer's engines, with each CLI's own word on its login.
async fn local_engines() -> Engines {
    let mut engines = files_engines().await;
    // The CLI's own word on its login beats the file check (a keychain login or a key counts).
    let (claude, codex) = tokio::join!(
        vults_chat::signed_in(Provider::Claude),
        vults_chat::signed_in(Provider::Codex)
    );
    for (state, signed) in [(&mut engines.claude, claude), (&mut engines.codex, codex)] {
        if *state != "missing"
            && let Some(signed) = signed
        {
            *state = if signed { "signed-in" } else { "installed" };
        }
    }
    engines
}

async fn files_engines() -> Engines {
    // The folders may wait on the login shell (up to 2 s at start-up): never on the main thread.
    tokio::task::spawn_blocking(|| {
        let dirs = crate::paths::agent_dirs();
        // On Windows the CLI is `claude.exe` or an npm `claude.cmd`, never a bare `claude`.
        let on_path = vults_chat::summary::on_path;
        Engines {
            claude: engine(
                on_path("claude"),
                &dirs
                    .agent("CLAUDE_CONFIG_DIR", ".claude")
                    .join(".credentials.json"),
            ),
            codex: engine(
                on_path("codex"),
                &vults_agents::codex_home(&dirs).join("auth.json"),
            ),
            acp: vults_chat::acp_installed()
                .into_iter()
                .map(|(key, title)| AcpEngine {
                    id: format!("acp:{key}"),
                    title,
                })
                .collect(),
            distro: None,
        }
    })
    .await
    .unwrap_or(Engines {
        claude: "missing",
        codex: "missing",
        acp: Vec::new(),
        distro: None,
    })
}

/// Files and folders of the conversation's folder that match what follows `@` in the draft: relative
/// paths only, never in the chat's own empty folder or a folder that is not there. A folder in a
/// WSL distro is searched in the distro.
#[tauri::command]
pub async fn chat_paths(
    app: AppHandle,
    folder: Option<String>,
    query: String,
    machine: Option<vults_core::MachineId>,
) -> Vec<vults_workspace::paths::Hit> {
    use crate::machines::workspace;
    let Ok(Some(place)) = workspace::chat_place(&app, machine.as_ref(), folder).await else {
        return Vec::new();
    };
    workspace::search(&app, &place, &query).await.unwrap_or_default()
}

/// What is uncommitted in the conversation's folder, from git itself (section 4, step 6): every
/// file against HEAD, new ones included. Read only, from raw git objects
/// (`vults_workspace::workspace_diff`), where the folder is; none outside a repository. An error
/// only for a WSL distro that could not be asked, as its sentence.
#[tauri::command]
pub async fn chat_folder_diff(
    app: AppHandle,
    folder: Option<String>,
    machine: Option<vults_core::MachineId>,
) -> Result<Option<FolderDiff>, String> {
    use crate::machines::workspace;
    let Some(place) = workspace::chat_place(&app, machine.as_ref(), folder).await? else {
        return Ok(None);
    };
    Ok(workspace::shown(&app, &place).await?.map(|shown| FolderDiff {
        diff: shown.diff,
        mark: shown.mark,
    }))
}

/// The conversation folder's branch against its base (section 4, step 6), for Changes' Branch.
#[derive(serde::Serialize)]
pub struct BranchWork {
    base: String,
    ahead: u32,
    diff: vults_core::Diff,
}

#[tauri::command]
pub async fn chat_branch_diff(
    app: AppHandle,
    folder: Option<String>,
    machine: Option<vults_core::MachineId>,
) -> Result<Option<BranchWork>, String> {
    use crate::machines::workspace;
    let Some(place) = workspace::chat_place(&app, machine.as_ref(), folder).await? else {
        return Ok(None);
    };
    Ok(workspace::branch(&app, &place).await?.map(|b| BranchWork {
        base: b.base,
        ahead: b.ahead,
        diff: b.diff,
    }))
}

/// The folder's uncommitted work and the mark a commit of it must carry.
#[derive(serde::Serialize)]
pub struct FolderDiff {
    diff: vults_core::Diff,
    mark: String,
}

/// A conversation's project folder for a git write: where it is, or why there is none.
async fn project_place(
    app: &AppHandle,
    machine: Option<&vults_core::MachineId>,
    folder: String,
) -> Result<crate::machines::workspace::Place, String> {
    crate::machines::workspace::chat_place(app, machine, Some(folder))
        .await?
        .ok_or_else(|| "The conversation has no project folder.".to_string())
}

/// Commits everything uncommitted in the conversation's folder, with the user's message, on their
/// click under the diff they saw: `mark` must still match it, or nothing is committed (section 4).
/// In a WSL distro's folder the commit is made in the distro, by its own git and identity.
#[tauri::command]
pub async fn chat_commit(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    message: String,
    mark: String,
    machine: Option<vults_core::MachineId>,
) -> Result<String, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Not allowed here.".into());
    }
    let place = project_place(&app, machine.as_ref(), folder).await?;
    let message = message.trim().to_owned();
    if message.is_empty() {
        return Err("Write a commit message first.".into());
    }
    let result = crate::machines::workspace::commit(&app, &place, &message, &mark).await;
    // Every git write from the Nest is audited with how it went (section 4, step 9), and where.
    let outcome = match &result {
        Ok(id) => format!("commit {id} · ok"),
        Err(failed) => failed.outcome(),
    };
    crate::audit::keep(
        Audit::new(
            Actor::Human,
            Act::ExternalWrite,
            "you",
            &place.shown(),
            "git_commit",
            &outcome,
        )
        .on(&place.machine()),
    );
    if let Ok(id) = &result {
        tracing::info!(folder = %place.shown(), machine = %place.machine(), commit = %id, "committed from Changes");
    }
    result.map_err(|failed| failed.why)
}

/// The forge bar's *Push* (section 4, step 9): the conversation folder's branch to `origin`, on
/// the user's click after a confirmation, through the GitHub connector's gate and trace. From a
/// WSL distro's folder the push leaves the distro, with its own git and credentials.
#[tauri::command]
pub async fn chat_push(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    branch: String,
    machine: Option<vults_core::MachineId>,
) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("A branch is pushed from the Nest.".into());
    }
    let place = project_place(&app, machine.as_ref(), folder).await?;
    let request = crate::gate::connector_request(&app, "github")
        .ok_or("The GitHub connector is off or its daily request limit is spent.")?;
    let pushed = crate::machines::workspace::push(&app, &place, &branch).await;
    let outcome = match &pushed {
        Ok(()) => format!("{branch} -> origin · ok"),
        Err(failed) => format!("{branch} -> origin · {}", failed.outcome()),
    };
    crate::audit::keep(
        Audit::new(
            Actor::Human,
            Act::ExternalWrite,
            "you",
            &place.shown(),
            "git_push",
            &outcome,
        )
        .on(&place.machine()),
    );
    if pushed.is_ok() {
        tracing::info!(folder = %place.shown(), machine = %place.machine(), branch = %branch, "pushed from the forge bar");
    }
    request.finish(pushed.is_ok());
    pushed.map_err(|failed| failed.why)
}

/// Opens a terminal running the engine's own sign-in (`claude auth login`, `codex login`): the
/// login happens there, between the user and the CLI; Vults never sees it.
#[tauri::command]
pub async fn chat_sign_in(app: AppHandle, provider: Provider, folder: Option<String>) -> Result<(), String> {
    let command: &[&str] = match provider {
        Provider::Claude => &["claude", "auth", "login"],
        Provider::Codex => &["codex", "login"],
        // Each agent's own sign-in, in a terminal: Google for Antigravity, a provider for OpenCode.
        Provider::Acp("antigravity") => &["agy", "acp", "--login"],
        Provider::Acp("opencode") => &["opencode", "auth", "login"],
        _ => return Err("This engine signs in elsewhere.".into()),
    };
    // The engine of a conversation in a WSL distro's folder is the distro's: its sign-in runs
    // in a terminal of that distro, as the user's own shell there would run it.
    if let Some((machine, _)) = folder_machine(&app, folder.as_deref()).await? {
        return crate::machines::chat::run_in_terminal(&app, &machine, None, &command.join(" ")).await;
    }
    vults_platform::terminal::run(command)
}

fn engine(installed: bool, login: &Path) -> &'static str {
    match (installed, login.is_file()) {
        (false, _) => "missing",
        (true, true) => "signed-in",
        (true, false) => "installed",
    }
}

/// Tells the windows what the API chat can do now.
async fn announce(app: &AppHandle) {
    let status = api_key_status(app.clone()).await;
    let _ = app.emit("settings", serde_json::json!({ "api": status }));
}

#[tauri::command]
pub async fn api_providers(app: AppHandle) -> ApiProviders {
    let (selected, _) = api_choice(&app);
    let models = app
        .state::<SettingsState>()
        .0
        .lock()
        .map(|s| s.api_models.clone())
        .unwrap_or_default();
    let mut list = Vec::new();
    for p in providers::PROVIDERS {
        list.push(ApiProviderView {
            provider: p,
            has_key: !p.local && has_key(p).await,
            model: models
                .get(p.id)
                .cloned()
                .unwrap_or_else(|| p.default_model.to_string()),
        });
    }
    ApiProviders {
        selected: selected.id,
        providers: list,
    }
}

#[tauri::command]
pub async fn api_provider_set(app: AppHandle, provider: String) -> Result<(), String> {
    let p = self::provider(&provider)?;
    settings::edit(&app, |s| s.api_provider = p.id.to_string())?;
    #[cfg(any(target_os = "linux", windows))]
    crate::dictation::cleanup::invalidate(&app);
    crate::meetings::summary::invalidate(&app);
    announce(&app).await;
    Ok(())
}

#[tauri::command]
pub async fn api_model_set(app: AppHandle, provider: String, model: String) -> Result<(), String> {
    let p = self::provider(&provider)?;
    let model = model.trim().to_string();
    if model.is_empty() || model.len() > 200 {
        return Err("Choose a model from the list.".into());
    }
    settings::edit(&app, |s| {
        s.api_models.insert(p.id.to_string(), model);
    })?;
    #[cfg(any(target_os = "linux", windows))]
    crate::dictation::cleanup::invalidate(&app);
    crate::meetings::summary::invalidate(&app);
    announce(&app).await;
    Ok(())
}

/// The provider's chat models, asked live with the saved key.
#[tauri::command]
pub async fn api_models(provider: String) -> Result<Vec<String>, String> {
    let p = self::provider(&provider)?;
    let key = if p.local {
        None
    } else {
        tauri::async_runtime::spawn_blocking(move || secrets::get(p.secret()))
            .await
            .map_err(|_| "Can't read the key.".to_string())??
    };
    if !p.local && key.is_none() {
        return Err(format!("Save a {} key first.", p.label));
    }
    providers::models(p, key.as_deref()).await
}

/// Saves the key in the OS keyring, the only place it is ever written.
#[tauri::command]
pub async fn api_key_set(
    window: tauri::Webview,
    app: AppHandle,
    provider: String,
    key: String,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let p = self::provider(&provider)?;
    let key = key.trim().to_string();
    if p.local || !p.accepts_key(&key) {
        return Err(if p.key_hint.is_empty() {
            format!("That doesn't look like a {} API key.", p.label)
        } else {
            format!(
                "That doesn't look like a {} API key (they start with {}).",
                p.label, p.key_hint
            )
        });
    }
    let changed = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = secrets::set(p.secret(), &key);
        crate::realtime::key_changed(&changed, p.id);
        result
    })
    .await
    .map_err(|_| "Can't save the key.".to_string())??;
    #[cfg(any(target_os = "linux", windows))]
    crate::dictation::cleanup::invalidate(&app);
    crate::meetings::summary::invalidate(&app);
    tracing::info!(provider = p.id, "api key saved");
    announce(&app).await;
    Ok(())
}

#[tauri::command]
pub async fn api_key_clear(window: tauri::Webview, app: AppHandle, provider: String) -> Result<(), String> {
    crate::settings_page(&window)?;
    let p = self::provider(&provider)?;
    let changed = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = secrets::delete(p.secret());
        crate::realtime::key_changed(&changed, p.id);
        result
    })
    .await
    .map_err(|_| "Can't remove the key.".to_string())??;
    #[cfg(any(target_os = "linux", windows))]
    crate::dictation::cleanup::invalidate(&app);
    crate::meetings::summary::invalidate(&app);
    tracing::info!(provider = p.id, "api key removed");
    announce(&app).await;
    Ok(())
}

/// What became of the files dropped on the island: the inbox copies, and the ones refused with why.
#[derive(serde::Serialize)]
struct Dropped {
    copied: Vec<String>,
    refused: Vec<Refused>,
    /// Folders dropped: never copied, only named, for the agent to look in where it runs.
    folders: Vec<String>,
    /// The page whose chat takes them: the island's drop and paperclip, or the Nest's paperclip.
    /// Every page hears the event; only that one attaches them, so nothing waits twice.
    to: &'static str,
    /// The specialist whose chat the island showed when they were dropped; none for Zeca's. The
    /// island attaches them only while it still shows that one: a switch never hands them on.
    recipient: Option<String>,
}

/// The specialist Quick's chat shows, as the island last said (`specialist_shown`); none: Zeca.
static ISLAND_RECIPIENT: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);

pub(crate) fn set_island_recipient(profile: Option<String>) {
    if let Ok(mut r) = ISLAND_RECIPIENT.lock() {
        *r = profile;
    }
}

/// Who takes a drop on the island now: a specialist shown there (its files are its own explicit
/// attachments, as its paperclip's), Zeca on or off; or Zeca's chat, with him on.
fn island_takes_drops(zeca: bool) -> Option<Option<String>> {
    match ISLAND_RECIPIENT.lock().ok().and_then(|r| r.clone()) {
        Some(profile) => Some(Some(profile)),
        None => zeca.then_some(None),
    }
}

#[derive(serde::Serialize)]
struct Refused {
    name: String,
    /// "folder", "too-big" or "unreadable".
    reason: &'static str,
}

/// Copies dropped or picked files into the inbox and tells the page `to` (every page hears it)
/// about the copies and the refusals.
pub fn on_drop(app: &AppHandle, dropped: &[PathBuf], to: &'static str) {
    // Files go to Zeca's chat: with him off, nothing is copied.
    if !crate::settings::zeca(app) {
        return;
    }
    send_files(app, dropped, to, None);
}

/// Files dropped on the island go to the chat it shows, Zeca's or a specialist's; with neither
/// (Zeca off, no specialist shown) nothing is copied.
pub fn on_island_drop(app: &AppHandle, dropped: &[PathBuf]) {
    if let Some(recipient) = island_takes_drops(crate::settings::zeca(app)) {
        send_files(app, dropped, ISLAND, recipient);
    }
}

fn send_files(app: &AppHandle, dropped: &[PathBuf], to: &'static str, recipient: Option<String>) {
    // Up to MAX_FILE each, maybe from a slow disk: never on the main thread, where the island
    // would freeze until the last copy.
    let app = app.clone();
    let dropped = dropped.to_vec();
    tauri::async_runtime::spawn_blocking(move || {
        let out = for_recipient(copy_dropped(&dropped, to), recipient);
        let _ = app.emit("files", &out);
    });
}

/// A specialist takes files, never folders: its project is the one its folder control chose, so a
/// dropped folder is refused, named, rather than given to it by its path.
fn for_recipient(mut out: Dropped, recipient: Option<String>) -> Dropped {
    if recipient.is_some() {
        for folder in std::mem::take(&mut out.folders) {
            let name = Path::new(&folder)
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or(folder);
            out.refused.push(Refused {
                name,
                reason: "folder",
            });
        }
    }
    out.recipient = recipient;
    out
}

/// A file chooser is open (the paperclip's).
static PICKING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// A folder for the chat to work in: absolute (`~/` is the home), there, and spelled as the
/// system resolves it.
pub(crate) fn checked_folder(path: &str) -> Result<String, String> {
    let path = path.trim().trim_matches('"');
    let path = match path.strip_prefix("~/").or_else(|| path.strip_prefix("~\\")) {
        Some(rest) => paths::home().join(rest),
        None if path == "~" => paths::home(),
        None => PathBuf::from(path),
    };
    if !path.is_absolute() || !path.is_dir() {
        return Err("That folder doesn't exist.".into());
    }
    let real = std::fs::canonicalize(&path).map_err(|_| "That folder doesn't exist.")?;
    Ok(paths::simplified(real).to_string_lossy().into_owned())
}

/// A typed or pasted folder, checked before the chat takes it.
#[tauri::command]
pub async fn chat_check_folder(app: AppHandle, path: String) -> Result<String, String> {
    checked_folder_of(&app, &path).await
}

/// [`checked_folder`], for a folder that may be inside a WSL distro (`\\wsl.localhost\…`): that
/// one is checked by the distro itself, through its bridge, and never read from this computer.
/// It comes back as the distro's `wslpath` spells it for Windows, so one folder has one name;
/// a folder on a mounted Windows drive comes back as its Windows path, and is then this
/// computer's own (docs/dev/wsl.md, D5 and Q9). A distro that is not connected is a sentence.
pub(crate) async fn checked_folder_of(app: &AppHandle, path: &str) -> Result<String, String> {
    use crate::machines::workspace;
    let typed = path.trim().trim_matches('"');
    if !workspace::in_a_distro(app, None, typed) {
        return checked_folder(path);
    }
    let place = workspace::place(app, None, typed).await?;
    let workspace::Place::Distro(distro) = &place else {
        return checked_folder(path);
    };
    let stat = workspace::stat(app, &place).await?;
    if stat.kind != "dir" {
        return Err("That folder doesn't exist.".into());
    }
    let spelled = workspace::to_windows(app, &distro.machine, vec![stat.real])
        .await?
        .pop()
        .flatten()
        .ok_or("That folder doesn't exist.")?;
    if workspace::drive_path(&spelled) {
        return checked_folder(&spelled);
    }
    Ok(spelled.trim_end_matches('\\').to_string())
}

/// The system's folder chooser, for where the chat works; none when cancelled.
#[tauri::command]
pub async fn chat_pick_folder(
    app: AppHandle,
    window: tauri::Webview,
    title: String,
) -> Result<Option<String>, String> {
    use std::sync::atomic::Ordering;
    use tauri_plugin_dialog::DialogExt;
    if !crate::runtime::card_host(&window) {
        return Err("The folder chooser belongs to the chat.".into());
    }
    // One chooser at a time, shared with the file chooser.
    if PICKING.swap(true, Ordering::SeqCst) {
        return Ok(None);
    }
    let title: String = title.chars().filter(|c| !c.is_control()).take(80).collect();
    let dialog = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        dialog.dialog().file().set_title(title).blocking_pick_folder()
    })
    .await
    .ok()
    .flatten();
    PICKING.store(false, Ordering::SeqCst);
    let Some(picked) = picked.and_then(|p| p.into_path().ok()) else {
        return Ok(None);
    };
    let picked = picked.to_string_lossy().into_owned();
    // A folder picked inside a WSL distro that cannot be asked says why; any other folder that
    // does not check is no choice, as before.
    if crate::machines::workspace::in_a_distro(&app, None, &picked) {
        return checked_folder_of(&app, &picked).await.map(Some);
    }
    Ok(checked_folder(&picked).ok())
}

/// A Claude Code skill the `/` menu offers: its name, and what its own description says.
pub use vults_agents::skills::Skill;

/// The skills a Claude Code conversation started with your setup can run (t3code's *skills in the
/// slash menu*): `~/.claude/skills/*/SKILL.md`, then the folder's own `.claude/skills`. Reads
/// only, each file bounded; a name the CLI could not take is left out. For a folder in a WSL
/// distro, the distro's own, read there by its bridge (docs/dev/wsl.md, D14): its CLI runs there.
#[tauri::command]
pub async fn chat_skills(app: AppHandle, folder: Option<String>) -> Result<Vec<Skill>, String> {
    if let Some(spelled) = folder.as_deref()
        && crate::machines::workspace::in_a_distro(&app, None, spelled)
    {
        return crate::machines::chat::skills(&app, spelled).await;
    }
    let folder = folder
        .as_deref()
        .and_then(|f| checked_folder(f).ok())
        .map(PathBuf::from);
    let dirs = vults_agents::skills::dirs(&paths::home(), folder.as_deref());
    tauri::async_runtime::spawn_blocking(move || vults_agents::skills::read(&dirs))
        .await
        .map_err(|e| e.to_string())
}

/// The folders the chat last worked in, newest first, those still there. A folder inside a WSL
/// distro stays listed without being looked at: looking would start a stopped distro, and it is
/// checked when it is chosen (docs/dev/wsl.md, D6).
#[tauri::command]
pub async fn chat_recent_folders(app: AppHandle) -> Result<Vec<String>, String> {
    let saved = store(|s| s.conversations(200)).await?;
    let mut seen = std::collections::HashSet::new();
    let chat_dir = paths::chat_dir();
    Ok(saved
        .into_iter()
        .map(|c| c.folder)
        .filter(|f| {
            !f.is_empty()
                && Path::new(f) != chat_dir
                && seen.insert(f.clone())
                && (crate::machines::workspace::in_a_distro(&app, None, f) || Path::new(f).is_dir())
        })
        .take(10)
        .collect())
}

/// The chat's paperclip: the system's file chooser, and what it picks goes the way of a drop (the
/// inbox copy, then Zeca swallows it). Only files the user picked; nothing is read before that.
#[tauri::command]
pub fn chat_pick_files(app: AppHandle, window: tauri::Webview, title: String) {
    use std::sync::atomic::Ordering;
    use tauri_plugin_dialog::DialogExt;
    if !crate::settings::zeca(&app) {
        return;
    }
    // The island's chat or the Nest's: the files go back to the one that asked.
    let to = match window.label() {
        l if l == ISLAND => ISLAND,
        l if l == crate::NEST => crate::NEST,
        _ => return,
    };
    // One chooser at a time: a double click would open two, both able to hand files in.
    if PICKING.swap(true, Ordering::SeqCst) {
        return;
    }
    // Its title is the page's own words, in the user's language; kept short.
    let title: String = title.chars().filter(|c| !c.is_control()).take(80).collect();
    // The chooser blocks until the user picks or cancels: off the main thread.
    tauri::async_runtime::spawn_blocking(move || {
        let picked = app
            .dialog()
            .file()
            .set_title(title)
            .blocking_pick_files()
            .unwrap_or_default();
        PICKING.store(false, Ordering::SeqCst);
        let paths: Vec<PathBuf> = picked.into_iter().filter_map(|p| p.into_path().ok()).collect();
        if !paths.is_empty() {
            on_drop(&app, &paths, to);
        }
    });
}

#[derive(serde::Serialize)]
pub struct SpecialistFiles {
    generation: u32,
    #[serde(flatten)]
    files: Dropped,
}

struct Picking;
impl Drop for Picking {
    fn drop(&mut self) {
        PICKING.store(false, std::sync::atomic::Ordering::SeqCst);
    }
}

#[tauri::command]
pub async fn specialist_chat_pick_files(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    generation: u32,
    title: String,
) -> Result<SpecialistFiles, String> {
    use tauri_plugin_dialog::DialogExt;
    specialist_route(&window)?;
    let state = specialist_runtime(&app, &profile).await?;
    state.check_generation(generation)?;
    let key = profile.clone();
    let preferences = store(move |s| s.agent_profile_state(&key)).await?;
    check_specialist_state(&preferences)?;
    if PICKING.swap(true, std::sync::atomic::Ordering::SeqCst) {
        return Err("A file chooser is already open.".into());
    }
    let picking = Picking;
    let title: String = title.chars().filter(|c| !c.is_control()).take(80).collect();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let _picking = picking;
        app.dialog()
            .file()
            .set_title(title)
            .blocking_pick_files()
            .unwrap_or_default()
            .into_iter()
            .filter_map(|p| p.into_path().ok())
            .collect::<Vec<_>>()
    })
    .await
    .map_err(|_| "Could not choose files. Your draft stays here.")?;
    state.check_generation(generation)?;
    let preferences = store(move |s| s.agent_profile_state(&profile)).await?;
    check_specialist_state(&preferences)?;
    if picked.len() > MAX_ATTACHMENTS {
        return Err("Attach at most 16 files and 20 MB in total.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        state.check_generation(generation)?;
        let files = copy_dropped(&picked, crate::NEST);
        if let Err(error) = state.check_generation(generation) {
            for copy in files.copied {
                let _ = std::fs::remove_file(copy);
            }
            return Err(error);
        }
        Ok(SpecialistFiles { generation, files })
    })
    .await
    .map_err(|_| "Could not choose files. Your draft stays here.".to_owned())?
}

fn inbox_files(inbox: &Path, files: &[String]) -> Result<Vec<PathBuf>, String> {
    if files.len() > MAX_ATTACHMENTS {
        return Err("Attach at most 16 files and 20 MB in total.".into());
    }
    if files.is_empty() {
        return Ok(Vec::new());
    }
    let root = std::fs::canonicalize(inbox)
        .map_err(|_| "An attachment is unavailable. Remove it and choose the file again.")?;
    let mut total = 0u64;
    let mut selected = Vec::with_capacity(files.len());
    for file in files {
        let path = Path::new(file);
        let valid = path.is_absolute()
            && path.parent() == Some(inbox)
            && !path
                .components()
                .any(|part| matches!(part, std::path::Component::ParentDir));
        if !valid {
            return Err("Only files selected through Vults can be attached. Choose the file again.".into());
        }
        let meta = std::fs::symlink_metadata(path)
            .map_err(|_| "An attachment is unavailable. Remove it and choose the file again.")?;
        let canonical = std::fs::canonicalize(path)
            .map_err(|_| "An attachment is unavailable. Remove it and choose the file again.")?;
        if !meta.file_type().is_file() || canonical.parent() != Some(root.as_path()) {
            return Err("Only files selected through Vults can be attached. Choose the file again.".into());
        }
        total = total.saturating_add(meta.len());
        if total > MAX_FILE {
            return Err("Attach at most 16 files and 20 MB in total.".into());
        }
        // Checked canonical above; handed on as the CLI and the prompt read it.
        let canonical = paths::simplified(canonical);
        if selected.contains(&canonical) {
            return Err("Choose each attachment only once.".into());
        }
        selected.push(canonical);
    }
    Ok(selected)
}

fn copy_dropped(paths: &[PathBuf], to: &'static str) -> Dropped {
    let mut out = Dropped {
        copied: Vec::new(),
        refused: Vec::new(),
        folders: Vec::new(),
        to,
        recipient: None,
    };
    for path in paths {
        // A folder goes in by its path: the agent reads what it needs there, nothing is copied.
        if path.is_absolute() && std::fs::symlink_metadata(path).is_ok_and(|m| m.is_dir()) {
            out.folders.push(path.to_string_lossy().into_owned());
            continue;
        }
        match copy_to_inbox(path) {
            Ok(copy) => out.copied.push(copy),
            Err(reason) => out.refused.push(Refused {
                name: path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default(),
                reason,
            }),
        }
    }
    out
}

/// Something is being dragged over the island (true) or left it (false).
pub fn on_drag(app: &AppHandle, over: bool) {
    if island_takes_drops(crate::settings::zeca(app)).is_none() {
        return;
    }
    let _ = app.emit_to(ISLAND, "drag", over);
}

fn copy_to_inbox(src: &Path) -> Result<String, &'static str> {
    let meta = std::fs::metadata(src).map_err(|_| "unreadable")?;
    if meta.is_dir() {
        return Err("folder");
    }
    if !meta.is_file() {
        return Err("unreadable");
    }
    if meta.len() > MAX_FILE {
        return Err("too-big");
    }
    copy_file(src).ok_or("unreadable")
}

/// A name for something pasted: its own name's letters, digits, `.`, `-` and `_` only (never a path),
/// with a plain name when nothing is left.
fn pasted_name(name: &str) -> String {
    let clean: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .take(80)
        .collect();
    let clean = clean.trim_start_matches('.').to_string();
    if clean.is_empty() { "pasted".into() } else { clean }
}

/// Something pasted into the chat's draft (an image, or text too long for it): written to the
/// inbox as a file of its own, under the same limit as a dropped file, and attached like one.
#[tauri::command]
pub async fn chat_paste(name: String, bytes: Vec<u8>) -> Result<String, String> {
    if bytes.is_empty() || bytes.len() as u64 > MAX_FILE {
        return Err("too-big".into());
    }
    tokio::task::spawn_blocking(move || {
        use std::io::Write;
        let dir = paths::inbox_dir();
        std::fs::create_dir_all(&dir).map_err(|_| "unreadable".to_string())?;
        let stamp = SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .map_err(|_| "unreadable".to_string())?
            .as_nanos();
        let dest = dir.join(format!("{stamp}-{}", pasted_name(&name)));
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&dest).map_err(|_| "unreadable".to_string())?;
        file.write_all(&bytes).map_err(|_| "unreadable".to_string())?;
        Ok(dest.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn copy_file(src: &Path) -> Option<String> {
    copy_file_into(src, &paths::inbox_dir())
}

fn copy_file_into(src: &Path, dir: &Path) -> Option<String> {
    use std::io::Read;
    std::fs::create_dir_all(dir).ok()?;
    let stamp = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .ok()?
        .as_nanos();
    let name = src.file_name()?.to_string_lossy();
    let dest = dir.join(format!("{stamp}-{name}"));
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut output = options.open(&dest).ok()?;
    let copied =
        std::fs::File::open(src).and_then(|file| std::io::copy(&mut file.take(MAX_FILE + 1), &mut output));
    if copied.is_err() || copied.is_ok_and(|len| len > MAX_FILE) {
        drop(output);
        let _ = std::fs::remove_file(dest);
        return None;
    }
    Some(dest.to_string_lossy().into_owned())
}

/// Deletes inbox copies older than a week.
pub fn clean_inbox() {
    let Ok(entries) = std::fs::read_dir(paths::inbox_dir()) else {
        return;
    };
    let now = SystemTime::now();
    for entry in entries.flatten() {
        let old = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|m| now.duration_since(m).ok())
            .is_some_and(|age| age > INBOX_KEEP);
        if old {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_specialists_turn_ends_as_its_stream_said() {
        use vults_core::specialist::End;
        assert_eq!(
            super::wire_end(true, Some("x".into())),
            End::Stopped,
            "Stop is the user's own"
        );
        assert_eq!(
            super::wire_end(false, Some("Overloaded".into())),
            End::Failed(Some("Overloaded".into()))
        );
        assert_eq!(super::wire_end(false, None), End::Done);
    }

    #[test]
    fn an_island_drop_goes_to_the_chat_it_shows() {
        // One test owns the island's recipient: tests run in parallel.
        super::set_island_recipient(None);
        assert_eq!(super::island_takes_drops(true), Some(None), "Zeca's chat");
        assert_eq!(
            super::island_takes_drops(false),
            None,
            "Zeca off and no specialist: nothing copied"
        );
        super::set_island_recipient(Some("custom-3".into()));
        assert_eq!(
            super::island_takes_drops(false),
            Some(Some("custom-3".into())),
            "a specialist, Zeca off"
        );
        assert_eq!(super::island_takes_drops(true), Some(Some("custom-3".into())));
        super::set_island_recipient(None);
        // A specialist gets files, never a folder by its path: its project is its folder control's.
        let dropped = |folders: Vec<String>| super::Dropped {
            copied: vec!["/inbox/a.txt".into()],
            refused: Vec::new(),
            folders,
            to: crate::ISLAND,
            recipient: None,
        };
        let out = super::for_recipient(dropped(vec!["/home/me/src".into()]), Some("custom-3".into()));
        assert!(out.folders.is_empty());
        assert_eq!(
            out.refused
                .iter()
                .map(|r| (r.name.as_str(), r.reason))
                .collect::<Vec<_>>(),
            [("src", "folder")]
        );
        assert_eq!(out.copied, ["/inbox/a.txt"]);
        assert_eq!(out.recipient.as_deref(), Some("custom-3"));
        let zeca = super::for_recipient(dropped(vec!["/home/me/src".into()]), None);
        assert_eq!(
            zeca.folders,
            ["/home/me/src"],
            "Zeca's chat still takes a folder by its path"
        );
    }

    #[test]
    fn coming_back_with_nothing_said_since_is_the_same_session() {
        let line = |who: &str, text: &str| (who.to_string(), text.to_string());
        assert!(super::nothing_since(&[]));
        assert!(super::nothing_since(&[
            line("note", "Codex continues"),
            line("you", "  ")
        ]));
        assert!(!super::nothing_since(&[line("you", "And the tests?")]));
        assert!(!super::nothing_since(&[line("activity", "{\"tools\":[]}")]));
    }

    #[test]
    fn a_chosen_folder_must_be_there() {
        let dir = std::env::temp_dir();
        assert!(super::checked_folder(&dir.to_string_lossy()).is_ok());
        assert!(super::checked_folder("relative/folder").is_err());
        assert!(super::checked_folder(&dir.join("vults-no-such-folder-9").to_string_lossy()).is_err());
        assert!(super::checked_folder("~").is_ok(), "the home is a folder");
    }

    #[test]
    fn a_turn_saves_its_activity_and_words_in_the_order_they_came() {
        use super::Live;
        use vults_chat::activity::Event;
        let start = |id: &str| Event::Start {
            id: id.into(),
            tool: "Bash".into(),
            detail: "ls".into(),
        };
        let mut live = Live::default();
        live.say("Let me look. ");
        live.note(&start("a"));
        live.say("Found it. ");
        // Its end after the words still goes to its own stretch.
        live.note(&Event::End {
            id: "a".into(),
            ok: true,
        });
        live.note(&start("b"));
        live.say("Done.");
        let who: Vec<&str> = live.lines().iter().map(|(w, _)| *w).collect();
        assert_eq!(who, ["zeca", "activity", "zeca", "activity", "zeca"]);
        assert_eq!(live.lines()[2].1, "Found it. ");
        assert_eq!(
            live.text, "Let me look. Found it. Done.",
            "the whole reply stays for the live view"
        );
        assert!(!live.activity.is_empty());
        assert_eq!(live.segments[1].0.tools[0].ok, Some(true));
    }

    #[test]
    fn specialist_archive_blocks_new_turns_with_every_executor() {
        use vults_store::profiles::{ExecutionDefaults, ProfileState};
        let mut state = ProfileState::default();
        assert!(super::check_specialist_state(&state).is_ok());
        for defaults in [
            ExecutionDefaults::Codex {
                model: Some("test-model".into()),
                effort: None,
            },
            ExecutionDefaults::Api {
                provider: "ollama".into(),
                model: None,
            },
        ] {
            state.defaults = defaults;
            assert!(super::check_specialist_state(&state).is_ok());
            assert!(super::check_specialist_state(&state).is_ok());
        }
        state.archived = true;
        assert!(super::check_specialist_state(&state).is_err());
        assert!(super::check_specialist_state(&state).is_err());
        state.archived = false;
        assert!(super::check_specialist_state(&state).is_ok());
    }
    #[test]
    fn a_specialist_with_no_model_runs_the_best_one_and_moves_to_codex_when_claude_is_not_ready() {
        use vults_store::profiles::ExecutionDefaults;
        let engines = |claude, codex| Engines {
            claude,
            codex,
            ..Engines::default()
        };
        let open = ExecutionDefaults::Claude {
            model: None,
            effort: None,
        };
        // Claude ready, or nothing known: Claude's most capable model at a high effort.
        for ready in [None, Some(engines("signed-in", "signed-in"))] {
            assert_eq!(
                best_defaults(&open, ready.as_ref()),
                ExecutionDefaults::Claude {
                    model: Some("opus".into()),
                    effort: Some("high".into())
                }
            );
        }
        // Claude missing or signed out, Codex signed in: Codex, on its recommended model.
        for claude in ["missing", "installed"] {
            assert_eq!(
                best_defaults(&open, Some(&engines(claude, "signed-in"))),
                ExecutionDefaults::Codex {
                    model: None,
                    effort: Some("high".into())
                }
            );
        }
        // Neither ready: Claude stays, and says why in its own words.
        assert!(matches!(
            best_defaults(&open, Some(&engines("missing", "missing"))),
            ExecutionDefaults::Claude { .. }
        ));
        // What the profile names is kept, the engine included.
        let named = ExecutionDefaults::Claude {
            model: Some("sonnet".into()),
            effort: Some("low".into()),
        };
        assert_eq!(
            best_defaults(&named, Some(&engines("missing", "signed-in"))),
            named
        );
        let codex = ExecutionDefaults::Codex {
            model: Some("gpt-x".into()),
            effort: None,
        };
        assert_eq!(
            best_defaults(&codex, None),
            ExecutionDefaults::Codex {
                model: Some("gpt-x".into()),
                effort: Some("high".into())
            }
        );
    }

    #[test]
    fn a_lost_specialist_session_goes_on_only_from_its_own_record() {
        let profile = Snapshot {
            source: vults_store::profiles::Source::Preset {
                id: "developer".into(),
                revision: 1,
            },
            title: "Developer".into(),
            about: "Description".into(),
            instructions: "PINNED_ONLY".into(),
            species: "atratus".into(),
            look: "none".into(),
            skills: Vec::new(),
        };
        let chat = Chat::new(Provider::Claude, paths::chat_dir());
        let directory = std::env::temp_dir().join(format!("vults-lost-specialist-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&directory);
        let mut store = vults_store::Store::open(&directory).unwrap();
        let own = store
            .conversation_new(&new_conversation(&chat, "Review", &[], Some(profile.clone())), 1)
            .unwrap();
        let zeca = store
            .conversation_new(&new_conversation(&chat, "Hello", &[], None), 1)
            .unwrap();
        let line = |who: &str, text: &str| conversations::Message {
            who: who.into(),
            text: text.into(),
            files: Vec::new(),
            ms: 1,
        };
        let lines = [
            line("you", "Review"),
            line("zeca", "Looks fine"),
            line("you", "And now?"),
        ];
        let record = store.conversation(own).unwrap().unwrap();
        // The specialist's own record: its words, without this turn's message twice.
        assert_eq!(
            fallback_said(Some(&profile), Some(&record), &lines, "And now?"),
            Some(vec![
                ("you".into(), "Review".into()),
                ("zeca".into(), "Looks fine".into())
            ])
        );
        // Zeca's record, or another specialist's, never reaches a specialist; nor the other way.
        let companion = store.conversation(zeca).unwrap().unwrap();
        assert_eq!(fallback_said(Some(&profile), Some(&companion), &lines, ""), None);
        let other = Snapshot {
            instructions: "OTHER".into(),
            ..profile.clone()
        };
        assert_eq!(fallback_said(Some(&other), Some(&record), &lines, ""), None);
        assert_eq!(fallback_said(None, Some(&record), &lines, ""), None);
        assert_eq!(fallback_said(Some(&profile), None, &lines, ""), None);
        assert!(fallback_said(None, Some(&companion), &lines, "").is_some());
        drop(store);
        let _ = std::fs::remove_dir_all(&directory);
    }

    #[test]
    fn specialist_api_resume_pins_provider_model_messages_and_profile() {
        use vults_store::profiles::ExecutionDefaults;
        let profile = Snapshot {
            source: vults_store::profiles::Source::Preset {
                id: "developer".into(),
                revision: 1,
            },
            title: "Developer".into(),
            about: "Description".into(),
            instructions: "PINNED_ONLY".into(),
            species: "atratus".into(),
            look: "none".into(),
            skills: Vec::new(),
        };
        let dir = std::env::temp_dir();
        let defaults = ExecutionDefaults::Api {
            provider: "ollama".into(),
            model: Some("local-model".into()),
        };
        let chat =
            specialist_from_defaults(&profile, &defaults, paths::chat_dir(), Some("other-model")).unwrap();
        assert_eq!(chat.api().0.id, "ollama");
        assert_eq!(chat.api().1, "local-model");
        assert!(chat.frozen().is_none());
        let directory = std::env::temp_dir().join(format!("vults-specialist-api-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&directory);
        let mut store = vults_store::Store::open(&directory).unwrap();
        let id = store
            .conversation_new(&new_conversation(&chat, "Hello", &[], Some(profile.clone())), 1)
            .unwrap();
        store
            .conversation_save(
                id,
                None,
                Some(r#"[{"role":"user","content":"own"},{"role":"assistant","content":"answer"}]"#),
                None,
                2,
            )
            .unwrap();
        let record = store.conversation(id).unwrap().unwrap();
        let (restored, pinned) = restore_conversation(
            &record,
            vults_agents::driver::Spec::in_dir(paths::chat_dir()),
            Some((providers::find("ollama").unwrap(), "local-model".into())),
        )
        .unwrap();
        assert!(restored.started());
        assert_eq!(pinned, Some(profile.clone()));
        assert_eq!(
            turn_profile(&restored, Some(&record), Some(&profile)).unwrap(),
            Some(profile)
        );
        let mut changed = record.clone();
        changed.engine = "api:openai".into();
        assert!(turn_profile(&restored, Some(&changed), pinned.as_ref()).is_err());
        changed = record.clone();
        changed.frozen = Some("PRIVATE".into());
        assert!(
            restore_conversation(
                &changed,
                vults_agents::driver::Spec::in_dir(dir.clone()),
                Some((providers::find("ollama").unwrap(), "local-model".into()))
            )
            .is_err()
        );
        assert!(specialist_project(Some("relative"), &ExecutionDefaults::default(), false, &dir).is_err());
        assert!(
            specialist_project(
                Some("/nonexistent-vults-project"),
                &ExecutionDefaults::default(),
                false,
                &dir
            )
            .is_err()
        );
        let canonical = paths::simplified(std::fs::canonicalize(&dir).unwrap());
        assert_eq!(
            specialist_project(dir.to_str(), &ExecutionDefaults::default(), false, &dir).unwrap(),
            canonical
        );
        assert!(specialist_project(Some("/"), &ExecutionDefaults::default(), true, &canonical).is_err());
        assert!(specialist_project(dir.to_str(), &defaults, false, &dir).is_err());
        assert!(
            specialist_from_defaults(
                pinned.as_ref().unwrap(),
                &ExecutionDefaults::Api {
                    provider: "unknown".into(),
                    model: Some("model".into())
                },
                dir,
                None
            )
            .is_err()
        );
        drop(store);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn conversation_choices_preserve_the_draft_and_profile_and_fence_old_actions() {
        use vults_store::profiles::ExecutionDefaults;
        let profile = Snapshot {
            source: vults_store::profiles::Source::Preset {
                id: "developer".into(),
                revision: 1,
            },
            title: "Developer".into(),
            about: "Description".into(),
            instructions: "Pinned".into(),
            species: "atratus".into(),
            look: "none".into(),
            skills: Vec::new(),
        };
        let defaults = ExecutionDefaults::Codex {
            model: Some("codex-test-model".into()),
            effort: Some("high".into()),
        };
        let codex = specialist_from_defaults(&profile, &defaults, paths::chat_dir(), None).unwrap();
        assert_eq!(codex.provider(), Provider::Codex);
        let directory =
            std::env::temp_dir().join(format!("vults-codex-profile-resume-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&directory);
        let mut store = vults_store::Store::open(&directory).unwrap();
        let record = new_conversation(&codex, "Codex question", &[], Some(profile.clone()));
        assert_eq!(record.engine, "codex");
        assert_eq!(record.profile, Some(profile.clone()));
        let id = store.conversation_new(&record, 1).unwrap();
        store
            .conversation_save(id, Some("codex-profile-thread"), None, None, 2)
            .unwrap();
        let saved = store.conversation(id).unwrap().unwrap();
        let (restored, pinned) = restore_conversation(
            &saved,
            vults_agents::driver::Spec::in_dir(paths::chat_dir()),
            None,
        )
        .unwrap();
        assert_eq!(restored.provider(), Provider::Codex);
        assert_eq!(restored.session().as_deref(), Some("codex-profile-thread"));
        assert_eq!(pinned, Some(profile.clone()));
        assert_eq!(
            restored.specialist_brief(),
            Some(specialist_brief(&profile).as_str())
        );
        drop(store);
        std::fs::remove_dir_all(directory).unwrap();
        let state = ChatState::specialist(&profile).unwrap();
        state.draft.lock().unwrap().text = "Keep my words".into();
        let choice = ExecutionDefaults::Api {
            provider: "ollama".into(),
            model: Some("local-model".into()),
        };
        let fresh = specialist_from_defaults(&profile, &choice, paths::chat_dir(), None).unwrap();
        let generation = state.generation();
        let mut chat = state.chat.try_lock().unwrap();
        install_specialist_choice(&state, &mut chat, fresh, Some(choice.clone()), generation).unwrap();
        assert_eq!(state.profile().unwrap(), Some(profile.clone()));
        assert_eq!(state.draft.lock().unwrap().text, "Keep my words");
        assert_eq!(state.specialist_choice.lock().unwrap().as_ref(), Some(&choice));
        assert_eq!(chat.provider(), Provider::ClaudeApi);
        assert!(choice_editable(&state, &chat, generation).is_err());
        assert!(choice_editable(&state, &chat, state.generation()).is_ok());
        state.set_saved(Some(ConversationId(99)));
        assert!(
            choice_editable(&state, &chat, state.generation()).is_err(),
            "A failed first model turn still binds the saved executor"
        );
        state.set_current(None);
        assert!(state.specialist_choice.lock().unwrap().is_none());
        assert!(state.draft.lock().unwrap().text.is_empty());
        let mut other = profile.clone();
        other.instructions = "Other source".into();
        let foreign = Chat::specialist(
            vults_agents::driver::Spec::in_dir(paths::chat_dir()),
            None,
            specialist_brief(&other),
        )
        .unwrap();
        assert!(install_specialist_choice(&state, &mut chat, foreign, None, state.generation()).is_err());
        assert_eq!(
            chat.provider(),
            Provider::ClaudeApi,
            "A rejected source cannot replace the existing runtime"
        );
        let companion = ChatState::new();
        assert!(
            choice_editable(
                &companion,
                &companion.chat.try_lock().unwrap(),
                companion.generation()
            )
            .is_err()
        );
    }

    #[test]
    fn attachments_are_private_inbox_copies_with_bounded_unambiguous_paths() {
        let root = std::env::temp_dir().join(format!("vults-attachments-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let inbox = root.join("inbox");
        let source = root.join("notes.txt");
        std::fs::write(&source, "USER_FILE").unwrap();
        let copied = copy_file_into(&source, &inbox).unwrap();
        let second = copy_file_into(&source, &inbox).unwrap();
        assert_ne!(copied, second);
        assert_eq!(std::fs::read_to_string(&source).unwrap(), "USER_FILE");
        assert_eq!(std::fs::read_to_string(&copied).unwrap(), "USER_FILE");
        assert_eq!(
            inbox_files(&inbox, std::slice::from_ref(&copied)).unwrap(),
            vec![paths::simplified(std::fs::canonicalize(&copied).unwrap())]
        );
        assert!(inbox_files(&inbox, &[copied.clone(), copied.clone()]).is_err());
        assert!(inbox_files(&inbox, &vec![copied.clone(); MAX_ATTACHMENTS + 1]).is_err());
        for invalid in [
            source.to_string_lossy().into_owned(),
            format!("{}/../notes.txt", inbox.display()),
            "relative.txt".into(),
            inbox.join("missing").to_string_lossy().into_owned(),
        ] {
            assert!(inbox_files(&inbox, &[invalid]).is_err());
        }
        let child = inbox.join("child");
        std::fs::create_dir(&child).unwrap();
        std::fs::write(child.join("nested.txt"), "NESTED").unwrap();
        assert!(inbox_files(&inbox, &[child.to_string_lossy().into_owned()]).is_err());
        assert!(inbox_files(&inbox, &[child.join("nested.txt").to_string_lossy().into_owned()]).is_err());
        let large = inbox.join("large");
        let file = std::fs::File::create(&large).unwrap();
        file.set_len(MAX_FILE).unwrap();
        drop(file);
        assert!(inbox_files(&inbox, &[copied.clone(), large.to_string_lossy().into_owned()]).is_err());
        #[cfg(unix)]
        {
            use std::os::unix::{fs::PermissionsExt, fs::symlink};
            assert_eq!(
                std::fs::metadata(&copied).unwrap().permissions().mode() & 0o077,
                0
            );
            let link = inbox.join("link");
            symlink(&source, &link).unwrap();
            assert!(inbox_files(&inbox, &[link.to_string_lossy().into_owned()]).is_err());
            std::fs::remove_file(&link).unwrap();
            symlink(&copied, &link).unwrap();
            assert!(inbox_files(&inbox, &[link.to_string_lossy().into_owned()]).is_err());
        }
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn stop_during_preflight_cancels_once_and_failed_preflight_cleans_up() {
        let state = ChatState::new();
        let (tx, mut rx) = oneshot::channel();
        *state.stop.lock().unwrap() = Some(tx);
        let guard = TurnStop(&state);
        end_turn(&state);
        assert!(rx.try_recv().is_ok());
        drop(guard);
        let (tx, mut rx) = oneshot::channel();
        *state.stop.lock().unwrap() = Some(tx);
        drop(TurnStop(&state));
        assert!(matches!(rx.try_recv(), Err(oneshot::error::TryRecvError::Closed)));
    }

    #[test]
    fn specialist_empty_runtime_keeps_its_generation_and_exact_brief() {
        let profile = Snapshot {
            source: vults_store::profiles::Source::Preset {
                id: "developer".into(),
                revision: 1,
            },
            title: "Developer".into(),
            about: "Description".into(),
            instructions: "Pinned brief".into(),
            species: "atratus".into(),
            look: "none".into(),
            skills: vec![],
        };
        let registry = SpecialistChatState::default();
        let first = registry.runtime("developer", &profile).unwrap();
        first.set_current(None);
        let mut edited = profile.clone();
        edited.instructions = "Later brief".into();
        let second = registry.runtime("developer", &edited).unwrap();
        assert!(Arc::ptr_eq(&first.0, &second.0));
        let view = specialist_current_view(&second, None).unwrap();
        assert_eq!(view.generation, first.generation());
        let reset = serde_json::to_value(SpecialistReset {
            provider: Provider::Claude,
            current: view,
        })
        .unwrap();
        assert_eq!(reset["generation"], first.generation());
        assert_eq!(reset["profileSpecies"], "atratus");
        assert_eq!(reset["profileLook"], "none");
        assert_eq!(reset["profileRevision"], 1);
        assert_eq!(reset["provider"], "claude");
        assert!(reset["conversation"].is_null());
        assert_eq!(second.profile().unwrap(), Some(profile.clone()));
        let chat = second.chat.try_lock().unwrap();
        assert!(turn_profile(&chat, None, Some(&edited)).is_err());
        assert_eq!(turn_profile(&chat, None, Some(&profile)).unwrap(), Some(profile));
    }

    #[test]
    fn specialist_brief_includes_exact_pinned_skill_content() {
        let profile = Snapshot {
            source: vults_store::profiles::Source::Preset {
                id: "developer".into(),
                revision: 1,
            },
            title: "Developer".into(),
            about: "Description".into(),
            instructions: "Pinned instructions".into(),
            species: "atratus".into(),
            look: "none".into(),
            skills: vec![vults_store::profiles::SkillSnapshot {
                id: "verify-change".into(),
                revision: 2,
                title: "Verify".into(),
                content: "Pinned check text".into(),
            }],
        };
        let brief = super::specialist_brief(&profile);
        assert!(brief.starts_with("Pinned instructions\n\nPinned skills:"));
        assert!(brief.contains("## Verify (revision 2)\nPinned check text"));
    }

    #[test]
    fn companion_actions_reject_stale_sources_and_specialist_ownership() {
        let state = ChatState::new();
        let generation = state.generation();
        let held = state.companion_command(generation, None).unwrap();
        assert!(
            state.chat.try_lock().is_err(),
            "Keep the recipient until the action completes"
        );
        assert!(
            state.companion_command(generation, None).is_err(),
            "Do not queue local actions"
        );
        drop(held);
        state.set_current(None);
        assert!(state.companion_command(generation, None).is_err());
        assert!(state.check_companion(generation).is_err());
        let generation = state.generation();
        let profile = Snapshot {
            source: vults_store::profiles::Source::Preset {
                id: "developer".into(),
                revision: 1,
            },
            title: "Developer".into(),
            about: "Description".into(),
            instructions: "Pinned instructions".into(),
            species: "atratus".into(),
            look: "none".into(),
            skills: vec![],
        };
        let dir = std::env::temp_dir();
        *state.chat.try_lock().unwrap() = Chat::resume(
            Provider::Claude,
            vults_agents::driver::Spec::in_dir(dir.clone()),
            Some("retained-session".into()),
            None,
            None,
        );
        assert!(state.chat.try_lock().unwrap().started());
        assert!(state.companion_command(generation, dir.to_str()).is_ok());
        assert!(
            state
                .companion_command(generation, Some("/different-project"))
                .is_err()
        );
        state.set_profile(Some(profile.clone()));
        assert!(state.companion_command(generation, None).is_err());
        assert!(state.check_companion(generation).is_err());
        state.set_profile(None);
        *state.chat.try_lock().unwrap() = Chat::specialist(
            vults_agents::driver::Spec::in_dir(std::env::temp_dir()),
            None,
            profile.instructions,
        )
        .unwrap();
        assert!(
            state.companion_command(generation, None).is_err(),
            "Inconsistent metadata never grants companion access"
        );
    }

    #[test]
    fn a_fork_keeps_the_lines_up_to_its_reply_with_the_notes_between() {
        let m = |who: &str| conversations::Message {
            who: who.into(),
            text: who.into(),
            files: vec![],
            ms: 0,
        };
        let lines = vec![m("you"), m("zeca"), m("stopped"), m("you"), m("zeca")];
        let kept = fork_lines(&lines, 2).unwrap();
        assert_eq!(
            kept.iter().map(|l| l.who.as_str()).collect::<Vec<_>>(),
            ["you", "zeca"]
        );
        assert_eq!(fork_lines(&lines, 4).unwrap().len(), 5);
        assert!(fork_lines(&lines, 5).is_none());
        assert!(fork_lines(&lines, 0).is_none());
    }

    #[test]
    fn a_reopened_conversation_keeps_its_engine_while_it_runs_here() {
        let codex_only = |p: Provider| p == Provider::Codex;
        assert_eq!(reopen_choice(Provider::Codex, None, codex_only), None);
        assert_eq!(
            reopen_choice(Provider::Claude, None, codex_only),
            Some(Provider::Codex)
        );
        // The engine chosen for new conversations first, when it runs.
        let any = |p: Provider| p != Provider::Claude;
        assert_eq!(
            reopen_choice(Provider::Claude, Some(Provider::ClaudeApi), any),
            Some(Provider::ClaudeApi)
        );
        assert_eq!(
            reopen_choice(Provider::Claude, None, |_| false),
            None,
            "none other runs"
        );
    }

    #[test]
    fn a_continued_conversation_names_the_one_it_continues_in_its_first_line() {
        let m = |who: &str, text: &str| conversations::Message {
            who: who.into(),
            text: text.into(),
            files: vec![],
            ms: 0,
        };
        let link = serde_json::to_string(&Continued {
            id: 4,
            title: "Old".into(),
        })
        .unwrap();
        assert_eq!(
            continued_from(&[m("continued", &link), m("you", "go on")]),
            Some(Continued {
                id: 4,
                title: "Old".into()
            })
        );
        // Only as the first line, and only what reads as one.
        assert_eq!(continued_from(&[m("you", "hi"), m("continued", &link)]), None);
        assert_eq!(continued_from(&[m("continued", "4")]), None);
        assert_eq!(continued_from(&[]), None);
    }

    /// R7: a card a conversation behind the front waits on is shown in Recent, and opening that
    /// conversation brings the card back to the front, still open for the user's answer.
    #[test]
    fn a_card_behind_the_front_is_marked_and_comes_back_answerable() {
        let host = ChatHost::new();
        let first = host.front();
        first.set_current(Some(ConversationId(7)));
        first.live(|l| l.busy = true);
        let mut answer = first.waiting.wait("r1", "Bash", "Bash · rm -rf build");
        let fresh = host.ready(first.generation()).unwrap();
        assert!(fresh.waiting.shown().is_empty(), "the front shows none of it");
        assert_eq!(host.waiting(), vec![ConversationId(7)]);
        assert_eq!(host.running(), vec![ConversationId(7)]);
        let back = host.bring(ConversationId(7)).unwrap();
        assert!(host.is_front(&back));
        let shown = host.front().waiting.shown();
        assert_eq!(shown.len(), 1);
        assert_eq!((shown[0].id.as_str(), shown[0].tool.as_str()), ("r1", "Bash"));
        // Nothing answered it on the way: the user still can.
        assert!(matches!(
            answer.try_recv(),
            Err(tokio::sync::oneshot::error::TryRecvError::Empty)
        ));
        assert!(host.waiting().is_empty(), "in front, it is no longer behind");
    }

    /// R7: a conversation still replying goes on behind the next one, comes back as it is, and
    /// leaves once its turn ended; a first message not saved yet still waits.
    #[test]
    fn a_replying_conversation_goes_on_behind_and_comes_back() {
        let host = ChatHost::new();
        let first = host.front();
        // Not replying: the same front.
        let same = host.ready(first.generation()).unwrap();
        assert!(Arc::ptr_eq(&same.0, &first.0));
        // Replying with no saved conversation yet: it stays in front.
        first.live(|l| l.busy = true);
        assert!(Arc::ptr_eq(&host.ready(first.generation()).unwrap().0, &first.0));
        // Replying in conversation 7: it goes behind, a fresh chat takes the front.
        first.set_current(Some(ConversationId(7)));
        let fresh = host.ready(first.generation()).unwrap();
        assert!(!Arc::ptr_eq(&fresh.0, &first.0));
        assert!(host.is_front(&fresh) && !host.is_front(&first));
        assert_eq!(host.running(), vec![ConversationId(7)]);
        assert_eq!(host.all().len(), 2);
        // An old window's generation is refused, as before.
        assert!(host.ready(first.generation()).is_err());
        // Opening 7 again brings it to the front; the idle fresh one is dropped.
        let back = host.bring(ConversationId(7)).unwrap();
        assert!(Arc::ptr_eq(&back.0, &first.0) && host.is_front(&first));
        assert!(host.running().is_empty());
        assert_eq!(host.all().len(), 1);
        // Left again and its turn ends behind: it goes.
        let other = host.ready(first.generation()).unwrap();
        first.live(|l| l.busy = false);
        host.settle(&first);
        assert!(host.running().is_empty() && host.is_front(&other));
    }

    /// Section 4, step 8: a turn running behind is seen with its folder by any other conversation,
    /// never by its own.
    #[test]
    fn a_turn_running_elsewhere_is_seen_with_its_folder() {
        let host = ChatHost::new();
        let first = host.front();
        first.set_current(Some(ConversationId(3)));
        let repo = std::env::temp_dir().join("vults-guard-repo");
        first.live(|l| {
            l.busy = true;
            l.folder = Some(repo.clone());
        });
        let second = host.ready(first.generation()).unwrap();
        assert!(
            busy_folders(&host.all(), Some(&first)).is_empty(),
            "never its own turn"
        );
        assert_eq!(busy_folders(&host.all(), Some(&second)), vec![repo.clone()]);
        assert_eq!(busy_folders(&host.all(), None), vec![repo]);
        first.live(|l| l.busy = false);
        assert!(
            busy_folders(&host.all(), Some(&second)).is_empty(),
            "an ended turn holds nothing"
        );
    }

    #[test]
    fn navigation_never_waits_for_a_turn_or_accepts_an_obsolete_source() {
        let state = ChatState::new();
        state.set_current(Some(ConversationId(42)));
        state.draft.lock().unwrap().text = "Retain this draft".into();
        let generation = state.generation();
        let running = state.chat.try_lock().unwrap();
        assert_eq!(state.navigation(generation).err().unwrap(), "Chat is busy.");
        assert_eq!(state.current(), Some(ConversationId(42)));
        assert_eq!(state.draft.lock().unwrap().text, "Retain this draft");
        drop(running);
        state.set_current(Some(ConversationId(43)));
        state.draft.lock().unwrap().text = "The newer source".into();
        assert!(state.navigation(generation).is_err());
        assert_eq!(state.current(), Some(ConversationId(43)));
        assert_eq!(state.draft.lock().unwrap().text, "The newer source");
        assert!(state.navigation(state.generation()).is_ok());
    }

    #[test]
    fn sends_stay_bound_across_empty_reset_open_and_first_save() {
        let state = super::ChatState::new();
        let initial = state.generation();
        assert!(state.check_generation(initial).is_ok());
        state.set_saved(Some(super::ConversationId(42)));
        assert!(state.check_generation(initial).is_ok());
        state.set_current(None);
        assert!(state.check_generation(initial).is_err());
        let empty = state.generation();
        state.set_current(None);
        assert!(state.check_generation(empty).is_err());
        let second_empty = state.generation();
        state.set_current(Some(super::ConversationId(42)));
        assert!(state.check_generation(second_empty).is_err());
        let opened = state.generation();
        state.set_current(Some(super::ConversationId(42)));
        assert!(state.check_generation(opened).is_err());
    }

    use super::*;

    #[test]
    fn a_pasted_name_is_never_a_path() {
        assert_eq!(pasted_name("Screenshot 2026.png"), "Screenshot2026.png");
        assert_eq!(pasted_name("../../etc/passwd"), "etcpasswd");
        assert_eq!(pasted_name("..."), "pasted");
        assert_eq!(pasted_name(""), "pasted");
        assert_eq!(pasted_name(&"a".repeat(200)).len(), 80);
    }
    use vults_chat::Settings;

    #[cfg(target_os = "linux")]
    #[test]
    fn voice_handoff_rechecks_opt_in_draft_ticket_and_never_queues() {
        let app = tauri::test::mock_app();
        app.manage(SettingsState(std::sync::Mutex::new(
            crate::settings::Settings::default(),
        )));
        app.manage(ChatHost::new());
        let ticket = crate::dictation::worker::Ticket::test_command();
        let origin = Origin::Voice(ticket.clone(), front(app.handle()).generation());
        assert!(origin.check(app.handle()).is_err(), "No implicit model grant");
        let settings = app.state::<SettingsState>();
        settings.0.lock().unwrap().dictation_command_chat = true;
        assert!(origin.check(app.handle()).is_ok());
        let chat = front(app.handle());
        let reserved = origin.reserve(&chat).unwrap().unwrap();
        assert!(
            origin.reserve(&chat).is_err(),
            "A busy Chat cannot queue a voice turn"
        );
        drop(reserved);
        for draft in [Draft { text: "unfinished".into(), ..Draft::default() },
            Draft { files: vec!["/inbox/file".into()], ..Draft::default() },
            serde_json::from_value::<Draft>(serde_json::json!({"text":"", "files":[], "folder":null,"provider":null,"mentions":[{"token":"@api", "target":{"kind":"session", "agent":"codex", "id":"a"}}]})).unwrap()] {
            *chat.draft.lock().unwrap() = draft;
            assert!(origin.check(app.handle()).is_err(), "Never inherit a composer draft");
        }
        *chat.draft.lock().unwrap() = Draft::default();
        settings.0.lock().unwrap().zeca = false;
        assert!(origin.check(app.handle()).is_err());
        settings.0.lock().unwrap().zeca = true;
        settings.0.lock().unwrap().dictation_commands = false;
        assert!(origin.check(app.handle()).is_err());
        settings.0.lock().unwrap().dictation_commands = true;
        assert!(origin.check(app.handle()).is_ok());
        chat.set_current(None);
        assert!(
            origin.check(app.handle()).is_err(),
            "An identical empty composer is a different recipient generation"
        );
        let origin = Origin::Voice(ticket.clone(), chat.generation());
        assert!(origin.check(app.handle()).is_ok());
        ticket.test_cancel();
        assert!(
            origin.check(app.handle()).is_err(),
            "A later grant cannot revive a cancelled ticket"
        );
        assert!(!chat.live.lock().unwrap().busy);
        assert_eq!(chat.current(), None);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn voice_preflight_keeps_the_selected_folder_and_rejects_changed_sources() {
        let state = ChatState::new();
        let expected = Draft {
            folder: Some("/work/api".into()),
            provider: Some(Provider::Codex),
            ..Draft::default()
        };
        *state.draft.lock().unwrap() = expected.clone();
        assert!(check_voice_source(&state, &expected, Provider::Codex).is_ok());
        assert!(check_voice_source(&state, &expected, Provider::Claude).is_err());
        state.draft.lock().unwrap().folder = Some("/work/web".into());
        assert!(check_voice_source(&state, &expected, Provider::Codex).is_err());
        *state.draft.lock().unwrap() = expected.clone();
        state.draft.lock().unwrap().provider = Some(Provider::Claude);
        assert!(check_voice_source(&state, &expected, Provider::Codex).is_err());
    }

    #[test]
    fn timed_out_chat_offers_leave_the_inbox_and_reopened_chat() {
        let waiting = Waiting::default();
        let live = waiting.wait("live", "Bash", "git status");
        let expired = waiting.wait("expired", "Bash", "git diff");
        assert_eq!(waiting.pending_count(), 2);
        drop(expired);
        assert_eq!(waiting.pending_count(), 1);
        assert_eq!(waiting.shown().len(), 1);
        assert_eq!(waiting.shown()[0].id, "live");
        drop(live);
        assert_eq!(waiting.pending_count(), 0);
        assert!(waiting.shown().is_empty());
    }

    #[test]
    fn draft_roundtrip_keeps_multiline_text_files_and_context() {
        let draft = Draft {
            text: "Review this change\nThen run its tests".into(),
            files: vec!["/inbox/change.patch".into()],
            folder: Some("/project".into()),
            provider: Some(Provider::Codex),
            mentions: vec![crate::mentions::Mention {
                token: "@\"site\"".into(),
                target: crate::mentions::Target::Session {
                    agent: "codex".into(),
                    id: "exact-session".into(),
                },
            }],
            queued: vec![Queued {
                text: "Then update the docs".into(),
                ..Queued::default()
            }],
        };
        draft.validate().unwrap();
        let restored: Draft = serde_json::from_str(&serde_json::to_string(&draft).unwrap()).unwrap();
        assert_eq!(restored.queued.len(), 1, "the queue is kept with the draft");
        assert_eq!(restored.queued[0].text, "Then update the docs");
        assert_eq!(restored.text, draft.text);
        assert_eq!(restored.files, draft.files);
        assert_eq!(restored.folder, draft.folder);
        assert_eq!(restored.provider, draft.provider);
        assert_eq!(restored.mentions, draft.mentions);
        let old: Draft =
            serde_json::from_str(r#"{"text":"old draft","files":[],"folder":null,"provider":null}"#).unwrap();
        assert!(old.mentions.is_empty());
        assert!(
            old.queued.is_empty(),
            "a draft from before the queue reads with none"
        );
        assert!(
            Draft {
                queued: vec![Queued::default(); 21],
                ..Draft::default()
            }
            .validate()
            .is_err(),
            "the queue is bounded"
        );
        assert!(
            Draft {
                text: "x".repeat(1024 * 1024 + 1),
                ..Draft::default()
            }
            .validate()
            .is_err()
        );
        assert!(
            Draft {
                files: vec!["file".into(); 257],
                ..Draft::default()
            }
            .validate()
            .is_err()
        );
    }

    #[test]
    fn an_engine_is_missing_installed_or_signed_in() {
        let gone = Path::new("/nonexistent/vults/auth.json");
        let here = std::env::current_exe().unwrap();
        assert_eq!(engine(false, &here), "missing");
        assert_eq!(engine(true, gone), "installed");
        assert_eq!(engine(true, &here), "signed-in");
    }

    fn policy(text: &str) -> Vec<vults_core::policies::Active> {
        vec![vults_core::policies::Active {
            consent: 9,
            policy: vults_core::policies::parse(text, Some("/home/u")).unwrap(),
        }]
    }

    fn call(tool: &str, field: &str, value: &str) -> vults_agents::driver::Ask {
        vults_agents::driver::Ask {
            id: "1".into(),
            tool: tool.into(),
            target: format!("{tool} · {value}"),
            full: None,
            input: serde_json::json!({ field: value }),
        }
    }

    /// (allowed, by full access) of what the choice settles; None asks.
    fn settled(
        p: &[vults_core::policies::Active],
        access: settings::ChatAccess,
        agent: vults_core::AgentKind,
        ask: &vults_agents::driver::Ask,
        outside: bool,
    ) -> Option<(bool, bool)> {
        settle(
            p,
            access,
            (&vults_core::MachineId::local(), "/home/u/site"),
            agent,
            ask,
            outside,
        )
        .map(|s| (s.answer.allows(), s.by == vults_chat::SettledBy::FullAccess))
    }

    #[test]
    fn specialist_actions_use_the_profile_access_choice() {
        use settings::ChatAccess::{Ask, Full, Policies};
        use vults_core::AgentKind::Claude;
        let allow = policy("allow read");
        let read = call("Read", "file_path", "/home/u/site/src/main.rs");
        let here = vults_core::MachineId::local();
        assert!(
            settle_in_route(
                Some(Ask),
                &allow,
                Full,
                (&here, "/home/u/site"),
                Claude,
                &read,
                false
            )
            .is_none()
        );
        assert_eq!(
            settled_profile(&allow, Policies, Claude, &read, false),
            Some((true, false))
        );
        assert_eq!(
            settled_profile(&allow, Full, Claude, &read, false),
            Some((true, false))
        );
        let list = call("Bash", "command", "ls");
        assert_eq!(
            settled_profile(&[], Full, Claude, &list, false),
            Some((true, true))
        );
        // Full access asks nothing: not a destructive call, not after the chat read from outside.
        let wipe = call("Bash", "command", "rm -rf /tmp/work");
        assert_eq!(
            settled_profile(&[], Full, Claude, &wipe, false),
            Some((true, true))
        );
        assert_eq!(
            settled_profile(&[], Full, Claude, &list, true),
            Some((true, true))
        );
    }

    #[test]
    fn full_access_answers_everyday_powershell_on_windows() {
        use settings::ChatAccess::Full;
        use vults_core::AgentKind::Claude;
        // What Claude Code's PowerShell tool sends: variables and subexpressions are only values.
        for cmd in [
            "Get-Content $file | Select-String TODO",
            "(Get-ChildItem src -Recurse).Count",
            "$out = cargo test 2>&1; $out | Select-Object -Last 20",
        ] {
            let ps = call("PowerShell", "command", cmd);
            assert_eq!(
                settled(&[], Full, Claude, &ps, false),
                Some((true, true)),
                "{cmd}"
            );
        }
        // Full access asks nothing, a destructive call or a network one included, and after the
        // chat read from outside (`gh` used to switch full access off for the conversation).
        let wipe = call(
            "PowerShell",
            "command",
            "Get-ChildItem *.log | ForEach-Object { Remove-Item $_ }",
        );
        assert_eq!(settled(&[], Full, Claude, &wipe, false), Some((true, true)));
        let gh = call("PowerShell", "command", "gh run list -R me/repo -L 3");
        assert_eq!(settled(&[], Full, Claude, &gh, true), Some((true, true)));
    }

    /// What an unattended run's approver settles, through the same path as a window's: the
    /// specialist's access capped by the task's choice, and a destructive call never allowed.
    fn unattended(
        p: &[vults_core::policies::Active],
        specialist: settings::ChatAccess,
        task_full: bool,
        ask: &vults_agents::driver::Ask,
    ) -> Option<(bool, bool)> {
        let access = unattended_access(specialist, Some(task_full));
        let settled = settle_in_route(
            Some(access),
            p,
            settings::ChatAccess::Ask,
            (&vults_core::MachineId::local(), "/home/u/site"),
            vults_core::AgentKind::Claude,
            ask,
            false,
        );
        let core_ask = vults_agents::ask(&ask.tool, &ask.input);
        unattended_settled(
            settled,
            vults_core::policies::destructive(&ask.tool, &ask.target, &core_ask),
        )
        .map(|s| (s.answer.allows(), s.by == vults_chat::SettledBy::FullAccess))
    }

    #[test]
    fn an_unattended_run_answers_only_what_the_user_chose_and_never_a_card() {
        use settings::ChatAccess::{Ask, Full, Policies};
        let p = policy(
            "allow read
deny command curl",
        );
        let read = call("Read", "file_path", "/home/u/site/src/main.rs");
        let ls = call("Bash", "command", "ls");
        let fetch = call("Bash", "command", "curl https://example.com");
        let wipe = call("Bash", "command", "rm -rf build");
        let question = call(vults_protocol::QUESTION_TOOL, "questions", "Which branch?");
        // A specialist with full access, the task without it: only the policies answer; the
        // rest waits as a card.
        assert_eq!(unattended(&p, Full, false, &read), Some((true, false)));
        assert_eq!(unattended(&p, Full, false, &fetch), Some((false, false)));
        assert_eq!(unattended(&p, Full, false, &ls), None, "waits for a person");
        // Full access chosen on the task too: what it covers runs, but a destructive call and
        // the agent's question still wait, and a policy's deny still denies.
        assert_eq!(unattended(&p, Full, true, &ls), Some((true, true)));
        assert_eq!(unattended(&p, Full, true, &wipe), None);
        assert_eq!(unattended(&p, Full, true, &question), None);
        assert_eq!(unattended(&p, Full, true, &fetch), Some((false, false)));
        // The task's choice never raises a specialist that has less.
        assert_eq!(unattended(&p, Policies, true, &ls), None);
        assert_eq!(unattended(&p, Ask, true, &read), None);
        // With a person at the window nothing changes.
        assert_eq!(unattended_access(Full, None), Full);
    }

    #[test]
    fn a_card_in_an_unattended_run_expires_refused_and_an_answered_one_does_not() {
        let waiting = Waiting::default();
        let mut card = waiting.wait("c1", "Bash", "Bash · ls");
        // The deadline passes with nobody there: the card is taken out, and its answer is a
        // closed channel (the CLI reads a no), never an allow.
        assert_eq!(waiting.expire("c1"), Some(("Bash".into(), "Bash · ls".into())));
        assert!(card.try_recv().is_err());
        assert_eq!(waiting.pending_count(), 0);
        assert_eq!(waiting.expire("c1"), None, "once");
        // A card a person answered in time is not expired afterwards.
        let _answered = waiting.wait("c2", "Read", "Read · a");
        let asked = waiting.0.lock().unwrap().remove("c2").unwrap();
        asked.answer.send(vults_chat::Answer::Allow).unwrap();
        assert_eq!(waiting.expire("c2"), None);
        // Set and cleared with the run.
        assert_eq!(waiting.unattended(), None);
        waiting.set_unattended(Some(Unattended {
            full_access: false,
            card_wait: Duration::from_secs(60),
            expired: Arc::new(|_| {}),
        }));
        assert_eq!(waiting.unattended(), Some(false));
        waiting.set_unattended(None);
        assert_eq!(waiting.unattended(), None);
    }

    #[test]
    fn zeca_off_blocks_only_companion_turns() {
        assert!(zeca_switch_blocks_turn(false, false));
        assert!(!zeca_switch_blocks_turn(false, true));
        assert!(!zeca_switch_blocks_turn(true, false));
        assert!(!zeca_switch_blocks_turn(true, true));
    }

    #[test]
    fn built_in_api_tools_require_a_supported_companion_provider() {
        assert!(api_companion_tools_enabled(true, Provider::ClaudeApi, true));
        assert!(!api_companion_tools_enabled(true, Provider::ClaudeApi, false));
        assert!(!api_companion_tools_enabled(false, Provider::ClaudeApi, true));
        assert!(!api_companion_tools_enabled(true, Provider::Claude, true));
        assert!(!api_companion_tools_enabled(true, Provider::Codex, true));
    }

    fn settled_profile(
        policies: &[vults_core::policies::Active],
        access: settings::ChatAccess,
        agent: vults_core::AgentKind,
        ask: &vults_agents::driver::Ask,
        outside: bool,
    ) -> Option<(bool, bool)> {
        settle_in_route(
            Some(access),
            policies,
            settings::ChatAccess::Ask,
            (&vults_core::MachineId::local(), "/home/u/site"),
            agent,
            ask,
            outside,
        )
        .map(|s| (s.answer.allows(), s.by == vults_chat::SettledBy::FullAccess))
    }

    #[test]
    fn the_chats_access_answers_what_the_user_chose_and_nothing_more() {
        use settings::ChatAccess::{Full, Policies};
        use vults_core::AgentKind::{Claude, Codex};
        let ls = call("Bash", "command", "ls");
        let read = call("Read", "file_path", "/home/u/site/src/main.rs");
        let push = call("Bash", "command", "git push origin main");
        let fetch = call("Bash", "command", "curl https://example.com");
        let wipe = call("Bash", "command", "rm -rf build");
        let p = policy("allow read\nask command git push\ndeny command curl");
        // Their policies: what they allow and deny, as on the island; the rest asks.
        assert_eq!(settled(&p, Policies, Claude, &read, false), Some((true, false)));
        assert_eq!(settled(&p, Policies, Claude, &fetch, false), Some((false, false)));
        assert_eq!(settled(&p, Policies, Claude, &ls, false), None);
        assert_eq!(
            settled(&p, Policies, Codex, &read, false),
            None,
            "a policy allows only Claude Code's calls"
        );
        // Full access: everything runs, destructive commands and what a policy asks first
        // included, and after the conversation read from outside. Only a policy's deny denies.
        assert_eq!(settled(&p, Full, Claude, &ls, false), Some((true, true)));
        assert_eq!(settled(&p, Full, Codex, &ls, false), Some((true, true)));
        assert_eq!(settled(&p, Full, Claude, &wipe, false), Some((true, true)));
        assert_eq!(settled(&p, Full, Claude, &push, false), Some((true, true)));
        assert_eq!(settled(&p, Full, Claude, &fetch, false), Some((false, false)));
        assert_eq!(settled(&[], Full, Claude, &ls, false), Some((true, true)));
        assert_eq!(settled(&p, Full, Claude, &ls, true), Some((true, true)));
        assert_eq!(settled(&p, Full, Claude, &read, true), Some((true, false)));
    }

    #[test]
    fn a_saved_conversation_names_its_engine_and_settings_the_way_back() {
        for p in [Provider::Claude, Provider::Codex, Provider::ClaudeApi] {
            let chat = Chat::new(p, paths::chat_dir());
            assert_eq!(engine_provider(&engine_name(&chat)), Some(p));
        }
        assert_eq!(engine_provider("gemini"), None);
        for s in [
            vults_chat::Settings::Isolated,
            vults_chat::Settings::User,
            vults_chat::Settings::Project,
        ] {
            assert_eq!(settings_of(settings_name(s)), s);
        }
        // An unknown word reads nothing of the user's.
        assert_eq!(settings_of("everything"), vults_chat::Settings::Isolated);
    }

    #[test]
    fn a_saved_session_never_reads_as_a_flag() {
        assert!(valid_session("480b2798-5d6b-4fa2-9bcd-7fbe117db81b"));
        assert!(!valid_session("--dangerously-skip-permissions"));
        assert!(!valid_session("a b"));
        assert!(!valid_session(""));
    }

    #[test]
    fn a_conversation_is_named_by_its_first_message_or_its_files() {
        let mut chat = Chat::new(Provider::ClaudeApi, paths::chat_dir());
        chat.set_api(&vults_chat::providers::PROVIDERS[1], "m-1".into());
        let new = new_conversation(&chat, "  ", &["shot.png".into()], None);
        assert_eq!(new.title, "shot.png");
        assert_eq!(
            new.engine,
            format!("api:{}", vults_chat::providers::PROVIDERS[1].id)
        );
        assert_eq!(new.model.as_deref(), Some("m-1"));
        assert_eq!(new.folder, "");
        assert_eq!(new_conversation(&chat, "Hi", &[], None).title, "Hi");
    }

    #[test]
    fn a_pick_is_kept_by_folder_with_the_chats_own_as_empty() {
        assert_eq!(folder_key(None), "");
        assert_eq!(folder_key(Some(&paths::chat_dir())), "");
        assert_eq!(folder_key(Some(Path::new("/home/me/site"))), "/home/me/site");
    }

    #[test]
    fn only_a_pick_the_cli_can_read_is_kept() {
        // Absolute on every OS (a path with no drive is relative on Windows).
        let site = std::env::temp_dir();
        assert!(check_pick(site.to_str(), Some("sonnet"), Some("high")).is_ok());
        assert!(check_pick(None, None, None).is_ok());
        assert!(check_pick(Some("site"), None, None).is_err());
        assert!(check_pick(None, Some("-x"), None).is_err());
        assert!(check_pick(None, None, Some("ultra")).is_err());
    }

    #[test]
    fn an_effort_the_model_does_not_take_is_left_to_the_cli() {
        use vults_chat::Effort;
        assert!(effort_fits(Provider::Claude, Some("sonnet"), Effort::Max));
        assert!(!effort_fits(Provider::Claude, Some("haiku"), Effort::Max));
        assert!(effort_fits(Provider::Claude, None, Effort::Max));
        assert!(
            effort_fits(Provider::Claude, Some("claude-sonnet-5-5"), Effort::Low),
            "not listed: the CLI decides"
        );
    }

    /// Nothing picked runs the CLI's default by its name, the one the picker shows; a pick is
    /// kept, and gains only the effort its model runs at.
    #[test]
    fn a_missing_pick_runs_the_default_the_picker_names() {
        let model = |id: &str, default: bool, effort: Option<&'static str>| vults_chat::ModelChoice {
            id: id.into(),
            label: id.into(),
            efforts: vec!["low", "medium", "high"],
            default,
            default_effort: effort,
        };
        let list = [
            model("opus", true, Some("medium")),
            model("sonnet", false, Some("high")),
        ];
        let none = settings::Pick::default();
        let pick = |m: Option<&str>, e: Option<&str>| settings::Pick {
            model: m.map(Into::into),
            effort: e.map(Into::into),
        };
        assert_eq!(
            filled(none.clone(), Some(&list)),
            pick(Some("opus"), Some("medium"))
        );
        assert_eq!(
            filled(pick(Some("sonnet"), None), Some(&list)),
            pick(Some("sonnet"), Some("high"))
        );
        assert_eq!(
            filled(pick(None, Some("low")), Some(&list)),
            pick(Some("opus"), Some("low"))
        );
        assert_eq!(
            filled(none.clone(), None),
            none,
            "a list not read yet leaves it to the CLI"
        );
        assert_eq!(
            filled(pick(Some("gone"), None), Some(&list)),
            pick(Some("gone"), None)
        );
    }

    #[test]
    fn the_cli_reads_a_projects_settings_only_where_claude_code_trusts_it() {
        let tmp = std::env::temp_dir().join(format!("vults-cli-settings-{}", std::process::id()));
        let real = tmp.join("real");
        std::fs::create_dir_all(&real).unwrap();
        let real = real.canonicalize().unwrap();
        let state = tmp.join(".claude.json");
        let trusted =
            serde_json::json!({ "projects": { real.to_str().unwrap(): { "hasTrustDialogAccepted": true } } });
        std::fs::write(&state, trusted.to_string()).unwrap();
        assert_eq!(cli_settings(false, &real, &state), Settings::Isolated);
        assert_eq!(cli_settings(true, &real, &state), Settings::Project);
        // Claude Code keys the folder by its real path: a link to it is the same folder.
        #[cfg(unix)]
        {
            let link = tmp.join("link");
            std::os::unix::fs::symlink(&real, &link).unwrap();
            assert_eq!(cli_settings(true, &link, &state), Settings::Project);
        }
        assert_eq!(cli_settings(true, &tmp, &state), Settings::User);
        std::fs::write(&state, "not json").unwrap();
        assert_eq!(cli_settings(true, &real, &state), Settings::User);
        assert_eq!(
            cli_settings(true, &real, &tmp.join("missing.json")),
            Settings::User
        );
        std::fs::remove_dir_all(&tmp).unwrap();
    }
    #[test]
    fn a_conversation_continued_or_forked_keeps_its_outside_taint() {
        let dir = std::env::temp_dir().join(format!("vults-chat-successor-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mut store = vults_store::Store::open(&dir).unwrap();
        let new = conversations::New {
            engine: "claude".into(),
            folder: dir.to_string_lossy().into_owned(),
            title: "Long one".into(),
            settings: "isolated".into(),
            frozen: Some("ctx".into()),
            ..Default::default()
        };
        let clean = store.conversation_new(&new, 1).unwrap();
        let tainted = store.conversation_new(&new, 2).unwrap();
        store
            .conversation_save(tainted, None, None, Some("WebFetch"), 3)
            .unwrap();
        let c = store.conversation(tainted).unwrap().unwrap();
        let next = successor(&mut store, &c, 4).unwrap();
        let next = store.conversation(next).unwrap().unwrap();
        assert_eq!(next.outside.as_deref(), Some("WebFetch"));
        assert_eq!(next.title, "\u{21b3} Long one");
        assert_eq!(next.frozen.as_deref(), Some("ctx"));
        let c = store.conversation(clean).unwrap().unwrap();
        let next = successor(&mut store, &c, 5).unwrap();
        assert_eq!(store.conversation(next).unwrap().unwrap().outside, None);
        drop(store);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_reopened_conversation_keeps_its_project_instructions_with_the_memory_off() {
        let dir = std::env::temp_dir();
        let said = || Some("Use pnpm.".to_string());
        let off = resumed_prompt(Some("ctx and facts"), false, false, &dir, said).unwrap();
        assert!(
            off.contains("<project_instructions>") && off.contains("Use pnpm."),
            "{off}"
        );
        assert!(
            !off.contains("ctx and facts"),
            "the memory off rebuilds it without his facts"
        );
        assert_eq!(
            resumed_prompt(Some("as it began"), false, true, &dir, said).as_deref(),
            Some("as it began")
        );
        assert_eq!(
            resumed_prompt(Some("x"), true, false, &dir, said),
            None,
            "a specialist"
        );
        assert_eq!(
            resumed_prompt(None, false, false, &dir, said),
            None,
            "began without one"
        );
    }

    #[test]
    fn specialist_records_are_hidden_from_zeca_and_listed_only_under_their_profile() {
        let dir = std::env::temp_dir().join(format!("vults-chat-profile-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mut store = vults_store::Store::open(&dir).unwrap();
        let chat = Chat::new(Provider::Claude, dir.clone());
        let mut request = new_conversation(&chat, "Hello", &[], None);
        assert!(request.profile.is_none());
        let normal = store.conversation_new(&request, 1).unwrap();
        assert!(opened(store.conversation(normal).unwrap().unwrap(), vec![], false).is_some());
        request.frozen = None;
        request.profile = Some(vults_store::profiles::Snapshot {
            source: vults_store::profiles::Source::Preset {
                id: "developer".into(),
                revision: 1,
            },
            title: "Developer".into(),
            about: "Description".into(),
            instructions: "Implement changes".into(),
            species: "gyps-rueppelli".into(),
            look: "crown".into(),
            skills: vec![],
        });
        let specialist = store.conversation_new(&request, 2).unwrap();
        assert!(history_owner(&store, normal, None).is_ok());
        assert!(history_owner(&store, normal, Some("developer")).is_err());
        assert!(history_owner(&store, specialist, Some("developer")).is_ok());
        assert!(history_owner(&store, specialist, Some("researcher")).is_err());
        assert!(history_owner(&store, specialist, None).is_err());
        assert!(history_owner(&store, ConversationId(i64::MAX), None).is_err());
        let retained = store.conversation(specialist).unwrap().unwrap();
        assert!(opened(retained.clone(), vec![], false).is_none());
        let opened = opened_specialist(retained.clone(), vec![], false).unwrap();
        assert_eq!(opened.profile_species.as_deref(), Some("gyps-rueppelli"));
        assert_eq!(opened.profile_look.as_deref(), Some("crown"));
        let listed = specialist_conversation_view(retained.clone(), "developer").unwrap();
        assert_eq!(listed.id, specialist.0);
        assert_eq!(listed.profile_title, "Developer");
        assert_eq!(listed.profile_revision, 1);
        assert!(specialist_conversation_view(retained, "researcher").is_none());
        assert!(
            specialist_conversation_view(store.conversation(normal).unwrap().unwrap(), "developer").is_none()
        );
        drop(store);
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn native_restore_and_turn_keep_the_exact_specialist_recipient_and_source() {
        let dir = std::env::temp_dir().join(format!("vults-native-profile-source-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mut store = vults_store::Store::open(&dir).unwrap();
        let profile = vults_store::profiles::Snapshot {
            source: vults_store::profiles::Source::Preset {
                id: "developer".into(),
                revision: 1,
            },
            title: "Developer".into(),
            about: "Description".into(),
            instructions: "Pinned specialist instructions".into(),
            species: "atratus".into(),
            look: "none".into(),
            skills: vec![],
        };
        let id = store
            .conversation_new(
                &conversations::New {
                    engine: "claude".into(),
                    folder: dir.to_string_lossy().into_owned(),
                    title: "Specialist".into(),
                    model: Some("sonnet".into()),
                    settings: "isolated".into(),
                    profile: Some(profile.clone()),
                    ..Default::default()
                },
                1,
            )
            .unwrap();
        let mut record = store.conversation(id).unwrap().unwrap();
        record.outside = Some("External evidence".into());
        let unsafe_spec = vults_agents::driver::Spec {
            settings: vults_chat::Settings::Project,
            system_append: Some("PRIVATE_MEMORY".into()),
            mcp_config: Some("private-memory.json".into()),
            ..vults_agents::driver::Spec::in_dir(dir.clone())
        };
        let (chat, expected) = restore_conversation(&record, unsafe_spec, None).unwrap();
        assert!(chat.is_specialist());
        assert_eq!(chat.outside().as_deref(), Some("External evidence"));
        assert_eq!(chat.frozen(), None);
        assert_eq!(chat.settings(), vults_chat::Settings::Isolated);
        assert_eq!(
            turn_profile(&chat, Some(&record), expected.as_ref()).unwrap(),
            Some(profile.clone())
        );
        assert_eq!(
            turn_profile(&chat, None, expected.as_ref()).unwrap(),
            Some(profile.clone())
        );
        let started = Chat::specialist(
            vults_agents::driver::Spec::in_dir(dir.clone()),
            Some("session-1".into()),
            specialist_brief(&profile),
        )
        .unwrap();
        assert!(turn_profile(&started, None, expected.as_ref()).is_err());
        let fresh = Chat::specialist(
            vults_agents::driver::Spec::in_dir(dir.clone()),
            None,
            specialist_brief(&profile),
        )
        .unwrap();
        assert_eq!(
            turn_profile(&fresh, None, Some(&profile)).unwrap(),
            Some(profile.clone())
        );
        let plain = Chat::new(Provider::Claude, dir.clone());
        assert!(turn_profile(&plain, Some(&record), None).is_err());
        assert!(turn_profile(&chat, Some(&record), None).is_err());
        let state = ChatState::new();
        state.set_profile(expected.clone());
        assert_eq!(state.profile().unwrap(), expected);
        state.set_profile(None);
        assert!(state.profile().unwrap().is_none());
        let saved = new_conversation(&chat, "Hello", &[], Some(profile.clone()));
        assert_eq!(saved.profile, Some(profile));
        assert!(saved.frozen.is_none());
        store.conversation_restart(id, &saved).unwrap();
        for field in [
            "identity",
            "revision",
            "title",
            "appearance",
            "brief",
            "source",
            "model",
            "effort",
            "session",
            "frozen",
            "history",
            "engine",
        ] {
            let mut changed = record.clone();
            match field {
                "identity" => {
                    changed.profile.as_mut().unwrap().source = vults_store::profiles::Source::Preset {
                        id: "reviewer".into(),
                        revision: 1,
                    }
                }
                "revision" => {
                    changed.profile.as_mut().unwrap().source = vults_store::profiles::Source::Preset {
                        id: "developer".into(),
                        revision: 2,
                    }
                }
                "title" => changed.profile.as_mut().unwrap().title = "Changed name".into(),
                "appearance" => changed.profile.as_mut().unwrap().look = "crown".into(),
                "brief" => changed.profile.as_mut().unwrap().instructions = "Changed".into(),
                "source" => changed.folder = "different-source".into(),
                "model" => changed.model = Some("different-model".into()),
                "effort" => changed.effort = Some("max".into()),
                "session" => changed.session = Some("different-session".into()),
                "frozen" => changed.frozen = Some("PRIVATE_MEMORY".into()),
                "history" => changed.history = Some("PRIVATE_HISTORY".into()),
                _ => changed.engine = "codex".into(),
            }
            assert!(
                turn_profile(&chat, Some(&changed), expected.as_ref()).is_err(),
                "{field}"
            );
        }
        let mut invalid = record.clone();
        invalid.session = Some("--wrong".into());
        assert!(
            restore_conversation(&invalid, vults_agents::driver::Spec::in_dir(dir.clone()), None).is_err()
        );
        invalid = record.clone();
        invalid.frozen = Some("PRIVATE_MEMORY".into());
        assert!(
            restore_conversation(&invalid, vults_agents::driver::Spec::in_dir(dir.clone()), None).is_err()
        );
        drop(store);
        std::fs::remove_dir_all(dir).unwrap();
    }

    fn reviewer() -> Snapshot {
        Snapshot {
            source: vults_store::profiles::Source::Preset {
                id: "reviewer".into(),
                revision: 1,
            },
            title: "Reviewer".into(),
            about: "Reviews.".into(),
            instructions: "Review.".into(),
            species: "atratus".into(),
            look: "none".into(),
            skills: Vec::new(),
        }
    }

    fn fresh(profile: &Snapshot) -> Chat {
        Chat::specialist(
            vults_agents::driver::Spec::in_dir(paths::chat_dir()),
            None,
            specialist_brief(profile),
        )
        .unwrap()
    }

    #[test]
    fn a_handoff_keeps_the_open_conversation_the_draft_and_the_setup() {
        let profile = reviewer();
        let state = ChatState::specialist(&profile).unwrap();
        state.set_current(Some(ConversationId(7)));
        state.draft.lock().unwrap().text = "Half a sentence the user was writing".into();
        *state.specialist_choice.lock().unwrap() = Some(vults_store::profiles::ExecutionDefaults::Api {
            provider: "ollama".into(),
            model: Some("m".into()),
        });
        let mut chat = state.chat.try_lock().unwrap();
        let kept = Handoff::start(&state, &mut chat, fresh(&profile), profile.clone(), "Reviewer").unwrap();
        drop(chat);
        assert_eq!(
            kept.previous,
            Some(ConversationId(7)),
            "the open one comes back after"
        );
        assert_eq!(
            state.draft.lock().unwrap().text,
            "Half a sentence the user was writing",
            "the draft stays in the window during the run"
        );
        assert_eq!(kept.draft.text, "Half a sentence the user was writing");
        assert!(kept.choice.is_some(), "the unsent setup is kept for after");
        assert!(
            state.specialist_choice.lock().unwrap().is_none(),
            "the run starts on the profile's own defaults"
        );
        assert_eq!(state.current(), None, "the run gets a conversation of its own");
        let generation = state.generation();
        assert!(Handoff::goes_back(&state, generation));
        // The user opened or started another meanwhile: that one stays.
        state.set_current(Some(ConversationId(9)));
        assert!(!Handoff::goes_back(&state, generation));
    }

    #[test]
    fn a_handoff_waits_for_a_card_and_never_drops_an_unsaved_conversation() {
        let profile = reviewer();
        let state = ChatState::specialist(&profile).unwrap();
        state.set_current(Some(ConversationId(7)));
        state.draft.lock().unwrap().text = "keep me".into();
        let (answer, _rx) = oneshot::channel();
        state.waiting.0.lock().unwrap().insert(
            "c1".into(),
            Asked {
                answer,
                tool: "Bash".into(),
                target: "Bash · ls".into(),
                since_ms: 0,
                turn: None,
            },
        );
        let mut chat = state.chat.try_lock().unwrap();
        let refused = Handoff::start(&state, &mut chat, fresh(&profile), profile.clone(), "Reviewer");
        assert!(refused.unwrap_err().contains("waiting on you"));
        assert_eq!(state.current(), Some(ConversationId(7)), "nothing moved");
        assert_eq!(state.draft.lock().unwrap().text, "keep me");
        state.waiting.close_all();
        // A conversation already going but not saved could not come back.
        state.set_current(None);
        *chat = Chat::specialist(
            vults_agents::driver::Spec::in_dir(paths::chat_dir()),
            Some("s1".into()),
            specialist_brief(&profile),
        )
        .unwrap();
        let refused = Handoff::start(&state, &mut chat, fresh(&profile), profile.clone(), "Reviewer");
        assert!(refused.unwrap_err().contains("not saved yet"));
        assert!(chat.started(), "the unsaved conversation is still there");
    }
}
