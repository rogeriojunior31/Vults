//! Packs the user installed from a folder (Lab: Packs from a folder): today a drawn cast. A pack
//! is read whole and checked before anything is shown (its manifest, every file against its pin
//! and the caps, its cast against the core's), shown to the user, and installed only on their
//! click, which is kept as a consent and in the audit log. Installed packs are read and checked
//! again at every start, before the settings, so a saved Type or look finds its cast; one that no
//! longer checks, or whose consent is gone, stays out. Each sheet is checked again when it is
//! served (`file`), as a built-in one is.
use std::collections::BTreeMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, RwLock};

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use vults_packs::{Kind, MAX_FILE, MAX_MANIFEST, Manifest};

/// The consent's kind in the store, and the words the user accepts with Install.
const KIND: &str = "pack";
const CONSENT: &str =
    "Install this pack: its pictures and names join Vults. It runs nothing and reaches nothing.";

/// A pack installed and checked this run: its manifest, its folder, its cast as the UI reads it.
struct Installed {
    manifest: Manifest,
    dir: PathBuf,
    cast: serde_json::Value,
}

static INSTALLED: RwLock<Vec<Installed>> = RwLock::new(Vec::new());
/// One install at a time, from its check of what is installed to its cast joining: two clicks (or
/// two windows) never write the same folder.
static INSTALLING: Mutex<()> = Mutex::new(());

/// Where installed packs live: `<data>/packs/<id>/<version>/`.
fn root() -> PathBuf {
    crate::paths::data_dir().join("packs")
}

/// A folder's pack, read and checked whole.
#[derive(Debug)]
struct Checked {
    manifest: Manifest,
    /// `pack.json` as read: what the consent is given to.
    text: String,
    files: BTreeMap<String, Vec<u8>>,
    cast: vults_packs::character::Cast,
}

/// At most `max + 1` bytes of the file `rel` in the pack's folder `dir`: a regular file reached
/// through real folders only, never a link or junction anywhere on the way (a pack's files are its own).
fn read_in(dir: &Path, rel: &str, max: u64) -> Option<Vec<u8>> {
    let mut at = dir.to_path_buf();
    let parts: Vec<&str> = rel.split('/').collect();
    for part in &parts[..parts.len() - 1] {
        at.push(part);
        if !std::fs::symlink_metadata(&at).ok()?.file_type().is_dir() {
            return None;
        }
    }
    read_capped(&dir.join(rel), max)
}

