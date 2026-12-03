//! Dropped files, pasted attachments, inbox copies, and file-picker commands.

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use tauri::AppHandle;
use tauri::Emitter;

use crate::{ISLAND, paths};

/// Dropped files bigger than this are refused: the model would not read them whole anyway.
pub(crate) const MAX_FILE: u64 = 20 * 1024 * 1024;
pub(crate) const MAX_ATTACHMENTS: usize = 16;
/// Inbox copies older than this are deleted at start-up.
const INBOX_KEEP: Duration = Duration::from_secs(7 * 24 * 3600);

/// What became of the files dropped on the island: the inbox copies, and the ones refused with why.
#[derive(serde::Serialize)]
pub(crate) struct Dropped {
    pub(crate) copied: Vec<String>,
    pub(crate) refused: Vec<Refused>,
    /// Folders dropped: never copied, only named, for the agent to look in where it runs.
    pub(crate) folders: Vec<String>,
    /// The page whose chat takes them: the island's drop and paperclip, or the Nest's paperclip.
    /// Every page hears the event; only that one attaches them, so nothing waits twice.
    pub(crate) to: &'static str,
    /// The specialist whose chat the island showed when they were dropped; none for Zeca's. The
    /// island attaches them only while it still shows that one: a switch never hands them on.
    pub(crate) recipient: Option<String>,
}

/// The specialist Quick's chat shows, as the island last said (`specialist_shown`); none: Zeca.
static ISLAND_RECIPIENT: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);

pub(crate) fn set_island_recipient(profile: Option<String>) {
    if let Ok(mut r) = ISLAND_RECIPIENT.lock() {
        *r = profile;
    }
}

/// Who takes a drop on the island now: a specialist shown there (its files are its own explicit
/// attachments, as its paperclip's), Zeca on or off; or Zeca's chat, with him on.
pub(crate) fn island_takes_drops(zeca: bool) -> Option<Option<String>> {
    match ISLAND_RECIPIENT.lock().ok().and_then(|r| r.clone()) {
        Some(profile) => Some(Some(profile)),
        None => zeca.then_some(None),
    }
}

#[derive(serde::Serialize)]
pub(crate) struct Refused {
    pub(crate) name: String,
    /// "folder", "too-big" or "unreadable".
    pub(crate) reason: &'static str,
}

/// Copies dropped or picked files into the inbox and tells the page `to` (every page hears it)
/// about the copies and the refusals.
pub fn on_drop(app: &AppHandle, dropped: &[PathBuf], to: &'static str) {
    // Files go to Zeca's chat: with him off, nothing is copied.
    if !crate::settings::zeca(app) {
        return;
    }
    send_files(app, dropped, to, None);
}

/// Files dropped on the island go to the chat it shows, Zeca's or a specialist's; with neither
/// (Zeca off, no specialist shown) nothing is copied.
pub fn on_island_drop(app: &AppHandle, dropped: &[PathBuf]) {
    if let Some(recipient) = island_takes_drops(crate::settings::zeca(app)) {
        send_files(app, dropped, ISLAND, recipient);
    }
}

fn send_files(app: &AppHandle, dropped: &[PathBuf], to: &'static str, recipient: Option<String>) {
    // Up to MAX_FILE each, maybe from a slow disk: never on the main thread, where the island
    // would freeze until the last copy.
    let app = app.clone();
    let dropped = dropped.to_vec();
    tauri::async_runtime::spawn_blocking(move || {
        let out = for_recipient(copy_dropped(&dropped, to), recipient);
        let _ = app.emit("files", &out);
    });
}

/// A specialist takes files, never folders: its project is the one its folder control chose, so a
/// dropped folder is refused, named, rather than given to it by its path.
pub(crate) fn for_recipient(mut out: Dropped, recipient: Option<String>) -> Dropped {
    if recipient.is_some() {
        for folder in std::mem::take(&mut out.folders) {
            let name = Path::new(&folder)
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or(folder);
            out.refused.push(Refused {
                name,
                reason: "folder",
            });
        }
    }
    out.recipient = recipient;
    out
}

/// A file chooser is open (the paperclip's).
pub(crate) static PICKING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// The chat's paperclip: the system's file chooser, and what it picks goes the way of a drop (the
/// inbox copy, then Zeca swallows it). Only files the user picked; nothing is read before that.
#[tauri::command]
pub fn chat_pick_files(app: AppHandle, window: tauri::Webview, title: String) {
    use std::sync::atomic::Ordering;
    use tauri_plugin_dialog::DialogExt;
    if !crate::settings::zeca(&app) {
        return;
    }
    // The island's chat or the Nest's: the files go back to the one that asked.
    let to = match window.label() {
        l if l == ISLAND => ISLAND,
        l if l == crate::NEST => crate::NEST,
        _ => return,
    };
    // One chooser at a time: a double click would open two, both able to hand files in.
    if PICKING.swap(true, Ordering::SeqCst) {
        return;
    }
    // Its title is the page's own words, in the user's language; kept short.
    let title: String = title.chars().filter(|c| !c.is_control()).take(80).collect();
    // The chooser blocks until the user picks or cancels: off the main thread.
    tauri::async_runtime::spawn_blocking(move || {
        let picked = app
            .dialog()
            .file()
            .set_title(title)
            .blocking_pick_files()
            .unwrap_or_default();
        PICKING.store(false, Ordering::SeqCst);
        let paths: Vec<PathBuf> = picked.into_iter().filter_map(|p| p.into_path().ok()).collect();
        if !paths.is_empty() {
            on_drop(&app, &paths, to);
        }
    });
}

