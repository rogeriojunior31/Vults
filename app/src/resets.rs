//! Using a plan's banked reset from Activity → Plans (docs/adr/0007-plan-resets.md, options B
//! and C). It spends account value and cannot be undone, so it is only ever a confirmed click,
//! through the network gate with its own feature and budget, one audit row per attempt.
//!
//! Codex: `account/rateLimitResetCredit/consume` through the `codex` the user logged into; Vults
//! reads no credential. Claude: Anthropic's own endpoints with Claude Code's sign-in, read only
//! for the call and only with **Settings → General → Claude's banked resets** on
//! (`vults_chat::claude_resets`).
//!
//! Each attempt has an idempotency key kept on disk until a settled answer: a timeout, a crash or
//! a restart retries with the same key, so a provider never spends two resets for one click.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::AppHandle;
use vults_agents::resets::{ClaudeResets, ResetOutcome, SignIn};
use vults_agents::usage::Credits;
use vults_connectors::Gate;
use vults_core::audit::{Act, Actor, Audit};
use vults_protocol::MachineId;

/// Claude's banked resets are read this often while the switch is on: the count moves slowly.
const EVERY: Duration = Duration::from_secs(30 * 60);
const MAX_WAIT: Duration = Duration::from_secs(4 * 3600);

/// Claude's last read on each machine: the count shown and the grant a click would use. Cleared
/// when its switch goes off.
static CLAUDE: Mutex<BTreeMap<MachineId, ClaudeResets>> = Mutex::new(BTreeMap::new());
/// One attempt at a time per provider (one login each): a second click waits for the first.
static CODEX_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static CLAUDE_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static WAKE: tokio::sync::Notify = tokio::sync::Notify::const_new();

/// Pending idempotency keys, one per provider, until that attempt has a settled answer.
#[derive(Debug, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
struct Keys(BTreeMap<String, String>);

impl Keys {
    fn load(path: &Path) -> Self {
        std::fs::read_to_string(path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default()
    }

    /// Written before the request goes out, so a crash mid-request keeps the key.
    fn save(&self, path: &Path) -> std::io::Result<()> {
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_vec(self).map_err(std::io::Error::other)?)?;
        std::fs::rename(&tmp, path)
    }

    /// The pending attempt's key, or a fresh one for a new attempt.
    fn key_for(&mut self, agent: &str, fresh: impl FnOnce() -> String) -> String {
        self.0.entry(agent.to_owned()).or_insert_with(fresh).clone()
    }

    /// After a settled answer the next click is a new attempt; an unsettled one keeps its key.
    fn answered(&mut self, agent: &str, outcome: ResetOutcome) {
        if outcome.settled() {
            self.0.remove(agent);
        }
    }
}

/// The least time between two reads of Claude's banked resets, across restarts too: an app
/// started again and again (an update, a crash, development) must not ask Anthropic each time.
const MIN_GAP: Duration = Duration::from_secs(5 * 60);

fn last_read_path() -> PathBuf {
    crate::paths::data_dir().join("claude-resets-read")
}

/// How long to wait before the first read, from when the last one was asked (Unix seconds).
/// Nothing kept, a time in the future or one long past: no wait.
fn first_wait(last: Option<i64>, now: i64) -> Duration {
    let gap = i64::try_from(MIN_GAP.as_secs()).unwrap_or(i64::MAX);
    match last {
        Some(at) if at <= now && now - at < gap => {
            Duration::from_secs(u64::try_from(gap - (now - at)).unwrap_or(0))
        }
        _ => Duration::ZERO,
    }
}

fn keys_path() -> PathBuf {
    crate::paths::data_dir().join("plan-resets.json")
}

/// A random version-4 UUID's shape (what Codex recommends), from the std's random hasher keys.
fn new_key() -> String {
    let hex = format!("{}{}", crate::traces::new_id(), crate::traces::new_id());
    format!(
        "{}-{}-4{}-a{}-{}",
        &hex[0..8],
        &hex[8..12],
        &hex[13..16],
        &hex[17..20],
        &hex[20..32]
    )
}

