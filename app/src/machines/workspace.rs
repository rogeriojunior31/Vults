//! Git and files of a folder, wherever the folder is (docs/dev/wsl.md, section D): this
//! computer's are read here by `vults-workspace`, a WSL distro's by the same code inside the
//! distro, asked through its bridge. Nothing here ever runs this computer's `git` against a
//! distro's files.
//!
//! A folder names its machine in one of two ways. A session of a distro has its machine and a
//! path of the distro (`/home/ana/proj`). A conversation knows only a folder: when that is how
//! Windows names a file inside a distro (`\\wsl.localhost\<distro>\…`), the distro is taken from
//! the path, the path is translated by the distro itself, and what comes back is spelled the
//! Windows way again. With the Lab `wsl` off no folder is ever a distro's.
//!
//! A distro that cannot be asked (off, not connected, older) fails with one sentence, which the
//! UI has in its catalogs.

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::Serialize;
use serde::de::DeserializeOwned;
use tauri::{AppHandle, Manager};
use vults_core::MachineId;
use vults_core::labs::Lab;
use vults_protocol::bridge::ops;
use vults_workspace::paths::Hit;
use vults_workspace::wire::{RepoAt, Shown, Stat, TreeRow};
use vults_workspace::{BranchDiff, WorktreePlan};

use super::agents::{Unreachable, call, reach};

/// A read walks a repository and may run git several times, each within its own ten seconds.
const READ: Duration = Duration::from_secs(45);
/// A commit or a push may take git's two minutes (the repository's hooks, the network).
const WRITE: Duration = Duration::from_secs(130);
/// A stat, a search, a translation.
const QUICK: Duration = Duration::from_secs(10);

/// Why a distro's folder could not be read, as the sentence the UI shows (and has in its
/// catalogs: `ui/src/machine-errors.ts`).
pub fn sentence(why: Unreachable) -> &'static str {
    match why {
        Unreachable::LabOff => {
            "This folder is in a WSL distro. Turn on Agents in WSL in Settings → Labs to work with it."
        }
        Unreachable::NotConnected => {
            "This folder is in a WSL distro that is not connected. Turn the distro on in Settings → Machines, then try again."
        }
        Unreachable::Outdated => {
            "The copy of Vults inside this folder's WSL distro is older than this app. Turn the distro off and on again in Settings → Machines to update it."
        }
        Unreachable::Gone => "The WSL distro stopped answering before it was done. Try again.",
        Unreachable::TimedOut => "The WSL distro took too long to answer. Try again.",
        Unreachable::Busy => "The WSL distro is busy with other requests. Try again in a moment.",
        Unreachable::Failed => "The WSL distro answered something Vults could not read.",
    }
}

/// What waits for the chat in a distro (WSL-8): said, never tried from this computer.
pub const NOT_YET_ACTIONS: &str = "A project action cannot run in a WSL distro's folder yet.";

/// A path that has no form on the other side.
const NO_FORM: &str = "That folder cannot be reached inside its WSL distro.";

/// A folder inside a distro.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Distro {
    pub machine: MachineId,
    /// The folder as the distro names it.
    pub path: String,
    /// The caller named it the Windows way (`\\wsl.localhost\…`): paths go back that way too.
    network: bool,
}

/// Where a folder is.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Place {
    Local(PathBuf),
    Distro(Distro),
}

impl Place {
    pub fn machine(&self) -> MachineId {
        match self {
            Self::Local(_) => MachineId::local(),
            Self::Distro(d) => d.machine.clone(),
        }
    }

    /// The folder as its own machine names it: what an audit line says, beside the machine.
    pub fn shown(&self) -> String {
        match self {
            Self::Local(path) => path.to_string_lossy().into_owned(),
            Self::Distro(d) => d.path.clone(),
        }
    }

    pub fn local(&self) -> Option<&Path> {
        match self {
            Self::Local(path) => Some(path),
            Self::Distro(_) => None,
        }
    }
}

