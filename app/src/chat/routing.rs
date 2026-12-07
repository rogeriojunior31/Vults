//! Sync and delta routing, turn origin/preflight, and live folder tracking.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use tauri::{AppHandle, Emitter, Manager};
use vults_chat::{Chat, Delta, Provider};
use vults_store::profiles::Snapshot;

use crate::delegate::Delegated;
use crate::settings::SettingsState;

use super::actor::{ChatHost, ChatState, Draft, SpecialistChatState};
use super::history_ops::Opened;
use super::models_ops::folder_key;
use super::turn::send;
use super::waiting::ChatAnswer;

/// Said word for word when a turn would start in a checkout another turn works in: the chat offers
/// *Continue in a new worktree* on it.
pub(crate) const SHARED_CHECKOUT: &str = "Another conversation is working in this checkout. Wait for its reply to end, or continue in a new worktree.";

/// Every conversation with a live state, Zeca's and the specialists'.
pub(crate) fn every_state<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> Vec<ChatState> {
    let mut all = app.state::<ChatHost>().all();
    all.extend(app.state::<SpecialistChatState>().all());
    all
}

/// The folders where a conversation other than `except` has a turn running now.
pub(crate) fn busy_folders(states: &[ChatState], except: Option<&ChatState>) -> Vec<PathBuf> {
    states
        .iter()
        .filter(|s| except.is_none_or(|e| !Arc::ptr_eq(&s.0, &e.0)))
        .filter_map(|s| {
            s.read_slot(|slot| slot.live.busy.then(|| slot.live.folder.clone()).flatten())
                .ok()
                .flatten()
        })
        .collect()
}

/// Whether a turn runs in `folder` now, in any conversation: a worktree is not removed under it.
pub(crate) fn busy_in<R: tauri::Runtime>(app: &tauri::AppHandle<R>, folder: &Path) -> bool {
    busy_folders(&every_state(app), None)
        .iter()
        .any(|f| f.starts_with(folder))
}

pub(crate) fn replying(state: &ChatState) -> bool {
    state.read_slot(|slot| slot.live.busy).unwrap_or(false)
}

/// The conversation the windows show.
pub(crate) fn front<R: tauri::Runtime>(app: &AppHandle<R>) -> ChatState {
    app.state::<ChatHost>().front()
}

/// To both of the chat's windows: the island and the Nest (if it is open).
pub(crate) fn emit_chat<S: serde::Serialize + Clone>(app: &AppHandle, event: &str, payload: &S) {
    // Once, to every page: a page's `listen` takes events sent to any target, so one copy sent
    // to the island and one to the Nest reached each page twice (every word doubled).
    let _ = app.emit(event, payload.clone());
}

/// What one of the chat's windows did, for the other to show too (`chat-sync`): each window
/// skips its own.
#[derive(serde::Serialize, Clone)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub(crate) enum Sync {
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

pub(crate) fn sync(app: &AppHandle, s: Sync) {
    if !matches!(s, Sync::Draft { .. }) {
        crate::runtime::recheck(app);
    }
    emit_chat(app, "chat-sync", &s);
}

pub(crate) fn specialist_sync(app: &AppHandle, profile: &str, s: Sync) {
    if !matches!(s, Sync::Draft { .. }) {
        crate::runtime::recheck(app);
    }
    let payload = serde_json::json!({ "profile": profile, "sync": s });
    // Once, to every page: the island and the Nest each show the profile's conversation.
    let _ = app.emit("specialist-chat-sync", payload);
}

pub(crate) fn route_sync(app: &AppHandle, profile: Option<&str>, s: Sync) {
    if let Some(profile) = profile {
        specialist_sync(app, profile, s);
    } else {
        sync(app, s);
    }
}

