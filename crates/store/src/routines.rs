//! Scheduled tasks (t3-parity section 5, S3): a specialist, a prompt, a schedule; and each run's
//! history. Local only: nothing of a task or its runs leaves the computer.

use rusqlite::{OptionalExtension, Row, params};
use vults_core::routines::{CARD_WAIT_RANGE, Outcome, Schedule};

use crate::{Error, Store};

/// Migration 40. `species`, `look` and `run_mode` are for the editor's vulture and *continue the
/// last one* (S10); NULL is the specialist's own bird. `full_access` is set only by the user's
/// click on a diff (an unattended run never gets it otherwise).
pub(crate) const TABLE: &str = "
    CREATE TABLE scheduled_tasks (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        profile TEXT NOT NULL,
        prompt TEXT NOT NULL,
        folder TEXT,
        schedule TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        full_access INTEGER NOT NULL DEFAULT 0,
        card_wait_min INTEGER NOT NULL DEFAULT 15,
        species TEXT,
        look TEXT,
        run_mode TEXT NOT NULL DEFAULT 'new',
        anchor_ms INTEGER NOT NULL,
        next_ms INTEGER,
        last_ms INTEGER,
        last_outcome TEXT,
        created_ms INTEGER NOT NULL,
        updated_ms INTEGER NOT NULL
    );
    CREATE TABLE scheduled_runs (
        id INTEGER PRIMARY KEY,
        task INTEGER NOT NULL REFERENCES scheduled_tasks (id) ON DELETE CASCADE,
        planned_ms INTEGER,
        started_ms INTEGER NOT NULL,
        ended_ms INTEGER,
        outcome TEXT NOT NULL,
        detail TEXT,
        conversation INTEGER
    );
    CREATE INDEX scheduled_runs_task ON scheduled_runs (task, started_ms);";

/// Longest name, in characters.
pub const MAX_NAME: usize = 80;
/// Longest prompt, in characters (as a task handed to a specialist).
pub const MAX_PROMPT: usize = 8_000;
/// Longest detail of a run (an error's words), in characters.
pub const MAX_DETAIL: usize = 500;
/// Runs kept per task.
const KEEP_RUNS: i64 = 100;

/// A task as the user wrote it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewTask {
    pub name: String,
    /// The specialist profile that runs it (`custom-3`, or a preset's id).
    pub profile: String,
    pub prompt: String,
    /// None: the specialist's own project.
    pub folder: Option<String>,
    pub schedule: Schedule,
    /// How long a card waits for a person before the run stops, in minutes.
    pub card_wait_min: u32,
    /// Optional species override for the scheduled run's bird; None uses the specialist's bird.
    pub species: Option<String>,
    /// Optional accessory override for the scheduled run's bird; None uses the specialist's look.
    pub look: Option<String>,
    /// `"new"` (each run starts a conversation) or `"continue"` (reuse the previous run's).
    pub run_mode: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Task {
    pub id: i64,
    pub name: String,
    pub profile: String,
    pub prompt: String,
    pub folder: Option<String>,
    pub schedule: Schedule,
    pub enabled: bool,
    pub full_access: bool,
    pub card_wait_min: u32,
    pub species: Option<String>,
    pub look: Option<String>,
    pub run_mode: String,
    pub anchor_ms: i64,
    pub next_ms: Option<i64>,
    pub last_ms: Option<i64>,
    pub last_outcome: Option<Outcome>,
}

/// Which scheduled task created a conversation (S11).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScheduleOrigin {
    pub task_id: i64,
    pub task_name: String,
    pub schedule: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Run {
    pub id: i64,
    pub task: i64,
    pub planned_ms: Option<i64>,
    pub started_ms: i64,
    pub ended_ms: Option<i64>,
    pub outcome: Outcome,
    pub detail: Option<String>,
    pub conversation: Option<i64>,
}

const TASK_COLUMNS: &str = "id, name, profile, prompt, folder, schedule, enabled, full_access,
    card_wait_min, species, look, run_mode, anchor_ms, next_ms, last_ms, last_outcome";

