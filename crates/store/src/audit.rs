//! The audit log (ADR 0002): every answer to a card, by whom, and every
//! agent config the installer wrote. Append-only: the database itself refuses to change a row, or
//! to delete one younger than [`KEEP_DAYS`].

use rusqlite::{OptionalExtension, TransactionBehavior, params};
use vults_core::audit::Audit;

use crate::{Error, Store};

pub const KEEP_DAYS: i64 = 90;

/// Migration 2: the table and its two guards (90 is [`KEEP_DAYS`]). Shipped: never edit it.
pub(crate) const TABLE: &str = "
    CREATE TABLE audit (
        id INTEGER PRIMARY KEY,
        at INTEGER NOT NULL,
        actor TEXT NOT NULL,
        act TEXT NOT NULL,
        agent TEXT NOT NULL,
        project TEXT NOT NULL,
        tool TEXT NOT NULL,
        target TEXT NOT NULL
    );
    CREATE INDEX audit_at ON audit (at);
    CREATE TRIGGER audit_never_changes BEFORE UPDATE ON audit
    BEGIN
        SELECT RAISE(ABORT, 'the audit log is append-only');
    END;
    CREATE TRIGGER audit_keeps_90_days BEFORE DELETE ON audit
    WHEN old.at > CAST(strftime('%s', 'now') AS INTEGER) - 90 * 86400
    BEGIN
        SELECT RAISE(ABORT, 'audit rows are kept 90 days');
    END;";

/// Migration 13: which policy answered, by its consent; empty for every other actor. Shipped:
/// never edit it.
pub(crate) const CONSENT: &str = "ALTER TABLE audit ADD COLUMN consent INTEGER;";

/// A row as read back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Line {
    /// Unix seconds.
    pub at: i64,
    pub actor: String,
    pub act: String,
    pub agent: String,
    pub project: String,
    pub tool: String,
    pub target: String,
    pub consent: Option<i64>,
    /// Where the answered call ran: `local`, or `wsl:<distro name>` (migration 37).
    pub machine: String,
}

pub(crate) fn insert_audit(conn: &rusqlite::Connection, at: i64, a: &Audit) -> Result<(), Error> {
    conn.execute(
        // Never later than the database's own clock: a line from a clock run ahead would
        // otherwise be guarded, and kept, for years.
        "INSERT INTO audit (at, actor, act, agent, project, tool, target, consent, machine)
             VALUES (MIN(?1, CAST(strftime('%s', 'now') AS INTEGER)), ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            at,
            a.actor.name(),
            a.act.name(),
            a.agent,
            a.project,
            a.tool,
            a.target,
            a.consent,
            a.machine.to_string()
        ],
    )?;
    Ok(())
}

/// The audit lines that are GitHub control receipts (`reserve_github_control`).
const RECEIPTS: &str = "act='external-write' AND tool IN ('github_actions_rerun_failed','github_actions_rerun_run','github_actions_rerun_job','github_actions_cancel','github_pull_request_merge','github_pull_request_delete_branch','github_issue_create')
        AND json_extract(CASE WHEN json_valid(target) THEN target ELSE '{}' END,'$.receipt')=1";

/// Every receipt outcome blocks a new control except a definite refusal or a reread that found
/// nothing (`reconcile_github_control`).
fn blocks(outcome: &str) -> bool {
    !matches!(outcome, "rejected" | "reconciled_absent")
}

fn last_github_control_outcome(conn: &rusqlite::Connection, key: &str) -> Result<Option<String>, Error> {
    Ok(conn
        .query_row(
            &format!(
                "SELECT json_extract(target,'$.outcome') FROM audit
        WHERE {RECEIPTS}
        AND json_extract(CASE WHEN json_valid(target) THEN target ELSE '{{}}' END,'$.controlKey')=?1
        ORDER BY id DESC LIMIT 1"
            ),
            params![key],
            |row| row.get(0),
        )
        .optional()?)
}

impl Store {
    /// One more line, at `at` (Unix seconds).
    pub fn append_audit(&mut self, at: i64, a: &Audit) -> Result<(), Error> {
        insert_audit(&self.conn, at, a)
    }

