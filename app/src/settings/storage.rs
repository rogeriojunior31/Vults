//! Settings file persistence, atomic writes, and versioned migration.

use std::path::PathBuf;

use tauri::{AppHandle, Manager};

use super::{Settings, SettingsState, VERSION};

/// Changes the settings and saves them.
pub fn edit(app: &AppHandle, change: impl FnOnce(&mut Settings)) -> Result<(), String> {
    let state = app.state::<SettingsState>();
    let mut s = state.0.lock().map_err(|_| "settings are busy")?;
    let changed = apply_change(app, &mut s, change);
    let result = save(&s).map_err(|e| format!("can't save the settings: {e}"));
    drop(s);
    #[cfg(any(target_os = "linux", windows))]
    if changed {
        crate::questions::invalidate_capture(app);
    }
    #[cfg(not(any(target_os = "linux", windows)))]
    let _ = changed;
    result
}

/// Called under the Settings lock, before another writer can restore an earlier choice.
pub(crate) fn apply_change<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    s: &mut Settings,
    change: impl FnOnce(&mut Settings),
) -> bool {
    let before = (
        s.voice_model.clone(),
        s.voice_language.clone(),
        s.dictation_microphone.clone(),
        s.zeca,
    );
    change(s);
    let capture_changed =
        before.0 != s.voice_model || before.1 != s.voice_language || before.2 != s.dictation_microphone;
    if capture_changed || before.3 != s.zeca {
        crate::realtime::invalidate(app);
    }
    capture_changed
}

pub(crate) fn path() -> PathBuf {
    let base = if cfg!(windows) {
        std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(crate::paths::home)
    } else {
        std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| crate::paths::home().join(".config"))
    };
    base.join(if cfg!(windows) {
        vults_brand::NAME
    } else {
        vults_brand::SLUG
    })
    .join("settings.json")
}

/// The settings as saved, read only: for the MCP server, a second process that must never write
/// or copy the file aside.
pub fn peek() -> Settings {
    std::fs::read_to_string(path())
        .map(|t| read(&t).0)
        .unwrap_or_default()
}

/// A missing file means defaults. A file we can't fully read, or one a newer release wrote, is
/// copied aside first: the next save writes only what this version understood.
pub fn load() -> Settings {
    let path = path();
    let Ok(text) = std::fs::read_to_string(&path) else {
        // A new install: a request on the user's behalf waits for their switch (ADR 0004).
        return Settings {
            codex_usage: Some(false),
            antigravity_usage: Some(false),
            ..Settings::default()
        };
    };
    let (mut settings, aside) = read(&text);
    // Written at once only over a file read in full: any other is copied aside first, below.
    let clean = aside.is_none();
    let codex = upgrade_usage(
        &mut settings,
        clean && before_usage(&text),
        crate::usage::codex_installed,
    );
    let agy = upgrade_antigravity_usage(
        &mut settings,
        clean,
        crate::usage::antigravity_usage::agy_installed,
    );
    if (codex || agy) && clean {
        let _ = save(&settings);
    }
    if let Some(label) = aside {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or_default();
        let aside = path.with_extension(format!("json.{label}-{stamp}"));
        match std::fs::copy(&path, &aside) {
            Ok(_) => {
                tracing::warn!(
                    "the settings file ({label}) was not fully understood; it was kept as {}",
                    aside.display()
                );
                settings.version = VERSION;
            }
            // A newer file keeps its version, so `save` refuses to write over it.
            Err(e) => tracing::warn!(
                "the settings file ({label}) was not fully understood, and keeping a copy failed: {e}"
            ),
        }
    }
    settings
}

/// A file from before the usage read's switch (`older`, read in full) decides it once: on when a
/// `codex` is installed, so the island keeps the meters it showed. Any other file without it (a
/// newer one, one we could not read) gets it off: only the user turns a request on (ADR 0004).
/// True when it changed something to save.
pub(crate) fn upgrade_usage(
    settings: &mut Settings,
    older: bool,
    codex_installed: impl FnOnce() -> bool,
) -> bool {
    if settings.codex_usage.is_some() {
        return false;
    }
    settings.codex_usage = Some(older && codex_installed());
    true
}

/// A file from before Antigravity's usage switch, read in full, decides it once: on where `agy` is
/// installed, as every earlier version read it unasked, so the island keeps its meters. A file we
/// could not read gets it off. True when it changed something to save.
pub(crate) fn upgrade_antigravity_usage(
    settings: &mut Settings,
    clean: bool,
    installed: impl FnOnce() -> bool,
) -> bool {
    if settings.antigravity_usage.is_some() {
        return false;
    }
    settings.antigravity_usage = Some(clean && installed());
    true
}

/// Was `text` written before version 16, which brought the usage read's switch?
pub(crate) fn before_usage(text: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(text)
        .ok()
        .and_then(|v| v.get("version")?.as_u64())
        .is_some_and(|v| v < 16)
}

/// The settings in `text`, and the label of the copy to keep, if one is needed: `v<N>` for a
/// file from a newer version (a save would drop its new keys), `bad` for one we can't fully read.
/// An older file becomes ours, so the next save tells an older release it has keys to keep.
/// A newer one's version stays as read: only a kept copy lets it become ours.
pub(crate) fn read(text: &str) -> (Settings, Option<String>) {
    let (mut settings, clean) = parse(text);
    let aside = if settings.version > VERSION {
        Some(format!("v{}", settings.version))
    } else {
        settings.version = VERSION;
        (!clean).then(|| "bad".to_string())
    };
    (settings, aside)
}

/// The settings in `text`, and whether all of it was understood. A field that doesn't fit
/// (a wrong type, a value from another version) falls back to its default; the rest is kept.
pub(crate) fn parse(text: &str) -> (Settings, bool) {
    if let Ok(s) = serde_json::from_str(text) {
        return (s, true);
    }
    let Ok(serde_json::Value::Object(fields)) = serde_json::from_str(text) else {
        return (Settings::default(), false);
    };
    let mut kept = serde_json::to_value(Settings::default()).unwrap_or_default();
    for (key, value) in fields {
        let before = kept.get(&key).cloned();
        kept[&key] = value;
        if serde_json::from_value::<Settings>(kept.clone()).is_err() {
            match before {
                Some(v) => kept[&key] = v,
                None => {
                    kept.as_object_mut().map(|m| m.shift_remove(&key));
                }
            }
        }
    }
    (serde_json::from_value(kept).unwrap_or_default(), false)
}

/// Still a newer release's file: no copy of it could be kept, so writing would lose its keys.
pub(crate) fn too_new(settings: &Settings) -> bool {
    settings.version > VERSION
}

pub fn save(settings: &Settings) -> std::io::Result<()> {
    if too_new(settings) {
        return Err(std::io::Error::other(
            "a newer release wrote them and no copy could be kept",
        ));
    }
    let path = path();
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let text = serde_json::to_string_pretty(settings)?;
    let temp = path.with_extension("json.tmp");
    let mut file = std::fs::OpenOptions::new();
    file.write(true).create(true).truncate(true);
    // It names the user's projects and their Always rules: theirs alone.
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut file, 0o600);
    let mut file = file.open(&temp)?;
    std::io::Write::write_all(&mut file, text.as_bytes())?;
    // On disk before the rename, or a power cut can leave an empty file and lose every rule.
    file.sync_all()?;
    std::fs::rename(temp, path)
}
