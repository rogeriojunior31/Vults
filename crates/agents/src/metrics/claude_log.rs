//! A Claude Code session's consumption, from its own transcript: the status line says the cost,
//! time and context, but not what the session used in all, which the other agents' logs do.
//! A session with no status line (Claude Desktop's, an IDE's: its `entrypoint` is not `cli`) gets
//! those three from here too: time in its turns, its latest prompt's size, and catalog prices.

use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use serde_json::Value;
use vults_core::metrics::{CostSource, MetricInfo, TimeKind};
use vults_core::trace::Sample;

use crate::prices::{Catalog, Usage as Priced};

use super::Snapshot;

/// A line longer than this is skipped whole: a pasted file, never a usage record.
const MAX_LINE: usize = 1024 * 1024;

#[derive(Clone, Copy, Debug, Default)]
struct Usage {
    fresh: u64,
    read: u64,
    written: u64,
    /// The part of `written` kept for an hour, priced higher.
    written_1h: u64,
    output: u64,
}

/// What one transcript said so far, read from where the last read stopped.
#[derive(Debug, Default)]
pub(crate) struct Log {
    path: PathBuf,
    offset: u64,
    /// By message id: Claude Code writes a line per content block, each with the message's usage.
    usage: HashMap<String, (Usage, Option<String>)>,
    model: Option<String>,
    /// `cli` has a status line; Claude Desktop (`claude-desktop`) and the IDEs do not.
    entrypoint: Option<String>,
    /// The main thread's turns, from a prompt to the last line before the next (Unix ms).
    turns: Vec<(i64, i64)>,
    /// The main thread's latest prompt size, cache included: its context now.
    context: Option<u64>,
    /// When each message first appeared (Unix ms), and the main thread's context at each reply:
    /// the session's history, for its chart.
    at: HashMap<String, i64>,
    contexts: Vec<(i64, u64)>,
}

/// `<CLAUDE_CONFIG_DIR or ~/.claude>/projects/<folder>/<session>.jsonl`, the folder unknown.
fn find(root: &Path, session: &str) -> Option<PathBuf> {
    // The id comes from a hook: anything but a plain name could step out of the folder.
    if session.is_empty() || !session.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return None;
    }
    let name = format!("{session}.jsonl");
    std::fs::read_dir(root)
        .ok()?
        .flatten()
        .map(|dir| dir.path().join(&name))
        .find(|path| path.is_file())
}

impl Log {
    fn read_more(&mut self) -> Option<()> {
        let mut file = File::open(&self.path).ok()?;
        let len = file.metadata().ok()?.len();
        if len < self.offset {
            // Rewritten (a /clear, a compaction): count again from the start.
            *self = Self {
                path: std::mem::take(&mut self.path),
                ..Self::default()
            };
        }
        file.seek(SeekFrom::Start(self.offset)).ok()?;
        let mut reader = BufReader::new(file);
        let mut line = Vec::new();
        loop {
            line.clear();
            let n = reader.read_until(b'\n', &mut line).ok()?;
            // A line still being written waits for the next read.
            if n == 0 || line.last() != Some(&b'\n') {
                break;
            }
            self.offset += n as u64;
            if n <= MAX_LINE
                && let Ok(record) = serde_json::from_slice::<Value>(&line)
            {
                self.record(&record);
            }
        }
        Some(())
    }

    fn record(&mut self, record: &Value) {
        let message = &record["message"];
        if let Some(entry) = record["entrypoint"].as_str() {
            self.entrypoint = Some(entry.to_owned());
        }
        let main = record["isSidechain"] != true;
        let at = record["timestamp"]
            .as_str()
            .and_then(crate::antigravity_local::parse_timestamp_ms);
        if let Some(at) = at {
            // A subagent works inside its turn: only the main thread's prompts start one. Only the
            // model's replies and what comes back to it extend a turn: the app's own bookkeeping, and
            // the reply it makes up when a conversation resumes (`<synthetic>`), come at any hour.
            let work = record["type"] == "user"
                || (record["type"] == "assistant"
                    && !message["model"].as_str().is_some_and(|m| m.starts_with('<')));
            if main && record["type"] == "user" && record["isMeta"] != true && prompt(&message["content"]) {
                self.turns.push((at, at));
            } else if work && let Some(turn) = self.turns.last_mut() {
                turn.1 = turn.1.max(at);
            }
        }
        if record["type"] != "assistant" {
            return;
        }
        let (Some(id), Some(usage)) = (message["id"].as_str(), message.get("usage")) else {
            return;
        };
        let n = |key: &str| usage[key].as_u64().unwrap_or(0);
        let now = Usage {
            fresh: n("input_tokens"),
            read: n("cache_read_input_tokens"),
            written: n("cache_creation_input_tokens"),
            written_1h: usage["cache_creation"]["ephemeral_1h_input_tokens"]
                .as_u64()
                .unwrap_or(0),
            output: n("output_tokens"),
        };
        let context = now.fresh.saturating_add(now.read).saturating_add(now.written);
        if main {
            self.context = Some(context);
        }
        if let Some(at) = at {
            self.at.entry(id.to_owned()).or_insert(at);
            if main {
                self.contexts.push((at, context));
            }
        }
        let model = message["model"].as_str().filter(|m| !m.starts_with('<'));
        // The last block of a message carries its final output count; never count one twice.
        let (kept, kept_model) = self.usage.entry(id.to_owned()).or_default();
        kept.fresh = kept.fresh.max(now.fresh);
        kept.read = kept.read.max(now.read);
        kept.written = kept.written.max(now.written);
        kept.written_1h = kept.written_1h.max(now.written_1h).min(kept.written);
        kept.output = kept.output.max(now.output);
        if let Some(model) = model {
            *kept_model = Some(model.to_owned());
            self.model = Some(model.to_owned());
        }
    }

