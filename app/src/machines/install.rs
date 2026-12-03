//! The two Linux programs in a distro, `vults-wsl` (the bridge) and `vults-hook`: where the app
//! finds its own pair, what is in the distro, and the copy (docs/dev/wsl.md, A7).
//!
//! The first copy waits for the user's click in Settings → Machines, which says what is written
//! and where; a later one, when the distro's bridge is of another build, needs none (Q6). Nothing
//! but `~/.vults/bin/vults-wsl` and `~/.vults/bin/vults-hook` is ever written, and no agent's
//! configuration is read or touched here.
//!
//! Each step is one `wsl.exe --exec /bin/sh -c <script>` with the file on standard input: no
//! path of a Windows drive is used, so it works with `[automount] enabled=false`. A script holds
//! no quote and no backslash, the characters `wsl.exe` rewrites in an argument, and names every
//! file from the home folder `--cd ~` starts it in.

use std::path::{Path, PathBuf};
use std::time::Duration;

use sha2::{Digest, Sha256};
use vults_protocol::MachineId;

/// The bridge's file name, in the distro and in the app's own folder of Linux programs.
pub const BRIDGE: &str = "vults-wsl";
pub const HOOK: &str = vults_brand::HOOK_BIN;
/// Where the pair lives in a distro, from the user's home. The hook entries WSL-4 writes into
/// the agents' configurations name this folder, so it never moves with a version.
pub const DIR: &str = ".vults/bin";

/// A development build has no bundled pair (CI builds it): this names the folder to take it
/// from. Either the folder holding the two files, or the one holding CI's artifact folders
/// (`linux-bridge-x86_64-unknown-linux-musl/`, `linux-bridge-aarch64-unknown-linux-musl/`).
pub const SOURCE_ENV: &str = "VULTS_LINUX_BINARIES";
/// The folder of the pair among the app's resources, one folder per arch under it.
pub const RESOURCE_DIR: &str = "linux";

/// How long one step in the distro may take once it is up: a megabyte through a pipe.
pub const STEP_WAIT: Duration = Duration::from_secs(60);

/// What a distro's processor is, as `uname -m` says it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Arch {
    X86_64,
    Aarch64,
}

impl Arch {
    pub fn of(uname: &str) -> Option<Self> {
        match uname.trim() {
            "x86_64" | "amd64" => Some(Self::X86_64),
            "aarch64" | "arm64" => Some(Self::Aarch64),
            _ => None,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::X86_64 => "x86_64",
            Self::Aarch64 => "aarch64",
        }
    }

    /// The target CI builds the static pair for.
    pub fn target(self) -> &'static str {
        match self {
            Self::X86_64 => "x86_64-unknown-linux-musl",
            Self::Aarch64 => "aarch64-unknown-linux-musl",
        }
    }

    /// The `e_machine` of an ELF file for this processor.
    fn elf_machine(self) -> u16 {
        match self {
            Self::X86_64 => 62,
            Self::Aarch64 => 183,
        }
    }
}

/// The step of a copy that failed. One sentence in Settings covers them all; the log says which.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Failed {
    /// The app has no pair for this distro's processor.
    NoSource,
    /// The app's own file is not the one its `SHA256SUMS` names, or is no program for this
    /// processor: nothing was sent.
    Source,
    /// `wsl.exe` did not start, or the distro did not answer in time.
    Distro,
    /// The distro's processor is not one the pair is built for.
    Arch,
    /// A file could not be written in the distro.
    Write,
    /// What arrived in the distro is not what was sent.
    Mismatch,
    /// The new files could not be moved into place.
    Finish,
}

fn sha256(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

/// A SHA-256 as `sha256sum` prints it: 64 hexadecimal digits, lower case.
fn is_sum(text: &str) -> bool {
    text.len() == 64 && text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// One program of the pair, read whole, with its SHA-256.
#[derive(Clone, PartialEq, Eq)]
pub struct Program {
    pub bytes: Vec<u8>,
    pub sha256: String,
}

impl std::fmt::Debug for Program {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Program({} bytes, {})", self.bytes.len(), self.sha256)
    }
}

/// The pair the app carries for one processor.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Pair {
    pub bridge: Program,
    pub hook: Program,
}

