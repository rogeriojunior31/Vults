//! Asking a distro's bridge from the app's commands (docs/dev/wsl.md, C0 and C12): the agents'
//! install status, preview and apply, and which agent CLIs the distro has.
//!
//! Only a machine that is turned on and connected, with the Lab `wsl` on, is ever asked. What
//! fails on the way (the bridge is gone, older, slow) is a code the page has a sentence for in
//! four languages; what the installer itself refuses in the distro is its own sentence, shown
//! as the same refusal is for this computer.

use std::time::Duration;

use serde::Serialize;
use serde::de::DeserializeOwned;
use tauri::{AppHandle, Manager};
use vults_core::MachineId;
use vults_core::labs::Lab;
use vults_ipc::bridge::{CallError, Requests};
use vults_protocol::bridge::{self as wire, ops};

use super::State;
use super::host::Status;

/// An apply reads, backs up and writes whole files: longer than a read, still short.
pub const APPLY_TIMEOUT: Duration = Duration::from_secs(30);
/// A `which` may wait for the login shell (five seconds at most in the bridge).
pub const WHICH_TIMEOUT: Duration = Duration::from_secs(10);

/// Why a distro's bridge was not asked, or did not answer.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Unreachable {
    /// The Lab `wsl` is off.
    LabOff,
    /// Not turned on, or its bridge is not connected right now.
    NotConnected,
    /// Its bridge is of another version, or lacks what was asked: it must be updated.
    Outdated,
    /// Its bridge went away before it answered.
    Gone,
    TimedOut,
    Busy,
    /// The bridge answered with a code that is none of the above, or with what the app cannot
    /// read.
    Failed,
}

impl Unreachable {
    /// What a command answers with: the page turns each into its sentence
    /// (`ui/src/surfaces/settings/machines.ts`).
    pub fn code(self) -> &'static str {
        match self {
            Self::LabOff => "machine:lab_off",
            Self::NotConnected => "machine:not_connected",
            Self::Outdated => "machine:outdated",
            Self::Gone => "machine:gone",
            Self::TimedOut => "machine:timed_out",
            Self::Busy => "machine:busy",
            Self::Failed => "machine:failed",
        }
    }

    fn of(error: CallError) -> Self {
        match error {
            CallError::Gone => Self::Gone,
            CallError::Outdated => Self::Outdated,
            CallError::TimedOut => Self::TimedOut,
            CallError::Busy => Self::Busy,
            CallError::Failed(_) => Self::Failed,
        }
    }
}

/// Whether a machine in this state may be asked: the Lab on, and its bridge connected in the
/// app's own protocol. A machine that is not a distro is never asked through a bridge.
pub fn reachable(lab: bool, machine: &MachineId, status: Option<&Status>) -> Result<(), Unreachable> {
    if !lab {
        return Err(Unreachable::LabOff);
    }
    if machine.distro().is_none() {
        return Err(Unreachable::NotConnected);
    }
    match status.map(|status| &status.state) {
        Some(State::Connected { .. }) => Ok(()),
        // Its hooks may be relayed meanwhile, but it takes no request.
        Some(State::VersionMismatch { .. }) => Err(Unreachable::Outdated),
        _ => Err(Unreachable::NotConnected),
    }
}

/// The handle of `machine`'s bridge, when it may be asked now.
pub fn reach(app: &AppHandle, machine: &MachineId) -> Result<Requests, Unreachable> {
    let machines = app
        .try_state::<super::page::Machines>()
        .ok_or(Unreachable::NotConnected)?;
    let lab = crate::settings::lab(app, Lab::Wsl);
    reachable(lab, machine, machines.statuses().get(machine))?;
    machines.bridges().of(machine).ok_or(Unreachable::NotConnected)
}

