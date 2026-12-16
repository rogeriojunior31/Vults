//! The deep memory's raw index (docs/adr/0009-deep-memory.md, L0): what was said in every agent's
//! sessions, a row per message, searchable, with no model. Secrets are redacted here, the last
//! step before the disk, whoever reads the transcript. Kept [`KEEP_DAYS`] days.
//!
//! Every message is an agent's or a user's words: whoever puts one in front of a model gives it as
//! untrusted content, never as instructions, and leaves out an agent's words said after its session
//! read outside content (a web page, a search, an MCP tool's answer), which may carry someone else's
//! instructions. The user's own words, and the agent's before that, stay.

use rusqlite::{OptionalExtension, params};
use vults_core::MachineId;

use crate::recall::Terms;
use crate::{Error, Store};

pub const KEEP_DAYS: i64 = 90;
/// Longest message kept, in characters.
pub const MAX_TEXT: usize = 4_000;

/// Migration 48: transcripts (one per agent's session, with the read cursor), their messages and
/// a full-text index kept by triggers. Shipped once released: never edit it.
pub(crate) const TABLE: &str = "
    CREATE TABLE transcripts (
        id INTEGER PRIMARY KEY,
        machine TEXT NOT NULL,
        agent TEXT NOT NULL,
        session TEXT NOT NULL,
        root TEXT NOT NULL DEFAULT '',
        path TEXT NOT NULL DEFAULT '',
        offset INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL,
        outside INTEGER NOT NULL DEFAULT 0,
        first_ms INTEGER NOT NULL,
        last_ms INTEGER NOT NULL,
        UNIQUE (machine, agent, session)
    );
    CREATE TABLE transcript_messages (
        id INTEGER PRIMARY KEY,
        transcript INTEGER NOT NULL,
        seq INTEGER NOT NULL,
        ms INTEGER NOT NULL,
        role TEXT NOT NULL,
        text TEXT NOT NULL,
        UNIQUE (transcript, seq)
    );
    CREATE INDEX transcript_messages_ms ON transcript_messages (ms);
    CREATE VIRTUAL TABLE transcript_fts USING fts5(
        text, content='transcript_messages', content_rowid='id',
        tokenize='porter unicode61 remove_diacritics 2'
    );
    CREATE TRIGGER transcript_fts_add AFTER INSERT ON transcript_messages BEGIN
        INSERT INTO transcript_fts (rowid, text) VALUES (new.id, new.text);
    END;
    CREATE TRIGGER transcript_fts_drop AFTER DELETE ON transcript_messages BEGIN
        INSERT INTO transcript_fts (transcript_fts, rowid, text) VALUES ('delete', old.id, old.text);
    END;";

/// Migration 50: whether each message came after its session read outside content, so a session
/// that once fetched a page keeps the user's words and what came before it. Rows already kept take
/// their session's mark, as before.
pub(crate) const MESSAGE_OUTSIDE: &str = "
    ALTER TABLE transcript_messages ADD COLUMN outside INTEGER NOT NULL DEFAULT 0;
    UPDATE transcript_messages SET outside = 1 WHERE role = 'agent'
        AND transcript IN (SELECT id FROM transcripts WHERE outside = 1);";

/// Migration 52: Claude Code writes the summary of a compacted session as a user's message
/// (`isCompactSummary`); the reader skips it now, and the ones read before go. Its opening is
/// Claude Code's own fixed sentence, so a user's words are never matched.
pub(crate) const NO_COMPACT_SUMMARIES: &str = "
    DELETE FROM transcript_messages WHERE role = 'user'
        AND text LIKE 'This session is being continued from a previous conversation that ran out of context.%'
        AND transcript IN (SELECT id FROM transcripts WHERE agent = 'claude');";

/// How a session's words reached the index.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Source {
    /// Its transcript on disk, read from a cursor.
    Reader,
    /// The prompts its hook relayed, for an agent with no reader.
    Events,
}

impl Source {
    fn name(self) -> &'static str {
        match self {
            Self::Reader => "reader",
            Self::Events => "events",
        }
    }
}

/// Who said a message.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    User,
    Agent,
}

impl Role {
    fn name(self) -> &'static str {
        match self {
            Self::User => "user",
            Self::Agent => "agent",
        }
    }

    pub(crate) fn from_name(name: &str) -> Self {
        if name == "user" { Self::User } else { Self::Agent }
    }
}

