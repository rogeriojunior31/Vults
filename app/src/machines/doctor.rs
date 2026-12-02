//! The agents' doctor and the diagnostic report for a distro (docs/dev/wsl.md, C12 and K7): what
//! `app/src/doctor.rs` says of this computer, said of a machine by asking its bridge. Where each
//! CLI is (`which`), what it says its version is (`cli.versions`), how its hooks stand
//! (`config.status`), and for the report the distro's kernel, git and the folders its commands
//! are looked for in (`machine.diag`). Read only.

use std::collections::BTreeMap;
use std::path::Path;
use std::time::Duration;

use tauri::{AppHandle, Manager};
use vults_agents::install::Status;
use vults_core::MachineId;
use vults_protocol::bridge::ops;

use super::State;
use super::agents::{CALL_TIMEOUT, WHICH_TIMEOUT, call, reach};
use crate::doctor::Row;

/// Every CLI answers side by side in the bridge, three seconds at most each; the login shell
/// may be asked first.
const VERSIONS_TIMEOUT: Duration = Duration::from_secs(15);

/// `path` with the distro user's home as `~`, as this computer's paths are shown.
fn tilde(path: &str, home: &str) -> String {
    let home = home.trim_end_matches('/');
    match path.strip_prefix(home) {
        Some(rest) if !home.is_empty() && (rest.is_empty() || rest.starts_with('/')) => format!("~{rest}"),
        _ => path.to_string(),
    }
}

/// The doctor's rows for a distro, from what its bridge answered: every listed agent, found or
/// not, as Settings → Agents shows this computer's.
pub fn rows(
    found: &ops::Found,
    versions: &ops::Versions,
    statuses: &BTreeMap<&'static str, Result<Status, String>>,
    home: &str,
) -> Vec<Row> {
    vults_agents::registry::listed()
        .map(|(entry, caps)| {
            let path = found.paths.get(entry.command);
            let version = path.and_then(|_| versions.versions.get(entry.command).cloned());
            Row {
                id: entry.id,
                name: entry.name,
                command: entry.command,
                caps: crate::doctor::installed_caps(entry.id, caps, version.as_deref()),
                path: path.map(|path| tilde(path, home)),
                update: crate::doctor::update_for(entry.id, entry.command, path.map(Path::new)),
                version,
                hooks: crate::doctor::hooks_of(
                    statuses
                        .get(entry.id)
                        .cloned()
                        .unwrap_or_else(|| Err("not read".into())),
                ),
            }
        })
        .collect()
}

/// The home folder a connected distro's bridge said it runs in.
fn home_of(app: &AppHandle, machine: &MachineId) -> String {
    app.try_state::<super::page::Machines>()
        .and_then(
            |machines| match machines.statuses().get(machine).map(|s| s.state.clone()) {
                Some(State::Connected { home, .. }) => Some(home),
                _ => None,
            },
        )
        .unwrap_or_default()
}

/// Asks the distro for everything a doctor's rows need.
async fn read(
    app: &AppHandle,
    machine: &MachineId,
    fresh: bool,
) -> Result<Vec<Row>, super::agents::Unreachable> {
    let requests = reach(app, machine)?;
    let mut names: Vec<String> = vults_agents::registry::listed()
        .map(|(entry, _)| entry.command.to_string())
        .collect();
    names.sort();
    names.dedup();
    let asked = ops::Which {
        names: names.clone(),
        fresh,
    };
    let found: ops::Found = call(&requests, ops::WHICH, &asked, WHICH_TIMEOUT).await?;
    let present: Vec<String> = names
        .into_iter()
        .filter(|name| found.paths.contains_key(name))
        .collect();
    let versions: ops::Versions = if present.is_empty() {
        ops::Versions::default()
    } else {
        let asked = ops::Names { names: present };
        // A distro whose CLIs would not answer still shows where they are.
        call(&requests, ops::CLI_VERSIONS, &asked, VERSIONS_TIMEOUT)
            .await
            .unwrap_or_default()
    };
    let mut statuses = BTreeMap::new();
    for (entry, _) in vults_agents::registry::listed() {
        let asked = ops::Agent {
            agent: entry.id.to_string(),
        };
        let status: Result<ops::Outcome<Status>, _> =
            call(&requests, ops::CONFIG_STATUS, &asked, CALL_TIMEOUT).await;
        statuses.insert(
            entry.id,
            match status {
                Ok(outcome) => outcome.into_result(),
                Err(why) => Err(why.code().to_string()),
            },
        );
    }
    Ok(rows(&found, &versions, &statuses, &home_of(app, machine)))
}

