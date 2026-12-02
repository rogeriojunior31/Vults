//! Claude Code's skills, as the chat's `/` menu lists them: the user's own
//! (`~/.claude/skills/*/SKILL.md`), then the folder's (`.claude/skills`). One implementation for
//! this computer and for a WSL distro's bridge (docs/dev/wsl.md, D14). Reads only, each file
//! bounded: names and descriptions, never a skill's body.

use std::io::Read;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// Most skills listed.
pub const MAX_SKILLS: usize = 200;
/// Most characters of a description kept.
pub const MAX_ABOUT: usize = 120;
/// Most bytes of a `SKILL.md` read: its front matter is at the top.
const MAX_READ: u64 = 16 * 1024;
/// Most entries of one skills folder looked at.
const MAX_ENTRIES: usize = 500;

/// A skill the `/` menu offers: its name, and what its own description says.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Skill {
    pub name: String,
    pub about: String,
}

/// The folders Claude Code reads skills from, for `home` and, when given, the conversation's
/// `folder`.
pub fn dirs(home: &Path, folder: Option<&Path>) -> Vec<PathBuf> {
    let mut dirs = vec![home.join(".claude").join("skills")];
    if let Some(folder) = folder {
        dirs.push(folder.join(".claude").join("skills"));
    }
    dirs
}

/// A name Claude Code takes for a skill.
pub fn is_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '-' | '_' | ':'))
}

/// The skills in `dirs`, the first of a name kept, sorted by name, at most [`MAX_SKILLS`]. A
/// file with no front matter, or a name the CLI could not take, is left out.
pub fn read(dirs: &[PathBuf]) -> Vec<Skill> {
    let mut found: Vec<Skill> = Vec::new();
    for dir in dirs {
        let Ok(entries) = std::fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten().take(MAX_ENTRIES) {
            let mut text = String::new();
            let path = entry.path().join("SKILL.md");
            // A FIFO planted as `SKILL.md` must not hang the read: opening one waits for a writer.
            if !std::fs::metadata(&path).is_ok_and(|m| m.is_file()) {
                continue;
            }
            let Ok(file) = std::fs::File::open(&path) else {
                continue;
            };
            if file.take(MAX_READ).read_to_string(&mut text).is_err() {
                continue;
            }
            let field = |key: &str| {
                text.lines()
                    .skip(1)
                    .take_while(|l| l.trim() != "---")
                    .find_map(|l| {
                        l.strip_prefix(key)?
                            .strip_prefix(':')
                            .map(|v| v.trim().trim_matches('"').to_string())
                    })
            };
            let name = field("name").unwrap_or_else(|| entry.file_name().to_string_lossy().into_owned());
            if !text.starts_with("---") || !is_name(&name) || found.iter().any(|s| s.name == name) {
                continue;
            }
            let about: String = field("description")
                .unwrap_or_default()
                .chars()
                .take(MAX_ABOUT)
                .collect();
            found.push(Skill { name, about });
        }
    }
    found.sort_by(|a, b| a.name.cmp(&b.name));
    found.truncate(MAX_SKILLS);
    found
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn skills_are_read_from_their_front_matter_and_the_first_of_a_name_wins() {
        let root = std::env::temp_dir().join(format!("vults-agent-skills-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let home = root.join("home");
        let folder = root.join("site");
        let write = |dir: &Path, name: &str, text: &str| {
            std::fs::create_dir_all(dir.join(name)).unwrap();
            std::fs::write(dir.join(name).join("SKILL.md"), text).unwrap();
        };
        let user = home.join(".claude").join("skills");
        let project = folder.join(".claude").join("skills");
        write(
            &user,
            "review",
            "---\nname: review\ndescription: \"Reviews a change\"\n---\nbody",
        );
        write(&user, "bare", "---\ndescription: named by its folder\n---\n");
        write(&user, "Bad Name", "---\n---\n");
        write(&user, "plain", "no front matter");
        write(
            &project,
            "review",
            "---\nname: review\ndescription: the project's\n---\n",
        );
        write(
            &project,
            "deploy",
            &format!("---\nname: deploy\ndescription: {}\n---\n", "d".repeat(300)),
        );
        let got = read(&dirs(&home, Some(&folder)));
        let names: Vec<_> = got.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, ["bare", "deploy", "review"]);
        assert_eq!(got[2].about, "Reviews a change", "the user's own comes first");
        assert_eq!(got[1].about.chars().count(), MAX_ABOUT);
        assert!(read(&dirs(&root.join("nobody"), None)).is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }
}
