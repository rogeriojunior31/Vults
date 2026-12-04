//! What differs between agents: event names, tool names, where their config lives and what
//! the installer adds to it. Everything else in the app is agent-agnostic.

pub mod accounts;
mod antigravity;
pub mod antigravity_local;
mod antigravity_rules;
pub mod caps;
mod claude;
mod codex;
pub mod codex_runtime;
mod copilot;
mod cursor;
mod diff;
mod dirs;
pub mod driver;
mod droid;
mod gemini;
mod hermes;
pub mod install;
mod kimi;
pub mod metrics;
mod opencode;
mod other;
pub mod prices;
pub mod questions;
mod qwen;
pub mod registry;
pub mod rename;
pub mod resets;
pub mod servers;
pub mod skills;
pub mod usage;
#[cfg(feature = "sqlite")] pub mod usage_db;
pub mod usage_scan;

use std::path::{Path, PathBuf};

use serde_json::Value;
use vults_agent_config::HookEntry;
use vults_core::{AgentUpdate, Ask};
use vults_protocol::{AgentKind, Event};

pub use antigravity::{
    Antigravity, command as antigravity_command, metrics_files as antigravity_metrics_files,
    permission as antigravity_permission,
};
pub use antigravity_rules::{AgyRules, Verdict as AgyVerdict, card as agy_card};
pub use claude::{
    Claude, prompt_title, state_file as claude_state_file, title as claude_title, trusts as claude_trusts,
};
pub use codex::{Codex, Trust as CodexTrust, trust as codex_trust};
pub use copilot::Copilot;
pub use cursor::Cursor;
pub use dirs::{DIR_VARS, Dirs, codex_home, set_shell_env, shell_env};
pub use droid::Droid;
pub use gemini::Gemini;
pub use hermes::HERMES;
pub use kimi::KIMI;
pub use opencode::OPENCODE;
pub use qwen::Qwen;

pub trait Agent: Send + Sync {
    fn kind(&self) -> AgentKind;
    /// Normalizes a hook event; `None` for events the app ignores. The update's machine is left
    /// `local`: a message never says where its agent runs, the app sets what its listener said.
    fn parse(&self, event: &Event) -> Option<AgentUpdate>;
    /// The file the installer edits: in the agent's own folder, which its variable may move.
    fn config_file(&self, dirs: &Dirs) -> PathBuf;
    /// What the installer adds to that file.
    fn hook_entries(&self, hook_exe: &Path) -> Vec<HookEntry>;
    /// A statusLine command for the same file, when the agent reports usage only there.
    fn status_line(&self, _hook_exe: &Path) -> Option<String> {
        None
    }
    /// `config` with our entries (re)installed. Most agents keep Claude Code's `hooks` object.
    fn install(&self, config: &Value, hook_exe: &Path) -> Value {
        vults_agent_config::with_ours(config, &self.hook_entries(hook_exe), MARKER)
    }
    /// Why installing into `config` would overwrite something of the user's; nothing is written then.
    fn install_blocked(&self, config: &Value) -> Option<String> {
        vults_agent_config::hooks_taken(config).then(|| {
            "The \"hooks\" key in this file is not a list of hooks. Fix or remove it, then install.".into()
        })
    }
    /// `config` without our entries, and nothing else changed.
    fn uninstall(&self, config: &Value) -> Value {
        vults_agent_config::remove_ours(config, MARKER)
    }
    fn installed(&self, config: &Value) -> bool {
        vults_agent_config::has_ours(config, MARKER)
    }
    /// Our entries in `config` are exactly what [`Agent::install`] would write for `hook_exe`.
    fn up_to_date(&self, config: &Value, hook_exe: &Path) -> bool {
        vults_agent_config::ours_match(config, &self.hook_entries(hook_exe), MARKER)
    }
    /// The command of our first entry: which hook binary the config runs.
    fn our_command<'a>(&self, config: &'a Value) -> Option<&'a str> {
        vults_agent_config::our_command(config, MARKER)
    }
}

/// A built-in agent the installer sets up with hooks, by its kind. OpenCode loads a plugin
/// instead (see [`plugin`]); other tools install their hooks themselves.
pub fn agent(kind: AgentKind) -> Option<&'static dyn Agent> {
    registry::ALL.iter().find_map(|e| match e.setup {
        registry::Setup::Hooks(a) if e.wire == registry::Wire::Kind(kind) => Some(a),
        _ => None,
    })
}

/// An agent the installer can set up, by the name `--agent` gives it: the built-in ones, tools
/// that go by their own name but have a config we know how to edit, and the retired ones whose
/// hooks it only takes out.
pub fn installable(name: &str) -> Option<&'static dyn Agent> {
    match registry::of(name)?.setup {
        registry::Setup::Hooks(a) | registry::Setup::RemoveOnly(a) => Some(a),
        _ => None,
    }
}

/// An agent set up with a whole file of ours that it loads by itself (a plugin), instead of
/// entries in its config. `name` is what the plugin passes to `--agent`.
#[derive(Debug)]
pub struct PluginAgent {
    pub name: &'static str,
    /// Owned plugin files (entry point and optional manifest), rooted in the agent's own home.
    pub files: fn(&Dirs, &Path, &Path) -> Vec<(PathBuf, String)>,
}

/// An agent whose hooks are tables in a TOML config of its own (`[[hooks]]`), shared with
/// other tools; only ours are written or taken out (`vults_agent_config::toml`).
#[derive(Debug)]
pub struct TomlAgent {
    pub name: &'static str,
    /// Its config, read where the agent reads it.
    pub file: fn(&Dirs) -> PathBuf,
    /// The array of tables that holds the hooks.
    pub key: &'static str,
    /// Our tables, running `hook_exe`.
    pub tables: fn(&Path) -> Vec<vults_agent_config::toml::toml_edit::Table>,
}

/// A TOML-config agent the installer can set up, by the name its hooks run with.
pub fn toml_agent(name: &str) -> Option<&'static TomlAgent> {
    match registry::of(name)?.setup {
        registry::Setup::Toml(t) => Some(t),
        _ => None,
    }
}

/// A plugin agent the installer can set up, by the name its sessions arrive with.
pub fn plugin(name: &str) -> Option<&'static PluginAgent> {
    match registry::of(name)?.setup {
        registry::Setup::Plugin(p) => Some(p),
        _ => None,
    }
}

/// The line that makes a plugin file ours: a file without it is the user's and stays untouched.
pub fn plugin_marker() -> String {
    format!("Generated by {}", vults_brand::NAME)
}

