#![forbid(unsafe_code)]
//! Read-only reader for Antigravity CLI's local session files under `<home>/.gemini/antigravity-cli`.
//! Reads bounded tail slices of `brain/<conv_id>/.system_generated/logs/transcript.jsonl` and
//! read-only metadata from `conversation_summaries.db` and `subagents/*.json`.

use std::collections::{BTreeSet, VecDeque};
use std::fs::File;
use std::io::{self, BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use serde_json::Value;
use vults_core::metrics::{CostSource, MetricInfo, TimeKind};

use crate::Dirs;
use crate::metrics::Snapshot;
use crate::prices::{CUSTOM, Catalog, Tokens};

const MAX_TAIL_BYTES: u64 = 512 * 1024;
const MAX_TAIL_LINES: usize = 2_000;
const MAX_HEAD_LINES: usize = 32;
const MAX_LINE_BYTES: usize = 512 * 1024;
const MAX_SUBAGENT_JSON_BYTES: u64 = 64 * 1024;

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ConversationSummary {
    pub title: String,
    pub step_count: i64,
    pub status: String,
    pub killed: bool,
    pub last_modified_time: String,
    pub parent_conversation_id: String,
}

#[derive(Debug, Default)]
struct TranscriptMetrics {
    model: Option<String>,
    input_tokens: Option<u64>,
    output_tokens: Option<u64>,
    cache_read_tokens: Option<u64>,
    cache_write_tokens: Option<u64>,
    latest_context_tokens: Option<u64>,
    price_provider: Option<String>,
    cost_usd: f64,
    cost_unpriced: bool,
    seen_usage: bool,
    first_created_ms: Option<i64>,
    latest_created_ms: Option<i64>,
    any_record: bool,
}

fn safe_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 128 && id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}

fn strip_prefix(session_id: &str) -> &str {
    session_id.strip_prefix("antigravity/").unwrap_or(session_id)
}

fn cli_root(home: &Path) -> PathBuf {
    let nested = home.join(".gemini").join("antigravity-cli");
    if nested.is_dir() || (!home.join("brain").is_dir() && !home.join("conversation_summaries.db").is_file()) { nested } else { home.to_path_buf() }
}

/// Known model context windows (tokens) for `context_percent` calculation.
pub fn context_window_for_model(model: &str) -> Option<u64> {
    let m = model.to_ascii_lowercase();
    if m.contains("[1m]") || m.contains("-1m") || m.starts_with("gemini") || m.contains("/gemini") {
        return Some(1_000_000);
    }
    ["claude", "gpt", "o1", "o3", "o4"]
        .iter()
        .any(|p| m.starts_with(p) || m.contains(&format!("/{p}")))
        .then_some(200_000)
}

fn parse_timestamp_ms(raw: &str) -> Option<i64> {
    let value: toml::value::Datetime = raw.trim().parse().ok()?;
    let (date, time) = (value.date?, value.time?);
    let day = vults_core::looks::Date::new(i32::from(date.year), date.month, date.day);
    if date.year <= 1970 || vults_core::looks::Date::from_days(day.days()) != day {
        return None;
    }
    let offset_secs = match value.offset {
        Some(toml::value::Offset::Custom { minutes }) => i64::from(minutes) * 60,
        _ => 0,
    };
    let secs = day.days() * 86_400 + i64::from(time.hour) * 3_600 + i64::from(time.minute) * 60
        + i64::from(time.second.unwrap_or(0)) - offset_secs;
    let ms = secs.checked_mul(1_000)?.checked_add(i64::from(time.nanosecond.unwrap_or(0) / 1_000_000))?;
    (ms > 0).then_some(ms)
}

/// Reads one `\n`-terminated line up to `max_bytes`. Oversized lines are drained in O(1) memory.
fn read_bounded_line<R: BufRead>(reader: &mut R, buf: &mut Vec<u8>, max_bytes: usize) -> io::Result<Option<bool>> {
    buf.clear();
    if reader.take(max_bytes as u64 + 1).read_until(b'\n', buf)? == 0 { return Ok(None); }
    if buf.len() > max_bytes && buf.last() != Some(&b'\n') {
        buf.clear();
        loop {
            let avail = reader.fill_buf()?;
            if avail.is_empty() { break; }
            if let Some(pos) = avail.iter().position(|&b| b == b'\n') { reader.consume(pos + 1); break; }
            let len = avail.len();
            reader.consume(len);
        }
        return Ok(Some(false));
    }
    Ok(Some(true))
}

