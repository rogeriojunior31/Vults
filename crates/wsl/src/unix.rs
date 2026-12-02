//! The bridge's sockets and what it knows about its distro. Not run anywhere before CI and the
//! spike's distro: on Windows this file is only type-checked for Linux.
//!
//! Which path an agent's hook looks at depends on that agent's environment (`XDG_RUNTIME_DIR`,
//! `TMPDIR`), which a process started by `wsl.exe` may not share (docs/dev/wsl.md, Q1). So the
//! bridge listens on every path a hook may compute, each under the same rules as the app's own
//! socket on Linux: a private folder of this user, a `0600` socket, a live server never
//! displaced, a peer of the same user.

use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::time::Duration;

use tokio::net::{UnixListener, UnixStream};
use tokio::sync::mpsc;
use vults_protocol::bridge::{self, Hello};

use crate::{Accepted, Listener};

/// The runtime folder WSLg gives a distro's user, where `XDG_RUNTIME_DIR` points on some setups.
const WSLG_RUNTIME_DIR: &str = "/mnt/wslg/runtime-dir";

/// A socket this process bound, by its file's identity: only that file is removed at the end.
#[derive(Debug)]
struct Bound {
    path: PathBuf,
    dev: u64,
    ino: u64,
}

/// The hook connections of every socket bound, as one [`Listener`].
#[derive(Debug)]
pub struct Sockets {
    accepted: mpsc::Receiver<UnixStream>,
    /// The relay socket's connections, each with who opened it; none when it could not be bound.
    relayed: Option<mpsc::Receiver<(UnixStream, Option<crate::Asking>)>>,
}

/// What [`listen`] bound and what it left alone.
#[derive(Debug, Default)]
pub struct Paths {
    bound: Vec<Bound>,
    busy: Vec<PathBuf>,
    /// The relay socket, beside the first hook socket bound.
    relay: Option<Bound>,
}

impl Listener for Sockets {
    type Conn = UnixStream;

    async fn accept(&mut self) -> Option<Accepted<UnixStream>> {
        let Some(relayed) = &mut self.relayed else {
            return self.accepted.recv().await.map(Accepted::Hook);
        };
        tokio::select! {
            hook = self.accepted.recv() => hook.map(Accepted::Hook),
            Some((relay, asking)) = relayed.recv() => Some(Accepted::Relay(relay, asking)),
        }
    }
}

impl Paths {
    pub fn bound(&self) -> Vec<String> {
        self.bound.iter().map(|b| b.path.display().to_string()).collect()
    }

    /// Candidates another server answers on (a Vults for Linux running in the distro, or a
    /// bridge that has not noticed its app is gone yet).
    pub fn busy(&self) -> Vec<String> {
        self.busy.iter().map(|p| p.display().to_string()).collect()
    }

    /// The relay socket: where `vults-wsl --mcp-relay` connects.
    pub fn relay(&self) -> Option<PathBuf> {
        self.relay.as_ref().map(|bound| bound.path.clone())
    }

    /// Removes the sockets bound, unless the file at a path is no longer the one bound there.
    pub fn remove(&self) {
        for bound in self.bound.iter().chain(&self.relay) {
            if std::fs::metadata(&bound.path).is_ok_and(|m| m.dev() == bound.dev && m.ino() == bound.ino) {
                let _ = std::fs::remove_file(&bound.path);
            }
        }
    }
}

/// Every path a hook of this user may look for the socket at, from this process's environment
/// and the folders a login session would have. The second list is the temporary-folder fallback,
/// whose per-user folder this process may create; a runtime folder is never created here.
fn candidates(uid: u32) -> (Vec<PathBuf>, Vec<PathBuf>) {
    // A debug bridge under test listens in the folder it is given and nowhere else, so a test
    // never takes the socket this computer's real agents look for.
    #[cfg(debug_assertions)]
    if let Some(dir) = std::env::var_os("VULTS_WSL_TEST_RUNTIME_DIR").map(PathBuf::from)
        && dir.is_absolute()
    {
        return (bridge::socket_candidates(&[dir], &[], uid), Vec::new());
    }
    let mut runtime: Vec<PathBuf> = Vec::new();
    if let Some(dir) = std::env::var_os("XDG_RUNTIME_DIR").map(PathBuf::from)
        && dir.is_absolute()
    {
        runtime.push(dir);
    }
    runtime.push(PathBuf::from(format!("/run/user/{uid}")));
    runtime.push(PathBuf::from(WSLG_RUNTIME_DIR));
    let tmp = [std::env::temp_dir(), PathBuf::from("/tmp")];
    (
        bridge::socket_candidates(&runtime, &[], uid),
        bridge::socket_candidates(&[], &tmp, uid),
    )
}

