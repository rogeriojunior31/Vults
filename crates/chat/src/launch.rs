//! Where a chat's CLI runs (docs/dev/wsl.md, E1). A driver builds the command its CLI takes and
//! hands it to a [`Launcher`]: "start this program with these arguments, this environment and
//! this folder; give me its standard streams and a way to end it". On this computer that is
//! [`Local`], which does what the drivers always did. The app gives a conversation whose folder
//! is inside a WSL distro a launcher that starts the same command there, through the distro's
//! bridge (same shape as [`crate::Approver`]: this crate asks, the app wires).
//!
//! What a driver chooses by operating system (how a CLI is found, where a long prompt goes) it
//! chooses by [`Launcher::os`]: the machine the CLI runs on, never the one this was built for.

use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::Arc;
use std::task::{Context, Poll};

use tokio::io::{AsyncRead, AsyncWrite, ReadBuf};
use tokio::process::Command;

/// The operating system a CLI runs on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Os {
    Windows,
    Linux,
    Mac,
}

impl Os {
    /// This computer's.
    pub const fn host() -> Self {
        if cfg!(windows) {
            Self::Windows
        } else if cfg!(target_os = "macos") {
            Self::Mac
        } else {
            Self::Linux
        }
    }
}

/// Which of a process's standard streams its driver uses, beside its output.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Pipes {
    /// It is written to; else it reads the end at once.
    pub stdin: bool,
    /// Its standard error is read; else it is dropped where the process runs.
    pub stderr: bool,
    /// It starts with only the variables its command sets, beside the `PATH` that machine
    /// finds programs by: nothing of where it starts is inherited (a clean Codex). On this
    /// computer the command's own `env_clear` already holds it.
    pub clean: bool,
}

impl Pipes {
    pub const IN: Self = Self {
        stdin: true,
        stderr: false,
        clean: false,
    };
    pub const IN_ERR: Self = Self {
        stdin: true,
        stderr: true,
        clean: false,
    };
    pub const NONE: Self = Self {
        stdin: false,
        stderr: false,
        clean: false,
    };
    /// [`Self::IN`], with nothing inherited.
    pub const IN_CLEAN: Self = Self {
        stdin: true,
        stderr: false,
        clean: true,
    };
}

/// A clean Codex's own home, as asked of a machine that is not this computer
/// ([`Launcher::codex_home`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HomeAsk {
    /// Whose home: one name per place the app keeps one (Zeca's chat, each specialist).
    pub scope: String,
    /// The sign-in's identity (account and user, hashed): one home per login.
    pub account: String,
    /// A thread to check is this home's, or with `own` to record as its own first.
    pub thread: Option<String>,
    pub own: bool,
}

/// Where that home is, as its machine names it: `CODEX_HOME`, and the folder `HOME` points at.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Home {
    pub root: PathBuf,
    pub home: PathBuf,
}

/// Why no home was given.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HomeError {
    /// The home itself is not fit ([`vults_agents::codex_runtime`]).
    Unfit(vults_agents::codex_runtime::Unfit),
    /// The machine could not be asked: its sentence.
    Said(String),
}

/// A specialist's tools of one turn, as a CLI on the launcher's machine reaches them: the MCP
/// config it reads, the servers that file names (for a CLI told them one by one), and whatever
/// keeps them reachable, released with this.
pub struct Published {
    pub config: PathBuf,
    pub servers: Vec<vults_agents::driver::McpServer>,
    _keep: Option<Box<dyn std::any::Any + Send + Sync>>,
}

impl Published {
    pub fn new(
        config: PathBuf,
        servers: Vec<vults_agents::driver::McpServer>,
        keep: Option<Box<dyn std::any::Any + Send + Sync>>,
    ) -> Self {
        Self {
            config,
            servers,
            _keep: keep,
        }
    }
}

impl std::fmt::Debug for Published {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Published")
            .field("config", &self.config)
            .field("servers", &self.servers)
            .finish_non_exhaustive()
    }
}

