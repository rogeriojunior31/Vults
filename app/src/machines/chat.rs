//! The chat in a WSL distro (docs/dev/wsl.md, section E): a conversation whose folder is inside
//! a distro runs its CLI there, started by that distro's bridge, instead of running this
//! computer's CLI against the folder's network path.
//!
//! Three things make that work, all here:
//! * [`DistroLauncher`], what `vults-chat` starts the CLI with: the command the driver built
//!   becomes a `proc.start` for the bridge, by the program's bare name (the distro finds it on
//!   its login shell's `PATH`), with the folder as the distro names it;
//! * the app's own files in the distro ([`attach`], [`mcp_config`], [`forget`]): what the user
//!   attached is copied into `~/.vults/inbox/<conversation>/` there, and the MCP config naming
//!   the bridge's relay is written in `~/.vults/chat/<conversation>/`;
//! * what a distro has ([`engines`]): which CLIs, asked of its bridge.
//!
//! Nothing here answers a permission: a distro CLI's cards cross the stream as its standard
//! output and reach the same `Approver` as this computer's.

use std::future::Future;
use std::path::{Path, PathBuf};
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use tauri::{AppHandle, Manager};
use vults_agents::codex_runtime::Unfit;
use vults_chat::launch::{
    Exit, Home, HomeAsk, HomeError, Launcher, Os, Pipes, Process, Published, Running, Stdin, Stdout,
};
use vults_core::MachineId;
use vults_ipc::bridge::{Child, Processes, Start, StartError};
use vults_protocol::bridge::ops;

use super::agents::{Unreachable, call, reach};
use super::workspace::{self, Place};

/// Time for the bridge to say a process runs: the first start in a distro asks its login shell,
/// which has five seconds of its own.
const START_WAIT: Duration = Duration::from_secs(30);
/// One piece of a file.
const PUT_WAIT: Duration = Duration::from_secs(30);

/// The distro runs as many of the app's processes as its bridge takes.
pub const TOO_MANY: &str = "This WSL distro already runs as many chat processes as Vults starts there at once. Stop one, then try again.";
/// The conversation's folder is not in the distro (deleted, renamed).
pub const NO_FOLDER: &str = "This conversation's folder is no longer there in its WSL distro.";
/// An attachment did not reach the distro.
pub const NOT_COPIED: &str =
    "A file could not be copied into the WSL distro, so nothing was sent. Try again.";
/// A turn's CLI ended because its distro did.
pub const DISTRO_GONE: &str = "The WSL distro stopped while this turn was running.";
/// The script a terminal of the distro runs could not be written there.
pub const NOT_PREPARED: &str = "The command could not be prepared in the WSL distro. Try again.";
/// A specialist's tools could not be offered to its CLI in the distro.
pub const TOOLS_NOT_PREPARED: &str =
    "The specialist's tools could not be prepared in the WSL distro, so nothing was sent. Try again.";

/// Every sentence of this module the user may read, for the test that keeps the UI's catalogs
/// whole.
#[cfg(test)]
pub const SENTENCES: [&str; 6] = [
    TOO_MANY,
    NO_FOLDER,
    NOT_COPIED,
    DISTRO_GONE,
    NOT_PREPARED,
    TOOLS_NOT_PREPARED,
];

type Reach = Arc<dyn Fn() -> Result<Processes, Unreachable> + Send + Sync>;
type Ask = Arc<dyn Fn() -> Result<vults_ipc::bridge::Requests, Unreachable> + Send + Sync>;
type Kept = Arc<dyn Fn() -> Option<super::relay::Words> + Send + Sync>;

/// Starts a chat's CLIs in one distro. It holds no handle of a bridge: each start asks for the
/// one being served then, so a conversation outlives its distro's bridge being started again.
#[derive(Clone)]
pub struct DistroLauncher {
    machine: MachineId,
    reach: Reach,
    /// The bridge's requests, for a clean Codex's home and a specialist's tools there.
    ask: Ask,
    /// The relay's words, for a specialist's tools.
    words: Kept,
}

impl std::fmt::Debug for DistroLauncher {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("DistroLauncher")
            .field("machine", &self.machine)
            .finish_non_exhaustive()
    }
}

impl DistroLauncher {
    pub fn new(app: &AppHandle, machine: MachineId) -> Self {
        let (app, of) = (app.clone(), machine.clone());
        let (asking, at) = (app.clone(), machine.clone());
        let words = app.clone();
        Self {
            machine,
            reach: Arc::new(move || processes(&app, &of)),
            ask: Arc::new(move || reach(&asking, &at)),
            words: Arc::new(move || {
                words
                    .try_state::<super::page::Machines>()
                    .map(|machines| machines.bridges().words().clone())
            }),
        }
    }

    #[cfg(test)]
    pub(super) fn with(
        machine: MachineId,
        reach: impl Fn() -> Result<Processes, Unreachable> + Send + Sync + 'static,
    ) -> Self {
        Self {
            machine,
            reach: Arc::new(reach),
            ask: Arc::new(|| Err(Unreachable::NotConnected)),
            words: Arc::new(|| None),
        }
    }

    /// [`Self::with`], with the bridge's requests and the relay's words a test holds.
    #[cfg(all(test, windows))]
    pub(super) fn asking(
        mut self,
        requests: vults_ipc::bridge::Requests,
        words: super::relay::Words,
    ) -> Self {
        self.ask = Arc::new(move || Ok(requests.clone()));
        self.words = Arc::new(move || Some(words.clone()));
        self
    }
}

