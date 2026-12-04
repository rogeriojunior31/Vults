//! Durable storage for typed agent assignments and restart recovery.

use rusqlite::{OptionalExtension, Row, params, types::Type};
use vults_core::assignments::{
    AssignmentLifecycle, AssignmentMode, AssignmentOutcome, AssignmentRecord, TurnEvidence,
};

use crate::{Error, Store};

/// Migration 42: typed assignment records and restart-recovery indexes.
pub(crate) const TABLE: &str = "
    CREATE TABLE assignments (
        id TEXT PRIMARY KEY,
        parent_id TEXT,
        caller TEXT NOT NULL,
        assignee TEXT NOT NULL,
        mode TEXT NOT NULL,
        task TEXT NOT NULL,
        done_when TEXT,
        lifecycle TEXT NOT NULL,
        outcome TEXT,
        commands_run TEXT NOT NULL DEFAULT '[]',
        files_changed TEXT NOT NULL DEFAULT '[]',
        tool_errors TEXT NOT NULL DEFAULT '[]',
        outward_writes INTEGER NOT NULL DEFAULT 0,
        depth INTEGER NOT NULL DEFAULT 0,
        consecutive_failures INTEGER NOT NULL DEFAULT 0,
        no_progress_turns INTEGER NOT NULL DEFAULT 0,
        same_error_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_unix INTEGER NOT NULL,
        updated_unix INTEGER NOT NULL,
        started_mono_secs INTEGER NOT NULL
    );
    CREATE INDEX assignments_caller ON assignments (caller, created_unix);
    CREATE INDEX assignments_recoverable ON assignments (lifecycle, outward_writes, created_unix);";

const COLUMNS: &str = "id, parent_id, caller, assignee, mode, task, done_when, lifecycle, outcome,
    commands_run, files_changed, tool_errors, outward_writes, depth, consecutive_failures,
    no_progress_turns, same_error_count, last_error, created_unix, updated_unix, started_mono_secs";

fn encode_list(items: &[String]) -> Result<String, Error> {
    serde_json::to_string(items).map_err(|_| Error::Invalid("cannot serialize assignment list"))
}

fn decode_list(col: usize, raw: String) -> rusqlite::Result<Vec<String>> {
    serde_json::from_str(&raw)
        .map_err(|e| rusqlite::Error::FromSqlConversionFailure(col, Type::Text, Box::new(e)))
}

fn parse_enum<T>(col: usize, raw: String, parser: fn(&str) -> Option<T>, what: &str) -> rusqlite::Result<T> {
    parser(&raw).ok_or_else(|| {
        rusqlite::Error::FromSqlConversionFailure(
            col,
            Type::Text,
            format!("invalid {what}: {raw}").into(),
        )
    })
}

fn row_to_record(r: &Row<'_>) -> rusqlite::Result<AssignmentRecord> {
    let mode_raw: String = r.get(4)?;
    let lifecycle_raw: String = r.get(7)?;
    let outcome_raw: Option<String> = r.get(8)?;
    let commands_raw: String = r.get(9)?;
    let files_raw: String = r.get(10)?;
    let errors_raw: String = r.get(11)?;
    let outward: i64 = r.get(12)?;

    let mode = parse_enum(4, mode_raw, AssignmentMode::parse, "mode")?;
    let lifecycle = parse_enum(7, lifecycle_raw, AssignmentLifecycle::parse, "lifecycle")?;
    let outcome = outcome_raw
        .map(|s| parse_enum(8, s, AssignmentOutcome::parse, "outcome"))
        .transpose()?;

    Ok(AssignmentRecord {
        id: r.get(0)?,
        parent_id: r.get(1)?,
        caller: r.get(2)?,
        assignee: r.get(3)?,
        mode,
        task: r.get(5)?,
        done_when: r.get(6)?,
        lifecycle,
        outcome,
        evidence: TurnEvidence {
            commands_run: decode_list(9, commands_raw)?,
            files_changed: decode_list(10, files_raw)?,
            tool_errors: decode_list(11, errors_raw)?,
            outward_writes: outward != 0,
        },
        depth: u8::try_from(r.get::<_, i64>(13)?).unwrap_or(u8::MAX),
        consecutive_failures: u8::try_from(r.get::<_, i64>(14)?).unwrap_or(u8::MAX),
        no_progress_turns: u8::try_from(r.get::<_, i64>(15)?).unwrap_or(u8::MAX),
        same_error_count: u8::try_from(r.get::<_, i64>(16)?).unwrap_or(u8::MAX),
        last_error: r.get(17)?,
        created_unix: r.get(18)?,
        updated_unix: r.get(19)?,
        started_mono_secs: u64::try_from(r.get::<_, i64>(20)?).unwrap_or(0),
    })
}

