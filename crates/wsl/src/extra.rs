//! The small reads of protocol 7 (docs/dev/wsl.md, WSL-11): what a CLI says its version is, what
//! a diagnostic report says of this distro, and which local ports something listens on.
//!
//! All of them read. The one that runs a program runs `<file> --version` and nothing else, with
//! no input, in a session of its own, ended with its group when it takes too long.

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::time::Duration;

use vults_protocol::bridge::ops;

/// A version that takes longer than this is no answer, as on the app's own computer.
pub const VERSION_LIMIT: Duration = Duration::from_secs(3);
/// A port that does not take a connection within this is not listened on: loopback answers at
/// once, yes or no.
pub const CONNECT_LIMIT: Duration = Duration::from_millis(300);

/// The first line `program --version` prints, cut; none when it fails, prints nothing or takes
/// longer than `limit`.
#[cfg(unix)]
pub fn version(program: &Path, env: &[(OsString, OsString)], limit: Duration) -> Option<String> {
    use std::io::Read;
    use std::os::unix::process::CommandExt;
    use std::process::{Command, Stdio};
    use std::time::Instant;

    let mut command = Command::new(program);
    command
        .arg("--version")
        .env_clear()
        .envs(env.iter().map(|(name, value)| (name, value)))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    // A session of its own: no terminal to stop on, and a group to end whole (a CLI may start
    // node, which outlives a kill of the launcher alone).
    // SAFETY: `setsid` is async-signal-safe and touches nothing of this process's memory.
    unsafe {
        command.pre_exec(|| {
            libc::setsid();
            Ok(())
        });
    }
    let started = Instant::now();
    let mut child = command.spawn().ok()?;
    let group = libc::pid_t::try_from(child.id()).ok();
    let end = move || {
        if let Some(group) = group {
            // SAFETY: a signal to the process group this function made for the program.
            unsafe { libc::kill(-group, libc::SIGKILL) };
        }
    };
    let out = child.stdout.take()?;
    let (said, heard) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = out.take(4096).read_to_end(&mut bytes);
        let _ = said.send(bytes);
    });
    let bytes = heard.recv_timeout(limit).ok();
    let ok = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status.success(),
            Err(_) => break false,
            Ok(None) if bytes.is_some() && started.elapsed() < limit => {
                std::thread::sleep(Duration::from_millis(10));
            }
            Ok(None) => {
                end();
                let _ = child.kill();
                let _ = child.wait();
                break false;
            }
        }
    };
    // Whatever it left running goes with it.
    end();
    if !ok {
        return None;
    }
    first_line(&String::from_utf8_lossy(&bytes?))
}

/// Only a Unix build runs anything: this crate's tests on Windows start no program.
#[cfg(not(unix))]
pub fn version(_program: &Path, _env: &[(OsString, OsString)], _limit: Duration) -> Option<String> {
    None
}

/// The first line of `text` that says something, cut at [`ops::MAX_VERSION`] characters, with
/// no control character.
pub fn first_line(text: &str) -> Option<String> {
    let line = text.lines().map(str::trim).find(|line| !line.is_empty())?;
    Some(
        line.chars()
            .filter(|c| !c.is_control())
            .take(ops::MAX_VERSION)
            .collect(),
    )
}

/// The version of each of `found` (a name and its file), asked side by side: the slowest sets
/// the wait, not their sum.
pub fn versions(
    found: Vec<(String, PathBuf)>,
    env: &[(OsString, OsString)],
    limit: Duration,
) -> BTreeMap<String, String> {
    std::thread::scope(|scope| {
        let asked: Vec<_> = found
            .into_iter()
            .map(|(name, file)| scope.spawn(move || Some((name, version(&file, env, limit)?))))
            .collect();
        asked
            .into_iter()
            .filter_map(|each| each.join().ok().flatten())
            .collect()
    })
}

/// The ports of `ports` that take a connection on this machine's own loopback, by IPv4 or
/// IPv6. Nothing is sent on a connection: it is closed as soon as it opens.
pub fn listening(ports: &[u16], limit: Duration) -> Vec<u16> {
    use std::net::{Ipv4Addr, Ipv6Addr, SocketAddr, TcpStream};
    ports
        .iter()
        .copied()
        .filter(|&port| {
            port != 0
                && [
                    SocketAddr::from((Ipv4Addr::LOCALHOST, port)),
                    SocketAddr::from((Ipv6Addr::LOCALHOST, port)),
                ]
                .iter()
                .any(|addr| TcpStream::connect_timeout(addr, limit).is_ok())
        })
        .collect()
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn a_version_is_the_first_line_that_says_something() {
        assert_eq!(
            first_line("\n  2.1.332 (Claude Code)\nmore\n").as_deref(),
            Some("2.1.332 (Claude Code)")
        );
        assert_eq!(first_line("\n \n"), None);
        let long = "v".repeat(500);
        assert_eq!(first_line(&long).unwrap().chars().count(), ops::MAX_VERSION);
        assert_eq!(first_line("git\u{1b}[0m 2").as_deref(), Some("git[0m 2"));
    }

    #[test]
    fn a_port_is_listened_on_only_while_something_takes_connections() {
        let server = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let open = server.local_addr().unwrap().port();
        // A port that was just closed: nothing answers on it.
        let closed = {
            let gone = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
            gone.local_addr().unwrap().port()
        };
        assert_eq!(listening(&[open, closed, 0], CONNECT_LIMIT), [open]);
    }

    #[cfg(unix)]
    #[test]
    fn a_cli_says_its_version_and_a_slow_or_failing_one_says_nothing() {
        use std::os::unix::fs::PermissionsExt;
        let root = std::env::temp_dir().join(format!("vults-wsl-version-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let script = |name: &str, body: &str| {
            let file = root.join(name);
            std::fs::write(&file, format!("#!/bin/sh\n{body}\n")).unwrap();
            std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o755)).unwrap();
            file
        };
        let env = vec![(OsString::from("PATH"), OsString::from("/usr/bin:/bin"))];
        let good = script("good", "echo; echo \"tool $1 1.2.3\"; echo more");
        let fails = script("fails", "echo 9.9.9; exit 3");
        let slow = script("slow", "sleep 30; echo late");
        let limit = Duration::from_millis(1500);
        let started = std::time::Instant::now();
        let read = versions(
            vec![
                ("good".into(), good),
                ("fails".into(), fails),
                ("slow".into(), slow),
                ("missing".into(), root.join("missing")),
            ],
            &env,
            limit,
        );
        assert_eq!(
            read.into_iter().collect::<Vec<_>>(),
            [("good".to_string(), "tool --version 1.2.3".to_string())]
        );
        assert!(
            started.elapsed() < Duration::from_secs(10),
            "side by side, and ended"
        );
        let _ = std::fs::remove_dir_all(&root);
    }
}
