//! Git and files of the distro's folders, answered by the code the app runs for its own computer
//! (`vults-workspace`): docs/dev/wsl.md, section D. Here it is a Linux build using the distro's
//! own `git`, config and credentials, at native speed; the app never runs its `git.exe` against
//! the distro's files.
//!
//! Every safety property is the shared code's own: a read runs no hook, filter or fsmonitor; a
//! commit takes only what the diff with that mark showed; a push sends only the branch checked
//! out, to `origin`; a worktree is removed only while clean. The bridge adds none and decides
//! nothing: a write happens only for the kind the app sent after the user's click.

use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::Value;
use vults_protocol::bridge::{self, ops};
use vults_workspace::{git, paths as search, wire};

use crate::paths::Translator;

/// Looks kept at once, how many files they may hold together, and for how long: a turn's first
/// look waits here for its last. A look that was dropped only costs that turn its list of files.
const MAX_LOOKS: usize = 48;
const MAX_LOOK_FILES: usize = 400_000;
const LOOK_LIFE: Duration = Duration::from_secs(12 * 60 * 60);

struct Kept {
    id: u64,
    at: Instant,
    files: usize,
    look: git::Look,
}

#[derive(Default)]
struct Looks {
    next: u64,
    kept: VecDeque<Kept>,
}

impl Looks {
    fn keep(&mut self, look: git::Look) -> u64 {
        self.next += 1;
        let files = look.len();
        self.kept.push_back(Kept {
            id: self.next,
            at: Instant::now(),
            files,
            look,
        });
        // The oldest go first: past the count, past the files held, or too old to be a turn's.
        while self.kept.len() > MAX_LOOKS
            || self.kept.iter().map(|k| k.files).sum::<usize>() > MAX_LOOK_FILES
            || self.kept.front().is_some_and(|k| k.at.elapsed() > LOOK_LIFE)
        {
            if self.kept.len() <= 1 {
                break;
            }
            self.kept.pop_front();
        }
        self.next
    }

    fn take(&mut self, id: u64) -> Option<git::Look> {
        let at = self.kept.iter().position(|k| k.id == id)?;
        self.kept.remove(at).map(|k| k.look)
    }
}

/// The distro's folders, as the user whose agents the bridge serves.
pub struct Workspace {
    /// Never read as a repository, nor anything above it: a dotfiles repository is no project.
    home: PathBuf,
    looks: Mutex<Looks>,
    translator: Translator,
    /// The text of `/proc/mounts`: where the Windows drives are, for the translation.
    mounts: fn() -> String,
    /// What a request may name as a folder ([`ops::is_distro_path`]). A field so the tests,
    /// which also run on Windows, can name a folder of the computer they run on.
    names_a_folder: fn(&str) -> bool,
}

impl std::fmt::Debug for Workspace {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Workspace")
            .field("home", &self.home)
            .finish_non_exhaustive()
    }
}

fn args<T: serde::de::DeserializeOwned>(args: Value) -> Result<T, &'static str> {
    serde_json::from_value(args).map_err(|_| bridge::ERR_ARGS)
}

fn ok<T: serde::Serialize>(answer: &T) -> Result<Value, &'static str> {
    serde_json::to_value(answer).map_err(|_| bridge::ERR_FAILED)
}

/// The first line of what was refused, for the bridge's own log: never a file's content.
fn first_line(why: &str) -> &str {
    why.lines().next().unwrap_or("")
}

impl Workspace {
    pub fn new(home: PathBuf) -> Self {
        Self {
            home,
            looks: Mutex::new(Looks::default()),
            translator: Translator::new(|_| None),
            mounts: String::new,
            names_a_folder: ops::is_distro_path,
        }
    }

