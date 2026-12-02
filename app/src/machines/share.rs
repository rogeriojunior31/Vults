//! A roost's shared instructions file in a WSL distro (docs/dev/wsl.md, D13): whether Claude
//! Code reads the `AGENTS.md` of a distro repository, and the import that makes it, previewed and
//! written by the distro's bridge with the code the app runs for its own repositories
//! (`vults_workspace::share`). The write goes only with the fingerprint of the diff the user saw.

use tauri::AppHandle;
use vults_core::MachineId;
use vults_protocol::bridge::ops;

use super::agents::{CALL_TIMEOUT, call, reach};
use super::workspace::sentence;

/// How a file of a distro is named in the Nest's preview, for the write to name it again:
/// `wsl:<distro>:<path>`. A distro's name holds no `/` and its path starts with one, so the two
/// parts never mix (the policies' subjects are spelled the same way).
pub fn file_of(machine: &MachineId, path: &str) -> String {
    format!("{machine}:{path}")
}

/// The machine and the path a [`file_of`] names; none for a file of this computer.
pub fn parse(file: &str) -> Option<(MachineId, String)> {
    let rest = file.strip_prefix("wsl:")?;
    // The first `:/`: a distro's name may hold a `:`, never a `/`.
    let at = rest.find(":/")?;
    let (distro, path) = (&rest[..at], &rest[at + 1..]);
    if !ops::is_distro_path(path) {
        return None;
    }
    Some((MachineId::wsl(distro)?, path.to_string()))
}

/// `shared`, `offer` or empty for the repository `cwd` is in; empty when the distro cannot be
/// asked (the Nest then offers nothing, as for a repository with no `AGENTS.md`).
pub async fn sharing(app: &AppHandle, machine: &MachineId, cwd: &str) -> String {
    let Ok(requests) = reach(app, machine) else {
        return String::new();
    };
    let asked = ops::Folder { cwd: cwd.into() };
    call::<ops::Sharing>(&requests, ops::ROOST_SHARE, &asked, CALL_TIMEOUT)
        .await
        .map(|s| s.agents)
        .unwrap_or_default()
}

/// The change for the repository `cwd` is in, read in the distro.
pub async fn preview(app: &AppHandle, machine: &MachineId, cwd: &str) -> Result<ops::SharePreview, String> {
    let requests = reach(app, machine).map_err(|why| sentence(why).to_string())?;
    let asked = ops::Folder { cwd: cwd.into() };
    call::<ops::Outcome<ops::SharePreview>>(&requests, ops::ROOST_SHARE_PREVIEW, &asked, CALL_TIMEOUT)
        .await
        .map_err(|why| sentence(why).to_string())?
        .into_result()
}

/// The change the user saw, written in the distro.
pub async fn apply(
    app: &AppHandle,
    machine: &MachineId,
    cwd: &str,
    file: &str,
    fingerprint: &str,
) -> Result<ops::Applied, String> {
    let requests = reach(app, machine).map_err(|why| sentence(why).to_string())?;
    let asked = ops::ShareApply {
        cwd: cwd.into(),
        file: file.into(),
        fingerprint: fingerprint.into(),
    };
    call::<ops::Outcome<ops::Applied>>(&requests, ops::ROOST_SHARE_APPLY, &asked, CALL_TIMEOUT)
        .await
        .map_err(|why| sentence(why).to_string())?
        .into_result()
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn a_distro_file_is_named_with_its_machine_and_read_back_whole() {
        let arch = MachineId::wsl("Arch").unwrap();
        let named = file_of(&arch, "/home/ana/site/CLAUDE.md");
        assert_eq!(named, "wsl:Arch:/home/ana/site/CLAUDE.md");
        assert_eq!(parse(&named), Some((arch, "/home/ana/site/CLAUDE.md".into())));
        assert_eq!(parse(r"C:\w\site\CLAUDE.md"), None, "this computer's");
        assert_eq!(parse("/w/site/CLAUDE.md"), None, "this computer's, on Linux");
        assert_eq!(parse("wsl:Arch:relative/CLAUDE.md"), None);
        assert_eq!(parse("wsl::/x"), None);
        let odd = MachineId::wsl("a:b").unwrap();
        assert_eq!(
            parse(&file_of(&odd, "/x:y/CLAUDE.md")),
            Some((odd, "/x:y/CLAUDE.md".into()))
        );
    }
}
