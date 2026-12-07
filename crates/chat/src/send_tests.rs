//! A turn through `Chat::send` with a fake CLI: a lost session, the host tool service, a failed
//! first turn.

use super::tests::Never;
use super::*;

/// A CLI whose resumed session is gone: each turn with a session fails as Claude Code does;
/// one without goes, or hangs until Stop when `hang`.
#[derive(Debug)]
struct LostSession {
    session: Option<String>,
    seen: Arc<std::sync::Mutex<Vec<Option<String>>>>,
    hang: bool,
    stop: Arc<tokio::sync::Notify>,
}
struct Wake(Arc<tokio::sync::Notify>);
impl vults_agents::driver::Interrupter for Wake {
    fn interrupt(&self) -> BoxFuture<'_, Result<(), String>> {
        self.0.notify_one();
        Box::pin(async { Ok(()) })
    }
}
impl AgentDriver for LostSession {
    fn set_tool_service(&mut self, _config: Option<PathBuf>) -> Result<(), String> {
        Ok(())
    }
    fn spec(&self) -> &Spec {
        unreachable!()
    }
    fn interrupter(&self) -> Arc<dyn vults_agents::driver::Interrupter> {
        Arc::new(Wake(self.stop.clone()))
    }
    fn start(&mut self) -> BoxFuture<'_, Result<(), String>> {
        Box::pin(async { Ok(()) })
    }
    fn send<'a>(&'a mut self, input: &'a Turn, _sink: &'a dyn Sink) -> BoxFuture<'a, Result<(), String>> {
        Box::pin(async move {
            self.seen.lock().unwrap().push(input.context.clone());
            if let Some(id) = &self.session {
                return Err(format!(
                    "Claude stopped: No conversation found with session ID: {id}"
                ));
            }
            if self.hang {
                self.stop.notified().await;
            }
            Ok(())
        })
    }
    fn session(&self) -> Option<&str> {
        self.session.as_deref()
    }
    fn forget_session(&mut self) {
        self.session = None;
    }
}

/// A CLI that notes each config it is given and, at its turn, the servers the config names.
#[derive(Debug, Default)]
struct Configs {
    given: Arc<std::sync::Mutex<Vec<Option<PathBuf>>>>,
    at_turn: Arc<std::sync::Mutex<Vec<String>>>,
    stop: Arc<tokio::sync::Notify>,
}
impl AgentDriver for Configs {
    fn set_tool_service(&mut self, config: Option<PathBuf>) -> Result<(), String> {
        self.given.lock().unwrap().push(config);
        Ok(())
    }
    fn spec(&self) -> &Spec {
        unreachable!()
    }
    fn interrupter(&self) -> Arc<dyn vults_agents::driver::Interrupter> {
        Arc::new(Wake(self.stop.clone()))
    }
    fn start(&mut self) -> BoxFuture<'_, Result<(), String>> {
        Box::pin(async { Ok(()) })
    }
    fn send<'a>(&'a mut self, _: &'a Turn, _: &'a dyn Sink) -> BoxFuture<'a, Result<(), String>> {
        Box::pin(async move {
            let config = self.given.lock().unwrap().last().cloned().flatten();
            let names = config
                .and_then(|p| std::fs::read(p).ok())
                .and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok())
                .and_then(|v| v["mcpServers"].as_object().map(|o| o.keys().cloned().collect()))
                .unwrap_or_default();
            *self.at_turn.lock().unwrap() = names;
            Ok(())
        })
    }
    fn session(&self) -> Option<&str> {
        None
    }
}

#[cfg(any(target_os = "linux", windows))]
#[tokio::test]
async fn zecas_cli_gets_his_own_servers_and_his_host_tools_for_the_turn() {
    let own = std::env::temp_dir().join(format!("vults-zeca-turn-{}.json", std::process::id()));
    std::fs::write(
        &own,
        r#"{"mcpServers":{"vults-zeca":{"command":"vults","args":["--zeca-mcp"]}}}"#,
    )
    .unwrap();
    let mut chat = Chat::new(Provider::Claude, std::env::temp_dir());
    chat.spec.mcp_config = Some(own.clone());
    chat.set_tools(vec![Arc::new(tools::tests::Echo)]);
    let configs = Configs::default();
    let (given, at_turn) = (configs.given.clone(), configs.at_turn.clone());
    chat.driver = Some(Box::new(configs));
    let (tx, _rx) = mpsc::channel(16);
    let (_stop_tx, stop) = oneshot::channel();
    chat.send(Turn::default(), tx, Arc::new(Never), stop).await;
    assert_eq!(*at_turn.lock().unwrap(), ["vults-specialist", "vults-zeca"]);
    let given = given.lock().unwrap().clone();
    assert_eq!(given.len(), 2);
    assert_ne!(
        given[0].as_deref(),
        Some(own.as_path()),
        "the turn's own merged config"
    );
    assert_eq!(
        given[1].as_deref(),
        Some(own.as_path()),
        "his own config comes back after"
    );
    assert_eq!(chat.spec.mcp_config.as_deref(), Some(own.as_path()));
    // No host tools: his own config alone, untouched.
    chat.set_tools(Vec::new());
    let configs = Configs::default();
    let given = configs.given.clone();
    chat.driver = Some(Box::new(configs));
    let (tx, _rx) = mpsc::channel(16);
    let (_stop_tx, stop) = oneshot::channel();
    chat.send(Turn::default(), tx, Arc::new(Never), stop).await;
    assert!(given.lock().unwrap().is_empty());
    let _ = std::fs::remove_file(&own);
}

