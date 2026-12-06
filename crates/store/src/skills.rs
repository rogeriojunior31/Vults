//! The user's skill library (SPEC-7b, SPEC-7c): skills they write or import, and community packs
//! they installed. A specialist follows the library (the app reads it at each turn); the copy a
//! profile saves is what it keeps when a skill leaves the library.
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

/// Migration 47: a pack's skill is named with its pack first (`mattpocock-tdd`), so two packs can
/// each have one of the same name. A name that already starts with it stays.
pub(crate) const QUALIFIED: &str = "
UPDATE library_skills SET name = source || '-' || name
WHERE source <> 'own' AND name <> source AND substr(name, 1, length(source) + 1) <> source || '-';";

/// A pack's skill carries its pack's id first: see [`QUALIFIED`].
pub fn of_pack(pack: &str, name: &str) -> bool {
    name == pack || name.strip_prefix(pack).is_some_and(|rest| rest.starts_with('-'))
}

/// Migration 46: where a skill came from (`own`, or a pack's id), the reference files beside it,
/// and the packs installed, each with the commit it was taken from and its license kept.
pub(crate) const PACKS: &str = "
ALTER TABLE library_skills ADD COLUMN source TEXT NOT NULL DEFAULT 'own';
ALTER TABLE library_skills ADD COLUMN files TEXT NOT NULL DEFAULT '[]';
CREATE TABLE skill_packs (
    id TEXT PRIMARY KEY NOT NULL,
    commit_sha TEXT NOT NULL,
    license TEXT NOT NULL,
    notice TEXT NOT NULL,
    installed_at INTEGER NOT NULL
);";

/// At most this many skills in the library.
pub const MAX_LIBRARY: usize = 200;
/// A skill's text, and each reference file beside it.
pub const MAX_TEXT: usize = 16 * 1024;
/// Reference files one skill may bring.
pub const MAX_FILES: usize = 8;
/// The skill a user writes or imports, as opposed to a pack's.
pub const OWN: &str = "own";

/// A reference document beside a skill's text (`mocking.md`), loaded only when the skill asks.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct SkillFile {
    pub name: String,
    pub content: String,
}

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
    /// `own`, or the pack it came with: a pack's skills change only with their pack.
    #[serde(default = "own")]
    pub source: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<SkillFile>,
}

fn own() -> String {
    OWN.into()
}

/// An installed pack: the commit its skills were taken from, and its license text, kept with them.
#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct SkillPack {
    pub id: String,
    pub commit: String,
    pub license: String,
    /// The pack's NOTICE, where its license asks for one to be kept (Apache-2.0); empty otherwise.
    pub notice: String,
    pub installed_at: i64,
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

/// A reference file's name: a plain `.md` file beside `SKILL.md`, never a path or the skill itself.
pub fn valid_file_name(name: &str) -> bool {
    name.len() <= 64
        && name.len() > 3
        && name.ends_with(".md")
        && !name.starts_with('.')
        && !name.eq_ignore_ascii_case("SKILL.md")
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
}

/// The reference files of one skill: few, each named as a plain file once, each within the limit.
pub fn valid_files(files: &[SkillFile]) -> bool {
    let mut names = std::collections::HashSet::new();
    files.len() <= MAX_FILES
        && files.iter().all(|f| {
            valid_file_name(&f.name)
                && names.insert(f.name.to_ascii_lowercase())
                && text_ok(&f.content, MAX_TEXT)
        })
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
    if !text_ok(&skill.content, MAX_TEXT) || !valid_files(&skill.files) {
        return Err(Error::Invalid("Invalid skill text."));
    }
    Ok(())
}

fn row(r: &rusqlite::Row<'_>) -> rusqlite::Result<LibrarySkill> {
    let files: String = r.get(7)?;
    Ok(LibrarySkill {
        id: r.get(0)?,
        name: r.get(1)?,
        revision: r.get(2)?,
        title: r.get(3)?,
        about: r.get(4)?,
        content: r.get(5)?,
        source: r.get(6)?,
        files: serde_json::from_str(&files).unwrap_or_default(),
    })
}

const COLUMNS: &str = "id,name,revision,title,about,content,source,files";

impl Store {
    /// The library, by name.
    pub fn library_skills(&self) -> Result<Vec<LibrarySkill>, Error> {
        let mut stmt = self
            .conn
            .prepare(&format!("SELECT {COLUMNS} FROM library_skills ORDER BY name"))?;
        Ok(stmt.query_map([], row)?.collect::<Result<_, _>>()?)
    }

