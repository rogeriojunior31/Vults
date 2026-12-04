//! The plans of the accounts signed in inside a WSL distro (docs/dev/wsl.md, F5 and F6): the
//! reads `usage.rs` and `resets.rs` do for this computer, done for each connected distro where
//! its account lives. The CLI asked is the distro's (`codex app-server`, Claude Code's own
//! control request), started there through the bridge; Claude's banked resets are asked of
//! Anthropic by this app, with the sign-in the bridge reads from the distro's Claude Code at
//! that moment (ADR 0007).
//!
//! Every read asks the gate first, under the machine's own key: the switches are the same
//! (**Codex usage**, **Claude usage**), the budget and the trace are that machine's
//! ([`crate::gate::on`]). A distro that is off, not connected, or behind a Lab that is off is
//! never asked, and what was read of it goes.

use std::collections::BTreeMap;
use std::time::{Duration, Instant};

use tauri::AppHandle;
use vults_agents::usage::PlanAgent;
use vults_connectors::Gate;
use vults_protocol::{AgentKind, MachineId};

use crate::machines::usage::Connected;
use crate::resets::Place;

/// How often the loop looks at which distros are connected and which reads are due.
const LOOK: Duration = Duration::from_secs(30);
/// As this computer's reads: usage every five minutes, banked resets every thirty.
const USAGE_EVERY: Duration = Duration::from_secs(5 * 60);
const RESETS_EVERY: Duration = Duration::from_secs(30 * 60);
const MAX_WAIT: Duration = Duration::from_secs(4 * 3600);
/// A distro that just connected is left a moment: its first process start asks the login shell.
const SETTLE: Duration = Duration::from_secs(20);
/// The least time between two reads of one machine's banked resets, across restarts too.
const MIN_GAP: Duration = Duration::from_secs(5 * 60);

static WAKE: tokio::sync::Notify = tokio::sync::Notify::const_new();

/// *Read again*, or a switch changed: every read is due now.
pub fn wake() {
    WAKE.notify_one();
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum Read {
    CodexUsage,
    ClaudeUsage,
    ClaudeResets,
}

impl Read {
    const ALL: [Read; 3] = [Read::CodexUsage, Read::ClaudeUsage, Read::ClaudeResets];

    fn feature(self) -> &'static str {
        match self {
            Read::CodexUsage => crate::gate::USAGE,
            Read::ClaudeUsage => crate::gate::CLAUDE_USAGE,
            Read::ClaudeResets => crate::gate::CLAUDE_RESETS_READ,
        }
    }

    fn every(self) -> Duration {
        match self {
            Read::ClaudeResets => RESETS_EVERY,
            _ => USAGE_EVERY,
        }
    }

    fn agent(self) -> AgentKind {
        match self {
            Read::CodexUsage => AgentKind::Codex,
            Read::ClaudeUsage | Read::ClaudeResets => AgentKind::Claude,
        }
    }

    fn on(self, app: &AppHandle) -> bool {
        match self {
            Read::CodexUsage => crate::settings::codex_usage(app),
            Read::ClaudeUsage => crate::settings::claude_usage(app),
            Read::ClaudeResets => crate::settings::claude_resets(app),
        }
    }
}

/// When each read of each machine is next due, and the wait a failure last grew to.
#[derive(Debug, Default)]
struct Due(BTreeMap<(MachineId, Read), (Instant, Duration)>);

impl Due {
    /// Whether the read is due at `now`. One seen for the first time waits `first` from then.
    fn is(&mut self, machine: &MachineId, read: Read, now: Instant, first: Duration) -> bool {
        let (at, _) = *self
            .0
            .entry((machine.clone(), read))
            .or_insert((now + first, read.every()));
        now >= at
    }

