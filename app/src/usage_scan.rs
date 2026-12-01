//! The local usage scan (U4): now and then, the lines Claude Code and Codex added to their own logs
//! on this computer, and the replies OpenCode and Antigravity added to their SQLite databases
//! (opened read-only), are read for their token counts and added to the `usage_hours` table. Local
//! files only, no request: nothing here needs the network gate. Only the usage fields are kept;
//! what was said never leaves the agents' files.

use std::path::{Path, PathBuf};
use std::time::Duration;

use tauri::AppHandle;
use vults_agents::usage_db;
use vults_agents::usage_scan::{self, CodexState, Record};
use vults_store::usage::Reading;

/// After start-up settles, then every ten minutes.
const FIRST: Duration = Duration::from_secs(45);
const EVERY: Duration = Duration::from_secs(600);
/// Most bytes one pass reads in all: a first scan of a large history spreads over passes.
const PASS_BYTES: u64 = 256 * 1024 * 1024;

fn reading(r: Record) -> Reading {
    Reading {
        at_ms: r.at_ms,
        provider: r.provider.to_string(),
        model: r.model,
        key: r.key,
        input: r.tokens.input,
        cache_read: r.tokens.cache_read,
        cache_write_5m: r.tokens.cache_write_5m,
        cache_write_1h: r.tokens.cache_write_1h,
        output: r.tokens.output,
        reasoning: r.tokens.reasoning,
        reported_usd: r.cost,
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Claude,
    Codex,
}

/// The logs to read: Claude Code's transcripts and Codex's sessions, where their folders say.
fn logs() -> Vec<(Kind, PathBuf)> {
    let dirs = crate::paths::agent_dirs();
    let claude = dirs.agent("CLAUDE_CONFIG_DIR", ".claude").join("projects");
    let codex = vults_agents::codex_home(&dirs).join("sessions");
    let mut out: Vec<(Kind, PathBuf)> = usage_scan::logs(&claude, 3)
        .into_iter()
        .map(|p| (Kind::Claude, p))
        .collect();
    out.extend(usage_scan::logs(&codex, 4).into_iter().map(|p| (Kind::Codex, p)));
    out
}

/// Reads one log from where it was left, as far as `budget` allows. Returns the bytes read.
fn scan_log(
    store: &mut vults_store::Store,
    kind: Kind,
    path: &Path,
    budget: u64,
    kept_from: i64,
) -> Result<u64, String> {
    let key = path.to_string_lossy().into_owned();
    let (mut offset, mut state) = store
        .usage_log(&key)
        .map_err(|e| e.to_string())?
        .unwrap_or_default();
    let mut read = 0;
    loop {
        let (lines, next) = usage_scan::new_lines(path, offset).map_err(|e| e.to_string())?;
        // A file shorter than before was replaced: its old state is no good either.
        if next < offset {
            state.clear();
        }
        if next == offset {
            return Ok(read);
        }
        let mut codex: CodexState = serde_json::from_str(&state).unwrap_or_default();
        let readings: Vec<Reading> = lines
            .iter()
            .filter_map(|l| match kind {
                Kind::Claude => usage_scan::claude_line(l),
                Kind::Codex => usage_scan::codex_line(l, &mut codex),
            })
            .map(reading)
            .collect();
        if kind == Kind::Codex {
            state = serde_json::to_string(&codex).unwrap_or_default();
        }
        store
            .usage_add(&key, next, &state, &readings, kept_from)
            .map_err(|e| e.to_string())?;
        read += next.abs_diff(offset);
        offset = next;
        if read >= budget {
            return Ok(read);
        }
    }
}

/// OpenCode's replies since the last read: the watermark (`time_updated`, in milliseconds) is
/// kept as the database's offset.
fn scan_opencode(store: &mut vults_store::Store, db: &Path, kept_from: i64) -> Result<usize, String> {
    let key = format!("opencode:{}", db.to_string_lossy());
    let since = store
        .usage_log(&key)
        .map_err(|e| e.to_string())?
        .map_or(0, |(o, _)| o);
    let (records, next) = usage_db::opencode(db, since)?;
    let readings: Vec<Reading> = records.into_iter().map(reading).collect();
    store
        .usage_add(&key, next, "", &readings, kept_from)
        .map_err(|e| e.to_string())
}

/// An Antigravity conversation, read again only when its modification time (kept as its offset)
/// changed. Its replies are counted once each by their request ids.
fn scan_antigravity(store: &mut vults_store::Store, db: &Path, kept_from: i64) -> Result<usize, String> {
    let key = format!("antigravity:{}", db.to_string_lossy());
    let last = store
        .usage_log(&key)
        .map_err(|e| e.to_string())?
        .map_or(0, |(o, _)| o);
    let Some((records, modified)) = usage_db::antigravity(db, last)? else {
        return Ok(0);
    };
    let readings: Vec<Reading> = records.into_iter().map(reading).collect();
    store
        .usage_add(&key, modified, "", &readings, kept_from)
        .map_err(|e| e.to_string())
}

/// The databases to read: OpenCode's, and one per Antigravity conversation.
fn databases() -> (PathBuf, Vec<PathBuf>) {
    let opencode = crate::paths::agent_data_home()
        .join("opencode")
        .join("opencode.db");
    let conversations = crate::paths::agent_dirs()
        .home()
        .join(".gemini")
        .join("antigravity-cli")
        .join("conversations");
    let mut antigravity: Vec<PathBuf> = std::fs::read_dir(conversations)
        .map(|entries| {
            entries
                .flatten()
                .map(|e| e.path())
                .filter(|p| p.extension().is_some_and(|x| x == "db") && p.is_file())
                .collect()
        })
        .unwrap_or_default();
    antigravity.sort();
    (opencode, antigravity)
}

/// One pass over every log; the usage older than the days kept (Settings, U7) goes.
fn pass(keep_days: u32) -> Result<usize, String> {
    let mut store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
    let now = crate::traces::now_ms();
    let kept_from = now - i64::from(keep_days) * 86_400_000;
    store.usage_prune(kept_from).map_err(|e| e.to_string())?;
    let mut left = PASS_BYTES;
    let mut files = 0;
    for (kind, path) in logs() {
        if left == 0 {
            break;
        }
        match scan_log(&mut store, kind, &path, left, kept_from) {
            Ok(read) => {
                left = left.saturating_sub(read);
                files += usize::from(read > 0);
            }
            // A log that can't be read now (locked, gone) is tried again next pass.
            Err(error) => tracing::debug!(%error, "usage scan skipped a log"),
        }
    }
    let (opencode, antigravity) = databases();
    if opencode.is_file() {
        match scan_opencode(&mut store, &opencode, kept_from) {
            Ok(counted) => files += usize::from(counted > 0),
            // Busy or of another schema: tried again next pass.
            Err(error) => tracing::debug!(%error, "usage scan skipped OpenCode"),
        }
    }
    for db in antigravity {
        match scan_antigravity(&mut store, &db, kept_from) {
            Ok(counted) => files += usize::from(counted > 0),
            Err(error) => tracing::debug!(%error, "usage scan skipped an Antigravity conversation"),
        }
    }
    Ok(files)
}

/// One pass at a time: the timer's and *Scan now*'s never overlap.
static RUNNING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

async fn run(app: &AppHandle) -> Result<usize, String> {
    let _one = RUNNING.lock().await;
    let keep = crate::settings::usage_keep_days(app);
    tauri::async_runtime::spawn_blocking(move || pass(keep))
        .await
        .map_err(|e| e.to_string())?
}

pub fn start(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FIRST).await;
        loop {
            if let Err(error) = run(&app).await {
                tracing::warn!(%error, "usage scan");
            }
            tokio::time::sleep(EVERY).await;
        }
    });
}

