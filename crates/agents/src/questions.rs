//! The question-only MCP server's entry in Claude Code's and Codex's own configs. On this computer
//! `program` is the app; in a WSL distro it is the bridge (`vults-wsl --questions-mcp`), which
//! relays the server to the app (docs/dev/wsl.md, C14). The edit itself is [`crate::mcp_entry`].
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use vults_agent_config as config;

use crate::Dirs;
pub use crate::mcp_entry::AGENTS;
use crate::mcp_entry::{self, Entry};

/// The server's name in the agent's config.
pub const NAME: &str = "vults-questions";
/// The argument that runs `program` as the question server.
pub const ARG: &str = "--questions-mcp";
/// A question waits on a human: Codex gives its tool time.
pub const ENTRY: Entry = Entry {
    name: NAME,
    arg: ARG,
    managed: "VULTS_QUESTIONS_MANAGED",
    timeout: Some(150),
};

/// The config file the entry goes in, for `agent`.
pub fn target(agent: &str, dirs: &Dirs) -> Result<PathBuf, String> {
    mcp_entry::target(agent, dirs)
}

/// What installing (or removing) the entry would change in `path`. Reads only.
pub fn preview(agent: &str, path: &Path, program: &Path, install: bool) -> Result<config::Preview, String> {
    mcp_entry::preview(&ENTRY, agent, path, program, install)
}

/// Writes what `seen` showed, only while the file still reads as it did then.
pub fn apply(
    agent: &str,
    path: &Path,
    program: &Path,
    install: bool,
    seen: &config::Preview,
    now: SystemTime,
) -> Result<Option<PathBuf>, String> {
    mcp_entry::apply(&ENTRY, agent, path, program, install, seen, now)
}

/// Whether the entry is there now.
pub fn installed(agent: &str, path: &Path, program: &Path) -> Result<bool, String> {
    mcp_entry::installed(&ENTRY, agent, path, program)
}
