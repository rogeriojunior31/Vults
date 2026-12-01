//! Zeca's conversations: each one's engine, folder, title and what
//! resumes it (the CLI's session or thread, or the API's history), and what was said, so a
//! conversation goes on after the app restarts. The CLIs keep their own copy of the context; this
//! is what the chat shows. Kept until the user deletes them (one, or all with Clear history), the
//! newest [`KEEP`] at most.

use rusqlite::{OptionalExtension, params};

use crate::{Error, Store, profiles::Snapshot};

/// A pinned profile is never rewritten, including before a first reply.
/// Migration 34 (T2): a conversation kept at the top of the list, or put away out of it. Pruning
/// past [`KEEP`] never takes a pinned one.
pub(crate) const PIN_ARCHIVE: &str = "ALTER TABLE conversations ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE conversations ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;";

pub(crate) const PROFILE: &str = "ALTER TABLE conversations ADD COLUMN profile TEXT;
CREATE TRIGGER conversation_profile_fixed BEFORE UPDATE OF profile ON conversations
WHEN OLD.profile IS NOT NEW.profile BEGIN SELECT RAISE(ABORT, 'Conversation profile is immutable.'); END;";

/// Migration 7: the tool that first brought outside content into a conversation (Z8), so it
/// still warns when opened again. Shipped: never edit it.
pub(crate) const OUTSIDE: &str = "ALTER TABLE conversations ADD COLUMN outside TEXT;";

/// Migration 8: the frozen context a conversation began with (M2), so its system prompt is the
/// same bytes after a restart. Shipped: never edit it.
pub(crate) const FROZEN: &str = "ALTER TABLE conversations ADD COLUMN frozen TEXT;";

/// Each engine's own session in a conversation it left (handoff v2): switching back resumes it,
/// and only what was said since `covered` (that many of its lines) is handed over.
pub(crate) const ENGINE_SESSIONS: &str = "
    CREATE TABLE conversation_engines (
        conversation INTEGER NOT NULL,
        engine TEXT NOT NULL,
        session TEXT,
        history TEXT,
        covered INTEGER NOT NULL,
        PRIMARY KEY (conversation, engine)
    );";

/// What an engine had when it left a conversation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EngineSession {
    pub session: Option<String>,
    pub history: Option<String>,
    /// How many of the conversation's lines it had seen.
    pub covered: usize,
}

/// Conversations kept; a new one past this drops the one left alone longest.
pub const KEEP: i64 = 200;
/// Longest title kept, in characters.
pub const MAX_TITLE: usize = 80;

/// Migration 5. Ids never come back (`AUTOINCREMENT`): a late line for a deleted conversation must
/// never land in a newer one. Shipped: never edit it.
pub(crate) const TABLE: &str = "
    CREATE TABLE conversations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        engine TEXT NOT NULL,
        folder TEXT NOT NULL,
        title TEXT NOT NULL,
        session TEXT,
        model TEXT,
        effort TEXT,
        settings TEXT NOT NULL,
        history TEXT,
        created_ms INTEGER NOT NULL,
        updated_ms INTEGER NOT NULL
    );
    CREATE INDEX conversations_updated ON conversations (updated_ms);
    CREATE TABLE chat_messages (
        id INTEGER PRIMARY KEY,
        conversation INTEGER NOT NULL,
        who TEXT NOT NULL,
        text TEXT NOT NULL,
        files TEXT NOT NULL,
        ms INTEGER NOT NULL
    );
    CREATE INDEX chat_messages_conversation ON chat_messages (conversation, id);";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct ConversationId(pub i64);

/// A conversation as it starts.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct New {
    /// `claude`, `codex`, or `api:<provider>`.
    pub engine: String,
    /// The folder it works in; `""` for the chat's own.
    pub folder: String,
    pub title: String,
    pub model: Option<String>,
    pub effort: Option<String>,
    /// Which of the user's settings its CLI reads: `isolated`, `user` or `project`.
    pub settings: String,
    /// What follows the persona in its system prompt (M2): the memory as it began.
    pub frozen: Option<String>,
    /// None for Zeca; a complete retained identity for a specialist.
    pub profile: Option<Snapshot>,
}

/// A conversation as read back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Conversation {
    pub id: ConversationId,
    pub engine: String,
    pub folder: String,
    pub title: String,
    /// Claude Code's session id or Codex's thread id; none before the first reply.
    pub session: Option<String>,
    pub model: Option<String>,
    pub effort: Option<String>,
    pub settings: String,
    /// The API chat's wire history, as JSON.
    pub history: Option<String>,
    /// The tool that first brought outside content in, if one did (Z8).
    pub outside: Option<String>,
    /// What follows the persona in its system prompt (M2).
    pub frozen: Option<String>,
    /// None for Zeca; a complete retained identity for a specialist.
    pub profile: Option<Snapshot>,
    /// Unix milliseconds.
    pub created_ms: i64,
    pub updated_ms: i64,
    /// Kept at the top of the list (T2).
    pub pinned: bool,
    /// Put away: listed only under Archived (T2).
    pub archived: bool,
}

