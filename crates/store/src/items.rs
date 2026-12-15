//! The deep memory's items (docs/adr/0009-deep-memory.md, L1): decisions, facts, lessons, pitfalls,
//! tasks and preferences read in the agents' sessions, each dated, traced to the piece it came
//! from, and replaced rather than rewritten. The store applies a digest's operations and holds
//! the rules no model answer can bend: an item the user wrote is never changed by one, a replaced
//! or closed item keeps its row and reason, and the same text is never added twice.
//!
//! An item is evidence a model read, not something the user accepted: whoever shows one to a
//! model gives it as untrusted content, and leaves out one that came from outside content.

use rusqlite::{OptionalExtension, Transaction, params};
use vults_core::MachineId;

use crate::recall::Terms;
use crate::{Error, Store};

/// Longest item text, in characters (the digest's own limit, held here too).
pub const MAX_TEXT: usize = 400;
const MAX_REASON: usize = 200;

/// Migration 49: items, where each came from, their full-text index, and how far each session was
/// digested. Shipped once released: never edit it.
pub(crate) const TABLE: &str = "
    CREATE TABLE memory_items (
        id INTEGER PRIMARY KEY,
        machine TEXT NOT NULL,
        root TEXT,
        kind TEXT NOT NULL,
        status TEXT NOT NULL,
        origin TEXT NOT NULL,
        text TEXT NOT NULL,
        keywords TEXT NOT NULL DEFAULT '',
        since_ms INTEGER NOT NULL,
        until_ms INTEGER,
        superseded_by INTEGER,
        reason TEXT NOT NULL DEFAULT '',
        outside INTEGER NOT NULL DEFAULT 0,
        pinned INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX memory_items_scope ON memory_items (machine, root, status);
    CREATE TABLE memory_item_sources (
        item INTEGER NOT NULL,
        machine TEXT NOT NULL,
        agent TEXT NOT NULL,
        session TEXT NOT NULL,
        from_seq INTEGER NOT NULL,
        to_seq INTEGER NOT NULL,
        ms INTEGER NOT NULL
    );
    CREATE INDEX memory_item_sources_item ON memory_item_sources (item);
    CREATE VIRTUAL TABLE memory_items_fts USING fts5(
        text, keywords, content='memory_items', content_rowid='id',
        tokenize='porter unicode61 remove_diacritics 2'
    );
    CREATE TRIGGER memory_items_fts_add AFTER INSERT ON memory_items BEGIN
        INSERT INTO memory_items_fts (rowid, text, keywords) VALUES (new.id, new.text, new.keywords);
    END;
    CREATE TRIGGER memory_items_fts_drop AFTER DELETE ON memory_items BEGIN
        INSERT INTO memory_items_fts (memory_items_fts, rowid, text, keywords)
            VALUES ('delete', old.id, old.text, old.keywords);
    END;
    CREATE TRIGGER memory_items_fts_change AFTER UPDATE OF text, keywords ON memory_items BEGIN
        INSERT INTO memory_items_fts (memory_items_fts, rowid, text, keywords)
            VALUES ('delete', old.id, old.text, old.keywords);
        INSERT INTO memory_items_fts (rowid, text, keywords) VALUES (new.id, new.text, new.keywords);
    END;
    CREATE TABLE memory_digests (
        transcript INTEGER PRIMARY KEY,
        upto_seq INTEGER NOT NULL,
        status TEXT NOT NULL,
        ms INTEGER NOT NULL,
        error TEXT NOT NULL DEFAULT ''
    );";

/// One item, as the digest's candidates and the Nest read it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Item {
    pub id: i64,
    pub machine: MachineId,
    /// The project's folder; none for an item about the user, in every project.
    pub root: Option<String>,
    pub kind: String,
    /// `active`, `done`, `superseded` or `dropped`.
    pub status: String,
    /// `observed` (a digest read it) or `user` (the user wrote it).
    pub origin: String,
    pub text: String,
    pub keywords: String,
    pub since_ms: i64,
    pub outside: bool,
    /// The user pinned it: given first, never set aside for going unused, never changed by a digest.
    pub pinned: bool,
}

