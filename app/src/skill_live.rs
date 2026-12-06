//! The skill library lives in one place: a folder per skill under the app's data, which a
//! specialist's turn links to (`SkillDoc::linked`), and the same skills in memory, which its brief
//! reads. A pinned library skill so follows the library: an update reaches every specialist that
//! pinned it, after the user saw its diff. One removed from the library keeps the copy the profile
//! saved.
use std::path::PathBuf;
use std::sync::{PoisonError, RwLock};

use serde::Serialize;
use vults_chat::SkillDoc;
use vults_store::{
    Store,
    skills::{LibrarySkill, SkillFile},
};

/// Where the library's folders are: what a turn's plugin folder links to.
pub(crate) fn root() -> PathBuf {
    crate::history::dir().join("skills")
}

/// The library as it stands; loaded on first use and replaced after every change.
static LIVE: RwLock<Option<Vec<LibrarySkill>>> = RwLock::new(None);

/// When to use it, on one line: its description, or its title.
fn about(skill: &LibrarySkill) -> String {
    let about = skill.about.replace(['\n', '\r'], " ");
    if about.trim().is_empty() {
        skill.title.clone()
    } else {
        about
    }
}

/// Writes the library's folders from `skills` and keeps them in memory.
pub(crate) fn mirror(skills: Vec<LibrarySkill>) {
    let docs: Vec<SkillDoc> = skills
        .iter()
        .map(|s| SkillDoc {
            name: s.name.clone(),
            description: about(s),
            content: s.content.clone(),
            files: s
                .files
                .iter()
                .map(|f| (f.name.clone(), f.content.clone()))
                .collect(),
            linked: None,
        })
        .collect();
    // Without its folders a turn copies the text instead: the skill still loads.
    if let Err(e) = vults_chat::skills::write_library(&root(), &docs) {
        tracing::warn!("{e}");
    }
    *LIVE.write().unwrap_or_else(PoisonError::into_inner) = Some(skills);
}

/// The library's current version of skill `id`, and its folder; none for a skill not in it.
pub(crate) fn current(id: &str) -> Option<(LibrarySkill, PathBuf)> {
    // Tests never read or write the user's library.
    if cfg!(test) {
        return None;
    }
    let found = |all: &[LibrarySkill]| all.iter().find(|s| s.name == id).cloned();
    // The read guard is let go before `mirror` takes the write lock: held across the match, the
    // first lookup after a start waited on itself, and every chat waited behind it.
    let known = LIVE
        .read()
        .unwrap_or_else(PoisonError::into_inner)
        .as_deref()
        .map(found);
    let skill = match known {
        Some(skill) => skill,
        None => {
            let all = Store::open(&crate::history::dir()).ok()?.library_skills().ok()?;
            let skill = found(&all);
            mirror(all);
            skill
        }
    }?;
    let folder = root().join(&skill.name);
    Some((skill, folder))
}

/// What an update changes, file by file, shown before the click that applies it.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct PackPreview {
    pub id: String,
    pub commit: String,
    pub files: Vec<PreviewFile>,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct PreviewFile {
    /// `<skill>/SKILL.md` or `<skill>/<reference>`.
    pub path: String,
    /// `added`, `changed` or `removed`.
    pub status: &'static str,
    /// A unified diff of its text.
    pub diff: String,
}

/// A skill's `SKILL.md` as the diff shows it: when to use it, then its text.
fn skill_text(skill: &LibrarySkill) -> String {
    format!("description: {}\n\n{}\n", about(skill), skill.content.trim_end())
}

/// Every file whose text differs between the pack as installed (`old`) and as it will be (`new`).
pub(crate) fn preview(id: &str, commit: &str, old: &[LibrarySkill], new: &[LibrarySkill]) -> PackPreview {
    let mut files = Vec::new();
    let mut push = |path: String, before: &str, after: &str| {
        let status = match (before.is_empty(), after.is_empty()) {
            (true, _) => "added",
            (_, true) => "removed",
            _ => "changed",
        };
        let diff = vults_agent_config::unified(before, after, &path);
        if !diff.is_empty() {
            files.push(PreviewFile { path, status, diff });
        }
    };
    let none: Vec<SkillFile> = Vec::new();
    for skill in new {
        let before = old.iter().find(|s| s.name == skill.name);
        push(
            format!("{}/SKILL.md", skill.name),
            &before.map(skill_text).unwrap_or_default(),
            &skill_text(skill),
        );
        let old_files = before.map_or(&none, |s| &s.files);
        for file in &skill.files {
            let was = old_files
                .iter()
                .find(|f| f.name == file.name)
                .map_or("", |f| f.content.as_str());
            push(format!("{}/{}", skill.name, file.name), was, &file.content);
        }
        for file in old_files
            .iter()
            .filter(|f| !skill.files.iter().any(|n| n.name == f.name))
        {
            push(format!("{}/{}", skill.name, file.name), &file.content, "");
        }
    }
    for skill in old.iter().filter(|s| !new.iter().any(|n| n.name == s.name)) {
        push(format!("{}/SKILL.md", skill.name), &skill_text(skill), "");
    }
    PackPreview {
        id: id.to_owned(),
        commit: commit.to_owned(),
        files,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn skill(name: &str, content: &str, files: &[(&str, &str)]) -> LibrarySkill {
        LibrarySkill {
            id: 0,
            name: name.into(),
            revision: 1,
            title: name.into(),
            about: "When it applies.".into(),
            content: content.into(),
            source: "pstack".into(),
            files: files
                .iter()
                .map(|(n, c)| SkillFile {
                    name: (*n).into(),
                    content: (*c).into(),
                })
                .collect(),
        }
    }

    #[test]
    fn an_update_shows_each_file_that_changes_and_nothing_else() {
        let old = [
            skill(
                "pstack-tdd",
                "Red.\nGreen.\n",
                &[("a.md", "A\n"), ("gone.md", "G\n")],
            ),
            skill("pstack-why", "Ask why.\n", &[]),
            skill("pstack-old", "Old.\n", &[]),
        ];
        let new = [
            skill(
                "pstack-tdd",
                "Red.\nGreen.\nRefactor.\n",
                &[("a.md", "A\n"), ("b.md", "B\n")],
            ),
            skill("pstack-why", "Ask why.\n", &[]),
            skill("pstack-new", "New.\n", &[]),
        ];
        let p = preview("pstack", "c0ffee", &old, &new);
        let got: Vec<(&str, &str)> = p.files.iter().map(|f| (f.path.as_str(), f.status)).collect();
        assert_eq!(
            got,
            [
                ("pstack-tdd/SKILL.md", "changed"),
                ("pstack-tdd/b.md", "added"),
                ("pstack-tdd/gone.md", "removed"),
                ("pstack-new/SKILL.md", "added"),
                ("pstack-old/SKILL.md", "removed"),
            ]
        );
        assert!(p.files[0].diff.contains("+Refactor."));
    }

    #[test]
    fn tests_never_reach_the_users_library() {
        assert!(current("anything").is_none());
    }
}
