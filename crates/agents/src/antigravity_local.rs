#![forbid(unsafe_code)]
//! Read-only reader for Antigravity CLI's local session files under `<home>/.gemini/antigravity-cli`.
//! Reads bounded tail slices of `brain/<conv_id>/.system_generated/logs/transcript.jsonl` and
//! read-only metadata from `conversation_summaries.db` and `subagents/*.json`.

use std::collections::{BTreeSet, VecDeque};
use std::fs::File;
use std::io::{self, BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use serde_json::Value;
use vults_core::metrics::{MetricInfo, TimeKind};

use crate::Dirs;
use crate::metrics::Snapshot;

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

fn apply_entry(metrics: &mut TranscriptMetrics, v: &Value) {
    if let Some(ts) = v.get("created_at").and_then(Value::as_str).and_then(parse_timestamp_ms) {
        metrics.any_record = true;
        metrics.first_created_ms.get_or_insert(ts);
        metrics.latest_created_ms = Some(metrics.latest_created_ms.map_or(ts, |prev| prev.max(ts)));
    }
    let relevant = v.get("type").and_then(Value::as_str) == Some("PLANNER_RESPONSE")
        || ["input_tokens", "output_tokens", "cache_read_tokens", "model"].iter().any(|k| v.get(*k).is_some());
    if !relevant {
        return;
    }
    if let Some(model) = v.get("model").and_then(Value::as_str).filter(|s| !s.is_empty()) {
        metrics.any_record = true;
        metrics.model = Some(model.to_string());
    }
    for (field, dst) in [
        ("input_tokens", &mut metrics.input_tokens),
        ("output_tokens", &mut metrics.output_tokens),
        ("cache_read_tokens", &mut metrics.cache_read_tokens),
    ] {
        if let Some(val) = v.get(field).and_then(Value::as_u64) {
            metrics.any_record = true;
            *dst = Some(val);
        }
    }
}

fn read_transcript(path: &Path) -> Option<TranscriptMetrics> {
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
        if let Ok(v) = serde_json::from_slice::<Value>(&raw) { apply_entry(&mut metrics, &v); }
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
pub fn read_metrics(dirs: &Dirs, session_id: &str) -> Option<Snapshot> {
    let conv_id = strip_prefix(session_id);
    if !safe_id(conv_id) { return None; }
    let root = dirs.home().join(".gemini").join("antigravity-cli");
    let transcript_path = root.join("brain").join(conv_id).join(".system_generated").join("logs").join("transcript.jsonl");
    let transcript = root.join("brain").canonicalize().ok().and_then(|brain| {
        let canonical = transcript_path.canonicalize().ok()?;
        (canonical.starts_with(&brain) && canonical.is_file()).then(|| read_transcript(&canonical)).flatten()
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
    let context_percent = input_tokens
        .zip(model.as_deref().and_then(context_window_for_model))
        .filter(|(_, limit)| *limit > 0)
        .map(|(used, limit)| (used as f64 / limit as f64 * 100.0).min(100.0));
    Some(Snapshot {
        session_closed: summary.as_ref().is_some_and(|(s, _)| s.killed),
        partial: true,
        info: MetricInfo { model, time_kind: elapsed_ms.map(|_| TimeKind::Execution), input_tokens, output_tokens, cached_tokens: cache_read_tokens, ..MetricInfo::default() },
        elapsed_ms, context_percent, context_tokens: input_tokens, ..Snapshot::default()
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
        let snap = read_metrics(&dirs, &format!("antigravity/{conv}")).unwrap();
        assert_eq!(snap.info.model.as_deref(), Some("claude-sonnet-4-5"));
        assert_eq!((snap.context_tokens, snap.info.input_tokens, snap.info.output_tokens, snap.info.cached_tokens), (Some(50_000), Some(50_000), Some(400), Some(10_000)));
        assert_eq!((snap.elapsed_ms, snap.context_percent, snap.session_closed), (Some(90_500), Some(25.0), false));
        assert!(read_metrics(&dirs, "antigravity/../secret").is_none());
        assert!(read_metrics(&dirs, "antigravity/missing").is_none());

        let key = SessionKey { machine: vults_core::MachineId::local(), agent: AgentKind::Other, session_id: format!("antigravity/{conv}") };
        assert!(crate::metrics::readable(&key));
        let reports = crate::metrics::Reader::default().read(&dirs, &root, std::slice::from_ref(&key));
        assert_eq!(reports.len(), 1);
        assert_eq!(reports[0].1.context_tokens, Some(50_000));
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

        let snap = read_metrics(&Dirs::home_only(&root), conv).unwrap();
        assert_eq!(snap.info.model.as_deref(), Some("gemini-4-neon"));
        assert_eq!((snap.context_tokens, snap.context_percent, snap.elapsed_ms), (Some(250_000), Some(25.0), Some(300_000)));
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
        let snap = read_metrics(&Dirs::home_only(&root), "antigravity/child-dead").unwrap();
        assert!(snap.session_closed);
        assert_eq!(snap.elapsed_ms, Some(240_000));
        let _ = std::fs::remove_dir_all(&root);
    }
}