/// What a process reads.
pub struct Stdin(Box<dyn AsyncWrite + Send + Sync + Unpin>);

/// What a process wrote, on one of its streams.
pub struct Stdout(Box<dyn AsyncRead + Send + Sync + Unpin>);

impl Stdin {
    pub fn new(stream: impl AsyncWrite + Send + Sync + Unpin + 'static) -> Self {
        Self(Box::new(stream))
    }
}

impl Stdout {
    pub fn new(stream: impl AsyncRead + Send + Sync + Unpin + 'static) -> Self {
        Self(Box::new(stream))
    }
}

impl std::fmt::Debug for Stdin {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Stdin")
    }
}

impl std::fmt::Debug for Stdout {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Stdout")
    }
}

impl AsyncWrite for Stdin {
    fn poll_write(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &[u8],
    ) -> Poll<std::io::Result<usize>> {
        Pin::new(&mut *self.0).poll_write(cx, buf)
    }

    fn poll_flush(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<std::io::Result<()>> {
        Pin::new(&mut *self.0).poll_flush(cx)
    }

    fn poll_shutdown(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<std::io::Result<()>> {
        Pin::new(&mut *self.0).poll_shutdown(cx)
    }
}

impl AsyncRead for Stdout {
    fn poll_read(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<std::io::Result<()>> {
        Pin::new(&mut *self.0).poll_read(cx, buf)
    }
}

/// How a process ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Exit {
    /// Its exit code; none when a signal ended it, or when where it ran is gone.
    pub code: Option<i32>,
}

impl Exit {
    pub fn success(self) -> bool {
        self.code == Some(0)
    }
}

impl std::fmt::Display for Exit {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self.code {
            Some(code) => write!(f, "exit code {code}"),
            None => f.write_str("a signal"),
        }
    }
}

/// A started process, as its launcher keeps it. Dropping it ends the process and what it
/// started.
pub trait Process: Send + Sync {
    /// Its process id when it is a process of this computer: what a signal here can name.
    fn id(&self) -> Option<u32>;
    /// Resolves once it exited. Safe to drop mid-wait and ask again.
    fn wait(&mut self) -> Pin<Box<dyn Future<Output = std::io::Result<Exit>> + Send + '_>>;
    /// Asks for its end, without waiting for it.
    fn start_kill(&mut self);
}

/// A CLI a launcher started. Dropping it ends the CLI and what it started, here as in a distro.
pub struct Running {
    pub stdin: Option<Stdin>,
    pub stdout: Option<Stdout>,
    pub stderr: Option<Stdout>,
    process: Box<dyn Process>,
}

impl std::fmt::Debug for Running {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Running")
            .field("id", &self.process.id())
            .finish_non_exhaustive()
    }
}

impl Running {
    pub fn new(
        process: Box<dyn Process>,
        stdin: Option<Stdin>,
        stdout: Option<Stdout>,
        stderr: Option<Stdout>,
    ) -> Self {
        Self {
            stdin,
            stdout,
            stderr,
            process,
        }
    }

    /// A child of the app, already started with the standard streams its command asked for.
    pub(crate) fn local(mut child: crate::OwnedChild) -> Self {
        let stdin = child.stdin.take().map(Stdin::new);
        let stdout = child.stdout.take().map(Stdout::new);
        let stderr = child.stderr.take().map(Stdout::new);
        Self::new(Box::new(Child(child)), stdin, stdout, stderr)
    }

    /// Its process id on this computer; none for one that runs elsewhere.
    pub fn id(&self) -> Option<u32> {
        self.process.id()
    }

    pub async fn wait(&mut self) -> std::io::Result<Exit> {
        self.process.wait().await
    }

    pub fn start_kill(&mut self) {
        self.process.start_kill();
    }

    /// Ends it and waits until it is gone.
    pub async fn kill(&mut self) -> std::io::Result<()> {
        self.process.start_kill();
        self.process.wait().await.map(|_| ())
    }
}

