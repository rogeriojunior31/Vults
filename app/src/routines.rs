//! Scheduled tasks' scheduler (t3-parity section 5, S7), after Zeca's sleep: every 30 s, with the
//! Lab on, a task whose time came runs as its specialist's turn with no window (S6,
//! `chat::scheduled`). Times are local (`vults_core::routines`); a run found more than 10 minutes
//! late is one missed run, never run late; a specialist busy now is waited for. Each run asks the
//! network gate (`ROUTINES`: its switch, budget and trace) and is kept in the store.

use std::collections::BTreeSet;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};
use vults_core::audit::{Act, Actor, Audit};
use vults_core::routines::{self, Due, Outcome, Schedule};
use vults_store::profiles::ExecutionDefaults;
use vults_store::routines::{NewTask, Task};

use crate::chat::store;
use crate::delegate::Delegated;

const EVERY: Duration = Duration::from_secs(30);
/// The first look waits for the app to settle (the flock, the specialists' runtimes).
const FIRST: Duration = Duration::from_secs(20);
/// What a run left running by a Vults that quit or crashed says.
const CLOSED: &str = "Vults closed during the run.";

/// Tasks with a run going now, and tasks due while their specialist was busy (they run when it
/// is free, however late: they were on time when found).
static RUNNING: Mutex<BTreeSet<i64>> = Mutex::new(BTreeSet::new());
static HELD: Mutex<BTreeSet<i64>> = Mutex::new(BTreeSet::new());

fn now_ms() -> i64 {
    crate::traces::now_ms()
}

/// The next run after `after_ms`, in this computer's time zone.
fn plan(schedule: Schedule, after_ms: i64, anchor_ms: i64) -> Option<i64> {
    routines::next(schedule, after_ms, anchor_ms, &crate::history::local_offset)
}

fn has(set: &Mutex<BTreeSet<i64>>, id: i64) -> bool {
    set.lock().is_ok_and(|s| s.contains(&id))
}

fn mark(set: &Mutex<BTreeSet<i64>>, id: i64, on: bool) {
    if let Ok(mut s) = set.lock() {
        if on {
            s.insert(id);
        } else {
            s.remove(&id);
        }
    }
}

pub fn start(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        // Whatever a quit or a crash left running ended then.
        match store(|s| s.scheduled_runs_recover(now_ms(), CLOSED)).await {
            Ok(n) if n > 0 => tracing::info!("routines: {n} run(s) left running ended as failed"),
            Ok(_) => {}
            Err(e) => tracing::warn!("routines: could not read the runs: {e}"),
        }
        tokio::time::sleep(FIRST).await;
        loop {
            tick(&app).await;
            tokio::time::sleep(EVERY).await;
        }
    });
}

/// What the scheduler does with one task now.
#[derive(Debug, PartialEq, Eq)]
enum Step {
    Skip,
    /// No next run planned (just turned on, or a schedule read anew): plan it.
    Plan(Option<i64>),
    /// Missed: recorded, the next planned from now.
    Missed {
        planned: i64,
        next: Option<i64>,
    },
    /// Its specialist is busy: wait for it, holding the run.
    Hold,
    /// Run now; the next planned first, so a crash mid-run never runs it twice.
    Run {
        planned: i64,
        next: Option<i64>,
    },
}

fn step(task: &Task, now: i64, running: bool, held: bool, busy: bool) -> Step {
    if !task.enabled || running {
        return Step::Skip;
    }
    let Some(planned) = task.next_ms else {
        if matches!(task.schedule, Schedule::Once { .. }) {
            return Step::Skip;
        }
        return Step::Plan(plan(task.schedule, now, task.anchor_ms));
    };
    match routines::due(planned, now) {
        Due::NotYet => Step::Skip,
        Due::Missed if !held => Step::Missed {
            planned,
            next: plan(task.schedule, now, task.anchor_ms),
        },
        _ if busy => Step::Hold,
        _ => Step::Run {
            planned,
            next: plan(task.schedule, now.max(planned), task.anchor_ms),
        },
    }
}

