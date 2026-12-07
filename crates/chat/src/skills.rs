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
        std::fs::create_dir(dir.0.join("skills")).map_err(fail)?;
        for skill in skills {
            let folder = dir.0.join("skills").join(&skill.name);
            // The library's folder when it has one; a copy when the link can't be made.
            if let Some(target) = &skill.linked
                && target.join("SKILL.md").is_file()
                && link(target, &folder).is_ok()
            {
                continue;
            }
            write_skill(&folder, skill).map_err(fail)?;
        }
        Ok(dir)
    }
}

/// One skill's folder: its `SKILL.md` under Vults' own frontmatter, and the references beside it.
fn write_skill(folder: &Path, skill: &SkillDoc) -> std::io::Result<()> {
    std::fs::create_dir_all(folder)?;
    // A JSON string is a YAML double-quoted scalar: the description can't break out.
    let description = Value::from(skill.description.replace(['\n', '\r'], " ")).to_string();
    let text = format!(
        "---\nname: {}\ndescription: {description}\n---\n\n{}\n",
        skill.name,
        skill.content.trim_end()
    );
    std::fs::write(folder.join("SKILL.md"), text)?;
    for (name, text) in &skill.files {
        std::fs::write(folder.join(name), text)?;
    }
    Ok(())
}

/// The skill library on disk: one folder per skill under `root`, each written whole beside the
/// old one and swapped in, and the folders of skills no longer in it removed.
pub fn write_library(root: &Path, skills: &[SkillDoc]) -> Result<(), String> {
    let fail = |e: std::io::Error| format!("Can't write the skill library: {e}");
    if !skills.iter().all(valid_doc) {
        return Err("Can't write the skill library: a skill has an invalid name.".into());
    }
    std::fs::create_dir_all(root).map_err(fail)?;
    for skill in skills {
        let fresh = root.join(format!(".{}.new", skill.name));
        let _ = std::fs::remove_dir_all(&fresh);
        write_skill(&fresh, skill).map_err(fail)?;
        let folder = root.join(&skill.name);
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::rename(&fresh, &folder).map_err(fail)?;
    }
    let keep: std::collections::HashSet<&str> = skills.iter().map(|s| s.name.as_str()).collect();
    for entry in std::fs::read_dir(root).map_err(fail)?.flatten() {
        let name = entry.file_name();
        if entry.path().is_dir() && !keep.contains(name.to_string_lossy().as_ref()) {
            let _ = std::fs::remove_dir_all(entry.path());
        }
    }
    Ok(())
}

/// A link at `at` to the folder `target`: a symlink, or on Windows without the right to make one
/// a junction, which needs none.
fn link(target: &Path, at: &Path) -> std::io::Result<()> {
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(target, at)
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        if std::os::windows::fs::symlink_dir(target, at).is_ok() {
            return Ok(());
        }
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let made = std::process::Command::new("cmd")
            .args(["/D", "/C", "mklink", "/J"])
            .arg(at)
            .arg(target)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .status()?;
        if made.success() && at.join("SKILL.md").is_file() {
            Ok(())
        } else {
            Err(std::io::Error::other("no junction"))
        }
    }
}

impl Drop for SkillDir {
    fn drop(&mut self) {
        // remove_dir_all removes a symlink or junction itself, never what it points to.
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[cfg(test)]
#[path = "skill_dir_tests.rs"]
mod tests;