/// A specialist's tools of one turn in the distro: the relay's word and the folder of its config
/// there, both gone with the turn.
struct ToolsKept {
    words: super::relay::Words,
    token: String,
    requests: vults_ipc::bridge::Requests,
    key: String,
}

impl Drop for ToolsKept {
    fn drop(&mut self) {
        self.words.take(&self.token);
        let (requests, key) = (self.requests.clone(), std::mem::take(&mut self.key));
        if let Ok(runtime) = tokio::runtime::Handle::try_current() {
            runtime.spawn(async move {
                let own = ops::Own {
                    area: ops::Area::Chat,
                    key,
                };
                let _: Result<ops::Nothing, _> =
                    call(&requests, ops::OWN_CLEAR, &own, super::agents::CALL_TIMEOUT).await;
            });
        }
    }
}

/// What a bridge answered for a clean Codex's home, held to the place the app asked for: the
/// app's own folder for that scope and account, with its `home` inside.
pub fn home_of(asked: &ops::CodexHome, at: ops::CodexHomeAt) -> Option<vults_chat::launch::Home> {
    let tail = format!("/codex/{}/accounts/{}", asked.scope, asked.account);
    let fits = ops::is_distro_path(&at.root)
        && at.root.ends_with(&tail)
        && at.home == format!("{}/home", at.root)
        && !at.root.split('/').any(|part| part == "..");
    fits.then(|| vults_chat::launch::Home {
        root: PathBuf::from(at.root),
        home: PathBuf::from(at.home),
    })
}

/// The handle to start processes in `machine` with, when it may be asked now.
fn processes(app: &AppHandle, machine: &MachineId) -> Result<Processes, Unreachable> {
    // The same checks as a request's: the Lab on, the bridge connected in this app's protocol.
    reach(app, machine)?;
    app.try_state::<super::page::Machines>()
        .and_then(|machines| machines.bridges().processes(machine))
        .ok_or(Unreachable::NotConnected)
}

/// What the bridge is asked to start for `command`: its program by the name the driver gave,
/// each argument whole, the variables the command sets or removes and nothing else of this
/// computer's environment, and its folder, which must already be a path of the distro.
pub fn start_of(command: &tokio::process::Command, pipes: Pipes) -> Result<Start, String> {
    let command = command.as_std();
    let text = |part: &std::ffi::OsStr| {
        part.to_str()
            .map(str::to_owned)
            .ok_or_else(|| "A part of the command is not text.".to_string())
    };
    let mut argv = vec![text(command.get_program())?];
    for arg in command.get_args() {
        argv.push(text(arg)?);
    }
    let (mut env, mut unset) = (Vec::new(), Vec::new());
    for (name, value) in command.get_envs() {
        match value {
            Some(value) => env.push((text(name)?, text(value)?)),
            None => unset.push(text(name)?),
        }
    }
    let cwd = command
        .get_current_dir()
        .map(|dir| text(dir.as_os_str()))
        .transpose()?
        .filter(|dir| ops::is_distro_path(dir))
        .ok_or_else(|| NO_FOLDER.to_string())?;
    Ok(Start {
        argv,
        env,
        unset,
        cwd,
        stdin: pipes.stdin,
        stderr: pipes.stderr,
        // The command's `env_clear` cannot be read back from it: the driver says so in `pipes`.
        clean: pipes.clean,
    })
}

impl Launcher for DistroLauncher {
    fn os(&self) -> Os {
        Os::Linux
    }

    fn is_local(&self) -> bool {
        false
    }

    fn command(&self, program: &str) -> tokio::process::Command {
        // The bare name: the bridge looks for it on the distro's login shell's `PATH`. None of
        // this computer's environment goes with it.
        tokio::process::Command::new(program)
    }