async fn tick(app: &AppHandle) {
    let Ok(tasks) = store(|s| s.scheduled_tasks()).await else {
        return;
    };
    let now = now_ms();
    for task in tasks {
        // Zeca runs each task behind the windows, so only a specialist can be busy for one.
        let busy = task.profile != crate::chat::ZECA && crate::chat::specialist_busy(app, &task.profile);
        let (id, running, held) = (task.id, has(&RUNNING, task.id), has(&HELD, task.id));
        let once = matches!(task.schedule, Schedule::Once { .. });
        match step(&task, now, running, held, busy) {
            Step::Skip => {}
            Step::Plan(next) => {
                let _ = store(move |s| s.scheduled_task_plan(id, next)).await;
            }
            Step::Missed { planned, next } => {
                tracing::info!(task = id, "routines: a run was missed while the computer slept");
                let _ = store(move |s| {
                    s.scheduled_run_record(id, Some(planned), now, Outcome::Missed, None)?;
                    if once {
                        s.scheduled_task_enable(id, false, None, now)?;
                    } else {
                        s.scheduled_task_plan(id, next)?;
                    }
                    Ok(())
                })
                .await;
                changed(app);
            }
            Step::Hold => mark(&HELD, id, true),
            Step::Run { planned, next } => {
                mark(&HELD, id, false);
                let _ = store(move |s| {
                    if once {
                        s.scheduled_task_enable(id, false, None, now)?;
                    } else {
                        s.scheduled_task_plan(id, next)?;
                    }
                    Ok(())
                })
                .await;
                // A run on the user's behalf with no click now: its switch, budget and trace.
                match crate::gate::connector_request(app, crate::gate::ROUTINES) {
                    Some(request) => launch(app, task, Some(planned), Some(request)),
                    None => {
                        let _ = store(move |s| {
                            s.scheduled_run_record(id, Some(planned), now, Outcome::Refused, None)
                        })
                        .await;
                        changed(app);
                    }
                }
            }
        }
    }
}

/// How a run ended, from the specialist's turn and whether a card expired.
fn outcome(
    run: Result<(Delegated, Option<i64>), String>,
    timed_out: bool,
) -> (Outcome, Option<String>, Option<i64>) {
    match run {
        _ if timed_out => (Outcome::TimedOut, None, None),
        Ok((Delegated::Answered(_), conversation)) => (Outcome::Done, None, conversation),
        Ok((Delegated::Stopped, conversation)) => (Outcome::Failed, Some("Stopped.".into()), conversation),
        Ok((Delegated::Failed(e), conversation)) => (Outcome::Failed, Some(e), conversation),
        Err(e) => (Outcome::Failed, Some(e), None),
    }
}

/// The longest a run may take before it is stopped.
const MAX_RUN: Duration = Duration::from_secs(3 * 60 * 60);

fn launch(app: &AppHandle, task: Task, planned: Option<i64>, request: Option<crate::gate::ConnectorRequest>) {
    mark(&RUNNING, task.id, true);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let id = task.id;
        let continue_mode = task.run_mode == "continue";
        let continue_conversation = if continue_mode {
            store(move |s| Ok(s.scheduled_runs(id, 20)?.into_iter().find_map(|r| r.conversation)))
                .await
                .ok()
                .flatten()
        } else {
            None
        };
        let started = store(move |s| s.scheduled_run_start(id, planned, now_ms())).await;
        let run_id = started.as_ref().ok().copied();
        changed(&app);
        let timed_out = Arc::new(AtomicBool::new(false));
        let given = crate::chat::Scheduled {
            full_access: task.full_access,
            card_wait: Duration::from_secs(u64::from(task.card_wait_min) * 60),
            timed_out: timed_out.clone(),
            species: task.species.clone(),
            look: task.look.clone(),
            continue_conversation,
            run_id,
        };
        let (prompt, folder) = (task.prompt.clone(), task.folder.clone());
        let running = async {
            if task.profile == crate::chat::ZECA {
                crate::chat::scheduled_zeca(&app, prompt, folder, given).await
            } else {
                crate::chat::scheduled(&app, &task.profile, prompt, folder, given).await
            }
        };
        // A hung engine never keeps a task running: past MAX_RUN its turn ends (the run's drop
        // guard) and the run is timed out.
        let run = tokio::time::timeout(MAX_RUN, running).await;
        let over = run.is_err();
        let run = run.unwrap_or_else(|_| {
            Err(format!(
                "The run took longer than {} hours.",
                MAX_RUN.as_secs() / 3600
            ))
        });
        let (outcome, detail, conversation) = match outcome(run, timed_out.load(Ordering::SeqCst) || over) {
            (Outcome::TimedOut, None, c) if over => (
                Outcome::TimedOut,
                Some(format!(
                    "The run took longer than {} hours.",
                    MAX_RUN.as_secs() / 3600
                )),
                c,
            ),
            other => other,
        };
        if let Some(request) = request {
            request.finish(outcome == Outcome::Done);
        }
        if let Ok(run) = started {
            let _ =
                store(move |s| s.scheduled_run_end(run, now_ms(), outcome, detail.as_deref(), conversation))
                    .await;
        }
        mark(&RUNNING, id, false);
        changed(&app);
    });
}