pub(crate) fn route_delta(app: &AppHandle, state: &ChatState, profile: Option<&str>, delta: &Delta) {
    // A conversation replying behind the front: not the windows' chat, only its working mark.
    if profile.is_none() && !app.state::<ChatHost>().is_front(state) {
        let _ = app.emit(
            "chat-behind",
            serde_json::json!({ "conversation": state.current().map(|c| c.0), "waiting": matches!(delta, Delta::Permission { .. }) }),
        );
        return;
    }
    if let Some(profile) = profile
        && !app.state::<SpecialistChatState>().is_front(profile, state)
    {
        let _ = app.emit(
            "chat-behind",
            serde_json::json!({ "profile": profile, "conversation": state.current().map(|c| c.0), "waiting": matches!(delta, Delta::Permission { .. }) }),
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

pub(crate) enum Origin {
    Window(String, u32),
    SpecialistWindow(String, u32, String),
    /// *Continue* sent by T7's resume when a usage limit reset, at the conversation's generation;
    /// a specialist's carries its profile, as its window's turns do.
    Resume(u32, Option<String>),
    /// A task Zeca handed to a specialist after the user's click (X11): a specialist's turn like
    /// one sent from its window, its reply kept for Zeca.
    Delegated(u32, String, Arc<std::sync::Mutex<Option<Delegated>>>),
    /// A scheduled task Zeca runs (S6), behind the windows as a resume is, its reply kept for
    /// the task's run.
    Scheduled(u32, Arc<std::sync::Mutex<Option<Delegated>>>),
    #[cfg(any(target_os = "linux", windows))]
    Voice(crate::dictation::worker::Ticket, u32),
}

impl Origin {
    pub(crate) fn label(&self) -> &str {
        match self {
            Self::Window(label, _) | Self::SpecialistWindow(label, ..) => label,
            Self::Resume(..) => "resume",
            Self::Delegated(..) => "zeca",
            Self::Scheduled(..) => "scheduled",
            #[cfg(any(target_os = "linux", windows))]
            Self::Voice(..) => "voice-command",
        }
    }

    pub(crate) fn is_voice(&self) -> bool {
        match self {
            Self::Window(..)
            | Self::SpecialistWindow(..)
            | Self::Resume(..)
            | Self::Delegated(..)
            | Self::Scheduled(..) => false,
            #[cfg(any(target_os = "linux", windows))]
            Self::Voice(..) => true,
        }
    }

    pub(crate) fn specialist_profile(&self) -> Option<&str> {
        match self {
            Self::SpecialistWindow(_, _, profile) | Self::Delegated(_, profile, _) => Some(profile),
            Self::Resume(_, profile) => profile.as_deref(),
            Self::Window(..) | Self::Scheduled(..) => None,
            #[cfg(any(target_os = "linux", windows))]
            Self::Voice(..) => None,
        }
    }

    pub(crate) fn reserve<'a>(
        &self,
        state: &'a ChatState,
    ) -> Result<Option<tokio::sync::MutexGuard<'a, Chat>>, String> {
        // A resume never queues behind a turn either: the user went on, and it has nothing to add.
        if self.is_voice()
            || self.specialist_profile().is_some()
            || matches!(self, Self::Resume(..) | Self::Scheduled(..))
        {
            state
                .chat
                .try_lock()
                .map(Some)
                .map_err(|_| "Chat is busy.".into())
        } else {
            Ok(None)
        }
    }

    pub(crate) fn check<R: tauri::Runtime>(&self, app: &tauri::AppHandle<R>) -> Result<(), String> {
        let settings = app.state::<SettingsState>();
        let saved = settings.0.lock().map_err(|_| "settings are busy")?;
        // Window sends resolve their recipient before checking the Zeca switch: profile Chat has
        // its own availability. Voice commands always target the companion.
        if !saved.zeca && (self.is_voice() || matches!(self, Self::Resume(_, None) | Self::Scheduled(..))) {
            return Err("Zeca is off (Settings → Flock & Zeca).".into());
        }
        #[cfg(any(target_os = "linux", windows))]
        if let Self::Voice(ticket, generation) = self {
            front(app).check_companion(*generation)?;
            if !saved.command_chat() || crate::lock::locked(app) || ticket.dispatch(|| ()).is_none() {
                return Err("Voice command handoff was cancelled.".into());
            }
            let state = front(app);
            let has_content = state
                .read_slot(|slot| slot.draft.has_content())
                .map_err(|_| "Chat draft is busy.")?;
            if has_content {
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
            false,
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
pub(crate) fn voice_result(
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
pub(crate) fn check_voice_source(
    state: &ChatState,
    expected: &Draft,
    provider: Provider,
) -> Result<(), String> {
    let (folder, draft_provider) = state
        .read_slot(|slot| (slot.draft.folder.clone(), slot.draft.provider))
        .map_err(|_| "Chat draft is busy.")?;
    if folder != expected.folder
        || draft_provider != expected.provider
        || expected.provider.is_some_and(|picked| picked != provider)
    {
        return Err("Chat source changed. Say the voice command again.".into());
    }
    Ok(())
}

/// A specialist's run as the wire shows it: the profile pinned for the turn, where it works.
pub(crate) fn wire_run(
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
pub(crate) fn wire_end(stopped: bool, error: Option<String>) -> vults_core::specialist::End {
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
pub(crate) fn wire_event(delta: &Delta) -> Option<vults_core::specialist::Event> {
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
