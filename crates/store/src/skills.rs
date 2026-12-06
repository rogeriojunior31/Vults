//! The user's own skills (SPEC-7b): a local library they write or import. A profile pins a copy of
//! the text, so editing or deleting a skill here never changes a saved profile or a conversation.
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::{Error, Store};

pub(crate) const TABLE: &str = "
CREATE TABLE library_skills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    revision INTEGER NOT NULL CHECK(revision > 0),
    title TEXT NOT NULL,
    about TEXT NOT NULL,
    content TEXT NOT NULL
);";

/// At most this many skills in the library.
pub const MAX_LIBRARY: usize = 200;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct LibrarySkill {
    /// 0 for a skill not saved yet.
    pub id: i64,
    /// Its id where a profile pins it, and its folder name for an engine: lowercase, digits, `-`.
    pub name: String,
    /// The revision this edit is based on (0 when new); a save stores the next one.
    pub revision: u32,
    pub title: String,
    /// When to use it, as the model reads it to decide.
    pub about: String,
    pub content: String,
}

fn text_ok(text: &str, max: usize) -> bool {
    !text.trim().is_empty()
        && text.len() <= max
        && !text
            .chars()
            .any(|c| c.is_control() && c != '\n' && c != '\t' && c != '\r')
}

/// A skill name: what the model sees and a folder is called, so nothing a path could abuse.
pub fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && !name.starts_with('-')
        && !name.ends_with('-')
        && !name.contains("--")
        && name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn validate(skill: &LibrarySkill) -> Result<(), Error> {
    if !valid_name(&skill.name) {
        return Err(Error::Invalid("Invalid skill name."));
    }
    if !text_ok(&skill.title, 120) || skill.title.contains('\n') {
        return Err(Error::Invalid("Invalid skill title."));
    }
    if !text_ok(&skill.about, 1024) {
        return Err(Error::Invalid("Invalid skill description."));
    }
    if !text_ok(&skill.content, 8192) {
        return Err(Error::Invalid("Invalid skill text."));
    }
    Ok(())
}

fn row(r: &rusqlite::Row<'_>) -> rusqlite::Result<LibrarySkill> {
    Ok(LibrarySkill {
        id: r.get(0)?,
        name: r.get(1)?,
        revision: r.get(2)?,
        title: r.get(3)?,
        about: r.get(4)?,
        content: r.get(5)?,
    })
}

impl Store {
    /// The library, by name.
    pub fn library_skills(&self) -> Result<Vec<LibrarySkill>, Error> {
        let mut stmt = self
            .conn
            .prepare("SELECT id,name,revision,title,about,content FROM library_skills ORDER BY name")?;
        Ok(stmt.query_map([], row)?.collect::<Result<_, _>>()?)
    }