/// The doctor's rows of a distro: each agent's CLI, the version it says and its hooks, there.
/// `fresh` asks the login shell again. Runs each CLI found with `--version` and nothing else.
#[tauri::command]
pub async fn machine_doctor(
    window: tauri::Webview,
    app: AppHandle,
    machine: MachineId,
    fresh: bool,
) -> Result<Vec<Row>, String> {
    crate::settings_page(&window)?;
    read(&app, &machine, fresh)
        .await
        .map_err(|why| why.code().to_string())
}

/// A machine's state in the report's own plain words (the report is pasted where help is asked
/// for, in English as the rest of it).
fn state_words(state: &State) -> String {
    match state {
        State::NotInstalled => "not installed".into(),
        State::Starting { .. } => "starting".into(),
        State::Connected { versions, .. } => format!(
            "connected, bridge protocol {}, hook protocol {}, build {}",
            versions.bridge, versions.hook, versions.build
        ),
        State::VersionMismatch { versions, relaying } => format!(
            "needs update (bridge protocol {}, hook protocol {}, build {}){}",
            versions.bridge,
            versions.hook,
            versions.build,
            if *relaying {
                ", hooks relayed meanwhile"
            } else {
                ""
            }
        ),
        State::BackingOff { attempt, .. } => format!("reconnecting (attempt {attempt})"),
        State::Stopped { reason } => match reason {
            super::Reason::Off => "off".into(),
            super::Reason::Failed(step) => format!("failed ({step:?})"),
        },
    }
}

/// The report's lines for one machine, from what was read of it.
pub fn section(
    machine: &MachineId,
    state: &State,
    diag: Option<&ops::Diag>,
    rows: Option<&[Row]>,
    home: &str,
) -> Vec<String> {
    let mut lines = vec![format!("Machine {machine}: {}", state_words(state))];
    if let Some(diag) = diag {
        lines.push(format!("  Kernel: {} {}", diag.kernel, diag.arch));
        lines.push(format!("  Git: {}", diag.git.as_deref().unwrap_or("not found")));
        let folders: Vec<String> = diag.path.iter().map(|folder| tilde(folder, home)).collect();
        lines.push(format!(
            "  Commands are looked for in ({}): {}",
            if diag.login {
                "the login shell answered"
            } else {
                "the login shell did not answer"
            },
            folders.join(", ")
        ));
    }
    if let Some(rows) = rows {
        lines.push("  Agents:".into());
        for row in rows {
            lines.push(format!(
                "  - {}: {}, hooks {}",
                row.name,
                row.version.as_deref().unwrap_or("not found"),
                row.hooks
            ));
        }
    }
    lines
}

