//! A scheduled task's run for Zeca (S6 for the companion): his turn behind the windows, as a resume
//! sends one (T7), under the same unattended rules as a specialist's run. The user's open chat is
//! never touched: the run has a conversation of its own, or goes on with the one the task keeps.

use std::sync::Arc;

use tauri::{AppHandle, Manager};
use vults_chat::{Chat, Provider};
use vults_core::audit::{Act, Actor, Audit};
use vults_store::conversations::ConversationId;

use crate::delegate::Delegated;
use crate::paths;

use super::actor::{ActorId, ChatHost, ChatState};
use super::engine_ops::behind_state;
use super::handoff_ops::Scheduled;
use super::models_ops::new_engine;
use super::routing::{Origin, replying};
use super::turn::{end_turn, send};
use super::waiting::Unattended;

/// The sentinel a task names instead of a specialist's profile when Zeca runs it.
pub(crate) const ZECA: &str = "zeca";

pub(crate) async fn scheduled_zeca(
    app: &AppHandle,
    prompt: String,
    folder: Option<String>,
    run: Scheduled,
) -> Result<(Delegated, Option<i64>), String> {
    if !crate::settings::zeca(app) {
        return Err("Zeca is off (Settings → Flock & Zeca).".into());
    }
    let hosts = app.state::<ChatHost>().0.clone();
    let mut effective_folder = folder.filter(|f| !f.trim().is_empty());
    let mut state = None;
    // *Continue*: the conversation the last run had, when it is Zeca's and in the task's folder;
    // else a new one, as a specialist's run does.
    if let Some(id) = run.continue_conversation {
        let cid = ConversationId(id);
        let record = super::store(move |s| s.conversation(cid)).await.ok().flatten();
        if let Some(record) = record.filter(|c| {
            c.profile.is_none()
                && match effective_folder.as_deref() {
                    Some(f) => c.folder == f,
                    None => c.folder.is_empty(),
                }
        }) {
            let live = hosts
                .all(|a| *a == ActorId::Zeca)
                .into_iter()
                .find(|s| s.current() == Some(cid));
            state = match live {
                Some(s) if replying(&s) => return Err("Zeca is replying in that conversation.".into()),
                Some(s) => Some(s),
                None => match behind_state(app, &record, &ActorId::Zeca).await {
                    Ok(s) => {
                        hosts.push_behind(&ActorId::Zeca, s.clone())?;
                        Some(s)
                    }
                    Err(_) => None,
                },
            };
            if state.is_some() {
                effective_folder = Some(record.folder.clone()).filter(|f| !f.is_empty());
            }
        }
    }
    let state = match state {
        Some(s) => s,
        None => {
            let s = ChatState::new_with_actor(ActorId::Zeca);
            let provider = new_engine(app).unwrap_or(Provider::Claude);
            *s.chat.try_lock().map_err(|_| "Chat is busy.")? = Chat::new(provider, paths::chat_dir());
            hosts.push_behind(&ActorId::Zeca, s.clone())?;
            s
        }
    };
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
        // Zeca's bird is his own: a task's vulture applies to a specialist's run only.
        species: None,
        look: None,
        run_id: run.run_id,
    }));
    // A run dropped mid-turn (its time ran out) ends its turn and its unattended rules.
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
    let kept = Arc::new(std::sync::Mutex::new(None));
    let origin = Origin::Scheduled(state.generation(), kept.clone());
    let sent = send(
        app.clone(),
        state.clone(),
        origin,
        prompt,
        Vec::new(),
        effective_folder,
        None,
        false,
    )
    .await;
    guard.0 = None;
    state.waiting.set_unattended(None);
    let conversation = state.current().map(|c| c.0);
    if !hosts.is_front(&ActorId::Zeca, &state) && !replying(&state) {
        hosts.settle(&state);
    }
    sent?;
    kept.lock()
        .ok()
        .and_then(|mut k| k.take())
        .map(|reply| (reply, conversation))
        .ok_or_else(|| "Zeca's run ended without a reply.".into())
}
