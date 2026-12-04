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

#[path = "antigravity_usage.rs"]
mod antigravity_usage;

use tauri::{AppHandle, Emitter, Manager};
use vults_agents::usage::{Credits, PlanAgent, Window};
use vults_protocol::{AgentKind, MachineId};

use crate::paths;

/// Usage moves slowly; each read starts a short-lived `codex app-server`.
const EVERY: Duration = Duration::from_secs(5 * 60);
/// A failed read (no Codex, logged out) waits twice as long each time, up to this.
const MAX_WAIT: Duration = Duration::from_secs(60 * 60);

/// A plan is an account's, and an account lives where its CLI is signed in: this computer, or a
/// WSL distro (docs/dev/wsl.md, F5). Each machine's is read there and kept apart.
type Account = (MachineId, PlanAgent);

fn here() -> MachineId {
    MachineId::local()
}

#[derive(Debug, Default)]
pub struct UsageState(Mutex<BTreeMap<Account, Vec<Window>>>);

/// Claude's plan name is asked for once a run: it changes only with a new sign-in.
static CLAUDE_PLAN_ASKED: AtomicBool = AtomicBool::new(false);

/// Codex's banked resets from each machine's last read; cleared when its meter goes off.
static CREDITS: Mutex<BTreeMap<MachineId, Credits>> = Mutex::new(BTreeMap::new());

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

static SEEN: Mutex<BTreeMap<Account, Seen>> = Mutex::new(BTreeMap::new());

/// A distro's agent signed in to the same account as this computer's (`vults_agents::accounts`):
/// its plan is this computer's card, so it is neither read again nor shown twice.
static SAME: Mutex<std::collections::BTreeSet<Account>> = Mutex::new(std::collections::BTreeSet::new());

/// Whether `machine`'s `agent` is signed in to this computer's account.
pub(crate) fn same_account(machine: &MachineId, agent: AgentKind) -> bool {
    let Some(pa) = PlanAgent::from_kind(agent) else {
        return false;
    };
    SAME.lock()
        .unwrap_or_else(|e| e.into_inner())
        .contains(&(machine.clone(), pa))
}

/// Keeps what the marks said; true when `agent` on `machine` just became this computer's account.
fn mark_same(machine: &MachineId, agent: AgentKind, same: bool) -> bool {
    let Some(pa) = PlanAgent::from_kind(agent) else {
        return false;
    };
    let mut set = SAME.lock().unwrap_or_else(|e| e.into_inner());
    if same {
        set.insert((machine.clone(), pa))
    } else {
        set.remove(&(machine.clone(), pa));
        false
    }
}

/// What the marks said of `machine`'s `agent`. The same account drops what was read of it there.
pub(crate) fn set_same_account(app: &AppHandle, machine: &MachineId, agent: AgentKind, same: bool) {
    let Some(pa) = PlanAgent::from_kind(agent) else {
        return;
    };
    if !mark_same(machine, agent, same) {
        return;
    }
    SEEN.lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(&(machine.clone(), pa));
    app.state::<UsageState>()
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(&(machine.clone(), pa));
    match agent {
        AgentKind::Codex => set_credits_on(machine, None),
        AgentKind::Claude => crate::resets::keep_claude(machine, None),
        _ => {}
    }
}

/// The account read (`account`) or a session's statusLine (`statusline`) answered, for this
/// computer's account.
pub fn note_read(agent: PlanAgent, via: &'static str, plan: Option<String>, unsupported: bool) {
    note_read_on(&here(), agent, via, plan, unsupported);
}

/// [`note_read`], for the account on `machine`.
pub fn note_read_on(
    machine: &MachineId,
    agent: PlanAgent,
    via: &'static str,
    plan: Option<String>,
    unsupported: bool,
) {
    let mut seen = SEEN.lock().unwrap_or_else(|e| e.into_inner());
    seen.entry((machine.clone(), agent))
        .or_default()
        .read(via, plan, unsupported, epoch_now());
}

pub(crate) fn note_failed_on(machine: &MachineId, agent: PlanAgent, unsupported: bool) {
    let mut seen = SEEN.lock().unwrap_or_else(|e| e.into_inner());
    seen.entry((machine.clone(), agent))
        .or_default()
        .failed(unsupported, epoch_now());
}

fn note_failed(agent: PlanAgent, unsupported: bool) {
    note_failed_on(&here(), agent, unsupported);
}

pub(crate) fn known_plan_on(machine: &MachineId, agent: PlanAgent) -> bool {
    SEEN.lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(&(machine.clone(), agent))
        .is_some_and(|s| s.plan.is_some())
}

fn known_plan(agent: PlanAgent) -> bool {
    known_plan_on(&here(), agent)
}

/// A machine's Codex banked resets as last read; none clears them.
pub(crate) fn set_credits_on(machine: &MachineId, credits: Option<Credits>) {
    let mut all = CREDITS.lock().unwrap_or_else(|e| e.into_inner());
    match credits {
        Some(credits) => all.insert(machine.clone(), credits),
        None => all.remove(machine),
    };
}