    /// After a read: the usual wait (or `sooner`, a window resetting before then) when it
    /// answered, twice the last wait when it did not.
    fn done(&mut self, machine: &MachineId, read: Read, ok: bool, sooner: Option<Duration>, now: Instant) {
        let waited = self
            .0
            .get(&(machine.clone(), read))
            .map_or(read.every(), |(_, wait)| *wait);
        let wait = if ok {
            sooner.unwrap_or(read.every()).min(read.every())
        } else {
            (waited * 2).min(MAX_WAIT)
        };
        self.0.insert((machine.clone(), read), (now + wait, wait));
    }

    /// Everything is due now, from a fresh wait.
    fn all_now(&mut self, now: Instant) {
        for ((_, read), due) in &mut self.0 {
            *due = (now, read.every());
        }
    }

    /// Forgets the machines that are no longer connected; gives them back.
    fn keep_only(&mut self, connected: &[MachineId]) -> Vec<MachineId> {
        let mut gone: Vec<MachineId> = self
            .0
            .keys()
            .map(|(machine, _)| machine.clone())
            .filter(|machine| !connected.contains(machine))
            .collect();
        gone.dedup();
        self.0.retain(|(machine, _), _| connected.contains(machine));
        gone
    }
}

/// Codex's windows and banked resets, from the `codex` signed in inside the distro.
async fn codex_usage(app: &AppHandle, place: &Place) -> Result<Option<Duration>, String> {
    let machine = place.machine();
    let (launcher, dir) = place.launcher(app);
    let read = vults_chat::codex_usage_on(&*launcher, &dir).await;
    match &read {
        Ok(u) => crate::usage::note_read_on(
            &machine,
            PlanAgent::Codex,
            "account",
            u.plan.clone(),
            u.windows.is_empty(),
        ),
        Err(_) => crate::usage::note_failed_on(&machine, PlanAgent::Codex, false),
    }
    let read = read?;
    // A read that lands after the switch went off is dropped: off means no meters.
    if !crate::settings::codex_usage(app) {
        crate::usage::set_credits_on(&machine, None);
        return Ok(None);
    }
    crate::usage::set_credits_on(&machine, read.credits);
    let sooner = crate::usage::after_read(&read.windows, crate::usage::epoch_now());
    crate::usage::set_on(app, &machine, PlanAgent::Codex, read.windows);
    Ok(Some(sooner))
}

/// Claude's windows and plan name, from the Claude Code signed in inside the distro.
async fn claude_usage(app: &AppHandle, place: &Place) -> Result<Option<Duration>, String> {
    let machine = place.machine();
    let (launcher, dir) = place.launcher(app);
    let read = vults_chat::claude_usage_on(&*launcher, &dir).await;
    match &read {
        Ok(_) => {
            let plan = if crate::usage::known_plan_on(&machine, PlanAgent::Claude) {
                None
            } else {
                vults_chat::claude_plan_on(&*launcher, &dir).await
            };
            crate::usage::note_read_on(&machine, PlanAgent::Claude, "account", plan, false);
        }
        Err(e) => crate::usage::note_failed_on(&machine, PlanAgent::Claude, e == vults_chat::NO_ALLOWANCE),
    }
    let windows = read?;
    if !crate::settings::claude_usage(app) {
        return Ok(None);
    }
    let sooner = crate::usage::after_read(&windows, crate::usage::epoch_now());
    crate::usage::set_on(app, &machine, PlanAgent::Claude, windows);
    Ok(Some(sooner))
}

/// Claude's banked resets of the account in the distro.
async fn claude_resets(app: &AppHandle, place: &Place) -> Result<Option<Duration>, String> {
    let machine = place.machine();
    let read = crate::resets::read_claude(app, place).await?;
    tracing::info!(
        %machine,
        left = read.as_ref().map(|r| r.credits.left),
        "claude resets: read for a distro"
    );
    if crate::settings::claude_resets(app) {
        crate::resets::keep_claude(&machine, read);
    }
    Ok(None)
}

