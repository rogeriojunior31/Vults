//! The deep memory's raw index (docs/adr/0009-deep-memory.md, L0): now and then, what was said in
//! Claude Code's, Codex's, Grok Build's and Antigravity's sessions on this computer is read from their transcripts, and
//! OpenCode's and Hermes Agent's from their databases, from where the last pass left each one,
//! into the store (`vults_store::transcripts`, which redacts). Local files only, no request and no model: nothing here needs the network gate. Off unless Zeca's
//! memory and the *Deep memory* lab are both on.

use std::collections::HashSet;
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tauri::AppHandle;
use vults_agents::transcript;
use vults_agents::transcript_db::{self, SessionDb};
use vults_agents::usage_scan::{self, Kind};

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
            if on(&app) {
                match tauri::async_runtime::spawn_blocking(pass).await {
                    Ok(Ok(true)) => wait = BEHIND,
                    Ok(Err(e)) => tracing::warn!(error = %e, "memory index"),
                    _ => {}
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

/// One pass: prune, then read each transcript touched inside the kept days, newest first. True
/// when it stopped at its budget with more to read.
fn pass() -> Result<bool, String> {
    let mut store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
    let cutoff = now_ms() - KEEP_DAYS * DAY_MS;
    store.transcript_prune(cutoff).map_err(|e| e.to_string())?;
    let own = store.chat_sessions().map_err(|e| e.to_string())?;
    repair_once(&mut store);
    let dirs = crate::paths::agent_dirs();
    let chat = grok_folder(&crate::paths::chat_dir());
    // Grok's sessions run by the chat (or its model list) live under the chat's folder; a deleted
    // conversation's are no longer in `own`.
    let grok = transcript::grok_logs(&dirs)
        .into_iter()
        .filter(move |p| {
            !p.ancestors()
                .nth(3)
                .and_then(|d| d.file_name())
                .is_some_and(|f| f.to_string_lossy().trim_start_matches('-').starts_with(&chat))
        })
        .map(|p| ("grok", p));
    let chat_dir = crate::paths::chat_dir();
    let agy_folders = vults_agents::transcript_agy::workspaces(&dirs);
    let agy = vults_agents::transcript_agy::logs(&dirs).into_iter().filter(|p| {
        let folder = transcript::session_id("antigravity", p).and_then(|id| agy_folders.get(&id));
        !folder.is_some_and(|f| Path::new(f).starts_with(&chat_dir))
    });
    let mut logs: Vec<(i64, &'static str, std::path::PathBuf)> = usage_scan::machine_logs(&dirs)
        .into_iter()
        .map(|(kind, p)| (agent_of(kind), p))
        .chain(grok)
        .chain(agy.map(|p| ("antigravity", p)))
        .filter_map(|(agent, path)| {
            // A transcript untouched since the cutoff would only bring back words the prune
            // just dropped.
            let modified = modified_ms(&path)?;
            (modified >= cutoff).then_some((modified, agent, path))
        })
        .collect();
    logs.sort_by_key(|l| std::cmp::Reverse(l.0));
    let mut budget = PASS_BYTES;
    for (modified, agent, path) in logs {
        if budget == 0 {
            return Ok(true);
        }
        // Its transcript lines carry no folder; its prompt history does.
        let root = transcript::session_id(agent, &path)
            .filter(|_| agent == "antigravity")
            .and_then(|id| agy_folders.get(&id).cloned())
            .unwrap_or_default();
        match read_one(&mut store, agent, &path, modified, &own, budget, root) {
            Ok(read) => budget = budget.saturating_sub(read),
            // One unreadable file is passed over, not the end of the pass.
            Err(e) => tracing::debug!(error = %e, path = %path.display(), "memory index"),
        }
    }
    for db in databases() {
        match read_db(&mut store, db.as_ref(), cutoff, &own, budget) {
            Ok(0) => return Ok(true),
            Ok(left) => budget = left,
            Err(e) => tracing::debug!(error = %e, agent = db.agent(), "memory index"),
        }
    }
    Ok(false)
}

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

/// A database's main sessions updated since `cutoff`, newest first, each from its cursor (its last
/// message read). A message counts as its text's bytes against `budget`; returns what is left.
fn read_db(
    store: &mut vults_store::Store,
    db: &dyn SessionDb,
    cutoff: i64,
    own: &HashSet<String>,
    mut budget: u64,
) -> Result<u64, String> {
    const SESSIONS: usize = 500;
    const MESSAGES: usize = 200;
    let here = MachineId::local();
    for s in db.sessions(cutoff, SESSIONS)? {
        if own.contains(&s.id) {
            continue;
        }
        let session = Session {
            machine: here.clone(),
            agent: db.agent().into(),
            session: s.id,
            root: s.cwd,
            path: String::new(),
            source: Source::Reader,
        };
        // The store marks an agent's words after an earlier outside read itself.
        let mut after = store
            .transcript_offset(&here, db.agent(), &session.session)
            .map_err(|e| e.to_string())?
            .unwrap_or(0);
        loop {
            if budget == 0 {
                return Ok(0);
            }
            let step = db.step(&session.session, after, MESSAGES, false)?;
            if step.next == after {
                break;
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
                    ms: m.ms.unwrap_or(s.updated_ms),
                    outside: m.outside,
                })
                .collect();
            let bytes: usize = said.iter().map(|m| m.text.len()).sum();
            budget = budget.saturating_sub(u64::try_from(bytes.max(1)).unwrap_or(u64::MAX));
            store
                .transcript_append(&session, &said, step.next, step.outside, s.updated_ms)
                .map_err(|e| e.to_string())?;
            after = step.next;
        }
    }
    Ok(budget)
}

fn modified_ms(path: &Path) -> Option<i64> {
    let at = std::fs::metadata(path).ok()?.modified().ok()?;
    let ms = at.duration_since(UNIX_EPOCH).ok()?.as_millis();
    i64::try_from(ms).ok()
}

/// Reads one transcript from its cursor, as far as `budget` allows. Returns the bytes read.
/// The folder name Grok keeps a working folder's sessions under: each run of other characters
/// than letters and digits becomes one `-` (compared without a leading or trailing one).
fn grok_folder(dir: &Path) -> String {
    let mut out = String::new();
    for c in dir.to_string_lossy().chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.ends_with('-') {
            out.push('-');
        }
    }
    out.trim_matches('-').to_owned()
}

fn agent_of(kind: Kind) -> &'static str {
    match kind {
        Kind::Claude => "claude",
        Kind::Codex => "codex",
    }
}

