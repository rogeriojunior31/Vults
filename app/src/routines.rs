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
use tauri::{AppHandle, Emitter};
use vults_core::labs::Lab;
use vults_core::routines::{self, Due, Outcome, Schedule};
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
    if !crate::settings::lab(app, Lab::ScheduledTasks) {
        return;
    }
    let Ok(tasks) = store(|s| s.scheduled_tasks()).await else {
        return;
    };
    let now = now_ms();
    for task in tasks {
        let busy = crate::chat::specialist_busy(app, &task.profile);
        let (id, running, held) = (task.id, has(&RUNNING, task.id), has(&HELD, task.id));
        match step(&task, now, running, held, busy) {
            Step::Skip => {}
            Step::Plan(next) => {
                let _ = store(move |s| s.scheduled_task_plan(id, next)).await;
            }
            Step::Missed { planned, next } => {
                tracing::info!(task = id, "routines: a run was missed while the computer slept");
                let _ = store(move |s| {
                    s.scheduled_run_record(id, Some(planned), now, Outcome::Missed, None)?;
                    s.scheduled_task_plan(id, next)
                })
                .await;
                changed(app);
            }
            Step::Hold => mark(&HELD, id, true),
            Step::Run { planned, next } => {
                mark(&HELD, id, false);
                let _ = store(move |s| s.scheduled_task_plan(id, next)).await;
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

fn launch(app: &AppHandle, task: Task, planned: Option<i64>, request: Option<crate::gate::ConnectorRequest>) {
    mark(&RUNNING, task.id, true);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let id = task.id;
        let started = store(move |s| s.scheduled_run_start(id, planned, now_ms())).await;
        changed(&app);
        let timed_out = Arc::new(AtomicBool::new(false));
        let run = crate::chat::scheduled(
            &app,
            &task.profile,
            task.prompt.clone(),
            task.folder.clone(),
            crate::chat::Scheduled {
                full_access: task.full_access,
                card_wait: Duration::from_secs(u64::from(task.card_wait_min) * 60),
                timed_out: timed_out.clone(),
            },
        )
        .await;
        let (outcome, detail, conversation) = outcome(run, timed_out.load(Ordering::SeqCst));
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

/// A task as Settings shows it.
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
    next_ms: Option<i64>,
    last_ms: Option<i64>,
    last_outcome: Option<&'static str>,
    last_detail: Option<String>,
    running: bool,
}

#[derive(Debug, Serialize)]
pub struct Specialist {
    id: String,
    title: String,
}

#[derive(Debug, Serialize)]
pub struct List {
    tasks: Vec<TaskView>,
    specialists: Vec<Specialist>,
    /// The gate's switch for scheduled runs: off, nothing runs on its own.
    switch: bool,
}

fn lab_on(app: &AppHandle) -> Result<(), String> {
    if crate::settings::lab(app, Lab::ScheduledTasks) {
        Ok(())
    } else {
        Err("Scheduled tasks are off (Settings → Labs).".into())
    }
}

#[tauri::command]
pub async fn routines_list(app: AppHandle, window: tauri::Webview) -> Result<List, String> {
    crate::settings_page(&window)?;
    lab_on(&app)?;
    let tasks = store(|s| {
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
        Ok(out)
    })
    .await?;
    let specialists = crate::chat::delegates()
        .await
        .into_iter()
        .map(|(id, title, _)| Specialist { id, title })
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

/// What Settings' form sends.
#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewRoutine {
    name: String,
    profile: String,
    prompt: String,
    folder: Option<String>,
    schedule: String,
    card_wait_min: Option<u32>,
}

/// A new task, from Settings' form. Never with full access: that is a separate click on a diff.
#[tauri::command]
pub async fn routine_add(app: AppHandle, window: tauri::Webview, task: NewRoutine) -> Result<i64, String> {
    crate::settings_page(&window)?;
    lab_on(&app)?;
    let NewRoutine {
        name,
        profile,
        prompt,
        folder,
        schedule,
        card_wait_min,
    } = task;
    let schedule = Schedule::parse(&schedule).ok_or("Choose when the task runs.")?;
    if !crate::chat::delegates()
        .await
        .iter()
        .any(|(id, ..)| *id == profile)
    {
        return Err("That specialist is unavailable.".into());
    }
    let task = NewTask {
        name,
        profile,
        prompt,
        folder: folder.filter(|f| !f.trim().is_empty()),
        schedule,
        card_wait_min: card_wait_min.unwrap_or(routines::CARD_WAIT_MIN),
    };
    let now = now_ms();
    let next = plan(schedule, now, now);
    let id = store(move |s| s.scheduled_task_add(&task, now, next.unwrap_or(now))).await?;
    changed(&app);
    Ok(id)
}

/// On or off. On plans the next run from now: nothing missed while off runs late.
#[tauri::command]
pub async fn routine_enable(app: AppHandle, window: tauri::Webview, id: i64, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    lab_on(&app)?;
    let task = store(move |s| s.scheduled_task(id))
        .await?
        .ok_or("That task is gone.")?;
    let now = now_ms();
    let next = if on {
        plan(task.schedule, now, task.anchor_ms)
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
    crate::settings_page(&window)?;
    lab_on(&app)?;
    let task = store(move |s| s.scheduled_task(id))
        .await?
        .ok_or("That task is gone.")?;
    if has(&RUNNING, id) || crate::chat::specialist_busy(&app, &task.profile) {
        return Err("Its specialist is busy. Try again when it is done.".into());
    }
    launch(&app, task, None, None);
    Ok(())
}

/// The task and its runs. A run going now ends as it would; it is not recorded.
#[tauri::command]
pub async fn routine_delete(app: AppHandle, window: tauri::Webview, id: i64) -> Result<(), String> {
    crate::settings_page(&window)?;
    lab_on(&app)?;
    store(move |s| s.scheduled_task_delete(id)).await?;
    mark(&HELD, id, false);
    changed(&app);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn task(next: Option<i64>) -> Task {
        Task {
            id: 1,
            name: "Review".into(),
            profile: "custom-1".into(),
            prompt: "Look.".into(),
            folder: None,
            schedule: Schedule::EveryHours { hours: 1 },
            enabled: true,
            full_access: false,
            card_wait_min: 15,
            anchor_ms: 0,
            next_ms: next,
            last_ms: None,
            last_outcome: None,
        }
    }

    const H: i64 = 3_600_000;

    #[test]
    fn the_scheduler_runs_on_time_misses_after_a_sleep_and_waits_for_a_busy_specialist() {
        // On time: run, and the next is planned from the planned time.
        assert_eq!(
            step(&task(Some(H)), H + 1_000, false, false, false),
            Step::Run {
                planned: H,
                next: Some(2 * H)
            }
        );
        // Not yet, off, or running already: nothing.
        assert_eq!(step(&task(Some(H)), H - 1, false, false, false), Step::Skip);
        assert_eq!(step(&task(Some(H)), H, true, false, false), Step::Skip);
        let off = Task {
            enabled: false,
            ..task(Some(H))
        };
        assert_eq!(step(&off, H, false, false, false), Step::Skip);
        // Asleep for five hours: one missed run, the next planned from now, not five late runs.
        assert_eq!(
            step(&task(Some(H)), 6 * H + 60_000, false, false, false),
            Step::Missed {
                planned: H,
                next: Some(7 * H)
            }
        );
        // Its specialist busy: it waits, and runs when free even past the late window.
        assert_eq!(step(&task(Some(H)), H, false, false, true), Step::Hold);
        assert_eq!(
            step(&task(Some(H)), H + routines::LATE_MS + 1, false, true, false),
            Step::Run {
                planned: H,
                next: Some(2 * H)
            }
        );
        // No next run yet: planned.
        assert_eq!(step(&task(None), 30, false, false, false), Step::Plan(Some(H)));
    }

    #[test]
    fn a_run_ends_done_failed_or_timed_out_never_answered_for_the_user() {
        assert_eq!(
            outcome(Ok((Delegated::Answered("ok".into()), Some(3))), false),
            (Outcome::Done, None, Some(3))
        );
        assert_eq!(
            outcome(Ok((Delegated::Failed("no engine".into()), None)), false).0,
            Outcome::Failed
        );
        assert_eq!(outcome(Err("busy".into()), false).0, Outcome::Failed);
        // A card nobody answered stopped it: timed out, whatever the turn said after.
        assert_eq!(
            outcome(Ok((Delegated::Answered("partial".into()), Some(3))), true).0,
            Outcome::TimedOut
        );
        assert_eq!(outcome(Ok((Delegated::Stopped, None)), true).0, Outcome::TimedOut);
    }
}
