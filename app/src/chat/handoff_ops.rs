//! Delegated specialist runs (`delegate`), scheduled runs (`scheduled`), and window handoff restoration.

use std::sync::Arc;

use tauri::{AppHandle, Manager};
use vults_chat::{Chat, Provider};
use vults_core::audit::{Act, Actor, Audit};
use vults_store::conversations::ConversationId;
use vults_store::profiles::Snapshot;

use crate::delegate::Delegated;
use crate::paths;

use super::actor::{ChatState, Draft, Live, SpecialistChatState};
use super::routing::{Origin, Sync, specialist_sync};
use super::specialist_defaults::{
    check_specialist_state, specialist_brief, specialist_runtime, specialist_snapshot,
};
use super::specialist_ops::specialist_load;
use super::turn::{end_turn, send};
use super::waiting::Unattended;

/// The specialists Zeca may hand a task to (X11): every profile not archived, as `(id, title,
/// about)`.
pub(crate) async fn delegates() -> Vec<(String, String, String)> {
    let custom = super::store(|s| s.agent_profiles()).await.unwrap_or_default();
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
        if super::store(move |s| s.agent_profile_state(&key))
            .await
            .is_ok_and(|state| check_specialist_state(&state).is_ok())
        {
            ready.push((id, title, about));
        }
    }
    ready
}

/// Whether `profile` can check an answer now, on its own engine (SPEC-2). A Claude Code profile
/// with no model pinned would run on Codex when Claude Code is not signed in: a check refuses that
/// swap and says why, so an answer is never called checked by an engine the user did not pick.
pub(crate) async fn check_ready(app: &AppHandle, profile: &str) -> Result<(), String> {
    use vults_store::profiles::ExecutionDefaults;
    let key = profile.to_owned();
    let state = super::store(move |s| s.agent_profile_state(&key)).await?;
    check_specialist_state(&state)?;
    if matches!(state.defaults, ExecutionDefaults::Claude { model: None, .. }) {
        let engines = super::models_ops::chat_engines(app.clone(), None)
            .await
            .unwrap_or_default();
        if engines.claude != "signed-in" {
            return Err(
                "Claude Code is not signed in here, and a check never moves to another engine.".into(),
            );
        }
    }
    Ok(())
}

/// One task Zeca handed to a specialist, after the user allowed it on its card (X11).
pub(crate) async fn delegate(app: &AppHandle, profile: &str, task: String) -> Result<Delegated, String> {
    hand_off(app, profile, task, None, None).await.map(|(run, _)| run)
}

/// A message the user started with `@Specialist` in Zeca's chat: a hand-off of their own words.
pub(crate) async fn address(
    app: &AppHandle,
    profile: &str,
    text: String,
) -> Result<(Delegated, Option<i64>), String> {
    hand_off(app, profile, text, None, None).await
}

/// Keeps a message the user addressed to a specialist, with its end, in Zeca's open conversation,
/// or in a new one when the chat has none yet. Its own kind of line (`addressed`): shown when the
/// conversation opens again, and skipped by every reader that gives lines to a model.
pub(crate) async fn keep_addressed(app: &AppHandle, asked: &str, line: String) -> Result<(), String> {
    let state = super::front(app);
    let id = match state.current() {
        Some(id) => id,
        None => {
            let new = {
                let chat = state.chat.lock().await;
                super::engine_ops::new_conversation(&chat, asked, &[], None)
            };
            let id = super::store(move |s| s.conversation_new(&new, crate::traces::now_ms())).await?;
            state.set_saved(Some(id));
            id
        }
    };
    super::store(move |s| s.conversation_say(id, "addressed", &line, &[], crate::traces::now_ms())).await
}

/// What a scheduled task's run is given (S6): its access on the task, its card deadline, a
/// flag the run sets when a card waited past it, optional vulture override, and optional
/// conversation to continue.
pub(crate) struct Scheduled {
    pub full_access: bool,
    pub card_wait: std::time::Duration,
    pub timed_out: Arc<std::sync::atomic::AtomicBool>,
    pub species: Option<String>,
    pub look: Option<String>,
    pub continue_conversation: Option<i64>,
    pub run_id: Option<i64>,
}

/// Whether a specialist runs a turn or waits on a card now: a scheduled run waits for it.
pub(crate) fn specialist_busy(app: &AppHandle, profile: &str) -> bool {
    app.state::<SpecialistChatState>()
        .existing(profile)
        .ok()
        .flatten()
        .is_some_and(|state| {
            state.waiting.pending_count() > 0
                || state.read_slot(|slot| slot.live.busy).unwrap_or(false)
                || state.chat.try_lock().is_err()
        })
}

