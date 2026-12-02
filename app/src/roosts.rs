//! Roosts: the sessions grouped by the repository they work in, each
//! with its branch, the GitHub card's pull requests and checks, and its project memory. A roost's
//! key is the repository (`owner/repo` from GitHub's remote, or the folder's name): the worktrees of
//! one repository are one roost, and its memory is `roosts/<key>.md`.

use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::Value;
use tauri::AppHandle;
use vults_zeca::facts::File;
use vults_zeca::memory::Memory;

use crate::flock_tools::Source;

pub use vults_workspace::repo::Repo;
#[cfg(test)]
use vults_workspace::repo::{host_path, repo_within};
#[cfg(all(test, unix))]
use vults_workspace::share::editable;
use vults_workspace::share::sharing;
#[cfg(test)]
use vults_workspace::share::{claude_md, with_import};

/// A roost's memory, named from its repository.
pub trait RoostMemory {
    /// The roost's memory file: its name, readable, and a hash of its key, so names that slug
    /// alike (`a-b/c`, `a/b-c`, a folder named `owner-repo`) never share a memory.
    fn memory(&self) -> Option<File>;
}

impl RoostMemory for Repo {
    fn memory(&self) -> Option<File> {
        memory_file(&self.key(), &self.name())
    }
}

/// The memory file of the roost with that key and name, wherever its repository was read: on
/// this computer from its `.git`, or in a WSL distro by its bridge (docs/dev/wsl.md, H1). One
/// GitHub repository cloned on both sides has one key, so one memory.
pub fn memory_file(key: &str, name: &str) -> Option<File> {
    let hash = key.bytes().fold(0x811c_9dc5_u32, |h, b| {
        (h ^ u32::from(b)).wrapping_mul(0x0100_0193)
    });
    let name: String = name.chars().take(40).collect();
    File::roost(&format!("{name} {hash:08x}")).ok()
}

/// The repository `dir` is in on this computer, walking up to its `.git`, never as far as the
/// home folder: a dotfiles repository there is not a project, and the chat's own folder lives
/// under it.
pub fn repo_of(dir: &Path) -> Option<Repo> {
    vults_workspace::repo::repo_within(dir, &crate::paths::home())
}