impl Store {
    /// Inserts a new assignment record.
    pub fn assignment_insert(&mut self, record: &AssignmentRecord) -> Result<(), Error> {
        if record.id.trim().is_empty() {
            return Err(Error::Invalid("assignment id must not be empty"));
        }
        let commands = encode_list(&record.evidence.commands_run)?;
        let files = encode_list(&record.evidence.files_changed)?;
        let errors = encode_list(&record.evidence.tool_errors)?;
        self.conn.execute(
            &format!("INSERT INTO assignments ({COLUMNS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21)"),
            params![
                record.id,
                record.parent_id,
                record.caller,
                record.assignee,
                record.mode.as_str(),
                record.task,
                record.done_when,
                record.lifecycle.as_str(),
                record.outcome.map(AssignmentOutcome::as_str),
                commands,
                files,
                errors,
                i64::from(record.evidence.outward_writes),
                i64::from(record.depth),
                i64::from(record.consecutive_failures),
                i64::from(record.no_progress_turns),
                i64::from(record.same_error_count),
                record.last_error,
                record.created_unix,
                record.updated_unix,
                i64::try_from(record.started_mono_secs).unwrap_or(i64::MAX),
            ],
        )?;
        Ok(())
    }

    /// Fetches a single assignment record by id.
    pub fn assignment_get(&self, id: &str) -> Result<Option<AssignmentRecord>, Error> {
        self.conn
            .query_row(
                &format!("SELECT {COLUMNS} FROM assignments WHERE id = ?1"),
                [id],
                row_to_record,
            )
            .optional()
            .map_err(Into::into)
    }

    /// Updates mutable lifecycle, outcome, evidence, and guardrail counters for an assignment.
    pub fn assignment_update_state(&mut self, record: &AssignmentRecord) -> Result<(), Error> {
        let commands = encode_list(&record.evidence.commands_run)?;
        let files = encode_list(&record.evidence.files_changed)?;
        let errors = encode_list(&record.evidence.tool_errors)?;
        let changed = self.conn.execute(
            "UPDATE assignments
             SET lifecycle = ?2,
                 outcome = ?3,
                 commands_run = ?4,
                 files_changed = ?5,
                 tool_errors = ?6,
                 outward_writes = ?7,
                 consecutive_failures = ?8,
                 no_progress_turns = ?9,
                 same_error_count = ?10,
                 last_error = ?11,
                 updated_unix = ?12
             WHERE id = ?1",
            params![
                record.id,
                record.lifecycle.as_str(),
                record.outcome.map(AssignmentOutcome::as_str),
                commands,
                files,
                errors,
                i64::from(record.evidence.outward_writes),
                i64::from(record.consecutive_failures),
                i64::from(record.no_progress_turns),
                i64::from(record.same_error_count),
                record.last_error,
                record.updated_unix,
            ],
        )?;
        if changed == 0 {
            return Err(Error::Invalid("assignment not found"));
        }
        Ok(())
    }

    /// Lists all assignments initiated by `caller`, oldest first.
    pub fn assignments_for_caller(&self, caller: &str) -> Result<Vec<AssignmentRecord>, Error> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {COLUMNS} FROM assignments WHERE caller = ?1 ORDER BY created_unix ASC, id ASC"
        ))?;
        let rows = stmt.query_map([caller], row_to_record)?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// Lists active assignments that have not performed outward writes and may replay after restart.
    pub fn assignments_recoverable_after_restart(&self) -> Result<Vec<AssignmentRecord>, Error> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {COLUMNS}
             FROM assignments
             WHERE lifecycle IN ('queued', 'running', 'waiting', 'needs_input')
               AND outward_writes = 0
             ORDER BY created_unix ASC, id ASC"
        ))?;
        let rows = stmt.query_map([], row_to_record)?;
        let mut out = Vec::new();
        for row in rows {
            let rec = row?;
            if rec.lifecycle.is_active() && rec.evidence.may_replay_after_restart() {
                out.push(rec);
            }
        }
        Ok(out)
    }
}

/// Inserts an assignment record via [`Store::assignment_insert`].
pub fn insert(store: &mut Store, record: &AssignmentRecord) -> Result<(), Error> {
    store.assignment_insert(record)
}

/// Reads an assignment record via [`Store::assignment_get`].
pub fn get(store: &Store, id: &str) -> Result<Option<AssignmentRecord>, Error> {
    store.assignment_get(id)
}

/// Updates an assignment record via [`Store::assignment_update_state`].
pub fn update_state(store: &mut Store, record: &AssignmentRecord) -> Result<(), Error> {
    store.assignment_update_state(record)
}

