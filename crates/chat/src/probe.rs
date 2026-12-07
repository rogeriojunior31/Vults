//! Asks an agent's CLI where it stands, on any machine a [`Launcher`] reaches: found or not, its
//! version, whether it is signed in. Every step has its own deadline and a cap on what it reads;
//! a failure is a state, never an error, so one stuck CLI never hides the others.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tokio::io::AsyncReadExt;
use vults_agents::probe::{self as spec, Auth};

use super::{Launcher, Pipes};

/// Where an agent stands, worst first.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum State {
    /// Not on that machine (or only a shim whose program is gone).
    Missing,
    /// It did not answer in time.
    TimedOut,
    /// It answered with an error.
    Failed,
    /// Installed, and it says it is not signed in.
    SignedOut,
    /// Installed; signed in, or it has no way to say.
    Ready,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Probed {
    pub state: State,
    pub version: Option<String>,
    /// What its login check said; none when it has none or could not say.
    pub signed_in: Option<bool>,
    /// The first line of what went wrong, short.
    pub detail: Option<String>,
}

impl Probed {
    /// Only whether it is there, nothing asked of it.
    pub fn present(there: bool) -> Self {
        Self::at(if there { State::Ready } else { State::Missing })
    }

    fn missing() -> Self {
        Self::at(State::Missing)
    }

    fn at(state: State) -> Self {
        Self {
            state,
            version: None,
            signed_in: None,
            detail: None,
        }
    }
}

/// How long `--version` may take: a few seconds, longer only when the user says so
/// (`VULTS_PROBE_TIMEOUT_MS`, or `VULTS_<ID>_PROBE_TIMEOUT_MS` for one agent); never shorter.
fn deadline(id: &str) -> Duration {
    const DEFAULT: Duration = Duration::from_secs(4);
    let named = format!("VULTS_{}_PROBE_TIMEOUT_MS", id.to_uppercase().replace('-', "_"));
    [named.as_str(), "VULTS_PROBE_TIMEOUT_MS"]
        .iter()
        .filter_map(|var| std::env::var(var).ok()?.parse::<u64>().ok())
        .map(Duration::from_millis)
        .fold(DEFAULT, Duration::max)
        .min(Duration::from_secs(120))
}

/// Versions read through this computer's programs, by file: a program that did not change is not
/// started again. A launcher (a shim, an npm `.cmd`) resolves anew each run, so its version is
/// kept only a while.
/// A file's fingerprint, when its version was read, and that version.
type Seen = HashMap<PathBuf, (String, Instant, Option<String>)>;
static VERSIONS: Mutex<Option<Seen>> = Mutex::new(None);
const LAUNCHER_KEEP: Duration = Duration::from_secs(30 * 60);

/// A file's size and modification time: when either changes, so may its version.
pub fn fingerprint(path: &Path) -> Option<String> {
    let meta = std::fs::metadata(path).ok()?;
    let modified = meta
        .modified()
        .ok()?
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?
        .as_millis();
    Some(format!("{}:{modified}", meta.len()))
}

fn launcher_file(path: &Path) -> bool {
    let mut head = [0u8; 2];
    let read = std::fs::File::open(path)
        .and_then(|mut f| std::io::Read::read(&mut f, &mut head))
        .unwrap_or(0);
    spec::is_launcher(path, &head[..read])
}

fn cached(path: &Path) -> Option<Option<String>> {
    let print = fingerprint(path)?;
    let launcher = launcher_file(path);
    let versions = VERSIONS.lock().ok()?;
    let (seen, at, version) = versions.as_ref()?.get(path)?;
    (*seen == print && (!launcher || at.elapsed() < LAUNCHER_KEEP)).then(|| version.clone())
}

/// A version known from an earlier run of the app (its saved snapshot), kept while the file is
/// the same one.
pub fn remember(path: &Path, print: &str, version: Option<String>) {
    if let Ok(mut versions) = VERSIONS.lock() {
        versions
            .get_or_insert_with(HashMap::new)
            .insert(path.to_path_buf(), (print.to_string(), Instant::now(), version));
    }
}

/// Where `program` is on this computer: the app's `PATH`, then the login shell's.
pub fn locate(program: &str) -> Option<PathBuf> {
    let shell = vults_agents::shell_env()
        .into_iter()
        .find(|(k, _)| k == "PATH")
        .map(|(_, v)| v);
    [std::env::var_os("PATH"), shell]
        .into_iter()
        .flatten()
        .find_map(|path| crate::process::find_on_path(program.as_ref(), &path))
}

/// Up to `cap` bytes of a stream.
async fn read(stream: Option<super::Stdout>, cap: u64) -> Vec<u8> {
    let mut buf = Vec::new();
    if let Some(stream) = stream {
        let _ = stream.take(cap).read_to_end(&mut buf).await;
    }
    buf
}

/// The first line of `text`, short enough for a status line.
fn first_line(text: &str) -> Option<String> {
    let line = text.lines().map(str::trim).find(|l| !l.is_empty())?;
    Some(line.chars().take(160).collect())
}

/// Runs `program --version` there.
async fn version(launcher: &dyn Launcher, id: &str, program: &str, args: &[&str], dir: &Path) -> Probed {
    match run(launcher, id, program, args, dir).await {
        Ok((out, err)) => Probed {
            version: spec::parse_version(&out).or_else(|| spec::parse_version(&err)),
            ..Probed::at(State::Ready)
        },
        Err(probed) => probed,
    }
}