/// Where an account lives and how its Claude Code and its sign-in are reached: this computer,
/// or a connected distro through its bridge.
pub(crate) enum Place {
    Here,
    Distro(crate::machines::usage::Connected),
}

impl Place {
    /// The place of `machine`'s accounts, when it can be asked now.
    pub(crate) fn of(app: &AppHandle, machine: &MachineId) -> Option<Self> {
        if machine.is_local() {
            Some(Self::Here)
        } else {
            crate::machines::usage::one(app, machine).map(Self::Distro)
        }
    }

    pub(crate) fn machine(&self) -> MachineId {
        match self {
            Self::Here => MachineId::local(),
            Self::Distro(distro) => distro.machine.clone(),
        }
    }

    /// What starts that machine's CLI, and a folder there to start it in: the app's own empty
    /// chat folder here, the user's home in a distro.
    pub(crate) fn launcher(
        &self,
        app: &AppHandle,
    ) -> (std::sync::Arc<dyn vults_chat::launch::Launcher>, PathBuf) {
        match self {
            Self::Here => {
                let dir = crate::paths::chat_dir();
                let _ = std::fs::create_dir_all(&dir);
                (vults_chat::launch::local(), dir)
            }
            Self::Distro(distro) => crate::machines::chat::launch(app, &distro.machine, &distro.home),
        }
    }

    /// Claude Code's sign-in, read now from its own files where they are: by the app here, by
    /// the distro's bridge there (it crosses the bridge's stream once, in memory). Only called
    /// with **Claude usage** on, right before the one request it is for; the caller drops it
    /// with that request. An error says only that it could not be read.
    async fn sign_in(&self, organization: bool) -> Result<SignIn, &'static str> {
        match self {
            Self::Here => tauri::async_runtime::spawn_blocking(move || {
                vults_agents::resets::claude_sign_in(&crate::paths::agent_dirs(), organization)
            })
            .await
            .map_err(|_| "Could not read Claude Code's sign-in.")?
            .map_err(|_| "Could not read Claude Code's sign-in."),
            Self::Distro(distro) => crate::machines::usage::sign_in(&distro.requests, organization).await,
        }
    }
}

/// Reads the banked resets of the Claude account at `place`: Claude Code's version there, then
/// its sign-in, then the one request to Anthropic, which leaves from this app whichever machine
/// the account is on. The caller asked the gate.
pub(crate) async fn read_claude(app: &AppHandle, place: &Place) -> Result<Option<ClaudeResets>, String> {
    let (launcher, dir) = place.launcher(app);
    let version = match vults_chat::claude_resets::version(&*launcher, &dir).await {
        Ok(version) => version,
        // No Claude Code and no sign-in: nothing to read, and nothing worth a warning.
        Err(e) => {
            return match place.sign_in(false).await?.token {
                None => Ok(None),
                Some(_) => Err(e),
            };
        }
    };
    let sign_in = place.sign_in(false).await?;
    vults_chat::claude_resets::read(&version, sign_in, crate::usage::epoch_now()).await
}

/// What a machine's read gave; none when its account has nothing to offer.
pub(crate) fn keep_claude(machine: &MachineId, read: Option<ClaudeResets>) {
    let mut all = CLAUDE.lock().unwrap_or_else(|e| e.into_inner());
    match read {
        Some(read) => all.insert(machine.clone(), read),
        None => all.remove(machine),
    };
}

/// Claude's banked resets last read on `machine`, for the Plans tab beside Codex's.
pub fn claude_credits_on(machine: &MachineId) -> Option<Credits> {
    CLAUDE
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(machine)
        .map(|r| r.credits.clone())
}

pub fn wake() {
    WAKE.notify_one();
    crate::usage_machines::wake();
}

/// The switch went off: what was read goes too, of every machine.
pub fn forget_claude() {
    CLAUDE.lock().unwrap_or_else(|e| e.into_inner()).clear();
    wake();
}