/// Starts a chat's CLIs on one machine.
pub trait Launcher: Send + Sync + std::fmt::Debug {
    /// The operating system the CLI runs on.
    fn os(&self) -> Os;

    /// Whether that is this computer: its files are the ones this process reads.
    fn is_local(&self) -> bool {
        true
    }

    /// A command for `program` (`claude`, `codex`…) as that machine finds it, with the
    /// environment the user's terminal gives it there. The driver adds its arguments, its own
    /// variables and the working folder; no standard stream is set on it.
    fn command(&self, program: &str) -> Command;

    /// Starts it. `ErrorKind::NotFound` when the program is not installed there.
    fn start<'a>(
        &'a self,
        command: &'a mut Command,
        pipes: Pipes,
    ) -> Pin<Box<dyn Future<Output = std::io::Result<Running>> + Send + 'a>>;

    /// A clean Codex's own home on that machine, made private there, with `ask.thread` checked
    /// (or recorded) as its own. This computer's is made by the driver itself, in the app's data
    /// folder: none here.
    fn codex_home<'a>(
        &'a self,
        _ask: HomeAsk,
    ) -> Pin<Box<dyn Future<Output = Result<Home, HomeError>> + Send + 'a>> {
        Box::pin(async {
            Err(HomeError::Said(
                "A clean Codex runs on this computer only.".into(),
            ))
        })
    }

    /// A specialist's tool service of one turn (`service`: its socket or pipe on this computer,
    /// `config`: the MCP config naming it here), made reachable from a CLI on that machine.
    /// `own` is the config Zeca's CLI already reads there (X11c): its servers are named beside
    /// the host's in the published one, since a CLI is given one config per turn. On this
    /// computer, the config as it is: the caller joins `own` into it itself.
    fn tool_service<'a>(
        &'a self,
        _service: &'a std::path::Path,
        config: &'a std::path::Path,
        _own: Option<&'a std::path::Path>,
    ) -> Pin<Box<dyn Future<Output = Result<Published, String>> + Send + 'a>> {
        let published = Published::new(config.to_path_buf(), Vec::new(), None);
        Box::pin(async move { Ok(published) })
    }
}

/// This computer: the CLI is a child of the app.
#[derive(Debug, Clone, Copy, Default)]
pub struct Local;

/// This computer's launcher, shared.
pub fn local() -> Arc<dyn Launcher> {
    Arc::new(Local)
}

impl Launcher for Local {
    fn os(&self) -> Os {
        Os::host()
    }

    fn command(&self, program: &str) -> Command {
        let mut command = crate::process::command(program);
        // The folders the user's terminal gives it (`CODEX_HOME`…), when the app was started
        // without.
        command.envs(vults_agents::shell_env());
        command
    }

    fn start<'a>(
        &'a self,
        command: &'a mut Command,
        pipes: Pipes,
    ) -> Pin<Box<dyn Future<Output = std::io::Result<Running>> + Send + 'a>> {
        use std::process::Stdio;
        let piped = |on| if on { Stdio::piped() } else { Stdio::null() };
        let started = crate::spawn_owned(
            crate::dies_with_app(command)
                .stdin(piped(pipes.stdin))
                .stdout(Stdio::piped())
                .stderr(piped(pipes.stderr)),
        )
        .map(Running::local);
        Box::pin(async move { started })
    }
}

/// A child of the app.
struct Child(crate::OwnedChild);

impl Process for Child {
    fn id(&self) -> Option<u32> {
        self.0.id()
    }

    fn wait(&mut self) -> Pin<Box<dyn Future<Output = std::io::Result<Exit>> + Send + '_>> {
        Box::pin(async move {
            let status = self.0.wait().await?;
            Ok(Exit { code: status.code() })
        })
    }

    fn start_kill(&mut self) {
        let _ = self.0.start_kill();
    }
}

/// Where an agent stands on a machine a launcher reaches: found, version, signed in.
#[path = "probe.rs"]
pub mod probe;

