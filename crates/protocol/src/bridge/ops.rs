//! The request kinds of [`super::Frame::Req`]: what the app asks a bridge to do in its distro,
//! each with a name and its own version. A bridge that lacks a kind, or has it in another
//! version, answers [`super::ERR_UNSUPPORTED`]: the app then says the distro's bridge must be
//! updated, and nothing else on the stream changes.
//!
//! A request's `args` and its `ok` are the JSON of the types here. An `err` is a code
//! ([`super::ERR_ARGS`] and its neighbours), never a sentence. What a kind itself refuses (an
//! agent's file changed since its preview, a config that cannot be read) is not an `err`: it is
//! an [`Outcome::Refused`] inside `ok`, in the words the same refusal has on this computer.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// A request kind, in the version this build speaks.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Op {
    pub name: &'static str,
    pub v: u32,
}

/// How an agent's setup stands in the distro. Takes [`Agent`], gives the install status
/// (`vults_agents::install::Status`). Reads only.
pub const CONFIG_STATUS: Op = Op {
    name: "config.status",
    v: 1,
};
/// What installing or removing an agent's hooks would change. Takes [`Change`], gives the diff
/// and its fingerprint (`vults_agents::install::Preview`). Reads only.
pub const CONFIG_PREVIEW: Op = Op {
    name: "config.preview",
    v: 1,
};
/// Writes what a preview showed, after a dated backup. Takes [`Apply`], gives [`Applied`]. The
/// one kind that writes an agent's config: the bridge reads the files again and refuses when
/// they are no longer the ones `fingerprint` was computed from.
pub const CONFIG_APPLY: Op = Op {
    name: "config.apply",
    v: 1,
};
/// Where commands are, by the `PATH` of the user's login shell (a CLI installed by mise or nvm
/// is on no other). Takes [`Which`], gives [`Found`]. Runs none of the commands it finds.
pub const WHICH: Op = Op { name: "which", v: 1 };

// --- Git and files of a folder in the distro (docs/dev/wsl.md, section D) ---------------------
//
// Each runs whole inside the distro, with its own `git`, by the code the app runs for its own
// computer (`vults-workspace`). A folder is an absolute path of the distro. The reads run no
// hook, filter or fsmonitor; the writes happen only for the kind the user's click sent.

/// The repository a folder is in, read from its `.git`. Takes [`Folder`], gives the repository
/// with its worktree state and how far ahead of its upstream it is, or null.
pub const REPO_OF: Op = Op {
    name: "repo.of",
    v: 1,
};
/// A look at a folder's repository (each file's size and time), kept in the bridge. Takes
/// [`Folder`], gives [`Looked`].
pub const REPO_LOOK: Op = Op {
    name: "repo.look",
    v: 1,
};
/// The files that moved between two looks, which are then forgotten. Takes [`Looks`], gives the
/// files' paths in the distro, at most what one frame holds.
pub const REPO_CHANGED: Op = Op {
    name: "repo.changed",
    v: 1,
};
/// What is uncommitted in a folder against HEAD, and the mark a commit of it must carry. Takes
/// [`Folder`], gives the diff and its mark, or null. A diff past one frame loses whole files
/// from its end and is marked as cut.
pub const REPO_DIFF: Op = Op {
    name: "repo.diff",
    v: 1,
};
/// The folder's branch against its base. Takes [`Folder`], gives the base, the commits ahead and
/// the diff (cut the same way), or null.
pub const REPO_BRANCH: Op = Op {
    name: "repo.branch",
    v: 1,
};
/// How many files are not committed in a folder. Takes [`Folder`], gives [`Count`].
pub const REPO_CHANGES: Op = Op {
    name: "repo.changes",
    v: 1,
};
/// Commits everything uncommitted, only while it still reads as the diff with that mark. Takes
/// [`Commit`], gives [`Committed`] or the refusal (`stale`, `cut`, or git's own last lines).
pub const REPO_COMMIT: Op = Op {
    name: "repo.commit",
    v: 1,
};
/// Pushes the branch checked out in the folder to `origin`. Takes [`Push`], gives nothing or the
/// refusal. Git asks nothing: with no credential it fails.
pub const REPO_PUSH: Op = Op {
    name: "repo.push",
    v: 1,
};
/// The worktrees of a folder's repository, the main one first, the first few with their count
/// of changes. Takes [`Folder`].
pub const REPO_WORKTREES: Op = Op {
    name: "repo.worktrees",
    v: 1,
};
/// Where a new worktree would go and on which branch. Takes [`Folder`]. Reads only.
pub const REPO_WORKTREE_PLAN: Op = Op {
    name: "repo.worktree.plan",
    v: 1,
};
/// Makes the worktree a plan named. Takes [`WorktreeAdd`].
pub const REPO_WORKTREE_ADD: Op = Op {
    name: "repo.worktree.add",
    v: 1,
};
/// Removes a linked worktree, only while it is clean (never forced). Takes [`WorktreeRemove`].
pub const REPO_WORKTREE_REMOVE: Op = Op {
    name: "repo.worktree.remove",
    v: 1,
};
/// Where a folder's project record is kept: for a linked worktree, the same place in the main
/// checkout. Takes [`Folder`], gives [`Root`].
pub const REPO_PROJECT: Op = Op {
    name: "repo.project",
    v: 1,
};
/// The actions a repository proposes (`.vults/actions.json`), as text. Takes [`Folder`]. Read,
/// never run.
pub const REPO_ACTIONS: Op = Op {
    name: "repo.actions",
    v: 1,
};
/// The files and folders of a folder whose path matches a query: the chat's `@`. Takes
/// [`Search`], gives at most twelve relative paths. A bounded walk that follows no link.
pub const FILES_SEARCH: Op = Op {
    name: "files.search",
    v: 1,
};
/// What a path is: a folder, a file, or neither. Takes [`PathOf`].
pub const FILES_STAT: Op = Op {
    name: "files.stat",
    v: 1,
};
/// Paths between the two sides, by `wslpath` in the distro. Takes [`Translate`], gives
/// [`Translated`]: a path with no form on the other side (a drive that is not mounted) is null.
pub const PATH_TRANSLATE: Op = Op {
    name: "path.translate",
    v: 1,
};