/// The report's lines for every distro turned on; none with the Lab off. A machine that cannot
/// be asked now is still named, with its state.
pub async fn report(app: &AppHandle) -> Vec<String> {
    if !crate::settings::lab(app, vults_core::labs::Lab::Wsl) {
        return Vec::new();
    }
    let Some(machines) = app.try_state::<super::page::Machines>() else {
        return Vec::new();
    };
    let mut lines = Vec::new();
    for (machine, status) in machines.statuses() {
        let (mut diag, mut rows) = (None, None);
        if let Ok(requests) = reach(app, &machine) {
            diag = call::<ops::Diag>(&requests, ops::MACHINE_DIAG, &ops::Nothing {}, VERSIONS_TIMEOUT)
                .await
                .ok();
            rows = read(app, &machine, false).await.ok();
        }
        lines.extend(section(
            &machine,
            &status.state,
            diag.as_ref(),
            rows.as_deref(),
            &home_of(app, &machine),
        ));
    }
    lines
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use crate::machines::Versions;

    fn found(pairs: &[(&str, &str)]) -> ops::Found {
        ops::Found {
            paths: pairs
                .iter()
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .collect(),
            login: true,
        }
    }

    fn installed() -> Status {
        Status {
            agent: "claude".into(),
            config_path: "/home/ana/.claude/settings.json".into(),
            hook_path: "/home/ana/.vults/bin/vults-hook".into(),
            hook_ready: true,
            installed: true,
            outdated: false,
            other_hook_path: None,
            error: None,
            install_blocked: None,
            codex: None,
            status_line: None,
        }
    }

    #[test]
    fn a_distros_rows_say_where_each_cli_is_its_version_and_its_hooks() {
        let found = found(&[
            (
                "claude",
                "/home/ana/.local/share/mise/installs/claude/2.1.332/bin/claude",
            ),
            ("codex", "/usr/bin/codex"),
        ]);
        let versions = ops::Versions {
            versions: [("claude".to_string(), "2.1.332 (Claude Code)".to_string())].into(),
        };
        let statuses = BTreeMap::from([
            ("claude", Ok(installed())),
            ("codex", Err("machine:timed_out".to_string())),
        ]);
        let rows = rows(&found, &versions, &statuses, "/home/ana");
        assert_eq!(
            rows.len(),
            vults_agents::registry::listed().count(),
            "every listed agent, found or not"
        );
        let claude = rows.iter().find(|r| r.id == "claude").unwrap();
        assert_eq!(
            claude.path.as_deref(),
            Some("~/.local/share/mise/installs/claude/2.1.332/bin/claude")
        );
        assert_eq!(claude.version.as_deref(), Some("2.1.332 (Claude Code)"));
        assert_eq!(claude.hooks, "ok");
        assert_eq!(claude.update.as_deref(), Some("mise upgrade claude"));
        let codex = rows.iter().find(|r| r.id == "codex").unwrap();
        assert_eq!(codex.path.as_deref(), Some("/usr/bin/codex"));
        assert_eq!(codex.version, None, "it did not answer");
        assert_eq!(
            codex.hooks, "error",
            "a status that could not be read is not a guess"
        );
        let qwen = rows.iter().find(|r| r.id == "qwen").unwrap();
        assert_eq!((qwen.path.as_deref(), qwen.version.as_deref()), (None, None));
    }

    #[test]
    fn the_home_folder_is_shown_as_a_tilde_and_nothing_else_is() {
        assert_eq!(tilde("/home/ana/.bun/bin", "/home/ana"), "~/.bun/bin");
        assert_eq!(tilde("/home/ana", "/home/ana/"), "~");
        assert_eq!(tilde("/home/anabel/bin", "/home/ana"), "/home/anabel/bin");
        assert_eq!(tilde("/usr/bin", ""), "/usr/bin");
    }

    #[test]
    fn the_reports_section_names_the_machine_its_versions_and_no_variable() {
        let machine = MachineId::wsl("Ubuntu").unwrap();
        let state = State::Connected {
            since: std::time::Instant::now(),
            versions: Versions {
                bridge: 7,
                hook: 9,
                build: "0.1.9".into(),
            },
            user: "ana".into(),
            home: "/home/ana".into(),
            sockets: vec![],
        };
        let diag = ops::Diag {
            login: true,
            path: vec!["/home/ana/.local/bin".into(), "/usr/bin".into()],
            git: Some("git version 2.52.0".into()),
            kernel: "6.18.0-microsoft-standard-WSL2".into(),
            arch: "x86_64".into(),
        };
        let lines = section(&machine, &state, Some(&diag), Some(&[]), "/home/ana");
        assert_eq!(
            lines,
            [
                "Machine wsl:Ubuntu: connected, bridge protocol 7, hook protocol 9, build 0.1.9",
                "  Kernel: 6.18.0-microsoft-standard-WSL2 x86_64",
                "  Git: git version 2.52.0",
                "  Commands are looked for in (the login shell answered): ~/.local/bin, /usr/bin",
                "  Agents:",
            ]
        );
        assert!(
            !lines.iter().any(|line| line.contains("ana")),
            "the user's name is not in the report"
        );
        // A machine that cannot be asked is still named.
        let off = section(
            &machine,
            &State::Stopped {
                reason: crate::machines::Reason::Off,
            },
            None,
            None,
            "",
        );
        assert_eq!(off, ["Machine wsl:Ubuntu: off"]);
    }
}
