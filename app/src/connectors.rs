//! Connectors: started with the app, switched from Settings.

use std::collections::BTreeMap;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::mpsc;
use vults_connectors::{Runtime, Status, Update};

use crate::{paths, settings};

static GITEA_CONFIG: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[tauri::command]
pub async fn gitea_connection(window: tauri::Webview) -> Result<vults_connectors::gitea::Connection, String> {
    crate::settings_page(&window)?;
    tauri::async_runtime::spawn_blocking(|| {
        let _guard = GITEA_CONFIG
            .lock()
            .map_err(|_| "Could not read the Gitea connection.")?;
        vults_connectors::gitea::connection()
    })
    .await
    .map_err(|_| "Could not read the Gitea connection.".to_string())?
}

#[tauri::command]
pub async fn set_gitea_connection(
    app: AppHandle,
    window: tauri::Webview,
    base_url: String,
    token: String,
    generation: String,
    clear: bool,
) -> Result<vults_connectors::gitea::Connection, String> {
    crate::settings_page(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = GITEA_CONFIG
            .lock()
            .map_err(|_| "Could not save the Gitea connection.")?;
        if chosen(&app).get("gitea").copied().unwrap_or(false) {
            return Err("Turn off Gitea before changing its connection.".into());
        }
        if clear {
            vults_connectors::gitea::clear(&generation)
        } else {
            vults_connectors::gitea::save(&base_url, &token, &generation)
        }
    })
    .await
    .map_err(|_| "Could not save the Gitea connection.".to_string())?
}

#[derive(Debug)]
pub struct Connectors {
    runtime: Runtime,
}

/// Each connector as it should run now: the user's switch, all off while paused (ADR 0006).
fn running(app: &AppHandle) -> BTreeMap<String, bool> {
    // Paused, or the screen locked: nobody is there to read the news.
    let paused = crate::panel::presence(app) == crate::panel::Presence::Paused || crate::lock::locked(app);
    chosen(app)
        .into_iter()
        .map(|(id, on)| (id, on && !paused))
        .collect()
}

/// The user's switches, whatever the preset.
fn chosen(app: &AppHandle) -> BTreeMap<String, bool> {
    app.state::<settings::SettingsState>()
        .0
        .lock()
        .map(|s| s.connectors.clone())
        .unwrap_or_default()
}

