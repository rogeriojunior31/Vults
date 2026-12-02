//! What the bridge answers besides relaying hooks: the request kinds of
//! `vults_protocol::bridge::ops`, for the distro it runs in.
//!
//! The agents' configs are edited here, where the files are, by the code the app runs for its
//! own computer (`vults_agents::install`): strict read, diff, fingerprint, dated backup, atomic
//! write, private modes. Being a Linux build, what it writes is what a Linux agent reads: the
//! POSIX hook command, the distro's own paths.
//!
//! It asks nobody and decides nothing: a write happens only for a `config.apply`, which the app
//! sends after the user's click on the diff, carrying that diff's fingerprint. The bridge reads
//! the files again and refuses when they are no longer the ones the user saw.

use std::collections::HashMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::Value;
use vults_agents::install::{self, Place};
use vults_protocol::bridge::{self, ops};

use crate::login;
use crate::workspace::Workspace;

/// Answers one request. Called off the relay's own task, so it may read files and wait for a
/// shell; `Err` is one of the protocol's codes.
pub trait Service: Send + Sync + 'static {
    fn answer(&self, op: &str, v: u32, args: Value) -> Result<Value, &'static str>;

    /// Everything a start needs that may take time (the login shell's environment, where the
    /// program is), done off the relay's task; what comes back starts the process. `Err` is one
    /// of the protocol's `EXIT_*` codes. A service that starts nothing refuses every one.
    fn prepare(&self, _start: bridge::ProcStart) -> Result<crate::procs::Spawn, &'static str> {
        Err(bridge::EXIT_FAILED)
    }
}

/// A bridge with no request kind: every one is unsupported, as with protocol 1.
#[derive(Debug, Clone, Copy)]
pub struct NoService;

impl Service for NoService {
    fn answer(&self, _op: &str, _v: u32, _args: Value) -> Result<Value, &'static str> {
        Err(bridge::ERR_UNSUPPORTED)
    }
}

/// The login shell's answer is kept this long: its startup files rarely change while the app
/// runs, and a request must not wait for a shell each time. A `which` may ask for a fresh one.
/// Not less: each login shell runs the user's startup files, and some start a program of their
/// own each time (an `ssh-agent`), which a shell asked every few minutes piles up in the distro.
const KEEP: Duration = Duration::from_secs(12 * 60 * 60);

/// What the login shell said, or that it said nothing.
type Login = Option<Arc<HashMap<String, OsString>>>;
type Ask = Box<dyn Fn() -> Option<HashMap<String, OsString>> + Send + Sync>;
type Own = Box<dyn Fn(&str) -> Option<OsString> + Send + Sync>;

/// The distro this process runs in, as the user whose agents it serves.
pub struct Distro {
    home: PathBuf,
    /// The hook beside this bridge: what an agent's entries run.
    hook_exe: PathBuf,
    /// Asks the login shell for its environment; none when it did not answer.
    ask: Ask,
    asked: Mutex<Option<(Instant, Login)>>,
    /// This process's own variables, for what the shell did not say.
    own: Own,
    /// The text of `/proc/mounts`, read at each look: where the Windows host's folders are, so
    /// no command is looked for there ([`login::host_mounts`]).
    mounts: fn() -> String,
    /// One config change at a time: two applies never read and write the same file at once.
    writing: Mutex<()>,
    /// Git and files of the distro's folders, and the paths between the two sides.
    workspace: Workspace,
    /// The app's own files here: attachments and a chat's MCP config.
    files: crate::own::OwnFiles,
    /// This bridge's own file and its relay socket, for the MCP config a chat's CLI is given;
    /// none while the bridge has no relay socket.
    relay: Option<(PathBuf, PathBuf)>,
    /// This process's whole environment: what a process started for the app begins with.
    environ: fn() -> Vec<(OsString, OsString)>,
    /// Usage, live metrics and the account of the distro's agents.
    usage: crate::usage::Usage,
}

impl std::fmt::Debug for Distro {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Distro")
            .field("home", &self.home)
            .field("hook_exe", &self.hook_exe)
            .finish_non_exhaustive()
    }
}

impl Distro {
    /// `ask` reads the login shell's environment ([`login::read`]) and `own` this process's; a
    /// test gives its own of both, so it never looks at the folders of this computer's agents.
    pub fn new(
        home: PathBuf,
        hook_exe: PathBuf,
        ask: impl Fn() -> Option<HashMap<String, OsString>> + Send + Sync + 'static,
        own: impl Fn(&str) -> Option<OsString> + Send + Sync + 'static,
    ) -> Self {
        Self {
            workspace: Workspace::new(home.clone()),
            files: crate::own::OwnFiles::new(home.join(".vults")),
            relay: None,
            environ: Vec::new,
            usage: crate::usage::Usage::default(),
            home,
            hook_exe,
            ask: Box::new(ask),
            own: Box::new(own),
            mounts: String::new,
            asked: Mutex::new(None),
            writing: Mutex::new(()),
        }
    }

    /// With the distro's mounts read by `mounts` (the text of `/proc/mounts`).
    pub fn with_mounts(mut self, mounts: fn() -> String) -> Self {
        self.mounts = mounts;
        self
    }

    /// With the distro's `wslpath` run by `run`, for the paths between the two sides; the mounts
    /// are the ones [`Self::with_mounts`] reads, so it comes after it.
    pub fn with_wslpath(mut self, run: impl Fn(&[&str]) -> Option<String> + Send + Sync + 'static) -> Self {
        self.workspace = Workspace::new(self.home.clone()).with_paths(run, self.mounts);
        self
    }

