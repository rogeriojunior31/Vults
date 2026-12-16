//! What the user does to the deep memory's items in the Nest beyond drop and restore (MEM-25):
//! edit one, pin one, write their own, and read the session an item came from. A model's digest
//! changes none of what the user wrote or pinned.

use rusqlite::{OptionalExtension, params};
use vults_core::MachineId;

use super::{MAX_TEXT, kept, norm};
use crate::transcripts::{Around, Line, Role};
use crate::{Error, Store};

/// The kinds an item may have.
pub const KINDS: [&str; 6] = ["decision", "fact", "lesson", "pitfall", "task", "preference"];
/// Most messages of a source the Nest shows.
const SOURCE_LINES: i64 = 40;

impl Store {
    /// The user's own words for an active item: it becomes theirs, so no digest changes it. An
    /// item read after outside content stays marked so: editing it does not make it shareable.
    /// False when nothing changed.
    pub fn item_edit(&mut self, id: i64, text: &str) -> Result<bool, Error> {
        let text = kept(text, MAX_TEXT);
        if text.is_empty() {
            return Ok(false);
        }
        let changed = self.conn.execute(
            "UPDATE memory_items SET text = ?2, origin = 'user' WHERE id = ?1 AND status = 'active'",
            params![id, text],
        )?;
        Ok(changed == 1)
    }

    /// Pins or unpins an active item. False when nothing changed.
    pub fn item_pin(&mut self, id: i64, pinned: bool) -> Result<bool, Error> {
        let changed = self.conn.execute(
            "UPDATE memory_items SET pinned = ?2 WHERE id = ?1 AND status = 'active' AND pinned <> ?2",
            params![id, pinned],
        )?;
        Ok(changed == 1)
    }

    /// An item the user wrote, for a project of `machine` (`root`) or about them (none). The same
    /// active text of that kind and place is not added twice: its id comes back instead.
    pub fn item_add(
        &mut self,
        machine: &MachineId,
        root: Option<&str>,
        kind: &str,
        text: &str,
        now_ms: i64,
    ) -> Result<Option<i64>, Error> {
        let text = kept(text, MAX_TEXT);
        if text.is_empty() || !KINDS.contains(&kind) {
            return Ok(None);
        }
        let same: Option<i64> = self
            .conn
            .prepare(
                "SELECT id, text FROM memory_items
                 WHERE kind = ?1 AND root IS ?2 AND machine = ?3 AND status = 'active'",
            )?
            .query_map(params![kind, root, machine.to_string()], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
            })?
            .filter_map(Result::ok)
            .find(|(_, t)| norm(t) == norm(&text))
            .map(|(id, _)| id);
        if same.is_some() {
            return Ok(same);
        }
        self.conn.execute(
            "INSERT INTO memory_items (machine, root, kind, status, origin, text, since_ms)
             VALUES (?1, ?2, ?3, 'active', 'user', ?4, ?5)",
            params![machine.to_string(), root, kind, text, now_ms],
        )?;
        Ok(Some(self.conn.last_insert_rowid()))
    }

    /// The messages of the newest piece of session that said the item, at most a few dozen; an
    /// agent's words after outside content come without their text. None when no source is left
    /// (the user's own item, or one whose session's words were pruned).
    pub fn item_source(&self, id: i64) -> Result<Option<Around>, Error> {
        let source: Option<(String, String, String, i64, i64)> = self
            .conn
            .query_row(
                "SELECT machine, agent, session, from_seq, to_seq FROM memory_item_sources
                 WHERE item = ?1 ORDER BY ms DESC LIMIT 1",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )
            .optional()?;
        let Some((machine, agent, session, from, to)) = source else {
            return Ok(None);
        };
        let found: Option<(i64, String)> = self
            .conn
            .query_row(
                "SELECT id, root FROM transcripts WHERE machine = ?1 AND agent = ?2 AND session = ?3",
                params![machine, agent, session],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((transcript, root)) = found else {
            return Ok(None);
        };
        let mut stmt = self.conn.prepare(
            "SELECT id, ms, role, text, outside FROM transcript_messages
             WHERE transcript = ?1 AND seq BETWEEN ?2 AND ?3 ORDER BY seq LIMIT ?4",
        )?;
        let lines: Vec<Line> = stmt
            .query_map(params![transcript, from, to.max(from), SOURCE_LINES], |r| {
                let outside: bool = r.get(4)?;
                Ok(Line {
                    message: r.get(0)?,
                    ms: r.get(1)?,
                    role: Role::from_name(&r.get::<_, String>(2)?),
                    text: if outside { String::new() } else { r.get(3)? },
                    outside,
                })
            })?
            .collect::<Result<_, _>>()?;
        if lines.is_empty() {
            return Ok(None);
        }
        Ok(Some(Around {
            machine: machine.parse().unwrap_or_default(),
            agent,
            session,
            root,
            lines,
        }))
    }
}

#[cfg(test)]
#[path = "items_user_tests.rs"]
mod tests;
