//! The deep memory's raw index (docs/adr/0009-deep-memory.md, L0): now and then, what was said in
//! this computer's sessions (`vults_agents::memory_source`: the transcripts of Claude Code, Codex,
//! Grok Build and Antigravity, the databases of OpenCode and Hermes Agent) is read from where the
//! last pass left each one, into the store (`vults_store::transcripts`, which redacts). A
//! connected WSL distro's are read by its bridge with the same readers (protocol 16), redacted
//! there, and kept under that machine. Local files and the bridge's stdio only, no request and no
//! model: nothing here needs the network gate. Off unless Zeca's memory and the *Deep memory* lab
//! are both on.

use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tauri::AppHandle;
use vults_agents::memory_source::{self, Found};
use vults_agents::transcript;
use vults_agents::transcript_db::{self, SessionDb};

use vults_protocol::MachineId;
use vults_store::transcripts::{KEEP_DAYS, Role, Said, Session, Source};

/// After start-up settles, then every ten minutes.
const FIRST: Duration = Duration::from_secs(90);
const EVERY: Duration = Duration::from_secs(600);
/// Most bytes one pass reads in all (about two seconds): a first read of a large history goes in
/// passes, the next one soon after, so the app never holds the store long.
const PASS_BYTES: u64 = 128 * 1024 * 1024;
const BEHIND: Duration = Duration::from_secs(5);
const DAY_MS: i64 = 24 * 3600 * 1000;

pub fn start(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FIRST).await;
        loop {
            let mut wait = EVERY;
            // The kept days hold with the Lab off too: what was read leaves when its days run out,
            // not only when the reading goes on.
            let _ = tauri::async_runtime::spawn_blocking(prune).await;
            if on(&app) {
                match tauri::async_runtime::spawn_blocking(pass).await {
                    Ok(Ok(true)) => wait = BEHIND,
                    Ok(Err(e)) => tracing::warn!(error = %e, "memory index"),
                    _ => {}
                }
                // Each distro turned on and connected now (with its Lab on): none is started for this.
                let distros = crate::machines::usage::connected(&app);
                if !distros.is_empty() {
                    let runtime = tokio::runtime::Handle::current();
                    let read = tauri::async_runtime::spawn_blocking(move || distros_pass(&runtime, distros));
                    match read.await {
                        Ok(Ok(true)) => wait = BEHIND,
                        Ok(Err(e)) => tracing::warn!(error = %e, "memory index: distros"),
                        _ => {}
                    }
                }
                // After the index's pass, never beside it: the digest reads what it wrote, and
                // waits for a first read to finish so it digests the newest sessions first.
                if wait == EVERY {
                    super::digest::pass(&app).await;
                }
            }
            tokio::time::sleep(wait).await;
        }
    });
}

fn on(app: &AppHandle) -> bool {
    crate::settings::memory(app) && crate::settings::lab(app, vults_core::labs::Lab::DeepMemory)
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| i64::try_from(d.as_millis()).unwrap_or(i64::MAX))
}

/// The messages past their days, and the notes of which items were given past theirs.
fn prune() {
    let Ok(mut store) = vults_store::Store::open(&crate::history::dir()) else {
        return;
    };
    let now = now_ms();
    if let Err(e) = store.transcript_prune(now - KEEP_DAYS * DAY_MS) {
        tracing::warn!(error = %e, "memory index: prune");
    }
    if let Err(e) = store.item_uses_prune(now) {
        tracing::warn!(error = %e, "memory index: uses prune");
    }
}

/// One pass: read each session touched inside the kept days, newest first. True
/// when it stopped at its budget with more to read.
fn pass() -> Result<bool, String> {
    let mut store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
    let cutoff = now_ms() - KEEP_DAYS * DAY_MS;
    let own = store.chat_sessions().map_err(|e| e.to_string())?;
    repair_once(&mut store);
    let (dirs, data_home) = (crate::paths::agent_dirs(), crate::paths::agent_data_home());
    let here = MachineId::local();
    let mut budget = PASS_BYTES;
    // A session untouched since the cutoff would only bring back words the prune just dropped.
    for found in memory_source::list(&dirs, &data_home, cutoff, Some(&crate::paths::chat_dir())) {
        if budget == 0 {
            return Ok(true);
        }
        if own.contains(&found.session) {
            continue;
        }
        let mut read = |cursor| {
            let (agent, session, path) = (&found.agent, &found.session, &found.path);
            memory_source::read(
                &dirs,
                &data_home,
                agent,
                session,
                path,
                cursor,
                CHUNK,
                DB_MESSAGES,
            )
        };
        match read_found(&mut store, &here, &found, budget, &mut read) {
            Ok(used) => budget = budget.saturating_sub(used),
            // One unreadable session is passed over, not the end of the pass.
            Err(e) => tracing::debug!(error = %e, agent = %found.agent, "memory index"),
        }
    }
    Ok(false)
}