/// One roost, as the Nest shows it.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Roost {
    pub key: String,
    /// What the Nest calls it.
    pub name: String,
    pub github: Option<String>,
    /// Its working trees with a session in them, each on its branch.
    pub trees: Vec<Tree>,
    pub sessions: Vec<RoostSession>,
    /// The user's open pull requests in it, from the GitHub card.
    pub prs: Vec<Pr>,
    /// The default branch's checks, from the GitHub card.
    pub checks: Option<String>,
    /// The card's row for those checks, when it opens something (`board_open`).
    pub checks_item: Option<String>,
    /// Its project memory's facts.
    pub memory: Vec<String>,
    /// Whether Claude Code reads the `AGENTS.md` Codex reads (M9): `shared`, `offer` (an
    /// `AGENTS.md` its `CLAUDE.md` does not import), or empty (no `AGENTS.md`).
    pub agents: String,
    /// What its agents cost, today and in all (W9); none before anything was spent here.
    pub cost: Option<Cost>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Cost {
    pub today: f64,
    pub total: f64,
    /// Some of it was on a subscription: "at API prices".
    pub subscription: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Tree {
    pub path: String,
    pub branch: Option<String>,
    /// The WSL distro the folder is in, by its name; none on this computer.
    pub machine: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoostSession {
    pub agent: String,
    pub status: String,
    pub step: Option<String>,
    /// Which session, to put it in front from the row (`session_focus`): its agent's kind and id.
    pub kind: String,
    pub id: String,
    /// Its machine when it is not this computer (`wsl:<distro>`), as the commands take it.
    pub machine: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Pr {
    pub name: String,
    pub title: String,
    pub checks: Option<String>,
    pub review: Option<String>,
    /// The card's row, opened through `board_open`: the core holds its link and checks it.
    pub item: String,
    /// The row opens something when clicked.
    pub link: bool,
}

/// What one session says of its roost, wherever its repository was read.
struct Found {
    key: String,
    name: String,
    github: Option<String>,
    memory: Option<File>,
    agents: &'static str,
    tree: Tree,
}

/// The roosts of the view's sessions, each session's repository found by `repo` (the file system,
/// or a test's), and each roost's memory by `memory`. A session outside any repository has no
/// roost. Roosts keep the order their first session has on the island.
pub fn group(
    view: &Value,
    repo: impl Fn(&Path) -> Option<Repo>,
    memory: impl Fn(&File) -> Vec<String>,
) -> Vec<Roost> {
    let text = |v: &Value| v.as_str().map(str::to_string);
    let mut roosts: Vec<Roost> = Vec::new();
    for s in view["sessions"].as_array().into_iter().flatten() {
        let Some(cwd) = s["cwd"].as_str() else {
            continue;
        };
        // A session in a WSL distro: its `.git` is not this computer's to read. Its bridge read
        // it, and the view carries the roost's key and name (docs/dev/wsl.md, D3).
        let distro = s["machine"]
            .as_str()
            .and_then(|m| m.parse::<vults_core::MachineId>().ok())
            .filter(|m| !m.is_local());
        let found = match &distro {
            Some(machine) => {
                let (Some(key), Some(name)) = (s["roost_key"].as_str(), s["roost"].as_str()) else {
                    continue;
                };
                Found {
                    key: key.to_owned(),
                    name: name.to_owned(),
                    github: key.strip_prefix("github:").map(str::to_owned),
                    memory: memory_file(key, name),
                    // Asked of the distro's bridge afterwards (D13): reading it takes a call.
                    agents: "",
                    tree: Tree {
                        path: cwd.to_owned(),
                        branch: text(&s["branch"]),
                        machine: machine.distro().map(str::to_owned),
                    },
                }
            }
            None => {
                let Some(r) = repo(Path::new(cwd)) else {
                    continue;
                };
                Found {
                    key: r.key(),
                    name: r.name(),
                    github: r.github(),
                    memory: r.memory(),
                    agents: sharing(&r.root),
                    tree: Tree {
                        path: crate::paths::shown(&r.root),
                        branch: r.branch.clone(),
                        machine: None,
                    },
                }
            }
        };
        let at = match roosts.iter().position(|x| x.key == found.key) {
            Some(i) => i,
            None => {
                roosts.push(Roost {
                    key: found.key.clone(),
                    name: found.name,
                    github: found.github,
                    trees: Vec::new(),
                    sessions: Vec::new(),
                    prs: Vec::new(),
                    checks: None,
                    checks_item: None,
                    memory: found.memory.map(|f| memory(&f)).unwrap_or_default(),
                    agents: found.agents.into(),
                    cost: None,
                });
                roosts.len() - 1
            }
        };
        let roost = &mut roosts[at];
        if !roost
            .trees
            .iter()
            .any(|t| t.path == found.tree.path && t.machine == found.tree.machine)
        {
            roost.trees.push(found.tree);
        }
        roost.sessions.push(RoostSession {
            machine: distro.as_ref().map(ToString::to_string),
            agent: text(&s["agent_name"])
                .or_else(|| text(&s["agent"]))
                .unwrap_or_default(),
            status: text(&s["status"]).unwrap_or_default(),
            step: s["step"].as_str().map(vults_core::redact::secrets),
            kind: text(&s["agent"]).unwrap_or_default(),
            id: text(&s["id"]).unwrap_or_default(),
        });
    }
    let rows = view["boards"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|b| b["connector"] == "github")
        .flat_map(|b| b["rows"].as_array().cloned().unwrap_or_default());
    for row in rows {
        let item = row["item"].as_str().unwrap_or_default();
        // `pr:owner/repo#12` and `branch:owner/repo`; reviews asked of the user are other people's
        // work, not this roost's.
        let (repo, pr) = if let Some(rest) = item.strip_prefix("pr:") {
            (rest.split_once('#').map_or(rest, |(r, _)| r), true)
        } else if let Some(rest) = item.strip_prefix("branch:") {
            (rest, false)
        } else {
            continue;
        };
        let Some(roost) = roosts
            .iter_mut()
            .find(|r| r.github.as_deref().is_some_and(|g| g.eq_ignore_ascii_case(repo)))
        else {
            continue;
        };
        if pr {
            roost.prs.push(Pr {
                name: text(&row["name"]).unwrap_or_default(),
                title: text(&row["title"]).unwrap_or_default(),
                checks: text(&row["checks"]),
                review: text(&row["review"]),
                item: item.to_string(),
                link: row["link"] == true,
            });
        } else {
            roost.checks = text(&row["checks"]);
            roost.checks_item = (row["link"] == true).then(|| item.to_string());
        }
    }
    roosts
}

/// The repository roots of the roost `key` among the sessions on the island now, on this
/// computer: what a window names a roost by, never a path it could make up. Worktrees of one
/// repository share a key. A distro's session is never read here.
fn roots_of(view: &Value, key: &str) -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = view["sessions"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|s| {
            s["machine"]
                .as_str()
                .and_then(|m| m.parse::<vults_core::MachineId>().ok())
                .is_none_or(|m| m.is_local())
        })
        .filter_map(|s| s["cwd"].as_str())
        .filter_map(|cwd| repo_of(Path::new(cwd)))
        .filter(|r| r.key() == key)
        .map(|r| r.root)
        .collect();
    roots.dedup();
    roots
}

/// What sharing `AGENTS.md` with Claude Code would change in a roost: the file (as shown, and as it
/// is, for the write to name it again) and the diff, to see first.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SharePreview {
    pub path: String,
    pub file: String,
    pub diff: String,
    pub fingerprint: String,
}

/// The folders of the roost `key`'s sessions in WSL distros, each with its distro: what the
/// distro's bridge reads the repository from (docs/dev/wsl.md, D13).
fn distro_folders(view: &Value, key: &str) -> Vec<(vults_core::MachineId, String)> {
    let mut folders: Vec<(vults_core::MachineId, String)> = Vec::new();
    for s in view["sessions"].as_array().into_iter().flatten() {
        let machine = s["machine"]
            .as_str()
            .and_then(|m| m.parse::<vults_core::MachineId>().ok())
            .filter(|m| !m.is_local());
        let (Some(machine), Some(cwd)) = (machine, s["cwd"].as_str()) else {
            continue;
        };
        if s["roost_key"].as_str() == Some(key) && !folders.iter().any(|(m, c)| *m == machine && c == cwd) {
            folders.push((machine, cwd.to_owned()));
        }
    }
    folders
}

/// The change, for the Nest to show before any write: for the first of the roost's worktrees with
/// an `AGENTS.md` its `CLAUDE.md` does not import, on this computer, then in a WSL distro (read
/// there by its bridge, its file named with its machine for the write to name it again).
#[tauri::command]
pub async fn roost_share_preview(
    app: AppHandle,
    window: tauri::Webview,
    key: String,
) -> Result<SharePreview, String> {
    if window.label() != crate::NEST {
        return Err("only the Nest can do this".into());
    }
    let view = app.view().ok_or("The flock is not known yet.")?;
    let roots = roots_of(&view, &key);
    let distros = distro_folders(&view, &key);
    if roots.is_empty() && distros.is_empty() {
        return Err("That roost has no session now.".into());
    }
    let local = tauri::async_runtime::spawn_blocking(move || vults_workspace::share::preview(&roots))
        .await
        .map_err(|e| e.to_string())?;
    let mut refused = match local {
        Ok((path, p)) => {
            return Ok(SharePreview {
                path: crate::paths::shown(&path),
                file: path.to_string_lossy().into_owned(),
                diff: p.diff,
                fingerprint: p.fingerprint,
            });
        }
        Err(why) => why,
    };
    for (machine, cwd) in distros {
        match crate::machines::share::preview(&app, &machine, &cwd).await {
            Ok(p) => {
                return Ok(SharePreview {
                    path: p.file.clone(),
                    file: crate::machines::share::file_of(&machine, &p.file),
                    diff: p.diff,
                    fingerprint: p.fingerprint,
                });
            }
            Err(why) => refused = why,
        }
    }
    Err(refused)
}

/// The change the user saw, written (rule 3): only to the very file previewed, if it is still the
/// one Claude Code reads in one of the roost's worktrees, only over the very bytes the diff came
/// from, after a dated backup in the app's folder (in a distro, in its `~/.vults/backups`), never
/// in the repository.
#[tauri::command]
pub async fn roost_share_apply(
    app: AppHandle,
    window: tauri::Webview,
    key: String,
    file: String,
    fingerprint: String,
) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("only the Nest can do this".into());
    }
    let view = app.view().ok_or("The flock is not known yet.")?;
    if let Some((machine, path)) = crate::machines::share::parse(&file) {
        // Each of the roost's folders in that distro: its bridge refuses a file that is not the
        // one Claude Code reads in that folder's repository.
        let mut refused = vults_workspace::share::LOOK_AGAIN.to_string();
        for (on, cwd) in distro_folders(&view, &key) {
            if on != machine {
                continue;
            }
            match crate::machines::share::apply(&app, &machine, &cwd, &path, &fingerprint).await {
                Ok(done) => {
                    tracing::info!(
                        %machine,
                        backup = done.backup.is_some(),
                        "a distro project's CLAUDE.md now reads its AGENTS.md"
                    );
                    return Ok(());
                }
                Err(why) if why == vults_workspace::share::LOOK_AGAIN => {}
                Err(why) => refused = why,
            }
        }
        return Err(refused);
    }
    let roots = roots_of(&view, &key);
    if roots.is_empty() {
        return Err("That roost has no session now.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let backup = vults_workspace::share::apply(
            &roots,
            Path::new(&file),
            &fingerprint,
            &crate::paths::data_dir().join("backups"),
            std::time::SystemTime::now(),
        )?;
        tracing::info!(
            backup = backup.is_some(),
            "a project's CLAUDE.md now reads its AGENTS.md"
        );
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The memory, when it exists (reading never makes it).
fn memory_at(dir: &Path) -> Option<Memory> {
    dir.join(".git")
        .exists()
        .then(|| Memory::open(dir).ok())
        .flatten()
}

/// The roosts now, for the Nest's Roosts tab.
#[tauri::command]
pub async fn roosts(app: AppHandle) -> Vec<Roost> {
    let Some(view) = app.view() else {
        return Vec::new();
    };
    let on = crate::settings::memory(&app);
    let mut roosts = tauri::async_runtime::spawn_blocking(move || {
        // With the memory off, none of it is shown: off means off.
        let memory = on.then(|| memory_at(&crate::paths::memory_dir())).flatten();
        let mut roosts = group(&view, repo_of, |f| {
            memory
                .as_ref()
                .and_then(|m| m.page(f).ok())
                .map(|p| p.facts().map(|f| f.text.clone()).collect())
                .unwrap_or_default()
        });
        let mut costs = crate::spend::roosts();
        for r in &mut roosts {
            r.cost = costs.remove(&r.key).map(|c| Cost {
                today: c.today,
                total: c.total,
                subscription: c.subscription,
            });
        }
        roosts
    })
    .await
    .unwrap_or_default();
    // A distro's repository: its bridge reads whether Claude Code reads its AGENTS.md (D13),
    // when this computer's trees of the roost said nothing.
    for roost in &mut roosts {
        for tree in &roost.trees {
            if !roost.agents.is_empty() {
                break;
            }
            let Some(machine) = tree.machine.as_deref().and_then(vults_core::MachineId::wsl) else {
                continue;
            };
            roost.agents = crate::machines::share::sharing(&app, &machine, &tree.path).await;
        }
    }
    roosts
}

/// The chat's workspace bar (W1): the repository its folder is in, the branch, and whether the
/// folder is a worktree. Read from `.git` on this computer, no network.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    pub name: String,
    pub github: Option<String>,
    pub branch: Option<String>,
    /// The folder is a linked worktree (its `.git` is a file), not the main checkout.
    pub worktree: bool,
    pub root: String,
    /// Commits on the branch that its upstream lacks; none without an upstream (never pushed).
    pub ahead: Option<u32>,
    /// The WSL distro the folder is in; none on this computer.
    pub distro: Option<String>,
}

