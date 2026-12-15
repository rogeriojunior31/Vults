//! What an agent may read from the deep memory (docs/adr/0009-deep-memory.md, MEM-30): its
//! project's items and the user's, a search over items, and one item with the words it came
//! from. Never an item or a message read after outside content; whoever hands these to a model
//! gives them as untrusted records.

use rusqlite::params;

use super::{Item, item, prefixed};
use crate::recall::Terms;
use crate::{Error, Store};

/// An item's source piece, as `memory_get` shows it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Evidence {
    pub agent: String,
    pub session: String,
    pub ms: i64,
    /// `(is_user, text)`, oldest first, none said after outside content.
    pub said: Vec<(bool, String)>,
}

/// A folder as compared: one separator, no trailing one, and case folded for a Windows path.
fn norm(path: &str) -> String {
    let windows = path.contains('\\') || path.get(1..2) == Some(":");
    let p = path.replace('\\', "/");
    let p = p.trim_end_matches('/');
    if windows { p.to_lowercase() } else { p.to_owned() }
}

/// Whether an item kept for `root` belongs to an agent working in `folder`: the same folder, or
/// one inside it (a subfolder, a worktree). Never a folder above it: a session run from the home
/// folder is not every project's.
pub fn in_folder(root: &str, folder: &str) -> bool {
    let (root, folder) = (norm(root), norm(folder));
    !folder.is_empty() && (root == folder || root.starts_with(&format!("{folder}/")))
}

const SHAREABLE: &str = "i.status = 'active' AND i.outside = 0";

impl Store {
    /// The active items an agent working in `folder` may read at `now`: its project's and the
    /// user's, pitfalls and preferences first; within a kind, one no agent was given in a month
    /// after the rest, newest first.
    pub fn items_for_folder(&self, folder: &str, limit: usize, now: i64) -> Result<Vec<Item>, Error> {
        // The folder's roots first, by the same rule as everywhere: the newest items of every
        // project before filtering would leave an older project with none.
        let mut roots = self.conn.prepare(&format!(
            "SELECT DISTINCT i.root FROM memory_items i WHERE i.root IS NOT NULL AND {SHAREABLE}"
        ))?;
        let roots: Vec<String> = roots
            .query_map([], |r| r.get::<_, String>(0))?
            .filter_map(Result::ok)
            .filter(|r| in_folder(r, folder))
            .collect();
        let roots = serde_json::to_string(&roots).unwrap_or_else(|_| "[]".into());
        // The whole order in the query, so only `limit` items are ever built: pinned first, then by
        // kind (what to avoid and how the user works first), one no agent was given in a month after the rest, newest first.
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {} FROM memory_items i WHERE {SHAREABLE}
             AND (i.root IS NULL OR i.root IN (SELECT value FROM json_each(?1)))
             ORDER BY i.pinned DESC,
               CASE i.kind WHEN 'pitfall' THEN 0 WHEN 'preference' THEN 1 WHEN 'decision' THEN 2
                 WHEN 'task' THEN 3 WHEN 'lesson' THEN 4 ELSE 5 END,
               (i.pinned = 0 AND i.since_ms < ?2
                 AND NOT EXISTS (SELECT 1 FROM memory_uses u WHERE u.item = i.id AND u.ms >= ?2)),
               i.since_ms DESC
             LIMIT ?3",
            prefixed("i.")
        ))?;
        let limit = i64::try_from(limit).unwrap_or(i64::MAX);
        let found = stmt.query_map(params![roots, now - super::uses::STALE_MS, limit], item)?;
        Ok(found.collect::<Result<_, _>>()?)
    }

    /// Active items matching `question`, best first; one no agent was given in a month after
    /// the rest.
    pub fn items_search(&self, question: &str, limit: usize, now: i64) -> Result<Vec<Item>, Error> {
        let Some(q) = Terms::of(question).fts() else {
            return Ok(Vec::new());
        };
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {} FROM memory_items_fts JOIN memory_items i ON i.id = memory_items_fts.rowid
             WHERE memory_items_fts MATCH ?1 AND {SHAREABLE}
             ORDER BY bm25(memory_items_fts) LIMIT ?2",
            prefixed("i.")
        ))?;
        let rows = stmt.query_map(params![q, i64::try_from(limit).unwrap_or(i64::MAX)], item)?;
        let mut found: Vec<Item> = rows.collect::<Result<_, _>>()?;
        let ids: Vec<i64> = found.iter().map(|i| i.id).collect();
        let stale = self.items_stale(&ids, now)?;
        found.sort_by_key(|i| (!i.pinned, stale.contains(&i.id) && !i.pinned));
        Ok(found)
    }

    /// The shareable items a prompt in `folder` is about: the folder's own and the user's, each
    /// holding at least two of the prompt's terms (its one, when it has one), and one in five of a
    /// long prompt's, best first. What is pushed unasked must be about the prompt, not merely share
    /// a word with it: two words of twenty match by chance.
    pub fn items_about(
        &self,
        prompt: &str,
        folder: &str,
        limit: usize,
        now: i64,
    ) -> Result<Vec<Item>, Error> {
        let terms = Terms::of(prompt);
        let need = terms.count().min(2).max(terms.count().div_ceil(5));
        if need == 0 {
            return Ok(Vec::new());
        }
        let mut found = self.items_search(prompt, 40, now)?;
        found.retain(|i| {
            i.root.as_deref().is_none_or(|r| in_folder(r, folder)) && terms.matched(&i.text) >= need
        });
        found.truncate(limit);
        Ok(found)
    }

    /// One shareable item and the words of the newest piece that said it, at most `max_chars`
    /// of them (the messages it pointed at may be pruned: an item outlives its raw words).
    pub fn item_evidence(
        &self,
        id: i64,
        max_chars: usize,
    ) -> Result<Option<(Item, Option<Evidence>)>, Error> {
        let found = self
            .conn
            .prepare(&format!(
                "SELECT {} FROM memory_items i WHERE i.id = ?1 AND {SHAREABLE}",
                prefixed("i.")
            ))?
            .query_map([id], item)?
            .next()
            .transpose()?;
        let Some(found) = found else {
            return Ok(None);
        };
        let source: Option<(String, String, String, i64, i64, i64)> = self
            .conn
            .prepare(
                "SELECT agent, session, machine, from_seq, to_seq, ms FROM memory_item_sources
                 WHERE item = ?1 ORDER BY ms DESC LIMIT 1",
            )?
            .query_map([id], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
            })?
            .next()
            .transpose()?;
        let Some((agent, session, machine, from, to, ms)) = source else {
            return Ok(Some((found, None)));
        };
        let mut stmt = self.conn.prepare(
            "SELECT m.role = 'user', m.text FROM transcript_messages m
             JOIN transcripts t ON t.id = m.transcript
             WHERE t.machine = ?1 AND t.agent = ?2 AND t.session = ?3
               AND m.seq BETWEEN ?4 AND ?5 AND m.outside = 0 ORDER BY m.seq",
        )?;
        let mut said = Vec::new();
        let mut used = 0;
        for row in stmt.query_map(params![machine, agent, session, from, to], |r| {
            Ok((r.get::<_, bool>(0)?, r.get::<_, String>(1)?))
        })? {
            let (user, text) = row?;
            if used + text.len() > max_chars {
                break;
            }
            used += text.len();
            said.push((user, text));
        }
        Ok(Some((
            found,
            Some(Evidence {
                agent,
                session,
                ms,
                said,
            }),
        )))
    }
}