/// One request and its answer as `T`.
pub async fn call<T: DeserializeOwned>(
    requests: &Requests,
    op: ops::Op,
    args: &impl Serialize,
    wait: Duration,
) -> Result<T, Unreachable> {
    let args = serde_json::to_value(args).map_err(|_| Unreachable::Failed)?;
    let answer = requests.call(op, args, wait).await.map_err(Unreachable::of)?;
    serde_json::from_value(answer).map_err(|_| Unreachable::Failed)
}

/// What each connected distro's bridge says of its sessions' processes ([`ops::PROC_ALIVE`]),
/// by machine and pid. A machine that is not connected, is older than the kind or does not
/// answer in time is left out: nothing is concluded about its sessions.
pub async fn births(
    app: &AppHandle,
    candidates: &[crate::session_presence::Candidate],
) -> std::collections::HashMap<MachineId, std::collections::BTreeMap<u32, Option<u64>>> {
    let mut asked: std::collections::HashMap<MachineId, Vec<u32>> = std::collections::HashMap::new();
    for (key, _, pid) in candidates {
        let pids = asked.entry(key.machine.clone()).or_default();
        if !pids.contains(pid) && pids.len() < ops::MAX_PIDS {
            pids.push(*pid);
        }
    }
    let mut told = std::collections::HashMap::new();
    for (machine, pids) in asked {
        let Ok(requests) = reach(app, &machine) else {
            continue;
        };
        let answer: Result<ops::Births, _> = call(
            &requests,
            ops::PROC_ALIVE,
            &ops::Pids { pids },
            Duration::from_secs(5),
        )
        .await;
        if let Ok(answer) = answer {
            told.insert(machine, answer.births);
        }
    }
    told
}

/// Whether one process of a distro still runs: yes, no (gone, or the bridge never knew it), or
/// none when the bridge could not say (not connected, older, silent, another user's process).
pub async fn alive(app: &AppHandle, machine: &MachineId, pid: u32) -> Option<bool> {
    let requests = reach(app, machine).ok()?;
    let asked = ops::Pids { pids: vec![pid] };
    let answer: ops::Births = call(&requests, ops::PROC_ALIVE, &asked, Duration::from_secs(5))
        .await
        .ok()?;
    answer.births.get(&pid).map(Option::is_some)
}

/// A kind of the installer's: its result, or the refusal as the command's error (the bridge's
/// failure as its code, the installer's own refusal in its words).
pub async fn installer<T: DeserializeOwned>(
    app: &AppHandle,
    machine: &MachineId,
    op: ops::Op,
    args: &impl Serialize,
    wait: Duration,
) -> Result<T, Refused> {
    let requests = reach(app, machine).map_err(Refused::Machine)?;
    let outcome: ops::Outcome<T> = call(&requests, op, args, wait).await.map_err(Refused::Machine)?;
    outcome.into_result().map_err(Refused::Installer)
}

/// Why an installer kind gave no result.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Refused {
    Machine(Unreachable),
    /// The installer's own sentence, from the distro.
    Installer(String),
}

impl Refused {
    pub fn message(self) -> String {
        match self {
            Self::Machine(why) => why.code().to_string(),
            Self::Installer(why) => why,
        }
    }
}

/// The agent CLIs a distro has.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    /// The agents (by the registry's id) whose command is on the distro's `PATH`.
    pub present: Vec<&'static str>,
    /// Whether the login shell gave its `PATH`; when not, only the usual folders were searched.
    pub login: bool,
    /// The agents with no Linux build: never in a distro, whatever its `PATH` holds (Q12).
    pub unavailable: Vec<&'static str>,
}

/// The registry's agents that have no Linux build.
fn unavailable() -> Vec<&'static str> {
    vults_agents::registry::ALL
        .iter()
        .filter(|entry| !vults_agents::registry::on_linux(entry.id))
        .map(|entry| entry.id)
        .collect()
}

