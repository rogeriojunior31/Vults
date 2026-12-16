//! The deep memory's items in the Nest (docs/adr/0009-deep-memory.md, MEM-25): the list, the
//! session each came from, and the user's own changes: drop, restore, edit, pin and their own
//! items. Only the Nest may change one; nothing here asks a model.

use serde::Serialize;
use tauri::AppHandle;
use vults_store::items::UserSet;

/// Most items the Nest lists.
const LISTED: usize = 500;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemRow {
    id: i64,
    /// Where its project is: this computer, or a WSL distro.
    machine: String,
    /// `observed` (a digest read it) or `user` (the user wrote or edited it).
    origin: String,
    pinned: bool,
    kind: String,
    status: String,
    /// The project's folder; none for one about the user.
    root: Option<String>,
    text: String,
    /// The agent of the newest session that said it, by registry id.
    agent: String,
    sources: i64,
    since_ms: i64,
    until_ms: Option<i64>,
    reason: String,
    /// Read from an agent's words after outside content: never shared, never recalled.
    outside: bool,
    /// How many times an agent or Zeca's chat was given it (MEM-33), the newest, and to whom.
    uses: i64,
    used_ms: Option<i64>,
    used_by: Option<String>,
}

fn on(app: &AppHandle) -> bool {
    crate::settings::memory(app) && crate::settings::lab(app, vults_core::labs::Lab::DeepMemory)
}

/// The items, or none when the deep memory is off.
#[tauri::command]
pub async fn memory_items(app: AppHandle, window: tauri::Webview) -> Result<Option<Vec<ItemRow>>, String> {
    if window.label() != crate::NEST {
        return Err("only the Nest can do this".into());
    }
    if !on(&app) {
        return Ok(None);
    }
    tauri::async_runtime::spawn_blocking(|| {
        let store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
        let listed = store.items_listed(LISTED).map_err(|e| e.to_string())?;
        let mut uses = store.item_uses().map_err(|e| e.to_string())?;
        Ok(Some(
            listed
                .into_iter()
                .map(|l| (uses.remove(&l.item.id), l))
                .map(|(used, l)| ItemRow {
                    id: l.item.id,
                    machine: l.item.machine.to_string(),
                    origin: l.item.origin,
                    pinned: l.item.pinned,
                    kind: l.item.kind,
                    status: l.item.status,
                    root: l.item.root,
                    text: l.item.text,
                    agent: l.agent,
                    sources: l.sources,
                    since_ms: l.item.since_ms,
                    until_ms: l.until_ms,
                    reason: l.reason,
                    outside: l.item.outside,
                    uses: used.as_ref().map_or(0, |u| u.count),
                    used_ms: used.as_ref().map(|u| u.last_ms),
                    used_by: used.map(|u| u.last_agent),
                })
                .collect(),
        ))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Drops an active item, or restores a dropped or done one.
#[tauri::command]
pub async fn memory_item_set(
    app: AppHandle,
    window: tauri::Webview,
    id: i64,
    restore: bool,
) -> Result<(), String> {
    // A change is the user's, made in the Nest: no other window may make it.
    if window.label() != crate::NEST {
        return Err("only the Nest can do this".into());
    }
    if !on(&app) {
        return Err("The deep memory is off.".into());
    }
    let set = if restore { UserSet::Restore } else { UserSet::Drop };
    let changed = tauri::async_runtime::spawn_blocking(move || {
        let mut store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
        store
            .item_user_set(id, set, crate::traces::now_ms())
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;
    if changed {
        Ok(())
    } else {
        Err("That item changed since the list was read.".into())
    }
}

/// A change only the Nest makes, with the deep memory on; `work` runs on the store.
async fn change(
    app: &AppHandle,
    window: &tauri::Webview,
    work: impl FnOnce(&mut vults_store::Store) -> Result<bool, vults_store::Error> + Send + 'static,
) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("only the Nest can do this".into());
    }
    if !on(app) {
        return Err("The deep memory is off.".into());
    }
    let changed = tauri::async_runtime::spawn_blocking(move || {
        let mut store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
        work(&mut store).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;
    if changed {
        Ok(())
    } else {
        Err("That item changed since the list was read.".into())
    }
}

/// The user's own words for an active item.
#[tauri::command]
pub async fn memory_item_edit(
    app: AppHandle,
    window: tauri::Webview,
    id: i64,
    text: String,
) -> Result<(), String> {
    change(&app, &window, move |s| s.item_edit(id, &text)).await
}

/// Pins or unpins an active item.
#[tauri::command]
pub async fn memory_item_pin(
    app: AppHandle,
    window: tauri::Webview,
    id: i64,
    pinned: bool,
) -> Result<(), String> {
    change(&app, &window, move |s| s.item_pin(id, pinned)).await
}

/// An item the user writes: for the project at `root` on `machine` (one the list shows), or
/// about them with no root.
#[tauri::command]
pub async fn memory_item_add(
    app: AppHandle,
    window: tauri::Webview,
    machine: Option<String>,
    root: Option<String>,
    kind: String,
    text: String,
) -> Result<(), String> {
    let machine: vults_protocol::MachineId = match machine {
        Some(m) => m.parse().map_err(|_| "That machine is not known.".to_string())?,
        None => vults_protocol::MachineId::local(),
    };
    change(&app, &window, move |s| {
        let now = crate::traces::now_ms();
        s.item_add(&machine, root.as_deref(), &kind, &text, now)
            .map(|id| id.is_some())
    })
    .await
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceLine {
    user: bool,
    /// Empty for an agent's words after outside content: never shown.
    text: String,
    ms: i64,
    outside: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemSource {
    agent: String,
    root: String,
    /// The distro it was said in; none on this computer.
    machine_name: Option<String>,
    lines: Vec<SourceLine>,
}

/// The messages of the newest piece of session that said the item; none when they are gone.
#[tauri::command]
pub async fn memory_item_source(
    app: AppHandle,
    window: tauri::Webview,
    id: i64,
) -> Result<Option<ItemSource>, String> {
    if window.label() != crate::NEST {
        return Err("only the Nest can do this".into());
    }
    if !on(&app) {
        return Ok(None);
    }
    let around = tauri::async_runtime::spawn_blocking(move || {
        let store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
        store.item_source(id).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;
    Ok(around.map(|a| ItemSource {
        machine_name: a.machine.distro().map(str::to_owned),
        agent: a.agent,
        root: a.root,
        lines: a
            .lines
            .into_iter()
            .map(|l| SourceLine {
                user: l.role == vults_store::transcripts::Role::User,
                text: l.text,
                ms: l.ms,
                outside: l.outside,
            })
            .collect(),
    }))
}