/// Normalizes a hook event from any agent; `None` for events the app ignores.
pub fn parse(event: &Event) -> Option<AgentUpdate> {
    match event.agent {
        AgentKind::Other => other::parse(event),
        AgentKind::OpenCode => opencode::parse(event),
        kind => agent(kind)?.parse(event),
    }
}

/// CLI-native call identity survives normalization and never serves as an approval id.
fn call_id(payload: &Value) -> Option<String> {
    ["tool_use_id", "tool_call_id", "call_id"]
        .into_iter()
        .find_map(|key| payload.get(key)?.as_str().and_then(filled))
}

/// What the agent shows while a permission waits for a click in Vults (the island or the Nest).
const WAITING: &str = "Waiting for your answer in Vults";

/// Our entries are recognized by the hook binary's name in their command.
pub const MARKER: &str = vults_brand::HOOK_BIN;

/// `'<exe>' --agent <agent> <Event>`, safe for the POSIX shell the agents run hooks with
/// (Git Bash on Windows, hence forward slashes there).
pub fn hook_command(hook_exe: &Path, agent: &str, event: &str) -> String {
    if cfg!(windows) && agent == "codex" {
        // A plain path reads the same to cmd and PowerShell, whichever the session uses, and
        // starts no PowerShell of its own on every tool call; only another needs the wrapper.
        if let Some(exe) = plain_exe(hook_exe).filter(|e| plain_windows_exe(e)) {
            return format!("{exe} --agent {agent} {event}");
        }
        return windows_hook_command(hook_exe, agent, event);
    }
    let exe = hook_exe.to_string_lossy();
    let exe = if cfg!(windows) {
        exe.replace('\\', "/")
    } else {
        exe.into_owned()
    };
    format!("'{}' --agent {agent} {event}", exe.replace('\'', r"'\''"))
}

/// The shell an agent hands a hook's command line to on Windows. Elsewhere every agent runs
/// hooks with a POSIX shell, and [`shell_hook_command`] is [`hook_command`].
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WindowsShell {
    /// `cmd /c`: Antigravity, Droid, Kimi, and Qwen started outside Git Bash.
    Cmd,
    /// PowerShell: Cursor, and Copilot's `powershell` key.
    PowerShell,
}

/// [`hook_command`] for an agent that runs hooks through `shell` on Windows.
pub fn shell_hook_command(shell: WindowsShell, hook_exe: &Path, agent: &str, event: &str) -> String {
    if cfg!(windows) {
        windows_shell_command(shell, hook_exe, agent, event)
    } else {
        hook_command(hook_exe, agent, event)
    }
}

pub(crate) fn windows_shell_command(
    shell: WindowsShell,
    hook_exe: &Path,
    agent: &str,
    event: &str,
) -> String {
    let exe = hook_exe.to_string_lossy();
    let args = format!("--agent {agent} {event}");
    // Unquoted, such a path reads the same to cmd, PowerShell and Git Bash: the hook runs
    // whichever one the agent picks (Qwen's depends on how it was started).
    if let Some(plain) = plain_exe(hook_exe) {
        return format!("{plain} {args}");
    }
    match shell {
        // A Windows path cannot hold `"`. Only with no 8.3 name to use (they can be turned off):
        // Qwen's cmd mode breaks here, as Node escapes the quotes as `\"`, which cmd keeps.
        WindowsShell::Cmd => format!("\"{}\" {args}", exe.replace('\\', "/")),
        // A quoted string alone is an expression there: `&` runs it.
        WindowsShell::PowerShell => format!("& '{}' {args}", exe.replace('\'', "''")),
    }
}

/// The hook's path as it can go unquoted, with forward slashes: as written, or with its folder's
/// 8.3 short form (`C:/Users/FIRSTL~1/…/vults-hook.exe`) when that holds a space or a quote, as a
/// user name may. Only the folder: an update replaces the binary by renaming it, and the file's
/// own short name (`VULTS-~1.EXE`) would then name the one moved aside. None when neither.
fn plain_exe(hook_exe: &Path) -> Option<String> {
    let exe = hook_exe.to_string_lossy();
    if is_plain(&exe) {
        return Some(exe.replace('\\', "/"));
    }
    #[cfg(windows)]
    if let (Some(folder), Some(name)) = (hook_exe.parent(), hook_exe.file_name())
        && let Some(name) = name.to_str().filter(|n| is_plain(n))
        && let Some(short) = short_path(folder).filter(|s| is_plain(s))
    {
        return Some(format!(
            "{}/{name}",
            short.replace('\\', "/").trim_end_matches('/')
        ));
    }
    None
}

/// Windows' 8.3 name for an existing file; none when the volume keeps no such names.
#[cfg(windows)]
fn short_path(path: &Path) -> Option<String> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetShortPathNameW(long: *const u16, short: *mut u16, length: u32) -> u32;
    }
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut buffer = vec![0u16; 1024];
    // SAFETY: `wide` ends in a NUL and `buffer` holds `buffer.len()` characters.
    let n = unsafe { GetShortPathNameW(wide.as_ptr(), buffer.as_mut_ptr(), buffer.len() as u32) } as usize;
    if n == 0 || n >= buffer.len() {
        return None;
    }
    String::from_utf16(&buffer[..n]).ok()
}

/// No space and nothing any of the three shells reads specially.
fn is_plain(path: &str) -> bool {
    !path.is_empty()
        && path
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, '\\' | '/' | ':' | '.' | '-' | '_'))
}

/// An unquoted absolute Windows path, as [`windows_shell_command`] writes it.
fn plain_windows_exe(path: &str) -> bool {
    let bytes = path.as_bytes();
    let drive = bytes.len() > 3 && bytes[0].is_ascii_alphabetic() && &bytes[1..3] == b":/";
    (drive || path.starts_with("//")) && is_plain(path)
}

// Codex uses the session's shell, which can be either cmd.exe or PowerShell.
const WINDOWS_HOOK_PREFIX: &str = "powershell.exe -NoProfile -NonInteractive -Command \"& ([scriptblock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('";

fn windows_hook_command(hook_exe: &Path, agent: &str, event: &str) -> String {
    use base64::Engine;
    let exe = hook_exe.to_string_lossy().replace('\'', "''");
    // Encoding keeps shell metacharacters in paths out of both parent shells.
    let script = format!(
        "$OutputEncoding = [Text.UTF8Encoding]::new($false); [Console]::InputEncoding = [Text.UTF8Encoding]::new($false); [Console]::In.ReadToEnd() | & '{exe}' --agent {agent} {event}; exit $LASTEXITCODE"
    );
    let encoded = base64::engine::general_purpose::STANDARD.encode(script);
    format!("{WINDOWS_HOOK_PREFIX}{encoded}')))) # {MARKER}\"")
}