    fn start<'a>(
        &'a self,
        command: &'a mut tokio::process::Command,
        pipes: Pipes,
    ) -> Pin<Box<dyn Future<Output = std::io::Result<Running>> + Send + 'a>> {
        Box::pin(async move {
            let start = start_of(command, pipes).map_err(std::io::Error::other)?;
            let processes = (self.reach)().map_err(|why| std::io::Error::other(workspace::sentence(why)))?;
            let mut child = processes.start(start, START_WAIT).await.map_err(start_error)?;
            let stdin = child.stdin.take().map(Stdin::new);
            let stdout = child.stdout.take().map(Stdout::new);
            let stderr = child.stderr.take().map(Stdout::new);
            tracing::info!(machine = %self.machine, pid = child.pid(), "chat CLI started in the distro");
            Ok(Running::new(Box::new(InDistro(child)), stdin, stdout, stderr))
        })
    }

    /// Made by the bridge under the app's own folder in the distro (`codex.home`); the sign-in
    /// is no part of it: the driver hands it to the CLI on its input.
    fn codex_home<'a>(
        &'a self,
        ask: HomeAsk,
    ) -> Pin<Box<dyn Future<Output = Result<Home, HomeError>> + Send + 'a>> {
        Box::pin(async move {
            let said = |why: Unreachable| HomeError::Said(workspace::sentence(why).to_string());
            let requests = (self.ask)().map_err(said)?;
            let asked = ops::CodexHome {
                scope: ask.scope,
                account: ask.account,
                thread: ask.thread,
                own: ask.own,
            };
            let answer: ops::Outcome<ops::CodexHomeAt> =
                call(&requests, ops::CODEX_HOME, &asked, super::agents::CALL_TIMEOUT)
                    .await
                    .map_err(said)?;
            match answer.into_result() {
                Ok(at) => home_of(&asked, at).ok_or(HomeError::Unfit(Unfit::Failed)),
                Err(word) if word == ops::HOME_EXTERNAL => Err(HomeError::Unfit(Unfit::External)),
                Err(word) if word == ops::HOME_LOST => Err(HomeError::Unfit(Unfit::Lost)),
                Err(_) => Err(HomeError::Unfit(Unfit::Failed)),
            }
        })
    }

    /// The specialist's tools through the bridge's relay (docs/dev/wsl.md, E13): a word of this
    /// turn's, kept with the service it reaches, and an MCP config in the distro that names the
    /// relay under that word. Both go when the turn ends.
    fn tool_service<'a>(
        &'a self,
        service: &'a Path,
        _config: &'a Path,
        own: Option<&'a Path>,
    ) -> Pin<Box<dyn Future<Output = Result<Published, String>> + Send + 'a>> {
        Box::pin(async move {
            let requests = (self.ask)().map_err(|why| workspace::sentence(why).to_string())?;
            let words = (self.words)().ok_or(TOOLS_NOT_PREPARED)?;
            // Zeca's own word, as the app gave it for the config his CLI reads there (X11c):
            // never read back from the distro, so nothing there can choose whom it serves.
            let zeca = own.and_then(|own| words.written(&self.machine, own));
            let token = words
                .give_tools(super::relay::Tools {
                    machine: self.machine.clone(),
                    service: service.to_path_buf(),
                })
                .ok_or(TOOLS_NOT_PREPARED)?;
            // A folder of this turn's own: two specialists' turns never share a config. Named by a
            // hash, so no part of the word is in a path.
            let key = {
                use sha2::Digest as _;
                let hash = format!("{:x}", sha2::Sha256::digest(token.as_bytes()));
                format!("t{}", &hash[..16])
            };
            let kept = ToolsKept {
                words,
                token: token.clone(),
                requests: requests.clone(),
                key: key.clone(),
            };
            let asked = tools_config(key, token, zeca);
            let done: ops::McpServers =
                call(&requests, ops::CHAT_SERVERS, &asked, super::agents::CALL_TIMEOUT)
                    .await
                    .map_err(|_| TOOLS_NOT_PREPARED.to_string())?;
            let servers = specialist_servers(done.servers, asked.servers.len() > 1);
            if !servers.iter().any(|s| s.name == SPECIALIST) || !ops::is_distro_path(&done.path) {
                return Err(TOOLS_NOT_PREPARED.into());
            }
            Ok(Published::new(
                PathBuf::from(done.path),
                servers,
                Some(Box::new(kept)),
            ))
        })
    }
}

/// The specialist's server, as its CLI is told it.
const SPECIALIST: &str = "vults-specialist";

/// The config a turn's tools are written in: the host's server under the turn's word and, for
/// Zeca's CLI, his own beside it under his conversation's word (X11c).
fn tools_config(key: String, token: String, zeca: Option<String>) -> ops::McpConfig {
    let mut servers = vec![ops::McpServer {
        name: SPECIALIST.into(),
        token,
    }];
    servers.extend(zeca.map(|token| ops::McpServer {
        name: crate::mcp::NAME.into(),
        token,
    }));
    ops::McpConfig { key, servers }
}

/// What a bridge answered, held to the specialist's own server (and Zeca's, when `zeca`: he
/// asked for both) run by an absolute file of the distro, as for Zeca's ([`servers_of`]).
fn specialist_servers(servers: Vec<ops::McpCommand>, zeca: bool) -> Vec<vults_agents::driver::McpServer> {
    servers
        .into_iter()
        .filter(|server| {
            (server.name == SPECIALIST || (zeca && server.name == crate::mcp::NAME))
                && ops::is_distro_path(&server.command)
        })
        .map(|server| vults_agents::driver::McpServer {
            name: server.name,
            command: server.command,
            args: server.args,
        })
        .collect()
}

/// Why a start gave no process, as the driver reads it: `NotFound` is "the CLI isn't installed"
/// in its own words; anything else carries its sentence.
fn start_error(why: StartError) -> std::io::Error {
    let said = |sentence: &str| std::io::Error::other(sentence.to_string());
    match why {
        StartError::NotFound => std::io::ErrorKind::NotFound.into(),
        StartError::Gone => said(workspace::sentence(Unreachable::Gone)),
        StartError::Outdated => said(workspace::sentence(Unreachable::Outdated)),
        StartError::TimedOut => said(workspace::sentence(Unreachable::TimedOut)),
        StartError::Limit => said(TOO_MANY),
        StartError::Cwd => said(NO_FOLDER),
        StartError::Failed(_) => said(workspace::sentence(Unreachable::Failed)),
    }
}

/// A CLI running in a distro. Dropping it stops it there, with what it started.
struct InDistro(Child);

impl Process for InDistro {
    fn id(&self) -> Option<u32> {
        // Its number is the distro's: no process of this computer.
        None
    }

