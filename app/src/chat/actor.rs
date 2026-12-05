//! Conversation identity (`ActorId`), consolidated `SessionSlot`, and host registries.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use tauri::{AppHandle, Manager};
use tokio::sync::{Mutex, oneshot};
use vults_chat::{Chat, Provider};
use vults_store::conversations::ConversationId;
use vults_store::profiles::Snapshot;

use crate::paths;

use super::routing::{Sync, replying, sync};
use super::specialist_defaults::{profile_access_key, specialist_brief};
use super::waiting::{Waiting, WaitingView};

/// Which conversation owner a command, state slot, or snapshot belongs to.
#[derive(Debug, Clone, PartialEq, Eq, Hash, serde::Serialize, serde::Deserialize)]
#[serde(tag = "kind", content = "profile", rename_all = "lowercase")]
pub enum ActorId {
    Zeca,
    Specialist(String),
}

impl ActorId {
    pub(crate) fn subject(&self) -> &str {
        match self {
            Self::Zeca => "zeca",
            Self::Specialist(profile) => profile,
        }
    }
}

/// The running turn's handle for words sent mid-turn (X7).
#[derive(Clone)]
pub(crate) struct Steer(pub(crate) Arc<dyn vults_agents::driver::Interrupter>);

impl std::fmt::Debug for Steer {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Steer")
    }
}

/// One conversation at a time; a turn holds `chat` until it ends. Permissions the turn is
/// waiting on live outside that lock, and synchronous metadata/projection lives in `slot`.
#[derive(Debug, Clone)]
pub struct ChatState(pub(crate) Arc<ChatInner>);

#[derive(Debug)]
pub struct ChatInner {
    pub(crate) chat: Mutex<Chat>,
    pub(crate) waiting: Arc<Waiting>,
    pub(crate) slot: std::sync::Mutex<SessionSlot>,
}

impl std::ops::Deref for ChatState {
    type Target = ChatInner;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

/// All synchronous metadata and projection state for one conversation slot, updated under one lock
/// with a monotonic `seq` bumped on every mutation.
#[derive(Debug)]
pub(crate) struct SessionSlot {
    pub(crate) actor: ActorId,
    pub(crate) seq: u64,
    pub(crate) generation: u32,
    /// Stops the turn running now, if one is.
    pub(crate) stop: Option<oneshot::Sender<()>>,
    /// Steers the turn running now (X7): more words its engine reads before its next step.
    pub(crate) steer: Option<Steer>,
    /// The saved conversation the chat is in; none until its first message.
    pub(crate) current: Option<ConversationId>,
    /// Pinned recipient, changed under the conversation lock alongside the runtime.
    pub(crate) profile: Option<Snapshot>,
    /// An unsent conversation may override the profile defaults without changing its revision.
    pub(crate) specialist_choice: Option<vults_store::profiles::ExecutionDefaults>,
    /// What a window opening now must show, read without waiting on a turn (which holds `chat`).
    pub(crate) live: Live,
    /// Unsent composer state, shared by the island and disposable Nest, never saved to disk.
    pub(crate) draft: Draft,
}

impl SessionSlot {
    pub(crate) fn new(actor: ActorId) -> Self {
        Self {
            actor,
            seq: 0,
            generation: 1,
            stop: None,
            steer: None,
            current: None,
            profile: None,
            specialist_choice: None,
            live: Live::default(),
            draft: Draft::default(),
        }
    }

    pub(crate) fn bump_seq(&mut self) -> u64 {
        self.seq = self.seq.saturating_add(1);
        self.seq
    }

    pub(crate) fn check_generation(&self, expected: u32) -> Result<(), String> {
        if self.generation != expected {
            return Err("The conversation changed before sending. Review your draft and try again.".into());
        }
        Ok(())
    }

    pub(crate) fn set_current(&mut self, id: Option<ConversationId>) {
        self.current = id;
        self.draft = Draft::default();
        self.specialist_choice = None;
        self.generation = self.generation.saturating_add(1);
        self.bump_seq();
    }

