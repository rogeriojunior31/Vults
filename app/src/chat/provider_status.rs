//! Where each agent stands, on this computer and in each WSL distro turned on: found, version,
//! signed in. One snapshot per agent and machine, checked every few minutes and on demand, saved
//! so the app opens on what it last knew. A check that times out or fails over a good state keeps
//! that state on screen, with the failure beside it, and asks again soon: one slow start never
//! makes an installed agent look gone. Nothing here reads an agent's files or goes on the network:
//! each CLI is only asked about itself.

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;

use futures_util::future::join_all;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use vults_chat::launch::probe::{self, Probed, State};
use vults_core::MachineId;

/// How often everything is asked again.
const EVERY: Duration = Duration::from_secs(5 * 60);
/// How soon a failure kept over a good state is asked again.
const RETRY: Duration = Duration::from_secs(30);
/// How old a snapshot may be for the engine menu to use it as is.
const FRESH_MS: u64 = 60_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    /// The registry id (`claude`, `antigravity`…).
    pub id: String,
    /// The distro, for one in WSL; none for this computer.
    pub distro: Option<String>,
    pub state: State,
    pub version: Option<String>,
    pub signed_in: Option<bool>,
    pub detail: Option<String>,
    pub checked_ms: u64,
    /// When the last check failed over the good state still shown.
    pub failed_ms: Option<u64>,
    /// Its program's file and fingerprint here, so the next start need not ask its version.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub print: Option<String>,
}

impl Snapshot {
    fn key(&self) -> String {
        format!("{}|{}", self.distro.as_deref().unwrap_or(""), self.id)
    }
}

/// What to show after a check: the new state, or the earlier good one when the check only
/// timed out or failed, with the failure noted.
fn merge(old: Option<&Snapshot>, new: Snapshot) -> Snapshot {
    let shaky = matches!(new.state, State::TimedOut | State::Failed);
    match old {
        Some(old) if shaky && matches!(old.state, State::Ready | State::SignedOut) => Snapshot {
            checked_ms: new.checked_ms,
            failed_ms: Some(new.checked_ms),
            detail: new.detail.or_else(|| {
                Some(
                    if new.state == State::TimedOut {
                        "timed out"
                    } else {
                        "failed"
                    }
                    .into(),
                )
            }),
            ..old.clone()
        },
        _ => new,
    }
}

static SNAPSHOTS: Mutex<BTreeMap<String, Snapshot>> = Mutex::new(BTreeMap::new());
static WAKE: tokio::sync::Notify = tokio::sync::Notify::const_new();
/// A distro turned on whose bridge did not answer the last check (not up yet, after a start).
static UNREACHED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

