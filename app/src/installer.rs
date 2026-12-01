//! Installing the hooks into an agent's config: the Tauri commands over `vults_agents::install`
//! (preview a diff, then apply exactly what the user saw, after a dated backup), the audit line
//! of each write, and the copy of the hook relay this computer's entries run.
//!
//! Each command names its machine. This computer's runs here; a WSL distro's runs in the distro,
//! by the same code, asked through its bridge (`machines::agents`). The click is checked here
//! for both, and the audit line is written here for both.

use std::path::{Path, PathBuf};
use std::time::SystemTime;

use tauri::{AppHandle, Manager};
use vults_agents::install::{self, Place};
use vults_core::MachineId;
use vults_core::audit::{Act, Actor, Audit};
use vults_protocol::bridge::ops;

pub use vults_agents::install::{Preview, Status};

use crate::machines::agents;
use crate::paths::{agent_dirs, config_home, hook_exe};

/// This computer: its agents' folders and the hook beside the app's data.
fn here() -> Place {
    Place {
        dirs: agent_dirs(),
        config_home: config_home(),
        hook_exe: hook_exe(),
    }
}

/// The distro a command is for; none for this computer, which an absent machine means too.
fn distro(machine: Option<MachineId>) -> Option<MachineId> {
    machine.filter(|machine| !machine.is_local())
}

/// File reads and writes, off the runtime's own threads.
async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|_| "The installer stopped before it finished.".to_string())?
}

/// This computer's status, for the doctor too.
pub fn local_status(agent: &str) -> Result<Status, String> {
    install::status(&here(), agent)
}

#[tauri::command]
pub async fn install_status(
    app: AppHandle,
    agent: String,
    machine: Option<MachineId>,
) -> Result<Status, String> {
    let Some(machine) = distro(machine) else {
        return blocking(move || local_status(&agent)).await;
    };
    let asked = ops::Agent { agent };
    agents::installer(&app, &machine, ops::CONFIG_STATUS, &asked, agents::CALL_TIMEOUT)
        .await
        .map_err(agents::Refused::message)
}

#[tauri::command]
pub async fn install_preview(
    app: AppHandle,
    agent: String,
    install: bool,
    machine: Option<MachineId>,
) -> Result<Preview, String> {
    let Some(machine) = distro(machine) else {
        return blocking(move || install::preview(&here(), &agent, install)).await;
    };
    let asked = ops::Change { agent, install };
    agents::installer(&app, &machine, ops::CONFIG_PREVIEW, &asked, agents::CALL_TIMEOUT)
        .await
        .map_err(agents::Refused::message)
}

/// Returns the backup's path, if there was a file to back up: on this computer, or in the
/// distro. From the Settings window only, whatever the machine.
#[tauri::command]
pub async fn install_apply(
    window: tauri::Webview,
    app: AppHandle,
    agent: String,
    install: bool,
    fingerprint: String,
    machine: Option<MachineId>,
) -> Result<Option<String>, String> {
    crate::settings_page(&window)?;
    let Some(machine) = distro(machine) else {
        return blocking(move || {
            match install::apply(&here(), &agent, install, &fingerprint, SystemTime::now()) {
                Ok(applied) => {
                    tracing::info!(agent, install, "agent config written");
                    let shown = crate::paths::shown(&applied.path);
                    audit_config(&MachineId::local(), &agent, install, &shown);
                    Ok(applied.backup.map(|p| p.display().to_string()))
                }
                Err(e) => {
                    tracing::warn!(agent, install, "agent config not written: {e}");
                    Err(e)
                }
            }
        })
        .await;
    };
    // The bridge reads the files again and refuses when they are not the ones this fingerprint
    // was computed from: the same rule as above, kept where the files are.
    let asked = ops::Apply {
        agent: agent.clone(),
        install,
        fingerprint,
    };
    let applied: Result<ops::Applied, _> =
        agents::installer(&app, &machine, ops::CONFIG_APPLY, &asked, agents::APPLY_TIMEOUT).await;
    match applied {
        Ok(applied) => {
            tracing::info!(%machine, agent, install, "agent config written in the distro");
            audit_config(&machine, &agent, install, &applied.path);
            Ok(applied.backup)
        }
        Err(refused) => {
            // The request was sent and its answer lost: the file may have been written. The
            // audit must not miss a write, so the line says what is known.
            if matches!(
                refused,
                agents::Refused::Machine(agents::Unreachable::TimedOut | agents::Unreachable::Gone)
            ) {
                audit_config(&machine, &agent, install, UNCONFIRMED);
            }
            let why = refused.message();
            tracing::warn!(%machine, agent, install, "agent config not written in the distro: {why}");
            Err(why)
        }
    }
}

