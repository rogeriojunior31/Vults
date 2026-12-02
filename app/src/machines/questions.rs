//! The question-only MCP entry in the configs of a distro's agents (docs/dev/wsl.md, C14):
//! Settings → Dictation → Agents, for each distro turned on. The bridge makes the edit where the
//! files are, by the code the app runs for its own (`vults_agents::questions`), naming its own
//! file as the server; the app sends a write only with the fingerprint of the diff the user saw.

use tauri::{AppHandle, Manager};
use vults_core::MachineId;
use vults_protocol::bridge::ops;

use super::agents::{APPLY_TIMEOUT, CALL_TIMEOUT, installer, reach};

/// One agent's entry in a distro, as Settings lists it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Row {
    pub agent: String,
    pub path: String,
    pub installed: bool,
    pub error: Option<String>,
}

/// The machine a page names by its distro.
fn distro(name: &str) -> Result<MachineId, String> {
    MachineId::wsl(name).ok_or_else(|| "machine:not_connected".to_string())
}

/// Each connected distro's rows, by its name. A distro that cannot be asked now is left out:
/// the page has nothing it could do there.
pub async fn statuses(app: &AppHandle) -> Vec<(String, Vec<Row>)> {
    if !crate::settings::lab(app, vults_core::labs::Lab::Wsl) {
        return Vec::new();
    }
    let Some(machines) = app.try_state::<super::page::Machines>() else {
        return Vec::new();
    };
    let mut all = Vec::new();
    for (machine, _) in machines.statuses() {
        let Some(name) = machine.distro().map(str::to_string) else {
            continue;
        };
        if reach(app, &machine).is_err() {
            continue;
        }
        let mut rows = Vec::new();
        for agent in vults_agents::questions::AGENTS {
            let asked = ops::Agent {
                agent: agent.to_string(),
            };
            let read: Result<ops::QuestionsEntry, _> =
                installer(app, &machine, ops::QUESTIONS_STATUS, &asked, CALL_TIMEOUT).await;
            rows.push(match read {
                Ok(entry) => Row {
                    agent: agent.to_string(),
                    path: entry.path,
                    installed: entry.installed,
                    error: None,
                },
                Err(why) => Row {
                    agent: agent.to_string(),
                    path: String::new(),
                    installed: false,
                    error: Some(why.message()),
                },
            });
        }
        all.push((name, rows));
    }
    all
}

/// What the change would be in the distro, as its bridge read it now.
pub async fn preview(app: &AppHandle, name: &str, agent: &str, install: bool) -> Result<ops::Diff, String> {
    let asked = ops::Change {
        agent: agent.to_string(),
        install,
    };
    installer(app, &distro(name)?, ops::QUESTIONS_PREVIEW, &asked, CALL_TIMEOUT)
        .await
        .map_err(|why| why.message())
}

/// The write, for the diff with that fingerprint: the bridge refuses when the file changed.
/// Gives the dated backup in the distro, if there was a file to back up.
pub async fn apply(
    app: &AppHandle,
    name: &str,
    agent: &str,
    install: bool,
    fingerprint: &str,
) -> Result<Option<String>, String> {
    let asked = ops::Apply {
        agent: agent.to_string(),
        install,
        fingerprint: fingerprint.to_string(),
    };
    let applied: ops::Applied = installer(app, &distro(name)?, ops::QUESTIONS_APPLY, &asked, APPLY_TIMEOUT)
        .await
        .map_err(|why| why.message())?;
    Ok(applied.backup)
}