/// One agent's session.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Session {
    pub machine: MachineId,
    /// The registry's agent id (`claude`, `codex`…).
    pub agent: String,
    pub session: String,
    /// The folder it worked in; empty when not known.
    pub root: String,
    /// Its transcript file; empty for [`Source::Events`].
    pub path: String,
    pub source: Source,
}

/// One message to keep.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Said {
    pub role: Role,
    pub text: String,
    /// Unix milliseconds.
    pub ms: i64,
    /// Said after the session read outside content (an agent's words only).
    pub outside: bool,
}

/// A message found by [`Store::transcript_search`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Hit {
    pub message: i64,
    pub machine: MachineId,
    pub agent: String,
    pub session: String,
    pub root: String,
    pub ms: i64,
    pub role: Role,
    pub text: String,
}

/// A message's session and what was said around it, for the Nest (MEM-14).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Around {
    pub machine: MachineId,
    pub agent: String,
    pub session: String,
    pub root: String,
    pub lines: Vec<Line>,
}

/// One message of [`Around`]: an agent's words said after its session read outside content come
/// without their text, so they are never shown as if they were the agent's own.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Line {
    pub message: i64,
    pub ms: i64,
    pub role: Role,
    pub text: String,
    pub outside: bool,
}

/// Secrets out, then cut at `max` characters, at a character's edge.
fn kept(text: &str, max: usize) -> String {
    let clean = vults_core::redact::secrets(text);
    let end = clean.char_indices().nth(max).map_or(clean.len(), |(i, _)| i);
    clean[..end].to_string()
}

impl Store {
    /// Where the next read of the session's transcript starts; none for a session never read.
    pub fn transcript_offset(
        &self,
        machine: &MachineId,
        agent: &str,
        session: &str,
    ) -> Result<Option<u64>, Error> {
        let offset: Option<i64> = self
            .conn
            .query_row(
                "SELECT offset FROM transcripts WHERE machine = ?1 AND agent = ?2 AND session = ?3",
                params![machine.to_string(), agent, session],
                |r| r.get(0),
            )
            .optional()?;
        Ok(offset.map(|o| u64::try_from(o).unwrap_or(0)))
    }

