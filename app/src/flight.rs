//! Bounded in-memory flight recorder for recent high-level state transitions, gate decisions,
//! hook admissions, and effects. Never stores raw prompts, answers, or secrets.

use std::collections::VecDeque;
use std::sync::{Mutex, OnceLock};
use std::time::Instant;

/// Maximum number of transitions kept in memory.
pub const CAPACITY: usize = 200;
const MAX_TARGET: usize = 48;
const MAX_DETAIL: usize = 120;

/// Transition category recorded in the ring buffer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[allow(dead_code)] // Command/Watch variants are read by upcoming dev-inspector and watch channels.
pub enum Kind {
    Command,
    Hook,
    State,
    Effect,
    Watch,
    Gate,
}

impl Kind {
    pub const fn label(self) -> &'static str {
        match self {
            Self::Command => "command",
            Self::Hook => "hook",
            Self::State => "state",
            Self::Effect => "effect",
            Self::Watch => "watch",
            Self::Gate => "gate",
        }
    }
}

/// One recorded transition.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    pub seq: u64,
    pub elapsed_ms: u64,
    pub kind: Kind,
    pub target: String,
    pub detail: String,
    pub repeats: u32,
}

#[derive(Debug, Default)]
pub(crate) struct Recorder {
    entries: VecDeque<Entry>,
    next_seq: u64,
}

impl Recorder {
    pub(crate) fn record_at(&mut self, elapsed_ms: u64, kind: Kind, target: &str, detail: &str) {
        let clean_target = sanitize(target, MAX_TARGET);
        let clean_detail = sanitize(detail, MAX_DETAIL);
        if let Some(last) = self.entries.back_mut()
            && last.kind == kind
            && last.target == clean_target
            && last.detail == clean_detail
        {
            last.elapsed_ms = elapsed_ms;
            last.repeats = last.repeats.saturating_add(1);
            return;
        }
        self.next_seq = self.next_seq.saturating_add(1);
        if self.entries.len() == CAPACITY {
            self.entries.pop_front();
        }
        self.entries.push_back(Entry {
            seq: self.next_seq,
            elapsed_ms,
            kind,
            target: clean_target,
            detail: clean_detail,
            repeats: 1,
        });
    }

    #[allow(dead_code)]
    pub(crate) fn entries(&self) -> Vec<Entry> {
        self.entries.iter().cloned().collect()
    }

    pub(crate) fn format_report(&self) -> String {
        let mut out = String::from("## Recent transitions\n");
        if self.entries.is_empty() {
            out.push_str("(none)");
            return out;
        }
        for (idx, entry) in self.entries.iter().enumerate() {
            if idx > 0 {
                out.push('\n');
            }
            let suffix = if entry.repeats > 1 {
                format!(" (x{})", entry.repeats)
            } else {
                String::new()
            };
            if entry.detail.is_empty() {
                out.push_str(&format!(
                    "#{} +{}ms [{}] {}{}",
                    entry.seq,
                    entry.elapsed_ms,
                    entry.kind.label(),
                    entry.target,
                    suffix
                ));
            } else {
                out.push_str(&format!(
                    "#{} +{}ms [{}] {}: {}{}",
                    entry.seq,
                    entry.elapsed_ms,
                    entry.kind.label(),
                    entry.target,
                    entry.detail,
                    suffix
                ));
            }
        }
        out
    }
}

/// Strips control characters/newlines and caps the string at `max_chars` characters.
fn sanitize(raw: &str, max_chars: usize) -> String {
    let mut out = String::new();
    let mut count = 0usize;
    let mut pending_space = false;
    for ch in raw.chars() {
        let cleaned = if ch.is_control() || ch == '\n' || ch == '\r' || ch == '\t' {
            ' '
        } else {
            ch
        };
        if cleaned == ' ' {
            if !out.is_empty() {
                pending_space = true;
            }
            continue;
        }
        if pending_space {
            if count >= max_chars {
                break;
            }
            out.push(' ');
            count += 1;
            pending_space = false;
        }
        if count >= max_chars {
            break;
        }
        out.push(cleaned);
        count += 1;
    }
    out
}