struct FallbackRate {
    input: f64,
    output: f64,
    cache_read: f64,
    cache_write: f64,
}

fn strip_parens(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut depth = 0usize;
    for ch in raw.chars() {
        match ch {
            '(' => depth += 1,
            ')' => depth = depth.saturating_sub(1),
            _ if depth == 0 => out.push(ch),
            _ => {}
        }
    }
    out
}

fn to_slug(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut prev_dash = true;
    for ch in raw.chars() {
        if matches!(ch, ' ' | '_' | '-') {
            if !prev_dash {
                out.push('-');
                prev_dash = true;
            }
        } else {
            for lc in ch.to_lowercase() {
                out.push(lc);
            }
            prev_dash = false;
        }
    }
    out.trim_end_matches('-').to_string()
}

fn strip_variant_suffix(mut slug: &str) -> String {
    const SUFFIXES: &[&str] = &[
        "-tiered-high",
        "-tiered-medium",
        "-tiered-low",
        "-tiered",
        "-thinking",
        "-high",
        "-medium",
        "-low",
    ];
    loop {
        let Some(next) = SUFFIXES.iter().find_map(|s| slug.strip_suffix(s)) else {
            return slug.to_string();
        };
        slug = next;
    }
}

fn push_unique(out: &mut Vec<String>, candidate: String) {
    if !candidate.is_empty() && !out.iter().any(|c| c == &candidate) {
        out.push(candidate);
    }
}

fn model_candidates(raw: &str) -> (Option<&str>, Option<&'static str>, String, Vec<String>) {
    let trimmed = raw.trim();
    let (raw_vendor, model_part) = trimmed
        .split_once('/')
        .map_or((None, trimmed), |(v, m)| (Some(v.trim()), m.trim()));
    let slug = to_slug(&strip_parens(model_part));
    let stripped = strip_variant_suffix(&slug);
    let preferred_vendor = raw_vendor
        .and_then(|v| match v.to_ascii_lowercase().as_str() {
            "google" => Some("google"),
            "anthropic" => Some("anthropic"),
            "openai" => Some("openai"),
            _ => None,
        })
        .or_else(|| {
            if stripped.starts_with("gemini") {
                Some("google")
            } else if stripped.starts_with("claude") {
                Some("anthropic")
            } else if stripped.starts_with("gpt")
                || stripped.starts_with("o1")
                || stripped.starts_with("o3")
                || stripped.starts_with("o4")
            {
                Some("openai")
            } else {
                None
            }
        });

    let mut candidates = Vec::new();
    push_unique(&mut candidates, trimmed.to_string());
    push_unique(&mut candidates, model_part.to_string());
    push_unique(&mut candidates, slug.clone());
    push_unique(&mut candidates, stripped.clone());
    if preferred_vendor == Some("anthropic") || stripped.starts_with("claude") {
        push_unique(&mut candidates, stripped.replace('.', "-"));
        push_unique(&mut candidates, slug.replace('.', "-"));
    }
    if preferred_vendor == Some("google") || stripped.starts_with("gemini") {
        push_unique(&mut candidates, format!("{stripped}-preview"));
    }
    (raw_vendor, preferred_vendor, stripped, candidates)
}