/// How long a read seen for the first time in this run waits. Claude's banked resets also wait
/// out [`MIN_GAP`] since that machine's last one, restarts included: an app started again and
/// again must not ask Anthropic each time.
fn first_wait(read: Read, since_last: Option<Duration>) -> Duration {
    match (read, since_last) {
        (Read::ClaudeResets, Some(ago)) => SETTLE.max(MIN_GAP.saturating_sub(ago)),
        _ => SETTLE,
    }
}

/// Which of a distro's agents are signed in to this computer's account: their marks match (one
/// id hashed on each side, never sent as it is). A distro that cannot say is read as before.
async fn same_accounts(app: &AppHandle, distro: &Connected, here: &vults_agents::accounts::Marks) {
    use vults_protocol::bridge::ops;
    let Ok(requests) = crate::machines::agents::reach(app, &distro.machine) else {
        return;
    };
    let Ok(there) = crate::machines::agents::call::<vults_agents::accounts::Marks>(
        &requests,
        ops::ACCOUNT_MARKS,
        &ops::Nothing {},
        crate::machines::agents::CALL_TIMEOUT,
    )
    .await
    else {
        return;
    };
    let same = |a: &Option<String>, b: &Option<String>| a.is_some() && a == b;
    crate::usage::set_same_account(
        app,
        &distro.machine,
        AgentKind::Claude,
        same(&here.claude, &there.claude),
    );
    crate::usage::set_same_account(
        app,
        &distro.machine,
        AgentKind::Codex,
        same(&here.codex, &there.codex),
    );
}

async fn pass(app: &AppHandle, gate: &crate::gate::NetGate, due: &mut Due, distros: Vec<Connected>) {
    let here =
        tauri::async_runtime::spawn_blocking(|| vults_agents::accounts::marks(&crate::paths::agent_dirs()))
            .await
            .unwrap_or_default();
    for distro in distros {
        let place = Place::Distro(distro.clone());
        same_accounts(app, &distro, &here).await;
        for read in Read::ALL {
            // The same account as this computer's: its plan is read and shown there, once.
            if crate::usage::same_account(&distro.machine, read.agent()) {
                continue;
            }
            let now = Instant::now();
            // The machine's own budget and trace; the feature's one switch.
            let key = crate::gate::on(read.feature(), &distro.machine);
            let first = first_wait(read, gate.since_last(&key));
            if !due.is(&distro.machine, read, now, first) || !read.on(app) {
                continue;
            }
            // Locked, nobody reads the meters: no process started for them.
            if crate::usage::locked(app) {
                continue;
            }
            if !gate.allow(&key) {
                due.done(&distro.machine, read, false, None, now);
                continue;
            }
            let started = Instant::now();
            let got = match read {
                Read::CodexUsage => codex_usage(app, &place).await,
                Read::ClaudeUsage => claude_usage(app, &place).await,
                Read::ClaudeResets => claude_resets(app, &place).await,
            };
            gate.done(&key, got.is_ok(), started.elapsed());
            if let Err(error) = &got {
                // The error never carries a sign-in: only what failed.
                tracing::debug!(machine = %distro.machine, feature = read.feature(), "usage: {error}");
            }
            due.done(
                &distro.machine,
                read,
                got.is_ok(),
                got.ok().flatten(),
                Instant::now(),
            );
        }
    }
}