/// A conversation found by its words (T5), with a line around the match.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Hit {
    pub id: ConversationId,
    pub excerpt: String,
}

/// About 50 characters either side of the first match of `query` in `text`, on one line, with an
/// ellipsis where it was cut. Counted in characters, so no multi-byte letter is split.
fn excerpt(text: &str, query: &str) -> String {
    let flat: Vec<char> = text
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .collect();
    let lower: Vec<char> = flat.iter().map(|c| c.to_ascii_lowercase()).collect();
    let needle: Vec<char> = query.chars().map(|c| c.to_ascii_lowercase()).collect();
    let at = lower
        .windows(needle.len().max(1))
        .position(|w| w == needle.as_slice())
        .unwrap_or(0);
    let from = at.saturating_sub(50);
    let to = (at + needle.len() + 50).min(flat.len());
    let mut out: String = flat[from..to].iter().collect();
    if from > 0 {
        out.insert(0, '…');
    }
    if to < flat.len() {
        out.push('…');
    }
    out
}

/// One line of a conversation: `you`, `zeca`, `error` or `stopped`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Message {
    pub who: String,
    pub text: String,
    /// Names of the files sent with it.
    pub files: Vec<String>,
    pub ms: i64,
}

/// The most lines [`Store::conversation_page`] gives at once.
pub const PAGE: usize = 50;

/// A page of what was said: how many lines there are, and these, each with its number.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Page {
    pub total: usize,
    /// `(number, who, text)`, `who` being `you` or `zeca`.
    pub lines: Vec<(usize, String, String)>,
}

fn title(text: &str) -> String {
    let line = text
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or_default();
    match line.char_indices().nth(MAX_TITLE) {
        Some((end, _)) => format!("{}…", &line[..end]),
        None => line.to_string(),
    }
}

fn conversation(r: &rusqlite::Row<'_>) -> rusqlite::Result<Conversation> {
    Ok(Conversation {
        id: ConversationId(r.get(0)?),
        engine: r.get(1)?,
        folder: r.get(2)?,
        title: r.get(3)?,
        session: r.get(4)?,
        model: r.get(5)?,
        effort: r.get(6)?,
        settings: r.get(7)?,
        history: r.get(8)?,
        created_ms: r.get(9)?,
        updated_ms: r.get(10)?,
        outside: r.get(11)?,
        frozen: r.get(12)?,
        profile: r
            .get::<_, Option<String>>(13)?
            .map(|json| {
                serde_json::from_str(&json).map_err(|e| {
                    rusqlite::Error::FromSqlConversionFailure(13, rusqlite::types::Type::Text, Box::new(e))
                })
            })
            .transpose()?,
        pinned: r.get(14)?,
        archived: r.get(15)?,
    })
}

const COLUMNS: &str = "id, engine, folder, title, session, model, effort, settings, history, created_ms, updated_ms, outside, frozen, profile, pinned, archived";

