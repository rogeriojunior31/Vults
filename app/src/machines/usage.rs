//! What the app asks a connected distro's bridge about its agents' usage, live metrics and
//! account (docs/dev/wsl.md, section F; bridge protocols 6 and 8). Each read runs in the distro by the
//! code the app runs for its own computer, and only numbers come back. The exception,
//! [`sign_in`], is asked only at the moment of a call the user's **Claude usage** switch allows.

use std::collections::BTreeMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};
use vults_ipc::bridge::Requests;
use vults_protocol::MachineId;
use vults_protocol::bridge::ops;

use super::State;
use super::agents::{Unreachable, call, reach};

/// A usage read is a few files' sizes or one chunk of one log.
const WAIT: Duration = Duration::from_secs(20);
/// The metrics of running sessions are asked every few seconds: a slow answer is dropped.
const METRICS_WAIT: Duration = Duration::from_secs(4);

/// A distro whose bridge may be asked now.
#[derive(Clone, Debug)]
pub struct Connected {
    pub machine: MachineId,
    pub requests: Requests,
    /// The user's home there: a folder to start a CLI in.
    pub home: String,
}

/// The distros that are on and connected in the app's own protocol, with the Lab on.
pub fn connected(app: &AppHandle) -> Vec<Connected> {
    let Some(machines) = app.try_state::<super::page::Machines>() else {
        return Vec::new();
    };
    machines
        .statuses()
        .into_iter()
        .filter_map(|(machine, status)| {
            let State::Connected { home, .. } = &status.state else {
                return None;
            };
            let requests = reach(app, &machine).ok()?;
            Some(Connected {
                machine,
                requests,
                home: home.clone(),
            })
        })
        .collect()
}

/// One connected distro, when `machine` is one.
pub fn one(app: &AppHandle, machine: &MachineId) -> Option<Connected> {
    connected(app).into_iter().find(|c| &c.machine == machine)
}

/// A page of the distro's usage logs, after `after`.
pub async fn logs(requests: &Requests, after: Option<String>) -> Result<ops::UsageLogs, Unreachable> {
    call(requests, ops::USAGE_LOGS, &ops::UsageFrom { after }, WAIT).await
}

/// What one log gained since the app left it.
pub async fn read(requests: &Requests, at: &ops::UsageAt) -> Result<ops::UsageStep, Unreachable> {
    call(requests, ops::USAGE_READ, at, WAIT).await
}

/// A page of the distro's agent databases, after `after` (protocol 8).
pub async fn dbs(requests: &Requests, after: Option<String>) -> Result<ops::UsageDbs, Unreachable> {
    call(requests, ops::USAGE_DBS, &ops::UsageFrom { after }, WAIT).await
}

/// What one database gained since its mark (protocol 8).
pub async fn db(requests: &Requests, at: &ops::UsageDbAt) -> Result<ops::UsageDbStep, Unreachable> {
    call(requests, ops::USAGE_DB, at, WAIT).await
}

/// The distro's sessions changed since `since_ms`, for the deep memory (protocol 16).
pub async fn memory_sessions(requests: &Requests, since_ms: i64) -> Result<ops::MemorySessions, Unreachable> {
    call(
        requests,
        ops::MEMORY_SESSIONS,
        &ops::MemorySince { since_ms },
        WAIT,
    )
    .await
}

/// What one of the distro's sessions gained after its cursor, redacted there (protocol 16).
pub async fn memory_read(requests: &Requests, at: &ops::MemoryAt) -> Result<ops::MemoryStep, Unreachable> {
    call(requests, ops::MEMORY_READ, at, WAIT).await
}

/// Gives the bridge the catalog its live metrics are priced with.
pub async fn prices(requests: &Requests, catalog: &vults_agents::prices::Catalog) -> Result<(), Unreachable> {
    let catalog = serde_json::to_value(catalog).map_err(|_| Unreachable::Failed)?;
    let _: ops::Nothing = call(requests, ops::METRICS_PRICES, &ops::Prices { catalog }, WAIT).await?;
    Ok(())
}

