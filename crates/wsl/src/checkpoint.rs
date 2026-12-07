//! Hidden-ref Git checkpoints inside a WSL distro (`vults_workspace::checkpoint`).

use std::path::Path;

use serde_json::Value;
use vults_protocol::bridge::{self, ops};
use vults_workspace::{CheckpointStage, wire};

fn args<T: serde::de::DeserializeOwned>(asked: Value) -> Result<T, &'static str> {
    serde_json::from_value(asked).map_err(|_| bridge::ERR_ARGS)
}

fn ok<T: serde::Serialize>(answer: &T) -> Result<Value, &'static str> {
    serde_json::to_value(answer).map_err(|_| bridge::ERR_FAILED)
}

pub(crate) fn is_op(op: ops::Op) -> bool {
    ops::CHECKPOINT_OPS.contains(&op)
}

pub(crate) fn answer(
    op: ops::Op,
    asked: Value,
    folder: &dyn Fn(&str) -> Result<&Path, &'static str>,
) -> Result<Value, &'static str> {
    if op == ops::REPO_CHECKPOINT_CAPTURE {
        let asked: ops::CheckpointCapture = args(asked)?;
        let cwd = folder(&asked.cwd)?;
        let stage = match asked.stage {
            ops::CheckpointStageArg::Before => CheckpointStage::Before,
            ops::CheckpointStageArg::After => CheckpointStage::After,
        };
        let captured = vults_workspace::checkpoint_capture(cwd, asked.conversation_id, asked.turn_seq, stage);
        ok(&ops::Outcome::of(captured))
    } else if op == ops::REPO_CHECKPOINT_SAFETY {
        let asked: ops::CheckpointSafety = args(asked)?;
        let cwd = folder(&asked.cwd)?;
        ok(&vults_workspace::check_restore_safety(
            cwd,
            asked.active_other_conversations_in_cwd,
            asked.has_live_subagent,
        ))
    } else if op == ops::REPO_CHECKPOINT_DIFF {
        let asked: ops::CheckpointRef = args(asked)?;
        let cwd = folder(&asked.cwd)?;
        let preview = vults_workspace::checkpoint_diff(cwd, &asked.ref_name).map(|mut p| {
            // The rows without a body go whole (the seen mark covers them); the text diff gets
            // what is left of the answer.
            let rows = serde_json::to_vec(&p.skipped).map_or(0, |v| v.len());
            p.diff = wire::fit(p.diff, wire::ANSWER_BYTES.saturating_sub(rows));
            p
        });
        ok(&ops::Outcome::of(preview))
    } else if op == ops::REPO_CHECKPOINT_RESTORE {
        let asked: ops::CheckpointRef = args(asked)?;
        let cwd = folder(&asked.cwd)?;
        let restored = vults_workspace::checkpoint_restore_files(cwd, &asked.ref_name);
        if let Err(why) = &restored {
            eprintln!(
                "vults-wsl: checkpoint restore failed in {}: {}",
                cwd.display(),
                why.lines().next().unwrap_or("")
            );
        }
        ok(&ops::Outcome::of(restored.map(|()| ops::Nothing {})))
    } else if op == ops::REPO_CHECKPOINT_DELETE {
        let asked: ops::CheckpointDelete = args(asked)?;
        let cwd = folder(&asked.cwd)?;
        let deleted = vults_workspace::checkpoint_delete_conversation(cwd, asked.conversation_id);
        ok(&ops::Outcome::of(deleted.map(|()| ops::Nothing {})))
    } else {
        Err(bridge::ERR_UNSUPPORTED)
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::path::PathBuf;
    use std::process::Command;

    fn run(dir: &Path, args: &[&str]) {
        let out = Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(args)
            .output()
            .unwrap();
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    }

    #[test]
    fn bridge_checkpoint_ops_round_trip_in_linked_worktree() {
        let root = std::env::temp_dir().join(format!("vults-wsl-ckpt-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let main = root.join("repo");
        let wt = root.join("repo-wt");
        std::fs::create_dir_all(&main).unwrap();
        run(&main, &["init", "-q", "-b", "main"]);
        run(&main, &["config", "core.autocrlf", "false"]);
        run(&main, &["config", "user.name", "t"]);
        run(&main, &["config", "user.email", "t@t"]);
        std::fs::write(main.join("a.txt"), "one\n").unwrap();
        run(&main, &["add", "."]);
        run(&main, &["commit", "-qm", "init"]);
        run(
            &main,
            &[
                "worktree",
                "add",
                "-q",
                "-b",
                "vults/w1",
                &wt.to_string_lossy(),
                "HEAD",
            ],
        );

        let ws = crate::workspace::Workspace::new(root.join("home"));
        fn check(s: &str) -> Result<&Path, &'static str> {
            Path::new(s)
                .is_absolute()
                .then_some(Path::new(s))
                .ok_or(bridge::ERR_ARGS)
        }
        let _ = ws;

        let cap = answer(
            ops::REPO_CHECKPOINT_CAPTURE,
            json!({ "cwd": wt.to_string_lossy(), "conversationId": 3, "turnSeq": 0, "stage": "before" }),
            &check,
        )
        .unwrap();
        let cap: ops::Outcome<Option<vults_workspace::Checkpoint>> = serde_json::from_value(cap).unwrap();
        let ckpt = cap.into_result().unwrap().unwrap();

        std::fs::write(wt.join("a.txt"), "two\n").unwrap();
        let safety: vults_workspace::RestoreSafety = serde_json::from_value(
            answer(
                ops::REPO_CHECKPOINT_SAFETY,
                json!({ "cwd": wt.to_string_lossy(), "activeOtherConversationsInCwd": false, "hasLiveSubagent": false }),
                &check,
            )
            .unwrap(),
        )
        .unwrap();
        assert_eq!(safety, vults_workspace::RestoreSafety::ConversationAndFiles);

        let diff: ops::Outcome<vults_workspace::CheckpointPreview> = serde_json::from_value(
            answer(
                ops::REPO_CHECKPOINT_DIFF,
                json!({ "cwd": wt.to_string_lossy(), "refName": ckpt.ref_name }),
                &check,
            )
            .unwrap(),
        )
        .unwrap();
        assert_eq!(diff.into_result().unwrap().diff.files[0].path, "a.txt");

        let restored: ops::Outcome<ops::Nothing> = serde_json::from_value(
            answer(
                ops::REPO_CHECKPOINT_RESTORE,
                json!({ "cwd": wt.to_string_lossy(), "refName": ckpt.ref_name }),
                &check,
            )
            .unwrap(),
        )
        .unwrap();
        restored.into_result().unwrap();
        assert_eq!(std::fs::read_to_string(wt.join("a.txt")).unwrap(), "one\n");

        // The files before the restore were saved, and the bridge previews them like any checkpoint.
        let undo: ops::Outcome<vults_workspace::CheckpointPreview> = serde_json::from_value(
            answer(
                ops::REPO_CHECKPOINT_DIFF,
                json!({ "cwd": wt.to_string_lossy(), "refName": vults_workspace::checkpoint_undo_ref(3) }),
                &check,
            )
            .unwrap(),
        )
        .unwrap();
        assert_eq!(undo.into_result().unwrap().diff.files[0].path, "a.txt");

        let deleted: ops::Outcome<ops::Nothing> = serde_json::from_value(
            answer(
                ops::REPO_CHECKPOINT_DELETE,
                json!({ "cwd": wt.to_string_lossy(), "conversationId": 3 }),
                &check,
            )
            .unwrap(),
        )
        .unwrap();
        deleted.into_result().unwrap();

        let _: PathBuf = root.clone();
        let _ = std::fs::remove_dir_all(&root);
    }
}