fn read_one(
    store: &mut vults_store::Store,
    agent: &str,
    path: &Path,
    modified: i64,
    own: &HashSet<String>,
    budget: u64,
    root: String,
) -> Result<u64, String> {
    let Some(id) = transcript::session_id(agent, path) else {
        return Ok(0);
    };
    if own.contains(&id) {
        return Ok(0);
    }
    let here = MachineId::local();
    let mut offset = store
        .transcript_offset(&here, agent, &id)
        .map_err(|e| e.to_string())?
        .unwrap_or(0);
    let mut session = Session {
        machine: here,
        agent: agent.to_owned(),
        session: id,
        root,
        path: path.to_string_lossy().into_owned(),
        source: Source::Reader,
    };
    let mut read = 0;
    loop {
        let step = transcript::step(agent, path, offset).map_err(|e| e.to_string())?;
        if step.next == offset {
            return Ok(read);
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
                // A line with no time is as old as the file's last change.
                ms: m.ms.unwrap_or(modified),
                outside: m.outside,
            })
            .collect();
        store
            .transcript_append(&session, &said, step.next, step.outside, modified)
            .map_err(|e| e.to_string())?;
        read += step.next.abs_diff(offset);
        offset = step.next;
        if read >= budget {
            return Ok(read);
        }
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn a_transcript_is_read_once_and_the_chat_s_own_is_skipped() {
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
        let none = HashSet::new();
        let read = read_one(&mut store, "claude", &path, 5, &none, u64::MAX, String::new()).unwrap();
        assert!(read > 0);
        assert_eq!(
            read_one(&mut store, "claude", &path, 5, &none, u64::MAX, String::new()).unwrap(),
            0
        );
        let hits = store.transcript_search("migrations folder", 5).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(
            (hits[0].session.as_str(), hits[0].root.as_str()),
            ("abc-1", "/w/app")
        );

        let own = HashSet::from(["chat-1".to_string()]);
        let chat = dir.join("chat-1.jsonl");
        std::fs::copy(&path, &chat).unwrap();
        assert_eq!(
            read_one(&mut store, "claude", &chat, 5, &own, u64::MAX, String::new()).unwrap(),
            0
        );
        assert_eq!(store.transcript_search("migrations folder", 5).unwrap().len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn grok_names_a_folder_by_its_letters_and_digits() {
        assert_eq!(
            grok_folder(Path::new(r"C:\Users\me\AppData\Local\Vults\chat")),
            "C-Users-me-AppData-Local-Vults-chat"
        );
        assert_eq!(
            grok_folder(Path::new("/home/me/.local/share/vults/chat")),
            "home-me-local-share-vults-chat"
        );
    }
}