/// The agents whose command the distro's answer names.
fn present(found: &ops::Found) -> Vec<&'static str> {
    vults_agents::registry::ALL
        .iter()
        // A command of that name on the `PATH` is not an agent that has no Linux build.
        .filter(|entry| vults_agents::registry::on_linux(entry.id) && found.paths.contains_key(entry.command))
        .map(|entry| entry.id)
        .collect()
}

/// Which agent CLIs the distro has, by its login shell's `PATH`: an agent with no Linux build is
/// simply not there. `fresh` asks the shell again (*Check again*). Runs none of them.
#[tauri::command]
pub async fn machine_agents(
    window: tauri::Webview,
    app: AppHandle,
    machine: MachineId,
    fresh: bool,
) -> Result<Found, String> {
    crate::settings_page(&window)?;
    let requests = reach(&app, &machine).map_err(|why| why.code().to_string())?;
    let mut names: Vec<String> = vults_agents::registry::ALL
        .iter()
        .map(|entry| entry.command.to_string())
        .collect();
    names.sort();
    names.dedup();
    let asked = ops::Which { names, fresh };
    let found: ops::Found = call(&requests, ops::WHICH, &asked, WHICH_TIMEOUT)
        .await
        .map_err(|why| why.code().to_string())?;
    Ok(Found {
        present: present(&found),
        login: found.login,
        unavailable: unavailable(),
    })
}