fn task(r: &Row<'_>) -> rusqlite::Result<Task> {
    let schedule: String = r.get(5)?;
    let run_mode: String = r.get(11)?;
    let outcome: Option<String> = r.get(15)?;
    Ok(Task {
        id: r.get(0)?,
        name: r.get(1)?,
        profile: r.get(2)?,
        prompt: r.get(3)?,
        folder: r.get(4)?,
        // Written only through `Schedule::text`: a row that does not read is never due.
        schedule: Schedule::parse(&schedule).unwrap_or(Schedule::EveryHours { hours: 24 }),
        enabled: r.get(6)?,
        full_access: r.get(7)?,
        card_wait_min: r.get(8)?,
        species: r.get(9)?,
        look: r.get(10)?,
        run_mode: if run_mode == "continue" {
            "continue".into()
        } else {
            "new".into()
        },
        anchor_ms: r.get(12)?,
        next_ms: r.get(13)?,
        last_ms: r.get(14)?,
        last_outcome: outcome.as_deref().and_then(Outcome::of),
    })
}

fn run(r: &Row<'_>) -> rusqlite::Result<Run> {
    let outcome: String = r.get(5)?;
    Ok(Run {
        id: r.get(0)?,
        task: r.get(1)?,
        planned_ms: r.get(2)?,
        started_ms: r.get(3)?,
        ended_ms: r.get(4)?,
        outcome: Outcome::of(&outcome).unwrap_or(Outcome::Failed),
        detail: r.get(6)?,
        conversation: r.get(7)?,
    })
}

fn detail(text: Option<&str>) -> Option<String> {
    text.map(|t| {
        vults_core::redact::secrets(t.trim())
            .chars()
            .take(MAX_DETAIL)
            .collect()
    })
    .filter(|t: &String| !t.is_empty())
}

impl NewTask {
    fn check(&self) -> Result<(), Error> {
        let name = self.name.trim();
        if name.is_empty() || name.chars().count() > MAX_NAME {
            return Err(Error::Invalid("A task needs a name of at most 80 characters."));
        }
        let prompt = self.prompt.trim();
        if prompt.is_empty() || prompt.chars().count() > MAX_PROMPT || prompt.contains('\0') {
            return Err(Error::Invalid(
                "A task needs a prompt of at most 8000 characters.",
            ));
        }
        if self.profile.trim().is_empty() {
            return Err(Error::Invalid("A task needs a specialist."));
        }
        if !CARD_WAIT_RANGE.contains(&self.card_wait_min) {
            return Err(Error::Invalid("A card waits from 1 minute to a day."));
        }
        if self.folder.as_ref().is_some_and(|f| f.len() > 4096) {
            return Err(Error::Invalid("That folder path is too long."));
        }
        if !matches!(self.run_mode.as_str(), "new" | "continue") {
            return Err(Error::Invalid(
                "Choose whether each run starts a new conversation or continues the last one.",
            ));
        }
        for v in [self.species.as_deref(), self.look.as_deref()]
            .into_iter()
            .flatten()
        {
            if v.len() > 64 || v.chars().any(char::is_control) {
                return Err(Error::Invalid("Choose an available species and accessory."));
            }
        }
        Ok(())
    }
}

fn clean_opt(s: Option<&str>) -> Option<&str> {
    s.map(str::trim).filter(|v| !v.is_empty())
}