/// At most `max + 1` bytes of a regular file, itself never a link.
fn read_capped(path: &Path, max: u64) -> Option<Vec<u8>> {
    let meta = std::fs::symlink_metadata(path).ok()?;
    if !meta.file_type().is_file() {
        return None;
    }
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .ok()?
        .take(max + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    Some(bytes)
}

/// Reads `dir`'s pack and checks all of it: what a pack must be, what the core takes, and that it
/// is not a built-in pack. Nothing is kept but the bytes that were checked.
fn check(dir: &Path) -> Result<Checked, String> {
    let raw = read_in(dir, "pack.json", MAX_MANIFEST as u64).ok_or("This folder has no pack.json.")?;
    let text = String::from_utf8(raw).map_err(|_| "pack.json is not UTF-8".to_string())?;
    let manifest = vults_packs::parse(&text).map_err(|e| e.to_string())?;
    if manifest.kind != Kind::Character {
        return Err("Only a drawn cast can be installed from a folder for now.".into());
    }
    if crate::packs::built_in(&manifest.id) {
        return Err("This pack's id belongs to a pack built into Vults.".into());
    }
    // The manifest's paths never leave the pack (vults_packs::parse), so joining them stays inside.
    let files =
        vults_packs::verify(&manifest, |path, max| read_in(dir, path, max)).map_err(|e| e.to_string())?;
    let cast = vults_packs::character::cast(&manifest, &files["cast.json"])?;
    for m in &cast.members {
        let sheet = &files[&format!("{}.json", m.id)];
        if !serde_json::from_slice::<serde_json::Value>(sheet).is_ok_and(|v| v.is_object()) {
            return Err(format!("{}.json is not a drawn sheet", m.id));
        }
    }
    let looks = looks_of(&cast);
    vults_core::flock::check_cast(&vults_core::flock::UserCast {
        id: &cast.id,
        crowns: cast.crowns,
        looks: &looks,
    })?;
    Ok(Checked {
        manifest,
        text,
        files,
        cast,
    })
}

fn looks_of(cast: &vults_packs::character::Cast) -> Vec<(String, String)> {
    cast.members
        .iter()
        .map(|m| (m.look.clone(), m.species.clone()))
        .collect()
}

/// Makes a checked pack's cast one the app draws: the core's table, and this run's list.
fn take_in(c: Checked, dir: PathBuf) -> Result<(), String> {
    let looks = looks_of(&c.cast);
    vults_core::flock::register_cast(&vults_core::flock::UserCast {
        id: &c.cast.id,
        crowns: c.cast.crowns,
        looks: &looks,
    })?;
    let cast = serde_json::from_slice(&c.files["cast.json"]).map_err(|e| e.to_string())?;
    let mut list = INSTALLED
        .write()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    list.retain(|p| p.manifest.id != c.manifest.id);
    list.push(Installed {
        manifest: c.manifest,
        dir,
        cast,
    });
    Ok(())
}

/// The packs installed earlier, each checked again and taken in if the user's consent to it
/// stands; called before the settings are read. One that fails is left out and said in the log.
pub fn load() {
    let consents = vults_store::Store::open(&crate::history::dir())
        .and_then(|s| s.consents())
        .unwrap_or_default();
    for (dir, taken) in load_from(&root(), &consents) {
        if let Err(e) = taken {
            tracing::warn!(dir = %dir.display(), "installed pack left out: {e}");
        }
    }
}

/// `load` over `root` with the store's consents: each folder and what became of it. An install
/// cut short (`.installing-*`) is removed; a pack counts only in its own `<id>/<version>/` folder.
fn load_from(root: &Path, consents: &[vults_store::consents::Consent]) -> Vec<(PathBuf, Result<(), String>)> {
    let mut out = Vec::new();
    let Ok(ids) = std::fs::read_dir(root) else {
        return out;
    };
    for id in ids.flatten() {
        for v in std::fs::read_dir(id.path()).into_iter().flatten().flatten() {
            let dir = v.path();
            if v.file_name().to_string_lossy().starts_with(".installing-") {
                let _ = std::fs::remove_dir_all(&dir);
                continue;
            }
            let taken = check(&dir).and_then(|c| {
                if dir != root.join(&c.manifest.id).join(&c.manifest.version) {
                    return Err("not in its own <id>/<version> folder".into());
                }
                if !consented(consents, &c) {
                    return Err("no consent to it".into());
                }
                take_in(c, dir.clone())
            });
            out.push((dir, taken));
        }
    }
    out
}

/// The user's consent to these exact bytes of pack.json, never revoked.
fn consented(consents: &[vults_store::consents::Consent], c: &Checked) -> bool {
    let subject = format!("{}@{}", c.manifest.id, c.manifest.version);
    let digest = vults_packs::sha256(c.text.as_bytes());
    consents
        .iter()
        .any(|k| k.kind == KIND && k.subject == subject && k.diff_sha256 == digest && k.revoked_at.is_none())
}

/// One file of an installed pack, checked again: listed, under the cap, with its pinned bytes.
pub fn file(pack: &str, path: &str) -> Option<Result<Vec<u8>, String>> {
    let list = INSTALLED
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let p = list.iter().find(|p| p.manifest.id == pack)?;
    let Some(pin) = p.manifest.files.get(path) else {
        return Some(Err(format!("pack {pack:?} has no {path:?}")));
    };
    let Some(bytes) = read_in(&p.dir, path, MAX_FILE) else {
        return Some(Err(vults_packs::Error::Missing(path.into()).to_string()));
    };
    if bytes.len() as u64 > MAX_FILE {
        return Some(Err(vults_packs::Error::TooBig(path.into()).to_string()));
    }
    if vults_packs::sha256(&bytes) != *pin {
        return Some(Err(vults_packs::Error::Changed(path.into()).to_string()));
    }
    Some(Ok(bytes))
}

/// What Settings shows before Install: the pack as checked.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Inspect {
    id: String,
    version: String,
    title: String,
    author: String,
    license: String,
    /// The cast's name and each member's, with its species.
    label: String,
    members: Vec<(String, String)>,
    files: usize,
    bytes: u64,
    /// The SHA-256 of `pack.json` as read: Install must find the same.
    shown: String,
    /// Installed already (any version): Install is not offered.
    installed: bool,
}

fn allowed(app: &AppHandle, window: &tauri::Webview) -> Result<(), String> {
    crate::policies::from_settings(window)?;
    if !crate::settings::chat_web::lab(app, vults_core::labs::Lab::PackFolder) {
        return Err("Turn on Packs from a folder in Labs first.".into());
    }
    Ok(())
}

/// Taken in this run. A folder on disk that is not (a cut-short install, one with no consent, one that
/// no longer checks) is not installed: a new install replaces it.
fn installed(id: &str) -> bool {
    INSTALLED
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .iter()
        .any(|p| p.manifest.id == id)
}

