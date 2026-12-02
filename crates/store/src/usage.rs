//! Tokens used on this computer (U4), per hour, provider and model, read from the agents' own logs
//! by the app's local scan. With where each log was left, so a pass reads only what was added,
//! and the replies already counted, so a session resumed in a new file is not counted twice.

use rusqlite::{OptionalExtension, params};

use crate::{Error, Store};

/// Migration 35. Migration 37 built `usage_hours` and `usage_logs` again with the machine in their
/// keys: each machine's logs are read where they are and counted under it.
pub(crate) const TABLE: &str = "CREATE TABLE usage_hours (
    hour INTEGER NOT NULL,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    input INTEGER NOT NULL DEFAULT 0,
    cache_read INTEGER NOT NULL DEFAULT 0,
    cache_write_5m INTEGER NOT NULL DEFAULT 0,
    cache_write_1h INTEGER NOT NULL DEFAULT 0,
    output INTEGER NOT NULL DEFAULT 0,
    reasoning INTEGER NOT NULL DEFAULT 0,
    replies INTEGER NOT NULL DEFAULT 0,
    reported_usd REAL NOT NULL DEFAULT 0,
    reported_replies INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (hour, provider, model)
);
CREATE TABLE usage_logs (path TEXT PRIMARY KEY, offset INTEGER NOT NULL, state TEXT NOT NULL DEFAULT '');
CREATE TABLE usage_seen (key INTEGER PRIMARY KEY, hour INTEGER NOT NULL);";

const HOUR: i64 = 3_600_000;

/// One reply's usage, as the scan read it.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Reading {
    pub at_ms: i64,
    pub provider: String,
    pub model: String,
    /// The reply's own identity, where the log has one: counted once across files.
    pub key: Option<String>,
    pub input: u64,
    pub cache_read: u64,
    pub cache_write_5m: u64,
    pub cache_write_1h: u64,
    pub output: u64,
    pub reasoning: u64,
    /// A cost the agent wrote itself.
    pub reported_usd: Option<f64>,
}

/// One hour of one model's usage.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Hour {
    /// The hour's start, Unix milliseconds.
    pub hour: i64,
    pub provider: String,
    pub model: String,
    pub input: u64,
    pub cache_read: u64,
    pub cache_write_5m: u64,
    pub cache_write_1h: u64,
    pub output: u64,
    pub reasoning: u64,
    pub replies: u64,
    pub reported_usd: f64,
    /// How many of `replies` came with that reported cost.
    pub reported_replies: u64,
    /// Where it was spent: this computer, or a distro.
    pub machine: vults_core::MachineId,
}

/// A 64-bit FNV-1a of a reply's key: the seen table holds numbers, not ids from the logs.
fn hash(key: &str) -> i64 {
    let h = key.bytes().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| {
        (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
    });
    h as i64
}

impl Store {
    /// Where the scan left `path` of `machine`: its offset and the state it carries between
    /// passes.
    pub fn usage_log(
        &self,
        machine: &vults_core::MachineId,
        path: &str,
    ) -> Result<Option<(u64, String)>, Error> {
        Ok(self
            .conn
            .query_row(
                "SELECT offset, state FROM usage_logs WHERE machine = ?1 AND path = ?2",
                [machine.to_string().as_str(), path],
                |r| Ok((r.get::<_, i64>(0)? as u64, r.get(1)?)),
            )
            .optional()?)
    }

