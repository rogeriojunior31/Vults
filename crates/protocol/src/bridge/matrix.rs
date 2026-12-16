//! The answers of protocol 7's small reads (docs/dev/wsl.md, WSL-11), out of `ops` so it stays
//! under its size; `ops` re-exports each.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// [`CLI_VERSIONS`](super::CLI_VERSIONS): command names, each a bare file name ([`is_command_name`](super::is_command_name)), at most
/// [`MAX_NAMES`](super::MAX_NAMES).
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Names {
    pub names: Vec<String>,
}

/// Longest version line kept.
pub const MAX_VERSION: usize = 80;

/// What a [`CLI_VERSIONS`](super::CLI_VERSIONS) heard: the first line each CLI printed. A name not here is not on
/// the `PATH`, failed, or took too long.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Versions {
    #[serde(default)]
    pub versions: BTreeMap<String, String>,
}

/// What a [`MACHINE_DIAG`](super::MACHINE_DIAG) read.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Diag {
    /// Whether the login shell gave its `PATH`.
    #[serde(default)]
    pub login: bool,
    /// The folders commands are looked for in, in order, without the Windows host's.
    #[serde(default)]
    pub path: Vec<String>,
    /// What `git --version` printed; none with no git.
    #[serde(default)]
    pub git: Option<String>,
    /// The kernel's release and the processor, as the hello says them.
    #[serde(default)]
    pub kernel: String,
    #[serde(default)]
    pub arch: String,
}

/// Most ports one [`Ports`] may ask about.
pub const MAX_PORTS: usize = 16;

/// [`NET_LISTENS`](super::NET_LISTENS).
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Ports {
    pub ports: Vec<u16>,
}

/// What a [`NET_LISTENS`](super::NET_LISTENS) found: the ports of those asked that took a connection.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Listening {
    #[serde(default)]
    pub open: Vec<u16>,
}

/// What a [`CHAT_SERVERS`](super::CHAT_SERVERS) wrote and how each server is started.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct McpServers {
    /// The config file, as the distro names it.
    pub path: String,
    pub servers: Vec<McpCommand>,
}

/// One relayed MCP server as a command of the distro: the bridge's own file and the arguments
/// that name the config and the server in it. No word and no variable.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct McpCommand {
    pub name: String,
    pub command: String,
    pub args: Vec<String>,
}

/// What a [`FILES_WORDS`](super::FILES_WORDS) read: no root outside a repository.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Words {
    /// The repository's root, as the distro names it.
    #[serde(default)]
    pub root: Option<String>,
    /// What the Nest calls the repository.
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub words: Vec<String>,
}
