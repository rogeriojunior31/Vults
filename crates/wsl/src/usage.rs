//! Usage, live metrics and the account of this distro's agents (docs/dev/wsl.md, section F): the
//! reads the app does for its own computer (`vults_agents::usage_scan`, `usage_db`, `metrics`,
//! `resets`), done here where the files are. The agents' SQLite databases (OpenCode's, each
//! Antigravity conversation, Hermes's) are opened read-only here, never copied out.
//!
//! Numbers only cross to the app: token counts, costs, a model's name. Nothing an agent or a
//! user said is ever part of an answer. The one exception is Claude Code's own sign-in
//! ([`ops::ACCOUNT_CLAUDE`]): read from its file at the moment the app asks, for one call the app
//! makes to Anthropic through its network gate, and never kept, logged or written here. The
//! bridge itself opens no connection.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::Value;
use vults_agents::metrics::Reader;
use vults_agents::prices::Catalog;
use vults_agents::usage_db;
use vults_agents::usage_scan::{self, Kind, Record};
use vults_agents::{Dirs, resets};
use vults_core::{MachineId, SessionKey};
use vults_protocol::AgentKind;
use vults_protocol::bridge::{self, ops};

#[path = "memory.rs"]
mod memory;

/// What the bridge keeps between two asks: the metrics reader's cache (an unchanged log is only
/// looked at, never read again) and the prices the app sent.
#[derive(Debug, Default)]
pub struct Usage {
    reader: Mutex<Reader>,
    prices: Mutex<Option<Arc<Catalog>>>,
}

fn args<T: DeserializeOwned>(args: Value) -> Result<T, &'static str> {
    serde_json::from_value(args).map_err(|_| bridge::ERR_ARGS)
}

fn ok<T: Serialize>(answer: &T) -> Result<Value, &'static str> {
    serde_json::to_value(answer).map_err(|_| bridge::ERR_FAILED)
}

fn wire(kind: Kind) -> ops::LogKind {
    match kind {
        Kind::Claude => ops::LogKind::Claude,
        Kind::Codex => ops::LogKind::Codex,
    }
}

/// `text`, cut to what one record may carry.
fn cut(text: String) -> String {
    if text.len() <= ops::MAX_USAGE_TEXT {
        return text;
    }
    let mut end = ops::MAX_USAGE_TEXT;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    text[..end].to_owned()
}

/// The logs after `asked.after`, in the order of their paths.
pub fn logs(dirs: &Dirs, asked: &ops::UsageFrom) -> ops::UsageLogs {
    let mut all: Vec<(Kind, String)> = usage_scan::machine_logs(dirs)
        .into_iter()
        .filter_map(|(kind, path)| Some((kind, path.to_str()?.to_owned())))
        .filter(|(_, path)| ops::is_distro_path(path))
        .filter(|(_, path)| asked.after.as_deref().is_none_or(|after| path.as_str() > after))
        .collect();
    all.sort_by(|a, b| a.1.cmp(&b.1));
    let more = all.len() > ops::MAX_USAGE_LOGS;
    all.truncate(ops::MAX_USAGE_LOGS);
    let logs = all
        .into_iter()
        .filter_map(|(kind, path)| {
            // A log gone since the walk is left out: the next pass lists what is there then.
            let size = std::fs::metadata(&path).ok()?.len();
            Some(ops::UsageLog {
                kind: wire(kind),
                path,
                size,
            })
        })
        .collect();
    ops::UsageLogs { logs, more }
}

/// The log `asked` names, only when it is one [`logs`] would list: a `.jsonl` file inside that
/// agent's own folder of logs, links resolved.
fn listed(dirs: &Dirs, asked: &ops::UsageAt) -> Option<PathBuf> {
    if !ops::is_distro_path(&asked.path) {
        return None;
    }
    let (claude, codex) = usage_scan::roots(dirs);
    let root = match asked.kind {
        ops::LogKind::Claude => claude,
        ops::LogKind::Codex => codex,
    }
    .canonicalize()
    .ok()?;
    let path = Path::new(&asked.path).canonicalize().ok()?;
    (path.starts_with(&root) && path.extension().is_some_and(|x| x == "jsonl") && path.is_file())
        .then_some(path)
}

