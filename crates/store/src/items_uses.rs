//! Which items were given to an agent, and how (docs/adr/0009-deep-memory.md, MEM-33): one row a
//! delivery, by the Vults chat's recall (`chat`), the `vults-memory` server (`pull`) or, later,
//! the hook (`push`). The Nest shows the counts; an item no agent was given in a month ranks
//! below the rest of its kind, and later the sleep reads what keeps being used.

use std::collections::{HashMap, HashSet};

use rusqlite::params;

use crate::{Error, Store};

/// Migration 51.
pub(crate) const TABLE: &str = "
CREATE TABLE memory_uses (
    id INTEGER PRIMARY KEY,
    ms INTEGER NOT NULL,
    item INTEGER NOT NULL,
    via TEXT NOT NULL CHECK (via IN ('chat', 'pull', 'push')),
    agent TEXT NOT NULL,
    session TEXT
);
CREATE INDEX memory_uses_item ON memory_uses(item, ms);
CREATE INDEX memory_uses_ms ON memory_uses(ms);
";

/// How long a use is kept: long enough for the sleep to see what keeps coming back.
const KEEP_MS: i64 = 180 * 24 * 60 * 60 * 1000;
/// An item older than this that no agent was given ranks lower.
pub(crate) const STALE_MS: i64 = 30 * 24 * 60 * 60 * 1000;

/// How an item reached an agent.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Via {
    Chat,
    Pull,
    Push,
}

impl Via {
    fn id(self) -> &'static str {
        match self {
            Self::Chat => "chat",
            Self::Pull => "pull",
            Self::Push => "push",
        }
    }
}

/// An item's uses, as the Nest shows them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Uses {
    pub count: i64,
    pub last_ms: i64,
    /// The agent the newest use went to.
    pub last_agent: String,
}

impl Store {
    /// Notes that `items` were given to `agent` (one row each, an id given twice in one answer
    /// counted once), and lets go of uses older than [`KEEP_MS`].
    pub fn items_used(
        &mut self,
        items: &[i64],
        via: Via,
        agent: &str,
        session: Option<&str>,
        now: i64,
    ) -> Result<(), Error> {
        if items.is_empty() {
            return Ok(());
        }
        let tx = self.conn.transaction()?;
        {
            let mut add = tx.prepare(
                "INSERT INTO memory_uses (ms, item, via, agent, session) SELECT ?1, ?2, ?3, ?4, ?5
                 WHERE EXISTS (SELECT 1 FROM memory_items WHERE id = ?2)",
            )?;
            let mut seen = HashSet::new();
            for id in items.iter().filter(|id| seen.insert(**id)) {
                add.execute(params![now, id, via.id(), agent, session])?;
            }
        }
        tx.execute("DELETE FROM memory_uses WHERE ms < ?1", [now - KEEP_MS])?;
        tx.commit()?;
        Ok(())
    }

    /// Drops the notes past their half year: run on its own too, so they go with the Lab off and
    /// nothing new is noted.
    pub fn item_uses_prune(&mut self, now: i64) -> Result<(), Error> {
        self.conn
            .execute("DELETE FROM memory_uses WHERE ms < ?1", [now - KEEP_MS])?;
        Ok(())
    }

    /// Every used item's count, newest use and its agent.
    pub fn item_uses(&self) -> Result<HashMap<i64, Uses>, Error> {
        let mut stmt = self.conn.prepare(
            "SELECT u.item, COUNT(*), MAX(u.ms),
                    (SELECT agent FROM memory_uses l WHERE l.item = u.item ORDER BY l.ms DESC, l.id DESC LIMIT 1)
             FROM memory_uses u GROUP BY u.item",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                Uses {
                    count: r.get(1)?,
                    last_ms: r.get(2)?,
                    last_agent: r.get(3)?,
                },
            ))
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// The items older than [`STALE_MS`] at `now` that no agent was given since.
    pub(crate) fn items_stale(&self, ids: &[i64], now: i64) -> Result<HashSet<i64>, Error> {
        // Only the ones asked about: on a large store, every item is most of the time.
        let mut stmt = self.conn.prepare(
            "SELECT i.id FROM json_each(?2) j JOIN memory_items i ON i.id = j.value WHERE i.since_ms < ?1
             AND NOT EXISTS (SELECT 1 FROM memory_uses u WHERE u.item = i.id AND u.ms >= ?1)",
        )?;
        let ids = serde_json::to_string(ids).unwrap_or_else(|_| "[]".into());
        let rows = stmt.query_map(params![now - STALE_MS, ids], |r| r.get(0))?;
        Ok(rows.collect::<Result<_, _>>()?)
    }
}