/// The folders a pair for `arch` may be in under `base`, in the order they are tried: CI's
/// artifact folder, a folder named by the arch (the app's resources), `base` itself.
pub fn candidates(base: &Path, arch: Arch) -> [PathBuf; 3] {
    [
        base.join(format!("linux-bridge-{}", arch.target())),
        base.join(arch.name()),
        base.to_path_buf(),
    ]
}

/// The lines of a `SHA256SUMS` file: each a sum, then the file's name.
fn sums(text: &str) -> Vec<(&str, &str)> {
    text.lines()
        .filter_map(|line| {
            let (sum, name) = line.split_once(char::is_whitespace)?;
            let name = name.trim_start().trim_start_matches('*').trim_end();
            is_sum(sum).then_some((sum, name))
        })
        .collect()
}

/// Whether `bytes` are a Linux program for `arch`: a 64-bit little-endian ELF of its machine.
fn is_program_for(bytes: &[u8], arch: Arch) -> bool {
    bytes.len() > 20
        && bytes.starts_with(b"\x7fELF")
        && bytes[4] == 2
        && bytes[5] == 1
        && u16::from_le_bytes([bytes[18], bytes[19]]) == arch.elf_machine()
}

fn read_program(dir: &Path, name: &str, arch: Arch, listed: Option<&str>) -> Result<Program, Failed> {
    let bytes = std::fs::read(dir.join(name)).map_err(|_| Failed::NoSource)?;
    let sha256 = sha256(&bytes);
    // Before the copy: the file is the one its folder's list names, and a program for this
    // distro. A flat development folder holds one arch only, and must not go to the other.
    if !is_program_for(&bytes, arch) {
        return Err(Failed::Source);
    }
    if let Some(listed) = listed {
        let named = sums(listed).into_iter().find(|(_, file)| *file == name);
        if named.is_none_or(|(sum, _)| sum != sha256) {
            return Err(Failed::Source);
        }
    }
    Ok(Program { bytes, sha256 })
}

/// The app's pair for `arch`, from the first of `bases` that holds one. A folder with a
/// `SHA256SUMS` file must match it; a folder whose files are for another processor is passed
/// over when it is the flat one, so a development folder of `x86_64` files never reaches an
/// ARM distro.
pub fn load(bases: &[PathBuf], arch: Arch) -> Result<Pair, Failed> {
    let mut seen = Failed::NoSource;
    for dir in bases.iter().flat_map(|base| candidates(base, arch)) {
        if !dir.join(BRIDGE).is_file() || !dir.join(HOOK).is_file() {
            continue;
        }
        let listed = std::fs::read_to_string(dir.join("SHA256SUMS")).ok();
        let pair = read_program(&dir, BRIDGE, arch, listed.as_deref()).and_then(|bridge| {
            let hook = read_program(&dir, HOOK, arch, listed.as_deref())?;
            Ok(Pair { bridge, hook })
        });
        match pair {
            Ok(pair) => return Ok(pair),
            Err(failed) => seen = failed,
        }
    }
    Err(seen)
}

/// Where the app looks for its pair: the developer's folder when the variable names one, then
/// the app's resources.
pub fn bases(resources: Option<PathBuf>) -> Vec<PathBuf> {
    let named = std::env::var_os(SOURCE_ENV)
        .map(PathBuf::from)
        .filter(|dir| dir.is_absolute());
    named
        .into_iter()
        .chain(resources.map(|dir| dir.join(RESOURCE_DIR)))
        .collect()
}

/// What a distro answered when asked what it is and what it holds.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Probe {
    /// The default user's home, absolute.
    pub home: String,
    /// `uname -m`.
    pub arch: String,
    /// The SHA-256 of each program in [`DIR`], when it is there.
    pub bridge: Option<String>,
    pub hook: Option<String>,
}

impl Probe {
    /// Both programs are there, whatever their build: the bridge's hello says which.
    pub fn installed(&self) -> bool {
        self.bridge.is_some() && self.hook.is_some()
    }

    /// Whether the distro's pair is other than `pair`, by their sums. The hello can't tell: an
    /// update of the app that keeps the bridge protocol and the version number (a fix in the
    /// bridge) says the same hello, and the distro would keep the old program.
    pub fn differs_from(&self, pair: &Pair) -> bool {
        self.bridge.as_deref() != Some(pair.bridge.sha256.as_str())
            || self.hook.as_deref() != Some(pair.hook.sha256.as_str())
    }

