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

    let diff = checkpoint_diff(&wt, &before.ref_name).unwrap();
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
