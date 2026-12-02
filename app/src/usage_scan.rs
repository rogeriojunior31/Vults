//! The local usage scan (U4): now and then, the lines Claude Code and Codex added to their own logs
//! on this computer, and the replies OpenCode and Antigravity added to their SQLite databases
//! (opened read-only), are read for their token counts and added to the `usage_hours` table. Local
//! files only, no request: nothing here needs the network gate. Only the usage fields are kept;
//! what was said never leaves the agents' files.

//!
//! A connected WSL distro's logs are read the same way, inside the distro by its bridge
//! (`vults_agents::usage_scan::step` on both sides), and counted under that machine: only the
//! usage fields cross. Its SQLite databases are not read: the bridge links no SQLite
//! (docs/dev/wsl.md, F4).

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use tauri::AppHandle;
use vults_agents::usage_db;
use vults_agents::usage_scan::{self, Kind, Record};
use vults_protocol::MachineId;
use vults_protocol::bridge::ops;
use vults_store::usage::Reading;

/// After start-up settles, then every ten minutes.
const FIRST: Duration = Duration::from_secs(45);
const EVERY: Duration = Duration::from_secs(600);
/// Most bytes one pass reads in all: a first scan of a large history spreads over passes.
pub(crate) const PASS_BYTES: u64 = 256 * 1024 * 1024;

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

/// The logs to read: Claude Code's transcripts and Codex's sessions, where their folders say.
fn logs() -> Vec<(Kind, PathBuf)> {
    usage_scan::machine_logs(&crate::paths::agent_dirs())
}

/// Reads one log from where it was left, as far as `budget` allows. Returns the bytes read.
fn scan_log(
    store: &mut vults_store::Store,
    kind: Kind,
    path: &Path,
    budget: u64,
    kept_from: i64,
) -> Result<u64, String> {
    let here = MachineId::local();
    let key = path.to_string_lossy().into_owned();
    let (mut offset, mut state) = store
        .usage_log(&here, &key)
        .map_err(|e| e.to_string())?
        .unwrap_or_default();
    let mut read = 0;
    loop {
        let step = usage_scan::step(kind, path, offset, &state, usize::MAX).map_err(|e| e.to_string())?;
        if step.next == offset {
            return Ok(read);
        }
        let readings: Vec<Reading> = step.records.into_iter().map(reading).collect();
        store
            .usage_add(&here, &key, step.next, &step.state, &readings, kept_from)
            .map_err(|e| e.to_string())?;
        read += step.next.abs_diff(offset);
        offset = step.next;
        state = step.state;
        if read >= budget {
            return Ok(read);
        }
    }
}

/// A distro's reply as the store counts it: `kind` says whose log it came from.
fn distro_reading(kind: ops::LogKind, r: ops::UsageRecord) -> Reading {
    Reading {
        at_ms: r.at_ms,
        provider: match kind {
            ops::LogKind::Claude => "claude",
            ops::LogKind::Codex => "codex",
        }
        .to_string(),
        model: r.model,
        key: r.key,
        input: r.input,
        cache_read: r.cache_read,
        cache_write_5m: r.cache_write_5m,
        cache_write_1h: r.cache_write_1h,
        output: r.output,
        reasoning: r.reasoning,
        reported_usd: r.cost,
    }
}

/// How long one pass may spend on one distro: a slow or busy bridge is gone on with next pass.
const DISTRO_PASS: Duration = Duration::from_secs(90);

/// What the bridge of a distro is asked for a pass: a page of its logs, and what one of them
/// gained. A trait so the pass is tested with no bridge.
pub(crate) trait DistroLogs {
    fn page(&self, after: Option<String>) -> Result<ops::UsageLogs, String>;
    fn read(&self, at: &ops::UsageAt) -> Result<ops::UsageStep, String>;
}

pub(crate) struct Bridge<'a> {
    pub(crate) runtime: &'a tokio::runtime::Handle,
    pub(crate) requests: &'a vults_ipc::bridge::Requests,
}

impl DistroLogs for Bridge<'_> {
    fn page(&self, after: Option<String>) -> Result<ops::UsageLogs, String> {
        self.runtime
            .block_on(crate::machines::usage::logs(self.requests, after))
            .map_err(|e| e.code().to_string())
    }

    fn read(&self, at: &ops::UsageAt) -> Result<ops::UsageStep, String> {
        self.runtime
            .block_on(crate::machines::usage::read(self.requests, at))
            .map_err(|e| e.code().to_string())
    }
}

