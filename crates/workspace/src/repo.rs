//! A folder's repository, read from its `.git` where the folder is (no network, no git process):
//! what a session's card and the chat's workspace bar show, and what groups sessions into roosts.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// A folder's repository, read from its `.git` on the machine it is on. Everything in it is the
/// folder's own claim (an agent can write `.git/config`): good for grouping and display, never
/// proof of which repository it is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Repo {
    /// The working tree's top folder.
    pub root: PathBuf,
    /// The repository's shared git dir: the worktrees of one repository have the same.
    pub common: PathBuf,
    /// The `origin` remote as (host, path), lowercased host, path without `.git`.
    pub origin: Option<(String, String)>,
    /// The checked-out branch; none on a detached HEAD (or one we can't read).
    pub branch: Option<String>,
}

impl Repo {
    /// `owner/repo` when `origin` is on GitHub.
    pub fn github(&self) -> Option<String> {
        let (host, path) = self.origin.as_ref()?;
        let tame = |s: &str| {
            !s.is_empty()
                && s.chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        };
        let (owner, repo) = path.split_once('/')?;
        (matches!(host.as_str(), "github.com" | "www.github.com") && tame(owner) && tame(repo))
            .then(|| path.clone())
    }

    /// The roost's key, one namespace per kind so no two kinds meet: the GitHub repository, the
    /// remote elsewhere, or (with no remote) the repository's own git dir on its machine.
    pub fn key(&self) -> String {
        match (&self.github(), &self.origin) {
            (Some(gh), _) => format!("github:{}", gh.to_lowercase()),
            (None, Some((host, path))) => format!("git:{host}/{}", path.to_lowercase()),
            (None, None) => format!("local:{}", self.common.display()),
        }
    }

    /// Whether the key names a place on one machine (no remote): the app then says which machine.
    pub fn local_only(&self) -> bool {
        self.origin.is_none()
    }

    /// What the Nest calls it.
    pub fn name(&self) -> String {
        if let Some(gh) = self.github() {
            return gh;
        }
        let last = |p: &str| p.rsplit('/').next().unwrap_or(p).to_string();
        match &self.origin {
            Some((_, path)) => last(path),
            None => self
                .root
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default(),
        }
    }

    /// The folder is a linked worktree (its `.git` is a file), not the main checkout.
    pub fn linked(&self) -> bool {
        std::fs::symlink_metadata(self.root.join(".git")).is_ok_and(|m| m.is_file())
    }
}

/// The repository `dir` is in, walking up to its `.git` (a folder, or a worktree's file naming
/// its git dir), never as far as `stop` (the home folder: a dotfiles repository there is not a
/// project, and the chat's own folder lives under it).
pub fn repo_within(dir: &Path, stop: &Path) -> Option<Repo> {
    let mut at = Some(dir);
    while let Some(d) = at {
        if stop.starts_with(d) {
            return None;
        }
        if let Some(git) = git_dir(&d.join(".git")) {
            // A worktree's own HEAD; the remotes are in the shared dir (`commondir`).
            let common = small(&git.join("commondir"))
                .map(|c| git.join(c.trim()))
                .unwrap_or_else(|| git.clone());
            let common = common.canonicalize().unwrap_or(common);
            let branch = small(&git.join("HEAD"))
                .and_then(|h| h.trim().strip_prefix("ref: refs/heads/").map(str::to_string))
                // The reftable format leaves this stub in HEAD: the branch is elsewhere.
                .filter(|b| b != ".invalid");
            let origin = small(&common.join("config"))
                .and_then(|c| origin(&c))
                .and_then(|url| host_path(&url));
            return Some(Repo {
                root: d.to_path_buf(),
                common,
                origin,
                branch,
            });
        }
        at = d.parent();
    }
    None
}

/// Most a file under `.git` is read for: a HEAD, a pointer or a config is far smaller.
const SMALL: u64 = 64 * 1024;

/// A small regular file's text. A FIFO, a device (`/dev/zero` through a link) or anything large
/// planted in `.git` must not hang or flood the reader.
fn small(path: &Path) -> Option<String> {
    use std::io::Read;
    let meta = std::fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > SMALL {
        return None;
    }
    let mut open = std::fs::OpenOptions::new();
    open.read(true);
    // A FIFO swapped in after the check above would block `open` for good: never wait on one.
    #[cfg(target_os = "linux")]
    {
        use std::os::unix::fs::OpenOptionsExt;
        const O_NONBLOCK: i32 = 0o4000;
        open.custom_flags(O_NONBLOCK);
    }
    let file = open.open(path).ok()?;
    if !file.metadata().ok()?.is_file() {
        return None;
    }
    let mut text = String::new();
    file.take(SMALL).read_to_string(&mut text).ok()?;
    Some(text)
}

