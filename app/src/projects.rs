//! The project record (section 4) as the app reads and writes it: kept in the local database
//! (`vults_store::projects`), by the same keys the settings file used before: instructions and
//! actions under the project's key (its repository's main checkout), the model picks under the
//! folder itself (`""` for the chat's own). Older settings files are folded in once, at start.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use vults_store::Store;
use vults_store::projects::{Field, Record};

use crate::settings::{Pick, ProjectAction, Settings, SettingsState};

fn now_ms() -> i64 {
    crate::traces::now_ms()
}

/// The record kept under `root`, read now. Blocking (a database read): from async code, through
/// [`record_of`].
pub fn record(root: &str) -> Option<Record> {
    Store::open(&crate::history::dir())
        .and_then(|s| s.project(root))
        .ok()
        .flatten()
}

/// [`record`] off the async runtime.
pub async fn record_of(root: String) -> Option<Record> {
    crate::chat::store(move |s| s.project(&root)).await.ok().flatten()
}

/// Sets fields of the record under `root`; `None` forgets one.
pub async fn set(root: String, fields: Vec<(Field, Option<String>)>) -> Result<(), String> {
    crate::chat::store(move |s| {
        let borrowed: Vec<(Field, Option<&str>)> = fields.iter().map(|(f, v)| (*f, v.as_deref())).collect();
        s.project_set(&root, &borrowed, now_ms())
    })
    .await
}

/// The model picks of a record, by engine; a damaged value reads as none.
pub fn picks(record: Option<&Record>) -> BTreeMap<String, Pick> {
    record
        .and_then(|r| r.picks.as_deref())
        .and_then(|p| serde_json::from_str(p).ok())
        .unwrap_or_default()
}

/// The picks as kept: none when empty, so an emptied map forgets the field.
pub fn picks_json(picks: &BTreeMap<String, Pick>) -> Option<String> {
    (!picks.is_empty())
        .then(|| serde_json::to_string(picks).ok())
        .flatten()
}

/// The actions of a record; a damaged value reads as none.
pub fn actions(record: Option<&Record>) -> Vec<ProjectAction> {
    record
        .and_then(|r| r.actions.as_deref())
        .and_then(|a| serde_json::from_str(a).ok())
        .unwrap_or_default()
}

/// What an older settings file kept per folder, as the records' fields. The maps are taken out
/// of `s` only by [`fold_settings`], once the database holds them.
fn settings_values(s: &Settings) -> Vec<(String, Field, String)> {
    let mut values = Vec::new();
    for (folder, picks) in &s.chat_picks {
        if let Some(json) = picks_json(picks) {
            values.push((folder.clone(), Field::Picks, json));
        }
    }
    for (root, text) in &s.project_instructions {
        values.push((root.clone(), Field::Instructions, text.clone()));
    }
    for (root, list) in &s.project_actions {
        if let Ok(json) = serde_json::to_string(list)
            && !list.is_empty()
        {
            values.push((root.clone(), Field::Actions, json));
        }
    }
    values
}

/// Moves the per-folder picks, instructions and actions of an older settings file into the
/// database. The database is written first; only then are they taken out of `s`, so a failure
/// (or a crash before the file is saved) leaves them where they were, and folding again fills
/// nothing twice. Whether `s` changed and must be saved.
pub fn fold_settings(store: &mut Store, s: &mut Settings) -> Result<bool, vults_store::Error> {
    let values = settings_values(s);
    if values.is_empty() && s.chat_picks.is_empty() {
        return Ok(false);
    }
    store.project_fold(&values, now_ms())?;
    s.chat_picks.clear();
    s.project_instructions.clear();
    s.project_actions.clear();
    Ok(true)
}

/// At start: folds what the settings file still keeps per folder, and saves the file without
/// it. Nothing to fold (every start after the first) opens nothing.
pub fn fold_on_start(app: &AppHandle) {
    let state = app.state::<SettingsState>();
    let Ok(mut s) = state.0.lock() else { return };
    if s.chat_picks.is_empty() && s.project_instructions.is_empty() && s.project_actions.is_empty() {
        return;
    }
    let folded = Store::open(&crate::history::dir()).and_then(|mut store| fold_settings(&mut store, &mut s));
    match folded {
        Ok(true) => {
            if let Err(e) = crate::settings::save(&s) {
                // Kept in both: the next start folds nothing twice and tries the save again.
                tracing::warn!("project settings folded, file not saved: {e}");
            } else {
                tracing::info!("project settings moved into the database");
            }
        }
        Ok(false) => {}
        Err(e) => tracing::warn!("project settings not folded: {e}"),
    }
}