/// The repository of a conversation's folder, read where the folder is: on this computer, or in
/// its WSL distro through the bridge. None outside a repository; an error only for a distro that
/// could not be asked, as its sentence.
#[tauri::command]
pub async fn chat_workspace(
    app: AppHandle,
    folder: Option<String>,
    machine: Option<vults_core::MachineId>,
) -> Result<Option<Workspace>, String> {
    use crate::machines::workspace;
    let Some(place) = workspace::chat_place(&app, machine.as_ref(), folder).await? else {
        return Ok(None);
    };
    let Some((at, root)) = workspace::repo_at(&app, &place).await? else {
        return Ok(None);
    };
    Ok(Some(Workspace {
        name: at.repo.name(),
        github: at.repo.github(),
        branch: at.repo.branch.clone(),
        worktree: at.linked,
        root,
        ahead: at.ahead,
        distro: place.machine().distro().map(str::to_string),
    }))
}

/// The first of `candidates` whose repository is `repository` on GitHub, as its top folder.
fn folder_for(repository: &str, candidates: impl IntoIterator<Item = PathBuf>) -> Option<String> {
    let want = repository.to_lowercase();
    candidates.into_iter().find_map(|dir| {
        let repo = repo_of(&dir)?;
        (repo.github()?.to_lowercase() == want).then(|| repo.root.to_string_lossy().into_owned())
    })
}

