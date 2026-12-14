//! The local database: one `vults.sqlite` in the data folder, the
//! user's alone, upgraded by numbered migrations. Each table arrives with the step that needs it;
//! the history of turns ([`history`]), the audit log ([`audit`]), the user's consents
//! ([`consents`]), traces ([`traces`]), Zeca's conversations ([`conversations`]) and the
//! text-only dictation history API ([`dictations`]).

pub mod assignments;
pub mod audit;
pub mod checkpoints;
pub mod consents;
mod conversation_pick;
pub mod conversations;
pub mod devices;
pub mod dictations;
pub mod history;
pub mod journal;
pub mod meetings;
pub mod money;
pub mod profiles;
pub mod projects;
pub mod proposals;
pub mod recall;
pub mod requests;
mod retired_tasks;
pub mod routines;
pub mod skills;
pub mod sleep;
pub mod spend;
pub mod styles;
pub mod traces;
pub mod transcripts;
pub mod usage;
pub mod words;

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use rusqlite::{Connection, ErrorCode, TransactionBehavior};

/// Why the database could not do what was asked.
#[derive(Debug)]
pub enum Error {
    Sqlite(rusqlite::Error),
    Io(std::io::Error),
    /// The file was written by a newer Vults (its schema version); never written with an older one.
    Newer(i64),
    /// A device's counter not saved: no such device, or it already used one this high.
    Counter,
    /// Opened without migrating (Zeca's MCP server), and the file is at another schema.
    Schema(i64),
    /// A value refused before it was written.
    Invalid(&'static str),
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Sqlite(e) => write!(f, "{FILE}: {e}"),
            Self::Io(e) => write!(f, "{FILE}: {e}"),
            Self::Newer(v) => write!(f, "{FILE} is from a newer Vults (schema {v})"),
            Self::Schema(v) => write!(f, "{FILE} is at schema {v}, not this Vults' own: restart the app"),
            Self::Invalid(why) => write!(f, "{why}"),
            Self::Counter => write!(
                f,
                "{FILE}: the device is unknown, or its counter is past this one"
            ),
        }
    }
}

impl std::error::Error for Error {}

impl From<rusqlite::Error> for Error {
    fn from(e: rusqlite::Error) -> Self {
        Self::Sqlite(e)
    }
}

impl From<std::io::Error> for Error {
    fn from(e: std::io::Error) -> Self {
        Self::Io(e)
    }
}

pub const FILE: &str = "vults.sqlite";

