//! The chat's agents behind [`AgentDriver`]: Claude Code, one
//! process per turn, and Codex, through its app-server or, when that can't start, one read-only
//! `codex exec` per turn. Each is made from a [`Spec`] and stops through a shared [`Stop`].

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use tokio::sync::Notify;
use vults_agents::driver::{AgentDriver, BoxFuture, Input, Interrupter, Sink, Spec};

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
    if spec.role == vults_agents::driver::Role::Specialist {
        return None;
    }
    let agent = crate::acp::agent(name)?;
    Some(Box::new(crate::acp::AcpDriver::on(
        launcher, agent, spec, session,
    )))
}

/// A press on Stop, shared between whoever holds the [`Interrupter`] and the running turn. It
/// stays pressed until the turn it stopped has ended: a press just before a turn starts still
/// stops it.
#[derive(Debug, Default)]
pub struct Stop {
    pressed: AtomicBool,
    wake: Notify,
    /// A turn that takes words mid-turn runs now (Claude's): `steer` queues them for it.
    steerable: AtomicBool,
    steers: std::sync::Mutex<std::collections::VecDeque<String>>,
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

    /// The turn is over: the next one starts unpressed.
    pub(crate) fn release(&self) {
        self.pressed.store(false, Ordering::SeqCst);
        self.steerable.store(false, Ordering::SeqCst);
        if let Ok(mut q) = self.steers.lock() {
            q.clear();
        }
    }

    /// The running turn takes words mid-turn from now (true) or no longer (false). Words queued
    /// for a turn that could not take them stay with the app, which sends them after it.
    pub(crate) fn take_steers(&self, on: bool) {
        self.steerable.store(on, Ordering::SeqCst);
        // Words accepted for a turn that ended before sending them never go into the next one:
        // the app, which saw no echo of them, hands them back to the draft.
        if let Ok(mut q) = self.steers.lock() {
            q.clear();
        }
    }

    /// The next words sent mid-turn; pending until some come.
    pub(crate) async fn next_steer(&self) -> String {
        loop {
            let woken = self.steered.notified();
            tokio::pin!(woken);
            woken.as_mut().enable();
            if let Some(text) = self.steers.lock().ok().and_then(|mut q| q.pop_front()) {
                return text;
            }
            woken.await;
        }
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
        self.wake.notify_waiters();
        Box::pin(async { Ok(()) })
    }

    fn steer(&self, text: String) -> bool {
        if !self.steerable.load(Ordering::SeqCst) || self.pressed() {
            return false;
        }
        let Ok(mut q) = self.steers.lock() else {
            return false;
        };
        q.push_back(text);
        self.steered.notify_one();
        true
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
}