fn fallback_rate(slug: &str, context_input: u64) -> Option<FallbackRate> {
    if slug.starts_with("gemini-") {
        if slug.contains("flash") || slug.contains("lite") {
            return Some(FallbackRate { input: 0.50, output: 3.00, cache_read: 0.05, cache_write: 0.50 });
        }
        return Some(if context_input > 200_000 {
            FallbackRate { input: 4.00, output: 18.00, cache_read: 0.40, cache_write: 4.00 }
        } else {
            FallbackRate { input: 2.00, output: 12.00, cache_read: 0.20, cache_write: 2.00 }
        });
    }
    if slug.starts_with("claude-") {
        if slug.contains("opus") {
            return Some(FallbackRate { input: 5.00, output: 25.00, cache_read: 0.50, cache_write: 6.25 });
        }
        if slug.contains("haiku") {
            return Some(FallbackRate { input: 1.00, output: 5.00, cache_read: 0.10, cache_write: 1.25 });
        }
        return Some(if context_input > 200_000 {
            FallbackRate { input: 6.00, output: 22.50, cache_read: 0.60, cache_write: 7.50 }
        } else {
            FallbackRate { input: 3.00, output: 15.00, cache_read: 0.30, cache_write: 3.75 }
        });
    }
    if slug.starts_with("gpt-oss") {
        return Some(FallbackRate { input: 0.15, output: 0.60, cache_read: 0.0375, cache_write: 0.15 });
    }
    if slug.starts_with("gpt-") {
        return Some(FallbackRate { input: 2.00, output: 8.00, cache_read: 0.20, cache_write: 2.00 });
    }
    None
}

fn estimate_entry_cost(
    prices: &Catalog,
    raw_model: &str,
    tokens: Tokens,
    context_input: u64,
) -> Option<(f64, Option<String>)> {
    let (raw_vendor, preferred_vendor, stripped, candidates) = model_candidates(raw_model);
    for candidate in &candidates {
        let providers = [
            Some(CUSTOM),
            raw_vendor,
            preferred_vendor,
            prices.provider_for(candidate),
        ];
        for provider in providers.into_iter().flatten() {
            if let Some(usd) = prices.estimate(provider, candidate, tokens, context_input) {
                return Some((usd, Some(provider.to_string())));
            }
        }
    }
    let rate = fallback_rate(&stripped, context_input)?;
    let fresh = tokens.input.saturating_sub(tokens.cached.saturating_add(tokens.written));
    let usd = (fresh as f64 * rate.input
        + tokens.output as f64 * rate.output
        + tokens.cached as f64 * rate.cache_read
        + tokens.written as f64 * rate.cache_write)
        / 1_000_000.0;
    Some((usd, None))
}

fn add_opt(dst: &mut Option<u64>, val: Option<u64>) {
    if let Some(v) = val {
        *dst = Some(dst.unwrap_or(0).saturating_add(v));
    }
}

fn apply_entry(metrics: &mut TranscriptMetrics, v: &Value, prices: Option<&Catalog>) {
    if let Some(ts) = v.get("created_at").and_then(Value::as_str).and_then(parse_timestamp_ms) {
        metrics.any_record = true;
        metrics.first_created_ms.get_or_insert(ts);
        metrics.latest_created_ms = Some(metrics.latest_created_ms.map_or(ts, |prev| prev.max(ts)));
    }
    let relevant = v.get("type").and_then(Value::as_str) == Some("PLANNER_RESPONSE")
        || [
            "input_tokens",
            "output_tokens",
            "cache_read_tokens",
            "cache_creation_tokens",
            "cache_write_tokens",
            "model",
        ]
        .iter()
        .any(|k| v.get(*k).is_some());
    if !relevant {
        return;
    }
    if let Some(model) = v.get("model").and_then(Value::as_str).filter(|s| !s.is_empty()) {
        metrics.any_record = true;
        metrics.model = Some(model.to_string());
    }
    let entry_input = v.get("input_tokens").and_then(Value::as_u64);
    let entry_output = v.get("output_tokens").and_then(Value::as_u64);
    let entry_cached = v.get("cache_read_tokens").and_then(Value::as_u64);
    let entry_written = v
        .get("cache_creation_tokens")
        .or_else(|| v.get("cache_write_tokens"))
        .and_then(Value::as_u64);
    if entry_input.is_some() || entry_output.is_some() || entry_cached.is_some() || entry_written.is_some() {
        metrics.any_record = true;
    }
    add_opt(&mut metrics.input_tokens, entry_input);
    add_opt(&mut metrics.output_tokens, entry_output);
    add_opt(&mut metrics.cache_read_tokens, entry_cached);
    add_opt(&mut metrics.cache_write_tokens, entry_written);

    let fresh = entry_input.unwrap_or(0);
    let cached = entry_cached.unwrap_or(0);
    let written = entry_written.unwrap_or(0);
    let output = entry_output.unwrap_or(0);
    let total_context = fresh.saturating_add(cached).saturating_add(written);
    if total_context > 0 {
        metrics.latest_context_tokens = Some(total_context);
    }
    if fresh > 0 || cached > 0 || written > 0 || output > 0 {
        metrics.seen_usage = true;
        if let Some(book) = prices {
            let tokens = Tokens {
                // `Catalog::estimate` subtracts `cached + written` from `input` to recover fresh input,
                // while Antigravity's `input_tokens` already excludes cached/written tokens.
                input: total_context,
                cached,
                written,
                output,
            };
            if let Some((usd, provider)) = metrics
                .model
                .as_deref()
                .and_then(|m| estimate_entry_cost(book, m, tokens, total_context))
            {
                metrics.cost_usd += usd;
                if provider.is_some() {
                    metrics.price_provider = provider;
                }
            } else {
                metrics.cost_unpriced = true;
            }
        }
    }
}