/// What a log gained after `asked.offset`.
pub fn read(dirs: &Dirs, asked: &ops::UsageAt) -> Result<ops::UsageStep, &'static str> {
    if asked.state.len() > ops::MAX_USAGE_STATE {
        return Err(bridge::ERR_ARGS);
    }
    let path = listed(dirs, asked).ok_or(bridge::ERR_ARGS)?;
    let kind = match asked.kind {
        ops::LogKind::Claude => Kind::Claude,
        ops::LogKind::Codex => Kind::Codex,
    };
    let step = usage_scan::step(kind, &path, asked.offset, &asked.state, ops::MAX_USAGE_RECORDS)
        .map_err(|_| bridge::ERR_FAILED)?;
    Ok(ops::UsageStep {
        records: step.records.into_iter().map(record).collect(),
        next: step.next,
        state: step.state,
    })
}

/// A reply's numbers as they cross: the reader kept nothing else of it.
fn record(r: Record) -> ops::UsageRecord {
    ops::UsageRecord {
        at_ms: r.at_ms,
        model: cut(r.model),
        key: r.key.map(cut),
        input: r.tokens.input,
        cache_read: r.tokens.cache_read,
        cache_write_5m: r.tokens.cache_write_5m,
        cache_write_1h: r.tokens.cache_write_1h,
        output: r.tokens.output,
        reasoning: r.tokens.reasoning,
        cost: r.cost,
    }
}

/// The agents' databases after `asked.after`, in the order of their paths, each with when it
/// last changed. Opens none.
pub fn dbs(dirs: &Dirs, data_home: &Path, asked: &ops::UsageFrom) -> ops::UsageDbs {
    let (opencode, antigravity) = usage_db::machine_databases(dirs, data_home);
    let mut all: Vec<(ops::DbKind, String)> = std::iter::once((ops::DbKind::Opencode, opencode))
        .chain(
            antigravity
                .into_iter()
                .map(|path| (ops::DbKind::Antigravity, path)),
        )
        .filter_map(|(kind, path)| Some((kind, path.to_str()?.to_owned())))
        .filter(|(_, path)| asked.after.as_deref().is_none_or(|after| path.as_str() > after))
        // OpenCode's when it is there; a link out of the folder is no conversation of it.
        .filter(|(kind, path)| ours(dirs, data_home, *kind, path).is_some())
        .collect();
    all.sort_by(|a, b| a.1.cmp(&b.1));
    let more = all.len() > ops::MAX_USAGE_LOGS;
    all.truncate(ops::MAX_USAGE_LOGS);
    let dbs = all
        .into_iter()
        .filter_map(|(kind, path)| {
            // One gone since the walk is left out: the next pass lists what is there then.
            let modified = usage_db::modified_ms(Path::new(&path))?;
            Some(ops::UsageDb { kind, path, modified })
        })
        .collect();
    ops::UsageDbs { dbs, more }
}

/// `path`, only when it is a database [`dbs`] would list: OpenCode's own file, or a `.db` file
/// right inside Antigravity's folder of conversations, links resolved.
fn ours(dirs: &Dirs, data_home: &Path, kind: ops::DbKind, path: &str) -> Option<PathBuf> {
    if !ops::is_distro_path(path) {
        return None;
    }
    let path = Path::new(path).canonicalize().ok()?;
    let ours = match kind {
        ops::DbKind::Opencode => {
            path == usage_db::machine_databases(dirs, data_home)
                .0
                .canonicalize()
                .ok()?
        }
        ops::DbKind::Antigravity => {
            path.parent()? == usage_db::antigravity_conversations(dirs).canonicalize().ok()?
                && path.extension().is_some_and(|x| x == "db")
        }
    };
    (ours && path.is_file()).then_some(path)
}

