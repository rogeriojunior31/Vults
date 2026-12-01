//! What the user's login shell sets: its `PATH` and the variables that move an agent's folder.
//!
//! `wsl.exe --exec` starts the bridge with no shell, so the bridge has none of what the user's
//! startup files export: a CLI that mise or nvm installed is on no `PATH` it knows, and an agent
//! moved by `CLAUDE_CONFIG_DIR` would be looked for in its usual folder. The shell is asked the
//! way the app asks it on Linux: started as a login, interactive shell (exports often live in
//! `.bashrc` or `.zshrc`), it prints its environment between two markers. Whatever its startup
//! files print comes before the first, whatever its logout prints comes after the second, and
//! neither is read. A shell that fails, takes too long or prints no marker gives nothing.

use std::collections::HashMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};

/// The variables kept, beside the ones that move an agent's folder (`vults_agents::DIR_VARS`).
const KEPT: &[&str] = &["PATH", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "MISE_DATA_DIR"];

const START: &[u8] = b"\n__vults_env__\n";
const END: &[u8] = b"__vults_end__";

/// Whether a variable of this name is kept; every other one is dropped unread.
pub fn kept(name: &str) -> bool {
    KEPT.contains(&name) || vults_agents::DIR_VARS.contains(&name)
}

/// The kept variables in what the shell printed: `env -0`'s `NAME=value` records between the
/// last start marker and the end marker. None when either marker is missing: the shell did not
/// get that far, and half an environment is not one.
pub fn parse(bytes: &[u8]) -> Option<HashMap<String, OsString>> {
    let at = bytes.windows(START.len()).rposition(|w| w == START)?;
    let mut vars = HashMap::new();
    for record in bytes[at + START.len()..].split(|&b| b == 0) {
        if record == END {
            return Some(vars);
        }
        let Some(eq) = record.iter().position(|&b| b == b'=') else {
            continue;
        };
        let Ok(name) = std::str::from_utf8(&record[..eq]) else {
            continue;
        };
        let value = &record[eq + 1..];
        if kept(name) && !value.is_empty() {
            vars.insert(name.to_string(), os_string(value));
        }
    }
    None
}

#[cfg(unix)]
fn os_string(bytes: &[u8]) -> OsString {
    std::os::unix::ffi::OsStringExt::from_vec(bytes.to_vec())
}

#[cfg(not(unix))]
fn os_string(bytes: &[u8]) -> OsString {
    String::from_utf8_lossy(bytes).into_owned().into()
}

/// The folders of a `PATH`, in order, without repeats; one that is not absolute is dropped (it
/// names a folder only from where the shell stood).
pub fn folders(path: &std::ffi::OsStr) -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    for dir in std::env::split_paths(path) {
        if dir.is_absolute() && !dirs.contains(&dir) {
            dirs.push(dir);
        }
    }
    dirs
}

/// The per-user folders CLIs install into, which only a shell profile puts on the `PATH`: looked
/// in after the `PATH` itself, as the app does on its own computer.
pub fn usual_folders(home: &Path, var: impl Fn(&str) -> Option<PathBuf>) -> Vec<PathBuf> {
    let mise = var("MISE_DATA_DIR")
        .filter(|p| p.is_absolute())
        .or_else(|| {
            var("XDG_DATA_HOME")
                .filter(|p| p.is_absolute())
                .map(|p| p.join("mise"))
        })
        .unwrap_or_else(|| home.join(".local").join("share").join("mise"));
    vec![
        home.join(".local").join("bin"),
        mise.join("shims"),
        home.join(".bun").join("bin"),
        home.join(".cargo").join("bin"),
        home.join(".npm-global").join("bin"),
    ]
}

/// The file `name` names in the first of `dirs` that holds it as something to run.
pub fn find(name: &str, dirs: &[PathBuf]) -> Option<PathBuf> {
    dirs.iter().map(|dir| dir.join(name)).find(|file| runnable(file))
}

#[cfg(unix)]
fn runnable(file: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(file).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
}

#[cfg(not(unix))]
fn runnable(file: &Path) -> bool {
    file.is_file()
}

