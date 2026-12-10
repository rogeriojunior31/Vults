//! A card's risk line (K3): what could go wrong, read from the tool and its input by the same fixed
//! rules the policies use (`policy::classify`), never by a model; and whether what it acts on is
//! outside the session's project folder. Only what the agent reported is compared: an unknown
//! folder, a relative path or one that climbs (`..`) gives no warning rather than a guess.
//! It informs; it never answers a card (rule 2).

use serde::Serialize;

use crate::policy::{self, Class, Confidence};
use crate::{Ask, fspath};

/// The worst a call can do, as its card says it in one line.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum Risk {
    /// Deletes or overwrites for good (`rm`, a forced push).
    Destructive,
    /// Acts beyond this computer: a push, a message, a deploy.
    External,
    /// Runs code the rules can't read (`go test`, a script, an unread subcommand): it may do anything,
    /// the network included. Said apart from `External`: a guess is not a push.
    Opaque,
    /// Reaches the network; what comes back is untrusted.
    Network,
    /// Costs money or quota.
    Spend,
    /// Changes files on this computer.
    Writes,
    /// Runs a command here: the shell's reading never calls one a plain read, so it may change files.
    Runs,
    /// A tool the rules don't know (an MCP tool among them): it may change anything it reaches.
    Unknown,
    /// Only reads this computer.
    Reads,
}

/// The tools whose target is a file or a folder they read or change.
const FILE_TOOLS: &[&str] = &[
    "Read",
    "Edit",
    "MultiEdit",
    "Write",
    "NotebookEdit",
    "NotebookRead",
    "LS",
    "Glob",
    "Grep",
    "read_file",
    "write_file",
    "replace",
    "list_directory",
    "read",
    "edit",
    "write",
    "list",
];

/// The risk of a call, from its whole text (`ask.full` when the card shows only the start).
pub fn of(tool: &str, target: &str, ask: &Ask) -> Risk {
    let whole = match &ask.full {
        Some(full) => format!("{tool} · {full}"),
        None => target.to_owned(),
    };
    let c = policy::classify(tool, &whole);
    match c.class {
        Class::Write { destructive: true } => Risk::Destructive,
        Class::External if c.confidence == Confidence::Guessed => Risk::Opaque,
        Class::External => Risk::External,
        Class::ReadExternal => Risk::Network,
        Class::Spend => Risk::Spend,
        Class::Write { destructive: false } if policy::is_shell(tool) => Risk::Runs,
        Class::Write { destructive: false } if c.confidence == Confidence::Guessed => Risk::Unknown,
        Class::Write { destructive: false } => Risk::Writes,
        Class::Read => Risk::Reads,
    }
}

/// What the call acts on that lies outside `root` (the session's project folder), when both are
/// known: the folder it runs in (`cwd`, the tool's own or the agent's) and, for a file tool, its
/// path. None when inside, or when it can't be told.
pub fn outside(root: Option<&str>, cwd: Option<&str>, tool: &str, target: &str, ask: &Ask) -> Option<String> {
    let root = root.filter(|r| fspath::key(r).is_some())?;
    let out = |path: &str| fspath::key(path).is_some() && !fspath::inside(path, root);
    if FILE_TOOLS.contains(&tool) && !ask.cut {
        let path = policy::command_of(target).trim();
        let whole = if fspath::key(path).is_some() {
            Some(path.to_owned())
        } else if !path.is_empty() && !path.starts_with('~') && tool != target {
            // Relative to the folder it runs in, when that one is known.
            cwd.filter(|c| fspath::key(c).is_some())
                .map(|c| fspath::join(c, path))
        } else {
            None
        };
        if let Some(p) = whole.filter(|p| out(p)) {
            return Some(p);
        }
    }
    cwd.filter(|c| out(c)).map(str::to_owned)
}