fn read_transcript(path: &Path, prices: Option<&Catalog>) -> Option<TranscriptMetrics> {
    let mut file = File::open(path).ok()?;
    let len = file.metadata().ok()?.len();
    if len == 0 { return None; }
    let mut metrics = TranscriptMetrics::default();
    let mut line = Vec::new();
    {
        let mut head = BufReader::new(&mut file);
        for _ in 0..MAX_HEAD_LINES {
            match read_bounded_line(&mut head, &mut line, MAX_LINE_BYTES).ok()? {
                None => break,
                Some(false) => continue,
                Some(true) => if let Ok(v) = serde_json::from_slice::<Value>(&line)
                    && let Some(ts) = v.get("created_at").and_then(Value::as_str).and_then(parse_timestamp_ms)
                {
                    metrics.first_created_ms = Some(ts);
                    metrics.any_record = true;
                    break;
                }
            }
        }
    }
    let tail_start = len.saturating_sub(MAX_TAIL_BYTES);
    file.seek(SeekFrom::Start(tail_start)).ok()?;
    let mut tail = BufReader::new(file);
    if tail_start > 0 { let _ = read_bounded_line(&mut tail, &mut line, MAX_LINE_BYTES).ok()?; }
    let mut lines: VecDeque<Vec<u8>> = VecDeque::new();
    while let Some(ok) = read_bounded_line(&mut tail, &mut line, MAX_LINE_BYTES).ok()? {
        if ok {
            if lines.len() >= MAX_TAIL_LINES { lines.pop_front(); }
            lines.push_back(line.clone());
        }
    }
    for raw in lines {
        if let Ok(v) = serde_json::from_slice::<Value>(&raw) { apply_entry(&mut metrics, &v, prices); }
    }
    metrics.any_record.then_some(metrics)
}

#[cfg(feature = "sqlite")]
fn read_summary_inner(agy_home: &Path, conv_id: &str) -> Option<(ConversationSummary, Option<String>)> {
    use rusqlite::{OptionalExtension, types::ValueRef};
    let db = crate::metrics::database(&agy_home.join("conversation_summaries.db"))?;
    let summary = db
        .query_row(
            "SELECT title, step_count, status, killed, last_modified_time, parent_conversation_id \
             FROM conversation_summaries WHERE conversation_id = ?1",
            [conv_id],
            |row| {
                let killed = match row.get_ref(3)? {
                    ValueRef::Integer(n) => n != 0,
                    ValueRef::Real(n) => n != 0.0,
                    ValueRef::Text(s) => s == b"1" || s.eq_ignore_ascii_case(b"true"),
                    _ => false,
                };
                Ok(ConversationSummary {
                    title: row.get::<_, Option<String>>(0)?.unwrap_or_default(),
                    step_count: row.get::<_, Option<i64>>(1)?.unwrap_or(0),
                    status: row.get::<_, Option<String>>(2)?.unwrap_or_default(),
                    killed,
                    last_modified_time: row.get::<_, Option<String>>(4)?.unwrap_or_default(),
                    parent_conversation_id: row.get::<_, Option<String>>(5)?.unwrap_or_default(),
                })
            },
        )
        .optional()
        .ok()??;
    let start = db
        .query_row("SELECT last_user_input_time FROM conversation_summaries WHERE conversation_id = ?1", [conv_id], |r| r.get(0))
        .optional()
        .ok()
        .flatten();
    Some((summary, start))
}