/// The reads of every connected distro, forever. Nothing is asked of a distro that is not
/// connected (none is started for this), with a switch off, with the screen locked, or past
/// that machine's budget.
pub fn start(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let gate = crate::gate::shared(&app);
        let mut due = Due::default();
        loop {
            let distros = crate::machines::usage::connected(&app);
            let machines: Vec<MachineId> = distros.iter().map(|d| d.machine.clone()).collect();
            for gone in due.keep_only(&machines) {
                crate::usage::forget_machine(&app, &gone);
                crate::resets::keep_claude(&gone, None);
            }
            // A switch off: its figures go from every distro, as they do for this computer.
            for machine in &machines {
                if !crate::settings::codex_usage(&app) {
                    crate::usage::set_on(&app, machine, PlanAgent::Codex, Vec::new());
                    crate::usage::set_credits_on(machine, None);
                }
            }
            pass(&app, &gate, &mut due, distros).await;
            tokio::select! {
                () = tokio::time::sleep(LOOK) => {}
                () = WAKE.notified() => due.all_now(Instant::now()),
            }
        }
    });
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn a_read_is_due_after_a_moment_then_on_its_own_clock_and_backs_off_alone() {
        let mut due = Due::default();
        let (a, b) = (MachineId::wsl("Ubuntu").unwrap(), MachineId::wsl("Arch").unwrap());
        let start = Instant::now();
        assert!(
            !due.is(&a, Read::ClaudeUsage, start, SETTLE),
            "a distro just connected is left a moment"
        );
        assert!(due.is(&a, Read::ClaudeUsage, start + SETTLE, SETTLE));
        // Answered: the usual wait, or sooner when a window resets before it.
        due.done(&a, Read::ClaudeUsage, true, None, start);
        let nearly = start + USAGE_EVERY - Duration::from_secs(1);
        assert!(!due.is(&a, Read::ClaudeUsage, nearly, SETTLE));
        assert!(due.is(&a, Read::ClaudeUsage, start + USAGE_EVERY, SETTLE));
        due.done(&a, Read::ClaudeUsage, true, Some(Duration::from_secs(40)), start);
        assert!(due.is(&a, Read::ClaudeUsage, start + Duration::from_secs(40), SETTLE));
        // Not answered: twice the wait each time, up to the ceiling; the other read and the
        // other machine keep their own.
        due.done(&a, Read::ClaudeResets, false, None, start);
        assert!(!due.is(&a, Read::ClaudeResets, start + RESETS_EVERY, SETTLE));
        assert!(due.is(&a, Read::ClaudeResets, start + RESETS_EVERY * 2, SETTLE));
        for _ in 0..12 {
            due.done(&a, Read::ClaudeResets, false, None, start);
        }
        assert!(due.is(&a, Read::ClaudeResets, start + MAX_WAIT, SETTLE));
        assert!(!due.is(&b, Read::ClaudeResets, start, SETTLE));
        assert!(due.is(&b, Read::ClaudeResets, start + SETTLE, SETTLE));
        // *Read again* makes everything due; a machine that left is forgotten.
        due.all_now(start);
        assert!(due.is(&a, Read::ClaudeResets, start, SETTLE));
        assert_eq!(due.keep_only(std::slice::from_ref(&b)), std::slice::from_ref(&a));
        assert!(
            !due.is(&a, Read::ClaudeUsage, start, SETTLE),
            "back later: a first read again"
        );
    }

    #[test]
    fn a_restart_does_not_ask_anthropic_for_a_distro_s_resets_again_at_once() {
        assert_eq!(first_wait(Read::ClaudeResets, None), SETTLE, "never read");
        assert_eq!(
            first_wait(Read::ClaudeResets, Some(Duration::from_secs(60))),
            MIN_GAP - Duration::from_secs(60)
        );
        assert_eq!(first_wait(Read::ClaudeResets, Some(MIN_GAP * 3)), SETTLE);
        // The usage reads ask the distro's own CLI, as often as this computer's does.
        assert_eq!(
            first_wait(Read::ClaudeUsage, Some(Duration::from_secs(1))),
            SETTLE
        );
    }

    #[test]
    fn each_read_asks_the_gate_under_its_machine_and_its_one_switch() {
        let distro = MachineId::wsl("Ubuntu").unwrap();
        let keys: Vec<String> = Read::ALL
            .iter()
            .map(|r| crate::gate::on(r.feature(), &distro))
            .collect();
        assert_eq!(
            keys,
            [
                "codex-usage@wsl:Ubuntu",
                "claude-usage@wsl:Ubuntu",
                "claude-resets-read@wsl:Ubuntu"
            ]
        );
        for key in &keys {
            assert!(crate::gate::budget(key) > 0, "{key}");
        }
    }
}
