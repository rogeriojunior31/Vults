//! A clean Codex's own home, kept by the app (docs/dev/wsl.md, E3 and E13): the folder Codex is
//! given as `CODEX_HOME`, apart from the user's, and the record of which threads it opened. One
//! implementation for both places it lives: the app's data folder on this computer, and
//! `~/.vults/codex/` in a WSL distro, made there by the bridge. No sign-in is ever written here:
//! the CLI takes it in memory.

use std::io::Write;
use std::path::{Path, PathBuf};

/// Why a home cannot be used.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Unfit {
    /// It holds a config, hooks or rules of somebody else's: the CLI would read them.
    External,
    /// It could not be made or made private.
    Failed,
    /// The thread is not one this home opened (another login's, or its record is gone).
    Lost,
}

/// What a home must never hold: Codex reads each of them from `CODEX_HOME`.
const FOREIGN: [&str; 3] = ["config.toml", "hooks.json", "rules"];

/// Makes `root` and its `home` folder (what `HOME` points at), private to the user, and refuses
/// a root that holds anything Codex would read as configuration. Gives the `home` folder.
pub fn prepare(root: &Path) -> Result<PathBuf, Unfit> {
    for name in FOREIGN {
        if std::fs::symlink_metadata(root.join(name)).is_ok() {
            return Err(Unfit::External);
        }
    }
    let home = root.join("home");
    for dir in [root, home.as_path()] {
        let mut builder = std::fs::DirBuilder::new();
        builder.recursive(true);
        #[cfg(unix)]
        std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
        builder.create(dir).map_err(|_| Unfit::Failed)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))
                .map_err(|_| Unfit::Failed)?;
        }
    }
    Ok(home)
}

/// Whether `thread` may name a file of the record: Codex's ids are letters, digits and dashes.
pub fn is_thread(thread: &str) -> bool {
    !thread.is_empty()
        && thread.len() <= 100
        && thread
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}

/// Whether `thread` is one this home opened; with `create`, it is recorded as such first (a
/// record already there is kept). A record that is not a plain one-byte file is no record.
pub fn own_thread(root: &Path, thread: &str, create: bool) -> Result<(), Unfit> {
    if !is_thread(thread) {
        return Err(Unfit::Lost);
    }
    let threads = root.join("threads");
    let path = threads.join(thread);
    if create {
        let mut builder = std::fs::DirBuilder::new();
        builder.recursive(true);
        #[cfg(unix)]
        std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
        builder.create(&threads).map_err(|_| Unfit::Lost)?;
        let mut options = std::fs::OpenOptions::new();
        options.create_new(true).write(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
        match options.open(&path) {
            Ok(mut file) => file
                .write_all(b"1")
                .and_then(|()| file.sync_all())
                .map_err(|_| Unfit::Lost)?,
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(_) => return Err(Unfit::Lost),
        }
    }
    let plain =
        std::fs::symlink_metadata(&path).is_ok_and(|meta| meta.file_type().is_file() && meta.len() == 1);
    if !plain || std::fs::read(&path).map_err(|_| Unfit::Lost)? != b"1" {
        return Err(Unfit::Lost);
    }
    Ok(())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn root(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-codex-runtime-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn a_home_is_made_private_and_refused_when_it_holds_another_config() {
        let root = root("prepare");
        let home = prepare(&root.join("accounts").join("a1")).unwrap();
        assert_eq!(home, root.join("accounts").join("a1").join("home"));
        assert!(home.is_dir());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = |p: &Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode(&home), 0o700);
            assert_eq!(mode(home.parent().unwrap()), 0o700);
        }
        // Again is no error.
        prepare(&root.join("accounts").join("a1")).unwrap();
        for name in FOREIGN {
            let other = root.join(name.replace('.', "-"));
            std::fs::create_dir_all(&other).unwrap();
            std::fs::write(other.join(name), "x").unwrap();
            assert_eq!(prepare(&other), Err(Unfit::External), "{name}");
        }
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_thread_is_owned_once_recorded_and_never_by_a_path() {
        let root = root("threads");
        assert_eq!(own_thread(&root, "t-1", false), Err(Unfit::Lost));
        own_thread(&root, "t-1", true).unwrap();
        own_thread(&root, "t-1", false).unwrap();
        own_thread(&root, "t-1", true).unwrap();
        for bad in ["", "../x", "a/b", "a b", &"t".repeat(101)] {
            assert_eq!(own_thread(&root, bad, true), Err(Unfit::Lost), "{bad:?}");
        }
        std::fs::write(root.join("threads").join("t-2"), "22").unwrap();
        assert_eq!(own_thread(&root, "t-2", false), Err(Unfit::Lost));
        std::fs::remove_dir_all(root).unwrap();
    }
}
