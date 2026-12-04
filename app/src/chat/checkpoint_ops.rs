//! Hidden-ref Git checkpoint capture hooks and *Rewind to here* commands (`CHAT-1`).

use std::path::Path;
use std::sync::Arc;

use tauri::{AppHandle, Manager};
use vults_chat::{Chat, Provider};
use vults_core::MachineId;
use vults_store::checkpoints::TurnCheckpoint;
use vults_store::conversations::{self, ConversationId};
use vults_workspace::{CheckpointStage, RestoreSafety};

use crate::flock_tools::Source as _;
use crate::paths;

use super::actor::{ActorId, ChatHost, ChatState, Live};
use super::engine_ops::{engine_label, engine_provider};
use super::history_ops::{Opened, opened, opened_specialist};
use super::routing::{every_state, route_sync, Sync};
use super::specialist_defaults::{snapshot_revision, specialist_route, specialist_runtime};

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TurnCheckpointView {
    pub turn_index: u32,
    pub before_ref: Option<String>,
    pub after_ref: Option<String>,
    pub created_ms: i64,
}

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RewindPreview {
    pub safety: RestoreSafety,
    pub engine_can_rollback: bool,
    pub diff: Option<vults_core::Diff>,
    pub mark: Option<String>,
    pub checkpoint_ref: Option<String>,
}

async fn resolve_actor(
    app: &AppHandle,
    window: &tauri::Webview,
    actor: &ActorId,
) -> Result<ChatState, String> {
    match actor {
        ActorId::Zeca => {
            if !crate::runtime::card_host(window) {
                return Err("Chat history belongs to the island or Nest.".into());
            }
            Ok(app.state::<ChatHost>().front())
        }
        ActorId::Specialist(profile) => {
            specialist_route(window)?;
            specialist_runtime(app, profile).await
        }
    }
}

pub(crate) fn resolve_checkpoint_ref(
    checkpoints: &[TurnCheckpoint],
    keep_turns: usize,
) -> Option<&str> {
    if keep_turns == 0 {
        return checkpoints
            .iter()
            .find(|c| c.turn_index == 0)
            .and_then(|c| c.before_ref.as_deref());
    }
    let prev = u32::try_from(keep_turns - 1).ok()?;
    checkpoints
        .iter()
        .find(|c| c.turn_index == prev)
        .and_then(|c| c.after_ref.as_deref())
        .or_else(|| {
            u32::try_from(keep_turns).ok().and_then(|next| {
                checkpoints
                    .iter()
                    .find(|c| c.turn_index == next)
                    .and_then(|c| c.before_ref.as_deref())
            })
        })
}

pub(crate) fn kept_lines_for_turns(
    lines: &[conversations::Message],
    keep_turns: usize,
) -> Vec<conversations::Message> {
    if keep_turns == 0 {
        return lines
            .first()
            .filter(|l| l.who == "continued")
            .cloned()
            .into_iter()
            .collect();
    }
    let mut seen_turns = 0usize;
    for (idx, line) in lines.iter().enumerate() {
        if line.who == "you" {
            if seen_turns == keep_turns {
                return lines[..idx].to_vec();
            }
            seen_turns += 1;
        }
    }
    lines.to_vec()
}

pub(crate) async fn capture_turn_checkpoint(
    app: &AppHandle,
    id: ConversationId,
    folder: &Path,
    machine: Option<&MachineId>,
    turn_seq: u32,
    stage: CheckpointStage,
) {
    if folder == paths::chat_dir() {
        return;
    }
    let folder_str = folder.to_string_lossy().into_owned();
    let Ok(Some(place)) = crate::machines::workspace::chat_place(app, machine, Some(folder_str)).await else {
        return;
    };
    match crate::machines::checkpoint::capture(app, &place, id.0, turn_seq, stage).await {
        Ok(Some(ckpt)) => {
            let (before_ref, after_ref) = match stage {
                CheckpointStage::Before => (Some(ckpt.ref_name), None),
                CheckpointStage::After => (None, Some(ckpt.ref_name)),
            };
            crate::writer::send(crate::writer::Job::Checkpoint(
                id,
                turn_seq,
                before_ref,
                after_ref,
                crate::traces::now_ms(),
            ));
        }
        Ok(None) => {}
        Err(err) => {
            tracing::warn!(conversation = id.0, turn = turn_seq, ?stage, error = %err, "checkpoint capture failed");
        }
    }
}

pub(crate) async fn delete_conversation_checkpoints(app: &AppHandle, id: ConversationId, folder: &str) {
    if folder.is_empty() || Path::new(folder) == paths::chat_dir() {
        return;
    }
    let Ok(Some(place)) =
        crate::machines::workspace::chat_place(app, None, Some(folder.to_string())).await
    else {
        return;
    };
    if let Err(err) = crate::machines::checkpoint::delete_conversation(app, &place, id.0).await {
        tracing::debug!(conversation = id.0, error = %err, "checkpoint ref cleanup skipped");
    }
}