/// How a folder names its machine, before anything is asked.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Named {
    Local,
    /// A path of that distro.
    Distro(MachineId),
    /// A Windows network path into that distro.
    Network(MachineId),
}

/// Which machine `folder` is on. `machine` is what the caller knows (a session's); `on` are the
/// machines turned on, so a network path's distro is named as it is registered (Windows ignores
/// the case of that part of the path).
pub fn named(lab: bool, on: &[MachineId], machine: Option<&MachineId>, folder: &str) -> Named {
    if let Some(machine) = machine.filter(|m| !m.is_local()) {
        return Named::Distro(machine.clone());
    }
    if !lab {
        return Named::Local;
    }
    let Some((distro, _)) = vults_protocol::network_path(folder) else {
        return Named::Local;
    };
    let known = on
        .iter()
        .find(|m| m.distro().is_some_and(|name| name.eq_ignore_ascii_case(distro)));
    match known.cloned().or_else(|| MachineId::wsl(distro)) {
        Some(machine) => Named::Network(machine),
        // No distro could have that name: an ordinary path that only looks like one.
        None => Named::Local,
    }
}

/// Whether the Lab `wsl` is on. Off where the settings are not there at all (a test's bare app):
/// every folder is then this computer's, as before machines.
fn lab_on(app: &AppHandle) -> bool {
    app.try_state::<crate::settings::SettingsState>()
        .is_some_and(|state| {
            state
                .0
                .lock()
                .is_ok_and(|s| vults_core::labs::on(&s.labs, Lab::Wsl))
        })
}

/// The machines turned on, as the supervisor has them.
fn machines_on(app: &AppHandle) -> Vec<MachineId> {
    app.try_state::<super::page::Machines>()
        .map(|machines| machines.statuses().into_keys().collect())
        .unwrap_or_default()
}

/// Where `folder` is: this computer, or a distro (see the module's words). Fails with a sentence
/// when it is a distro's and the distro cannot be asked.
pub async fn place(app: &AppHandle, machine: Option<&MachineId>, folder: &str) -> Result<Place, String> {
    match named(lab_on(app), &machines_on(app), machine, folder) {
        Named::Local => Ok(Place::Local(PathBuf::from(folder))),
        Named::Distro(machine) => {
            if !ops::is_distro_path(folder) {
                return Err(NO_FORM.into());
            }
            Ok(Place::Distro(Distro {
                machine,
                path: folder.to_string(),
                network: false,
            }))
        }
        Named::Network(machine) => {
            let path = to_distro(app, &machine, folder).await?.ok_or(NO_FORM)?;
            Ok(Place::Distro(Distro {
                machine,
                path,
                network: true,
            }))
        }
    }
}

async fn ask<T: DeserializeOwned>(
    app: &AppHandle,
    machine: &MachineId,
    op: ops::Op,
    args: &impl Serialize,
    wait: Duration,
) -> Result<T, Unreachable> {
    let requests = reach(app, machine)?;
    call(&requests, op, args, wait).await
}

/// A read: the answer, or the sentence for why the distro gave none.
async fn read<T: DeserializeOwned>(
    app: &AppHandle,
    d: &Distro,
    op: ops::Op,
    args: &impl Serialize,
    wait: Duration,
) -> Result<T, String> {
    ask(app, &d.machine, op, args, wait)
        .await
        .map_err(|why| sentence(why).to_string())
}

/// Why a write gave no result.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Failed {
    /// What the user reads: git's own words, the code a caller turns into a sentence (`stale`,
    /// `cut`), or the distro's sentence.
    pub why: String,
    /// The distro was asked and its answer was lost: the write may have happened.
    pub unconfirmed: bool,
}

impl Failed {
    fn refused(why: String) -> Self {
        Self {
            why,
            unconfirmed: false,
        }
    }

    fn machine(why: Unreachable) -> Self {
        Self {
            why: sentence(why).to_string(),
            unconfirmed: matches!(why, Unreachable::Gone | Unreachable::TimedOut),
        }
    }