/// *Work on this* (X6): a folder on this computer holding `repository`, from the sessions on the
/// wire first, then the folders the chat worked in. None when no such clone is known: the chat
/// then asks for a folder as usual.
#[tauri::command]
pub async fn chat_folder_for(app: AppHandle, repository: String) -> Option<String> {
    let mut candidates: Vec<PathBuf> = app
        .view()
        .map(|view| {
            view["sessions"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|s| s["cwd"].as_str().map(PathBuf::from))
                .collect()
        })
        .unwrap_or_default();
    candidates.extend(
        crate::chat::chat_recent_folders(app.clone())
            .await
            .unwrap_or_default()
            .into_iter()
            .map(PathBuf::from),
    );
    // A clone inside a WSL distro is not read from this computer.
    candidates.retain(|dir| !crate::machines::workspace::in_a_distro(&app, None, &dir.to_string_lossy()));
    tauri::async_runtime::spawn_blocking(move || folder_for(&repository, candidates))
        .await
        .ok()
        .flatten()
}

/// One row of the branch chip's list (W2).
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeRow {
    pub path: String,
    pub branch: Option<String>,
    /// The conversation's own folder is in this one.
    pub current: bool,
    /// Files not committed in it; none when it was not read (past the first few, or failed).
    pub changes: Option<usize>,
}