/// The audit line's target when a distro was asked to write and never said whether it did.
const UNCONFIRMED: &str = "(asked; the distro's answer was lost, so the write is not confirmed)";

/// The audit log's line for a config the user's click wrote (ADR 0003), on its machine.
fn audit_config(machine: &MachineId, agent: &str, install: bool, target: &str) {
    crate::audit::keep(audit_line(machine, agent, install, target));
}

fn audit_line(machine: &MachineId, agent: &str, install: bool, target: &str) -> Audit {
    let act = if install {
        Act::ConfigInstall
    } else {
        Act::ConfigRemove
    };
    Audit::new(Actor::Human, act, agent, "", "config", target).on(machine)
}

/// Copies the hook next to the app's data, where the agents' configs point. In a bundle it is a
/// resource; in development it sits next to the app in `target/` (built by `npm run predev`).
pub fn ensure_hook_exe(app: &AppHandle) {
    crate::paths::warm_agent_dirs();
    // `npm run tauri dev` builds the hook once, when it starts; its watcher then rebuilds only
    // the app, which would hand the agents a hook older than the code. Off the main thread: a
    // hook that changed takes seconds to build.
    #[cfg(debug_assertions)]
    {
        let app = app.clone();
        std::thread::spawn(move || {
            build_dev_hook();
            install_hook_exe(&app);
        });
    }
    #[cfg(not(debug_assertions))]
    install_hook_exe(app);
}

/// The release hook from this checkout's sources; a no-op when it is up to date.
#[cfg(debug_assertions)]
fn build_dev_hook() {
    let workspace = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
    let cargo = std::path::Path::new(env!("CARGO"));
    let mut build = std::process::Command::new(cargo);
    build
        .args(["build", "--release", "--quiet", "-p", "vults-hook"])
        .current_dir(&workspace);
    // The toolchain that built the app, not whatever `rustc` the PATH finds (a version shim).
    let rustc = cargo.with_file_name("rustc");
    if rustc.is_file() {
        build.env("RUSTC", rustc);
    }
    let built = build.status();
    if !built.is_ok_and(|s| s.success()) {
        tracing::warn!("could not rebuild the hook relay; the agents may get an old one");
    }
}

fn install_hook_exe(app: &AppHandle) {
    let dest = hook_exe();
    // What an earlier update moved aside, once no agent runs it any more.
    #[cfg(windows)]
    let _ = std::fs::remove_file(dest.with_extension("old"));
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|e| e.parent().map(PathBuf::from));
    let mut candidates = Vec::new();
    // Development first: the release hook (fast, small) beats the debug one, and in `tauri dev`
    // the resource directory is target/debug itself.
    if let Some(dir) = &exe_dir {
        candidates.push(dir.join("../release").join(vults_brand::HOOK_EXE));
    }
    if let Ok(p) = app
        .path()
        .resolve(vults_brand::HOOK_EXE, tauri::path::BaseDirectory::Resource)
    {
        candidates.push(p);
    }
    if let Some(dir) = &exe_dir {
        candidates.push(dir.join(vults_brand::HOOK_EXE));
    }
    let Some(src) = candidates.into_iter().find(|p| p.is_file()) else {
        tracing::warn!(
            "{} not found next to the app: hooks cannot work",
            vults_brand::HOOK_EXE
        );
        return;
    };
    let same = match (std::fs::read(&src), std::fs::read(&dest)) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    };
    if same {
        return;
    }
    if let Some(dir) = dest.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    // Copy beside and rename: an agent may be running the old hook right now.
    let temp = dest.with_extension("new");
    if let Err(e) = std::fs::copy(&src, &temp).and_then(|_| replace(&temp, &dest)) {
        let _ = std::fs::remove_file(&temp);
        tracing::warn!("could not install the hook relay: {e}");
    }
}