    fn wait(&mut self) -> Pin<Box<dyn Future<Output = std::io::Result<Exit>> + Send + '_>> {
        Box::pin(async move {
            match self.0.wait().await {
                vults_ipc::bridge::Exit::Code(code) => Ok(Exit { code: Some(code) }),
                vults_ipc::bridge::Exit::Signal(_) => Ok(Exit { code: None }),
                vults_ipc::bridge::Exit::Gone => Err(std::io::Error::other(DISTRO_GONE)),
            }
        })
    }

    fn start_kill(&mut self) {
        self.0.stop();
    }
}

/// Where a conversation's CLI runs, from its folder as this computer names it: the launcher of
/// the folder's distro and the folder as that distro names it, or none for a folder of this
/// computer (and for every folder with the Lab off). An error is the sentence for a distro that
/// cannot be asked now: the turn then does not run, rather than run this computer's CLI against
/// the distro's files.
pub async fn machine_of(app: &AppHandle, folder: &Path) -> Result<Option<(MachineId, String)>, String> {
    let Some(spelled) = folder.to_str() else {
        return Ok(None);
    };
    if !workspace::in_a_distro(app, None, spelled) {
        return Ok(None);
    }
    match workspace::place(app, None, spelled).await? {
        Place::Local(_) => Ok(None),
        Place::Distro(distro) => Ok(Some((distro.machine, distro.path))),
    }
}

/// [`machine_of`], as what a conversation is given.
pub fn launch(app: &AppHandle, machine: &MachineId, dir: &str) -> (Arc<dyn Launcher>, PathBuf) {
    (
        Arc::new(DistroLauncher::new(app, machine.clone())),
        PathBuf::from(dir),
    )
}

/// The folder of a conversation's own files in a distro: by its saved id, or one shared name
/// for a conversation that is not saved (cleared before each use).
pub fn key(conversation: Option<i64>) -> String {
    match conversation {
        Some(id) => format!("c{id}"),
        None => "unsaved".into(),
    }
}

/// A name a file may have in the distro: the one it has here, without what a path would read.
fn file_name(path: &Path) -> String {
    let name: String = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default()
        .chars()
        .map(|c| {
            if c == '/' || c == '\\' || c.is_control() {
                '_'
            } else {
                c
            }
        })
        .collect();
    let mut name: String = name.chars().take(200).collect();
    if name.is_empty() || name == "." || name == ".." {
        name = "file".into();
    }
    name
}

/// Copies `files` (this computer's inbox copies) into the conversation's inbox in the distro, a
/// piece at a time, and gives each one's path there, in order. A copy that fails fails the
/// whole: a turn never goes with half of what the user attached.
pub async fn attach(
    app: &AppHandle,
    machine: &MachineId,
    key: &str,
    files: &[PathBuf],
) -> Result<Vec<PathBuf>, String> {
    if files.is_empty() {
        return Ok(Vec::new());
    }
    let requests = reach(app, machine).map_err(|why| workspace::sentence(why).to_string())?;
    copy(&requests, key, files).await
}

/// [`attach`], with the bridge's handle in hand.
pub async fn copy(
    requests: &vults_ipc::bridge::Requests,
    key: &str,
    files: &[PathBuf],
) -> Result<Vec<PathBuf>, String> {
    use tokio::io::AsyncReadExt;
    let mut there = Vec::new();
    let mut names: Vec<String> = Vec::new();
    for (index, file) in files.iter().enumerate() {
        // Two attachments of one name stay two files.
        let mut name = file_name(file);
        if names.contains(&name) {
            name = format!("{index}-{name}");
        }
        names.push(name.clone());
        let mut from = tokio::fs::File::open(file)
            .await
            .map_err(|_| NOT_COPIED.to_string())?;
        let mut at = 0u64;
        let mut piece = vec![0u8; ops::MAX_PUT];
        let mut path = None;
        loop {
            // A whole piece when the file has one: a short read is not the end.
            let mut filled = 0;
            while filled < piece.len() {
                match from.read(&mut piece[filled..]).await {
                    Ok(0) => break,
                    Ok(n) => filled += n,
                    Err(_) => return Err(NOT_COPIED.into()),
                }
            }
            // The first piece is sent even when empty: an empty file is still a file.
            if filled == 0 && at > 0 {
                break;
            }
            let put = ops::Put {
                area: ops::Area::Inbox,
                key: key.to_string(),
                name: name.clone(),
                at,
                data: vults_protocol::bridge::base64::to_text(&piece[..filled]),
            };
            let done: ops::PutDone = call(requests, ops::OWN_PUT, &put, PUT_WAIT)
                .await
                .map_err(|_| NOT_COPIED.to_string())?;
            at += filled as u64;
            if done.size != at {
                return Err(NOT_COPIED.into());
            }
            path = Some(done.path);
            if filled < piece.len() {
                break;
            }
        }
        there.push(PathBuf::from(path.ok_or(NOT_COPIED)?));
    }
    Ok(there)
}

/// The MCP config a conversation's Claude Code reads in the distro: Zeca's server, as the
/// bridge's relay under a word the app keeps with the conversation. None when the distro has no
/// relay (an older bridge) or could not write it: the conversation then runs without Zeca's own
/// tools, as it does on this computer when that file cannot be written.
pub async fn mcp_config(
    app: &AppHandle,
    machine: &MachineId,
    conversation: Option<i64>,
    folder: &Path,
) -> Option<PathBuf> {
    let requests = reach(app, machine).ok()?;
    let machines = app.try_state::<super::page::Machines>()?;
    let words = machines.bridges().words();
    let token = words.give(super::relay::Served {
        machine: machine.clone(),
        conversation,
        folder: folder.to_path_buf(),
    })?;
    let asked = ops::McpConfig {
        key: key(conversation),
        servers: vec![ops::McpServer {
            name: crate::mcp::NAME.into(),
            token: token.clone(),
        }],
    };
    let done: ops::PutDone = call(&requests, ops::CHAT_MCP, &asked, super::agents::CALL_TIMEOUT)
        .await
        .ok()?;
    let path = PathBuf::from(done.path);
    words.wrote(machine, &path, &token);
    Some(path)
}