    /// Adds what a pass read from `machine`'s `path` and moves its offset, in one transaction: a pass cut short
    /// is read again whole, never counted twice. Readings from before `kept_from_ms` (where the
    /// last prune cut) are left out: their seen keys are gone, so an old conversation read again
    /// would count them twice. Returns the replies counted.
    pub fn usage_add(
        &mut self,
        machine: &vults_core::MachineId,
        path: &str,
        offset: u64,
        state: &str,
        readings: &[Reading],
        kept_from_ms: i64,
    ) -> Result<usize, Error> {
        let here = machine.to_string();
        let tx = self.conn.transaction()?;
        let mut counted = 0;
        for r in readings {
            let hour = r.at_ms.div_euclid(HOUR) * HOUR;
            if hour < kept_from_ms {
                continue;
            }
            if let Some(key) = &r.key {
                let fresh = tx.execute(
                    "INSERT OR IGNORE INTO usage_seen (key, hour) VALUES (?1, ?2)",
                    params![hash(key), hour],
                )?;
                if fresh == 0 {
                    continue;
                }
            }
            let reported = r.reported_usd.filter(|c| c.is_finite() && *c >= 0.0);
            tx.execute(
                "INSERT INTO usage_hours (hour, provider, model, input, cache_read, cache_write_5m, cache_write_1h, output, reasoning, replies, reported_usd, reported_replies, machine)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 1, ?10, ?11, ?12)
                 ON CONFLICT (machine, hour, provider, model) DO UPDATE SET
                   input = input + excluded.input, cache_read = cache_read + excluded.cache_read,
                   cache_write_5m = cache_write_5m + excluded.cache_write_5m, cache_write_1h = cache_write_1h + excluded.cache_write_1h,
                   output = output + excluded.output, reasoning = reasoning + excluded.reasoning,
                   replies = replies + 1, reported_usd = reported_usd + excluded.reported_usd,
                   reported_replies = reported_replies + excluded.reported_replies",
                params![
                    hour,
                    r.provider,
                    r.model,
                    r.input as i64,
                    r.cache_read as i64,
                    r.cache_write_5m as i64,
                    r.cache_write_1h as i64,
                    r.output as i64,
                    r.reasoning as i64,
                    reported.unwrap_or(0.0),
                    i64::from(reported.is_some()),
                    here,
                ],
            )?;
            counted += 1;
        }
        tx.execute(
            "INSERT INTO usage_logs (path, offset, state, machine) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT (machine, path) DO UPDATE SET offset = excluded.offset, state = excluded.state",
            params![path, offset as i64, state, here],
        )?;
        tx.commit()?;
        Ok(counted)
    }

