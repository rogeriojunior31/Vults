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
mod grok;
pub mod grok_usage;
mod hermes;
pub mod install;
mod kimi;
pub mod mcp_entry;
#[cfg(feature = "sqlite")]
pub mod memory_source;
pub mod metrics;
mod opencode;
mod other;
pub mod prices;
pub mod probe;
pub mod questions;
mod qwen;
pub mod registry;
pub mod rename;
pub mod resets;
pub mod servers;
pub mod skills;
pub mod transcript;
pub mod transcript_agy;
#[cfg(feature = "sqlite")]
pub mod transcript_db;
#[cfg(feature = "sqlite")]
pub mod transcript_hermes;
pub mod transcript_kimi;
#[cfg(feature = "sqlite")]
pub mod transcript_opencode;
pub mod transcript_qwen;
pub mod usage;
#[cfg(feature = "sqlite")]
pub mod usage_db;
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
pub use grok::Grok;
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
    /// PowerShell: Cursor, Grok, and Copilot's `powershell` key.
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
/// A shell tool's step is what its command does (`vults_core::shell`): a `cat` reads, a `grep`
/// searches. Any other tool, or one with no command, keeps the activity its name gave.
pub(crate) fn shell_step(activity: vults_core::Activity, input: &Value) -> vults_core::Activity {
    if activity != vults_core::Activity::Run {
        return activity;
    }
    let line = match input.get("command") {
        Some(Value::String(c)) => c.clone(),
        // `["bash", "-lc", "cargo test"]` runs its last word; `["ls", "-la"]` is the command itself.
        Some(Value::Array(words)) => {
            let words: Vec<&str> = words.iter().filter_map(Value::as_str).collect();
            let shell = words.first().is_some_and(|w| {
                let w = w.rsplit(['/', '\\']).next().unwrap_or(w).trim_end_matches(".exe");
                matches!(
                    w,
                    "bash" | "sh" | "zsh" | "dash" | "fish" | "pwsh" | "powershell" | "cmd"
                )
            });
            if shell {
                words.last().copied().unwrap_or_default().to_owned()
            } else {
                words.join(" ")
            }
        }
        _ => return activity,
    };
    vults_core::shell::activity(&line)
}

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
#[path = "lib_tests.rs"]
mod tests;