#[cfg(feature = "sqlite")]
pub fn read_summary(home: &Path, session_id: &str) -> Option<ConversationSummary> {
    let conv_id = strip_prefix(session_id);
    safe_id(conv_id).then(|| read_summary_inner(&cli_root(home), conv_id).map(|(s, _)| s)).flatten()
}

/// Returns active child conversation IDs for `parent_id` from `conversation_summaries.db`
/// (`status = 'CASCADE_RUN_STATUS_RUNNING'` and `killed = 0`) and `subagents/*.json` (`SUBAGENT_STATE_ALIVE`).
pub fn active_subagents(home: &Path, parent_id: &str) -> Vec<String> {
    let parent_id = strip_prefix(parent_id);
    if !safe_id(parent_id) {
        return Vec::new();
    }
    let root = cli_root(home);
    let mut ids = BTreeSet::new();
    #[cfg(feature = "sqlite")]
    if let Some(db) = crate::metrics::database(&root.join("conversation_summaries.db"))
        && let Ok(mut stmt) = db.prepare(
            "SELECT conversation_id FROM conversation_summaries \
             WHERE parent_conversation_id = ?1 AND status = 'CASCADE_RUN_STATUS_RUNNING' AND killed = 0",
        )
        && let Ok(rows) = stmt.query_map([parent_id], |r| r.get::<_, String>(0))
    {
        ids.extend(rows.flatten().filter(|id| safe_id(id)));
    }
    let dir = root.join("brain").join(parent_id).join(".system_generated").join("subagents");
    if let Ok(entries) = std::fs::read_dir(dir) {
        for path in entries.flatten().map(|e| e.path()).filter(|p| p.extension().and_then(|e| e.to_str()) == Some("json")) {
            let Ok(file) = File::open(&path) else { continue };
            let mut raw = Vec::new();
            if file.take(MAX_SUBAGENT_JSON_BYTES + 1).read_to_end(&mut raw).is_err() || raw.len() as u64 > MAX_SUBAGENT_JSON_BYTES { continue; }
            let Ok(v) = serde_json::from_slice::<Value>(&raw) else { continue };
            if v.get("state").and_then(Value::as_str) != Some("SUBAGENT_STATE_ALIVE") { continue; }
            let id = v.get("conversationId").and_then(Value::as_str).map(str::to_string)
                .or_else(|| path.file_stem().and_then(|s| s.to_str()).map(str::to_string));
            if let Some(id) = id.filter(|id| safe_id(id)) { ids.insert(id); }
        }
    }
    ids.into_iter().collect()
}

