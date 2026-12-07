#![allow(clippy::unwrap_used)]
use super::*;

fn temp_repo(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vults-ckpt-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let run = |args: &[&str]| {
        let out = Command::new("git")
            .arg("-C")
            .arg(&dir)
            .args(args)
            .output()
            .unwrap();
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    };
    run(&["init", "-q", "-b", "main"]);
    // A runner whose git turns LF into CRLF on checkout must not change what a restore reads.
    run(&["config", "core.autocrlf", "false"]);
    std::fs::write(dir.join("kept.rs"), "fn kept() {}\n").unwrap();
    std::fs::write(dir.join(".gitignore"), "ignored/\n*.log\n").unwrap();
    run(&["add", "."]);
    run(&[
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@t",
        "commit",
        "-qm",
        "init",
    ]);
    dir
}

#[test]
fn clean_head_fast_path_leaves_head_and_index_untouched() {
    let dir = temp_repo("clean-head");
    let head_before = git(&dir, &["rev-parse", "HEAD"]).unwrap();
    let index_bytes_before = std::fs::read(dir.join(".git/index")).unwrap();

    let ckpt = checkpoint_capture(&dir, 42, 0, CheckpointStage::Before)
        .unwrap()
        .unwrap();
    assert!(ckpt.clean_head);
    assert_eq!(ckpt.ref_name, "refs/vults/checkpoints/42/0-before");
    assert_eq!(git(&dir, &["rev-parse", "HEAD"]).unwrap(), head_before);
    assert_eq!(std::fs::read(dir.join(".git/index")).unwrap(), index_bytes_before);
    assert_eq!(
        git(&dir, &["rev-parse", "--verify", &ckpt.ref_name])
            .unwrap()
            .trim(),
        ckpt.oid
    );

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn dirty_and_untracked_capture_never_touches_index_or_branch() {
    let dir = temp_repo("dirty-untracked");
    let head_before = git(&dir, &["rev-parse", "HEAD"]).unwrap();
    let count_before = git(&dir, &["rev-list", "--count", "HEAD"]).unwrap();
    let index_bytes_before = std::fs::read(dir.join(".git/index")).unwrap();

    std::fs::write(dir.join("kept.rs"), "fn kept() { /* dirty */ }\n").unwrap();
    std::fs::write(dir.join("untracked.txt"), "hello\n").unwrap();
    std::fs::create_dir_all(dir.join("ignored")).unwrap();
    std::fs::write(dir.join("ignored/out.bin"), "keep me").unwrap();

    let ckpt = checkpoint_capture(&dir, 7, 1, CheckpointStage::Before)
        .unwrap()
        .unwrap();
    assert!(!ckpt.clean_head);
    assert_eq!(ckpt.ref_name, "refs/vults/checkpoints/7/1-before");
    assert_eq!(git(&dir, &["rev-parse", "HEAD"]).unwrap(), head_before);
    assert_eq!(git(&dir, &["rev-list", "--count", "HEAD"]).unwrap(), count_before);
    assert_eq!(std::fs::read(dir.join(".git/index")).unwrap(), index_bytes_before);

    let tree_files = git(
        &dir,
        &[
            "ls-tree",
            "-rz",
            "--name-only",
            &format!("{}^{{tree}}", ckpt.ref_name),
        ],
    )
    .unwrap();
    assert!(tree_files.contains("untracked.txt"));
    assert!(!tree_files.contains("ignored/out.bin"));

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn main_checkout_refuses_file_restore_and_linked_worktree_allows_and_restores() {
    let dir = temp_repo("worktree-restore");
    assert!(matches!(
        check_restore_safety(&dir, false, false),
        RestoreSafety::ConversationOnly { .. }
    ));

    let wt = dir.with_file_name(format!("{}-wt", dir.file_name().unwrap().to_string_lossy()));
    let _ = std::fs::remove_dir_all(&wt);
    let out = Command::new("git")
        .arg("-C")
        .arg(&dir)
        .args([
            "worktree",
            "add",
            "-q",
            "-b",
            "vults/test-wt",
            &wt.to_string_lossy(),
            "HEAD",
        ])
        .output()
        .unwrap();
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));

    assert_eq!(
        check_restore_safety(&wt, false, false),
        RestoreSafety::ConversationAndFiles
    );
    assert!(matches!(
        check_restore_safety(&wt, true, false),
        RestoreSafety::ConversationOnly { .. }
    ));
    assert!(matches!(
        check_restore_safety(&wt, false, true),
        RestoreSafety::ConversationOnly { .. }
    ));

    std::fs::write(wt.join("untracked-before.txt"), "kept\n").unwrap();
    let before = checkpoint_capture(&wt, 9, 0, CheckpointStage::Before)
        .unwrap()
        .unwrap();
    std::fs::write(wt.join("kept.rs"), "fn changed() {}\n").unwrap();
    std::fs::remove_file(wt.join("untracked-before.txt")).unwrap();
    std::fs::write(wt.join("new-after.txt"), "discard me\n").unwrap();
    std::fs::write(wt.join("app.log"), "ignored log\n").unwrap();

    let diff = checkpoint_diff(&wt, &before.ref_name).unwrap().diff;
    let changed_paths: Vec<&str> = diff.files.iter().map(|f| f.path.as_str()).collect();
    assert_eq!(
        changed_paths,
        ["kept.rs", "new-after.txt", "untracked-before.txt"]
    );

    let wt_index_before = std::fs::read(
        dir.join(".git/worktrees")
            .join(wt.file_name().unwrap())
            .join("index"),
    )
    .unwrap();
    checkpoint_restore_files(&wt, &before.ref_name).unwrap();
    assert_eq!(
        std::fs::read_to_string(wt.join("kept.rs")).unwrap(),
        "fn kept() {}\n"
    );
    assert_eq!(
        std::fs::read_to_string(wt.join("untracked-before.txt")).unwrap(),
        "kept\n"
    );
    assert!(!wt.join("new-after.txt").exists());
    assert_eq!(
        std::fs::read_to_string(wt.join("app.log")).unwrap(),
        "ignored log\n"
    );
    assert_eq!(
        std::fs::read(
            dir.join(".git/worktrees")
                .join(wt.file_name().unwrap())
                .join("index")
        )
        .unwrap(),
        wt_index_before
    );

    checkpoint_delete_conversation(&wt, 9).unwrap();
    assert!(git(&wt, &["rev-parse", "--verify", "--quiet", &before.ref_name]).is_none());

    let _ = std::fs::remove_dir_all(&wt);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn stale_scratch_indexes_older_than_14_days_are_cleaned() {
    let dir = temp_repo("stale-idx");
    let ckpt_dir = dir.join(".git").join(CHECKPOINTS_DIR);
    std::fs::create_dir_all(&ckpt_dir).unwrap();
    let stale = ckpt_dir.join("idx-999-1");
    let fresh = ckpt_dir.join("idx-999-2");
    let other = ckpt_dir.join("keep.txt");
    std::fs::write(&stale, "old").unwrap();
    std::fs::write(&fresh, "new").unwrap();
    std::fs::write(&other, "other").unwrap();

    let now = SystemTime::now();
    let fifteen_days = Duration::from_secs(15 * 24 * 60 * 60);
    let file = std::fs::File::options().write(true).open(&stale).unwrap();
    file.set_modified(now - fifteen_days).unwrap();
    drop(file);

    cleanup_stale_scratch_indexes(&ckpt_dir, now, STALE_INDEX_AGE);
    assert!(!stale.exists());
    assert!(fresh.exists());
    assert!(other.exists());

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn outside_git_repo_returns_none() {
    let dir = std::env::temp_dir().join(format!("vults-ckpt-{}-outside", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    assert_eq!(
        checkpoint_capture(&dir, 1, 0, CheckpointStage::Before).unwrap(),
        None
    );
    assert!(matches!(
        check_restore_safety(&dir, false, false),
        RestoreSafety::ConversationOnly { .. }
    ));
    let _ = std::fs::remove_dir_all(&dir);
}

fn run_in(dir: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["-c", "user.name=t", "-c", "user.email=t@t"])
        .args(args)
        .output()
        .unwrap();
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

#[test]
fn restore_never_deletes_a_submodule_checkout() {
    let dir = temp_repo("submodule");
    let sub = dir.join("sub");
    std::fs::create_dir_all(&sub).unwrap();
    run_in(&sub, &["init", "-q", "-b", "main"]);
    std::fs::write(
        sub.join("inner.txt"),
        "inner
",
    )
    .unwrap();
    run_in(&sub, &["add", "."]);
    run_in(&sub, &["commit", "-qm", "sub"]);
    let sub_head = run_in(&sub, &["rev-parse", "HEAD"]);
    run_in(
        &dir,
        &[
            "update-index",
            "--add",
            "--cacheinfo",
            &format!("160000,{sub_head},sub"),
        ],
    );
    run_in(&dir, &["commit", "-qm", "gitlink"]);

    let ckpt = checkpoint_capture(&dir, 11, 0, CheckpointStage::Before)
        .unwrap()
        .unwrap();
    std::fs::write(
        dir.join("kept.rs"),
        "fn changed() {}
",
    )
    .unwrap();
    let preview = checkpoint_diff(&dir, &ckpt.ref_name).unwrap();
    assert!(preview.diff.files.iter().all(|f| f.path != "sub"));
    assert!(preview.skipped.iter().all(|s| s.path != "sub"));

    checkpoint_restore_files(&dir, &ckpt.ref_name).unwrap();
    assert_eq!(
        std::fs::read_to_string(dir.join("kept.rs")).unwrap(),
        "fn kept() {}
"
    );
    assert_eq!(
        std::fs::read_to_string(sub.join("inner.txt")).unwrap(),
        "inner
"
    );
    assert!(sub.join(".git").exists());

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn restore_refuses_to_remove_a_folder_with_ignored_content() {
    let dir = temp_repo("ignored-dir");
    std::fs::write(
        dir.join("build"),
        "a file
",
    )
    .unwrap();
    let ckpt = checkpoint_capture(&dir, 12, 0, CheckpointStage::Before)
        .unwrap()
        .unwrap();
    std::fs::remove_file(dir.join("build")).unwrap();
    std::fs::create_dir_all(dir.join("build")).unwrap();
    std::fs::write(
        dir.join("build/out.log"),
        "ignored
",
    )
    .unwrap();
    std::fs::write(
        dir.join("build/x.txt"),
        "listed
",
    )
    .unwrap();

    let preview = checkpoint_diff(&dir, &ckpt.ref_name).unwrap();
    assert!(
        preview
            .skipped
            .iter()
            .any(|s| s.path == "build" && s.reason == SkipReason::Folder)
    );
    let err = checkpoint_restore_files(&dir, &ckpt.ref_name).unwrap_err();
    assert!(err.contains("build/out.log"), "{err}");
    // Refused before anything changed, the undo capture included.
    assert!(dir.join("build/x.txt").exists());
    assert!(
        git(
            &dir,
            &["rev-parse", "--verify", "--quiet", &checkpoint_undo_ref(12)]
        )
        .is_none()
    );

    // Without the ignored file the folder only holds saved content: it is replaced.
    std::fs::remove_file(dir.join("build/out.log")).unwrap();
    checkpoint_restore_files(&dir, &ckpt.ref_name).unwrap();
    assert_eq!(
        std::fs::read_to_string(dir.join("build")).unwrap(),
        "a file
"
    );

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn preview_lists_large_and_binary_files_and_their_content_moves_the_mark() {
    let dir = temp_repo("large");
    let big = "line of text
"
    .repeat(30_000);
    std::fs::write(dir.join("big.txt"), &big).unwrap();
    std::fs::write(dir.join("same-big.txt"), &big).unwrap();
    std::fs::write(dir.join("blob.bin"), b"a\0b").unwrap();
    let ckpt = checkpoint_capture(&dir, 13, 0, CheckpointStage::Before)
        .unwrap()
        .unwrap();
    assert!(checkpoint_diff(&dir, &ckpt.ref_name).unwrap().skipped.is_empty());

    std::fs::write(dir.join("big.txt"), big.replace("line", "LINE")).unwrap();
    std::fs::write(dir.join("blob.bin"), b"a\0c").unwrap();
    let first = checkpoint_diff(&dir, &ckpt.ref_name).unwrap();
    assert!(first.diff.files.is_empty());
    let rows: Vec<(&str, SkipReason)> = first
        .skipped
        .iter()
        .map(|s| (s.path.as_str(), s.reason))
        .collect();
    assert_eq!(
        rows,
        [
            ("big.txt", SkipReason::TooLarge),
            ("blob.bin", SkipReason::Binary)
        ]
    );

    std::fs::write(dir.join("big.txt"), big.replace("text", "TEXT")).unwrap();
    let second = checkpoint_diff(&dir, &ckpt.ref_name).unwrap();
    assert_eq!(second.skipped.len(), 2);
    assert_ne!(preview_mark(&first), preview_mark(&second));

    checkpoint_restore_files(&dir, &ckpt.ref_name).unwrap();
    assert_eq!(std::fs::read_to_string(dir.join("big.txt")).unwrap(), big);
    assert_eq!(std::fs::read(dir.join("blob.bin")).unwrap(), b"a\0b");

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn restore_saves_the_current_files_so_the_rewind_can_be_undone() {
    let dir = temp_repo("undo");
    let ckpt = checkpoint_capture(&dir, 14, 0, CheckpointStage::Before)
        .unwrap()
        .unwrap();
    std::fs::write(
        dir.join("kept.rs"),
        "fn later() {}
",
    )
    .unwrap();
    std::fs::write(
        dir.join("new.txt"),
        "new
",
    )
    .unwrap();

    checkpoint_restore_files(&dir, &ckpt.ref_name).unwrap();
    assert!(!dir.join("new.txt").exists());
    let undo = checkpoint_undo_ref(14);
    let preview = checkpoint_diff(&dir, &undo).unwrap();
    let paths: Vec<&str> = preview.diff.files.iter().map(|f| f.path.as_str()).collect();
    assert_eq!(paths, ["kept.rs", "new.txt"]);

    // Restoring the undo ref brings the files back, and saves the rewound ones in its place.
    checkpoint_restore_files(&dir, &undo).unwrap();
    assert_eq!(
        std::fs::read_to_string(dir.join("kept.rs")).unwrap(),
        "fn later() {}
"
    );
    assert_eq!(
        std::fs::read_to_string(dir.join("new.txt")).unwrap(),
        "new
"
    );
    let back = checkpoint_diff(&dir, &undo).unwrap();
    assert_eq!(back.diff.files.len(), 2);

    checkpoint_delete_conversation(&dir, 14).unwrap();
    assert!(git(&dir, &["rev-parse", "--verify", "--quiet", &undo]).is_none());

    let _ = std::fs::remove_dir_all(&dir);
}