/// `temp` in place of `dest`. Windows refuses to replace an executable that is running (an
/// agent's status line runs the hook every few seconds) but lets it be renamed: the running copy
/// moves aside and goes once nothing runs it, here or at the next start.
fn replace(temp: &Path, dest: &Path) -> std::io::Result<()> {
    match std::fs::rename(temp, dest) {
        #[cfg(windows)]
        Err(_) if dest.is_file() => {
            let old = dest.with_extension("old");
            let _ = std::fs::remove_file(&old);
            std::fs::rename(dest, &old)?;
            if let Err(e) = std::fs::rename(temp, dest) {
                let _ = std::fs::rename(&old, dest);
                return Err(e);
            }
            let _ = std::fs::remove_file(&old);
            Ok(())
        }
        result => result,
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod machine_tests {
    use super::*;

    #[test]
    fn a_command_with_no_machine_or_with_local_is_for_this_computer() {
        assert_eq!(distro(None), None);
        assert_eq!(distro(Some(MachineId::local())), None);
        let arch = MachineId::wsl("archlinux").unwrap();
        assert_eq!(distro(Some(arch.clone())), Some(arch));
        // What the page sends: the machine's own text, or nothing.
        let sent: Option<MachineId> = serde_json::from_str("\"wsl:archlinux\"").unwrap();
        assert_eq!(sent.unwrap().distro(), Some("archlinux"));
        let sent: Option<MachineId> = serde_json::from_str("null").unwrap();
        assert_eq!(distro(sent), None);
    }

    #[test]
    fn each_write_is_an_audit_line_that_names_its_machine() {
        let here = audit_line(&MachineId::local(), "claude", true, "~/.claude/settings.json");
        assert_eq!(
            (here.actor, here.act, here.agent.as_str(), here.tool.as_str()),
            (Actor::Human, Act::ConfigInstall, "claude", "config")
        );
        assert!(here.machine.is_local());
        let arch = MachineId::wsl("archlinux").unwrap();
        let there = audit_line(&arch, "claude", false, "/home/ana/.claude/settings.json");
        assert_eq!(there.act, Act::ConfigRemove);
        assert_eq!(there.machine, arch);
        assert_eq!(there.target, "/home/ana/.claude/settings.json");
        // A write nobody confirmed is still a line, and says so.
        let lost = audit_line(&arch, "claude", true, UNCONFIRMED);
        assert!(lost.target.contains("not confirmed"));
    }
}

#[cfg(all(test, windows))]
mod tests {
    use std::os::windows::process::CommandExt;

    #[test]
    fn a_running_hook_is_replaced_and_its_old_copy_goes_once_it_exits() {
        let dir = std::env::temp_dir().join(format!("vults-hook-replace-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let dest = dir.join(vults_brand::HOOK_EXE);
        // Any executable stands for the hook; ping waits long enough to be running.
        std::fs::copy(r"C:\Windows\System32\PING.EXE", &dest).unwrap();
        let mut running = std::process::Command::new(&dest)
            .args(["-n", "30", "127.0.0.1"])
            .stdout(std::process::Stdio::null())
            .creation_flags(0x0800_0000)
            .spawn()
            .unwrap();
        let temp = dest.with_extension("new");
        std::fs::write(&temp, b"the new hook").unwrap();
        assert!(
            std::fs::rename(&temp, &dest).is_err(),
            "Windows refuses the plain rename"
        );
        super::replace(&temp, &dest).unwrap();
        assert_eq!(std::fs::read(&dest).unwrap(), b"the new hook");
        assert!(!temp.exists());
        let old = dest.with_extension("old");
        assert!(old.exists(), "still running: it cannot go yet");
        running.kill().unwrap();
        running.wait().unwrap();
        drop(running);
        std::fs::remove_file(&old).unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