/// The hook binary a command from [`hook_command`] runs, as written there.
pub fn hook_exe_of(command: &str) -> Option<PathBuf> {
    if let Some(encoded) = command.strip_prefix(WINDOWS_HOOK_PREFIX) {
        use base64::Engine;
        let (encoded, _) = encoded.split_once("')))) # ")?;
        let script = base64::engine::general_purpose::STANDARD.decode(encoded).ok()?;
        let script = String::from_utf8(script).ok()?;
        let (_, quoted) = script.split_once(" | & '")?;
        let (exe, _) = quoted.rsplit_once("' --agent ")?;
        return Some(PathBuf::from(exe.replace("''", "'")));
    }
    if let Some(quoted) = command.strip_prefix("& '") {
        let (exe, _) = quoted.split_once("' --agent ")?;
        return Some(PathBuf::from(exe.replace("''", "'")));
    }
    if let Some(quoted) = command.strip_prefix('"') {
        let (exe, _) = quoted.split_once("\" --agent ")?;
        return Some(PathBuf::from(exe));
    }
    if let Some((exe, _)) = command.split_once(" --agent ")
        && plain_windows_exe(exe)
    {
        return Some(PathBuf::from(exe));
    }
    let quoted = command.strip_prefix('\'')?;
    let end = quoted.find("' --agent ")?;
    Some(PathBuf::from(quoted[..end].replace(r"'\''", "'")))
}

/// The hook binary our entries in `config` run, when they are what `hook_exe` would get except
/// for that path (another data folder, another build). Saying "an older version" then would send
/// the user looking for an update that does not exist.
pub fn other_hook(agent: &dyn Agent, config: &Value, hook_exe: &Path) -> Option<PathBuf> {
    let exe = hook_exe_of(agent.our_command(config)?)?;
    (!agent.up_to_date(config, hook_exe) && agent.up_to_date(config, &exe)).then_some(exe)
}

/// What a step shows next to its verb, most specific field first.
const DETAIL_FIELDS: &[&str] = &[
    "command",
    "file_path",
    "path",
    "notebook_path",
    "url",
    "query",
    "pattern",
];
/// What an approval card shows: the exact thing Allow authorizes.
const TARGET_FIELDS: &[&str] = &[
    "command",
    "file_path",
    "path",
    "notebook_path",
    "url",
    "query",
    "pattern",
    "prompt",
    "description",
    // ExitPlanMode's: the plan Allow approves.
    "plan",
];

fn first_field<'a>(input: &'a serde_json::Value, fields: &[&'static str]) -> Option<(&'static str, &'a str)> {
    fields.iter().find_map(|&f| {
        let v = input.get(f)?.as_str()?.trim();
        (!v.is_empty()).then_some((f, v))
    })
}

/// `github · list_prs` for `mcp__github__list_prs`: the server and its tool.
pub(crate) fn mcp_label(tool: &str) -> Option<String> {
    let (server, name) = tool.strip_prefix("mcp__")?.split_once("__")?;
    Some(format!("{server} · {name}"))
}

/// `main.rs` for a file, the first 40 characters of a command or query.
pub(crate) fn detail(input: &serde_json::Value) -> Option<String> {
    let (field, value) = first_field(input, DETAIL_FIELDS)?;
    Some(match field {
        "file_path" | "path" | "notebook_path" => file_name(value),
        _ => shorten(value, 40),
    })
}

/// How much of the acted-on value a target keeps (its first line, at most this many characters).
const TARGET_MAX: usize = 300;

/// `Bash · rm -rf build`: the tool and the exact thing it would act on.
pub(crate) fn target(tool: &str, input: &serde_json::Value) -> String {
    match first_field(input, TARGET_FIELDS) {
        Some((_, value)) => format!("{tool} · {}", shorten(value, TARGET_MAX)),
        None => tool.to_string(),
    }
}

/// Last path component, for step details: `Editing main.rs`, not the whole path.
pub(crate) fn file_name(path: &str) -> String {
    path.trim_end_matches(['/', '\\'])
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(path)
        .to_string()
}

/// First `max` characters, on a char boundary, with an ellipsis when cut.
pub(crate) fn shorten(text: &str, max: usize) -> String {
    let text = text.trim();
    let line = text.lines().next().unwrap_or("");
    match line.char_indices().nth(max) {
        Some((i, _)) => format!("{}…", &line[..i]),
        None if line.len() < text.len() => format!("{line}…"),
        None => line.to_string(),
    }
}

/// A whole command is shown on the card when the target (one line, 300 characters) cuts it; past
/// this it would not fit the card anyway.
const MAX_FULL: usize = 2_000;

/// What a permission card shows besides the target: the agent's description of the action, the
/// whole command when the target cut it, and the lines an edit adds and removes.
pub fn ask(tool: &str, input: &Value) -> Ask {
    let text = |k: &str| input.get(k).and_then(Value::as_str);
    let full = match (tool, text("command")) {
        // The whole plan Allow approves, never only its first line.
        ("ExitPlanMode", _) => text("plan")
            .map(str::trim)
            .filter(|plan| !plan.is_empty())
            .map(|plan| match plan.char_indices().nth(MAX_FULL) {
                // Longer than the card holds: it says so instead of looking whole.
                Some((end, _)) => format!("{}…", &plan[..end]),
                None => plan.to_owned(),
            }),
        // A patch's command is the patch itself: its files and line counts say it better.
        ("apply_patch", _) | (_, None) => None,
        (_, Some(cmd)) => {
            let cmd = cmd.trim();
            (cmd.lines().count() > 1 || cmd.chars().count() > TARGET_MAX).then(|| {
                match cmd.char_indices().nth(MAX_FULL) {
                    // Longer than the card holds: it says so, and a click can't answer it.
                    Some((end, _)) => format!("{}…", &cmd[..end]),
                    None => cmd.to_owned(),
                }
            })
        }
    };
    let (added, removed) = match tool {
        "Edit" => changed(
            text("old_string").unwrap_or_default(),
            text("new_string").unwrap_or_default(),
        ),
        "MultiEdit" => input
            .get("edits")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .map(|e| {
                let side = |k: &str| e.get(k).and_then(Value::as_str).unwrap_or_default();
                changed(side("old_string"), side("new_string"))
            })
            .fold((0, 0), |(a, r), (da, dr)| (a + da, r + dr)),
        "Write" => (count_lines(text("content").unwrap_or_default()), 0),
        "apply_patch" => patch_lines(text("command").unwrap_or_default()),
        _ => (0, 0),
    };
    // A patch's target names its files: it is cut only when the hook cut the patch before its end
    // marker, and then a file may be missing from it.
    let cut = if tool == "apply_patch" {
        !text("command").is_some_and(|p| p.trim_end().ends_with("*** End Patch"))
    } else {
        first_field(input, TARGET_FIELDS).is_some_and(|(_, v)| shorten(v, TARGET_MAX) != v)
    };
    Ask {
        workdir: first_field(input, &["workdir", "cwd", "directory", "dir_path"]).map(|(_, v)| v.to_owned()),
        description: text("description").and_then(filled),
        full,
        cut,
        added,
        removed,
        diff: diff::preview(tool, input),
    }
}