    /// Creates (`id` 0) or updates one of the user's own skills. An update must name the revision
    /// it was based on, so two editors never overwrite each other silently; its name stays what it
    /// was. A pack's skills are not edited here: they change only with their pack.
    pub fn library_skill_save(&mut self, skill: &LibrarySkill) -> Result<LibrarySkill, Error> {
        validate(skill)?;
        if skill.source != OWN {
            return Err(Error::Invalid("Invalid skill source."));
        }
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
        let files = serde_json::to_string(&skill.files).map_err(|_| Error::Invalid("Invalid skill text."))?;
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
                "INSERT INTO library_skills(name,revision,title,about,content,source,files) VALUES(?1,1,?2,?3,?4,?5,?6)",
                params![skill.name, skill.title, skill.about, skill.content, OWN, files],
            )?;
            LibrarySkill {
                id: tx.last_insert_rowid(),
                revision: 1,
                ..skill.clone()
            }
        } else {
            let current: Option<(String, u32, String)> = tx
                .query_row(
                    "SELECT name,revision,source FROM library_skills WHERE id=?1",
                    [skill.id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()?;
            let Some((name, revision, source)) = current else {
                return Err(Error::Invalid("Skill is gone."));
            };
            if source != OWN {
                return Err(Error::Invalid("Invalid skill source."));
            }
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
                "UPDATE library_skills SET revision=?2,title=?3,about=?4,content=?5,files=?6 WHERE id=?1",
                params![skill.id, next, skill.title, skill.about, skill.content, files],
            )?;
            LibrarySkill {
                revision: next,
                ..skill.clone()
            }
        };
        tx.commit()?;
        Ok(saved)
    }

    /// Removes one of the user's own skills; the profiles that pinned it keep their copy.
    pub fn library_skill_delete(&mut self, id: i64) -> Result<(), Error> {
        if self.conn.execute(
            "DELETE FROM library_skills WHERE id=?1 AND source=?2",
            params![id, OWN],
        )? == 0
        {
            return Err(Error::Invalid("Skill is gone."));
        }
        Ok(())
    }

    /// The packs installed, by id.
    pub fn skill_packs(&self) -> Result<Vec<SkillPack>, Error> {
        let mut stmt = self
            .conn
            .prepare("SELECT id,commit_sha,license,notice,installed_at FROM skill_packs ORDER BY id")?;
        Ok(stmt
            .query_map([], |r| {
                Ok(SkillPack {
                    id: r.get(0)?,
                    commit: r.get(1)?,
                    license: r.get(2)?,
                    notice: r.get(3)?,
                    installed_at: r.get(4)?,
                })
            })?
            .collect::<Result<_, _>>()?)
    }

    /// Installs a pack, or replaces the one installed with these skills, in one transaction: its
    /// earlier skills go, these come in revision 1 past theirs, and a name another skill already
    /// has refuses the whole pack.
    pub fn skill_pack_install(&mut self, pack: &SkillPack, skills: &[LibrarySkill]) -> Result<(), Error> {
        if !valid_name(&pack.id)
            || pack.id == OWN
            || pack.commit.len() != 40
            || pack.license.trim().is_empty()
        {
            return Err(Error::Invalid("Invalid skill pack."));
        }
        for skill in skills {
            validate(skill)?;
            if skill.source != pack.id || !of_pack(&pack.id, &skill.name) {
                return Err(Error::Invalid("Invalid skill pack."));
            }
        }
        let tx = self.conn.transaction()?;
        let mut old = std::collections::HashMap::new();
        {
            let mut stmt = tx.prepare("SELECT name,revision FROM library_skills WHERE source=?1")?;
            for pair in stmt.query_map([&pack.id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?)))? {
                let (name, revision) = pair?;
                old.insert(name, revision);
            }
        }
        tx.execute("DELETE FROM library_skills WHERE source=?1", [&pack.id])?;
        let count: i64 = tx.query_row("SELECT COUNT(*) FROM library_skills", [], |r| r.get(0))?;
        if count as usize + skills.len() > MAX_LIBRARY {
            return Err(Error::Invalid("Skill library is full."));
        }
        for skill in skills {
            let taken = tx
                .query_row(
                    "SELECT 1 FROM library_skills WHERE name=?1",
                    [&skill.name],
                    |_| Ok(()),
                )
                .optional()?
                .is_some();
            if taken {
                return Err(Error::Invalid("Skill name is taken."));
            }
            let revision = old.get(&skill.name).map_or(1, |r| r.saturating_add(1));
            let files =
                serde_json::to_string(&skill.files).map_err(|_| Error::Invalid("Invalid skill text."))?;
            tx.execute(
                "INSERT INTO library_skills(name,revision,title,about,content,source,files) VALUES(?1,?2,?3,?4,?5,?6,?7)",
                params![skill.name, revision, skill.title, skill.about, skill.content, pack.id, files],
            )?;
        }
        tx.execute(
            "INSERT INTO skill_packs(id,commit_sha,license,notice,installed_at) VALUES(?1,?2,?3,?4,?5)
             ON CONFLICT(id) DO UPDATE SET commit_sha=excluded.commit_sha,license=excluded.license,
             notice=excluded.notice,installed_at=excluded.installed_at",
            params![pack.id, pack.commit, pack.license, pack.notice, pack.installed_at],
        )?;
        tx.commit()?;
        Ok(())
    }

    /// Removes a pack and its skills; the profiles that pinned one keep their copy.
    pub fn skill_pack_remove(&mut self, id: &str) -> Result<(), Error> {
        let tx = self.conn.transaction()?;
        if tx.execute("DELETE FROM skill_packs WHERE id=?1", [id])? == 0 {
            return Err(Error::Invalid("Skill is gone."));
        }
        tx.execute("DELETE FROM library_skills WHERE source=?1", [id])?;
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
#[path = "skills_tests.rs"]
mod tests;
