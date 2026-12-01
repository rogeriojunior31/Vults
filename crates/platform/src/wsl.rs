//! Finding WSL and its distros on Windows (docs/dev/wsl.md, A6): whether WSL is installed, and
//! each distro's name, state and WSL version, as `wsl.exe --list --verbose` tells them.
//!
//! Reading what `wsl.exe` printed is plain text work and is tested on captured output everywhere;
//! only asking Windows ([`installed`], [`distros`]) is Windows code.

use vults_protocol::MachineId;

/// A distro as `wsl.exe` lists it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Distro {
    /// Its name, which is also its machine's identity. It may hold spaces.
    pub name: String,
    /// The one `wsl.exe` starts when none is named.
    pub default: bool,
    pub state: State,
    /// 1 or 2. Only a WSL2 distro can run the bridge: WSL1 has no real Linux kernel, so the
    /// same-user check of the hook's socket means nothing there.
    pub version: u32,
}

impl Distro {
    /// Its machine. Always one: a name that could not be a machine's is refused when read.
    pub fn machine(&self) -> Option<MachineId> {
        MachineId::wsl(&self.name)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum State {
    Running,
    Stopped,
    /// Being installed, converted or removed: not one to start a bridge in.
    Busy,
}

/// The output is not a list of distros this code understands. Nothing is guessed from it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Malformed;

/// What `wsl.exe` printed, as text: UTF-16LE on most builds (with or without a byte order mark),
/// UTF-8 when `WSL_UTF8` is set.
pub fn decode(bytes: &[u8]) -> String {
    let utf16 = |bytes: &[u8]| {
        let units: Vec<u16> = bytes
            .as_chunks::<2>()
            .0
            .iter()
            .map(|pair| u16::from_le_bytes(*pair))
            .collect();
        String::from_utf16_lossy(&units)
    };
    if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        return utf16(rest);
    }
    let bytes = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    // Text in UTF-16 is mostly ASCII here: every other byte is zero. UTF-8 has none.
    let zeros = bytes.iter().skip(1).step_by(2).filter(|b| **b == 0).count();
    if bytes.len() >= 2 && zeros * 4 >= bytes.len() {
        utf16(bytes)
    } else {
        String::from_utf8_lossy(bytes).into_owned()
    }
}

/// The fields of one line: split where two or more spaces stand, so a name with a space in it
/// stays whole.
fn fields(line: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut rest = line.trim();
    while !rest.is_empty() {
        match rest.find("  ") {
            Some(end) => {
                out.push(&rest[..end]);
                rest = rest[end..].trim_start();
            }
            None => {
                out.push(rest);
                break;
            }
        }
    }
    out
}

/// The distros of `wsl.exe --list --verbose`. Strict: a header of three columns, then one distro
/// per line with its name, its state and a version of 1 or 2; anything else is [`Malformed`], and
/// so is a name that could not name a machine. The state's word is in the system's language: only
/// the English ones are read here, the rest count as stopped until [`running`] says otherwise.
pub fn parse_list(text: &str) -> Result<Vec<Distro>, Malformed> {
    let mut lines = text
        .lines()
        .map(|line| line.trim_end_matches(['\r', '\0']))
        .filter(|line| !line.trim().is_empty());
    let header = lines.next().ok_or(Malformed)?;
    if fields(header).len() != 3 {
        return Err(Malformed);
    }
    let mut distros = Vec::new();
    for line in lines {
        let trimmed = line.trim_start();
        // The default distro's mark, then a space.
        let (default, row) = match trimmed.strip_prefix('*') {
            Some(rest) if rest.starts_with(' ') => (true, rest),
            Some(_) => return Err(Malformed),
            None => (false, trimmed),
        };
        let [name, state, version] = fields(row)[..] else {
            return Err(Malformed);
        };
        let version = match version {
            "1" => 1,
            "2" => 2,
            _ => return Err(Malformed),
        };
        if MachineId::wsl(name).is_none() {
            return Err(Malformed);
        }
        distros.push(Distro {
            name: name.to_owned(),
            default,
            state: match state {
                "Running" => State::Running,
                "Stopped" => State::Stopped,
                "Installing" | "Converting" | "Uninstalling" => State::Busy,
                _ => State::Stopped,
            },
            version,
        });
    }
    Ok(distros)
}

/// Marks as running each distro named in the output of `wsl.exe --list --running --quiet`: one
/// name per line, in no language. A line that names no listed distro (the sentence printed when
/// none runs) changes nothing.
pub fn running(distros: &mut [Distro], quiet: &str) {
    for line in quiet.lines() {
        let name = line.trim_matches(|c: char| c.is_whitespace() || c == '\0');
        for distro in distros.iter_mut().filter(|d| d.name == name) {
            if distro.state != State::Busy {
                distro.state = State::Running;
            }
        }
    }
}

/// Why the distros could not be listed.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ListError {
    /// WSL is not installed on this Windows.
    NotInstalled,
    /// `wsl.exe` did not start.
    Spawn,
    /// It did not answer in [`LIST_TIMEOUT`].
    Timeout,
    /// It ended with an error: no distro is installed, or WSL itself is broken. What it said,
    /// for the log.
    Failed(String),
    Malformed,
}

