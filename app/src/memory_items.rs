//! The deep memory's items in the Nest (docs/adr/0009-deep-memory.md, MEM-25): the list, and the
//! user's own drop and restore. Only the Nest may change one; nothing here asks a model.

use serde::Serialize;
use tauri::AppHandle;
use vults_store::items::UserSet;

/// Most items the Nest lists.
const LISTED: usize = 500;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemRow {
    id: i64,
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