/// Every hook socket a bridge of this user may have bound, in the order it binds them: the relay
/// socket is beside the first one bound (`vults-wsl --questions-mcp` looks there).
pub fn hook_sockets() -> Vec<PathBuf> {
    let (mut all, in_tmp) = candidates(vults_peer::current_uid());
    all.extend(in_tmp);
    all
}

/// What the kernel and `/proc` say of the process at the other end of a relay connection: the
/// bridge's own executable, and the agent above it past system shells (`vults_peer`'s proof, the
/// one the app makes on its own computer), and whether that agent is this bridge's own child.
/// None when any of it cannot be read.
#[cfg(target_os = "linux")]
fn asking(stream: &UnixStream) -> Option<crate::Asking> {
    let proof = vults_peer::requester::Requester::socket(stream)?;
    let process = |p: vults_peer::requester::Process| bridge::Process {
        pid: p.pid,
        started: p.started,
    };
    Some(crate::Asking {
        asker: bridge::Asker {
            relay: process(proof.relay()),
            client: process(proof.client()),
        },
        launched: proof.launched_by(std::process::id()),
        current: Box::new(move || proof.is_current()),
    })
}

#[cfg(not(target_os = "linux"))]
fn asking(_stream: &UnixStream) -> Option<crate::Asking> {
    None
}

/// Binds every candidate that can be bound and starts accepting on each. Inside a runtime.
pub fn listen() -> (Sockets, Paths) {
    let (in_runtime, in_tmp) = candidates(vults_peer::current_uid());
    listen_on(&in_runtime, &in_tmp)
}

/// `in_tmp` are the paths whose folder this process may create.
fn listen_on(in_runtime: &[PathBuf], in_tmp: &[PathBuf]) -> (Sockets, Paths) {
    let (accepting, accepted) = mpsc::channel(vults_protocol::limits::MAX_CONNECTIONS);
    let mut paths = Paths::default();
    // Two names of one folder (a bind mount) are one socket.
    let mut folders: Vec<(u64, u64)> = Vec::new();
    let all = in_runtime
        .iter()
        .map(|path| (path, false))
        .chain(in_tmp.iter().map(|path| (path, true)));
    for (path, may_create) in all {
        let Some(dir) = path.parent() else { continue };
        if may_create {
            let _ = std::fs::DirBuilder::new().mode(0o700).create(dir);
        }
        // The hook refuses a socket in a folder that is not private, so there is no use in one.
        if !vults_peer::is_private_dir(dir) {
            continue;
        }
        let Ok(folder) = std::fs::metadata(dir).map(|m| (m.dev(), m.ino())) else {
            continue;
        };
        if folders.contains(&folder) {
            continue;
        }
        folders.push(folder);
        match bind(path) {
            Ok((listener, bound)) => {
                paths.bound.push(bound);
                tokio::spawn(accept(listener, accepting.clone(), |stream| stream));
            }
            Err(Busy::Yes) => paths.busy.push(path.clone()),
            Err(Busy::No) => {}
        }
    }
    // The relay socket, in the folder of the first hook socket: the same private folder, the
    // same same-user check on each connection.
    let mut relayed = None;
    if let Some(path) = paths
        .bound
        .first()
        .map(|first| first.path.with_file_name(crate::relay::SOCKET_NAME))
        && let Ok((listener, bound)) = bind(&path)
    {
        let (accepting, accepted) = mpsc::channel(bridge::MAX_RELAYS);
        // Read at once, while the process that connected is surely the one there.
        tokio::spawn(accept(listener, accepting, |stream| {
            let asking = asking(&stream);
            (stream, asking)
        }));
        paths.relay = Some(bound);
        relayed = Some(accepted);
    }
    (Sockets { accepted, relayed }, paths)
}

enum Busy {
    Yes,
    No,
}

fn bind(path: &Path) -> Result<(UnixListener, Bound), Busy> {
    // A live server keeps its socket; only a file nobody answers on is a leftover.
    if std::os::unix::net::UnixStream::connect(path).is_ok() {
        return Err(Busy::Yes);
    }
    let _ = std::fs::remove_file(path);
    let listener = UnixListener::bind(path).map_err(|_| Busy::No)?;
    let private = std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600));
    let meta = std::fs::metadata(path);
    match (private, meta) {
        (Ok(()), Ok(meta)) => Ok((
            listener,
            Bound {
                path: path.to_path_buf(),
                dev: meta.dev(),
                ino: meta.ino(),
            },
        )),
        _ => {
            let _ = std::fs::remove_file(path);
            Err(Busy::No)
        }
    }
}

