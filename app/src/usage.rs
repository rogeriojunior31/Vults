//! The subscriptions' usage on the island, each from the CLI itself. Codex is asked every few
//! minutes, read-only, through the `codex` the user logged into, and only through the network
//! gate (the read reaches OpenAI: ADR 0004). Claude has a separately gated native account read;
//! its statusLine also relays usage when available. A failed read keeps the last answer (the island drops a window once its reset
//! time passes).

use std::collections::BTreeMap;
use std::future::Future;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};
use vults_agents::usage::{Credits, Window};
use vults_protocol::AgentKind;

use crate::paths;

/// Usage moves slowly; each read starts a short-lived `codex app-server`.
const EVERY: Duration = Duration::from_secs(5 * 60);
/// A failed read (no Codex, logged out) waits twice as long each time, up to this.
const MAX_WAIT: Duration = Duration::from_secs(60 * 60);

#[derive(Debug, Default)]
pub struct UsageState(Mutex<BTreeMap<AgentKind, Vec<Window>>>);

/// Claude's plan name is asked for once a run: it changes only with a new sign-in.
static CLAUDE_PLAN_ASKED: AtomicBool = AtomicBool::new(false);

/// Codex's banked resets from its last read; cleared when its meter goes off.
static CREDITS: Mutex<Option<Credits>> = Mutex::new(None);

/// How a plan's figures were last read, for the Plans tab: kept apart from the windows, so a failed
/// read never clears a meter, and the card can still say its figures are stale.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
struct Seen {
    plan: Option<String>,
    /// Epoch seconds of the last good read.
    read_at: Option<i64>,
    via: Option<&'static str>,
    /// Epoch seconds of a failed read after the last good one.
    failed_at: Option<i64>,
    /// The last answer said this sign-in has no plan limits (an API key).
    unsupported: bool,
}

impl Seen {
    fn read(&mut self, via: &'static str, plan: Option<String>, unsupported: bool, now: i64) {
        self.read_at = Some(now);
        self.via = Some(via);
        self.failed_at = None;
        self.unsupported = unsupported;
        if plan.is_some() {
            self.plan = plan;
        }
    }

    fn failed(&mut self, unsupported: bool, now: i64) {
        self.failed_at = Some(now);
        self.unsupported = unsupported;
    }
}

static SEEN: Mutex<BTreeMap<AgentKind, Seen>> = Mutex::new(BTreeMap::new());

/// The account read (`account`) or a session's statusLine (`statusline`) answered.
pub fn note_read(agent: AgentKind, via: &'static str, plan: Option<String>, unsupported: bool) {
    let mut seen = SEEN.lock().unwrap_or_else(|e| e.into_inner());
    seen.entry(agent)
        .or_default()
        .read(via, plan, unsupported, epoch_now());
}

fn note_failed(agent: AgentKind, unsupported: bool) {
    let mut seen = SEEN.lock().unwrap_or_else(|e| e.into_inner());
    seen.entry(agent).or_default().failed(unsupported, epoch_now());
}

fn known_plan(agent: AgentKind) -> bool {
    SEEN.lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(&agent)
        .is_some_and(|s| s.plan.is_some())
}

/// One plan's card in the Plans tab: its switch, its name and how fresh its figures are. Unknown
/// stays unknown (none), never zero.
#[derive(serde::Serialize, Clone, Debug, PartialEq, Eq)]
pub struct PlanSource {
    pub agent: AgentKind,
    /// The read's switch in Settings > General.
    pub on: bool,
    pub plan: Option<String>,
    pub read_at: Option<i64>,
    pub via: Option<&'static str>,
    pub failed_at: Option<i64>,
    pub unsupported: bool,
    /// May a banked reset be used from the card: Codex's usage switch, or Claude's banked-resets
    /// switch (ADR 0007).
    pub resets: bool,
}

