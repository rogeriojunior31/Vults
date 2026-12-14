//! The deep memory's digest (docs/adr/0009-deep-memory.md, L1): after a session has been quiet for
//! half an hour, a small model reads the part not digested yet, beside the project's known items,
//! and answers with operations on them (`vults_zeca::digest`); the store applies what holds. A
//! request on the user's behalf: behind its own lab (which needs the deep memory's), Zeca's
//! memory, and the gate's daily budget. A usage limit stops the pass and leaves every session
//! pending; three failures in a row stop it too.

use tauri::AppHandle;
use vults_store::items::{ItemOp, Pending, Piece};
use vults_zeca::digest::{self, Candidate, Op, Scope, Speaker};

/// A session is digested once it has said nothing for this long: a turn going on is not read
/// half-way.
const QUIET_MS: i64 = 30 * 60 * 1000;
/// Only sessions active this recently: turning the digest on never reads the whole history.
const RECENT_MS: i64 = 7 * 24 * 3600 * 1000;
/// Sessions looked at per pass; the gate's budget bounds the day.
const PER_PASS: usize = 5;
/// Characters of a session per call (about 6k tokens), and known items shown with it.
const PIECE_CHARS: usize = 24_000;
const CANDIDATES: usize = 20;
const FAILURES: u32 = 3;

fn on(app: &AppHandle) -> bool {
    crate::settings::memory(app) && crate::settings::lab(app, vults_core::labs::Lab::DeepMemoryDigest)
}

async fn store<T: Send + 'static>(
    work: impl FnOnce(&mut vults_store::Store) -> Result<T, vults_store::Error> + Send + 'static,
) -> Option<T> {
    tauri::async_runtime::spawn_blocking(move || {
        vults_store::Store::open(&crate::history::dir()).and_then(|mut s| work(&mut s))
    })
    .await
    .ok()?
    .inspect_err(|e| tracing::warn!(error = %e, "memory digest"))
    .ok()
}

/// One pass: the newest quiet sessions, one piece each, until the budget, a limit or three
/// failures in a row say stop.
pub async fn pass(app: &AppHandle) {
    if !on(app) || !vults_chat::summary::installed() {
        return;
    }
    let now = crate::traces::now_ms();
    let Some(pending) = store(move |s| s.digest_pending(now - QUIET_MS, now - RECENT_MS, PER_PASS)).await
    else {
        return;
    };
    let dir = crate::paths::chat_dir();
    let _ = std::fs::create_dir_all(&dir);
    let mut failures = 0;
    for p in pending {
        match one(app, &p, &dir).await {
            Outcome::Done => failures = 0,
            Outcome::Stop => return,
            Outcome::Failed(e) => {
                tracing::info!(error = %e, "a session's digest failed; it is tried again later");
                let t = p.transcript;
                store(move |s| s.digest_failed(t, &e, crate::traces::now_ms())).await;
                failures += 1;
                if failures >= FAILURES {
                    return;
                }
            }
        }
    }
}

enum Outcome {
    Done,
    /// Off, spent, or the plan's limit: nothing more this pass, nothing marked.
    Stop,
    Failed(String),
}

async fn one(app: &AppHandle, p: &Pending, dir: &std::path::Path) -> Outcome {
    let (t, after) = (p.transcript, p.upto_seq);
    let Some(piece) = store(move |s| s.digest_piece(t, after, PIECE_CHARS)).await else {
        return Outcome::Stop;
    };
    let (Some(first), Some(last)) = (piece.first(), piece.last()) else {
        return Outcome::Done;
    };
    let (from_seq, to_seq) = (first.seq, last.seq);
    // Words said after an outside read mark what comes of them; the rest of the session does not.
    let outside = piece.iter().any(|l| l.outside);
    let words: String = piece
        .iter()
        .map(|l| l.text.as_str())
        .collect::<Vec<_>>()
        .join(" ");
    let (machine, root) = (p.machine.clone(), p.root.clone());
    let known = store(move |s| s.item_candidates(&machine, &root, &words, CANDIDATES))
        .await
        .unwrap_or_default();
    let candidates: Vec<Candidate> = known
        .into_iter()
        .map(|i| Candidate {
            id: i.id,
            kind: i.kind,
            text: i.text,
        })
        .collect();
    let said: Vec<(Speaker, String)> = piece
        .into_iter()
        .map(|l| (if l.user { Speaker::User } else { Speaker::Agent }, l.text))
        .collect();
    let project = if p.root.is_empty() {
        "(unknown folder)"
    } else {
        p.root.as_str()
    };
    let text = digest::prompt(project, &candidates, &said);

    use vults_connectors::Gate as _;
    let gate = crate::gate::shared(app);
    // The switch and the budget: off, or spent, nothing leaves.
    if !gate.allow(crate::gate::DIGEST) {
        return Outcome::Stop;
    }
    let started = std::time::Instant::now();
    let answer = vults_chat::summary::summarize(digest::SYSTEM, &text, dir).await;
    gate.done(crate::gate::DIGEST, answer.is_ok(), started.elapsed());
    let answer = match answer {
        Ok(a) => a,
        Err(e) if vults_chat::resume::usage_limit(&e) => return Outcome::Stop,
        Err(e) => return Outcome::Failed(e),
    };
    let parsed = match digest::parse(&answer, &candidates) {
        Ok(d) => d,
        // A limit can come back as the answer's text.
        Err(_) if vults_chat::resume::usage_limit(&answer) => return Outcome::Stop,
        Err(e) => return Outcome::Failed(e),
    };
    // Kept only if the user still wants it: the call may have outlived a switch turned off.
    if !on(app) {
        return Outcome::Stop;
    }
    let ops: Vec<ItemOp> = parsed.ops.into_iter().map(item_op).collect();
    let piece = Piece {
        transcript: p.transcript,
        machine: p.machine.clone(),
        agent: p.agent.clone(),
        session: p.session.clone(),
        root: p.root.clone(),
        from_seq,
        to_seq,
        outside,
    };
    let refused = parsed.refused.len();
    match store(move |s| s.items_apply(&piece, &ops, crate::traces::now_ms())).await {
        Some(applied) => {
            tracing::debug!(
                applied = applied.applied,
                refused = refused + applied.refused.len(),
                "memory digest"
            );
            Outcome::Done
        }
        None => Outcome::Stop,
    }
}

fn item_op(op: Op) -> ItemOp {
    match op {
        Op::Add {
            kind,
            scope,
            text,
            keywords,
        } => ItemOp::Add {
            kind,
            about_user: scope == Scope::User,
            text,
            keywords,
        },
        Op::Confirm { id } => ItemOp::Confirm { id },
        Op::Supersede { id, text, reason } => ItemOp::Supersede { id, text, reason },
        Op::Close { id, done, reason } => ItemOp::Close { id, done, reason },
    }
}