    /// The hours from `from_ms` (inclusive) to `to_ms` (exclusive) of every machine, oldest
    /// first.
    pub fn usage_hours(&self, from_ms: i64, to_ms: i64) -> Result<Vec<Hour>, Error> {
        let mut stmt = self.conn.prepare(
            "SELECT hour, provider, model, input, cache_read, cache_write_5m, cache_write_1h, output, reasoning, replies, reported_usd, reported_replies, machine
             FROM usage_hours WHERE hour >= ?1 AND hour < ?2 ORDER BY hour, provider, model, machine",
        )?;
        let rows = stmt.query_map(params![from_ms, to_ms], |r| {
            let u = |i: usize| r.get::<_, i64>(i).map(|v| v.max(0) as u64);
            Ok(Hour {
                hour: r.get(0)?,
                provider: r.get(1)?,
                model: r.get(2)?,
                input: u(3)?,
                cache_read: u(4)?,
                cache_write_5m: u(5)?,
                cache_write_1h: u(6)?,
                output: u(7)?,
                reasoning: u(8)?,
                replies: u(9)?,
                reported_usd: r.get(10)?,
                reported_replies: u(11)?,
                // A row this build cannot name is counted as this computer's, never dropped.
                machine: r.get::<_, String>(12)?.parse().unwrap_or_default(),
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// Drops usage older than `before_ms`, with the replies seen then (they can't come back).
    pub fn usage_prune(&mut self, before_ms: i64) -> Result<(), Error> {
        let tx = self.conn.transaction()?;
        tx.execute("DELETE FROM usage_hours WHERE hour < ?1", [before_ms])?;
        tx.execute("DELETE FROM usage_seen WHERE hour < ?1", [before_ms])?;
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    fn reading(at_ms: i64, key: Option<&str>, input: u64) -> Reading {
        Reading {
            at_ms,
            provider: "claude".into(),
            model: "m".into(),
            key: key.map(str::to_owned),
            input,
            output: 1,
            ..Reading::default()
        }
    }

    #[test]
    fn readings_add_up_per_hour_once_each_and_the_offset_moves_with_them() {
        let mut s = Store::open(&crate::temp("usage")).unwrap();
        let here = vults_core::MachineId::local();
        assert_eq!(s.usage_log(&here, "/a").unwrap(), None);
        let mut a = reading(HOUR + 5, Some("k1"), 10);
        a.reported_usd = Some(0.5);
        let n = s
            .usage_add(
                &here,
                "/a",
                100,
                "",
                &[a.clone(), reading(HOUR + 9, Some("k2"), 5)],
                0,
            )
            .unwrap();
        assert_eq!(n, 2);
        // The same reply in another file (a resumed session): not counted again.
        assert_eq!(s.usage_add(&here, "/b", 40, "{}", &[a.clone()], 0).unwrap(), 0);
        s.usage_add(
            &here,
            "/a",
            200,
            "",
            &[reading(2 * HOUR, None, 7), reading(2 * HOUR + 1, None, 7)],
            0,
        )
        .unwrap();
        assert_eq!(s.usage_log(&here, "/a").unwrap(), Some((200, String::new())));
        assert_eq!(s.usage_log(&here, "/b").unwrap(), Some((40, "{}".into())));
        let hours = s.usage_hours(0, 3 * HOUR).unwrap();
        assert_eq!(hours.len(), 2);
        assert_eq!(
            (
                hours[0].hour,
                hours[0].input,
                hours[0].replies,
                hours[0].reported_replies
            ),
            (HOUR, 15, 2, 1)
        );
        assert!((hours[0].reported_usd - 0.5).abs() < 1e-9);
        assert_eq!(
            (hours[1].input, hours[1].replies),
            (14, 2),
            "replies without a key all count"
        );
        s.usage_prune(2 * HOUR).unwrap();
        assert_eq!(s.usage_hours(0, 3 * HOUR).unwrap().len(), 1);
        // An old conversation read again after the prune: its pruned reply is not counted again.
        assert_eq!(s.usage_add(&here, "/c", 1, "", &[a], 2 * HOUR).unwrap(), 0);
        assert_eq!(s.usage_hours(0, 2 * HOUR).unwrap(), vec![]);
    }

    #[test]
    fn a_distro_s_log_has_its_own_offset_and_its_own_hours() {
        let mut s = Store::open(&crate::temp("usage-machines")).unwrap();
        let here = vults_core::MachineId::local();
        let distro = vults_core::MachineId::wsl("Ubuntu").unwrap();
        // The same path on both sides is two logs.
        s.usage_add(
            &here,
            "/home/ana/a.jsonl",
            10,
            "",
            &[reading(HOUR, Some("w1"), 4)],
            0,
        )
        .unwrap();
        assert_eq!(s.usage_log(&distro, "/home/ana/a.jsonl").unwrap(), None);
        s.usage_add(
            &distro,
            "/home/ana/a.jsonl",
            70,
            "",
            &[reading(HOUR, Some("d1"), 9)],
            0,
        )
        .unwrap();
        assert_eq!(
            s.usage_log(&here, "/home/ana/a.jsonl").unwrap(),
            Some((10, String::new()))
        );
        assert_eq!(
            s.usage_log(&distro, "/home/ana/a.jsonl").unwrap(),
            Some((70, String::new()))
        );
        // One model's hour on two machines stays two rows; a reply seen on one is not counted
        // again when the other's log holds it too (a session moved across).
        assert_eq!(
            s.usage_add(&distro, "/b", 1, "", &[reading(HOUR, Some("w1"), 4)], 0)
                .unwrap(),
            0
        );
        let hours = s.usage_hours(0, 2 * HOUR).unwrap();
        let by: Vec<_> = hours.iter().map(|h| (h.machine.to_string(), h.input)).collect();
        assert_eq!(by, [("local".to_string(), 4), ("wsl:Ubuntu".to_string(), 9)]);
    }
}