/// A launcher for tests: it starts nothing, records the command it was handed and plays a
/// script for the process.
#[cfg(test)]
pub(crate) mod fake {
    use super::*;
    use std::sync::Mutex;
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, DuplexStream};

    /// What a driver asked a launcher to start.
    #[derive(Debug, Clone, PartialEq)]
    pub(crate) struct Asked {
        pub program: String,
        pub args: Vec<String>,
        /// Variables set (`Some`) or removed (`None`), as the command names them.
        pub env: Vec<(String, Option<String>)>,
        pub cwd: Option<String>,
        pub pipes: Pipes,
    }

    impl Asked {
        pub(crate) fn has(&self, pair: [&str; 2]) -> bool {
            self.args.windows(2).any(|w| w == pair)
        }

        pub(crate) fn var(&self, name: &str) -> Option<&str> {
            self.env
                .iter()
                .find(|(key, _)| key == name)
                .and_then(|(_, value)| value.as_deref())
        }
    }

    /// What the fake process does with each line it reads: the lines it writes back.
    pub(crate) type Script = Arc<dyn Fn(&str) -> Vec<String> + Send + Sync>;

    pub(crate) struct Fake {
        pub os: Os,
        pub local: bool,
        pub asked: Mutex<Vec<Asked>>,
        /// Written before anything is read.
        pub greeting: Vec<String>,
        pub script: Script,
        /// Whether the program is there at all.
        pub installed: bool,
        /// How many processes were ended by a kill or a drop.
        pub killed: Arc<std::sync::atomic::AtomicUsize>,
        /// The clean Codex homes asked for, in order.
        pub homes: Mutex<Vec<HomeAsk>>,
        /// The specialist tool services published, by their service path.
        pub published: Mutex<Vec<PathBuf>>,
        /// The config each publish was asked to name beside the host's (Zeca's own), in order.
        pub beside: Mutex<Vec<Option<PathBuf>>>,
    }

    impl std::fmt::Debug for Fake {
        fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.debug_struct("Fake")
                .field("os", &self.os)
                .finish_non_exhaustive()
        }
    }

    impl Fake {
        /// A machine of `os` that is not this computer, whose process answers by `script`.
        pub(crate) fn remote(
            os: Os,
            script: impl Fn(&str) -> Vec<String> + Send + Sync + 'static,
        ) -> Arc<Self> {
            Arc::new(Self {
                os,
                local: false,
                asked: Mutex::default(),
                greeting: Vec::new(),
                script: Arc::new(script),
                installed: true,
                killed: Arc::default(),
                homes: Mutex::default(),
                published: Mutex::default(),
                beside: Mutex::default(),
            })
        }

        pub(crate) fn asked(&self) -> Vec<Asked> {
            self.asked.lock().unwrap().clone()
        }
    }

    struct Played {
        ended: tokio::sync::watch::Receiver<bool>,
        kill: Option<tokio::sync::oneshot::Sender<()>>,
        killed: Arc<std::sync::atomic::AtomicUsize>,
    }

    impl Process for Played {
        fn id(&self) -> Option<u32> {
            None
        }

        fn wait(&mut self) -> Pin<Box<dyn Future<Output = std::io::Result<Exit>> + Send + '_>> {
            Box::pin(async move {
                while !*self.ended.borrow_and_update() {
                    if self.ended.changed().await.is_err() {
                        break;
                    }
                }
                Ok(Exit { code: Some(0) })
            })
        }

        fn start_kill(&mut self) {
            if let Some(kill) = self.kill.take() {
                self.killed.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                let _ = kill.send(());
            }
        }
    }

    impl Drop for Played {
        fn drop(&mut self) {
            if !*self.ended.borrow() {
                self.start_kill();
            }
        }
    }

    impl Launcher for Fake {
        fn os(&self) -> Os {
            self.os
        }

        fn is_local(&self) -> bool {
            self.local
        }

        fn command(&self, program: &str) -> Command {
            Command::new(program)
        }

        /// A home of the distro's, under the app's own folder there.
        fn codex_home<'a>(
            &'a self,
            ask: HomeAsk,
        ) -> Pin<Box<dyn Future<Output = Result<Home, HomeError>> + Send + 'a>> {
            let root = PathBuf::from(format!(
                "/home/ana/.vults/codex/{}/accounts/{}",
                ask.scope, ask.account
            ));
            self.homes.lock().unwrap().push(ask);
            let home = root.join("home");
            Box::pin(async move { Ok(Home { root, home }) })
        }

        /// The relay's config in the distro, naming the specialist's server, and Zeca's beside
        /// it when `own` is given.
        fn tool_service<'a>(
            &'a self,
            service: &'a std::path::Path,
            _config: &'a std::path::Path,
            own: Option<&'a std::path::Path>,
        ) -> Pin<Box<dyn Future<Output = Result<Published, String>> + Send + 'a>> {
            self.published.lock().unwrap().push(service.to_path_buf());
            self.beside
                .lock()
                .unwrap()
                .push(own.map(std::path::Path::to_path_buf));
            let config = PathBuf::from("/home/ana/.vults/chat/s1/mcp.json");
            let server = |name: &str| vults_agents::driver::McpServer {
                name: name.into(),
                command: "/home/ana/.vults/bin/vults-wsl".into(),
                args: vec![
                    "--mcp-relay".into(),
                    "/home/ana/.vults/chat/s1/mcp.json".into(),
                    name.into(),
                ],
            };
            let mut servers = vec![server("vults-specialist")];
            if own.is_some() {
                servers.push(server("vults-zeca"));
            }
            Box::pin(async move { Ok(Published::new(config, servers, None)) })
        }

        fn start<'a>(
            &'a self,
            command: &'a mut Command,
            pipes: Pipes,
        ) -> Pin<Box<dyn Future<Output = std::io::Result<Running>> + Send + 'a>> {
            let std = command.as_std();
            let text = |s: &std::ffi::OsStr| s.to_string_lossy().into_owned();
            self.asked.lock().unwrap().push(Asked {
                program: text(std.get_program()),
                args: std.get_args().map(text).collect(),
                env: std.get_envs().map(|(k, v)| (text(k), v.map(text))).collect(),
                cwd: std.get_current_dir().map(|dir| text(dir.as_os_str())),
                pipes,
            });
            if !self.installed {
                return Box::pin(async { Err(std::io::ErrorKind::NotFound.into()) });
            }
            let (to_process, from_driver) = tokio::io::duplex(1024 * 1024);
            let (mut to_driver, from_process) = tokio::io::duplex(1024 * 1024);
            let (ended, has_ended) = tokio::sync::watch::channel(false);
            let (kill, mut killed) = tokio::sync::oneshot::channel();
            let (script, greeting) = (self.script.clone(), self.greeting.clone());
            tokio::spawn(async move {
                let play = async {
                    for line in greeting {
                        let _ = to_driver.write_all(format!("{line}\n").as_bytes()).await;
                    }
                    let mut lines = BufReader::new(from_driver).lines();
                    while let Ok(Some(line)) = lines.next_line().await {
                        for answer in script(&line) {
                            if answer == "<exit>" {
                                return;
                            }
                            let _ = to_driver.write_all(format!("{answer}\n").as_bytes()).await;
                        }
                    }
                };
                tokio::select! {
                    () = play => {}
                    _ = &mut killed => {}
                }
                let _ = ended.send(true);
            });
            let stdin: Option<DuplexStream> = pipes.stdin.then_some(to_process);
            let running = Running::new(
                Box::new(Played {
                    ended: has_ended,
                    kill: Some(kill),
                    killed: self.killed.clone(),
                }),
                stdin.map(Stdin::new),
                Some(Stdout::new(from_process)),
                pipes.stderr.then(|| Stdout::new(tokio::io::empty())),
            );
            Box::pin(async move { Ok(running) })
        }
    }
}