/// A machine is no longer asked (turned off, its Lab off): what was read of its accounts goes.
pub(crate) fn forget_machine(app: &AppHandle, machine: &MachineId) {
    if machine.is_local() {
        return;
    }
    SEEN.lock()
        .unwrap_or_else(|e| e.into_inner())
        .retain(|(m, _), _| m != machine);
    set_credits_on(machine, None);
    let state = app.state::<UsageState>();
    state
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .retain(|(m, _), _| m != machine);
}

/// One plan's card in the Plans tab: its switch, its name and how fresh its figures are. Unknown
/// stays unknown (none), never zero.
#[derive(serde::Serialize, Clone, Debug, PartialEq, Eq)]
pub struct PlanSource {
    pub agent: PlanAgent,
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
    plans_on(app, &here())
}

/// One machine's accounts on the Plans tab: the same three lists the tab draws for this
/// computer, under the distro's name.
#[derive(serde::Serialize, Clone, Debug, PartialEq)]
pub struct MachinePlans {
    /// The machine as a command takes it (`wsl:<distro>`).
    pub machine: MachineId,
    /// The distro's name, as people read it.
    pub name: String,
    pub windows: Vec<Window>,
    pub credits: Vec<Credits>,
    pub plans: Vec<PlanSource>,
}

/// Each connected distro's plans, for the Plans tab under this computer's. A distro that is
/// off or not connected has no card: nothing is known of its accounts, and nothing is asked.
pub fn machines(app: &AppHandle) -> Vec<MachinePlans> {
    crate::machines::usage::connected(app)
        .into_iter()
        .filter_map(|distro| {
            let name = distro.machine.distro()?.to_owned();
            // Both of its accounts are this computer's: their cards are already there.
            if [AgentKind::Claude, AgentKind::Codex]
                .iter()
                .all(|agent| same_account(&distro.machine, *agent))
            {
                return None;
            }
            let state = app.state::<UsageState>();
            let windows = state
                .0
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .iter()
                .filter(|((machine, _), _)| *machine == distro.machine)
                .flat_map(|(_, windows)| windows.clone())
                .collect();
            Some(MachinePlans {
                name,
                windows,
                credits: credits_on(&distro.machine),
                plans: plans_on(app, &distro.machine),
                machine: distro.machine,
            })
        })
        .collect()
}

/// [`plans`], of the accounts on `machine`. The switches are one per feature, for every machine.
pub fn plans_on(app: &AppHandle, machine: &MachineId) -> Vec<PlanSource> {
    let seen = SEEN.lock().unwrap_or_else(|e| e.into_inner());
    let codex = crate::settings::codex_usage(app);
    let mut list = vec![
        (PlanAgent::Claude, crate::settings::claude_usage(app), crate::settings::claude_resets(app)),
        (PlanAgent::Codex, codex, codex),
    ];
    if machine.is_local() && (antigravity_usage::agy_installed() || seen.contains_key(&(machine.clone(), PlanAgent::Antigravity))) {
        list.push((PlanAgent::Antigravity, true, false));
    }
    list.into_iter()
        .filter(|(agent, _, _)| {
            machine.is_local()
                || match agent {
                    PlanAgent::Claude => !same_account(machine, AgentKind::Claude),
                    PlanAgent::Codex => !same_account(machine, AgentKind::Codex),
                    PlanAgent::Antigravity => false,
                }
        })
        .map(|(agent, on, resets)| {
            let s = seen.get(&(machine.clone(), agent)).cloned().unwrap_or_default();
            PlanSource { agent, on, plan: s.plan, read_at: s.read_at, via: s.via, failed_at: s.failed_at, unsupported: s.unsupported, resets }
        })
        .collect()
}

/// The banked resets last read (Codex's with its usage, Claude's with its own switch), for the
/// Plans tab.
pub fn credits() -> Vec<Credits> {
    credits_on(&here())
}

/// [`credits`], of the accounts on `machine`.
pub fn credits_on(machine: &MachineId) -> Vec<Credits> {
    let codex = CREDITS
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(machine)
        .cloned();
    codex
        .into_iter()
        .chain(crate::resets::claude_credits_on(machine))
        .collect()
}