fn git_dir(dot: &Path) -> Option<PathBuf> {
    let meta = std::fs::metadata(dot).ok()?;
    if meta.is_dir() {
        return Some(dot.to_path_buf());
    }
    let text = small(dot)?;
    let path = PathBuf::from(text.trim().strip_prefix("gitdir:")?.trim());
    let path = if path.is_relative() {
        dot.parent()?.join(path)
    } else {
        path
    };
    path.is_dir().then_some(path)
}

/// A config line with its comment cut (`;` or `#` outside quotes) and its quotes taken off.
fn uncomment(line: &str) -> String {
    let mut out = String::new();
    let mut quoted = false;
    for c in line.chars() {
        match c {
            '"' => quoted = !quoted,
            ';' | '#' if !quoted => break,
            c => out.push(c),
        }
    }
    out.trim().to_string()
}

/// The `origin` remote's URL from a git config. Section and key names ignore case, as git's do;
/// the remote's name does not. (`insteadOf` and `include` are not followed.)
fn origin(config: &str) -> Option<String> {
    let mut inside = false;
    for raw in config.lines() {
        let trimmed = raw.trim();
        if let Some(head) = trimmed.strip_prefix('[') {
            let head = head.split(']').next().unwrap_or_default();
            let (section, sub) = head.split_once(char::is_whitespace).unwrap_or((head, ""));
            inside = section.eq_ignore_ascii_case("remote") && sub.trim() == "\"origin\"";
            continue;
        }
        let line = uncomment(trimmed);
        if inside
            && let Some((k, v)) = line.split_once('=')
            && k.trim().eq_ignore_ascii_case("url")
        {
            return Some(v.trim().to_string());
        }
    }
    None
}