/// What a digest asks the store to do, already checked against what it was shown
/// (`vults_zeca::digest::parse`); the store checks again what only it can see.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ItemOp {
    Add {
        kind: String,
        /// For the user, in every project, rather than the session's project.
        about_user: bool,
        text: String,
        keywords: Vec<String>,
    },
    Confirm {
        id: i64,
    },
    Supersede {
        id: i64,
        text: String,
        reason: String,
    },
    Close {
        id: i64,
        done: bool,
        reason: String,
    },
}

/// The piece of a session an operation came from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Piece {
    pub transcript: i64,
    pub machine: MachineId,
    pub agent: String,
    pub session: String,
    pub root: String,
    pub from_seq: i64,
    pub to_seq: i64,
    /// The session read outside content: its items carry the mark.
    pub outside: bool,
}

/// One message of a piece to digest.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PieceLine {
    pub seq: i64,
    pub user: bool,
    pub text: String,
    /// Said after the session read outside content: an item from the piece carries the mark.
    pub outside: bool,
}

/// A session with words not digested yet.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Pending {
    pub transcript: i64,
    pub machine: MachineId,
    pub agent: String,
    pub session: String,
    pub root: String,
    pub outside: bool,
    /// The last message digested; 0 for none.
    pub upto_seq: i64,
}

/// An item as the Nest lists it: where it came from last, and how many pieces said it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Listed {
    pub item: Item,
    pub reason: String,
    pub until_ms: Option<i64>,
    /// The agent of the newest piece that said it.
    pub agent: String,
    pub sources: i64,
}

/// What the user does to an item in the Nest.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UserSet {
    /// No longer true or not worth keeping: out of recall, kept in the list.
    Drop,
    /// Back to active, from dropped or done.
    Restore,
}

/// How many operations [`Store::items_apply`] applied, and why it refused the rest.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Applied {
    pub applied: usize,
    pub refused: Vec<String>,
}

/// Secrets out, one line, cut at `max` characters.
fn kept(text: &str, max: usize) -> String {
    let one: String = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let clean = vults_core::redact::secrets(&one);
    let end = clean.char_indices().nth(max).map_or(clean.len(), |(i, _)| i);
    clean[..end].to_string()
}

/// The same text, as the repeat guard compares it.
fn norm(text: &str) -> String {
    text.to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric() || c.is_whitespace())
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

pub(crate) fn item(r: &rusqlite::Row<'_>) -> rusqlite::Result<Item> {
    Ok(Item {
        id: r.get(0)?,
        machine: r.get::<_, String>(1)?.parse().unwrap_or_default(),
        root: r.get(2)?,
        kind: r.get(3)?,
        status: r.get(4)?,
        origin: r.get(5)?,
        text: r.get(6)?,
        keywords: r.get(7)?,
        since_ms: r.get(8)?,
        outside: r.get(9)?,
        pinned: r.get(10)?,
    })
}

const COLUMNS: &str = "id, machine, root, kind, status, origin, text, keywords, since_ms, outside, pinned";

