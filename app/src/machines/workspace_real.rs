//! Git, files and paths in a real distro, through the real bridge and the app's own request
//! handle (docs/dev/wsl.md, section D and D16). Ignored: it needs the WSL2 distro `archlinux`
//! and a bridge built for it.
//!
//! **Nothing of the owner's is read or written.** The bridge under test is copied to
//! `/tmp/vults-wsl6-<pid>/bin` (never `~/.vults/bin`, which may hold another build in use) and
//! started from there with a home and a socket folder of its own under the same folder, so it
//! takes no socket a real hook looks for and reads no real config. Its repositories are made
//! under `/tmp/vults-wsl6-<pid>`, and one on the Windows side under this computer's temporary
//! folder, seen from the distro through its mount. All of it is removed at the end.
//!
//! ```text
//! $env:VULTS_WSL6_BRIDGE = "<folder>\vults-wsl"   # the static x86_64 musl build
//! cargo test -p vults-app --lib machines::workspace_real -- --ignored --nocapture
//! ```

#![allow(clippy::unwrap_used)]

use std::process::Stdio;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde::de::DeserializeOwned;
use tokio::sync::mpsc;
use vults_core::MachineId;
use vults_ipc::bridge::{Requests, connect};
use vults_protocol::bridge::{Agreement, ops};
use vults_workspace::paths::Hit;
use vults_workspace::wire::{Changed, RepoAt, Shown, Stat, TreeRow};
use vults_workspace::{BranchDiff, WorktreePlan};

use super::COLD_HELLO;
use super::agents::call;
use super::bridge::START_FLAGS;
use super::install::{Distro as _, Wsl};

const SOON: Duration = Duration::from_secs(30);

/// One request, its answer and how long it took.
async fn timed<T: DeserializeOwned>(
    requests: &Requests,
    op: ops::Op,
    args: &impl Serialize,
) -> (T, Duration) {
    let started = Instant::now();
    let answer: T = call(requests, op, args, Duration::from_secs(150))
        .await
        .unwrap_or_else(|why| panic!("{}: {why:?}", op.name));
    (answer, started.elapsed())
}

fn folder(path: &str) -> ops::Folder {
    ops::Folder { cwd: path.into() }
}

fn files(diff: &vults_core::Diff) -> Vec<String> {
    diff.files
        .iter()
        .map(|f| format!("{} +{} -{}", f.path, f.added, f.removed))
        .collect()
}