/// How long one pass may spend on one distro: a slow or busy bridge is gone on with next pass.
const DISTRO_PASS: Duration = Duration::from_secs(90);

/// One pass over the connected distros' sessions, read there by each bridge (the same readers,
/// redacted before they cross) and kept under that machine. True when it stopped at its budget
/// with more to read.
fn distros_pass(
    runtime: &tokio::runtime::Handle,
    distros: Vec<crate::machines::usage::Connected>,
) -> Result<bool, String> {
    let mut store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
    let cutoff = now_ms() - KEEP_DAYS * DAY_MS;
    let own = store.chat_sessions().map_err(|e| e.to_string())?;
    let mut budget = PASS_BYTES;
    for distro in distros {
        let until = std::time::Instant::now() + DISTRO_PASS;
        let listed = runtime.block_on(crate::machines::usage::memory_sessions(&distro.requests, cutoff));
        // An older bridge has no `memory.*` (it is replaced on its next start), or it is busy.
        let listed = match listed {
            Ok(listed) => listed,
            Err(e) => {
                tracing::debug!(machine = %distro.machine, error = e.code(), "memory index: a distro");
                continue;
            }
        };
        for s in listed.sessions {
            if budget == 0 {
                return Ok(true);
            }
            if own.contains(&s.session) || std::time::Instant::now() >= until {
                continue;
            }
            let found = Found {
                agent: s.agent,
                session: s.session,
                path: s.path,
                modified_ms: s.modified_ms,
                root: s.root,
            };
            let mut read = |cursor| {
                let at = vults_protocol::bridge::ops::MemoryAt {
                    agent: found.agent.clone(),
                    session: found.session.clone(),
                    path: found.path.clone(),
                    cursor,
                };
                let step = runtime
                    .block_on(crate::machines::usage::memory_read(&distro.requests, &at))
                    .map_err(|e| e.code().to_string())?;
                Ok(from_wire(step))
            };
            match read_found(&mut store, &distro.machine, &found, budget, &mut read) {
                Ok(used) => budget = budget.saturating_sub(used),
                Err(e) => {
                    tracing::debug!(machine = %distro.machine, error = %e, "memory index: a distro's session")
                }
            }
        }
    }
    Ok(false)
}

fn from_wire(step: vults_protocol::bridge::ops::MemoryStep) -> memory_source::Read {
    memory_source::Read {
        messages: step
            .messages
            .into_iter()
            .map(|m| transcript::Message {
                role: if m.user {
                    transcript::Role::User
                } else {
                    transcript::Role::Agent
                },
                text: m.text,
                ms: m.ms,
                outside: m.outside,
            })
            .collect(),
        next: step.next,
        outside: step.outside,
        cwd: step.cwd,
    }
}

/// Most bytes of a transcript, and messages of a database, one read of this computer's takes.
const CHUNK: u64 = vults_agents::usage_scan::CHUNK;
const DB_MESSAGES: usize = 200;

/// The session databases of this computer's agents that exist, opened read-only.
fn databases() -> Vec<Box<dyn SessionDb>> {
    transcript_db::machine(&crate::paths::agent_dirs(), &crate::paths::agent_data_home())
}

/// Once: sessions kept before the readers knew a subagent's answer carries what it read get
/// marked outside when one of their subagents read the web or an MCP server's tool. A marker
/// file beside the store says it ran.
fn repair_once(store: &mut vults_store::Store) {
    let mark = crate::history::dir().join("deep-memory-subagents-1");
    if mark.exists() {
        return;
    }
    let here = MachineId::local();
    let mut tainted = Vec::new();
    for (session, path) in store.transcript_sessions("claude").unwrap_or_default() {
        if transcript::subagents_outside(Path::new(&path)) {
            tainted.push(("claude", session));
        }
    }
    for db in databases() {
        for (session, _) in store.transcript_sessions(db.agent()).unwrap_or_default() {
            if db.children_outside(&session).unwrap_or(true) {
                tainted.push((db.agent(), session));
            }
        }
    }
    let marked = tainted
        .iter()
        .filter(|(agent, session)| store.transcript_taint(&here, agent, session).is_ok())
        .count();
    tracing::info!(
        marked,
        "memory index: sessions whose subagents read outside content"
    );
    if marked == tainted.len() {
        let _ = std::fs::write(mark, "");
    }
}

