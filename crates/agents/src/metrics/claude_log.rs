//! A Claude Code session's consumption, from its own transcript: the status line says the cost,
//! time and context, but not what the session used in all, which the other agents' logs do.

use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use serde_json::Value;
use vults_core::metrics::MetricInfo;

use super::Snapshot;

/// A line longer than this is skipped whole: a pasted file, never a usage record.
const MAX_LINE: usize = 1024 * 1024;

#[derive(Clone, Copy, Debug, Default)]
struct Usage {
    fresh: u64,
    read: u64,
    written: u64,
    output: u64,
}

/// What one transcript said so far, read from where the last read stopped.
#[derive(Debug, Default)]
pub(crate) struct Log {
    path: PathBuf,
    offset: u64,
    /// By message id: Claude Code writes a line per content block, each with the message's usage.
    usage: HashMap<String, Usage>,
    model: Option<String>,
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
            output: n("output_tokens"),
        };
        // The last block of a message carries its final output count; never count one twice.
        let kept = self.usage.entry(id.to_owned()).or_default();
        kept.fresh = kept.fresh.max(now.fresh);
        kept.read = kept.read.max(now.read);
        kept.written = kept.written.max(now.written);
        kept.output = kept.output.max(now.output);
        if let Some(model) = message["model"].as_str().filter(|m| !m.starts_with('<')) {
            self.model = Some(model.to_owned());
        }
    }

    fn snapshot(&self) -> Snapshot {
        let total = self.usage.values().fold(Usage::default(), |a, u| Usage {
            fresh: a.fresh.saturating_add(u.fresh),
            read: a.read.saturating_add(u.read),
            written: a.written.saturating_add(u.written),
            output: a.output.saturating_add(u.output),
        });
        let seen = !self.usage.is_empty();
        // Only what the status line does not say: its cost, time and context stay as they are.
        Snapshot {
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
        }
    }
}

/// The session's totals, reading only what was added since the last call. No transcript (an
/// IDE's session, another config folder) reports nothing: the status line stays the source, and
/// its numbers are never marked as failed for it.
pub(crate) fn read(logs: &mut HashMap<String, Log>, root: &Path, session: &str) -> Snapshot {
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
    log.snapshot()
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
        let first = read(&mut logs, &root, "abc-1");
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
        let second = read(&mut logs, &root, "abc-1");
        assert_eq!(second.info.input_tokens, Some(230));
        assert_eq!(second.info.output_tokens, Some(47));
        let outside = read(&mut logs, &root, "../abc-1");
        assert!(
            outside.partial && outside.info.input_tokens.is_none(),
            "an id never leaves the folder"
        );
        assert!(
            read(&mut logs, &root, "missing").partial,
            "no transcript is never a failure"
        );
        std::fs::remove_dir_all(&root).unwrap();
    }
}