/// Claude's banked-reset read, forever: only with its switch on, the screen unlocked, and the
/// gate's leave ([`crate::gate::CLAUDE_RESETS_READ`]).
pub fn start(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let gate = crate::gate::shared(&app);
        let mut wait = EVERY;
        let last = std::fs::read_to_string(last_read_path())
            .ok()
            .and_then(|t| t.trim().parse().ok());
        let first = first_wait(last, crate::usage::epoch_now());
        if !first.is_zero() {
            tracing::info!(
                seconds = first.as_secs(),
                "claude resets: read a moment ago, the next one waits"
            );
            // *Read again* still reads now.
            tokio::select! {
                () = tokio::time::sleep(first) => {}
                () = WAKE.notified() => {}
            }
        }
        loop {
            // Off, nothing is read: not the sign-in, not Anthropic.
            let on = crate::settings::claude_resets(&app);
            let locked = crate::usage::locked(&app);
            let allowed = on && !locked && gate.allow(crate::gate::CLAUDE_RESETS_READ);
            if on && !allowed {
                tracing::info!(
                    locked,
                    "claude resets: not read now (screen locked or the gate's daily budget)"
                );
            }
            if allowed {
                let started = Instant::now();
                let _ = std::fs::write(last_read_path(), crate::usage::epoch_now().to_string());
                let read = read_claude(&app, &Place::Here).await;
                gate.done(crate::gate::CLAUDE_RESETS_READ, read.is_ok(), started.elapsed());
                wait = match read {
                    Ok(read) => {
                        match &read {
                            Some(r) => tracing::info!(
                                left = r.credits.left,
                                kinds = ?r.credits.options.iter().map(|o| (o.kind, o.left)).collect::<Vec<_>>(),
                                held = ?r.held,
                                "claude resets: read"
                            ),
                            None => tracing::info!(
                                "claude resets: none reported (no sign-in, no block, or not eligible)"
                            ),
                        }
                        if crate::settings::claude_resets(&app) {
                            keep_claude(&MachineId::local(), read);
                        }
                        EVERY
                    }
                    Err(e) => {
                        // The error never carries the sign-in: only what failed.
                        tracing::warn!("claude resets: {e}");
                        (wait * 2).min(MAX_WAIT)
                    }
                };
            }
            tokio::select! {
                () = tokio::time::sleep(wait) => {}
                () = WAKE.notified() => wait = EVERY,
            }
        }
    });
}

/// The name an attempt's key is kept under: the provider, the kind of reset when Claude has
/// several, and the machine when the account is not this computer's. This computer's names are
/// the ones from before machines, so a pending attempt survives the update.
fn slot(agent: &str, kind: Option<&str>, machine: &MachineId) -> String {
    let slot = match kind {
        Some(kind) => format!("{agent}:{kind}"),
        None => agent.to_owned(),
    };
    if machine.is_local() {
        slot
    } else {
        format!("{slot}@{machine}")
    }
}

/// What a click can be answered before anything is sent.
fn refused(code: &str) -> Result<String, String> {
    Ok(code.to_owned())
}