/// One pass over a distro's logs, read there by its bridge (the same reader as this computer's)
/// from where the store left each, counted under that machine. Only a log whose size is no
/// longer the offset kept is asked for. Returns the logs that gained something.
pub(crate) fn scan_distro(
    store: &mut vults_store::Store,
    machine: &MachineId,
    distro: &dyn DistroLogs,
    left: &mut u64,
    kept_from: i64,
    until: Instant,
) -> Result<usize, String> {
    let mut files = 0;
    let mut after = None;
    loop {
        let page = distro.page(after.take())?;
        for log in &page.logs {
            if *left == 0 || Instant::now() >= until {
                return Ok(files);
            }
            let (mut offset, mut state) = store
                .usage_log(machine, &log.path)
                .map_err(|e| e.to_string())?
                .unwrap_or_default();
            if log.size == offset {
                continue;
            }
            let mut gained = false;
            loop {
                let at = ops::UsageAt {
                    kind: log.kind,
                    path: log.path.clone(),
                    offset,
                    state: state.clone(),
                };
                // A log that cannot be read now (gone, the bridge busy) waits for the next pass.
                let Ok(step) = distro.read(&at) else { break };
                if step.next == offset {
                    break;
                }
                let readings: Vec<Reading> = step
                    .records
                    .into_iter()
                    .map(|r| distro_reading(log.kind, r))
                    .collect();
                store
                    .usage_add(machine, &log.path, step.next, &step.state, &readings, kept_from)
                    .map_err(|e| e.to_string())?;
                gained = true;
                *left = left.saturating_sub(step.next.abs_diff(offset));
                offset = step.next;
                state = step.state;
                if *left == 0 || Instant::now() >= until {
                    break;
                }
            }
            files += usize::from(gained);
        }
        match (page.more, page.logs.last()) {
            (true, Some(last)) => after = Some(last.path.clone()),
            _ => return Ok(files),
        }
    }
}

/// OpenCode's replies since the last read: the watermark (`time_updated`, in milliseconds) is
/// kept as the database's offset.
fn scan_opencode(store: &mut vults_store::Store, db: &Path, kept_from: i64) -> Result<usize, String> {
    let here = MachineId::local();
    let key = format!("opencode:{}", db.to_string_lossy());
    let since = store
        .usage_log(&here, &key)
        .map_err(|e| e.to_string())?
        .map_or(0, |(o, _)| o);
    let (records, next) = usage_db::opencode(db, since)?;
    let readings: Vec<Reading> = records.into_iter().map(reading).collect();
    store
        .usage_add(&here, &key, next, "", &readings, kept_from)
        .map_err(|e| e.to_string())
}