/// The repository's worktrees, for the branch chip: Vults lists them, the agent creates them.
/// Empty when they cannot be read (the bar already says why for a distro that is not connected).
#[tauri::command]
pub async fn chat_worktrees(
    app: AppHandle,
    folder: Option<String>,
    machine: Option<vults_core::MachineId>,
) -> Vec<WorktreeRow> {
    use crate::machines::workspace;
    let Ok(Some(place)) = workspace::chat_place(&app, machine.as_ref(), folder).await else {
        return Vec::new();
    };
    // One read at a time: a click while it counts must not start a second walk of every tree.
    static READ: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(1);
    let Ok(_permit) = READ.acquire().await else {
        return Vec::new();
    };
    workspace::tree_rows(&app, &place)
        .await
        .unwrap_or_default()
        .into_iter()
        .map(|row| WorktreeRow {
            path: row.path,
            branch: row.branch,
            current: row.current,
            changes: row.changes,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use serde_json::json;

    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-roosts-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn a_folder_s_repository_branch_and_github_name() {
        let base = temp("repo");
        let root = base.join("vults");
        std::fs::create_dir_all(root.join(".git")).unwrap();
        std::fs::write(root.join(".git/HEAD"), "ref: refs/heads/feat/m3\n").unwrap();
        std::fs::write(
            root.join(".git/config"),
            "[core]\n\tbare = false\n[remote \"upstream\"]\n\turl = git@github.com:x/y.git\n[Remote \"origin\"] ; ours\n\tURL = \"https://github.com/rogeriojunior31/Vults.git\" # the fork\n",
        )
        .unwrap();
        std::fs::create_dir_all(root.join("crates/zeca")).unwrap();
        let r = repo_within(&root.join("crates/zeca"), Path::new("/nowhere")).unwrap();
        assert_eq!(r.root, root);
        assert_eq!(r.github().as_deref(), Some("rogeriojunior31/Vults"));
        assert_eq!(r.key(), "github:rogeriojunior31/vults");
        assert_eq!(r.branch.as_deref(), Some("feat/m3"));
        assert!(
            r.memory()
                .unwrap()
                .path()
                .starts_with("roosts/rogeriojunior31-vults-")
        );

        // A worktree: `.git` is a file; its HEAD is its own, the remote the main repository's.
        let wt = base.join("vults-wt");
        std::fs::create_dir_all(&wt).unwrap();
        let gitdir = root.join(".git/worktrees/wt");
        std::fs::create_dir_all(&gitdir).unwrap();
        std::fs::write(gitdir.join("HEAD"), "ref: refs/heads/feat/other\n").unwrap();
        std::fs::write(gitdir.join("commondir"), "../..\n").unwrap();
        std::fs::write(wt.join(".git"), format!("gitdir: {}\n", gitdir.display())).unwrap();
        let w = repo_within(&wt, Path::new("/nowhere")).unwrap();
        assert_eq!(w.key(), r.key(), "one repository, one roost");
        assert_eq!(w.memory(), r.memory());
        assert_eq!(w.branch.as_deref(), Some("feat/other"));

        // No remote: keyed by its own git dir, named by its folder; a detached HEAD has no branch.
        let plain = base.join("plain");
        std::fs::create_dir_all(plain.join(".git")).unwrap();
        std::fs::write(plain.join(".git/HEAD"), "0123abcd\n").unwrap();
        let p = repo_within(&plain, Path::new("/nowhere")).unwrap();
        assert_eq!(p.name(), "plain");
        assert!(p.key().starts_with("local:"));
        assert_eq!((p.github(), p.branch.clone()), (None, None));
        // A folder named like a GitHub repository is not that repository.
        let lookalike = base.join("rogeriojunior31-vults");
        std::fs::create_dir_all(lookalike.join(".git")).unwrap();
        let l = repo_within(&lookalike, Path::new("/nowhere")).unwrap();
        assert_ne!(l.memory(), r.memory());

        // The walk stops before the home folder: a dotfiles repository there is no roost.
        let home = base.join("home");
        std::fs::create_dir_all(home.join(".git")).unwrap();
        std::fs::create_dir_all(home.join("notes/deep")).unwrap();
        assert_eq!(repo_within(&home.join("notes/deep"), &home), None);
    }

    #[cfg(unix)]
    #[test]
    fn a_planted_fifo_or_device_never_hangs_the_read() {
        let root = temp("fifo").join("r");
        std::fs::create_dir_all(root.join(".git")).unwrap();
        let fifo = root.join(".git/HEAD");
        assert!(
            std::process::Command::new("mkfifo")
                .arg(&fifo)
                .status()
                .unwrap()
                .success()
        );
        std::os::unix::fs::symlink("/dev/zero", root.join(".git/config")).unwrap();
        let r = repo_within(&root, Path::new("/nowhere")).unwrap();
        assert_eq!((r.branch, r.origin), (None, None));
        // And a `.git` file that is a FIFO is no repository at all.
        let ceiling = temp("fifo2");
        let other = ceiling.join("r");
        std::fs::create_dir_all(&other).unwrap();
        std::process::Command::new("mkfifo")
            .arg(other.join(".git"))
            .status()
            .unwrap();
        // A repository above the fixture must not change this FIFO assertion.
        std::fs::create_dir_all(ceiling.join(".git")).unwrap();
        assert_eq!(repo_within(&other, &ceiling), None);
    }

    #[test]
    fn hosts_are_matched_whole() {
        let gh = |url: &str| {
            Repo {
                root: "/r".into(),
                common: "/r/.git".into(),
                origin: host_path(url),
                branch: None,
            }
            .github()
        };
        for (url, want) in [
            ("git@github.com:o/r.git", Some("o/r")),
            ("https://github.com/o/r", Some("o/r")),
            ("https://github.com/o/r/", Some("o/r")),
            ("ssh://git@github.com:22/o/r.git", Some("o/r")),
            ("https://user@www.GitHub.com/o/r", Some("o/r")),
            ("https://gitlab.com/o/r.git", None),
            ("https://notgithub.com/o/r", None),
            ("https://gitlab.com/github.com/o/r", None),
            ("https://github.com/o", None),
            ("https://github.com/o/r/tree/main", None),
            ("https://github.com/o/r;rm -rf", None),
            ("/srv/git/r.git", None),
        ] {
            assert_eq!(gh(url).as_deref(), want, "{url}");
        }
        assert_eq!(
            host_path("git@gitlab.com:Team/API.git"),
            Some(("gitlab.com".into(), "Team/API".into()))
        );
        // Two repositories named alike elsewhere stay two roosts.
        let at = |url: &str| Repo {
            root: "/r".into(),
            common: "/r/.git".into(),
            origin: host_path(url),
            branch: None,
        };
        assert_ne!(
            at("https://gitlab.com/a/api").key(),
            at("https://gitlab.com/b/api").key()
        );
        assert_ne!(
            at("https://github.com/a-b/c").memory(),
            at("https://github.com/a/b-c").memory()
        );
        assert_eq!(
            at("https://github.com/Owner/Repo").key(),
            at("git@github.com:owner/repo.git").key(),
            "GitHub names ignore case"
        );
    }

    #[test]
    fn sessions_join_their_repository_s_roost_with_its_card_rows() {
        let view = json!({
            "sessions": [
                { "agent": "claude", "agent_name": "Claude Code", "id": "s1", "status": "working", "cwd": "/w/vults", "step": "Running cargo test" },
                { "agent": "codex", "status": "idle", "cwd": "/w/vults-m3", "step": null },
                { "agent": "claude", "status": "working", "cwd": "/w/site", "step": "TOKEN=abc123 make" },
                { "agent": "claude", "status": "idle", "cwd": "/tmp/scratch" },
                { "agent": "claude", "status": "idle", "cwd": null },
            ],
            "boards": [{ "connector": "github", "rows": [
                { "item": "pr:rogeriojunior31/Vults#242", "name": "Vults#242", "title": "M2", "checks": "passing", "review": null, "link": true },
                { "item": "review:rogeriojunior31/Vults#7", "name": "Vults#7", "title": "Someone's", "checks": null, "review": null },
                { "item": "branch:rogeriojunior31/vults", "name": "Vults", "title": "main", "checks": "failing", "review": null, "link": false },
                { "item": "pr:other/repo#1", "name": "repo#1", "title": "Elsewhere", "checks": null, "review": null },
            ]}],
        });
        let repo = |p: &Path| -> Option<Repo> {
            let s = p.to_str()?;
            let (root, github, branch) = match s {
                "/w/vults" => ("/w/vults", Some("rogeriojunior31/Vults"), Some("main")),
                "/w/vults-m3" => ("/w/vults-m3", Some("rogeriojunior31/Vults"), Some("feat/m3")),
                "/w/site" => ("/w/site", None, Some("main")),
                _ => return None,
            };
            Some(Repo {
                root: root.into(),
                common: format!("{root}/.git").into(),
                origin: github.map(|g| ("github.com".to_string(), g.to_string())),
                branch: branch.map(str::to_string),
            })
        };
        let vults_memory = repo(Path::new("/w/vults")).unwrap().memory().unwrap();
        let memory = |f: &File| {
            if *f == vults_memory {
                vec!["Merges with --merge.".to_string()]
            } else {
                Vec::new()
            }
        };
        let roosts = group(&view, repo, memory);
        let names: Vec<&str> = roosts.iter().map(|r| r.name.as_str()).collect();
        assert_eq!(names, ["rogeriojunior31/Vults", "site"]);
        let v = &roosts[0];
        assert_eq!(v.trees.len(), 2);
        assert_eq!(v.trees[1].branch.as_deref(), Some("feat/m3"));
        assert_eq!(v.sessions.len(), 2);
        assert_eq!(v.sessions[0].agent, "Claude Code");
        // A row leads to its session: its agent's kind and id, not its display name.
        assert_eq!(
            (v.sessions[0].kind.as_str(), v.sessions[0].id.as_str()),
            ("claude", "s1")
        );
        assert_eq!(v.prs.len(), 1, "only the user's own PRs in this repository");
        assert_eq!(v.prs[0].checks.as_deref(), Some("passing"));
        assert!(
            v.prs[0].link && v.prs[0].item == "pr:rogeriojunior31/Vults#242",
            "the row opens through board_open"
        );
        assert_eq!(v.checks.as_deref(), Some("failing"), "GitHub names ignore case");
        assert_eq!(v.checks_item, None, "a row without a link offers none");
        let mut linked = view.clone();
        linked["boards"][0]["rows"][2]["link"] = json!(true);
        let relinked = group(&linked, repo, memory);
        assert_eq!(
            relinked[0].checks_item.as_deref(),
            Some("branch:rogeriojunior31/vults")
        );
        assert_eq!(v.memory, ["Merges with --merge."]);
        let site = &roosts[1];
        assert_eq!(site.sessions[0].step.as_deref(), Some("TOKEN=[redacted] make"));
        assert!(site.prs.is_empty() && site.checks.is_none());
    }

    #[test]
    fn a_distro_session_perches_in_the_roost_its_bridge_read() {
        let roost = "github:rogeriojunior31/vults";
        let view = json!({
            "sessions": [
                { "agent": "claude", "id": "s1", "status": "working", "cwd": "/w/vults" },
                { "agent": "claude", "id": "s2", "status": "idle", "cwd": "/home/ana/vults", "machine": "wsl:Arch",
                  "roost_key": roost, "roost": "rogeriojunior31/Vults", "branch": "feat/wsl" },
                { "agent": "codex", "id": "s3", "status": "idle", "cwd": "/home/ana/notes", "machine": "wsl:Arch",
                  "roost_key": "local:wsl:Arch:/home/ana/notes/.git", "roost": "notes", "branch": "main" },
                // Outside a repository in the distro: no roost, as on this computer.
                { "agent": "codex", "id": "s4", "status": "idle", "cwd": "/tmp/x", "machine": "wsl:Arch" },
            ],
            "boards": [{ "connector": "github", "rows": [
                { "item": "pr:rogeriojunior31/Vults#9", "name": "Vults#9", "title": "WSL", "checks": null, "review": null, "link": true },
            ]}],
        });
        // This computer's reader knows its own folder only: a distro's path is never given to it.
        let repo = |p: &Path| -> Option<Repo> {
            assert_eq!(p, Path::new("/w/vults"), "a distro's folder is not read here");
            Some(Repo {
                root: "/w/vults".into(),
                common: "/w/vults/.git".into(),
                origin: Some(("github.com".to_string(), "rogeriojunior31/Vults".to_string())),
                branch: Some("main".to_string()),
            })
        };
        let shared = memory_file(roost, "rogeriojunior31/Vults").unwrap();
        assert_eq!(
            repo(Path::new("/w/vults")).unwrap().memory().unwrap(),
            shared,
            "one repository cloned on both sides has one memory"
        );
        let memory = |f: &File| {
            if *f == shared {
                vec!["One memory.".to_string()]
            } else {
                Vec::new()
            }
        };
        let roosts = group(&view, repo, memory);
        assert_eq!(roosts.len(), 2);
        let both = &roosts[0];
        assert_eq!(both.key, roost);
        assert_eq!(both.memory, ["One memory."]);
        assert_eq!(
            both.sessions.len(),
            2,
            "the Windows clone's session and the distro's"
        );
        assert_eq!(both.sessions[0].machine, None);
        assert_eq!(both.sessions[1].machine.as_deref(), Some("wsl:Arch"));
        let trees: Vec<_> = both
            .trees
            .iter()
            .map(|t| (t.path.as_str(), t.branch.as_deref(), t.machine.as_deref()))
            .collect();
        assert_eq!(trees[1], ("/home/ana/vults", Some("feat/wsl"), Some("Arch")));
        assert_eq!(
            both.prs.len(),
            1,
            "its pull requests are the repository's, on either side"
        );
        let notes = &roosts[1];
        assert_eq!((notes.name.as_str(), notes.github.as_deref()), ("notes", None));
        assert_eq!(notes.agents, "", "its instructions file is not read from here");
        assert_eq!(notes.sessions[0].machine.as_deref(), Some("wsl:Arch"));
    }

    #[test]
    fn agents_md_is_offered_once_and_imported_where_claude_reads_it() {
        let root = temp("agents");
        assert_eq!(sharing(&root), "", "no AGENTS.md, nothing to share");
        std::fs::write(root.join("AGENTS.md"), "- Tests run with nextest.\n").unwrap();
        assert_eq!(sharing(&root), "offer");
        let (path, target) = claude_md(&root);
        assert_eq!(path, root.join("CLAUDE.md"));
        assert_eq!(
            with_import("", target),
            "@AGENTS.md\n",
            "a new CLAUDE.md is the line alone"
        );
        assert_eq!(
            with_import("# Rules\n\nBe brief.\n\n", target),
            "# Rules\n\nBe brief.\n\n@AGENTS.md\n"
        );
        assert_eq!(
            with_import("A\r\nB\r\n", target),
            "A\r\nB\r\n\r\n@AGENTS.md\r\n",
            "its own line ends"
        );
        for (text, shared) in [
            ("# Rules\n  @AGENTS.md  \n", true),
            ("See @AGENTS.md for the rules.\n", true),
            ("\u{feff}@AGENTS.md\n", true),
            ("```\n@AGENTS.md\n```\n", false),
            ("@../AGENTS.md\n", false),
            ("Mentions AGENTS.md only.\n", false),
        ] {
            std::fs::write(root.join("CLAUDE.md"), text).unwrap();
            assert_eq!(sharing(&root) == "shared", shared, "{text:?}");
        }
        // Both files: `.claude/CLAUDE.md` importing the one a folder up is enough.
        std::fs::write(root.join("CLAUDE.md"), "Rules.\n").unwrap();
        std::fs::create_dir_all(root.join(".claude")).unwrap();
        std::fs::write(root.join(".claude/CLAUDE.md"), "@AGENTS.md\n").unwrap();
        assert_eq!(sharing(&root), "offer", ".claude/AGENTS.md is not the project's");
        std::fs::write(root.join(".claude/CLAUDE.md"), "@../AGENTS.md\n").unwrap();
        assert_eq!(sharing(&root), "shared");
        // Only `.claude/CLAUDE.md`: it is the one edited, importing from the folder above.
        let inner = temp("agents-inner");
        std::fs::write(inner.join("AGENTS.md"), "x\n").unwrap();
        std::fs::create_dir_all(inner.join(".claude")).unwrap();
        std::fs::write(inner.join(".claude/CLAUDE.md"), "Rules.\n").unwrap();
        let (path, target) = claude_md(&inner);
        assert!(path.ends_with(".claude/CLAUDE.md"));
        assert_eq!(with_import("Rules.\n", target), "Rules.\n\n@../AGENTS.md\n");
    }

    #[cfg(unix)]
    #[test]
    fn a_claude_md_that_leads_out_of_the_repository_is_never_edited() {
        let root = temp("agents-link");
        let outside = temp("agents-outside");
        std::fs::write(root.join("AGENTS.md"), "x\n").unwrap();
        std::fs::write(outside.join("gitconfig"), "[user]\n").unwrap();
        std::os::unix::fs::symlink(outside.join("gitconfig"), root.join("CLAUDE.md")).unwrap();
        assert!(editable(&root.join("CLAUDE.md"), &root).is_err());
        // A hard link, and a `.claude` folder that is a link elsewhere: refused too.
        let hard = temp("agents-hard");
        std::fs::write(hard.join("AGENTS.md"), "x\n").unwrap();
        std::fs::hard_link(outside.join("gitconfig"), hard.join("CLAUDE.md")).unwrap();
        assert!(editable(&hard.join("CLAUDE.md"), &hard).is_err());
        let linked = temp("agents-dir");
        std::os::unix::fs::symlink(&outside, linked.join(".claude")).unwrap();
        assert!(editable(&linked.join(".claude").join("CLAUDE.md"), &linked).is_err());
        // A FIFO: refused before any read.
        let fifo = temp("agents-fifo");
        std::process::Command::new("mkfifo")
            .arg(fifo.join("CLAUDE.md"))
            .status()
            .unwrap();
        assert!(editable(&fifo.join("CLAUDE.md"), &fifo).is_err());
        assert_eq!(
            std::fs::read_to_string(outside.join("gitconfig")).unwrap(),
            "[user]\n"
        );
    }
}
