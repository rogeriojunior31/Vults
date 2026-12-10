//! Quick actions that open a session's folder or a changed file: in VS Code when `code` is on the
//! PATH, else the folder in the file manager (ADR 0006: where a terminal's window cannot be raised,
//! this is what works). The paths come from hook payloads, so no shell ever sees them: only an
//! existing folder or file, by its absolute path, goes on as one argument.

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use tauri::AppHandle;

/// `code`, when it is installed: the first one on the PATH that can run.
pub fn editor() -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path)
        .flat_map(editor_candidates)
        .find(|p| runnable(p))
}

#[cfg(windows)]
fn editor_candidates(dir: PathBuf) -> Vec<PathBuf> {
    // VS Code's bin/code is a shell script; launch the native executable instead.
    vec![dir.join("code.exe"), dir.join("../Code.exe")]
}

#[cfg(not(windows))]
fn editor_candidates(dir: PathBuf) -> Vec<PathBuf> {
    vec![dir.join("code")]
}

#[cfg(unix)]
fn runnable(p: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(p).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
}

#[cfg(not(unix))]
fn runnable(p: &Path) -> bool {
    p.is_file()
}

/// The session's folder, in the editor or the file manager.
pub fn folder(app: &AppHandle, path: &str) -> bool {
    folder_if(app, path, &|| true)
}

#[cfg(any(target_os = "linux", test))]
pub(crate) fn folder_available(path: &str) -> bool {
    existing(path, Path::is_dir).is_some()
}

pub(crate) fn folder_if(app: &AppHandle, path: &str, allowed: &dyn Fn() -> bool) -> bool {
    if !allowed() {
        return false;
    }
    let Some(dir) = existing(path, Path::is_dir) else {
        tracing::info!("quick action: no such folder");
        return false;
    };
    let program = editor();
    if !allowed() {
        return false;
    }
    if spawn(program, [dir.as_os_str()]) {
        return true;
    }
    use tauri_plugin_opener::OpenerExt;
    if !allowed() {
        return false;
    }
    app.opener()
        .open_path(dir.to_string_lossy(), None::<&str>)
        .is_ok()
}

/// A Claude Desktop conversation, by the link core built from its id; a locked screen opens nothing.
pub fn desktop(app: &AppHandle, link: &str) {
    use tauri_plugin_opener::OpenerExt;
    if !crate::lock::locked(app)
        && let Err(e) = app.opener().open_url(link, None::<&str>)
    {
        tracing::info!(error = %e, "Claude Desktop did not open its conversation");
    }
}

/// A changed file, at its line, in the editor; without one, shown in its folder. Never opened
/// with whatever handles its type: that could run it.
pub fn file(app: &AppHandle, path: &str, line: Option<u32>) {
    let Some(file) = existing(path, Path::is_file) else {
        tracing::info!("quick action: no such file");
        return;
    };
    let at = match line {
        Some(n) => format!("{}:{n}", file.display()),
        None => file.display().to_string(),
    };
    if spawn(editor(), [std::ffi::OsStr::new("-g"), std::ffi::OsStr::new(&at)]) {
        return;
    }
    use tauri_plugin_opener::OpenerExt;
    let _ = app.opener().reveal_item_in_dir(&file);
}

/// Only an absolute path to something that is there, of the kind asked for.
fn existing(path: &str, kind: impl Fn(&Path) -> bool) -> Option<PathBuf> {
    let p = Path::new(path);
    (p.is_absolute() && kind(p)).then(|| p.to_path_buf())
}

fn spawn<'a>(program: Option<PathBuf>, args: impl IntoIterator<Item = &'a std::ffi::OsStr>) -> bool {
    let Some(program) = program else { return false };
    Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        // Reaped off the loop: the launcher hands over to a running editor and exits.
        .map(|mut child| std::thread::spawn(move || child.wait()))
        .is_ok()
}

/// How an editor takes a file at a line.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Line {
    /// `-g path:line` (VS Code and its forks).
    Goto,
    /// `path:line` (Zed, Sublime Text).
    Suffix,
    /// `--line N path` (JetBrains launchers).
    Flag,
}

/// An editor *Open in* offers when its command is on the PATH (W3, X2).
struct Editor {
    id: &'static str,
    name: &'static str,
    /// Its command on Linux and macOS.
    unix: &'static [&'static str],
    /// Executables beside (or up from) a PATH folder on Windows: never a `.cmd`, which only a shell
    /// runs.
    windows: &'static [&'static str],
    line: Line,
}