/// [`mcp_config`], for an engine that is told its MCP servers one by one (Codex, the ACP
/// agents): the same file in the distro, and Zeca's server as the command that runs the bridge's
/// relay from that file. The word stays in the file, which only the distro's user reads: it is
/// on no command line. None as for [`mcp_config`], and with a bridge that lacks the kind.
pub async fn mcp_servers(
    app: &AppHandle,
    machine: &MachineId,
    conversation: Option<i64>,
    folder: &Path,
) -> Option<(PathBuf, Vec<vults_agents::driver::McpServer>)> {
    let requests = reach(app, machine).ok()?;
    let machines = app.try_state::<super::page::Machines>()?;
    let words = machines.bridges().words();
    let token = words.give(super::relay::Served {
        machine: machine.clone(),
        conversation,
        folder: folder.to_path_buf(),
    })?;
    let asked = ops::McpConfig {
        key: key(conversation),
        servers: vec![ops::McpServer {
            name: crate::mcp::NAME.into(),
            token: token.clone(),
        }],
    };
    let done: ops::McpServers = call(&requests, ops::CHAT_SERVERS, &asked, super::agents::CALL_TIMEOUT)
        .await
        .ok()?;
    let path = PathBuf::from(&done.path);
    words.wrote(machine, &path, &token);
    Some((path, servers_of(done)))
}

/// What the bridge answered, as the servers a driver is given. Only Zeca's own, by the name the
/// app asked for, run by an absolute file of the distro: anything else a bridge may say is left
/// out.
pub fn servers_of(done: ops::McpServers) -> Vec<vults_agents::driver::McpServer> {
    done.servers
        .into_iter()
        .filter(|server| server.name == crate::mcp::NAME && ops::is_distro_path(&server.command))
        .map(|server| vults_agents::driver::McpServer {
            name: server.name,
            command: server.command,
            args: server.args,
        })
        .collect()
}

/// The Claude Code skills a conversation in `folder` (a folder of a distro, as this computer
/// names it) can run there: the distro user's own and the folder's, read by its bridge
/// (docs/dev/wsl.md, D14). Names and descriptions only. An error is the sentence for a distro
/// that cannot be asked now.
pub async fn skills(app: &AppHandle, folder: &str) -> Result<Vec<vults_agents::skills::Skill>, String> {
    let Place::Distro(distro) = workspace::place(app, None, folder).await? else {
        return Ok(Vec::new());
    };
    let requests = reach(app, &distro.machine).map_err(|why| workspace::sentence(why).to_string())?;
    let asked = ops::Folder { cwd: distro.path };
    let found: ops::Skills = call(&requests, ops::SKILLS_LIST, &asked, super::agents::CALL_TIMEOUT)
        .await
        .map_err(|why| workspace::sentence(why).to_string())?;
    Ok(skills_of(found))
}

/// What a bridge answered, held to what this computer's own read keeps: a name the CLI takes,
/// the first of a name, a bounded description, at most as many.
pub fn skills_of(found: ops::Skills) -> Vec<vults_agents::skills::Skill> {
    use vults_agents::skills::{MAX_ABOUT, MAX_SKILLS, Skill, is_name};
    let mut kept: Vec<Skill> = Vec::new();
    for skill in found.skills {
        if !is_name(&skill.name) || kept.iter().any(|k| k.name == skill.name) {
            continue;
        }
        let about = skill.about.chars().take(MAX_ABOUT).collect();
        kept.push(Skill { about, ..skill });
    }
    kept.sort_by(|a, b| a.name.cmp(&b.name));
    kept.truncate(MAX_SKILLS);
    kept
}

/// A conversation is deleted: its files in the distro go with it, when the distro can be asked
/// now, and its relay word in any case. Best effort: a distro that is off keeps them.
pub async fn forget(app: &AppHandle, folder: &str, conversation: i64) {
    if let Some(machines) = app.try_state::<super::page::Machines>() {
        machines.bridges().words().forget(conversation);
    }
    let Ok(Some((machine, _))) = machine_of(app, Path::new(folder)).await else {
        return;
    };
    let Ok(requests) = reach(app, &machine) else {
        return;
    };
    for area in [ops::Area::Inbox, ops::Area::Chat] {
        let own = ops::Own {
            area,
            key: key(Some(conversation)),
        };
        let _: Result<ops::Nothing, _> =
            call(&requests, ops::OWN_CLEAR, &own, super::agents::CALL_TIMEOUT).await;
    }
}

/// Clears the shared folder of a conversation that is not saved, before its attachments go in.
pub async fn clear_unsaved(app: &AppHandle, machine: &MachineId) {
    let Ok(requests) = reach(app, machine) else {
        return;
    };
    let own = ops::Own {
        area: ops::Area::Inbox,
        key: key(None),
    };
    let _: Result<ops::Nothing, _> = call(&requests, ops::OWN_CLEAR, &own, super::agents::CALL_TIMEOUT).await;
}

