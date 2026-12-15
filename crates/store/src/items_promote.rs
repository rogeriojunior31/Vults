//! What Zeca's sleep reads of the deep memory (MEM-50): the items that keep coming back, to be
//! proposed for the memory he keeps, and the items about the user, read beside his facts. The
//! sleep only proposes: nothing here writes his memory.

use rusqlite::params;

use super::{COLUMNS, Item, item, prefixed};
use crate::{Error, Store};

/// An item that keeps coming back, with how.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Recurring {
    pub item: Item,
    /// Distinct sessions it was read from.
    pub sessions: i64,
    /// Times it was given to an agent or Zeca's chat (in the notes' half year).
    pub uses: i64,
}

impl Store {
    /// Active items said in `sessions` sessions or more, given `uses` times or more, or pinned by
    /// the user; never one read after outside content. Most said and given first.
    pub fn items_recurring(&self, sessions: i64, uses: i64, limit: usize) -> Result<Vec<Recurring>, Error> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT * FROM (
                SELECT {},
                       (SELECT COUNT(DISTINCT s.machine || char(31) || s.agent || char(31) || s.session)
                        FROM memory_item_sources s WHERE s.item = i.id) AS said,
                       (SELECT COUNT(*) FROM memory_uses u WHERE u.item = i.id) AS given
                FROM memory_items i WHERE i.status = 'active' AND i.outside = 0
             ) WHERE said >= ?1 OR given >= ?2 OR pinned = 1
             ORDER BY said + given DESC, since_ms DESC LIMIT ?3",
            prefixed("i.")
        ))?;
        let rows = stmt.query_map(
            params![sessions, uses, i64::try_from(limit).unwrap_or(i64::MAX)],
            |r| {
                Ok(Recurring {
                    item: item(r)?,
                    sessions: r.get(11)?,
                    uses: r.get(12)?,
                })
            },
        )?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// The active items about the user (no project), newest first, never one read after outside
    /// content: what the sleep's model reads beside the facts about them.
    pub fn items_about_user(&self, limit: usize) -> Result<Vec<Item>, Error> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {COLUMNS} FROM memory_items
             WHERE status = 'active' AND outside = 0 AND root IS NULL
             ORDER BY pinned DESC, since_ms DESC LIMIT ?1"
        ))?;
        let rows = stmt.query_map([i64::try_from(limit).unwrap_or(i64::MAX)], item)?;
        Ok(rows.collect::<Result<_, _>>()?)
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;
    use crate::items::{ItemOp, Piece, Via};
    use crate::transcripts::{Role, Said, Session, Source};
    use vults_core::MachineId;

    fn piece(s: &mut Store, session: &str, root: &str, at: i64) -> Piece {
        let sess = Session {
            machine: MachineId::local(),
            agent: "claude".into(),
            session: session.into(),
            root: root.into(),
            path: String::new(),
            source: Source::Reader,
        };
        let said = Said {
            role: Role::User,
            text: format!("said in {session}"),
            ms: at,
            outside: false,
        };
        s.transcript_append(&sess, &[said], 1, false, at).unwrap();
        let p = s
            .digest_pending(at + 1, 0, 50)
            .unwrap()
            .into_iter()
            .find(|p| p.session == session)
            .unwrap();
        Piece {
            transcript: p.transcript,
            machine: MachineId::local(),
            agent: "claude".into(),
            session: session.into(),
            root: root.into(),
            from_seq: 1,
            to_seq: 1,
            outside: false,
        }
    }

    fn add(text: &str, about_user: bool) -> ItemOp {
        ItemOp::Add {
            kind: if about_user { "preference" } else { "fact" }.into(),
            about_user,
            text: text.into(),
            keywords: Vec::new(),
        }
    }

    #[test]
    fn an_item_said_in_three_sessions_given_often_or_pinned_comes_back() {
        let mut s = Store::open(&crate::temp("items-recurring")).unwrap();
        // Said three times, in three sessions: the same text is one item with three sources.
        for (i, session) in ["a", "b", "c"].into_iter().enumerate() {
            let p = piece(&mut s, session, "/w/app", 1_000 + i as i64);
            s.items_apply(&p, &[add("Tests run with nextest.", false)], 2_000)
                .unwrap();
        }
        // Said twice in one session only: not enough.
        let p = piece(&mut s, "d", "/w/app", 1_100);
        s.items_apply(&p, &[add("Deploys go through make ship.", false)], 2_000)
            .unwrap();
        let p = piece(&mut s, "d", "/w/app", 1_200);
        s.items_apply(&p, &[add("Deploys go through make ship.", false)], 2_000)
            .unwrap();
        // Said once, given five times.
        let p = piece(&mut s, "e", "/w/app", 1_300);
        s.items_apply(&p, &[add("The API listens on 9090.", false)], 2_000)
            .unwrap();
        // About the user, said once, pinned.
        s.items_apply(&p, &[add("Answers in Portuguese.", true)], 2_000)
            .unwrap();
        let ids: std::collections::HashMap<String, i64> = s
            .items_listed(50)
            .unwrap()
            .into_iter()
            .map(|l| (l.item.text, l.item.id))
            .collect();
        let api = ids["The API listens on 9090."];
        for _ in 0..5 {
            s.items_used(&[api], Via::Pull, "codex", None, 3_000).unwrap();
        }
        assert!(s.item_pin(ids["Answers in Portuguese."], true).unwrap());

        let got: Vec<(String, i64, i64)> = s
            .items_recurring(3, 5, 10)
            .unwrap()
            .into_iter()
            .map(|r| (r.item.text, r.sessions, r.uses))
            .collect();
        assert_eq!(
            got,
            vec![
                ("The API listens on 9090.".to_string(), 1, 5),
                ("Tests run with nextest.".to_string(), 3, 0),
                ("Answers in Portuguese.".to_string(), 1, 0),
            ]
        );
        let about: Vec<String> = s
            .items_about_user(10)
            .unwrap()
            .into_iter()
            .map(|i| i.text)
            .collect();
        assert_eq!(about, vec!["Answers in Portuguese.".to_string()]);
    }

    #[test]
    fn a_text_once_proposed_is_known_after_a_no_too() {
        let mut s = Store::open(&crate::temp("items-proposed-ever")).unwrap();
        let p = crate::proposals::New {
            op: "add".into(),
            file: "roosts/app.md".into(),
            place: "roost:app".into(),
            old: String::new(),
            new: "Tests run with nextest.".into(),
            reason: "said in 3 sessions".into(),
            source: "sleep".into(),
            folder: "/w/app".into(),
        };
        assert!(
            !s.proposal_ever_added("roosts/app.md", "Tests run with nextest.")
                .unwrap()
        );
        let id = s.proposal_add(&p, 1_000).unwrap().unwrap();
        assert!(s.proposal_decide(id, "rejected", None, 2_000).unwrap());
        assert!(
            s.proposal_ever_added("roosts/app.md", "tests run with  nextest")
                .unwrap(),
            "as a person reads it"
        );
        assert!(
            !s.proposal_ever_added("system/USER.md", "Tests run with nextest.")
                .unwrap(),
            "per file"
        );
    }
}