impl Store {
    /// A new task, enabled, its first run planned at `next_ms`. Full access is never set here.
    pub fn scheduled_task_add(&mut self, task: &NewTask, now_ms: i64, next_ms: i64) -> Result<i64, Error> {
        task.check()?;
        self.conn.execute(
            "INSERT INTO scheduled_tasks (name, profile, prompt, folder, schedule, card_wait_min,
                species, look, run_mode, anchor_ms, next_ms, created_ms, updated_ms)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?10, ?10)",
            params![
                task.name.trim(),
                task.profile.trim(),
                task.prompt.trim(),
                clean_opt(task.folder.as_deref()),
                task.schedule.text(),
                task.card_wait_min,
                clean_opt(task.species.as_deref()),
                clean_opt(task.look.as_deref()),
                task.run_mode,
                now_ms,
                next_ms
            ],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    /// Updates a task's settings. Resets `full_access` to off if the specialist changed; never turns
    /// `full_access` on here.
    pub fn scheduled_task_update(
        &mut self,
        id: i64,
        task: &NewTask,
        now_ms: i64,
        next_ms: Option<i64>,
    ) -> Result<bool, Error> {
        task.check()?;
        Ok(self.conn.execute(
            "UPDATE scheduled_tasks
             SET name = ?2,
                 profile = ?3,
                 prompt = ?4,
                 folder = ?5,
                 schedule = ?6,
                 card_wait_min = ?7,
                 species = ?8,
                 look = ?9,
                 run_mode = ?10,
                 full_access = CASE WHEN profile != ?3 THEN 0 ELSE full_access END,
                 anchor_ms = ?11,
                 next_ms = CASE WHEN enabled = 1 THEN ?12 ELSE NULL END,
                 updated_ms = ?11
             WHERE id = ?1",
            params![
                id,
                task.name.trim(),
                task.profile.trim(),
                task.prompt.trim(),
                clean_opt(task.folder.as_deref()),
                task.schedule.text(),
                task.card_wait_min,
                clean_opt(task.species.as_deref()),
                clean_opt(task.look.as_deref()),
                task.run_mode,
                now_ms,
                next_ms,
            ],
        )? == 1)
    }