    /// How an audit line ends for it.
    pub fn outcome(&self) -> String {
        let first = self.why.lines().next().unwrap_or("");
        if self.unconfirmed {
            format!("not confirmed: {first}")
        } else {
            format!("failed: {first}")
        }
    }
}

/// A write in a distro: its result, the kind's own refusal, or the distro's failure.
async fn write<T: DeserializeOwned>(
    app: &AppHandle,
    d: &Distro,
    op: ops::Op,
    args: &impl Serialize,
) -> Result<T, Failed> {
    let outcome: ops::Outcome<T> = ask(app, &d.machine, op, args, WRITE)
        .await
        .map_err(Failed::machine)?;
    outcome.into_result().map_err(Failed::refused)
}

/// Work on this computer's disk, off the async threads.
async fn here<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|_| "The repository could not be read.".to_string())
}

fn cwd(d: &Distro) -> ops::Folder {
    ops::Folder { cwd: d.path.clone() }
}

/// Paths of a distro as Windows names them, one per path asked; none for one with no such form.
pub async fn to_windows(
    app: &AppHandle,
    machine: &MachineId,
    paths: Vec<String>,
) -> Result<Vec<Option<String>>, String> {
    translate(app, machine, ops::Side::Windows, paths).await
}

/// A Windows path as the distro names it; none when it has no form there (a drive that is not
/// mounted in the distro, another distro's path).
pub async fn to_distro(app: &AppHandle, machine: &MachineId, path: &str) -> Result<Option<String>, String> {
    let mut paths = translate(app, machine, ops::Side::Distro, vec![path.to_string()]).await?;
    Ok(paths.pop().flatten())
}

async fn translate(
    app: &AppHandle,
    machine: &MachineId,
    to: ops::Side,
    paths: Vec<String>,
) -> Result<Vec<Option<String>>, String> {
    let wanted = paths.len();
    let asked = ops::Translate { to, paths };
    let answer: ops::Translated = ask(app, machine, ops::PATH_TRANSLATE, &asked, QUICK)
        .await
        .map_err(|why| sentence(why).to_string())?;
    if answer.paths.len() != wanted {
        return Err(sentence(Unreachable::Failed).to_string());
    }
    Ok(answer.paths)
}

/// `paths` of the distro as the caller spells folders: the Windows way for a place that was
/// named so, else as they are. A path with no Windows form stays as the distro names it.
async fn respelled(app: &AppHandle, d: &Distro, paths: Vec<String>) -> Vec<String> {
    if !d.network || paths.is_empty() {
        return paths;
    }
    match to_windows(app, &d.machine, paths.clone()).await {
        Ok(spelled) => spelled
            .into_iter()
            .zip(paths)
            .map(|(windows, distro)| windows.unwrap_or(distro))
            .collect(),
        Err(_) => paths,
    }
}

/// The path of a place the caller named beside its folder (a worktree's): as its machine names
/// it. For a network place a Windows path is translated; anything else is taken as it is.
async fn beside(app: &AppHandle, d: &Distro, path: &str) -> Result<String, Failed> {
    if !d.network || ops::is_distro_path(path) {
        return Ok(path.to_string());
    }
    to_distro(app, &d.machine, path)
        .await
        .map_err(Failed::refused)?
        .ok_or_else(|| Failed::refused(NO_FORM.into()))
}

/// The repository the folder is in, for a card and the workspace bar; its root as the caller
/// spells folders.
pub async fn repo_at(app: &AppHandle, place: &Place) -> Result<Option<(RepoAt, String)>, String> {
    match place {
        Place::Local(dir) => {
            let dir = dir.clone();
            here(move || {
                vults_workspace::wire::repo_at(&dir, &crate::paths::home()).map(|at| {
                    let root = at.repo.root.to_string_lossy().into_owned();
                    (at, root)
                })
            })
            .await
        }
        Place::Distro(d) => {
            let at: Option<RepoAt> = read(app, d, ops::REPO_OF, &cwd(d), READ).await?;
            let Some(at) = at else { return Ok(None) };
            let root = at.repo.root.to_string_lossy().into_owned();
            let root = respelled(app, d, vec![root.clone()]).await.pop().unwrap_or(root);
            Ok(Some((at, root)))
        }
    }
}