async fn folder_activity(
    app: &AppHandle,
    state: &ChatState,
    folder: &Path,
) -> (bool, bool) {
    let mine = crate::machines::workspace::checkout(app, folder).await;
    let mut other_active = false;
    let mut live_subagent = state.waiting.pending_count() > 0
        || state.read_slot(|s| s.live.busy).unwrap_or(false);

    for other in every_state(app) {
        if Arc::ptr_eq(&other.0, &state.0) {
            continue;
        }
        let other_busy = other
            .read_slot(|s| s.live.busy.then(|| s.live.folder.clone()).flatten())
            .ok()
            .flatten();
        if let Some(other_dir) = other_busy
            && mine.is_some()
            && crate::machines::workspace::checkout(app, &other_dir).await == mine
        {
            other_active = true;
            break;
        }
    }

    if let Some(mine) = mine.as_deref()
        && let Some(sessions) = app.view().and_then(|v| v["sessions"].as_array().cloned())
    {
        for session in sessions {
            let Some(cwd) = session["cwd"].as_str() else {
                continue;
            };
            if crate::machines::workspace::checkout(app, Path::new(cwd))
                .await
                .as_deref()
                != Some(mine)
            {
                continue;
            }
            if session["subagents"].as_u64().unwrap_or(0) > 0 {
                live_subagent = true;
            }
            if matches!(
                session["status"].as_str(),
                Some("working" | "thinking" | "approval" | "question")
            ) {
                other_active = true;
            }
        }
    }
    (other_active, live_subagent)
}

#[tauri::command]
pub async fn chat_checkpoints(
    app: AppHandle,
    window: tauri::Webview,
    actor: ActorId,
) -> Result<Vec<TurnCheckpointView>, String> {
    let state = resolve_actor(&app, &window, &actor).await?;
    let Some(id) = state.current() else {
        return Ok(Vec::new());
    };
    crate::writer::flush().await;
    let list = super::store(move |s| s.checkpoints(id)).await?;
    Ok(list
        .into_iter()
        .map(|c| TurnCheckpointView {
            turn_index: c.turn_index,
            before_ref: c.before_ref,
            after_ref: c.after_ref,
            created_ms: c.created_ms,
        })
        .collect())
}

#[tauri::command]
pub async fn chat_rewind_preview(
    app: AppHandle,
    window: tauri::Webview,
    actor: ActorId,
    keep_turns: usize,
) -> Result<RewindPreview, String> {
    let state = resolve_actor(&app, &window, &actor).await?;
    let id = state.current().ok_or("Start the conversation first.")?;
    crate::writer::flush().await;
    let busy_or_waiting =
        state.read_slot(|s| s.live.busy).unwrap_or(true) || state.waiting.pending_count() > 0;
    let engine_can_rollback = if busy_or_waiting {
        false
    } else if let Ok(chat) = state.chat.try_lock() {
        chat.can_rewind(keep_turns)
    } else {
        false
    };
    let folder = state
        .chat
        .try_lock()
        .ok()
        .map(|c| c.folder().to_path_buf());
    let (record, checkpoints) =
        super::store(move |s| Ok((s.conversation(id)?, s.checkpoints(id)?))).await?;
    let record = record.ok_or("That conversation is gone.")?;
    let checkpoint_ref = resolve_checkpoint_ref(&checkpoints, keep_turns).map(str::to_owned);

    let Some(ref_name) = checkpoint_ref.clone() else {
        return Ok(RewindPreview {
            safety: RestoreSafety::ConversationOnly {
                reason: "No file checkpoint was captured for this turn.".into(),
            },
            engine_can_rollback,
            diff: None,
            mark: None,
            checkpoint_ref: None,
        });
    };

    let dir = folder.unwrap_or_else(|| Path::new(&record.folder).to_path_buf());
    if record.folder.is_empty() || dir == paths::chat_dir() {
        return Ok(RewindPreview {
            safety: RestoreSafety::ConversationOnly {
                reason: "This conversation has no project folder. Only conversation history can be rewound.".into(),
            },
            engine_can_rollback,
            diff: None,
            mark: None,
            checkpoint_ref: Some(ref_name),
        });
    }

    let place = match crate::machines::workspace::chat_place(
        &app,
        None,
        Some(dir.to_string_lossy().into_owned()),
    )
    .await
    {
        Ok(Some(place)) => place,
        Ok(None) => {
            return Ok(RewindPreview {
                safety: RestoreSafety::ConversationOnly {
                    reason: "This conversation's folder is no longer available. Only conversation history can be rewound.".into(),
                },
                engine_can_rollback,
                diff: None,
                mark: None,
                checkpoint_ref: Some(ref_name),
            });
        }
        Err(reason) => {
            return Ok(RewindPreview {
                safety: RestoreSafety::ConversationOnly { reason },
                engine_can_rollback,
                diff: None,
                mark: None,
                checkpoint_ref: Some(ref_name),
            });
        }
    };

    let (other_active, live_subagent) = folder_activity(&app, &state, &dir).await;
    let safety = match crate::machines::checkpoint::safety(&app, &place, other_active, live_subagent).await {
        Ok(safety) => safety,
        Err(reason) => RestoreSafety::ConversationOnly { reason },
    };

    let (diff, mark) = if safety == RestoreSafety::ConversationAndFiles {
        match crate::machines::checkpoint::diff(&app, &place, &ref_name).await {
            Ok(diff) => {
                let mark = vults_workspace::mark(&diff);
                (Some(diff), Some(mark))
            }
            Err(_) => (None, None),
        }
    } else {
        (None, None)
    };

    Ok(RewindPreview {
        safety,
        engine_can_rollback,
        diff,
        mark,
        checkpoint_ref: Some(ref_name),
    })
}