impl Store {
    /// Starts a conversation; its title is the first line of `new.title`, cut. Past [`KEEP`], the
    /// one left alone longest goes, with what was said in it.
    pub fn conversation_new(&mut self, new: &New, now_ms: i64) -> Result<ConversationId, Error> {
        if let Some(profile) = &new.profile {
            profile.validate(self)?;
            if new.frozen.is_some() {
                return Err(Error::Invalid(
                    "Specialist conversations cannot use Zeca's frozen context.",
                ));
            }
        }
        let profile = new
            .profile
            .as_ref()
            .map(serde_json::to_string)
            .transpose()
            .map_err(|_| Error::Invalid("Invalid profile snapshot."))?;
        let tx = self.conn.transaction()?;
        tx.execute(
            "INSERT INTO conversations (engine, folder, title, model, effort, settings, created_ms, updated_ms, frozen, profile)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, ?8, ?9)",
            params![new.engine, new.folder, title(&new.title), new.model, new.effort, new.settings, now_ms, new.frozen, profile],
        )?;
        let id = tx.last_insert_rowid();
        tx.execute(
            "DELETE FROM chat_messages WHERE conversation IN (
                SELECT id FROM conversations WHERE pinned = 0 ORDER BY updated_ms DESC, id DESC LIMIT -1 OFFSET ?1)",
            [KEEP],
        )?;
        tx.execute(
            "DELETE FROM conversation_engines WHERE conversation IN (
                SELECT id FROM conversations WHERE pinned = 0 ORDER BY updated_ms DESC, id DESC LIMIT -1 OFFSET ?1)",
            [KEEP],
        )?;
        tx.execute(
            "DELETE FROM conversations WHERE id IN (
                SELECT id FROM conversations WHERE pinned = 0 ORDER BY updated_ms DESC, id DESC LIMIT -1 OFFSET ?1)",
            [KEEP],
        )?;
        tx.commit()?;
        Ok(ConversationId(id))
    }

    /// A conversation that never got a reply moved (another folder, model or provider before its
    /// first answer): its record follows, its title stays.
    pub fn conversation_restart(&mut self, id: ConversationId, new: &New) -> Result<(), Error> {
        if let Some(old) = self.conversation(id)?
            && (old.profile != new.profile || (old.profile.is_some() && new.frozen.is_some()))
        {
            return Err(Error::Invalid(
                "A conversation's profile and context owner cannot be changed.",
            ));
        }
        self.conn.execute(
            "UPDATE conversations SET engine = ?2, folder = ?3, model = ?4, effort = ?5, settings = ?6, frozen = ?7
             WHERE id = ?1 AND session IS NULL AND history IS NULL",
            params![id.0, new.engine, new.folder, new.model, new.effort, new.settings, new.frozen],
        )?;
        Ok(())
    }

    /// Another engine took the conversation over midway: its lines stay, and what resumed the old
    /// one (its session, its API history) goes, so the new one starts its own.
    pub fn conversation_switch_engine(
        &mut self,
        id: ConversationId,
        engine: &str,
        model: Option<&str>,
        effort: Option<&str>,
    ) -> Result<(), Error> {
        self.conn.execute(
            "UPDATE conversations SET engine = ?2, model = ?3, effort = ?4, session = NULL, history = NULL
             WHERE id = ?1",
            params![id.0, engine, model, effort],
        )?;
        Ok(())
    }

    /// What resumes it, after a turn: the CLI's session, or the API's history; and the tool that
    /// brought outside content in, once one did (never cleared).
    pub fn conversation_save(
        &mut self,
        id: ConversationId,
        session: Option<&str>,
        history: Option<&str>,
        outside: Option<&str>,
        now_ms: i64,
    ) -> Result<(), Error> {
        self.conn.execute(
            "UPDATE conversations SET session = COALESCE(?2, session), history = COALESCE(?3, history),
             outside = COALESCE(outside, ?4), updated_ms = ?5 WHERE id = ?1",
            params![id.0, session, history, outside, now_ms],
        )?;
        Ok(())
    }

    /// A line said in it. Nothing is added to a conversation that is gone.
    pub fn conversation_say(
        &mut self,
        id: ConversationId,
        who: &str,
        text: &str,
        files: &[String],
        now_ms: i64,
    ) -> Result<(), Error> {
        let files = serde_json::to_string(files).unwrap_or_else(|_| "[]".into());
        self.conn.execute(
            "INSERT INTO chat_messages (conversation, who, text, files, ms)
             SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM conversations WHERE id = ?1)",
            params![id.0, who, text, files, now_ms],
        )?;
        Ok(())
    }

    /// The newest `limit` conversations, the latest used first.
    pub fn conversations(&self, limit: u32) -> Result<Vec<Conversation>, Error> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {COLUMNS} FROM conversations ORDER BY updated_ms DESC, id DESC LIMIT ?1"
        ))?;
        let rows = stmt.query_map([limit], conversation)?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    pub fn conversation(&self, id: ConversationId) -> Result<Option<Conversation>, Error> {
        Ok(self
            .conn
            .query_row(
                &format!("SELECT {COLUMNS} FROM conversations WHERE id = ?1"),
                [id.0],
                conversation,
            )
            .optional()?)
    }

    /// Zeca's conversations whose words hold `query` (T5), newest hit first, each once with a short
    /// excerpt around its newest match. Case is ignored for ASCII letters, as SQLite's LIKE does.
    pub fn conversation_search(&self, query: &str, limit: u32) -> Result<Vec<Hit>, Error> {
        let query = query.trim();
        if query.chars().count() < 2 {
            return Ok(Vec::new());
        }
        let pattern = format!(
            "%{}%",
            query
                .replace('\\', "\\\\")
                .replace('%', "\\%")
                .replace('_', "\\_")
        );
        let mut stmt = self.conn.prepare(
            "SELECT m.conversation, m.text FROM chat_messages m JOIN conversations c ON c.id = m.conversation
             WHERE c.profile IS NULL AND m.who IN ('you', 'zeca') AND m.text LIKE ?1 ESCAPE '\\'
             ORDER BY m.id DESC LIMIT 2000",
        )?;
        let rows = stmt.query_map([pattern], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?;
        let mut hits: Vec<Hit> = Vec::new();
        for row in rows {
            let (id, text) = row?;
            if hits.iter().any(|h| h.id.0 == id) {
                continue;
            }
            hits.push(Hit {
                id: ConversationId(id),
                excerpt: excerpt(&text, query),
            });
            if hits.len() as u32 >= limit {
                break;
            }
        }
        Ok(hits)
    }

    /// What was said, in order.
    pub fn conversation_messages(&self, id: ConversationId) -> Result<Vec<Message>, Error> {
        let mut stmt = self
            .conn
            .prepare("SELECT who, text, files, ms FROM chat_messages WHERE conversation = ?1 ORDER BY id")?;
        let rows = stmt.query_map([id.0], |r| {
            let files: String = r.get(2)?;
            Ok(Message {
                who: r.get(0)?,
                text: r.get(1)?,
                files: serde_json::from_str(&files).unwrap_or_default(),
                ms: r.get(3)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// What the user and Zeca said in one conversation, `count` lines from the `from`-th (1 is the
    /// oldest), with how many there are: the agent's `conversation_read` (handoff v2). Errors,
    /// notes and tool lines stay out; at most [`PAGE`] lines a call.
    pub fn conversation_page(&self, id: ConversationId, from: usize, count: usize) -> Result<Page, Error> {
        let said = "conversation = ?1 AND who IN ('you', 'zeca') AND trim(text) <> ''";
        let total: i64 = self.conn.query_row(
            &format!("SELECT count(*) FROM chat_messages WHERE {said}"),
            [id.0],
            |r| r.get(0),
        )?;
        let from = from.max(1);
        let count = count.clamp(1, PAGE);
        let mut stmt = self.conn.prepare(&format!(
            "SELECT who, text FROM chat_messages WHERE {said} ORDER BY id LIMIT ?2 OFFSET ?3"
        ))?;
        let rows = stmt.query_map(
            params![
                id.0,
                i64::try_from(count).unwrap_or(0),
                i64::try_from(from - 1).unwrap_or(i64::MAX)
            ],
            |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
        )?;
        let lines = rows
            .collect::<Result<Vec<_>, _>>()?
            .into_iter()
            .enumerate()
            .map(|(i, (who, text))| (from + i, who, text))
            .collect();
        Ok(Page {
            total: usize::try_from(total).unwrap_or(0),
            lines,
        })
    }

    pub fn conversation_rename(&mut self, id: ConversationId, to: &str) -> Result<(), Error> {
        let to = title(to);
        if !to.is_empty() {
            self.conn.execute(
                "UPDATE conversations SET title = ?2 WHERE id = ?1",
                params![id.0, to],
            )?;
        }
        Ok(())
    }

    /// Pins or unpins it, archives or brings it back (T2). Neither touches when it was last used.
    pub fn conversation_mark(
        &mut self,
        id: ConversationId,
        pinned: Option<bool>,
        archived: Option<bool>,
    ) -> Result<(), Error> {
        if let Some(p) = pinned {
            self.conn.execute(
                "UPDATE conversations SET pinned = ?2 WHERE id = ?1",
                params![id.0, p],
            )?;
        }
        if let Some(a) = archived {
            // An archived conversation is out of the list: it is not pinned there either.
            self.conn.execute(
                "UPDATE conversations SET archived = ?2, pinned = CASE WHEN ?2 THEN 0 ELSE pinned END WHERE id = ?1",
                params![id.0, a],
            )?;
        }
        Ok(())
    }

    /// Keeps what `engine` had as it leaves the conversation (handoff v2).
    pub fn engine_session_keep(
        &mut self,
        id: ConversationId,
        engine: &str,
        kept: &EngineSession,
    ) -> Result<(), Error> {
        if kept.session.is_none() && kept.history.is_none() {
            return Ok(());
        }
        self.conn.execute(
            "INSERT OR REPLACE INTO conversation_engines (conversation, engine, session, history, covered)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                id.0,
                engine,
                kept.session,
                kept.history,
                i64::try_from(kept.covered).unwrap_or(i64::MAX)
            ],
        )?;
        Ok(())
    }

    /// What `engine` had when it left, taken out: it is the conversation's engine again.
    pub fn engine_session_take(
        &mut self,
        id: ConversationId,
        engine: &str,
    ) -> Result<Option<EngineSession>, Error> {
        let tx = self.conn.transaction()?;
        let found = tx
            .query_row(
                "SELECT session, history, covered FROM conversation_engines WHERE conversation = ?1 AND engine = ?2",
                params![id.0, engine],
                |r| Ok(EngineSession { session: r.get(0)?, history: r.get(1)?, covered: usize::try_from(r.get::<_, i64>(2)?).unwrap_or(0) }),
            )
            .optional()?;
        tx.execute(
            "DELETE FROM conversation_engines WHERE conversation = ?1 AND engine = ?2",
            params![id.0, engine],
        )?;
        tx.commit()?;
        Ok(found)
    }

    /// Deletes it and what was said in it, then compacts, so nothing of it lingers in the file.
    pub fn conversation_delete(&mut self, id: ConversationId) -> Result<(), Error> {
        let tx = self.conn.transaction()?;
        tx.execute("DELETE FROM chat_messages WHERE conversation = ?1", [id.0])?;
        tx.execute("DELETE FROM conversation_engines WHERE conversation = ?1", [id.0])?;
        tx.execute("DELETE FROM conversations WHERE id = ?1", [id.0])?;
        tx.commit()?;
        self.compact()
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    fn store(name: &str) -> Store {
        Store::open(&crate::temp(name)).unwrap()
    }

    fn new(text: &str) -> New {
        New {
            engine: "claude".into(),
            folder: "/w".into(),
            title: text.into(),
            settings: "user".into(),
            ..New::default()
        }
    }

    #[test]
    fn a_conversation_goes_on_where_it_stopped() {
        let mut s = store("conv-resume");
        let id = s
            .conversation_new(&new("\n  What is this project?\nMore"), 1)
            .unwrap();
        s.conversation_say(id, "you", "What is this project?", &["a.png".into()], 2)
            .unwrap();
        s.conversation_say(id, "zeca", "A desktop app.", &[], 3).unwrap();
        s.conversation_save(id, Some("session-1"), None, None, 4).unwrap();
        // A later save without a session keeps the one it had.
        s.conversation_save(id, None, None, None, 5).unwrap();
        s.conversation_save(id, None, None, Some("WebFetch"), 6).unwrap();
        s.conversation_save(id, None, None, Some("mcp__x"), 7).unwrap();
        let c = s.conversation(id).unwrap().unwrap();
        // The first tool that read from outside stays the one named.
        assert_eq!(c.outside.as_deref(), Some("WebFetch"));
        assert_eq!(c.title, "What is this project?");
        assert_eq!(c.session.as_deref(), Some("session-1"));
        assert_eq!((c.created_ms, c.updated_ms), (1, 7));
        let said = s.conversation_messages(id).unwrap();
        assert_eq!(said.len(), 2);
        assert_eq!(said[0].files, ["a.png"]);
        assert_eq!(said[1].who, "zeca");
    }

    #[test]
    fn the_frozen_context_comes_back_and_follows_a_restart_only_before_a_reply() {
        let mut s = store("conv-frozen");
        let id = s
            .conversation_new(
                &New {
                    frozen: Some("memory as it began".into()),
                    ..new("hi")
                },
                1,
            )
            .unwrap();
        assert_eq!(
            s.conversation(id).unwrap().unwrap().frozen.as_deref(),
            Some("memory as it began")
        );
        let moved = New {
            frozen: Some("rebuilt before the first reply".into()),
            ..new("hi")
        };
        s.conversation_restart(id, &moved).unwrap();
        assert_eq!(
            s.conversation(id).unwrap().unwrap().frozen.as_deref(),
            Some("rebuilt before the first reply")
        );
        s.conversation_save(id, Some("session"), None, None, 2).unwrap();
        s.conversation_restart(
            id,
            &New {
                frozen: Some("never".into()),
                ..new("hi")
            },
        )
        .unwrap();
        assert_eq!(
            s.conversation(id).unwrap().unwrap().frozen.as_deref(),
            Some("rebuilt before the first reply")
        );
    }

    #[test]
    fn the_latest_used_comes_first_and_a_title_is_cut() {
        let mut s = store("conv-list");
        let a = s.conversation_new(&new("first"), 10).unwrap();
        let b = s.conversation_new(&new(&"x".repeat(200)), 20).unwrap();
        s.conversation_save(a, None, None, None, 30).unwrap();
        let list = s.conversations(10).unwrap();
        assert_eq!(list.iter().map(|c| c.id).collect::<Vec<_>>(), [a, b]);
        assert_eq!(list[1].title.chars().count(), MAX_TITLE + 1);
        s.conversation_rename(b, "  Renamed  ").unwrap();
        s.conversation_rename(b, "   ").unwrap();
        assert_eq!(s.conversation(b).unwrap().unwrap().title, "Renamed");
    }

    #[test]
    fn deleting_takes_what_was_said_and_nothing_is_added_after() {
        let mut s = store("conv-delete");
        let id = s.conversation_new(&new("x"), 1).unwrap();
        s.conversation_say(id, "you", "secret", &[], 2).unwrap();
        s.conversation_delete(id).unwrap();
        assert!(s.conversation(id).unwrap().is_none());
        assert!(s.conversation_messages(id).unwrap().is_empty());
        // A turn that ends after the delete writes nothing.
        s.conversation_say(id, "zeca", "late", &[], 3).unwrap();
        assert!(s.conversation_messages(id).unwrap().is_empty());
    }

    #[test]
    fn an_id_never_comes_back_and_clear_history_takes_them_all() {
        let dir = crate::temp("conv-ids");
        let mut s = Store::open(&dir).unwrap();
        let first = s.conversation_new(&new("a"), 1).unwrap();
        s.conversation_delete(first).unwrap();
        let second = s.conversation_new(&new("b"), 2).unwrap();
        assert_ne!(first, second);
        s.conversation_say(second, "you", "b", &[], 3).unwrap();
        s.clear_all(&dir).unwrap();
        assert!(s.conversations(10).unwrap().is_empty());
        assert!(s.conversation_messages(second).unwrap().is_empty());
    }

    #[test]
    fn a_conversation_with_no_reply_follows_where_it_moved() {
        let mut s = store("conv-restart");
        let id = s.conversation_new(&new("x"), 1).unwrap();
        let moved = New {
            folder: "/other".into(),
            model: Some("opus".into()),
            ..new("ignored")
        };
        s.conversation_restart(id, &moved).unwrap();
        let c = s.conversation(id).unwrap().unwrap();
        assert_eq!(
            (c.folder.as_str(), c.model.as_deref(), c.title.as_str()),
            ("/other", Some("opus"), "x")
        );
        // Once it replied, it stays where it was.
        s.conversation_save(id, Some("s"), None, None, 2).unwrap();
        s.conversation_restart(
            id,
            &New {
                folder: "/third".into(),
                ..moved
            },
        )
        .unwrap();
        assert_eq!(s.conversation(id).unwrap().unwrap().folder, "/other");
    }

    #[test]
    fn past_the_cap_the_one_left_alone_longest_goes() {
        let mut s = store("conv-cap");
        let oldest = s.conversation_new(&new("old"), 0).unwrap();
        s.conversation_say(oldest, "you", "old", &[], 0).unwrap();
        for i in 1..=KEEP {
            s.conversation_new(&new("n"), i).unwrap();
        }
        assert!(s.conversation(oldest).unwrap().is_none());
        assert!(s.conversation_messages(oldest).unwrap().is_empty());
        assert_eq!(s.conversations(u32::MAX).unwrap().len() as i64, KEEP);
    }

    #[test]
    fn search_finds_words_said_once_per_conversation_with_an_excerpt() {
        let mut s = store("conv-search");
        let a = s.conversation_new(&new("a"), 0).unwrap();
        s.conversation_say(a, "you", "How do I fix the Updater channel?", &[], 1)
            .unwrap();
        s.conversation_say(a, "zeca", "The updater reads its channel from Settings.", &[], 2)
            .unwrap();
        let b = s.conversation_new(&new("b"), 3).unwrap();
        s.conversation_say(b, "you", "100% sure_thing", &[], 4).unwrap();
        s.conversation_say(b, "error", "updater failed", &[], 5).unwrap();
        let hits = s.conversation_search("updater", 10).unwrap();
        assert_eq!(hits.len(), 1, "one conversation, once; errors are not searched");
        assert_eq!(hits[0].id, a);
        assert!(hits[0].excerpt.contains("updater reads"), "{}", hits[0].excerpt);
        // LIKE's own wildcards are taken as plain characters.
        assert_eq!(s.conversation_search("0%", 10).unwrap()[0].id, b);
        assert!(
            s.conversation_search("sur_", 10).unwrap().is_empty(),
            "_ is not a wildcard"
        );
        assert_eq!(s.conversation_search("e_th", 10).unwrap()[0].id, b);
        assert!(
            s.conversation_search("x", 10).unwrap().is_empty(),
            "one letter is not a search"
        );
        let long = format!("{} needle {}", "a ".repeat(80), "b ".repeat(80));
        let e = excerpt(&long, "needle");
        assert!(e.starts_with('…') && e.ends_with('…') && e.contains("needle"));
        assert!(e.chars().count() < 120);
        assert_eq!(excerpt("caf\u{e9} caf\u{e9}", "zz"), "caf\u{e9} caf\u{e9}");
    }

    #[test]
    fn a_pinned_conversation_outlives_the_cap_and_archiving_unpins_it() {
        let mut s = store("conv-pin");
        let kept = s.conversation_new(&new("kept"), 0).unwrap();
        s.conversation_mark(kept, Some(true), None).unwrap();
        for i in 1..=KEEP {
            s.conversation_new(&new("n"), i).unwrap();
        }
        let c = s
            .conversation(kept)
            .unwrap()
            .expect("a pinned one is never pruned");
        assert!(c.pinned && !c.archived);
        assert_eq!(c.updated_ms, 0, "marking does not count as using it");
        s.conversation_mark(kept, None, Some(true)).unwrap();
        let c = s.conversation(kept).unwrap().unwrap();
        assert!(c.archived && !c.pinned);
        s.conversation_mark(kept, None, Some(false)).unwrap();
        assert!(!s.conversation(kept).unwrap().unwrap().archived);
    }
    #[test]
    fn a_conversation_keeps_its_exact_profile_after_edits_restart_and_reopen() {
        use crate::profiles::{Profile, Snapshot, Source};
        let dir = crate::temp("conv-profile");
        let mut s = Store::open(&dir).unwrap();
        let mut profile = s
            .agent_profile_save(&Profile {
                id: 0,
                revision: 0,
                title: "My developer".into(),
                instructions: "Original instructions".into(),
                preset: "developer".into(),
                preset_revision: 1,
                species: "atratus".into(),
                look: "none".into(),
                about: "Description".into(),
                skills: vec![crate::profiles::SkillSnapshot {
                    id: "verify-change".into(),
                    revision: 1,
                    title: "Verify the change".into(),
                    content: "Run focused checks".into(),
                }],
            })
            .unwrap();
        let pinned = Snapshot::from(profile.clone());
        let request = New {
            profile: Some(pinned.clone()),
            ..new("A specialist conversation")
        };
        let id = s.conversation_new(&request, 1).unwrap();
        profile.title = "Edited name".into();
        profile.instructions = "Edited instructions".into();
        profile.species = "vultur".into();
        profile.look = "crown".into();
        profile.skills.clear();
        let edited = s.agent_profile_save(&profile).unwrap();
        assert_eq!(edited.revision, 2);
        assert_eq!(
            s.agent_profile_revision(profile.id, 1)
                .unwrap()
                .unwrap()
                .instructions,
            "Original instructions"
        );
        assert_eq!(s.conversation(id).unwrap().unwrap().profile, Some(pinned.clone()));
        assert_eq!(
            s.agent_profile_revision(profile.id, 1).unwrap().unwrap().skills,
            pinned.skills
        );
        s.conversation_restart(
            id,
            &New {
                folder: "/another".into(),
                ..request.clone()
            },
        )
        .unwrap();
        assert!(s.conversation_restart(id, &new("Zeca")).is_err());
        assert!(
            s.conversation_restart(
                id,
                &New {
                    profile: Some(Snapshot::from(edited)),
                    ..request.clone()
                }
            )
            .is_err()
        );
        assert!(
            s.conversation_new(
                &New {
                    frozen: Some("Zeca private memory".into()),
                    ..request.clone()
                },
                2
            )
            .is_err()
        );
        let mut changed_skill = pinned.clone();
        changed_skill.skills[0].content = "Different content".into();
        assert!(
            s.conversation_new(
                &New {
                    profile: Some(changed_skill),
                    ..new("Forged skill")
                },
                2
            )
            .is_err()
        );
        let mut forged = pinned.clone();
        forged.instructions = "Forged revision".into();
        assert!(
            s.conversation_new(
                &New {
                    profile: Some(forged),
                    ..new("Forged")
                },
                2
            )
            .is_err()
        );
        let mut missing = pinned.clone();
        missing.source = Source::Custom {
            id: profile.id,
            revision: 999,
        };
        assert!(
            s.conversation_new(
                &New {
                    profile: Some(missing),
                    ..new("Missing")
                },
                2
            )
            .is_err()
        );
        assert!(
            s.conn
                .execute("UPDATE conversations SET profile=NULL WHERE id=?1", [id.0])
                .is_err()
        );
        assert_eq!(
            s.conversations(50).unwrap().len(),
            1,
            "Failed binding does not create a partial conversation"
        );
        s.conversation_save(id, Some("session-1"), None, None, 3).unwrap();
        s.conversation_rename(id, "Renamed").unwrap();
        drop(s);
        let mut s = Store::open(&dir).unwrap();
        assert_eq!(s.conversation(id).unwrap().unwrap().profile, Some(pinned));
        s.conversation_delete(id).unwrap();
        assert!(s.conversation(id).unwrap().is_none());
        assert_eq!(
            s.agent_profiles().unwrap().len(),
            1,
            "Deleting a conversation preserves the user profile"
        );
    }

    #[test]
    fn preset_snapshots_are_retained_and_corrupt_snapshots_never_fall_back_to_zeca() {
        use crate::profiles::{Snapshot, Source};
        let dir = crate::temp("conv-preset-profile");
        let mut s = Store::open(&dir).unwrap();
        let preset = Snapshot {
            source: Source::Preset {
                id: "reviewer".into(),
                revision: 1,
            },
            title: "Reviewer".into(),
            about: "Review changes".into(),
            instructions: "Review the changes".into(),
            species: "gypaetus".into(),
            look: "none".into(),
            skills: vec![],
        };
        let legacy = s.conversation_new(&new("Zeca"), 1).unwrap();
        assert!(s.conversation(legacy).unwrap().unwrap().profile.is_none());
        let id = s
            .conversation_new(
                &New {
                    profile: Some(preset.clone()),
                    ..new("Review")
                },
                2,
            )
            .unwrap();
        assert_eq!(s.conversation(id).unwrap().unwrap().profile, Some(preset));
        s.conn.execute("INSERT INTO conversations(engine,folder,title,settings,created_ms,updated_ms,profile) VALUES('claude','','Broken','isolated',3,3,'{}')",[]).unwrap();
        let broken = ConversationId(s.conn.last_insert_rowid());
        assert!(s.conversation(broken).is_err());
        assert!(s.conversations(50).is_err());
        s.conversation_delete(broken).unwrap();
        s.clear_all(&dir).unwrap();
        assert!(s.conversations(50).unwrap().is_empty());
    }
    #[test]
    fn adding_profile_snapshots_preserves_legacy_conversation_context() {
        let dir = crate::temp("conv-profile-migration");
        let s = Store::connect(&dir).unwrap();
        for sql in &crate::MIGRATIONS[..30] {
            s.conn.execute_batch(sql).unwrap();
        }
        s.conn.pragma_update(None, "user_version", 30).unwrap();
        s.conn.execute("INSERT INTO conversations(id,engine,folder,title,settings,created_ms,updated_ms,frozen,session)
            VALUES(1,'claude','','Legacy','isolated',1,2,'original frozen context','legacy-session')",[]).unwrap();
        drop(s);
        let s = Store::open(&dir).unwrap();
        let legacy = s.conversation(ConversationId(1)).unwrap().unwrap();
        assert!(legacy.profile.is_none());
        assert_eq!(legacy.frozen.as_deref(), Some("original frozen context"));
        assert_eq!(legacy.session.as_deref(), Some("legacy-session"));
    }
}

#[cfg(test)]
mod engine_session_tests {
    #![allow(clippy::unwrap_used)]
    use super::EngineSession;

    #[test]
    fn an_engine_keeps_its_session_once_and_it_goes_with_the_conversation() {
        let dir = std::env::temp_dir().join(format!("vults-engines-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let mut s = crate::Store::open(&dir).unwrap();
        let id = s
            .conversation_new(
                &super::New {
                    engine: "claude".into(),
                    folder: String::new(),
                    title: "T".into(),
                    model: None,
                    effort: None,
                    settings: "isolated".into(),
                    frozen: None,
                    profile: None,
                },
                1,
            )
            .unwrap();
        let kept = EngineSession {
            session: Some("s-1".into()),
            history: None,
            covered: 4,
        };
        s.engine_session_keep(id, "claude", &kept).unwrap();
        // Nothing to keep is not kept.
        s.engine_session_keep(
            id,
            "codex",
            &EngineSession {
                session: None,
                history: None,
                covered: 2,
            },
        )
        .unwrap();
        assert_eq!(s.engine_session_take(id, "codex").unwrap(), None);
        assert_eq!(s.engine_session_take(id, "claude").unwrap(), Some(kept.clone()));
        assert_eq!(s.engine_session_take(id, "claude").unwrap(), None, "taken once");
        s.engine_session_keep(id, "claude", &kept).unwrap();
        s.conversation_delete(id).unwrap();
        assert_eq!(
            s.engine_session_take(id, "claude").unwrap(),
            None,
            "deleted with its conversation"
        );
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn a_page_holds_only_what_was_said_in_that_conversation() {
        let dir = std::env::temp_dir().join(format!("vults-page-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let mut s = crate::Store::open(&dir).unwrap();
        let new = super::New {
            engine: "claude".into(),
            title: "T".into(),
            settings: "user".into(),
            ..super::New::default()
        };
        let id = s.conversation_new(&new, 1).unwrap();
        let other = s.conversation_new(&new, 1).unwrap();
        s.conversation_say(other, "you", "not this one", &[], 1).unwrap();
        for i in 0..60 {
            s.conversation_say(
                id,
                if i % 2 == 0 { "you" } else { "zeca" },
                &format!("line {i}"),
                &[],
                2,
            )
            .unwrap();
        }
        s.conversation_say(id, "activity", "{}", &[], 3).unwrap();
        s.conversation_say(id, "error", "failed", &[], 3).unwrap();
        s.conversation_say(id, "zeca", "  ", &[], 3).unwrap();
        let page = s.conversation_page(id, 1, 3).unwrap();
        assert_eq!(page.total, 60, "notes, tools, errors and blanks are not lines");
        assert_eq!(
            page.lines,
            vec![
                (1, "you".into(), "line 0".into()),
                (2, "zeca".into(), "line 1".into()),
                (3, "you".into(), "line 2".into())
            ]
        );
        let last = s.conversation_page(id, 59, 10).unwrap();
        assert_eq!(last.lines.len(), 2);
        assert_eq!(last.lines[1], (60, "zeca".into(), "line 59".into()));
        assert_eq!(
            s.conversation_page(id, 0, 1000).unwrap().lines.len(),
            super::PAGE,
            "capped"
        );
        assert!(s.conversation_page(id, 61, 5).unwrap().lines.is_empty());
        let theirs = s.conversation_page(other, 1, 50).unwrap();
        assert_eq!(theirs.total, 1);
        assert_eq!(theirs.lines[0].2, "not this one");
        std::fs::remove_dir_all(&dir).ok();
    }
}