/// Whether processes of the distro still run: how the app learns that an agent whose terminal was
/// closed is gone, since a Linux pid means nothing on the Windows side. Takes [`Pids`], gives
/// [`Births`]. Reads `/proc` only.
pub const PROC_ALIVE: Op = Op {
    name: "proc.alive",
    v: 1,
};

/// Every kind this build has.
pub const ALL: [Op; 22] = [
    CONFIG_STATUS,
    CONFIG_PREVIEW,
    CONFIG_APPLY,
    WHICH,
    REPO_OF,
    REPO_LOOK,
    REPO_CHANGED,
    REPO_DIFF,
    REPO_BRANCH,
    REPO_CHANGES,
    REPO_COMMIT,
    REPO_PUSH,
    REPO_WORKTREES,
    REPO_WORKTREE_PLAN,
    REPO_WORKTREE_ADD,
    REPO_WORKTREE_REMOVE,
    REPO_PROJECT,
    REPO_ACTIONS,
    FILES_SEARCH,
    FILES_STAT,
    PATH_TRANSLATE,
    PROC_ALIVE,
];

/// Most process ids one [`Pids`] may ask about.
pub const MAX_PIDS: usize = 256;

/// [`PROC_ALIVE`]: process ids, as the distro's hooks reported them.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Pids {
    pub pids: Vec<u32>,
}

/// What a [`PROC_ALIVE`] found. A pid the bridge could tell about is here: with its start time
/// while it runs (a pid given to another process later has another), with none once it is gone.
/// A pid that is not here could not be told (another user's process, an unreadable entry) and
/// proves nothing.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Births {
    #[serde(default)]
    pub births: BTreeMap<u32, Option<u64>>,
}

/// Longest path, query or branch one request carries, the longest commit message, and most
/// paths of one [`Translate`].
pub const MAX_PATH: usize = 4096;
pub const MAX_MESSAGE_TEXT: usize = 64 * 1024;
pub const MAX_PATHS: usize = 256;

/// A folder of the distro, by its absolute path.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Folder {
    pub cwd: String,
}

/// [`REPO_LOOK`]: the look's number in this bridge; none outside a repository, or one too large.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Looked {
    #[serde(default)]
    pub look: Option<u64>,
}

/// [`REPO_CHANGED`]: two looks, by their numbers.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Looks {
    pub before: u64,
    pub after: u64,
}

/// [`REPO_CHANGES`]: none when it could not be told.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Count {
    #[serde(default)]
    pub count: Option<u64>,
}

/// [`REPO_COMMIT`]: the message, and the mark of the diff the user saw.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Commit {
    pub cwd: String,
    pub message: String,
    pub mark: String,
}

/// What a [`REPO_COMMIT`] made: the commit's short id.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Committed {
    pub id: String,
}

/// [`REPO_PUSH`]: the branch the user confirmed; refused when another one is checked out.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Push {
    pub cwd: String,
    pub branch: String,
}