fn prepare_handoff(
    chat: &Chat,
    engine: &str,
    model: Option<&str>,
    kept: &[conversations::Message],
) -> Option<String> {
    if chat.is_specialist() || chat.provider() == Provider::ClaudeApi || kept.is_empty() {
        return None;
    }
    let said: Vec<(String, String)> = kept.iter().map(|l| (l.who.clone(), l.text.clone())).collect();
    let budget = vults_chat::handoff_budget(chat.provider(), model);
    vults_chat::handoff(&engine_label(engine), &said, budget)
}

#[tauri::command]
pub async fn chat_rewind(
    app: AppHandle,
    window: tauri::Webview,
    actor: ActorId,
    keep_turns: usize,
    restore_files: bool,
    seen_mark: Option<String>,
    generation: u32,
) -> Result<Opened, String> {
    let state = resolve_actor(&app, &window, &actor).await?;
    let mut chat = state.chat.try_lock().map_err(|_| "Chat is busy.")?;
    state.read_slot(|slot| {
        slot.check_generation(generation)?;
        if slot.live.busy {
            return Err("Chat is busy.".into());
        }
        Ok::<_, String>(())
    })??;
    if state.waiting.pending_count() > 0 {
        return Err("Answer the pending card before rewinding.".into());
    }
    let id = state.current().ok_or("Start the conversation first.")?;
    crate::writer::flush().await;

    let (record, lines, checkpoints) = super::store(move |s| {
        Ok((
            s.conversation(id)?,
            s.conversation_messages(id)?,
            s.checkpoints(id)?,
        ))
    })
    .await?;
    let record = record.ok_or("That conversation is gone.")?;
    let total_turns = lines.iter().filter(|l| l.who == "you").count();
    if keep_turns > total_turns {
        return Err("That turn is not in the conversation.".into());
    }

    // Verify engine rollback capability BEFORE touching disk or store.
    if !chat.can_rewind(keep_turns) {
        return Err("This engine session cannot roll back cleanly to that turn.".into());
    }
    let kept = kept_lines_for_turns(&lines, keep_turns);
    let handoff = prepare_handoff(&chat, &record.engine, record.model.as_deref(), &kept);

    if restore_files {
        let ref_name = resolve_checkpoint_ref(&checkpoints, keep_turns)
            .ok_or_else(|| "No file checkpoint was captured for that turn.".to_string())?
            .to_owned();
        if record.folder.is_empty() {
            return Err("This conversation has no project folder.".into());
        }
        let dir = chat.folder().to_path_buf();
        let place = crate::machines::workspace::chat_place(
            &app,
            None,
            Some(dir.to_string_lossy().into_owned()),
        )
        .await?
        .ok_or_else(|| "This conversation's folder is no longer available.".to_string())?;

        let (other_active, live_subagent) = folder_activity(&app, &state, &dir).await;
        match crate::machines::checkpoint::safety(&app, &place, other_active, live_subagent).await? {
            RestoreSafety::ConversationAndFiles => {}
            RestoreSafety::ConversationOnly { reason } => return Err(reason),
        }

        let current_diff = crate::machines::checkpoint::diff(&app, &place, &ref_name).await?;
        let current_mark = vults_workspace::mark(&current_diff);
        if seen_mark.as_deref() != Some(current_mark.as_str()) {
            return Err(
                "Files changed since the rewind preview. Open Rewind again to review the latest changes."
                    .into(),
            );
        }
        crate::machines::checkpoint::restore_files(&app, &place, &ref_name).await?;
    }

    chat.apply_rewind(keep_turns, handoff)?;
    let (new_session, new_history) = (chat.session(), chat.history());
    let keep_engines = keep_turns > 0 && chat.provider() == Provider::ClaudeApi;
    let started = chat.started();
    let now_ms = crate::traces::now_ms();

    let (updated_record, updated_lines) = super::store(move |s| {
        s.conversation_rewind(
            id,
            keep_turns,
            new_session.as_deref(),
            new_history.as_deref(),
            keep_engines,
            now_ms,
        )?;
        Ok((s.conversation(id)?, s.conversation_messages(id)?))
    })
    .await?;
    let updated_record = updated_record.ok_or("That conversation is gone.")?;

    let new_gen = state.mutate_slot(|slot| {
        slot.live = Live {
            started,
            ..Live::default()
        };
        slot.generation = slot.generation.saturating_add(1);
        slot.bump_seq();
        slot.generation
    })?;

    let mut view = if let Some(pinned) = updated_record.profile.as_ref() {
        let profile_title = pinned.title.clone();
        let profile_revision = snapshot_revision(pinned);
        let mut opened_view = opened_specialist(updated_record, updated_lines, started)
            .ok_or("That conversation's engine is unknown.")?;
        opened_view.profile_title = Some(profile_title);
        opened_view.profile_revision = Some(profile_revision);
        opened_view
    } else {
        let _ = engine_provider(&updated_record.engine)
            .ok_or_else(|| "That conversation's engine is unknown.".to_string())?;
        opened(updated_record, updated_lines, started)
            .ok_or("That conversation's engine is unknown.")?
    };
    view.generation = new_gen;

    let profile = match &actor {
        ActorId::Zeca => None,
        ActorId::Specialist(p) => Some(p.as_str()),
    };
    route_sync(
        &app,
        profile,
        Sync::Opened {
            from: window.label().to_string(),
            conversation: Box::new(view.clone()),
            draft: None,
        },
    );
    Ok(view)
}

