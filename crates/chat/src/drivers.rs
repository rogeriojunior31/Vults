//! The chat's agents behind [`AgentDriver`]: Claude Code, one
//! process per turn, and Codex, through its app-server or, when that can't start, one read-only
//! `codex exec` per turn. Each is made from a [`Spec`] and stops through a shared [`Stop`].

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use tokio::sync::Notify;
use vults_agents::driver::{AgentDriver, BoxFuture, Input, Interrupter, Sink, Spec, SteerOutcome};

use crate::launch::{self, Launcher};
use crate::{claude, codex, codex_server};

/// The driver for a CLI the chat runs on this computer, with `spec`; none for an API (it is not
/// an agent).
pub fn for_cli(provider: crate::Provider, spec: Spec) -> Option<Box<dyn AgentDriver>> {
    resumed(provider, spec, None)
}

/// A driver whose next turn goes on with `session` (Claude Code's session, Codex's thread).
pub fn resumed(
    provider: crate::Provider,
    spec: Spec,
    session: Option<String>,
) -> Option<Box<dyn AgentDriver>> {
    resumed_on(launch::local(), provider, spec, session)
}

/// [`resumed`], with the CLI started by `launcher` on its machine: every path in `spec` is one
/// of that machine's. A specialist's runs there too: its tools reach it through the launcher
/// ([`Launcher::tool_service`]), and a Codex's home is made there ([`Launcher::codex_home`]).
pub fn resumed_on(
    launcher: Arc<dyn Launcher>,
    provider: crate::Provider,
    spec: Spec,
    session: Option<String>,
) -> Option<Box<dyn AgentDriver>> {
    if spec.role == vults_agents::driver::Role::Specialist && !crate::specialist_ready(&spec, provider) {
        return None;
    }
    match provider {
        crate::Provider::Claude => Some(Box::new(ClaudeDriver::new(launcher, spec, session))),
        crate::Provider::Codex => Some(Box::new(CodexDriver {
            launcher,
            spec,
            session,
            server: None,
            stop: Arc::default(),
            in_turn: false,
        })),
        crate::Provider::ClaudeApi => None,
        crate::Provider::Acp(name) => acp_on(launcher, name, spec, session),
    }
}

/// The ACP agents a specialist may run on.
pub(crate) const SPECIALIST_ACP: [&str; 2] = ["antigravity", "grok"];

/// A driver for an ACP agent by its key (`opencode`, `qwen`…; W10), going on with `session`
/// when there is one.
pub fn acp(name: &str, spec: Spec, session: Option<String>) -> Option<Box<dyn AgentDriver>> {
    acp_on(launch::local(), name, spec, session)
}

/// [`acp`], with the agent started by `launcher` on its machine.
pub fn acp_on(
    launcher: Arc<dyn Launcher>,
    name: &str,
    spec: Spec,
    session: Option<String>,
) -> Option<Box<dyn AgentDriver>> {
    let agent = crate::acp::agent(name)?;
    // A specialist runs only where its isolation was checked: Antigravity (brief appended, or sent
    // with the first prompt) and Grok Build (no append capability: the brief goes in the first
    // prompt) take the brief, and `mcp_servers` hands a specialist only its host tool service,
    // never Zeca's tools; the other ACP agents are not vetted.
    if spec.role == vults_agents::driver::Role::Specialist && !SPECIALIST_ACP.contains(&agent.name) {
        return None;
    }
    Some(Box::new(crate::acp::AcpDriver::on(
        launcher, agent, spec, session,
    )))
}

#[derive(Debug)]
pub(crate) struct SteerRequest {
    pub(crate) text: String,
    pub(crate) reply: tokio::sync::oneshot::Sender<SteerOutcome>,
}

/// A steer request sent over JSON-RPC whose response is still awaited.
pub(crate) struct InFlightSteer {
    id: u64,
    text: String,
    reply: tokio::sync::oneshot::Sender<SteerOutcome>,
}

impl InFlightSteer {
    pub(crate) fn new(id: u64, req: SteerRequest) -> Self {
        Self {
            id,
            text: req.text,
            reply: req.reply,
        }
    }

    pub(crate) fn matches(&self, id: u64) -> bool {
        self.id == id
    }