/// Whether `tool` is a non-destructive file-edit tool acting strictly inside `folder` (never
/// outside-folder, never under `.git`, never climbing `..`), eligible for `ChatAccess::AcceptEdits`.
pub fn is_safe_project_edit(
    folder: &str,
    tool: &str,
    input_path: Option<&str>,
    target: &str,
    ask: &Ask,
) -> bool {
    if !matches!(tool, "Edit" | "MultiEdit" | "Write" | "NotebookEdit") {
        return false;
    }
    if crate::policies::destructive(tool, target, ask) {
        return false;
    }
    let Some(root) = fspath::key(folder).filter(|r| !fspath::is_top(r)) else {
        return false;
    };
    let Some(raw) = input_path.map(str::trim).filter(|p| !p.is_empty()) else {
        return false;
    };
    if raw.starts_with('~') {
        return false;
    }
    if raw
        .split(['/', '\\'])
        .any(|c| c == ".." || c.eq_ignore_ascii_case(".git"))
    {
        return false;
    }
    let windows = fspath::is_windows(&root);
    let resolved = match fspath::key(raw) {
        Some(abs) => abs,
        None if windows => format!("{root}/{}", raw.replace('\\', "/").to_lowercase()),
        None => format!("{root}/{raw}"),
    };
    let Some(resolved) = fspath::key(&resolved) else {
        return false;
    };
    fspath::inside(&resolved, &root) && outside(Some(folder), Some(folder), tool, target, ask).is_none()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ask() -> Ask {
        Ask::default()
    }

    #[test]
    fn each_kind_of_call_gets_its_line() {
        let cases = [
            ("Bash", "Bash · rm -rf build", Risk::Destructive),
            ("Bash", "Bash · git push --force", Risk::Destructive),
            ("Bash", "Bash · git push", Risk::External),
            ("Bash", "Bash · curl https://example.com", Risk::External),
            ("WebFetch", "WebFetch · https://example.com", Risk::Network),
            ("Bash", "Bash · cargo test", Risk::Runs),
            ("Edit", "Edit · /w/src/main.rs", Risk::Writes),
            ("write_file", "write_file · /w/a.txt", Risk::Writes),
            ("Read", "Read · /w/src/main.rs", Risk::Reads),
            ("Bash", "Bash · ls -la", Risk::Runs),
            ("run_shell_command", "run_shell_command · ls src", Risk::Runs),
            // Code the rules can't read is a guess: said apart from a push.
            ("Bash", "Bash · make", Risk::Opaque),
            ("Bash", "Bash · go test ./internal/...", Risk::Opaque),
            ("Grep", "Grep · /w", Risk::Reads),
            (
                "mcp__github__create_issue",
                "mcp__github__create_issue",
                Risk::Unknown,
            ),
            ("SomethingNew", "SomethingNew · x", Risk::Unknown),
        ];
        for (tool, target, want) in cases {
            assert_eq!(of(tool, target, &ask()), want, "{target}");
        }
        // The whole command decides, not the cut start the card shows.
        let cut = Ask {
            full: Some("echo hi && rm -rf /".into()),
            cut: true,
            ..Ask::default()
        };
        assert_eq!(of("Bash", "Bash · echo hi", &cut), Risk::Destructive);
    }

    #[test]
    fn outside_the_project_only_when_both_folders_are_known() {
        /// Project folder, the folder it runs in, tool, target, and the warning's path.
        type Case<'a> = (
            Option<&'a str>,
            Option<&'a str>,
            &'a str,
            &'a str,
            Option<&'a str>,
        );
        let root = Some("/home/me/site");
        let cases: [Case; 12] = [
            // A file tool's own path.
            (
                root,
                Some("/home/me/site"),
                "Edit",
                "Edit · /home/me/site/src/a.rs",
                None,
            ),
            (
                root,
                Some("/home/me/site"),
                "Edit",
                "Edit · /etc/hosts",
                Some("/etc/hosts"),
            ),
            (
                root,
                Some("/home/me/site"),
                "Read",
                "Read · /home/me/site-old/a",
                Some("/home/me/site-old/a"),
            ),
            // Relative to where it runs.
            (root, Some("/home/me/site/src"), "Write", "Write · a.rs", None),
            (
                root,
                Some("/home/me"),
                "Write",
                "Write · notes.md",
                Some("/home/me/notes.md"),
            ),
            // A command's folder (Codex's `workdir`, Qwen's `directory`, OpenCode's `cwd`).
            (
                root,
                Some("/tmp/build"),
                "Bash",
                "Bash · make",
                Some("/tmp/build"),
            ),
            (root, Some("/home/me/site/app"), "Bash", "Bash · make", None),
            // Unknown: no warning, never a guess.
            (None, Some("/tmp"), "Bash", "Bash · make", None),
            (root, None, "Bash", "Bash · make", None),
            (root, Some("child"), "Bash", "Bash · make", None),
            (root, Some("/home/me/site"), "Edit", "Edit · ../other/a.rs", None),
            (root, Some("/home/me/site"), "Read", "Read · ~/.ssh/config", None),
        ];
        for (root, cwd, tool, target, want) in cases {
            assert_eq!(
                outside(root, cwd, tool, target, &ask()).as_deref(),
                want,
                "{target} in {cwd:?}"
            );
        }
        // Windows spellings hold across case and slashes; a cut path is not read.
        assert_eq!(
            outside(
                Some(r"C:\Proj"),
                Some(r"c:\proj"),
                "Edit",
                r"Edit · C:/PROJ/src/a.rs",
                &ask()
            ),
            None
        );
        assert_eq!(
            outside(
                Some(r"C:\Proj"),
                Some(r"C:\Proj"),
                "Edit",
                r"Edit · D:\x.txt",
                &ask()
            )
            .as_deref(),
            Some(r"D:\x.txt")
        );
        let cut = Ask {
            cut: true,
            ..Ask::default()
        };
        assert_eq!(
            outside(root, Some("/home/me/site"), "Edit", "Edit · /etc/ho", &cut),
            None
        );
    }
}