/// The list's windows read again.
fn changed(app: &AppHandle) {
    let _ = app.emit("routines", ());
}

/// A task as Settings and the Nest show it.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskView {
    id: i64,
    name: String,
    profile: String,
    prompt: String,
    folder: Option<String>,
    schedule: String,
    enabled: bool,
    full_access: bool,
    card_wait_min: u32,
    species: Option<String>,
    look: Option<String>,
    run_mode: String,
    next_ms: Option<i64>,
    last_ms: Option<i64>,
    last_outcome: Option<&'static str>,
    last_detail: Option<String>,
    running: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Specialist {
    id: String,
    title: String,
    species: String,
    look: String,
    engine: String,
    access: crate::settings::ChatAccess,
}

#[derive(Debug, Serialize)]
pub struct List {
    tasks: Vec<TaskView>,
    specialists: Vec<Specialist>,
    /// The gate's switch for scheduled runs: off, nothing runs on its own.
    switch: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunView {
    id: i64,
    task: i64,
    planned_ms: Option<i64>,
    started_ms: i64,
    ended_ms: Option<i64>,
    outcome: &'static str,
    detail: Option<String>,
    conversation: Option<i64>,
    profile: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccessPreview {
    diff: String,
    fingerprint: String,
}

pub(crate) fn routines_page<R: tauri::Runtime>(window: &tauri::Webview<R>) -> Result<(), String> {
    if matches!(window.label(), crate::SETTINGS | crate::SETUP | crate::NEST) {
        Ok(())
    } else {
        Err("Scheduled tasks are available in the Nest and Settings only.".into())
    }
}

fn engine_name(defaults: &ExecutionDefaults) -> String {
    match defaults {
        ExecutionDefaults::Claude { .. } => "Claude Code".into(),
        ExecutionDefaults::Codex { .. } => "Codex".into(),
        ExecutionDefaults::Antigravity { .. } => "Antigravity".into(),
        ExecutionDefaults::Grok { .. } => "Grok Build".into(),
        ExecutionDefaults::Api { provider, .. } => vults_chat::providers::PROVIDERS
            .iter()
            .find(|p| p.id == provider)
            .map_or_else(|| provider.clone(), |p| p.label.to_string()),
    }
}

fn specialist_appearance(id: &str, custom: &[vults_store::profiles::Profile]) -> (String, String) {
    if let Some(p) = vults_zeca::profiles::PRESETS.iter().find(|p| p.id == id) {
        return (p.species.into(), "none".into());
    }
    if let Some(num) = id.strip_prefix("custom-").and_then(|n| n.parse::<i64>().ok())
        && let Some(p) = custom.iter().find(|p| p.id == num)
    {
        return (p.species.clone(), p.look.clone());
    }
    ("atratus".into(), "none".into())
}

#[tauri::command]
pub async fn routines_list(app: AppHandle, window: tauri::Webview) -> Result<List, String> {
    routines_page(&window)?;
    let delegates = crate::chat::delegates().await;
    let ids: Vec<String> = delegates.iter().map(|(id, ..)| id.clone()).collect();
    let (tasks, custom, states) = store(move |s| {
        let tasks = s.scheduled_tasks()?;
        let mut out = Vec::with_capacity(tasks.len());
        for t in tasks {
            let detail = s
                .scheduled_runs(t.id, 1)?
                .into_iter()
                .next()
                .and_then(|r| r.detail);
            out.push((t, detail));
        }
        let custom = s.agent_profiles()?;
        let mut states = std::collections::HashMap::with_capacity(ids.len());
        for id in ids {
            if let Ok(st) = s.agent_profile_state(&id) {
                states.insert(id, st);
            }
        }
        Ok((out, custom, states))
    })
    .await?;
    let zeca = {
        let saved = app.state::<crate::settings::SettingsState>();
        let saved = saved.0.lock().map_err(|_| "settings are busy")?;
        Specialist {
            id: crate::chat::ZECA.into(),
            title: "Zeca".into(),
            species: saved.zeca_species.clone(),
            look: serde_json::to_value(saved.zeca_look)
                .ok()
                .and_then(|v| v.as_str().map(str::to_owned))
                .unwrap_or_else(|| "none".into()),
            engine: match saved.chat_engine.as_deref() {
                Some("codex") => "Codex".into(),
                Some("api") => "API".into(),
                _ => "Claude Code".into(),
            },
            access: saved.chat_access,
        }
    };
    let specialists = std::iter::once(zeca)
        .filter(|_| crate::settings::zeca(&app))
        .chain(delegates.into_iter().map(|(id, title, _)| {
            let (species, look) = specialist_appearance(&id, &custom);
            let engine = states
                .get(&id)
                .map(|st| engine_name(&st.defaults))
                .unwrap_or_else(|| "Claude Code".into());
            let access = crate::settings::specialist_chat_access(&app, &id);
            Specialist {
                id,
                title,
                species,
                look,
                engine,
                access,
            }
        }))
        .collect();
    Ok(List {
        tasks: tasks
            .into_iter()
            .map(|(t, last_detail)| TaskView {
                running: has(&RUNNING, t.id),
                id: t.id,
                name: t.name,
                profile: t.profile,
                prompt: t.prompt,
                folder: t.folder,
                schedule: t.schedule.text(),
                enabled: t.enabled,
                full_access: t.full_access,
                card_wait_min: t.card_wait_min,
                species: t.species,
                look: t.look,
                run_mode: t.run_mode,
                next_ms: t.next_ms,
                last_ms: t.last_ms,
                last_outcome: t.last_outcome.map(Outcome::id),
                last_detail,
            })
            .collect(),
        specialists,
        switch: crate::settings::routines(&app),
    })
}

/// What Settings and the Nest's form sends.
#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewRoutine {
    name: String,
    profile: String,
    prompt: String,
    folder: Option<String>,
    schedule: String,
    card_wait_min: Option<u32>,
    species: Option<String>,
    look: Option<String>,
    run_mode: Option<String>,
}

fn validate_appearance(species: Option<&str>, look: Option<&str>) -> Result<(), String> {
    if let Some(s) = species.map(str::trim).filter(|s| !s.is_empty())
        && vults_core::flock::chosen(s).is_none()
        && s != vults_core::flock::KING
    {
        return Err("Choose an available species and accessory.".into());
    }
    if let Some(l) = look.map(str::trim).filter(|l| !l.is_empty()) {
        let parsed =
            serde_json::from_value::<vults_core::looks::Outfit>(serde_json::Value::String(l.to_owned()));
        if !matches!(parsed, Ok(outfit) if outfit != vults_core::looks::Outfit::Auto) {
            return Err("Choose an available species and accessory.".into());
        }
    }
    Ok(())
}

async fn validate_routine(routine: NewRoutine) -> Result<NewTask, String> {
    let NewRoutine {
        name,
        profile,
        prompt,
        folder,
        schedule,
        card_wait_min,
        species,
        look,
        run_mode,
    } = routine;
    let schedule = Schedule::parse(&schedule).ok_or("Choose when the task runs.")?;
    let zeca = profile == crate::chat::ZECA;
    if !zeca
        && !crate::chat::delegates()
            .await
            .iter()
            .any(|(id, ..)| *id == profile)
    {
        return Err("That specialist is unavailable.".into());
    }
    let (species, look) = if zeca { (None, None) } else { (species, look) };
    validate_appearance(species.as_deref(), look.as_deref())?;
    let run_mode = run_mode
        .as_deref()
        .map(str::trim)
        .filter(|m| !m.is_empty())
        .unwrap_or("new")
        .to_owned();
    if !matches!(run_mode.as_str(), "new" | "continue") {
        return Err("Choose whether each run starts a new conversation or continues the last one.".into());
    }
    Ok(NewTask {
        name,
        profile,
        prompt,
        folder: folder.filter(|f| !f.trim().is_empty()),
        schedule,
        card_wait_min: card_wait_min.unwrap_or(routines::CARD_WAIT_MIN),
        species: species.filter(|s| !s.trim().is_empty()),
        look: look.filter(|l| !l.trim().is_empty()),
        run_mode,
    })
}

/// A new task, from Settings or Nest. Never with full access: that is a separate click on a diff.
#[tauri::command]
pub async fn routine_add(app: AppHandle, window: tauri::Webview, task: NewRoutine) -> Result<i64, String> {
    routines_page(&window)?;
    let task = validate_routine(task).await?;
    let now = now_ms();
    let next = plan(task.schedule, now, now);
    if matches!(task.schedule, Schedule::Once { .. }) && next.is_none() {
        return Err("Choose a date and time in the future.".into());
    }
    let id = store(move |s| s.scheduled_task_add(&task, now, next.unwrap_or(now))).await?;
    changed(&app);
    Ok(id)
}

/// Edits an existing task's fields without ever raising `full_access`.
#[tauri::command]
pub async fn routine_update(
    app: AppHandle,
    window: tauri::Webview,
    id: i64,
    task: NewRoutine,
) -> Result<(), String> {
    routines_page(&window)?;
    let existing = store(move |s| s.scheduled_task(id))
        .await?
        .ok_or("That task is gone.")?;
    let task = validate_routine(task).await?;
    let now = now_ms();
    let next = plan(task.schedule, now, now);
    if existing.enabled && matches!(task.schedule, Schedule::Once { .. }) && next.is_none() {
        return Err("Choose a date and time in the future.".into());
    }
    let updated = store(move |s| s.scheduled_task_update(id, &task, now, next)).await?;
    if !updated {
        return Err("That task is gone.".into());
    }
    mark(&HELD, id, false);
    changed(&app);
    Ok(())
}

/// On or off. On plans the next run from now: nothing missed while off runs late.
#[tauri::command]
pub async fn routine_enable(app: AppHandle, window: tauri::Webview, id: i64, on: bool) -> Result<(), String> {
    routines_page(&window)?;
    let task = store(move |s| s.scheduled_task(id))
        .await?
        .ok_or("That task is gone.")?;
    let now = now_ms();
    let next = if on {
        let planned = plan(task.schedule, now, task.anchor_ms);
        if matches!(task.schedule, Schedule::Once { .. }) && planned.is_none() {
            return Err("Choose a date and time in the future.".into());
        }
        planned
    } else {
        None
    };
    store(move |s| s.scheduled_task_enable(id, on, next, now)).await?;
    mark(&HELD, id, false);
    changed(&app);
    Ok(())
}

/// *Run now*: the user's click, so no switch is asked; one run at a time per task and specialist.
#[tauri::command]
pub async fn routine_run_now(app: AppHandle, window: tauri::Webview, id: i64) -> Result<(), String> {
    routines_page(&window)?;
    let task = store(move |s| s.scheduled_task(id))
        .await?
        .ok_or("That task is gone.")?;
    if has(&RUNNING, id)
        || (task.profile != crate::chat::ZECA && crate::chat::specialist_busy(&app, &task.profile))
    {
        return Err("Its specialist is busy. Try again when it is done.".into());
    }
    launch(&app, task, None, None);
    Ok(())
}

/// The task and its runs. A run going now ends as it would; it is not recorded.
#[tauri::command]
pub async fn routine_delete(app: AppHandle, window: tauri::Webview, id: i64) -> Result<(), String> {
    routines_page(&window)?;
    store(move |s| s.scheduled_task_delete(id)).await?;
    mark(&HELD, id, false);
    changed(&app);
    Ok(())
}

/// Recent runs of one scheduled task, newest first.
#[tauri::command]
pub async fn routine_runs(window: tauri::Webview, id: i64) -> Result<Vec<RunView>, String> {
    routines_page(&window)?;
    let (task, runs) = store(move |s| Ok((s.scheduled_task(id)?, s.scheduled_runs(id, 20)?))).await?;
    let task = task.ok_or("That task is gone.")?;
    Ok(runs
        .into_iter()
        .map(|r| RunView {
            id: r.id,
            task: r.task,
            planned_ms: r.planned_ms,
            started_ms: r.started_ms,
            ended_ms: r.ended_ms,
            outcome: r.outcome.id(),
            detail: r.detail,
            conversation: r.conversation,
            profile: task.profile.clone(),
        })
        .collect())
}

fn full_access_diff(
    task: &Task,
    specialist_title: &str,
    specialist_access: crate::settings::ChatAccess,
    enable: bool,
) -> (String, String) {
    let before = if task.full_access { "true" } else { "false" };
    let after = if enable { "true" } else { "false" };
    let change = if task.full_access == enable {
        format!(" full_access: {before}\n")
    } else {
        format!("-full_access: {before}\n+full_access: {after}\n")
    };
    let diff = format!(
        "--- scheduled-task/{id}\n+++ scheduled-task/{id}\n@@ -1,4 +1,4 @@\n task: {name}\n specialist: {specialist_title}\n{change} card_wait_min: {wait}\n",
        id = task.id,
        name = task.name,
        wait = task.card_wait_min,
    );
    let mut hasher = Sha256::new();
    hasher.update(b"vults:routine-full-access:v1\0");
    hasher.update(task.id.to_le_bytes());
    hasher.update(b"\0");
    hasher.update(task.profile.as_bytes());
    hasher.update(b"\0");
    hasher.update(task.name.as_bytes());
    hasher.update(b"\0");
    hasher.update([u8::from(task.full_access), u8::from(enable)]);
    hasher.update(format!("{specialist_access:?}").as_bytes());
    hasher.update(b"\0");
    hasher.update(diff.as_bytes());
    let fingerprint = format!("{:x}", hasher.finalize());
    (diff, fingerprint)
}

/// The access a task's runner has: the chat's for Zeca, else its specialist's.
fn runner_access(app: &AppHandle, profile: &str) -> crate::settings::ChatAccess {
    if profile == crate::chat::ZECA {
        crate::settings::chat_access(app)
    } else {
        crate::settings::specialist_chat_access(app, profile)
    }
}

async fn specialist_title_for(profile: &str) -> String {
    if profile == crate::chat::ZECA {
        return "Zeca".into();
    }
    crate::chat::delegates()
        .await
        .into_iter()
        .find(|(id, ..)| id == profile)
        .map_or_else(|| profile.to_owned(), |(_, title, _)| title)
}

/// Preview the unified diff and fingerprint before changing `full_access` for a task.
#[tauri::command]
pub async fn routine_full_access_preview(
    app: AppHandle,
    window: tauri::Webview,
    id: i64,
    enable: bool,
) -> Result<AccessPreview, String> {
    routines_page(&window)?;
    let task = store(move |s| s.scheduled_task(id))
        .await?
        .ok_or("That task is gone.")?;
    let access = runner_access(&app, &task.profile);
    if enable && access != crate::settings::ChatAccess::Full {
        return Err("Give it Full access first: a task cannot have more access than who runs it.".into());
    }
    let title = specialist_title_for(&task.profile).await;
    let (diff, fingerprint) = full_access_diff(&task, &title, access, enable);
    Ok(AccessPreview { diff, fingerprint })
}

/// Applies `full_access` only when the fingerprint matches the previewed diff and specialist access allows it.
#[tauri::command]
pub async fn routine_full_access_apply(
    app: AppHandle,
    window: tauri::Webview,
    id: i64,
    enable: bool,
    fingerprint: String,
) -> Result<(), String> {
    routines_page(&window)?;
    let task = store(move |s| s.scheduled_task(id))
        .await?
        .ok_or("That task is gone.")?;
    let access = runner_access(&app, &task.profile);
    if enable && access != crate::settings::ChatAccess::Full {
        return Err("Give it Full access first: a task cannot have more access than who runs it.".into());
    }
    let title = specialist_title_for(&task.profile).await;
    let (_, expected) = full_access_diff(&task, &title, access, enable);
    if expected != fingerprint {
        return Err("The task changed before saving. Review the diff and try again.".into());
    }
    let now = now_ms();
    store(move |s| s.scheduled_task_full_access(id, enable, now)).await?;
    let target = serde_json::json!({
        "taskId": id,
        "taskName": task.name,
        "profile": task.profile,
        "fullAccess": enable,
        "fingerprint": fingerprint,
    })
    .to_string();
    crate::audit::keep(Audit::new(
        Actor::Human,
        Act::RoutineAccess,
        &task.profile,
        "",
        "scheduled-task",
        &target,
    ));
    changed(&app);
    Ok(())
}

#[cfg(test)]
#[path = "routines_tests.rs"]
mod tests;
