//! Reads Antigravity's subscription quota windows by running `agy usage --json`.

use std::ffi::{OsStr, OsString};
use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;

use vults_agents::usage::Window;

const USAGE_TIMEOUT: Duration = Duration::from_secs(10);

pub(crate) fn search_paths() -> Option<OsString> {
    vults_agents::shell_env()
        .into_iter()
        .find(|(k, _)| k.eq_ignore_ascii_case("PATH"))
        .map(|(_, v)| v)
        .or_else(|| std::env::var_os("PATH"))
}

/// Locates `agy` on the login shell's `PATH` (or the app's own `PATH`).
pub(crate) fn find_agy() -> Option<PathBuf> {
    let path = search_paths()?;
    vults_chat::find_on_path(OsStr::new("agy"), &path)
}

/// Whether `agy` is installed and reachable on `PATH`.
pub(crate) fn agy_installed() -> bool {
    find_agy().is_some()
}

/// Runs `agy usage --json` with a bounded timeout and parses the reported quota windows.
pub(crate) async fn read() -> Result<Vec<Window>, String> {
    let exe = find_agy().ok_or_else(|| "Antigravity CLI not found".to_string())?;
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
        .map_err(|_| "Antigravity did not answer".to_string())?
        .map_err(|e| format!("Could not run Antigravity: {e}"))?;
    if !output.status.success() {
        return Err(format!("agy usage exited with {}", output.status));
    }
    let stdout =
        String::from_utf8(output.stdout).map_err(|_| "Antigravity returned invalid UTF-8".to_string())?;
    vults_agents::usage::parse_antigravity_usage(&stdout)
        .ok_or_else(|| "Could not parse Antigravity usage".to_string())
}