/// What is uncommitted in the folder, with the mark a commit of it must carry.
pub async fn shown(app: &AppHandle, place: &Place) -> Result<Option<Shown>, String> {
    match place {
        Place::Local(dir) => {
            let dir = dir.clone();
            here(move || {
                dir.is_dir()
                    .then(|| vults_workspace::wire::shown(&dir, None))
                    .flatten()
            })
            .await
        }
        Place::Distro(d) => read(app, d, ops::REPO_DIFF, &cwd(d), READ).await,
    }
}

/// The folder's branch against its base.
pub async fn branch(app: &AppHandle, place: &Place) -> Result<Option<BranchDiff>, String> {
    match place {
        Place::Local(dir) => {
            let dir = dir.clone();
            here(move || {
                dir.is_dir()
                    .then(|| vults_workspace::wire::branch(&dir, None))
                    .flatten()
            })
            .await
        }
        Place::Distro(d) => read(app, d, ops::REPO_BRANCH, &cwd(d), READ).await,
    }
}

/// Commit from Changes: everything uncommitted, only while it still reads as the diff with that
/// mark. The commit's short id.
pub async fn commit(app: &AppHandle, place: &Place, message: &str, mark: &str) -> Result<String, Failed> {
    match place {
        Place::Local(dir) => {
            let (dir, message, mark) = (dir.clone(), message.to_string(), mark.to_string());
            here(move || vults_workspace::commit_seen(&dir, &message, &mark))
                .await
                .map_err(Failed::refused)?
                .map_err(Failed::refused)
        }
        Place::Distro(d) => {
            let asked = ops::Commit {
                cwd: d.path.clone(),
                message: message.to_string(),
                mark: mark.to_string(),
            };
            let made: ops::Committed = write(app, d, ops::REPO_COMMIT, &asked).await?;
            Ok(made.id)
        }
    }
}

/// Pushes the branch checked out in the folder to `origin`.
pub async fn push(app: &AppHandle, place: &Place, branch: &str) -> Result<(), Failed> {
    match place {
        Place::Local(dir) => {
            let (dir, branch) = (dir.clone(), branch.to_string());
            here(move || vults_workspace::push(&dir, &branch))
                .await
                .map_err(Failed::refused)?
                .map_err(Failed::refused)
        }
        Place::Distro(d) => {
            let asked = ops::Push {
                cwd: d.path.clone(),
                branch: branch.to_string(),
            };
            let _: ops::Nothing = write(app, d, ops::REPO_PUSH, &asked).await?;
            Ok(())
        }
    }
}

/// The worktrees of the folder's repository, for the branch chip; their folders as the caller
/// spells folders.
pub async fn tree_rows(app: &AppHandle, place: &Place) -> Result<Vec<TreeRow>, String> {
    match place {
        Place::Local(dir) => {
            let dir = dir.clone();
            here(move || vults_workspace::wire::tree_rows(&dir, &crate::paths::home())).await
        }
        Place::Distro(d) => {
            let mut rows: Vec<TreeRow> = read(app, d, ops::REPO_WORKTREES, &cwd(d), READ).await?;
            let paths = respelled(app, d, rows.iter().map(|row| row.path.clone()).collect()).await;
            for (row, path) in rows.iter_mut().zip(paths) {
                row.path = path;
            }
            Ok(rows)
        }
    }
}

/// Where a new worktree of the folder's repository would go, and on which branch; its folder as
/// the caller spells folders.
pub async fn worktree_plan(app: &AppHandle, place: &Place) -> Result<(String, WorktreePlan), String> {
    match place {
        Place::Local(dir) => {
            let dir = dir.clone();
            let plan = here(move || vults_workspace::worktree_plan(&dir)).await??;
            Ok((plan.path.to_string_lossy().into_owned(), plan))
        }
        Place::Distro(d) => {
            let outcome: ops::Outcome<WorktreePlan> =
                read(app, d, ops::REPO_WORKTREE_PLAN, &cwd(d), READ).await?;
            let plan = outcome.into_result()?;
            let path = plan.path.to_string_lossy().into_owned();
            let path = respelled(app, d, vec![path.clone()]).await.pop().unwrap_or(path);
            Ok((path, plan))
        }
    }
}

