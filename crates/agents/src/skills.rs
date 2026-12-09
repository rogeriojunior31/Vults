//! Claude Code's skills, as the chat's `/` menu lists them: the user's own
//! (`~/.claude/skills/*/SKILL.md`), then the folder's (`.claude/skills`), and its custom commands
//! (`~/.claude/commands/*.md`, then the folder's). One implementation for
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

/// A skill the `/` menu offers: one type for this computer's read and a distro bridge's answer.
pub use vults_protocol::bridge::ops::Skill;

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

/// The skills in `dirs`, then the commands beside each (`../commands/*.md`): the first of a
/// name kept, sorted by name, at most [`MAX_SKILLS`]. A skill with no front matter, or a name the
/// CLI could not take, is left out; a command needs none (its description, when it has one).
pub fn read(dirs: &[PathBuf]) -> Vec<Skill> {
    let mut found: Vec<Skill> = Vec::new();
    for dir in dirs {
        let Ok(entries) = std::fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten().take(MAX_ENTRIES) {
            let Some(text) = bounded(&entry.path().join("SKILL.md")) else {
                continue;
            };
            let name =
                field(&text, "name").unwrap_or_else(|| entry.file_name().to_string_lossy().into_owned());
            if !text.starts_with("---") || !is_name(&name) || found.iter().any(|s| s.name == name) {
                continue;
            }
            let about = about(&text);
            found.push(Skill {
                name,
                about,
                command: false,
            });
        }
    }
    for dir in dirs.iter().filter_map(|d| d.parent()).map(|d| d.join("commands")) {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten().take(MAX_ENTRIES) {
            let path = entry.path();
            let name = path
                .file_stem()
                .map(|s| s.to_string_lossy().into_owned())
                .unwrap_or_default();
            if path.extension().is_none_or(|e| e != "md")
                || !is_name(&name)
                || found.iter().any(|s| s.name == name)
            {
                continue;
            }
            let Some(text) = bounded(&path) else { continue };
            let about = about(&text);
            found.push(Skill {
                name,
                about,
                command: true,
            });
        }
    }
    found.sort_by(|a, b| a.name.cmp(&b.name));
    found.truncate(MAX_SKILLS);
    found
}

/// The start of a file, never more than [`MAX_READ`]; none for anything but a regular file.
fn bounded(path: &Path) -> Option<String> {
    // A FIFO planted as `SKILL.md` must not hang the read: opening one waits for a writer.
    if !std::fs::metadata(path).is_ok_and(|m| m.is_file()) {
        return None;
    }
    let mut text = String::new();
    std::fs::File::open(path)
        .ok()?
        .take(MAX_READ)
        .read_to_string(&mut text)
        .ok()?;
    Some(text)
}

/// The description of the front matter, at most [`MAX_ABOUT`] characters.
fn about(text: &str) -> String {
    field(text, "description")
        .unwrap_or_default()
        .chars()
        .take(MAX_ABOUT)
        .collect()
}

/// One key of the front matter. A folded or literal block (`description: >`, `|-`…) reads as
/// its indented lines joined by spaces, as YAML folds them.
fn field(text: &str, key: &str) -> Option<String> {
    if !text.starts_with("---") {
        return None;
    }
    let mut lines = text.lines().skip(1).take_while(|l| l.trim() != "---");
    while let Some(line) = lines.next() {
        let Some(value) = line.strip_prefix(key).and_then(|v| v.strip_prefix(':')) else {
            continue;
        };
        let value = value.trim();
        if matches!(value, ">" | "|" | ">-" | "|-" | ">+" | "|+") {
            let block: Vec<&str> = lines
                .take_while(|l| l.starts_with(' ') || l.starts_with('\t') || l.trim().is_empty())
                .map(str::trim)
                .filter(|l| !l.is_empty())
                .collect();
            return Some(block.join(" "));
        }
        return Some(value.trim_matches('"').trim_matches('\'').to_string());
    }
    None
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
        write(
            &user,
            "lazy",
            "---\r\nname: lazy\r\ndescription: >\r\n  Lazy senior dev mode:\r\n  the smallest change.\r\nlicense: MIT\r\n---\r\n",
        );
        let commands = home.join(".claude").join("commands");
        std::fs::create_dir_all(&commands).unwrap();
        std::fs::write(
            commands.join("ship.md"),
            "---\ndescription: Commit and push\n---\nDo it",
        )
        .unwrap();
        std::fs::write(commands.join("review.md"), "a command named as a skill").unwrap();
        std::fs::write(commands.join("notes.txt"), "not a command").unwrap();
        let got = read(&dirs(&home, Some(&folder)));
        let names: Vec<_> = got.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, ["bare", "deploy", "lazy", "review", "ship"]);
        assert_eq!(
            got[2].about, "Lazy senior dev mode: the smallest change.",
            "a folded description reads whole"
        );
        assert!(
            got[4].command && got[4].about == "Commit and push",
            "a custom command, with its description"
        );
        assert!(!got[3].command, "a skill wins over a command of its name");
        assert_eq!(got[3].about, "Reviews a change", "the user's own comes first");
        assert_eq!(got[1].about.chars().count(), MAX_ABOUT);
        assert!(read(&dirs(&root.join("nobody"), None)).is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }
}