/// Read-only metrics snapshot for an Antigravity CLI session (`"antigravity/<conv_id>"` or `<conv_id>`).
pub fn read_metrics(dirs: &Dirs, session_id: &str, prices: Option<&Catalog>) -> Option<Snapshot> {
    let conv_id = strip_prefix(session_id);
    if !safe_id(conv_id) { return None; }
    let root = dirs.home().join(".gemini").join("antigravity-cli");
    let transcript_path = root.join("brain").join(conv_id).join(".system_generated").join("logs").join("transcript.jsonl");
    let transcript = root.join("brain").canonicalize().ok().and_then(|brain| {
        let canonical = transcript_path.canonicalize().ok()?;
        (canonical.starts_with(&brain) && canonical.is_file()).then(|| read_transcript(&canonical, prices)).flatten()
    });
    #[cfg(feature = "sqlite")]
    let summary = read_summary_inner(&root, conv_id);
    #[cfg(not(feature = "sqlite"))]
    let summary: Option<(ConversationSummary, Option<String>)> = None;
    if transcript.is_none() && summary.is_none() { return None; }
    let summary_mod_ms = summary.as_ref().and_then(|(s, _)| parse_timestamp_ms(&s.last_modified_time));
    let summary_start_ms = summary.as_ref().and_then(|(_, start)| start.as_deref()).and_then(parse_timestamp_ms);
    let elapsed_ms = match (transcript.as_ref().and_then(|m| m.first_created_ms), transcript.as_ref().and_then(|m| m.latest_created_ms)) {
        (Some(first), Some(latest)) if latest > first => Some((latest - first) as u64),
        (Some(first), latest) => summary_mod_ms.filter(|&last| last > first).map(|last| (last - first) as u64)
            .or_else(|| latest.filter(|&l| l >= first).map(|l| (l - first) as u64)),
        _ => summary_start_ms.zip(summary_mod_ms).filter(|(s, e)| e >= s).map(|(s, e)| (e - s) as u64),
    };
    let model = transcript.as_ref().and_then(|m| m.model.clone());
    let input_tokens = transcript.as_ref().and_then(|m| m.input_tokens);
    let output_tokens = transcript.as_ref().and_then(|m| m.output_tokens);
    let cache_read_tokens = transcript.as_ref().and_then(|m| m.cache_read_tokens);
    let cache_write_tokens = transcript.as_ref().and_then(|m| m.cache_write_tokens);
    let context_tokens = transcript.as_ref().and_then(|m| m.latest_context_tokens);
    let context_percent = context_tokens
        .zip(model.as_deref().and_then(context_window_for_model))
        .filter(|(_, limit)| *limit > 0)
        .map(|(used, limit)| (used as f64 / limit as f64 * 100.0).min(100.0));
    let seen_usage = transcript.as_ref().is_some_and(|m| m.seen_usage);
    let estimated_cost_usd = transcript
        .as_ref()
        .filter(|m| m.seen_usage && !m.cost_unpriced)
        .and_then(|m| prices.map(|_| m.cost_usd));
    let price_provider = transcript.as_ref().and_then(|m| m.price_provider.clone());
    Some(Snapshot {
        session_closed: summary.as_ref().is_some_and(|(s, _)| s.killed),
        partial: true,
        info: MetricInfo {
            model,
            price_provider,
            time_kind: elapsed_ms.map(|_| TimeKind::Execution),
            cost_source: seen_usage.then_some(CostSource::Catalog),
            input_tokens,
            output_tokens,
            cached_tokens: cache_read_tokens,
            cache_write_tokens,
            ..MetricInfo::default()
        },
        estimated_cost_usd,
        cost_estimated: seen_usage,
        price_checked_at: seen_usage.then(|| prices.map(|p| p.checked_at)).flatten(),
        elapsed_ms,
        context_percent,
        context_tokens,
        ..Snapshot::default()
    })
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use serde_json::json;
    use vults_core::SessionKey;
    use vults_protocol::AgentKind;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-agy-local-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn reads_transcript_metrics_and_rejects_traversal() {
        let root = temp_dir("transcript");
        let conv = "conv-123_abc";
        let logs = root.join(".gemini/antigravity-cli/brain").join(conv).join(".system_generated/logs");
        std::fs::create_dir_all(&logs).unwrap();
        let l1 = json!({"step_index":0,"type":"SYSTEM_MESSAGE","created_at":"2026-12-04T14:00:00Z"}).to_string();
        let l2 = json!({"step_index":1,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T14:00:10Z","model":"gemini-4-hydrogen-tiered-high","input_tokens":100_000,"output_tokens":250,"cache_read_tokens":50_000}).to_string();
        let l3 = json!({"step_index":2,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T14:01:30.500Z","model":"claude-sonnet-4-5","input_tokens":50_000,"output_tokens":400,"cache_read_tokens":10_000}).to_string();
        std::fs::write(logs.join("transcript.jsonl"), format!("{l1}\n{l2}\n{l3}\n")).unwrap();

        let dirs = Dirs::home_only(&root);
        let snap = read_metrics(&dirs, &format!("antigravity/{conv}"), None).unwrap();
        assert_eq!(snap.info.model.as_deref(), Some("claude-sonnet-4-5"));
        assert_eq!((snap.context_tokens, snap.info.input_tokens, snap.info.output_tokens, snap.info.cached_tokens), (Some(60_000), Some(150_000), Some(650), Some(60_000)));
        assert_eq!((snap.elapsed_ms, snap.context_percent, snap.session_closed), (Some(90_500), Some(30.0), false));
        assert!(read_metrics(&dirs, "antigravity/../secret", None).is_none());
        assert!(read_metrics(&dirs, "antigravity/missing", None).is_none());

        let key = SessionKey { machine: vults_core::MachineId::local(), agent: AgentKind::Other, session_id: format!("antigravity/{conv}") };
        assert!(crate::metrics::readable(&key));
        let reports = crate::metrics::Reader::default().read(&dirs, &root, std::slice::from_ref(&key));
        assert_eq!(reports.len(), 1);
        assert_eq!(reports[0].1.context_tokens, Some(60_000));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn tail_read_bounds_huge_files_and_oversized_lines() {
        let root = temp_dir("tail");
        let conv = "big-conv";
        let logs = root.join(".gemini/antigravity-cli/brain").join(conv).join(".system_generated/logs");
        std::fs::create_dir_all(&logs).unwrap();
        let first = json!({"step_index":0,"type":"SYSTEM_MESSAGE","created_at":"2026-12-04T10:00:00Z"}).to_string();
        let filler = json!({"step_index":1,"type":"GENERIC","content":"x".repeat(4096)}).to_string();
        let huge = json!({"step_index":2,"type":"GENERIC","content":"y".repeat(600 * 1024)}).to_string();
        let last = json!({"step_index":3,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T10:05:00Z","model":"gemini-4-neon","input_tokens":250_000,"output_tokens":12,"cache_read_tokens":0}).to_string();
        let body = format!("{first}\n{}{huge}\n{last}\n", format!("{filler}\n").repeat(160));
        std::fs::write(logs.join("transcript.jsonl"), body).unwrap();

        let snap = read_metrics(&Dirs::home_only(&root), conv, None).unwrap();
        assert_eq!(snap.info.model.as_deref(), Some("gemini-4-neon"));
        assert_eq!((snap.context_tokens, snap.context_percent, snap.elapsed_ms), (Some(250_000), Some(25.0), Some(300_000)));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn estimates_cumulative_cost_and_total_context_across_turns() {
        let root = temp_dir("cost");
        let conv = "cost-conv";
        let logs = root.join(".gemini/antigravity-cli/brain").join(conv).join(".system_generated/logs");
        std::fs::create_dir_all(&logs).unwrap();
        let t1 = json!({"step_index":1,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T14:00:00Z","model":"Gemini 3.1 Pro","input_tokens":100_000,"output_tokens":1_000,"cache_read_tokens":0}).to_string();
        let t2 = json!({"step_index":2,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T14:01:00Z","model":"Gemini 4 Neon (Medium)","input_tokens":40_000,"output_tokens":2_000,"cache_read_tokens":300_000}).to_string();
        let t3 = json!({"step_index":3,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T14:02:00Z","model":"Claude Opus 4.6","input_tokens":10_000,"output_tokens":500,"cache_read_tokens":50_000}).to_string();
        let t4_zero = json!({"step_index":4,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T14:03:00Z","input_tokens":0,"output_tokens":0,"cache_read_tokens":0}).to_string();
        std::fs::write(logs.join("transcript.jsonl"), format!("{t1}\n{t2}\n{t3}\n{t4_zero}\n")).unwrap();

        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs() as i64;
        let catalog = Catalog::from_models_dev(
            &json!({
                "google": {"models": {"gemini-3.1-pro-preview": {"cost": {"input": 2.0, "output": 12.0, "cache_read": 0.2}}}},
                "anthropic": {"models": {"claude-opus-4-6": {"cost": {"input": 5.0, "output": 25.0, "cache_read": 0.5}}}}
            }),
            now,
            None,
        )
        .unwrap();

        let dirs = Dirs::home_only(&root);
        let snap = read_metrics(&dirs, &format!("antigravity/{conv}"), Some(&catalog)).unwrap();
        // Context comes from latest non-zero turn (t3: 10k + 50k = 60k), not overwritten by t4_zero.
        assert_eq!(snap.context_tokens, Some(10_000 + 50_000));
        assert_eq!(snap.context_percent, Some(30.0));
        assert_eq!(snap.info.input_tokens, Some(150_000));
        assert_eq!(snap.info.output_tokens, Some(3_500));
        assert_eq!(snap.info.cached_tokens, Some(350_000));
        assert!(snap.cost_estimated);
        assert_eq!(snap.price_checked_at, Some(now));
        assert_eq!(snap.info.cost_source, Some(CostSource::Catalog));
        // t1 (Gemini 3.1 Pro via catalog): 100k*2 + 1k*12 = 0.212
        // t2 (Gemini 4 Neon fallback >200k): 40k*4 + 2k*18 + 300k*0.4 = 0.316
        // t3 (Claude Opus 4.6 via catalog): 10k*5 + 500*25 + 50k*0.5 = 0.0875
        let expected = 0.212 + 0.316 + 0.0875;
        assert!((snap.estimated_cost_usd.unwrap() - expected).abs() < 1e-12);

        let mut reader = crate::metrics::Reader::default();
        reader.set_prices(Some(std::sync::Arc::new(catalog)));
        let key = SessionKey { machine: vults_core::MachineId::local(), agent: AgentKind::Other, session_id: format!("antigravity/{conv}") };
        let reports = reader.read(&dirs, &root, std::slice::from_ref(&key));
        assert_eq!(reports.len(), 1);
        assert!((reports[0].1.estimated_cost_usd.unwrap() - expected).abs() < 1e-12);

        // Zero-token transcript never emits context_tokens or context_percent = 0.0.
        let zero_logs = root.join(".gemini/antigravity-cli/brain/zero-conv/.system_generated/logs");
        std::fs::create_dir_all(&zero_logs).unwrap();
        std::fs::write(zero_logs.join("transcript.jsonl"), format!("{t4_zero}\n")).unwrap();
        let zero_snap = read_metrics(&dirs, "antigravity/zero-conv", None).unwrap();
        assert_eq!((zero_snap.context_tokens, zero_snap.context_percent), (None, None));

        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(feature = "sqlite")]
    #[test]
    fn reads_sqlite_summary_and_active_subagents() {
        let root = temp_dir("sqlite");
        let agy = root.join(".gemini/antigravity-cli");
        let sub_dir = agy.join("brain/parent-1/.system_generated/subagents");
        std::fs::create_dir_all(&sub_dir).unwrap();
        let db = rusqlite::Connection::open(agy.join("conversation_summaries.db")).unwrap();
        db.execute_batch(
            "CREATE TABLE conversation_summaries (conversation_id TEXT PRIMARY KEY, title TEXT, step_count INTEGER, status TEXT, killed NUMERIC, last_modified_time DATETIME, parent_conversation_id TEXT);
            INSERT INTO conversation_summaries VALUES
                ('parent-1', 'Main task', 12, 'CASCADE_RUN_STATUS_RUNNING', 0, '2026-12-04 12:10:00+00:00', ''),
                ('child-db', 'Child running', 3, 'CASCADE_RUN_STATUS_RUNNING', 0, '2026-12-04 12:09:00+00:00', 'parent-1'),
                ('child-dead', 'Child killed', 2, 'CASCADE_RUN_STATUS_RUNNING', 1, '2026-12-04 12:09:00+00:00', 'parent-1'),
                ('child-idle', 'Child idle', 4, 'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-04 12:09:00+00:00', 'parent-1');",
        ).unwrap();
        drop(db);
        std::fs::write(sub_dir.join("child-json.json"), json!({"conversationId":"child-json","state":"SUBAGENT_STATE_ALIVE"}).to_string()).unwrap();
        std::fs::write(sub_dir.join("child-killed.json"), json!({"conversationId":"child-killed","state":"SUBAGENT_STATE_KILLED"}).to_string()).unwrap();

        let summary = read_summary(&root, "antigravity/parent-1").unwrap();
        assert_eq!((summary.title.as_str(), summary.step_count, summary.killed), ("Main task", 12, false));
        assert_eq!(active_subagents(&root, "parent-1"), vec!["child-db", "child-json"]);

        let logs = agy.join("brain/child-dead/.system_generated/logs");
        std::fs::create_dir_all(&logs).unwrap();
        std::fs::write(logs.join("transcript.jsonl"), json!({"created_at":"2026-12-04T12:05:00Z"}).to_string() + "\n").unwrap();
        let snap = read_metrics(&Dirs::home_only(&root), "antigravity/child-dead", None).unwrap();
        assert!(snap.session_closed);
        assert_eq!(snap.elapsed_ms, Some(240_000));
        let _ = std::fs::remove_dir_all(&root);
    }
}