/// The plans Vults can read, Claude's and Codex's, each with what is known of its last read.
pub fn plans(app: &AppHandle) -> Vec<PlanSource> {
    let seen = SEEN.lock().unwrap_or_else(|e| e.into_inner());
    let codex = crate::settings::codex_usage(app);
    [
        (
            AgentKind::Claude,
            crate::settings::claude_usage(app),
            crate::settings::claude_resets(app),
        ),
        (AgentKind::Codex, codex, codex),
    ]
    .into_iter()
    .map(|(agent, on, resets)| {
        let s = seen.get(&agent).cloned().unwrap_or_default();
        PlanSource {
            agent,
            on,
            plan: s.plan,
            read_at: s.read_at,
            via: s.via,
            failed_at: s.failed_at,
            unsupported: s.unsupported,
            resets,
        }
    })
    .collect()
}

/// The banked resets last read (Codex's with its usage, Claude's with its own switch), for the
/// Plans tab.
pub fn credits() -> Vec<Credits> {
    let codex = CREDITS.lock().unwrap_or_else(|e| e.into_inner()).clone();
    codex.into_iter().chain(crate::resets::claude_credits()).collect()
}

impl UsageState {
    fn all(&self) -> Vec<Window> {
        let by_agent = self.0.lock().unwrap_or_else(|e| e.into_inner());
        by_agent.values().flatten().cloned().collect()
    }
}

/// Epoch seconds, to judge the reset times the CLIs send.
pub fn epoch_now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs() as i64)
}

/// An agent's latest windows; none clears them (the switch went off). Every surface hears only of
/// a change: Claude Code runs its statusLine on every redraw.
pub fn set(app: &AppHandle, agent: AgentKind, windows: Vec<Window>) {
    let state = app.state::<UsageState>();
    {
        let mut by_agent = state.0.lock().unwrap_or_else(|e| e.into_inner());
        let old = by_agent.get(&agent).map(Vec::as_slice).unwrap_or_default();
        let windows = merge(old, windows, epoch_now());
        if by_agent.get(&agent) == Some(&windows) {
            return;
        }
        by_agent.insert(agent, windows);
    }
    let _ = app.emit("usage", state.all());
}

/// Claude has two sources (the account read and each session's statusLine) and either may carry
/// only one of its windows: replacing the whole list made the other meter vanish and come back.
/// A read updates the windows it has; another one stays until its own reset, and one with no reset
/// time (an unused window: 0 %) until a read of its length replaces it. Each session's statusLine
/// carries its own copy of the limits, so an idle session's older copy never moves a meter back:
/// for one window, the later reset wins, and for the same reset the higher use (it only grows).
fn merge(old: &[Window], new: Vec<Window>, now: i64) -> Vec<Window> {
    if new.is_empty() {
        return new;
    }
    let newer = |kept: &Window, read: &Window| match (kept.resets_at, read.resets_at) {
        (Some(kept_at), _) if kept_at <= now => false,
        (Some(kept_at), Some(read_at)) => {
            kept_at > read_at || (kept_at == read_at && kept.used_percent > read.used_percent)
        }
        (Some(_), None) => true,
        (None, _) => false,
    };
    let new: Vec<Window> = new
        .into_iter()
        .map(|read| {
            old.iter()
                .find(|kept| kept.minutes == read.minutes && kept.scope == read.scope && newer(kept, &read))
                .cloned()
                .unwrap_or(read)
        })
        .collect();
    let mut windows: Vec<Window> = old
        .iter()
        .filter(|w| {
            !new.iter().any(|n| n.minutes == w.minutes && n.scope == w.scope)
                && w.resets_at.is_none_or(|at| at > now)
        })
        .cloned()
        .collect();
    windows.extend(new);
    windows.sort_by_key(|w| (w.minutes, w.scope.is_some()));
    windows
}

/// Wakes the read loop: the switch just changed, so it need not wait out its sleep.
static WAKE: tokio::sync::Notify = tokio::sync::Notify::const_new();
static CLAUDE_WAKE: tokio::sync::Notify = tokio::sync::Notify::const_new();