/// The numbers of running sessions, one per session asked.
pub async fn metrics(requests: &Requests, asked: &ops::MetricsOf) -> Result<ops::MetricsRead, Unreachable> {
    call(requests, ops::METRICS_READ, asked, METRICS_WAIT).await
}

/// A session, when it started and its last event: what the runtime matches a report against.
pub type Watched = (vults_core::SessionKey, Instant, Instant);
/// A session's report; none when its log could not be read.
pub type Report = (
    vults_core::SessionKey,
    Instant,
    Instant,
    Option<vults_agents::metrics::Snapshot>,
);

/// The catalog is sent to a bridge that holds another one at most this often: one too large
/// for a frame, or a bridge that will not take it, is not tried at every look.
const PRICES_EVERY: Duration = Duration::from_secs(60);
static PRICES_SENT: Mutex<BTreeMap<MachineId, Instant>> = Mutex::new(BTreeMap::new());

fn may_send_prices(machine: &MachineId, now: Instant) -> bool {
    let mut sent = PRICES_SENT.lock().unwrap_or_else(|e| e.into_inner());
    if sent
        .get(machine)
        .is_some_and(|at| now.saturating_duration_since(*at) < PRICES_EVERY)
    {
        return false;
    }
    sent.insert(machine.clone(), now);
    true
}

/// What the logs of the distros' running sessions say (context, time, cost), read in each
/// distro by the reader this computer's sessions have (`vults_agents::metrics::Reader`). A
/// session whose distro is not connected or did not answer is left out: nothing is concluded.
/// One whose log could not be read comes back with no report, as a local one does.
pub async fn session_metrics(app: &AppHandle, sessions: Vec<Watched>) -> Vec<Report> {
    let book = crate::pricing::book(app);
    let mut by_machine: BTreeMap<MachineId, Vec<Watched>> = BTreeMap::new();
    for session in sessions {
        let list = by_machine.entry(session.0.machine.clone()).or_default();
        if list.len() < ops::MAX_METRICS_SESSIONS {
            list.push(session);
        }
    }
    let mut out = Vec::new();
    for (machine, list) in by_machine {
        let Some(distro) = one(app, &machine) else {
            continue;
        };
        let asked = ops::MetricsOf {
            sessions: list
                .iter()
                .filter_map(|(key, _, _)| {
                    Some(ops::MetricsSession {
                        agent: serde_json::to_value(key.agent).ok()?.as_str()?.to_owned(),
                        id: key.session_id.clone(),
                    })
                })
                .collect(),
        };
        let Ok(read) = metrics(&distro.requests, &asked).await else {
            continue;
        };
        // An estimated cost is priced there with the app's own catalog: sent when the bridge
        // holds another (a new one was fetched, or the bridge started again).
        if let Some(book) = &book
            && read.prices != Some(book.checked_at)
            && may_send_prices(&machine, Instant::now())
        {
            let _ = prices(&distro.requests, book).await;
        }
        if read.reports.len() != list.len() {
            continue;
        }
        for ((key, started, event), report) in list.into_iter().zip(read.reports) {
            let report = serde_json::from_value(report).ok().flatten();
            out.push((key, started, event, report));
        }
    }
    out
}

/// Claude Code's sign-in in the distro, read there now for the one call the caller is about to
/// make through the gate. Err: the distro cannot be asked, or its file was unreadable; neither
/// says anything of the sign-in. The caller holds it for that call only.
pub async fn sign_in(
    requests: &Requests,
    organization: bool,
) -> Result<vults_agents::resets::SignIn, &'static str> {
    let read: ops::ClaudeSignIn = call(
        requests,
        ops::ACCOUNT_CLAUDE,
        &ops::ClaudeAsk { organization },
        Duration::from_secs(10),
    )
    .await
    .map_err(|_| "The distro did not answer.")?;
    if read.unreadable {
        return Err("Could not read Claude Code's sign-in.");
    }
    Ok(vults_agents::resets::SignIn {
        token: read.token,
        organization: read.organization,
    })
}