/// One entry per schema version, applied in order; `PRAGMA user_version` says how many ran.
/// Never edit one that shipped: add the next.
const MIGRATIONS: &[&str] = &[
    // 1: the history of turns (was history.jsonl) and each day's totals (was days.json).
    "CREATE TABLE turns (
        id INTEGER PRIMARY KEY,
        v INTEGER NOT NULL,
        end_unix INTEGER NOT NULL,
        day TEXT NOT NULL,
        secs INTEGER NOT NULL,
        agent TEXT NOT NULL,
        project TEXT NOT NULL,
        steps INTEGER NOT NULL,
        commands INTEGER NOT NULL,
        files INTEGER NOT NULL,
        added INTEGER NOT NULL,
        removed INTEGER NOT NULL,
        allowed INTEGER NOT NULL,
        denied INTEGER NOT NULL,
        answered INTEGER NOT NULL,
        questions INTEGER NOT NULL,
        failed INTEGER NOT NULL
    );
    CREATE INDEX turns_day ON turns (day);
    CREATE TABLE days (
        day TEXT PRIMARY KEY,
        turns INTEGER NOT NULL,
        secs INTEGER NOT NULL
    );
    -- Old files already copied in, and the file's modification time then: a crash between the
    -- copy and their removal never copies twice, while a newer file (written by an older Vults
    -- after a downgrade) still comes in.
    CREATE TABLE imports (name TEXT PRIMARY KEY, mtime INTEGER NOT NULL);",
    // 2: the audit log (ADR 0002): who answered each card, how, and on what.
    audit::TABLE,
    // 3: traces, one span per model call, tool and action (S6).
    traces::TABLE,
    // 4: consents, apart from the audit (S13), and the audit's guard against INSERT OR REPLACE.
    consents::TABLE,
    // 5: Zeca's conversations and what was said in them (Z4).
    conversations::TABLE,
    // 6: paired phones and the highest counter each signed with (L1).
    devices::TABLE,
    // 7: what a conversation read from outside (Z8).
    conversations::OUTSIDE,
    // 8: the frozen context each conversation began with (M2).
    conversations::FROZEN,
    // 9: Zeca's journal and each day's summary (M4).
    journal::TABLE,
    // 10: recall over it: full-text indexes and the summaries' vectors (M5).
    recall::TABLE,
    // 11: what Zeca would remember, waiting for the user's yes (M6).
    proposals::TABLE,
    // 12: Zeca's nights: what each sleep did, and its debrief (M8).
    sleep::TABLE,
    // 13: the consent of the policy that answered, beside each audit line (W2).
    audit::CONSENT,
    // 14: the user's tasks and their criteria (W3).
    retired_tasks::TABLE,
    // 15: what a task's last session said, and its id (W4).
    retired_tasks::RUNS,
    // 16: the context pack a task's last handoff left (W5).
    retired_tasks::PACK,
    // 17: a task's last review: its words, verdict and round (W6).
    retired_tasks::REVIEW,
    // 18: why the router sent a task where it went (W8).
    retired_tasks::ROUTE,
    // 19: what the agents cost, by day, source and roost (W9).
    spend::TABLE,
    // 20: the tokens a task's runs used (W9).
    retired_tasks::TOKENS,
    // 21: text-only dictation history and independent usage totals (N3 V1.13).
    dictations::TABLE,
    // 22: user-maintained dictation dictionary, replacements and snippets (N3 V2.1).
    words::TABLE,
    // 23: nullable stage timings on retained delivered dictations (N3 V4.1).
    dictations::TIMINGS,
    // 24: content-free daily application word totals, independent of transcript retention.
    dictations::statistics::TABLE,
    // 25: durable model-attempt quota, independent of erasable history/traces.
    requests::TABLE,
    // 26: per-app style preferences and retained output language.
    styles::TABLE,
    // 27: explicitly saved, text-only meetings and source-local speakers.
    meetings::TABLE,
    // 28: monetary holds and settled usage, independent of erasable request traces.
    money::TABLE,
    // 29: user-owned agent profiles with immutable revisions (UX8).
    profiles::TABLE,
    // 30: a fixed accessory on each saved profile revision.
    profiles::APPEARANCE,
    // 31: immutable specialist identity snapshots on conversations.
    conversations::PROFILE,
    // 32: skill content pinned to each user profile revision.
    profiles::SKILLS,
    // 33: mutable defaults and archival state are separate from immutable profile revisions.
    profiles::STATE,
    // 34: pinned and archived conversations (T2).
    conversations::PIN_ARCHIVE,
    // 35: tokens used on this computer, read from the agents' own logs (U4).
    usage::TABLE,
    // 36: each engine's own session in a conversation it left (handoff v2).
    conversations::ENGINE_SESSIONS,
    // 37: the machine each row is of, this computer for every row before it (docs/dev/wsl.md).
    MACHINE,
    // 38: the project record: what the user set on a Chat project (section 4, step 1).
    projects::TABLE,
    // 39: the project record's other fields: title, defaults, instructions, actions, picks.
    projects::FIELDS,
    // 40: scheduled tasks and their runs (section 5, S3).
    routines::TABLE,
    // 41: per-turn hidden-ref Git checkpoints (CHAT-1).
    checkpoints::TABLE,
    // 42: typed agent assignments and restart-recovery state (SPEC-1).
    assignments::TABLE,
    // 43: real agent name for AgentKind::Other turns (e.g. antigravity, cursor).
    "ALTER TABLE turns ADD COLUMN agent_name TEXT;",
    // 44: the engine each line was said with, so a reply keeps its own after a switch.
    "ALTER TABLE chat_messages ADD COLUMN engine TEXT;",
    // 45: the user's own skills, which a profile pins a copy of (SPEC-7b).
    skills::TABLE,
    // 46: community skill packs and the reference files beside a skill (SPEC-7c).
    skills::PACKS,
    // 47: a pack's skills named with the pack first, so two packs can share a name.
    skills::QUALIFIED,
    // 48: the deep memory's raw index: every agent's sessions, a row per message (ADR 0009).
    transcripts::TABLE,
];

