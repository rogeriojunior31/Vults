//! Deleting a specialist the user made: the profile, its revisions and state, every conversation
//! it had and every scheduled task it runs go in one transaction, then the file is compacted so
//! nothing of it lingers. Built-in profiles can only be archived.
use rusqlite::params;

use super::{profile_key, profile_state};
use crate::conversations::ConversationId;
use crate::{Error, Store};

/// What the caller still has to clean outside the database: each deleted conversation's folder
/// (its hidden Git refs, its machine's chat state).
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Deleted {
    pub conversations: Vec<(ConversationId, String)>,
    pub tasks: usize,
}

impl Store {
    pub fn agent_profile_delete(&mut self, key: &str, version: u32) -> Result<Deleted, Error> {
        let tx = self
            .conn
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        if !profile_key(&tx, key)? {
            return Err(Error::Invalid("Built-in profiles cannot be deleted."));
        }
        if profile_state(&tx, key)?.version != version {
            return Err(Error::Invalid("Profile changed. Reload before saving."));
        }
        let id: i64 = key
            .strip_prefix("custom-")
            .and_then(|id| id.parse().ok())
            .ok_or(Error::Invalid("Profile no longer exists."))?;
        // Its runs go with each task (ON DELETE CASCADE).
        let tasks = tx.execute("DELETE FROM scheduled_tasks WHERE profile = ?1", [key])?;
        tx.execute("DELETE FROM agent_profile_state WHERE profile_key = ?1", [key])?;
        tx.execute(
            "DELETE FROM agent_profile_revisions WHERE profile_id = ?1",
            params![id],
        )?;
        tx.execute("DELETE FROM agent_profiles WHERE id = ?1", params![id])?;
        // A conversation keeps the snapshot it began with, its profile's id inside: every one whose
        // specialist is gone goes, this one's and any an earlier delete left behind.
        let orphan = "SELECT id FROM conversations WHERE json_valid(profile)
            AND json_extract(profile, '$.source.kind') = 'custom'
            AND json_extract(profile, '$.source.id') NOT IN (SELECT id FROM agent_profiles)";
        let conversations = {
            let mut q = tx.prepare(&format!(
                "SELECT id, folder FROM conversations WHERE id IN ({orphan})"
            ))?;
            q.query_map([], |r| Ok((ConversationId(r.get(0)?), r.get(1)?)))?
                .collect::<Result<Vec<_>, _>>()?
        };
        tx.execute(
            &format!("DELETE FROM chat_messages WHERE conversation IN ({orphan})"),
            [],
        )?;
        tx.execute(
            &format!("DELETE FROM conversation_engines WHERE conversation IN ({orphan})"),
            [],
        )?;
        tx.execute(&format!("DELETE FROM conversations WHERE id IN ({orphan})"), [])?;
        tx.commit()?;
        self.compact()?;
        Ok(Deleted { conversations, tasks })
    }
}

#[cfg(test)]
mod tests {
    use super::super::{Profile, StateChange};
    use crate::Store;

    fn made(s: &mut Store, title: &str) -> String {
        let saved = s
            .agent_profile_save(&Profile {
                id: 0,
                revision: 0,
                title: title.into(),
                instructions: "Help.".into(),
                preset: String::new(),
                preset_revision: 0,
                species: "atratus".into(),
                look: "none".into(),
                about: String::new(),
                skills: vec![],
            })
            .unwrap();
        format!("custom-{}", saved.id)
    }

    #[test]
    fn a_deleted_specialist_takes_its_conversations_and_tasks_and_leaves_the_others() {
        let dir = crate::temp("profile-delete");
        let mut s = Store::open(&dir).unwrap();
        let gone = made(&mut s, "Gone");
        let kept = made(&mut s, "Kept");
        for key in [&gone, &kept] {
            s.conn
                .execute(
                    "INSERT INTO conversations(engine,folder,title,settings,created_ms,updated_ms,profile)
                     VALUES('claude','/tmp/w','t','{}',1,1,?1)",
                    [serde_json::json!({"source": {"kind": "custom", "id": key[7..].parse::<i64>().unwrap()}})
                        .to_string()],
                )
                .unwrap();
            s.conn
                .execute(
                    "INSERT INTO scheduled_tasks(name,profile,prompt,schedule,anchor_ms,created_ms,updated_ms)
                     VALUES('r',?1,'p','{}',1,1,1)",
                    [key],
                )
                .unwrap();
        }
        let deleted = s.agent_profile_delete(&gone, 0).unwrap();
        assert_eq!(deleted.conversations.len(), 1);
        assert_eq!(deleted.conversations[0].1, "/tmp/w");
        assert_eq!(deleted.tasks, 1);
        assert!(s.agent_profile_state(&gone).is_err(), "the profile is gone");
        let count = |s: &Store, sql: &str| s.conn.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap();
        assert_eq!(count(&s, "SELECT COUNT(*) FROM conversations"), 1);
        assert_eq!(count(&s, "SELECT COUNT(*) FROM scheduled_tasks"), 1);
        assert_eq!(count(&s, "SELECT COUNT(*) FROM agent_profile_revisions"), 1);
        assert!(s.agent_profile_state(&kept).is_ok());
        drop(s);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_built_in_or_changed_specialist_is_not_deleted() {
        let dir = crate::temp("profile-delete-refused");
        let mut s = Store::open(&dir).unwrap();
        assert!(s.agent_profile_delete("developer", 0).is_err());
        let key = made(&mut s, "Busy");
        s.agent_profile_state_set(&key, 0, &StateChange::Archive { archived: true })
            .unwrap();
        assert!(
            s.agent_profile_delete(&key, 0).is_err(),
            "a stale version is refused"
        );
        assert!(s.agent_profile_delete(&key, 1).is_ok());
        assert!(s.agent_profile_delete(&key, 1).is_err(), "only once");
        drop(s);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
