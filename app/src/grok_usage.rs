//! Reads Grok Build's plan limit by running `grok usage --json`: the CLI asks its own service with
//! its own sign-in; Vults sends nothing itself.

use std::ffi::OsStr;
use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;

use vults_agents::grok_usage::Plan;

const USAGE_TIMEOUT: Duration = Duration::from_secs(15);

/// Locates `grok` on the login shell's `PATH` (or the app's own `PATH`).
pub(crate) fn find_grok() -> Option<PathBuf> {
    let path = super::antigravity_usage::search_paths()?;
    vults_chat::find_on_path(OsStr::new("grok"), &path)
}

pub(crate) fn grok_installed() -> bool {
    find_grok().is_some()
}

/// Runs `grok usage --json` with a bounded timeout and parses the plan's window.
pub(crate) async fn read() -> Result<Plan, String> {
    let exe = find_grok().ok_or_else(|| "Grok Build not found".to_string())?;
    let mut cmd = tokio::process::Command::new(&exe);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000);
    cmd.args(["usage", "--json"])
        .envs(vults_agents::shell_env())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let output = tokio::time::timeout(USAGE_TIMEOUT, cmd.output())
        .await
        .map_err(|_| "Grok Build did not answer".to_string())?
        .map_err(|e| format!("Could not run Grok Build: {e}"))?;
    if !output.status.success() {
        return Err(format!("grok usage exited with {}", output.status));
    }
    let stdout =
        String::from_utf8(output.stdout).map_err(|_| "Grok Build returned invalid UTF-8".to_string())?;
    vults_agents::grok_usage::parse_plan(&stdout, super::epoch_now())
        .ok_or_else(|| "Could not parse Grok Build usage".to_string())
}