/// Migration 37: where each row came from, `local` (this computer) for all there was. The usage
/// tables are built again, since the machine is part of their keys: a distro's hour of a model is
/// not this computer's, and its log at `/home/me/…` is not another distro's. Adding a column
/// changes no row, so the audit log's guards stay as they are.
const MACHINE: &str = "
    ALTER TABLE turns ADD COLUMN machine TEXT NOT NULL DEFAULT 'local';
    ALTER TABLE audit ADD COLUMN machine TEXT NOT NULL DEFAULT 'local';
    ALTER TABLE conversations ADD COLUMN machine TEXT NOT NULL DEFAULT 'local';
    ALTER TABLE journal ADD COLUMN machine TEXT NOT NULL DEFAULT 'local';
    ALTER TABLE memory_proposals ADD COLUMN machine TEXT NOT NULL DEFAULT 'local';
    ALTER TABLE dictations ADD COLUMN machine TEXT NOT NULL DEFAULT 'local';
    CREATE TABLE usage_hours_by_machine (
        machine TEXT NOT NULL DEFAULT 'local',
        hour INTEGER NOT NULL,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        input INTEGER NOT NULL DEFAULT 0,
        cache_read INTEGER NOT NULL DEFAULT 0,
        cache_write_5m INTEGER NOT NULL DEFAULT 0,
        cache_write_1h INTEGER NOT NULL DEFAULT 0,
        output INTEGER NOT NULL DEFAULT 0,
        reasoning INTEGER NOT NULL DEFAULT 0,
        replies INTEGER NOT NULL DEFAULT 0,
        reported_usd REAL NOT NULL DEFAULT 0,
        reported_replies INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (machine, hour, provider, model)
    );
    INSERT INTO usage_hours_by_machine (hour, provider, model, input, cache_read, cache_write_5m,
        cache_write_1h, output, reasoning, replies, reported_usd, reported_replies)
        SELECT hour, provider, model, input, cache_read, cache_write_5m, cache_write_1h, output,
            reasoning, replies, reported_usd, reported_replies FROM usage_hours;
    DROP TABLE usage_hours;
    ALTER TABLE usage_hours_by_machine RENAME TO usage_hours;
    CREATE TABLE usage_logs_by_machine (
        machine TEXT NOT NULL DEFAULT 'local',
        path TEXT NOT NULL,
        offset INTEGER NOT NULL,
        state TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (machine, path)
    );
    INSERT INTO usage_logs_by_machine (path, offset, state) SELECT path, offset, state FROM usage_logs;
    DROP TABLE usage_logs;
    ALTER TABLE usage_logs_by_machine RENAME TO usage_logs;";

/// An open database. Short-lived: open, do one thing, drop; SQLite's own locking keeps two
/// writers apart.
#[derive(Debug)]
pub struct Store {
    conn: Connection,
}

impl Store {
    /// Opens (or creates) `vults.sqlite` in `dir` and brings it to the latest schema. A database
    /// from a newer version is refused rather than written with an older schema.
    pub fn open(dir: &Path) -> Result<Self, Error> {
        // A new database can remain locked beyond SQLite's per-statement busy timeout while
        // another process migrates it. Retry the whole admission after its transaction rolls back.
        let deadline = Instant::now() + Duration::from_secs(10);
        loop {
            let result = Self::connect(dir).and_then(|mut store| {
                store.migrate()?;
                Ok(store)
            });
            match result {
                Err(Error::Sqlite(ref error)) if busy(error) && Instant::now() < deadline => {
                    std::thread::sleep(Duration::from_millis(50));
                }
                other => return other,
            }
        }
    }