/// Makes the worktree a plan named, at `path` as the caller spells folders.
pub async fn worktree_add(app: &AppHandle, place: &Place, path: &str, branch: &str) -> Result<(), Failed> {
    match place {
        Place::Local(dir) => {
            let (dir, path, branch) = (dir.clone(), PathBuf::from(path), branch.to_string());
            here(move || vults_workspace::worktree_add(&dir, &path, &branch))
                .await
                .map_err(Failed::refused)?
                .map_err(Failed::refused)
        }
        Place::Distro(d) => {
            let asked = ops::WorktreeAdd {
                cwd: d.path.clone(),
                path: beside(app, d, path).await?,
                branch: branch.to_string(),
            };
            let _: ops::Nothing = write(app, d, ops::REPO_WORKTREE_ADD, &asked).await?;
            Ok(())
        }
    }
}

/// Removes the linked worktree at the place, only while it is clean.
pub async fn worktree_remove(app: &AppHandle, place: &Place) -> Result<(), Failed> {
    match place {
        Place::Local(dir) => {
            let dir = dir.clone();
            here(move || vults_workspace::worktree_remove(&dir))
                .await
                .map_err(Failed::refused)?
                .map_err(Failed::refused)
        }
        Place::Distro(d) => {
            let asked = ops::WorktreeRemove { path: d.path.clone() };
            let _: ops::Nothing = write(app, d, ops::REPO_WORKTREE_REMOVE, &asked).await?;
            Ok(())
        }
    }
}

/// The files and folders of the folder that match `query`: the chat's `@`.
pub async fn search(app: &AppHandle, place: &Place, query: &str) -> Result<Vec<Hit>, String> {
    match place {
        Place::Local(dir) => {
            let (dir, query) = (dir.clone(), query.to_string());
            here(move || {
                if dir.is_dir() {
                    vults_workspace::paths::find(&dir, &query)
                } else {
                    Vec::new()
                }
            })
            .await
        }
        Place::Distro(d) => {
            let asked = ops::Search {
                folder: d.path.clone(),
                query: query.to_string(),
            };
            read(app, d, ops::FILES_SEARCH, &asked, QUICK).await
        }
    }
}

/// What the place is: a folder, a file, or neither.
pub async fn stat(app: &AppHandle, place: &Place) -> Result<Stat, String> {
    match place {
        Place::Local(path) => {
            let path = path.clone();
            here(move || vults_workspace::wire::stat(&path)).await
        }
        Place::Distro(d) => {
            let asked = ops::PathOf { path: d.path.clone() };
            read(app, d, ops::FILES_STAT, &asked, QUICK).await
        }
    }
}

/// The actions the folder's repository proposes, as text.
pub async fn actions_file(app: &AppHandle, place: &Place) -> Result<Option<String>, String> {
    match place {
        Place::Local(dir) => {
            let dir = dir.clone();
            here(move || vults_workspace::actions_file(&dir)).await?
        }
        Place::Distro(d) => {
            let outcome: ops::Outcome<Option<String>> =
                read(app, d, ops::REPO_ACTIONS, &cwd(d), QUICK).await?;
            outcome.into_result()
        }
    }
}

/// A look at a distro's repository, kept in its bridge: the look's number there.
pub async fn look(app: &AppHandle, machine: &MachineId, folder: &str) -> Option<u64> {
    let asked = ops::Folder {
        cwd: folder.to_string(),
    };
    let looked: ops::Looked = ask(app, machine, ops::REPO_LOOK, &asked, READ).await.ok()?;
    looked.look
}