/// Asks `shell` for its environment, waiting `limit` at most. The shell and whatever its startup
/// files started are one process group, ended whole when the time is up. `with` are variables
/// the shell starts with on top of this process's own.
#[cfg(unix)]
pub fn read(
    shell: &Path,
    with: &[(&str, &std::ffi::OsStr)],
    limit: std::time::Duration,
) -> Option<HashMap<String, OsString>> {
    use std::io::Read;
    use std::os::unix::process::CommandExt;
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    // printf and env are the same in sh, bash, zsh and fish; a shell that differs gives no marker.
    let script = "printf '\\n__vults_env__\\n'; env -0; printf '__vults_end__\\0'";
    let mut command = Command::new(shell);
    command
        .args(["-l", "-i", "-c", script])
        .envs(with.iter().copied())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    // A session of its own, so with no terminal: an interactive shell that finds one it is not
    // in the foreground of stops itself and never answers (measured in a distro: bash, started
    // in a new process group only, hung until the limit). A session is a process group too.
    // SAFETY: `setsid` is async-signal-safe and touches nothing of this process's memory.
    unsafe {
        command.pre_exec(|| {
            libc::setsid();
            Ok(())
        });
    }
    let mut child = command.spawn().ok()?;
    let mut out = child.stdout.take()?;
    let reader = std::thread::spawn(move || {
        let mut bytes = Vec::new();
        // Bounded: an environment is kilobytes, and a startup file that prints without end must
        // not fill the memory.
        let _ = (&mut out).take(4 * 1024 * 1024).read_to_end(&mut bytes);
        bytes
    });
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if start.elapsed() < limit => std::thread::sleep(Duration::from_millis(20)),
            _ => {
                // Its own children may keep the pipe open: the reader is left, never joined.
                let group = format!("-{}", child.id());
                let _ = Command::new("kill")
                    .args(["-KILL", "--", &group])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .status();
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
    parse(&reader.join().ok()?)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn only_what_is_between_the_markers_is_read_and_only_the_kept_names() {
        let out = b"Welcome to fish\nPATH=/not/this\n\n__vults_env__\nPATH=/usr/bin:/home/ana/.local/share/mise/shims\0HOME=/home/ana\0SECRET_TOKEN=abc\0CLAUDE_CONFIG_DIR=/w/a=b\nc\0QWEN_HOME=\0__vults_end__\0logout\nPATH=/nor/this\0";
        let vars = parse(out).unwrap();
        assert_eq!(
            vars.get("PATH").unwrap(),
            "/usr/bin:/home/ana/.local/share/mise/shims"
        );
        // A value may hold `=` and newlines.
        assert_eq!(vars.get("CLAUDE_CONFIG_DIR").unwrap(), "/w/a=b\nc");
        assert!(!vars.contains_key("QWEN_HOME"), "empty is unset");
        assert!(!vars.contains_key("HOME") && !vars.contains_key("SECRET_TOKEN"));
        assert_eq!(vars.len(), 2);
    }

    #[test]
    fn a_shell_that_did_not_finish_gives_nothing() {
        // No marker at all; a start with no end (killed while it printed).
        assert_eq!(parse(b"PATH=/usr/bin\0"), None);
        assert_eq!(parse(b"\n__vults_env__\nPATH=/usr/bin\0CODEX_HO"), None);
        // An empty environment between the two is still an answer.
        assert_eq!(parse(b"\n__vults_env__\n__vults_end__\0"), Some(HashMap::new()));
        // A startup file that printed the start marker itself: the last one counts.
        let twice = b"\n__vults_env__\nPATH=/banner\0\n__vults_env__\nPATH=/real\0__vults_end__\0";
        assert_eq!(parse(twice).unwrap().get("PATH").unwrap(), "/real");
    }

    #[test]
    fn a_path_keeps_its_order_and_loses_what_is_not_absolute() {
        let sep = if cfg!(windows) { ";" } else { ":" };
        let root = if cfg!(windows) { "C:\\" } else { "/" };
        let a = format!("{root}a");
        let b = format!("{root}b");
        let path = [a.as_str(), "relative", ".", b.as_str(), a.as_str(), ""].join(sep);
        assert_eq!(
            folders(std::ffi::OsStr::new(&path)),
            [PathBuf::from(&a), PathBuf::from(&b)]
        );
    }

    #[test]
    fn the_usual_folders_follow_mises_own_variables() {
        let home = Path::new("/home/ana");
        let none = usual_folders(home, |_| None);
        assert_eq!(none[0], home.join(".local").join("bin"));
        assert_eq!(
            none[1],
            home.join(".local").join("share").join("mise").join("shims")
        );
        let root = if cfg!(windows) { "C:\\data" } else { "/data" };
        let moved = usual_folders(home, |name| {
            (name == "MISE_DATA_DIR").then(|| PathBuf::from(root))
        });
        assert_eq!(moved[1], Path::new(root).join("shims"));
        let xdg = usual_folders(home, |name| {
            (name == "XDG_DATA_HOME").then(|| PathBuf::from(root))
        });
        assert_eq!(xdg[1], Path::new(root).join("mise").join("shims"));
    }

    #[test]
    fn a_command_is_the_first_file_of_that_name_in_the_folders() {
        let root = std::env::temp_dir().join(format!("vults-wsl-find-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let (first, second) = (root.join("first"), root.join("second"));
        std::fs::create_dir_all(&first).unwrap();
        std::fs::create_dir_all(second.join("claude")).unwrap();
        let dirs = [root.join("missing"), second.clone(), first.clone()];
        assert_eq!(find("agy", &dirs), None);
        // A folder of that name is not a command.
        assert_eq!(find("claude", &dirs), None);
        std::fs::write(first.join("claude"), b"#!/bin/sh\n").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            // A file nobody may run is not one either.
            std::fs::set_permissions(first.join("claude"), std::fs::Permissions::from_mode(0o644)).unwrap();
            assert_eq!(find("claude", &dirs), None);
            std::fs::set_permissions(first.join("claude"), std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        assert_eq!(find("claude", &dirs), Some(first.join("claude")));
        let _ = std::fs::remove_dir_all(&root);
    }

    /// A real shell with startup files that print before and after: only the environment is read.
    #[cfg(unix)]
    #[test]
    fn a_real_shell_with_a_noisy_profile_gives_its_path_and_nothing_else() {
        use std::time::Duration;
        let home = std::env::temp_dir().join(format!("vults-wsl-login-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&home);
        std::fs::create_dir_all(home.join("tools")).unwrap();
        // What `sh -l` reads: the profile of the home it is given.
        std::fs::write(
            home.join(".profile"),
            "echo 'Welcome back'\nprintf 'PATH=/from/a/banner\\0'\nexport PATH=\"$HOME/tools:$PATH\"\nexport CODEX_HOME=\"$HOME/codex home\"\nexport SECRET_TOKEN=abc\n",
        )
        .unwrap();
        let sh = Path::new("/bin/sh");
        // Only the child's home changes, and ENV keeps this computer's own `sh` startup file out.
        let with = [("HOME", home.as_os_str()), ("ENV", std::ffi::OsStr::new(""))];
        let vars = read(sh, &with, Duration::from_secs(10)).expect("the shell answered");
        let dirs = folders(vars.get("PATH").unwrap());
        assert_eq!(dirs[0], home.join("tools"), "{dirs:?}");
        assert!(!dirs.contains(&PathBuf::from("/from/a/banner")));
        assert_eq!(vars.get("CODEX_HOME").unwrap(), &home.join("codex home"));
        assert!(!vars.contains_key("SECRET_TOKEN"));
        // A shell that never finishes is given up on, and gives nothing.
        std::fs::write(home.join("slow"), "#!/bin/sh\nsleep 30\n").unwrap();
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(home.join("slow"), std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        let started = std::time::Instant::now();
        assert_eq!(read(&home.join("slow"), &[], Duration::from_millis(300)), None);
        assert!(started.elapsed() < Duration::from_secs(5));
        let _ = std::fs::remove_dir_all(&home);
    }
}