const EDITORS: &[Editor] = &[
    Editor {
        id: "vscode",
        name: "VS Code",
        unix: &["code"],
        windows: &["code.exe", "../Code.exe"],
        line: Line::Goto,
    },
    Editor {
        id: "vscode-insiders",
        name: "VS Code Insiders",
        unix: &["code-insiders"],
        windows: &["code-insiders.exe", "../Code - Insiders.exe"],
        line: Line::Goto,
    },
    Editor {
        id: "vscodium",
        name: "VSCodium",
        unix: &["codium"],
        windows: &["codium.exe", "../VSCodium.exe"],
        line: Line::Goto,
    },
    Editor {
        id: "cursor",
        name: "Cursor",
        unix: &["cursor"],
        windows: &["cursor.exe", "../../../Cursor.exe"],
        line: Line::Goto,
    },
    Editor {
        id: "windsurf",
        name: "Windsurf",
        unix: &["windsurf"],
        windows: &["windsurf.exe", "../../../Windsurf.exe"],
        line: Line::Goto,
    },
    Editor {
        id: "zed",
        name: "Zed",
        unix: &["zed", "zeditor"],
        windows: &["zed.exe"],
        line: Line::Suffix,
    },
    Editor {
        id: "sublime",
        name: "Sublime Text",
        unix: &["subl"],
        windows: &["subl.exe"],
        line: Line::Suffix,
    },
    Editor {
        id: "idea",
        name: "IntelliJ IDEA",
        unix: &["idea"],
        windows: &["idea64.exe"],
        line: Line::Flag,
    },
    Editor {
        id: "pycharm",
        name: "PyCharm",
        unix: &["pycharm"],
        windows: &["pycharm64.exe"],
        line: Line::Flag,
    },
    Editor {
        id: "webstorm",
        name: "WebStorm",
        unix: &["webstorm"],
        windows: &["webstorm64.exe"],
        line: Line::Flag,
    },
    Editor {
        id: "goland",
        name: "GoLand",
        unix: &["goland"],
        windows: &["goland64.exe"],
        line: Line::Flag,
    },
    Editor {
        id: "rustrover",
        name: "RustRover",
        unix: &["rustrover"],
        windows: &["rustrover64.exe"],
        line: Line::Flag,
    },
    Editor {
        id: "clion",
        name: "CLion",
        unix: &["clion"],
        windows: &["clion64.exe"],
        line: Line::Flag,
    },
    Editor {
        id: "phpstorm",
        name: "PhpStorm",
        unix: &["phpstorm"],
        windows: &["phpstorm64.exe"],
        line: Line::Flag,
    },
];

/// The first runnable program for `e` in the PATH's folders.
fn program(e: &Editor, path: &std::ffi::OsStr) -> Option<PathBuf> {
    let names = if cfg!(windows) { e.windows } else { e.unix };
    std::env::split_paths(path)
        .flat_map(|dir| names.iter().map(move |n| dir.join(n)).collect::<Vec<_>>())
        .find(|p| runnable(p))
}

/// The arguments that open `target` (at `line`, for a file) in `e`: the path is always one argument.
fn arguments(e: &Editor, target: &Path, line: Option<u32>) -> Vec<std::ffi::OsString> {
    let path = target.as_os_str().to_os_string();
    let Some(n) = line else { return vec![path] };
    let mut at = path.clone();
    at.push(format!(":{n}"));
    match e.line {
        Line::Goto => vec!["-g".into(), at],
        Line::Suffix => vec![at],
        Line::Flag => vec!["--line".into(), n.to_string().into(), path],
    }
}

/// One editor found on this computer.
#[derive(Debug, Clone, serde::Serialize, PartialEq)]
pub struct Found {
    pub id: &'static str,
    pub name: &'static str,
}

/// The editors whose command is on the PATH, in the table's order. The file manager is always
/// there besides them (`files`), named by the UI.
#[tauri::command]
pub fn editors_found() -> Vec<Found> {
    let Some(path) = std::env::var_os("PATH") else {
        return Vec::new();
    };
    EDITORS
        .iter()
        .filter(|e| program(e, &path).is_some())
        .map(|e| Found {
            id: e.id,
            name: e.name,
        })
        .collect()
}

/// *Open in* (W3): a folder, or a file at its line, in the editor `id`, or in the file manager
/// (`files`). Only an existing absolute path goes on, as one argument; no shell sees it.
///
/// A path inside a WSL distro (a distro session's, by its `machine`, or one Windows names
/// `\\wsl.localhost\…`) is checked by the distro and opened the way [`distro_arguments`] says.
#[tauri::command]
pub async fn open_in(
    app: AppHandle,
    id: String,
    path: String,
    line: Option<u32>,
    machine: Option<vults_core::MachineId>,
) -> Result<(), String> {
    use crate::machines::workspace;
    if workspace::in_a_distro(&app, machine.as_ref(), &path) {
        let place = workspace::place(&app, machine.as_ref(), &path).await?;
        if let workspace::Place::Distro(distro) = &place {
            return open_in_distro(&app, &id, distro, line).await;
        }
    }
    open_here(&app, &id, &path, line)
}