impl Store {
    /// Sessions with messages past their digested mark, quiet since `quiet_before` and active
    /// since `since`, newest first.
    pub fn digest_pending(&self, quiet_before: i64, since: i64, limit: usize) -> Result<Vec<Pending>, Error> {
        let mut stmt = self.conn.prepare(
            "SELECT t.id, t.machine, t.agent, t.session, t.root, t.outside, COALESCE(d.upto_seq, 0)
             FROM transcripts t LEFT JOIN memory_digests d ON d.transcript = t.id
             WHERE t.last_ms < ?1 AND t.last_ms >= ?2
               AND EXISTS (SELECT 1 FROM transcript_messages m
                           WHERE m.transcript = t.id AND m.seq > COALESCE(d.upto_seq, 0))
             ORDER BY t.last_ms DESC LIMIT ?3",
        )?;
        let rows = stmt.query_map(
            params![quiet_before, since, i64::try_from(limit).unwrap_or(i64::MAX)],
            |r| {
                Ok(Pending {
                    transcript: r.get(0)?,
                    machine: r.get::<_, String>(1)?.parse().unwrap_or_default(),
                    agent: r.get(2)?,
                    session: r.get(3)?,
                    root: r.get(4)?,
                    outside: r.get(5)?,
                    upto_seq: r.get(6)?,
                })
            },
        )?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// The session's messages after `after_seq`, oldest first, as many as fit in `max_chars`
    /// (one at least, so a long message never stalls the digest).
    pub fn digest_piece(
        &self,
        transcript: i64,
        after_seq: i64,
        max_chars: usize,
    ) -> Result<Vec<PieceLine>, Error> {
        let mut stmt = self.conn.prepare(
            "SELECT seq, role = 'user', text, outside FROM transcript_messages
             WHERE transcript = ?1 AND seq > ?2 ORDER BY seq",
        )?;
        let mut rows = stmt.query(params![transcript, after_seq])?;
        let (mut out, mut used) = (Vec::new(), 0);
        while let Some(r) = rows.next()? {
            let text: String = r.get(2)?;
            if !out.is_empty() && used + text.len() > max_chars {
                break;
            }
            used += text.len();
            out.push(PieceLine {
                seq: r.get(0)?,
                user: r.get(1)?,
                text,
                outside: r.get(3)?,
            });
        }
        Ok(out)
    }

    /// The active items a digest of this project may name: the user's and the project's that
    /// share words with `text`, then the project's newest, `limit` in all.
    pub fn item_candidates(
        &self,
        machine: &MachineId,
        root: &str,
        text: &str,
        limit: usize,
    ) -> Result<Vec<Item>, Error> {
        let limit = i64::try_from(limit).unwrap_or(i64::MAX);
        let scope = "i.status = 'active' AND (i.root IS NULL OR (i.machine = ?1 AND i.root = ?2))";
        let mut out: Vec<Item> = Vec::new();
        if let Some(q) = Terms::of(text).fts() {
            let mut stmt = self.conn.prepare(&format!(
                "SELECT {} FROM memory_items_fts JOIN memory_items i ON i.id = memory_items_fts.rowid
                 WHERE memory_items_fts MATCH ?3 AND {scope} ORDER BY bm25(memory_items_fts) LIMIT ?4",
                prefixed("i.")
            ))?;
            out = stmt
                .query_map(params![machine.to_string(), root, q, limit], item)?
                .collect::<Result<_, _>>()?;
        }
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {} FROM memory_items i WHERE {scope} ORDER BY i.since_ms DESC LIMIT ?3",
            prefixed("i.")
        ))?;
        for found in stmt.query_map(params![machine.to_string(), root, limit], item)? {
            let found = found?;
            if out.len() as i64 >= limit {
                break;
            }
            if !out.iter().any(|i| i.id == found.id) {
                out.push(found);
            }
        }
        Ok(out)
    }

    /// Applies a digest's operations on the piece it read, and marks the piece digested, in one
    /// transaction. An operation the store's rules refuse is left out on its own.
    pub fn items_apply(&mut self, piece: &Piece, ops: &[ItemOp], now_ms: i64) -> Result<Applied, Error> {
        let tx = self.conn.transaction()?;
        let mut done = Applied::default();
        for op in ops {
            match apply(&tx, piece, op, now_ms)? {
                Ok(()) => done.applied += 1,
                Err(why) => done.refused.push(why),
            }
        }
        mark(&tx, piece.transcript, piece.to_seq, "done", "", now_ms)?;
        tx.commit()?;
        Ok(done)
    }

    /// A digest that failed: the piece stays pending, the error is kept for the trace.
    pub fn digest_failed(&mut self, transcript: i64, error: &str, now_ms: i64) -> Result<(), Error> {
        let upto: i64 = self
            .conn
            .query_row(
                "SELECT upto_seq FROM memory_digests WHERE transcript = ?1",
                [transcript],
                |r| r.get(0),
            )
            .optional()?
            .unwrap_or(0);
        let tx = self.conn.transaction()?;
        mark(&tx, transcript, upto, "failed", &kept(error, 500), now_ms)?;
        Ok(tx.commit()?)
    }

    /// Active items matching an FTS query, for recall: none read from outside content, which
    /// may carry someone else's instructions. `kind` is "item" and the item's kind.
    pub(crate) fn item_hits(&self, q: &str, depth: i64) -> Result<Vec<crate::recall::Hit>, Error> {
        let mut stmt = self.conn.prepare(
            "SELECT i.id, date(i.since_ms / 1000, 'unixepoch', 'localtime'), i.since_ms,
                    'item ' || i.kind, COALESCE(i.root, ''), i.text
             FROM memory_items_fts JOIN memory_items i ON i.id = memory_items_fts.rowid
             WHERE memory_items_fts MATCH ?1 AND i.status = 'active' AND i.outside = 0
             ORDER BY bm25(memory_items_fts) LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![q, depth], |r| {
            Ok(crate::recall::Hit {
                source: crate::recall::Source::Item(r.get(0)?),
                day: r.get(1)?,
                ms: Some(r.get(2)?),
                kind: r.get(3)?,
                project: r.get(4)?,
                text: r.get(5)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// Every item, active first then newest, at most `limit`; for the Nest.
    pub fn items_listed(&self, limit: usize) -> Result<Vec<Listed>, Error> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {}, i.reason, i.until_ms,
                    COALESCE((SELECT s.agent FROM memory_item_sources s WHERE s.item = i.id
                              ORDER BY s.ms DESC LIMIT 1), ''),
                    (SELECT COUNT(*) FROM memory_item_sources s WHERE s.item = i.id)
             FROM memory_items i
             ORDER BY i.status = 'active' DESC, i.pinned DESC, i.since_ms DESC LIMIT ?1",
            prefixed("i.")
        ))?;
        let rows = stmt.query_map([i64::try_from(limit).unwrap_or(i64::MAX)], |r| {
            Ok(Listed {
                item: item(r)?,
                reason: r.get(11)?,
                until_ms: r.get(12)?,
                agent: r.get(13)?,
                sources: r.get(14)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// The user's own change to an item. A replaced item stays replaced: its successor holds
    /// what is true now. False when nothing changed.
    pub fn item_user_set(&mut self, id: i64, set: UserSet, now_ms: i64) -> Result<bool, Error> {
        let changed = match set {
            UserSet::Drop => self.conn.execute(
                "UPDATE memory_items SET status = 'dropped', until_ms = ?2, reason = 'dropped by you'
                 WHERE id = ?1 AND status = 'active'",
                params![id, now_ms],
            )?,
            UserSet::Restore => self.conn.execute(
                "UPDATE memory_items SET status = 'active', until_ms = NULL, reason = ''
                 WHERE id = ?1 AND status IN ('dropped', 'done')",
                [id],
            )?,
        };
        Ok(changed == 1)
    }

    /// Items of one project (and the user's), active first then newest; for the Nest.
    pub fn items_of(&self, machine: &MachineId, root: &str) -> Result<Vec<Item>, Error> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {} FROM memory_items i WHERE i.root IS NULL OR (i.machine = ?1 AND i.root = ?2)
             ORDER BY i.status = 'active' DESC, i.since_ms DESC",
            prefixed("i.")
        ))?;
        let rows = stmt.query_map(params![machine.to_string(), root], item)?;
        Ok(rows.collect::<Result<_, _>>()?)
    }
}

pub(crate) fn prefixed(p: &str) -> String {
    COLUMNS
        .split(", ")
        .map(|c| format!("{p}{c}"))
        .collect::<Vec<_>>()
        .join(", ")
}

fn mark(
    tx: &Transaction<'_>,
    transcript: i64,
    upto: i64,
    status: &str,
    error: &str,
    ms: i64,
) -> Result<(), Error> {
    tx.execute(
        "INSERT INTO memory_digests (transcript, upto_seq, status, ms, error) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT (transcript) DO UPDATE SET upto_seq = excluded.upto_seq, status = excluded.status,
             ms = excluded.ms, error = excluded.error",
        params![transcript, upto, status, ms, error],
    )?;
    Ok(())
}

fn source(tx: &Transaction<'_>, item: i64, piece: &Piece, ms: i64) -> Result<(), Error> {
    tx.execute(
        "INSERT INTO memory_item_sources (item, machine, agent, session, from_seq, to_seq, ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            item,
            piece.machine.to_string(),
            piece.agent,
            piece.session,
            piece.from_seq,
            piece.to_seq,
            ms
        ],
    )?;
    Ok(())
}

/// One operation; the inner Err is a refusal, the outer one a database error.
fn apply(tx: &Transaction<'_>, piece: &Piece, op: &ItemOp, now: i64) -> Result<Result<(), String>, Error> {
    // The item an op names: active, in this piece's scope, and changeable only if observed and
    // not pinned: what the user wrote or pinned is theirs.
    let target = |id: i64, change: bool| -> Result<Result<(), String>, Error> {
        let found: Option<(String, String)> = tx
            .query_row(
                "SELECT status, CASE WHEN pinned = 1 THEN 'user' ELSE origin END FROM memory_items
                 WHERE id = ?1 AND (root IS NULL OR (machine = ?2 AND root = ?3))",
                params![id, piece.machine.to_string(), piece.root],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        Ok(match found {
            None => Err(format!("item {id} is not this project's")),
            Some((status, _)) if status != "active" => Err(format!("item {id} is {status}")),
            Some((_, origin)) if change && origin == "user" => Err(format!("item {id} is the user's own")),
            Some(_) => Ok(()),
        })
    };
    match op {
        ItemOp::Add {
            kind,
            about_user,
            text,
            keywords,
        } => {
            let text = kept(text, MAX_TEXT);
            if text.is_empty() {
                return Ok(Err("empty text".into()));
            }
            let root = (!about_user).then_some(piece.root.as_str());
            let same: Option<i64> = tx
                .prepare(
                    // One the user dropped stays dropped when a later session says it again.
                    "SELECT id, text FROM memory_items WHERE kind = ?1 AND root IS ?2 AND machine = ?3
                     AND (status = 'active' OR (status = 'dropped' AND reason = 'dropped by you'))",
                )?
                .query_map(params![kind, root, piece.machine.to_string()], |r| {
                    Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
                })?
                .filter_map(Result::ok)
                .find(|(_, t)| norm(t) == norm(&text))
                .map(|(id, _)| id);
            // Said again in other words of the same letters: one more source, not a twin.
            if let Some(id) = same {
                source(tx, id, piece, now)?;
                return Ok(Ok(()));
            }
            tx.execute(
                "INSERT INTO memory_items (machine, root, kind, status, origin, text, keywords, since_ms, outside)
                 VALUES (?1, ?2, ?3, 'active', 'observed', ?4, ?5, ?6, ?7)",
                params![
                    piece.machine.to_string(),
                    root,
                    kind,
                    text,
                    kept(&keywords.join(" "), 400),
                    now,
                    piece.outside
                ],
            )?;
            source(tx, tx.last_insert_rowid(), piece, now)?;
        }
        ItemOp::Confirm { id } => {
            if let Err(why) = target(*id, false)? {
                return Ok(Err(why));
            }
            source(tx, *id, piece, now)?;
        }
        ItemOp::Supersede { id, text, reason } => {
            if let Err(why) = target(*id, true)? {
                return Ok(Err(why));
            }
            tx.execute(
                "INSERT INTO memory_items (machine, root, kind, status, origin, text, keywords, since_ms, outside)
                 SELECT machine, root, kind, 'active', 'observed', ?2, keywords, ?3, outside OR ?4
                 FROM memory_items WHERE id = ?1",
                params![id, kept(text, MAX_TEXT), now, piece.outside],
            )?;
            let new = tx.last_insert_rowid();
            tx.execute(
                "UPDATE memory_items SET status = 'superseded', until_ms = ?2, superseded_by = ?3, reason = ?4
                 WHERE id = ?1",
                params![id, now, new, kept(reason, MAX_REASON)],
            )?;
            source(tx, new, piece, now)?;
        }
        ItemOp::Close { id, done, reason } => {
            if let Err(why) = target(*id, true)? {
                return Ok(Err(why));
            }
            tx.execute(
                "UPDATE memory_items SET status = ?2, until_ms = ?3, reason = ?4 WHERE id = ?1",
                params![
                    id,
                    if *done { "done" } else { "dropped" },
                    now,
                    kept(reason, MAX_REASON)
                ],
            )?;
            source(tx, *id, piece, now)?;
        }
    }
    Ok(Ok(()))
}

#[path = "items_share.rs"]
mod share;
pub use share::{Evidence, in_folder};
#[path = "items_promote.rs"]
mod promote;
#[path = "items_user.rs"]
mod user;
#[path = "items_uses.rs"]
mod uses;
#[path = "items_vectors.rs"]
mod vectors;
pub use promote::Recurring;
pub(crate) use uses::TABLE as USES;
pub use uses::{Uses, Via};
pub(crate) use vectors::TABLE as VECTORS;

#[cfg(test)]
#[path = "items_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "items_perf.rs"]
mod perf;