/// A scheduled task's run (S6): the specialist's turn as a hand-off is, with no window.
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
    let preferences = super::store(move |s| s.agent_profile_state(&key)).await?;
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
    let mut continued = false;
    let mut effective_folder = folder;
    if let Some(run) = scheduled {
        if let Some(conv_id) = run.continue_conversation {
            let cid = ConversationId(conv_id);
            let existing = super::store(move |s| s.conversation(cid)).await.ok().flatten();
            let same_folder = existing
                .as_ref()
                .is_some_and(|c| match effective_folder.as_deref() {
                    Some(f) if !f.trim().is_empty() => c.folder == f,
                    _ => c.folder.is_empty(),
                });
            if same_folder && let Ok(mut chat) = state.chat.try_lock() {
                continued = specialist_load(
                    app,
                    &state,
                    &mut chat,
                    profile,
                    cid,
                    "zeca",
                    Some(handoff.draft.clone()),
                )
                .await
                .is_ok();
                if continued {
                    effective_folder = existing.and_then(|c| (!c.folder.is_empty()).then_some(c.folder));
                }
            }
        }
        let (expired_state, timed_out) = (state.clone(), run.timed_out);
        state.waiting.set_unattended(Some(Unattended {
            full_access: run.full_access,
            card_wait: run.card_wait,
            expired: Arc::new(move |id| {
                if let Some((tool, target)) = expired_state.waiting.expire(id) {
                    timed_out.store(true, std::sync::atomic::Ordering::SeqCst);
                    let waiting = &expired_state.waiting;
                    crate::audit::keep(
                        Audit::new(Actor::System, Act::Expire, &waiting.subject(), "", &tool, &target)
                            .on(&waiting.machine()),
                    );
                    end_turn(&expired_state);
                }
            }),
            species: run.species,
            look: run.look,
            run_id: run.run_id,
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
    if !continued {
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
    }
    let kept = Arc::new(std::sync::Mutex::new(None));
    let origin = Origin::Delegated(generation, profile.to_owned(), kept.clone());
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
    let (back, profile_key) = (app.clone(), profile.to_owned());
    let run = tauri::async_runtime::spawn(async move {
        let sent = send(
            back.clone(),
            state.clone(),
            origin,
            task,
            Vec::new(),
            effective_folder,
            None,
            false,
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
/// unsent draft and its unsent conversation setup.
#[derive(Debug)]
pub(crate) struct Handoff {
    pub(crate) previous: Option<ConversationId>,
    pub(crate) draft: Draft,
    pub(crate) choice: Option<vults_store::profiles::ExecutionDefaults>,
}

impl Handoff {
    /// Readies `state` for the run: refused while a card waits there, or while it holds a
    /// conversation not saved yet. `chat` is its lock, already taken.
    pub(crate) fn start(
        state: &ChatState,
        chat: &mut Chat,
        fresh: Chat,
        snapshot: Snapshot,
        title: &str,
    ) -> Result<Self, String> {
        let pending = state.waiting.pending_count();
        state.try_mutate_slot(|slot| {
            if pending > 0 || slot.live.busy {
                return Err(format!(
                    "{title} is waiting on you in its own conversation. Answer it there first."
                ));
            }
            let previous = slot.current;
            if previous.is_none() && chat.started() {
                return Err(format!(
                    "{title}'s open conversation is not saved yet. Start a new one there first."
                ));
            }
            let draft = slot.draft.clone();
            let choice = slot.specialist_choice.clone();
            *chat = fresh;
            state.waiting.close_all();
            slot.profile = Some(snapshot);
            slot.set_current(None);
            slot.draft = draft.clone();
            slot.live = Live::default();
            Ok(Self {
                previous,
                draft,
                choice,
            })
        })
    }

    /// Whether the window is still on the run's conversation: one the user opened or started
    /// meanwhile is theirs, and stays.
    pub(crate) fn goes_back(state: &ChatState, generation: u32) -> bool {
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
        let draft = state.read_slot(|slot| slot.draft.clone()).unwrap_or(self.draft);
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
            let next_generation = state
                .mutate_slot(|slot| {
                    slot.set_current(None);
                    slot.draft = draft.clone();
                    slot.live = Live::default();
                    slot.generation
                })
                .unwrap_or(1);
            specialist_sync(
                app,
                profile,
                Sync::Reset {
                    from: "zeca".into(),
                    provider,
                    generation: next_generation,
                    draft: Some(draft),
                },
            );
        }
        let _ = state.mutate_slot(|slot| {
            slot.specialist_choice = self.choice;
        });
    }
}
