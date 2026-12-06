//! A specialist's pinned skills (SPEC-7b): in full in its brief for any engine, or on demand where
//! Claude Code runs on this computer, as a plugin folder of the turn's own.
use std::path::{Path, PathBuf};

use serde_json::{Value, json};
use vults_agents::driver::{SkillDoc, Spec};

#[path = "skill_packs.rs"]
pub mod packs;

/// The plugin a specialist's skills load under: Claude Code calls them `vults-specialist:<name>`.
pub const SKILL_PLUGIN: &str = "vults-specialist";

/// A specialist's brief. `text` holds the instructions and every pinned skill in full: what any
/// engine reads and what the app compares a conversation against. `on_demand` is the same
/// instructions with an index of `skills` in place of their text, for an engine that loads a skill
/// only when it applies.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Brief {
    pub text: String,
    pub on_demand: Option<String>,
    pub skills: Vec<SkillDoc>,
}

impl Brief {
    pub fn as_str(&self) -> &str {
        &self.text
    }

    pub fn len(&self) -> usize {
        self.text.len()
    }

    pub fn is_empty(&self) -> bool {
        self.text.is_empty()
    }

    /// Both briefs within the specialist limits, and each skill's name one a folder can take.
    pub(crate) fn valid(&self, valid: impl Fn(&str) -> bool) -> bool {
        valid(&self.text) && self.on_demand.as_deref().is_none_or(&valid) && self.skills.iter().all(valid_doc)
    }

    /// Into the spec a specialist runs with.
    pub(crate) fn apply(self, spec: &mut Spec) {
        spec.system_append = Some(self.text);
        spec.skills_brief = self.on_demand.filter(|_| !self.skills.is_empty());
        spec.skills = self.skills;
    }
}

impl From<&str> for Brief {
    fn from(text: &str) -> Self {
        text.to_owned().into()
    }
}

impl From<String> for Brief {
    fn from(text: String) -> Self {
        Self {
            text,
            ..Self::default()
        }
    }
}

/// A reference file's name: a plain `.md` file beside `SKILL.md`, never a path or the skill itself.
fn valid_file_name(name: &str) -> bool {
    name.len() > 3
        && name.len() <= 64
        && name.ends_with(".md")
        && !name.starts_with('.')
        && !name.eq_ignore_ascii_case("SKILL.md")
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
}

fn valid_doc(skill: &SkillDoc) -> bool {
    valid_name(&skill.name) && skill.files.iter().all(|(name, _)| valid_file_name(name))
}

/// Nothing but lowercase letters, digits and dashes: the name becomes a folder.
fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// Where Claude Code runs on this computer and the specialist has skills: their folder for this
/// turn, and the spec with the index brief and that folder. A CLI in a WSL distro can't read this
/// computer's temporary folder, so it keeps them in full in its brief.
pub(crate) fn on_demand(local: bool, spec: &Spec) -> Result<Option<(SkillDir, Spec)>, String> {
    let (true, false, Some(index)) = (local, spec.skills.is_empty(), &spec.skills_brief) else {
        return Ok(None);
    };
    let dir = SkillDir::write(&spec.skills)?;
    let mut turn = spec.clone();
    turn.system_append = Some(index.clone());
    turn.plugin_dir = Some(dir.path().to_path_buf());
    Ok(Some((dir, turn)))
}

/// Claude Code's `--plugin-dir` for the turn's skill folder, if it has one.
pub(crate) fn plugin_args(spec: &Spec) -> Vec<&std::ffi::OsStr> {
    spec.plugin_dir
        .iter()
        .flat_map(|d| [std::ffi::OsStr::new("--plugin-dir"), d.as_os_str()])
        .collect()
}

/// A turn's own plugin folder of a specialist's pinned skills, removed when the turn ends. Only
/// text: a plugin manifest, one `SKILL.md` per skill and the `.md` references beside it; no hooks,
/// scripts or servers.
pub(crate) struct SkillDir(PathBuf);

impl SkillDir {
    pub(crate) fn path(&self) -> &Path {
        &self.0
    }

    pub(crate) fn write(skills: &[SkillDoc]) -> Result<Self, String> {
        use std::sync::atomic::{AtomicU64, Ordering};
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let fail = |e: std::io::Error| format!("Can't prepare the skills: {e}");
        if !skills.iter().all(valid_doc) {
            return Err("Can't prepare the skills: a skill has an invalid name.".into());
        }
        let n = NEXT.fetch_add(1, Ordering::Relaxed);
        let root = std::env::temp_dir().join(format!("vults-skills-{}-{n}", std::process::id()));
        std::fs::create_dir(&root).map_err(fail)?;
        // Owned before anything is written, so a failure removes the folder too.
        let dir = Self(root);
        std::fs::create_dir(dir.0.join(".claude-plugin")).map_err(fail)?;
        let manifest = json!({
            "name": SKILL_PLUGIN,
            "version": "1.0.0",
            "description": "A specialist's pinned skills",
        });
        std::fs::write(
            dir.0.join(".claude-plugin").join("plugin.json"),
            manifest.to_string(),
        )
        .map_err(fail)?;
        for skill in skills {
            let folder = dir.0.join("skills").join(&skill.name);
            std::fs::create_dir_all(&folder).map_err(fail)?;
            // A JSON string is a YAML double-quoted scalar: the description can't break out.
            let description = Value::from(skill.description.replace(['\n', '\r'], " ")).to_string();
            let text = format!(
                "---\nname: {}\ndescription: {description}\n---\n\n{}\n",
                skill.name,
                skill.content.trim_end()
            );
            std::fs::write(folder.join("SKILL.md"), text).map_err(fail)?;
            for (name, text) in &skill.files {
                std::fs::write(folder.join(name), text).map_err(fail)?;
            }
        }
        Ok(dir)
    }
}

impl Drop for SkillDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[cfg(test)]
#[path = "skill_dir_tests.rs"]
mod tests;