    /// Creates (`id` 0) or updates a skill. An update must name the revision it was based on, so
    /// two editors never overwrite each other silently; its name stays what it was.
    pub fn library_skill_save(&mut self, skill: &LibrarySkill) -> Result<LibrarySkill, Error> {
        validate(skill)?;
        let tx = self.conn.transaction()?;
        let taken = |name: &str, id: i64| -> Result<bool, Error> {
            Ok(tx
                .query_row(
                    "SELECT 1 FROM library_skills WHERE name=?1 AND id<>?2",
                    params![name, id],
                    |_| Ok(()),
                )
                .optional()?
                .is_some())
        };
        let saved = if skill.id == 0 {
            if skill.revision != 0 {
                return Err(Error::Invalid("Invalid skill revision."));
            }
            let count: i64 = tx.query_row("SELECT COUNT(*) FROM library_skills", [], |r| r.get(0))?;
            if count as usize >= MAX_LIBRARY {
                return Err(Error::Invalid("Skill library is full."));
            }
            if taken(&skill.name, 0)? {
                return Err(Error::Invalid("Skill name is taken."));
            }
            tx.execute(
                "INSERT INTO library_skills(name,revision,title,about,content) VALUES(?1,1,?2,?3,?4)",
                params![skill.name, skill.title, skill.about, skill.content],
            )?;
            LibrarySkill {
                id: tx.last_insert_rowid(),
                revision: 1,
                ..skill.clone()
            }
        } else {
            let current: Option<(String, u32)> = tx
                .query_row(
                    "SELECT name,revision FROM library_skills WHERE id=?1",
                    [skill.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let Some((name, revision)) = current else {
                return Err(Error::Invalid("Skill is gone."));
            };
            if revision != skill.revision {
                return Err(Error::Invalid("Skill changed. Reload before saving."));
            }
            if name != skill.name {
                return Err(Error::Invalid("Invalid skill name."));
            }
            let next = revision
                .checked_add(1)
                .ok_or(Error::Invalid("Invalid skill revision."))?;
            tx.execute(
                "UPDATE library_skills SET revision=?2,title=?3,about=?4,content=?5 WHERE id=?1",
                params![skill.id, next, skill.title, skill.about, skill.content],
            )?;
            LibrarySkill {
                revision: next,
                ..skill.clone()
            }
        };
        tx.commit()?;
        Ok(saved)
    }

    /// Removes a skill from the library; the profiles that pinned it keep their copy.
    pub fn library_skill_delete(&mut self, id: i64) -> Result<(), Error> {
        if self
            .conn
            .execute("DELETE FROM library_skills WHERE id=?1", [id])?
            == 0
        {
            return Err(Error::Invalid("Skill is gone."));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn skill(name: &str) -> LibrarySkill {
        LibrarySkill {
            id: 0,
            name: name.into(),
            revision: 0,
            title: "Write release notes".into(),
            about: "When preparing a release.".into(),
            content: "# Release notes\n\n1. Read the merged changes.\n".into(),
        }
    }

    #[test]
    fn a_skill_is_created_updated_by_revision_and_deleted() {
        let mut s = Store::open(&crate::temp("library-skills")).unwrap();
        let a = s.library_skill_save(&skill("release-notes")).unwrap();
        assert_eq!((a.revision, a.id > 0), (1, true));
        assert!(
            s.library_skill_save(&skill("release-notes")).is_err(),
            "name taken"
        );
        let mut edit = a.clone();
        edit.content = "# Release notes\n\nShorter.\n".into();
        let b = s.library_skill_save(&edit).unwrap();
        assert_eq!(b.revision, 2);
        assert!(s.library_skill_save(&edit).is_err(), "stale revision");
        let mut renamed = b.clone();
        renamed.name = "other".into();
        assert!(s.library_skill_save(&renamed).is_err(), "the name stays");
        assert_eq!(s.library_skills().unwrap(), vec![b.clone()]);
        s.library_skill_delete(b.id).unwrap();
        assert!(s.library_skills().unwrap().is_empty());
        assert!(s.library_skill_delete(b.id).is_err());
    }

    #[test]
    fn names_and_texts_are_checked_before_writing() {
        let mut s = Store::open(&crate::temp("library-skills-invalid")).unwrap();
        for name in [
            "",
            "Up",
            "a b",
            "../x",
            "-a",
            "a-",
            "a--b",
            "a/b",
            &"x".repeat(65),
        ] {
            assert!(!valid_name(name), "{name}");
            assert!(s.library_skill_save(&skill(name)).is_err());
        }
        let mut bad = skill("ok");
        bad.content = "x".repeat(8193);
        assert!(s.library_skill_save(&bad).is_err());
        bad = skill("ok");
        bad.about = "with \u{7} bell".into();
        assert!(s.library_skill_save(&bad).is_err());
        bad = skill("ok");
        bad.title = "two\nlines".into();
        assert!(s.library_skill_save(&bad).is_err());
        assert!(s.library_skills().unwrap().is_empty());
    }
}