    /// Without a status line: time, context and an API-price estimate, from the transcript alone.
    fn own_numbers(&self, out: &mut Snapshot, prices: Option<&Catalog>) {
        out.info.time_kind = Some(TimeKind::Execution);
        out.elapsed_ms = (!self.turns.is_empty()).then(|| {
            self.turns
                .iter()
                .map(|(a, b)| u64::try_from(b - a).unwrap_or(0))
                .sum()
        });
        out.context_tokens = self.context;
        let window = prices
            .zip(self.model.as_deref())
            .and_then(|(p, m)| p.context_window(Some("anthropic"), m));
        out.context_percent = self
            .context
            .zip(window)
            .map(|(n, w)| (n as f64 * 100.0 / w as f64).min(100.0));
        out.cost_estimated = true;
        out.info.cost_source = Some(CostSource::Catalog);
        // Each message at its own model's price; one unpriced message leaves the sum unknown.
        out.estimated_cost_usd = prices.and_then(|p| {
            self.usage.values().try_fold(0.0, |sum, (u, model)| {
                Some(sum + self.price(p, u, model.as_deref())?)
            })
        });
        out.info.history = Some(self.history(prices, window));
    }

    /// One message at its own model's price; `None` when the catalog does not price it.
    fn price(&self, p: &Catalog, u: &Usage, model: Option<&str>) -> Option<f64> {
        let usage = Priced {
            input: u.fresh,
            cache_read: u.read,
            cache_write_5m: u.written - u.written_1h,
            cache_write_1h: u.written_1h,
            output: u.output,
        };
        let split = p.split_for(Some("anthropic"), model.or(self.model.as_deref())?, usage, None);
        (split.source != crate::prices::Source::Unpriced).then(|| split.total())
    }

    /// The session from its first reply, a point a minute: cost and tokens so far, and the
    /// context then (a compaction shows as a drop).
    fn history(&self, prices: Option<&Catalog>, window: Option<u64>) -> Vec<Sample> {
        let mut replies: Vec<_> = self
            .usage
            .iter()
            .filter_map(|(id, (u, model))| Some((*self.at.get(id)?, u, model.as_deref())))
            .collect();
        replies.sort_by_key(|r| r.0);
        let Some(start) = replies.first().map(|r| r.0) else {
            return Vec::new();
        };
        let (mut tokens, mut cost, mut seen) = (0u64, Some(0.0), 0);
        let mut out: Vec<Sample> = Vec::new();
        for (at, u, model) in replies {
            tokens = tokens.saturating_add(u.fresh + u.read + u.written + u.output);
            cost = cost
                .zip(prices)
                .and_then(|(c, p)| Some(c + self.price(p, u, model)?));
            while seen < self.contexts.len() && self.contexts[seen].0 <= at {
                seen += 1;
            }
            let context = seen.checked_sub(1).map(|i| self.contexts[i].1);
            let point = Sample {
                secs: u64::try_from(at - start).unwrap_or(0) / 1000,
                cost_usd: cost,
                context_percent: context
                    .zip(window)
                    .map(|(n, w)| (n as f64 * 100.0 / w as f64).min(100.0)),
                tokens: Some(tokens),
                steps: 0,
            };
            match out.last_mut() {
                Some(last) if last.secs / 60 == point.secs / 60 => *last = point,
                _ => out.push(point),
            }
        }
        out
    }