pub fn wake() {
    WAKE.notify_one();
    CLAUDE_WAKE.notify_one();
}

pub fn start(app: &AppHandle) {
    start_claude(app);
    let app = app.clone();
    let gate = crate::gate::shared(&app);
    tauri::async_runtime::spawn(async move {
        let read = || async {
            let dir = paths::chat_dir();
            let _ = std::fs::create_dir_all(&dir);
            let read = vults_chat::codex_usage(&dir).await;
            match &read {
                Ok(u) => note_read(AgentKind::Codex, "account", u.plan.clone(), u.windows.is_empty()),
                Err(_) => note_failed(AgentKind::Codex, false),
            }
            let read = read?;
            *CREDITS.lock().unwrap_or_else(|e| e.into_inner()) = read.credits;
            Ok(read.windows)
        };
        let a = app.clone();
        // A read that lands after the switch went off is dropped: off means no meters.
        let keep = |w| {
            if crate::settings::codex_usage(&a) {
                set(&a, AgentKind::Codex, w);
            } else {
                *CREDITS.lock().unwrap_or_else(|e| e.into_inner()) = None;
            }
        };
        run(&*gate, crate::gate::USAGE, || locked(&app), read, keep, &WAKE).await;
    });
}

fn start_claude(app: &AppHandle) {
    let app = app.clone();
    let gate = crate::gate::shared(&app);
    tauri::async_runtime::spawn(async move {
        let read = || async {
            let dir = paths::chat_dir();
            let _ = std::fs::create_dir_all(&dir);
            let read = vults_chat::claude_usage(&dir).await;
            match &read {
                Ok(_) => {
                    // The plan's name comes from Claude Code's own `initialize`, asked once a run.
                    let plan =
                        if known_plan(AgentKind::Claude) || CLAUDE_PLAN_ASKED.swap(true, Ordering::Relaxed) {
                            None
                        } else {
                            vults_chat::claude_plan(&dir).await
                        };
                    note_read(AgentKind::Claude, "account", plan, false);
                }
                Err(e) => note_failed(AgentKind::Claude, e == vults_chat::NO_ALLOWANCE),
            }
            read
        };
        let keep = |windows| {
            if crate::settings::claude_usage(&app) {
                set(&app, AgentKind::Claude, windows);
            }
        };
        run(
            &*gate,
            crate::gate::CLAUDE_USAGE,
            || locked(&app),
            read,
            keep,
            &CLAUDE_WAKE,
        )
        .await;
    });
}

/// How long a window takes, past its reset, to show its fresh count.
const AFTER_RESET: Duration = Duration::from_secs(30);

/// The wait after a good read: [`EVERY`], or less when a window resets before then, so its meter
/// shows the new count half a minute after the reset rather than up to five minutes later. A reset
/// already past is not waited for.
pub(crate) fn after_read(windows: &[Window], now: i64) -> Duration {
    windows
        .iter()
        .filter_map(|w| w.resets_at)
        .filter(|&at| at > now)
        .map(|at| Duration::from_secs((at - now) as u64) + AFTER_RESET)
        .fold(EVERY, Duration::min)
}

/// The read loop, forever: a read only when the screen is unlocked and the gate lets it out.
pub(crate) async fn run<R, F>(
    gate: &dyn vults_connectors::Gate,
    feature: &str,
    locked: impl Fn() -> bool,
    mut read: R,
    mut set: impl FnMut(Vec<Window>),
    wake: &tokio::sync::Notify,
) where
    R: FnMut() -> F,
    F: Future<Output = Result<Vec<Window>, String>>,
{
    let mut wait = EVERY;
    loop {
        // Locked, nobody reads the meters: no process started for them.
        if !locked() && gate.allow(feature) {
            let started = Instant::now();
            let got = read().await;
            gate.done(feature, got.is_ok(), started.elapsed());
            wait = match got {
                Ok(windows) => {
                    let next = after_read(&windows, epoch_now());
                    set(windows);
                    next
                }
                // No Codex, or not logged in: nothing to show, and nothing worth a warning.
                Err(e) => {
                    tracing::debug!(feature, "usage: {e}");
                    (wait * 2).min(MAX_WAIT)
                }
            };
        }
        tokio::select! {
            () = tokio::time::sleep(wait) => {}
            // Switched on (or off): try now, from a fresh wait.
            () = wake.notified() => wait = EVERY,
        }
    }
}

