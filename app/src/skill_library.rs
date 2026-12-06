//! The Nest's skill library (SPEC-7b): the user's own skills beside the built-in ones. Saving or
//! deleting one never changes a profile: a profile pins a copy of the text when it is saved.
use serde::{Deserialize, Serialize};
use vults_store::{Store, profiles::SkillSnapshot, skills::LibrarySkill};

/// A skill a profile may pin: built in, or the user's own.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct CatalogSkill {
    pub id: String,
    pub revision: u32,
    pub title: String,
    pub about: String,
    pub content: String,
    /// Its row in the library; none for a built-in skill, whose title and about are translated.
    pub library: Option<i64>,
}

/// The built-in skills, then the library's.
pub(crate) fn catalog(store: &Store) -> Result<Vec<CatalogSkill>, vults_store::Error> {
    let built_in = vults_zeca::profiles::SKILLS.iter().map(|s| CatalogSkill {
        id: s.id.into(),
        revision: s.revision,
        title: s.title.into(),
        about: s.about.into(),
        content: s.content.into(),
        library: None,
    });
    let own = store.library_skills()?.into_iter().map(|s| CatalogSkill {
        id: s.name,
        revision: s.revision,
        title: s.title,
        about: s.about,
        content: s.content,
        library: Some(s.id),
    });
    Ok(built_in.chain(own).collect())
}

/// The pinned copies of `ids`, each once and from `catalog`, at most eight.
pub(crate) fn pin(ids: Vec<String>, catalog: &[CatalogSkill]) -> Result<Vec<SkillSnapshot>, String> {
    pin_keeping(ids, catalog, &[])
}

/// [`pin`], where an id no longer in `catalog` keeps its copy from `kept`, the profile as saved.
pub(crate) fn pin_keeping(
    ids: Vec<String>,
    catalog: &[CatalogSkill],
    kept: &[SkillSnapshot],
) -> Result<Vec<SkillSnapshot>, String> {
    if ids.len() > 8 {
        return Err("invalid".into());
    }
    let mut result: Vec<SkillSnapshot> = Vec::with_capacity(ids.len());
    for id in ids {
        if result.iter().any(|saved| saved.id == id) {
            return Err("invalid".into());
        }
        let copy = match catalog.iter().find(|s| s.id == id) {
            Some(skill) => SkillSnapshot {
                id: skill.id.clone(),
                revision: skill.revision,
                title: skill.title.clone(),
                about: skill.about.clone(),
                content: skill.content.clone(),
            },
            None => kept.iter().find(|s| s.id == id).cloned().ok_or("invalid")?,
        };
        result.push(copy);
    }
    Ok(result)
}

fn error(e: vults_store::Error) -> String {
    match e {
        vults_store::Error::Invalid("Skill name is taken.") => "taken",
        vults_store::Error::Invalid("Skill changed. Reload before saving.") => "conflict",
        vults_store::Error::Invalid("Skill library is full.") => "full",
        vults_store::Error::Invalid("Skill is gone.") => "gone",
        vults_store::Error::Invalid(_) => "invalid",
        _ => "storage",
    }
    .into()
}

fn open() -> Result<Store, String> {
    Store::open(&crate::history::dir()).map_err(error)
}

/// A change to the library from the Nest.
#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "camelCase", deny_unknown_fields)]
pub enum LibraryEdit {
    /// Creates (`id` 0) or updates one of the user's skills.
    Save { skill: LibrarySkill },
    /// Removes one; profiles that pinned it keep their copy.
    Delete { id: i64 },
}

/// Saves or deletes one of the user's skills; the catalog as it then stands.
#[tauri::command]
pub async fn skill_library_edit(
    window: tauri::Webview,
    edit: LibraryEdit,
) -> Result<Vec<CatalogSkill>, String> {
    crate::profiles::page(&window)?;
    // A built-in skill's id is its own: a library skill of the same name would shadow it.
    if let LibraryEdit::Save { skill } = &edit
        && vults_zeca::profiles::skill(&skill.name).is_some()
    {
        return Err("taken".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut store = open()?;
        match edit {
            LibraryEdit::Save { skill } => store.library_skill_save(&skill).map(drop),
            LibraryEdit::Delete { id } => store.library_skill_delete(id),
        }
        .map_err(error)?;
        catalog(&store).map_err(error)
    })
    .await
    .map_err(|_| "storage".to_owned())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_profile_pins_built_in_and_own_skills_by_id_once() {
        let dir = std::env::temp_dir().join(format!("vults-app-skill-library-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mut store = Store::open(&dir).unwrap();
        store
            .library_skill_save(&LibrarySkill {
                id: 0,
                name: "release-notes".into(),
                revision: 0,
                title: "Release notes".into(),
                about: "When preparing a release.".into(),
                content: "# Release notes\n".into(),
            })
            .unwrap();
        let all = catalog(&store).unwrap();
        assert_eq!(all.len(), vults_zeca::profiles::SKILLS.len() + 1);
        let pinned = pin(vec!["small-diff".into(), "release-notes".into()], &all).unwrap();
        assert_eq!(pinned[1].about, "When preparing a release.");
        assert!(pin(vec!["small-diff".into(), "small-diff".into()], &all).is_err());
        assert!(pin(vec!["unknown".into()], &all).is_err());
        assert!(pin(vec!["small-diff".into(); 9], &all).is_err());
        // Deleted from the library, a pinned copy stays with the profile that has it.
        let gone = pin(vec!["release-notes".into()], &all).unwrap();
        let without: Vec<_> = all.iter().filter(|s| s.library.is_none()).cloned().collect();
        assert!(pin(vec!["release-notes".into()], &without).is_err());
        assert_eq!(
            pin_keeping(vec!["release-notes".into()], &without, &gone).unwrap(),
            gone
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}
