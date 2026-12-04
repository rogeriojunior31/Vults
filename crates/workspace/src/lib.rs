//! Git and files of a folder, run where the folder is: by the app for this computer, and by the
//! bridge inside a WSL distro with the distro's own `git` (docs/dev/wsl.md, section D). One
//! implementation for every machine; nothing here knows which machine it runs on.
//!
//! - [`git`]: looks at a turn's start and end, the working-tree and branch diffs, the count of
//!   changes, commit and push on the user's click, worktrees.
//! - [`repo`]: a folder's repository read from its `.git`, with no git process.
//! - [`paths`]: the bounded file search behind the chat's `@`.
//! - [`share`]: a roost's `AGENTS.md` imported into its `CLAUDE.md`, previewed then written.
//! - [`wire`]: whole answers as the bridge sends them, and what keeps them inside one frame.
//!
//! Reads run no hook, no filter and no fsmonitor and never write the index; the two writes
//! (commit, push) and the worktree commands run only what the caller's click asked for.

pub mod checkpoint;
pub mod diff_opts;
pub mod git;
pub mod paths;
pub mod repo;
pub mod share;
pub mod wire;
pub mod words;

pub use checkpoint::{
    Checkpoint, CheckpointPreview, CheckpointStage, RestoreSafety, SkipReason, SkippedPath,
    check_restore_safety, checkpoint_capture, checkpoint_delete_conversation, checkpoint_diff,
    checkpoint_restore_files, checkpoint_undo_ref, preview_mark,
};
pub use git::*;
pub use repo::Repo;