/// Reads one session from its cursor, by `read`, as far as `budget` allows, into the store under
/// `machine`. Returns what it used of the budget: a transcript's bytes, a database's text.
pub(crate) fn read_found(
    store: &mut vults_store::Store,
    machine: &MachineId,
    found: &Found,
    budget: u64,
    read: &mut dyn FnMut(u64) -> Result<memory_source::Read, String>,
) -> Result<u64, String> {
    let mut cursor = store
        .transcript_offset(machine, &found.agent, &found.session)
        .map_err(|e| e.to_string())?
        .unwrap_or(0);
    let mut session = Session {
        machine: machine.clone(),
        agent: found.agent.clone(),
        session: found.session.clone(),
        root: found.root.clone(),
        path: found.path.clone(),
        source: Source::Reader,
    };
    let mut used = 0;
    loop {
        let step = read(cursor)?;
        if step.next == cursor {
            return Ok(used);
        }
        if let Some(cwd) = step.cwd {
            session.root = cwd;
        }
        let said: Vec<Said> = step
            .messages
            .into_iter()
            .map(|m| Said {
                role: match m.role {
                    transcript::Role::User => Role::User,
                    transcript::Role::Agent => Role::Agent,
                },
                text: m.text,
                // A line with no time is as old as the session's last change.
                ms: m.ms.unwrap_or(found.modified_ms),
                outside: m.outside,
            })
            .collect();
        let text: usize = said.iter().map(|m| m.text.len()).sum();
        // The store marks an agent's words after an earlier outside read itself.
        store
            .transcript_append(&session, &said, step.next, step.outside, found.modified_ms)
            .map_err(|e| e.to_string())?;
        used += if found.path.is_empty() {
            u64::try_from(text.max(1)).unwrap_or(u64::MAX)
        } else {
            step.next.abs_diff(cursor)
        };
        cursor = step.next;
        if used >= budget {
            return Ok(used);
        }
    }
}

#[cfg(test)]
#[test]
fn the_bridge_cuts_a_message_where_the_store_does() {
    assert_eq!(
        vults_protocol::bridge::ops::MAX_MEMORY_TEXT,
        vults_store::transcripts::MAX_TEXT
    );
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    fn found(agent: &str, session: &str, path: &Path) -> Found {
        Found {
            agent: agent.into(),
            session: session.into(),
            path: path.to_string_lossy().into_owned(),
            modified_ms: 5,
            root: String::new(),
        }
    }

    #[test]
    fn a_transcript_is_read_once_from_its_cursor() {
        let dir = std::env::temp_dir().join(format!("vults-memory-index-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let mut store = vults_store::Store::open(&dir.join("store")).unwrap();
        let path = dir.join("abc-1.jsonl");
        std::fs::write(
            &path,
            concat!(
                r#"{"type":"user","cwd":"/w/app","timestamp":"2026-12-14T10:00:00Z","message":{"role":"user","content":"Rename the migrations folder"}}"#,
                "\n",
                r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"Renamed it"}]}}"#,
                "\n"
            ),
        )
        .unwrap();
        let f = found("claude", "abc-1", &path);
        let mut read = |cursor| {
            let step = transcript::step("claude", &path, cursor).map_err(|e| e.to_string())?;
            Ok(memory_source::Read {
                messages: step.messages,
                next: step.next,
                outside: step.outside,
                cwd: step.cwd,
            })
        };
        let here = MachineId::local();
        assert!(read_found(&mut store, &here, &f, u64::MAX, &mut read).unwrap() > 0);
        assert_eq!(
            read_found(&mut store, &here, &f, u64::MAX, &mut read).unwrap(),
            0,
            "read once"
        );
        let hits = store.transcript_search("migrations folder", 5).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(
            (hits[0].session.as_str(), hits[0].root.as_str()),
            ("abc-1", "/w/app")
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_distro_s_session_is_kept_under_its_machine_from_its_own_cursor() {
        let dir = std::env::temp_dir().join(format!("vults-memory-index-distro-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let mut store = vults_store::Store::open(&dir.join("store")).unwrap();
        let distro: MachineId = "wsl:arch".parse().unwrap();
        let f = Found {
            root: "/home/me/w".into(),
            ..found("opencode", "ses_1", Path::new(""))
        };
        let mut asked = Vec::new();
        let mut read = |cursor: u64| {
            asked.push(cursor);
            let messages = if cursor == 0 {
                vec![transcript::Message {
                    role: transcript::Role::User,
                    text: "Bump the distro's toolchain".into(),
                    ms: Some(7),
                    outside: false,
                }]
            } else {
                Vec::new()
            };
            Ok(memory_source::Read {
                next: if cursor == 0 { 3 } else { cursor },
                messages,
                ..Default::default()
            })
        };
        read_found(&mut store, &distro, &f, u64::MAX, &mut read).unwrap();
        read_found(&mut store, &distro, &f, u64::MAX, &mut read).unwrap();
        assert_eq!(asked, [0, 3, 3], "the second pass starts where the first left");
        assert_eq!(
            store.transcript_offset(&distro, "opencode", "ses_1").unwrap(),
            Some(3)
        );
        assert_eq!(
            store
                .transcript_offset(&MachineId::local(), "opencode", "ses_1")
                .unwrap(),
            None
        );
        let hits = store.transcript_search("toolchain", 5).unwrap();
        assert_eq!((hits.len(), hits[0].root.as_str()), (1, "/home/me/w"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