/// An Antigravity conversation, read again only when its modification time (kept as its offset)
/// changed. Its replies are counted once each by their request ids.
fn scan_antigravity(store: &mut vults_store::Store, db: &Path, kept_from: i64) -> Result<usize, String> {
    let here = MachineId::local();
    let key = format!("antigravity:{}", db.to_string_lossy());
    let last = store
        .usage_log(&here, &key)
        .map_err(|e| e.to_string())?
        .map_or(0, |(o, _)| o);
    let Some((records, modified)) = usage_db::antigravity(db, last)? else {
        return Ok(0);
    };
    let readings: Vec<Reading> = records.into_iter().map(reading).collect();
    store
        .usage_add(&here, &key, modified, "", &readings, kept_from)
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

/// The connected distros a pass also reads, and the runtime their bridges are asked on.
type Distros = (tokio::runtime::Handle, Vec<crate::machines::usage::Connected>);

/// One pass over every log; the usage older than the days kept (Settings, U7) goes.
fn pass(keep_days: u32, distros: Option<Distros>) -> Result<usize, String> {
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
    // Each connected distro, after this computer: its own offsets, its own hours.
    if let Some((runtime, distros)) = distros {
        for distro in distros {
            let bridge = Bridge {
                runtime: &runtime,
                requests: &distro.requests,
            };
            let until = Instant::now() + DISTRO_PASS;
            match scan_distro(&mut store, &distro.machine, &bridge, &mut left, kept_from, until) {
                Ok(read) => files += read,
                // Its bridge left, is older, or is busy: tried again next pass.
                Err(error) => {
                    tracing::debug!(machine = %distro.machine, %error, "usage scan skipped a distro")
                }
            }
        }
    }
    Ok(files)
}

/// One pass at a time: the timer's and *Scan now*'s never overlap.
static RUNNING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

async fn run(app: &AppHandle) -> Result<usize, String> {
    let _one = RUNNING.lock().await;
    let keep = crate::settings::usage_keep_days(app);
    // Only distros the user turned on, connected now, with the Lab on: none is started for this.
    let distros = crate::machines::usage::connected(app);
    let distros = (!distros.is_empty()).then(|| (tokio::runtime::Handle::current(), distros));
    tauri::async_runtime::spawn_blocking(move || pass(keep, distros))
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
    /// Where it was spent: `local`, or `wsl:<distro>`. One model's hour on two machines is two
    /// rows; the page adds them up.
    machine: MachineId,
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
                machine: h.machine,
            }
        })
        .collect();
    Ok(LocalUsage { hours, kept_from_ms })
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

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

    /// A distro's bridge with one log: answers a read from the offset asked, two replies at a
    /// time, and counts what it was asked.
    struct FakeDistro {
        replies: Vec<ops::UsageRecord>,
        reads: std::cell::Cell<usize>,
        pages: std::cell::Cell<usize>,
    }

    impl DistroLogs for FakeDistro {
        fn page(&self, after: Option<String>) -> Result<ops::UsageLogs, String> {
            self.pages.set(self.pages.get() + 1);
            // Two pages: the log, then nothing.
            Ok(match after {
                None => ops::UsageLogs {
                    logs: vec![ops::UsageLog {
                        kind: ops::LogKind::Claude,
                        path: "/home/ana/.claude/projects/p/s.jsonl".into(),
                        size: self.replies.len() as u64 * 10,
                    }],
                    more: true,
                },
                Some(_) => ops::UsageLogs::default(),
            })
        }

        fn read(&self, at: &ops::UsageAt) -> Result<ops::UsageStep, String> {
            self.reads.set(self.reads.get() + 1);
            let from = (at.offset / 10) as usize;
            let records: Vec<_> = self.replies.iter().skip(from).take(2).cloned().collect();
            Ok(ops::UsageStep {
                next: at.offset + records.len() as u64 * 10,
                records,
                state: String::new(),
            })
        }
    }

    #[test]
    fn a_distro_s_tokens_are_counted_once_under_it_and_not_again_after_a_restart() {
        let dir = std::env::temp_dir().join(format!("vults-usage-distro-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let now = crate::traces::now_ms();
        let reply = |n: u64| ops::UsageRecord {
            at_ms: now,
            model: "claude-opus-5-5".into(),
            key: Some(format!("claude:m{n}:r")),
            input: n,
            output: 1,
            ..ops::UsageRecord::default()
        };
        let mut distro = FakeDistro {
            replies: (1..=5).map(reply).collect(),
            reads: std::cell::Cell::new(0),
            pages: std::cell::Cell::new(0),
        };
        let machine = MachineId::wsl("Ubuntu").unwrap();
        let far = Instant::now() + Duration::from_secs(60);
        let total = |store: &vults_store::Store| -> Vec<(String, String, u64, u64)> {
            store
                .usage_hours(0, i64::MAX)
                .unwrap()
                .into_iter()
                .map(|h| (h.machine.to_string(), h.provider, h.input, h.replies))
                .collect()
        };
        {
            let mut store = vults_store::Store::open(&dir).unwrap();
            let mut left = PASS_BYTES;
            assert_eq!(
                scan_distro(&mut store, &machine, &distro, &mut left, 0, far).unwrap(),
                1
            );
            assert_eq!(total(&store), [("wsl:Ubuntu".into(), "claude".into(), 15, 5)]);
            assert_eq!(left, PASS_BYTES - 50);
            assert_eq!(distro.pages.get(), 2, "every page is asked for");
        }
        // The app starts again: the offset kept says the log has nothing new, so nothing is read.
        let mut store = vults_store::Store::open(&dir).unwrap();
        let mut left = PASS_BYTES;
        let reads = distro.reads.get();
        assert_eq!(
            scan_distro(&mut store, &machine, &distro, &mut left, 0, far).unwrap(),
            0
        );
        assert_eq!(distro.reads.get(), reads);
        assert_eq!(total(&store), [("wsl:Ubuntu".into(), "claude".into(), 15, 5)]);
        // One more reply there: only it is added. This computer's hours are not touched.
        distro.replies.push(reply(6));
        store
            .usage_add(
                &MachineId::local(),
                "/home/ana/.claude/projects/p/s.jsonl",
                10,
                "",
                &[reading(Record {
                    at_ms: now,
                    provider: "claude",
                    model: "claude-opus-5-5".into(),
                    key: Some("claude:here:r".into()),
                    tokens: vults_agents::usage_scan::Tokens {
                        input: 100,
                        ..Default::default()
                    },
                    cost: None,
                })],
                0,
            )
            .unwrap();
        assert_eq!(
            scan_distro(&mut store, &machine, &distro, &mut left, 0, far).unwrap(),
            1
        );
        assert_eq!(
            total(&store),
            [
                ("local".into(), "claude".into(), 100, 1),
                ("wsl:Ubuntu".into(), "claude".into(), 21, 6)
            ]
        );
        // A pass out of time or of bytes stops and keeps where it was.
        distro.replies.push(reply(7));
        let mut none = 0;
        assert_eq!(
            scan_distro(&mut store, &machine, &distro, &mut none, 0, far).unwrap(),
            0
        );
        let past = Instant::now();
        assert_eq!(
            scan_distro(&mut store, &machine, &distro, &mut left, 0, past).unwrap(),
            0
        );
        assert_eq!(total(&store)[1].2, 21);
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