/// What a database gained since `asked.since`, a page of it at a time.
pub fn db(dirs: &Dirs, data_home: &Path, asked: &ops::UsageDbAt) -> Result<ops::UsageDbStep, &'static str> {
    let path = ours(dirs, data_home, asked.kind, &asked.path).ok_or(bridge::ERR_ARGS)?;
    let skip = usize::try_from(asked.skip).map_err(|_| bridge::ERR_ARGS)?;
    let (records, next) = match asked.kind {
        // A read of OpenCode is one page already: its watermark moves past it.
        ops::DbKind::Opencode => {
            usage_db::opencode(&path, asked.since, ops::MAX_USAGE_RECORDS).map_err(|_| bridge::ERR_FAILED)?
        }
        ops::DbKind::Antigravity => usage_db::antigravity(&path, asked.since)
            .map_err(|_| bridge::ERR_FAILED)?
            .unwrap_or((Vec::new(), asked.since)),
    };
    let more = records.len().saturating_sub(skip) > ops::MAX_USAGE_RECORDS;
    Ok(ops::UsageDbStep {
        records: records
            .into_iter()
            .skip(skip)
            .take(ops::MAX_USAGE_RECORDS)
            .map(record)
            .collect(),
        next,
        more,
    })
}

/// Claude Code's sign-in as its files hold it now. Nothing of it is kept or printed here.
pub fn sign_in(dirs: &Dirs, asked: ops::ClaudeAsk) -> ops::ClaudeSignIn {
    match resets::claude_sign_in(dirs, asked.organization) {
        Ok(read) => ops::ClaudeSignIn {
            token: read.token,
            organization: read.organization,
            unreadable: false,
        },
        Err(resets::Unreadable) => ops::ClaudeSignIn {
            unreadable: true,
            ..ops::ClaudeSignIn::default()
        },
    }
}

