//! The local usage scan (U4): tokens from Claude Code's transcripts and Codex's session logs on
//! this computer, sessions Vults watched or not. Reads only files the agents wrote; nothing leaves.
//!
//! Claude Code writes one line per content block of a reply, each with the whole reply's usage:
//! a reply is counted once, by its message and request ids. Codex writes running totals
//! (`token_count`): a session adds what each total grew by since the one before it.

use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Tokens by kind. `input` is never cached: Codex's cached share is moved to `cache_read`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Tokens {
    pub input: u64,
    pub cache_read: u64,
    pub cache_write_5m: u64,
    pub cache_write_1h: u64,
    pub output: u64,
    /// Part of `output` the model spent thinking, where the agent says so.
    pub reasoning: u64,
}

impl Tokens {
    pub fn is_empty(&self) -> bool {
        *self == Tokens::default()
    }
}

/// One reply's usage, as read.
#[derive(Debug, Clone, PartialEq)]
pub struct Record {
    pub at_ms: i64,
    pub provider: &'static str,
    pub model: String,
    /// What makes the reply unique across files (a resumed session copies its history).
    pub key: Option<String>,
    pub tokens: Tokens,
    /// A cost the agent wrote itself, in US dollars.
    pub cost: Option<f64>,
}

fn n(v: &Value) -> u64 {
    v.as_u64().unwrap_or(0)
}

/// Milliseconds since the epoch of an RFC 3339 UTC time (`2026-11-26T18:24:36.507Z`); none for
/// anything else.
pub fn time_ms(s: &str) -> Option<i64> {
    let s = s.strip_suffix('Z')?;
    let (date, time) = s.split_once('T')?;
    let mut d = date.split('-').map(|p| p.parse::<i64>().ok());
    let (y, m, day) = (d.next()??, d.next()??, d.next()??);
    let (hms, frac) = time.split_once('.').unwrap_or((time, "0"));
    let mut t = hms.split(':').map(|p| p.parse::<i64>().ok());
    let (h, min, sec) = (t.next()??, t.next()??, t.next()??);
    if !(1..=12).contains(&m) || !(1..=31).contains(&day) || h > 23 || min > 59 || sec > 60 {
        return None;
    }
    let ms: i64 = format!("{:0<3}", frac.get(..3.min(frac.len()))?).parse().ok()?;
    // Days from the civil date (Howard Hinnant's algorithm).
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;
    Some(((days * 24 + h) * 60 + min) * 60_000 + sec * 1000 + ms)
}

/// A line of a Claude Code transcript: an assistant reply with its usage, or nothing.
pub fn claude_line(line: &str) -> Option<Record> {
    if !line.contains("\"usage\"") {
        return None;
    }
    let j: Value = serde_json::from_str(line).ok()?;
    if j["type"] != "assistant" {
        return None;
    }
    let m = &j["message"];
    let u = &m["usage"];
    let model = m["model"].as_str()?;
    // The CLI's own placeholder for a reply it made up (an interruption), never a model's.
    if model.starts_with('<') {
        return None;
    }
    let write = n(&u["cache_creation_input_tokens"]);
    let (w5, w1) = match (
        u["cache_creation"]["ephemeral_5m_input_tokens"].as_u64(),
        u["cache_creation"]["ephemeral_1h_input_tokens"].as_u64(),
    ) {
        (Some(a), Some(b)) if a + b == write => (a, b),
        // No split: priced as the 5-minute write, the cheaper one.
        _ => (write, 0),
    };
    let tokens = Tokens {
        input: n(&u["input_tokens"]),
        cache_read: n(&u["cache_read_input_tokens"]),
        cache_write_5m: w5,
        cache_write_1h: w1,
        output: n(&u["output_tokens"]),
        reasoning: n(&u["output_tokens_details"]["thinking_tokens"]),
    };
    if tokens.is_empty() {
        return None;
    }
    let key = match (m["id"].as_str(), j["requestId"].as_str()) {
        (Some(id), Some(req)) => Some(format!("claude:{id}:{req}")),
        (Some(id), None) => Some(format!("claude:{id}")),
        _ => None,
    };
    Some(Record {
        at_ms: time_ms(j["timestamp"].as_str()?)?,
        provider: "claude",
        model: model.to_string(),
        key,
        tokens,
        cost: j["costUSD"].as_f64().filter(|c| c.is_finite() && *c >= 0.0),
    })
}

/// Where a Codex session log was left: its model and the last running total.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct CodexState {
    pub model: String,
    pub total: Tokens,
}

fn codex_total(v: &Value) -> Tokens {
    let input = n(&v["input_tokens"]);
    let cached = n(&v["cached_input_tokens"]).min(input);
    Tokens {
        input: input - cached,
        cache_read: cached,
        cache_write_5m: n(&v["cache_write_input_tokens"]),
        cache_write_1h: 0,
        output: n(&v["output_tokens"]),
        reasoning: n(&v["reasoning_output_tokens"]),
    }
}