/// The catalog's vendor for a model an agent used, and the model as the catalog names it.
/// OpenCode writes `<provider>/<model>` with its provider id, which is the catalog's (both come
/// from models.dev); Antigravity's Gemini models are Google's.
fn vendor<'a>(provider: &str, model: &'a str) -> (Option<&'a str>, &'a str) {
    match provider {
        "claude" => (Some("anthropic"), model),
        "codex" => (Some("openai"), model),
        "opencode" => match model.split_once('/') {
            Some((vendor, id)) if !vendor.is_empty() && !id.is_empty() => (Some(vendor), id),
            _ => (None, model),
        },
        "antigravity" if model.starts_with("gemini") => (Some("google"), model),
        "antigravity" if model.starts_with("claude") => (Some("anthropic"), model),
        _ => (None, model),
    }
}

/// One hour of one model, for the Usage page.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HourView {
    hour: i64,
    provider: String,
    model: String,
    input: u64,
    cache_read: u64,
    cache_write_5m: u64,
    cache_write_1h: u64,
    output: u64,
    reasoning: u64,
    replies: u64,
    reported_usd: f64,
    reported_replies: u64,
    /// Its cost by kind, and where that figure came from (U5).
    cost: vults_agents::prices::Split,
}

/// What the Usage page draws: the hours, and from when this computer keeps them, so a bucket
/// before that reads *not kept* (unknown), never zero.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalUsage {
    hours: Vec<HourView>,
    kept_from_ms: i64,
}

