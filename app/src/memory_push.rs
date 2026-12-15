//! The deep memory given to an agent unasked (docs/adr/0009-deep-memory.md, MEM-43): through the
//! hook, at a session's start the items of the project it works in, and at a prompt the few the
//! prompt is about. What goes, and how, is `vults_zeca::deliver`'s choice; here the candidates
//! are read and the uses noted. Off unless the user turned on Lab `memory-context`. The hook
//! waits for it only briefly (`limits::CONTEXT_BUDGET`): no answer in time is no context, never a
//! held agent.

use std::sync::{LazyLock, Mutex};
use std::time::Instant;

use serde_json::Value;
use tauri::AppHandle;
use vults_protocol::Event;
use vults_store::items::{Item, Via};
use vults_zeca::deliver::{Moment, Record, Shown};

fn shown() -> &'static Mutex<Shown> {
    static SHOWN: LazyLock<Mutex<Shown>> = LazyLock::new(Mutex::default);
    &SHOWN
}

fn on(app: &AppHandle) -> bool {
    use vults_core::labs::Lab;
    crate::settings::memory(app)
        && crate::settings::lab(app, Lab::DeepMemory)
        && crate::settings::lab(app, Lab::MemoryContext)
}

/// Answers the hook server's context asks for as long as the app runs.
pub fn start(app: AppHandle) {
    let (tx, mut asks) = tokio::sync::mpsc::channel::<vults_ipc::ContextAsk>(16);
    vults_ipc::provide_context(Some(tx));
    tauri::async_runtime::spawn(async move {
        while let Some(ask) = asks.recv().await {
            // Off: the reply is dropped, and the hook prints nothing.
            if !on(&app) || ask.event.zeca {
                continue;
            }
            tauri::async_runtime::spawn_blocking(move || {
                let text = context(&ask.event, crate::traces::now_ms()).unwrap_or_default();
                let _ = ask.reply.send(text);
            });
        }
    });
}

fn str_of<'a>(payload: &'a Value, key: &str) -> Option<&'a str> {
    payload.get(key).and_then(Value::as_str).filter(|s| !s.is_empty())
}

fn record(item: Item) -> Record {
    Record {
        id: item.id,
        kind: item.kind,
        user: item.root.is_none(),
        text: item.text,
    }
}

/// The text for one event; empty when there is nothing to give.
fn context(event: &Event, now: i64) -> Result<String, String> {
    let folder = event
        .terminal
        .cwd
        .as_deref()
        .or_else(|| str_of(&event.payload, "cwd"))
        .ok_or("no folder")?;
    let session = str_of(&event.payload, "session_id").unwrap_or_default();
    let mut store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
    let (moment, items) = match event.event.as_str() {
        "SessionStart" => (Moment::Start, store.items_for_folder(folder, 50, now)),
        "UserPromptSubmit" => {
            let prompt = str_of(&event.payload, "prompt").unwrap_or_default();
            (Moment::Prompt, store.items_about(prompt, folder, 10, now))
        }
        _ => return Ok(String::new()),
    };
    let candidates = items
        .map_err(|e| e.to_string())?
        .into_iter()
        .map(record)
        .collect();
    let key = format!("{}:{session}", event.agent.name());
    let given = shown()
        .lock()
        .map(|mut s| s.pick(&key, moment, candidates, Instant::now()))
        .unwrap_or_default();
    let ids: Vec<i64> = given.iter().map(|r| r.id).collect();
    // A failed note loses only a count.
    let _ = store.items_used(&ids, Via::Push, event.agent.name(), Some(session), now);
    Ok(vults_zeca::deliver::text(&given))
}
