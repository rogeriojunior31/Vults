//! Bridge protocol 15: hidden-ref Git checkpoints and isolated-worktree restore in WSL distros.

use serde::{Deserialize, Serialize};

use super::ops::Op;

/// Captures a hidden-ref Git checkpoint before or after a turn. Takes [`CheckpointCapture`],
/// gives `Option<vults_workspace::Checkpoint>` inside [`super::ops::Outcome`].
pub const REPO_CHECKPOINT_CAPTURE: Op = Op {
    name: "repo.checkpoint.capture",
    v: 1,
};

/// Checks whether file restore is safe for a distro folder. Takes [`CheckpointSafety`], gives
/// `vults_workspace::RestoreSafety`. Reads only.
pub const REPO_CHECKPOINT_SAFETY: Op = Op {
    name: "repo.checkpoint.safety",
    v: 1,
};

/// Previews what restoring to a checkpoint ref would change against the working tree. Takes
/// [`CheckpointRef`], gives `vults_core::Diff` (trimmed to one frame) inside [`super::ops::Outcome`].
pub const REPO_CHECKPOINT_DIFF: Op = Op {
    name: "repo.checkpoint.diff",
    v: 1,
};

/// Restores working-tree files to match a checkpoint ref. Takes [`CheckpointRef`], gives
/// [`super::ops::Nothing`] inside [`super::ops::Outcome`].
pub const REPO_CHECKPOINT_RESTORE: Op = Op {
    name: "repo.checkpoint.restore",
    v: 1,
};

/// Deletes all hidden checkpoint refs for a deleted conversation. Takes [`CheckpointDelete`],
/// gives [`super::ops::Nothing`] inside [`super::ops::Outcome`].
pub const REPO_CHECKPOINT_DELETE: Op = Op {
    name: "repo.checkpoint.delete",
    v: 1,
};

pub const CHECKPOINT_OPS: [Op; 5] = [
    REPO_CHECKPOINT_CAPTURE,
    REPO_CHECKPOINT_SAFETY,
    REPO_CHECKPOINT_DIFF,
    REPO_CHECKPOINT_RESTORE,
    REPO_CHECKPOINT_DELETE,
];

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum CheckpointStageArg {
    Before,
    After,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointCapture {
    pub cwd: String,
    pub conversation_id: i64,
    pub turn_seq: u32,
    pub stage: CheckpointStageArg,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointSafety {
    pub cwd: String,
    pub active_other_conversations_in_cwd: bool,
    pub has_live_subagent: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointRef {
    pub cwd: String,
    pub ref_name: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointDelete {
    pub cwd: String,
    pub conversation_id: i64,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checkpoint_ops_are_registered_in_all() {
        for op in CHECKPOINT_OPS {
            assert!(super::super::ops::ALL.contains(&op), "{}", op.name);
        }
    }
}
