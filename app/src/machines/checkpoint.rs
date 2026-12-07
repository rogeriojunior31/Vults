//! Hidden-ref Git checkpoints and isolated-worktree restore, dispatched locally or over the WSL bridge.

use tauri::AppHandle;
use vults_protocol::bridge::ops;
use vults_workspace::{Checkpoint, CheckpointPreview, CheckpointStage, RestoreSafety};

use super::workspace::{Place, READ, here, read, write};

/// Captures a hidden-ref checkpoint for `conversation_id` / `turn_seq` at `stage`.
pub async fn capture(
    app: &AppHandle,
    place: &Place,
    conversation_id: i64,
    turn_seq: u32,
    stage: CheckpointStage,
) -> Result<Option<Checkpoint>, String> {
    match place {
        Place::Local(dir) => {
            let dir = dir.clone();
            here(move || vults_workspace::checkpoint_capture(&dir, conversation_id, turn_seq, stage)).await?
        }
        Place::Distro(d) => {
            let asked = ops::CheckpointCapture {
                cwd: d.path.clone(),
                conversation_id,
                turn_seq,
                stage: match stage {
                    CheckpointStage::Before => ops::CheckpointStageArg::Before,
                    CheckpointStage::After => ops::CheckpointStageArg::After,
                },
            };
            let outcome: ops::Outcome<Option<Checkpoint>> =
                read(app, d, ops::REPO_CHECKPOINT_CAPTURE, &asked, READ).await?;
            outcome.into_result()
        }
    }
}

/// Checks whether rewinding files at `place` is permitted.
pub async fn safety(
    app: &AppHandle,
    place: &Place,
    active_other_conversations_in_cwd: bool,
    has_live_subagent: bool,
) -> Result<RestoreSafety, String> {
    match place {
        Place::Local(dir) => {
            let dir = dir.clone();
            here(move || {
                vults_workspace::check_restore_safety(
                    &dir,
                    active_other_conversations_in_cwd,
                    has_live_subagent,
                )
            })
            .await
        }
        Place::Distro(d) => {
            let asked = ops::CheckpointSafety {
                cwd: d.path.clone(),
                active_other_conversations_in_cwd,
                has_live_subagent,
            };
            read(app, d, ops::REPO_CHECKPOINT_SAFETY, &asked, READ).await
        }
    }
}

/// Previews what restoring `ref_name` changes in the current working tree.
pub async fn diff(app: &AppHandle, place: &Place, ref_name: &str) -> Result<CheckpointPreview, String> {
    match place {
        Place::Local(dir) => {
            let (dir, ref_name) = (dir.clone(), ref_name.to_string());
            here(move || vults_workspace::checkpoint_diff(&dir, &ref_name)).await?
        }
        Place::Distro(d) => {
            let asked = ops::CheckpointRef {
                cwd: d.path.clone(),
                ref_name: ref_name.to_string(),
            };
            let outcome: ops::Outcome<CheckpointPreview> =
                read(app, d, ops::REPO_CHECKPOINT_DIFF, &asked, READ).await?;
            outcome.into_result()
        }
    }
}

/// Restores working-tree files at `place` to match `ref_name`, saving the current ones first to
/// the conversation's undo ref.
pub async fn restore_files(app: &AppHandle, place: &Place, ref_name: &str) -> Result<(), String> {
    match place {
        Place::Local(dir) => {
            let (dir, ref_name) = (dir.clone(), ref_name.to_string());
            here(move || vults_workspace::checkpoint_restore_files(&dir, &ref_name)).await?
        }
        Place::Distro(d) => {
            let asked = ops::CheckpointRef {
                cwd: d.path.clone(),
                ref_name: ref_name.to_string(),
            };
            let _: ops::Nothing = write(app, d, ops::REPO_CHECKPOINT_RESTORE, &asked)
                .await
                .map_err(|failed| failed.why)?;
            Ok(())
        }
    }
}

/// Deletes all hidden checkpoint refs for `conversation_id` at `place`.
pub async fn delete_conversation(app: &AppHandle, place: &Place, conversation_id: i64) -> Result<(), String> {
    match place {
        Place::Local(dir) => {
            let dir = dir.clone();
            here(move || vults_workspace::checkpoint_delete_conversation(&dir, conversation_id)).await?
        }
        Place::Distro(d) => {
            let asked = ops::CheckpointDelete {
                cwd: d.path.clone(),
                conversation_id,
            };
            let outcome: ops::Outcome<ops::Nothing> =
                read(app, d, ops::REPO_CHECKPOINT_DELETE, &asked, READ).await?;
            outcome.into_result().map(|_| ())
        }
    }
}
