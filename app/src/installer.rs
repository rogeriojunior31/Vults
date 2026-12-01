//! Installing the hooks into an agent's config, for this computer: the Tauri commands over
//! `vults_agents::install` (preview a diff, then apply exactly what the user saw, after a dated
//! backup), the audit line of each write, and the copy of the hook relay the entries run.

use std::path::{Path, PathBuf};
use std::time::SystemTime;

use tauri::{AppHandle, Manager};
use vults_agents::install::{self, Place};

pub use vults_agents::install::{Preview, Status};

use crate::paths::{agent_dirs, config_home, hook_exe};

/// This computer: its agents' folders and the hook beside the app's data.
fn here() -> Place {
    Place {
        dirs: agent_dirs(),
        config_home: config_home(),
        hook_exe: hook_exe(),
    }
}

#[tauri::command]
pub fn install_status(agent: String) -> Result<Status, String> {
    install::status(&here(), &agent)
}

#[tauri::command]
pub fn install_preview(agent: String, install: bool) -> Result<Preview, String> {
    install::preview(&here(), &agent, install)
}

/// Returns the backup's path, if there was a file to back up.
#[tauri::command]
pub fn install_apply(
    window: tauri::Webview,
    agent: String,
    install: bool,
    fingerprint: String,
) -> Result<Option<String>, String> {
    crate::settings_page(&window)?;
    match install::apply(&here(), &agent, install, &fingerprint, SystemTime::now()) {
        Ok(applied) => {
            tracing::info!(agent, install, "agent config written");
            audit_config(&agent, install, &applied.path);
            Ok(applied.backup.map(|p| p.display().to_string()))
        }
        Err(e) => {
            tracing::warn!(agent, install, "agent config not written: {e}");
            Err(e)
        }
    }
}

/// The audit log's line for a config the user's click wrote (ADR 0003).
fn audit_config(agent: &str, install: bool, path: &std::path::Path) {
    use vults_core::audit::{Act, Actor, Audit};
    let act = if install {
        Act::ConfigInstall
    } else {
        Act::ConfigRemove
    };
    let shown = crate::paths::shown(path);
    crate::audit::keep(Audit::new(Actor::Human, act, agent, "", "config", &shown));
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