/// The shell script a terminal of the distro runs for `line`: in `dir` (the distro's own path;
/// none for the user's home), the line shown, then the line run by the user's login shell, as
/// their own terminal there would run it (so a tool mise or nvm installed is found), and that
/// shell again so the window stays. The line and the folder are quoted values in the file,
/// never part of a command line. None for a line or a folder a script could not hold whole.
pub fn terminal_script(dir: Option<&str>, line: &str) -> Option<String> {
    let plain = |s: &str| !s.trim().is_empty() && !s.chars().any(char::is_control);
    if !plain(line) || dir.is_some_and(|dir| !plain(dir) || !dir.starts_with('/')) {
        return None;
    }
    // In single quotes nothing is read; a single quote itself is closed, escaped and reopened.
    let quoted = |s: &str| format!("'{}'", s.replace('\'', "'\\''"));
    let mut script = String::from("#!/bin/sh\n");
    if let Some(dir) = dir {
        script.push_str(&format!("cd -- {} || exit 1\n", quoted(dir)));
    }
    script.push_str(&format!("line={}\n", quoted(line)));
    script.push_str("printf '$ %s\\n\\n' \"$line\"\n");
    script.push_str("shell=\"${SHELL:-/bin/sh}\"\n");
    // Two commands for the login shell, a line each: sh, bash, zsh and fish read that alike.
    script.push_str("exec \"$shell\" -l -i -c \"$line\nexec \\\"$shell\\\" -i\"\n");
    Some(script)
}

/// Opens a terminal of `machine`'s distro running `line` in `dir` (the distro's own path; none
/// for the user's home there). Only for a line the user was shown and clicked: a project action
/// they wrote, or an engine's own sign-in.
pub async fn run_in_terminal(
    app: &AppHandle,
    machine: &MachineId,
    dir: Option<&str>,
    line: &str,
) -> Result<(), String> {
    use std::hash::{Hash, Hasher};
    let distro = machine.distro().ok_or("Nothing to run.")?;
    let script = terminal_script(dir, line).ok_or("Nothing to run.")?;
    let requests = reach(app, machine).map_err(|why| workspace::sentence(why).to_string())?;
    // One file per script: the same action again writes the same file, and two terminals never
    // share one that changes under them.
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    script.hash(&mut hasher);
    let put = ops::Put {
        area: ops::Area::Chat,
        key: "terminal".into(),
        name: format!("run-{:016x}.sh", hasher.finish()),
        at: 0,
        data: vults_protocol::bridge::base64::to_text(script.as_bytes()),
    };
    let done: ops::PutDone = call(&requests, ops::OWN_PUT, &put, PUT_WAIT)
        .await
        .map_err(|_| NOT_PREPARED.to_string())?;
    vults_platform::terminal::run_in_distro(distro, &done.path)
}

