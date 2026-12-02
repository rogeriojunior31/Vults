//! Connections' `gh` and `glab` in a WSL distro (docs/dev/wsl.md, G1, G2): the user chooses on
//! Settings → Machines, for each CLI apart, whether Connections use this computer's and its login
//! or a distro's. When a distro is chosen, every such CLI a connector would start here is started
//! there instead, by that distro's bridge, with the same arguments; the app reads what it printed
//! and nothing else.
//!
//! No token is seen on either side: `gh` keeps its login where it runs. The network gate is
//! asked before each request exactly as for this computer's `gh` (the connectors call it before
//! they reach this), and the choice is read at each call, so a click takes effect at once.

use std::path::Path;
use std::time::Duration;

use tauri::{AppHandle, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use vults_chat::launch::{Launcher, Pipes};
use vults_connectors::Error;
use vults_connectors::elsewhere::{Ran, Runner};
use vults_core::MachineId;

use super::State;
use super::agents::reach;
use super::chat::DistroLauncher;

/// As long as `gh` has on this computer.
const WAIT: Duration = Duration::from_secs(30);
/// What `gh` says when it fails is a few lines.
const ERR_BYTES: usize = 16 * 1024;

/// The distro chosen is on and cannot be asked right now.
pub const NOT_CONNECTED: &str = "The WSL distro chosen for the GitHub CLI is not connected right now. Check it in Settings → Machines, or use this computer's GitHub CLI there.";
/// The distro chosen has no `gh`.
pub const NOT_INSTALLED: &str = "The GitHub CLI (gh) isn't installed in the WSL distro chosen for it. Install it there, or use this computer's GitHub CLI in Settings → Machines.";
/// `gh` there did not finish in time.
pub const TOO_SLOW: &str = "GitHub took too long to answer";
/// The distro chosen for `glab` is on and cannot be asked right now.
pub const GLAB_NOT_CONNECTED: &str = "The WSL distro chosen for the GitLab CLI is not connected right now. Check it in Settings → Machines, or use this computer's GitLab CLI there.";
/// The distro chosen for `glab` has none.
pub const GLAB_NOT_INSTALLED: &str = "The GitLab CLI (glab) isn't installed in the WSL distro chosen for it. Install it there, or use this computer's GitLab CLI in Settings → Machines.";
/// `glab` there did not finish in time: GitLab's own sentence for it on this computer.
pub const GLAB_TOO_SLOW: &str = "GitLab did not respond in time.";

/// Every sentence of this module the user may read, for the test that keeps the UI's catalogs
/// whole.
#[cfg(test)]
pub const SENTENCES: [&str; 6] = [
    NOT_CONNECTED,
    NOT_INSTALLED,
    TOO_SLOW,
    GLAB_NOT_CONNECTED,
    GLAB_NOT_INSTALLED,
    GLAB_TOO_SLOW,
];

/// A connector CLI that may run in a distro, with what is said when it cannot.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Cli {
    pub program: &'static str,
    pub not_connected: &'static str,
    pub not_installed: &'static str,
    pub too_slow: &'static str,
}

/// GitHub's CLI (G1).
pub const GH: Cli = Cli {
    program: "gh",
    not_connected: NOT_CONNECTED,
    not_installed: NOT_INSTALLED,
    too_slow: TOO_SLOW,
};
/// GitLab's CLI (G2).
pub const GLAB: Cli = Cli {
    program: "glab",
    not_connected: GLAB_NOT_CONNECTED,
    not_installed: GLAB_NOT_INSTALLED,
    too_slow: GLAB_TOO_SLOW,
};

/// The machine Connections' `cli` runs on: the distro the user chose for it while that distro is
/// turned on and the Lab is, else this computer. A choice left for a distro that was turned off
/// does nothing until it is on again.
pub fn chosen_for(settings: &crate::settings::Settings, cli: Cli) -> Option<MachineId> {
    let machine = if cli == GLAB {
        settings.gitlab_machine.as_ref()?
    } else {
        settings.connector_machine.as_ref()?
    };
    settings.machines_on().contains(machine).then(|| machine.clone())
}

/// Reads up to `limit` bytes; whether there was more.
async fn bounded(
    mut from: impl tokio::io::AsyncRead + Unpin,
    limit: usize,
) -> std::io::Result<(Vec<u8>, bool)> {
    let mut out = Vec::new();
    let mut chunk = [0u8; 16 * 1024];
    loop {
        let n = from.read(&mut chunk).await?;
        if n == 0 {
            return Ok((out, false));
        }
        if out.len() + n > limit {
            out.extend_from_slice(&chunk[..limit - out.len()]);
            return Ok((out, true));
        }
        out.extend_from_slice(&chunk[..n]);
    }
}