pub(crate) fn inbox_files(inbox: &Path, files: &[String]) -> Result<Vec<PathBuf>, String> {
    if files.len() > MAX_ATTACHMENTS {
        return Err("Attach at most 16 files and 20 MB in total.".into());
    }
    if files.is_empty() {
        return Ok(Vec::new());
    }
    let root = std::fs::canonicalize(inbox)
        .map_err(|_| "An attachment is unavailable. Remove it and choose the file again.")?;
    let mut total = 0u64;
    let mut selected = Vec::with_capacity(files.len());
    for file in files {
        let path = Path::new(file);
        let valid = path.is_absolute()
            && path.parent() == Some(inbox)
            && !path
                .components()
                .any(|part| matches!(part, std::path::Component::ParentDir));
        if !valid {
            return Err("Only files selected through Vults can be attached. Choose the file again.".into());
        }
        let meta = std::fs::symlink_metadata(path)
            .map_err(|_| "An attachment is unavailable. Remove it and choose the file again.")?;
        let canonical = std::fs::canonicalize(path)
            .map_err(|_| "An attachment is unavailable. Remove it and choose the file again.")?;
        if !meta.file_type().is_file() || canonical.parent() != Some(root.as_path()) {
            return Err("Only files selected through Vults can be attached. Choose the file again.".into());
        }
        total = total.saturating_add(meta.len());
        if total > MAX_FILE {
            return Err("Attach at most 16 files and 20 MB in total.".into());
        }
        // Checked canonical above; handed on as the CLI and the prompt read it.
        let canonical = paths::simplified(canonical);
        if selected.contains(&canonical) {
            return Err("Choose each attachment only once.".into());
        }
        selected.push(canonical);
    }
    Ok(selected)
}

pub(crate) fn copy_dropped(paths: &[PathBuf], to: &'static str) -> Dropped {
    let mut out = Dropped {
        copied: Vec::new(),
        refused: Vec::new(),
        folders: Vec::new(),
        to,
        recipient: None,
    };
    for path in paths {
        // A folder goes in by its path: the agent reads what it needs there, nothing is copied.
        if path.is_absolute() && std::fs::symlink_metadata(path).is_ok_and(|m| m.is_dir()) {
            out.folders.push(path.to_string_lossy().into_owned());
            continue;
        }
        match copy_to_inbox(path) {
            Ok(copy) => out.copied.push(copy),
            Err(reason) => out.refused.push(Refused {
                name: path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default(),
                reason,
            }),
        }
    }
    out
}

/// Something is being dragged over the island (true) or left it (false).
pub fn on_drag(app: &AppHandle, over: bool) {
    if island_takes_drops(crate::settings::zeca(app)).is_none() {
        return;
    }
    let _ = app.emit_to(ISLAND, "drag", over);
}

fn copy_to_inbox(src: &Path) -> Result<String, &'static str> {
    let meta = std::fs::metadata(src).map_err(|_| "unreadable")?;
    if meta.is_dir() {
        return Err("folder");
    }
    if !meta.is_file() {
        return Err("unreadable");
    }
    if meta.len() > MAX_FILE {
        return Err("too-big");
    }
    copy_file(src).ok_or("unreadable")
}

/// A name for something pasted: its own name's letters, digits, `.`, `-` and `_` only (never a path),
/// with a plain name when nothing is left.
pub(crate) fn pasted_name(name: &str) -> String {
    let clean: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .take(80)
        .collect();
    let clean = clean.trim_start_matches('.').to_string();
    if clean.is_empty() { "pasted".into() } else { clean }
}

/// Something pasted into the chat's draft (an image, or text too long for it): written to the
/// inbox as a file of its own, under the same limit as a dropped file, and attached like one.
#[tauri::command]
pub async fn chat_paste(name: String, bytes: Vec<u8>) -> Result<String, String> {
    if bytes.is_empty() || bytes.len() as u64 > MAX_FILE {
        return Err("too-big".into());
    }
    tokio::task::spawn_blocking(move || {
        use std::io::Write;
        let dir = paths::inbox_dir();
        std::fs::create_dir_all(&dir).map_err(|_| "unreadable".to_string())?;
        let stamp = SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .map_err(|_| "unreadable".to_string())?
            .as_nanos();
        let dest = dir.join(format!("{stamp}-{}", pasted_name(&name)));
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&dest).map_err(|_| "unreadable".to_string())?;
        file.write_all(&bytes).map_err(|_| "unreadable".to_string())?;
        Ok(dest.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn copy_file(src: &Path) -> Option<String> {
    copy_file_into(src, &paths::inbox_dir())
}

pub(crate) fn copy_file_into(src: &Path, dir: &Path) -> Option<String> {
    use std::io::Read;
    std::fs::create_dir_all(dir).ok()?;
    let stamp = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .ok()?
        .as_nanos();
    let name = src.file_name()?.to_string_lossy();
    let dest = dir.join(format!("{stamp}-{name}"));
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut output = options.open(&dest).ok()?;
    let copied =
        std::fs::File::open(src).and_then(|file| std::io::copy(&mut file.take(MAX_FILE + 1), &mut output));
    if copied.is_err() || copied.is_ok_and(|len| len > MAX_FILE) {
        drop(output);
        let _ = std::fs::remove_file(dest);
        return None;
    }
    Some(dest.to_string_lossy().into_owned())
}

/// Deletes inbox copies older than a week.
pub fn clean_inbox() {
    let Ok(entries) = std::fs::read_dir(paths::inbox_dir()) else {
        return;
    };
    let now = SystemTime::now();
    for entry in entries.flatten() {
        let old = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|m| now.duration_since(m).ok())
            .is_some_and(|age| age > INBOX_KEEP);
        if old {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}