/// The hours of usage between `from_ms` and `to_ms`, after reading what the logs added since the
/// last pass.
#[tauri::command]
pub async fn usage_local(app: AppHandle, from_ms: i64, to_ms: i64, scan: bool) -> Result<LocalUsage, String> {
    let kept_from_ms =
        crate::traces::now_ms() - i64::from(crate::settings::usage_keep_days(&app)) * 86_400_000;
    if scan {
        run(&app).await?;
    }
    let hours = tauri::async_runtime::spawn_blocking(move || {
        vults_store::Store::open(&crate::history::dir()).and_then(|s| s.usage_hours(from_ms, to_ms))
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())?;
    // The catalog (when prices are on) with the user's own prices on top; their rates price a model
    // even with the catalog off.
    let overrides = crate::settings::price_overrides(&app);
    let base = crate::pricing::book(&app)
        .map(|b| (*b).clone())
        .unwrap_or_default();
    let book = Some(base.with_overrides(overrides.iter().map(|(m, o)| (m.as_str(), o))));
    let hours = hours
        .into_iter()
        .map(|h| {
            let usage = vults_agents::prices::Usage {
                input: h.input,
                cache_read: h.cache_read,
                cache_write_5m: h.cache_write_5m,
                cache_write_1h: h.cache_write_1h,
                output: h.output,
            };
            // A reported cost stands for the hour only when every reply in it came with one.
            let reported = (h.replies > 0 && h.reported_replies == h.replies).then_some(h.reported_usd);
            let (vendor, model) = vendor(&h.provider, &h.model);
            let cost = match &book {
                Some(book) => {
                    let cost = book.split_for(vendor, model, usage, reported);
                    // A price the user gave the name the Usage page shows (`opencode/big-pickle`).
                    if cost.source == vults_agents::prices::Source::Unpriced && model != h.model {
                        book.split_for(None, &h.model, usage, reported)
                    } else {
                        cost
                    }
                }
                None => vults_agents::prices::Catalog::default().split(model, usage, reported),
            };
            HourView {
                hour: h.hour,
                provider: h.provider,
                model: h.model,
                input: h.input,
                cache_read: h.cache_read,
                cache_write_5m: h.cache_write_5m,
                cache_write_1h: h.cache_write_1h,
                output: h.output,
                reasoning: h.reasoning,
                replies: h.replies,
                reported_usd: h.reported_usd,
                reported_replies: h.reported_replies,
                cost,
            }
        })
        .collect();
    Ok(LocalUsage { hours, kept_from_ms })
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::{scan_antigravity, vendor};

    /// Protobuf: a varint field and a length-delimited one.
    fn varint(mut n: u64, out: &mut Vec<u8>) {
        while n >= 0x80 {
            out.push((n as u8) | 0x80);
            n >>= 7;
        }
        out.push(n as u8);
    }
    fn int(field: u64, n: u64) -> Vec<u8> {
        let mut out = Vec::new();
        varint(field << 3, &mut out);
        varint(n, &mut out);
        out
    }
    fn bytes(field: u64, b: &[u8]) -> Vec<u8> {
        let mut out = Vec::new();
        varint((field << 3) | 2, &mut out);
        varint(b.len() as u64, &mut out);
        out.extend_from_slice(b);
        out
    }
    /// A `gen_metadata` row as Antigravity writes it, with no step of its own.
    fn generation(request: &str) -> Vec<u8> {
        let mut usage = int(2, 100);
        usage.extend(int(3, 20));
        let mut pair = bytes(1, b"request_id");
        pair.extend(bytes(2, request.as_bytes()));
        let mut g = bytes(4, &usage);
        g.extend(bytes(19, b"gemini-4-neon"));
        g.extend(bytes(20, &pair));
        bytes(1, &g)
    }

    #[test]
    fn a_resumed_conversation_is_not_counted_again_after_its_hours_are_pruned() {
        let dir = std::env::temp_dir().join(format!("vults-usage-resumed-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let conversation = dir.join("c.db");
        let db = rusqlite::Connection::open(&conversation).unwrap();
        db.execute_batch(
            "CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
             CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB);",
        )
        .unwrap();
        // Forty days ago, then a reply whose step is missing.
        let old = crate::traces::now_ms() / 1000 - 40 * 86_400;
        db.execute(
            "INSERT INTO steps (idx, metadata) VALUES (0, ?1)",
            [bytes(1, &int(1, old as u64))],
        )
        .unwrap();
        db.execute(
            "INSERT INTO gen_metadata (idx, data) VALUES (0, ?1)",
            [generation("req-1")],
        )
        .unwrap();
        let mut store = vults_store::Store::open(&dir.join("store")).unwrap();
        assert_eq!(scan_antigravity(&mut store, &conversation, 0).unwrap(), 1);

        // Thirty days kept: the reply's hour goes, and the conversation is resumed.
        let kept_from = crate::traces::now_ms() - 30 * 86_400_000;
        store.usage_prune(kept_from).unwrap();
        db.execute(
            "INSERT INTO gen_metadata (idx, data) VALUES (1, ?1)",
            [generation("req-1")],
        )
        .unwrap();
        drop(db);
        // A different modification time, whatever the file system's resolution.
        let later = std::time::SystemTime::now() + std::time::Duration::from_secs(5);
        std::fs::File::options()
            .write(true)
            .open(&conversation)
            .unwrap()
            .set_modified(later)
            .unwrap();
        assert_eq!(scan_antigravity(&mut store, &conversation, kept_from).unwrap(), 0);
        assert!(store.usage_hours(0, i64::MAX).unwrap().is_empty());
        drop(store);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn each_agent_s_models_are_priced_by_their_vendor() {
        assert_eq!(
            vendor("claude", "claude-opus-5-5"),
            (Some("anthropic"), "claude-opus-5-5")
        );
        assert_eq!(vendor("codex", "gpt-6.2"), (Some("openai"), "gpt-6.2"));
        assert_eq!(
            vendor("opencode", "opencode/big-pickle"),
            (Some("opencode"), "big-pickle")
        );
        assert_eq!(
            vendor("opencode", "openrouter/moonshotai/kimi-k3"),
            (Some("openrouter"), "moonshotai/kimi-k3")
        );
        assert_eq!(vendor("opencode", "big-pickle"), (None, "big-pickle"));
        assert_eq!(
            vendor("antigravity", "gemini-4-neon"),
            (Some("google"), "gemini-4-neon")
        );
        assert_eq!(vendor("antigravity", "other"), (None, "other"));
    }
}