    /// Opens a database the running app already brought to this schema, never migrating it: a
    /// second process (Zeca's MCP server, maybe a newer binary after an update) must not move the
    /// schema under the app.
    pub fn open_current(dir: &Path) -> Result<Self, Error> {
        if !path(dir).exists() {
            return Err(Error::Schema(0));
        }
        let store = Self::connect(dir)?;
        let have = store.schema_version()?;
        if have != i64::try_from(MIGRATIONS.len()).unwrap_or(i64::MAX) {
            return Err(Error::Schema(have));
        }
        Ok(store)
    }

    fn connect(dir: &Path) -> Result<Self, Error> {
        std::fs::create_dir_all(dir)?;
        let path = path(dir);
        // Created 0600 before SQLite opens it: it names the user's projects.
        #[cfg(unix)]
        if !path.exists() {
            use std::os::unix::fs::OpenOptionsExt;
            std::fs::OpenOptions::new()
                .write(true)
                .create(true)
                .truncate(false)
                .mode(0o600)
                .open(&path)?;
        }
        let conn = Connection::open(&path)?;
        conn.busy_timeout(Duration::from_secs(2))?;
        // A REPLACE deletes the row it replaces: with this, that fires the delete guards too.
        conn.pragma_update(None, "recursive_triggers", true)?;
        conn.pragma_update(None, "foreign_keys", true)?;
        // WAL survives a crash mid-write and lets a reader run beside the writer. Switching a new
        // file needs it to itself, which the busy handler does not always wait for: retry.
        let mut tries = 0;
        loop {
            match conn.pragma_update(None, "journal_mode", "WAL") {
                Err(e) if busy(&e) && tries < 40 => {
                    tries += 1;
                    std::thread::sleep(Duration::from_millis(50));
                }
                other => break other?,
            }
        }
        Ok(Self { conn })
    }

    /// Every migration not yet run, under one write lock taken up front: two windows opening a new
    /// file at once never both run the same one (the second sees the version the first wrote).
    fn migrate(&mut self) -> Result<(), Error> {
        let latest = i64::try_from(MIGRATIONS.len()).unwrap_or(i64::MAX);
        if self.schema_version()? == latest {
            return Ok(());
        }
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let have: i64 = tx.pragma_query_value(None, "user_version", |r| r.get(0))?;
        if have > latest {
            return Err(Error::Newer(have));
        }
        for (i, sql) in MIGRATIONS
            .iter()
            .enumerate()
            .skip(usize::try_from(have).unwrap_or(0))
        {
            tx.execute_batch(sql)?;
            tx.pragma_update(None, "user_version", i64::try_from(i + 1).unwrap_or(i64::MAX))?;
        }
        tx.commit()?;
        Ok(())
    }

    /// After removing rows the user asked to remove: the freed pages are rewritten and the
    /// write-ahead log emptied, so nothing of them lingers in either file.
    pub(crate) fn compact(&mut self) -> Result<(), Error> {
        self.conn
            .execute_batch("VACUUM; PRAGMA wal_checkpoint(TRUNCATE);")?;
        Ok(())
    }

    /// Settings → Activity → Clear history: the history, the audit log, the traces, Zeca's
    /// conversations, his journal and the agents' indexed sessions, in one transaction (all go, or none), then compacted; the
    /// 0.1.x files too if any are left. Dictation text goes too; usage totals and quota admissions stay.
    pub fn clear_all(&mut self, dir: &Path) -> Result<(), Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute_batch(
            "DELETE FROM turns; DELETE FROM days; DELETE FROM traces;
             DELETE FROM chat_messages; DELETE FROM conversation_engines; DELETE FROM conversation_checkpoints;
             DELETE FROM conversations; DELETE FROM journal; DELETE FROM journal_days;
             DELETE FROM recall_vectors; DELETE FROM meetings; DELETE FROM memory_proposals;
             DELETE FROM sleep_runs; DELETE FROM dictations; DELETE FROM scheduled_runs;
             DELETE FROM transcript_messages; DELETE FROM transcripts;",
        )?;
        audit::clear_audit_in(&tx)?;
        tx.commit()?;
        self.compact()?;
        history::remove_old(dir)
    }

    pub fn schema_version(&self) -> Result<i64, Error> {
        Ok(self.conn.pragma_query_value(None, "user_version", |r| r.get(0))?)
    }
}