fn file() -> std::path::PathBuf {
    crate::paths::data_dir().join("providers.json")
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

/// Every snapshot, this computer's first.
pub(crate) fn all() -> Vec<Snapshot> {
    SNAPSHOTS
        .lock()
        .map(|s| s.values().cloned().collect())
        .unwrap_or_default()
}

/// What the app last knew, read once at start; its versions are kept for programs unchanged.
fn load() {
    let Ok(text) = std::fs::read_to_string(file()) else {
        return;
    };
    let Ok(saved) = serde_json::from_str::<Vec<Snapshot>>(&text) else {
        return;
    };
    let Ok(mut map) = SNAPSHOTS.lock() else { return };
    for snapshot in saved {
        if let (None, Some(path), Some(print)) = (&snapshot.distro, &snapshot.path, &snapshot.print) {
            probe::remember(Path::new(path), print, snapshot.version.clone());
        }
        map.insert(snapshot.key(), snapshot);
    }
}

fn save(list: &[Snapshot]) {
    let Ok(text) = serde_json::to_string_pretty(list) else {
        return;
    };
    let path = file();
    let temp = path.with_extension("json.new");
    // Written aside, then moved: a crash mid-write never leaves half a file.
    if std::fs::write(&temp, text).is_ok() && std::fs::rename(&temp, &path).is_err() {
        let _ = std::fs::remove_file(&temp);
    }
}

/// Keeps one machine's fresh snapshots (dropping that machine's others) and tells every window.
fn record(app: &AppHandle, distro: Option<&str>, fresh: Vec<Snapshot>) -> Vec<Snapshot> {
    let list = {
        let Ok(mut map) = SNAPSHOTS.lock() else {
            return Vec::new();
        };
        map.retain(|_, s| s.distro.as_deref() != distro || fresh.iter().any(|f| f.key() == s.key()));
        for new in fresh {
            let merged = merge(map.get(&new.key()), new);
            map.insert(merged.key(), merged);
        }
        map.values().cloned().collect::<Vec<_>>()
    };
    save(&list);
    let _ = app.emit("provider-snapshots", &list);
    list
}

fn snapshot(id: &str, distro: Option<&str>, probed: Probed) -> Snapshot {
    Snapshot {
        id: id.to_string(),
        distro: distro.map(str::to_owned),
        state: probed.state,
        version: probed.version,
        signed_in: probed.signed_in,
        detail: probed.detail,
        checked_ms: now_ms(),
        failed_ms: None,
        path: None,
        print: None,
    }
}

/// Asks every agent on this computer.
async fn check_here(app: &AppHandle) -> Vec<Snapshot> {
    let dir = crate::paths::chat_dir();
    let checks = vults_agents::registry::ALL.iter().map(|entry| {
        let dir = dir.clone();
        async move {
            let probed = probe::probe(&vults_chat::launch::Local, entry.id, &dir, None).await;
            let mut snap = snapshot(entry.id, None, probed);
            if snap.state != State::Missing
                && let Some(path) =
                    vults_agents::probe::probe(entry.id).and_then(|p| probe::locate(p.program))
            {
                snap.print = probe::fingerprint(&path);
                snap.path = Some(path.to_string_lossy().into_owned());
            }
            snap
        }
    });
    let fresh = join_all(checks).await;
    record(app, None, fresh)
}

/// Asks every agent in one distro, through its bridge; its `PATH` is asked once for all.
/// False when its bridge did not answer.
async fn check_distro(app: &AppHandle, machine: &MachineId) -> bool {
    let Some(distro) = machine.distro().map(str::to_owned) else {
        return true;
    };
    let found = match crate::machines::chat::engines(app, machine).await {
        Ok(found) => found,
        Err(e) => {
            // A bridge that cannot be reached says nothing new: what was known stays.
            tracing::info!(%machine, error = %e, "provider status: the distro did not answer");
            return false;
        }
    };
    let launcher = crate::machines::chat::DistroLauncher::new(app, machine.clone());
    let checks = vults_agents::registry::ALL.iter().map(|entry| {
        let present = found.iter().any(|name| name == entry.command);
        let launcher = launcher.clone();
        async move {
            let probed = probe::probe(&launcher, entry.id, Path::new("/tmp"), Some(present)).await;
            snapshot(entry.id, machine.distro(), probed)
        }
    });
    let fresh = join_all(checks).await;
    record(app, Some(&distro), fresh);
    true
}

fn distros(app: &AppHandle) -> Vec<MachineId> {
    if !crate::settings::lab(app, vults_core::labs::Lab::Wsl) {
        return Vec::new();
    }
    app.try_state::<crate::machines::page::Machines>()
        .map(|m| {
            m.statuses()
                .into_keys()
                .filter(|id| id.distro().is_some())
                .collect()
        })
        .unwrap_or_default()
}

async fn check_all(app: &AppHandle) -> Vec<Snapshot> {
    let here = check_here(app);
    let machines = distros(app);
    let there = join_all(machines.iter().map(|m| check_distro(app, m)));
    let (_, reached) = tokio::join!(here, there);
    UNREACHED.store(reached.contains(&false), std::sync::atomic::Ordering::Relaxed);
    all()
}

/// This computer's snapshots, asked again when older than a minute (the engine menu's read).
pub(crate) async fn here(app: &AppHandle) -> Vec<Snapshot> {
    let now = now_ms();
    let mine: Vec<Snapshot> = all().into_iter().filter(|s| s.distro.is_none()).collect();
    if !mine.is_empty() && mine.iter().all(|s| now.saturating_sub(s.checked_ms) < FRESH_MS) {
        return mine;
    }
    check_here(app)
        .await
        .into_iter()
        .filter(|s| s.distro.is_none())
        .collect()
}

/// Starts the checks: the saved snapshots now, a check soon after start, then every few minutes,
/// sooner after a failure kept over a good state. Paused while the screen is locked.
pub(crate) fn start(app: &AppHandle) {
    load();
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(5)).await;
        loop {
            if !crate::lock::locked(&app) {
                check_all(&app).await;
            }
            // A failure kept over a good state, or a distro whose bridge is still coming up.
            let failing = all().iter().any(|s| s.failed_ms.is_some())
                || UNREACHED.load(std::sync::atomic::Ordering::Relaxed);
            let wait = if failing { RETRY } else { EVERY };
            let _ = tokio::time::timeout(wait, WAKE.notified()).await;
        }
    });
}

