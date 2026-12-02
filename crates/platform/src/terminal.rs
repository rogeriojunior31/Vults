//! A new terminal window running one command, for a step only the user can take there: an
//! agent's sign-in (the app's own words), or a project action the user wrote and clicked, run in
//! plain sight in its folder and never hidden inside Vults.

use std::path::Path;
use std::process::{Command, Stdio};

/// Opens a terminal running `command` (its program and arguments) and leaves it to the user.
pub fn run(command: &[&str]) -> Result<(), String> {
    if command.is_empty()
        || command
            .iter()
            .any(|a| a.is_empty() || a.contains(['\0', '\n', '\r']))
    {
        return Err("Nothing to run.".into());
    }
    spawn_first(candidates(command), None)
}

/// Opens a terminal in `dir` running `line` through the shell, as the user wrote it (a project
/// action). The terminal stays open afterwards, so its output can be read.
pub fn run_in(dir: &Path, line: &str) -> Result<(), String> {
    if line.trim().is_empty() || line.chars().any(char::is_control) {
        return Err("Nothing to run.".into());
    }
    if !dir.is_absolute() || dir.to_string_lossy().chars().any(char::is_control) || !dir.is_dir() {
        return Err("The project folder is not there.".into());
    }
    spawn_first(candidates_in(dir, line), Some(dir))
}

/// What starts a terminal of the WSL distro `distro` running the shell script at `script` (a
/// file of the distro): the program and its arguments, for `wsl.exe` at `wsl`.
///
/// The script is the only thing run, by its path: the line a user wrote is inside that file,
/// never on a command line (`wsl.exe` re-reads quotes, and so does `cmd`). `--exec` starts
/// `/bin/sh` with no shell between, and `--cd ~` keeps this computer's folder out of the
/// distro. The window is the console host's, opened by `start` so the distro's shell gets that
/// console to read and write; a name `cmd` would read as more than a name goes to `wsl.exe`
/// directly instead, in a console of its own.
pub fn distro_command(wsl: &Path, distro: &str, script: &str) -> Option<(String, Vec<String>)> {
    let plain = |s: &str| !s.is_empty() && !s.chars().any(char::is_control);
    if !plain(distro) || !plain(script) || !script.starts_with('/') {
        return None;
    }
    let wsl = wsl.to_str()?.to_string();
    let run = ["--distribution", distro, "--cd", "~", "--exec", "/bin/sh", script].map(String::from);
    let for_cmd = |s: &str| !s.contains(['&', '|', '<', '>', '^', '%', '"', '!', '(', ')']);
    if for_cmd(&wsl) && for_cmd(distro) && for_cmd(script) {
        // `start`'s first quoted argument is the window's title: empty.
        let mut args = vec!["/c".to_string(), "start".into(), String::new(), wsl];
        args.extend(run);
        Some(("cmd.exe".into(), args))
    } else {
        Some((wsl, run.to_vec()))
    }
}

/// Opens a terminal of the WSL distro `distro` running the script at `script` there, and leaves
/// it to the user.
pub fn run_in_distro(distro: &str, script: &str) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const NO_TERMINAL: &str = "No terminal could be opened. Run the command in your own terminal.";
        let wsl = crate::wsl::exe().ok_or(NO_TERMINAL)?;
        let (program, args) = distro_command(&wsl, distro, script).ok_or("Nothing to run.")?;
        let through_start = program == "cmd.exe";
        let mut command = Command::new(program);
        command.args(args);
        if through_start {
            // No window for the `cmd` that only runs `start`.
            command
                .creation_flags(0x0800_0000)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null());
        } else {
            // A console of its own, whose handles the distro's shell reads and writes.
            command.creation_flags(0x0000_0010);
        }
        command.spawn().map(|_| ()).map_err(|_| NO_TERMINAL.to_string())
    }
    #[cfg(not(windows))]
    {
        let _ = (distro, script);
        Err("WSL distros exist only on Windows.".into())
    }
}

fn spawn_first(candidates: Vec<Command>, dir: Option<&Path>) -> Result<(), String> {
    for mut candidate in candidates {
        if let Some(dir) = dir {
            candidate.current_dir(dir);
        }
        let started = candidate
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        if started.is_ok() {
            return Ok(());
        }
    }
    Err("No terminal could be opened. Run the command in your own terminal.".into())
}

#[cfg(windows)]
fn candidates(command: &[&str]) -> Vec<Command> {
    use std::os::windows::process::CommandExt;
    // Windows Terminal when it is there; the console host otherwise. `cmd /k` keeps the window
    // open after the command, so the user reads how it went.
    let mut wt = Command::new("wt.exe");
    wt.args(["new-tab", "cmd", "/k"]).args(command);
    let mut cmd = Command::new("cmd.exe");
    // `start` opens a window of its own; the empty string is its title.
    cmd.args(["/c", "start", "", "cmd", "/k"]).args(command);
    cmd.creation_flags(0x0800_0000);
    vec![wt, cmd]
}

#[cfg(windows)]
fn candidates_in(_dir: &Path, line: &str) -> Vec<Command> {
    use std::os::windows::process::CommandExt;
    // A console of its own (CREATE_NEW_CONSOLE) running `cmd /k` on the line as written: no outer
    // `cmd /c start` re-reads its `&` or `|`, and Windows Terminal's `;` splitting is avoided.
    let mut cmd = Command::new("cmd.exe");
    cmd.raw_arg("/k").raw_arg(line);
    cmd.creation_flags(0x0000_0010);
    vec![cmd]
}