    /// With the app's own files kept under `root` instead of `~/.vults`.
    pub fn with_own(mut self, root: PathBuf) -> Self {
        self.files = crate::own::OwnFiles::new(root);
        self
    }

    /// With the relay a chat's MCP config names: this bridge's file and its relay socket.
    pub fn with_relay(mut self, bridge_exe: PathBuf, socket: PathBuf) -> Self {
        self.relay = Some((bridge_exe, socket));
        self
    }

    /// With the environment a started process begins with, read by `environ`.
    pub fn with_environ(mut self, environ: fn() -> Vec<(OsString, OsString)>) -> Self {
        self.environ = environ;
        self
    }

    /// The login shell's environment, asked once and kept; `fresh` asks again.
    pub fn login(&self, fresh: bool) -> Login {
        // Held while the shell runs: a second request waits for the first one's answer instead
        // of starting a second shell.
        let mut asked = self.asked.lock().unwrap_or_else(|e| e.into_inner());
        if !fresh
            && let Some((at, kept)) = asked.as_ref()
            && at.elapsed() < KEEP
        {
            return kept.clone();
        }
        let answer = (self.ask)().map(Arc::new);
        *asked = Some((Instant::now(), answer.clone()));
        answer
    }

    /// A variable as the user's agents see it: the login shell's, else this process's own.
    fn var(&self, login: &Login, name: &str) -> Option<OsString> {
        login
            .as_ref()
            .and_then(|vars| vars.get(name).cloned())
            .or_else(|| (self.own)(name).filter(|v| !v.is_empty()))
    }

    /// Where this distro's agents keep their files.
    fn place(&self) -> Place {
        let login = self.login(false);
        let config_home = self
            .var(&login, "XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
            .unwrap_or_else(|| self.home.join(".config"));
        Place {
            dirs: vults_agents::Dirs::new(&self.home, |name| self.var(&login, name)),
            config_home,
            hook_exe: self.hook_exe.clone(),
        }
    }

    /// The agents' folders and where they keep their data (`XDG_DATA_HOME`), for the usage and
    /// metrics reads.
    fn agents_place(&self) -> (vults_agents::Dirs, PathBuf) {
        let login = self.login(false);
        let data_home = self
            .var(&login, "XDG_DATA_HOME")
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
            .unwrap_or_else(|| self.home.join(".local").join("share"));
        (
            vults_agents::Dirs::new(&self.home, |name| self.var(&login, name)),
            data_home,
        )
    }

    /// Where a command of this distro is looked for: the login shell's `PATH`, then the usual
    /// per-user folders.
    fn search(&self, login: &Login) -> Vec<PathBuf> {
        let path = self.var(login, "PATH").unwrap_or_default();
        let mut dirs = login::folders(&path);
        let usual = login::usual_folders(&self.home, |name| self.var(login, name).map(PathBuf::from));
        for dir in usual {
            if !dirs.contains(&dir) {
                dirs.push(dir);
            }
        }
        // WSL appends the Windows PATH: nothing there is an agent of this distro.
        login::outside(dirs, &login::host_mounts(&(self.mounts)()))
    }

    /// What a program of this distro starts with: this process's environment with the login
    /// shell's on top.
    fn environment(&self, login: &Login) -> Vec<(OsString, OsString)> {
        let mut env: Vec<(OsString, OsString)> = (self.environ)()
            .into_iter()
            // What tells a debug bridge where to listen is its own, not a CLI's.
            .filter(|(name, _)| !name.to_string_lossy().starts_with("VULTS_WSL_TEST_"))
            .collect();
        if let Some(login) = login {
            for (name, value) in login.iter() {
                let name = OsString::from(name);
                env.retain(|(known, _)| *known != name);
                env.push((name, value.clone()));
            }
        }
        env
    }

    /// What a start runs and with which environment: the program by its file, found as `which`
    /// finds it, and this process's environment with the login shell's on top, then the app's
    /// additions. So a CLI that mise or nvm installed is found, and runs with the `PATH` the
    /// user's terminal gives it.
    pub fn plan(&self, start: &bridge::ProcStart) -> Result<Plan, &'static str> {
        if !start.is_valid() {
            return Err(bridge::EXIT_ARGS);
        }
        let login = self.login(false);
        let name = &start.argv[0];
        let program = if name.contains('/') {
            let file = PathBuf::from(name);
            if !file.is_absolute() {
                return Err(bridge::EXIT_ARGS);
            }
            login::runnable(&file).then_some(file)
        } else {
            login::find(name, &self.search(&login))
        }
        .ok_or(bridge::EXIT_NOT_FOUND)?;
        let cwd = PathBuf::from(&start.cwd);
        if !cwd.is_dir() {
            return Err(bridge::EXIT_CWD);
        }
        let mut env = if start.clean {
            // Nothing inherited (a clean Codex): only the `PATH` the program was found by, so
            // what it starts in turn (a Node launcher) is found the same way.
            let path = self.var(&login, "PATH").unwrap_or_default();
            vec![(OsString::from("PATH"), path)]
        } else {
            self.environment(&login)
        };
        let mut set = |name: OsString, value: OsString| {
            env.retain(|(known, _)| *known != name);
            env.push((name, value));
        };
        for (name, value) in &start.env {
            set(name.into(), value.into());
        }
        env.retain(|(name, _)| !start.unset.iter().any(|gone| name == gone.as_str()));
        Ok(Plan {
            program,
            args: start.argv[1..].to_vec(),
            env,
            cwd,
            stdin: start.stdin,
            stderr: start.stderr,
        })
    }