    /// Every task, by name.
    pub fn scheduled_tasks(&self) -> Result<Vec<Task>, Error> {
        let mut q = self.conn.prepare(&format!(
            "SELECT {TASK_COLUMNS} FROM scheduled_tasks ORDER BY name COLLATE NOCASE, id"
        ))?;
        let rows = q.query_map([], task)?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    pub fn scheduled_task(&self, id: i64) -> Result<Option<Task>, Error> {
        Ok(self
            .conn
            .query_row(
                &format!("SELECT {TASK_COLUMNS} FROM scheduled_tasks WHERE id = ?1"),
                [id],
                task,
            )
            .optional()?)
    }

    /// On or off; on, its next run is planned again (from now, so nothing runs late).
    pub fn scheduled_task_enable(
        &mut self,
        id: i64,
        on: bool,
        next_ms: Option<i64>,
        now_ms: i64,
    ) -> Result<bool, Error> {
        Ok(self.conn.execute(
            "UPDATE scheduled_tasks SET enabled = ?2, next_ms = ?3, updated_ms = ?4 WHERE id = ?1",
            params![id, on, next_ms, now_ms],
        )? == 1)
    }

    /// The next run planned.
    pub fn scheduled_task_plan(&mut self, id: i64, next_ms: Option<i64>) -> Result<(), Error> {
        self.conn.execute(
            "UPDATE scheduled_tasks SET next_ms = ?2 WHERE id = ?1",
            params![id, next_ms],
        )?;
        Ok(())
    }

    /// Full access for this task's unattended runs: only after the user saw it as a diff and
    /// clicked (the app's command checks that); the specialist must have it too for it to count.
    pub fn scheduled_task_full_access(&mut self, id: i64, on: bool, now_ms: i64) -> Result<bool, Error> {
        Ok(self.conn.execute(
            "UPDATE scheduled_tasks SET full_access = ?2, updated_ms = ?3 WHERE id = ?1",
            params![id, on, now_ms],
        )? == 1)
    }

    /// The task and its runs.
    pub fn scheduled_task_delete(&mut self, id: i64) -> Result<bool, Error> {
        Ok(self
            .conn
            .execute("DELETE FROM scheduled_tasks WHERE id = ?1", [id])?
            == 1)
    }

    /// A run starts: its row, and the task's last run.
    pub fn scheduled_run_start(
        &mut self,
        task: i64,
        planned_ms: Option<i64>,
        now_ms: i64,
    ) -> Result<i64, Error> {
        self.scheduled_run_record(task, planned_ms, now_ms, Outcome::Running, None)
    }

    /// A run that ended at once (missed, refused) or one starting (running): its row, the task's
    /// last run, and only the latest runs kept.
    pub fn scheduled_run_record(
        &mut self,
        task: i64,
        planned_ms: Option<i64>,
        now_ms: i64,
        outcome: Outcome,
        text: Option<&str>,
    ) -> Result<i64, Error> {
        let tx = self.conn.transaction()?;
        let ended = (outcome != Outcome::Running).then_some(now_ms);
        tx.execute(
            "INSERT INTO scheduled_runs (task, planned_ms, started_ms, ended_ms, outcome, detail)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![task, planned_ms, now_ms, ended, outcome.id(), detail(text)],
        )?;
        let id = tx.last_insert_rowid();
        tx.execute(
            "UPDATE scheduled_tasks SET last_ms = ?2, last_outcome = ?3 WHERE id = ?1",
            params![task, now_ms, outcome.id()],
        )?;
        tx.execute(
            "DELETE FROM scheduled_runs WHERE task = ?1 AND id NOT IN
                (SELECT id FROM scheduled_runs WHERE task = ?1 ORDER BY started_ms DESC, id DESC LIMIT ?2)",
            params![task, KEEP_RUNS],
        )?;
        tx.commit()?;
        Ok(id)
    }

    /// Binds a running run's conversation id as soon as it is known so open windows see its
    /// *Scheduled* origin immediately.
    pub fn scheduled_run_conversation(&mut self, run: i64, conversation: i64) -> Result<(), Error> {
        self.conn.execute(
            "UPDATE scheduled_runs SET conversation = ?2 WHERE id = ?1",
            params![run, conversation],
        )?;
        Ok(())
    }

    /// A run ended: how, why (redacted, cut) and its conversation.
    pub fn scheduled_run_end(
        &mut self,
        run: i64,
        now_ms: i64,
        outcome: Outcome,
        text: Option<&str>,
        conversation: Option<i64>,
    ) -> Result<(), Error> {
        let tx = self.conn.transaction()?;
        tx.execute(
            "UPDATE scheduled_runs SET ended_ms = ?2, outcome = ?3, detail = ?4, conversation = ?5
             WHERE id = ?1",
            params![run, now_ms, outcome.id(), detail(text), conversation],
        )?;
        tx.execute(
            "UPDATE scheduled_tasks SET last_outcome = ?2
             WHERE id = (SELECT task FROM scheduled_runs WHERE id = ?1)",
            params![run, outcome.id()],
        )?;
        tx.commit()?;
        Ok(())
    }

    /// A task's latest runs, newest first.
    pub fn scheduled_runs(&self, task: i64, limit: usize) -> Result<Vec<Run>, Error> {
        let mut q = self.conn.prepare(
            "SELECT id, task, planned_ms, started_ms, ended_ms, outcome, detail, conversation
             FROM scheduled_runs WHERE task = ?1 ORDER BY started_ms DESC, id DESC LIMIT ?2",
        )?;
        let rows = q.query_map(params![task, i64::try_from(limit).unwrap_or(i64::MAX)], run)?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// At start: runs left *running* by a Vults that quit or crashed end as failed. How many.
    pub fn scheduled_runs_recover(&mut self, now_ms: i64, why: &str) -> Result<usize, Error> {
        let tx = self.conn.transaction()?;
        tx.execute(
            "UPDATE scheduled_tasks SET last_outcome = 'failed'
             WHERE id IN (SELECT task FROM scheduled_runs WHERE outcome = 'running')",
            [],
        )?;
        let n = tx.execute(
            "UPDATE scheduled_runs SET outcome = 'failed', ended_ms = ?1, detail = ?2
             WHERE outcome = 'running'",
            params![now_ms, detail(Some(why))],
        )?;
        tx.commit()?;
        Ok(n)
    }

    /// The scheduled task that sent `conversation`, if any.
    pub fn conversation_schedule_origin(&self, conversation: i64) -> Result<Option<ScheduleOrigin>, Error> {
        Ok(self
            .conn
            .query_row(
                "SELECT t.id, t.name, t.schedule
                 FROM scheduled_runs r
                 JOIN scheduled_tasks t ON t.id = r.task
                 WHERE r.conversation = ?1
                 ORDER BY r.id DESC
                 LIMIT 1",
                [conversation],
                |r| {
                    Ok(ScheduleOrigin {
                        task_id: r.get(0)?,
                        task_name: r.get(1)?,
                        schedule: r.get(2)?,
                    })
                },
            )
            .optional()?)
    }

    /// Every conversation created by a scheduled task, mapped by conversation id.
    pub fn scheduled_conversation_origins(
        &self,
    ) -> Result<std::collections::HashMap<i64, ScheduleOrigin>, Error> {
        let mut q = self.conn.prepare(
            "SELECT r.conversation, t.id, t.name, t.schedule
             FROM scheduled_runs r
             JOIN scheduled_tasks t ON t.id = r.task
             WHERE r.conversation IS NOT NULL
             ORDER BY r.id ASC",
        )?;
        let rows = q.query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                ScheduleOrigin {
                    task_id: r.get(1)?,
                    task_name: r.get(2)?,
                    schedule: r.get(3)?,
                },
            ))
        })?;
        let mut out = std::collections::HashMap::new();
        for row in rows {
            let (id, origin) = row?;
            out.insert(id, origin);
        }
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    fn new(name: &str) -> NewTask {
        NewTask {
            name: name.into(),
            profile: "custom-1".into(),
            prompt: "Review today's changes.".into(),
            folder: Some("/home/me/vults".into()),
            schedule: Schedule::Daily { minute: 18 * 60 },
            card_wait_min: 15,
            species: None,
            look: None,
            run_mode: "new".into(),
        }
    }

    #[test]
    fn a_task_is_kept_checked_and_never_starts_with_full_access() {
        let mut s = Store::open(&crate::temp("routines-tasks")).unwrap();
        let id = s
            .scheduled_task_add(&new("  Daily review "), 1_000, 5_000)
            .unwrap();
        let t = s.scheduled_task(id).unwrap().unwrap();
        assert_eq!(t.name, "Daily review");
        assert_eq!(t.schedule, Schedule::Daily { minute: 18 * 60 });
        assert!(t.enabled);
        assert!(!t.full_access, "full access only by a click on its diff");
        assert_eq!(
            (t.anchor_ms, t.next_ms, t.last_outcome),
            (1_000, Some(5_000), None)
        );
        // Bad input never reaches the table.
        for bad in [
            NewTask {
                name: " ".into(),
                ..new("x")
            },
            NewTask {
                prompt: "y".repeat(MAX_PROMPT + 1),
                ..new("x")
            },
            NewTask {
                profile: "".into(),
                ..new("x")
            },
            NewTask {
                card_wait_min: 0,
                ..new("x")
            },
        ] {
            assert!(s.scheduled_task_add(&bad, 1, 2).is_err());
        }
        assert_eq!(s.scheduled_tasks().unwrap().len(), 1);
        assert!(s.scheduled_task_enable(id, false, None, 2_000).unwrap());
        let t = s.scheduled_task(id).unwrap().unwrap();
        assert!(!t.enabled && t.next_ms.is_none());
        assert!(s.scheduled_task_full_access(id, true, 3_000).unwrap());
        assert!(s.scheduled_task(id).unwrap().unwrap().full_access);
    }

    #[test]
    fn runs_keep_their_outcome_cut_and_a_crash_leaves_none_running() {
        let mut s = Store::open(&crate::temp("routines-runs")).unwrap();
        let id = s.scheduled_task_add(&new("Review"), 1_000, 5_000).unwrap();
        s.scheduled_run_record(id, Some(5_000), 9_000, Outcome::Missed, None)
            .unwrap();
        let run = s.scheduled_run_start(id, Some(10_000), 10_001).unwrap();
        assert_eq!(
            s.scheduled_task(id).unwrap().unwrap().last_outcome,
            Some(Outcome::Running)
        );
        let long = "e".repeat(MAX_DETAIL + 100);
        s.scheduled_run_end(run, 20_000, Outcome::Failed, Some(&long), Some(7))
            .unwrap();
        let runs = s.scheduled_runs(id, 10).unwrap();
        assert_eq!(runs.len(), 2);
        assert_eq!(runs[0].outcome, Outcome::Failed);
        assert_eq!(runs[0].detail.as_ref().map(String::len), Some(MAX_DETAIL));
        assert_eq!(runs[0].conversation, Some(7));
        assert_eq!(runs[1].outcome, Outcome::Missed);
        assert_eq!(
            s.scheduled_task(id).unwrap().unwrap().last_outcome,
            Some(Outcome::Failed)
        );
        // A run left running by a crash ends as failed at the next start.
        s.scheduled_run_start(id, None, 30_000).unwrap();
        assert_eq!(
            s.scheduled_runs_recover(40_000, "Vults closed during the run.")
                .unwrap(),
            1
        );
        let runs = s.scheduled_runs(id, 1).unwrap();
        assert_eq!(
            (runs[0].outcome, runs[0].ended_ms),
            (Outcome::Failed, Some(40_000))
        );
        assert_eq!(s.scheduled_runs_recover(50_000, "x").unwrap(), 0);
        // Deleting the task takes its runs.
        assert!(s.scheduled_task_delete(id).unwrap());
        assert!(s.scheduled_runs(id, 10).unwrap().is_empty());
    }

    #[test]
    fn only_the_latest_runs_are_kept() {
        let mut s = Store::open(&crate::temp("routines-keep")).unwrap();
        let id = s.scheduled_task_add(&new("Review"), 1, 2).unwrap();
        for i in 0..(KEEP_RUNS + 5) {
            s.scheduled_run_record(id, None, i, Outcome::Done, None).unwrap();
        }
        let runs = s.scheduled_runs(id, 1_000).unwrap();
        assert_eq!(runs.len() as i64, KEEP_RUNS);
        assert_eq!(runs[0].started_ms, KEEP_RUNS + 4);
    }

    #[test]
    fn update_preserves_or_resets_full_access_and_links_conversation_origin() {
        let mut s = Store::open(&crate::temp("routines-update-origin")).unwrap();
        let id = s
            .scheduled_task_add(
                &NewTask {
                    species: Some("papa".into()),
                    look: Some("crown".into()),
                    run_mode: "continue".into(),
                    ..new("Morning check")
                },
                1_000,
                5_000,
            )
            .unwrap();
        let t = s.scheduled_task(id).unwrap().unwrap();
        assert_eq!(t.species.as_deref(), Some("papa"));
        assert_eq!(t.look.as_deref(), Some("crown"));
        assert_eq!(t.run_mode, "continue");

        s.scheduled_task_full_access(id, true, 2_000).unwrap();
        // Same specialist keeps full_access; editing updates schedule, vulture and prompt.
        let same_profile = NewTask {
            name: "Morning check 2".into(),
            species: Some("aura".into()),
            look: None,
            run_mode: "new".into(),
            card_wait_min: 30,
            ..new("Morning check")
        };
        assert!(
            s.scheduled_task_update(id, &same_profile, 3_000, Some(9_000))
                .unwrap()
        );
        let t = s.scheduled_task(id).unwrap().unwrap();
        assert!(t.full_access);
        assert_eq!(t.name, "Morning check 2");
        assert_eq!(t.species.as_deref(), Some("aura"));
        assert_eq!(t.look, None);
        assert_eq!(t.run_mode, "new");
        assert_eq!(t.card_wait_min, 30);
        assert_eq!(t.next_ms, Some(9_000));

        // Changing specialist resets full_access to false.
        let other_profile = NewTask {
            profile: "custom-2".into(),
            ..same_profile
        };
        assert!(
            s.scheduled_task_update(id, &other_profile, 4_000, Some(10_000))
                .unwrap()
        );
        assert!(!s.scheduled_task(id).unwrap().unwrap().full_access);

        // Conversation origin joins scheduled_runs and scheduled_tasks.
        let run = s.scheduled_run_start(id, Some(10_000), 10_001).unwrap();
        s.scheduled_run_conversation(run, 42).unwrap();
        s.scheduled_run_end(run, 10_500, Outcome::Done, None, Some(42))
            .unwrap();
        let origin = s.conversation_schedule_origin(42).unwrap().unwrap();
        assert_eq!(
            origin,
            ScheduleOrigin {
                task_id: id,
                task_name: "Morning check 2".into(),
                schedule: "daily 18:00".into(),
            }
        );
        assert_eq!(
            s.scheduled_conversation_origins().unwrap().get(&42),
            Some(&origin)
        );
        assert_eq!(s.conversation_schedule_origin(999).unwrap(), None);
    }
}