/// The files that moved between two looks of a distro's repository, as the distro names them.
pub async fn changed(app: &AppHandle, machine: &MachineId, before: u64, after: u64) -> Vec<String> {
    let asked = ops::Looks { before, after };
    ask::<vults_workspace::wire::Changed>(app, machine, ops::REPO_CHANGED, &asked, READ)
        .await
        .map(|changed| changed.files)
        .unwrap_or_default()
}

/// The repository of a distro session's folder, read in the distro, as its card and its roost
/// keep it: none outside a repository, an error when the distro did not answer.
pub async fn session_repo(
    app: &AppHandle,
    machine: &MachineId,
    folder: &str,
) -> Result<Option<vults_core::Repo>, Unreachable> {
    let asked = ops::Folder {
        cwd: folder.to_string(),
    };
    let Some(at) = ask::<Option<RepoAt>>(app, machine, ops::REPO_OF, &asked, READ).await? else {
        return Ok(None);
    };
    // A repository with no remote is a place on one machine. On a mounted Windows drive that
    // place is this computer's, by the path the distro's `wslpath` gives (Q9).
    let windows = if at.repo.local_only() {
        let common = at.repo.common.to_string_lossy().into_owned();
        to_windows(app, machine, vec![common])
            .await
            .ok()
            .and_then(|mut paths| paths.pop().flatten())
            .filter(|path| drive_path(path))
    } else {
        None
    };
    // As this computer's own reader spells it, so the two sides give one key.
    let windows = match windows {
        Some(path) => here(move || {
            let path = PathBuf::from(path);
            path.canonicalize().unwrap_or(path).display().to_string()
        })
        .await
        .ok(),
        None => None,
    };
    Ok(Some(vults_core::Repo {
        key: roost_key(&at.repo, machine, windows.as_deref()),
        name: at.repo.name(),
        branch: at.repo.branch,
    }))
}

/// A distro repository's roost key (docs/dev/wsl.md, D3). With a remote it is the remote's, the
/// same on every machine: one GitHub repository cloned on both sides is one roost. With none it
/// is the repository's own git dir: this computer's when that is a Windows folder (`windows`),
/// else the distro's, which the key then names so two machines never share one.
pub fn roost_key(repo: &vults_workspace::Repo, machine: &MachineId, windows: Option<&str>) -> String {
    if !repo.local_only() {
        return repo.key();
    }
    match windows {
        Some(common) => format!("local:{common}"),
        None => format!("local:{machine}:{}", repo.common.display()),
    }
}

/// Whether `folder` is a distro's, before anything is asked: where this computer's own `git`
/// must not be run.
pub fn in_a_distro(app: &AppHandle, machine: Option<&MachineId>, folder: &str) -> bool {
    named(lab_on(app), &machines_on(app), machine, folder) != Named::Local
}

/// The working tree `folder` is in, as one text to compare: two folders of one checkout give
/// the same, two worktrees of one repository do not, and neither do two machines. None outside
/// a repository, or for a distro that cannot be asked.
pub async fn checkout(app: &AppHandle, folder: &Path) -> Option<String> {
    let spelled = folder.to_string_lossy();
    match place(app, None, &spelled).await.ok()? {
        Place::Local(dir) => here(move || vults_workspace::checkout(&dir))
            .await
            .ok()
            .flatten()
            .map(|top| format!("local:{}", top.display())),
        Place::Distro(d) => {
            let at: Option<RepoAt> = read(app, &d, ops::REPO_OF, &cwd(&d), READ).await.ok()?;
            at.map(|at| format!("{}:{}", d.machine, at.repo.root.display()))
        }
    }
}

/// A conversation's folder as a place, when it is one the chat's folder features read: absolute
/// and not the chat's own, and on this computer a folder that is there. None otherwise.
pub async fn chat_place(
    app: &AppHandle,
    machine: Option<&MachineId>,
    folder: Option<String>,
) -> Result<Option<Place>, String> {
    let Some(folder) = folder.filter(|f| !f.trim().is_empty()) else {
        return Ok(None);
    };
    let place = place(app, machine, &folder).await?;
    if let Place::Local(dir) = &place {
        let dir = dir.clone();
        let there =
            here(move || dir.is_absolute() && dir != crate::paths::chat_dir() && dir.is_dir()).await?;
        if !there {
            return Ok(None);
        }
    }
    Ok(Some(place))
}