#[cfg(test)]
mod tests {
    use super::*;
    use vults_store::checkpoints::TurnCheckpoint;

    #[test]
    fn resolves_checkpoint_ref_for_zero_and_nonzero_turns() {
        let checkpoints = vec![
            TurnCheckpoint {
                turn_index: 0,
                before_ref: Some("refs/vults/checkpoints/1/0-before".into()),
                after_ref: Some("refs/vults/checkpoints/1/0-after".into()),
                created_ms: 10,
            },
            TurnCheckpoint {
                turn_index: 1,
                before_ref: Some("refs/vults/checkpoints/1/1-before".into()),
                after_ref: None,
                created_ms: 20,
            },
            TurnCheckpoint {
                turn_index: 2,
                before_ref: Some("refs/vults/checkpoints/1/2-before".into()),
                after_ref: Some("refs/vults/checkpoints/1/2-after".into()),
                created_ms: 30,
            },
        ];
        assert_eq!(
            resolve_checkpoint_ref(&checkpoints, 0),
            Some("refs/vults/checkpoints/1/0-before")
        );
        assert_eq!(
            resolve_checkpoint_ref(&checkpoints, 1),
            Some("refs/vults/checkpoints/1/0-after")
        );
        // Falls back to turn 2's before_ref when turn 1 has no after_ref.
        assert_eq!(
            resolve_checkpoint_ref(&checkpoints, 2),
            Some("refs/vults/checkpoints/1/2-before")
        );
        assert_eq!(
            resolve_checkpoint_ref(&checkpoints, 3),
            Some("refs/vults/checkpoints/1/2-after")
        );
        assert_eq!(resolve_checkpoint_ref(&checkpoints, 4), None);
    }

    #[test]
    fn kept_lines_for_turns_truncates_at_user_turn_boundaries() {
        let msg = |who: &str, text: &str| conversations::Message {
            who: who.into(),
            text: text.into(),
            files: vec![],
            ms: 0,
        };
        let lines = vec![
            msg("continued", "{\"id\":1,\"title\":\"Prev\"}"),
            msg("you", "u0"),
            msg("activity", "{}"),
            msg("zeca", "a0"),
            msg("you", "u1"),
            msg("zeca", "a1"),
        ];
        let zero = kept_lines_for_turns(&lines, 0);
        assert_eq!(zero.len(), 1);
        assert_eq!(zero[0].who, "continued");

        let one = kept_lines_for_turns(&lines, 1);
        assert_eq!(one.len(), 4);
        assert_eq!(one.last().unwrap().text, "a0");

        let two = kept_lines_for_turns(&lines, 2);
        assert_eq!(two.len(), 6);
    }
}

