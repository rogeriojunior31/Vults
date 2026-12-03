//! A CLI (gh, glab) with the Windows job that ends whatever it starts (git, a credential helper)
//! when the call times out, is dropped, or the app quits; elsewhere, the process as it is.

use std::process::Output;
use tokio::process::{Child, Command};

pub(crate) struct Contained {
    pub(crate) child: Child,
    #[cfg(windows)]
    job: Option<vults_peer::job::TreeJob>,
}

/// `cmd.spawn()`, in a job on Windows; a job that cannot be made leaves the CLI as it was.
pub(crate) fn spawn(cmd: &mut Command) -> std::io::Result<Contained> {
    #[cfg(windows)]
    {
        cmd.creation_flags(vults_peer::job::SUSPENDED_NO_WINDOW);
        let mut child = cmd.spawn()?;
        let contained = match (child.raw_handle(), child.id()) {
            (Some(handle), Some(pid)) => vults_peer::job::contain(handle, pid),
            _ => Err(std::io::Error::other("The CLI exited before it started.")),
        };
        match contained {
            Ok(job) => Ok(Contained { child, job }),
            Err(e) => {
                let _ = child.start_kill();
                Err(e)
            }
        }
    }
    #[cfg(not(windows))]
    Ok(Contained { child: cmd.spawn()? })
}

/// `cmd.output()`, contained: the job lives until the CLI's output is in.
pub(crate) async fn output(cmd: &mut Command) -> std::io::Result<Output> {
    let contained = spawn(
        cmd.stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped()),
    )?;
    #[cfg(windows)]
    let _job = contained.job;
    contained.child.wait_with_output().await
}

#[cfg(all(test, windows))]
#[allow(clippy::unwrap_used)]
mod tests {
    use std::time::{Duration, Instant};

    /// A shell that starts a grandchild, as gh starts git or a credential helper.
    fn shell(marker: &std::path::Path) -> tokio::process::Command {
        let script = format!(
            "start /b \"\" powershell.exe -NoProfile -Command \"$PID | Out-File -Encoding ascii '{}'; Start-Sleep 60\" & ping -n 60 127.0.0.1 >nul",
            marker.display()
        );
        let mut cmd = tokio::process::Command::new("cmd.exe");
        cmd.raw_arg(format!("/d /s /c \"{script}\""))
            .stdout(std::process::Stdio::null())
            .kill_on_drop(true);
        cmd
    }

    async fn grandchild(marker: &std::path::Path) -> u32 {
        let deadline = Instant::now() + Duration::from_secs(20);
        loop {
            if let Some(pid) = std::fs::read_to_string(marker)
                .ok()
                .and_then(|s| s.trim().parse().ok())
            {
                return pid;
            }
            assert!(Instant::now() < deadline, "the grandchild never started");
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    }

    async fn gone(pid: u32) -> bool {
        let deadline = Instant::now() + Duration::from_secs(10);
        while Instant::now() < deadline {
            if vults_peer::process_birth(pid) == Some(None) {
                return true;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        false
    }

    /// A timed-out or dropped CLI takes what it started with it, not just itself.
    #[tokio::test]
    async fn a_dropped_cli_ends_what_it_started() {
        let marker = std::env::temp_dir().join(format!("vults-contained-{}", std::process::id()));
        let _ = std::fs::remove_file(&marker);
        let contained = super::spawn(&mut shell(&marker)).unwrap();
        let tree = grandchild(&marker).await;
        drop(contained);
        let ended = gone(tree).await;
        if !ended {
            let _ = std::process::Command::new("taskkill")
                .args(["/PID", &tree.to_string(), "/F"])
                .output();
        }
        let _ = std::fs::remove_file(&marker);
        assert!(ended, "the grandchild outlived its CLI");
    }
}
