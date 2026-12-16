//! The deep memory's items by meaning (MEM-26): a vector per active item from the local embedding
//! model, when the user turned local embeddings on, so recall finds an item said in other words.
//! A vector is of the text it was made from: a changed text drops it, a removed item takes it along.

use rusqlite::params;

use crate::recall::{Hit, Source, cosine, from_blob, to_blob};
use crate::{Error, Store};

/// Migration 53. Shipped: never edit it.
pub(crate) const TABLE: &str = "
    CREATE TABLE memory_item_vectors (
        item INTEGER PRIMARY KEY,
        model TEXT NOT NULL,
        vector BLOB NOT NULL
    );
    CREATE TRIGGER memory_item_vectors_text AFTER UPDATE OF text ON memory_items
    WHEN old.text IS NOT new.text BEGIN
        DELETE FROM memory_item_vectors WHERE item = old.id;
    END;
    CREATE TRIGGER memory_item_vectors_drop AFTER DELETE ON memory_items BEGIN
        DELETE FROM memory_item_vectors WHERE item = old.id;
    END;";

impl Store {
    /// Active items with no vector from `model` yet, newest first. Never one read after outside
    /// content: recall never gives those, so they need none.
    pub fn items_unembedded(&self, model: &str, limit: usize) -> Result<Vec<(i64, String)>, Error> {
        let mut stmt = self.conn.prepare(
            "SELECT i.id, i.text FROM memory_items i
             LEFT JOIN memory_item_vectors v ON v.item = i.id AND v.model = ?1
             WHERE i.status = 'active' AND i.outside = 0 AND v.item IS NULL
             ORDER BY i.since_ms DESC LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![model, i64::try_from(limit).unwrap_or(i64::MAX)], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// An item's vector from `model`, kept only while the item still says `text`: an edit or a
    /// digest during the embedding wins. False when it was not kept.
    pub fn item_vector_set(
        &mut self,
        id: i64,
        text: &str,
        model: &str,
        vector: &[f32],
    ) -> Result<bool, Error> {
        let n = self.conn.execute(
            "INSERT INTO memory_item_vectors (item, model, vector)
             SELECT ?1, ?3, ?4 WHERE EXISTS (SELECT 1 FROM memory_items WHERE id = ?1 AND text = ?2)
             ON CONFLICT (item) DO UPDATE SET model = excluded.model, vector = excluded.vector",
            params![id, text, model, to_blob(vector)],
        )?;
        Ok(n > 0)
    }

    /// The active items nearest `q` by `model`, at `min` cosine or more, nearest first.
    pub(crate) fn items_near(
        &self,
        model: &str,
        q: &[f32],
        min: f32,
        depth: usize,
    ) -> Result<Vec<Hit>, Error> {
        let mut stmt = self.conn.prepare(
            "SELECT i.id, date(i.since_ms / 1000, 'unixepoch', 'localtime'), i.since_ms,
                    'item ' || i.kind, COALESCE(i.root, ''), i.text, v.vector
             FROM memory_item_vectors v JOIN memory_items i ON i.id = v.item
             WHERE v.model = ?1 AND i.status = 'active' AND i.outside = 0",
        )?;
        let mut near: Vec<(f32, Hit)> = stmt
            .query_map([model], |r| {
                let blob: Vec<u8> = r.get(6)?;
                Ok((
                    cosine(q, &from_blob(&blob)),
                    Hit {
                        source: Source::Item(r.get(0)?),
                        day: r.get(1)?,
                        ms: Some(r.get(2)?),
                        kind: r.get(3)?,
                        project: r.get(4)?,
                        text: r.get(5)?,
                    },
                ))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        near.retain(|(c, _)| *c >= min);
        near.sort_by(|a, b| b.0.total_cmp(&a.0));
        Ok(near.into_iter().take(depth).map(|(_, h)| h).collect())
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;
    use crate::items::{ItemOp, Piece, UserSet};
    use crate::transcripts::{Role, Said, Session, Source as From};
    use vults_core::MachineId;

    /// A store with two items: 1 "Tests run with nextest", 2 "Deploys go through make ship".
    fn two(name: &str) -> Store {
        let mut s = Store::open(&crate::temp(name)).unwrap();
        let session = Session {
            machine: MachineId::local(),
            agent: "claude".into(),
            session: "s".into(),
            root: "/w/app".into(),
            path: String::new(),
            source: From::Reader,
        };
        let said = Said {
            role: Role::User,
            text: "hi".into(),
            ms: 1_000,
            outside: false,
        };
        s.transcript_append(&session, &[said], 1, false, 1_000).unwrap();
        let t = s.digest_pending(2_000, 0, 5).unwrap()[0].transcript;
        let piece = Piece {
            transcript: t,
            machine: MachineId::local(),
            agent: "claude".into(),
            session: "s".into(),
            root: "/w/app".into(),
            from_seq: 1,
            to_seq: 1,
            outside: false,
        };
        let add = |text: &str| ItemOp::Add {
            kind: "fact".into(),
            about_user: false,
            text: text.into(),
            keywords: Vec::new(),
        };
        s.items_apply(
            &piece,
            &[add("Tests run with nextest"), add("Deploys go through make ship")],
            1_500,
        )
        .unwrap();
        s
    }

    #[test]
    fn a_vector_is_of_its_text_and_goes_with_it() {
        let mut s = two("item-vectors-text");
        assert_eq!(s.items_unembedded("m", 10).unwrap().len(), 2);
        assert!(
            s.item_vector_set(1, "Tests run with nextest", "m", &[1.0, 0.0])
                .unwrap()
        );
        assert!(
            !s.item_vector_set(2, "an older text", "m", &[0.0, 1.0]).unwrap(),
            "a text changed during the embedding is not kept"
        );
        assert_eq!(
            s.items_unembedded("m", 10).unwrap(),
            vec![(2, "Deploys go through make ship".into())]
        );
        assert_eq!(s.items_unembedded("other", 10).unwrap().len(), 2, "per model");

        let near = s.items_near("m", &[0.9, 0.1], 0.5, 5).unwrap();
        assert_eq!(near.len(), 1);
        assert_eq!(near[0].source, Source::Item(1));
        assert!(
            s.items_near("m", &[0.0, 1.0], 0.5, 5).unwrap().is_empty(),
            "below the floor"
        );

        assert!(s.item_edit(1, "Tests run with cargo nextest run").unwrap());
        assert!(
            s.items_near("m", &[1.0, 0.0], 0.5, 5).unwrap().is_empty(),
            "an edit drops it"
        );
        assert!(
            s.item_vector_set(1, "Tests run with cargo nextest run", "m", &[1.0, 0.0])
                .unwrap()
        );
        assert!(s.item_pin(1, true).unwrap());
        assert_eq!(
            s.items_near("m", &[1.0, 0.0], 0.5, 5).unwrap().len(),
            1,
            "a pin keeps it"
        );

        assert!(s.item_user_set(1, UserSet::Drop, 2_000).unwrap());
        assert!(
            s.items_near("m", &[1.0, 0.0], 0.5, 5).unwrap().is_empty(),
            "a dropped item is not found"
        );
        assert!(
            s.item_vector_set(2, "Deploys go through make ship", "m", &[0.0, 1.0])
                .unwrap()
        );
        s.clear_all(&crate::temp("item-vectors-clear")).unwrap();
        let left: i64 = s
            .conn
            .query_row("SELECT COUNT(*) FROM memory_item_vectors", [], |r| r.get(0))
            .unwrap();
        assert_eq!(left, 0, "Clear history takes the vectors along");
    }

    #[test]
    fn a_recall_answered_only_by_an_item_said_in_other_words() {
        let mut s = two("item-vectors-recall");
        assert!(
            s.item_vector_set(1, "Tests run with nextest", "m", &[1.0, 0.0, 0.0])
                .unwrap()
        );
        assert!(
            s.item_vector_set(2, "Deploys go through make ship", "m", &[0.0, 1.0, 0.0])
                .unwrap()
        );
        // No word of the question is in either item: only the meaning finds one.
        let question = "which runner checks the code?";
        let ask = |vector| crate::recall::Ask {
            vector,
            strict: true,
            sessions: true,
            ..Default::default()
        };
        assert!(
            s.recall(question, ask(None), 5).unwrap().is_empty(),
            "words alone find nothing"
        );
        let q = [0.95_f32, 0.05, 0.0];
        let hits = s.recall(question, ask(Some(("m", &q))), 5).unwrap();
        assert_eq!(hits.len(), 1, "{hits:?}");
        assert_eq!(hits[0].source, Source::Item(1));
        // With the deep memory off, its items are not asked.
        let off = crate::recall::Ask {
            vector: Some(("m", &q)),
            strict: true,
            ..Default::default()
        };
        assert!(s.recall(question, off, 5).unwrap().is_empty());
    }
}