    fn snapshot(&self, prices: Option<&Catalog>) -> Snapshot {
        let total = self.usage.values().fold(Usage::default(), |a, (u, _)| Usage {
            fresh: a.fresh.saturating_add(u.fresh),
            read: a.read.saturating_add(u.read),
            written: a.written.saturating_add(u.written),
            written_1h: 0,
            output: a.output.saturating_add(u.output),
        });
        let seen = !self.usage.is_empty();
        // Only what the status line does not say: its cost, time and context stay as they are.
        let mut out = Snapshot {
            partial: true,
            info: MetricInfo {
                model: self.model.clone(),
                // Input counts cached tokens too, as the other agents' totals do.
                input_tokens: seen.then(|| {
                    total
                        .fresh
                        .saturating_add(total.read)
                        .saturating_add(total.written)
                }),
                output_tokens: seen.then_some(total.output),
                cached_tokens: seen.then_some(total.read),
                cache_write_tokens: seen.then_some(total.written),
                ..MetricInfo::default()
            },
            ..Snapshot::default()
        };
        out.info.turns = u32::try_from(self.turns.len()).ok().filter(|n| *n > 0);
        if self.entrypoint.as_deref().is_some_and(|e| e != "cli") {
            self.own_numbers(&mut out, prices);
        }
        out
    }
}

/// A prompt the user wrote (text or an image), not a tool's result coming back, nor the mark an
/// interruption leaves (it ends a turn).
fn prompt(content: &Value) -> bool {
    let first = content
        .as_str()
        .or_else(|| content.as_array()?.iter().find_map(|p| p["text"].as_str()));
    if first.is_some_and(|t| t.starts_with("[Request interrupted")) {
        return false;
    }
    match content {
        Value::String(text) => !text.is_empty(),
        Value::Array(parts) => {
            parts.iter().all(|p| p["type"] != "tool_result")
                && parts.iter().any(|p| p["type"] == "text" || p["type"] == "image")
        }
        _ => false,
    }
}

