//! How Vults asks an agent's CLI where it stands: its version, whether it is signed in, and the
//! command that signs it in. One spec per agent, by its registry id; the runner is in
//! `vults-chat` (it starts processes), the snapshot the user sees is the app's.

/// How the CLI says whether it is signed in. Only the yes or no is read, never the account.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Auth {
    /// `claude auth status`: a JSON object with `loggedIn`.
    ClaudeStatus,
    /// `codex login status`: "Logged in" on output or error.
    CodexStatus,
    /// `grok whoami`: "Not logged in" when signed out (it exits 0 either way).
    GrokWhoami,
    /// It has no command that says: its first turn tells.
    Unknown,
}

/// One agent's probe.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Probe {
    /// The program, as the registry runs it.
    pub program: &'static str,
    /// The arguments that print its version; none when asking costs too much (it is then
    /// installed when found, its version unknown).
    pub version: Option<&'static [&'static str]>,
    pub auth: Auth,
    /// The whole command that signs it in, run in a terminal for the user; none when it signs in
    /// elsewhere (its own app, a key in its config).
    pub login: Option<&'static [&'static str]>,
}

const VERSION: Option<&[&str]> = Some(&["--version"]);

/// The probe of the agent `id`; none for one Vults does not know.
pub fn probe(id: &str) -> Option<Probe> {
    let entry = crate::registry::ALL.iter().find(|e| e.id == id)?;
    let (version, auth, login): (
        Option<&'static [&'static str]>,
        Auth,
        Option<&'static [&'static str]>,
    ) = match id {
        "claude" => (VERSION, Auth::ClaudeStatus, Some(&["claude", "auth", "login"])),
        "codex" => (VERSION, Auth::CodexStatus, Some(&["codex", "login"])),
        // Each start of `agy` unpacks its runtime (about a gigabyte): found is enough.
        "antigravity" => (None, Auth::Unknown, Some(&["agy", "acp", "--login"])),
        "opencode" => (VERSION, Auth::Unknown, Some(&["opencode", "auth", "login"])),
        // Both sign in with a device code in the terminal (their docs: `copilot login`, `kimi login`).
        "copilot" => (VERSION, Auth::Unknown, Some(&["copilot", "login"])),
        "kimi" => (VERSION, Auth::Unknown, Some(&["kimi", "login"])),
        // `grok login` opens the browser; `grok whoami` prints "Not logged in" until then.
        "grok" => (VERSION, Auth::GrokWhoami, Some(&["grok", "login"])),
        _ => (VERSION, Auth::Unknown, None),
    };
    Some(Probe {
        program: entry.command,
        version,
        auth,
        login,
    })
}

/// The version a CLI printed: its first `x.y` or `x.y.z` (with a pre-release tag), wherever on
/// its first lines it stands (`claude 2.1.3 (Claude Code)`, `codex-cli 0.50.0`, `v1.4.0`).
pub fn parse_version(text: &str) -> Option<String> {
    text.lines().take(5).find_map(|line| {
        line.split(|c: char| c.is_whitespace() || c == '(' || c == ',')
            .map(|word| word.trim_start_matches(['v', 'V']))
            .find(|word| {
                let mut parts = word.split('.');
                let numeric = |p: Option<&str>| {
                    p.is_some_and(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()))
                };
                numeric(parts.next()) && {
                    let minor = parts.next();
                    minor.is_some_and(|m| m.bytes().next().is_some_and(|b| b.is_ascii_digit()))
                }
            })
            .map(|word| word.trim_end_matches(['.', ')']).to_string())
    })
}

/// Whether a run said the program is not there although something stood in for it: Windows'
/// `cmd.exe` running a shim whose target is gone exits 9009 and says so in the system's language.
pub fn not_found(code: Option<i32>, stderr: &str) -> bool {
    if code == Some(9009) {
        return true;
    }
    let said = stderr.to_lowercase();
    [
        "is not recognized as an internal or external command",
        "n'est pas reconnu en tant que commande interne",
        "no se reconoce como un comando interno o externo",
        "nicht als interner oder externer befehl",
        "não é reconhecido como um comando interno", // check-english:allow (cmd's own words)
        "command not found",
    ]
    .iter()
    .any(|phrase| said.contains(phrase))
}

/// Whether `path` is a launcher that resolves the real program on each run (an npm `.cmd`, a
/// mise or volta shim, a script): its own file says nothing of the version behind it, so a
/// version read through it is kept only a while.
pub fn is_launcher(path: &std::path::Path, head: &[u8]) -> bool {
    let text = path.to_string_lossy().to_lowercase().replace('\\', "/");
    let ext = path.extension().and_then(|e| e.to_str()).map(str::to_lowercase);
    matches!(ext.as_deref(), Some("cmd" | "bat" | "ps1" | "shim"))
        || ["/shims/", "/.volta/", "/aqua/", "/node_modules/.bin/"]
            .iter()
            .any(|dir| text.contains(dir))
        || head.starts_with(b"#!")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_version_is_read_from_what_each_cli_prints() {
        assert_eq!(parse_version("2.1.3 (Claude Code)").as_deref(), Some("2.1.3"));
        assert_eq!(parse_version("codex-cli 0.50.0\n").as_deref(), Some("0.50.0"));
        assert_eq!(parse_version("opencode v1.18.35").as_deref(), Some("1.18.35"));
        assert_eq!(
            parse_version("kimi, version 1.2.0-beta.1").as_deref(),
            Some("1.2.0-beta.1")
        );
        assert_eq!(
            parse_version("grok 2.0.13 (c886b8920efa, public 1.0.104) [unified]").as_deref(),
            Some("2.0.13")
        );
        assert_eq!(parse_version("Usage: tool [options]"), None);
        assert_eq!(parse_version(""), None);
    }

    #[test]
    fn a_missing_program_behind_a_shim_is_told_apart_from_a_failure() {
        assert!(not_found(Some(9009), ""));
        assert!(not_found(
            Some(1),
            "'codex' is not recognized as an internal or external command,"
        ));
        assert!(not_found(
            Some(1),
            "\"codex\" n'est pas reconnu en tant que commande interne"
        ));
        assert!(!not_found(Some(1), "error: unknown flag --version"));
        assert!(!not_found(Some(0), ""));
    }

    #[test]
    fn a_launcher_is_told_from_the_program_itself() {
        use std::path::Path;
        assert!(is_launcher(
            Path::new(r"C:\Users\me\AppData\Roaming\npm\codex.cmd"),
            b"@ECHO off"
        ));
        assert!(is_launcher(
            Path::new("/home/me/.local/share/mise/shims/agy"),
            b"\x7fELF"
        ));
        assert!(is_launcher(
            Path::new("/usr/local/bin/claude"),
            b"#!/usr/bin/env node"
        ));
        assert!(!is_launcher(Path::new("/home/me/.local/bin/claude"), b"\x7fELF"));
    }

    #[test]
    fn every_agent_has_a_probe_and_the_known_ones_sign_in() {
        for entry in &crate::registry::ALL {
            let probe = probe(entry.id).expect(entry.id);
            assert_eq!(probe.program, entry.command);
            if let Some(login) = probe.login {
                assert_eq!(login[0], entry.command, "{} signs in with its own CLI", entry.id);
            }
        }
        assert_eq!(probe("claude").unwrap().auth, Auth::ClaudeStatus);
        assert!(probe("nobody").is_none());
    }
}
