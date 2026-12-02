//! The process behind a distro's bridge: `wsl.exe`, with the bridge's standard input and output
//! as the stream (docs/dev/wsl.md).
//!
//! [`run`] is called by the supervisor's host for [`super::Action::Spawn`], behind the Lab `wsl`.
//! Phase 0 measured these pipes on a real distro (wsl.md, *Phase 0 results*): lines arrive whole
//! with nothing before the hello, and the bridge sees its input close within milliseconds.

use vults_protocol::MachineId;

/// No console window, and below the priority of what the user is doing: starting a distro may
/// boot its virtual machine, on a computer also used for games (wsl.md, Q3). Not the idle
/// class: `wsl.exe` carries every hook line, and a card's acknowledgement has 800 ms.
pub const START_FLAGS: u32 = CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS;
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const BELOW_NORMAL_PRIORITY_CLASS: u32 = 0x0000_4000;

/// How long a bridge whose input the app closed has to leave by itself before `wsl.exe` is
/// ended. Phase 0 saw 8 ms.
pub const CLOSE_GRACE: std::time::Duration = std::time::Duration::from_secs(2);

/// The handle to ask each machine's bridge with, while that bridge is served: what the app's
/// commands reach a distro through. A machine is here from its bridge's welcome until its
/// stream ends; whether it may be asked at all (the Lab, its state) is the caller's check.
#[derive(Clone, Debug, Default)]
pub struct Bridges(
    std::sync::Arc<std::sync::Mutex<Handles>>,
    /// The connections a distro's processes may open to the app, by the word each names itself
    /// with ([`super::relay`]).
    pub(super) super::relay::Words,
);

/// What a served bridge is asked through: its requests, and the processes it starts.
type Handle = (vults_ipc::bridge::Requests, vults_ipc::bridge::Processes);
type Handles = std::collections::BTreeMap<MachineId, Handle>;

impl Bridges {
    pub fn of(&self, machine: &MachineId) -> Option<vults_ipc::bridge::Requests> {
        Some(self.0.lock().ok()?.get(machine)?.0.clone())
    }

    /// The handle to start processes in `machine` with, while its bridge is served.
    pub fn processes(&self, machine: &MachineId) -> Option<vults_ipc::bridge::Processes> {
        Some(self.0.lock().ok()?.get(machine)?.1.clone())
    }

    /// Keeps `requests` and `processes` as the machine's handles until the guard drops.
    pub fn hold(
        &self,
        machine: &MachineId,
        requests: vults_ipc::bridge::Requests,
        processes: vults_ipc::bridge::Processes,
    ) -> Held {
        if let Ok(mut handles) = self.0.lock() {
            handles.insert(machine.clone(), (requests.clone(), processes));
        }
        Held {
            bridges: self.clone(),
            machine: machine.clone(),
            requests,
        }
    }

    /// The words a distro's processes name their connections to the app with.
    pub fn words(&self) -> &super::relay::Words {
        &self.1
    }
}

/// A machine's handle, in [`Bridges`] for as long as this lives.
#[derive(Debug)]
pub struct Held {
    bridges: Bridges,
    machine: MachineId,
    requests: vults_ipc::bridge::Requests,
}

impl Drop for Held {
    fn drop(&mut self) {
        // Only its own: a bridge started since for the same machine keeps the place.
        if let Ok(mut handles) = self.bridges.0.lock()
            && handles
                .get(&self.machine)
                .is_some_and(|held| held.0.same(&self.requests))
        {
            handles.remove(&self.machine);
        }
    }
}

/// The arguments `wsl.exe` gets to start the bridge at `bridge` (its path inside the distro) in
/// the distro `machine` names; none for this computer or for a path that is not absolute.
///
/// `--exec` runs the file with no shell between: nothing in a name is ever read as a command,
/// and no shell start-up file prints into the stream. So the path must be whole: no `~`, which
/// only a shell would expand. `--cd ~` keeps the Windows working folder out of the distro.
pub fn arguments(machine: &MachineId, bridge: &str) -> Option<Vec<String>> {
    let distro = machine.distro()?;
    if !bridge.starts_with('/') || bridge.chars().any(char::is_control) {
        return None;
    }
    let args = ["--distribution", distro, "--cd", "~", "--exec", bridge];
    Some(args.map(String::from).to_vec())
}

