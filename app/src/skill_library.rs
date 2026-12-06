//! The Nest's skill library (SPEC-7b, SPEC-7c): the user's own skills and the community packs they
//! installed, beside the built-in ones. A profile that pins a library skill follows the library
//! (`skill_live`); the copy it saves is what it keeps when the skill leaves the library.
use serde::{Deserialize, Serialize};
use vults_chat::skills::packs;
use vults_store::{
    Store,
    profiles::SkillSnapshot,
    skills::{LibrarySkill, SkillFile, SkillPack},
};

#[path = "skill_live.rs"]
pub(crate) mod live;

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
    /// `own`, a pack's id, or `built-in`.
    pub source: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<SkillFile>,
}

/// A pack of the catalog, and what of it the library has.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct PackView {
    pub id: &'static str,
    pub title: &'static str,
    pub author: &'static str,
    pub home: String,
    /// Its SPDX license id.
    pub license: &'static str,
    /// The commit this version of Vults installs.
    pub commit: &'static str,
    pub skills: Vec<&'static str>,
    /// The commit installed and the license text kept with it; none when not installed.
    pub installed: Option<SkillPack>,
}

/// The library as the Nest shows it: every skill a profile may pin, and the packs.
#[derive(Serialize, Clone, Debug)]
pub struct Library {
    pub skills: Vec<CatalogSkill>,
    pub packs: Vec<PackView>,
    /// What an update would change, after `PreviewPack`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preview: Option<live::PackPreview>,
}

pub(crate) fn packs(store: &Store) -> Result<Vec<PackView>, vults_store::Error> {
    let installed = store.skill_packs()?;
    Ok(packs::PACKS
        .iter()
        .map(|p| PackView {
            id: &p.id,
            title: &p.title,
            author: &p.author,
            home: p.home(),
            license: &p.license,
            commit: &p.commit,
            skills: p.skills.iter().map(|s| s.name.as_str()).collect(),
            installed: installed.iter().find(|i| i.id == p.id).cloned(),
        })
        .collect())
}