fn count_lines(text: &str) -> u32 {
    text.lines().count() as u32
}

/// Lines added and removed going from `old` to `new`: what is left once the lines both share at
/// the start and at the end are set aside. Not a real diff, but right for the usual edit.
fn changed(old: &str, new: &str) -> (u32, u32) {
    let old: Vec<&str> = old.lines().collect();
    let new: Vec<&str> = new.lines().collect();
    let head = old.iter().zip(&new).take_while(|(a, b)| a == b).count();
    let tail = old[head..]
        .iter()
        .rev()
        .zip(new[head..].iter().rev())
        .take_while(|(a, b)| a == b)
        .count();
    ((new.len() - head - tail) as u32, (old.len() - head - tail) as u32)
}

/// `+` and `-` lines of a patch, leaving out its headers.
fn patch_lines(patch: &str) -> (u32, u32) {
    patch.lines().fold((0, 0), |(a, r), l| {
        if l.starts_with("+++") || l.starts_with("---") {
            (a, r)
        } else if l.starts_with('+') {
            (a + 1, r)
        } else if l.starts_with('-') {
            (a, r + 1)
        } else {
            (a, r)
        }
    })
}

/// Text an agent sent, or nothing when it sent only blanks.
pub(crate) fn filled(text: &str) -> Option<String> {
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_string())
}

/// A finished card shows one line, not the reply's later paragraphs, tables or markdown.
const SUMMARY_MAX: usize = 200;

/// The first paragraph of a reply with text in it, as plain text on one line. A paragraph ends
/// at a blank line, a `---`/`***`/`___` rule or a `|` table row.
pub(crate) fn summary_line(text: &str) -> Option<String> {
    let mut paragraph = Vec::new();
    let mut title = None;
    for line in text.lines().chain([""]) {
        let t = line.trim();
        let rule = t.chars().count() >= 3 && ['-', '*', '_'].iter().any(|&c| t.chars().all(|x| x == c));
        if !(t.is_empty() || rule || t.starts_with('|')) {
            paragraph.push(t);
            continue;
        }
        let only_headings = paragraph.iter().all(|l| heading(l).is_some());
        let line = plain(paragraph.drain(..));
        if line.is_empty() {
            continue;
        }
        // `## Summary` alone says nothing; the paragraph under it does.
        if only_headings {
            title.get_or_insert(line);
            continue;
        }
        return Some(capped(line));
    }
    title.map(capped)
}

fn plain<'a>(lines: impl Iterator<Item = &'a str>) -> String {
    let mut out = String::new();
    for l in lines {
        let l = l.replace("**", "").replace("__", "").replace('`', "");
        for word in unbullet(heading(&l).unwrap_or(&l).trim()).split_whitespace() {
            if !out.is_empty() {
                out.push(' ');
            }
            out.push_str(word);
        }
    }
    out
}

fn capped(line: String) -> String {
    match line.char_indices().nth(SUMMARY_MAX) {
        Some((i, _)) => format!("{}…", line[..i].trim_end()),
        None => line,
    }
}

/// The text of a markdown heading: 1 to 6 `#` then a space or nothing. `#48`, `#!/bin/sh` and
/// `#[derive]` are text.
fn heading(line: &str) -> Option<&str> {
    let rest = line.trim_start_matches('#');
    let hashes = line.len() - rest.len();
    ((1..=6).contains(&hashes) && (rest.is_empty() || rest.starts_with(char::is_whitespace))).then_some(rest)
}