/// Reads and checks the pack in `path`, for Settings to show; nothing is written.
#[tauri::command]
pub async fn pack_inspect(app: AppHandle, window: tauri::Webview, path: String) -> Result<Inspect, String> {
    allowed(&app, &window)?;
    let c = tauri::async_runtime::spawn_blocking(move || check(Path::new(&path)))
        .await
        .map_err(|e| e.to_string())??;
    Ok(Inspect {
        installed: installed(&c.manifest.id),
        shown: vults_packs::sha256(c.text.as_bytes()),
        files: c.files.len(),
        bytes: c.files.values().map(|b| b.len() as u64).sum(),
        label: c.cast.label.clone(),
        members: c
            .cast
            .members
            .iter()
            .map(|m| (m.label.clone(), m.species.clone()))
            .collect(),
        id: c.manifest.id,
        version: c.manifest.version,
        title: c.manifest.title,
        author: c.manifest.author,
        license: c.manifest.license,
    })
}

/// Installs the pack in `path`, on the user's click, if it is still the one they saw (`shown`):
/// its checked bytes are copied (never the folder itself), the consent and the audit line kept,
/// and its cast joins at once.
#[tauri::command]
pub async fn pack_install(
    app: AppHandle,
    window: tauri::Webview,
    path: String,
    shown: String,
) -> Result<(), String> {
    allowed(&app, &window)?;
    let subject = tauri::async_runtime::spawn_blocking(move || {
        install(&root(), Path::new(&path), &shown, |subject, text| {
            vults_store::Store::open(&crate::history::dir())
                .and_then(|mut s| s.consent(KIND, subject, text, CONSENT))
                .map(|_| ())
                .map_err(|e| e.to_string())
        })
    })
    .await
    .map_err(|e| e.to_string())??;
    crate::audit::keep(vults_core::audit::Audit::new(
        vults_core::audit::Actor::Human,
        vults_core::audit::Act::PackInstall,
        "you",
        "",
        "pack",
        &subject,
    ));
    tracing::info!(pack = %subject, "pack installed");
    let _ = app.emit("casts", ());
    Ok(())
}

/// The install itself, under `INSTALLING`: the folder checked again and found as shown, its checked
/// bytes written to `root/<id>/<version>/`, the consent kept by `consent(subject, pack.json)`, the
/// cast taken in. Anything left of the same id that is not installed is a leftover and goes first;
/// a step that fails takes the copy away again. Returns `<id>@<version> · <title>` for the audit.
fn install(
    root: &Path,
    from: &Path,
    shown: &str,
    consent: impl FnOnce(&str, &str) -> Result<(), String>,
) -> Result<String, String> {
    let _one = INSTALLING
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let c = check(from)?;
    if vults_packs::sha256(c.text.as_bytes()) != shown {
        return Err("The pack changed since you looked: review it again.".into());
    }
    if installed(&c.manifest.id) {
        return Err("A pack with this id is already installed.".into());
    }
    let (id, version) = (c.manifest.id.clone(), c.manifest.version.clone());
    let _ = std::fs::remove_dir_all(root.join(&id));
    let dest = root.join(&id).join(&version);
    write(&dest, &c.text, &c.files)?;
    let subject = format!("{id}@{version}");
    let line = format!("{subject} · {}", c.manifest.title);
    if let Err(e) = consent(&subject, &c.text).and_then(|()| take_in(c, dest.clone())) {
        let _ = std::fs::remove_dir_all(root.join(&id));
        return Err(e);
    }
    Ok(line)
}

/// Writes a pack's checked files under `dest`, whole or not at all: into a sibling first, then
/// renamed into place.
fn write(dest: &Path, manifest: &str, files: &BTreeMap<String, Vec<u8>>) -> Result<(), String> {
    let parent = dest.parent().ok_or("no folder")?;
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = N.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let tmp = parent.join(format!(".installing-{}-{n}", std::process::id()));
    let _ = std::fs::remove_dir_all(&tmp);
    let fill = || -> std::io::Result<()> {
        std::fs::create_dir_all(&tmp)?;
        std::fs::write(tmp.join("pack.json"), manifest)?;
        for (path, bytes) in files {
            let to = tmp.join(path);
            if let Some(p) = to.parent() {
                std::fs::create_dir_all(p)?;
            }
            std::fs::write(to, bytes)?;
        }
        std::fs::rename(&tmp, dest)
    };
    fill().map_err(|e| {
        let _ = std::fs::remove_dir_all(&tmp);
        e.to_string()
    })
}

/// The installed casts, each `cast.json` as checked: the UI adds them to the Type list.
#[tauri::command]
pub fn user_casts() -> Vec<serde_json::Value> {
    INSTALLED
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .iter()
        .map(|p| p.cast.clone())
        .collect()
}

#[cfg(test)]
#[path = "user_packs_tests.rs"]
mod tests;