impl UsageState {
    /// This computer's windows: what the island's meters and the day's spend go by. A distro's
    /// account may be another one; its windows are on the Plans tab under its name.
    fn all(&self) -> Vec<Window> {
        let by_account = self.0.lock().unwrap_or_else(|e| e.into_inner());
        by_account
            .iter()
            .filter(|((machine, _), _)| machine.is_local())
            .flat_map(|(_, windows)| windows.clone())
            .collect()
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
pub fn set(app: &AppHandle, agent: PlanAgent, windows: Vec<Window>) {
    set_on(app, &here(), agent, windows);
}

/// [`set`], for the account on `machine`. Only this computer's windows are sent to the island.
pub fn set_on(app: &AppHandle, machine: &MachineId, agent: PlanAgent, windows: Vec<Window>) {
    let state = app.state::<UsageState>();
    {
        let account = (machine.clone(), agent);
        let mut by_account = state.0.lock().unwrap_or_else(|e| e.into_inner());
        let old = by_account.get(&account).map(Vec::as_slice).unwrap_or_default();
        let windows = merge(old, windows, epoch_now());
        if by_account.get(&account) == Some(&windows) {
            return;
        }
        by_account.insert(account, windows);
    }
    if machine.is_local() {
        let _ = app.emit("usage", state.all());
    }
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
static ANTIGRAVITY_WAKE: tokio::sync::Notify = tokio::sync::Notify::const_new();

pub fn wake() {
    WAKE.notify_one();
    CLAUDE_WAKE.notify_one();
    ANTIGRAVITY_WAKE.notify_one();
    crate::usage_machines::wake();
}

pub fn start(app: &AppHandle) {
    start_claude(app);
    start_antigravity(app);
    crate::usage_machines::start(app);
    let app = app.clone();
    let gate = crate::gate::shared(&app);
    tauri::async_runtime::spawn(async move {
        let read = || async {
            let dir = paths::chat_dir();
            let _ = std::fs::create_dir_all(&dir);
            let read = vults_chat::codex_usage(&dir).await;
            match &read {
                Ok(u) => note_read(PlanAgent::Codex, "account", u.plan.clone(), u.windows.is_empty()),
                Err(_) => note_failed(PlanAgent::Codex, false),
            }
            let read = read?;
            set_credits_on(&here(), read.credits);
            Ok(read.windows)
        };
        let a = app.clone();
        // A read that lands after the switch went off is dropped: off means no meters.
        let keep = |w| {
            if crate::settings::codex_usage(&a) {
                set(&a, PlanAgent::Codex, w);
            } else {
                set_credits_on(&here(), None);
            }
        };
        run(&*gate, crate::gate::USAGE, || locked(&app), read, keep, &WAKE).await;
    });
}

fn start_antigravity(app: &AppHandle) {
    let app = app.clone();
    let gate = crate::gate::shared(&app);
    tauri::async_runtime::spawn(async move {
        let read = || async {
            let read = antigravity_usage::read().await;
            match &read {
                Ok(_) => note_read(PlanAgent::Antigravity, "account", None, false),
                Err(_) => note_failed(PlanAgent::Antigravity, false),
            }
            read
        };
        let keep = |windows| set(&app, PlanAgent::Antigravity, windows);
        let skip = || locked(&app) || !antigravity_usage::agy_installed();
        run(&*gate, crate::gate::ANTIGRAVITY_USAGE, skip, read, keep, &ANTIGRAVITY_WAKE).await;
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
                        if known_plan(PlanAgent::Claude) || CLAUDE_PLAN_ASKED.swap(true, Ordering::Relaxed) {
                            None
                        } else {
                            vults_chat::claude_plan(&dir).await
                        };
                    note_read(PlanAgent::Claude, "account", plan, false);
                }
                Err(e) => note_failed(PlanAgent::Claude, e == vults_chat::NO_ALLOWANCE),
            }
            read
        };
        let keep = |windows| {
            if crate::settings::claude_usage(&app) {
                set(&app, PlanAgent::Claude, windows);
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
    let agent = PlanAgent::from_kind(agent)?;
    let state = app.state::<UsageState>();
    let by_agent = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = epoch_now();
    by_agent
        .get(&(here(), agent))?
        .iter()
        .filter(|w| w.resets_at.is_none_or(|r| r > now))
        .filter(|w| w.scope.as_deref() != Some(vults_agents::usage::SPEND))
        .map(|w| w.used_percent)
        .max()
}

/// `agent`'s plan windows on this computer as last read (used percent, reset), its whole plan's
/// only: what a limit's reset is read from (T7). Never asked of the provider here.
pub(crate) fn plan_windows(app: &AppHandle, agent: AgentKind) -> Vec<(u8, Option<i64>)> {
    let Some(agent) = PlanAgent::from_kind(agent) else {
        return Vec::new();
    };
    let state = app.state::<UsageState>();
    let by_agent = state.0.lock().unwrap_or_else(|e| e.into_inner());
    by_agent
        .get(&(here(), agent))
        .map(|windows| {
            windows
                .iter()
                .filter(|w| w.scope.is_none())
                .map(|w| (w.used_percent, w.resets_at))
                .collect()
        })
        .unwrap_or_default()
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
            agent: PlanAgent::Codex,
            minutes: 300,
            used_percent: 40,
            resets_at,
            scope: None,
        }
    }

    #[test]
    fn a_distro_signed_in_to_this_computers_account_is_marked_once_per_account() {
        let distro = MachineId::wsl("SameAccountTest").unwrap();
        assert!(!same_account(&distro, AgentKind::Claude));
        // The first match drops what was read there; the next ones change nothing.
        assert!(mark_same(&distro, AgentKind::Claude, true));
        assert!(!mark_same(&distro, AgentKind::Claude, true));
        assert!(same_account(&distro, AgentKind::Claude));
        assert!(!same_account(&distro, AgentKind::Codex), "each agent on its own");
        // Signed in to another account later: read and shown again.
        assert!(!mark_same(&distro, AgentKind::Claude, false));
        assert!(!same_account(&distro, AgentKind::Claude));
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
            agent: PlanAgent::Claude,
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