/// What is known now, without asking.
#[tauri::command]
pub async fn provider_snapshots() -> Vec<Snapshot> {
    all()
}

/// Asks every agent again now, on every machine, and returns what they said.
#[tauri::command]
pub async fn provider_recheck(app: AppHandle) -> Vec<Snapshot> {
    let list = check_all(&app).await;
    // The loop's next wait starts over from this check.
    WAKE.notify_one();
    list
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snap(state: State, at: u64) -> Snapshot {
        Snapshot {
            id: "claude".into(),
            distro: None,
            state,
            version: Some("2.1.3".into()),
            signed_in: Some(true),
            detail: None,
            checked_ms: at,
            failed_ms: None,
            path: None,
            print: None,
        }
    }

    #[test]
    fn a_failed_check_keeps_the_good_state_and_notes_the_failure() {
        let good = snap(State::Ready, 1);
        let kept = merge(
            Some(&good),
            Snapshot {
                detail: None,
                ..snap(State::TimedOut, 9)
            },
        );
        assert_eq!(kept.state, State::Ready);
        assert_eq!(kept.version.as_deref(), Some("2.1.3"));
        assert_eq!((kept.checked_ms, kept.failed_ms), (9, Some(9)));
        assert_eq!(kept.detail.as_deref(), Some("timed out"));
    }

    #[test]
    fn a_real_answer_always_replaces_what_was_shown() {
        let good = snap(State::Ready, 1);
        assert_eq!(merge(Some(&good), snap(State::Missing, 2)).state, State::Missing);
        assert_eq!(
            merge(Some(&good), snap(State::SignedOut, 2)).state,
            State::SignedOut
        );
        let back = merge(
            Some(&merge(Some(&good), snap(State::Failed, 3))),
            snap(State::Ready, 4),
        );
        assert_eq!(back.failed_ms, None, "a good check clears the failure");
        assert_eq!(
            merge(None, snap(State::Failed, 5)).state,
            State::Failed,
            "nothing good to keep"
        );
    }

    #[test]
    fn a_snapshot_reads_back_as_it_was_saved() {
        let saved = vec![Snapshot {
            path: Some("C:/bin/claude.exe".into()),
            print: Some("1:2".into()),
            ..snap(State::Ready, 1)
        }];
        let text = serde_json::to_string(&saved).unwrap();
        assert!(text.contains("\"signedIn\":true") && text.contains("\"state\":\"ready\""));
        assert_eq!(serde_json::from_str::<Vec<Snapshot>>(&text).unwrap(), saved);
    }
}