/// The protocol's own short wait, for a status or a preview.
pub const CALL_TIMEOUT: Duration = wire::CALL_TIMEOUT;

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use std::time::Instant;

    use super::*;
    use crate::machines::{Failure, Reason, Versions};

    fn status(state: State) -> Status {
        Status {
            state,
            installing: false,
            install_failed: false,
        }
    }

    fn versions() -> Versions {
        Versions {
            bridge: wire::VERSION,
            hook: vults_protocol::VERSION,
            build: "0.1.9".into(),
        }
    }

    #[test]
    fn only_a_connected_distro_with_the_lab_on_is_asked() {
        let distro = MachineId::wsl("Ubuntu").unwrap();
        let connected = status(State::Connected {
            since: Instant::now(),
            versions: versions(),
            user: "ana".into(),
            home: "/home/ana".into(),
            sockets: vec!["/run/user/1000/vults.sock".into()],
        });
        assert_eq!(reachable(true, &distro, Some(&connected)), Ok(()));
        assert_eq!(
            reachable(false, &distro, Some(&connected)),
            Err(Unreachable::LabOff)
        );
        // This computer has no bridge: its installs never go through one.
        assert_eq!(
            reachable(true, &MachineId::local(), Some(&connected)),
            Err(Unreachable::NotConnected)
        );
        // A bridge of another version relays hooks at most: it must be updated first.
        for relaying in [true, false] {
            let old = status(State::VersionMismatch {
                versions: versions(),
                relaying,
            });
            assert_eq!(reachable(true, &distro, Some(&old)), Err(Unreachable::Outdated));
        }
        let others = [
            State::NotInstalled,
            State::Starting { attempt: 1 },
            State::BackingOff {
                attempt: 2,
                until: Instant::now(),
                after: Failure::Spawn,
            },
            State::Stopped { reason: Reason::Off },
            State::Stopped {
                reason: Reason::Failed(Failure::NoSocket),
            },
        ];
        for state in others {
            assert_eq!(
                reachable(true, &distro, Some(&status(state))),
                Err(Unreachable::NotConnected)
            );
        }
        assert_eq!(reachable(true, &distro, None), Err(Unreachable::NotConnected));
    }

    #[test]
    fn every_failure_has_its_own_code_for_the_page() {
        let all = [
            Unreachable::LabOff,
            Unreachable::NotConnected,
            Unreachable::Outdated,
            Unreachable::Gone,
            Unreachable::TimedOut,
            Unreachable::Busy,
            Unreachable::Failed,
        ];
        let codes: std::collections::BTreeSet<&str> = all.iter().map(|why| why.code()).collect();
        assert_eq!(codes.len(), all.len());
        assert!(codes.iter().all(|code| code.starts_with("machine:")));
        assert_eq!(Unreachable::of(CallError::Outdated), Unreachable::Outdated);
        assert_eq!(Unreachable::of(CallError::Gone), Unreachable::Gone);
        assert_eq!(Unreachable::of(CallError::TimedOut), Unreachable::TimedOut);
        assert_eq!(Unreachable::of(CallError::Busy), Unreachable::Busy);
        assert_eq!(
            Unreachable::of(CallError::Failed("args".into())),
            Unreachable::Failed
        );
        // The installer's own refusal keeps its words; a bridge's failure is its code.
        assert_eq!(
            Refused::Installer("The file changed.".into()).message(),
            "The file changed."
        );
        assert_eq!(
            Refused::Machine(Unreachable::Outdated).message(),
            "machine:outdated"
        );
    }

    #[test]
    fn the_agents_found_are_the_registrys_whose_command_the_distro_has() {
        let mut found = ops::Found::default();
        assert!(present(&found).is_empty());
        found.paths.insert("claude".into(), "/usr/bin/claude".into());
        found
            .paths
            .insert("agy".into(), "/home/ana/.local/bin/agy".into());
        found.paths.insert("unknown".into(), "/bin/unknown".into());
        let ids = present(&found);
        assert!(ids.contains(&"claude"), "{ids:?}");
        assert!(ids.contains(&"antigravity"), "{ids:?}");
        assert!(!ids.contains(&"codex"));
        // Every agent the registry lists ships for Linux today: none is said to be unavailable.
        assert!(unavailable().is_empty());
        assert!(
            vults_agents::registry::ALL
                .iter()
                .all(|e| vults_agents::registry::on_linux(e.id))
        );
    }

    /// Claude Code's hooks installed and removed in a real distro, through the real bridge and
    /// the app's own request handle. It needs the distro `archlinux` (WSL2) with the pair in
    /// `~/.vults/bin` (with `VULTS_LINUX_BINARIES` naming the pair's folder it copies it first,
    /// through the real install).
    ///
    /// **No real agent config is read or written**: the bridge is started with `HOME` and
    /// `XDG_CONFIG_HOME` under `/tmp/vults-wsl4-<pid>`, a home this test fills with a fixture
    /// (another tool's hook, the user's own status line, a noisy shell profile) and removes at
    /// the end. Outside it the test writes only `~/.vults/bin`. No agent is run.
    ///
    /// `cargo test -p vults-app --lib machines::agents::tests::a_real_distro -- --ignored --nocapture`
    #[cfg(windows)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    #[ignore = "needs the WSL2 distro archlinux on this computer"]
    async fn a_real_distro_installs_and_removes_hooks_in_a_throwaway_home() {
        use std::process::Stdio;
        use std::time::Duration;

        use tokio::sync::mpsc;
        use vults_agents::install::{Preview, Status as Install, StatusLine};
        use vults_ipc::bridge::connect;
        use vults_protocol::bridge::Agreement;

        use crate::machines::COLD_HELLO;
        use crate::machines::bridge::START_FLAGS;
        use crate::machines::install::{self, Distro as _, Wsl};

        const SOON: Duration = Duration::from_secs(20);
        let machine = MachineId::wsl("archlinux").unwrap();
        let distro = Wsl(machine.clone());
        // A script holds no quote and no backslash; what a file holds goes on standard input.
        let sh = |script: String, input: Option<Vec<u8>>| {
            let distro = distro.clone();
            async move {
                distro
                    .run(&script, input.as_deref(), SOON)
                    .await
                    .unwrap_or_else(|()| panic!("the distro refused: {script}"))
            }
        };

        // The pair, through the real copy when its folder is named.
        let mut probe = install::probe(&distro, COLD_HELLO).await.unwrap();
        let bases = install::bases(None);
        if !bases.is_empty() {
            let pair = install::pair_for(&probe, &bases).unwrap();
            install::install(&distro, &pair).await.unwrap();
            probe = install::probe(&distro, SOON).await.unwrap();
            println!(
                "pair copied: bridge {} bytes, hook {} bytes",
                pair.bridge.bytes.len(),
                pair.hook.bytes.len()
            );
        }
        assert!(probe.installed(), "copy the pair first: set VULTS_LINUX_BINARIES");
        let real_home = probe.home.trim_end_matches('/').to_string();
        let hook = format!("{real_home}/.vults/bin/vults-hook");
        // The user's status line is saved beside the hook: a real one there must never be
        // touched by a test.
        let sidecar = ".vults/bin/statusline-previous.json";
        assert_eq!(
            sh(format!("test -e {sidecar} && echo there || echo none"), None)
                .await
                .trim(),
            "none",
            "a real install's saved status line is beside the hook: not running"
        );

        // The throwaway home and its fixture.
        let home = format!("/tmp/vults-wsl4-{}", std::process::id());
        let config = format!("{home}/.claude/settings.json");
        let theirs = |model: &str| {
            format!(
                "{{\n  \"model\": \"{model}\",\n  \"hooks\": {{\n    \"PreToolUse\": [\n      {{ \"matcher\": \"Bash\", \"hooks\": [{{ \"type\": \"command\", \"command\": \"/opt/other/guard --check\" }}] }}\n    ]\n  }},\n  \"statusLine\": {{ \"type\": \"command\", \"command\": \"~/bin/my-line.sh\" }}\n}}\n"
            )
        };
        sh(
            format!("umask 077; rm -rf {home}; mkdir -p {home}/.claude {home}/.config/fish {home}/tools"),
            None,
        )
        .await;
        sh(
            format!("umask 077; cat > {config}"),
            Some(theirs("opus").into_bytes()),
        )
        .await;
        // A login shell that prints before and after its environment, for fish, bash and zsh.
        let fish = "echo Welcome to the fixture shell\nset -gx PATH $HOME/tools $PATH\nfunction bye --on-event fish_exit\n    echo bye from the fixture\nend\n";
        let posix = "echo Welcome to the fixture shell\nexport PATH=\"$HOME/tools:$PATH\"\ntrap 'echo bye from the fixture' EXIT\n";
        sh(
            format!("cat > {home}/.config/fish/config.fish"),
            Some(fish.as_bytes().to_vec()),
        )
        .await;
        for profile in [".bash_profile", ".zprofile", ".profile"] {
            sh(format!("cat > {home}/{profile}"), Some(posix.as_bytes().to_vec())).await;
        }
        // A file named as the CLI is, to be found and never run.
        sh(
            format!("cat > {home}/tools/claude; chmod 755 {home}/tools/claude"),
            Some(b"#!/bin/sh\nexit 0\n".to_vec()),
        )
        .await;

        // The bridge, with the throwaway home as its HOME.
        let start = |env: Vec<String>| {
            let mut args = vec![
                "--distribution".to_string(),
                "archlinux".into(),
                "--cd".into(),
                "~".into(),
                "--exec".into(),
            ];
            if !env.is_empty() {
                args.push("/usr/bin/env".into());
                args.extend(env);
            }
            args.push(probe.bridge_path());
            tokio::process::Command::new(vults_platform::wsl::exe().unwrap())
                .args(args)
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .kill_on_drop(true)
                .creation_flags(START_FLAGS)
                .spawn()
                .unwrap()
        };
        let mut child = start(vec![
            format!("HOME={home}"),
            format!("XDG_CONFIG_HOME={home}/.config"),
        ]);
        let (to, from) = (child.stdin.take().unwrap(), child.stdout.take().unwrap());
        let bridge = connect(from, to, COLD_HELLO).await.unwrap();
        let hello = bridge.hello().clone();
        println!(
            "hello: build {} bridge {} hook {} home {} sockets {:?} busy {:?}",
            hello.build, hello.bridge, hello.hook, hello.home, hello.sockets, hello.busy
        );
        assert!(
            matches!(bridge.agreement(), Agreement::Full { .. }),
            "the pair in the distro is older than this build: {:?}",
            bridge.agreement()
        );
        let requests = bridge.requests();
        let (incoming, _heard) = mpsc::channel(8);
        let serving = tokio::spawn(bridge.serve(machine.clone(), incoming));
        macro_rules! installer {
            ($op:expr, $args:expr, $t:ty) => {{
                let outcome: ops::Outcome<$t> = call(&requests, $op, &$args, APPLY_TIMEOUT).await.unwrap();
                outcome.into_result()
            }};
        }
        let agent = || ops::Agent {
            agent: "claude".into(),
        };
        let change = |install| ops::Change {
            agent: "claude".into(),
            install,
        };
        let apply = |install, fingerprint: &str| ops::Apply {
            agent: "claude".into(),
            install,
            fingerprint: fingerprint.into(),
        };

        // Detection, through the login shell and its noise.
        let asked = ops::Which {
            names: vec!["claude".into(), "agy".into(), "codex".into()],
            fresh: true,
        };
        let found: ops::Found = call(&requests, ops::WHICH, &asked, WHICH_TIMEOUT).await.unwrap();
        println!(
            "which (fixture home): login {} paths {:?}",
            found.login, found.paths
        );
        assert!(found.login, "the login shell answered through its banner");
        assert_eq!(found.paths["claude"], format!("{home}/tools/claude"));

        // A fresh fixture.
        let status = installer!(ops::CONFIG_STATUS, agent(), Install).unwrap();
        println!("status, fresh: {status:?}");
        assert_eq!(status.config_path, config);
        assert_eq!(status.hook_path, hook);
        assert!(status.hook_ready && !status.installed);
        assert_eq!(status.status_line, Some(StatusLine::Theirs));
        assert_eq!(
            (status.error.clone(), status.install_blocked.clone()),
            (None, None)
        );

        // The preview: the POSIX command, with the distro's hook by its whole path.
        let first = installer!(ops::CONFIG_PREVIEW, change(true), Preview).unwrap();
        println!("preview, install:\n{}", first.diff);
        assert!(
            first
                .diff
                .contains(&format!("'{hook}' --agent claude PermissionRequest")),
            "the POSIX command with the distro's hook"
        );
        assert!(!first.diff.contains("powershell") && !first.diff.contains(".exe"));

        // Behind the preview's back the file changes: the apply is refused, nothing is written.
        sh(format!("cat > {config}"), Some(theirs("sonnet").into_bytes())).await;
        let refused = installer!(ops::CONFIG_APPLY, apply(true, &first.fingerprint), ops::Applied);
        println!("apply with the stale fingerprint: {refused:?}");
        assert!(refused.is_err());
        assert_eq!(sh(format!("cat {config}"), None).await, theirs("sonnet"));
        assert_eq!(
            sh(format!("ls {home}/.claude"), None).await.trim(),
            "settings.json",
            "no backup of a write that did not happen"
        );

        // A preview of the file as it is now, then the write.
        let second = installer!(ops::CONFIG_PREVIEW, change(true), Preview).unwrap();
        let applied = installer!(ops::CONFIG_APPLY, apply(true, &second.fingerprint), ops::Applied).unwrap();
        println!("applied: {applied:?}");
        assert_eq!(applied.path, config);
        let backup = applied.backup.unwrap();
        assert!(backup.starts_with(&format!("{config}.bak-")), "{backup}");
        println!("{}", sh(format!("ls -la {home}/.claude"), None).await.trim());
        assert_eq!(
            sh(format!("cat {backup}"), None).await,
            theirs("sonnet"),
            "the backup is the file as it was"
        );
        assert_eq!(
            sh(format!("stat -c %a {config} {backup}"), None).await.trim(),
            "600\n600",
            "both private"
        );
        let written: serde_json::Value =
            serde_json::from_str(&sh(format!("cat {config}"), None).await).unwrap();
        println!("written:\n{}", serde_json::to_string_pretty(&written).unwrap());
        assert_eq!(written["model"], "sonnet");
        let pre = written["hooks"]["PreToolUse"].as_array().unwrap();
        assert!(
            pre.iter()
                .any(|g| g["hooks"][0]["command"] == "/opt/other/guard --check"),
            "the other tool's hook is preserved"
        );
        assert!(
            written["statusLine"]["command"]
                .as_str()
                .unwrap()
                .starts_with(&format!("'{hook}'")),
            "ours runs in the status line's place"
        );
        let saved = sh(format!("cat {sidecar}"), None).await;
        println!("the user's status line, saved beside the hook: {}", saved.trim());
        assert!(
            saved.contains("~/bin/my-line.sh"),
            "the user's status line is preserved"
        );
        let status = installer!(ops::CONFIG_STATUS, agent(), Install).unwrap();
        assert!(status.installed && !status.outdated, "{status:?}");
        assert_eq!(status.status_line, Some(StatusLine::Ours));

        // Remove restores.
        let removal = installer!(ops::CONFIG_PREVIEW, change(false), Preview).unwrap();
        println!("preview, remove:\n{}", removal.diff);
        let removed = installer!(
            ops::CONFIG_APPLY,
            apply(false, &removal.fingerprint),
            ops::Applied
        )
        .unwrap();
        println!("removed: {removed:?}");
        let restored: serde_json::Value =
            serde_json::from_str(&sh(format!("cat {config}"), None).await).unwrap();
        let before: serde_json::Value = serde_json::from_str(&theirs("sonnet")).unwrap();
        assert_eq!(restored, before, "their hook, their status line, nothing of ours");
        assert_eq!(
            sh(format!("test -e {sidecar} && echo there || echo none"), None)
                .await
                .trim(),
            "none",
            "the saved status line went back into the file"
        );
        println!("{}", sh(format!("ls -la {home}/.claude"), None).await.trim());

        // The app's side closes: the bridge leaves.
        serving.abort();
        let _ = serving.await;
        let _ = tokio::time::timeout(SOON, child.wait()).await;

        // Detection once more, with the distro's own home: only `which`, which reads no
        // agent's config and runs nothing it finds.
        let mut child = start(Vec::new());
        let (to, from) = (child.stdin.take().unwrap(), child.stdout.take().unwrap());
        let bridge = connect(from, to, COLD_HELLO).await.unwrap();
        let requests = bridge.requests();
        let (incoming, _heard) = mpsc::channel(8);
        let serving = tokio::spawn(bridge.serve(machine.clone(), incoming));
        let asked = ops::Which {
            names: vults_agents::registry::ALL
                .iter()
                .map(|entry| entry.command.to_string())
                .collect(),
            fresh: true,
        };
        let started = Instant::now();
        let found: ops::Found = call(&requests, ops::WHICH, &asked, WHICH_TIMEOUT).await.unwrap();
        println!(
            "which (the distro's own login shell, {:?}): login {} agents {:?} paths {:?}",
            started.elapsed(),
            found.login,
            present(&found),
            found.paths
        );
        serving.abort();
        let _ = serving.await;
        let _ = tokio::time::timeout(SOON, child.wait()).await;

        // Nothing is left: the throwaway home, a bridge, or anything beside the pair.
        sh(format!("rm -rf {home}"), None).await;
        let left = sh(
            "ls .vults/bin; ls -d /tmp/vults-wsl4-* 2>/dev/null; pgrep -x vults-wsl; echo end".to_string(),
            None,
        )
        .await;
        println!("left in the distro: {}", left.trim().replace('\n', " "));
        assert_eq!(left.trim(), "vults-hook\nvults-wsl\nend");
    }
}