/// How an editor opens what is inside a WSL distro.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum InWsl {
    /// As a WSL window of its own: `--remote wsl+<distro>` and the path as the distro names it
    /// (VS Code and the forks that ship a WSL remote).
    Remote,
    /// By the path Windows names it (`\\wsl.localhost\<distro>\…`), as any folder.
    Network,
}

/// Which way editor `id` takes. The remote form is the editor's own for WSL and needs its WSL
/// extension, which the editor offers to install; every other editor opens the network path.
fn in_wsl(id: &str) -> InWsl {
    match id {
        "vscode" | "vscode-insiders" | "cursor" | "windsurf" => InWsl::Remote,
        _ => InWsl::Network,
    }
}

/// The arguments that open a distro's `path` (at `line`, for a file) in `e`: `path` is the
/// distro's own for [`InWsl::Remote`], the Windows network path otherwise. The distro's name and
/// the path are each one argument; no shell sees them.
fn distro_arguments(e: &Editor, distro: &str, path: &str, line: Option<u32>) -> Vec<std::ffi::OsString> {
    let mut args: Vec<std::ffi::OsString> = Vec::new();
    if in_wsl(e.id) == InWsl::Remote {
        args.push("--remote".into());
        args.push(format!("wsl+{distro}").into());
    }
    args.extend(arguments(e, Path::new(path), line));
    args
}

/// *Open in* for a folder or a file of a distro: the distro says what it is, then the editor
/// opens it its own way for WSL, or the file manager shows its network path.
async fn open_in_distro(
    app: &AppHandle,
    id: &str,
    distro: &crate::machines::workspace::Distro,
    line: Option<u32>,
) -> Result<(), String> {
    use crate::machines::workspace;
    let place = workspace::Place::Distro(distro.clone());
    let kind = workspace::stat(app, &place).await?.kind;
    if kind == "none" {
        return Err("That file or folder is not there any more.".into());
    }
    let name = distro.machine.distro().unwrap_or_default().to_string();
    let network = || async {
        workspace::to_windows(app, &distro.machine, vec![distro.path.clone()])
            .await?
            .pop()
            .flatten()
            .ok_or_else(|| "This file is in a WSL distro and has no path Windows can open.".to_string())
    };
    use tauri_plugin_opener::OpenerExt;
    if id == "files" {
        let path = network().await?;
        let shown = if kind == "dir" {
            app.opener().open_path(path, None::<&str>)
        } else {
            app.opener().reveal_item_in_dir(Path::new(&path))
        };
        return shown.map_err(|e| e.to_string());
    }
    let e = EDITORS.iter().find(|e| e.id == id).ok_or("Unknown editor.")?;
    let found = std::env::var_os("PATH")
        .and_then(|p| program(e, &p))
        .ok_or("That editor is not installed any more.")?;
    let line = line.filter(|_| kind == "file");
    let path = match in_wsl(e.id) {
        InWsl::Remote => distro.path.clone(),
        InWsl::Network => network().await?,
    };
    let args = distro_arguments(e, &name, &path, line);
    if spawn(Some(found), args.iter().map(|a| a.as_os_str())) {
        Ok(())
    } else {
        Err("The editor did not start.".into())
    }
}

/// A quick action on a distro session's card: its folder, or a changed file at its line, in VS
/// Code as a WSL window when `code` is installed, else in the file manager by its network path.
pub async fn distro_quick(
    app: &AppHandle,
    machine: &vults_core::MachineId,
    path: &str,
    line: Option<u32>,
    folder: bool,
) -> Result<(), String> {
    use crate::machines::workspace;
    let place = workspace::place(app, Some(machine), path).await?;
    let workspace::Place::Distro(distro) = &place else {
        return Err("Not a distro's path.".into());
    };
    let kind = workspace::stat(app, &place).await?.kind;
    if kind != if folder { "dir" } else { "file" } {
        return Err("That file or folder is not there any more.".into());
    }
    if crate::lock::locked(app) {
        return Err("The screen is locked".into());
    }
    let id = if editor().is_some() { "vscode" } else { "files" };
    open_in_distro(app, id, distro, line).await
}

