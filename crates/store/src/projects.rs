//! The project record (section 4): what the user set on a project of the Chat, by its root folder
//! on a machine. Whether it is pinned or archived in the conversation list, its title, the engine,
//! model and effort a new conversation there starts with, Zeca's instructions for it, its actions
//! and the model picks per engine. A project nothing was set on has no row.

use rusqlite::{OptionalExtension, params};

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

/// Migration 39: the rest of the record. `actions` and `picks` are JSON the app writes and checks
/// (the store keeps them whole); every field is NULL until the user sets it.
pub(crate) const FIELDS: &str = "
    ALTER TABLE projects ADD COLUMN title TEXT;
    ALTER TABLE projects ADD COLUMN engine TEXT;
    ALTER TABLE projects ADD COLUMN model TEXT;
    ALTER TABLE projects ADD COLUMN effort TEXT;
    ALTER TABLE projects ADD COLUMN instructions TEXT;
    ALTER TABLE projects ADD COLUMN actions TEXT;
    ALTER TABLE projects ADD COLUMN picks TEXT;";

/// One project's marks, on this computer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Project {
    pub root: String,
    pub pinned: bool,
    pub archived: bool,
    pub title: Option<String>,
}

/// One field of the record the user sets apart from the marks.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Field {
    Title,
    Engine,
    Model,
    Effort,
    Instructions,
    /// JSON: the project's actions.
    Actions,
    /// JSON: the model and effort per engine for a new conversation in this folder.
    Picks,
}

impl Field {
    pub const ALL: [Self; 7] = [
        Self::Title,
        Self::Engine,
        Self::Model,
        Self::Effort,
        Self::Instructions,
        Self::Actions,
        Self::Picks,
    ];

    // A fixed column name, never the caller's text: it is spliced into the SQL.
    fn column(self) -> &'static str {
        match self {
            Self::Title => "title",
            Self::Engine => "engine",
            Self::Model => "model",
            Self::Effort => "effort",
            Self::Instructions => "instructions",
            Self::Actions => "actions",
            Self::Picks => "picks",
        }
    }
}

/// A project's whole record, on this computer.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Record {
    pub root: String,
    pub pinned: bool,
    pub archived: bool,
    pub title: Option<String>,
    pub engine: Option<String>,
    pub model: Option<String>,
    pub effort: Option<String>,
    pub instructions: Option<String>,
    pub actions: Option<String>,
    pub picks: Option<String>,
}

impl Record {
    pub fn get(&self, field: Field) -> Option<&str> {
        match field {
            Field::Title => self.title.as_deref(),
            Field::Engine => self.engine.as_deref(),
            Field::Model => self.model.as_deref(),
            Field::Effort => self.effort.as_deref(),
            Field::Instructions => self.instructions.as_deref(),
            Field::Actions => self.actions.as_deref(),
            Field::Picks => self.picks.as_deref(),
        }
    }
}

/// Counts of per-project overrides set in the local `projects` table.
#[derive(Debug, Clone, Default, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectOverrideSummary {
    pub engine: Vec<String>,
    pub model: Vec<String>,
    pub instructions: Vec<String>,
}

/// A row with no mark and no field left is removed: "nothing set" has no row.
const FORGET_EMPTY: &str = "DELETE FROM projects WHERE machine = 'local' AND root = ?1
    AND pinned = 0 AND archived = 0 AND title IS NULL AND engine IS NULL AND model IS NULL
    AND effort IS NULL AND instructions IS NULL AND actions IS NULL AND picks IS NULL";