/// Starts the bridge of `machine` and serves it until its stream ends, reporting each step to
/// the supervisor as an input. `stop` (the supervisor's `Action::Kill`, or the app closing) ends
/// it without a report: the bridge's input is closed, which is what tells it to leave, and
/// `wsl.exe` is ended only if it is still there after [`CLOSE_GRACE`].
#[cfg(windows)]
pub async fn run(
    machine: MachineId,
    bridge: String,
    hello_wait: std::time::Duration,
    incoming: tokio::sync::mpsc::Sender<vults_ipc::Incoming>,
    report: tokio::sync::mpsc::Sender<super::Input>,
    bridges: Bridges,
    mut stop: tokio::sync::oneshot::Receiver<()>,
) {
    use std::process::Stdio;

    use tokio::io::{AsyncBufReadExt, BufReader};
    use vults_ipc::bridge::{ConnectError, NoHello, connect};

    use super::Input;

    let spawned = arguments(&machine, &bridge).and_then(|args| {
        // By its full path: a `wsl.exe` earlier in PATH is not the system's.
        tokio::process::Command::new(vults_platform::wsl::exe()?)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .creation_flags(START_FLAGS)
            .spawn()
            .ok()
    });
    let Some(mut child) = spawned else {
        let _ = report.send(Input::SpawnFailed).await;
        return;
    };
    let (Some(to_bridge), Some(from_bridge)) = (child.stdin.take(), child.stdout.take()) else {
        let _ = report.send(Input::SpawnFailed).await;
        return;
    };
    // The bridge's own log lines, and whatever `wsl.exe` has to say.
    if let Some(stderr) = child.stderr.take() {
        let machine = machine.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                tracing::info!(%machine, "bridge: {line}");
            }
        });
    }
    // Either future owns the bridge's input: dropping it is what closes that input.
    let served = async {
        let mut bridge = match connect(from_bridge, to_bridge, hello_wait).await {
            Ok(bridge) => bridge,
            Err(ConnectError::NoHello { why, said }) => {
                tracing::warn!(%machine, ?why, "no bridge said hello: {said}");
                return Input::NoHello(why);
            }
            Err(ConnectError::Incompatible { hello, .. }) => return Input::Incompatible { hello },
            Err(ConnectError::Write) => return Input::NoHello(NoHello::Ended),
        };
        // Reachable before the supervisor hears the hello, and no longer once this future is
        // done or dropped (a stop): a command never finds the handle of a bridge given up on.
        let _held = bridges.hold(&machine, bridge.requests(), bridge.processes());
        // What a chat's CLI in the distro starts as its MCP server reaches the app here. The task
        // ends with the stream: its queue closes when the bridge is no longer served.
        if let Some(relayed) = bridge.relayed() {
            tokio::spawn(super::relay::serve(
                machine.clone(),
                bridges.words().clone(),
                relayed,
            ));
        }
        let hello = Input::Hello {
            hello: Box::new(bridge.hello().clone()),
            agreement: bridge.agreement(),
        };
        if report.send(hello).await.is_err() {
            return Input::Ended(vults_ipc::bridge::End::AppClosing);
        }
        Input::Ended(bridge.serve(machine.clone(), incoming).await)
    };
    let last = tokio::select! {
        last = served => Some(last),
        _ = &mut stop => None,
    };
    // The stream is dropped by now, and the bridge's input with it (the writer's task ends as
    // its queue closes): the bridge removes its sockets and leaves. Only one that does not is
    // ended from here, when `child` drops.
    let _ = tokio::time::timeout(CLOSE_GRACE, child.wait()).await;
    if let Some(last) = last {
        let _ = report.send(last).await;
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn the_bridge_is_started_by_its_whole_path_with_no_shell() {
        let distro = MachineId::wsl("Ubuntu 24.04").unwrap();
        assert_eq!(
            arguments(&distro, "/home/ana/.vults/bin/vults-wsl").unwrap(),
            [
                "--distribution",
                "Ubuntu 24.04",
                "--cd",
                "~",
                "--exec",
                "/home/ana/.vults/bin/vults-wsl"
            ]
        );
        // What a shell would read as more than a name stays one argument.
        let odd = arguments(&distro, "/home/a b/$(x);y/vults-wsl").unwrap();
        assert_eq!(odd.len(), 6);
        assert_eq!(odd[5], "/home/a b/$(x);y/vults-wsl");
    }

    #[test]
    fn nothing_is_started_for_this_computer_or_a_path_that_is_not_whole() {
        let distro = MachineId::wsl("Ubuntu").unwrap();
        assert_eq!(arguments(&MachineId::local(), "/usr/bin/vults-wsl"), None);
        for path in ["", "vults-wsl", "~/.vults/bin/vults-wsl", "/bin/x\ny"] {
            assert_eq!(arguments(&distro, path), None, "{path:?}");
        }
    }

    #[test]
    fn a_start_has_no_window_and_runs_below_the_users_own_work() {
        assert_eq!(START_FLAGS & 0x0800_0000, 0x0800_0000, "no console window");
        assert_eq!(START_FLAGS & 0x0000_4000, 0x0000_4000, "below normal priority");
        // Never the idle class: the hook relay runs through this process.
        assert_eq!(START_FLAGS & 0x0000_0040, 0);
    }

    /// The whole path on a real distro, from the copy to the bridge gone. It needs the distro
    /// `archlinux` (WSL2) and writes only `~/.vults/bin` in it; no agent runs and no agent's
    /// configuration is read. With `VULTS_LINUX_BINARIES` naming the folder of the Linux pair it
    /// also copies the pair first, through the real install:
    ///
    /// `cargo test -p vults-app --lib machines::bridge::tests::a_real_distro -- --ignored --nocapture`
    #[cfg(windows)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    #[ignore = "needs the WSL2 distro archlinux on this computer"]
    async fn a_real_distro_relays_a_card_and_an_event_and_its_bridge_leaves_with_the_app() {
        use std::time::{Duration, Instant};

        use tokio::sync::{mpsc, oneshot};
        use tokio::time::timeout;
        use vults_ipc::Incoming;
        use vults_protocol::{AgentKind, Decision};

        use crate::machines::install::{self, Distro as _, Wsl};
        use crate::machines::{COLD_HELLO, Input};

        const SOON: Duration = Duration::from_secs(20);
        let machine = MachineId::wsl("archlinux").unwrap();
        let distro = Wsl(machine.clone());
        let sh = |script: &'static str, input: Option<&'static [u8]>| {
            let distro = distro.clone();
            async move { distro.run(script, input, SOON).await }
        };

        // What the distro is and holds; with the pair at hand, the real copy, checked.
        let mut probe = install::probe(&distro, COLD_HELLO).await.unwrap();
        println!(
            "probe: home {} arch {} installed {}",
            probe.home,
            probe.arch,
            probe.installed()
        );
        let bases = install::bases(None);
        if !bases.is_empty() {
            let pair = install::pair_for(&probe, &bases).unwrap();
            let started = Instant::now();
            install::install(&distro, &pair).await.unwrap();
            probe = install::probe(&distro, SOON).await.unwrap();
            assert_eq!(probe.bridge.as_deref(), Some(pair.bridge.sha256.as_str()));
            assert_eq!(probe.hook.as_deref(), Some(pair.hook.sha256.as_str()));
            println!(
                "install: {} + {} bytes copied and checked in {:?}",
                pair.bridge.bytes.len(),
                pair.hook.bytes.len(),
                started.elapsed()
            );
            let modes = sh("stat -c %a-%n .vults/bin/vults-wsl .vults/bin/vults-hook", None)
                .await
                .unwrap();
            println!("modes: {}", modes.trim().replace('\n', " "));
            assert_eq!(modes.matches("755-").count(), 2, "{modes}");
        }
        assert!(probe.installed(), "copy the pair first: set VULTS_LINUX_BINARIES");
        assert_eq!(
            sh("pgrep -x vults-wsl || echo gone", None).await.unwrap().trim(),
            "gone",
            "a bridge is already running in the distro"
        );

        // The bridge, through the real `run`.
        let (incoming_tx, mut incoming) = mpsc::channel(16);
        let (report_tx, mut reports) = mpsc::channel(16);
        let (stop, stopped) = oneshot::channel();
        let started = Instant::now();
        let running = tokio::spawn(run(
            machine.clone(),
            probe.bridge_path(),
            COLD_HELLO,
            incoming_tx,
            report_tx,
            Bridges::default(),
            stopped,
        ));
        let Some(Input::Hello { hello, agreement }) = timeout(COLD_HELLO, reports.recv()).await.unwrap()
        else {
            panic!("no hello");
        };
        println!(
            "hello after {:?}: build {} bridge {} hook {} user {} home {} arch {} sockets {:?} busy {:?} ({agreement:?})",
            started.elapsed(),
            hello.build,
            hello.bridge,
            hello.hook,
            hello.user,
            hello.home,
            hello.arch,
            hello.sockets,
            hello.busy
        );
        assert!(matches!(
            agreement,
            vults_protocol::bridge::Agreement::Full { .. }
        ));
        assert!(hello.hook_matches() && !hello.sockets.is_empty());

        // A real hook asks for a permission, as Claude Code would run it.
        let asked = Instant::now();
        let hook = tokio::spawn(sh(
            ".vults/bin/vults-hook --agent claude PermissionRequest",
            Some(br#"{"session_id":"wsl-slice-test","cwd":"/tmp","hook_event_name":"PermissionRequest","tool_name":"Bash","tool_input":{"command":"echo from-the-distro"}}"#),
        ));
        let Some(Incoming::Request {
            machine: from,
            event,
            reply,
            ..
        }) = timeout(SOON, incoming.recv()).await.unwrap()
        else {
            panic!("no request");
        };
        println!(
            "request after {:?}: machine {from} agent {:?} event {} cwd {:?}",
            asked.elapsed(),
            event.agent,
            event.event,
            event.terminal.cwd
        );
        assert_eq!(from, machine);
        assert_eq!(
            (event.agent, event.event.as_str()),
            (AgentKind::Claude, "PermissionRequest")
        );
        assert_eq!(event.payload["tool_input"]["command"], "echo from-the-distro");
        // Ack, then the human's answer: it goes back through this bridge to that hook.
        assert!(reply.ack());
        tokio::time::sleep(Duration::from_millis(150)).await;
        reply.decide(Decision::Allow);
        let printed = timeout(SOON, hook).await.unwrap().unwrap().unwrap();
        println!("hook printed after {:?}: {}", asked.elapsed(), printed.trim());
        let printed: serde_json::Value = serde_json::from_str(printed.trim()).unwrap();
        assert_eq!(
            printed["hookSpecificOutput"]["decision"]["behavior"], "allow",
            "{printed}"
        );

        // A fire-and-forget event: it arrives, and the hook prints nothing.
        let fired = Instant::now();
        let quiet = sh(
            ".vults/bin/vults-hook --agent claude SessionStart",
            Some(br#"{"session_id":"wsl-slice-test","cwd":"/tmp","hook_event_name":"SessionStart","source":"startup"}"#),
        )
        .await
        .unwrap();
        assert_eq!(quiet, "", "a hook that waits for nothing prints nothing");
        let Some(Incoming::Event { machine: from, event }) = timeout(SOON, incoming.recv()).await.unwrap()
        else {
            panic!("no event");
        };
        println!(
            "event after {:?}: machine {from} event {} session {}",
            fired.elapsed(),
            event.event,
            event.payload["session_id"]
        );
        assert_eq!((from, event.event.as_str()), (machine.clone(), "SessionStart"));

        // The app's side closes: the bridge leaves the distro and takes its sockets.
        let closed = Instant::now();
        stop.send(()).unwrap();
        timeout(SOON, running).await.unwrap().unwrap();
        println!("run ended {:?} after the stop", closed.elapsed());
        assert_eq!(
            sh("pgrep -x vults-wsl || echo gone", None).await.unwrap().trim(),
            "gone"
        );
        let left = sh(
            // The paths a hook computes: the runtime folder, and the fallback named by the uid.
            "ls /run/user/*/vults.sock /tmp/vults-[0-9]*/vults.sock 2>/dev/null; echo end",
            None,
        )
        .await
        .unwrap();
        assert_eq!(left.trim(), "end", "a socket was left behind");
        // Rule 1: with no bridge the hook is silent and quick.
        let alone = Instant::now();
        let silent = sh(
            ".vults/bin/vults-hook --agent claude PermissionRequest",
            Some(br#"{"session_id":"wsl-slice-test","cwd":"/tmp","hook_event_name":"PermissionRequest","tool_name":"Bash","tool_input":{"command":"true"}}"#),
        )
        .await
        .unwrap();
        println!(
            "with no bridge the hook printed {silent:?} in {:?} (a wsl.exe start included)",
            alone.elapsed()
        );
        assert_eq!(silent, "");
    }
}