    pub(crate) fn accept(self) -> String {
        let _ = self.reply.send(SteerOutcome::Steered);
        self.text
    }

    pub(crate) fn refuse(self) {
        let _ = self.reply.send(SteerOutcome::Refused);
    }

    pub(crate) fn indeterminate(self) {
        let _ = self.reply.send(SteerOutcome::Indeterminate);
    }
}

/// A press on Stop, shared between whoever holds the [`Interrupter`] and the running turn. It
/// stays pressed until the turn it stopped has ended: a press just before a turn starts still
/// stops it.
#[derive(Debug, Default)]
pub struct Stop {
    pressed: AtomicBool,
    wake: Notify,
    /// A turn that takes words mid-turn runs now: `steer` queues requests for it.
    steerable: AtomicBool,
    steers: std::sync::Mutex<std::collections::VecDeque<SteerRequest>>,
    steered: Notify,
}

impl Stop {
    pub(crate) fn pressed(&self) -> bool {
        self.pressed.load(Ordering::SeqCst)
    }

    /// Resolves once Stop is pressed (at once if it already was).
    pub(crate) async fn wait(&self) {
        loop {
            let woken = self.wake.notified();
            tokio::pin!(woken);
            woken.as_mut().enable();
            if self.pressed() {
                return;
            }
            woken.await;
        }
    }

    /// Rejects any queued steer requests before bytes are written (safe to re-queue).
    pub(crate) fn refuse_pending_steers(&self) {
        if let Ok(mut q) = self.steers.lock() {
            for req in q.drain(..) {
                let _ = req.reply.send(SteerOutcome::Refused);
            }
        }
    }

    /// The turn is over: the next one starts unpressed.
    pub(crate) fn release(&self) {
        self.pressed.store(false, Ordering::SeqCst);
        self.steerable.store(false, Ordering::SeqCst);
        self.refuse_pending_steers();
    }

    /// The running turn takes words mid-turn from now (true) or no longer (false). Words queued
    /// for a turn that could not take them stay with the app, which sends them after it.
    pub(crate) fn take_steers(&self, on: bool) {
        self.steerable.store(on, Ordering::SeqCst);
        self.refuse_pending_steers();
    }

    /// The next words sent mid-turn; pending until some come.
    pub(crate) async fn next_steer(&self) -> SteerRequest {
        loop {
            let woken = self.steered.notified();
            tokio::pin!(woken);
            woken.as_mut().enable();
            if let Some(req) = self.steers.lock().ok().and_then(|mut q| q.pop_front()) {
                return req;
            }
            woken.await;
        }
    }
}

/// Enables mid-turn steers for the scope of a running turn and refuses unpopped requests on drop.
pub(crate) struct TakeSteers<'a>(pub(crate) &'a Stop);

impl<'a> TakeSteers<'a> {
    pub(crate) fn new(stop: &'a Stop) -> Self {
        stop.take_steers(true);
        Self(stop)
    }
}

impl Drop for TakeSteers<'_> {
    fn drop(&mut self) {
        self.0.take_steers(false);
    }
}

/// Releases the press when the turn ends, however it ends: finished, failed, or dropped by `Chat`
/// after its grace.
pub(crate) struct Release(pub(crate) Arc<Stop>);

impl Drop for Release {
    fn drop(&mut self) {
        self.0.release();
    }
}

impl Interrupter for Stop {
    fn interrupt(&self) -> BoxFuture<'_, Result<(), String>> {
        self.pressed.store(true, Ordering::SeqCst);
        self.refuse_pending_steers();
        self.wake.notify_waiters();
        Box::pin(async { Ok(()) })
    }

    fn steer(&self, text: String) -> BoxFuture<'_, SteerOutcome> {
        Box::pin(async move {
            if !self.steerable.load(Ordering::SeqCst) || self.pressed() {
                return SteerOutcome::Refused;
            }
            let (tx, rx) = tokio::sync::oneshot::channel();
            {
                let Ok(mut q) = self.steers.lock() else {
                    return SteerOutcome::Refused;
                };
                if !self.steerable.load(Ordering::SeqCst) || self.pressed() {
                    return SteerOutcome::Refused;
                }
                q.push_back(SteerRequest { text, reply: tx });
            }
            self.steered.notify_one();
            // If the turn dropped the request mid-flight without replying, we cannot prove
            // whether the engine processed it: return Indeterminate so it never re-queues.
            rx.await.unwrap_or(SteerOutcome::Indeterminate)
        })
    }
}