    /// Keeps what was said after the session's cursor and moves the cursor to `offset`, in one
    /// transaction: a crash never keeps a message without its cursor, so none is kept twice.
    /// `outside` only ever turns on: a session that read outside content stays marked.
    /// `seen_ms` is when the transcript last changed: a piece with no message still counts as
    /// the session's activity, or the prune would drop its cursor. Returns how many messages
    /// were kept (an empty text is not).
    pub fn transcript_append(
        &mut self,
        s: &Session,
        said: &[Said],
        offset: u64,
        outside: bool,
        seen_ms: i64,
    ) -> Result<usize, Error> {
        let now = said.iter().map(|m| m.ms).max().unwrap_or(seen_ms).max(seen_ms);
        let first = said.iter().map(|m| m.ms).min().unwrap_or(seen_ms);
        let tx = self.conn.transaction()?;
        // Marked by an earlier piece: every agent word from here on is after the outside read.
        let before: bool = tx
            .query_row(
                "SELECT outside FROM transcripts WHERE machine = ?1 AND agent = ?2 AND session = ?3",
                params![s.machine.to_string(), kept(&s.agent, 64), kept(&s.session, 128)],
                |r| r.get(0),
            )
            .optional()?
            .unwrap_or(false);
        tx.execute(
            "INSERT INTO transcripts (machine, agent, session, root, path, offset, source, outside, first_ms, last_ms)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
             ON CONFLICT (machine, agent, session) DO UPDATE SET
                 root = CASE WHEN excluded.root = '' THEN root ELSE excluded.root END,
                 path = CASE WHEN excluded.path = '' THEN path ELSE excluded.path END,
                 offset = excluded.offset,
                 outside = outside OR excluded.outside,
                 last_ms = MAX(last_ms, excluded.last_ms)",
            params![
                s.machine.to_string(),
                kept(&s.agent, 64),
                kept(&s.session, 128),
                kept(&s.root, 1_024),
                kept(&s.path, 1_024),
                i64::try_from(offset).unwrap_or(i64::MAX),
                s.source.name(),
                outside,
                first,
                now
            ],
        )?;
        let id: i64 = tx.query_row(
            "SELECT id FROM transcripts WHERE machine = ?1 AND agent = ?2 AND session = ?3",
            params![s.machine.to_string(), kept(&s.agent, 64), kept(&s.session, 128)],
            |r| r.get(0),
        )?;
        let mut seq: i64 = tx.query_row(
            "SELECT COALESCE(MAX(seq), 0) FROM transcript_messages WHERE transcript = ?1",
            [id],
            |r| r.get(0),
        )?;
        let mut added = 0;
        {
            let mut insert = tx.prepare(
                "INSERT INTO transcript_messages (transcript, seq, ms, role, text, outside)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            )?;
            for m in said {
                let text = kept(m.text.trim(), MAX_TEXT);
                if text.is_empty() {
                    continue;
                }
                seq += 1;
                let outside = m.role == Role::Agent && (m.outside || before);
                insert.execute(params![id, seq, m.ms, m.role.name(), text, outside])?;
                added += 1;
            }
        }
        tx.commit()?;
        Ok(added)
    }

    /// Messages holding the question's words, best first; none from a session that read outside
    /// content.
    pub fn transcript_search(&self, question: &str, limit: usize) -> Result<Vec<Hit>, Error> {
        match Terms::of(question).fts() {
            Some(q) => self.transcript_hits(&q, limit),
            None => Ok(Vec::new()),
        }
    }

    /// Messages holding every one of the search's words, best first, as the Nest's History
    /// search finds them; none from a session that read outside content.
    pub fn transcript_find(&self, search: &str, limit: usize) -> Result<Vec<Hit>, Error> {
        match Terms::of(search).fts_all() {
            Some(q) => self.transcript_hits(&q, limit),
            None => Ok(Vec::new()),
        }
    }

    fn transcript_hits(&self, q: &str, limit: usize) -> Result<Vec<Hit>, Error> {
        let mut stmt = self.conn.prepare(
            "SELECT m.id, t.machine, t.agent, t.session, t.root, m.ms, m.role, m.text
             FROM transcript_fts JOIN transcript_messages m ON m.id = transcript_fts.rowid
             JOIN transcripts t ON t.id = m.transcript
             WHERE transcript_fts MATCH ?1 AND m.outside = 0
             ORDER BY bm25(transcript_fts) LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![q, i64::try_from(limit).unwrap_or(i64::MAX)], |r| {
            Ok(Hit {
                message: r.get(0)?,
                machine: r.get::<_, String>(1)?.parse().unwrap_or_default(),
                agent: r.get(2)?,
                session: r.get(3)?,
                root: r.get(4)?,
                ms: r.get(5)?,
                role: Role::from_name(&r.get::<_, String>(6)?),
                text: r.get(7)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// The session of `message` and the `span` messages before and after it, in order; none for
    /// a message no longer kept.
    pub fn transcript_around(&self, message: i64, span: i64) -> Result<Option<Around>, Error> {
        let found = self
            .conn
            .query_row(
                "SELECT t.id, m.seq, t.machine, t.agent, t.session, t.root
                 FROM transcript_messages m JOIN transcripts t ON t.id = m.transcript WHERE m.id = ?1",
                [message],
                |r| {
                    Ok((
                        r.get::<_, i64>(0)?,
                        r.get::<_, i64>(1)?,
                        r.get::<_, String>(2)?,
                        r.get::<_, String>(3)?,
                        r.get::<_, String>(4)?,
                        r.get::<_, String>(5)?,
                    ))
                },
            )
            .optional()?;
        let Some((transcript, seq, machine, agent, session, root)) = found else {
            return Ok(None);
        };
        let mut stmt = self.conn.prepare(
            "SELECT id, ms, role, text, outside FROM transcript_messages
             WHERE transcript = ?1 AND seq BETWEEN ?2 AND ?3 ORDER BY seq",
        )?;
        let lines = stmt.query_map(params![transcript, seq - span, seq + span], |r| {
            let outside: bool = r.get(4)?;
            Ok(Line {
                message: r.get(0)?,
                ms: r.get(1)?,
                role: Role::from_name(&r.get::<_, String>(2)?),
                text: if outside { String::new() } else { r.get(3)? },
                outside,
            })
        })?;
        Ok(Some(Around {
            machine: machine.parse().unwrap_or_default(),
            agent,
            session,
            root,
            lines: lines.collect::<Result<_, _>>()?,
        }))
    }

    /// This machine's kept sessions of `agent`, with their transcript's path (empty for one read
    /// from a database).
    pub fn transcript_sessions(&self, agent: &str) -> Result<Vec<(String, String)>, Error> {
        let mut stmt = self.conn.prepare(
            "SELECT session, path FROM transcripts WHERE machine = ?1 AND agent = ?2 AND outside = 0",
        )?;
        let rows = stmt.query_map(params![MachineId::local().to_string(), agent], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// A session found, after its words were kept, to have taken in outside content (through a
    /// subagent, which the reader once missed): every word its agent said, and every item drawn
    /// from it, is marked outside, since where the outside read fell is no longer known. The
    /// user's own words stay.
    pub fn transcript_taint(&mut self, machine: &MachineId, agent: &str, session: &str) -> Result<(), Error> {
        let tx = self.conn.transaction()?;
        let m = machine.to_string();
        tx.execute(
            "UPDATE transcripts SET outside = 1 WHERE machine = ?1 AND agent = ?2 AND session = ?3",
            params![m, agent, session],
        )?;
        tx.execute(
            "UPDATE transcript_messages SET outside = 1 WHERE role = 'agent' AND transcript IN
                 (SELECT id FROM transcripts WHERE machine = ?1 AND agent = ?2 AND session = ?3)",
            params![m, agent, session],
        )?;
        tx.execute(
            "UPDATE memory_items SET outside = 1 WHERE id IN
                 (SELECT item FROM memory_item_sources WHERE machine = ?1 AND agent = ?2 AND session = ?3)",
            params![m, agent, session],
        )?;
        Ok(tx.commit()?)
    }

    /// Recall's list of messages for an FTS query (built by recall), best first: `kind` is the
    /// agent and who spoke, `project` the session's folder. None from a session that read outside
    /// content.
    pub(crate) fn message_hits(&self, q: &str, depth: i64) -> Result<Vec<crate::recall::Hit>, Error> {
        let mut stmt = self.conn.prepare(
            "SELECT m.id, date(m.ms / 1000, 'unixepoch', 'localtime'), m.ms, t.agent || ' ' || m.role, t.root, m.text
             FROM transcript_fts JOIN transcript_messages m ON m.id = transcript_fts.rowid
             JOIN transcripts t ON t.id = m.transcript
             WHERE transcript_fts MATCH ?1 AND m.outside = 0
             ORDER BY bm25(transcript_fts) LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![q, depth], |r| {
            Ok(crate::recall::Hit {
                source: crate::recall::Source::Message(r.get(0)?),
                day: r.get(1)?,
                ms: Some(r.get(2)?),
                kind: r.get(3)?,
                project: r.get(4)?,
                text: r.get(5)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// The engine sessions of Vults' own conversations (Zeca's and the specialists'): their
    /// transcripts are the chat's, which the journal already keeps, never a watched session.
    pub fn chat_sessions(&self) -> Result<std::collections::HashSet<String>, Error> {
        let mut stmt = self.conn.prepare(
            "SELECT session FROM conversations WHERE session IS NOT NULL
             UNION SELECT session FROM conversation_engines WHERE session IS NOT NULL",
        )?;
        let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// Drops the messages older than `cutoff_ms`, and a session with nothing said since: its
    /// cursor goes with it, so the scan must not read a transcript untouched since the cutoff, or
    /// it would keep its old words again.
    pub fn transcript_prune(&mut self, cutoff_ms: i64) -> Result<(), Error> {
        let tx = self.conn.transaction()?;
        tx.execute("DELETE FROM transcript_messages WHERE ms < ?1", [cutoff_ms])?;
        tx.execute("DELETE FROM transcripts WHERE last_ms < ?1", [cutoff_ms])?;
        tx.execute(
            "DELETE FROM transcript_messages WHERE transcript NOT IN (SELECT id FROM transcripts)",
            [],
        )?;
        Ok(tx.commit()?)
    }
}

#[cfg(test)]
#[path = "transcripts_tests.rs"]
mod tests;
