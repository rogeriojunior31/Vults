//! The process behind a distro's bridge: `wsl.exe`, with the bridge's standard input and output
//! as the stream (docs/dev/wsl.md).
//!
//! **Nothing calls [`run`] yet, and it has never run**: the phase 0 spike has not, so how
//! `wsl.exe` treats these pipes is not measured (wsl.md, Q2 and Q14). It is here so the pieces
//! around it have their final shape; WSL-3 calls it from the supervisor's `Action::Spawn`, behind
//! the Lab `wsl`.

use vults_protocol::MachineId;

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
/// the supervisor as an input. Ending this task ends the child (the supervisor's `Action::Kill`).
#[cfg(windows)]
pub async fn run(
    machine: MachineId,
    bridge: String,
    hello_wait: std::time::Duration,
    incoming: tokio::sync::mpsc::Sender<vults_ipc::Incoming>,
    report: tokio::sync::mpsc::Sender<super::Input>,
) {
    use std::process::Stdio;

    use tokio::io::{AsyncBufReadExt, BufReader};
    use vults_ipc::bridge::{ConnectError, NoHello, connect};

    use super::Input;

    let spawned = arguments(&machine, &bridge).and_then(|args| {
        // By its full path: a `wsl.exe` earlier in PATH is not the system's.
        let root = std::env::var_os("SystemRoot")?;
        let wsl = std::path::Path::new(&root).join("System32").join("wsl.exe");
        tokio::process::Command::new(wsl)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            // No console window.
            .creation_flags(0x0800_0000)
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
    let bridge = match connect(from_bridge, to_bridge, hello_wait).await {
        Ok(bridge) => bridge,
        Err(ConnectError::NoHello { why, said }) => {
            tracing::warn!(%machine, ?why, "no bridge said hello: {said}");
            let _ = report.send(Input::NoHello(why)).await;
            return;
        }
        Err(ConnectError::Incompatible { hello, .. }) => {
            let _ = report.send(Input::Incompatible { hello }).await;
            return;
        }
        Err(ConnectError::Write) => {
            let _ = report.send(Input::NoHello(NoHello::Ended)).await;
            return;
        }
    };
    let hello = Input::Hello {
        hello: Box::new(bridge.hello().clone()),
        agreement: bridge.agreement(),
    };
    if report.send(hello).await.is_err() {
        return;
    }
    let end = bridge.serve(machine, incoming).await;
    let _ = report.send(Input::Ended(end)).await;
    // `child` drops here and is ended with it.
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn the_bridge_is_started_by_its_whole_path_with_no_shell() {
        let distro = MachineId::wsl("Ubuntu 24.04").unwrap();
        assert_eq!(
            arguments(&distro, "/home/ana/.local/share/vults/bin/vults-wsl").unwrap(),
            [
                "--distribution",
                "Ubuntu 24.04",
                "--cd",
                "~",
                "--exec",
                "/home/ana/.local/share/vults/bin/vults-wsl"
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
        for path in ["", "vults-wsl", "~/.local/share/vults/bin/vults-wsl", "/bin/x\ny"] {
            assert_eq!(arguments(&distro, path), None, "{path:?}");
        }
    }
}
