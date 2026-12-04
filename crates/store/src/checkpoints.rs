//! Per-turn Git checkpoint refs and conversation rewind truncation.

use rusqlite::params;

use crate::{Error, Store, conversations::ConversationId};

/// Migration 41: per-turn hidden-ref Git checkpoints for a conversation, cleaned up automatically
/// when the conversation row is deleted.
pub(crate) const TABLE: &str = "
    CREATE TABLE conversation_checkpoints (
        conversation INTEGER NOT NULL,
        turn_index INTEGER NOT NULL,
        before_ref TEXT,
        after_ref TEXT,
        created_ms INTEGER NOT NULL,
        PRIMARY KEY (conversation, turn_index)
    );
    CREATE TRIGGER conversation_checkpoints_cascade AFTER DELETE ON conversations
    BEGIN
        DELETE FROM conversation_checkpoints WHERE conversation = OLD.id;
    END;";

/// A stored checkpoint pair for one turn (`turn_index` 0-based).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TurnCheckpoint {
    pub turn_index: u32,
    pub before_ref: Option<String>,
    pub after_ref: Option<String>,
    pub created_ms: i64,
}

impl Store {
    /// Records or updates `before_ref` / `after_ref` for `(id, turn_index)`. No-op if `id` is gone.
    pub fn checkpoint_set(
        &mut self,
        id: ConversationId,
        turn_index: u32,
        before_ref: Option<&str>,
        after_ref: Option<&str>,
        now_ms: i64,
    ) -> Result<(), Error> {
        self.conn.execute(
            "INSERT INTO conversation_checkpoints (conversation, turn_index, before_ref, after_ref, created_ms)
             SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM conversations WHERE id = ?1)
             ON CONFLICT(conversation, turn_index) DO UPDATE SET
                 before_ref = COALESCE(excluded.before_ref, conversation_checkpoints.before_ref),
                 after_ref = COALESCE(excluded.after_ref, conversation_checkpoints.after_ref),
                 created_ms = excluded.created_ms",
            params![id.0, i64::from(turn_index), before_ref, after_ref, now_ms],
        )?;
        Ok(())
    }

    /// Lists all turn checkpoints stored for conversation `id`, ordered by `turn_index`.
    pub fn checkpoints(&self, id: ConversationId) -> Result<Vec<TurnCheckpoint>, Error> {
        let mut stmt = self.conn.prepare(
            "SELECT turn_index, before_ref, after_ref, created_ms
             FROM conversation_checkpoints
             WHERE conversation = ?1
             ORDER BY turn_index",
        )?;
        let rows = stmt.query_map([id.0], |r| {
            Ok(TurnCheckpoint {
                turn_index: u32::try_from(r.get::<_, i64>(0)?).unwrap_or(0),
                before_ref: r.get(1)?,
                after_ref: r.get(2)?,
                created_ms: r.get(3)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// Number of user turns (`who = 'you'`) currently stored in conversation `id`.
    pub fn conversation_turn_count(&self, id: ConversationId) -> Result<usize, Error> {
        let count: i64 = self.conn.query_row(
            "SELECT count(*) FROM chat_messages WHERE conversation = ?1 AND who = 'you'",
            [id.0],
            |r| r.get(0),
        )?;
        Ok(usize::try_from(count).unwrap_or(0))
    }

    /// Truncates conversation `id` to its first `keep_turns` turns (`you` messages and their
    /// replies/activity/errors), drops checkpoints for discarded turns, and updates engine session
    /// / API history state.
    pub fn conversation_rewind(
        &mut self,
        id: ConversationId,
        keep_turns: usize,
        session: Option<&str>,
        history: Option<&str>,
        keep_engines: bool,
        now_ms: i64,
    ) -> Result<(), Error> {
        let tx = self.conn.transaction()?;
        let cut_id: Option<i64> = {
            let mut stmt = tx.prepare(
                "SELECT id FROM chat_messages WHERE conversation = ?1 AND who = 'you' ORDER BY id",
            )?;
            let mut rows = stmt.query([id.0])?;
            let mut seen = 0usize;
            let mut found = None;
            while let Some(row) = rows.next()? {
                if seen == keep_turns {
                    found = Some(row.get(0)?);
                    break;
                }
                seen += 1;
            }
            found
        };
        if let Some(cut_id) = cut_id {
            tx.execute(
                "DELETE FROM chat_messages WHERE conversation = ?1 AND id >= ?2",
                params![id.0, cut_id],
            )?;
        }
        tx.execute(
            "DELETE FROM conversation_checkpoints WHERE conversation = ?1 AND turn_index >= ?2",
            params![id.0, i64::try_from(keep_turns).unwrap_or(i64::MAX)],
        )?;
        if !keep_engines {
            tx.execute("DELETE FROM conversation_engines WHERE conversation = ?1", [id.0])?;
        }
        tx.execute(
            "UPDATE conversations SET session = ?2, history = ?3, updated_ms = ?4 WHERE id = ?1",
            params![id.0, session, history, now_ms],
        )?;
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;
    use crate::conversations::New;

    #[test]
    fn checkpoints_store_rewind_and_cascade_on_delete() {
        let mut s = Store::open(&crate::temp("checkpoints")).unwrap();
        let id = s
            .conversation_new(
                &New {
                    engine: "claude".into(),
                    folder: "/repo".into(),
                    title: "Test".into(),
                    settings: "user".into(),
                    ..New::default()
                },
                1,
            )
            .unwrap();
        s.conversation_say(id, "you", "turn 0", &[], 10).unwrap();
        s.conversation_say(id, "zeca", "reply 0", &[], 11).unwrap();
        s.conversation_say(id, "you", "turn 1", &[], 20).unwrap();
        s.conversation_say(id, "activity", "{}", &[], 21).unwrap();
        s.conversation_say(id, "zeca", "reply 1", &[], 22).unwrap();
        s.conversation_save(id, Some("sess-1"), None, None, 23).unwrap();

        s.checkpoint_set(id, 0, Some("refs/vults/checkpoints/1/0-before"), None, 10)
            .unwrap();
        s.checkpoint_set(id, 0, None, Some("refs/vults/checkpoints/1/0-after"), 12)
            .unwrap();
        s.checkpoint_set(
            id,
            1,
            Some("refs/vults/checkpoints/1/1-before"),
            Some("refs/vults/checkpoints/1/1-after"),
            22,
        )
        .unwrap();

        assert_eq!(s.conversation_turn_count(id).unwrap(), 2);
        let list = s.checkpoints(id).unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(
            list[0].before_ref.as_deref(),
            Some("refs/vults/checkpoints/1/0-before")
        );
        assert_eq!(
            list[0].after_ref.as_deref(),
            Some("refs/vults/checkpoints/1/0-after")
        );

        s.conversation_rewind(id, 1, None, None, false, 30).unwrap();
        let msgs = s.conversation_messages(id).unwrap();
        assert_eq!(msgs.len(), 2);
        assert_eq!(msgs[0].text, "turn 0");
        assert_eq!(msgs[1].text, "reply 0");
        assert_eq!(s.checkpoints(id).unwrap().len(), 1);
        assert_eq!(s.conversation(id).unwrap().unwrap().session, None);

        s.conversation_delete(id).unwrap();
        assert!(s.checkpoints(id).unwrap().is_empty());
    }
}