/// The key a distro folder's project record is kept under; none for a folder of this computer,
/// which keeps its own rule (`settings::project_key`).
///
/// A linked worktree's is its main checkout's, asked of the distro. Then decision Q9
/// (docs/dev/wsl.md): a folder on a mounted Windows drive is the Windows project, so its key is
/// its Windows path, given by the distro's own `wslpath`; any other folder of a distro is keyed
/// by how Windows names it there, which says its distro.
pub async fn project_key(app: &AppHandle, folder: &str) -> Option<String> {
    let trimmed = folder.trim_end_matches(['/', '\\']);
    if !in_a_distro(app, None, trimmed) {
        return None;
    }
    let fallback = Some(trimmed.to_string());
    let Ok(Place::Distro(d)) = place(app, None, trimmed).await else {
        return fallback;
    };
    let Ok(root) = read::<ops::Root>(app, &d, ops::REPO_PROJECT, &cwd(&d), READ).await else {
        return fallback;
    };
    match to_windows(app, &d.machine, vec![root.root]).await {
        Ok(mut paths) => paths
            .pop()
            .flatten()
            .map(|key| key.trim_end_matches(['/', '\\']).to_string())
            .or(fallback),
        Err(_) => fallback,
    }
}

/// The project of a distro session's folder when it is a Windows one (Q9): the folder's Windows
/// path, when the distro's `wslpath` gives a drive path for it. None for a folder of the
/// distro's own, whose project stays the distro's. An error when the distro did not answer:
/// what was known before then stands.
pub async fn windows_project(
    app: &AppHandle,
    machine: &MachineId,
    folder: &str,
) -> Result<Option<String>, String> {
    let mut paths = to_windows(app, machine, vec![folder.to_string()]).await?;
    Ok(paths.pop().flatten().filter(|path| drive_path(path)))
}