/// A line of a Codex session log: the model it switched to (kept in `state`), or a running total
/// that grew, as what it grew by.
pub fn codex_line(line: &str, state: &mut CodexState) -> Option<Record> {
    if !line.contains("\"turn_context\"") && !line.contains("\"token_count\"") {
        return None;
    }
    let j: Value = serde_json::from_str(line).ok()?;
    let p = &j["payload"];
    if j["type"] == "turn_context" {
        if let Some(model) = p["model"].as_str() {
            state.model = model.to_string();
        }
        return None;
    }
    if p["type"] != "token_count" {
        return None;
    }
    let total = codex_total(&p["info"]["total_token_usage"]);
    if total.is_empty() {
        return None;
    }
    let was = state.total;
    // A total that went back is a new count (a compacted or restarted session): it starts over.
    let grew = |a: u64, b: u64| a.saturating_sub(b);
    let delta = if total.input + total.cache_read < was.input + was.cache_read {
        total
    } else {
        Tokens {
            input: grew(total.input, was.input),
            cache_read: grew(total.cache_read, was.cache_read),
            cache_write_5m: grew(total.cache_write_5m, was.cache_write_5m),
            cache_write_1h: 0,
            output: grew(total.output, was.output),
            reasoning: grew(total.reasoning, was.reasoning),
        }
    };
    state.total = total;
    if delta.is_empty() {
        return None;
    }
    Some(Record {
        at_ms: time_ms(j["timestamp"].as_str()?)?,
        provider: "codex",
        model: if state.model.is_empty() {
            "codex".into()
        } else {
            state.model.clone()
        },
        key: None,
        tokens: delta,
        cost: None,
    })
}

/// The most read from one file in one pass: a huge log is read over several passes.
pub const CHUNK: u64 = 8 * 1024 * 1024;

/// The whole lines added to `path` after `offset`, and the offset after the last one. A line still
/// being written (no newline yet) waits for the next pass. A file shorter than `offset` was
/// replaced: it is read from the start.
pub fn new_lines(path: &Path, offset: u64) -> std::io::Result<(Vec<String>, u64)> {
    new_lines_within(path, offset, CHUNK)
}

/// [`new_lines`], taking at most `chunk` bytes.
pub fn new_lines_within(path: &Path, offset: u64, chunk: u64) -> std::io::Result<(Vec<String>, u64)> {
    let mut file = std::fs::File::open(path)?;
    let len = file.metadata()?.len();
    let from = if len < offset { 0 } else { offset };
    if len == from {
        return Ok((Vec::new(), from));
    }
    file.seek(SeekFrom::Start(from))?;
    let mut buf = Vec::new();
    file.take(chunk).read_to_end(&mut buf)?;
    let Some(end) = buf.iter().rposition(|b| *b == b'\n') else {
        // One line longer than a chunk is no usage line: skipped whole.
        return Ok((
            Vec::new(),
            if buf.len() as u64 == chunk {
                from + chunk
            } else {
                from
            },
        ));
    };
    let lines = String::from_utf8_lossy(&buf[..end])
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(str::to_owned)
        .collect();
    Ok((lines, from + end as u64 + 1))
}

/// Whose log a file is: how its lines are read.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Claude,
    Codex,
}

/// The logs of one machine's agents: Claude Code's transcripts and Codex's sessions, where
/// `dirs` says their folders are. The app reads this computer's; the bridge a distro's.
pub fn machine_logs(dirs: &crate::Dirs) -> Vec<(Kind, PathBuf)> {
    let (claude, codex) = roots(dirs);
    let mut out: Vec<(Kind, PathBuf)> = logs(&claude, 3).into_iter().map(|p| (Kind::Claude, p)).collect();
    out.extend(logs(&codex, 4).into_iter().map(|p| (Kind::Codex, p)));
    out
}

/// Where the two agents keep their logs.
pub fn roots(dirs: &crate::Dirs) -> (PathBuf, PathBuf) {
    (
        dirs.agent("CLAUDE_CONFIG_DIR", ".claude").join("projects"),
        crate::codex_home(dirs).join("sessions"),
    )
}

/// What one [`step`] read.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Step {
    pub records: Vec<Record>,
    /// Where the next step starts. The same as the offset asked: nothing new.
    pub next: u64,
    /// What a Codex log carries between steps ([`CodexState`], as JSON); empty for Claude's.
    pub state: String,
}