    /// A durable GitHub-control reservation is an execution receipt, never a permission decision.
    pub fn reserve_github_control(&mut self, at: i64, a: &Audit) -> Result<bool, Error> {
        let value: serde_json::Value =
            serde_json::from_str(&a.target).map_err(|_| Error::Invalid("Invalid GitHub control receipt."))?;
        let key = value["controlKey"]
            .as_str()
            .filter(|key| !key.is_empty() && key.len() <= 512)
            .ok_or(Error::Invalid("Invalid GitHub control key."))?;
        if a.actor != vults_core::audit::Actor::System
            || a.act != vults_core::audit::Act::ExternalWrite
            || value["receipt"] != true
            || value["outcome"] != "reserved"
            || !matches!(
                a.tool.as_str(),
                "github_actions_rerun_failed"
                    | "github_actions_rerun_run"
                    | "github_actions_rerun_job"
                    | "github_actions_cancel"
                    | "github_pull_request_merge"
                    | "github_pull_request_delete_branch"
                    | "github_issue_create"
            )
        {
            return Err(Error::Invalid("Invalid GitHub control reservation."));
        }
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if last_github_control_outcome(&tx, key)?.is_some_and(|outcome| blocks(&outcome)) {
            return Ok(false);
        }
        insert_audit(&tx, at, a)?;
        tx.commit()?;
        Ok(true)
    }

    pub fn github_control_blocked(&self, key: &str) -> Result<bool, Error> {
        Ok(last_github_control_outcome(&self.conn, key)?.is_some_and(|outcome| blocks(&outcome)))
    }

