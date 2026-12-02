//! The local usage scan's readers of agents that keep their replies in SQLite: OpenCode's one
//! database and Antigravity's one per conversation. Opened read-only; only token counts, models
//! and times are read, never what was said.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use rusqlite::OptionalExtension;
use serde_json::Value;

use crate::usage_scan::{Record, Tokens};

/// The most OpenCode replies one read takes: a large history spreads over passes.
pub const OPENCODE_BATCH: usize = 5000;

/// The databases of a machine's agents: OpenCode's (it may not exist), and one per Antigravity
/// conversation that does, in order. `data_home` is where OpenCode keeps its data
/// (`XDG_DATA_HOME`). Opens none.
pub fn machine_databases(dirs: &crate::Dirs, data_home: &Path) -> (PathBuf, Vec<PathBuf>) {
    let opencode = data_home.join("opencode").join("opencode.db");
    let mut antigravity: Vec<PathBuf> = std::fs::read_dir(antigravity_conversations(dirs))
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

/// The folder of Antigravity's conversations, one database each.
pub fn antigravity_conversations(dirs: &crate::Dirs) -> PathBuf {
    dirs.home()
        .join(".gemini")
        .join("antigravity-cli")
        .join("conversations")
}

/// OpenCode's assistant replies updated at or after `since` (milliseconds), the completed ones as
/// records, and where the next read starts; at most `limit` rows a read. A reply still streaming
/// is counted once it completes: completing updates its row again. Rows at the watermark itself
/// are read again next time; the store counts each reply once by its key.
pub fn opencode(db: &Path, since: u64, limit: usize) -> Result<(Vec<Record>, u64), String> {
    let conn = crate::metrics::database(db).ok_or("OpenCode's database can't be opened")?;
    let mut stmt = conn
        .prepare(
            "SELECT id, time_updated, json_extract(data, '$.time.completed'),
                    json_extract(data, '$.model.id'), json_extract(data, '$.model.providerID'),
                    json_extract(data, '$.tokens'), json_extract(data, '$.cost')
             FROM session_message
             WHERE type = 'assistant' AND time_updated >= ?1
             ORDER BY time_updated LIMIT ?2",
        )
        .map_err(|e| e.to_string())?;
    let since_sql = i64::try_from(since).unwrap_or(i64::MAX);
    let rows = stmt
        .query_map(rusqlite::params![since_sql, limit as i64], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, Option<i64>>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, Option<String>>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, Option<f64>>(6)?,
            ))
        })
        .map_err(|e| e.to_string())?;
    let mut records = Vec::new();
    let (mut next, mut count) = (since, 0);
    for row in rows {
        let (id, updated, completed, model, provider, tokens, cost) = row.map_err(|e| e.to_string())?;
        count += 1;
        next = next.max(u64::try_from(updated).unwrap_or(0));
        let (Some(at_ms), Some(model)) = (completed, model) else {
            continue;
        };
        let t: Value = tokens
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default();
        let n = |v: &Value| v.as_u64().unwrap_or(0);
        let reasoning = n(&t["reasoning"]);
        let tokens = Tokens {
            input: n(&t["input"]),
            cache_read: n(&t["cache"]["read"]),
            cache_write_5m: n(&t["cache"]["write"]),
            cache_write_1h: 0,
            // Vults counts thinking as part of output; OpenCode keeps them apart.
            output: n(&t["output"]) + reasoning,
            reasoning,
        };
        if tokens.is_empty() {
            continue;
        }
        records.push(Record {
            at_ms,
            provider: "opencode",
            // OpenCode's own notation: the provider tells which vendor prices the model.
            model: match provider.filter(|p| !p.is_empty()) {
                Some(p) => format!("{p}/{model}"),
                None => model,
            },
            key: Some(format!("opencode:{id}")),
            tokens,
            cost: cost.filter(|c| c.is_finite() && *c >= 0.0),
        });
    }
    // A full batch all at one time would never move on.
    if count == limit && next == since {
        next += 1;
    }
    Ok((records, next))
}