/// A CLI that cannot run a turn (a refused sign-in) unless `signed_in`: it keeps no session.
#[derive(Debug, Default)]
struct Refused {
    seen: Arc<std::sync::Mutex<Vec<Option<String>>>>,
    stop: Arc<tokio::sync::Notify>,
    signed_in: bool,
}
impl AgentDriver for Refused {
    fn set_tool_service(&mut self, _config: Option<PathBuf>) -> Result<(), String> {
        Ok(())
    }
    fn spec(&self) -> &Spec {
        unreachable!()
    }
    fn interrupter(&self) -> Arc<dyn vults_agents::driver::Interrupter> {
        Arc::new(Wake(self.stop.clone()))
    }
    fn start(&mut self) -> BoxFuture<'_, Result<(), String>> {
        Box::pin(async { Ok(()) })
    }
    fn send<'a>(&'a mut self, input: &'a Turn, _sink: &'a dyn Sink) -> BoxFuture<'a, Result<(), String>> {
        Box::pin(async move {
            self.seen.lock().unwrap().push(input.context.clone());
            if self.signed_in {
                Ok(())
            } else {
                Err("Sign in again.".into())
            }
        })
    }
    fn session(&self) -> Option<&str> {
        None
    }
}

#[tokio::test]
async fn a_switched_engine_that_fails_its_first_turn_keeps_what_was_said_for_the_next() {
    let mut chat = Chat::new(Provider::Codex, std::env::temp_dir());
    let seen = Arc::new(std::sync::Mutex::new(Vec::new()));
    chat.set_handoff(Some("<handoff>before</handoff>".into()));
    for signed_in in [false, false, true, true] {
        chat.driver = Some(Box::new(Refused {
            seen: seen.clone(),
            signed_in,
            ..Default::default()
        }));
        let (tx, _rx) = mpsc::channel(16);
        let (_stop_tx, stop) = oneshot::channel();
        chat.send(Turn::default(), tx, Arc::new(Never), stop).await;
    }
    let said = Some("<handoff>before</handoff>".to_string());
    assert_eq!(
        *seen.lock().unwrap(),
        vec![said.clone(), said.clone(), said, None]
    );
}

fn lost_specialist(hang: bool) -> (Chat, Arc<std::sync::Mutex<Vec<Option<String>>>>) {
    let mut chat = Chat::specialist(
        Spec::in_dir(std::env::temp_dir()),
        Some("s1".into()),
        "Review the change.".into(),
    )
    .unwrap();
    let seen = Arc::new(std::sync::Mutex::new(Vec::new()));
    chat.driver = Some(Box::new(LostSession {
        session: Some("s1".into()),
        seen: seen.clone(),
        hang,
        stop: Default::default(),
    }));
    chat.set_fallback(Some(
        "Earlier in this conversation: the specialist's own words".into(),
    ));
    (chat, seen)
}

#[tokio::test]
async fn a_specialist_whose_session_is_lost_goes_on_in_a_fresh_one_with_its_own_words() {
    let (mut chat, seen) = lost_specialist(false);
    let (tx, mut rx) = mpsc::channel(16);
    let (_stop_tx, stop) = oneshot::channel();
    chat.send(Turn::default(), tx, Arc::new(Never), stop).await;
    let mut last = None;
    while let Ok(delta) = rx.try_recv() {
        last = Some(delta);
    }
    assert_eq!(last, Some(Delta::Done));
    assert_eq!(
        *seen.lock().unwrap(),
        vec![
            None,
            Some("Earlier in this conversation: the specialist's own words".into())
        ]
    );
    assert_eq!(chat.session(), None, "the fresh session is the CLI's to name");
}

#[tokio::test]
async fn stop_reaches_a_specialist_turn_retried_in_a_fresh_session() {
    let (mut chat, seen) = lost_specialist(true);
    let (tx, mut rx) = mpsc::channel(16);
    let (press, stop) = oneshot::channel();
    let turn = chat.send(Turn::default(), tx, Arc::new(Never), stop);
    let watch = async {
        while seen.lock().unwrap().len() < 2 {
            tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        }
        let _ = press.send(());
    };
    tokio::time::timeout(std::time::Duration::from_secs(10), async {
        tokio::join!(turn, watch)
    })
    .await
    .expect("Stop ends the retried turn");
    assert_eq!(rx.recv().await, Some(Delta::Stopped));
}