    /// The question-only MCP entry in an agent's config (docs/dev/wsl.md, C14): the server it
    /// names is this bridge's own file, run as `--questions-mcp`. A bridge with no relay socket
    /// has nothing to relay it with, and answers [`bridge::ERR_FAILED`].
    fn questions(&self, op: ops::Op, asked: Value) -> Result<Value, &'static str> {
        use vults_agents::questions as entry;
        let (program, _) = self.relay.as_ref().ok_or(bridge::ERR_FAILED)?;
        let dirs = self.place().dirs;
        if op == ops::QUESTIONS_STATUS {
            let asked: ops::Agent = args(asked)?;
            let read = entry::target(&asked.agent, &dirs).and_then(|path| {
                Ok(ops::QuestionsEntry {
                    installed: entry::installed(&asked.agent, &path, program)?,
                    path: shown(&path),
                })
            });
            return ok(&ops::Outcome::of(read));
        }
        if op == ops::QUESTIONS_PREVIEW {
            let asked: ops::Change = args(asked)?;
            let preview = entry::target(&asked.agent, &dirs)
                .and_then(|path| entry::preview(&asked.agent, &path, program, asked.install))
                .map(|preview| ops::Diff {
                    diff: preview.diff,
                    fingerprint: preview.fingerprint,
                });
            return ok(&ops::Outcome::of(preview));
        }
        let asked: ops::Apply = args(asked)?;
        let _one = self.writing.lock().unwrap_or_else(|e| e.into_inner());
        let applied = entry::target(&asked.agent, &dirs).and_then(|path| {
            // The diff the user saw is the one whose fingerprint came back; the file is read
            // again and must still give exactly it.
            let seen = entry::preview(&asked.agent, &path, program, asked.install)?;
            if seen.fingerprint != asked.fingerprint {
                return Err("The configuration changed. Review a new diff.".to_string());
            }
            let backup = entry::apply(
                &asked.agent,
                &path,
                program,
                asked.install,
                &seen,
                SystemTime::now(),
            )?;
            Ok(ops::Applied {
                path: shown(&path),
                backup: backup.as_deref().map(shown),
            })
        });
        match &applied {
            Ok(applied) => eprintln!(
                "vults-wsl: {} question entry written: {}",
                asked.agent, applied.path
            ),
            Err(why) => eprintln!("vults-wsl: {} question entry not written: {why}", asked.agent),
        }
        ok(&ops::Outcome::of(applied))
    }

    fn which(&self, asked: &ops::Which) -> ops::Found {
        let login = self.login(asked.fresh);
        let dirs = self.search(&login);
        let paths = asked
            .names
            .iter()
            .filter_map(|name| Some((name.clone(), login::find(name, &dirs)?.display().to_string())))
            .collect();
        ops::Found {
            paths,
            login: login.is_some(),
        }
    }
}

/// A start, worked out: every part of it as the system takes it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Plan {
    pub program: PathBuf,
    pub args: Vec<String>,
    pub env: Vec<(OsString, OsString)>,
    pub cwd: PathBuf,
    pub stdin: bool,
    pub stderr: bool,
}

fn args<T: DeserializeOwned>(args: Value) -> Result<T, &'static str> {
    serde_json::from_value(args).map_err(|_| bridge::ERR_ARGS)
}

fn ok<T: Serialize>(answer: &T) -> Result<Value, &'static str> {
    serde_json::to_value(answer).map_err(|_| bridge::ERR_FAILED)
}

fn shown(path: &Path) -> String {
    path.display().to_string()
}

/// A process of this user's: its start time while it runs, none once it is gone or a zombie.
/// Outer none when it cannot be told (another user's, an entry that will not read): never a
/// reason to call it gone.
#[cfg(target_os = "linux")]
fn birth(pid: u32) -> Option<Option<u64>> {
    use std::os::unix::fs::MetadataExt;
    if pid <= 1 {
        return None;
    }
    let uid = std::fs::metadata("/proc/self").ok()?.uid();
    let path = format!("/proc/{pid}");
    match std::fs::metadata(&path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Some(None),
        Err(_) => return None,
        Ok(meta) if meta.uid() != uid => return None,
        Ok(_) => {}
    }
    let stat = match std::fs::read_to_string(format!("{path}/stat")) {
        Ok(s) => s,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Some(None),
        Err(_) => return None,
    };
    // The name may hold spaces and parentheses: the fields start after the last `)`.
    let fields: Vec<_> = stat.rsplit_once(')')?.1.split_whitespace().collect();
    if matches!(*fields.first()?, "Z" | "X" | "x") {
        return Some(None);
    }
    Some(Some(fields.get(19)?.parse().ok()?))
}

/// Only a Linux build has a `/proc` to read: elsewhere (this crate's tests on Windows) nothing
/// can be told.
#[cfg(not(target_os = "linux"))]
fn birth(_pid: u32) -> Option<Option<u64>> {
    None
}