/// Lists assignments for a caller via [`Store::assignments_for_caller`].
pub fn list_for_caller(store: &Store, caller: &str) -> Result<Vec<AssignmentRecord>, Error> {
    store.assignments_for_caller(caller)
}

/// Lists recoverable assignments via [`Store::assignments_recoverable_after_restart`].
pub fn recoverable_after_restart(store: &Store) -> Result<Vec<AssignmentRecord>, Error> {
    store.assignments_recoverable_after_restart()
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    fn sample(id: &str, caller: &str, assignee: &str, created_unix: i64) -> AssignmentRecord {
        AssignmentRecord::new(
            id,
            None,
            caller,
            assignee,
            AssignmentMode::Work,
            "Audit module",
            Some("Report ready".into()),
            1,
            created_unix,
            42,
        )
    }

    #[test]
    fn crud_round_trip_and_caller_listing() {
        let mut store = Store::open(&crate::temp("assignments-crud")).unwrap();
        let mut rec1 = sample("a-1", "zeca", "reviewer", 100);
        let rec2 = sample("a-2", "zeca", "docs", 200);
        let rec3 = sample("a-3", "other", "reviewer", 300);

        insert(&mut store, &rec1).unwrap();
        insert(&mut store, &rec2).unwrap();
        insert(&mut store, &rec3).unwrap();

        assert_eq!(get(&store, "a-1").unwrap(), Some(rec1.clone()));
        assert_eq!(get(&store, "missing").unwrap(), None);

        rec1.transition(AssignmentLifecycle::Running, None, 105).unwrap();
        let mut turn = TurnEvidence::default();
        turn.record_command("cargo test");
        turn.record_file_change("crates/core/src/lib.rs");
        rec1.record_turn(&turn, Some("warning treated as error"), 106)
            .unwrap();
        update_state(&mut store, &rec1).unwrap();

        let loaded = get(&store, "a-1").unwrap().unwrap();
        assert_eq!(loaded, rec1);

        let for_zeca = list_for_caller(&store, "zeca").unwrap();
        assert_eq!(
            for_zeca.iter().map(|r| r.id.as_str()).collect::<Vec<_>>(),
            ["a-1", "a-2"]
        );
    }

    #[test]
    fn recoverable_after_restart_excludes_outward_writes_and_terminal_rows() {
        let mut store = Store::open(&crate::temp("assignments-recover")).unwrap();

        // Active without outward writes -> recoverable.
        let mut r_queued = sample("r-queued", "zeca", "reviewer", 10);
        r_queued.evidence.record_command("rg -n foo");

        let mut r_waiting = sample("r-waiting", "zeca", "docs", 20);
        r_waiting
            .transition(AssignmentLifecycle::Running, None, 21)
            .unwrap();
        r_waiting
            .transition(AssignmentLifecycle::Waiting, None, 22)
            .unwrap();

        // Active WITH outward_writes -> MUST be excluded.
        let mut r_outward = sample("r-outward", "zeca", "deployer", 30);
        r_outward
            .transition(AssignmentLifecycle::Running, None, 31)
            .unwrap();
        r_outward.evidence.mark_outward_write();

        // Terminal without outward_writes -> excluded.
        let mut r_done = sample("r-done", "zeca", "reviewer", 40);
        r_done
            .transition(AssignmentLifecycle::Running, None, 41)
            .unwrap();
        r_done
            .transition(
                AssignmentLifecycle::Completed,
                Some(AssignmentOutcome::Done),
                42,
            )
            .unwrap();

        for rec in [&r_queued, &r_waiting, &r_outward, &r_done] {
            insert(&mut store, rec).unwrap();
        }

        let recoverable = recoverable_after_restart(&store).unwrap();
        assert_eq!(
            recoverable.iter().map(|r| r.id.as_str()).collect::<Vec<_>>(),
            ["r-queued", "r-waiting"]
        );

        // Once r_waiting performs an outward write, it is no longer recoverable.
        r_waiting.evidence.mark_outward_write();
        update_state(&mut store, &r_waiting).unwrap();
        let recoverable_after = recoverable_after_restart(&store).unwrap();
        assert_eq!(
            recoverable_after
                .iter()
                .map(|r| r.id.as_str())
                .collect::<Vec<_>>(),
            ["r-queued"]
        );
    }

    #[test]
    fn updating_missing_assignment_returns_error() {
        let mut store = Store::open(&crate::temp("assignments-missing")).unwrap();
        let rec = sample("does-not-exist", "zeca", "reviewer", 1);
        assert!(matches!(
            update_state(&mut store, &rec),
            Err(Error::Invalid(_))
        ));
    }
}