#[derive(Debug)]
pub struct ClaudeDriver {
    /// Where its process runs.
    launcher: Arc<dyn Launcher>,
    spec: Spec,
    session: Option<String>,
    /// The session's running totals after the last turn (`claude::share`).
    seen: Option<vults_agents::driver::Usage>,
    stop: Arc<Stop>,
}

impl ClaudeDriver {
    fn new(launcher: Arc<dyn Launcher>, spec: Spec, session: Option<String>) -> Self {
        Self {
            launcher,
            spec,
            session,
            seen: None,
            stop: Arc::default(),
        }
    }

    /// A driver whose conversation already started (its next turn resumes `session`).
    pub fn resumed(spec: Spec, session: &str) -> Self {
        Self::new(launch::local(), spec, Some(session.to_owned()))
    }
}

impl AgentDriver for ClaudeDriver {
    fn set_tool_service(&mut self, config: Option<std::path::PathBuf>) -> Result<(), String> {
        self.spec.mcp_config = config;
        Ok(())
    }
    // Each turn is its own process: the next one starts in the new mode and resumes the session.
    fn set_full_access(&mut self, on: bool) {
        self.spec.full_access = on;
    }
    fn set_accept_edits(&mut self, on: bool) {
        self.spec.accept_edits = on;
    }
    fn set_pick(&mut self, model: Option<String>, effort: Option<vults_agents::driver::Effort>) {
        self.spec.model = model;
        self.spec.effort = effort;
    }
    fn spec(&self) -> &Spec {
        &self.spec
    }

    fn interrupter(&self) -> Arc<dyn Interrupter> {
        self.stop.clone()
    }

    fn start(&mut self) -> BoxFuture<'_, Result<(), String>> {
        Box::pin(async { Ok(()) })
    }

    fn send<'a>(&'a mut self, input: &'a Input, sink: &'a dyn Sink) -> BoxFuture<'a, Result<(), String>> {
        Box::pin(async move {
            let _release = Release(self.stop.clone());
            // The session id lands in `self.session` as soon as it comes, so a turn that fails,
            // is interrupted, or is dropped midway leaves the next one resuming it.
            claude::turn(
                self.launcher.as_ref(),
                &self.spec,
                &mut self.session,
                &mut self.seen,
                input,
                sink,
                &self.stop,
            )
            .await
        })
    }

    fn session(&self) -> Option<&str> {
        self.session.as_deref()
    }

    fn forget_session(&mut self) {
        self.session = None;
    }
}

#[derive(Debug)]
pub struct CodexDriver {
    /// Where its process runs.
    launcher: Arc<dyn Launcher>,
    spec: Spec,
    session: Option<String>,
    /// The long-lived app-server, when this Codex has one.
    server: Option<codex_server::AppServer>,
    stop: Arc<Stop>,
    /// A turn is running on the server: still true at the next turn means that one was dropped
    /// midway, and its server, maybe still busy with it, is not reused.
    in_turn: bool,
}

impl AgentDriver for CodexDriver {
    fn set_tool_service(&mut self, config: Option<std::path::PathBuf>) -> Result<(), String> {
        self.spec.mcp_config = config;
        self.server = None;
        Ok(())
    }
    fn set_tool_servers(
        &mut self,
        config: Option<std::path::PathBuf>,
        servers: Vec<vults_agents::driver::McpServer>,
    ) -> Result<(), String> {
        self.spec.mcp_servers = servers;
        self.set_tool_service(config)
    }
    // Every `turn/start` carries the approval policy and sandbox: the server stays up.
    fn set_full_access(&mut self, on: bool) {
        self.spec.full_access = on;
    }
    fn set_pick(&mut self, model: Option<String>, effort: Option<vults_agents::driver::Effort>) {
        self.spec.model = model;
        self.spec.effort = effort;
    }
    fn spec(&self) -> &Spec {
        &self.spec
    }

    fn interrupter(&self) -> Arc<dyn Interrupter> {
        self.stop.clone()
    }