/// (host, path) from a remote URL: `scheme://[user@]host[:port]/path` or `[user@]host:path`. The
/// host is matched whole, so `notgithub.com` or a path holding `github.com/` is not GitHub.
pub fn host_path(url: &str) -> Option<(String, String)> {
    let (host, path) = match url.split_once("://") {
        Some((_, rest)) => {
            let (authority, path) = rest.split_once('/')?;
            let host = authority.rsplit('@').next()?;
            let host = host.split(':').next()?;
            (host, path)
        }
        None => {
            let (authority, path) = url.split_once(':')?;
            // A local path (`/srv/repo`, `C:\repo`) is not a host.
            if authority.contains('/') || authority.len() < 2 {
                return None;
            }
            (authority.rsplit('@').next()?, path)
        }
    };
    let path = path.trim_matches('/');
    let path = path.strip_suffix(".git").unwrap_or(path);
    (!host.is_empty() && !path.is_empty()).then(|| (host.to_lowercase(), path.to_string()))
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-workspace-repo-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn a_folder_s_repository_branch_and_github_name() {
        let base = temp("repo");
        let root = base.join("vults");
        std::fs::create_dir_all(root.join(".git")).unwrap();
        std::fs::write(root.join(".git/HEAD"), "ref: refs/heads/feat/m3\n").unwrap();
        std::fs::write(
            root.join(".git/config"),
            "[core]\n\tbare = false\n[remote \"upstream\"]\n\turl = git@github.com:x/y.git\n[Remote \"origin\"] ; ours\n\tURL = \"https://github.com/rogeriojunior31/Vults.git\" # the fork\n",
        )
        .unwrap();
        std::fs::create_dir_all(root.join("crates/zeca")).unwrap();
        let r = repo_within(&root.join("crates/zeca"), Path::new("/nowhere")).unwrap();
        assert_eq!(r.root, root);
        assert_eq!(r.github().as_deref(), Some("rogeriojunior31/Vults"));
        assert_eq!(r.key(), "github:rogeriojunior31/vults");
        assert_eq!(r.branch.as_deref(), Some("feat/m3"));
        assert!(!r.linked() && !r.local_only());

        // A worktree: `.git` is a file; its HEAD is its own, the remote the main repository's.
        let wt = base.join("vults-wt");
        std::fs::create_dir_all(&wt).unwrap();
        let gitdir = root.join(".git/worktrees/wt");
        std::fs::create_dir_all(&gitdir).unwrap();
        std::fs::write(gitdir.join("HEAD"), "ref: refs/heads/feat/other\n").unwrap();
        std::fs::write(gitdir.join("commondir"), "../..\n").unwrap();
        std::fs::write(wt.join(".git"), format!("gitdir: {}\n", gitdir.display())).unwrap();
        let w = repo_within(&wt, Path::new("/nowhere")).unwrap();
        assert_eq!(w.key(), r.key(), "one repository, one roost");
        assert_eq!(w.branch.as_deref(), Some("feat/other"));
        assert!(w.linked());

        // No remote: keyed by its own git dir, named by its folder; a detached HEAD has no branch.
        let plain = base.join("plain");
        std::fs::create_dir_all(plain.join(".git")).unwrap();
        std::fs::write(plain.join(".git/HEAD"), "0123abcd\n").unwrap();
        let p = repo_within(&plain, Path::new("/nowhere")).unwrap();
        assert_eq!(p.name(), "plain");
        assert!(p.key().starts_with("local:") && p.local_only());
        assert_eq!((p.github(), p.branch.clone()), (None, None));

        // The walk stops before the home folder: a dotfiles repository there is no roost.
        let home = base.join("home");
        std::fs::create_dir_all(home.join(".git")).unwrap();
        std::fs::create_dir_all(home.join("notes/deep")).unwrap();
        assert_eq!(repo_within(&home.join("notes/deep"), &home), None);

        // As JSON and back: what the bridge sends for a distro's folder.
        let sent: Repo = serde_json::from_str(&serde_json::to_string(&w).unwrap()).unwrap();
        assert_eq!(sent, w);
    }

    #[cfg(unix)]
    #[test]
    fn a_planted_fifo_or_device_never_hangs_the_read() {
        let root = temp("fifo").join("r");
        std::fs::create_dir_all(root.join(".git")).unwrap();
        let fifo = root.join(".git/HEAD");
        assert!(
            std::process::Command::new("mkfifo")
                .arg(&fifo)
                .status()
                .unwrap()
                .success()
        );
        std::os::unix::fs::symlink("/dev/zero", root.join(".git/config")).unwrap();
        let r = repo_within(&root, Path::new("/nowhere")).unwrap();
        assert_eq!((r.branch, r.origin), (None, None));
        // And a `.git` file that is a FIFO is no repository at all.
        let ceiling = temp("fifo2");
        let other = ceiling.join("r");
        std::fs::create_dir_all(&other).unwrap();
        std::process::Command::new("mkfifo")
            .arg(other.join(".git"))
            .status()
            .unwrap();
        // A repository above the fixture must not change this FIFO assertion.
        std::fs::create_dir_all(ceiling.join(".git")).unwrap();
        assert_eq!(repo_within(&other, &ceiling), None);
    }

    #[test]
    fn hosts_are_matched_whole() {
        let at = |url: &str| Repo {
            root: "/r".into(),
            common: "/r/.git".into(),
            origin: host_path(url),
            branch: None,
        };
        for (url, want) in [
            ("git@github.com:o/r.git", Some("o/r")),
            ("https://github.com/o/r", Some("o/r")),
            ("https://github.com/o/r/", Some("o/r")),
            ("ssh://git@github.com:22/o/r.git", Some("o/r")),
            ("https://user@www.GitHub.com/o/r", Some("o/r")),
            ("https://gitlab.com/o/r.git", None),
            ("https://notgithub.com/o/r", None),
            ("https://gitlab.com/github.com/o/r", None),
            ("https://github.com/o", None),
            ("https://github.com/o/r/tree/main", None),
            ("https://github.com/o/r;rm -rf", None),
            ("/srv/git/r.git", None),
        ] {
            assert_eq!(at(url).github().as_deref(), want, "{url}");
        }
        assert_eq!(
            host_path("git@gitlab.com:Team/API.git"),
            Some(("gitlab.com".into(), "Team/API".into()))
        );
        // Two repositories named alike elsewhere stay two roosts.
        assert_ne!(
            at("https://gitlab.com/a/api").key(),
            at("https://gitlab.com/b/api").key()
        );
        assert_eq!(
            at("https://github.com/Owner/Repo").key(),
            at("git@github.com:owner/repo.git").key(),
            "GitHub names ignore case"
        );
    }
}