/// How long a listing may take. `wsl.exe` answers in well under a second unless its service is
/// starting.
pub const LIST_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(8);

#[cfg(windows)]
pub use windows::{distros, exe, installed};

#[cfg(windows)]
mod windows {
    use std::io::Read;
    use std::os::windows::process::CommandExt;
    use std::path::PathBuf;
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    use ::windows::Win32::Foundation::ERROR_SUCCESS;
    use ::windows::Win32::System::Registry::{
        HKEY, HKEY_LOCAL_MACHINE, KEY_QUERY_VALUE, RegCloseKey, RegOpenKeyExW,
    };
    use ::windows::core::{HSTRING, PCWSTR};

    use super::{Distro, LIST_TIMEOUT, ListError, decode, parse_list, running};

    /// No console window.
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    /// The system's own `wsl.exe`, by its full path: one earlier in PATH is not it.
    pub fn exe() -> Option<PathBuf> {
        let root = std::env::var_os("SystemRoot")?;
        Some(PathBuf::from(root).join("System32").join("wsl.exe"))
    }

    fn service(name: &str) -> bool {
        let path = HSTRING::from(format!(r"SYSTEM\CurrentControlSet\Services\{name}"));
        let mut key = HKEY::default();
        // SAFETY: the path outlives the call, and `key` is closed below when it was opened.
        let opened = unsafe {
            RegOpenKeyExW(
                HKEY_LOCAL_MACHINE,
                PCWSTR(path.as_ptr()),
                None,
                KEY_QUERY_VALUE,
                &mut key,
            )
        };
        if opened != ERROR_SUCCESS {
            return false;
        }
        // SAFETY: `key` was opened just above.
        let _ = unsafe { RegCloseKey(key) };
        true
    }

    /// Whether WSL is installed: one of its services is registered (`WSLService` for the Store
    /// version, `LxssManager` for the one that came with Windows). Not whether `wsl.exe` exists:
    /// Windows ships that file as a stub that only offers to install WSL.
    pub fn installed() -> bool {
        service("WSLService") || service("LxssManager")
    }