/// The Plans tab's *Use a reset*, after its confirm: one attempt, answered with its outcome's
/// name (`reset`, `nothing-to-reset`…, or `off` / `limit` when nothing was sent).
#[tauri::command]
pub async fn plan_use_reset(
    app: AppHandle,
    window: tauri::Webview,
    agent: String,
    kind: Option<String>,
    machine: Option<String>,
) -> Result<String, String> {
    if window.label() != crate::NEST {
        return Err("only the Nest can do this".into());
    }
    let (feature, lock) = match agent.as_str() {
        "codex" => (crate::gate::CODEX_RESET, &CODEX_LOCK),
        "claude" => (crate::gate::CLAUDE_RESET, &CLAUDE_LOCK),
        _ => return Err("No reset for that plan".into()),
    };
    // The account the card is of: this computer's, or a connected distro's. A text that names
    // no machine is refused, never taken for this computer.
    let machine: MachineId = match machine.as_deref() {
        None => MachineId::local(),
        Some(text) => text.parse().map_err(|_| "No such machine".to_string())?,
    };
    let Some(place) = Place::of(&app, &machine) else {
        return Err(
            crate::machines::workspace::sentence(crate::machines::agents::Unreachable::NotConnected).into(),
        );
    };
    // Each machine's account has its own budget and trace (docs/dev/wsl.md, Q11).
    let feature = crate::gate::on(feature, &machine);
    let feature = feature.as_str();
    let on = if agent == "codex" {
        crate::settings::codex_usage(&app)
    } else {
        crate::settings::claude_resets(&app)
    };
    if !on {
        return refused("off");
    }
    let _one = lock.lock().await;
    // Claude names the grants to use, one per kind; a click never guesses one.
    let grant = if agent == "claude" {
        let next = CLAUDE
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&machine)
            .and_then(|r| match &kind {
                Some(kind) => r.grants.iter().find(|(k, _)| k == kind).map(|(_, g)| g.clone()),
                None => r.next_grant.clone(),
            });
        match next {
            Some(grant) => Some(grant),
            None => return refused(ResetOutcome::NoCredit.name()),
        }
    } else {
        None
    };
    let gate = crate::gate::shared(&app);
    if !gate.allow(feature) {
        return refused("limit");
    }
    let slot = slot(&agent, grant.as_ref().and(kind.as_deref()), &machine);
    let path = keys_path();
    let key = {
        let mut keys = Keys::load(&path);
        let key = keys.key_for(&slot, new_key);
        if keys.save(&path).is_err() {
            // Without the key on disk a crash could spend twice: nothing is sent.
            gate.done(feature, false, Duration::ZERO);
            return Err("Could not keep the reset's attempt key".into());
        }
        key
    };
    let started = Instant::now();
    let (launcher, dir) = place.launcher(&app);
    let outcome = match grant {
        // Ids of another shape send nothing, and then the sign-in is not read at all.
        Some(grant) if !vults_chat::claude_resets::redeemable(&grant, &key) => ResetOutcome::NoCredit,
        Some(grant) => match vults_chat::claude_resets::version(&*launcher, &dir).await {
            Err(_) => ResetOutcome::Failed,
            Ok(version) => match place.sign_in(true).await {
                Ok(sign_in) => vults_chat::claude_resets::redeem(&version, sign_in, &grant, &key).await,
                // Unreadable is the card's "refused or could not be read"; a distro that did
                // not answer is unsettled, and the attempt keeps its key.
                Err(_) if machine.is_local() => ResetOutcome::SignedOut,
                Err(_) => ResetOutcome::Failed,
            },
        },
        None => vults_chat::codex_use_reset_on(&*launcher, &dir, &key).await,
    };
    gate.done(feature, outcome != ResetOutcome::Failed, started.elapsed());
    let mut keys = Keys::load(&path);
    keys.answered(&slot, outcome);
    if keys.save(&path).is_err() {
        tracing::warn!("plan reset: could not clear the attempt key");
    }
    crate::audit::keep(
        Audit::new(
            Actor::Human,
            Act::ExternalWrite,
            &agent,
            "",
            "plan_reset",
            &serde_json::json!({ "outcome": outcome.name(), "idempotencyKey": key }).to_string(),
        )
        .on(&place.machine()),
    );
    tracing::info!(agent, %machine, outcome = outcome.name(), "plan reset attempted");
    // The windows and the count changed (or may have): read them again now, and once more
    // shortly after, since a provider's usage can lag its reset.
    crate::usage::wake();
    wake();
    tauri::async_runtime::spawn(async {
        tokio::time::sleep(Duration::from_secs(8)).await;
        crate::usage::wake();
        wake();
    });
    Ok(outcome.name().to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_attempt_on_a_distro_s_account_has_its_own_key() {
        let here = MachineId::local();
        let distro = MachineId::wsl("Ubuntu").unwrap();
        assert_eq!(slot("codex", None, &here), "codex", "as before machines");
        assert_eq!(slot("claude", Some("weekly"), &here), "claude:weekly");
        assert_eq!(slot("codex", None, &distro), "codex@wsl:Ubuntu");
        assert_eq!(
            slot("claude", Some("weekly"), &distro),
            "claude:weekly@wsl:Ubuntu"
        );
        // Two accounts, two attempts: a retry on one never reuses the other's key.
        let mut keys = Keys::default();
        let a = keys.key_for(&slot("claude", Some("full"), &here), || "k-here".into());
        let b = keys.key_for(&slot("claude", Some("full"), &distro), || "k-distro".into());
        assert_ne!(a, b);
        keys.answered(&slot("claude", Some("full"), &distro), ResetOutcome::Reset);
        assert_eq!(
            keys.key_for(&slot("claude", Some("full"), &here), || "new".into()),
            "k-here"
        );
    }

    #[test]
    fn a_restart_does_not_read_claudes_resets_again_at_once() {
        assert_eq!(first_wait(None, 1_000), Duration::ZERO, "never read: read now");
        assert_eq!(first_wait(Some(1_000), 1_000), MIN_GAP);
        assert_eq!(first_wait(Some(1_000), 1_060), MIN_GAP - Duration::from_secs(60));
        assert_eq!(first_wait(Some(1_000), 1_000 + 5 * 60), Duration::ZERO);
        assert_eq!(
            first_wait(Some(9_000), 1_000),
            Duration::ZERO,
            "a clock set back never blocks the read"
        );
    }

    #[test]
    fn a_key_stays_until_a_settled_answer() {
        let mut keys = Keys::default();
        let first = keys.key_for("codex", || "k1".into());
        assert_eq!(first, "k1");
        // A timeout or an unconfirmed answer: the retry reuses the key.
        keys.answered("codex", ResetOutcome::Failed);
        assert_eq!(keys.key_for("codex", || "k2".into()), "k1");
        keys.answered("codex", ResetOutcome::Unconfirmed);
        assert_eq!(keys.key_for("codex", || "k2".into()), "k1");
        // Each provider keeps its own.
        assert_eq!(keys.key_for("claude", || "c1".into()), "c1");
        // Settled: the next click is a new attempt; the other provider's key stays.
        keys.answered("codex", ResetOutcome::Reset);
        assert_eq!(keys.key_for("codex", || "k3".into()), "k3");
        assert_eq!(keys.key_for("claude", || "c2".into()), "c1");
        for settled in [
            ResetOutcome::NothingToReset,
            ResetOutcome::NoCredit,
            ResetOutcome::AlreadyRedeemed,
            ResetOutcome::SignedOut,
            ResetOutcome::RateLimited,
            ResetOutcome::CoolingDown,
        ] {
            keys.answered("claude", settled);
            assert_eq!(keys.key_for("claude", || "new".into()), "new", "{settled:?}");
        }
    }

    #[test]
    fn a_pending_key_survives_a_restart() {
        let dir = std::env::temp_dir().join(format!("vults-reset-keys-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("plan-resets.json");
        let mut keys = Keys::load(&path);
        assert_eq!(keys, Keys::default(), "no file: no pending attempt");
        keys.key_for("codex", || "k1".into());
        keys.save(&path).unwrap();
        assert_eq!(Keys::load(&path).key_for("codex", || "k2".into()), "k1");
        std::fs::write(&path, "garbled").unwrap();
        assert_eq!(Keys::load(&path), Keys::default());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn keys_have_a_uuids_shape_and_differ() {
        let (a, b) = (new_key(), new_key());
        assert_ne!(a, b);
        assert_eq!(a.len(), 36);
        assert!(vults_agents::resets::request_id_ok(&a));
        assert_eq!(a.as_bytes()[14], b'4');
    }
}