    /// The bridge's whole path, as `wsl.exe --exec` needs it: no shell expands a `~`.
    pub fn bridge_path(&self) -> String {
        format!("{}/{DIR}/{BRIDGE}", self.home.trim_end_matches('/'))
    }
}

const PROBE_START: &str = "vults-probe";
const PROBE_END: &str = "vults-probe-end";

/// Asks the distro for its home, its processor and the sums of the two programs. It writes
/// nothing and reads nothing else.
pub fn probe_script() -> String {
    format!(
        "echo {PROBE_START}; pwd; uname -m; sha256sum {DIR}/{BRIDGE} {DIR}/{HOOK} 2>/dev/null; echo {PROBE_END}"
    )
}

/// Reads [`probe_script`]'s answer. Whatever the distro prints before the first marker (a
/// message of the day, a warning of `wsl.exe`) is passed over; without both markers, a home
/// that is a whole path and a processor, it is no answer.
pub fn parse_probe(text: &str) -> Option<Probe> {
    let mut lines = text.lines().map(|line| line.trim_end_matches('\r'));
    lines.by_ref().find(|line| *line == PROBE_START)?;
    let home = lines.next()?;
    let arch = lines.next()?.trim();
    if !home.starts_with('/') || home.chars().any(char::is_control) || arch.is_empty() {
        return None;
    }
    let mut probe = Probe {
        home: home.to_owned(),
        arch: arch.to_owned(),
        bridge: None,
        hook: None,
    };
    for line in lines {
        if line == PROBE_END {
            return Some(probe);
        }
        let Some((sum, path)) = line.split_once(char::is_whitespace) else {
            continue;
        };
        let path = path.trim_start().trim_start_matches('*');
        if !is_sum(sum) {
            continue;
        }
        if path == format!("{DIR}/{BRIDGE}") {
            probe.bridge = Some(sum.to_owned());
        } else if path == format!("{DIR}/{HOOK}") {
            probe.hook = Some(sum.to_owned());
        }
    }
    None
}

/// Writes standard input to `<name>.new` in [`DIR`], private until it is checked, and prints
/// its sum. The folder is the user's own.
pub fn write_script(name: &str) -> String {
    format!("umask 077; mkdir -p {DIR} && cat > {DIR}/{name}.new && sha256sum {DIR}/{name}.new")
}

/// Makes both checked files programs anyone may run (mode 755, as the hook entries of every
/// agent need) and moves them into place: the hook first, so a new bridge never runs beside an
/// old hook for longer than a rename. A running program keeps the file it was started from.
/// Then prints the sums of what is in place.
pub fn finish_script() -> String {
    format!(
        "chmod 755 {DIR}/{BRIDGE}.new {DIR}/{HOOK}.new && mv -f {DIR}/{HOOK}.new {DIR}/{HOOK} && mv -f {DIR}/{BRIDGE}.new {DIR}/{BRIDGE} && sha256sum {DIR}/{BRIDGE} {DIR}/{HOOK}"
    )
}

/// Removes what a copy that failed left behind.
pub fn clean_script() -> String {
    format!("rm -f {DIR}/{BRIDGE}.new {DIR}/{HOOK}.new")
}

/// The first sum `sha256sum` printed.
fn first_sum(text: &str) -> Option<&str> {
    text.lines()
        .filter_map(|line| line.split_whitespace().next())
        .find(|sum| is_sum(sum))
}

/// The arguments `wsl.exe` gets to run `script` in the distro `machine` names, from its user's
/// home; none for this computer, or for a script holding a character `wsl.exe` would rewrite.
pub fn arguments(machine: &MachineId, script: &str) -> Option<Vec<String>> {
    let distro = machine.distro()?;
    if script
        .chars()
        .any(|c| matches!(c, '"' | '\'' | '\\') || c.is_control())
    {
        return None;
    }
    let args = [
        "--distribution",
        distro,
        "--cd",
        "~",
        "--exec",
        "/bin/sh",
        "-c",
        script,
    ];
    Some(args.map(String::from).to_vec())
}

/// Runs one script in a distro and gives what it printed; an error when it could not run, ran
/// out of time or ended badly. The real one is [`Wsl`]; the tests have a distro of their own.
pub trait Distro {
    fn run(
        &self,
        script: &str,
        input: Option<&[u8]>,
        wait: Duration,
    ) -> impl Future<Output = Result<String, ()>> + Send;
}