    /// What `wsl.exe` prints for these arguments, and whether it ended well.
    fn ask(args: &[&str], wait: Duration) -> Result<(bool, Vec<u8>), ListError> {
        let mut child = Command::new(exe().ok_or(ListError::Spawn)?)
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|_| ListError::Spawn)?;
        let mut stdout = child.stdout.take().ok_or(ListError::Spawn)?;
        let reader = std::thread::spawn(move || {
            let mut bytes = Vec::new();
            // A list of distros is a few hundred bytes; nothing here is worth more than this.
            let _ = (&mut stdout).take(256 * 1024).read_to_end(&mut bytes);
            bytes
        });
        let deadline = Instant::now() + wait;
        let status = loop {
            match child.try_wait() {
                Ok(Some(status)) => break status,
                Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(20)),
                _ => {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(ListError::Timeout);
                }
            }
        };
        Ok((status.success(), reader.join().unwrap_or_default()))
    }

    /// The distros of this Windows. Blocks for up to twice [`LIST_TIMEOUT`]: never call it on a
    /// thread that must stay free. It starts no distro.
    pub fn distros() -> Result<Vec<Distro>, ListError> {
        if !installed() {
            return Err(ListError::NotInstalled);
        }
        let (ok, bytes) = ask(&["--list", "--verbose"], LIST_TIMEOUT)?;
        let text = decode(&bytes);
        if !ok {
            return Err(ListError::Failed(text.chars().take(400).collect()));
        }
        let mut distros = parse_list(&text).map_err(|_| ListError::Malformed)?;
        // The state's word above is in the system's language; this list of names is in none.
        if let Ok((true, bytes)) = ask(&["--list", "--running", "--quiet"], LIST_TIMEOUT) {
            running(&mut distros, &decode(&bytes));
        }
        Ok(distros)
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    /// As `wsl.exe` writes it: UTF-16LE, no byte order mark, CR LF.
    fn utf16(text: &str) -> Vec<u8> {
        text.replace('\n', "\r\n")
            .encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect()
    }

    /// Captured on Windows 11 (WSL 2.6), 2026-11-30.
    const CAPTURED: &str = "  NAME              STATE           VERSION\n\
                            * kiri              Stopped         2\n  \
                            docker-desktop    Stopped         2\n  \
                            archlinux         Running         2\n";

    fn distro(name: &str, default: bool, state: State, version: u32) -> Distro {
        Distro {
            name: name.into(),
            default,
            state,
            version,
        }
    }

    #[test]
    fn the_captured_list_is_read_from_utf16_with_its_default_states_and_versions() {
        let text = decode(&utf16(CAPTURED));
        assert_eq!(
            parse_list(&text).unwrap(),
            [
                distro("kiri", true, State::Stopped, 2),
                distro("docker-desktop", false, State::Stopped, 2),
                distro("archlinux", false, State::Running, 2),
            ]
        );
        // With a byte order mark, and as UTF-8 (`WSL_UTF8=1`), it is the same list.
        let mut marked = vec![0xFF, 0xFE];
        marked.extend(utf16(CAPTURED));
        assert_eq!(decode(&marked), text);
        assert_eq!(decode(CAPTURED.replace('\n', "\r\n").as_bytes()), text);
    }

    #[test]
    fn a_name_may_hold_spaces_and_a_wsl1_distro_is_listed_as_one() {
        let text = "  NAME                   STATE           VERSION\n\
                    * Ubuntu 24.04 LTS       Running         2\n  \
                    Old Debian             Stopped         1\n  \
                    fedora-rawhide.2       Installing      2\n";
        let list = parse_list(text).unwrap();
        assert_eq!(
            list,
            [
                distro("Ubuntu 24.04 LTS", true, State::Running, 2),
                distro("Old Debian", false, State::Stopped, 1),
                distro("fedora-rawhide.2", false, State::Busy, 2),
            ]
        );
        assert_eq!(list[0].machine(), MachineId::wsl("Ubuntu 24.04 LTS"));
    }

    #[test]
    fn a_state_in_another_language_is_settled_by_the_list_of_running_names() {
        // A Brazilian Portuguese Windows: the header and the states are translated.
        let text = "  NOME            ESTADO          VERS\u{c3}O\n\
                    * Ubuntu          Em execu\u{e7}\u{e3}o     2\n  \
                    Debian          Parado          2\n";
        let mut list = parse_list(text).unwrap();
        assert_eq!(
            list.iter().map(|d| d.state).collect::<Vec<_>>(),
            [State::Stopped, State::Stopped],
            "an unknown word is not taken for running"
        );
        running(&mut list, &decode(&utf16("Ubuntu\n")));
        assert_eq!(
            list,
            [
                distro("Ubuntu", true, State::Running, 2),
                distro("Debian", false, State::Stopped, 2),
            ]
        );
        // The sentence printed when none runs names no distro.
        let mut none = parse_list(text).unwrap();
        running(&mut none, "There are no running distributions.\r\n");
        assert!(none.iter().all(|d| d.state == State::Stopped));
    }

    #[test]
    fn anything_that_is_not_the_list_is_refused_whole() {
        for text in [
            "",
            "\r\n\r\n",
            // The sentence of a Windows with no distro, and the install stub's help.
            "Windows Subsystem for Linux has no installed distributions.\n",
            "Usage: wsl.exe [Argument] [Options...] [CommandLine]\n",
            // A header alone is a list of none; a row of two or four fields is not a row.
            "  NAME    STATE    VERSION\n  Ubuntu    Running\n",
            "  NAME    STATE    VERSION\n  Ubuntu    Running    2    extra\n",
            // A version that is neither 1 nor 2, and a mark that is not the default's.
            "  NAME    STATE    VERSION\n  Ubuntu    Running    3\n",
            "  NAME    STATE    VERSION\n  Ubuntu    Running    two\n",
            "  NAME    STATE    VERSION\n*Ubuntu    Running    2\n",
            // A name that could not be a machine's.
            "  NAME    STATE    VERSION\n  ..    Running    2\n",
            "  NAME    STATE    VERSION\n  a/b    Running    2\n",
        ] {
            assert_eq!(parse_list(text), Err(Malformed), "{text:?}");
        }
        assert_eq!(parse_list("  NAME    STATE    VERSION\r\n"), Ok(Vec::new()));
    }

    /// Lists the distros of this very computer. Run it where `archlinux` (WSL2) exists:
    /// `cargo test -p vults-platform wsl -- --ignored --nocapture`.
    #[cfg(windows)]
    #[test]
    #[ignore = "needs WSL and the distro archlinux on this computer"]
    fn the_real_distros_are_listed_and_archlinux_is_wsl2() {
        assert!(installed(), "WSL's service is registered");
        let list = distros().unwrap();
        println!("{list:#?}");
        let arch = list.iter().find(|d| d.name == "archlinux").unwrap();
        assert_eq!(arch.version, 2);
        assert_eq!(arch.machine(), MachineId::wsl("archlinux"));
    }
}