impl Service for Distro {
    fn answer(&self, op: &str, v: u32, asked: Value) -> Result<Value, &'static str> {
        let op = ops::ALL
            .into_iter()
            .find(|known| known.name == op && known.v == v)
            .ok_or(bridge::ERR_UNSUPPORTED)?;
        let asked = match self.workspace.answer(op, asked) {
            Ok(answer) => return answer,
            Err(not_its_kind) => not_its_kind,
        };
        let asked = match self.usage.answer(&|| self.agents_place(), op, asked) {
            Ok(answer) => return answer,
            Err(not_its_kind) => not_its_kind,
        };
        if op == ops::CONFIG_STATUS {
            let asked: ops::Agent = args(asked)?;
            ok(&ops::Outcome::of(install::status(&self.place(), &asked.agent)))
        } else if op == ops::CONFIG_PREVIEW {
            let asked: ops::Change = args(asked)?;
            ok(&ops::Outcome::of(install::preview(
                &self.place(),
                &asked.agent,
                asked.install,
            )))
        } else if op == ops::CONFIG_APPLY {
            let asked: ops::Apply = args(asked)?;
            let _one = self.writing.lock().unwrap_or_else(|e| e.into_inner());
            let applied = install::apply(
                &self.place(),
                &asked.agent,
                asked.install,
                &asked.fingerprint,
                SystemTime::now(),
            );
            // The bridge's own log (standard error, which the app keeps): the path, no content.
            match &applied {
                Ok(applied) => eprintln!(
                    "vults-wsl: {} config written: {}",
                    asked.agent,
                    applied.path.display()
                ),
                Err(why) => eprintln!("vults-wsl: {} config not written: {why}", asked.agent),
            }
            ok(&ops::Outcome::of(applied.map(|applied| ops::Applied {
                path: shown(&applied.path),
                backup: applied.backup.as_deref().map(shown),
            })))
        } else if op == ops::WHICH {
            let asked: ops::Which = args(asked)?;
            if asked.names.len() > ops::MAX_NAMES || !asked.names.iter().all(|n| ops::is_command_name(n)) {
                return Err(bridge::ERR_ARGS);
            }
            ok(&self.which(&asked))
        } else if op == ops::PROC_ALIVE {
            let asked: ops::Pids = args(asked)?;
            if asked.pids.len() > ops::MAX_PIDS {
                return Err(bridge::ERR_ARGS);
            }
            let births = asked
                .pids
                .into_iter()
                .filter_map(|pid| birth(pid).map(|born| (pid, born)))
                .collect();
            ok(&ops::Births { births })
        } else if op == ops::OWN_PUT {
            let asked: ops::Put = args(asked)?;
            ok(&self.files.put(&asked)?)
        } else if op == ops::OWN_CLEAR {
            let asked: ops::Own = args(asked)?;
            self.files.clear(&asked)?;
            ok(&ops::Nothing {})
        } else if op == ops::CHAT_MCP {
            let asked: ops::McpConfig = args(asked)?;
            // A bridge with no relay socket has nothing to name: the app then gives no tools.
            let (exe, socket) = self.relay.as_ref().ok_or(bridge::ERR_FAILED)?;
            ok(&self.files.mcp(&asked, exe, socket)?)
        } else if op == ops::CODEX_HOME {
            let asked: ops::CodexHome = args(asked)?;
            if !asked.is_valid() {
                return Err(bridge::ERR_ARGS);
            }
            ok(&ops::Outcome::of(self.files.codex_home(&asked)))
        } else if op == ops::CHAT_SERVERS {
            let asked: ops::McpConfig = args(asked)?;
            let (exe, socket) = self.relay.as_ref().ok_or(bridge::ERR_FAILED)?;
            ok(&self.files.servers(&asked, exe, socket)?)
        } else if op == ops::CLI_VERSIONS {
            let asked: ops::Names = args(asked)?;
            if asked.names.len() > ops::MAX_NAMES || !asked.names.iter().all(|n| ops::is_command_name(n)) {
                return Err(bridge::ERR_ARGS);
            }
            let login = self.login(false);
            let dirs = self.search(&login);
            let found = asked
                .names
                .into_iter()
                .filter_map(|name| Some((login::find(&name, &dirs)?, name)))
                .map(|(file, name)| (name, file))
                .collect();
            ok(&ops::Versions {
                versions: crate::extra::versions(
                    found,
                    &self.environment(&login),
                    crate::extra::VERSION_LIMIT,
                ),
            })
        } else if op == ops::MACHINE_DIAG {
            let _: ops::Nothing = args(asked)?;
            let login = self.login(false);
            let dirs = self.search(&login);
            let git = login::find("git", &dirs).and_then(|git| {
                crate::extra::version(&git, &self.environment(&login), crate::extra::VERSION_LIMIT)
            });
            ok(&ops::Diag {
                login: login.is_some(),
                path: dirs.iter().map(|dir| shown(dir)).collect(),
                git,
                kernel: std::fs::read_to_string("/proc/sys/kernel/osrelease")
                    .unwrap_or_default()
                    .trim()
                    .to_string(),
                arch: std::env::consts::ARCH.to_string(),
            })
        } else if op == ops::QUESTIONS_STATUS || op == ops::QUESTIONS_PREVIEW || op == ops::QUESTIONS_APPLY {
            self.questions(op, asked)
        } else if op == ops::ACCOUNT_MARKS {
            let _: ops::Nothing = args(asked)?;
            let (dirs, _) = self.agents_place();
            ok(&vults_agents::accounts::marks(&dirs))
        } else if op == ops::AGY_CARD {
            let asked: ops::AgyCard = args(asked)?;
            if asked.command.len() > vults_protocol::MAX_FIELD_LEN || asked.cwd.len() > 4096 {
                return Err(bridge::ERR_ARGS);
            }
            ok(&ops::Card {
                card: vults_agents::agy_card(&self.home, &asked.command, &asked.cwd),
            })
        } else if op == ops::SESSION_NAME {
            let asked: ops::SessionName = args(asked)?;
            if asked.agent != "claude" {
                return Err(bridge::ERR_ARGS);
            }
            let (dirs, _) = self.agents_place();
            match vults_agents::rename::claude_rename(&dirs, &asked.session, &asked.name) {
                Ok(_) => ok(&ops::Nothing {}),
                Err(vults_agents::rename::Unwritten::Args) => Err(bridge::ERR_ARGS),
                Err(_) => Err(bridge::ERR_FAILED),
            }
        } else if op == ops::NET_LISTENS {
            let asked: ops::Ports = args(asked)?;
            if asked.ports.len() > ops::MAX_PORTS {
                return Err(bridge::ERR_ARGS);
            }
            ok(&ops::Listening {
                open: crate::extra::listening(&asked.ports, crate::extra::CONNECT_LIMIT),
            })
        } else {
            Err(bridge::ERR_UNSUPPORTED)
        }
    }

    #[cfg(unix)]
    fn prepare(&self, start: bridge::ProcStart) -> Result<crate::procs::Spawn, &'static str> {
        let plan = self.plan(&start)?;
        // The bridge's own log: what was started and where, never an argument or a variable.
        eprintln!(
            "vults-wsl: starting {} in {}",
            plan.program.display(),
            plan.cwd.display()
        );
        Ok(Box::new(move || {
            crate::procs::spawn(
                &plan.program,
                &plan.args,
                &plan.env,
                &plan.cwd,
                plan.stdin,
                plan.stderr,
            )
        }))
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    /// On Linux this is the real `/proc`: this test process runs, pid 1 is never ours to tell,
    /// and a pid no process has is gone. Elsewhere nothing can be told.
    #[test]
    fn a_process_is_told_running_gone_or_not_at_all() {
        let me = std::process::id();
        if cfg!(target_os = "linux") {
            assert!(matches!(birth(me), Some(Some(_))), "this process runs");
            assert_eq!(birth(me), birth(me), "the same start time each look");
            // Above the kernel's default pid limit: no process has it.
            assert_eq!(birth(4_194_305), Some(None));
        } else {
            assert_eq!(birth(me), None);
        }
        assert_eq!(birth(0), None);
        assert_eq!(birth(1), None, "init is not this user's agent");
    }
    use serde_json::json;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use vults_agents::install::{Preview, Status};

    struct Home {
        root: PathBuf,
        distro: Distro,
        asks: Arc<AtomicUsize>,
    }

    /// A distro whose home is a folder of its own, with a login shell that puts `tools` first
    /// in the `PATH` and says nothing else.
    fn home(name: &str) -> Home {
        let root = std::env::temp_dir().join(format!("vults-wsl-service-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let hook = root.join(".vults").join("bin").join("vults-hook");
        std::fs::create_dir_all(hook.parent().unwrap()).unwrap();
        std::fs::write(&hook, b"hook").unwrap();
        let asks = Arc::new(AtomicUsize::new(0));
        let (counted, tools) = (asks.clone(), root.join("tools"));
        let ask = move || {
            counted.fetch_add(1, Ordering::SeqCst);
            Some(HashMap::from([(
                "PATH".to_string(),
                tools.clone().into_os_string(),
            )]))
        };
        let distro = Distro::new(root.clone(), hook, ask, |_| None);
        Home { root, distro, asks }
    }

    impl Drop for Home {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }

    fn done<T: DeserializeOwned>(answer: Result<Value, &'static str>) -> T {
        let outcome: ops::Outcome<T> = serde_json::from_value(answer.unwrap()).unwrap();
        outcome.into_result().unwrap()
    }

    fn refused(answer: Result<Value, &'static str>) -> String {
        let outcome: ops::Outcome<Value> = serde_json::from_value(answer.unwrap()).unwrap();
        outcome.into_result().unwrap_err()
    }

    /// A clean start (protocol 13) takes nothing of the bridge's or the login shell's variables
    /// but the `PATH` it was found by; a plain one takes them all, as before.
    #[cfg(unix)]
    #[test]
    fn a_clean_start_inherits_nothing_but_the_path() {
        use std::os::unix::fs::PermissionsExt;
        let mut home = home("clean");
        fn environ() -> Vec<(OsString, OsString)> {
            vec![
                ("OPENAI_API_KEY".into(), "made-up".into()),
                ("CODEX_HOME".into(), "/home/ana/.codex".into()),
            ]
        }
        home.distro = std::mem::replace(
            &mut home.distro,
            Distro::new(PathBuf::new(), PathBuf::new(), || None, |_| None),
        )
        .with_environ(environ);
        let tools = home.root.join("tools");
        std::fs::create_dir_all(&tools).unwrap();
        std::fs::write(tools.join("codex"), b"#!/bin/sh\n").unwrap();
        std::fs::set_permissions(tools.join("codex"), std::fs::Permissions::from_mode(0o755)).unwrap();
        let start = |clean: bool| bridge::ProcStart {
            ch: 1,
            argv: vec!["codex".into(), "app-server".into()],
            env: vec![(
                "CODEX_HOME".into(),
                "/home/ana/.vults/codex/s1/accounts/a1".into(),
            )],
            cwd: home.root.display().to_string(),
            clean,
            ..bridge::ProcStart::default()
        };
        let names = |plan: &Plan| -> Vec<(String, String)> {
            plan.env
                .iter()
                .map(|(k, v)| (k.to_string_lossy().into_owned(), v.to_string_lossy().into_owned()))
                .collect()
        };
        let clean = home.distro.plan(&start(true)).unwrap();
        assert_eq!(clean.program, tools.join("codex"));
        assert_eq!(
            names(&clean),
            [
                ("PATH".to_string(), tools.display().to_string()),
                (
                    "CODEX_HOME".to_string(),
                    "/home/ana/.vults/codex/s1/accounts/a1".to_string()
                ),
            ]
        );
        let plain = names(&home.distro.plan(&start(false)).unwrap());
        assert!(plain.iter().any(|(k, _)| k == "OPENAI_API_KEY"), "{plain:?}");
    }

    #[test]
    fn a_clean_codex_home_is_the_apps_own_private_and_never_a_path() {
        let home = home("codex-home");
        let ask = |thread: Option<&str>, own: bool| json!({ "scope": "s0011aabb", "account": "a1", "thread": thread, "own": own });
        let at: ops::CodexHomeAt = done(home.distro.answer(ops::CODEX_HOME.name, 1, ask(None, false)));
        let root = home
            .root
            .join(".vults")
            .join("codex")
            .join("s0011aabb")
            .join("accounts")
            .join("a1");
        assert_eq!(Path::new(&at.root), root);
        assert_eq!(Path::new(&at.home), root.join("home"));
        assert!(root.join("home").is_dir());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            for dir in [
                root.join("home"),
                root.clone(),
                home.root.join(".vults").join("codex"),
            ] {
                let mode = std::fs::metadata(&dir).unwrap().permissions().mode() & 0o777;
                assert_eq!(mode, 0o700, "{}", dir.display());
            }
        }
        // A thread it never opened is lost; recorded, it is its own.
        let lost = refused(
            home.distro
                .answer(ops::CODEX_HOME.name, 1, ask(Some("t-1"), false)),
        );
        assert_eq!(lost, ops::HOME_LOST);
        let _: ops::CodexHomeAt = done(
            home.distro
                .answer(ops::CODEX_HOME.name, 1, ask(Some("t-1"), true)),
        );
        let _: ops::CodexHomeAt = done(
            home.distro
                .answer(ops::CODEX_HOME.name, 1, ask(Some("t-1"), false)),
        );
        // Nothing of a sign-in is there: the record and the empty home only.
        let mut found = Vec::new();
        let mut stack = vec![root.clone()];
        while let Some(dir) = stack.pop() {
            for entry in std::fs::read_dir(&dir).unwrap() {
                let path = entry.unwrap().path();
                if path.is_dir() {
                    stack.push(path);
                } else {
                    found.push(path);
                }
            }
        }
        assert_eq!(found, [root.join("threads").join("t-1")]);
        // A thread that would be a path is nobody's.
        let path = refused(
            home.distro
                .answer(ops::CODEX_HOME.name, 1, ask(Some("../t"), true)),
        );
        assert_eq!(path, ops::HOME_LOST);
        // A config somebody put there is never read by a clean Codex: the home is refused.
        std::fs::write(root.join("config.toml"), "model = \"x\"\n").unwrap();
        let external = refused(home.distro.answer(ops::CODEX_HOME.name, 1, ask(None, false)));
        assert_eq!(external, ops::HOME_EXTERNAL);
        for bad in [
            json!({ "scope": "../x", "account": "a1" }),
            json!({ "scope": "s1", "account": "a/b" }),
            json!({ "scope": "s1" }),
        ] {
            assert_eq!(
                home.distro.answer(ops::CODEX_HOME.name, 1, bad),
                Err(bridge::ERR_ARGS)
            );
        }
    }

    const THEIRS: &str = r#"{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"/opt/other/notify"}]}]},"statusLine":{"type":"command","command":"~/bin/my-line.sh"}}"#;

    #[test]
    fn status_preview_and_apply_are_the_installers_own_in_this_home() {
        let home = home("config");
        let config = home.root.join(".claude").join("settings.json");
        std::fs::create_dir_all(config.parent().unwrap()).unwrap();
        std::fs::write(&config, THEIRS).unwrap();
        let ask = |op: ops::Op, args: Value| home.distro.answer(op.name, op.v, args);

        let status: Status = done(ask(ops::CONFIG_STATUS, json!({ "agent": "claude" })));
        assert_eq!(Path::new(&status.config_path), config);
        assert!(status.hook_ready && !status.installed);
        assert_eq!(Path::new(&status.hook_path), home.distro.hook_exe);

        let preview: Preview = done(ask(
            ops::CONFIG_PREVIEW,
            json!({ "agent": "claude", "install": true }),
        ));
        assert!(preview.diff.contains("--agent claude PermissionRequest"));
        assert_eq!(
            std::fs::read_to_string(&config).unwrap(),
            THEIRS,
            "a preview writes nothing"
        );

        // The file changed behind the preview's back: refused, in the installer's own words.
        std::fs::write(&config, THEIRS.replace("my-line", "other-line")).unwrap();
        let stale = json!({ "agent": "claude", "install": true, "fingerprint": preview.fingerprint });
        let why = refused(ask(ops::CONFIG_APPLY, stale));
        assert!(!why.is_empty());
        assert!(std::fs::read_to_string(&config).unwrap().contains("other-line"));

        let preview: Preview = done(ask(
            ops::CONFIG_PREVIEW,
            json!({ "agent": "claude", "install": true }),
        ));
        let applied: ops::Applied = done(ask(
            ops::CONFIG_APPLY,
            json!({ "agent": "claude", "install": true, "fingerprint": preview.fingerprint }),
        ));
        assert_eq!(Path::new(&applied.path), config);
        let backup = PathBuf::from(applied.backup.unwrap());
        // Beside the config, whichever way the folder is spelled: the backup's path is the real
        // one, and a temporary folder may be given by a short name (`RUNNER~1` on CI's Windows).
        let real = |p: &Path| p.canonicalize().unwrap();
        assert_eq!(real(backup.parent().unwrap()), real(config.parent().unwrap()));
        assert!(std::fs::read_to_string(&backup).unwrap().contains("other-line"));
        let written = std::fs::read_to_string(&config).unwrap();
        assert!(written.contains("/opt/other/notify"), "{written}");
        let status: Status = done(ask(ops::CONFIG_STATUS, json!({ "agent": "claude" })));
        assert!(status.installed && !status.outdated);

        // An agent the installer does not know is the installer's refusal, not a broken request.
        assert!(refused(ask(ops::CONFIG_STATUS, json!({ "agent": "nobody" }))).contains("nobody"));
    }

    #[test]
    fn a_kind_or_a_version_it_does_not_have_is_unsupported_and_bad_arguments_are_said() {
        let home = home("codes");
        let distro = &home.distro;
        assert_eq!(distro.answer("git", 1, json!({})), Err(bridge::ERR_UNSUPPORTED));
        assert_eq!(
            distro.answer(ops::CONFIG_STATUS.name, 2, json!({ "agent": "claude" })),
            Err(bridge::ERR_UNSUPPORTED)
        );
        assert_eq!(
            distro.answer(ops::CONFIG_STATUS.name, 1, json!({})),
            Err(bridge::ERR_ARGS)
        );
        assert_eq!(
            distro.answer(
                ops::CONFIG_APPLY.name,
                1,
                json!({ "agent": "claude", "install": true })
            ),
            Err(bridge::ERR_ARGS),
            "an apply with no fingerprint is never a write"
        );
        for names in [
            json!(["../sh"]),
            json!(["a b"]),
            json!(["/bin/sh"]),
            json!("claude"),
        ] {
            assert_eq!(
                distro.answer(ops::WHICH.name, 1, json!({ "names": names })),
                Err(bridge::ERR_ARGS)
            );
        }
        assert_eq!(
            NoService.answer("which", 1, json!({})),
            Err(bridge::ERR_UNSUPPORTED)
        );
    }

    #[test]
    fn which_looks_where_the_login_shell_looks_and_asks_it_once() {
        let home = home("which");
        let tools = home.root.join("tools");
        std::fs::create_dir_all(&tools).unwrap();
        let make = |dir: &Path, name: &str| {
            std::fs::create_dir_all(dir).unwrap();
            std::fs::write(dir.join(name), b"#!/bin/sh\n").unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                std::fs::set_permissions(dir.join(name), std::fs::Permissions::from_mode(0o755)).unwrap();
            }
        };
        make(&tools, "claude");
        // Not on the shell's PATH, but where mise keeps its shims.
        let shims = home.root.join(".local").join("share").join("mise").join("shims");
        make(&shims, "agy");
        let ask = |fresh: bool| -> ops::Found {
            let args = json!({ "names": ["claude", "agy", "codex"], "fresh": fresh });
            serde_json::from_value(home.distro.answer(ops::WHICH.name, 1, args).unwrap()).unwrap()
        };
        let found = ask(false);
        assert!(found.login);
        assert_eq!(Path::new(&found.paths["claude"]), tools.join("claude"));
        assert_eq!(Path::new(&found.paths["agy"]), shims.join("agy"));
        assert!(
            !found.paths.contains_key("codex"),
            "not installed is simply not there"
        );
        assert_eq!(home.asks.load(Ordering::SeqCst), 1);
        // Kept: a second look starts no second shell, until a fresh one is asked for.
        ask(false);
        assert_eq!(home.asks.load(Ordering::SeqCst), 1);
        ask(true);
        assert_eq!(home.asks.load(Ordering::SeqCst), 2);
    }

    /// WSL puts the Windows PATH on the distro's: a launcher there, named as the command, is the
    /// Windows CLI's, and is never taken for this distro's.
    #[cfg(unix)]
    #[test]
    fn a_command_in_a_folder_of_the_windows_host_is_not_this_distros() {
        use std::os::unix::fs::PermissionsExt;
        static MOUNTS: std::sync::OnceLock<String> = std::sync::OnceLock::new();
        let root = std::env::temp_dir().join(format!("vults-wsl-service-mounts-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        // The login shell's first folder, `tools`, stands for a mounted Windows drive.
        let tools = root.join("tools");
        std::fs::create_dir_all(&tools).unwrap();
        std::fs::write(tools.join("claude"), b"#!/bin/sh\n").unwrap();
        std::fs::set_permissions(tools.join("claude"), std::fs::Permissions::from_mode(0o755)).unwrap();
        let path = tools.clone().into_os_string();
        let distro = Distro::new(
            root.clone(),
            root.join("vults-hook"),
            move || Some(HashMap::from([("PATH".to_string(), path.clone())])),
            |_| None,
        )
        .with_mounts(|| MOUNTS.get().cloned().unwrap_or_default());
        let look = || -> ops::Found {
            let args = json!({ "names": ["claude"] });
            serde_json::from_value(distro.answer(ops::WHICH.name, 1, args).unwrap()).unwrap()
        };
        assert!(
            look().paths.contains_key("claude"),
            "found while the folder is the distro's own"
        );
        MOUNTS
            .set(format!("C:\\134 {} 9p rw,aname=drvfs 0 0\n", tools.display()))
            .unwrap();
        let found = look();
        assert!(found.paths.is_empty(), "{found:?}");
        assert!(found.login);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_shell_that_does_not_answer_leaves_the_usual_folders() {
        let root = std::env::temp_dir().join(format!("vults-wsl-service-silent-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let bin = root.join(".local").join("bin");
        std::fs::create_dir_all(&bin).unwrap();
        std::fs::write(bin.join("claude"), b"#!/bin/sh\n").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(bin.join("claude"), std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        let distro = Distro::new(root.clone(), root.join("vults-hook"), || None, |_| None);
        let args = json!({ "names": ["claude"] });
        let found: ops::Found =
            serde_json::from_value(distro.answer(ops::WHICH.name, 1, args).unwrap()).unwrap();
        assert!(!found.login, "the page can say the shell was not heard");
        assert_eq!(Path::new(&found.paths["claude"]), bin.join("claude"));
        // And the agents keep their usual folders.
        let place = distro.place();
        assert_eq!(place.config_home, root.join(".config"));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn the_small_reads_of_protocol_seven() {
        let home = home("seven");
        let tools = home.root.join("tools");
        std::fs::create_dir_all(&tools).unwrap();
        let ask = |op: ops::Op, args: Value| home.distro.answer(op.name, op.v, args);

        // The diagnostic names the folders commands are looked for in, and no variable.
        let diag: ops::Diag = serde_json::from_value(ask(ops::MACHINE_DIAG, json!({})).unwrap()).unwrap();
        assert!(diag.login);
        assert_eq!(Path::new(&diag.path[0]), tools);
        assert_eq!(diag.git, None, "no git in these folders");

        // A port: only one something listens on.
        let server = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = server.local_addr().unwrap().port();
        let open: ops::Listening =
            serde_json::from_value(ask(ops::NET_LISTENS, json!({ "ports": [port] })).unwrap()).unwrap();
        assert_eq!(open.open, [port]);
        let many: Vec<u16> = (1..=ops::MAX_PORTS as u16 + 1).collect();
        assert_eq!(
            ask(ops::NET_LISTENS, json!({ "ports": many })),
            Err(bridge::ERR_ARGS)
        );

        // Versions: a name that is no bare command is refused whole; one not found says nothing.
        assert_eq!(
            ask(ops::CLI_VERSIONS, json!({ "names": ["/bin/sh"] })),
            Err(bridge::ERR_ARGS)
        );
        let none: ops::Versions =
            serde_json::from_value(ask(ops::CLI_VERSIONS, json!({ "names": ["claude"] })).unwrap()).unwrap();
        assert!(none.versions.is_empty());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let claude = tools.join("claude");
            std::fs::write(&claude, "#!/bin/sh\necho \"9.9.9 (fixture $1)\"\n").unwrap();
            std::fs::set_permissions(&claude, std::fs::Permissions::from_mode(0o755)).unwrap();
            let said: ops::Versions = serde_json::from_value(
                ask(ops::CLI_VERSIONS, json!({ "names": ["claude", "codex"] })).unwrap(),
            )
            .unwrap();
            assert_eq!(
                said.versions.into_iter().collect::<Vec<_>>(),
                [("claude".to_string(), "9.9.9 (fixture --version)".to_string())]
            );
        }

        // The servers of a chat: with no relay socket there is nothing to name.
        let config = json!({ "key": "c7", "servers": [{ "name": "vults-zeca", "token": "abc123" }] });
        assert_eq!(ask(ops::CHAT_SERVERS, config.clone()), Err(bridge::ERR_FAILED));
        let exe = home.root.join("bin").join("vults-wsl");
        let socket = home.root.join("run").join("vults-relay.sock");
        let with_relay = Distro::new(home.root.clone(), home.root.join("vults-hook"), || None, |_| None)
            .with_own(home.root.join("own"))
            .with_relay(exe.clone(), socket);
        let servers: ops::McpServers =
            serde_json::from_value(with_relay.answer(ops::CHAT_SERVERS.name, 1, config).unwrap()).unwrap();
        let file = home.root.join("own").join("chat").join("c7").join("mcp.json");
        assert_eq!(Path::new(&servers.path), file);
        assert_eq!(servers.servers.len(), 1);
        let server = &servers.servers[0];
        assert_eq!(server.name, "vults-zeca");
        assert_eq!(Path::new(&server.command), exe);
        assert_eq!(server.args[0], crate::relay::ARG);
        assert_eq!(Path::new(&server.args[1]), file);
        assert_eq!(server.args[2], "vults-zeca");
        assert!(
            !server.args.iter().any(|arg| arg.contains("abc123")),
            "the word is in the file, on no command line"
        );
        assert!(std::fs::read_to_string(&file).unwrap().contains("abc123"));
        // And the relay reads its socket and its word back from that file.
        #[cfg(unix)]
        {
            let named = crate::relay::named(&file, "vults-zeca").unwrap();
            assert_eq!(named[1], (crate::relay::TOKEN_ENV, "abc123".into()));
            assert!(crate::relay::named(&file, "another").is_none());
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o666)).unwrap();
            assert!(
                crate::relay::named(&file, "vults-zeca").is_none(),
                "a file others may write is not the bridge's"
            );
        }
    }

    #[test]
    fn the_login_shells_folders_move_an_agents_config() {
        let root = std::env::temp_dir().join(format!("vults-wsl-service-dirs-{}", std::process::id()));
        let moved = root.join("elsewhere");
        let said = moved.clone();
        let ask = move || {
            Some(HashMap::from([(
                "CLAUDE_CONFIG_DIR".to_string(),
                said.clone().into_os_string(),
            )]))
        };
        let distro = Distro::new(root.clone(), root.join("vults-hook"), ask, |_| None);
        let status: Status = done(distro.answer(ops::CONFIG_STATUS.name, 1, json!({ "agent": "claude" })));
        assert_eq!(Path::new(&status.config_path), moved.join("settings.json"));
    }
}