impl Store {
    /// This computer's projects with a mark or a title, pinned first, then the one marked last.
    pub fn projects(&self) -> Result<Vec<Project>, Error> {
        let mut q = self.conn.prepare(
            "SELECT root, pinned, archived, title FROM projects
             WHERE machine = 'local' AND (pinned OR archived OR title IS NOT NULL)
             ORDER BY pinned DESC, updated_ms DESC, root",
        )?;
        let rows = q.query_map([], |r| {
            Ok(Project {
                root: r.get(0)?,
                pinned: r.get(1)?,
                archived: r.get(2)?,
                title: r.get(3)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// One project's whole record, if anything was set on it.
    pub fn project(&self, root: &str) -> Result<Option<Record>, Error> {
        Ok(self
            .conn
            .query_row(
                "SELECT root, pinned, archived, title, engine, model, effort, instructions, actions, picks
                 FROM projects WHERE machine = 'local' AND root = ?1",
                params![root],
                |r| {
                    Ok(Record {
                        root: r.get(0)?,
                        pinned: r.get(1)?,
                        archived: r.get(2)?,
                        title: r.get(3)?,
                        engine: r.get(4)?,
                        model: r.get(5)?,
                        effort: r.get(6)?,
                        instructions: r.get(7)?,
                        actions: r.get(8)?,
                        picks: r.get(9)?,
                    })
                },
            )
            .optional()?)
    }

    /// Pins or unpins a project, archives it or brings it back. An archived project is out of
    /// the list, so it is not pinned there either; one with nothing left set loses its row.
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
        tx.execute(FORGET_EMPTY, params![root])?;
        tx.commit()?;
        Ok(())
    }

    /// Sets fields of a project's record at once; `None` (or an empty value) forgets one.
    pub fn project_set(
        &mut self,
        root: &str,
        fields: &[(Field, Option<&str>)],
        now_ms: i64,
    ) -> Result<(), Error> {
        let tx = self.conn.transaction()?;
        tx.execute(
            "INSERT INTO projects (machine, root, updated_ms) VALUES ('local', ?1, ?2)
             ON CONFLICT (machine, root) DO UPDATE SET updated_ms = ?2",
            params![root, now_ms],
        )?;
        for (field, value) in fields {
            let value = value.filter(|v| !v.trim().is_empty());
            tx.execute(
                &format!(
                    "UPDATE projects SET {} = ?2 WHERE machine = 'local' AND root = ?1",
                    field.column()
                ),
                params![root, value],
            )?;
        }
        tx.execute(FORGET_EMPTY, params![root])?;
        tx.commit()?;
        Ok(())
    }

    /// Brings values kept elsewhere (the settings file of older versions) into the records, in
    /// one transaction: a field already set is never overwritten, so running it twice (a crash
    /// before the old copy was cleared) changes nothing. How many fields it filled.
    pub fn project_fold(&mut self, values: &[(String, Field, String)], now_ms: i64) -> Result<usize, Error> {
        let tx = self.conn.transaction()?;
        let mut filled = 0;
        for (root, field, value) in values {
            if value.trim().is_empty() {
                continue;
            }
            tx.execute(
                "INSERT INTO projects (machine, root, updated_ms) VALUES ('local', ?1, ?2)
                 ON CONFLICT (machine, root) DO NOTHING",
                params![root, now_ms],
            )?;
            filled += tx.execute(
                &format!(
                    "UPDATE projects SET {0} = ?2 WHERE machine = 'local' AND root = ?1 AND {0} IS NULL",
                    field.column()
                ),
                params![root, value],
            )?;
        }
        tx.commit()?;
        Ok(filled)
    }

    /// Lists project roots that override chat engine, model/picks, or instructions.
    pub fn project_override_summary(&self) -> Result<ProjectOverrideSummary, Error> {
        let mut q = self.conn.prepare(
            "SELECT root, engine, model, picks, instructions FROM projects WHERE machine = 'local' ORDER BY root",
        )?;
        let mut out = ProjectOverrideSummary::default();
        let rows = q.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, Option<String>>(4)?,
            ))
        })?;
        for row in rows {
            let (root, engine, model, picks, instructions) = row?;
            if engine.as_deref().is_some_and(|v| !v.trim().is_empty()) {
                out.engine.push(root.clone());
            }
            if model.as_deref().is_some_and(|v| !v.trim().is_empty())
                || picks
                    .as_deref()
                    .is_some_and(|v| !v.trim().is_empty() && v.trim() != "{}")
            {
                out.model.push(root.clone());
            }
            if instructions.as_deref().is_some_and(|v| !v.trim().is_empty()) {
                out.instructions.push(root);
            }
        }
        Ok(out)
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
        assert!(store.project("/a").unwrap().is_none());
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn the_record_keeps_each_field_and_a_mark_no_longer_drops_it() {
        let dir = crate::temp("projects-fields");
        let mut store = Store::open(&dir).unwrap();
        store
            .project_set(
                "/w",
                &[
                    (Field::Title, Some("Site")),
                    (Field::Engine, Some("codex")),
                    (Field::Model, Some("gpt-5")),
                    (Field::Effort, Some("high")),
                    (Field::Instructions, Some("use pnpm")),
                ],
                1,
            )
            .unwrap();
        let r = store.project("/w").unwrap().unwrap();
        assert_eq!(r.title.as_deref(), Some("Site"));
        assert_eq!(r.engine.as_deref(), Some("codex"));
        assert_eq!(r.model.as_deref(), Some("gpt-5"));
        assert_eq!(r.effort.as_deref(), Some("high"));
        assert_eq!(r.get(Field::Instructions), Some("use pnpm"));
        // A titled project is listed for Recent's heading.
        assert_eq!(store.projects().unwrap()[0].title.as_deref(), Some("Site"));
        // Pinning then unpinning keeps the record: it still has fields.
        store.project_mark("/w", Some(true), None, 2).unwrap();
        store.project_mark("/w", Some(false), None, 3).unwrap();
        assert_eq!(
            store.project("/w").unwrap().unwrap().model.as_deref(),
            Some("gpt-5")
        );
        // Forgetting every field (empty counts as none) removes the row.
        let none: Vec<(Field, Option<&str>)> = Field::ALL.iter().map(|f| (*f, None)).collect();
        store.project_set("/w", &none[..4], 4).unwrap();
        store
            .project_set("/w", &[(Field::Instructions, Some("  "))], 5)
            .unwrap();
        assert!(store.project("/w").unwrap().is_none());
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn folding_fills_only_what_is_unset_and_twice_changes_nothing() {
        let dir = crate::temp("projects-fold");
        let mut store = Store::open(&dir).unwrap();
        store
            .project_set("/a", &[(Field::Instructions, Some("mine"))], 1)
            .unwrap();
        let values = vec![
            ("/a".to_string(), Field::Instructions, "old".to_string()),
            (
                "/a".to_string(),
                Field::Picks,
                r#"{"claude":{"model":"opus"}}"#.to_string(),
            ),
            (
                "/b".to_string(),
                Field::Actions,
                r#"[{"name":"Test","command":"cargo test"}]"#.to_string(),
            ),
            ("/c".to_string(), Field::Instructions, "   ".to_string()),
        ];
        assert_eq!(store.project_fold(&values, 2).unwrap(), 2);
        let a = store.project("/a").unwrap().unwrap();
        assert_eq!(
            a.instructions.as_deref(),
            Some("mine"),
            "a value already set wins"
        );
        assert!(a.picks.unwrap().contains("opus"));
        assert!(store.project("/b").unwrap().unwrap().actions.is_some());
        assert!(
            store.project("/c").unwrap().is_none(),
            "an empty value makes no row"
        );
        assert_eq!(store.project_fold(&values, 3).unwrap(), 0);
        std::fs::remove_dir_all(&dir).ok();
    }

    /// A database as migration 38 left it: its marks stay, and the new fields start unset.
    #[test]
    fn a_database_from_before_the_fields_keeps_its_marks() {
        let dir = crate::temp("projects-upgrade");
        std::fs::create_dir_all(&dir).unwrap();
        let conn = rusqlite::Connection::open(dir.join(crate::FILE)).unwrap();
        for sql in &crate::MIGRATIONS[..38] {
            conn.execute_batch(sql).unwrap();
        }
        conn.execute_batch("INSERT INTO projects (root, pinned, updated_ms) VALUES ('/kept', 1, 5);")
            .unwrap();
        conn.pragma_update(None, "user_version", 38).unwrap();
        drop(conn);
        let store = Store::open(&dir).unwrap();
        assert_eq!(store.schema_version().unwrap(), crate::MIGRATIONS.len() as i64);
        let r = store.project("/kept").unwrap().unwrap();
        assert!(r.pinned && r.title.is_none() && r.picks.is_none());
        std::fs::remove_dir_all(&dir).ok();
    }
}