fn elapsed_ms() -> u64 {
    static START: OnceLock<Instant> = OnceLock::new();
    let start = START.get_or_init(Instant::now);
    u64::try_from(start.elapsed().as_millis()).unwrap_or(u64::MAX)
}

fn global() -> &'static Mutex<Recorder> {
    static RECORDER: OnceLock<Mutex<Recorder>> = OnceLock::new();
    RECORDER.get_or_init(|| Mutex::new(Recorder::default()))
}

/// Records a bounded transition in the global flight recorder.
pub fn record(kind: Kind, target: &str, detail: impl AsRef<str>) {
    let mut guard = global().lock().unwrap_or_else(|e| e.into_inner());
    guard.record_at(elapsed_ms(), kind, target, detail.as_ref());
}

/// Returns a snapshot of the recorded transitions, oldest first.
#[allow(dead_code)]
pub fn entries() -> Vec<Entry> {
    let guard = global().lock().unwrap_or_else(|e| e.into_inner());
    guard.entries()
}

/// Formats the recent transitions as a diagnostic report section.
pub fn format_report() -> String {
    let guard = global().lock().unwrap_or_else(|e| e.into_inner());
    guard.format_report()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ring_buffer_wraps_at_capacity_with_monotonic_seq() {
        let mut rec = Recorder::default();
        for i in 0..(CAPACITY + 25) {
            rec.record_at(i as u64, Kind::State, "tick", &format!("step {i}"));
        }
        let all = rec.entries();
        assert_eq!(all.len(), CAPACITY);
        assert_eq!(all.first().unwrap().seq, 26);
        assert_eq!(all.last().unwrap().seq, (CAPACITY + 25) as u64);
        for pair in all.windows(2) {
            assert_eq!(pair[1].seq, pair[0].seq + 1);
        }
    }

    #[test]
    fn truncates_target_and_detail_and_strips_control_chars() {
        let mut rec = Recorder::default();
        let long_target = "x".repeat(80);
        let long_detail = format!("line1\nline2\r\n\t\x00\x1b[31m{}\x7f", "y".repeat(160));
        rec.record_at(42, Kind::Gate, &long_target, &long_detail);
        let entry = rec.entries().pop().unwrap();
        assert_eq!(entry.target.chars().count(), MAX_TARGET);
        assert_eq!(entry.detail.chars().count(), MAX_DETAIL);
        assert!(!entry.detail.chars().any(|c| c.is_control()));
        assert!(entry.detail.starts_with("line1 line2 [31my"));

        // Multi-byte UTF-8 boundaries never panic when truncated.
        let mut rec_utf8 = Recorder::default();
        rec_utf8.record_at(1, Kind::Hook, &"🦀".repeat(60), &"⚡".repeat(150));
        let utf8_entry = rec_utf8.entries().pop().unwrap();
        assert_eq!(utf8_entry.target.chars().count(), MAX_TARGET);
        assert_eq!(utf8_entry.detail.chars().count(), MAX_DETAIL);
    }

    #[test]
    fn format_report_outputs_markdown_section() {
        let mut rec = Recorder::default();
        assert_eq!(rec.format_report(), "## Recent transitions\n(none)");
        rec.record_at(12, Kind::Command, "decide", "allow");
        rec.record_at(18, Kind::Effect, "respond_permission", "");
        rec.record_at(25, Kind::Effect, "respond_permission", "");
        let report = rec.format_report();
        assert_eq!(
            report,
            "## Recent transitions\n#1 +12ms [command] decide: allow\n#2 +25ms [effect] respond_permission (x2)"
        );
    }

    #[test]
    fn global_recorder_records_and_formats() {
        record(Kind::Watch, "flight-test", "ok\nnext");
        let list = entries();
        assert!(
            list.iter()
                .any(|e| e.kind == Kind::Watch && e.target == "flight-test" && e.detail == "ok next")
        );
        let report = format_report();
        assert!(report.starts_with("## Recent transitions\n"));
    }
}
