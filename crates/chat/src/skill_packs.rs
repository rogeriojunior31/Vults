//! Community skill packs (SPEC-7c): a fixed catalog, each pack pinned to one commit and each file
//! to its SHA-256, so what installs is exactly what was reviewed here. Only text comes in: a
//! skill's `SKILL.md` and the `.md` references beside it, never a pack's scripts, hooks or plugin
//! manifests. Each file is one GET the app's network gate admits first (`gate::SKILL_PACKS`).
//!
//! The catalog is data, `packs/catalog.json`, built into the binary. `scripts/pin-skill-pack.mjs`
//! moves a pack to a commit and writes every file's hash; the diff it prints is what gets reviewed.
//! Left out on purpose: skills that run scripts or ship hooks, ones that publish to an issue
//! tracker on their own, and ones that call skills the pack does not bring (each pack's `note`).
use std::collections::BTreeMap;
use std::sync::LazyLock;

use serde::Deserialize;
use sha2::{Digest, Sha256};

/// One file at the pack's commit, and the SHA-256 it must have.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PackFile {
    pub path: String,
    pub sha256: String,
}

/// One skill of a pack: its name, the folder its `SKILL.md` is in, and the references beside it as
/// `name it keeps -> path under the folder`.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PackSkill {
    pub name: String,
    pub dir: String,
    #[serde(default)]
    pub files: BTreeMap<String, String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pack {
    pub id: String,
    pub title: String,
    pub author: String,
    /// `owner/repo` on GitHub.
    pub repo: String,
    pub commit: String,
    /// The SPDX id of its license.
    pub license: String,
    pub license_file: String,
    /// Kept with the skills where the license asks (Apache-2.0).
    pub notice: Option<String>,
    /// What was left out of it, and why.
    #[serde(default)]
    pub note: String,
    pub skills: Vec<PackSkill>,
    /// Every file's SHA-256 at `commit`, by its path in the repo.
    pub sha256: BTreeMap<String, String>,
}

impl Pack {
    /// A skill's name in the library and in a specialist's folder: the pack's id first, so two
    /// packs can each have a `tdd`. A name that already starts with it stays as it is.
    pub fn skill_id(&self, name: &str) -> String {
        if name == self.id
            || name
                .strip_prefix(self.id.as_str())
                .is_some_and(|rest| rest.starts_with('-'))
        {
            name.to_owned()
        } else {
            format!("{}-{name}", self.id)
        }
    }

    pub fn home(&self) -> String {
        format!("https://github.com/{}/tree/{}", self.repo, self.commit)
    }

    fn file(&self, path: String) -> PackFile {
        // A path with no hash gets an empty one, which no download matches.
        let sha256 = self.sha256.get(&path).cloned().unwrap_or_default();
        PackFile { path, sha256 }
    }

    pub fn license_file(&self) -> PackFile {
        self.file(self.license_file.clone())
    }

    pub fn notice(&self) -> Option<PackFile> {
        self.notice.clone().map(|path| self.file(path))
    }

    /// A skill's `SKILL.md`.
    pub fn text(&self, skill: &PackSkill) -> PackFile {
        self.file(format!("{}/SKILL.md", skill.dir))
    }

    /// A skill's references, each with the name it keeps beside `SKILL.md`.
    pub fn references(&self, skill: &PackSkill) -> Vec<(String, PackFile)> {
        skill
            .files
            .iter()
            .map(|(name, path)| (name.clone(), self.file(format!("{}/{path}", skill.dir))))
            .collect()
    }

    /// Every file it installs from: the license first, then each skill's.
    pub fn files(&self) -> Vec<PackFile> {
        let mut files = vec![self.license_file()];
        files.extend(self.notice());
        for skill in &self.skills {
            files.push(self.text(skill));
            files.extend(self.references(skill).into_iter().map(|(_, f)| f));
        }
        files
    }
}

/// The packs Vults offers, from `packs/catalog.json`. A catalog that does not parse offers none;
/// a test keeps it parsing.
pub static PACKS: LazyLock<Vec<Pack>> =
    LazyLock::new(|| serde_json::from_str(include_str!("../packs/catalog.json")).unwrap_or_default());