fn library(store: &Store) -> Result<Library, vults_store::Error> {
    Ok(Library {
        skills: catalog(store)?,
        packs: packs(store)?,
        preview: None,
    })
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
        source: "built-in".into(),
        files: Vec::new(),
    });
    let own = store.library_skills()?.into_iter().map(|s| CatalogSkill {
        id: s.name,
        revision: s.revision,
        title: s.title,
        about: s.about,
        content: s.content,
        library: Some(s.id),
        source: s.source,
        files: s.files,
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
                files: skill.files.clone(),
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
        vults_store::Error::Invalid("Invalid skill pack.") => "mismatch",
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
    /// Downloads a pack at the commit the catalog pins, or updates it to that commit: the download
    /// a preview made, when it is that pack at that commit.
    InstallPack { id: String },
    /// Downloads an update and shows what it changes, without applying it.
    PreviewPack { id: String },
    /// Removes a pack and its skills; profiles that pinned one keep their copy.
    RemovePack { id: String },
}

/// The last preview's download, applied without a second one when its click comes.
static PENDING: std::sync::Mutex<Option<(Vec<LibrarySkill>, SkillPack)>> = std::sync::Mutex::new(None);

/// Every file of a pack, each admitted by the gate and checked against its hash.
async fn download(app: &tauri::AppHandle, id: &str) -> Result<(Vec<LibrarySkill>, SkillPack), String> {
    let pack = packs::pack(id).ok_or("invalid")?;
    let mut texts = std::collections::HashMap::new();
    for file in pack.files() {
        let request = crate::gate::connector_request(app, crate::gate::SKILL_PACKS).ok_or("budget")?;
        let result = packs::fetch(pack, &file).await;
        request.finish(result.is_ok());
        texts.insert(file.path, result?);
    }
    let text = |f: packs::PackFile| texts.get(&f.path).cloned().unwrap_or_default();
    let skills: Vec<LibrarySkill> = pack
        .skills
        .iter()
        .map(|s| {
            let parsed = packs::parse(&s.name, &text(pack.text(s)));
            LibrarySkill {
                id: 0,
                name: pack.skill_id(&s.name),
                revision: 0,
                about: if parsed.about.trim().is_empty() {
                    parsed.title.clone()
                } else {
                    parsed.about
                },
                title: parsed.title,
                content: parsed.content,
                source: pack.id.clone(),
                files: pack
                    .references(s)
                    .into_iter()
                    .map(|(name, f)| SkillFile {
                        name,
                        content: text(f),
                    })
                    .collect(),
            }
        })
        .collect();
    let record = SkillPack {
        id: pack.id.clone(),
        commit: pack.commit.clone(),
        license: text(pack.license_file()),
        notice: pack.notice().map(text).unwrap_or_default(),
        installed_at: crate::traces::now_ms() / 1000,
    };
    Ok((skills, record))
}

/// Into the library in one transaction: a pack comes in whole or not at all.
async fn install(app: &tauri::AppHandle, id: &str) -> Result<(), String> {
    let commit = packs::pack(id).ok_or("invalid")?.commit.clone();
    let pending = PENDING
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .take()
        .filter(|(_, pack)| pack.id == id && pack.commit == commit);
    let (skills, record) = match pending {
        Some(ready) => ready,
        None => download(app, id).await?,
    };
    tauri::async_runtime::spawn_blocking(move || open()?.skill_pack_install(&record, &skills).map_err(error))
        .await
        .map_err(|_| "storage".to_owned())?
}

/// Downloads an update and diffs it against the pack as installed; the download waits for its click.
async fn preview(app: &tauri::AppHandle, id: &str) -> Result<live::PackPreview, String> {
    let (skills, record) = download(app, id).await?;
    let source = id.to_owned();
    let old = tauri::async_runtime::spawn_blocking(move || open()?.library_skills().map_err(error))
        .await
        .map_err(|_| "storage".to_owned())??
        .into_iter()
        .filter(|s| s.source == source)
        .collect::<Vec<_>>();
    let shown = live::preview(id, &record.commit, &old, &skills);
    *PENDING.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = Some((skills, record));
    Ok(shown)
}

/// Saves or deletes one of the user's skills, or installs or removes a pack; the library as it then
/// stands.
#[tauri::command]
pub async fn skill_library_edit(window: tauri::Webview, edit: LibraryEdit) -> Result<Library, String> {
    use tauri::Manager;
    crate::profiles::page(&window)?;
    if let LibraryEdit::InstallPack { id } = &edit {
        install(window.app_handle(), id).await?;
    }
    let shown = match &edit {
        LibraryEdit::PreviewPack { id } => Some(preview(window.app_handle(), id).await?),
        _ => None,
    };
    // A built-in skill's id is its own: a library skill of the same name would shadow it.
    if let LibraryEdit::Save { skill } = &edit
        && (vults_zeca::profiles::skill(&skill.name).is_some()
            || packs::PACKS
                .iter()
                .any(|p| vults_store::skills::of_pack(&p.id, &skill.name)))
    {
        return Err("taken".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut store = open()?;
        match edit {
            LibraryEdit::Save { skill } => store.library_skill_save(&skill).map(drop),
            LibraryEdit::Delete { id } => store.library_skill_delete(id),
            LibraryEdit::RemovePack { id } => store.skill_pack_remove(&id),
            LibraryEdit::InstallPack { .. } | LibraryEdit::PreviewPack { .. } => Ok(()),
        }
        .map_err(error)?;
        // The folders a turn links to, rewritten from what the library now holds.
        live::mirror(store.library_skills().map_err(error)?);
        Ok(Library {
            preview: shown,
            ..library(&store).map_err(error)?
        })
    })
    .await
    .map_err(|_| "storage".to_owned())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_pack_skill_shadows_a_built_in_one() {
        let mut ids = std::collections::HashSet::new();
        for pack in packs::PACKS.iter() {
            for skill in &pack.skills {
                let id = pack.skill_id(&skill.name);
                assert!(vults_zeca::profiles::skill(&id).is_none(), "{id}");
                assert!(vults_store::skills::valid_name(&id), "{id}");
                assert!(vults_store::skills::of_pack(&pack.id, &id), "{id}");
                assert!(ids.insert(id.clone()), "one id across packs: {id}");
            }
        }
    }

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
                source: vults_store::skills::OWN.into(),
                files: Vec::new(),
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