/// The shell script a project action runs in: the folder again (some terminals start the child
/// from their own server), the line shown, the line, then the user's shell so the window stays.
#[cfg(target_os = "linux")]
const ACTION_SCRIPT: &str =
    r#"cd -- "$2" || exit 1; printf '$ %s\n\n' "$1"; eval "$1"; exec "${SHELL:-/bin/sh}" -i"#;

#[cfg(target_os = "linux")]
fn candidates_in(dir: &Path, line: &str) -> Vec<Command> {
    let dir = dir.to_string_lossy();
    // The line and the folder are the script's arguments, never spliced into its text.
    candidates(&["sh", "-c", ACTION_SCRIPT, "vults-action", line, &*dir])
}

#[cfg(target_os = "linux")]
fn candidates(command: &[&str]) -> Vec<Command> {
    let mut out = Vec::new();
    // The user's own choice first, as many desktops and tools honour it.
    if let Ok(terminal) = std::env::var("TERMINAL")
        && !terminal.trim().is_empty()
        && !terminal.contains(char::is_whitespace)
    {
        let mut c = Command::new(terminal);
        c.arg("-e").args(command);
        out.push(c);
    }
    for (program, flag) in [
        ("konsole", Some("-e")),
        ("gnome-terminal", Some("--")),
        ("kgx", Some("--")),
        ("kitty", None),
        ("alacritty", Some("-e")),
        ("foot", None),
        ("wezterm", Some("start")),
        ("xfce4-terminal", Some("-x")),
        ("x-terminal-emulator", Some("-e")),
        ("xterm", Some("-e")),
    ] {
        let mut c = Command::new(program);
        if let Some(flag) = flag {
            c.arg(flag);
        }
        c.args(command);
        out.push(c);
    }
    out
}

#[cfg(not(any(windows, target_os = "linux")))]
fn candidates(_command: &[&str]) -> Vec<Command> {
    Vec::new()
}

#[cfg(not(any(windows, target_os = "linux")))]
fn candidates_in(_dir: &Path, _line: &str) -> Vec<Command> {
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_distros_terminal_runs_one_script_by_its_path_and_nothing_a_user_wrote() {
        let wsl = Path::new(r"C:\Windows\System32\wsl.exe");
        let (program, args) =
            distro_command(wsl, "Ubuntu 24.04", "/home/ana/.vults/chat/terminal/run-1f.sh").unwrap();
        assert_eq!(program, "cmd.exe");
        assert_eq!(
            args,
            [
                "/c",
                "start",
                "",
                r"C:\Windows\System32\wsl.exe",
                "--distribution",
                "Ubuntu 24.04",
                "--cd",
                "~",
                "--exec",
                "/bin/sh",
                "/home/ana/.vults/chat/terminal/run-1f.sh"
            ]
        );
        // A name `cmd` would read as more than a name never passes through it.
        let (program, args) = distro_command(wsl, "a&b", "/home/ana/run.sh").unwrap();
        assert_eq!(program, r"C:\Windows\System32\wsl.exe");
        assert_eq!(args[..2], ["--distribution", "a&b"]);
        let (program, _) = distro_command(wsl, "Ubuntu", "/home/a%b/run.sh").unwrap();
        assert_eq!(program, r"C:\Windows\System32\wsl.exe");
        for (distro, script) in [
            ("", "/home/ana/run.sh"),
            ("Ubuntu", ""),
            ("Ubuntu", "run.sh"),
            ("Ubuntu", "/home/ana/run\n.sh"),
            ("Ubu\rntu", "/home/ana/run.sh"),
        ] {
            assert_eq!(distro_command(wsl, distro, script), None, "{distro:?} {script:?}");
        }
    }

    #[test]
    fn only_a_plain_fixed_command_runs() {
        assert!(run(&[]).is_err());
        assert!(run(&["claude", ""]).is_err());
        assert!(run(&["claude", "auth\nrm -rf /"]).is_err());
        let built = candidates(&["claude", "auth", "login"]);
        assert!(!built.is_empty());
        for c in &built {
            let args: Vec<String> = c.get_args().map(|a| a.to_string_lossy().into_owned()).collect();
            assert!(
                args.ends_with(&["claude".into(), "auth".into(), "login".into()]),
                "{args:?}"
            );
        }
    }

    #[test]
    fn an_action_needs_a_plain_line_and_a_real_folder() {
        let here = std::env::temp_dir();
        assert!(run_in(&here, "  ").is_err());
        assert!(run_in(&here, "npm test\nrm -rf /").is_err());
        assert!(run_in(&here, "npm\ttest").is_err());
        assert!(run_in(Path::new("relative"), "npm test").is_err());
        assert!(run_in(&here.join("vults-no-such-folder-here"), "npm test").is_err());
    }

    #[test]
    fn an_action_line_is_one_argument_never_spliced() {
        let line = "npm test && echo \"done\"; ls $HOME";
        let built = candidates_in(&std::env::temp_dir(), line);
        assert!(!built.is_empty());
        for c in &built {
            let args: Vec<String> = c.get_args().map(|a| a.to_string_lossy().into_owned()).collect();
            assert!(args.iter().any(|a| a == line), "{args:?}");
        }
    }
}
