//! Paths between the distro and Windows (docs/dev/wsl.md, D16). The distro's own `wslpath` is
//! the one that knows: where the drives are mounted is a setting (`[automount] root`), and they
//! may not be mounted at all. So nothing here builds `/mnt/c` or a network path by hand.
//!
//! `wslpath` is asked once per mount root (a drive's mount, or `/` for the distro's own files)
//! and the answer kept while `/proc/mounts` reads the same; a path under a root is then that
//! root's Windows form with the rest appended, a plain change of separators.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::login;

/// Runs `wslpath` with these arguments; its output, or none when it failed.
type Run = Box<dyn Fn(&[&str]) -> Option<String> + Send + Sync>;

/// What `wslpath` said for each root, for one reading of the mounts.
#[derive(Default)]
struct Kept {
    mounts: String,
    /// A root's Windows form, without a trailing separator; none when it has none.
    roots: HashMap<PathBuf, Option<String>>,
}

pub struct Translator {
    run: Run,
    kept: Mutex<Kept>,
}

impl std::fmt::Debug for Translator {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Translator").finish_non_exhaustive()
    }
}

/// Characters a Windows path cannot hold as they are: WSL writes them another way, which only
/// `wslpath` knows.
fn odd(component: &str) -> bool {
    component
        .chars()
        .any(|c| matches!(c, '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control())
}

/// The names of an absolute path of the distro; none for a relative one or one with `.` or `..`.
fn names(path: &str) -> Option<Vec<&str>> {
    let rest = path.strip_prefix('/')?;
    let names: Vec<&str> = rest.split('/').filter(|n| !n.is_empty()).collect();
    (!names.iter().any(|n| *n == "." || *n == "..")).then_some(names)
}

/// A Windows path cut in its names, whichever separator it uses.
fn windows_names(rest: &str) -> Option<Vec<&str>> {
    let names: Vec<&str> = rest.split(['\\', '/']).filter(|n| !n.is_empty()).collect();
    (!names.iter().any(|n| *n == "." || *n == ".." || odd(n))).then_some(names)
}

/// `\\wsl.localhost\<distro>\rest` or `\\wsl$\<distro>\rest`: the distro and the rest.
pub fn network_path(path: &str) -> Option<(&str, &str)> {
    let rest = path.strip_prefix(r"\\").or_else(|| path.strip_prefix("//"))?;
    let (host, rest) = rest.split_once(['\\', '/'])?;
    if !host.eq_ignore_ascii_case("wsl.localhost") && !host.eq_ignore_ascii_case("wsl$") {
        return None;
    }
    let (distro, rest) = rest.split_once(['\\', '/']).unwrap_or((rest, ""));
    (!distro.is_empty()).then_some((distro, rest))
}

impl Translator {
    pub fn new(run: impl Fn(&[&str]) -> Option<String> + Send + Sync + 'static) -> Self {
        Self {
            run: Box::new(run),
            kept: Mutex::new(Kept::default()),
        }
    }

    /// The Windows form of a mount root, asked once per reading of the mounts.
    fn root(&self, mounts: &str, root: &Path) -> Option<String> {
        let mut kept = self.kept.lock().unwrap_or_else(|e| e.into_inner());
        if kept.mounts != mounts {
            *kept = Kept {
                mounts: mounts.to_string(),
                roots: HashMap::new(),
            };
        }
        if let Some(known) = kept.roots.get(root) {
            return known.clone();
        }
        let asked = (self.run)(&["-w", &root.to_string_lossy()])
            .map(|form| form.trim().trim_end_matches('\\').to_string())
            .filter(|form| !form.is_empty());
        kept.roots.insert(root.to_path_buf(), asked.clone());
        asked
    }

    /// A path of the distro as Windows names it: a drive path under a mounted drive, else the
    /// distro's own network path. None for a path that is not absolute, or when `wslpath` has
    /// no answer.
    pub fn to_windows(&self, mounts: &str, path: &str) -> Option<String> {
        let names = names(path)?;
        if names.iter().any(|n| odd(n)) {
            // A name Windows cannot spell: only `wslpath` knows how WSL writes it.
            return (self.run)(&["-w", path])
                .map(|form| form.trim().to_string())
                .filter(|form| !form.is_empty());
        }
        let whole = Path::new(path);
        // The deepest mount of the host's file systems the path is under, else the distro's root.
        let root = login::host_mounts(mounts)
            .into_iter()
            .filter(|mount| whole.starts_with(mount))
            .max_by_key(|mount| mount.components().count())
            .unwrap_or_else(|| PathBuf::from("/"));
        let form = self.root(mounts, &root)?;
        let skip = root.components().count().saturating_sub(1);
        let rest: Vec<&str> = names.into_iter().skip(skip).collect();
        Some(if rest.is_empty() {
            // A drive's own root keeps its separator: `C:` alone is another thing.
            if form.ends_with(':') {
                format!("{form}\\")
            } else {
                form
            }
        } else {
            format!("{form}\\{}", rest.join("\\"))
        })
    }

    /// A Windows path as the distro names it: under its drive's mount, or the distro's own path
    /// for this distro's network path. None when the drive is not mounted here (automount may
    /// be off), for another distro's network path, or for anything else.
    pub fn to_distro(&self, mounts: &str, path: &str) -> Option<String> {
        if let Some((distro, rest)) = network_path(path) {
            // Whether it is this distro's is read from what `wslpath` calls its own root.
            let own = self.root(mounts, Path::new("/"))?;
            let (name, _) = network_path(&own)?;
            if !name.eq_ignore_ascii_case(distro) {
                return None;
            }
            let names = windows_names(rest)?;
            return Some(format!("/{}", names.join("/")));
        }
        let bytes = path.as_bytes();
        let drive = (bytes.len() >= 3
            && bytes[0].is_ascii_alphabetic()
            && bytes[1] == b':'
            && matches!(bytes[2], b'\\' | b'/'))
        .then(|| &path[..2])?;
        let names = windows_names(&path[3..])?;
        let mount = login::host_mounts(mounts).into_iter().find(|mount| {
            self.root(mounts, mount)
                .is_some_and(|form| form.eq_ignore_ascii_case(drive))
        })?;
        let mut out = mount.to_string_lossy().trim_end_matches('/').to_string();
        for name in names {
            out.push('/');
            out.push_str(name);
        }
        Some(if out.is_empty() { "/".into() } else { out })
    }
}

/// How long one `wslpath` may take.
const LIMIT: Duration = Duration::from_secs(5);

/// The distro's own `wslpath`: a link to WSL's `init`, which needs no interop.
pub fn wslpath(args: &[&str]) -> Option<String> {
    use std::io::Read;
    use std::process::{Command, Stdio};
    let program = [
        "/usr/bin/wslpath",
        "/bin/wslpath",
        "/usr/sbin/wslpath",
        "/sbin/wslpath",
    ]
    .into_iter()
    .find(|p| Path::new(p).exists())
    .unwrap_or("wslpath");
    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut stdout = child.stdout.take()?;
    let reader = std::thread::spawn(move || {
        let mut out = String::new();
        stdout
            .by_ref()
            .take(64 * 1024)
            .read_to_string(&mut out)
            .map(|_| out)
    });
    let deadline = Instant::now() + LIMIT;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(5)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    };
    let out = reader.join().ok()?.ok()?;
    status.success().then_some(out)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};

    const MOUNTS: &str = "/dev/sdc / ext4 rw 0 0\n\
        C:\\134 /mnt/c 9p rw,aname=drvfs;path=C:\\ 0 0\n\
        D:\\134 /mnt/d 9p rw,aname=drvfs;path=D:\\ 0 0\n\
        tmpfs /mnt/wslg tmpfs rw 0 0\n";

    /// A `wslpath` that knows two drives and the distro's own root, and counts its runs.
    fn translator() -> (Translator, Arc<AtomicUsize>) {
        let runs = Arc::new(AtomicUsize::new(0));
        let counted = runs.clone();
        let translator = Translator::new(move |args| {
            counted.fetch_add(1, Ordering::SeqCst);
            match args {
                ["-w", "/"] => Some("\\\\wsl.localhost\\Arch Linux\\\n".into()),
                ["-w", "/mnt/c"] => Some("C:\\\n".into()),
                ["-w", "/mnt/d"] => Some("D:\\\n".into()),
                ["-w", "/home/ana/a:b"] => {
                    Some("\\\\wsl.localhost\\Arch Linux\\home\\ana\\a\u{f03a}b\n".into())
                }
                _ => None,
            }
        });
        (translator, runs)
    }

    #[test]
    fn a_distro_path_becomes_a_drive_path_or_the_distros_network_path() {
        let (t, runs) = translator();
        assert_eq!(
            t.to_windows(MOUNTS, "/mnt/c/Users/ana/proj").as_deref(),
            Some("C:\\Users\\ana\\proj")
        );
        assert_eq!(t.to_windows(MOUNTS, "/mnt/c").as_deref(), Some("C:\\"));
        assert_eq!(t.to_windows(MOUNTS, "/mnt/c/").as_deref(), Some("C:\\"));
        assert_eq!(
            t.to_windows(MOUNTS, "/home/ana/my proj").as_deref(),
            Some("\\\\wsl.localhost\\Arch Linux\\home\\ana\\my proj")
        );
        assert_eq!(
            t.to_windows(MOUNTS, "/").as_deref(),
            Some("\\\\wsl.localhost\\Arch Linux")
        );
        // A folder named like a mount's beginning is not under it.
        assert_eq!(
            t.to_windows(MOUNTS, "/mnt/cache/x").as_deref(),
            Some("\\\\wsl.localhost\\Arch Linux\\mnt\\cache\\x")
        );
        // Asked once per root, however many paths.
        assert_eq!(runs.load(Ordering::SeqCst), 2);
        t.to_windows(MOUNTS, "/mnt/c/other");
        t.to_windows(MOUNTS, "/home/ana");
        assert_eq!(runs.load(Ordering::SeqCst), 2);
        // A name Windows cannot spell goes to `wslpath` whole.
        assert_eq!(
            t.to_windows(MOUNTS, "/home/ana/a:b").as_deref(),
            Some("\\\\wsl.localhost\\Arch Linux\\home\\ana\\a\u{f03a}b")
        );
        for bad in ["home/ana", "", "/home/../etc", "/home/./ana"] {
            assert_eq!(t.to_windows(MOUNTS, bad), None, "{bad:?}");
        }
    }

    #[test]
    fn a_windows_path_becomes_a_path_under_its_drives_mount() {
        let (t, _) = translator();
        assert_eq!(
            t.to_distro(MOUNTS, "C:\\Users\\ana\\proj").as_deref(),
            Some("/mnt/c/Users/ana/proj")
        );
        assert_eq!(
            t.to_distro(MOUNTS, "c:/Users/ana").as_deref(),
            Some("/mnt/c/Users/ana")
        );
        assert_eq!(t.to_distro(MOUNTS, "D:\\").as_deref(), Some("/mnt/d"));
        // A drive that is not mounted has no distro form: never a guessed `/mnt/e`.
        assert_eq!(t.to_distro(MOUNTS, "E:\\data"), None);
        // This distro's own network path, by either host name; another distro's is not ours.
        assert_eq!(
            t.to_distro(MOUNTS, "\\\\wsl.localhost\\Arch Linux\\home\\ana")
                .as_deref(),
            Some("/home/ana")
        );
        assert_eq!(
            t.to_distro(MOUNTS, "\\\\wsl$\\arch linux\\home\\ana\\")
                .as_deref(),
            Some("/home/ana")
        );
        assert_eq!(
            t.to_distro(MOUNTS, "\\\\wsl.localhost\\Arch Linux").as_deref(),
            Some("/")
        );
        assert_eq!(t.to_distro(MOUNTS, "\\\\wsl.localhost\\Ubuntu\\home\\ana"), None);
        for bad in [
            "\\\\server\\share\\x",
            "relative\\x",
            "C:",
            "C:\\a\\..\\b",
            "/home/ana",
        ] {
            assert_eq!(t.to_distro(MOUNTS, bad), None, "{bad:?}");
        }
    }

    #[test]
    fn with_no_drive_mounted_a_windows_path_has_no_distro_form() {
        let (t, _) = translator();
        let none = "/dev/sdc / ext4 rw 0 0\n";
        assert_eq!(t.to_distro(none, "C:\\Users\\ana"), None);
        // The distro's own files still have their network path.
        assert_eq!(
            t.to_windows(none, "/mnt/c/Users").as_deref(),
            Some("\\\\wsl.localhost\\Arch Linux\\mnt\\c\\Users")
        );
    }

    #[test]
    fn a_change_of_the_mounts_asks_again_and_a_silent_wslpath_gives_nothing() {
        let (t, runs) = translator();
        t.to_windows(MOUNTS, "/mnt/c/x");
        assert_eq!(runs.load(Ordering::SeqCst), 1);
        let remounted = format!("{MOUNTS}E:\\134 /mnt/e 9p rw 0 0\n");
        t.to_windows(&remounted, "/mnt/c/x");
        assert_eq!(runs.load(Ordering::SeqCst), 2);
        // The new drive's mount has no answer in this fixture: no form, and it is not asked twice.
        assert_eq!(t.to_windows(&remounted, "/mnt/e/x"), None);
        assert_eq!(t.to_windows(&remounted, "/mnt/e/y"), None);
        assert_eq!(runs.load(Ordering::SeqCst), 3);
        let silent = Translator::new(|_| None);
        assert_eq!(silent.to_windows(MOUNTS, "/home/ana"), None);
        assert_eq!(silent.to_distro(MOUNTS, "C:\\x"), None);
    }

    #[test]
    fn a_network_path_names_its_distro() {
        assert_eq!(
            network_path("\\\\wsl.localhost\\Ubuntu-24.04\\home\\ana"),
            Some(("Ubuntu-24.04", "home\\ana"))
        );
        assert_eq!(network_path("\\\\WSL$\\my distro\\"), Some(("my distro", "")));
        assert_eq!(
            network_path("//wsl.localhost/Ubuntu/home"),
            Some(("Ubuntu", "home"))
        );
        assert_eq!(network_path("\\\\wsl.localhost\\Ubuntu"), Some(("Ubuntu", "")));
        for not in [
            "\\\\server\\share",
            "C:\\x",
            "\\\\wsl.localhost\\",
            "\\\\wsl.localhost",
            "/home",
        ] {
            assert_eq!(network_path(not), None, "{not:?}");
        }
    }
}