impl Usage {
    fn prices(&self, asked: ops::Prices) -> Result<(), &'static str> {
        let catalog = if asked.catalog.is_null() {
            None
        } else {
            let catalog: Catalog = serde_json::from_value(asked.catalog).map_err(|_| bridge::ERR_ARGS)?;
            Some(Arc::new(catalog))
        };
        *self.prices.lock().unwrap_or_else(|e| e.into_inner()) = catalog;
        Ok(())
    }

    fn metrics(
        &self,
        dirs: &Dirs,
        data_home: &Path,
        asked: &ops::MetricsOf,
    ) -> Result<ops::MetricsRead, &'static str> {
        if asked.sessions.len() > ops::MAX_METRICS_SESSIONS
            || asked
                .sessions
                .iter()
                .any(|s| s.id.is_empty() || s.id.len() > ops::MAX_SESSION_ID)
        {
            return Err(bridge::ERR_ARGS);
        }
        let keys: Vec<SessionKey> = asked
            .sessions
            .iter()
            .map(|s| {
                let agent: AgentKind =
                    serde_json::from_value(Value::String(s.agent.clone())).map_err(|_| bridge::ERR_ARGS)?;
                // Inside the distro its files are the local ones.
                Ok(SessionKey {
                    agent,
                    session_id: s.id.clone(),
                    machine: MachineId::local(),
                })
            })
            .collect::<Result<_, &'static str>>()?;
        let prices = self.prices.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let checked = prices.as_ref().map(|p| p.checked_at);
        let mut reader = self.reader.lock().unwrap_or_else(|e| e.into_inner());
        reader.set_prices(prices);
        let mut read: Vec<_> = reader.read(dirs, data_home, &keys);
        let reports = keys
            .iter()
            .map(|key| {
                let at = read.iter().position(|(read, _)| read == key)?;
                serde_json::to_value(read.swap_remove(at).1).ok()
            })
            .map(Option::unwrap_or_default)
            .collect();
        Ok(ops::MetricsRead {
            reports,
            prices: checked,
        })
    }

    /// Answers `op` when it is one of this module's kinds; any other gets its arguments back.
    /// `place` gives the agents' folders and the data home, asked only for a kind of ours (it
    /// may wait for the login shell).
    pub fn answer(
        &self,
        place: &dyn Fn() -> (Dirs, PathBuf),
        op: ops::Op,
        asked: Value,
    ) -> Result<Result<Value, &'static str>, Value> {
        let known = [
            ops::USAGE_LOGS,
            ops::USAGE_READ,
            ops::METRICS_PRICES,
            ops::METRICS_READ,
            ops::ACCOUNT_CLAUDE,
            ops::USAGE_DBS,
            ops::USAGE_DB,
            ops::MEMORY_SESSIONS,
            ops::MEMORY_READ,
        ];
        if !known.contains(&op) {
            return Err(asked);
        }
        Ok(self.answered(place, op, asked))
    }

    fn answered(
        &self,
        place: &dyn Fn() -> (Dirs, PathBuf),
        op: ops::Op,
        asked: Value,
    ) -> Result<Value, &'static str> {
        if op == ops::METRICS_PRICES {
            self.prices(args(asked)?)?;
            return ok(&ops::Nothing {});
        }
        let (dirs, data_home) = place();
        if op == ops::USAGE_LOGS {
            ok(&logs(&dirs, &args(asked)?))
        } else if op == ops::USAGE_READ {
            ok(&read(&dirs, &args(asked)?)?)
        } else if op == ops::METRICS_READ {
            ok(&self.metrics(&dirs, &data_home, &args(asked)?)?)
        } else if op == ops::USAGE_DBS {
            ok(&dbs(&dirs, &data_home, &args(asked)?))
        } else if op == ops::USAGE_DB {
            ok(&db(&dirs, &data_home, &args(asked)?)?)
        } else if op == ops::MEMORY_SESSIONS {
            ok(&memory::sessions(&dirs, &data_home, &args(asked)?))
        } else if op == ops::MEMORY_READ {
            ok(&memory::read(&dirs, &data_home, &args(asked)?)?)
        } else {
            // The sign-in: answered and forgotten. No line of the bridge's log says it was read
            // with what, only the app's own trace of the request it then makes.
            ok(&sign_in(&dirs, args(asked)?))
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use serde_json::json;

    fn home(name: &str) -> PathBuf {
        let home = std::env::temp_dir().join(format!("vults-wsl-usage-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&home);
        std::fs::create_dir_all(&home).unwrap();
        home.canonicalize().unwrap()
    }

    fn reply(id: &str, input: u64) -> String {
        format!(
            r#"{{"type":"assistant","timestamp":"2026-11-26T18:24:36Z","requestId":"r","message":{{"id":"{id}","model":"claude-opus-5-5","content":[{{"type":"text","text":"a secret the user said"}}],"usage":{{"input_tokens":{input},"output_tokens":1}}}}}}"#
        )
    }

    /// The folders here are Windows paths on this crate's Windows test run, which the wire
    /// refuses (a distro path is absolute the POSIX way): these tests ask the functions on
    /// Linux only, and the refusals everywhere.
    fn asked(path: &Path) -> String {
        path.to_str().unwrap().to_owned()
    }

    #[test]
    fn a_path_that_is_no_log_of_the_agents_is_never_read() {
        let home = home("refuse");
        let dirs = Dirs::home_only(&home);
        std::fs::create_dir_all(home.join(".claude/projects/p")).unwrap();
        std::fs::write(home.join(".claude/.credentials.json"), "{}").unwrap();
        std::fs::write(home.join("notes.jsonl"), reply("x", 1)).unwrap();
        for path in [
            home.join(".claude/.credentials.json"),
            home.join("notes.jsonl"),
            home.join(".claude/projects/p/../../.credentials.json"),
            home.join(".claude/projects/p/missing.jsonl"),
        ] {
            let at = ops::UsageAt {
                kind: ops::LogKind::Claude,
                path: asked(&path),
                offset: 0,
                state: String::new(),
            };
            assert_eq!(read(&dirs, &at), Err(bridge::ERR_ARGS), "{}", path.display());
        }
        let long = ops::UsageAt {
            kind: ops::LogKind::Codex,
            path: "/x.jsonl".into(),
            offset: 0,
            state: "s".repeat(ops::MAX_USAGE_STATE + 1),
        };
        assert_eq!(read(&dirs, &long), Err(bridge::ERR_ARGS));
        let _ = std::fs::remove_dir_all(&home);
    }

    #[cfg(unix)]
    #[test]
    fn the_logs_are_listed_in_pages_and_read_as_numbers_only() {
        let home = home("scan");
        let dirs = Dirs::home_only(&home);
        let project = home.join(".claude/projects/-home-ana-proj");
        std::fs::create_dir_all(&project).unwrap();
        let log = project.join("s1.jsonl");
        std::fs::write(&log, format!("{}\n{}\n", reply("m1", 7), reply("m2", 5))).unwrap();
        let day = home.join(".codex/sessions/2026/12/01");
        std::fs::create_dir_all(&day).unwrap();
        std::fs::write(day.join("rollout-a.jsonl"), "").unwrap();
        // A link out of the folder is not followed by the walk, and not read when asked.
        std::fs::write(home.join("outside.jsonl"), reply("out", 99)).unwrap();
        std::os::unix::fs::symlink(home.join("outside.jsonl"), project.join("link.jsonl")).unwrap();

        let all = logs(&dirs, &ops::UsageFrom::default());
        let paths: Vec<_> = all.logs.iter().map(|l| (l.kind, l.path.clone())).collect();
        assert_eq!(
            paths,
            [
                (ops::LogKind::Claude, asked(&log)),
                (ops::LogKind::Codex, asked(&day.join("rollout-a.jsonl"))),
            ]
        );
        assert!(!all.more);
        assert_eq!(all.logs[0].size, std::fs::metadata(&log).unwrap().len());
        let after = logs(
            &dirs,
            &ops::UsageFrom {
                after: Some(asked(&log)),
            },
        );
        assert_eq!(after.logs.len(), 1, "the page after a path starts past it");

        let at = |path: &Path, offset| ops::UsageAt {
            kind: ops::LogKind::Claude,
            path: asked(path),
            offset,
            state: String::new(),
        };
        let step = read(&dirs, &at(&log, 0)).unwrap();
        assert_eq!(step.records.len(), 2);
        assert_eq!(step.next, all.logs[0].size);
        assert_eq!((step.records[0].input, step.records[1].input), (7, 5));
        let sent = serde_json::to_string(&step).unwrap();
        assert!(!sent.contains("secret"), "what was said never crosses: {sent}");
        assert_eq!(read(&dirs, &at(&log, step.next)).unwrap().records, []);
        assert_eq!(
            read(&dirs, &at(&project.join("link.jsonl"), 0)),
            Err(bridge::ERR_ARGS)
        );
        let _ = std::fs::remove_dir_all(&home);
    }

    /// OpenCode's database and an Antigravity conversation as the readers' own tests make them,
    /// each with a sentence of what was said in it.
    #[cfg(unix)]
    fn databases(home: &Path) -> (PathBuf, PathBuf) {
        use rusqlite::Connection;
        let opencode = home.join(".local/share/opencode/opencode.db");
        std::fs::create_dir_all(opencode.parent().unwrap()).unwrap();
        let db = Connection::open(&opencode).unwrap();
        db.execute_batch(
            "CREATE TABLE session_message (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, type TEXT NOT NULL,
             seq INTEGER NOT NULL, time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL, data TEXT NOT NULL)",
        )
        .unwrap();
        let reply = json!({"time":{"created":1000,"completed":2000},"text":"a secret the user said",
            "model":{"id":"big-pickle","providerID":"opencode"},"cost":0.5,
            "tokens":{"input":205,"output":22,"reasoning":7,"cache":{"read":11264,"write":3}}});
        db.execute(
            "INSERT INTO session_message VALUES ('m1', 's', 'assistant', 1, 1, 2000, ?1)",
            [reply.to_string()],
        )
        .unwrap();
        let conversations = home.join(".gemini/antigravity-cli/conversations");
        std::fs::create_dir_all(&conversations).unwrap();
        let conversation = conversations.join("c.db");
        let db = Connection::open(&conversation).unwrap();
        db.execute_batch(
            "CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
             CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB);",
        )
        .unwrap();
        // A generation (protobuf): its prompt, its usage (input 100, output 20), its model and
        // its request id.
        // Every tag and length here is under 2^14: at most two bytes of varint.
        let varint = |n: u64, out: &mut Vec<u8>| {
            if n >= 0x80 {
                out.push((n as u8) | 0x80);
                out.push((n >> 7) as u8);
            } else {
                out.push(n as u8);
            }
        };
        let field = |n: u64, bytes: &[u8]| {
            let mut out = Vec::new();
            varint((n << 3) | 2, &mut out);
            varint(bytes.len() as u64, &mut out);
            out.extend_from_slice(bytes);
            out
        };
        for (idx, request) in ["r1", "r2"].iter().enumerate() {
            let mut g = field(2, b"a secret the user said");
            g.extend(field(4, &[2 << 3, 100, 3 << 3, 20]));
            g.extend(field(19, b"gemini-4-neon"));
            let mut pair = field(1, b"request_id");
            pair.extend(field(2, request.as_bytes()));
            g.extend(field(20, &pair));
            db.execute(
                "INSERT INTO gen_metadata (idx, data) VALUES (?1, ?2)",
                rusqlite::params![idx as i64, field(1, &g)],
            )
            .unwrap();
        }
        (opencode, conversation)
    }

    #[cfg(unix)]
    #[test]
    fn the_databases_are_listed_and_read_as_numbers_only() {
        let home = home("dbs");
        let dirs = Dirs::home_only(&home);
        let data_home = home.join(".local/share");
        let (opencode, conversation) = databases(&home);
        // Neither another file of the folder nor a link out of it is listed or read.
        std::fs::write(home.join(".gemini/antigravity-cli/conversations/notes.txt"), "x").unwrap();
        std::fs::copy(&conversation, home.join("outside.db")).unwrap();
        std::os::unix::fs::symlink(
            home.join("outside.db"),
            home.join(".gemini/antigravity-cli/conversations/link.db"),
        )
        .unwrap();

        let all = dbs(&dirs, &data_home, &ops::UsageFrom::default());
        let listed: Vec<_> = all.dbs.iter().map(|d| (d.kind, d.path.clone())).collect();
        assert_eq!(
            listed,
            [
                (ops::DbKind::Antigravity, asked(&conversation)),
                (ops::DbKind::Opencode, asked(&opencode)),
            ]
        );
        assert_eq!(all.dbs[0].modified, usage_db::modified_ms(&conversation).unwrap());

        let at = |kind, path: &Path, since, skip| ops::UsageDbAt {
            kind,
            path: asked(path),
            since,
            skip,
        };
        let step = db(&dirs, &data_home, &at(ops::DbKind::Opencode, &opencode, 0, 0)).unwrap();
        assert_eq!((step.records.len(), step.next, step.more), (1, 2000, false));
        assert_eq!(step.records[0].model, "opencode/big-pickle");
        assert_eq!(step.records[0].cost, Some(0.5));
        let sent = serde_json::to_string(&step).unwrap();
        assert!(!sent.contains("secret"), "what was said never crosses: {sent}");

        let step = db(
            &dirs,
            &data_home,
            &at(ops::DbKind::Antigravity, &conversation, 0, 0),
        )
        .unwrap();
        assert_eq!(step.records.len(), 2);
        assert_eq!(step.records[1].key.as_deref(), Some("antigravity:r2"));
        assert_eq!((step.records[0].input, step.records[0].output), (100, 20));
        assert_eq!(step.next, all.dbs[0].modified);
        let sent = serde_json::to_string(&step).unwrap();
        assert!(!sent.contains("secret"), "what was said never crosses: {sent}");
        // Unchanged since that mark: nothing. Past the replies there are: nothing more.
        let again = db(
            &dirs,
            &data_home,
            &at(ops::DbKind::Antigravity, &conversation, step.next, 0),
        )
        .unwrap();
        assert_eq!((again.records.len(), again.next), (0, step.next));
        let past = db(
            &dirs,
            &data_home,
            &at(ops::DbKind::Antigravity, &conversation, 0, 2),
        )
        .unwrap();
        assert!(past.records.is_empty() && !past.more);

        // Not one of the agents' databases, or under the other agent's name: refused.
        for (kind, path) in [
            (
                ops::DbKind::Antigravity,
                home.join(".gemini/antigravity-cli/conversations/link.db"),
            ),
            (ops::DbKind::Antigravity, home.join("outside.db")),
            (ops::DbKind::Antigravity, opencode.clone()),
            (ops::DbKind::Opencode, conversation.clone()),
            (
                ops::DbKind::Antigravity,
                home.join(".gemini/antigravity-cli/conversations/notes.txt"),
            ),
            (
                ops::DbKind::Antigravity,
                home.join(".gemini/antigravity-cli/conversations/../../../outside.db"),
            ),
        ] {
            assert_eq!(
                db(&dirs, &data_home, &at(kind, &path, 0, 0)),
                Err(bridge::ERR_ARGS),
                "{}",
                path.display()
            );
        }
        let _ = std::fs::remove_dir_all(&home);
    }

    #[test]
    fn a_database_path_that_is_no_distro_path_is_refused() {
        let home = home("dbs-refuse");
        let dirs = Dirs::home_only(&home);
        for path in ["relative/opencode.db", "C:\\Users\\ana\\opencode.db", ""] {
            let at = ops::UsageDbAt {
                kind: ops::DbKind::Opencode,
                path: path.into(),
                since: 0,
                skip: 0,
            };
            assert_eq!(db(&dirs, &home, &at), Err(bridge::ERR_ARGS), "{path}");
        }
        assert_eq!(
            dbs(&dirs, &home.join("none"), &ops::UsageFrom::default()),
            ops::UsageDbs::default()
        );
        let _ = std::fs::remove_dir_all(&home);
    }

    #[cfg(not(target_os = "macos"))]
    #[test]
    fn the_sign_in_is_given_only_when_asked_and_is_never_printed() {
        let home = home("sign-in");
        let dirs = Dirs::home_only(&home);
        std::fs::create_dir_all(home.join(".claude")).unwrap();
        assert_eq!(
            sign_in(&dirs, ops::ClaudeAsk { organization: true }),
            ops::ClaudeSignIn::default(),
            "signed out"
        );
        std::fs::write(
            home.join(".claude/.credentials.json"),
            r#"{"claudeAiOauth":{"accessToken":"fake-distro-token"}}"#,
        )
        .unwrap();
        std::fs::write(
            home.join(".claude.json"),
            r#"{"oauthAccount":{"organizationUuid":"org-of-the-distro"}}"#,
        )
        .unwrap();
        let usage = Usage::default();
        let place = || (Dirs::home_only(&home), home.join(".local/share"));
        let read = usage
            .answer(&place, ops::ACCOUNT_CLAUDE, json!({}))
            .unwrap()
            .unwrap();
        assert_eq!(
            read,
            json!({ "token": "fake-distro-token", "organization": null, "unreadable": false })
        );
        let both: ops::ClaudeSignIn = serde_json::from_value(
            usage
                .answer(&place, ops::ACCOUNT_CLAUDE, json!({ "organization": true }))
                .unwrap()
                .unwrap(),
        )
        .unwrap();
        assert_eq!(both.organization.as_deref(), Some("org-of-the-distro"));
        assert!(!format!("{both:?}").contains("fake-distro-token"));
        std::fs::write(home.join(".claude/.credentials.json"), "not json").unwrap();
        assert!(sign_in(&dirs, ops::ClaudeAsk::default()).unreadable);
        // Not one of this module's kinds: handed back untouched.
        assert_eq!(
            usage.answer(&place, ops::WHICH, json!({ "names": [] })),
            Err(json!({ "names": [] }))
        );
        let _ = std::fs::remove_dir_all(&home);
    }

    #[test]
    fn metrics_take_the_apps_prices_and_refuse_what_is_no_session() {
        let home = home("metrics");
        let usage = Usage::default();
        let place = || (Dirs::home_only(&home), home.join(".local/share"));
        let none = usage
            .answer(
                &place,
                ops::METRICS_READ,
                json!({ "sessions": [{ "agent": "codex", "id": "019a8f3e-1111-7222-8333-444455556666" }] }),
            )
            .unwrap()
            .unwrap();
        assert_eq!(
            none,
            json!({ "reports": [null], "prices": null }),
            "no log: unknown"
        );
        let catalog = Catalog {
            checked_at: 1_790_000_000,
            ..Catalog::default()
        };
        usage
            .answer(
                &place,
                ops::METRICS_PRICES,
                json!({ "catalog": serde_json::to_value(&catalog).unwrap() }),
            )
            .unwrap()
            .unwrap();
        let read: ops::MetricsRead = serde_json::from_value(
            usage
                .answer(&place, ops::METRICS_READ, json!({ "sessions": [] }))
                .unwrap()
                .unwrap(),
        )
        .unwrap();
        assert_eq!(read.prices, Some(1_790_000_000));
        for bad in [
            json!({ "sessions": [{ "agent": "no-such-agent", "id": "x" }] }),
            json!({ "sessions": [{ "agent": "codex", "id": "" }] }),
            json!({ "catalog": 7 }),
        ] {
            let op = if bad.get("catalog").is_some() {
                ops::METRICS_PRICES
            } else {
                ops::METRICS_READ
            };
            assert_eq!(usage.answer(&place, op, bad).unwrap(), Err(bridge::ERR_ARGS));
        }
        let _ = std::fs::remove_dir_all(&home);
    }
}