pub fn pack(id: &str) -> Option<&'static Pack> {
    PACKS.iter().find(|p| p.id == id)
}

/// The largest file a pack may bring; the catalog's are well under it.
const MAX_FILE: usize = 64 * 1024;

/// One file of `pack`, checked against its SHA-256 before anything uses it.
pub async fn fetch(pack: &Pack, file: &PackFile) -> Result<String, String> {
    let url = format!(
        "https://raw.githubusercontent.com/{}/{}/{}",
        pack.repo, pack.commit, file.path
    );
    let client = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|_| "unavailable")?;
    let mut response = client
        .get(url)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|_| "unavailable")?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "unavailable")? {
        if chunk.len() > MAX_FILE.saturating_sub(bytes.len()) {
            return Err("mismatch".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    verify(file, bytes)
}

/// The text of a file whose bytes have its SHA-256; anything else is refused.
pub fn verify(file: &PackFile, bytes: Vec<u8>) -> Result<String, String> {
    let digest = Sha256::digest(&bytes);
    let hex: String = digest.iter().map(|b| format!("{b:02x}")).collect();
    if hex != file.sha256 {
        return Err("mismatch".into());
    }
    String::from_utf8(bytes).map_err(|_| "mismatch".into())
}

/// A skill as its `SKILL.md` describes it: the description in its frontmatter, a title from its
/// first heading, and the text after the frontmatter. Other fields (`argument-hint`,
/// `disable-model-invocation`…) are left out: Vults writes its own frontmatter.
#[derive(Debug, PartialEq, Eq)]
pub struct Parsed {
    pub title: String,
    pub about: String,
    pub content: String,
}

pub fn parse(name: &str, text: &str) -> Parsed {
    let text = text.replace("\r\n", "\n");
    let (front, body) = match text
        .strip_prefix("---\n")
        .and_then(|rest| rest.split_once("\n---"))
    {
        Some((front, rest)) => (
            front.to_owned(),
            rest.split_once('\n').map_or("", |(_, b)| b).to_owned(),
        ),
        None => (String::new(), text.clone()),
    };
    let about = field(&front, "description");
    let content = body.trim().to_owned();
    let title = content
        .lines()
        .find_map(|l| l.strip_prefix("# "))
        .map(|t| capitalized(t.trim()))
        .filter(|t| !t.is_empty() && t.len() <= 120)
        .unwrap_or_else(|| capitalized(&name.replace('-', " ")));
    Parsed {
        title,
        about: clip(&about, 1024),
        content,
    }
}

/// A frontmatter field: plain, quoted, or folded (`>`, `|`) over the indented lines below it.
fn field(front: &str, key: &str) -> String {
    let mut lines = front.lines();
    let prefix = format!("{key}:");
    while let Some(line) = lines.next() {
        let Some(value) = line.strip_prefix(&prefix) else {
            continue;
        };
        let value = value.trim();
        if matches!(value, ">" | "|" | ">-" | "|-" | ">+" | "|+") {
            let folded: Vec<&str> = lines
                .take_while(|l| l.starts_with(' ') || l.starts_with('\t') || l.is_empty())
                .map(str::trim)
                .collect();
            return folded.join(" ").split_whitespace().collect::<Vec<_>>().join(" ");
        }
        let unquoted = value
            .strip_prefix('"')
            .and_then(|v| v.strip_suffix('"'))
            .or_else(|| value.strip_prefix('\'').and_then(|v| v.strip_suffix('\'')))
            .unwrap_or(value);
        return unquoted.replace("\\\"", "\"");
    }
    String::new()
}

/// A title starts with a capital: `caveman` reads `Caveman`.
fn capitalized(text: &str) -> String {
    let mut chars = text.chars();
    chars
        .next()
        .map(|c| c.to_uppercase().chain(chars).collect())
        .unwrap_or_default()
}

fn clip(text: &str, max: usize) -> String {
    if text.len() <= max {
        return text.to_owned();
    }
    let mut end = max - 3;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}...", &text[..end])
}

#[cfg(test)]
#[path = "skill_packs_tests.rs"]
mod tests;