/// The session's totals, reading only what was added since the last call. No transcript (an
/// IDE's session, another config folder) reports nothing: the status line stays the source, and
/// its numbers are never marked as failed for it.
pub(crate) fn read(
    logs: &mut HashMap<String, Log>,
    root: &Path,
    session: &str,
    prices: Option<&Catalog>,
) -> Snapshot {
    let nothing = Snapshot {
        partial: true,
        ..Snapshot::default()
    };
    let log = logs.entry(session.to_owned()).or_default();
    if !log.path.is_file() {
        let Some(path) = find(root, session) else {
            return nothing;
        };
        *log = Log {
            path,
            ..Log::default()
        };
    }
    if log.read_more().is_none() {
        return nothing;
    }
    log.snapshot(prices)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn a_session_sums_each_message_once_and_reads_only_what_was_added() {
        let root = std::env::temp_dir().join(format!("vults-claude-log-{}", std::process::id()));
        let dir = root.join("-home-me-project");
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("abc-1.jsonl");
        let line = |id: &str, out: u64| {
            format!(
                "{{\"type\":\"assistant\",\"message\":{{\"id\":\"{id}\",\"model\":\"claude-opus-5-5\",\"usage\":{{\"input_tokens\":10,\"cache_read_input_tokens\":100,\"cache_creation_input_tokens\":5,\"output_tokens\":{out}}}}}}}\n"
            )
        };
        // Two blocks of one message (the second has the final output), and a user line.
        std::fs::write(
            &file,
            format!("{}{}{{\"type\":\"user\"}}\n", line("m1", 1), line("m1", 40)),
        )
        .unwrap();
        let mut logs = HashMap::new();
        let first = read(&mut logs, &root, "abc-1", None);
        assert_eq!(first.info.input_tokens, Some(115));
        assert_eq!(first.info.output_tokens, Some(40));
        assert_eq!(first.info.cached_tokens, Some(100));
        assert_eq!(first.info.cache_write_tokens, Some(5));
        assert_eq!(first.info.model.as_deref(), Some("claude-opus-5-5"));
        assert!(first.partial && first.cost_usd.is_none() && first.context_tokens.is_none());
        // A second message, and half a line still being written.
        let mut more = std::fs::OpenOptions::new().append(true).open(&file).unwrap();
        std::io::Write::write_all(
            &mut more,
            format!("{}{{\"type\":\"assi", line("m2", 7)).as_bytes(),
        )
        .unwrap();
        let second = read(&mut logs, &root, "abc-1", None);
        assert_eq!(second.info.input_tokens, Some(230));
        assert_eq!(second.info.output_tokens, Some(47));
        let outside = read(&mut logs, &root, "../abc-1", None);
        assert!(
            outside.partial && outside.info.input_tokens.is_none(),
            "an id never leaves the folder"
        );
        assert!(
            read(&mut logs, &root, "missing", None).partial,
            "no transcript is never a failure"
        );
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_session_without_a_status_line_reads_its_time_context_and_cost_from_the_transcript() {
        let root = std::env::temp_dir().join(format!("vults-claude-desktop-{}", std::process::id()));
        let dir = root.join("-home-me-project");
        std::fs::create_dir_all(&dir).unwrap();
        let prices = Catalog::from_models_dev(
            &serde_json::json!({"anthropic": {"models": {"claude-opus-5-5": {
                "cost": {"input": 5.0, "output": 25.0, "cache_read": 0.5, "cache_write": 6.25},
                "limit": {"context": 1_000_000}}}}}),
            1,
            None,
        )
        .unwrap();
        let user = |at: &str, content: &str, entry: &str| {
            format!(
                "{{\"type\":\"user\",\"entrypoint\":\"{entry}\",\"timestamp\":\"{at}\",\"message\":{{\"content\":{content}}}}}\n"
            )
        };
        let reply = |at: &str, id: &str, side: bool| {
            format!(
                "{{\"type\":\"assistant\",\"isSidechain\":{side},\"timestamp\":\"{at}\",\"message\":{{\"id\":\"{id}\",\"model\":\"claude-opus-5-5\",\"usage\":{{\"input_tokens\":1000,\"cache_read_input_tokens\":200000,\"cache_creation_input_tokens\":0,\"output_tokens\":1000}}}}}}\n"
            )
        };
        let transcript = |entry: &str| {
            [
                user("2026-12-10T10:00:00Z", "\"fix it\"", entry),
                reply("2026-12-10T10:00:30Z", "m1", false),
                user("2026-12-10T10:00:40Z", "[{\"type\":\"tool_result\"}]", entry),
                reply("2026-12-10T10:01:00Z", "m2", true),
                user("2026-12-10T10:01:10Z", "\"[Request interrupted by user]\"", entry),
                // Resumed an hour on: the reply the app makes up then is not the model working.
                "{\"type\":\"assistant\",\"timestamp\":\"2026-12-10T10:59:00Z\",\"message\":{\"model\":\"<synthetic>\"}}\n".to_string(),
                // An hour idle is not running time: the next prompt starts a turn of its own.
                user(
                    "2026-12-10T11:00:00Z",
                    "[{\"type\":\"text\",\"text\":\"again\"}]",
                    entry,
                ),
                reply("2026-12-10T11:00:20Z", "m3", false),
            ]
            .concat()
        };
        std::fs::write(dir.join("desk-1.jsonl"), transcript("claude-desktop")).unwrap();
        std::fs::write(dir.join("cli-1.jsonl"), transcript("cli")).unwrap();
        let mut logs = HashMap::new();
        let desk = read(&mut logs, &root, "desk-1", Some(&prices));
        assert_eq!(
            desk.elapsed_ms,
            Some(90_000),
            "70 s (to the interruption) and 20 s, not the hour between"
        );
        assert_eq!(
            desk.context_tokens,
            Some(201_000),
            "the main thread's latest prompt"
        );
        assert_eq!(desk.context_percent, Some(20.1));
        assert!(desk.cost_estimated && desk.info.cost_source == Some(CostSource::Catalog));
        // Three messages: 1000 fresh at $5, 200000 read at $0.5, 1000 out at $25, per million.
        let cost = desk.estimated_cost_usd.unwrap();
        assert!((cost - 3.0 * (0.005 + 0.1 + 0.025)).abs() < 1e-9, "{cost}");
        assert_eq!(desk.info.turns, Some(2), "two prompts; the interruption is none");
        // A point a minute from the first reply: the subagent's reply shares the first minute.
        let history = desk.info.history.clone().unwrap();
        let points: Vec<_> = history
            .iter()
            .map(|p| (p.secs, p.tokens, p.context_percent))
            .collect();
        assert_eq!(
            points,
            [(30, Some(404_000), Some(20.1)), (3590, Some(606_000), Some(20.1))]
        );
        assert!((history[1].cost_usd.unwrap() - cost).abs() < 1e-9);
        let cli = read(&mut logs, &root, "cli-1", Some(&prices));
        assert!(
            cli.elapsed_ms.is_none()
                && cli.context_tokens.is_none()
                && cli.estimated_cost_usd.is_none()
                && !cli.cost_estimated
                && cli.info.history.is_none(),
            "a terminal session's status line keeps its own numbers"
        );
        std::fs::remove_dir_all(&root).unwrap();
    }
}