/// A kind that gives nothing back but that it was done.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Nothing {}

/// [`REPO_WORKTREE_ADD`]: what the plan named.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct WorktreeAdd {
    pub cwd: String,
    pub path: String,
    pub branch: String,
}

/// [`REPO_WORKTREE_REMOVE`]: the worktree's folder.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct WorktreeRemove {
    pub path: String,
}

/// [`REPO_PROJECT`]: the folder the project's record is kept under.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Root {
    pub root: String,
}

/// [`FILES_SEARCH`].
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Search {
    pub folder: String,
    pub query: String,
}

/// [`FILES_STAT`].
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct PathOf {
    pub path: String,
}

/// Which side a [`Translate`] wants the paths for.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    /// A path of the distro as Windows names it: a drive path under a mounted drive, else the
    /// distro's own network path.
    Windows,
    /// A Windows path as the distro names it: under the drive's mount, or the distro's own path
    /// for its network path.
    Distro,
}

/// [`PATH_TRANSLATE`].
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Translate {
    pub to: Side,
    pub paths: Vec<String>,
}

/// What a [`PATH_TRANSLATE`] found, one per path asked, in order.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Translated {
    pub paths: Vec<Option<String>>,
}

/// Whether `path` is a path a request may name in the distro: absolute, of a sane length, with
/// no control character.
pub fn is_distro_path(path: &str) -> bool {
    path.starts_with('/') && path.len() <= MAX_PATH && !path.chars().any(char::is_control)
}

/// Most names one [`Which`] may ask for, and the longest of them.
pub const MAX_NAMES: usize = 64;
pub const MAX_NAME: usize = 64;

/// What a kind answers inside `ok`: its result, or why it refused, as a sentence the installer
/// wrote (shown after the app's own sentence, as a local refusal is).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Outcome<T> {
    Done(T),
    Refused(String),
}

impl<T> Outcome<T> {
    pub fn of(result: Result<T, String>) -> Self {
        match result {
            Ok(done) => Self::Done(done),
            Err(why) => Self::Refused(why),
        }
    }

    pub fn into_result(self) -> Result<T, String> {
        match self {
            Self::Done(done) => Ok(done),
            Self::Refused(why) => Err(why),
        }
    }
}

/// [`CONFIG_STATUS`]: the agent, by the name its hooks run with (`claude`, `codex`…).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Agent {
    pub agent: String,
}

/// [`CONFIG_PREVIEW`]: install the agent's hooks, or take them out.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Change {
    pub agent: String,
    pub install: bool,
}

/// [`CONFIG_APPLY`]: the change, and the fingerprint of the preview the user saw.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Apply {
    pub agent: String,
    pub install: bool,
    pub fingerprint: String,
}

/// What a [`CONFIG_APPLY`] wrote, as paths in the distro.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Applied {
    /// The file written: the agent's config, or the first file of its plugin.
    pub path: String,
    /// The dated backup beside it; none when there was no file to back up.
    #[serde(default)]
    pub backup: Option<String>,
}

/// [`WHICH`]: command names, each a bare file name.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Which {
    pub names: Vec<String>,
    /// Ask the login shell again instead of using what it said before (the page's *Check
    /// again*: a CLI was installed since).
    #[serde(default)]
    pub fresh: bool,
}

/// What a [`WHICH`] found.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Found {
    /// Each name that is on the `PATH`, with the file it names. A name not here was not found.
    #[serde(default)]
    pub paths: BTreeMap<String, String>,
    /// Whether the login shell gave its `PATH`. When it did not (it failed, or took too long),
    /// the bridge's own `PATH` and the usual per-user folders were searched instead.
    #[serde(default)]
    pub login: bool,
}