/// When a SQLite database last changed, in milliseconds: its write-ahead log counts too, since a
/// write lands there before the file itself.
pub fn modified_ms(db: &Path) -> Option<u64> {
    let mut wal = db.as_os_str().to_owned();
    wal.push("-wal");
    [db.as_os_str(), wal.as_os_str()]
        .into_iter()
        .filter_map(|p| std::fs::metadata(p).ok()?.modified().ok())
        .max()
        .and_then(|t| t.duration_since(SystemTime::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
}

/// The usage in one Antigravity conversation, when it changed since `last` (its modification time
/// at the last read, in milliseconds): its records and its modification time now. `None` when
/// nothing changed.
pub fn antigravity(db: &Path, last: u64) -> Result<Option<(Vec<Record>, u64)>, String> {
    let modified = modified_ms(db).ok_or("Antigravity's conversation is gone")?;
    if modified == last {
        return Ok(None);
    }
    let conn = crate::metrics::database(db).ok_or("Antigravity's conversation can't be opened")?;
    let mut stmt = conn
        .prepare("SELECT data FROM gen_metadata ORDER BY idx")
        .map_err(|e| e.to_string())?;
    let blobs = stmt
        .query_map([], |r| r.get::<_, Option<Vec<u8>>>(0))
        .map_err(|e| e.to_string())?;
    let mut step = conn
        .prepare("SELECT metadata FROM steps WHERE idx = ?1")
        .map_err(|e| e.to_string())?;
    let now_ms = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64);
    let mut time_of = |i: i64| {
        step.query_row([i], |r| r.get::<_, Option<Vec<u8>>>(0))
            .optional()
            .ok()
            .flatten()
            .flatten()
            .and_then(|m| step_time_ms(&m, now_ms))
    };
    // A generation whose step isn't there takes the time of the one before it, or of the
    // conversation's first step: data in the conversation itself, so a resumed conversation read
    // again puts it in the same hour, never in the hour it was resumed (the store's seen table may
    // have pruned that reply by then and would count it twice).
    let first_step: Option<i64> = conn
        .query_row("SELECT MIN(idx) FROM steps", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    let mut previous = first_step.and_then(&mut time_of).unwrap_or(modified);
    let mut seen = HashSet::new();
    let mut records = Vec::new();
    for blob in blobs {
        let Some(blob) = blob.map_err(|e| e.to_string())? else {
            continue;
        };
        let Some(g) = generation(&blob) else { continue };
        if !seen.insert(g.request_id.clone()) {
            continue;
        }
        let at_ms = g.last_step.and_then(&mut time_of).unwrap_or(previous);
        previous = at_ms;
        records.push(Record {
            at_ms: i64::try_from(at_ms).unwrap_or(i64::MAX),
            provider: "antigravity",
            model: g.model,
            key: Some(format!("antigravity:{}", g.request_id)),
            tokens: g.tokens,
            cost: None,
        });
    }
    Ok(Some((records, modified)))
}

/// One generation (a model call) of an Antigravity conversation.
#[derive(Debug, PartialEq)]
struct Generation {
    request_id: String,
    model: String,
    last_step: Option<i64>,
    tokens: Tokens,
}

/// A `gen_metadata` row: field 1 is the generation; in it 4 the usage, 19 the model id, 21 its
/// display name, 20 key/value pairs (1, 2) with `request_id` and `last_step_index`.
fn generation(data: &[u8]) -> Option<Generation> {
    let g = wire::bytes(data, 1)?;
    let usage = wire::bytes(g, 4)?;
    let u = |field| wire::varint(usage, field).unwrap_or(0);
    let output = u(3);
    let tokens = Tokens {
        input: u(2),
        cache_read: u(5),
        cache_write_5m: 0,
        cache_write_1h: 0,
        // Output includes the thinking (field 9) already.
        output,
        reasoning: u(9).min(output),
    };
    if tokens.is_empty() {
        return None;
    }
    let text = |b: &[u8]| String::from_utf8(b.to_vec()).ok().filter(|s| !s.is_empty());
    let model = wire::bytes(g, 19)
        .and_then(text)
        .or_else(|| wire::bytes(g, 21).and_then(text))?;
    let (mut request_id, mut last_step) = (None, None);
    for (field, value) in wire::fields(g) {
        let (20, wire::Value::Bytes(pair)) = (field, value) else {
            continue;
        };
        let (Some(key), Some(value)) = (wire::bytes(pair, 1), wire::bytes(pair, 2)) else {
            continue;
        };
        match key {
            b"request_id" => request_id = text(value),
            b"last_step_index" => {
                last_step = std::str::from_utf8(value).ok().and_then(|v| v.parse().ok());
            }
            _ => {}
        }
    }
    Some(Generation {
        request_id: request_id?,
        model,
        last_step,
        tokens,
    })
}

/// A step's creation time: its metadata's field 1 is a timestamp (1 seconds, 2 nanoseconds).
/// One that overflows or lies more than a day past `now_ms` is no time: the varints come from a
/// file Vults doesn't control.
fn step_time_ms(metadata: &[u8], now_ms: u64) -> Option<u64> {
    let at = wire::bytes(metadata, 1)?;
    let seconds = wire::varint(at, 1)?;
    let nanos = wire::varint(at, 2).unwrap_or(0).min(999_999_999);
    seconds
        .checked_mul(1000)?
        .checked_add(nanos / 1_000_000)
        .filter(|ms| *ms <= now_ms.saturating_add(86_400_000))
}

/// The protobuf wire format, as much as reading Antigravity's metadata takes: varints and
/// length-delimited fields, the fixed ones skipped. Anything malformed ends the message there.
mod wire {
    #[derive(Debug, Clone, Copy, PartialEq)]
    pub enum Value<'a> {
        Varint(u64),
        Bytes(&'a [u8]),
        /// A fixed 32- or 64-bit field, not read.
        Fixed,
    }

    fn varint_at(buf: &[u8], at: &mut usize) -> Option<u64> {
        let mut value = 0u64;
        for shift in (0..64).step_by(7) {
            let byte = *buf.get(*at)?;
            *at += 1;
            value |= u64::from(byte & 0x7f) << shift;
            if byte < 0x80 {
                return Some(value);
            }
        }
        None
    }

    /// The fields of a message, in order.
    pub fn fields(buf: &[u8]) -> impl Iterator<Item = (u64, Value<'_>)> {
        let mut at = 0;
        std::iter::from_fn(move || {
            if at >= buf.len() {
                return None;
            }
            let tag = varint_at(buf, &mut at)?;
            let value = match tag & 7 {
                0 => Value::Varint(varint_at(buf, &mut at)?),
                2 => {
                    let len = usize::try_from(varint_at(buf, &mut at)?).ok()?;
                    let end = at.checked_add(len).filter(|end| *end <= buf.len())?;
                    let bytes = &buf[at..end];
                    at = end;
                    Value::Bytes(bytes)
                }
                1 | 5 => {
                    let len = if tag & 7 == 1 { 8 } else { 4 };
                    at = at.checked_add(len).filter(|end| *end <= buf.len())?;
                    Value::Fixed
                }
                // Groups (3, 4) are long deprecated and nothing here uses them.
                _ => return None,
            };
            Some((tag >> 3, value))
        })
    }

    /// The first length-delimited `field`.
    pub fn bytes(buf: &[u8], field: u64) -> Option<&[u8]> {
        fields(buf).find_map(|(f, v)| match v {
            Value::Bytes(b) if f == field => Some(b),
            _ => None,
        })
    }

    /// The first varint `field`.
    pub fn varint(buf: &[u8], field: u64) -> Option<u64> {
        fields(buf).find_map(|(f, v)| match v {
            Value::Varint(n) if f == field => Some(n),
            _ => None,
        })
    }

    #[cfg(test)]
    pub mod write {
        pub fn varint(mut n: u64, out: &mut Vec<u8>) {
            while n >= 0x80 {
                out.push((n as u8) | 0x80);
                n >>= 7;
            }
            out.push(n as u8);
        }
        pub fn int(field: u64, n: u64) -> Vec<u8> {
            let mut out = Vec::new();
            varint(field << 3, &mut out);
            varint(n, &mut out);
            out
        }
        pub fn bytes(field: u64, b: &[u8]) -> Vec<u8> {
            let mut out = Vec::new();
            varint((field << 3) | 2, &mut out);
            varint(b.len() as u64, &mut out);
            out.extend_from_slice(b);
            out
        }
    }

    #[cfg(test)]
    mod tests {
        #![allow(clippy::unwrap_used)]
        use super::write::{bytes as b, int};
        use super::*;

        #[test]
        fn varints_and_length_delimited_fields_are_read_and_the_rest_skipped() {
            let mut msg = int(1, 300);
            // A fixed64 and a fixed32 field, skipped.
            msg.extend([(2 << 3) | 1, 1, 2, 3, 4, 5, 6, 7, 8]);
            msg.extend([(3 << 3) | 5, 1, 2, 3, 4]);
            msg.extend(b(4, b"hi"));
            msg.extend(int(5, u64::MAX));
            assert_eq!(varint(&msg, 1), Some(300));
            assert_eq!(bytes(&msg, 4), Some(&b"hi"[..]));
            assert_eq!(varint(&msg, 5), Some(u64::MAX));
            assert_eq!(fields(&msg).count(), 5);
            assert_eq!(varint(&msg, 9), None);
        }

        #[test]
        fn a_malformed_message_ends_where_it_breaks() {
            let mut msg = int(1, 7);
            // A length past the end.
            msg.extend([(2 << 3) | 2, 50, 1]);
            assert_eq!(fields(&msg).count(), 1);
            assert_eq!(bytes(&msg, 2), None);
            // A varint that never ends.
            assert_eq!(fields(&[8, 0xff, 0xff]).count(), 0);
            // A group.
            assert_eq!(fields(&[(1 << 3) | 3]).count(), 0);
            assert_eq!(fields(&[]).count(), 0);
        }
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::wire::write::{bytes as b, int};
    use super::*;
    use rusqlite::Connection;

    fn temp(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-usage-db-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn opencode_db(path: &Path) -> Connection {
        let db = Connection::open(path).unwrap();
        db.execute_batch(
            "CREATE TABLE session_message (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, type TEXT NOT NULL,
             seq INTEGER NOT NULL, time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL, data TEXT NOT NULL)",
        )
        .unwrap();
        db
    }

    fn reply(db: &Connection, id: &str, updated: i64, data: &Value) {
        db.execute(
            "INSERT OR REPLACE INTO session_message VALUES (?1, 's', 'assistant', 1, 1, ?2, ?3)",
            rusqlite::params![id, updated, data.to_string()],
        )
        .unwrap();
    }

    #[test]
    fn opencode_counts_completed_replies_from_its_watermark() {
        let dir = temp("opencode");
        let path = dir.join("opencode.db");
        let db = opencode_db(&path);
        let done = serde_json::json!({"time":{"created":1000,"completed":2000},
            "model":{"id":"big-pickle","providerID":"opencode"},"cost":0.5,
            "tokens":{"input":205,"output":22,"reasoning":7,"cache":{"read":11264,"write":3}}});
        reply(&db, "m1", 2000, &done);
        // Still streaming: no completion yet.
        reply(
            &db,
            "m2",
            2100,
            &serde_json::json!({"time":{"created":2050},
            "model":{"id":"big-pickle","providerID":"opencode"},"tokens":{"input":5,"output":0}}),
        );
        db.execute(
            "INSERT INTO session_message VALUES ('u1', 's', 'user', 0, 1, 2200, '{}')",
            [],
        )
        .unwrap();

        let (records, next) = opencode(&path, 0, OPENCODE_BATCH).unwrap();
        assert_eq!(next, 2100);
        assert_eq!(records.len(), 1);
        let r = &records[0];
        assert_eq!(r.at_ms, 2000);
        assert_eq!(r.provider, "opencode");
        assert_eq!(r.model, "opencode/big-pickle");
        assert_eq!(r.key.as_deref(), Some("opencode:m1"));
        assert_eq!(r.cost, Some(0.5));
        assert_eq!(
            r.tokens,
            Tokens {
                input: 205,
                cache_read: 11264,
                cache_write_5m: 3,
                cache_write_1h: 0,
                output: 29,
                reasoning: 7
            }
        );

        // From the watermark only the streaming reply is read again, still not counted.
        assert!(opencode(&path, next, OPENCODE_BATCH).unwrap().0.is_empty());
        // It completes: its row is updated, and the next read counts it.
        reply(
            &db,
            "m2",
            2600,
            &serde_json::json!({"time":{"created":2050,"completed":2600},
            "model":{"id":"claude-sonnet-5","providerID":"anthropic"},"cost":0,
            "tokens":{"input":5,"output":1,"reasoning":0,"cache":{"read":0,"write":0}}}),
        );
        let (records, next) = opencode(&path, next, OPENCODE_BATCH).unwrap();
        assert_eq!(next, 2600);
        assert_eq!(records.len(), 1);
        assert_eq!(records[0].model, "anthropic/claude-sonnet-5");
        assert_eq!(records[0].key.as_deref(), Some("opencode:m2"));
        drop(db);
        assert!(opencode(&dir.join("missing.db"), 0, OPENCODE_BATCH).is_err());
        // A smaller batch stops at its limit and goes on from there.
        let (first, at) = opencode(&path, 0, 1).unwrap();
        assert_eq!((first.len(), at), (1, 2000));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn opencode_reads_its_database_without_writing_it() {
        let dir = temp("opencode-ro");
        let path = dir.join("opencode.db");
        drop(opencode_db(&path));
        let conn = crate::metrics::database(&path).unwrap();
        assert!(conn.execute("DELETE FROM session_message", []).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A `gen_metadata` blob as Antigravity writes it.
    fn gen_blob(
        request: &str,
        model: &str,
        last_step: &str,
        input: u64,
        output: u64,
        cached: u64,
        thinking: u64,
    ) -> Vec<u8> {
        let mut usage = int(2, input);
        usage.extend(int(3, output));
        usage.extend(int(5, cached));
        usage.extend(int(9, thinking));
        usage.extend(int(10, output - thinking));
        let pair = |k: &str, v: &str| {
            let mut p = b(1, k.as_bytes());
            p.extend(b(2, v.as_bytes()));
            b(20, &p)
        };
        let mut g = b(2, b"prompt text that is never read");
        g.extend(b(4, &usage));
        g.extend(b(19, model.as_bytes()));
        g.extend(pair("trajectory_source", "CORTEX_TRAJECTORY_SOURCE_CLI"));
        g.extend(pair("request_id", request));
        g.extend(pair("last_step_index", last_step));
        g.extend(b(21, b"Gemini 4 Neon (Medium)"));
        let mut data = int(2, 1);
        data.extend(b(1, &g));
        data
    }

    fn step_metadata(seconds: u64, nanos: u64) -> Vec<u8> {
        let mut at = int(1, seconds);
        at.extend(int(2, nanos));
        let mut m = b(1, &at);
        m.extend(int(3, 2));
        m
    }

    #[test]
    fn an_antigravity_generation_is_read_from_its_protobuf() {
        let g = generation(&gen_blob("r-12", "gemini-4-neon", "51", 7139, 7110, 190_671, 58)).unwrap();
        assert_eq!(
            g,
            Generation {
                request_id: "r-12".into(),
                model: "gemini-4-neon".into(),
                last_step: Some(51),
                tokens: Tokens {
                    input: 7139,
                    cache_read: 190_671,
                    cache_write_5m: 0,
                    cache_write_1h: 0,
                    output: 7110,
                    reasoning: 58
                }
            }
        );
        let now = 1_796_100_000_000;
        assert_eq!(
            step_time_ms(&step_metadata(1_796_043_766, 993_708_900), now),
            Some(1_796_043_766_993)
        );
        // Malformed: an overflow, a time far past now, nanoseconds out of range.
        assert_eq!(step_time_ms(&step_metadata(u64::MAX, 0), now), None);
        assert_eq!(step_time_ms(&step_metadata(1_900_000_000, 0), now), None);
        assert_eq!(
            step_time_ms(&step_metadata(1_796_043_766, u64::MAX), now),
            Some(1_796_043_766_999)
        );
        assert!(generation(b"\x08\x01").is_none());
        assert!(
            generation(&gen_blob("r", "m", "1", 0, 0, 0, 0)).is_none(),
            "no usage, no record"
        );
    }

    #[test]
    fn antigravity_reads_a_changed_conversation_once_per_request() {
        let dir = temp("antigravity");
        let path = dir.join("c.db");
        let db = Connection::open(&path).unwrap();
        db.execute_batch(
            "CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB, size INTEGER NOT NULL DEFAULT 0);
             CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER NOT NULL DEFAULT 0, metadata BLOB);",
        )
        .unwrap();
        db.execute(
            "INSERT INTO steps (idx, metadata) VALUES (4, ?1)",
            [step_metadata(1_796_043_766, 500_000_000)],
        )
        .unwrap();
        let one = gen_blob("req-1", "gemini-4-neon", "4", 100, 20, 1000, 5);
        db.execute("INSERT INTO gen_metadata (idx, data) VALUES (0, ?1)", [&one])
            .unwrap();
        // The same request written twice counts once.
        db.execute("INSERT INTO gen_metadata (idx, data) VALUES (1, ?1)", [&one])
            .unwrap();
        // A step that isn't there: the generation before it gives the time, never the file's,
        // which moves when the conversation is resumed.
        db.execute(
            "INSERT INTO gen_metadata (idx, data) VALUES (2, ?1)",
            [gen_blob("req-2", "gemini-4-neon", "99", 10, 2, 0, 0)],
        )
        .unwrap();
        // A malformed time, the same.
        db.execute(
            "INSERT INTO steps (idx, metadata) VALUES (5, ?1)",
            [step_metadata(u64::MAX, 0)],
        )
        .unwrap();
        db.execute(
            "INSERT INTO gen_metadata (idx, data) VALUES (3, ?1)",
            [gen_blob("req-3", "gemini-4-neon", "5", 10, 2, 0, 0)],
        )
        .unwrap();
        drop(db);

        let (records, modified) = antigravity(&path, 0).unwrap().unwrap();
        assert_eq!(records.len(), 3);
        assert_eq!(records[0].key.as_deref(), Some("antigravity:req-1"));
        assert_eq!(records[0].provider, "antigravity");
        assert_eq!(records[0].at_ms, 1_796_043_766_500);
        assert_eq!(records[0].tokens.output, 20);
        assert_eq!(records[1].at_ms, 1_796_043_766_500);
        assert_eq!(records[2].at_ms, 1_796_043_766_500);
        assert_eq!(modified_ms(&path), Some(modified));
        // Unchanged since: not read.
        assert!(antigravity(&path, modified).unwrap().is_none());
        assert!(antigravity(&dir.join("gone.db"), 0).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
