//! The project record (section 4, step 1): what the user set on a project of the Chat, by its
//! root folder on a machine. Today that is whether it is pinned or archived in the conversation
//! list; a project nothing was set on has no row.

use rusqlite::params;

use crate::{Error, Store};

/// Migration 38. The root is the repository's main checkout (a worktree's conversations belong to
/// its repository), or the folder itself outside a repository.
pub(crate) const TABLE: &str = "CREATE TABLE projects (
        machine TEXT NOT NULL DEFAULT 'local',
        root TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0,
        updated_ms INTEGER NOT NULL,
        PRIMARY KEY (machine, root)
    );";

/// One project's marks, on this computer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Project {
    pub root: String,
    pub pinned: bool,
    pub archived: bool,
}

impl Store {
    /// This computer's projects with a mark, pinned first, then the one marked last.
    pub fn projects(&self) -> Result<Vec<Project>, Error> {
        let mut q = self.conn.prepare(
            "SELECT root, pinned, archived FROM projects WHERE machine = 'local'
             ORDER BY pinned DESC, updated_ms DESC, root",
        )?;
        let rows = q.query_map([], |r| {
            Ok(Project {
                root: r.get(0)?,
                pinned: r.get(1)?,
                archived: r.get(2)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// Pins or unpins a project, archives it or brings it back. An archived project is out of
    /// the list, so it is not pinned there either; one with no mark left loses its row.
    pub fn project_mark(
        &mut self,
        root: &str,
        pinned: Option<bool>,
        archived: Option<bool>,
        now_ms: i64,
    ) -> Result<(), Error> {
        let tx = self.conn.transaction()?;
        tx.execute(
            "INSERT INTO projects (machine, root, updated_ms) VALUES ('local', ?1, ?2)
             ON CONFLICT (machine, root) DO UPDATE SET updated_ms = ?2",
            params![root, now_ms],
        )?;
        if let Some(p) = pinned {
            tx.execute(
                "UPDATE projects SET pinned = ?2, archived = CASE WHEN ?2 THEN 0 ELSE archived END
                 WHERE machine = 'local' AND root = ?1",
                params![root, p],
            )?;
        }
        if let Some(a) = archived {
            tx.execute(
                "UPDATE projects SET archived = ?2, pinned = CASE WHEN ?2 THEN 0 ELSE pinned END
                 WHERE machine = 'local' AND root = ?1",
                params![root, a],
            )?;
        }
        tx.execute(
            "DELETE FROM projects WHERE machine = 'local' AND root = ?1 AND pinned = 0 AND archived = 0",
            params![root],
        )?;
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn a_project_is_pinned_or_archived_never_both_and_forgotten_with_no_mark() {
        let dir = crate::temp("projects");
        let mut store = Store::open(&dir).unwrap();
        assert!(store.projects().unwrap().is_empty());
        store.project_mark("/a", Some(true), None, 1).unwrap();
        store.project_mark("/b", None, Some(true), 2).unwrap();
        store.project_mark("/c", Some(true), None, 3).unwrap();
        let roots = |s: &Store| {
            s.projects()
                .unwrap()
                .into_iter()
                .map(|p| (p.root, p.pinned, p.archived))
                .collect::<Vec<_>>()
        };
        assert_eq!(
            roots(&store),
            [
                ("/c".into(), true, false),
                ("/a".into(), true, false),
                ("/b".into(), false, true)
            ],
            "pinned first, the one marked last ahead"
        );
        // Archiving a pinned project unpins it; pinning an archived one brings it back.
        store.project_mark("/a", None, Some(true), 4).unwrap();
        store.project_mark("/b", Some(true), None, 5).unwrap();
        assert_eq!(
            roots(&store),
            [
                ("/b".into(), true, false),
                ("/c".into(), true, false),
                ("/a".into(), false, true)
            ]
        );
        // No mark left: no row.
        store.project_mark("/a", None, Some(false), 6).unwrap();
        store.project_mark("/c", Some(false), None, 7).unwrap();
        assert_eq!(roots(&store), [("/b".into(), true, false)]);
        std::fs::remove_dir_all(&dir).ok();
    }
}
