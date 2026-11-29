//! The local usage scan (U4): now and then, the lines Claude Code and Codex added to their own logs
//! on this computer are read for their token counts and added to the `usage_hours` table. Local
//! files only, no request: nothing here needs the network gate. Only the usage fields are kept;
//! what was said never leaves the agents' files.

use std::path::{Path, PathBuf};
use std::time::Duration;

use tauri::AppHandle;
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
fn scan_log(store: &mut vults_store::Store, kind: Kind, path: &Path, budget: u64) -> Result<u64, String> {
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
            .usage_add(&key, next, &state, &readings)
            .map_err(|e| e.to_string())?;
        read += next.abs_diff(offset);
        offset = next;
        if read >= budget {
            return Ok(read);
        }
    }
}

/// One pass over every log; the usage older than the days kept (Settings, U7) goes.
fn pass(keep_days: u32) -> Result<usize, String> {
    let mut store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
    let now = crate::traces::now_ms();
    store
        .usage_prune(now - i64::from(keep_days) * 86_400_000)
        .map_err(|e| e.to_string())?;
    let mut left = PASS_BYTES;
    let mut files = 0;
    for (kind, path) in logs() {
        if left == 0 {
            break;
        }
        match scan_log(&mut store, kind, &path, left) {
            Ok(read) => {
                left = left.saturating_sub(read);
                files += usize::from(read > 0);
            }
            // A log that can't be read now (locked, gone) is tried again next pass.
            Err(error) => tracing::debug!(%error, "usage scan skipped a log"),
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

/// The catalog's vendor for each agent's own models.
fn vendor(provider: &str) -> Option<&'static str> {
    match provider {
        "claude" => Some("anthropic"),
        "codex" => Some("openai"),
        _ => None,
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

/// The hours of usage between `from_ms` and `to_ms`, after reading what the logs added since the
/// last pass.
#[tauri::command]
pub async fn usage_local(
    app: AppHandle,
    from_ms: i64,
    to_ms: i64,
    scan: bool,
) -> Result<Vec<HourView>, String> {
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
    Ok(hours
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
            let cost = match &book {
                Some(book) => book.split_for(vendor(&h.provider), &h.model, usage, reported),
                None => vults_agents::prices::Catalog::default().split(&h.model, usage, reported),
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
        .collect())
}