/// `grok whoami`'s answer: it exits 0 signed in or not, and says which. None when it said
/// neither or failed.
async fn whoami(launcher: &dyn Launcher, id: &str, program: &str, dir: &Path) -> Option<bool> {
    let (out, err) = run(launcher, id, program, &["whoami"], dir).await.ok()?;
    let said = format!("{out}\n{err}");
    let said = said.trim();
    if said.to_lowercase().contains("not logged in") {
        return Some(false);
    }
    (!said.is_empty()).then_some(true)
}

/// What `program args` printed there (stdout and stderr) when it exited 0; else where it stands.
async fn run(
    launcher: &dyn Launcher,
    id: &str,
    program: &str,
    args: &[&str],
    dir: &Path,
) -> Result<(String, String), Probed> {
    let mut cmd = launcher.command(program);
    cmd.args(args);
    if !launcher.is_local() {
        cmd.current_dir(dir);
    }
    let pipes = Pipes {
        stderr: true,
        ..Pipes::NONE
    };
    let mut child = match launcher.start(&mut cmd, pipes).await {
        Ok(child) => child,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Err(Probed::missing()),
        Err(e) => {
            return Err(Probed {
                detail: first_line(&e.to_string()),
                ..Probed::at(State::Failed)
            });
        }
    };
    let (out, err) = (child.stdout.take(), child.stderr.take());
    let said = async {
        let (out, err) = tokio::join!(read(out, 64 * 1024), read(err, 64 * 1024));
        (child.wait().await, out, err)
    };
    let Ok((exit, out, err)) = tokio::time::timeout(deadline(id), said).await else {
        // Dropping the future dropped the child: the launcher ends it with the app's handle.
        return Err(Probed::at(State::TimedOut));
    };
    let out = String::from_utf8_lossy(&out).into_owned();
    let err = String::from_utf8_lossy(&err).into_owned();
    let code = exit.ok().and_then(|e| e.code);
    if code == Some(0) {
        return Ok((out, err));
    }
    if spec::not_found(code, &err) || spec::not_found(code, &out) {
        return Err(Probed::missing());
    }
    Err(Probed {
        detail: first_line(&err).or_else(|| first_line(&out)),
        ..Probed::at(State::Failed)
    })
}

/// Whether it is there, with nothing started: [`Probed::present`].
pub fn found(there: bool) -> Probed {
    Probed::present(there)
}

/// Where agent `id` stands on `launcher`'s machine, started in `dir` (a folder there; here,
/// wherever the app stands). `found`: whether that machine's `PATH` has it, when already known
/// (a distro's bridge says); on this computer it is looked up.
pub async fn probe(launcher: &dyn Launcher, id: &str, dir: &Path, found: Option<bool>) -> Probed {
    let Some(spec) = spec::probe(id) else {
        return Probed::missing();
    };
    let local = launcher.is_local().then(|| locate(spec.program));
    if found == Some(false) || local == Some(None) {
        return Probed::missing();
    }
    let path = local.flatten();
    let mut probed = match (spec.version, path.as_deref().and_then(cached)) {
        (Some(_), Some(version)) => Probed {
            version,
            ..Probed::at(State::Ready)
        },
        (Some(args), None) => {
            let probed = version(launcher, id, spec.program, args, dir).await;
            if probed.state == State::Ready
                && let Some(path) = &path
                && let Some(print) = fingerprint(path)
            {
                remember(path, &print, probed.version.clone());
            }
            probed
        }
        (None, _) => Probed::at(State::Ready),
    };
    if probed.state != State::Ready {
        return probed;
    }
    probed.signed_in = match spec.auth {
        Auth::ClaudeStatus => crate::signed_in_on(launcher, crate::Provider::Claude, dir).await,
        Auth::CodexStatus => crate::signed_in_on(launcher, crate::Provider::Codex, dir).await,
        Auth::GrokWhoami => whoami(launcher, id, spec.program, dir).await,
        Auth::Unknown => return probed,
    };
    if probed.signed_in == Some(false) {
        probed.state = State::SignedOut;
    }
    probed
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_deadline_only_grows() {
        assert_eq!(deadline("zz-none"), Duration::from_secs(4));
    }

    #[test]
    fn a_status_line_is_one_short_line() {
        assert_eq!(
            first_line("\n  boom: it broke\nmore").as_deref(),
            Some("boom: it broke")
        );
        assert_eq!(first_line(&"x".repeat(500)).map(|l| l.len()), Some(160));
        assert_eq!(first_line("   \n"), None);
    }

    #[test]
    fn a_version_is_kept_while_the_program_is_the_same_file() {
        let dir = std::env::temp_dir().join(format!("vults-probe-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("tool.exe");
        std::fs::write(&file, b"MZ binary").unwrap();
        let print = fingerprint(&file).unwrap();
        remember(&file, &print, Some("1.2.3".into()));
        assert_eq!(cached(&file), Some(Some("1.2.3".into())));
        std::fs::write(&file, b"MZ a newer, longer binary").unwrap();
        assert_eq!(cached(&file), None, "a changed file is asked again");
        std::fs::remove_dir_all(dir).unwrap();
    }

    /// Every agent on this machine, as the app would see it: `cargo test -p vults-chat
    /// probe_this_machine -- --ignored --nocapture`.
    #[tokio::test]
    #[ignore = "asks the CLIs installed on this machine"]
    async fn probe_this_machine() {
        for entry in &vults_agents::registry::ALL {
            let probed = probe(&crate::launch::Local, entry.id, Path::new("."), None).await;
            println!("{:<12} {:?}", entry.id, probed);
        }
    }

    #[tokio::test]
    async fn an_unknown_agent_is_missing_without_starting_anything() {
        let probed = probe(&crate::launch::Local, "nobody", Path::new("."), None).await;
        assert_eq!(probed.state, State::Missing);
    }
}
