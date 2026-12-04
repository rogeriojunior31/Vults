//! A conversation's model and effort, changed while it goes on.

use rusqlite::params;

use crate::conversations::ConversationId;
use crate::{Error, Store};

impl Store {
    /// A new model or effort for a conversation going on with the same engine and session: the
    /// next turn runs with it, and reopening it keeps it.
    pub fn conversation_set_pick(
        &mut self,
        id: ConversationId,
        model: Option<&str>,
        effort: Option<&str>,
    ) -> Result<(), Error> {
        self.conn.execute(
            "UPDATE conversations SET model = ?2, effort = ?3 WHERE id = ?1",
            params![id.0, model, effort],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use crate::conversations::New;

    #[test]
    fn a_new_pick_is_kept_with_its_session() {
        let dir = std::env::temp_dir().join(format!("vults-store-pick-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mut store = crate::Store::open(&dir).unwrap();
        let id = store
            .conversation_new(
                &New {
                    engine: "claude".into(),
                    model: Some("a".into()),
                    ..Default::default()
                },
                1,
            )
            .unwrap();
        store
            .conversation_save(id, Some("session"), None, None, 2)
            .unwrap();
        store.conversation_set_pick(id, Some("b"), Some("high")).unwrap();
        let c = store.conversation(id).unwrap().unwrap();
        assert_eq!(
            (c.model.as_deref(), c.effort.as_deref()),
            (Some("b"), Some("high"))
        );
        assert_eq!(c.session.as_deref(), Some("session"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