fn open_here(app: &AppHandle, id: &str, path: &str, line: Option<u32>) -> Result<(), String> {
    let target = existing(path, |p| p.exists()).ok_or("That file or folder is not there any more.")?;
    use tauri_plugin_opener::OpenerExt;
    if id == "files" {
        let shown = if target.is_dir() {
            app.opener().open_path(target.to_string_lossy(), None::<&str>)
        } else {
            // Shown in its folder, never opened by whatever handles its type: that could run it.
            app.opener().reveal_item_in_dir(&target)
        };
        return shown.map_err(|e| e.to_string());
    }
    let e = EDITORS.iter().find(|e| e.id == id).ok_or("Unknown editor.")?;
    let found = std::env::var_os("PATH")
        .and_then(|p| program(e, &p))
        .ok_or("That editor is not installed any more.")?;
    let line = line.filter(|_| target.is_file());
    let args = arguments(e, &target, line);
    if spawn(Some(found), args.iter().map(|a| a.as_os_str())) {
        Ok(())
    } else {
        Err("The editor did not start.".into())
    }
}

/// Whether the quick actions open things in VS Code, for their labels.
#[tauri::command]
pub fn editor_found() -> bool {
    editor().is_some()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_an_existing_absolute_path_of_the_right_kind_goes_on() {
        let dir = std::env::temp_dir();
        let dir = dir.to_str().unwrap();
        assert!(existing(dir, Path::is_dir).is_some());
        assert!(folder_available(dir));
        assert!(!folder_available("relative/dir"));
        assert!(!folder_available("/surely/not/here/at/all"));
        assert!(existing(dir, Path::is_file).is_none(), "a folder is not a file");
        assert!(existing("relative/dir", |_| true).is_none());
        assert!(existing("--new-window", |_| true).is_none());
        assert!(existing("/surely/not/here/at/all", Path::is_dir).is_none());
    }

    #[test]
    fn each_editor_takes_the_path_as_one_argument_and_the_line_its_own_way() {
        let file = Path::new("/src/a b; rm -rf ~/x.rs");
        let by = |id: &str| EDITORS.iter().find(|e| e.id == id).unwrap();
        assert_eq!(
            arguments(by("zed"), file, None),
            vec![file.as_os_str().to_os_string()]
        );
        assert_eq!(
            arguments(by("vscode"), file, Some(12)),
            vec![
                "-g".into(),
                std::ffi::OsString::from("/src/a b; rm -rf ~/x.rs:12")
            ]
        );
        assert_eq!(
            arguments(by("zed"), file, Some(3)),
            vec![std::ffi::OsString::from("/src/a b; rm -rf ~/x.rs:3")]
        );
        assert_eq!(
            arguments(by("idea"), file, Some(7)),
            vec!["--line".into(), "7".into(), file.as_os_str().to_os_string()]
        );
        // Inside a WSL distro: the VS Code family opens a WSL window on the distro's own path,
        // every other editor the path Windows names; the distro and the path are one argument each.
        let linux = "/home/ana/my proj/src/a b.rs";
        assert_eq!(
            distro_arguments(by("vscode"), "Ubuntu 24.04", linux, Some(12)),
            vec![
                std::ffi::OsString::from("--remote"),
                "wsl+Ubuntu 24.04".into(),
                "-g".into(),
                "/home/ana/my proj/src/a b.rs:12".into()
            ]
        );
        assert_eq!(
            distro_arguments(by("cursor"), "Ubuntu", "/home/ana/proj", None),
            vec![
                std::ffi::OsString::from("--remote"),
                "wsl+Ubuntu".into(),
                "/home/ana/proj".into()
            ]
        );
        let network = r"\\wsl.localhost\Ubuntu\home\ana\proj\a.rs";
        assert_eq!(
            distro_arguments(by("zed"), "Ubuntu", network, Some(3)),
            vec![std::ffi::OsString::from(format!("{network}:3"))]
        );
        assert_eq!(
            distro_arguments(by("idea"), "Ubuntu", network, None),
            vec![std::ffi::OsString::from(network)]
        );
        let remote: Vec<_> = EDITORS
            .iter()
            .filter(|e| in_wsl(e.id) == InWsl::Remote)
            .map(|e| e.id)
            .collect();
        assert_eq!(remote, ["vscode", "vscode-insiders", "cursor", "windsurf"]);
        // No editor's Windows program is a script that needs a shell.
        assert!(
            EDITORS
                .iter()
                .flat_map(|e| e.windows)
                .all(|n| n.ends_with(".exe"))
        );
        let ids: std::collections::BTreeSet<_> = EDITORS.iter().map(|e| e.id).collect();
        assert_eq!(ids.len(), EDITORS.len(), "ids are unique");
        assert!(!ids.contains("files"), "`files` is the file manager");
    }

    #[cfg(windows)]
    #[test]
    fn windows_editor_candidates_never_execute_the_unix_shim() {
        let dir = PathBuf::from(r"C:\Program Files\Microsoft VS Code\bin");
        let candidates = editor_candidates(dir.clone());
        assert!(candidates.contains(&dir.join("../Code.exe")));
        assert!(
            candidates
                .iter()
                .all(|p| p.extension().is_some_and(|e| e == "exe"))
        );
    }
}
