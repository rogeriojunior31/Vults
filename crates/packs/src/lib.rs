//! Vults packs: one manifest (`pack.json`) for everything the app can take in as data, a drawn
//! cast first, skills and declarative connectors next (docs/dev/architecture-audit.md, 3.1). This
//! crate only reads and checks: no IO, so the app decides where a pack comes from and the checks
//! run the same on install and on every load. A pack never carries code of any kind: a kind that
//! could run something is not a kind here, and each kind takes only its own file types.
//!
//! Left to the app, which knows them: refusing an id one of its built-in packs has, and serving
//! only the bytes `verify` returned (never a path the manifest does not list, never a file re-read
//! after the check). Skill packs bring more than these fields (each skill's folder, a license
//! file, a notice); their section lands with their move onto this manifest.
use std::collections::BTreeMap;

pub mod character;
pub mod connector;

use serde::{Deserialize, Deserializer};
use sha2::{Digest, Sha256};

/// The only manifest version this build reads; a newer pack is refused, never half-read.
pub const SCHEMA: u32 = 1;
/// A file in a pack, at most (the largest Warriors sheet is ~0.7 MiB).
pub const MAX_FILE: u64 = 4 << 20;
/// A whole pack, at most (the Warriors are ~14 MiB).
pub const MAX_PACK: u64 = 32 << 20;
/// Files in a pack, at most.
pub const MAX_FILES: usize = 256;
/// `pack.json` itself, at most: a manifest is a list of names and hashes.
pub const MAX_MANIFEST: usize = 64 << 10;
/// A title or author, at most, in characters.
const MAX_NAME: usize = 80;
/// Licenses a pack may carry: permissive ones only, so nothing it brings binds the app's.
pub const LICENSES: &[&str] = &[
    "MIT",
    "Apache-2.0",
    "BSD-2-Clause",
    "BSD-3-Clause",
    "ISC",
    "CC0-1.0",
    "CC-BY-4.0",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// A drawn cast: `cast.json` and one sheet per member.
    Character,
    /// Skills as text (`SKILL.md` and references), never their scripts.
    Skills,
    /// A declarative connector (`connector`): its lists, read from one HTTPS host.
    Connector,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Manifest {
    pub schema: u32,
    pub id: String,
    pub kind: Kind,
    pub version: String,
    pub title: String,
    pub author: String,
    pub license: String,
    /// Each file's path in the pack and its SHA-256 (lower-case hex). A path listed twice is an
    /// error, not the last one: a reviewer reading the first would approve other bytes.
    #[serde(deserialize_with = "unique_files")]
    pub files: BTreeMap<String, String>,
    /// What it may reach beyond its own files; data kinds ask for nothing, a connector for its
    /// one host (`net:<host>`) and, with a token, its keyring entry (`secret:<id>`).
    #[serde(default)]
    pub permissions: Vec<String>,
    /// A connector pack's spec, and only a connector pack's.
    #[serde(default)]
    pub connector: Option<connector::Spec>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Error {
    /// Not JSON, an unknown field, a field of the wrong type, a file listed twice.
    Parse(String),
    Manifest,
    Schema(u32),
    Id(String),
    Version(String),
    Empty(&'static str),
    Name(&'static str),
    License(String),
    Path(String),
    Hash(String),
    TooMany(usize),
    /// A file of a type its kind does not take (a script, a binary, another manifest).
    FileType(String),
    /// Two paths that are one file on a case-insensitive disk, or a file that is also a folder.
    Clash(String, String),
    Permission(String),
    /// A character pack whose manifest does not list `cast.json`.
    NoCast,
    /// A connector pack without a spec, a spec on another kind, or a spec that does not hold.
    Connector(String),
    /// A file the manifest names, missing from the folder.
    Missing(String),
    /// A file whose bytes are not the ones the manifest pinned.
    Changed(String),
    /// A file over `MAX_FILE`.
    TooBig(String),
    /// The files together over `MAX_PACK`, reached at this one.
    PackTooBig(String),
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Error::Parse(e) => write!(f, "pack.json: {e}"),
            Error::Manifest => write!(f, "pack.json is over {MAX_MANIFEST} bytes"),
            Error::Schema(n) => write!(f, "pack.json: schema {n}, this build reads {SCHEMA}"),
            Error::Id(id) => {
                write!(
                    f,
                    "pack id {id:?}: lower-case letters, digits and dashes, 2 to 40"
                )
            }
            Error::Version(v) => write!(f, "pack version {v:?}: three numbers, as 1.4.0"),
            Error::Empty(field) => write!(f, "pack.json: {field} is empty"),
            Error::Name(field) => write!(
                f,
                "pack {field}: at most {MAX_NAME} characters, no control or direction marks"
            ),
            Error::License(l) => write!(f, "pack license {l:?} is not one this app takes in"),
            Error::Path(p) => write!(f, "pack file {p:?}: a plain path inside the pack"),
            Error::Hash(p) => write!(
                f,
                "pack file {p:?}: its hash must be 64 lower-case hex digits (SHA-256)"
            ),
            Error::TooMany(n) => write!(f, "pack has {n} files, at most {MAX_FILES}"),
            Error::FileType(p) => write!(f, "pack file {p:?}: not a file type its kind takes"),
            Error::Clash(a, b) => {
                write!(
                    f,
                    "pack files {a:?} and {b:?} would be the same file on some disks"
                )
            }
            Error::Permission(p) => {
                write!(f, "pack permission {p:?} is not one its kind may ask for")
            }
            Error::NoCast => write!(f, "a character pack lists its cast.json"),
            Error::Connector(e) => write!(f, "pack connector: {e}"),
            Error::Missing(p) => write!(f, "pack file {p:?} is missing"),
            Error::Changed(p) => write!(f, "pack file {p:?} is not the one the manifest pinned"),
            Error::TooBig(p) => write!(f, "pack file {p:?} is over {MAX_FILE} bytes"),
            Error::PackTooBig(p) => write!(f, "pack is over {MAX_PACK} bytes at {p:?}"),
        }
    }
}

impl std::error::Error for Error {}

/// Reads a manifest and checks everything that needs no file: a manifest that passes says what
/// it brings, in a form the app can trust to look the files up by.
pub fn parse(text: &str) -> Result<Manifest, Error> {
    if text.len() > MAX_MANIFEST {
        return Err(Error::Manifest);
    }
    // Some editors save a byte-order mark; it carries nothing.
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let m: Manifest = serde_json::from_str(text).map_err(|e| Error::Parse(e.to_string()))?;
    if m.schema != SCHEMA {
        return Err(Error::Schema(m.schema));
    }
    if !is_id(&m.id) {
        return Err(Error::Id(m.id));
    }
    if !is_version(&m.version) {
        return Err(Error::Version(m.version));
    }
    for (field, value) in [("title", &m.title), ("author", &m.author)] {
        if value.trim().is_empty() {
            return Err(Error::Empty(field));
        }
        // Shown in the app: a direction mark could make it read as another pack's.
        if value.chars().count() > MAX_NAME || value.chars().any(is_hidden_mark) {
            return Err(Error::Name(field));
        }
    }
    if !LICENSES.contains(&m.license.as_str()) {
        return Err(Error::License(m.license));
    }
    // A connector's whole reach is in the manifest; it may bring no file at all.
    if m.files.is_empty() && m.kind != Kind::Connector {
        return Err(Error::Empty("files"));
    }
    if m.files.len() > MAX_FILES {
        return Err(Error::TooMany(m.files.len()));
    }
    for (path, hash) in &m.files {
        if !is_path(path) {
            return Err(Error::Path(path.clone()));
        }
        if hash.len() != 64 || !hash.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
            return Err(Error::Hash(path.clone()));
        }
        if !takes(m.kind, path) {
            return Err(Error::FileType(path.clone()));
        }
    }
    clashes(m.files.keys())?;
    match (&m.kind, &m.connector) {
        (Kind::Connector, Some(spec)) => {
            connector::check(spec, &m.id, &m.permissions).map_err(Error::Connector)?
        }
        (Kind::Connector, None) => {
            return Err(Error::Connector("a connector pack has a connector spec".into()));
        }
        (_, Some(_)) => {
            return Err(Error::Connector(
                "only a connector pack has a connector spec".into(),
            ));
        }
        // Data kinds reach nothing: a permission there could only be a mistake or a probe.
        (_, None) => {
            if let Some(p) = m.permissions.first() {
                return Err(Error::Permission(p.clone()));
            }
        }
    }
    if m.kind == Kind::Character && !m.files.contains_key("cast.json") {
        return Err(Error::NoCast);
    }
    Ok(m)
}

/// Checks the files against the manifest: each one present, under the caps, with the pinned
/// bytes, and returns them by path, so what the app serves is what was checked. `read(path, max)`
/// gives a file's bytes by its path in the pack (`None`: not there) and reads at most `max + 1`
/// of them, so a huge file is refused without being held. The app opens the files; this crate
/// never touches a disk.
pub fn verify(
    m: &Manifest,
    mut read: impl FnMut(&str, u64) -> Option<Vec<u8>>,
) -> Result<BTreeMap<String, Vec<u8>>, Error> {
    let mut total = 0u64;
    let mut out = BTreeMap::new();
    for (path, hash) in &m.files {
        let left = MAX_PACK - total;
        let bytes = read(path, MAX_FILE.min(left)).ok_or_else(|| Error::Missing(path.clone()))?;
        let len = bytes.len() as u64;
        if len > MAX_FILE {
            return Err(Error::TooBig(path.clone()));
        }
        if len > left {
            return Err(Error::PackTooBig(path.clone()));
        }
        total += len;
        if sha256(&bytes) != *hash {
            return Err(Error::Changed(path.clone()));
        }
        out.insert(path.clone(), bytes);
    }
    Ok(out)
}

/// A file's SHA-256 as the manifest writes it.
pub fn sha256(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

/// A pack id: lower-case letters, digits and dashes, 2 to 40, no dash at either end.
pub fn is_id(id: &str) -> bool {
    (2..=40).contains(&id.len())
        && id.bytes().all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-'))
        && !id.starts_with('-')
        && !id.ends_with('-')
}

fn is_version(v: &str) -> bool {
    let parts: Vec<_> = v.split('.').collect();
    parts.len() == 3
        && parts.iter().all(|p| {
            !p.is_empty()
                && p.len() <= 9
                && p.bytes().all(|b| b.is_ascii_digit())
                && (p.len() == 1 || !p.starts_with('0'))
        })
}

/// A character that hides or reorders text on screen: a control, a direction mark, a zero-width one.
pub fn is_hidden_mark(c: char) -> bool {
    c.is_control()
        || matches!(c, '\u{200b}'..='\u{200d}' | '\u{2060}' | '\u{feff}')
        || matches!(c, '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
}

/// A path the app can join to the pack's folder and stay inside it, the same on every system:
/// relative, `/`-separated, no `.` or `..`, no hidden or empty part, plain characters only, and no
/// part Windows would trim (a trailing dot) or open as a device (`nul.json` is the null device).
fn is_path(p: &str) -> bool {
    p.len() <= 200
        && p.split('/').all(|part| {
            !part.is_empty()
                && part.len() <= 100
                && !part.starts_with('.')
                && !part.ends_with('.')
                && part
                    .bytes()
                    .all(|b| matches!(b, b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'_' | b'.'))
                && !is_device(&part.split('.').next().unwrap_or(part).to_ascii_lowercase())
        })
}

fn is_device(stem: &str) -> bool {
    matches!(stem, "con" | "prn" | "aux" | "nul")
        || ((stem.starts_with("com") || stem.starts_with("lpt"))
            && stem.len() == 4
            && stem.as_bytes()[3].is_ascii_digit())
}

/// The file types a kind takes, by extension; a license or notice may also come bare.
fn takes(kind: Kind, path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    if name.eq_ignore_ascii_case("pack.json") {
        return false;
    }
    let upper = name.to_ascii_uppercase();
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase());
    matches!(upper.as_str(), "LICENSE" | "NOTICE" | "COPYING")
        || matches!(
            (kind, ext.as_deref()),
            (Kind::Character, Some("json" | "png")) | (Kind::Skills | Kind::Connector, Some("md" | "txt"))
        )
}

/// Paths that would be one file on a case-insensitive disk, or a file that is also a folder.
fn clashes<'a>(paths: impl Iterator<Item = &'a String>) -> Result<(), Error> {
    let mut seen: BTreeMap<String, &String> = BTreeMap::new();
    for p in paths {
        if let Some(other) = seen.insert(p.to_ascii_lowercase(), p) {
            return Err(Error::Clash(other.clone(), p.clone()));
        }
    }
    for (low, p) in &seen {
        let mut at = 0;
        while let Some(i) = low[at..].find('/') {
            at += i;
            if let Some(file) = seen.get(&low[..at]) {
                return Err(Error::Clash((*file).clone(), (*p).clone()));
            }
            at += 1;
        }
    }
    Ok(())
}

fn unique_files<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, String>, D::Error> {
    struct Files;
    impl<'de> serde::de::Visitor<'de> for Files {
        type Value = BTreeMap<String, String>;
        fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("an object of paths to hashes")
        }
        fn visit_map<A: serde::de::MapAccess<'de>>(self, mut map: A) -> Result<Self::Value, A::Error> {
            let mut out = BTreeMap::new();
            while let Some((k, v)) = map.next_entry::<String, String>()? {
                if out.insert(k.clone(), v).is_some() {
                    return Err(serde::de::Error::custom(format!("file {k:?} listed twice")));
                }
            }
            Ok(out)
        }
    }
    d.deserialize_map(Files)
}

#[cfg(test)]
mod tests;