/// Runs `command` on `launcher`'s machine, in `home` there: its program by name, its arguments
/// and the variables it sets, `input` on its standard input, at most `limit` bytes kept of what
/// it prints.
pub async fn run_on(
    cli: Cli,
    launcher: &dyn Launcher,
    home: &Path,
    command: &tokio::process::Command,
    input: Option<&[u8]>,
    limit: usize,
) -> Result<Ran, Error> {
    let from = command.as_std();
    let Some(program) = from.get_program().to_str() else {
        return Err(Error::Other("can't run gh: its name is not text".into()));
    };
    let mut there = launcher.command(program);
    there.args(from.get_args()).current_dir(home);
    for (name, value) in from.get_envs() {
        match value {
            Some(value) => there.env(name, value),
            None => there.env_remove(name),
        };
    }
    // `gh` asks nothing of a terminal it does not have, on any machine.
    there.env("GH_PROMPT_DISABLED", "1").env("NO_COLOR", "1");
    let pipes = Pipes {
        stdin: input.is_some(),
        stderr: true,
        clean: false,
    };
    let ran = async {
        let mut child = launcher
            .start(&mut there, pipes)
            .await
            .map_err(|e| match e.kind() {
                std::io::ErrorKind::NotFound => Error::Unavailable(cli.not_installed.into()),
                _ => Error::Unavailable(e.to_string()),
            })?;
        let unreadable = |_| Error::Other("can't read gh output".into());
        if let Some(input) = input {
            let mut stdin = child
                .stdin
                .take()
                .ok_or_else(|| Error::Other("GitHub input was unavailable.".into()))?;
            stdin.write_all(input).await.map_err(unreadable)?;
            let _ = stdin.shutdown().await;
        }
        let out = child
            .stdout
            .take()
            .ok_or_else(|| Error::Other("GitHub output was unavailable.".into()))?;
        let err = child.stderr.take();
        let (out, err) = tokio::join!(bounded(out, limit), async {
            match err {
                Some(err) => bounded(err, ERR_BYTES).await,
                None => Ok((Vec::new(), false)),
            }
        });
        let ((stdout, cut), (stderr, _)) = (out.map_err(unreadable)?, err.map_err(unreadable)?);
        if cut {
            // The rest is not read: the process goes with what it still had to say.
            child.start_kill();
        }
        let exit = child
            .wait()
            .await
            .map_err(|e| Error::Unavailable(e.to_string()))?;
        Ok(Ran {
            success: exit.success(),
            stdout,
            stderr,
            cut,
        })
    };
    tokio::time::timeout(WAIT, ran)
        .await
        .map_err(|_| Error::Other(cli.too_slow.into()))?
}

/// The app's runner for the connectors' CLIs.
pub struct Chosen(pub AppHandle);

impl Runner for Chosen {
    fn run<'a>(
        &'a self,
        command: &'a tokio::process::Command,
        input: Option<&'a [u8]>,
        limit: usize,
    ) -> vults_connectors::elsewhere::Answer<'a> {
        Box::pin(async move {
            // Only the CLIs the user can choose a machine for; anything else runs here.
            let program = command.as_std().get_program();
            let cli = [GH, GLAB].into_iter().find(|cli| program == cli.program)?;
            let app = &self.0;
            let machine = {
                let settings = app.try_state::<crate::settings::SettingsState>()?;
                let settings = settings.0.lock().ok()?;
                chosen_for(&settings, cli)?
            };
            // Chosen and on, but not connected: said, never answered by this computer's CLI
            // in its place (another login, another account).
            if reach(app, &machine).is_err() {
                return Some(Err(Error::Unavailable(cli.not_connected.into())));
            }
            let home = app.try_state::<super::page::Machines>().and_then(|machines| {
                match machines.statuses().get(&machine).map(|s| s.state.clone()) {
                    Some(State::Connected { home, .. }) => Some(home),
                    _ => None,
                }
            });
            let Some(home) = home else {
                return Some(Err(Error::Unavailable(cli.not_connected.into())));
            };
            let launcher = DistroLauncher::new(app, machine);
            Some(run_on(cli, &launcher, Path::new(&home), command, input, limit).await)
        })
    }
}

/// Offers every connector CLI to the machine the user chose, from now on.
pub fn install(app: &AppHandle) {
    vults_connectors::elsewhere::set_runner(Some(std::sync::Arc::new(Chosen(app.clone()))));
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use vults_core::labs::Lab;

    #[test]
    fn a_distros_gh_is_used_only_while_that_distro_is_on_and_the_lab_is() {
        let arch = MachineId::wsl("Arch").unwrap();
        let mut settings = crate::settings::Settings::default();
        assert_eq!(
            chosen_for(&settings, GH),
            None,
            "this computer's, with nothing chosen"
        );
        settings.connector_machine = Some(arch.clone());
        assert_eq!(
            chosen_for(&settings, GH),
            None,
            "chosen, but the distro is not turned on"
        );
        settings.machines.insert(arch.clone());
        assert_eq!(chosen_for(&settings, GH), None, "and the Lab is off");
        settings.labs.insert(Lab::Wsl.id().into(), true);
        assert_eq!(chosen_for(&settings, GH), Some(arch.clone()));
        // A choice of another distro than the ones turned on is this computer's again.
        settings.connector_machine = MachineId::wsl("Gone");
        assert_eq!(chosen_for(&settings, GH), None);
        // `glab`'s choice is its own: `gh`'s says nothing of it, and the other way round.
        assert_eq!(chosen_for(&settings, GLAB), None);
        settings.gitlab_machine = Some(arch.clone());
        assert_eq!(chosen_for(&settings, GLAB), Some(arch.clone()));
        assert_eq!(chosen_for(&settings, GH), None);
        settings.forget_machine(&arch);
        assert_eq!(chosen_for(&settings, GLAB), None, "forgotten with its machine");
    }

    #[test]
    fn every_sentence_is_in_the_uis_catalogs() {
        let table = include_str!("../../../ui/src/connectors.ts");
        for sentence in SENTENCES {
            assert!(table.contains(sentence), "missing in connectors.ts: {sentence}");
        }
    }

    #[tokio::test]
    async fn output_is_kept_up_to_the_limit_and_said_when_cut() {
        let text = b"0123456789".repeat(10);
        assert_eq!(bounded(&text[..], 200).await.unwrap(), (text.clone(), false));
        let (kept, cut) = bounded(&text[..], 25).await.unwrap();
        assert_eq!((kept.as_slice(), cut), (&text[..25], true));
        assert_eq!(bounded(&b""[..], 0).await.unwrap(), (Vec::new(), false));
    }
}