/// `- `, `* `, `• ` or `1. ` at the start of a list item.
fn unbullet(line: &str) -> &str {
    if let Some(rest) = ["- ", "* ", "• "].iter().find_map(|b| line.strip_prefix(b)) {
        return rest;
    }
    let digits = line.len() - line.trim_start_matches(|c: char| c.is_ascii_digit()).len();
    match line[digits..].strip_prefix('.') {
        Some(rest) if digits > 0 && rest.starts_with(char::is_whitespace) => rest,
        _ => line,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_plan_card_shows_the_plan_allow_approves() {
        let input = serde_json::json!({"plan": "## Fix login
1. Read auth.rs
2. Patch it", "planFilePath": "/p.md"});
        assert_eq!(target("ExitPlanMode", &input), "ExitPlanMode · ## Fix login…");
        let asked = ask("ExitPlanMode", &input);
        assert_eq!(
            asked.full.as_deref(),
            Some(
                "## Fix login
1. Read auth.rs
2. Patch it"
            )
        );
        assert!(
            asked.cut,
            "a rule for its first line would allow every plan that starts the same"
        );
        let long = ask(
            "ExitPlanMode",
            &serde_json::json!({"plan": "x".repeat(MAX_FULL + 10)}),
        )
        .full
        .unwrap();
        assert!(long.ends_with('…') && long.chars().count() == MAX_FULL + 1);
        assert_eq!(ask("ExitPlanMode", &serde_json::json!({"plan": "  "})).full, None);
    }

    #[test]
    fn command_folders_survive_each_answerable_agent_adapter() {
        for (kind, tool, field) in [
            (AgentKind::Codex, "Bash", "workdir"),
            (AgentKind::Qwen, "run_shell_command", "directory"),
            (AgentKind::OpenCode, "bash", "cwd"),
        ] {
            let input = serde_json::json!({"command":"cargo test",field:"/w/child"});
            let event = Event {
                v: vults_protocol::VERSION,
                id: "scope".into(),
                agent: kind,
                agent_name: None,
                event: "PermissionRequest".into(),
                wants_reply: true,
                zeca: false,
                terminal: Default::default(),
                payload: serde_json::json!({"session_id":"s","cwd":"/w","tool_name":tool,"tool_input":input}),
            };
            let update = parse(&event).unwrap();
            let vults_core::AgentEvent::PermissionRequested { ask, .. } = update.event else {
                panic!("permission")
            };
            assert_eq!(ask.workdir.as_deref(), Some("/w/child"));
            assert_eq!(update.cwd.as_deref(), Some("/w"));
        }
    }

    /// Every agent's file follows its own folder variable, and no other agent's.
    #[test]
    fn each_config_file_is_in_the_folder_its_agent_reads() {
        let home = &dirs::abs("/home/me");
        let usual = Dirs::home_only(home);
        let moved = Dirs::new(home, |name| {
            Some(
                dirs::abs(match name {
                    "CLAUDE_CONFIG_DIR" => "/w/claude",
                    "CODEX_HOME" => "/w/codex",
                    "GEMINI_CLI_HOME" => "/w/gemini",
                    "QWEN_HOME" => "/w/qwen",
                    _ => return None,
                })
                .into(),
            )
        });
        let file = |name: &str, dirs: &Dirs| installable(name).unwrap().config_file(dirs);
        for (name, usual_path, moved_path) in [
            (
                "claude",
                "/home/me/.claude/settings.json",
                "/w/claude/settings.json",
            ),
            ("codex", "/home/me/.codex/hooks.json", "/w/codex/hooks.json"),
            (
                "gemini",
                "/home/me/.gemini/settings.json",
                "/w/gemini/.gemini/settings.json",
            ),
            ("qwen", "/home/me/.qwen/settings.json", "/w/qwen/settings.json"),
            // Antigravity's folder is its own: GEMINI_CLI_HOME is Gemini CLI's.
            (
                "antigravity",
                "/home/me/.gemini/config/hooks.json",
                "/home/me/.gemini/config/hooks.json",
            ),
        ] {
            assert_eq!(file(name, &usual), dirs::abs(usual_path), "{name}");
            assert_eq!(file(name, &moved), dirs::abs(moved_path), "{name}");
        }
    }

    #[test]
    fn commands_are_quoted_for_the_shell() {
        assert_eq!(
            hook_command(Path::new("/home/me/bin/vults-hook"), "claude", "Stop"),
            "'/home/me/bin/vults-hook' --agent claude Stop"
        );
        assert_eq!(
            hook_command(Path::new("/it's/hook"), "claude", "Stop"),
            r"'/it'\''s/hook' --agent claude Stop"
        );
        assert!(hook_command(Path::new("/x/vults-hook"), "claude", "Stop").contains(MARKER));
    }

    #[test]
    fn windows_codex_commands_keep_paths_out_of_the_parent_shell() {
        for exe in [
            r"C:\Users\First Last\vults-hook.exe",
            r"C:\Users\O'Brien $env & percent%\vults-hook.exe",
        ] {
            let command = windows_hook_command(Path::new(exe), "codex", "PreToolUse");
            assert_eq!(hook_exe_of(&command), Some(PathBuf::from(exe)));
            assert!(!command.contains(exe));
            assert!(vults_agent_config::runs_ours(&command, MARKER));
            assert!(command.starts_with("powershell.exe -NoProfile -NonInteractive -Command \""));
        }
    }

    /// A user name with a space: the 8.3 name keeps the command unquoted (Qwen's cmd mode, Codex
    /// without a PowerShell per call), wherever the volume keeps such names.
    #[cfg(windows)]
    #[test]
    fn a_spaced_hook_path_goes_unquoted_through_its_short_name() {
        let dir = std::env::temp_dir().join(format!("vults hook First Last {}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("vults-hook.exe");
        std::fs::write(&exe, b"").unwrap();
        if let Some(short) = short_path(&dir).filter(|s| is_plain(s)) {
            // Only the folder is shortened: the file keeps its name, which an update keeps.
            let plain = format!("{}/vults-hook.exe", short.replace('\\', "/"));
            for shell in [WindowsShell::Cmd, WindowsShell::PowerShell] {
                assert_eq!(
                    windows_shell_command(shell, &exe, "qwen", "Stop"),
                    format!("{plain} --agent qwen Stop")
                );
            }
            let codex = hook_command(&exe, "codex", "Stop");
            assert_eq!(codex, format!("{plain} --agent codex Stop"));
            assert_eq!(hook_exe_of(&codex), Some(PathBuf::from(&plain)));
        }
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn windows_commands_fit_the_agents_shell() {
        use WindowsShell::{Cmd, PowerShell};
        let plain = Path::new(r"C:\Users\me\AppData\Local\vults\bin\vults-hook.exe");
        for shell in [Cmd, PowerShell] {
            let command = windows_shell_command(shell, plain, "droid", "Stop");
            assert_eq!(
                command,
                "C:/Users/me/AppData/Local/vults/bin/vults-hook.exe --agent droid Stop"
            );
            assert_eq!(
                hook_exe_of(&command),
                Some(PathBuf::from(
                    "C:/Users/me/AppData/Local/vults/bin/vults-hook.exe"
                ))
            );
        }
        let spaced = Path::new(r"C:\Users\O'Brien Last\vults-hook.exe");
        let cmd = windows_shell_command(Cmd, spaced, "kimi", "Stop");
        assert_eq!(cmd, r#""C:/Users/O'Brien Last/vults-hook.exe" --agent kimi Stop"#);
        assert_eq!(
            hook_exe_of(&cmd),
            Some(PathBuf::from("C:/Users/O'Brien Last/vults-hook.exe"))
        );
        let ps = windows_shell_command(PowerShell, spaced, "cursor", "stop");
        assert_eq!(
            ps,
            r"& 'C:\Users\O''Brien Last\vults-hook.exe' --agent cursor stop"
        );
        assert_eq!(hook_exe_of(&ps), Some(spaced.to_path_buf()));
        for command in [cmd, ps] {
            assert!(vults_agent_config::runs_ours(&command, MARKER));
        }
        // A UNC share is plain too; a bare or relative name is no hook path.
        let unc = windows_shell_command(Cmd, Path::new(r"\\nas\home\vults-hook.exe"), "qwen", "Stop");
        assert_eq!(
            hook_exe_of(&unc),
            Some(PathBuf::from("//nas/home/vults-hook.exe"))
        );
        assert_eq!(hook_exe_of("bin/vults-hook.exe --agent qwen Stop"), None);
    }

    /// Each command the installer writes, run as each agent's shell runs it, with the JSON on
    /// stdin: from a plain folder and from one with a space and a quote.
    #[cfg(windows)]
    #[test]
    #[ignore = "set VULTS_TEST_HOOK to a built vults-hook.exe for native shell execution"]
    fn windows_hooks_run_in_each_agents_shell() {
        use std::io::Write;
        use std::os::windows::process::CommandExt;
        use std::process::{Command, Stdio};
        let source = std::env::var_os("VULTS_TEST_HOOK").expect("VULTS_TEST_HOOK");
        let bash = Path::new(r"C:\Program Files\Git\bin\bash.exe");
        let pid = std::process::id();
        for folder in [format!("vults-plain-{pid}"), format!("vults O'Brien {pid}")] {
            let dir = std::env::temp_dir().join(folder);
            std::fs::create_dir_all(&dir).unwrap();
            let exe = dir.join("vults-hook.exe");
            std::fs::copy(&source, &exe).unwrap();
            let plain = is_plain(&exe.to_string_lossy());
            let cmd = windows_shell_command(WindowsShell::Cmd, &exe, "droid", "Stop");
            let ps = windows_shell_command(WindowsShell::PowerShell, &exe, "cursor", "stop");
            // (what runs, the command line it gets)
            let mut runs: Vec<(&str, Command)> = Vec::new();
            for (name, verbatim) in [
                // Antigravity and Droid.
                ("cmd /d /s /c", format!("/d /s /c \"{cmd} || exit 0\"")),
                // Kimi (Python's shell=True).
                ("cmd /c", format!("/c \"{cmd}\"")),
            ] {
                let mut c = Command::new("cmd.exe");
                c.raw_arg(verbatim);
                runs.push((name, c));
            }
            // Qwen from Git Bash.
            if bash.exists() {
                let mut c = Command::new(bash);
                c.args(["-c", &cmd]);
                runs.push(("bash -c", c));
            }
            for shell in ["powershell.exe", "pwsh.exe"] {
                // Cursor pipes its input in; Copilot runs the key as it is.
                for script in [format!("$input | {ps}"), format!("{ps}; exit 0")] {
                    let mut c = Command::new(shell);
                    c.args(["-NoProfile", "-NonInteractive", "-Command", &script]);
                    runs.push((shell, c));
                }
                // The plain form is the same text for every shell.
                if plain {
                    let mut c = Command::new(shell);
                    c.args(["-NoProfile", "-NonInteractive", "-Command", &cmd]);
                    runs.push((shell, c));
                }
            }
            for (name, mut process) in runs {
                let spawned = process
                    // A debug hook then never reaches the running app's pipe.
                    .env("VULTS_HOOK_TEST_PIPE_SUFFIX", "agent-shells")
                    .creation_flags(0x0800_0000)
                    .stdin(Stdio::piped())
                    .stdout(Stdio::piped())
                    .stderr(Stdio::piped())
                    .spawn();
                // pwsh is not on every machine.
                let Ok(mut child) = spawned else { continue };
                child.stdin.take().unwrap().write_all(b"{}").unwrap();
                let output = child.wait_with_output().unwrap();
                let stderr = String::from_utf8_lossy(&output.stderr);
                assert!(output.status.success(), "{name} in {}: {stderr}", dir.display());
                assert!(output.stdout.is_empty(), "{name}: unexpected hook output");
                assert!(stderr.is_empty(), "{name} in {}: {stderr}", dir.display());
            }
            std::fs::remove_file(exe).unwrap();
            std::fs::remove_dir(dir).unwrap();
        }
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "set VULTS_TEST_HOOK to a built vults-hook.exe for native shell execution"]
    fn windows_codex_hook_runs_in_cmd_and_powershell() {
        use std::io::Write;
        use std::os::windows::process::CommandExt;
        use std::process::{Command, Stdio};
        let source = std::env::var_os("VULTS_TEST_HOOK").expect("VULTS_TEST_HOOK");
        let dir = std::env::temp_dir().join(format!(
            "vults-hook O'Brien $env & percent% {}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("vults-hook.exe");
        std::fs::copy(source, &exe).unwrap();
        let command = hook_command(&exe, "codex", "Stop");
        for shell in ["cmd.exe", "powershell.exe"] {
            let mut process = Command::new(shell);
            if shell == "cmd.exe" {
                process.args(["/d", "/s", "/c"]).raw_arg(format!("\"{command}\""));
            } else {
                process.args(["-NoProfile", "-NonInteractive", "-Command", &command]);
            }
            let mut child = process
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()
                .unwrap();
            // An incomplete event must exit quietly, without sending anything to the app.
            child.stdin.take().unwrap().write_all(b"{}").unwrap();
            let output = child.wait_with_output().unwrap();
            assert!(
                output.status.success(),
                "{shell}: {}",
                String::from_utf8_lossy(&output.stderr)
            );
            assert!(output.stdout.is_empty(), "{shell}: unexpected hook output");
            assert!(
                output.stderr.is_empty(),
                "{shell}: {}",
                String::from_utf8_lossy(&output.stderr)
            );
        }
        std::fs::remove_file(exe).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn the_hook_a_command_runs() {
        for exe in ["/home/me/.local/share/vults/vults-hook", "/it's/hook"] {
            for event in ["Stop", "--ask PreToolUse"] {
                let command = hook_command(Path::new(exe), "claude", event);
                assert_eq!(hook_exe_of(&command), Some(PathBuf::from(exe)));
            }
        }
        assert_eq!(hook_exe_of("vults-hook --agent claude Stop"), None);
        assert_eq!(hook_exe_of("'/x/vults-hook'"), None);
    }

    #[test]
    fn hooks_from_another_folder_are_not_an_older_version() {
        use vults_agent_config::with_ours;
        // A Windows hook path always has its drive.
        let (here, there) = if cfg!(windows) {
            (Path::new("C:/here/vults-hook"), Path::new("C:/there/vults-hook"))
        } else {
            (Path::new("/here/vults-hook"), Path::new("/there/vults-hook"))
        };
        for kind in [AgentKind::Claude, AgentKind::Codex, AgentKind::Qwen] {
            let a = agent(kind).unwrap();
            let elsewhere = with_ours(&serde_json::json!({}), &a.hook_entries(there), MARKER);
            assert_eq!(
                other_hook(a, &elsewhere, here),
                Some(there.to_path_buf()),
                "{kind:?}"
            );
            // Up to date: nothing to say.
            assert_eq!(other_hook(a, &elsewhere, there), None, "{kind:?}");
            // Another path and an older entry: that is an older version.
            let mut older = elsewhere.clone();
            let event = a.hook_entries(there)[0].event;
            older["hooks"][event][0]["hooks"][0]["timeout"] = 1234.into();
            assert_eq!(other_hook(a, &older, here), None, "{kind:?}");
        }
    }

    /// Claude Code settings with the user's own status line, through the installer's whole change
    /// (hooks and statusLine): their line is saved beside the hook and comes back byte for byte.
    #[test]
    fn the_users_own_status_line_survives_install_and_removal() {
        use vults_agent_config::status_line;
        let a = agent(AgentKind::Claude).unwrap();
        let exe = Path::new("/data/vults-hook");
        let dir = std::env::temp_dir().join(format!("vults-agents-sl-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let (config, sidecar) = (dir.join("settings.json"), dir.join(status_line::PREVIOUS_FILE));
        let original = include_str!("../tests/fixtures/claude-settings-own-status-line.json");
        std::fs::write(&config, original).unwrap();

        let command = a.status_line(exe).unwrap();
        let entries = a.hook_entries(exe);
        let run = |install: bool| {
            let change = |v: &Value, saved: Option<&Value>| {
                if install {
                    let v = vults_agent_config::with_ours(v, &entries, MARKER);
                    status_line::install(&v, saved, &command, MARKER)
                } else {
                    let v = vults_agent_config::remove_ours(v, MARKER);
                    status_line::uninstall(&v, saved, MARKER)
                }
            };
            let plan = status_line::preview(&config, &sidecar, change).unwrap();
            status_line::apply(
                &config,
                &sidecar,
                &plan.fingerprint,
                change,
                std::time::SystemTime::now(),
            )
            .unwrap();
        };

        run(true);
        let installed = vults_agent_config::read_json(&config).unwrap();
        assert_eq!(installed["statusLine"]["command"], command.as_str());
        assert_eq!(installed["statusLine"]["padding"], 0);
        let saved: Value = serde_json::from_slice(&std::fs::read(&sidecar).unwrap()).unwrap();
        assert_eq!(saved["command"], "bash ~/.claude/statusline.sh");

        run(false);
        assert_eq!(std::fs::read_to_string(&config).unwrap(), original);
        assert!(!sidecar.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A config as the user keeps it: their keys around `hooks`, every key sorted (as some tools
    /// write them), our entries running the hook from another folder. Moving them to this hook
    /// must change only the lines that name it.
    #[test]
    fn an_update_touches_only_our_lines() {
        fn sorted(v: &Value) -> Value {
            match v {
                Value::Object(m) => {
                    let mut keys: Vec<_> = m.keys().collect();
                    keys.sort();
                    Value::Object(keys.into_iter().map(|k| (k.clone(), sorted(&m[k]))).collect())
                }
                Value::Array(a) => Value::Array(a.iter().map(sorted).collect()),
                v => v.clone(),
            }
        }
        use vults_agent_config as config;
        let (old, new) = if cfg!(windows) {
            (Path::new("C:/old/vults-hook"), Path::new("C:/new/vults-hook"))
        } else {
            (Path::new("/old/vults-hook"), Path::new("/new/vults-hook"))
        };
        let dir = std::env::temp_dir().join(format!("vults-agents-order-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();

        for kind in [AgentKind::Claude, AgentKind::Codex, AgentKind::Qwen] {
            let a = agent(kind).unwrap();
            let install = |v: &Value, exe: &Path| {
                let v = config::with_ours(v, &a.hook_entries(exe), MARKER);
                match a.status_line(exe) {
                    Some(c) => config::status_line::with_ours(&v, &c, MARKER),
                    None => v,
                }
            };
            let user = serde_json::json!({ "hooks": {
                "AAA": [ { "hooks": [ { "type": "command", "command": "other-tool" } ] } ],
                "zzz": [ { "hooks": [ { "type": "command", "command": "keep-me" } ] } ]
            } });
            // The user's key first, then the hooks with our events in install order.
            let mut installed =
                serde_json::json!({ "security": { "auth": { "selectedType": "oauth-personal" } } });
            for (k, v) in install(&user, old).as_object().unwrap() {
                installed[k] = v.clone();
            }

            for file in [installed.clone(), sorted(&installed)] {
                let path = dir.join(format!("{kind:?}.json"));
                std::fs::write(&path, serde_json::to_string_pretty(&file).unwrap() + "\n").unwrap();
                let plan = config::preview(&path, |v| install(v, new)).unwrap();
                let changed: Vec<&str> = plan
                    .diff
                    .lines()
                    .filter(|l| !l.starts_with("+++") && !l.starts_with("---"))
                    .filter(|l| l.starts_with('+') || l.starts_with('-'))
                    .collect();
                let ours = a.hook_entries(new).len() + usize::from(a.status_line(new).is_some());
                assert_eq!(changed.len(), 2 * ours, "{kind:?}:\n{}", plan.diff);
                for line in changed {
                    let exe = if line.starts_with('+') { new } else { old };
                    let (_, command) = line.split_once("\"command\": ").expect("only commands change");
                    let command: String = serde_json::from_str(command.trim_end_matches(',')).unwrap();
                    assert_eq!(hook_exe_of(&command).as_deref(), Some(exe), "{kind:?}: {line}");
                }
                // Reinstalling what is there is no change at all.
                config::apply(
                    &path,
                    &plan.fingerprint,
                    |v| install(v, new),
                    std::time::SystemTime::now(),
                )
                .unwrap();
                assert!(config::preview(&path, |v| install(v, new)).unwrap().is_noop());
            }
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The user put another tool's hook in the same group as ours, under a matcher. Update and
    /// Remove touch only our hook there; a group that holds only ours still goes on Remove.
    #[test]
    fn a_group_shared_with_another_tool_keeps_its_hook() {
        use vults_agent_config as config;
        let (old, new) = (Path::new("/old/vults-hook"), Path::new("/new/vults-hook"));
        let dir = std::env::temp_dir().join(format!("vults-agents-shared-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let theirs = serde_json::json!({ "command": "other-tool --check", "timeout": 7, "type": "command" });

        for kind in [AgentKind::Claude, AgentKind::Codex, AgentKind::Qwen] {
            let a = agent(kind).unwrap();
            let event = a.hook_entries(old)[0].event;
            let mut file = config::with_ours(&serde_json::json!({}), &a.hook_entries(old), MARKER);
            let group = &mut file["hooks"][event][0];
            group["matcher"] = "Bash".into();
            group["hooks"].as_array_mut().unwrap().insert(0, theirs.clone());
            let path = dir.join(format!("{kind:?}.json"));
            std::fs::write(&path, serde_json::to_string_pretty(&file).unwrap() + "\n").unwrap();
            let text = std::fs::read_to_string(&path).unwrap();

            // Update: only the lines naming our hook change.
            let install = |v: &Value| config::with_ours(v, &a.hook_entries(new), MARKER);
            let plan = config::preview(&path, install).unwrap();
            let changed: Vec<&str> = plan
                .diff
                .lines()
                .filter(|l| !l.starts_with("+++") && !l.starts_with("---"))
                .filter(|l| l.starts_with('+') || l.starts_with('-'))
                .collect();
            assert_eq!(
                changed.len(),
                2 * a.hook_entries(new).len(),
                "{kind:?}:\n{}",
                plan.diff
            );
            assert!(
                changed.iter().all(|l| l.contains("vults-hook")),
                "{kind:?}:\n{}",
                plan.diff
            );
            let updated = install(&file);
            assert_eq!(updated["hooks"][event][0]["matcher"], "Bash");
            assert_eq!(updated["hooks"][event][0]["hooks"][0], theirs, "{kind:?}");
            assert!(
                config::ours_match(&updated, &a.hook_entries(new), MARKER),
                "{kind:?}"
            );

            // Remove: their hook and its group stay; groups that held only ours go.
            let removed = config::remove_ours(&file, MARKER);
            let mut group = file["hooks"][event][0].clone();
            group["hooks"] = serde_json::json!([theirs]);
            assert_eq!(
                removed,
                serde_json::json!({ "hooks": { event: [group] } }),
                "{kind:?}"
            );
            let plan = config::preview(&path, |v| config::remove_ours(v, MARKER)).unwrap();
            assert!(
                plan.diff
                    .lines()
                    .filter(|l| l.starts_with('+') || l.starts_with('-'))
                    .all(|l| !l.contains("other-tool") && !l.contains("matcher")),
                "{kind:?}:\n{}",
                plan.diff
            );
            config::apply(
                &path,
                &plan.fingerprint,
                |v| config::remove_ours(v, MARKER),
                std::time::SystemTime::now(),
            )
            .unwrap();
            let after = std::fs::read_to_string(&path).unwrap();
            let theirs_text = |t: &str| -> Vec<String> {
                t.lines()
                    .filter(|l| l.contains("other-tool"))
                    .map(str::to_string)
                    .collect()
            };
            assert_eq!(theirs_text(&after), theirs_text(&text), "{kind:?}");
            assert!(!config::has_ours(&serde_json::from_str(&after).unwrap(), MARKER));
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn an_mcp_tool_is_named_by_its_server() {
        assert_eq!(
            mcp_label("mcp__github__list_prs").as_deref(),
            Some("github · list_prs")
        );
        assert_eq!(mcp_label("mcp__plain"), None);
        assert_eq!(mcp_label("Bash"), None);
    }

    #[test]
    fn a_summary_is_the_first_paragraph_on_one_line() {
        let s = |t: &str| summary_line(t);
        let one = |t: &str| Some(t.to_string());
        assert_eq!(
            s("line one\nline two\nline three"),
            one("line one line two line three")
        );
        assert_eq!(s("**hello** world"), one("hello world"));
        assert_eq!(s("## My Title\nsome text"), one("My Title some text"));
        assert_eq!(s(""), None);
        assert_eq!(s("First para.\n\nSecond para."), one("First para."));
        assert_eq!(
            s("Done. Single commit 450a657 on github-pulse.\n\n---\n\nFiles touched (7)…"),
            one("Done. Single commit 450a657 on github-pulse.")
        );
        assert_eq!(s("Summary line.\n***\nMore details."), one("Summary line."));
        assert_eq!(s("Above.\n___\nBelow."), one("Above."));
        assert_eq!(
            s("Result:\n| Col1 | Col2 |\n|---|---|\n| A | B |"),
            one("Result:")
        );
        assert_eq!(s("- item one\n- item two"), one("item one item two"));
        assert_eq!(s("* first\n* second"), one("first second"));
        assert_eq!(s("• first\n• second"), one("first second"));
        assert_eq!(s("1. step one\n12.  step two"), one("step one step two"));
        assert_eq!(s("\n\nActual content."), one("Actual content."));
        assert_eq!(s("## Summary\n\nIt works.\n\nMore."), one("It works."));
        assert_eq!(s("# Done\n\n---"), one("Done"));
        assert_eq!(
            s("#48 merged, branch deleted.\n\nCI was green."),
            one("#48 merged, branch deleted.")
        );
        assert_eq!(s("#[derive(Debug)]\n\nLater."), one("#[derive(Debug)]"));
        assert_eq!(s("#!/bin/sh\n\nLater."), one("#!/bin/sh"));
        assert_eq!(s("####### Seven\n\nLater."), one("####### Seven"));
    }

    #[test]
    fn a_summary_drops_what_is_only_markup() {
        assert_eq!(summary_line("  \n---\n| a | b |\n****\n**\n``\n#\n"), None);
        assert_eq!(summary_line("**\n\nReal text."), Some("Real text.".into()));
        assert_eq!(
            summary_line("Use `cargo test` and __this__.\r\n\r\nLater."),
            Some("Use cargo test and this.".into())
        );
        // Not lists: no space after the marker, or no number before the dot.
        assert_eq!(
            summary_line("-1 failed, 2.5x faster"),
            Some("-1 failed, 2.5x faster".into())
        );
        assert_eq!(summary_line(". done"), Some(". done".into()));
        // `--` is a dash, not a rule.
        assert_eq!(summary_line("a\n--\nb"), Some("a -- b".into()));
    }

    #[test]
    fn a_summary_is_cut_on_a_char_boundary() {
        assert_eq!(
            summary_line(&"x ".repeat(200)).unwrap().chars().count(),
            SUMMARY_MAX
        );
        let wide = "界".repeat(SUMMARY_MAX + 5);
        let cut = summary_line(&wide).unwrap();
        assert_eq!(cut, format!("{}…", "界".repeat(SUMMARY_MAX)));
        let emoji = format!("{}🦅🦅", "a".repeat(SUMMARY_MAX - 1));
        assert_eq!(
            summary_line(&emoji).unwrap(),
            format!("{}🦅…", "a".repeat(SUMMARY_MAX - 1))
        );
        let lines = format!("{}\n{}\n\nLater.", "a".repeat(150), "b".repeat(100));
        assert_eq!(
            summary_line(&lines).unwrap(),
            format!("{} {}…", "a".repeat(150), "b".repeat(SUMMARY_MAX - 151))
        );
        let exact = "界".repeat(SUMMARY_MAX);
        assert_eq!(summary_line(&exact).unwrap(), exact);
    }

    #[test]
    fn shortening() {
        assert_eq!(shorten("cargo test", 40), "cargo test");
        assert_eq!(shorten("abcdef", 3), "abc…");
        assert_eq!(shorten("first\nsecond", 40), "first…");
        assert_eq!(shorten("ééé", 2), "éé…"); // check-english:allow (multi-byte test input)
        assert_eq!(file_name("/a/b/main.rs"), "main.rs");
        assert_eq!(file_name(r"C:\a\lib.rs"), "lib.rs");
    }
}