    /// A folder a request named: an absolute path of the distro, or the request is malformed.
    fn folder<'a>(&self, path: &'a str) -> Result<&'a Path, &'static str> {
        if (self.names_a_folder)(path) {
            Ok(Path::new(path))
        } else {
            Err(bridge::ERR_ARGS)
        }
    }

    /// A roost's shared instructions file (docs/dev/wsl.md, D13), for the repository the folder
    /// is in: the same code the app runs for its own. A write goes only to the file a preview
    /// named, over the bytes its fingerprint came from, with its backup in `~/.vults/backups`.
    fn share(&self, op: ops::Op, asked: Value) -> Result<Value, &'static str> {
        use vults_workspace::share;
        if op == ops::ROOST_SHARE_APPLY {
            let asked: ops::ShareApply = args(asked)?;
            let file = self.folder(&asked.file)?;
            let roots: Vec<PathBuf> =
                vults_workspace::repo::repo_within(self.folder(&asked.cwd)?, &self.home)
                    .map(|repo| repo.root)
                    .into_iter()
                    .collect();
            let backups = self.home.join(".vults").join("backups");
            let applied = share::apply(
                &roots,
                file,
                &asked.fingerprint,
                &backups,
                std::time::SystemTime::now(),
            )
            .map(|backup| ops::Applied {
                path: file.display().to_string(),
                backup: backup.map(|b| b.display().to_string()),
            });
            match &applied {
                Ok(_) => eprintln!("vults-wsl: {} now reads its AGENTS.md", file.display()),
                Err(why) => eprintln!("vults-wsl: {} not written: {why}", file.display()),
            }
            return ok(&ops::Outcome::of(applied));
        }
        let asked: ops::Folder = args(asked)?;
        let roots: Vec<PathBuf> = vults_workspace::repo::repo_within(self.folder(&asked.cwd)?, &self.home)
            .map(|repo| repo.root)
            .into_iter()
            .collect();
        if op == ops::ROOST_SHARE {
            return ok(&ops::Sharing {
                agents: roots
                    .first()
                    .map(|root| share::sharing(root))
                    .unwrap_or_default()
                    .into(),
            });
        }
        let preview = share::preview(&roots).map(|(file, p)| ops::SharePreview {
            file: file.display().to_string(),
            diff: p.diff,
            fingerprint: p.fingerprint,
        });
        ok(&ops::Outcome::of(preview))
    }

    /// With the distro's `wslpath` run by `run`, and its mounts read by `mounts`.
    pub fn with_paths(
        mut self,
        run: impl Fn(&[&str]) -> Option<String> + Send + Sync + 'static,
        mounts: fn() -> String,
    ) -> Self {
        self.translator = Translator::new(run);
        self.mounts = mounts;
        self
    }

    fn looks(&self) -> std::sync::MutexGuard<'_, Looks> {
        self.looks.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Answers `op` when it is one of the workspace's kinds; any other gets its arguments back.
    pub fn answer(&self, op: ops::Op, asked: Value) -> Result<Result<Value, &'static str>, Value> {
        let known = [
            ops::REPO_OF,
            ops::REPO_LOOK,
            ops::REPO_CHANGED,
            ops::REPO_DIFF,
            ops::REPO_BRANCH,
            ops::REPO_CHANGES,
            ops::REPO_COMMIT,
            ops::REPO_PUSH,
            ops::REPO_WORKTREES,
            ops::REPO_WORKTREE_PLAN,
            ops::REPO_WORKTREE_ADD,
            ops::REPO_WORKTREE_REMOVE,
            ops::REPO_PROJECT,
            ops::REPO_ACTIONS,
            ops::FILES_SEARCH,
            ops::FILES_STAT,
            ops::PATH_TRANSLATE,
            ops::FILES_WORDS,
            ops::SKILLS_LIST,
            ops::ROOST_SHARE,
            ops::ROOST_SHARE_PREVIEW,
            ops::ROOST_SHARE_APPLY,
        ];
        if known.contains(&op) || crate::checkpoint::is_op(op) {
            Ok(self.answered(op, asked))
        } else {
            Err(asked)
        }
    }

    fn answered(&self, op: ops::Op, asked: Value) -> Result<Value, &'static str> {
        // A diff is trimmed to what one frame holds, and its mark is of what is sent.
        let budget = Some(wire::ANSWER_BYTES);
        if crate::checkpoint::is_op(op) {
            return crate::checkpoint::answer(op, asked, &|path| self.folder(path));
        }
        if op == ops::SKILLS_LIST {
            let asked: ops::Folder = args(asked)?;
            let dirs = vults_agents::skills::dirs(&self.home, Some(self.folder(&asked.cwd)?));
            let skills = vults_agents::skills::read(&dirs)
                .into_iter()
                .take(ops::MAX_SKILLS)
                .map(|s| ops::Skill {
                    name: s.name,
                    about: s.about,
                })
                .collect();
            return ok(&ops::Skills { skills });
        }
        if op == ops::ROOST_SHARE || op == ops::ROOST_SHARE_PREVIEW || op == ops::ROOST_SHARE_APPLY {
            return self.share(op, asked);
        }
        if op == ops::FILES_WORDS {
            let asked: ops::Folder = args(asked)?;
            let repo = vults_workspace::repo::repo_within(self.folder(&asked.cwd)?, &self.home);
            ok(&match repo {
                Some(repo) => ops::Words {
                    root: Some(repo.root.display().to_string()),
                    name: repo.name(),
                    words: vults_workspace::words::extract(&repo),
                },
                None => ops::Words::default(),
            })
        } else if op == ops::REPO_OF {
            let asked: ops::Folder = args(asked)?;
            ok(&wire::repo_at(self.folder(&asked.cwd)?, &self.home))
        } else if op == ops::REPO_LOOK {
            let asked: ops::Folder = args(asked)?;
            let look = git::look(self.folder(&asked.cwd)?);
            ok(&ops::Looked {
                look: look.map(|look| self.looks().keep(look)),
            })
        } else if op == ops::REPO_CHANGED {
            let asked: ops::Looks = args(asked)?;
            let (before, after) = {
                let mut looks = self.looks();
                (looks.take(asked.before), looks.take(asked.after))
            };
            // A look this bridge no longer has (it restarted, or dropped it): nothing to compare.
            ok(&match (before, after) {
                (Some(before), Some(after)) => wire::changed(&before, &after),
                _ => wire::Changed::default(),
            })
        } else if op == ops::REPO_DIFF {
            let asked: ops::Folder = args(asked)?;
            ok(&wire::shown(self.folder(&asked.cwd)?, budget))
        } else if op == ops::REPO_BRANCH {
            let asked: ops::Folder = args(asked)?;
            ok(&wire::branch(self.folder(&asked.cwd)?, budget))
        } else if op == ops::REPO_CHANGES {
            let asked: ops::Folder = args(asked)?;
            ok(&ops::Count {
                count: git::changes(self.folder(&asked.cwd)?).map(|n| n as u64),
            })
        } else if op == ops::REPO_COMMIT {
            let asked: ops::Commit = args(asked)?;
            let cwd = self.folder(&asked.cwd)?;
            if asked.message.trim().is_empty() || asked.message.len() > ops::MAX_MESSAGE_TEXT {
                return Err(bridge::ERR_ARGS);
            }
            let made = wire::commit(cwd, asked.message.trim(), &asked.mark, budget);
            // The bridge's own log (standard error, which the app keeps): the folder, no content.
            match &made {
                Ok(id) => eprintln!("vults-wsl: commit {id} in {}", cwd.display()),
                Err(why) => eprintln!("vults-wsl: no commit in {}: {}", cwd.display(), first_line(why)),
            }
            ok(&ops::Outcome::of(made.map(|id| ops::Committed { id })))
        } else if op == ops::REPO_PUSH {
            let asked: ops::Push = args(asked)?;
            let cwd = self.folder(&asked.cwd)?;
            if asked.branch.len() > ops::MAX_PATH {
                return Err(bridge::ERR_ARGS);
            }
            let pushed = git::push(cwd, &asked.branch);
            match &pushed {
                Ok(()) => eprintln!("vults-wsl: pushed {} from {}", asked.branch, cwd.display()),
                Err(why) => eprintln!("vults-wsl: no push from {}: {}", cwd.display(), first_line(why)),
            }
            ok(&ops::Outcome::of(pushed.map(|()| ops::Nothing {})))
        } else if op == ops::REPO_WORKTREES {
            let asked: ops::Folder = args(asked)?;
            ok(&wire::tree_rows(self.folder(&asked.cwd)?, &self.home))
        } else if op == ops::REPO_WORKTREE_PLAN {
            let asked: ops::Folder = args(asked)?;
            ok(&ops::Outcome::of(git::worktree_plan(self.folder(&asked.cwd)?)))
        } else if op == ops::REPO_WORKTREE_ADD {
            let asked: ops::WorktreeAdd = args(asked)?;
            let (cwd, path) = (self.folder(&asked.cwd)?, self.folder(&asked.path)?);
            if asked.branch.len() > ops::MAX_PATH {
                return Err(bridge::ERR_ARGS);
            }
            let made = git::worktree_add(cwd, path, &asked.branch);
            if made.is_ok() {
                eprintln!("vults-wsl: worktree made at {}", path.display());
            }
            ok(&ops::Outcome::of(made.map(|()| ops::Nothing {})))
        } else if op == ops::REPO_WORKTREE_REMOVE {
            let asked: ops::WorktreeRemove = args(asked)?;
            let path = self.folder(&asked.path)?;
            let gone = git::worktree_remove(path);
            if gone.is_ok() {
                eprintln!("vults-wsl: worktree removed at {}", path.display());
            }
            ok(&ops::Outcome::of(gone.map(|()| ops::Nothing {})))
        } else if op == ops::REPO_PROJECT {
            let asked: ops::Folder = args(asked)?;
            ok(&ops::Root {
                root: git::project_root(self.folder(&asked.cwd)?).display().to_string(),
            })
        } else if op == ops::REPO_ACTIONS {
            let asked: ops::Folder = args(asked)?;
            ok(&ops::Outcome::of(git::actions_file(self.folder(&asked.cwd)?)))
        } else if op == ops::FILES_SEARCH {
            let asked: ops::Search = args(asked)?;
            let dir = self.folder(&asked.folder)?;
            if asked.query.len() > ops::MAX_PATH {
                return Err(bridge::ERR_ARGS);
            }
            ok(&if dir.is_dir() {
                search::find(dir, &asked.query)
            } else {
                Vec::new()
            })
        } else if op == ops::FILES_STAT {
            let asked: ops::PathOf = args(asked)?;
            ok(&wire::stat(self.folder(&asked.path)?))
        } else if op == ops::PATH_TRANSLATE {
            let asked: ops::Translate = args(asked)?;
            if asked.paths.len() > ops::MAX_PATHS || asked.paths.iter().any(|p| p.len() > ops::MAX_PATH) {
                return Err(bridge::ERR_ARGS);
            }
            let mounts = (self.mounts)();
            let paths = asked
                .paths
                .iter()
                .map(|path| match asked.to {
                    ops::Side::Windows => self.translator.to_windows(&mounts, path),
                    ops::Side::Distro => self.translator.to_distro(&mounts, path),
                })
                .collect();
            ok(&ops::Translated { paths })
        } else {
            Err(bridge::ERR_UNSUPPORTED)
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use serde::de::DeserializeOwned;
    use serde_json::json;
    use std::process::Command;
    use vults_workspace::Repo;

    /// A repository of its own under the temporary folder, with one commit on `main`.
    struct Fixture {
        root: PathBuf,
        repo: PathBuf,
        ws: Workspace,
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }

    fn run(dir: &Path, args: &[&str]) {
        let out = Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(args)
            .output()
            .unwrap();
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    }

    fn fixture(name: &str) -> Fixture {
        let root = std::env::temp_dir().join(format!("vults-wsl-workspace-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let repo = root.join("proj");
        std::fs::create_dir_all(repo.join("src")).unwrap();
        run(&repo, &["init", "-q", "-b", "main"]);
        run(&repo, &["config", "user.name", "t"]);
        run(&repo, &["config", "user.email", "t@t"]);
        run(&repo, &["config", "commit.gpgsign", "false"]);
        run(&repo, &["config", "core.autocrlf", "false"]);
        std::fs::write(repo.join("src/main.rs"), "fn main() {}\n").unwrap();
        std::fs::write(repo.join("README.md"), "one\n").unwrap();
        run(&repo, &["add", "."]);
        run(&repo, &["commit", "-qm", "init"]);
        let mut ws = Workspace::new(root.join("home"));
        // These tests also run on Windows, where a folder is no path of a distro.
        ws.names_a_folder = |path| Path::new(path).is_absolute();
        Fixture { root, repo, ws }
    }

    fn asked(f: &Fixture, op: ops::Op, args: Value) -> Value {
        f.ws.answered(op, args).unwrap()
    }

    fn done<T: DeserializeOwned>(answer: Value) -> T {
        let outcome: ops::Outcome<T> = serde_json::from_value(answer).unwrap();
        outcome.into_result().unwrap()
    }

    fn refused(answer: Value) -> String {
        let outcome: ops::Outcome<Value> = serde_json::from_value(answer).unwrap();
        outcome.into_result().unwrap_err()
    }

    fn at(path: &Path) -> String {
        path.display().to_string()
    }

    #[test]
    fn a_folders_skills_and_its_shared_instructions_file_are_read_and_written_here() {
        let f = fixture("share");
        let skill = |dir: PathBuf, name: &str| {
            std::fs::create_dir_all(dir.join(name)).unwrap();
            std::fs::write(
                dir.join(name).join("SKILL.md"),
                format!("---\nname: {name}\ndescription: The {name} skill\n---\nbody\n"),
            )
            .unwrap();
        };
        skill(f.root.join("home/.claude/skills"), "review");
        skill(f.repo.join(".claude/skills"), "deploy");
        let cwd = json!({ "cwd": at(&f.repo) });
        let skills: ops::Skills = serde_json::from_value(asked(&f, ops::SKILLS_LIST, cwd.clone())).unwrap();
        let names: Vec<_> = skills.skills.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, ["deploy", "review"], "the home's and the folder's");
        assert_eq!(skills.skills[1].about, "The review skill");

        let sharing = |f: &Fixture| -> String {
            serde_json::from_value::<ops::Sharing>(asked(f, ops::ROOST_SHARE, cwd.clone()))
                .unwrap()
                .agents
        };
        assert_eq!(sharing(&f), "", "no AGENTS.md");
        std::fs::write(f.repo.join("AGENTS.md"), "- Run the tests.\n").unwrap();
        assert_eq!(sharing(&f), "offer");
        let seen: ops::SharePreview = done(asked(&f, ops::ROOST_SHARE_PREVIEW, cwd.clone()));
        assert_eq!(seen.file, at(&f.repo.join("CLAUDE.md")));
        assert!(seen.diff.contains("+@AGENTS.md"), "{}", seen.diff);
        let apply = |file: &str, fingerprint: &str| json!({ "cwd": at(&f.repo), "file": file, "fingerprint": fingerprint });
        // Another file than the one Claude Code reads, or a fingerprint never shown: refused.
        let other = at(&f.repo.join("README.md"));
        assert_eq!(
            refused(asked(
                &f,
                ops::ROOST_SHARE_APPLY,
                apply(&other, &seen.fingerprint)
            )),
            vults_workspace::share::LOOK_AGAIN
        );
        assert!(!refused(asked(&f, ops::ROOST_SHARE_APPLY, apply(&seen.file, "00ff"))).is_empty());
        assert_eq!(
            std::fs::read_to_string(f.repo.join("README.md")).unwrap(),
            "one\n"
        );
        let done_: ops::Applied = done(asked(
            &f,
            ops::ROOST_SHARE_APPLY,
            apply(&seen.file, &seen.fingerprint),
        ));
        assert_eq!(done_.backup, None, "a new file has nothing to back up");
        assert_eq!(
            std::fs::read_to_string(f.repo.join("CLAUDE.md")).unwrap(),
            "@AGENTS.md\n"
        );
        assert_eq!(sharing(&f), "shared");
        // A file that was there is backed up in the distro's own folder, never in the repository.
        std::fs::write(f.repo.join("CLAUDE.md"), "# Rules\n").unwrap();
        let seen: ops::SharePreview = done(asked(&f, ops::ROOST_SHARE_PREVIEW, cwd.clone()));
        let done_: ops::Applied = done(asked(
            &f,
            ops::ROOST_SHARE_APPLY,
            apply(&seen.file, &seen.fingerprint),
        ));
        let backup = PathBuf::from(done_.backup.expect("backed up"));
        assert!(
            backup.starts_with(f.root.join("home/.vults/backups")),
            "{}",
            backup.display()
        );
        assert_eq!(std::fs::read_to_string(&backup).unwrap(), "# Rules\n");
        // Outside a repository: nothing to share, nothing written.
        let outside = json!({ "cwd": at(&f.root.join("home")) });
        assert_eq!(
            serde_json::from_value::<ops::Sharing>(asked(&f, ops::ROOST_SHARE, outside.clone()))
                .unwrap()
                .agents,
            ""
        );
        assert_eq!(
            refused(asked(&f, ops::ROOST_SHARE_PREVIEW, outside)),
            vults_workspace::share::NOTHING_TO_SHARE
        );
    }

    #[test]
    fn the_repository_its_branch_and_a_look_before_and_after_a_turn() {
        let f = fixture("look");
        let cwd = json!({ "cwd": at(&f.repo.join("src")) });
        let repo: Option<wire::RepoAt> =
            serde_json::from_value(asked(&f, ops::REPO_OF, cwd.clone())).unwrap();
        let repo = repo.unwrap();
        assert_eq!(repo.repo.root, f.repo);
        assert_eq!(repo.repo.branch.as_deref(), Some("main"));
        assert!(!repo.linked && repo.ahead.is_none() && repo.repo.local_only());
        let _: Repo = repo.repo;

        let before: ops::Looked = serde_json::from_value(asked(&f, ops::REPO_LOOK, cwd.clone())).unwrap();
        std::thread::sleep(Duration::from_millis(20));
        std::fs::write(f.repo.join("src/main.rs"), "fn main() { run() }\n").unwrap();
        std::fs::write(f.repo.join("new.txt"), "n\n").unwrap();
        let after: ops::Looked = serde_json::from_value(asked(&f, ops::REPO_LOOK, cwd)).unwrap();
        let (before, after) = (before.look.unwrap(), after.look.unwrap());
        assert_ne!(before, after);
        let looks = json!({ "before": before, "after": after });
        let changed: wire::Changed =
            serde_json::from_value(asked(&f, ops::REPO_CHANGED, looks.clone())).unwrap();
        let names: Vec<_> = changed
            .files
            .iter()
            .map(|file| {
                Path::new(file)
                    .strip_prefix(&f.repo)
                    .unwrap()
                    .to_string_lossy()
                    .replace('\\', "/")
            })
            .collect();
        assert_eq!(names, ["new.txt", "src/main.rs"]);
        assert!(!changed.cut);
        // The two looks were forgotten with their answer: asked again, there is nothing to compare.
        let again: wire::Changed = serde_json::from_value(asked(&f, ops::REPO_CHANGED, looks)).unwrap();
        assert!(again.files.is_empty());
        // Outside a repository there is no look, and that is an answer.
        let none: ops::Looked =
            serde_json::from_value(asked(&f, ops::REPO_LOOK, json!({ "cwd": at(&f.root) }))).unwrap();
        assert_eq!(none.look, None);
    }

    #[test]
    fn a_commit_takes_what_the_diff_showed_and_is_refused_when_the_tree_moved() {
        let f = fixture("commit");
        let cwd = json!({ "cwd": at(&f.repo) });
        std::fs::write(f.repo.join("README.md"), "one\ntwo\n").unwrap();
        let shown: Option<wire::Shown> =
            serde_json::from_value(asked(&f, ops::REPO_DIFF, cwd.clone())).unwrap();
        let shown = shown.unwrap();
        assert_eq!(shown.diff.files.len(), 1);
        assert_eq!((shown.diff.files[0].added, shown.diff.files[0].removed), (1, 0));
        let count: ops::Count = serde_json::from_value(asked(&f, ops::REPO_CHANGES, cwd.clone())).unwrap();
        assert_eq!(count.count, Some(1));

        // The tree moved after the diff was shown: nothing is committed.
        std::fs::write(f.repo.join("later.txt"), "x\n").unwrap();
        let commit = |mark: &str| json!({ "cwd": at(&f.repo), "message": "second", "mark": mark });
        assert_eq!(refused(asked(&f, ops::REPO_COMMIT, commit(&shown.mark))), "stale");
        let log = Command::new("git")
            .arg("-C")
            .arg(&f.repo)
            .args(["rev-list", "--count", "HEAD"])
            .output()
            .unwrap();
        assert_eq!(String::from_utf8_lossy(&log.stdout).trim(), "1");

        // Looked at again, the same click commits exactly that.
        let shown: Option<wire::Shown> =
            serde_json::from_value(asked(&f, ops::REPO_DIFF, cwd.clone())).unwrap();
        let made: ops::Committed = done(asked(&f, ops::REPO_COMMIT, commit(&shown.unwrap().mark)));
        assert!(made.id.len() >= 7 && made.id.bytes().all(|b| b.is_ascii_hexdigit()));
        let count: ops::Count = serde_json::from_value(asked(&f, ops::REPO_CHANGES, cwd)).unwrap();
        assert_eq!(count.count, Some(0));
        // A commit with no message is a malformed request, never a write.
        let empty = json!({ "cwd": at(&f.repo), "message": "  ", "mark": "0" });
        assert_eq!(f.ws.answered(ops::REPO_COMMIT, empty), Err(bridge::ERR_ARGS));
    }

    #[test]
    fn a_branch_is_compared_with_its_base_and_only_the_branch_checked_out_is_pushed() {
        let f = fixture("branch");
        // A bare repository beside it stands for origin.
        let origin = f.root.join("origin.git");
        let made = Command::new("git")
            .args(["init", "-q", "--bare", "-b", "main"])
            .arg(&origin)
            .output()
            .unwrap();
        assert!(made.status.success());
        run(&f.repo, &["remote", "add", "origin", &at(&origin)]);
        run(&f.repo, &["push", "-q", "origin", "main"]);
        run(&f.repo, &["checkout", "-q", "-b", "feat/x"]);
        std::fs::write(f.repo.join("feature.txt"), "f\n").unwrap();
        run(&f.repo, &["add", "."]);
        run(&f.repo, &["commit", "-qm", "feature"]);
        let cwd = json!({ "cwd": at(&f.repo) });
        let branch: Option<git::BranchDiff> =
            serde_json::from_value(asked(&f, ops::REPO_BRANCH, cwd)).unwrap();
        let branch = branch.unwrap();
        assert_eq!((branch.base.as_str(), branch.ahead), ("origin/main", 1));
        assert_eq!(branch.diff.files[0].path, "feature.txt");

        let push = |name: &str| json!({ "cwd": at(&f.repo), "branch": name });
        assert!(refused(asked(&f, ops::REPO_PUSH, push("main"))).contains("another branch"));
        let _: ops::Nothing = done(asked(&f, ops::REPO_PUSH, push("feat/x")));
        let there = Command::new("git")
            .arg("-C")
            .arg(&origin)
            .args(["rev-parse", "--verify", "refs/heads/feat/x"])
            .output()
            .unwrap();
        assert!(there.status.success(), "the branch reached origin");
        assert!(refused(asked(&f, ops::REPO_PUSH, push("--mirror"))).contains("branch name"));
    }

    #[test]
    fn a_worktree_is_planned_made_listed_and_removed_only_when_clean() {
        let f = fixture("trees");
        let cwd = json!({ "cwd": at(&f.repo) });
        let plan: git::WorktreePlan = done(asked(&f, ops::REPO_WORKTREE_PLAN, cwd.clone()));
        assert_eq!(plan.path.parent(), f.repo.parent());
        assert!(plan.branch.starts_with("vults/") && plan.base.as_deref() == Some("main"));
        let add = json!({ "cwd": at(&f.repo), "path": at(&plan.path), "branch": plan.branch });
        let _: ops::Nothing = done(asked(&f, ops::REPO_WORKTREE_ADD, add.clone()));
        assert!(refused(asked(&f, ops::REPO_WORKTREE_ADD, add)).contains("exists already"));

        let rows: Vec<wire::TreeRow> = serde_json::from_value(asked(&f, ops::REPO_WORKTREES, cwd)).unwrap();
        assert_eq!(rows.len(), 2);
        assert!(rows[0].current && !rows[1].current);
        assert_eq!(rows[1].branch.as_deref(), Some(plan.branch.as_str()));
        assert_eq!(rows[1].changes, Some(0));
        // Its project record is the main checkout's.
        let root: ops::Root =
            serde_json::from_value(asked(&f, ops::REPO_PROJECT, json!({ "cwd": at(&plan.path) }))).unwrap();
        assert_eq!(
            Path::new(&root.root).canonicalize().unwrap(),
            f.repo.canonicalize().unwrap()
        );

        std::fs::write(plan.path.join("wip.txt"), "w\n").unwrap();
        let remove = json!({ "path": at(&plan.path) });
        assert!(refused(asked(&f, ops::REPO_WORKTREE_REMOVE, remove.clone())).contains("uncommitted"));
        assert!(plan.path.is_dir(), "a worktree with work in it stays");
        std::fs::remove_file(plan.path.join("wip.txt")).unwrap();
        let _: ops::Nothing = done(asked(&f, ops::REPO_WORKTREE_REMOVE, remove));
        assert!(!plan.path.exists());
        // The main checkout is never removed.
        let main = json!({ "path": at(&f.repo) });
        assert!(refused(asked(&f, ops::REPO_WORKTREE_REMOVE, main)).contains("never the main"));
    }

    #[test]
    fn files_are_searched_and_told_apart_and_proposed_actions_are_read() {
        let f = fixture("files");
        let search = json!({ "folder": at(&f.repo), "query": "main" });
        let hits: Vec<search::Hit> = serde_json::from_value(asked(&f, ops::FILES_SEARCH, search)).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!((hits[0].path.as_str(), hits[0].dir), ("src/main.rs", false));
        let gone = json!({ "folder": at(&f.repo.join("nowhere")), "query": "main" });
        let none: Vec<search::Hit> = serde_json::from_value(asked(&f, ops::FILES_SEARCH, gone)).unwrap();
        assert!(none.is_empty());

        let stat = |path: &Path| -> wire::Stat {
            serde_json::from_value(asked(&f, ops::FILES_STAT, json!({ "path": at(path) }))).unwrap()
        };
        assert_eq!(stat(&f.repo).kind, "dir");
        assert_eq!(stat(&f.repo.join("README.md")).kind, "file");
        assert_eq!(stat(&f.repo.join("nope")).kind, "none");

        let cwd = json!({ "cwd": at(&f.repo) });
        let none: Option<String> = done(asked(&f, ops::REPO_ACTIONS, cwd.clone()));
        assert_eq!(none, None);
        std::fs::create_dir_all(f.repo.join(".vults")).unwrap();
        std::fs::write(f.repo.join(".vults/actions.json"), "[]").unwrap();
        let text: Option<String> = done(asked(&f, ops::REPO_ACTIONS, cwd));
        assert_eq!(text.as_deref(), Some("[]"));
    }

    #[test]
    fn a_path_that_is_not_the_distros_is_a_malformed_request() {
        let ws = Workspace::new(PathBuf::from("/home/ana"));
        for (op, args) in [
            (ops::REPO_OF, json!({ "cwd": "proj" })),
            (ops::REPO_DIFF, json!({ "cwd": "C:\\proj" })),
            (ops::REPO_DIFF, json!({})),
            (ops::REPO_COMMIT, json!({ "cwd": "/p", "message": "m" })),
            (
                ops::REPO_PUSH,
                json!({ "cwd": "\\\\wsl.localhost\\x\\p", "branch": "main" }),
            ),
            (
                ops::REPO_WORKTREE_ADD,
                json!({ "cwd": "/p", "path": "../q", "branch": "vults/a" }),
            ),
            (ops::REPO_WORKTREE_REMOVE, json!({ "path": "" })),
            (ops::FILES_SEARCH, json!({ "folder": "p", "query": "a" })),
            (ops::FILES_STAT, json!({ "path": "a\nb" })),
            (ops::REPO_CHANGED, json!({ "before": "1", "after": 2 })),
            (ops::PATH_TRANSLATE, json!({ "to": "mars", "paths": [] })),
        ] {
            assert_eq!(ws.answer(op, args).unwrap(), Err(bridge::ERR_ARGS), "{}", op.name);
        }
        assert!(ws.answer(ops::WHICH, json!({})).is_err(), "not one of its kinds");
    }

    #[test]
    fn paths_are_translated_by_the_distros_own_wslpath() {
        let ws = Workspace::new(PathBuf::from("/home/ana")).with_paths(
            |args| match args {
                ["-w", "/"] => Some("\\\\wsl.localhost\\Ubuntu\\".into()),
                ["-w", "/mnt/c"] => Some("C:\\".into()),
                _ => None,
            },
            || "C:\\134 /mnt/c 9p rw,aname=drvfs 0 0\n".to_string(),
        );
        let to = |side: &str, paths: Value| -> ops::Translated {
            let args = json!({ "to": side, "paths": paths });
            serde_json::from_value(ws.answer(ops::PATH_TRANSLATE, args).unwrap().unwrap()).unwrap()
        };
        assert_eq!(
            to("windows", json!(["/mnt/c/proj", "/home/ana/proj", "relative"])).paths,
            [
                Some("C:\\proj".to_string()),
                Some("\\\\wsl.localhost\\Ubuntu\\home\\ana\\proj".to_string()),
                None
            ]
        );
        assert_eq!(
            to(
                "distro",
                json!(["C:\\proj", "D:\\other", "\\\\wsl$\\Ubuntu\\home\\ana"])
            )
            .paths,
            [
                Some("/mnt/c/proj".to_string()),
                None,
                Some("/home/ana".to_string())
            ]
        );
        let many: Vec<String> = (0..=ops::MAX_PATHS).map(|n| format!("/p/{n}")).collect();
        let args = json!({ "to": "windows", "paths": many });
        assert_eq!(
            ws.answer(ops::PATH_TRANSLATE, args).unwrap(),
            Err(bridge::ERR_ARGS)
        );
    }

    #[test]
    fn looks_are_few_and_the_oldest_go_first() {
        let f = fixture("kept");
        let look = git::look(&f.repo).unwrap();
        let mut looks = Looks::default();
        let first = looks.keep(look.clone());
        for _ in 0..MAX_LOOKS {
            looks.keep(look.clone());
        }
        assert_eq!(looks.kept.len(), MAX_LOOKS);
        assert!(looks.take(first).is_none(), "the oldest was dropped");
        let last = looks.next;
        assert!(looks.take(last).is_some());
        assert!(looks.take(last).is_none(), "a look is taken once");
    }
}