/// The CLIs of every agent a distro has, by the command each is found by (`claude`, `agy`,
/// `cursor-agent`…): the chat's engines and those its status lists. Asked with the login shell's `PATH`.
pub async fn engines(app: &AppHandle, machine: &MachineId) -> Result<Vec<String>, String> {
    let requests = reach(app, machine).map_err(|why| workspace::sentence(why).to_string())?;
    let mut names: Vec<String> = Vec::new();
    for agent in &vults_agents::registry::ALL {
        if !names.iter().any(|name| name == agent.command) {
            names.push(agent.command.to_string());
        }
    }
    let asked = ops::Which { names, fresh: false };
    let found: ops::Found = call(&requests, ops::WHICH, &asked, super::agents::CALL_TIMEOUT)
        .await
        .map_err(|why| workspace::sentence(why).to_string())?;
    Ok(found.paths.into_keys().collect())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn a_distros_skills_are_held_to_what_this_computers_read_keeps() {
        let skill = |name: &str, about: &str| ops::Skill {
            name: name.into(),
            about: about.into(),
            command: false,
        };
        let kept = skills_of(ops::Skills {
            skills: vec![
                skill("review", "The distro's"),
                skill("deploy", &"d".repeat(500)),
                skill("review", "a second of a name"),
                skill("Bad Name", "a name the CLI could not take"),
                skill("../x", "nor a path"),
            ],
        });
        let names: Vec<_> = kept.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, ["deploy", "review"]);
        assert_eq!(kept[1].about, "The distro's");
        assert_eq!(kept[0].about.chars().count(), vults_agents::skills::MAX_ABOUT);
    }

    #[test]
    fn a_drivers_command_becomes_a_start_with_its_parts_whole_and_nothing_of_this_computer() {
        let launcher = DistroLauncher::with(MachineId::wsl("Ubuntu").unwrap(), || {
            Err(Unreachable::NotConnected)
        });
        assert_eq!(launcher.os(), Os::Linux);
        assert!(!launcher.is_local());
        let mut command = launcher.command("claude");
        command
            .args([
                "-p",
                "--append-system-prompt",
                "two words\nand a line; $(not run)",
            ])
            .env("VULTS_ZECA", "1")
            .env_remove("DISPLAY")
            .current_dir("/home/ana/my site");
        let start = start_of(&command, Pipes::IN_ERR).unwrap();
        assert_eq!(
            start,
            Start {
                // The bare name: no `.cmd`, no path of this computer.
                argv: vec![
                    "claude".into(),
                    "-p".into(),
                    "--append-system-prompt".into(),
                    "two words\nand a line; $(not run)".into()
                ],
                env: vec![("VULTS_ZECA".into(), "1".into())],
                unset: vec!["DISPLAY".into()],
                cwd: "/home/ana/my site".into(),
                stdin: true,
                stderr: true,
                clean: false,
            }
        );
        assert!(!start_of(&command, Pipes::NONE).unwrap().stdin);
        // A clean start says so to the bridge: nothing of the distro's variables but its PATH.
        assert!(start_of(&command, Pipes::IN_CLEAN).unwrap().clean);
        // A folder that is not the distro's own path is never sent: not this computer's, not the
        // network path, not a missing one.
        for dir in [r"C:\Users\ana\site", r"\\wsl.localhost\Ubuntu\home\ana", "site"] {
            let mut command = launcher.command("claude");
            command.current_dir(dir);
            assert_eq!(start_of(&command, Pipes::IN).unwrap_err(), NO_FOLDER, "{dir}");
        }
        assert_eq!(
            start_of(&launcher.command("claude"), Pipes::IN).unwrap_err(),
            NO_FOLDER
        );
    }

    #[tokio::test]
    async fn a_distro_that_cannot_be_asked_fails_the_start_with_its_sentence() {
        for (why, sentence) in [
            (Unreachable::LabOff, workspace::sentence(Unreachable::LabOff)),
            (
                Unreachable::NotConnected,
                workspace::sentence(Unreachable::NotConnected),
            ),
            (Unreachable::Outdated, workspace::sentence(Unreachable::Outdated)),
        ] {
            let launcher = DistroLauncher::with(MachineId::wsl("Ubuntu").unwrap(), move || Err(why));
            let mut command = launcher.command("claude");
            command.current_dir("/home/ana");
            let error = launcher.start(&mut command, Pipes::IN).await.unwrap_err();
            assert_eq!(error.to_string(), sentence);
        }
    }

    #[test]
    fn why_nothing_started_is_the_drivers_not_installed_or_a_sentence() {
        assert_eq!(
            start_error(StartError::NotFound).kind(),
            std::io::ErrorKind::NotFound
        );
        for (why, sentence) in [
            (StartError::Limit, TOO_MANY),
            (StartError::Cwd, NO_FOLDER),
            (StartError::Gone, workspace::sentence(Unreachable::Gone)),
            (StartError::TimedOut, workspace::sentence(Unreachable::TimedOut)),
            (StartError::Outdated, workspace::sentence(Unreachable::Outdated)),
            (
                StartError::Failed("x".into()),
                workspace::sentence(Unreachable::Failed),
            ),
        ] {
            let error = start_error(why);
            assert_ne!(error.kind(), std::io::ErrorKind::NotFound);
            assert_eq!(error.to_string(), sentence);
        }
    }

    #[test]
    fn a_conversations_files_have_a_folder_of_their_own_and_names_that_are_no_path() {
        assert_eq!(key(Some(7)), "c7");
        assert_eq!(key(None), "unsaved");
        assert!(ops::is_own_key(&key(Some(i64::MAX))) && ops::is_own_key(&key(None)));
        for (path, name) in [
            ("/tmp/inbox/17-shot one.png", "17-shot one.png"),
            ("/tmp/inbox/notes.txt", "notes.txt"),
        ] {
            assert_eq!(file_name(Path::new(path)), name);
        }
        assert_eq!(file_name(Path::new("")), "file");
        let long = file_name(Path::new(&"n".repeat(400)));
        assert!(ops::is_file_name(&long) && long.len() == 200);
    }

    #[test]
    fn a_terminals_script_holds_the_line_and_the_folder_as_values_nothing_reads() {
        let script = terminal_script(Some("/home/ana/my site"), "npm test -- --watch").unwrap();
        assert_eq!(
            script,
            "#!/bin/sh\ncd -- '/home/ana/my site' || exit 1\nline='npm test -- --watch'\nprintf '$ %s\\n\\n' \"$line\"\nshell=\"${SHELL:-/bin/sh}\"\nexec \"$shell\" -l -i -c \"$line\nexec \\\"$shell\\\" -i\"\n"
        );
        // Whatever the line or the folder holds stays inside its quotes.
        let odd = terminal_script(Some("/home/o'brien/$(x)"), "echo 'a b'; echo \"$HOME\" `id`").unwrap();
        assert!(
            odd.contains("cd -- '/home/o'\\''brien/$(x)' || exit 1\n"),
            "{odd}"
        );
        assert!(
            odd.contains("line='echo '\\''a b'\\''; echo \"$HOME\" `id`'\n"),
            "{odd}"
        );
        // No folder: the user's home, as the terminal starts there.
        let home = terminal_script(None, "claude auth login").unwrap();
        assert!(!home.contains("cd --") && home.contains("line='claude auth login'\n"));
        for (dir, line) in [
            (Some("/home/ana"), ""),
            (Some("/home/ana"), "  "),
            (Some("/home/ana"), "a\nb"),
            (Some("site"), "ls"),
            (Some(r"C:\site"), "ls"),
            (Some("/home/a\nb"), "ls"),
        ] {
            assert_eq!(terminal_script(dir, line), None, "{dir:?} {line:?}");
        }
    }

    #[test]
    fn only_zecas_own_relay_by_an_absolute_file_is_handed_to_a_driver() {
        let server = |name: &str, command: &str| ops::McpCommand {
            name: name.into(),
            command: command.into(),
            args: vec![
                "--mcp-relay".into(),
                "/home/ana/.vults/chat/c7/mcp.json".into(),
                name.into(),
            ],
        };
        let done = ops::McpServers {
            path: "/home/ana/.vults/chat/c7/mcp.json".into(),
            servers: vec![
                server(crate::mcp::NAME, "/home/ana/.vults/bin/vults-wsl"),
                // Whatever else a bridge may answer is not started by anybody.
                server("another", "/home/ana/.vults/bin/vults-wsl"),
                server(crate::mcp::NAME, "vults-wsl"),
                server(crate::mcp::NAME, "C:\\Windows\\system32\\cmd.exe"),
            ],
        };
        let servers = servers_of(done);
        assert_eq!(servers.len(), 1);
        assert_eq!(servers[0].name, crate::mcp::NAME);
        assert_eq!(servers[0].command, "/home/ana/.vults/bin/vults-wsl");
        assert_eq!(servers[0].args[0], "--mcp-relay");
    }

    #[test]
    fn a_clean_codex_home_is_held_to_the_place_the_app_asked_for() {
        let asked = ops::CodexHome {
            scope: "s0011aabb".into(),
            account: "a1".into(),
            thread: None,
            own: false,
        };
        let at = |root: &str, home: &str| ops::CodexHomeAt {
            root: root.into(),
            home: home.into(),
        };
        let root = "/home/ana/.vults/codex/s0011aabb/accounts/a1";
        let home = home_of(&asked, at(root, &format!("{root}/home"))).unwrap();
        assert_eq!(home.root, PathBuf::from(root));
        assert_eq!(home.home, PathBuf::from(format!("{root}/home")));
        for (root, home) in [
            // Another account's, another place, a home elsewhere, a way out, this computer's.
            (
                "/home/ana/.vults/codex/s0011aabb/accounts/a2",
                "/home/ana/.vults/codex/s0011aabb/accounts/a2/home",
            ),
            ("/home/ana/.codex", "/home/ana/.codex/home"),
            (root, "/home/ana"),
            (
                "/home/ana/../../codex/s0011aabb/accounts/a1",
                "/home/ana/../../codex/s0011aabb/accounts/a1/home",
            ),
            (
                r"C:\codex\s0011aabb\accounts\a1",
                r"C:\codex\s0011aabb\accounts\a1\home",
            ),
        ] {
            assert_eq!(home_of(&asked, at(root, home)), None, "{root}");
        }
    }

    #[test]
    fn only_the_specialists_own_relay_by_an_absolute_file_is_handed_to_its_cli() {
        let server = |name: &str, command: &str| ops::McpCommand {
            name: name.into(),
            command: command.into(),
            args: vec![
                "--mcp-relay".into(),
                "/home/ana/.vults/chat/t1/mcp.json".into(),
                name.into(),
            ],
        };
        let answered = || {
            vec![
                server(SPECIALIST, "/home/ana/.vults/bin/vults-wsl"),
                server(crate::mcp::NAME, "/home/ana/.vults/bin/vults-wsl"),
                server(SPECIALIST, "vults-wsl"),
            ]
        };
        let kept = specialist_servers(answered(), false);
        assert_eq!(kept.len(), 1);
        assert_eq!(kept[0].name, SPECIALIST);
        assert_eq!(kept[0].command, "/home/ana/.vults/bin/vults-wsl");
        // Zeca's turn asked for his own beside it (X11c): both, and still nothing else.
        let both = specialist_servers(answered(), true);
        let names: Vec<&str> = both.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, [SPECIALIST, crate::mcp::NAME]);
    }

    #[test]
    fn zecas_turn_names_his_own_server_beside_the_hosts_each_under_its_own_word() {
        let alone = tools_config("t1".into(), "aa".into(), None);
        assert_eq!(alone.servers.len(), 1);
        assert_eq!(
            (alone.servers[0].name.as_str(), alone.servers[0].token.as_str()),
            (SPECIALIST, "aa")
        );
        let both = tools_config("t1".into(), "aa".into(), Some("bb".into()));
        let named: Vec<(&str, &str)> = both
            .servers
            .iter()
            .map(|s| (s.name.as_str(), s.token.as_str()))
            .collect();
        assert_eq!(named, [(SPECIALIST, "aa"), (crate::mcp::NAME, "bb")]);
        assert_eq!(both.key, "t1");
    }

    #[tokio::test]
    async fn a_distro_that_cannot_be_asked_gives_no_home_and_no_tools() {
        let launcher = DistroLauncher::with(MachineId::wsl("Ubuntu").unwrap(), || {
            Err(Unreachable::NotConnected)
        });
        let ask = HomeAsk {
            scope: "s1".into(),
            account: "a1".into(),
            thread: None,
            own: false,
        };
        assert_eq!(
            launcher.codex_home(ask).await,
            Err(HomeError::Said(
                workspace::sentence(Unreachable::NotConnected).to_string()
            ))
        );
        let refused = launcher
            .tool_service(Path::new("/run/tools.sock"), Path::new("/run/tools.json"), None)
            .await
            .unwrap_err();
        assert_eq!(refused, workspace::sentence(Unreachable::NotConnected));
    }

    #[test]
    fn every_sentence_is_in_the_uis_catalogs() {
        let table = include_str!("../../../ui/src/machine-errors.ts");
        for sentence in SENTENCES {
            assert!(
                table.contains(sentence),
                "missing in machine-errors.ts: {sentence}"
            );
        }
    }
}