async fn accept<T: Send + 'static>(
    listener: UnixListener,
    accepting: mpsc::Sender<T>,
    taken: impl Fn(UnixStream) -> T + Send + 'static,
) {
    loop {
        let accepted = tokio::select! {
            accepted = listener.accept() => accepted,
            () = accepting.closed() => return,
        };
        let Ok((stream, _)) = accepted else {
            tokio::time::sleep(Duration::from_millis(200)).await;
            continue;
        };
        // On top of the private folder: a peer the kernel does not name as this user is dropped.
        if !vults_peer::peer_is_same_user(&stream) {
            continue;
        }
        // A full queue is the connection limit reached: dropped, the hook gives up.
        let _ = accepting.try_send(taken(stream));
    }
}

/// How long the login shell has to say its environment: a shell slower than this is not waited
/// on, and the agents' usual folders stand.
const LOGIN_LIMIT: Duration = Duration::from_secs(5);

/// What answers the app's requests in this distro: the home the agents see, the hook beside this
/// bridge, and the user's login shell.
pub fn service(paths: &Paths) -> crate::service::Distro {
    let env = |name: &str| std::env::var_os(name).filter(|v| !v.is_empty());
    let passwd = std::fs::read_to_string("/etc/passwd").unwrap_or_default();
    let uid = vults_peer::current_uid();
    // `HOME` is what an agent expands `~` with; the account's own folder when it is not set.
    let home = env("HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| crate::user_of(&passwd, uid).map(|(_, home)| PathBuf::from(home)))
        .unwrap_or_else(|| PathBuf::from("/"));
    // The pair is copied together: the hook is the file beside this one (`~/.vults/bin`).
    let hook_exe = std::env::current_exe()
        .ok()
        .map(|exe| exe.with_file_name(vults_agents::MARKER))
        .unwrap_or_else(|| home.join(".vults").join("bin").join(vults_agents::MARKER));
    let shell = env("SHELL")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| crate::shell_of(&passwd, uid).map(PathBuf::from))
        .unwrap_or_else(|| PathBuf::from("/bin/sh"));
    let mounts = || std::fs::read_to_string("/proc/mounts").unwrap_or_default();
    // The distro's own git, by its file: WSL puts the Windows folders on this process's `PATH`
    // too, and nothing there is ever run for a distro's repository. The login shell is not
    // asked for it: a git that is only on the shell's `PATH` is run by its bare name.
    let own = crate::login::folders(&env("PATH").unwrap_or_default());
    let own = crate::login::outside(own, &crate::login::host_mounts(&mounts()));
    if let Some(git) = crate::login::find("git", &own) {
        vults_workspace::git::use_program(git);
    }
    let bridge_exe = std::env::current_exe().ok();
    // A debug bridge under test keeps the app's own files where it is told, never in the home
    // of the user it runs as.
    #[cfg(debug_assertions)]
    let own = std::env::var_os("VULTS_WSL_TEST_OWN_DIR")
        .map(PathBuf::from)
        .filter(|dir| dir.is_absolute());
    #[cfg(not(debug_assertions))]
    let own: Option<PathBuf> = None;
    let mut distro = crate::service::Distro::new(
        home,
        hook_exe,
        move || crate::login::read(&shell, &[], LOGIN_LIMIT),
        |name| std::env::var_os(name),
    )
    .with_mounts(mounts)
    .with_wslpath(crate::paths::wslpath)
    .with_environ(|| std::env::vars_os().collect());
    if let Some(own) = own {
        distro = distro.with_own(own);
    }
    if let (Some(exe), Some(socket)) = (bridge_exe, paths.relay()) {
        distro = distro.with_relay(exe, socket);
    }
    distro
}