/// What the distro is and holds. `wait` is long the first time: the distro may have to boot.
pub async fn probe(distro: &impl Distro, wait: Duration) -> Result<Probe, Failed> {
    let said = distro
        .run(&probe_script(), None, wait)
        .await
        .map_err(|()| Failed::Distro)?;
    parse_probe(&said).ok_or(Failed::Distro)
}

/// Copies `pair` over the distro's own and checks it: each file's sum in the distro must be the
/// one sent before anything is moved into place, and again once it is. On a failure the files in
/// place are the ones that were there.
pub async fn install(distro: &impl Distro, pair: &Pair) -> Result<(), Failed> {
    let copied = async {
        for (name, program) in [(HOOK, &pair.hook), (BRIDGE, &pair.bridge)] {
            let said = distro
                .run(&write_script(name), Some(&program.bytes), STEP_WAIT)
                .await
                .map_err(|()| Failed::Write)?;
            if first_sum(&said) != Some(program.sha256.as_str()) {
                return Err(Failed::Mismatch);
            }
        }
        Ok(())
    }
    .await;
    if let Err(failed) = copied {
        let _ = distro.run(&clean_script(), None, STEP_WAIT).await;
        return Err(failed);
    }
    let said = distro
        .run(&finish_script(), None, STEP_WAIT)
        .await
        .map_err(|()| Failed::Finish)?;
    let mut placed = said.lines().filter_map(|line| line.split_whitespace().next());
    let in_place = placed.next() == Some(pair.bridge.sha256.as_str())
        && placed.next() == Some(pair.hook.sha256.as_str());
    if in_place { Ok(()) } else { Err(Failed::Mismatch) }
}

/// The app's pair for the distro behind `probe`, from `bases`.
pub fn pair_for(probe: &Probe, bases: &[PathBuf]) -> Result<Pair, Failed> {
    load(bases, Arch::of(&probe.arch).ok_or(Failed::Arch)?)
}

/// A real distro, through the system's `wsl.exe`.
#[cfg(windows)]
#[derive(Clone, Debug)]
pub struct Wsl(pub MachineId);

