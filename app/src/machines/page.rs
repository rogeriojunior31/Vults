//! Settings → Machines, and the host's hands in the app: the commands of the page, the view it
//! draws, and the [`World`] that starts a real bridge, copies the real pair and tells the core.
//!
//! Everything here waits behind the Lab `wsl`: with it off no machine is wanted, so no `wsl.exe`
//! is ever started, not even to list the distros.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::{mpsc, oneshot};
use vults_core::MachineId;
use vults_core::labs::Lab;
use vults_ipc::Incoming;
use vults_platform::wsl::{Distro, ListError};

use super::host::{Host, Reporter, Status, Task, World};
use super::{Failure, Input, Reason, State};

/// The build of the pair this app carries: its own. The release bundles the two Linux programs
/// built from the same tag.
pub const BUILD: &str = env!("CARGO_PKG_VERSION");

/// The step a machine failed at, as the page says it.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Step {
    Start,
    Hello,
    Socket,
    Version,
    Copy,
    Ended,
}

impl Step {
    fn of(failure: Failure) -> Self {
        match failure {
            Failure::Spawn => Self::Start,
            Failure::NoHello(_) => Self::Hello,
            Failure::NoSocket => Self::Socket,
            Failure::Version => Self::Version,
            Failure::Update => Self::Copy,
            Failure::Ended(_) => Self::Ended,
        }
    }
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum StateView {
    Off,
    /// A WSL1 distro: it cannot be turned on.
    Wsl1,
    /// Something is saved for a distro that no longer exists.
    Missing,
    NotInstalled {
        failed: bool,
    },
    Installing,
    Starting {
        attempt: u32,
    },
    Connected {
        build: String,
        bridge: u32,
        hook: u32,
        user: String,
    },
    Updating {
        build: String,
        relaying: bool,
    },
    Reconnecting {
        attempt: u32,
        step: Step,
    },
    Failed {
        step: Step,
    },
}

impl StateView {
    /// A machine the host holds, in the page's words.
    pub fn of(status: &Status) -> Self {
        match &status.state {
            State::NotInstalled if status.installing => Self::Installing,
            State::NotInstalled => Self::NotInstalled {
                failed: status.install_failed,
            },
            State::Starting { attempt } => Self::Starting { attempt: *attempt },
            State::Connected { versions, user, .. } => Self::Connected {
                build: versions.build.clone(),
                bridge: versions.bridge,
                hook: versions.hook,
                user: user.clone(),
            },
            State::VersionMismatch { versions, relaying } if status.installing => Self::Updating {
                build: versions.build.clone(),
                relaying: *relaying,
            },
            // The copy is over and the distro still answers as another version: its sessions
            // may arrive, but it is not the pair this app carries.
            State::VersionMismatch { .. } => Self::Failed {
                step: if status.install_failed {
                    Step::Copy
                } else {
                    Step::Version
                },
            },
            State::BackingOff { attempt, after, .. } => Self::Reconnecting {
                attempt: *attempt,
                step: Step::of(*after),
            },
            State::Stopped { reason: Reason::Off } => Self::Off,
            State::Stopped {
                reason: Reason::Failed(failure),
            } => Self::Failed {
                step: Step::of(*failure),
            },
        }
    }
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Row {
    /// `wsl:<name>`: what the page hands back to a command.
    pub machine: MachineId,
    pub name: String,
    pub default: bool,
    /// 1 or 2; 0 for a distro that no longer exists.
    pub version: u32,
    pub running: bool,
    pub enabled: bool,
    pub state: StateView,
    /// What *Forget this machine* would remove.
    pub rules: usize,
    pub projects: usize,
    /// The policies that stand for this machine: forgotten with it.
    pub policies: usize,
    /// Connections use this distro's `gh` and its login (the user's choice; it takes effect
    /// while the distro is on).
    pub gh: bool,
    /// The same for GitLab's `glab` (G2), chosen apart.
    pub glab: bool,
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Wsl {
    Ready,
    NotInstalled,
    /// Not Windows: there is no WSL to find.
    Unsupported,
    /// `wsl.exe` could not list the distros.
    Failed,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct View {
    pub wsl: Wsl,
    /// This app's build, the one a distro's bridge should report.
    pub build: &'static str,
    pub distros: Vec<Row>,
}

/// What the settings hold about machines, for the view.
#[derive(Clone, Debug, Default)]
pub struct Saved {
    pub enabled: BTreeSet<MachineId>,
    pub rules: BTreeMap<MachineId, usize>,
    pub projects: BTreeMap<MachineId, usize>,
    pub policies: BTreeMap<MachineId, usize>,
    /// The distro whose `gh` Connections use; none for this computer's.
    pub gh: Option<MachineId>,
    /// The distro whose `glab` Connections use; none for this computer's.
    pub glab: Option<MachineId>,
}

impl Saved {
    fn of(settings: &crate::settings::Settings) -> Self {
        let mut rules = BTreeMap::new();
        for rule in &settings.machine_rules {
            *rules.entry(rule.machine.clone()).or_default() += 1;
        }
        Self {
            policies: BTreeMap::new(),
            gh: settings.connector_machine.clone(),
            glab: settings.gitlab_machine.clone(),
            enabled: settings.machines.clone(),
            rules,
            projects: settings
                .machine_projects
                .iter()
                .map(|(machine, projects)| (machine.clone(), projects.len()))
                .collect(),
        }
    }
}

/// The page: each distro found, then each machine something is saved for that no longer exists
/// (so its rules can still be forgotten). Pure, so every state is a test.
pub fn view(
    listing: &Result<Vec<Distro>, ListError>,
    saved: &Saved,
    statuses: &BTreeMap<MachineId, Status>,
) -> View {
    let wsl = match listing {
        Ok(_) => Wsl::Ready,
        Err(ListError::NotInstalled) => Wsl::NotInstalled,
        Err(_) if !cfg!(windows) => Wsl::Unsupported,
        Err(_) => Wsl::Failed,
    };
    let count = |of: &BTreeMap<MachineId, usize>, machine: &MachineId| of.get(machine).copied().unwrap_or(0);
    let mut rows = Vec::new();
    for distro in listing.iter().flatten() {
        let Some(machine) = distro.machine() else {
            continue;
        };
        let state = match statuses.get(&machine) {
            _ if distro.version != 2 => StateView::Wsl1,
            Some(status) => StateView::of(status),
            None => StateView::Off,
        };
        rows.push(Row {
            name: distro.name.clone(),
            default: distro.default,
            version: distro.version,
            running: distro.state == vults_platform::wsl::State::Running,
            enabled: saved.enabled.contains(&machine),
            state,
            rules: count(&saved.rules, &machine),
            projects: count(&saved.projects, &machine),
            policies: count(&saved.policies, &machine),
            gh: saved.gh.as_ref() == Some(&machine),
            glab: saved.glab.as_ref() == Some(&machine),
            machine,
        });
    }
    if listing.is_ok() {
        let known: BTreeSet<&MachineId> = saved
            .enabled
            .iter()
            .chain(saved.rules.keys())
            .chain(saved.projects.keys())
            .chain(saved.policies.keys())
            .collect();
        for machine in known {
            let Some(name) = machine.distro() else { continue };
            if rows.iter().any(|row| &row.machine == machine) {
                continue;
            }
            rows.push(Row {
                machine: machine.clone(),
                name: name.to_owned(),
                default: false,
                version: 0,
                running: false,
                enabled: saved.enabled.contains(machine),
                state: StateView::Missing,
                rules: count(&saved.rules, machine),
                projects: count(&saved.projects, machine),
                policies: count(&saved.policies, machine),
                gh: saved.gh.as_ref() == Some(machine),
                glab: saved.glab.as_ref() == Some(machine),
            });
        }
    }
    View {
        wsl,
        build: BUILD,
        distros: rows,
    }
}

/// The app's state for machines: the host, and the distros as last listed.
pub struct Machines {
    host: Host,
    listing: Mutex<Result<Vec<Distro>, ListError>>,
    /// The handle of each bridge being served, for the commands that ask a distro.
    bridges: super::bridge::Bridges,
}

impl Machines {
    pub fn statuses(&self) -> BTreeMap<MachineId, Status> {
        self.host.statuses()
    }

    pub fn bridges(&self) -> &super::bridge::Bridges {
        &self.bridges
    }
}

fn current(app: &AppHandle) -> Option<View> {
    let machines = app.try_state::<Machines>()?;
    let saved = {
        let settings = app.state::<crate::settings::SettingsState>();
        let settings = settings.0.lock().ok()?;
        Saved::of(&settings)
    };
    // The policies are consents in the store, not settings: counted there.
    let saved = Saved {
        policies: crate::policies::count_by_machine(),
        ..saved
    };
    let listing = machines.listing.lock().ok()?;
    Some(view(&listing, &saved, &machines.host.statuses()))
}

fn publish(app: &AppHandle) {
    if let Some(view) = current(app) {
        let _ = app.emit("machines", view);
    }
}

/// The distros of this Windows, as `wsl.exe` lists them now.
#[cfg(windows)]
fn list() -> Result<Vec<Distro>, ListError> {
    vults_platform::wsl::distros()
}

#[cfg(not(windows))]
fn list() -> Result<Vec<Distro>, ListError> {
    Err(ListError::Spawn)
}

/// Asks the host for exactly the machines the settings turn on (none with the Lab off).
fn sync(app: &AppHandle, clicked: Option<MachineId>) {
    let Some(machines) = app.try_state::<Machines>() else {
        return;
    };
    let wanted = if cfg!(windows) {
        let settings = app.state::<crate::settings::SettingsState>();
        settings.0.lock().map(|s| s.machines_on()).unwrap_or_default()
    } else {
        BTreeSet::new()
    };
    machines.host.sync(wanted, clicked);
}

/// Starts the host and every machine already turned on. `incoming` is the runtime's own queue of
/// hook messages: a distro's arrive there as the pipe's do.
pub fn start(app: &AppHandle, incoming: mpsc::Sender<Incoming>) {
    let bridges = super::bridge::Bridges::default();
    let world = AppWorld {
        app: app.clone(),
        incoming,
        bridges: bridges.clone(),
    };
    let (host, task) = Host::new(world, BUILD);
    tauri::async_runtime::spawn(task);
    // Connections' `gh` runs where the user chose, from the first poll on.
    super::gh::install(app);
    app.manage(Machines {
        host,
        bridges,
        // Listed when the page asks: nothing runs `wsl.exe` before a machine is turned on.
        listing: Mutex::new(if cfg!(windows) {
            Ok(Vec::new())
        } else {
            Err(ListError::Spawn)
        }),
    });
    sync(app, None);
}

/// The Lab `wsl` was switched: its machines start, or all of them stop.
pub fn lab_changed(app: &AppHandle) {
    sync(app, None);
    publish(app);
}

/// The app is closing: every bridge's input is closed, and they get a moment to leave.
pub fn closing(app: &AppHandle) {
    if let Some(machines) = app.try_state::<Machines>() {
        machines
            .host
            .close(super::bridge::CLOSE_GRACE + Duration::from_secs(1));
    }
}

fn page(window: &tauri::Webview, app: &AppHandle) -> Result<(), String> {
    crate::settings_page(window)?;
    if crate::settings::lab(app, Lab::Wsl) {
        Ok(())
    } else {
        Err("Turn on Agents in WSL in Settings, under Labs, first.".into())
    }
}

fn shown(app: &AppHandle) -> Result<View, String> {
    current(app).ok_or_else(|| "The machines are not ready yet.".to_string())
}

/// The page's rows. `refresh` reads the distros again; with the Lab off nothing is listed.
#[tauri::command]
pub async fn machines_list(window: tauri::Webview, app: AppHandle, refresh: bool) -> Result<View, String> {
    crate::settings_page(&window)?;
    if refresh && crate::settings::lab(&app, Lab::Wsl) {
        let listing = tauri::async_runtime::spawn_blocking(list)
            .await
            .map_err(|_| "The distros could not be listed.".to_string())?;
        if let Err(error) = &listing {
            tracing::warn!(?error, "WSL distros not listed");
        }
        if let Some(machines) = app.try_state::<Machines>()
            && let Ok(mut kept) = machines.listing.lock()
        {
            *kept = listing;
        }
    }
    shown(&app)
}

/// The consent click: the distro is turned on, the two programs are copied into it when they
/// are not there, and Vults starts it and holds it from now on.
#[tauri::command]
pub async fn machine_enable(
    window: tauri::Webview,
    app: AppHandle,
    machine: MachineId,
) -> Result<View, String> {
    page(&window, &app)?;
    let listed = app.try_state::<Machines>().and_then(|machines| {
        let listing = machines.listing.lock().ok()?;
        let found = listing
            .iter()
            .flatten()
            .find(|d| d.machine().as_ref() == Some(&machine))?;
        Some(found.version)
    });
    match listed {
        Some(2) => {}
        Some(_) => return Err("Only a WSL 2 distro can be turned on.".into()),
        None => return Err("This distro was not found.".into()),
    }
    crate::settings::edit(&app, |s| {
        s.machines.insert(machine.clone());
    })?;
    tracing::info!(%machine, "machine turned on: its bridge and hook may be copied into the distro");
    sync(&app, Some(machine));
    shown(&app)
}

/// Turns the distro off: its bridge is stopped, so WSL may stop the distro.
#[tauri::command]
pub async fn machine_disable(
    window: tauri::Webview,
    app: AppHandle,
    machine: MachineId,
) -> Result<View, String> {
    crate::settings_page(&window)?;
    crate::settings::edit(&app, |s| {
        s.machines.remove(&machine);
    })?;
    sync(&app, None);
    shown(&app)
}

#[tauri::command]
pub async fn machine_retry(
    window: tauri::Webview,
    app: AppHandle,
    machine: MachineId,
) -> Result<View, String> {
    page(&window, &app)?;
    if let Some(machines) = app.try_state::<Machines>() {
        machines.host.retry(machine);
    }
    shown(&app)
}

/// Which `gh` Connections use (docs/dev/wsl.md, Q5): this distro's with `on`, this computer's
/// again without. One machine at a time: choosing a distro takes the choice from another.
#[tauri::command]
pub async fn machine_gh(
    window: tauri::Webview,
    app: AppHandle,
    machine: MachineId,
    on: bool,
) -> Result<View, String> {
    crate::settings_page(&window)?;
    if machine.is_local() {
        return Err("This computer's GitHub CLI is used whenever no distro's is chosen.".into());
    }
    crate::settings::edit(&app, |s| {
        if on {
            s.connector_machine = Some(machine.clone());
        } else if s.connector_machine.as_ref() == Some(&machine) {
            s.connector_machine = None;
        }
    })?;
    tracing::info!(%machine, on, "the machine of Connections' gh chosen");
    shown(&app)
}

/// Which `glab` Connections use (docs/dev/wsl.md, G2), as [`machine_gh`] chooses `gh`'s.
#[tauri::command]
pub async fn machine_glab(
    window: tauri::Webview,
    app: AppHandle,
    machine: MachineId,
    on: bool,
) -> Result<View, String> {
    crate::settings_page(&window)?;
    if machine.is_local() {
        return Err("This computer's GitLab CLI is used whenever no distro's is chosen.".into());
    }
    crate::settings::edit(&app, |s| {
        if on {
            s.gitlab_machine = Some(machine.clone());
        } else if s.gitlab_machine.as_ref() == Some(&machine) {
            s.gitlab_machine = None;
        }
    })?;
    tracing::info!(%machine, on, "the machine of Connections' glab chosen");
    shown(&app)
}

/// *Forget this machine*: its *Always* rules, its policies and its project choices are removed,
/// here and in the running core, and Connections go back to this computer's `gh` if they used
/// its. The distro is not touched, and stays on if it was.
#[tauri::command]
pub async fn machine_forget(
    window: tauri::Webview,
    app: AppHandle,
    machine: MachineId,
) -> Result<View, String> {
    crate::settings_page(&window)?;
    if machine.is_local() {
        return Err("This computer cannot be forgotten.".into());
    }
    // The policies first: a failure there leaves everything in place to try again.
    crate::policies::forget_machine(&app, &machine).await?;
    let mut kept = None;
    crate::settings::edit(&app, |s| {
        s.forget_machine(&machine);
        kept = Some((s.all_rules(), s.project_prefs()));
    })?;
    if let Some((rules, projects)) = kept {
        crate::runtime::machine_forgotten(&app, rules, projects).await;
    }
    tracing::info!(%machine, "machine forgotten: its rules, policies and project choices removed");
    shown(&app)
}

struct AppWorld {
    app: AppHandle,
    incoming: mpsc::Sender<Incoming>,
    bridges: super::bridge::Bridges,
}

impl World for AppWorld {
    #[cfg(windows)]
    fn bridge(
        &mut self,
        machine: &MachineId,
        hello_wait: Duration,
        report: Reporter,
        mut stop: oneshot::Receiver<()>,
    ) -> Task {
        use super::install::{Wsl, bases, install, pair_for, probe};

        let (machine, incoming) = (machine.clone(), self.incoming.clone());
        let bridges = self.bridges.clone();
        let resources = self.app.path().resource_dir().ok();
        Box::pin(async move {
            // The start's first question, which also boots a stopped distro: where its home
            // is, and whether the pair is there.
            let distro = Wsl(machine.clone());
            let found = tokio::select! {
                found = probe(&distro, hello_wait) => found,
                _ = &mut stop => return,
            };
            let found = match found {
                Ok(found) if found.installed() => found,
                Ok(_) => return report.send(Input::Missing),
                Err(failed) => {
                    tracing::warn!(%machine, ?failed, "distro did not answer");
                    return report.send(Input::SpawnFailed);
                }
            };
            // A turned-on distro holding another build of the app's own pair (same protocols,
            // same version number) gets the app's pair before it starts, as a newer protocol
            // would. A copy that fails leaves the pair in place, which still runs.
            if let Ok(pair) = pair_for(&found, &bases(resources))
                && found.differs_from(&pair)
            {
                match install(&distro, &pair).await {
                    Ok(()) => tracing::info!(
                        %machine,
                        bridge = %pair.bridge.sha256,
                        hook = %pair.hook.sha256,
                        "bridge and hook brought up to the app's build"
                    ),
                    Err(failed) => {
                        tracing::warn!(%machine, ?failed, "bridge and hook not brought up to date");
                    }
                }
            }
            let (said, mut heard) = mpsc::channel(4);
            let relay = async {
                while let Some(input) = heard.recv().await {
                    report.send(input);
                }
            };
            let path = found.bridge_path();
            let run = super::bridge::run(machine, path, hello_wait, incoming, said, bridges, stop);
            tokio::join!(run, relay);
        })
    }

    #[cfg(not(windows))]
    fn bridge(
        &mut self,
        _machine: &MachineId,
        _hello_wait: Duration,
        report: Reporter,
        _stop: oneshot::Receiver<()>,
    ) -> Task {
        let _ = (&self.incoming, &self.bridges);
        Box::pin(async move { report.send(Input::SpawnFailed) })
    }

    #[cfg(windows)]
    fn install(&mut self, machine: &MachineId, report: Reporter) -> Task {
        use super::install::{Wsl, bases, install, pair_for, probe};

        let machine = machine.clone();
        let resources = self.app.path().resource_dir().ok();
        Box::pin(async move {
            let distro = Wsl(machine.clone());
            let copied = async {
                let found = probe(&distro, super::COLD_HELLO).await?;
                let pair = pair_for(&found, &bases(resources))?;
                install(&distro, &pair).await?;
                Ok::<_, super::install::Failed>(pair)
            };
            match copied.await {
                Ok(pair) => {
                    tracing::info!(
                        %machine,
                        bridge = %pair.bridge.sha256,
                        hook = %pair.hook.sha256,
                        "bridge and hook copied into the distro"
                    );
                    report.send(Input::Installed);
                }
                Err(failed) => {
                    tracing::warn!(%machine, ?failed, "bridge and hook not copied into the distro");
                    report.send(Input::InstallFailed);
                }
            }
        })
    }

    #[cfg(not(windows))]
    fn install(&mut self, _machine: &MachineId, report: Reporter) -> Task {
        Box::pin(async move { report.send(Input::InstallFailed) })
    }

    fn forget_sessions(&mut self, machine: &MachineId) {
        crate::runtime::machine_gone(&self.app, machine.clone());
    }

    fn changed(&mut self, statuses: &BTreeMap<MachineId, Status>) {
        // A distro that connected said where its home is: its policies that wait for a `~`
        // answer from now on (docs/dev/wsl.md, B5).
        for (machine, status) in statuses {
            if let State::Connected { home, .. } = &status.state {
                let (app, machine, home) = (self.app.clone(), machine.clone(), home.clone());
                tauri::async_runtime::spawn(async move {
                    crate::policies::machine_connected(&app, &machine, &home).await;
                });
            }
        }
        publish(&self.app);
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use std::time::Instant;

    use vults_ipc::bridge::{End, NoHello};
    use vults_platform::wsl::State as Running;

    use super::*;
    use crate::machines::Versions;

    fn distro(name: &str, version: u32, state: Running) -> Distro {
        Distro {
            name: name.into(),
            default: name == "Ubuntu",
            state,
            version,
        }
    }

    fn status(state: State) -> Status {
        Status {
            state,
            installing: false,
            install_failed: false,
        }
    }

    fn versions() -> Versions {
        Versions {
            bridge: 1,
            hook: 9,
            build: "0.1.9".into(),
        }
    }

    #[test]
    fn every_state_of_a_machine_has_its_words_for_the_page() {
        let now = Instant::now();
        let json = |status: &Status| serde_json::to_value(StateView::of(status)).unwrap();
        let of = |state: State| json(&status(state));
        assert_eq!(
            of(State::Stopped { reason: Reason::Off }),
            serde_json::json!({ "kind": "off" })
        );
        assert_eq!(
            of(State::NotInstalled),
            serde_json::json!({ "kind": "not_installed", "failed": false })
        );
        let mut copying = status(State::NotInstalled);
        copying.installing = true;
        assert_eq!(json(&copying), serde_json::json!({ "kind": "installing" }));
        let mut failed = status(State::NotInstalled);
        failed.install_failed = true;
        assert_eq!(
            json(&failed),
            serde_json::json!({ "kind": "not_installed", "failed": true })
        );
        assert_eq!(
            of(State::Starting { attempt: 2 }),
            serde_json::json!({ "kind": "starting", "attempt": 2 })
        );
        assert_eq!(
            of(State::Connected {
                since: now,
                versions: versions(),
                user: "ana".into(),
                home: "/home/ana".into(),
                sockets: vec![]
            }),
            serde_json::json!({ "kind": "connected", "build": "0.1.9", "bridge": 1, "hook": 9, "user": "ana" })
        );
        // Another version: being replaced while the copy runs, a failure once it is over.
        let mismatch = State::VersionMismatch {
            versions: versions(),
            relaying: true,
        };
        let mut updating = status(mismatch.clone());
        updating.installing = true;
        assert_eq!(
            json(&updating),
            serde_json::json!({ "kind": "updating", "build": "0.1.9", "relaying": true })
        );
        assert_eq!(
            of(mismatch.clone()),
            serde_json::json!({ "kind": "failed", "step": "version" })
        );
        let mut not_copied = status(mismatch);
        not_copied.install_failed = true;
        assert_eq!(
            json(&not_copied),
            serde_json::json!({ "kind": "failed", "step": "copy" })
        );
        assert_eq!(
            of(State::BackingOff {
                attempt: 3,
                until: now,
                after: Failure::NoHello(NoHello::TimedOut)
            }),
            serde_json::json!({ "kind": "reconnecting", "attempt": 3, "step": "hello" })
        );
        // Each step that can fail has its own word.
        let steps = [
            (Failure::Spawn, "start"),
            (Failure::NoHello(NoHello::Ended), "hello"),
            (Failure::NoSocket, "socket"),
            (Failure::Version, "version"),
            (Failure::Update, "copy"),
            (Failure::Ended(End::Silent), "ended"),
        ];
        for (failure, step) in steps {
            assert_eq!(
                of(State::Stopped {
                    reason: Reason::Failed(failure)
                }),
                serde_json::json!({ "kind": "failed", "step": step })
            );
        }
    }

    #[test]
    fn the_page_lists_each_distro_with_its_state_and_what_is_saved_for_it() {
        let (ubuntu, old, gone) = (
            MachineId::wsl("Ubuntu").unwrap(),
            MachineId::wsl("Old Debian").unwrap(),
            MachineId::wsl("Deleted").unwrap(),
        );
        let listing = Ok(vec![
            distro("Ubuntu", 2, Running::Running),
            distro("Old Debian", 1, Running::Stopped),
            distro("Fedora", 2, Running::Stopped),
        ]);
        let saved = Saved {
            enabled: BTreeSet::from([ubuntu.clone(), gone.clone()]),
            rules: BTreeMap::from([(ubuntu.clone(), 2), (gone.clone(), 1), (MachineId::local(), 7)]),
            projects: BTreeMap::from([(ubuntu.clone(), 1)]),
            policies: BTreeMap::from([(ubuntu.clone(), 3)]),
            gh: Some(ubuntu.clone()),
            glab: Some(ubuntu.clone()),
        };
        let statuses = BTreeMap::from([
            (ubuntu.clone(), status(State::Starting { attempt: 1 })),
            // Whatever the host says, a WSL1 distro is refused.
            (old.clone(), status(State::Starting { attempt: 1 })),
        ]);
        let page = view(&listing, &saved, &statuses);
        assert_eq!((page.wsl, page.build), (Wsl::Ready, BUILD));
        let rows: Vec<_> = page
            .distros
            .iter()
            .map(|r| {
                (
                    r.name.as_str(),
                    r.version,
                    r.running,
                    r.enabled,
                    &r.state,
                    r.rules,
                    r.projects,
                )
            })
            .collect();
        assert_eq!(
            rows,
            [
                ("Ubuntu", 2, true, true, &StateView::Starting { attempt: 1 }, 2, 1),
                ("Old Debian", 1, false, false, &StateView::Wsl1, 0, 0),
                ("Fedora", 2, false, false, &StateView::Off, 0, 0),
                // No such distro now: what is saved for its name can still be forgotten. This
                // computer is never a row here.
                ("Deleted", 0, false, true, &StateView::Missing, 1, 0),
            ]
        );
        assert!(page.distros[0].default && !page.distros[2].default);
        // The policies that stand for a machine are counted with what Forget removes, and the
        // distro whose `gh` Connections use says so on its own row and no other.
        let of: Vec<_> = page.distros.iter().map(|r| (r.policies, r.gh, r.glab)).collect();
        assert_eq!(
            of,
            [
                (3, true, true),
                (0, false, false),
                (0, false, false),
                (0, false, false)
            ]
        );
        assert_eq!(
            serde_json::to_value(&page.distros[0]).unwrap()["machine"],
            "wsl:Ubuntu"
        );
        // WSL not installed, or a list that could not be read: said, with no row guessed.
        let none = view(&Err(ListError::NotInstalled), &saved, &statuses);
        assert_eq!((none.wsl, none.distros.len()), (Wsl::NotInstalled, 0));
        let broken = view(&Err(ListError::Malformed), &saved, &statuses);
        assert!(broken.distros.is_empty());
        assert_eq!(
            broken.wsl,
            if cfg!(windows) {
                Wsl::Failed
            } else {
                Wsl::Unsupported
            }
        );
        assert_eq!(serde_json::to_value(Wsl::NotInstalled).unwrap(), "not_installed");
    }
}