/// A project's defaults as the Project tab and the chat read them.
#[derive(Serialize, Deserialize, Debug, Clone, Default, PartialEq)]
pub struct Defaults {
    #[serde(default)]
    pub title: Option<String>,
    /// `claude` or `codex`: the engine a new conversation there starts with.
    #[serde(default)]
    pub engine: Option<String>,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub effort: Option<String>,
}

impl Defaults {
    pub fn of(record: Option<&Record>) -> Self {
        Self {
            title: record.and_then(|r| r.title.clone()),
            engine: record.and_then(|r| r.engine.clone()),
            model: record.and_then(|r| r.model.clone()),
            effort: record.and_then(|r| r.effort.clone()),
        }
    }

    /// Trimmed, bounded, each a value the chat can run: a title of one line, a CLI engine, a model
    /// name a CLI only reads as one, a known effort.
    pub fn checked(self) -> Result<Self, String> {
        let some = |v: Option<String>| v.map(|v| v.trim().to_string()).filter(|v| !v.is_empty());
        let title = some(self.title);
        if title
            .as_deref()
            .is_some_and(|t| t.chars().count() > TITLE_MAX || t.chars().any(char::is_control))
        {
            return Err("Keep the title to one line under 80 characters.".into());
        }
        let engine = some(self.engine);
        if engine.as_deref().is_some_and(|e| e != "claude" && e != "codex") {
            return Err("Unknown engine.".into());
        }
        let model = some(self.model);
        if model.as_deref().is_some_and(|m| !vults_chat::valid_model(m)) {
            return Err("Unknown model.".into());
        }
        let effort = some(self.effort);
        if effort
            .as_deref()
            .is_some_and(|e| vults_chat::Effort::parse(e).is_none())
        {
            return Err("Unknown effort.".into());
        }
        if engine.is_none() && (model.is_some() || effort.is_some()) {
            return Err("Choose the engine the model is for.".into());
        }
        Ok(Self {
            title,
            engine,
            model,
            effort,
        })
    }

    /// The model and effort a new conversation with `engine` takes from these defaults.
    pub fn pick_for(&self, engine: &str) -> Option<Pick> {
        (self.engine.as_deref() == Some(engine) && (self.model.is_some() || self.effort.is_some())).then(
            || Pick {
                model: self.model.clone(),
                effort: self.effort.clone(),
            },
        )
    }
}

pub const TITLE_MAX: usize = 80;

/// A folder's project defaults, with the folder they are kept under (a worktree's are its
/// repository's). Read by the chat (a new conversation's engine) and the Nest's Project tab.
#[derive(Serialize)]
pub struct DefaultsView {
    #[serde(flatten)]
    defaults: Defaults,
    root: String,
}

#[tauri::command]
pub async fn chat_project_defaults(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
) -> Result<DefaultsView, String> {
    if !crate::runtime::card_host(&window) && window.label() != crate::SETTINGS {
        return Err("Project defaults are read from the island, the Nest or Settings.".into());
    }
    let root = crate::settings::project_key_of(&app, folder).await;
    let defaults = if root.is_empty() {
        Defaults::default()
    } else {
        Defaults::of(record_of(root.clone()).await.as_ref())
    };
    Ok(DefaultsView { defaults, root })
}

