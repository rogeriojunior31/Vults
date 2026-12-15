//! The deep memory's raw index in the Nest's History search (docs/adr/0009-deep-memory.md,
//! MEM-14): messages of the agents' sessions that hold the search's words, and a hit opened on what
//! was said around it. Read only; nothing here asks a model.

use serde::Serialize;
use tauri::AppHandle;
use vults_store::transcripts::{Hit, Line, Role};

/// Most hits a search shows.
const FOUND: usize = 20;
/// Characters of a hit's message shown before it is opened.
const SNIPPET: usize = 280;
/// Messages shown before and after an opened hit.
const SPAN: i64 = 3;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionHit {
    message: i64,
    agent: String,
    /// The folder's name; empty when not known.
    project: String,
    root: String,
    /// The WSL distro it ran in; none on this computer.
    machine_name: Option<String>,
    ms: i64,
    user: bool,
    text: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionLine {
    message: i64,
    ms: i64,
    user: bool,
    text: String,
    /// An agent's words after its session read outside content: shown without them.
    outside: bool,
}

fn on(app: &AppHandle) -> bool {
    crate::settings::memory(app) && crate::settings::lab(app, vults_core::labs::Lab::DeepMemory)
}

fn nest(window: &tauri::Webview) -> Result<(), String> {
    if window.label() == crate::NEST {
        Ok(())
    } else {
        Err("only the Nest can do this".into())
    }
}

fn project(root: &str) -> String {
    root.trim_end_matches(['/', '\\'])
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or_default()
        .to_owned()
}

/// Cut to `max` characters at a character's edge, marked when cut.
fn cut(text: &str, max: usize) -> String {
    match text.char_indices().nth(max) {
        Some((end, _)) => format!("{}…", text[..end].trim_end()),
        None => text.to_owned(),
    }
}

fn hit(h: Hit) -> SessionHit {
    SessionHit {
        message: h.message,
        project: project(&h.root),
        machine_name: h.machine.distro().map(str::to_owned),
        agent: h.agent,
        root: h.root,
        ms: h.ms,
        user: h.role == Role::User,
        text: cut(&h.text, SNIPPET),
    }
}

/// Messages of the agents' sessions holding every one of `query`'s words, best first; none when the deep
/// memory is off.
#[tauri::command]
pub async fn memory_sessions_search(
    app: AppHandle,
    window: tauri::Webview,
    query: String,
) -> Result<Option<Vec<SessionHit>>, String> {
    nest(&window)?;
    if !on(&app) {
        return Ok(None);
    }
    tauri::async_runtime::spawn_blocking(move || {
        let store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
        let hits = store.transcript_find(&query, FOUND).map_err(|e| e.to_string())?;
        Ok(Some(hits.into_iter().map(hit).collect()))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// What was said around `message` in its session; none for one no longer kept.
#[tauri::command]
pub async fn memory_session_around(
    app: AppHandle,
    window: tauri::Webview,
    message: i64,
) -> Result<Option<Vec<SessionLine>>, String> {
    nest(&window)?;
    if !on(&app) {
        return Ok(None);
    }
    tauri::async_runtime::spawn_blocking(move || {
        let store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
        let around = store
            .transcript_around(message, SPAN)
            .map_err(|e| e.to_string())?;
        Ok(around.map(|a| a.lines.into_iter().map(line).collect()))
    })
    .await
    .map_err(|e| e.to_string())?
}

fn line(l: Line) -> SessionLine {
    SessionLine {
        message: l.message,
        ms: l.ms,
        user: l.role == Role::User,
        text: l.text,
        outside: l.outside,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_hit_is_named_by_its_folder_and_cut_at_a_character() {
        assert_eq!(project("C:\\Users\\r\\Projects\\Vults\\"), "Vults");
        assert_eq!(project("/home/r/site"), "site");
        assert_eq!(project(""), "");
        assert_eq!(cut("日本語", 2), "日本…");
        assert_eq!(cut("short", 10), "short");
    }
}