/// Is a `codex` on the PATH? Decides, once, the usage read's switch for a settings file from
/// before it existed: whoever saw Codex's meters keeps them.
pub fn codex_installed() -> bool {
    let names: &[&str] = if cfg!(windows) {
        &["codex.exe", "codex.cmd"]
    } else {
        &["codex"]
    };
    std::env::var_os("PATH").is_some_and(|path| {
        std::env::split_paths(&path).any(|dir| names.iter().any(|n| dir.join(n).is_file()))
    })
}

/// Before the runtime is up there is no view yet: counted as locked, so nothing is read.
pub(crate) fn locked(app: &AppHandle) -> bool {
    app.try_state::<crate::runtime::LastView>()
        .is_none_or(|v| v.locked())
}

/// How much of `agent`'s plan is in use: its fullest window not yet reset; none when unknown (W8).
pub fn quota(app: &AppHandle, agent: AgentKind) -> Option<u8> {
    let state = app.state::<UsageState>();
    let by_agent = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = epoch_now();
    by_agent
        .get(&agent)?
        .iter()
        .filter(|w| w.resets_at.is_none_or(|r| r > now))
        .filter(|w| w.scope.as_deref() != Some(vults_agents::usage::SPEND))
        .map(|w| w.used_percent)
        .max()
}

/// A plan's own usage page, where its provider shows the limits: the Plans tab hands over to it in
/// the browser on a click. Fixed addresses only, never one the page sends; opening it makes no
/// request of Vults' own (a reset used from the card is `resets.rs`).
pub fn plan_page(agent: &str) -> Option<&'static str> {
    match agent {
        "claude" => Some("https://claude.ai/settings/usage"),
        "codex" => Some("https://chatgpt.com/#settings/Usage"),
        _ => None,
    }
}

/// The Plans tab's *Read again*: wakes both reads now. Each still asks its own switch and the gate,
/// so an off switch or a spent budget reads nothing.
#[tauri::command]
pub fn usage_read_now(window: tauri::Webview) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("only the Nest can do this".into());
    }
    wake();
    crate::resets::wake();
    Ok(())
}

#[tauri::command]
pub fn open_plan_page(app: AppHandle, window: tauri::Webview, agent: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    if window.label() != crate::NEST {
        return Err("only the Nest can do this".into());
    }
    let url = plan_page(&agent).ok_or("No usage page for that plan")?;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|_| "Could not open the usage page".to_string())
}