/// Starts every connector; each polls only while enabled. News and cards go to `events`.
pub fn start(app: &AppHandle, events: mpsc::Sender<Update>) {
    let enabled = running(app);
    // `setup` runs on the main thread, outside Tokio; the runtime spawns its tasks on Tauri's.
    let tokio = tauri::async_runtime::handle();
    let _inside = tokio.inner().enter();
    let runtime = Runtime::start(
        vults_connectors::all(),
        &enabled,
        paths::data_dir().join("connectors"),
        events,
        crate::gate::shared(app),
    );
    app.manage(Connectors { runtime });
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectorStatus {
    pub id: String,
    #[serde(flatten)]
    pub status: Status,
}

/// Stops or restarts the polls after the preset changed.
pub fn apply(app: &AppHandle) {
    let Some(state) = app.try_state::<Connectors>() else {
        return;
    };
    let running = running(app);
    for id in state.runtime.ids() {
        state
            .runtime
            .set_enabled(id, running.get(id).copied().unwrap_or(false));
    }
}

/// `enabled` is the user's switch: paused, a connector stays on in Settings without polling.
/// GH1r: why GitHub access works or not, on the user's click in Settings. Works with the
/// connector off, so it can explain why turning it on fails; traced and budgeted by the gate.
#[tauri::command]
pub async fn check_github_access(
    app: AppHandle,
    window: tauri::Webview,
    repository: Option<String>,
) -> Result<vults_connectors::github::diagnose::Diagnosis, String> {
    crate::settings_page(&window)?;
    let request = crate::gate::connector_request(&app, crate::gate::GITHUB_CHECK)
        .ok_or("GitHub was checked many times today. Try again later.")?;
    let result = vults_connectors::github::diagnose::diagnose(repository.as_deref()).await;
    request.finish(
        result
            .as_ref()
            .is_ok_and(|d| d.account == vults_connectors::github::diagnose::Access::Ready),
    );
    result.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn connectors_status(
    app: AppHandle,
    state: tauri::State<'_, Connectors>,
) -> Result<Vec<ConnectorStatus>, ()> {
    let all: BTreeMap<String, Status> = state.runtime.statuses().await;
    let chosen = chosen(&app);
    Ok(all
        .into_iter()
        .map(|(id, mut status)| {
            status.enabled = chosen.get(&id).copied().unwrap_or(false);
            ConnectorStatus { id, status }
        })
        .collect())
}

/// How a merge the user confirmed went, for the card (`row-merged`).
#[derive(Serialize, Clone)]
pub struct Merged {
    pub connector: String,
    pub item: String,
    /// What GitHub said when it refused; none once merged.
    pub error: Option<String>,
    pub status: String,
}

/// The pull requests being merged now: a second click while `gh` runs is not a second merge.
static MERGING: std::sync::Mutex<std::collections::BTreeSet<String>> =
    std::sync::Mutex::new(std::collections::BTreeSet::new());

/// *Squash and merge*, from the user's confirmed click on a row the core offered it for
/// (`Effect::MergeRow`): through their `gh`, only with the connector on and only at `head`, the
/// commit the card showed green, with a local trace (ADR 0004). The card is read again whatever
/// the answer: a merge that timed out, or merged but kept its branch, may still have happened.
pub async fn merge(app: AppHandle, connector: String, item: String, head: String) {
    if !MERGING.lock().is_ok_and(|mut m| m.insert(item.clone())) {
        return;
    }
    let mut status = "rejected".to_string();
    let error = if connector != "github" {
        Some("This connector can't merge.".to_string())
    } else if !chosen(&app).get("github").copied().unwrap_or(false) {
        Some("Turn on the GitHub connector in Settings first.".to_string())
    } else {
        let start_ms = crate::traces::now_ms();
        let result = crate::flock_tools::merging::merge_row(app.clone(), &item, &head).await;
        crate::writer::send(crate::writer::Job::Span(merge_span(
            result.is_ok(),
            start_ms,
            crate::traces::now_ms(),
        )));
        if let Ok(value) = &result {
            status = value["status"].as_str().unwrap_or("uncertain").into();
        }
        match result {
            Ok(value)
                if matches!(
                    value["status"].as_str(),
                    Some("merged" | "queued" | "accepted_pending_verification")
                ) =>
            {
                None
            }
            Ok(value) => Some(
                value["message"]
                    .as_str()
                    .unwrap_or("The merge is pending or uncertain. Inspect GitHub before retrying.")
                    .into(),
            ),
            Err(error) => Some(error),
        }
    };
    if let Ok(mut m) = MERGING.lock() {
        m.remove(&item);
    }
    // Never GitHub's words in the log: they can name the repository.
    tracing::info!(connector, ok = error.is_none(), "a merge on the user's click");
    if let Some(state) = app.try_state::<Connectors>() {
        state.runtime.refresh_if_stale(&connector, Duration::ZERO);
    }
    // Once, to every page: the island and the Nest both show how it went.
    let _ = app.emit(
        "row-merged",
        Merged {
            connector,
            item,
            error,
            status,
        },
    );
}

/// The merge's line in the local trace: what, where, when; never the repository or the title.
fn merge_span(ok: bool, start_ms: i64, end_ms: i64) -> vults_store::traces::Span {
    vults_store::traces::Span {
        trace: crate::traces::new_id(),
        span: crate::traces::new_id(),
        parent: None,
        name: "merge github".into(),
        kind: "request".into(),
        start_ms,
        end_ms,
        status: if ok { "ok" } else { "error" }.into(),
        attrs: serde_json::json!({ "vults.feature": "connectors", "vults.target": "github" }),
    }
}

/// The island or a connector's card opened: news older than this is fetched again.
const FRESH_ON_OPEN: Duration = Duration::from_secs(60);

#[tauri::command]
pub fn connectors_refresh(state: tauri::State<'_, Connectors>) {
    for id in state.runtime.ids() {
        state.runtime.refresh_if_stale(id, FRESH_ON_OPEN);
    }
}

#[tauri::command]
pub fn connector_enable(app: AppHandle, window: tauri::Webview, id: String, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    let _guard = (id == "gitea")
        .then(|| GITEA_CONFIG.try_lock())
        .transpose()
        .map_err(|_| "Could not save the Gitea connection.")?;
    if !app.state::<Connectors>().runtime.ids().any(|known| known == id) {
        return Err("Unknown connector.".into());
    }
    settings::edit(&app, |s| {
        s.connectors.insert(id.clone(), on);
    })?;
    let paused = crate::panel::presence(&app) == crate::panel::Presence::Paused || crate::lock::locked(&app);
    app.state::<Connectors>().runtime.set_enabled(&id, on && !paused);
    Ok(())
}

/// Settings → Activity's *GitHub* tab: the user's contribution calendar, only with the GitHub
/// connector on (no call to a service the user did not turn on).
#[derive(Serialize, Debug)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum GithubGrid {
    Off,
    Ready {
        total: u32,
        days: Vec<vults_connectors::github::CalendarDay>,
    },
    Error {
        message: String,
    },
}

/// The last calendar, kept an hour: opening the tab again costs GitHub nothing.
static CALENDAR: std::sync::Mutex<Option<(std::time::Instant, vults_connectors::github::Calendar)>> =
    std::sync::Mutex::new(None);
const CALENDAR_KEPT: Duration = Duration::from_secs(60 * 60);

#[tauri::command]
pub async fn github_calendar(app: AppHandle) -> GithubGrid {
    if !chosen(&app).get("github").copied().unwrap_or(false) {
        return GithubGrid::Off;
    }
    let kept = CALENDAR.lock().ok().and_then(|c| {
        c.as_ref()
            .filter(|(at, _)| at.elapsed() < CALENDAR_KEPT)
            .map(|(_, cal)| cal.clone())
    });
    let calendar = match kept {
        Some(c) => c,
        None => match vults_connectors::github::calendar().await {
            Ok(c) => {
                if let Ok(mut kept) = CALENDAR.lock() {
                    *kept = Some((std::time::Instant::now(), c.clone()));
                }
                c
            }
            Err(e) => {
                return GithubGrid::Error {
                    message: e.to_string(),
                };
            }
        },
    };
    GithubGrid::Ready {
        total: calendar.total,
        days: calendar.days,
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZecaTools {
    cached_snapshots: BTreeMap<String, bool>,
    cached_snapshot_usage: BTreeMap<String, CachedSnapshotUsage>,
    snapshot: bool,
    calls: usize,
    last_used: Option<i64>,
    work_item: bool,
    live_read_calls: usize,
    live_read_last_used: Option<i64>,
    budget: usize,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CachedSnapshotUsage {
    calls: usize,
    last_used: Option<i64>,
}

fn tool_surface(label: &str) -> bool {
    [crate::NEST, crate::SETTINGS].contains(&label)
}

#[tauri::command]
pub async fn connector_zeca_tools(app: AppHandle, window: tauri::Webview) -> Result<ZecaTools, String> {
    if !tool_surface(window.label()) {
        return Err("Invalid tool settings surface.".into());
    }
    let (snapshot, work_item, cached_snapshots) = app
        .state::<settings::SettingsState>()
        .0
        .lock()
        .map(|s| {
            (
                s.zeca_github_snapshot,
                s.zeca_github_work_item,
                s.zeca_connector_snapshots.clone(),
            )
        })
        .map_err(|_| "settings are busy")?;
    tauri::async_runtime::spawn_blocking(move || {
        let store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
        let starts = store
            .span_starts("execute_tool", "execute_tool github_snapshot", 0)
            .map_err(|e| e.to_string())?;
        let mut live_read_starts = Vec::new();
        for name in [
            "github_account",
            "github_repository",
            "github_search_repositories",
            "github_work_item",
            "github_pull_request_diff",
            "github_pull_request_merge_status",
            "github_pull_request_merge",
            "github_pull_request_delete_branch",
            "github_actions_run",
            "github_actions_runs",
            "github_actions_rerun_failed",
            "github_actions_rerun_run",
            "github_actions_rerun_job",
            "github_actions_cancel",
            "github_actions_jobs",
            "github_actions_log",
            "github_branch_rules",
            "github_issue_create",
            "github_issue_edit",
            "github_issue_comment",
            "github_issue_comment_edit",
            "github_issue_add_labels",
            "github_issue_remove_labels",
            "github_issue_set_assignees",
            "github_issue_close",
            "github_issue_reopen",
            "github_pull_request_create",
            "github_pull_request_edit",
            "github_pull_request_ready",
            "github_pull_request_draft",
            "github_pull_request_request_reviewers",
            "github_pull_request_review_comment",
            "github_pull_request_review_approve",
            "github_pull_request_review_request_changes",
        ] {
            live_read_starts.extend(
                store
                    .span_starts("execute_tool", &format!("execute_tool {name}"), 0)
                    .map_err(|e| e.to_string())?,
            );
        }
        live_read_starts.sort_unstable();
        let since = crate::traces::now_ms().saturating_sub(24 * 3600 * 1000);
        let mut cached_snapshot_usage = BTreeMap::new();
        for provider in crate::connector_snapshots::PROVIDERS {
            let calls = store
                .span_starts("execute_tool", &format!("execute_tool {provider}_snapshot"), 0)
                .map_err(|e| e.to_string())?;
            cached_snapshot_usage.insert(
                provider.into(),
                CachedSnapshotUsage {
                    calls: calls.iter().filter(|start| **start >= since).count(),
                    last_used: calls.last().copied(),
                },
            );
        }
        let live_read_last_used = live_read_starts.last().copied();
        Ok(ZecaTools {
            cached_snapshots,
            cached_snapshot_usage,
            snapshot,
            calls: starts.iter().filter(|start| **start >= since).count(),
            last_used: starts.last().copied(),
            work_item,
            live_read_calls: live_read_starts.iter().filter(|start| **start >= since).count(),
            live_read_last_used,
            budget: crate::gate::CONNECTOR_BUDGET,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn set_connector_zeca_work_item(app: AppHandle, window: tauri::Webview, on: bool) -> Result<(), String> {
    if !tool_surface(window.label()) {
        return Err("Invalid tool settings surface.".into());
    }
    let state = app.state::<settings::SettingsState>();
    let mut current = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = current.clone();
    next.zeca_github_work_item = on;
    settings::save(&next).map_err(|e| e.to_string())?;
    *current = next;
    Ok(())
}

#[tauri::command]
pub fn set_connector_zeca_snapshot(app: AppHandle, window: tauri::Webview, on: bool) -> Result<(), String> {
    if !tool_surface(window.label()) {
        return Err("Invalid tool settings surface.".into());
    }
    let state = app.state::<settings::SettingsState>();
    let mut current = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = current.clone();
    next.zeca_github_snapshot = on;
    settings::save(&next).map_err(|e| e.to_string())?;
    *current = next;
    Ok(())
}

#[cfg(test)]
mod tool_tests {
    #[test]
    fn tool_switch_is_owned_by_nest_and_settings_only() {
        for surface in [crate::NEST, crate::SETTINGS] {
            assert!(super::tool_surface(surface));
        }
        for surface in [crate::ISLAND, "widget", "dictation", ""] {
            assert!(!super::tool_surface(surface));
        }
    }
}

/// The GitHub connector is on: the Nest reads its items only then (C1).
fn github_on(app: &AppHandle) -> bool {
    app.state::<settings::SettingsState>()
        .0
        .lock()
        .is_ok_and(|s| s.connectors.get("github").copied().unwrap_or(false))
}

/// The Nest's detail pane (C1): one issue or pull request, its timeline a page at a time (`before`
/// is the page's cursor, from *Load older*). A read on the user's click, through the gate, only with
/// the GitHub connector on; the text is untrusted and drawn as DOM.
#[tauri::command]
pub async fn github_item_detail(
    app: AppHandle,
    window: tauri::Webview,
    repository: String,
    number: u32,
    before: Option<String>,
) -> Result<serde_json::Value, String> {
    if window.label() != crate::NEST {
        return Err("The item's detail belongs to the Nest.".into());
    }
    if !github_on(&app) {
        return Err("Turn on the GitHub connector first (Settings → Repositories and issues).".into());
    }
    let request = crate::gate::connector_request(&app, "github")
        .ok_or("The GitHub connector is off or its daily request limit is spent.")?;
    let result = vults_connectors::github::item_detail(&repository, number, before.as_deref()).await;
    request.finish(result.is_ok());
    result.map_err(|e| e.to_string())
}

/// The Issues tab (C3): a page of the issues the person takes part in, searched on GitHub when the tab
/// opens or a filter changes. Same rules as the detail: the Nest only, the connector on, the gate.
#[tauri::command]
pub async fn github_issues(
    app: AppHandle,
    window: tauri::Webview,
    involvement: vults_connectors::github::Involvement,
    state: vults_connectors::github::IssueState,
    sort: vults_connectors::github::IssueSort,
    words: String,
    after: Option<String>,
) -> Result<serde_json::Value, String> {
    if window.label() != crate::NEST {
        return Err("The issues list belongs to the Nest.".into());
    }
    if !github_on(&app) {
        return Err("Turn on the GitHub connector first (Settings → Repositories and issues).".into());
    }
    let request = crate::gate::connector_request(&app, "github")
        .ok_or("The GitHub connector is off or its daily request limit is spent.")?;
    let result = vults_connectors::github::issues(involvement, state, sort, &words, after.as_deref()).await;
    request.finish(result.is_ok());
    result.map_err(|e| e.to_string())
}

/// An issue's *Open in GitHub* from the Issues tab: its page, built from the repository and number,
/// where Settings → General opens links (`system` is a Ctrl+click).
#[tauri::command]
pub fn github_issue_open(
    app: AppHandle,
    window: tauri::Webview,
    repository: String,
    number: u32,
    system: Option<bool>,
) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("Issues open from the Nest.".into());
    }
    let url =
        vults_connectors::github::issue_url(&repository, number).ok_or("That is not a GitHub issue.")?;
    crate::preview::open_link(&app, &url, system.unwrap_or(false))
}

/// The detail's label picker (C5): the repository's labels, read when the picker opens.
#[tauri::command]
pub async fn github_repo_labels(
    app: AppHandle,
    window: tauri::Webview,
    repository: String,
) -> Result<serde_json::Value, String> {
    if window.label() != crate::NEST {
        return Err("Labels are read for the Nest.".into());
    }
    if !github_on(&app) {
        return Err("Turn on the GitHub connector first (Settings → Repositories and issues).".into());
    }
    let request = crate::gate::connector_request(&app, "github")
        .ok_or("The GitHub connector is off or its daily request limit is spent.")?;
    let result = vults_connectors::github::repo_labels(&repository).await;
    request.finish(result.is_ok());
    result.map_err(|e| e.to_string())
}

/// The chat's workspace bar (W4, W5): the default branch, whether the branch is on GitHub, and its
/// open pull request with its checks.
#[tauri::command]
pub async fn github_branch_state(
    app: AppHandle,
    window: tauri::Webview,
    repository: String,
    branch: String,
) -> Result<serde_json::Value, String> {
    if window.label() != crate::NEST {
        return Err("A branch is read for the Nest.".into());
    }
    if !github_on(&app) {
        return Err("Turn on the GitHub connector first (Settings → Repositories and issues).".into());
    }
    let request = crate::gate::connector_request(&app, "github")
        .ok_or("The GitHub connector is off or its daily request limit is spent.")?;
    let result = vults_connectors::github::branch_state(&repository, &branch).await;
    request.finish(result.is_ok());
    result.map_err(|e| e.to_string())
}

/// A failing branch's detail: what broke on its newest commit (failed jobs, steps, GitHub's error
/// lines). The Nest only, the connector on, one gate request for the read.
#[tauri::command]
pub async fn github_branch_failure(
    app: AppHandle,
    window: tauri::Webview,
    repository: String,
    branch: String,
) -> Result<serde_json::Value, String> {
    if window.label() != crate::NEST {
        return Err("A branch's failure is read for the Nest.".into());
    }
    if !github_on(&app) {
        return Err("Turn on the GitHub connector first (Settings → Repositories and issues).".into());
    }
    let request = crate::gate::connector_request(&app, "github")
        .ok_or("The GitHub connector is off or its daily request limit is spent.")?;
    let result = vults_connectors::github::branch_failure(&repository, &branch).await;
    request.finish(result.is_ok());
    result.map_err(|e| e.to_string())
}

/// A release row's detail: the repository's newest release, its notes and files.
#[tauri::command]
pub async fn github_latest_release(
    app: AppHandle,
    window: tauri::Webview,
    repository: String,
) -> Result<serde_json::Value, String> {
    if window.label() != crate::NEST {
        return Err("A release is read for the Nest.".into());
    }
    if !github_on(&app) {
        return Err("Turn on the GitHub connector first (Settings → Repositories and issues).".into());
    }
    let request = crate::gate::connector_request(&app, "github")
        .ok_or("The GitHub connector is off or its daily request limit is spent.")?;
    let result = vults_connectors::github::latest_release(&repository).await;
    request.finish(result.is_ok());
    result.map_err(|e| e.to_string())
}

/// A pull request's Code tab (C8): a page of its changed files with their patches, on the click.
#[tauri::command]
pub async fn github_pr_files(
    app: AppHandle,
    window: tauri::Webview,
    repository: String,
    number: u32,
    page: u32,
) -> Result<serde_json::Value, String> {
    if window.label() != crate::NEST {
        return Err("A pull request's files are read for the Nest.".into());
    }
    if !github_on(&app) {
        return Err("Turn on the GitHub connector first (Settings → Repositories and issues).".into());
    }
    let request = crate::gate::connector_request(&app, "github")
        .ok_or("The GitHub connector is off or its daily request limit is spent.")?;
    let result = vults_connectors::github::pull_request_files(&repository, number, page).await;
    request.finish(result.is_ok());
    result.map_err(|e| e.to_string())
}
