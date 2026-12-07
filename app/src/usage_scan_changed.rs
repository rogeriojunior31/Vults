//! The usage scan's files read whole, again only when their modification time (kept as their
//! offset) changed: Antigravity's conversations and Grok Build's `usage.json` per session. Their
//! replies are counted once each by their keys, so a file read again adds only what is new.

use std::path::{Path, PathBuf};

use vults_agents::usage_scan::Record;
use vults_agents::{grok_usage, usage_db};
use vults_protocol::MachineId;
use vults_store::usage::Reading;

/// Reads a file again when it changed since `last` (ms): its records and modification time.
type Changed = fn(&Path, u64) -> Result<Option<(Vec<Record>, u64)>, String>;

/// Antigravity's `conversations` and every Grok session on this computer; how many gained usage.
pub(super) fn scan(store: &mut vults_store::Store, antigravity: &[PathBuf], kept_from: i64) -> usize {
    let grok = grok_usage::files(&crate::paths::agent_dirs());
    let agy = antigravity
        .iter()
        .map(|f| ("antigravity", f, usage_db::antigravity as Changed));
    let grok = grok.iter().map(|f| ("grok", f, grok_usage::read as Changed));
    let mut files = 0;
    for (agent, file, read) in agy.chain(grok) {
        match scan_one(store, agent, file, kept_from, read) {
            Ok(counted) => files += usize::from(counted > 0),
            // Busy, gone or half-written: tried again next pass.
            Err(error) => tracing::debug!(%error, agent, "usage scan skipped a conversation"),
        }
    }
    files
}

pub(super) fn scan_one(
    store: &mut vults_store::Store,
    agent: &str,
    file: &Path,
    kept_from: i64,
    read: Changed,
) -> Result<usize, String> {
    let here = MachineId::local();
    let key = format!("{agent}:{}", file.to_string_lossy());
    let last = store
        .usage_log(&here, &key)
        .map_err(|e| e.to_string())?
        .map_or(0, |(o, _)| o);
    let Some((records, modified)) = read(file, last)? else {
        return Ok(0);
    };
    let readings: Vec<Reading> = records.into_iter().map(super::reading).collect();
    store
        .usage_add(&here, &key, modified, "", &readings, kept_from)
        .map_err(|e| e.to_string())
}