#[cfg(windows)]
impl Distro for Wsl {
    async fn run(&self, script: &str, input: Option<&[u8]>, wait: Duration) -> Result<String, ()> {
        use std::process::Stdio;

        use tokio::io::AsyncWriteExt;

        let args = arguments(&self.0, script).ok_or(())?;
        let wsl = vults_platform::wsl::exe().ok_or(())?;
        let mut child = tokio::process::Command::new(wsl)
            .args(args)
            .stdin(if input.is_some() {
                Stdio::piped()
            } else {
                Stdio::null()
            })
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .creation_flags(super::bridge::START_FLAGS)
            .spawn()
            .map_err(|_| ())?;
        let work = async {
            if let Some(bytes) = input {
                let mut stdin = child.stdin.take().ok_or(())?;
                stdin.write_all(bytes).await.map_err(|_| ())?;
                stdin.shutdown().await.map_err(|_| ())?;
                // Closed: the script's `cat` ends.
                drop(stdin);
            }
            let out = child.wait_with_output().await.map_err(|_| ())?;
            if !out.status.success() {
                return Err(());
            }
            Ok(String::from_utf8_lossy(&out.stdout).into_owned())
        };
        tokio::time::timeout(wait, work).await.map_err(|_| ())?
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
pub(crate) mod tests {
    use std::collections::BTreeMap;
    use std::sync::Mutex;

    use super::*;

    /// A program for `arch` that is nothing but its ELF header and a mark.
    pub(crate) fn fake_program(arch: Arch, mark: &str) -> Vec<u8> {
        let mut bytes = b"\x7fELF\x02\x01\x01".to_vec();
        bytes.resize(18, 0);
        bytes.extend(arch.elf_machine().to_le_bytes());
        bytes.extend(mark.as_bytes());
        bytes
    }

    fn pair(mark: &str) -> Pair {
        let program = |name: &str| {
            let bytes = fake_program(Arch::X86_64, &format!("{name} {mark}"));
            Program {
                sha256: sha256(&bytes),
                bytes,
            }
        };
        Pair {
            bridge: program(BRIDGE),
            hook: program(HOOK),
        }
    }

    /// A distro that is a map of files and understands the four scripts.
    #[derive(Default)]
    struct Fake {
        files: Mutex<BTreeMap<String, Vec<u8>>>,
        ran: Mutex<Vec<String>>,
        /// Bytes are damaged on the way in.
        corrupt: bool,
        /// The move into place fails.
        stuck: bool,
    }

    impl Fake {
        fn holding(pair: &Pair) -> Self {
            let fake = Self::default();
            fake.put(BRIDGE, &pair.bridge.bytes);
            fake.put(HOOK, &pair.hook.bytes);
            fake
        }

        fn put(&self, name: &str, bytes: &[u8]) {
            self.files
                .lock()
                .unwrap()
                .insert(format!("{DIR}/{name}"), bytes.to_vec());
        }

        fn names(&self) -> Vec<String> {
            self.files.lock().unwrap().keys().cloned().collect()
        }

        fn sum_line(&self, path: &str) -> Option<String> {
            let files = self.files.lock().unwrap();
            files
                .get(path)
                .map(|bytes| format!("{}  {path}\n", sha256(bytes)))
        }
    }

    impl Distro for Fake {
        async fn run(&self, script: &str, input: Option<&[u8]>, _wait: Duration) -> Result<String, ()> {
            self.ran.lock().unwrap().push(script.to_owned());
            let path = |name: &str| format!("{DIR}/{name}");
            if script == probe_script() {
                let sums: String = [BRIDGE, HOOK]
                    .iter()
                    .filter_map(|name| self.sum_line(&path(name)))
                    .collect();
                return Ok(format!(
                    "Welcome to a distro\n{PROBE_START}\n/home/ana\nx86_64\n{sums}{PROBE_END}\n"
                ));
            }
            for name in [BRIDGE, HOOK] {
                if script == write_script(name) {
                    let mut bytes = input.ok_or(())?.to_vec();
                    if self.corrupt {
                        bytes.push(0);
                    }
                    let new = format!("{}.new", path(name));
                    self.files.lock().unwrap().insert(new.clone(), bytes);
                    return self.sum_line(&new).ok_or(());
                }
            }
            if script == finish_script() {
                if self.stuck {
                    return Err(());
                }
                for name in [HOOK, BRIDGE] {
                    let mut files = self.files.lock().unwrap();
                    let new = files.remove(&format!("{}.new", path(name))).ok_or(())?;
                    files.insert(path(name), new);
                }
                let (bridge, hook) = (self.sum_line(&path(BRIDGE)), self.sum_line(&path(HOOK)));
                return Ok(format!("{}{}", bridge.ok_or(())?, hook.ok_or(())?));
            }
            if script == clean_script() {
                self.files
                    .lock()
                    .unwrap()
                    .retain(|name, _| !name.ends_with(".new"));
                return Ok(String::new());
            }
            Err(())
        }
    }

    #[test]
    fn no_script_holds_what_wsl_exe_would_rewrite_and_each_runs_from_the_home_folder() {
        let distro = MachineId::wsl("Ubuntu 24.04").unwrap();
        for script in [
            probe_script(),
            write_script(BRIDGE),
            write_script(HOOK),
            finish_script(),
            clean_script(),
        ] {
            let args = arguments(&distro, &script).unwrap_or_else(|| panic!("{script}"));
            assert_eq!(
                args[..7],
                [
                    "--distribution",
                    "Ubuntu 24.04",
                    "--cd",
                    "~",
                    "--exec",
                    "/bin/sh",
                    "-c"
                ]
            );
            assert_eq!(args[7], script);
            // Only the two programs' folder is ever named, from the home folder.
            assert!(
                !script.contains('/') || script.contains(".vults/bin/"),
                "{script}"
            );
            assert!(!script.contains("$") && !script.contains('~'), "{script}");
            for agent in [".claude", ".codex", ".gemini"] {
                assert!(!script.contains(agent), "{script}");
            }
        }
        assert_eq!(arguments(&MachineId::local(), "pwd"), None);
        for odd in ["echo \"a\"", "echo 'a'", "echo a\\b", "echo a\nrm -rf x"] {
            assert_eq!(arguments(&distro, odd), None, "{odd:?}");
        }
        // The copy is private until checked, then a program anyone may run.
        assert!(write_script(BRIDGE).starts_with("umask 077;"));
        assert!(finish_script().starts_with("chmod 755 .vults/bin/vults-wsl.new .vults/bin/vults-hook.new"));
    }

    #[test]
    fn a_pair_of_another_build_is_told_by_its_sums_not_its_hello() {
        let program = |sum: &str| Program {
            bytes: Vec::new(),
            sha256: sum.repeat(64),
        };
        let pair = Pair {
            bridge: program("a"),
            hook: program("b"),
        };
        let probe = |bridge: Option<&str>, hook: Option<&str>| Probe {
            home: "/home/u".into(),
            arch: "x86_64".into(),
            bridge: bridge.map(|s| s.repeat(64)),
            hook: hook.map(|s| s.repeat(64)),
        };
        assert!(!probe(Some("a"), Some("b")).differs_from(&pair));
        // A fix in the bridge alone, or the hook alone, or a program gone: the app's pair goes in.
        assert!(probe(Some("c"), Some("b")).differs_from(&pair));
        assert!(probe(Some("a"), Some("c")).differs_from(&pair));
        assert!(probe(None, Some("b")).differs_from(&pair));
    }

    #[test]
    fn a_probes_answer_is_read_past_a_banner_and_refused_when_it_is_not_whole() {
        let sum = "b052d910005d868bb8cd38942c610230eee0b41d2e3aa76eadb5b66ec4a534ca";
        let text = format!(
            "A message of the day\r\n{PROBE_START}\r\n/home/ana maria\r\naarch64\r\n{sum}  .vults/bin/vults-wsl\r\n{PROBE_END}\r\n"
        );
        let probe = parse_probe(&text).unwrap();
        assert_eq!(
            probe,
            Probe {
                home: "/home/ana maria".into(),
                arch: "aarch64".into(),
                bridge: Some(sum.into()),
                hook: None,
            }
        );
        // One of the two is not an install.
        assert!(!probe.installed());
        assert_eq!(probe.bridge_path(), "/home/ana maria/.vults/bin/vults-wsl");
        let root = parse_probe(&format!("{PROBE_START}\n/root\nx86_64\n{PROBE_END}\n")).unwrap();
        assert_eq!(
            (root.bridge_path().as_str(), root.installed()),
            ("/root/.vults/bin/vults-wsl", false)
        );
        assert_eq!(Arch::of(&root.arch), Some(Arch::X86_64));
        assert_eq!(Arch::of("riscv64"), None);
        for bad in [
            String::new(),
            "/home/ana\nx86_64\n".to_string(),
            format!("{PROBE_START}\n/home/ana\nx86_64\n"),
            format!("{PROBE_START}\nhome/ana\nx86_64\n{PROBE_END}\n"),
            format!("{PROBE_START}\n/home/ana\n{PROBE_END}\n"),
        ] {
            assert_eq!(parse_probe(&bad), None, "{bad:?}");
        }
    }

    #[tokio::test]
    async fn a_copy_is_checked_in_the_distro_before_and_after_it_is_moved_into_place() {
        let (old, new) = (pair("old"), pair("new"));
        let distro = Fake::holding(&old);
        let before = probe(&distro, STEP_WAIT).await.unwrap();
        assert!(before.installed());
        assert_eq!(before.bridge.as_deref(), Some(old.bridge.sha256.as_str()));
        assert_eq!(install(&distro, &new).await, Ok(()));
        let after = probe(&distro, STEP_WAIT).await.unwrap();
        assert_eq!(
            (after.bridge.as_deref(), after.hook.as_deref()),
            (Some(new.bridge.sha256.as_str()), Some(new.hook.sha256.as_str()))
        );
        // Nothing but the two programs is left in the distro.
        assert_eq!(distro.names(), [".vults/bin/vults-hook", ".vults/bin/vults-wsl"]);
        // An empty distro gets them the same way.
        let empty = Fake::default();
        assert!(!probe(&empty, STEP_WAIT).await.unwrap().installed());
        assert_eq!(install(&empty, &new).await, Ok(()));
        assert!(probe(&empty, STEP_WAIT).await.unwrap().installed());
    }

    #[tokio::test]
    async fn a_copy_that_arrives_damaged_or_cannot_be_placed_leaves_what_was_there() {
        let (old, new) = (pair("old"), pair("new"));
        let damaged = Fake {
            corrupt: true,
            ..Fake::holding(&old)
        };
        assert_eq!(install(&damaged, &new).await, Err(Failed::Mismatch));
        // The first damaged file stops the copy: the second is never sent, nothing is moved.
        let ran = damaged.ran.lock().unwrap().clone();
        assert_eq!(ran, [write_script(HOOK), clean_script()]);
        let kept = probe(&damaged, STEP_WAIT).await.unwrap();
        assert_eq!(kept.bridge.as_deref(), Some(old.bridge.sha256.as_str()));
        assert_eq!(damaged.names(), [".vults/bin/vults-hook", ".vults/bin/vults-wsl"]);
        let stuck = Fake {
            stuck: true,
            ..Fake::holding(&old)
        };
        assert_eq!(install(&stuck, &new).await, Err(Failed::Finish));
        let kept = probe(&stuck, STEP_WAIT).await.unwrap();
        assert_eq!(kept.hook.as_deref(), Some(old.hook.sha256.as_str()));
    }

    #[test]
    fn the_apps_pair_is_found_by_arch_and_refused_when_it_is_not_what_it_says() {
        let root = std::env::temp_dir().join(format!("vults-linux-pair-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let write = |dir: &Path, arch: Arch, mark: &str| {
            std::fs::create_dir_all(dir).unwrap();
            for name in [BRIDGE, HOOK] {
                std::fs::write(dir.join(name), fake_program(arch, &format!("{name} {mark}"))).unwrap();
            }
        };
        // CI's artifact folders, as downloaded: one per target.
        let ci = root.join("ci");
        write(
            &ci.join("linux-bridge-x86_64-unknown-linux-musl"),
            Arch::X86_64,
            "x",
        );
        write(
            &ci.join("linux-bridge-aarch64-unknown-linux-musl"),
            Arch::Aarch64,
            "a",
        );
        let x = load(std::slice::from_ref(&ci), Arch::X86_64).unwrap();
        let a = load(std::slice::from_ref(&ci), Arch::Aarch64).unwrap();
        assert_ne!(x.bridge.sha256, a.bridge.sha256);
        assert_eq!(x.bridge.sha256, sha256(&x.bridge.bytes));
        // The app's resources: a folder per arch. A flat folder holds one arch, and its files
        // never go to a distro of the other.
        let resources = root.join("resources");
        write(&resources.join("aarch64"), Arch::Aarch64, "r");
        assert!(load(std::slice::from_ref(&resources), Arch::Aarch64).is_ok());
        assert_eq!(
            load(std::slice::from_ref(&resources), Arch::X86_64),
            Err(Failed::NoSource)
        );
        let flat = root.join("flat");
        write(&flat, Arch::X86_64, "f");
        assert!(load(std::slice::from_ref(&flat), Arch::X86_64).is_ok());
        assert_eq!(
            load(std::slice::from_ref(&flat), Arch::Aarch64),
            Err(Failed::Source)
        );
        // The first base that holds a pair wins: the developer's folder before the resources.
        let first = load(&[flat.clone(), ci.clone()], Arch::X86_64).unwrap();
        assert_eq!(first.bridge.bytes, fake_program(Arch::X86_64, "vults-wsl f"));
        // A list of sums beside the files must name what is there.
        let good = format!(
            "{}  {BRIDGE}\n{} *{HOOK}\n",
            first.bridge.sha256, first.hook.sha256
        );
        std::fs::write(flat.join("SHA256SUMS"), &good).unwrap();
        assert!(load(std::slice::from_ref(&flat), Arch::X86_64).is_ok());
        std::fs::write(flat.join(HOOK), fake_program(Arch::X86_64, "tampered")).unwrap();
        assert_eq!(
            load(std::slice::from_ref(&flat), Arch::X86_64),
            Err(Failed::Source)
        );
        std::fs::write(
            flat.join("SHA256SUMS"),
            format!("{}  {BRIDGE}\n", first.bridge.sha256),
        )
        .unwrap();
        assert_eq!(
            load(std::slice::from_ref(&flat), Arch::X86_64),
            Err(Failed::Source),
            "a file the list does not name is not trusted"
        );
        assert_eq!(load(&[root.join("nowhere")], Arch::X86_64), Err(Failed::NoSource));
        let _ = std::fs::remove_dir_all(&root);
    }
}