/// `C:\…`: a path on a Windows drive, not a network path.
pub fn drive_path(path: &str) -> bool {
    let bytes = path.as_bytes();
    bytes.len() >= 3 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' && matches!(bytes[2], b'\\' | b'/')
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn a_distro_repository_shares_a_roost_only_by_its_remote_or_its_windows_folder() {
        let arch = MachineId::wsl("archlinux").unwrap();
        let repo = |origin: Option<&str>| vults_workspace::Repo {
            root: "/home/ana/proj".into(),
            common: "/home/ana/proj/.git".into(),
            origin: origin.and_then(vults_workspace::repo::host_path),
            branch: Some("main".into()),
        };
        // A remote names the repository on every machine: the Windows clone is the same roost.
        let remote = repo(Some("git@github.com:Ana/Proj.git"));
        assert_eq!(roost_key(&remote, &arch, None), "github:ana/proj");
        assert_eq!(roost_key(&remote, &arch, None), remote.key());
        // No remote: a place on its machine, which the key names.
        let plain = repo(None);
        let key = roost_key(&plain, &arch, None);
        assert!(key.starts_with("local:wsl:archlinux:"), "{key}");
        assert_ne!(key, plain.key(), "never this computer's key for the same path");
        assert_ne!(key, roost_key(&plain, &MachineId::wsl("Ubuntu").unwrap(), None));
        // On a mounted Windows drive it is the Windows folder's own roost (Q9).
        assert_eq!(
            roost_key(&plain, &arch, Some(r"\\?\C:\proj\.git")),
            r"local:\\?\C:\proj\.git"
        );
    }

    #[test]
    fn a_drive_path_is_told_from_a_network_path() {
        assert!(drive_path("C:\\proj"));
        assert!(drive_path("d:/proj"));
        for not in [
            "\\\\wsl.localhost\\Ubuntu\\home",
            "/mnt/c/proj",
            "C:",
            "C:proj",
            "",
        ] {
            assert!(!drive_path(not), "{not:?}");
        }
    }

    #[test]
    fn a_folder_names_its_machine_by_its_session_or_by_its_network_path() {
        let arch = MachineId::wsl("archlinux").unwrap();
        let on = [arch.clone()];
        // A session's machine wins, whatever the folder looks like.
        assert_eq!(
            named(true, &on, Some(&arch), "/home/ana/proj"),
            Named::Distro(arch.clone())
        );
        // No machine, or this computer: a plain folder is this computer's.
        for machine in [None, Some(&MachineId::local())] {
            assert_eq!(named(true, &on, machine, "C:\\proj"), Named::Local);
            assert_eq!(named(true, &on, machine, "/home/ana/proj"), Named::Local);
        }
        // How Windows names a file inside a distro: the distro's, named as it is registered.
        for path in [
            "\\\\wsl.localhost\\archlinux\\home\\ana\\proj",
            "\\\\wsl$\\ArchLinux\\home\\ana",
            "//wsl.localhost/ARCHLINUX/home",
        ] {
            assert_eq!(
                named(true, &on, None, path),
                Named::Network(arch.clone()),
                "{path}"
            );
        }
        // A distro that is not turned on is still a distro: it is asked, and says it is not connected.
        assert_eq!(
            named(true, &on, None, "\\\\wsl.localhost\\Ubuntu\\home"),
            Named::Network(MachineId::wsl("Ubuntu").unwrap())
        );
        // Another server's share is this computer's business.
        assert_eq!(named(true, &on, None, "\\\\nas\\share\\proj"), Named::Local);
        // With the Lab off nothing is a distro's: the folder is read as before.
        assert_eq!(
            named(false, &on, None, "\\\\wsl.localhost\\archlinux\\home"),
            Named::Local
        );
    }

    #[test]
    fn every_failure_of_a_distro_is_one_whole_sentence() {
        let all = [
            Unreachable::LabOff,
            Unreachable::NotConnected,
            Unreachable::Outdated,
            Unreachable::Gone,
            Unreachable::TimedOut,
            Unreachable::Busy,
            Unreachable::Failed,
        ];
        let sentences: std::collections::BTreeSet<&str> = all.iter().map(|why| sentence(*why)).collect();
        assert_eq!(sentences.len(), all.len());
        assert!(
            sentences
                .iter()
                .all(|s| s.ends_with('.') && s.contains("WSL distro"))
        );
        // Each is in the UI's table, so it is shown in the user's language.
        let table = include_str!("../../../ui/src/machine-errors.ts");
        for s in &sentences {
            assert!(
                table.contains(&format!("\"{s}\"")),
                "missing in machine-errors.ts: {s}"
            );
        }
        assert!(table.contains(&format!("\"{NO_FORM}\"")));
    }

    #[test]
    fn a_lost_answer_is_not_a_refusal() {
        let lost = Failed::machine(Unreachable::TimedOut);
        assert!(lost.unconfirmed);
        assert!(lost.outcome().starts_with("not confirmed: "));
        let gone = Failed::machine(Unreachable::Gone);
        assert!(gone.unconfirmed);
        // Never asked: nothing was written.
        let off = Failed::machine(Unreachable::NotConnected);
        assert!(!off.unconfirmed && off.outcome().starts_with("failed: "));
        let refused = Failed::refused("stale".into());
        assert_eq!(refused.outcome(), "failed: stale");
        assert_eq!(Failed::refused("first\nsecond".into()).outcome(), "failed: first");
    }

    #[test]
    fn a_place_says_its_machine_and_its_folder_there() {
        let local = Place::Local(PathBuf::from("/work/proj"));
        assert!(local.machine().is_local());
        assert!(local.local().is_some());
        let arch = MachineId::wsl("archlinux").unwrap();
        let distro = Place::Distro(Distro {
            machine: arch.clone(),
            path: "/home/ana/proj".into(),
            network: true,
        });
        assert_eq!(distro.machine(), arch);
        assert_eq!(distro.shown(), "/home/ana/proj");
        assert!(distro.local().is_none());
    }
}