pub fn path(dir: &Path) -> PathBuf {
    dir.join(FILE)
}

fn busy(e: &rusqlite::Error) -> bool {
    matches!(
        e.sqlite_error_code(),
        Some(ErrorCode::DatabaseBusy | ErrorCode::DatabaseLocked)
    )
}

#[cfg(test)]
pub(crate) fn temp(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vults-store-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    dir
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn a_new_database_reaches_the_latest_schema_once() {
        let dir = temp("migrate");
        let store = Store::open(&dir).unwrap();
        assert_eq!(store.schema_version().unwrap(), MIGRATIONS.len() as i64);
        drop(store);
        // Opening again runs nothing twice.
        assert_eq!(
            Store::open(&dir).unwrap().schema_version().unwrap(),
            MIGRATIONS.len() as i64
        );
    }

    #[test]
    fn retired_rows_survive_an_upgrade_and_legacy_spend_still_counts() {
        let dir = temp("retired-upgrade");
        std::fs::create_dir_all(&dir).unwrap();
        let conn = Connection::open(path(&dir)).unwrap();
        for sql in &MIGRATIONS[..14] {
            conn.execute_batch(sql).unwrap();
        }
        conn.execute(
            "INSERT INTO tasks (created_ms, updated_ms, goal) VALUES (1, 1, 'Kept work')",
            [],
        )
        .unwrap();
        conn.pragma_update(None, "user_version", 14).unwrap();
        drop(conn);
        let mut store = Store::open(&dir).unwrap();
        assert_eq!(store.schema_version().unwrap(), MIGRATIONS.len() as i64);
        assert_eq!(
            store
                .conn
                .query_row("SELECT goal FROM tasks", [], |r| r.get::<_, String>(0))
                .unwrap(),
            "Kept work"
        );
        store
            .spend_add(
                &spend::Source {
                    day: "2026-10-16",
                    source: "task:1",
                    roost: "project",
                    plan: "subscription",
                },
                1.25,
                100,
            )
            .unwrap();
        drop(store);
        let store = Store::open(&dir).unwrap();
        assert_eq!(store.schema_version().unwrap(), MIGRATIONS.len() as i64);
        assert_eq!(store.spend_day("2026-10-16").unwrap().usd, 1.25);
        assert_eq!(store.spend_roosts("2026-10-16").unwrap()[0].today, 1.25);
    }

    /// A database at schema 39, with a project in it, gains the scheduled tasks and keeps the rest.
    #[test]
    fn a_database_before_scheduled_tasks_gains_them_and_keeps_its_rows() {
        const BEFORE: usize = 39;
        let dir = temp("routines-upgrade");
        std::fs::create_dir_all(&dir).unwrap();
        let conn = Connection::open(path(&dir)).unwrap();
        for sql in &MIGRATIONS[..BEFORE] {
            conn.execute_batch(sql).unwrap();
        }
        conn.execute_batch(
            "INSERT INTO projects (root, pinned, updated_ms, title) VALUES ('/home/me/site', 1, 1, 'Site');",
        )
        .unwrap();
        conn.pragma_update(None, "user_version", BEFORE as i64).unwrap();
        drop(conn);
        let mut store = Store::open(&dir).unwrap();
        assert_eq!(store.schema_version().unwrap(), MIGRATIONS.len() as i64);
        assert_eq!(store.projects().unwrap()[0].title.as_deref(), Some("Site"));
        assert!(store.scheduled_tasks().unwrap().is_empty());
        let task = routines::NewTask {
            name: "Review".into(),
            profile: "custom-1".into(),
            prompt: "Look.".into(),
            folder: None,
            schedule: vults_core::routines::Schedule::EveryHours { hours: 2 },
            card_wait_min: 15,
            species: None,
            look: None,
            run_mode: "new".into(),
        };
        let id = store.scheduled_task_add(&task, 1, 2).unwrap();
        assert_eq!(store.scheduled_task(id).unwrap().unwrap().name, "Review");
    }

    /// A database as release 0.1.9 left it (schema 36), with a row in every table that gains a
    /// machine: each row is this computer's after the upgrade, and nothing else about it moved.
    #[test]
    fn a_database_from_before_machines_becomes_this_computers() {
        const BEFORE: usize = 36;
        let dir = temp("machines-upgrade");
        std::fs::create_dir_all(&dir).unwrap();
        let conn = Connection::open(path(&dir)).unwrap();
        for sql in &MIGRATIONS[..BEFORE] {
            conn.execute_batch(sql).unwrap();
        }
        conn.execute_batch(
            "INSERT INTO turns (v, end_unix, day, secs, agent, project, steps, commands, files, added,
                removed, allowed, denied, answered, questions, failed)
                VALUES (1, 100, '2026-11-29', 60, 'claude', 'site', 3, 1, 2, 10, 4, 1, 0, 0, 0, 0);
             INSERT INTO audit (at, actor, act, agent, project, tool, target, consent)
                VALUES (CAST(strftime('%s', 'now') AS INTEGER), 'human', 'allow', 'claude', 'site', 'Bash',
                    'Bash · cargo test', NULL);
             INSERT INTO conversations (engine, folder, title, settings, created_ms, updated_ms)
                VALUES ('claude', '/home/me/site', 'Kept', '{}', 1, 2);
             INSERT INTO journal (ms, day, kind, agent, project, text)
                VALUES (1, '2026-11-29', 'turn', 'claude', 'site', 'a roost of vultures');
             INSERT INTO memory_proposals (ms, op, file, place, old, new, reason, source)
                VALUES (1, 'add', 'me.md', '', '', 'likes tea', 'said so', 'chat');
             INSERT INTO dictations (at, heard, text, style, secs, words, outcome)
                VALUES (1, 'hello', 'Hello.', 'plain', 1.5, 1, 'delivered');
             INSERT INTO usage_hours (hour, provider, model, input, output, replies, reported_usd, reported_replies)
                VALUES (3600000, 'claude', 'm', 10, 2, 3, 0.5, 1);
             INSERT INTO usage_logs (path, offset, state) VALUES ('/a', 100, '{}');
             INSERT INTO usage_seen (key, hour) VALUES (7, 3600000);",
        )
        .unwrap();
        conn.pragma_update(None, "user_version", BEFORE as i64).unwrap();
        drop(conn);

        let mut store = Store::open(&dir).unwrap();
        assert_eq!(store.schema_version().unwrap(), MIGRATIONS.len() as i64);
        for table in [
            "turns",
            "audit",
            "conversations",
            "journal",
            "memory_proposals",
            "dictations",
            "usage_hours",
            "usage_logs",
        ] {
            let machines: Vec<String> = store
                .conn
                .prepare(&format!("SELECT machine FROM {table}"))
                .unwrap()
                .query_map([], |r| r.get(0))
                .unwrap()
                .collect::<Result<_, _>>()
                .unwrap();
            assert_eq!(machines, ["local"], "{table}");
        }
        // What the rows held is as it was, read through the same doors.
        let lines = store.audit(10).unwrap();
        assert_eq!(lines.len(), 1);
        assert_eq!(
            (lines[0].target.as_str(), lines[0].machine.as_str()),
            ("Bash · cargo test", "local")
        );
        assert_eq!(store.turns().unwrap().len(), 1);
        assert_eq!(
            store.usage_log(&vults_core::MachineId::local(), "/a").unwrap(),
            Some((100, "{}".into()))
        );
        let hours = store.usage_hours(0, i64::MAX).unwrap();
        assert_eq!(hours.len(), 1);
        assert_eq!(
            (
                hours[0].input,
                hours[0].output,
                hours[0].replies,
                hours[0].reported_replies
            ),
            (10, 2, 3, 1)
        );
        // The journal's full-text index still follows the table.
        let hits: i64 = store
            .conn
            .query_row(
                "SELECT count(*) FROM journal_fts WHERE journal_fts MATCH 'vultures'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(hits, 1);
        // The audit log is still append-only, and a young line still cannot leave.
        assert!(store.conn.execute("UPDATE audit SET target = 'x'", []).is_err());
        assert!(
            store
                .conn
                .execute("UPDATE audit SET machine = 'wsl:Ubuntu'", [])
                .is_err()
        );
        assert!(store.conn.execute("DELETE FROM audit", []).is_err());
        // A new line says where its call ran.
        let ubuntu = vults_core::MachineId::wsl("Ubuntu").unwrap();
        let there = vults_core::audit::Audit::new(
            vults_core::audit::Actor::Human,
            vults_core::audit::Act::Deny,
            "codex",
            "site",
            "Bash",
            "Bash · git push",
        )
        .on(&ubuntu);
        store.append_audit(i64::MAX, &there).unwrap();
        let machines: Vec<String> = store.audit(10).unwrap().into_iter().map(|l| l.machine).collect();
        assert_eq!(machines, ["wsl:Ubuntu", "local"]);
        // A new reading lands in the hour that was there, and the log's offset moves in place.
        let reading = usage::Reading {
            at_ms: 3_600_000 + 5,
            provider: "claude".into(),
            model: "m".into(),
            input: 5,
            ..usage::Reading::default()
        };
        assert_eq!(
            store
                .usage_add(&vults_core::MachineId::local(), "/a", 200, "", &[reading], 0)
                .unwrap(),
            1
        );
        let hours = store.usage_hours(0, i64::MAX).unwrap();
        assert_eq!((hours.len(), hours[0].input, hours[0].replies), (1, 15, 4));
        assert_eq!(
            store.usage_log(&vults_core::MachineId::local(), "/a").unwrap(),
            Some((200, String::new()))
        );
        drop(store);
        // Opening again runs nothing twice.
        assert_eq!(
            Store::open(&dir).unwrap().schema_version().unwrap(),
            MIGRATIONS.len() as i64
        );
    }

    /// F8: *Clear history* removes whole rows, so a WSL distro's go with this computer's: none
    /// is left behind in a table that keeps a machine. Usage totals stay, as for this computer.
    #[test]
    fn clear_history_leaves_no_distro_row_behind() {
        let dir = temp("clear-machines");
        let mut store = Store::open(&dir).unwrap();
        let ubuntu = vults_core::MachineId::wsl("Ubuntu").unwrap();
        for machine in ["local", "wsl:Ubuntu"] {
            store
                .conn
                .execute_batch(&format!(
                    "INSERT INTO turns (v, end_unix, day, secs, agent, project, steps, commands, files, added,
                        removed, allowed, denied, answered, questions, failed, machine)
                        VALUES (1, 100, '2026-12-01', 60, 'claude', 'site', 3, 1, 2, 10, 4, 1, 0, 0, 0, 0, '{machine}');
                     INSERT INTO conversations (engine, folder, title, settings, created_ms, updated_ms, machine)
                        VALUES ('claude', '/home/me/site', 'Kept', '{{}}', 1, 2, '{machine}');
                     INSERT INTO journal (ms, day, kind, agent, project, text, machine)
                        VALUES (1, '2026-12-01', 'turn', 'claude', 'site', 'a roost of vultures', '{machine}');
                     INSERT INTO memory_proposals (ms, op, file, place, old, new, reason, source, machine, norm)
                        VALUES (1, 'add', 'me.md', '', '', 'likes tea', 'said so', 'chat', '{machine}', '{machine}');
                     INSERT INTO dictations (at, heard, text, style, secs, words, outcome, machine)
                        VALUES (1, 'hello', 'Hello.', 'plain', 1.5, 1, 'delivered', '{machine}');"
                ))
                .unwrap();
        }
        let line = vults_core::audit::Audit::new(
            vults_core::audit::Actor::Human,
            vults_core::audit::Act::Deny,
            "codex",
            "site",
            "Bash",
            "Bash · git push",
        );
        store.append_audit(1, &line.clone().on(&ubuntu)).unwrap();
        store.append_audit(1, &line).unwrap();
        store
            .append_span(&traces::Span {
                trace: "t".into(),
                span: "s".into(),
                parent: None,
                name: "chat m".into(),
                kind: "chat".into(),
                start_ms: 1,
                end_ms: 2,
                status: "ok".into(),
                attrs: serde_json::json!({ "vults.machine": "wsl:Ubuntu", "vults.cost_usd": 0.5 }),
            })
            .unwrap();
        let reading = usage::Reading {
            at_ms: 3_600_000,
            provider: "claude".into(),
            model: "m".into(),
            input: 5,
            ..usage::Reading::default()
        };
        store.usage_add(&ubuntu, "/a", 10, "", &[reading], 0).unwrap();

        store.clear_all(&dir).unwrap();
        let count = |sql: &str| -> i64 { store.conn.query_row(sql, [], |r| r.get(0)).unwrap() };
        for table in [
            "turns",
            "conversations",
            "journal",
            "memory_proposals",
            "dictations",
            "traces",
        ] {
            assert_eq!(count(&format!("SELECT count(*) FROM {table}")), 0, "{table}");
        }
        // The audit keeps only the line that says it was cleared, which is this computer's.
        let left = store.audit(10).unwrap();
        assert_eq!(
            left.iter()
                .map(|l| (l.act.as_str(), l.machine.as_str()))
                .collect::<Vec<_>>(),
            [("audit-cleared", "local")]
        );
        // Usage totals are not history: the distro's stay, as this computer's do.
        assert_eq!(
            count("SELECT count(*) FROM usage_hours WHERE machine = 'wsl:Ubuntu'"),
            1
        );
    }

    #[test]
    fn a_newer_database_is_refused() {
        let dir = temp("newer");
        let store = Store::open(&dir).unwrap();
        store.conn.pragma_update(None, "user_version", 999).unwrap();
        drop(store);
        assert!(matches!(Store::open(&dir), Err(Error::Newer(999))));
    }

    #[test]
    fn windows_opening_a_new_file_at_once_all_succeed() {
        for round in 0..20 {
            let dir = temp(&format!("race-{round}"));
            let openers: Vec<_> = (0..6)
                .map(|_| {
                    let dir = dir.clone();
                    std::thread::spawn(move || Store::open(&dir).map(|s| s.schema_version().unwrap()))
                })
                .collect();
            for o in openers {
                assert_eq!(o.join().unwrap().unwrap(), MIGRATIONS.len() as i64);
            }
        }
    }

    #[test]
    fn opening_retries_when_another_migration_outlasts_the_busy_timeout() {
        let dir = temp("migration-busy");
        std::fs::create_dir_all(&dir).unwrap();
        let owner = Connection::open(path(&dir)).unwrap();
        owner.pragma_update(None, "journal_mode", "WAL").unwrap();
        owner.execute_batch("BEGIN IMMEDIATE").unwrap();
        let opener = std::thread::spawn(move || Store::open(&dir).map(|s| s.schema_version().unwrap()));
        std::thread::sleep(Duration::from_millis(2300));
        owner.execute_batch("COMMIT").unwrap();
        assert_eq!(opener.join().unwrap().unwrap(), MIGRATIONS.len() as i64);
    }

    #[cfg(unix)]
    #[test]
    fn the_file_is_the_users_alone() {
        use std::os::unix::fs::PermissionsExt;
        let dir = temp("mode");
        Store::open(&dir).unwrap();
        let mode = std::fs::metadata(path(&dir)).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }

    #[test]
    fn full_text_search_is_built_in() {
        let store = Store::open(&temp("fts")).unwrap();
        store
            .conn
            .execute_batch(
                "CREATE VIRTUAL TABLE t USING fts5(body); INSERT INTO t VALUES ('a roost of vultures');",
            )
            .unwrap();
        let hits: i64 = store
            .conn
            .query_row("SELECT count(*) FROM t WHERE t MATCH 'vultures'", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(hits, 1);
    }
}