/// Saves a folder's project defaults; an empty field forgets it. They apply to the next new
/// conversation there; one already started keeps what it began with.
#[tauri::command]
pub async fn set_chat_project_defaults(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    defaults: Defaults,
) -> Result<(), String> {
    // The Nest's Project tab and Settings → Projects edit the same record.
    if !matches!(window.label(), crate::NEST | crate::SETTINGS) {
        return Err("Project defaults are written from the Nest or Settings.".into());
    }
    let root = crate::settings::project_key_of(&app, folder).await;
    if root.is_empty() || !std::path::Path::new(&root).is_absolute() {
        return Err("Choose the conversation's folder first.".into());
    }
    let d = defaults.checked()?;
    set(
        root,
        vec![
            (Field::Title, d.title),
            (Field::Engine, d.engine),
            (Field::Model, d.model),
            (Field::Effort, d.effort),
        ],
    )
    .await
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    /// A settings file as an older Vults wrote it, with picks, instructions and actions per folder.
    const FIXTURE: &str = r#"{
        "version": 54,
        "chat_picks": {
            "": { "claude": { "model": "sonnet" } },
            "/home/me/site": { "claude": { "model": "opus", "effort": "high" }, "codex": { "effort": "low" } }
        },
        "project_instructions": { "/home/me/site": "Use pnpm.", "/home/me/api": "Answer in Portuguese." },
        "project_actions": { "/home/me/site": [ { "name": "Test", "command": "pnpm test", "icon": "flask" } ] }
    }"#;

    #[test]
    fn an_older_settings_file_moves_into_the_database_whole_and_once() {
        let dir = std::env::temp_dir().join(format!("vults-fold-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mut store = Store::open(&dir).unwrap();
        let (mut s, aside) = crate::settings::read(FIXTURE);
        assert!(aside.is_none());
        let before = (
            s.chat_picks.clone(),
            s.project_instructions.clone(),
            s.project_actions.clone(),
        );
        assert!(fold_settings(&mut store, &mut s).unwrap());
        // Out of the file: the next save no longer writes them.
        assert!(s.chat_picks.is_empty() && s.project_instructions.is_empty() && s.project_actions.is_empty());
        let saved = serde_json::to_value(&s).unwrap();
        assert!(saved.get("chat_picks").is_none() && saved.get("project_instructions").is_none());
        // Every value is in the database, under the key it had.
        for (folder, kept) in &before.0 {
            assert_eq!(
                &picks(store.project(folder).unwrap().as_ref()),
                kept,
                "picks of {folder:?}"
            );
        }
        for (root, text) in &before.1 {
            assert_eq!(
                store.project(root).unwrap().unwrap().instructions.as_ref(),
                Some(text)
            );
        }
        for (root, list) in &before.2 {
            assert_eq!(&actions(store.project(root).unwrap().as_ref()), list);
        }
        // Folding the same file again (a crash before it was saved) changes nothing.
        let (mut again, _) = crate::settings::read(FIXTURE);
        store
            .project_set(
                "/home/me/site",
                &[(Field::Instructions, Some("Changed since."))],
                9,
            )
            .unwrap();
        fold_settings(&mut store, &mut again).unwrap();
        assert_eq!(
            store
                .project("/home/me/site")
                .unwrap()
                .unwrap()
                .instructions
                .as_deref(),
            Some("Changed since."),
            "a value set in the database is never overwritten by the old file"
        );
        // Nothing to fold: nothing changes, nothing to save.
        assert!(!fold_settings(&mut store, &mut again).unwrap());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn defaults_are_checked_and_give_a_pick_only_for_their_engine() {
        let d = Defaults {
            title: Some("  Site ".into()),
            engine: Some("codex".into()),
            model: Some("gpt-5".into()),
            effort: Some("high".into()),
        }
        .checked()
        .unwrap();
        assert_eq!(d.title.as_deref(), Some("Site"));
        assert_eq!(d.pick_for("codex").unwrap().model.as_deref(), Some("gpt-5"));
        assert!(d.pick_for("claude").is_none());
        for bad in [
            Defaults {
                engine: Some("api".into()),
                ..Defaults::default()
            },
            Defaults {
                model: Some("--flag".into()),
                engine: Some("claude".into()),
                ..Defaults::default()
            },
            Defaults {
                effort: Some("huge".into()),
                engine: Some("claude".into()),
                ..Defaults::default()
            },
            Defaults {
                model: Some("opus".into()),
                ..Defaults::default()
            },
            Defaults {
                title: Some("a\nb".into()),
                ..Defaults::default()
            },
        ] {
            assert!(bad.checked().is_err());
        }
    }
}