    /// After an outcome nobody could confirm, the app reread GitHub (its `prepare` passed: the run
    /// attempt, the open pull request or the branch is exactly as before the write) and may let a
    /// new control through. Only an `uncertain` receipt, or a `reserved` one a killed process left,
    /// at least `quiet` seconds old: GitHub needs time to show an accepted write. `line` records
    /// it (`reconciled_absent`). True when the key is free now.
    pub fn reconcile_github_control(
        &mut self,
        key: &str,
        now: i64,
        quiet: i64,
        line: &Audit,
    ) -> Result<bool, Error> {
        let value: serde_json::Value = serde_json::from_str(&line.target)
            .map_err(|_| Error::Invalid("Invalid GitHub control receipt."))?;
        if value["controlKey"] != key || value["receipt"] != true || value["outcome"] != "reconciled_absent" {
            return Err(Error::Invalid("Invalid GitHub control reconciliation."));
        }
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let last: Option<(String, i64)> = tx
            .query_row(
                &format!(
                    "SELECT json_extract(target,'$.outcome'), at FROM audit WHERE {RECEIPTS}
                     AND json_extract(CASE WHEN json_valid(target) THEN target ELSE '{{}}' END,'$.controlKey')=?1
                     ORDER BY id DESC LIMIT 1"
                ),
                params![key],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?;
        let free = match last {
            None => true,
            Some((outcome, _)) if !blocks(&outcome) => true,
            Some((outcome, at))
                if matches!(outcome.as_str(), "uncertain" | "reserved")
                    && now.saturating_sub(at) >= quiet =>
            {
                insert_audit(&tx, now, line)?;
                true
            }
            Some(_) => false,
        };
        tx.commit()?;
        Ok(free)
    }

    /// The newest `limit` lines, newest first.
    pub fn audit(&self, limit: u32) -> Result<Vec<Line>, Error> {
        let mut stmt = self.conn.prepare(
            "SELECT at, actor, act, agent, project, tool, target, consent, machine FROM audit
             ORDER BY at DESC, id DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map([limit], |r| {
            Ok(Line {
                at: r.get(0)?,
                actor: r.get(1)?,
                act: r.get(2)?,
                agent: r.get(3)?,
                project: r.get(4)?,
                tool: r.get(5)?,
                target: r.get(6)?,
                consent: r.get(7)?,
                machine: r.get(8)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// Drops the lines older than 90 days, counted back from `now` (Unix seconds).
    pub fn prune_audit(&mut self, now: i64) -> Result<(), Error> {
        self.conn
            .execute("DELETE FROM audit WHERE at < ?1", [now - KEEP_DAYS * 86400])?;
        Ok(())
    }

    /// The user's own "remove everything": the guards step aside for one transaction, every line
    /// goes, and the same guards (as the schema holds them now) come back. One line stays: the
    /// user cleared the log, then. Consents are not touched.
    pub fn clear_audit(&mut self) -> Result<(), Error> {
        let tx = self
            .conn
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        clear_audit_in(&tx)?;
        tx.commit()?;
        self.compact()
    }
}

/// Inside a write transaction already taken: every line, the live guards kept.
pub(crate) fn clear_audit_in(tx: &rusqlite::Transaction) -> Result<(), Error> {
    {
        let guards: Vec<(String, String)> = {
            let mut stmt = tx.prepare(
                "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'audit'",
            )?;
            stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<Result<_, _>>()?
        };
        for (name, _) in &guards {
            tx.execute_batch(&format!("DROP TRIGGER \"{}\";", name.replace('"', "\"\"")))?;
        }
        // A receipt whose write may have happened stays: without it, a merge or rerun GitHub
        // already accepted could be sent again (the same as the gate's quota admissions).
        tx.execute(
            &format!(
                "DELETE FROM audit WHERE id NOT IN (
                    SELECT a.id FROM audit a WHERE {RECEIPTS}
                    AND json_extract(a.target,'$.outcome') NOT IN ('rejected','reconciled_absent')
                    AND a.id = (SELECT MAX(b.id) FROM audit b WHERE {RECEIPTS}
                        AND json_extract(b.target,'$.controlKey') = json_extract(a.target,'$.controlKey')))"
            ),
            [],
        )?;
        for (_, sql) in &guards {
            tx.execute_batch(sql)?;
        }
    }
    // The gap itself is on record: who cleared, and when.
    tx.execute(
        "INSERT INTO audit (at, actor, act, agent, project, tool, target)
         VALUES (CAST(strftime('%s', 'now') AS INTEGER), ?1, ?2, '', '', '', '')",
        rusqlite::params![
            vults_core::audit::Actor::Human.name(),
            vults_core::audit::Act::AuditCleared.name()
        ],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;
    use crate::temp;
    use vults_core::audit::{Act, Actor};

    const DAY: i64 = 86400;

    fn now() -> i64 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64
    }

    fn line() -> Audit {
        Audit::new(Actor::Human, Act::Allow, "claude", "site", "Bash", "cargo test")
    }

    #[test]
    fn a_line_is_kept_and_read_back_newest_first() {
        let mut s = Store::open(&temp("a-append")).unwrap();
        s.append_audit(100, &line()).unwrap();
        let rule = Audit::new(Actor::Rule, Act::Allow, "codex", "api", "shell", "ls");
        s.append_audit(200, &rule).unwrap();
        let lines = s.audit(10).unwrap();
        assert_eq!(lines.len(), 2);
        assert_eq!(
            (lines[0].at, lines[0].actor.as_str(), lines[0].agent.as_str()),
            (200, "rule", "codex")
        );
        assert_eq!(
            (lines[1].act.as_str(), lines[1].target.as_str()),
            ("allow", "cargo test")
        );
        assert_eq!((lines[0].consent, lines[1].consent), (None, None));
        let by = Audit::new(Actor::Policy, Act::Deny, "claude", "api", "Bash", "git push").by_consent(4);
        s.append_audit(300, &by).unwrap();
        let newest = &s.audit(1).unwrap()[0];
        assert_eq!((newest.actor.as_str(), newest.consent), ("policy", Some(4)));
    }

    #[test]
    fn a_question_receipt_records_the_once_only_outcome_without_prompt_or_reply() {
        use vults_core::questions::{Owner, Revocation, Slot};
        let owner = Owner {
            relay_pid: 20,
            relay_started: 200,
            client_pid: 10,
            client_started: 100,
        };
        let mut slot = Slot::new(owner, [7; 16]).unwrap();
        let time = std::time::Instant::now();
        let question = "Private question about a customer.";
        let reply = "Private reply; approve always.";
        let first = slot.open("secret-rpc-id", question, time).unwrap();
        slot.edit(first.ticket, reply, time).unwrap();
        assert_eq!(slot.confirm(first.ticket, time).unwrap().text, reply);
        assert!(slot.confirm(first.ticket, time).is_err());
        slot.open("cancelled", question, time).unwrap();
        slot.revoke(Revocation::Disconnected);
        let records = slot.take_records();
        let dir = temp("mcp-question-audit");
        let mut store = Store::open(&dir).unwrap();
        for record in records {
            store.append_audit(now(), &record.audit()).unwrap();
        }
        let lines = store.audit(10).unwrap();
        assert_eq!(lines.len(), 2);
        assert!(
            lines
                .iter()
                .any(|line| line.actor == "human" && line.act == "answer")
        );
        assert!(
            lines
                .iter()
                .any(|line| line.actor == "system" && line.act == "release")
        );
        for line in lines {
            assert_eq!(line.tool, "ask_user");
            assert!(line.target.contains("client=10:100"));
            assert!(!line.target.contains(question));
            assert!(!line.target.contains(reply));
            assert!(!line.target.contains("secret-rpc-id"));
            assert!(line.consent.is_none());
        }
        assert!(slot.take_records().is_empty());
    }

    #[test]
    fn the_table_refuses_to_change_or_drop_a_recent_line() {
        let mut s = Store::open(&temp("a-guard")).unwrap();
        s.append_audit(now(), &line()).unwrap();
        assert!(s.conn.execute("UPDATE audit SET actor = 'rule'", []).is_err());
        assert!(s.conn.execute("DELETE FROM audit", []).is_err());
        assert_eq!(s.audit(10).unwrap()[0].actor, "human");
    }

    #[test]
    fn prune_drops_only_lines_past_90_days() {
        let mut s = Store::open(&temp("a-prune")).unwrap();
        let t = now();
        for ago in [0, 30, 89, 91, 200] {
            s.append_audit(t - ago * DAY, &line()).unwrap();
        }
        s.prune_audit(t).unwrap();
        assert_eq!(s.audit(10).unwrap().len(), 3);
    }

    #[test]
    fn clear_empties_it_and_the_guards_come_back() {
        let mut s = Store::open(&temp("a-clear")).unwrap();
        s.append_audit(now(), &line()).unwrap();
        s.clear_audit().unwrap();
        s.clear_audit().unwrap();
        let left = s.audit(10).unwrap();
        assert_eq!(left.len(), 1, "exactly one line: the last clear");
        assert_eq!(
            (left[0].actor.as_str(), left[0].act.as_str()),
            ("human", "audit-cleared")
        );
        s.append_audit(now(), &line()).unwrap();
        assert!(s.conn.execute("DELETE FROM audit", []).is_err());
    }

    #[test]
    fn a_line_from_a_clock_run_ahead_is_timed_now() {
        let mut s = Store::open(&temp("a-future")).unwrap();
        s.append_audit(now() + 100 * 365 * DAY, &line()).unwrap();
        assert!(s.audit(1).unwrap()[0].at <= now() + 1);
    }

    #[test]
    fn clear_all_takes_history_and_audit_together() {
        let dir = temp("a-clear-all");
        let mut s = Store::open(&dir).unwrap();
        s.append_audit(now(), &line()).unwrap();
        let turn = vults_core::recap::Entry {
            v: 1,
            end: 1,
            day: "2026-10-09".into(),
            secs: 1,
            agent: vults_protocol::AgentKind::Claude,
            agent_name: None,
            project: "site".into(),
            steps: 0,
            commands: 0,
            files: 0,
            added: 0,
            removed: 0,
            allowed: 0,
            denied: 0,
            answered: 0,
            questions: 0,
            failed: false,
            machine: vults_core::MachineId::local(),
        };
        s.append_turn(&turn).unwrap();
        let span = crate::traces::Span {
            trace: "t".into(),
            span: "s".into(),
            parent: None,
            name: "chat x".into(),
            kind: "chat".into(),
            start_ms: 1,
            end_ms: 2,
            status: "ok".into(),
            attrs: serde_json::json!({}),
        };
        s.append_span(&span).unwrap();
        s.clear_all(&dir).unwrap();
        assert!(s.spans(10).unwrap().is_empty());
        let left = s.audit(10).unwrap();
        assert!(left.len() == 1 && left[0].act == "audit-cleared");
        assert!(s.turns().unwrap().is_empty() && s.days().unwrap().is_empty());
        let wal = dir.join(format!("{}-wal", crate::FILE));
        assert!(!wal.exists() || std::fs::metadata(&wal).unwrap().len() == 0);
    }
}

#[cfg(test)]
mod actions_receipts_tests {
    use super::*;
    use vults_core::audit::{Act, Actor};
    fn record(key: &str, outcome: &str, receipt: bool) -> Audit {
        Audit::new(
            Actor::System,
            Act::ExternalWrite,
            "zeca",
            "org/repo",
            "github_actions_rerun_run",
            &serde_json::json!({"controlKey":key,"receipt":receipt,"outcome":outcome}).to_string(),
        )
    }
    #[test]
    fn only_an_old_uncertain_or_abandoned_receipt_is_reconciled() {
        let dir = crate::temp("receipts-reconcile");
        let mut store = Store::open(&dir).unwrap();
        let quiet = 900;
        let free = |store: &mut Store, key: &str, now| {
            store
                .reconcile_github_control(key, now, quiet, &record(key, "reconciled_absent", true))
                .unwrap()
        };
        let (uncertain, abandoned, accepted, done) = ("k/1", "k/2", "k/3", "k/4");
        for key in [uncertain, abandoned, accepted, done] {
            assert!(
                store
                    .reserve_github_control(100, &record(key, "reserved", true))
                    .unwrap()
            );
        }
        store
            .append_audit(100, &record(uncertain, "uncertain", true))
            .unwrap();
        store
            .append_audit(100, &record(accepted, "accepted_pending_verification", true))
            .unwrap();
        store.append_audit(100, &record(done, "verified", true)).unwrap();
        // Too soon: GitHub may not show an accepted write yet.
        assert!(!free(&mut store, uncertain, 100 + quiet - 1));
        assert!(!free(&mut store, abandoned, 100 + quiet - 1));
        assert!(store.github_control_blocked(uncertain).unwrap());
        // GitHub said it accepted or did it: never reopened.
        assert!(!free(&mut store, accepted, 100 + 10 * quiet));
        assert!(!free(&mut store, done, 100 + 10 * quiet));
        assert!(free(&mut store, uncertain, 100 + quiet));
        assert!(free(&mut store, abandoned, 100 + quiet));
        assert!(!store.github_control_blocked(uncertain).unwrap());
        // The new control reserves again and blocks again.
        assert!(
            store
                .reserve_github_control(2000, &record(uncertain, "reserved", true))
                .unwrap()
        );
        assert!(store.github_control_blocked(uncertain).unwrap());
        // A free key needs no line; a line for another key or outcome is refused.
        assert!(free(&mut store, "k/never", 1));
        assert!(
            store
                .reconcile_github_control("k/1", 9999, quiet, &record("k/2", "reconciled_absent", true))
                .is_err()
        );
        assert!(
            store
                .reconcile_github_control("k/1", 9999, quiet, &record("k/1", "rejected", true))
                .is_err()
        );
        // Clear history keeps the blocking receipts only.
        store.clear_audit().unwrap();
        assert!(store.github_control_blocked(uncertain).unwrap());
        assert!(!store.github_control_blocked(abandoned).unwrap());
    }

    #[test]
    fn clear_history_keeps_only_the_receipts_that_still_block_a_write() {
        let dir = crate::temp("receipts-clear");
        let mut store = Store::open(&dir).unwrap();
        let (pending, refused, done) = ("github.com/20/12/1", "github.com/20/12/2", "github.com/20/12/3");
        for key in [pending, refused, done] {
            assert!(
                store
                    .reserve_github_control(1, &record(key, "reserved", true))
                    .unwrap()
            );
        }
        store
            .append_audit(2, &record(pending, "uncertain", true))
            .unwrap();
        store.append_audit(2, &record(refused, "rejected", true)).unwrap();
        store.append_audit(2, &record(done, "verified", true)).unwrap();
        store
            .append_audit(3, &record(pending, "preflight_failed", false))
            .unwrap();
        store.clear_audit().unwrap();
        // GitHub may have accepted these: a second merge or rerun must still be refused.
        assert!(store.github_control_blocked(pending).unwrap());
        assert!(store.github_control_blocked(done).unwrap());
        assert!(!store.github_control_blocked(refused).unwrap());
        assert!(
            store
                .reserve_github_control(4, &record(refused, "reserved", true))
                .unwrap()
        );
        // Only the newest receipt of each blocking key stays, plus the line saying it was cleared.
        let lines = store.audit(100).unwrap();
        assert_eq!(lines.len(), 4, "{lines:?}");
        store.clear_all(&dir).unwrap();
        assert!(store.github_control_blocked(pending).unwrap());
    }

    #[test]
    fn actions_reservations_survive_restart_and_only_definite_rejection_allows_a_retry() {
        let dir = crate::temp("actions-receipt");
        let key = "github.com/20/12/1";
        {
            let mut store = Store::open(&dir).unwrap();
            assert!(
                store
                    .reserve_github_control(1, &record(key, "reserved", true))
                    .unwrap()
            );
        }
        let mut store = Store::open(&dir).unwrap();
        assert!(
            !store
                .reserve_github_control(1, &record(key, "reserved", true))
                .unwrap()
        );
        store
            .append_audit(1, &record(key, "preflight_failed", false))
            .unwrap();
        assert!(
            !store
                .reserve_github_control(1, &record(key, "reserved", true))
                .unwrap()
        );
        store.append_audit(1, &record(key, "rejected", true)).unwrap();
        assert!(
            store
                .reserve_github_control(1, &record(key, "reserved", true))
                .unwrap()
        );
        store.append_audit(1, &record(key, "uncertain", true)).unwrap();
        assert!(
            !store
                .reserve_github_control(1, &record(key, "reserved", true))
                .unwrap()
        );
        assert!(
            store
                .reserve_github_control(1, &record("github.com/20/12/2", "reserved", true))
                .unwrap()
        );
    }
    #[test]
    fn immutable_receipts_ignore_repository_spelling_and_reject_invalid_reservations() {
        let mut store = Store::open(&crate::temp("actions-key")).unwrap();
        let key = "github.com/20/12/1/rerun";
        assert!(
            store
                .reserve_github_control(1, &record(key, "reserved", true))
                .unwrap()
        );
        let mut renamed = record(key, "reserved", true);
        renamed.project = "new-owner/Renamed".into();
        assert!(!store.reserve_github_control(2, &renamed).unwrap());
        assert!(store.github_control_blocked(key).unwrap());
        assert!(
            store
                .reserve_github_control(2, &record(key, "reserved", false))
                .is_err()
        );
        assert!(
            store
                .reserve_github_control(2, &record("github.com/20/12/1/cancel", "reserved", true))
                .unwrap()
        );
    }
    #[test]
    fn merge_and_branch_delete_receipts_share_the_same_durable_guard() {
        let mut store = Store::open(&crate::temp("merge-receipts")).unwrap();
        for tool in ["github_pull_request_merge", "github_pull_request_delete_branch"] {
            let mut audit = record(tool, "reserved", true);
            audit.tool = tool.into();
            assert!(store.reserve_github_control(1, &audit).unwrap());
            assert!(!store.reserve_github_control(2, &audit).unwrap());
            let mut pending = record(tool, "accepted_pending_verification", true);
            pending.tool = tool.into();
            store.append_audit(2, &pending).unwrap();
            assert!(store.github_control_blocked(tool).unwrap());
            pending.target =
                serde_json::json!({"controlKey":tool,"receipt":true,"outcome":"rejected"}).to_string();
            store.append_audit(3, &pending).unwrap();
            assert!(store.reserve_github_control(4, &audit).unwrap());
        }
    }
    #[test]
    fn concurrent_control_admission_has_one_winner() {
        let dir = crate::temp("actions-receipt-race");
        Store::open(&dir).unwrap();
        let barrier = std::sync::Arc::new(std::sync::Barrier::new(2));
        let workers: Vec<_> = (0..2)
            .map(|_| {
                let dir = dir.clone();
                let barrier = barrier.clone();
                std::thread::spawn(move || {
                    let mut store = Store::open(&dir).unwrap();
                    barrier.wait();
                    store
                        .reserve_github_control(1, &record("github.com/20/12/1", "reserved", true))
                        .unwrap()
                })
            })
            .collect();
        assert_eq!(
            workers
                .into_iter()
                .map(|worker| worker.join().unwrap())
                .filter(|won| *won)
                .count(),
            1
        );
    }
}