/// Reads a log from `offset`: at most one [`CHUNK`] and `most` replies, whichever ends first.
/// The one reader of a log, for this computer and for a distro: only the usage fields leave it.
pub fn step(kind: Kind, path: &Path, offset: u64, state: &str, most: usize) -> std::io::Result<Step> {
    let mut file = std::fs::File::open(path)?;
    let len = file.metadata()?.len();
    // A file shorter than before was replaced: read from its start, its old state is no good.
    let (from, state) = if len < offset { (0, "") } else { (offset, state) };
    let unread = |next| Step {
        records: Vec::new(),
        next,
        state: state.to_owned(),
    };
    if len == from {
        return Ok(unread(from));
    }
    file.seek(SeekFrom::Start(from))?;
    let mut buf = Vec::new();
    file.take(CHUNK).read_to_end(&mut buf)?;
    let Some(end) = buf.iter().rposition(|b| *b == b'\n') else {
        // One line longer than a chunk is no usage line: skipped whole.
        return Ok(unread(if buf.len() as u64 == CHUNK {
            from + CHUNK
        } else {
            from
        }));
    };
    let mut codex: CodexState = serde_json::from_str(state).unwrap_or_default();
    let mut records = Vec::new();
    let mut read = 0;
    for line in buf[..=end].split_inclusive(|b| *b == b'\n') {
        if records.len() >= most {
            break;
        }
        read += line.len();
        let line = String::from_utf8_lossy(line);
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        records.extend(match kind {
            Kind::Claude => claude_line(line),
            Kind::Codex => codex_line(line, &mut codex),
        });
    }
    Ok(Step {
        records,
        next: from + read as u64,
        state: match kind {
            Kind::Claude => String::new(),
            Kind::Codex => serde_json::to_string(&codex).unwrap_or_default(),
        },
    })
}