    fn start(&mut self) -> BoxFuture<'_, Result<(), String>> {
        Box::pin(async move {
            if self.server.is_none() {
                let server = codex_server::AppServer::start(
                    self.launcher.as_ref(),
                    &self.spec,
                    self.session.as_deref(),
                )
                .await?;
                self.session = Some(server.thread.clone());
                self.server = Some(server);
            }
            Ok(())
        })
    }

    fn send<'a>(&'a mut self, input: &'a Input, sink: &'a dyn Sink) -> BoxFuture<'a, Result<(), String>> {
        Box::pin(async move {
            let _release = Release(self.stop.clone());
            if std::mem::replace(&mut self.in_turn, true) {
                self.server = None;
            }
            let result = self.turn(input, sink).await;
            self.in_turn = false;
            result
        })
    }

    fn session(&self) -> Option<&str> {
        self.session.as_deref()
    }

    fn forget_session(&mut self) {
        self.server = None;
        self.session = None;
    }
}

impl CodexDriver {
    async fn turn(&mut self, input: &Input, sink: &dyn Sink) -> Result<(), String> {
        if let Err(error) = self.start().await {
            // A clean Codex in a distro never falls back to `codex exec`, which would read the
            // user's own home there.
            if self.spec.role == vults_agents::driver::Role::Specialist
                || (!self.launcher.is_local() && codex_server::managed(&self.spec))
            {
                return Err(error);
            }
            // Without an app-server nothing can ask the user, so this fallback stays read-only.
            return codex::turn(
                self.launcher.as_ref(),
                &self.spec,
                &mut self.session,
                input,
                sink,
                &self.stop,
            )
            .await;
        }
        // start() succeeded, so the server is there; the guard only avoids a panic.
        let Some(server) = self.server.as_mut() else {
            return Err("Codex: no app-server".into());
        };
        let result = server.turn(input, sink, &self.stop, &self.spec).await;
        if result.is_err() {
            // A dead or confused server is restarted next turn and resumes the same thread.
            self.server = None;
        }
        result.map_err(|e| format!("Codex: {e}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_press_stays_until_the_turn_ends() {
        let stop = Arc::new(Stop::default());
        stop.interrupt().await.unwrap();
        // A turn that starts after the press still sees it.
        tokio::time::timeout(std::time::Duration::from_secs(1), stop.wait())
            .await
            .unwrap();
        stop.release();
        assert!(!stop.pressed());
        let waiting = tokio::spawn({
            let stop = stop.clone();
            async move { stop.wait().await }
        });
        tokio::task::yield_now().await;
        stop.interrupt().await.unwrap();
        tokio::time::timeout(std::time::Duration::from_secs(1), waiting)
            .await
            .unwrap()
            .unwrap();
    }

    #[test]
    fn a_specialist_runs_on_antigravity_or_grok_and_no_other_acp_agent() {
        let spec = |brief: Option<&str>| Spec {
            role: vults_agents::driver::Role::Specialist,
            system_append: brief.map(str::to_owned),
            ..Spec::in_dir(std::env::temp_dir())
        };
        for name in super::SPECIALIST_ACP {
            let agent = crate::acp::agent(name).expect("a specialist's ACP engine is an ACP agent");
            assert!(
                resumed_on(
                    launch::local(),
                    crate::Provider::Acp(agent.name),
                    spec(Some("Review it.")),
                    None
                )
                .is_some(),
                "{name} runs specialists"
            );
            // No brief, no specialist: it would run as a bare agent.
            assert!(
                resumed_on(
                    launch::local(),
                    crate::Provider::Acp(agent.name),
                    spec(None),
                    None
                )
                .is_none()
            );
        }
        let refused: Vec<_> = crate::acp::agents()
            .iter()
            .filter(|a| !super::SPECIALIST_ACP.contains(&a.name))
            .collect();
        for kept_out in ["qwen", "copilot", "kimi", "opencode"] {
            assert!(
                refused.iter().any(|a| a.name == kept_out),
                "{kept_out} stays refused"
            );
        }
        for other in refused {
            assert!(
                resumed_on(
                    launch::local(),
                    crate::Provider::Acp(other.name),
                    spec(Some("Review it.")),
                    None
                )
                .is_none(),
                "{} is not vetted for specialists",
                other.name
            );
        }
    }
}