/// The last read, for an island that loads after it.
#[tauri::command]
pub fn usage(app: AppHandle) -> Vec<Window> {
    app.state::<UsageState>().all()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn window(resets_at: Option<i64>) -> Window {
        Window {
            agent: AgentKind::Codex,
            minutes: 300,
            used_percent: 40,
            resets_at,
            scope: None,
        }
    }

    #[test]
    fn a_reset_before_the_next_read_brings_the_read_forward() {
        let now = 1_790_000_000;
        assert_eq!(after_read(&[], now), EVERY);
        // Resets in 2 minutes: read 30 s after it.
        let soon = [window(Some(now + 3600)), window(Some(now + 120)), window(None)];
        assert_eq!(after_read(&soon, now), Duration::from_secs(150));
        // Further out than the usual wait, or already past: the usual wait.
        assert_eq!(after_read(&[window(Some(now + 3600))], now), EVERY);
        assert_eq!(after_read(&[window(Some(now - 10)), window(None)], now), EVERY);
        // Resetting this second: just the half minute.
        assert_eq!(after_read(&[window(Some(now + 1))], now), Duration::from_secs(31));
    }

    #[test]
    fn a_read_with_one_window_keeps_the_other_until_its_reset() {
        let now = 1_790_000_000;
        let w = |minutes, used_percent, resets_at| Window {
            agent: AgentKind::Claude,
            minutes,
            used_percent,
            resets_at,
            scope: None,
        };
        let both = merge(
            &[],
            vec![w(10080, 20, Some(now + 9000)), w(300, 40, Some(now + 600))],
            now,
        );
        assert_eq!(
            both,
            [w(300, 40, Some(now + 600)), w(10080, 20, Some(now + 9000))]
        );
        // The statusLine only carried the 5-hour window: the week stays.
        let five = merge(&both, vec![w(300, 45, Some(now + 600))], now);
        assert_eq!(
            five,
            [w(300, 45, Some(now + 600)), w(10080, 20, Some(now + 9000))]
        );
        // Past its reset, a window not reported again goes; with no reset time, it stays.
        let later = now + 10_000;
        assert_eq!(
            merge(&five, vec![w(300, 1, Some(later + 600))], later),
            [w(300, 1, Some(later + 600))]
        );
        assert_eq!(
            merge(&[w(10080, 20, None)], vec![w(300, 1, None)], now),
            [w(300, 1, None), w(10080, 20, None)]
        );
        // An idle session's older copy never moves a meter back: same reset and less used, an
        // earlier reset, or no reset at all against a live one.
        assert_eq!(
            merge(&five, vec![w(300, 40, Some(now + 600))], now)[0],
            w(300, 45, Some(now + 600))
        );
        assert_eq!(
            merge(&five, vec![w(300, 90, Some(now - 60))], now)[0],
            w(300, 45, Some(now + 600))
        );
        assert_eq!(
            merge(&five, vec![w(300, 0, None)], now)[0],
            w(300, 45, Some(now + 600))
        );
        // A newer window replaces it, past its reset anything does.
        assert_eq!(
            merge(&five, vec![w(300, 2, Some(now + 900))], now)[0],
            w(300, 2, Some(now + 900))
        );
        assert_eq!(
            merge(&five, vec![w(300, 50, Some(now + 600))], now)[0],
            w(300, 50, Some(now + 600))
        );
        // Nothing reported clears: the switch went off.
        assert!(merge(&five, Vec::new(), now).is_empty());
    }

    #[test]
    fn only_the_two_plans_have_a_usage_page() {
        assert!(plan_page("claude").is_some_and(|u| u.starts_with("https://claude.ai/")));
        assert!(plan_page("codex").is_some_and(|u| u.starts_with("https://chatgpt.com/")));
        assert_eq!(plan_page("https://evil.example"), None);
        assert_eq!(plan_page("opencode"), None);
    }

    #[test]
    fn a_failed_read_keeps_the_last_good_one_and_says_so() {
        let mut seen = Seen::default();
        seen.read("account", Some("Pro".into()), false, 100);
        seen.failed(false, 400);
        assert_eq!(
            seen.read_at,
            Some(100),
            "the figures stay, marked stale by the failure"
        );
        assert_eq!(seen.failed_at, Some(400));
        assert_eq!(seen.plan.as_deref(), Some("Pro"));
        // A read with no plan name keeps the one already known.
        seen.read("statusline", None, false, 500);
        assert_eq!(
            (seen.read_at, seen.failed_at, seen.via),
            (Some(500), None, Some("statusline"))
        );
        assert_eq!(seen.plan.as_deref(), Some("Pro"));
        seen.failed(true, 600);
        assert!(
            seen.unsupported,
            "an API key has no plan limits: said, not retried as a failure"
        );
    }
}