/// The `.jsonl` files under `root`, at most `depth` folders down, never through a link.
pub fn logs(root: &Path, depth: usize) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let mut walk = vec![(root.to_path_buf(), 0)];
    while let Some((dir, d)) = walk.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for e in entries.flatten() {
            let Ok(kind) = e.file_type() else { continue };
            let path = e.path();
            if kind.is_dir() && d < depth {
                walk.push((path, d + 1));
            } else if kind.is_file() && path.extension().is_some_and(|x| x == "jsonl") {
                out.push(path);
            }
        }
    }
    out.sort();
    out
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn times_are_read_in_utc_milliseconds() {
        assert_eq!(time_ms("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(time_ms("2026-11-26T18:24:36.507Z"), Some(1_795_717_476_507));
        assert_eq!(time_ms("2000-03-01T00:00:00.5Z"), Some(951_868_800_500));
        assert_eq!(time_ms("2026-11-26 18:24:36Z"), None);
        assert_eq!(time_ms("2026-13-01T00:00:00Z"), None);
    }

    #[test]
    fn a_claude_reply_with_its_cache_split_and_key() {
        let line = r#"{"type":"assistant","timestamp":"2026-11-26T18:24:36.507Z","requestId":"req_1","message":{"id":"msg_1","model":"claude-opus-5-5","usage":{"input_tokens":2,"cache_creation_input_tokens":21655,"cache_read_input_tokens":29304,"output_tokens":364,"output_tokens_details":{"thinking_tokens":113},"cache_creation":{"ephemeral_1h_input_tokens":21655,"ephemeral_5m_input_tokens":0}}}}"#;
        let r = claude_line(line).unwrap();
        assert_eq!(r.key.as_deref(), Some("claude:msg_1:req_1"));
        assert_eq!(
            r.tokens,
            Tokens {
                input: 2,
                cache_read: 29304,
                cache_write_5m: 0,
                cache_write_1h: 21655,
                output: 364,
                reasoning: 113
            }
        );
        assert_eq!(r.model, "claude-opus-5-5");
        assert!(claude_line(r#"{"type":"user","message":{"usage":{}}}"#).is_none());
        let synthetic = line.replace("claude-opus-5-5", "<synthetic>");
        assert!(claude_line(&synthetic).is_none());
        let no_split = r#"{"type":"assistant","timestamp":"2026-11-26T18:24:36Z","message":{"id":"m","model":"x","usage":{"cache_creation_input_tokens":10}}}"#;
        assert_eq!(claude_line(no_split).unwrap().tokens.cache_write_5m, 10);
    }

    #[test]
    fn codex_counts_what_each_total_grew_by_with_its_model() {
        let mut s = CodexState::default();
        let ctx = r#"{"type":"turn_context","payload":{"model":"gpt-6.2-astra"}}"#;
        let tc = |input: u64, cached: u64, out: u64| {
            format!(
                r#"{{"timestamp":"2026-11-18T16:33:34.553Z","type":"event_msg","payload":{{"type":"token_count","info":{{"total_token_usage":{{"input_tokens":{input},"cached_input_tokens":{cached},"output_tokens":{out},"reasoning_output_tokens":0}}}}}}}}"#
            )
        };
        assert!(codex_line(ctx, &mut s).is_none());
        let a = codex_line(&tc(20699, 14592, 139), &mut s).unwrap();
        assert_eq!(
            (a.tokens.input, a.tokens.cache_read, a.tokens.output),
            (6107, 14592, 139)
        );
        assert_eq!(a.model, "gpt-6.2-astra");
        let b = codex_line(&tc(43412, 35200, 277), &mut s).unwrap();
        assert_eq!(
            (b.tokens.input, b.tokens.cache_read, b.tokens.output),
            (2105, 20608, 138)
        );
        assert!(
            codex_line(&tc(43412, 35200, 277), &mut s).is_none(),
            "the same total again adds nothing"
        );
        let reset = codex_line(&tc(100, 0, 1), &mut s).unwrap();
        assert_eq!(reset.tokens.input, 100, "a total that went back starts over");
    }

    fn reply(id: &str) -> String {
        format!(
            r#"{{"type":"assistant","timestamp":"2026-11-26T18:24:36Z","requestId":"r","message":{{"id":"{id}","model":"m","usage":{{"input_tokens":3,"output_tokens":1}}}}}}"#
        )
    }

    #[test]
    fn a_step_stops_at_its_count_and_goes_on_from_there() {
        let dir = std::env::temp_dir().join(format!("vults-usage-step-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("a.jsonl");
        let text = format!(
            "{}\nnot json\n\n{}\n{}\n{}",
            reply("a"),
            reply("b"),
            reply("c"),
            reply("d")
        );
        std::fs::write(&f, &text).unwrap();
        let first = step(Kind::Claude, &f, 0, "", 2).unwrap();
        assert_eq!(first.records.len(), 2);
        assert_eq!(first.records[1].key.as_deref(), Some("claude:b:r"));
        let second = step(Kind::Claude, &f, first.next, &first.state, 2).unwrap();
        assert_eq!(second.records.len(), 1, "the last line has no end yet");
        let whole = text.len() - reply("d").len();
        assert_eq!(second.next, whole as u64);
        let third = step(Kind::Claude, &f, second.next, "", 2).unwrap();
        assert_eq!((third.records.len(), third.next), (0, second.next), "nothing new");
        // Replaced by a shorter file: from its start, the kept state dropped.
        std::fs::write(&f, format!("{}\n", reply("z"))).unwrap();
        let again = step(Kind::Claude, &f, second.next, "", 9).unwrap();
        assert_eq!(again.records[0].key.as_deref(), Some("claude:z:r"));

        // Codex: the running total is carried from one step to the next.
        let tc = |input: u64| {
            format!(
                r#"{{"timestamp":"2026-11-18T16:33:34.553Z","type":"event_msg","payload":{{"type":"token_count","info":{{"total_token_usage":{{"input_tokens":{input},"output_tokens":1}}}}}}}}"#
            )
        };
        let c = dir.join("c.jsonl");
        std::fs::write(&c, format!("{}\n{}\n", tc(10), tc(25))).unwrap();
        let one = step(Kind::Codex, &c, 0, "", 1).unwrap();
        assert_eq!(one.records[0].tokens.input, 10);
        let two = step(Kind::Codex, &c, one.next, &one.state, 5).unwrap();
        assert_eq!(two.records[0].tokens.input, 15, "what the total grew by");
        std::fs::write(&c, format!("{}\n", tc(4))).unwrap();
        let fresh = step(Kind::Codex, &c, two.next, &two.state, 5).unwrap();
        assert_eq!(fresh.records[0].tokens.input, 4, "a replaced log starts over");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn only_whole_lines_are_read_and_a_replaced_file_starts_over() {
        let dir = std::env::temp_dir().join(format!("vults-usage-scan-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("a.jsonl");
        std::fs::write(&f, "one\ntwo\nthr").unwrap();
        let (lines, at) = new_lines(&f, 0).unwrap();
        assert_eq!(lines, ["one", "two"]);
        assert_eq!(at, 8);
        std::fs::write(&f, "one\ntwo\nthree\n").unwrap();
        let (lines, at) = new_lines(&f, at).unwrap();
        assert_eq!((lines, at), (vec!["three".to_string()], 14));
        std::fs::write(&f, "new\n").unwrap();
        assert_eq!(new_lines(&f, 14).unwrap().0, ["new"]);
        std::fs::create_dir_all(dir.join("p/q")).unwrap();
        std::fs::write(dir.join("p/q/b.jsonl"), "").unwrap();
        std::fs::write(dir.join("p/c.txt"), "").unwrap();
        assert_eq!(logs(&dir, 2).len(), 2);
        assert_eq!(logs(&dir, 0).len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