/// The hello of this process: its versions, who it runs as, and the sockets it bound.
pub fn hello(paths: &Paths) -> Hello {
    let uid = vults_peer::current_uid();
    let known = std::fs::read_to_string("/etc/passwd")
        .ok()
        .and_then(|passwd| crate::user_of(&passwd, uid));
    let env = |name: &str| std::env::var(name).ok().filter(|v| !v.is_empty());
    let (user, home) = match known {
        Some(known) => known,
        None => (
            env("USER").or_else(|| env("LOGNAME")).unwrap_or_default(),
            env("HOME").unwrap_or_default(),
        ),
    };
    let kernel = std::fs::read_to_string("/proc/sys/kernel/osrelease").unwrap_or_default();
    Hello {
        magic: bridge::MAGIC.into(),
        bridge: bridge::VERSION,
        min: bridge::MIN_VERSION,
        hook: vults_protocol::VERSION,
        build: env!("CARGO_PKG_VERSION").into(),
        uid,
        user,
        home,
        distro: env("WSL_DISTRO_NAME"),
        kernel: kernel.trim().to_string(),
        arch: std::env::consts::ARCH.into(),
        sockets: paths.bound(),
        busy: paths.busy(),
        relay: paths.relay().map(|path| path.display().to_string()),
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-wsl-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::DirBuilder::new().mode(0o700).create(&dir).unwrap();
        dir
    }

    #[tokio::test]
    async fn a_bound_socket_is_private_takes_a_hook_and_is_removed_at_the_end() {
        let path = folder("bind").join("vults.sock");
        // A leftover from a run that crashed.
        std::fs::write(&path, b"").unwrap();
        let Ok((listener, bound)) = bind(&path) else {
            panic!("bound")
        };
        let mode = std::fs::metadata(&path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600);
        let (accepting, accepted) = mpsc::channel(4);
        tokio::spawn(accept(listener, accepting, |stream| stream));
        let mut sockets = Sockets {
            accepted,
            relayed: None,
        };
        let mut hook = UnixStream::connect(&path).await.unwrap();
        hook.write_all(b"hi\n").await.unwrap();
        let Some(Accepted::Hook(mut conn)) = Listener::accept(&mut sockets).await else {
            panic!("a hook")
        };
        let mut got = [0u8; 3];
        conn.read_exact(&mut got).await.unwrap();
        assert_eq!(&got, b"hi\n");
        // A second server finds it answered and leaves it.
        assert!(matches!(bind(&path), Err(Busy::Yes)));
        assert!(path.exists());
        let paths = Paths {
            bound: vec![bound],
            ..Paths::default()
        };
        assert_eq!(paths.bound(), [path.display().to_string()]);
        paths.remove();
        assert!(!path.exists());
    }

    #[tokio::test]
    async fn only_its_own_socket_is_removed() {
        let path = folder("own").join("vults.sock");
        let Ok((_listener, bound)) = bind(&path) else {
            panic!("bound")
        };
        // Another server took the path since.
        std::fs::remove_file(&path).unwrap();
        std::fs::write(&path, b"").unwrap();
        let paths = Paths {
            bound: vec![bound],
            ..Paths::default()
        };
        paths.remove();
        assert!(path.exists());
    }

    #[test]
    fn the_candidates_cover_the_hooks_two_paths() {
        let uid = vults_peer::current_uid();
        let (in_runtime, in_tmp) = candidates(uid);
        let tmp = std::env::temp_dir();
        // What a hook computes without a runtime folder, and with the one a login gives.
        assert!(in_tmp.contains(&vults_protocol::socket_path(None, &tmp, uid)));
        let login = PathBuf::from(format!("/run/user/{uid}"));
        assert!(in_runtime.contains(&vults_protocol::socket_path(Some(&login), &tmp, uid)));
        // And with this process's own, when it has one.
        if let Some(dir) = std::env::var_os("XDG_RUNTIME_DIR").map(PathBuf::from)
            && dir.is_absolute()
        {
            assert!(in_runtime.contains(&vults_protocol::socket_path(Some(&dir), &tmp, uid)));
        }
    }

    #[tokio::test]
    async fn every_candidate_that_can_be_is_bound_once_and_the_hello_names_them() {
        let root = folder("listen");
        let runtime = root.join("vults.sock");
        // The fallback's folder does not exist yet: made, private.
        let fallback = root.join("vults-fallback").join("vults.sock");
        // A runtime folder that does not exist is not made, and one open to others is not used.
        let missing = root.join("missing").join("vults.sock");
        let open = root.join("open");
        std::fs::DirBuilder::new().mode(0o755).create(&open).unwrap();
        std::fs::set_permissions(&open, std::fs::Permissions::from_mode(0o755)).unwrap();
        let in_runtime = [
            runtime.clone(),
            missing.clone(),
            open.join("vults.sock"),
            runtime.clone(),
        ];
        let (_sockets, paths) = listen_on(&in_runtime, std::slice::from_ref(&fallback));
        assert_eq!(
            paths.bound(),
            [runtime.display().to_string(), fallback.display().to_string()]
        );
        assert!(paths.busy().is_empty());
        assert!(!missing.parent().unwrap().exists());
        assert!(vults_peer::is_private_dir(fallback.parent().unwrap()));
        let hello = hello(&paths);
        assert!(hello.is_bridge());
        assert!(hello.hook_matches());
        assert_eq!(hello.uid, vults_peer::current_uid());
        assert_eq!(hello.sockets, paths.bound());
        // A second bridge finds both answered: it binds none and says which were taken.
        let (_others, taken) = listen_on(&in_runtime, std::slice::from_ref(&fallback));
        assert!(taken.bound().is_empty());
        assert_eq!(taken.busy(), paths.bound());
        paths.remove();
        assert!(!runtime.exists() && !fallback.exists());
    }
}