/// Whether `name` may be looked for: a bare file name, nothing a path or a shell would read.
pub fn is_command_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= MAX_NAME
        && name != "."
        && name != ".."
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '+'))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn what_a_bridge_read_of_processes_tells_running_gone_and_unknown_apart() {
        let births: Births = serde_json::from_str(r#"{"births":{"842":5120,"900":null}}"#).unwrap();
        assert_eq!(
            births.births.get(&842),
            Some(&Some(5120)),
            "running, with its start time"
        );
        assert_eq!(births.births.get(&900), Some(&None), "gone");
        assert_eq!(births.births.get(&7), None, "not told: nothing is concluded");
        assert_eq!(
            serde_json::to_value(Pids { pids: vec![842] }).unwrap(),
            json!({ "pids": [842] })
        );
        assert!(ALL.contains(&PROC_ALIVE));
    }

    #[test]
    fn the_kinds_and_their_wire_names() {
        let names: Vec<_> = ALL.iter().map(|op| (op.name, op.v)).collect();
        assert_eq!(
            names,
            [
                ("config.status", 1),
                ("config.preview", 1),
                ("config.apply", 1),
                ("which", 1),
                ("repo.of", 1),
                ("repo.look", 1),
                ("repo.changed", 1),
                ("repo.diff", 1),
                ("repo.branch", 1),
                ("repo.changes", 1),
                ("repo.commit", 1),
                ("repo.push", 1),
                ("repo.worktrees", 1),
                ("repo.worktree.plan", 1),
                ("repo.worktree.add", 1),
                ("repo.worktree.remove", 1),
                ("repo.project", 1),
                ("repo.actions", 1),
                ("files.search", 1),
                ("files.stat", 1),
                ("path.translate", 1),
                ("proc.alive", 1),
            ]
        );
        let unique: std::collections::BTreeSet<_> = ALL.iter().map(|op| op.name).collect();
        assert_eq!(unique.len(), ALL.len(), "no two kinds share a name");
    }

    #[test]
    fn the_workspace_kinds_arguments_as_json() {
        assert_eq!(
            serde_json::to_value(Commit {
                cwd: "/home/ana/proj".into(),
                message: "fix".into(),
                mark: "00ff".into()
            })
            .unwrap(),
            json!({ "cwd": "/home/ana/proj", "message": "fix", "mark": "00ff" })
        );
        assert_eq!(
            serde_json::to_value(Translate {
                to: Side::Windows,
                paths: vec!["/mnt/c/proj".into()]
            })
            .unwrap(),
            json!({ "to": "windows", "paths": ["/mnt/c/proj"] })
        );
        let back: Translated = serde_json::from_value(json!({ "paths": ["C:\\proj", null] })).unwrap();
        assert_eq!(back.paths, [Some("C:\\proj".to_string()), None]);
        assert_eq!(serde_json::to_value(Nothing {}).unwrap(), json!({}));
        // A look outside a repository is an answer, not a failure.
        let none: Looked = serde_json::from_value(json!({})).unwrap();
        assert_eq!(none.look, None);
        assert_eq!(
            serde_json::to_value(Outcome::<Nothing>::Refused("stale".into())).unwrap(),
            json!({ "refused": "stale" })
        );
    }

    #[test]
    fn a_distro_path_is_absolute_and_plain() {
        assert!(is_distro_path("/home/ana/my proj"));
        assert!(is_distro_path("/"));
        let long = format!("/{}", "a".repeat(MAX_PATH));
        for path in [
            "",
            "home/ana",
            "C:\\proj",
            "\\\\wsl.localhost\\x",
            "/a\nb",
            "/a\0b",
            &long,
        ] {
            assert!(!is_distro_path(path), "{path:?}");
        }
    }

    #[test]
    fn arguments_and_answers_as_json() {
        assert_eq!(
            serde_json::to_value(Apply {
                agent: "claude".into(),
                install: true,
                fingerprint: "00ff".into()
            })
            .unwrap(),
            json!({ "agent": "claude", "install": true, "fingerprint": "00ff" })
        );
        let done = Outcome::Done(Applied {
            path: "/home/ana/.claude/settings.json".into(),
            backup: None,
        });
        assert_eq!(
            serde_json::to_value(&done).unwrap(),
            json!({ "done": { "path": "/home/ana/.claude/settings.json", "backup": null } })
        );
        let refused: Outcome<Applied> = serde_json::from_value(json!({ "refused": "changed" })).unwrap();
        assert_eq!(refused.into_result(), Err("changed".to_string()));
        // An older bridge's answer without a field added later still reads.
        let found: Found = serde_json::from_value(json!({ "paths": { "claude": "/bin/claude" } })).unwrap();
        assert_eq!(found.paths["claude"], "/bin/claude");
        assert!(!found.login);
    }

    #[test]
    fn a_command_name_is_a_bare_file_name() {
        for name in ["claude", "agy", "cursor-agent", "qwen_code", "python3.12", "g++"] {
            assert!(is_command_name(name), "{name}");
        }
        let long = "a".repeat(MAX_NAME + 1);
        for name in [
            "",
            ".",
            "..",
            "a/b",
            "/bin/sh",
            "a b",
            "a;b",
            "$(x)",
            "a\nb",
            "caf\u{e9}",
            &long,
        ] {
            assert!(!is_command_name(name), "{name:?}");
        }
    }
}