    pub(crate) fn take_queued(&mut self, generation: u32) -> Result<Option<(Queued, Draft)>, String> {
        self.check_generation(generation)?;
        if self.draft.queued.is_empty() {
            return Ok(None);
        }
        let next = self.draft.queued.remove(0);
        let draft = self.draft.clone();
        self.bump_seq();
        Ok(Some((next, draft)))
    }
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpecialistProfileView {
    pub title: String,
    pub revision: u32,
    pub species: String,
    pub look: String,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationSnapshot {
    pub actor: ActorId,
    pub seq: u64,
    pub generation: u32,
    pub current: Option<i64>,
    pub busy: bool,
    pub tools: bool,
    pub started: bool,
    pub partial: String,
    pub activity: vults_chat::activity::Activity,
    pub waiting: Vec<WaitingView>,
    pub draft: Draft,
    pub choice: Option<vults_store::profiles::ExecutionDefaults>,
    pub profile: Option<SpecialistProfileView>,
}

#[derive(Debug, Default)]
pub struct SpecialistChatState(
    /// Each profile's front.
    pub(crate) std::sync::Mutex<HashMap<String, ChatState>>,
    /// Conversations replying behind their profile's front (specialist_behind).
    pub(crate) std::sync::Mutex<Vec<(String, ChatState)>>,
);

impl SpecialistChatState {
    pub(crate) fn runtime(&self, profile: &str, snapshot: &Snapshot) -> Result<ChatState, String> {
        let mut runtimes = self.0.lock().map_err(|_| "Specialist Chat is busy.")?;
        if let Some(state) = runtimes.get(profile) {
            return Ok(state.clone());
        }
        let state = ChatState::specialist(snapshot)?;
        runtimes.insert(profile.to_owned(), state.clone());
        Ok(state)
    }

    pub(crate) fn existing(&self, profile: &str) -> Result<Option<ChatState>, String> {
        self.0
            .lock()
            .map(|runtimes| runtimes.get(profile).cloned())
            .map_err(|_| "Specialist Chat is busy.".into())
    }

    pub(crate) fn pending_count(&self) -> usize {
        self.all().iter().map(|state| state.waiting.pending_count()).sum()
    }
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct Draft {
    pub(crate) text: String,
    pub(crate) files: Vec<String>,
    pub(crate) folder: Option<String>,
    pub(crate) provider: Option<Provider>,
    #[serde(default)]
    pub(crate) mentions: Vec<crate::mentions::Mention>,
    /// Per-turn Plan mode toggle preserved across Quick/Nest drafts.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub(crate) plan_mode: bool,
    /// Messages written while a turn ran, in order: kept with the draft so leaving a window or
    /// opening the other keeps them, and taken one at a time (`chat_take_queued`) so only one
    /// window sends each.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub(crate) queued: Vec<Queued>,
}

/// A message waiting for the turn that runs to end.
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct Queued {
    pub(crate) text: String,
    #[serde(default)]
    pub(crate) files: Vec<String>,
    #[serde(default)]
    pub(crate) mentions: Vec<crate::mentions::Mention>,
    /// Per-turn Plan mode toggle preserved across Quick/Nest drafts.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub(crate) plan_mode: bool,
}

impl Draft {
    #[cfg(any(target_os = "linux", windows))]
    pub(crate) fn has_content(&self) -> bool {
        !self.text.trim().is_empty() || !self.files.is_empty() || !self.mentions.is_empty()
    }

    pub(crate) fn validate(&self) -> Result<(), String> {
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

#[derive(serde::Serialize)]
pub struct DraftView {
    #[serde(flatten)]
    pub(crate) draft: Draft,
    pub(crate) generation: u32,
}

#[derive(serde::Serialize)]
pub struct Reset {
    pub(crate) provider: Provider,
    pub(crate) generation: u32,
}

#[tauri::command]
pub fn chat_draft(host: tauri::State<'_, ChatHost>) -> Result<DraftView, String> {
    let state = host.front();
    state.read_slot(|slot| DraftView {
        draft: slot.draft.clone(),
        generation: slot.generation,
    })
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
    state.try_mutate_slot(|slot| {
        slot.check_generation(generation)?;
        slot.draft = draft.clone();
        Ok(())
    })?;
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
    let taken = state
        .slot
        .lock()
        .map_err(|e| e.to_string())?
        .take_queued(generation)?;
    let Some((next, draft)) = taken else {
        return Ok(None);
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
pub(crate) struct Live {
    /// A turn runs.
    pub(crate) busy: bool,
    pub(crate) tools: bool,
    pub(crate) activity: vults_chat::activity::Activity,
    pub(crate) permissions: HashMap<String, vults_chat::Detail>,
    pub(crate) started: bool,
    /// The turn's message and what Zeca has said in it so far: not saved until the turn ends.
    pub(crate) sent: Option<(String, Vec<String>)>,
    pub(crate) text: String,
    /// What the turn's cards say the conversation read from outside (Z8), for cards rebuilt there.
    pub(crate) outside: Option<String>,
    /// The turn in the order it happened: each stretch of activity and the words after it, saved
    /// as such so a conversation reopens as it ran.
    pub(crate) segments: Vec<(vults_chat::activity::Activity, String)>,
    /// Where the running turn works, for the guard against two turns in one checkout.
    pub(crate) folder: Option<PathBuf>,
}

impl Live {
    /// Activity, after words: a new stretch starts.
    pub(crate) fn note(&mut self, event: &vults_chat::activity::Event) {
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

    pub(crate) fn say(&mut self, text: &str) {
        self.text.push_str(text);
        match self.segments.last_mut() {
            Some((_, said)) => said.push_str(text),
            None => self.segments.push((Default::default(), text.to_string())),
        }
    }

    /// What the turn saves, in order: `activity` lines (as history JSON) and `zeca` lines.
    pub(crate) fn lines(&self) -> Vec<(&'static str, String)> {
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

/// Zeca's chat: the conversation in front, which the windows show, and those whose turn goes on
/// behind it after the user opened another (R7). Each is its own [`ChatState`], as a specialist's.
#[derive(Debug)]
pub struct ChatHost {
    pub(crate) front: std::sync::Mutex<ChatState>,
    pub(crate) behind: std::sync::Mutex<Vec<ChatState>>,
}

impl Default for ChatHost {
    fn default() -> Self {
        Self::new()
    }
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
    pub(crate) fn ready(&self, generation: u32) -> Result<ChatState, String> {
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
    pub(crate) fn bring(&self, id: ConversationId) -> Option<ChatState> {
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
    pub(crate) fn settle(&self, state: &ChatState) {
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

/// The saved conversations whose reply goes on behind the one shown (R7), for Recent's mark.
#[tauri::command]
pub fn chat_running(host: tauri::State<'_, ChatHost>) -> Vec<i64> {
    host.running().into_iter().map(|c| c.0).collect()
}

impl Default for ChatState {
    fn default() -> Self {
        Self::new()
    }
}

impl ChatState {
    pub fn new() -> Self {
        Self::new_with_actor(ActorId::Zeca)
    }

    pub(crate) fn new_with_actor(actor: ActorId) -> Self {
        Self(Arc::new(ChatInner {
            chat: Mutex::new(Chat::new(Provider::Claude, paths::chat_dir())),
            waiting: Arc::default(),
            slot: std::sync::Mutex::new(SessionSlot::new(actor)),
        }))
    }

    pub(crate) fn specialist(profile: &Snapshot) -> Result<Self, String> {
        let key = profile_access_key(profile);
        let state = Self::new_with_actor(ActorId::Specialist(key));
        let dir = paths::chat_dir();
        let spec = vults_agents::driver::Spec::in_dir(dir);
        *state.chat.try_lock().map_err(|_| "Specialist Chat is busy.")? =
            Chat::specialist(spec, None, specialist_brief(profile))?;
        state.set_profile(Some(profile.clone()));
        Ok(state)
    }

    pub(crate) fn read_slot<R>(&self, f: impl FnOnce(&SessionSlot) -> R) -> Result<R, String> {
        let slot = self.slot.lock().map_err(|_| "Chat is busy.")?;
        Ok(f(&slot))
    }

    pub(crate) fn mutate_slot<R>(&self, f: impl FnOnce(&mut SessionSlot) -> R) -> Result<R, String> {
        let mut slot = self.slot.lock().map_err(|_| "Chat is busy.")?;
        let out = f(&mut slot);
        slot.bump_seq();
        Ok(out)
    }

    pub(crate) fn try_mutate_slot<R>(
        &self,
        f: impl FnOnce(&mut SessionSlot) -> Result<R, String>,
    ) -> Result<R, String> {
        let mut slot = self.slot.lock().map_err(|_| "Chat is busy.")?;
        let out = f(&mut slot)?;
        slot.bump_seq();
        Ok(out)
    }

    pub(crate) fn live(&self, change: impl FnOnce(&mut Live)) {
        let _ = self.mutate_slot(|slot| change(&mut slot.live));
    }

    pub(crate) fn current(&self) -> Option<ConversationId> {
        self.slot.lock().ok().and_then(|s| s.current)
    }

    /// The saved conversation it is in, by id, for code outside the chat (T7's resume).
    pub(crate) fn current_id(&self) -> Option<i64> {
        self.current().map(|c| c.0)
    }

    pub(crate) fn profile(&self) -> Result<Option<Snapshot>, String> {
        self.slot
            .lock()
            .map(|s| s.profile.clone())
            .map_err(|_| "The conversation recipient is unavailable.".into())
    }

    pub(crate) fn set_profile(&self, profile: Option<Snapshot>) {
        let _ = self.mutate_slot(|slot| {
            slot.profile = profile;
        });
    }

    pub(crate) fn generation(&self) -> u32 {
        self.slot.lock().map(|s| s.generation).unwrap_or(1)
    }

    pub(crate) fn check_generation(&self, expected: u32) -> Result<(), String> {
        self.slot
            .lock()
            .map_err(|_| "Chat is busy.".to_string())?
            .check_generation(expected)
    }

    pub(crate) fn navigation(&self, generation: u32) -> Result<tokio::sync::MutexGuard<'_, Chat>, String> {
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
        if chat.started()
            && super::models_ops::folder_key(folder.map(Path::new))
                != super::models_ops::folder_key(Some(chat.folder()))
        {
            return Err("The conversation changed before sending. Review your draft and try again.".into());
        }
        Ok(chat)
    }

    #[cfg(test)]
    pub(crate) fn actor(&self) -> ActorId {
        self.slot.lock().map(|s| s.actor.clone()).unwrap_or(ActorId::Zeca)
    }

    #[cfg(test)]
    pub(crate) fn seq(&self) -> u64 {
        self.slot.lock().map(|s| s.seq).unwrap_or(0)
    }

    #[cfg(test)]
    pub(crate) fn set_current(&self, id: Option<ConversationId>) {
        let _ = self.mutate_slot(|slot| {
            slot.current = id;
            slot.draft = Draft::default();
            slot.specialist_choice = None;
            slot.generation = slot.generation.saturating_add(1);
        });
    }

    pub(crate) fn set_saved(&self, id: Option<ConversationId>) {
        let _ = self.mutate_slot(|slot| {
            slot.current = id;
        });
    }
}

// A failed preflight must not leave a stop sender that can cancel a later turn.
pub(crate) struct TurnStop<'a>(pub(crate) &'a ChatState);
impl Drop for TurnStop<'_> {
    fn drop(&mut self) {
        let _ = self.0.mutate_slot(|slot| {
            slot.stop = None;
        });
    }
}