/// Git on this computer, for the repository on the Windows side.
fn windows_git(dir: &std::path::Path, args: &[&str]) {
    let out = std::process::Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(args)
        .output()
        .unwrap();
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore = "needs the WSL2 distro archlinux on this computer, and VULTS_WSL6_BRIDGE"]
async fn a_real_distro_reads_commits_and_translates_in_throwaway_repositories() {
    let built = std::env::var_os("VULTS_WSL6_BRIDGE").expect("VULTS_WSL6_BRIDGE names the built vults-wsl");
    let bridge_bytes = std::fs::read(&built).expect("the built bridge");
    // Only a debug bridge listens in the folder it is given (`VULTS_WSL_TEST_RUNTIME_DIR`): a
    // release one would go for the sockets the owner's real hooks look for. Told from the file,
    // before anything is started.
    let marker = b"VULTS_WSL_TEST_RUNTIME_DIR";
    assert!(
        bridge_bytes.windows(marker.len()).any(|w| w == marker),
        "VULTS_WSL6_BRIDGE must be a debug build (cargo build --target x86_64-unknown-linux-musl -p vults-wsl): a release bridge takes the real sockets"
    );
    let machine = MachineId::wsl("archlinux").unwrap();
    let distro = Wsl(machine.clone());
    // A script holds no quote and no backslash; what a file holds goes on standard input.
    let sh = |script: String, input: Option<Vec<u8>>| {
        let distro = distro.clone();
        async move {
            distro
                .run(&script, input.as_deref(), SOON)
                .await
                .unwrap_or_else(|()| panic!("the distro refused: {script}"))
        }
    };

    let root = format!("/tmp/vults-wsl6-{}", std::process::id());
    let repo = format!("{root}/repos/proj");
    let origin = format!("{root}/repos/origin.git");
    // Git in the fixtures answers to no config of the owner's.
    let git = format!("env GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 git -C {repo}");
    sh(
        format!("umask 077; rm -rf {root}; mkdir -p {root}/bin {root}/home {root}/run {repo}/src"),
        None,
    )
    .await;
    sh(
        format!("cat > {root}/bin/vults-wsl; chmod 755 {root}/bin/vults-wsl"),
        Some(bridge_bytes.clone()),
    )
    .await;
    println!(
        "bridge under test: {} bytes, at {root}/bin/vults-wsl",
        bridge_bytes.len()
    );
    sh(
        format!(
            "{git} init -q -b main; {git} config user.name t; {git} config user.email t@t; {git} config commit.gpgsign false"
        ),
        None,
    )
    .await;
    sh(
        format!("cat > {repo}/src/main.rs"),
        Some(b"fn main() {}\n".to_vec()),
    )
    .await;
    sh(format!("cat > {repo}/README.md"), Some(b"one\n".to_vec())).await;
    sh(format!("cat > {repo}/.gitignore"), Some(b"target/\n".to_vec())).await;
    sh(format!("{git} add .; {git} commit -q -m init"), None).await;
    sh(
        format!(
            "env GIT_CONFIG_GLOBAL=/dev/null git init -q --bare -b main {origin}; {git} remote add origin {origin}; {git} push -q origin main; {git} checkout -q -b feat/x"
        ),
        None,
    )
    .await;
    sh(format!("cat > {repo}/feature.txt"), Some(b"feature\n".to_vec())).await;
    sh(format!("{git} add .; {git} commit -q -m feature"), None).await;

    // The bridge, from its own folder, with a home and a socket folder of its own.
    let mut child = tokio::process::Command::new(vults_platform::wsl::exe().unwrap())
        .args([
            "--distribution",
            "archlinux",
            "--cd",
            "~",
            "--exec",
            "/usr/bin/env",
            &format!("HOME={root}/home"),
            &format!("VULTS_WSL_TEST_RUNTIME_DIR={root}/run"),
            "GIT_CONFIG_GLOBAL=/dev/null",
            &format!("{root}/bin/vults-wsl"),
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .creation_flags(START_FLAGS)
        .spawn()
        .unwrap();
    let (to, from) = (child.stdin.take().unwrap(), child.stdout.take().unwrap());
    let started = Instant::now();
    let bridge = connect(from, to, COLD_HELLO).await.unwrap();
    let hello = bridge.hello().clone();
    println!(
        "hello after {:?}: build {} bridge {} hook {} home {} sockets {:?}",
        started.elapsed(),
        hello.build,
        hello.bridge,
        hello.hook,
        hello.home,
        hello.sockets
    );
    assert!(
        !hello.sockets.is_empty()
            && hello.sockets.iter().all(|s| s.starts_with(&root))
            && hello.busy.is_empty(),
        "the bridge under test listens in its own folder and nowhere else: {:?}, left alone {:?}",
        hello.sockets,
        hello.busy
    );
    assert!(matches!(bridge.agreement(), Agreement::Full { .. }));
    let requests = bridge.requests();
    let (incoming, _heard) = mpsc::channel(8);
    let serving = tokio::spawn(bridge.serve(machine.clone(), incoming));

    // The repository and its branch, read from `.git` in the distro.
    let (at, took) = timed::<Option<RepoAt>>(&requests, ops::REPO_OF, &folder(&format!("{repo}/src"))).await;
    let at = at.unwrap();
    println!(
        "repo.of ({took:?}): root {} branch {:?} origin {:?} linked {} ahead {:?}",
        at.repo.root.display(),
        at.repo.branch,
        at.repo.origin,
        at.linked,
        at.ahead
    );
    assert_eq!(at.repo.root.to_string_lossy(), repo);
    assert_eq!(at.repo.branch.as_deref(), Some("feat/x"));
    assert!(!at.linked);

    // A turn: a look, the agent's commands write, a second look, what moved.
    let (before, took_before) = timed::<ops::Looked>(&requests, ops::REPO_LOOK, &folder(&repo)).await;
    sh(
        format!("cat > {repo}/src/main.rs"),
        Some(b"fn main() { run() }\n".to_vec()),
    )
    .await;
    sh(format!("cat > {repo}/notes.txt"), Some(b"n\n".to_vec())).await;
    let (after, took_after) = timed::<ops::Looked>(&requests, ops::REPO_LOOK, &folder(&repo)).await;
    let looks = ops::Looks {
        before: before.look.unwrap(),
        after: after.look.unwrap(),
    };
    let (changed, took) = timed::<Changed>(&requests, ops::REPO_CHANGED, &looks).await;
    println!(
        "repo.look ({took_before:?}, {took_after:?}), repo.changed ({took:?}): {:?}",
        changed.files
    );
    assert_eq!(
        changed.files,
        [format!("{repo}/notes.txt"), format!("{repo}/src/main.rs")]
    );

    // Uncommitted, against HEAD; the branch, against its base.
    let (shown, took) = timed::<Option<Shown>>(&requests, ops::REPO_DIFF, &folder(&repo)).await;
    let shown = shown.unwrap();
    println!(
        "repo.diff ({took:?}): {:?} cut {} mark {}",
        files(&shown.diff),
        shown.diff.cut,
        shown.mark
    );
    assert_eq!(files(&shown.diff), ["notes.txt +1 -0", "src/main.rs +1 -1"]);
    let (count, took) = timed::<ops::Count>(&requests, ops::REPO_CHANGES, &folder(&repo)).await;
    println!("repo.changes ({took:?}): {:?}", count.count);
    assert_eq!(count.count, Some(2));
    let (branch, took) = timed::<Option<BranchDiff>>(&requests, ops::REPO_BRANCH, &folder(&repo)).await;
    let branch = branch.unwrap();
    println!(
        "repo.branch ({took:?}): base {} ahead {} {:?}",
        branch.base,
        branch.ahead,
        files(&branch.diff)
    );
    assert_eq!((branch.base.as_str(), branch.ahead), ("origin/main", 1));
    assert_eq!(files(&branch.diff), ["feature.txt +1 -0"]);

    // The tree changes after the diff was shown: the commit is refused, nothing is committed.
    sh(format!("cat > {repo}/later.txt"), Some(b"x\n".to_vec())).await;
    let commit = |mark: &str| ops::Commit {
        cwd: repo.clone(),
        message: "second".into(),
        mark: mark.into(),
    };
    let (stale, took) =
        timed::<ops::Outcome<ops::Committed>>(&requests, ops::REPO_COMMIT, &commit(&shown.mark)).await;
    println!("repo.commit with the old mark ({took:?}): {stale:?}");
    assert_eq!(stale.into_result(), Err("stale".to_string()));
    assert_eq!(sh(format!("{git} rev-list --count HEAD"), None).await.trim(), "2");
    // Looked at again, the commit takes exactly what that diff showed.
    let (shown, _) = timed::<Option<Shown>>(&requests, ops::REPO_DIFF, &folder(&repo)).await;
    let shown = shown.unwrap();
    let (made, took) =
        timed::<ops::Outcome<ops::Committed>>(&requests, ops::REPO_COMMIT, &commit(&shown.mark)).await;
    let made = made.into_result().unwrap();
    println!(
        "repo.commit ({took:?}): {} after a diff of {:?}",
        made.id,
        files(&shown.diff)
    );
    let log = sh(
        format!("{git} log --format=%h:%an:%s -1; {git} status --porcelain"),
        None,
    )
    .await;
    println!("git log in the distro: {}", log.trim());
    assert_eq!(
        log.trim(),
        format!("{}:t:second", made.id),
        "committed, and the tree is clean"
    );

    // The branch checked out goes to origin; another name is refused.
    let push = |name: &str| ops::Push {
        cwd: repo.clone(),
        branch: name.into(),
    };
    let (wrong, _) = timed::<ops::Outcome<ops::Nothing>>(&requests, ops::REPO_PUSH, &push("main")).await;
    println!("repo.push of another branch: {wrong:?}");
    assert!(wrong.into_result().is_err());
    let (pushed, took) =
        timed::<ops::Outcome<ops::Nothing>>(&requests, ops::REPO_PUSH, &push("feat/x")).await;
    println!("repo.push ({took:?}): {pushed:?}");
    pushed.into_result().unwrap();
    let there = sh(
        format!("git -C {origin} rev-parse --short refs/heads/feat/x"),
        None,
    )
    .await;
    assert_eq!(there.trim(), made.id, "origin has the commit");
    let (at, _) = timed::<Option<RepoAt>>(&requests, ops::REPO_OF, &folder(&repo)).await;
    assert_eq!(at.unwrap().ahead, Some(0), "nothing ahead of its upstream now");

    // A worktree: planned beside, made, listed, kept while it holds work, removed when clean.
    let (plan, took) =
        timed::<ops::Outcome<WorktreePlan>>(&requests, ops::REPO_WORKTREE_PLAN, &folder(&repo)).await;
    let plan = plan.into_result().unwrap();
    let tree = plan.path.to_string_lossy().replace('\\', "/");
    println!(
        "repo.worktree.plan ({took:?}): {tree} on {} from {:?}",
        plan.branch, plan.base
    );
    assert!(tree.starts_with(&format!("{root}/repos/proj-")));
    let add = ops::WorktreeAdd {
        cwd: repo.clone(),
        path: tree.clone(),
        branch: plan.branch.clone(),
    };
    let (added, took) = timed::<ops::Outcome<ops::Nothing>>(&requests, ops::REPO_WORKTREE_ADD, &add).await;
    println!("repo.worktree.add ({took:?}): {added:?}");
    added.into_result().unwrap();
    let (rows, took) = timed::<Vec<TreeRow>>(&requests, ops::REPO_WORKTREES, &folder(&repo)).await;
    println!("repo.worktrees ({took:?}): {rows:?}");
    assert_eq!(rows.len(), 2);
    assert_eq!((rows[1].path.as_str(), rows[1].changes), (tree.as_str(), Some(0)));
    let (project, _) =
        timed::<ops::Root>(&requests, ops::REPO_PROJECT, &folder(&format!("{tree}/src"))).await;
    println!("repo.project of the worktree's src: {}", project.root);
    assert_eq!(project.root, format!("{repo}/src"));
    sh(format!("cat > {tree}/wip.txt"), Some(b"w\n".to_vec())).await;
    let remove = ops::WorktreeRemove { path: tree.clone() };
    let (kept, _) = timed::<ops::Outcome<ops::Nothing>>(&requests, ops::REPO_WORKTREE_REMOVE, &remove).await;
    println!("repo.worktree.remove with work in it: {kept:?}");
    assert!(kept.into_result().unwrap_err().contains("uncommitted"));
    assert_eq!(
        sh(format!("test -d {tree} && echo there"), None).await.trim(),
        "there"
    );
    sh(format!("rm {tree}/wip.txt"), None).await;
    let (gone, took) =
        timed::<ops::Outcome<ops::Nothing>>(&requests, ops::REPO_WORKTREE_REMOVE, &remove).await;
    println!("repo.worktree.remove, clean ({took:?}): {gone:?}");
    gone.into_result().unwrap();
    assert_eq!(
        sh(format!("test -d {tree} && echo there || echo gone"), None)
            .await
            .trim(),
        "gone"
    );

    // Files: the search behind `@`, and what a path is.
    let search = ops::Search {
        folder: repo.clone(),
        query: "main".into(),
    };
    let (hits, took) = timed::<Vec<Hit>>(&requests, ops::FILES_SEARCH, &search).await;
    println!("files.search main ({took:?}): {hits:?}");
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].path, "src/main.rs");
    for (path, kind) in [
        (repo.clone(), "dir"),
        (format!("{repo}/README.md"), "file"),
        (format!("{repo}/nope"), "none"),
    ] {
        let (stat, took) = timed::<Stat>(&requests, ops::FILES_STAT, &ops::PathOf { path }).await;
        println!("files.stat ({took:?}): {stat:?}");
        assert_eq!(stat.kind, kind);
    }

    // Paths, both ways, by the distro's own wslpath.
    let to = |to: ops::Side, paths: Vec<String>| ops::Translate { to, paths };
    let asked = vec![repo.clone(), "/".to_string(), "relative".to_string()];
    let (windows, took) = timed::<ops::Translated>(
        &requests,
        ops::PATH_TRANSLATE,
        &to(ops::Side::Windows, asked.clone()),
    )
    .await;
    println!(
        "path.translate to windows ({took:?}): {asked:?} -> {:?}",
        windows.paths
    );
    let network = windows.paths[0].clone().unwrap();
    assert_eq!(
        network,
        format!(r"\\wsl.localhost\archlinux{}", repo.replace('/', r"\"))
    );
    assert_eq!(windows.paths[2], None);
    let (again, took) = timed::<ops::Translated>(
        &requests,
        ops::PATH_TRANSLATE,
        &to(ops::Side::Windows, asked.clone()),
    )
    .await;
    println!("path.translate again, from what was kept ({took:?})");
    assert_eq!(again.paths, windows.paths);
    let asked = vec![
        network.clone(),
        network.replace("wsl.localhost", "wsl$"),
        r"\\wsl.localhost\another-distro\home".to_string(),
        r"Q:\nothing\here".to_string(),
    ];
    let (back, took) = timed::<ops::Translated>(
        &requests,
        ops::PATH_TRANSLATE,
        &to(ops::Side::Distro, asked.clone()),
    )
    .await;
    println!(
        "path.translate to distro ({took:?}): {asked:?} -> {:?}",
        back.paths
    );
    assert_eq!(back.paths, [Some(repo.clone()), Some(repo.clone()), None, None]);

    // A repository on the Windows side, seen from the distro through its mount: checked out
    // here by this computer's git with CRLF line ends, read there by the distro's git.
    let temp = std::env::temp_dir().join(format!("vults-wsl6-win-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&temp);
    std::fs::create_dir_all(temp.join("src")).unwrap();
    windows_git(&temp, &["init", "-q", "-b", "main"]);
    for (key, value) in [
        ("user.name", "t"),
        ("user.email", "t@t"),
        ("commit.gpgsign", "false"),
        ("core.autocrlf", "true"),
    ] {
        windows_git(&temp, &["config", key, value]);
    }
    for n in 0..200 {
        std::fs::write(temp.join("src").join(format!("f{n:03}.txt")), "one\r\ntwo\r\n").unwrap();
    }
    windows_git(&temp, &["add", "."]);
    windows_git(&temp, &["commit", "-qm", "init"]);
    let spelled = temp.to_string_lossy().into_owned();
    let (mounted, took) = timed::<ops::Translated>(
        &requests,
        ops::PATH_TRANSLATE,
        &to(ops::Side::Distro, vec![spelled.clone()]),
    )
    .await;
    println!(
        "path.translate to distro ({took:?}): {spelled} -> {:?}",
        mounted.paths
    );
    match mounted.paths[0].clone() {
        None => println!("no drive is mounted in this distro: a Windows folder has no path there"),
        Some(mounted) => {
            let (windows, _) = timed::<ops::Translated>(
                &requests,
                ops::PATH_TRANSLATE,
                &to(ops::Side::Windows, vec![mounted.clone()]),
            )
            .await;
            println!("and back: {mounted} -> {:?}", windows.paths);
            assert!(
                windows.paths[0]
                    .as_deref()
                    .is_some_and(|w| w.eq_ignore_ascii_case(&spelled)),
                "a mounted Windows folder is its Windows path again (Q9)"
            );
            let (at, took) = timed::<Option<RepoAt>>(&requests, ops::REPO_OF, &folder(&mounted)).await;
            println!(
                "repo.of on the mount ({took:?}): branch {:?}",
                at.as_ref().and_then(|a| a.repo.branch.clone())
            );
            assert!(at.is_some());
            let (count, took_changes) =
                timed::<ops::Count>(&requests, ops::REPO_CHANGES, &folder(&mounted)).await;
            let (shown, took_diff) =
                timed::<Option<Shown>>(&requests, ops::REPO_DIFF, &folder(&mounted)).await;
            let shown = shown.unwrap();
            let (look, took_look) = timed::<ops::Looked>(&requests, ops::REPO_LOOK, &folder(&mounted)).await;
            println!(
                "on the mount, 200 files with CRLF line ends: repo.changes {:?} ({took_changes:?}); repo.diff {} files, cut {} ({took_diff:?}); repo.look {:?} ({took_look:?})",
                count.count,
                shown.diff.files.len(),
                shown.diff.cut,
                look.look.is_some()
            );
            assert_eq!(
                count.count,
                Some(0),
                "line ends git converts on checkout are not a change"
            );
            // An edit there shows up, and is committed by the distro's git.
            std::fs::write(temp.join("src").join("f000.txt"), "one\r\ntwo\r\nthree\r\n").unwrap();
            let (count, took) = timed::<ops::Count>(&requests, ops::REPO_CHANGES, &folder(&mounted)).await;
            println!("after an edit: repo.changes {:?} ({took:?})", count.count);
            assert_eq!(count.count, Some(1));
        }
    }
    let _ = std::fs::remove_dir_all(&temp);

    // The app's side closes: the bridge leaves, and nothing of the test is left.
    serving.abort();
    let _ = serving.await;
    let _ = tokio::time::timeout(SOON, child.wait()).await;
    sh(format!("rm -rf {root}"), None).await;
    let left = sh(
        format!("ls -d {root} 2>/dev/null; ps -eo args | grep -c ^{root}/bin/vults-wsl; echo end"),
        None,
    )
    .await;
    println!("left in the distro: {}", left.trim().replace('\n', " "));
    assert_eq!(left.trim(), "0\nend", "no folder and no bridge of the test");
}
