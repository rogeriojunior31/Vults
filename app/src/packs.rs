//! The packs built into the app, served to the UI one file at a time: today the Vults Warriors'
//! sheets. Each manifest is read with `vults_packs::parse` and each file is checked against its
//! pinned SHA-256 and the size caps every time it is served, so a built-in pack goes through the
//! same checks a pack from outside will (docs/dev/architecture-audit.md, phase 4).
use std::io::Read;
use std::sync::LazyLock;

use vults_packs::{MAX_FILE, Manifest};

#[path = "user_packs.rs"]
pub(crate) mod user;

pub(crate) struct BuiltIn {
    manifest: &'static str,
    /// Each file's path in the pack and its brotli-compressed bytes.
    files: &'static [(&'static str, &'static [u8])],
}

include!(concat!(env!("OUT_DIR"), "/packs.rs"));

/// The built-in packs whose manifest reads; one that does not is left out, and said once in the log.
static PACKS: LazyLock<Vec<(&'static BuiltIn, Manifest)>> = LazyLock::new(|| {
    BUILT_IN
        .iter()
        .filter_map(|b| match vults_packs::parse(b.manifest) {
            Ok(m) => Some((b, m)),
            Err(e) => {
                tracing::warn!("built-in pack left out: {e}");
                None
            }
        })
        .collect()
});

/// Whether `id` is a pack built into the app: no pack from outside may take its id.
pub(crate) fn built_in(id: &str) -> bool {
    BUILT_IN
        .iter()
        .any(|b| vults_packs::parse(b.manifest).is_ok_and(|m| m.id == id))
}

/// One file of a pack, checked: listed in its manifest, under the cap, with the pinned bytes.
/// A pack the user installed is read from its folder and checked the same way.
pub(crate) fn file(pack: &str, path: &str) -> Result<Vec<u8>, String> {
    if let Some(found) = user::file(pack, path) {
        return found;
    }
    let (built, manifest) = PACKS
        .iter()
        .find(|(_, m)| m.id == pack)
        .ok_or_else(|| format!("no pack {pack:?}"))?;
    // Only a path the manifest lists, so no name from the UI ever reaches a lookup on its own.
    let pin = manifest
        .files
        .get(path)
        .ok_or_else(|| format!("pack {pack:?} has no {path:?}"))?;
    let packed = built
        .files
        .iter()
        .find(|(p, _)| *p == path)
        .map(|(_, b)| *b)
        .ok_or_else(|| format!("pack {pack:?}: {path:?} was not built in"))?;
    let mut bytes = Vec::new();
    brotli_decompressor::Decompressor::new(packed, 4096)
        .take(MAX_FILE + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("pack {pack:?}: {path:?}: {e}"))?;
    if bytes.len() as u64 > MAX_FILE {
        return Err(vults_packs::Error::TooBig(path.into()).to_string());
    }
    if vults_packs::sha256(&bytes) != *pin {
        return Err(vults_packs::Error::Changed(path.into()).to_string());
    }
    Ok(bytes)
}

/// A drawn member's sheet (`<member>.json` of the cast's pack), its bytes as checked: raw, not
/// re-encoded as a JSON string, and decompressed and hashed off the async workers.
#[tauri::command]
pub async fn cast_sheet(cast: String, member: String) -> Result<tauri::ipc::Response, String> {
    let bytes = tauri::async_runtime::spawn_blocking(move || file(&cast, &format!("{member}.json")))
        .await
        .map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_built_in_pack_reads_and_verifies_whole() {
        assert!(!BUILT_IN.is_empty(), "build.rs found no pack.json");
        assert_eq!(PACKS.len(), BUILT_IN.len(), "a built-in manifest does not read");
        for (_, m) in PACKS.iter() {
            let files = vults_packs::verify(m, |path, _| file(&m.id, path).ok()).expect("verifies");
            assert_eq!(files.len(), m.files.len());
        }
    }

    #[test]
    fn only_listed_files_are_served() {
        for bad in ["../cast.json", "pack.json", "nobody.json", "knight"] {
            assert!(file("warriors", bad).is_err(), "{bad}");
        }
        assert!(file("nobody", "cast.json").is_err());
        assert!(file("warriors", "knight.json").is_ok());
    }
}
