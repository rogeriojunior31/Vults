//! A Vults MCP server's entry in an agent's own config: one server named [`Entry::name`] that runs
//! `program` [`Entry::arg`], in the shape that agent's own `mcp add` writes. Every edit is the
//! same: strict read, diff, fingerprint, dated backup, atomic write (`vults_agent_config`), and a
//! foreign server of that name is never replaced (rule 3). The question server (Claude Code and
//! Codex) and the deep memory's ([`MEMORY_AGENTS`]) use it.
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use serde_json::{Value, json};
use vults_agent_config as config;

use crate::Dirs;

/// One server's entry.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Entry {
    /// The server's name in the agent's config.
    pub name: &'static str,
    /// The argument that runs `program` as the server.
    pub arg: &'static str,
    /// What marks an entry as written by Vults, whatever `program` it names now.
    pub managed: &'static str,
    /// Codex's `tool_timeout_sec`, for a tool that waits on a human.
    pub timeout: Option<i64>,
}

/// The deep memory's server (`vults --memory-mcp`, docs/adr/0009-deep-memory.md): read-only, it
/// answers at once.
pub const MEMORY: Entry = Entry {
    name: "vults-memory",
    arg: "--memory-mcp",
    managed: "VULTS_MEMORY_MANAGED",
    timeout: None,
};

/// The agents whose config takes the question server's entry.
pub const AGENTS: [&str; 2] = ["claude", "codex"];

/// The agents whose config takes the deep memory's entry (MEM-32).
pub const MEMORY_AGENTS: [&str; 6] = ["claude", "codex", "antigravity", "opencode", "grok", "hermes"];

const UNSUPPORTED: &str = "This agent's config does not take a Vults server.";

/// How a JSON config keeps its servers, each as that agent's own `mcp add` writes one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Json {
    /// `mcpServers`, with `"type": "stdio"`.
    Claude,
    /// Antigravity's `mcp_config.json`: `mcpServers`, no type.
    Antigravity,
    /// `mcp.servers`, the command and its arguments in one list, `environment` for the env.
    OpenCode,
}

impl Json {
    fn of(agent: &str) -> Option<Json> {
        match agent {
            "claude" => Some(Json::Claude),
            "antigravity" => Some(Json::Antigravity),
            "opencode" => Some(Json::OpenCode),
            _ => None,
        }
    }

    fn path(self) -> &'static [&'static str] {
        match self {
            Json::Claude | Json::Antigravity => &["mcpServers"],
            Json::OpenCode => &["mcp", "servers"],
        }
    }

    fn entry(self, e: &Entry, program: &Path) -> Value {
        match self {
            Json::Claude => json!({"type":"stdio","command":program,"args":[e.arg],"env":{e.managed:"1"}}),
            Json::Antigravity => json!({"command":program,"args":[e.arg],"env":{e.managed:"1"}}),
            Json::OpenCode => {
                json!({"type":"local","command":[program, e.arg],"environment":{e.managed:"1"}})
            }
        }
    }

    fn ours(self, e: &Entry, entry: &Value, program: &Path) -> bool {
        match self {
            Json::Claude | Json::Antigravity => {
                (entry["command"].as_str() == program.to_str() || entry["env"][e.managed] == "1")
                    && entry["args"] == json!([e.arg])
            }
            Json::OpenCode => {
                (entry["command"][0].as_str() == program.to_str() || entry["environment"][e.managed] == "1")
                    && entry["command"]
                        .as_array()
                        .is_some_and(|c| c.len() == 2 && c[1] == e.arg)
            }
        }
    }
}

fn foreign(e: &Entry) -> String {
    format!("A different server already uses {}. Nothing was changed.", e.name)
}

/// The config file the entry goes in, for `agent`.
pub fn target(agent: &str, dirs: &Dirs) -> Result<PathBuf, String> {
    match agent {
        "claude" => Ok(dirs
            .var("CLAUDE_CONFIG_DIR")
            .unwrap_or(dirs.home())
            .join(".claude.json")),
        "codex" => Ok(crate::codex_home(dirs).join("config.toml")),
        "antigravity" => Ok(dirs.home().join(".gemini").join("config").join("mcp_config.json")),
        "opencode" => Ok(dirs
            .var("XDG_CONFIG_HOME")
            .map(Path::to_path_buf)
            .unwrap_or_else(|| dirs.home().join(".config"))
            .join("opencode")
            .join("opencode.json")),
        "grok" => Ok(dirs.agent("GROK_HOME", ".grok").join("config.toml")),
        "hermes" => Ok(crate::hermes::home(dirs).join("config.yaml")),
        _ => Err(UNSUPPORTED.into()),
    }
}

fn json_change(
    e: &Entry,
    shape: Json,
    current: &Value,
    program: &Path,
    install: bool,
) -> Result<Value, String> {
    let mut next = current.clone();
    let path = shape.path();
    let pointer = |keys: &[&str]| keys.iter().map(|k| format!("/{k}")).collect::<String>();
    for depth in 1..=path.len() {
        if let Some(level) = next.pointer(&pointer(&path[..depth]))
            && !level.is_object()
        {
            return Err(format!(
                "The {} entry is not an object. Nothing was changed.",
                path[..depth].join(".")
            ));
        }
    }
    let servers = pointer(path);
    if let Some(entry) = next.pointer(&servers).and_then(|s| s.get(e.name))
        && !shape.ours(e, entry, program)
    {
        return Err(foreign(e));
    }
    if install {
        let mut at = &mut next;
        for key in path {
            if at.get(key).is_none() {
                at[key] = json!({});
            }
            at = &mut at[key];
        }
        at[e.name] = shape.entry(e, program);
    } else if next
        .pointer_mut(&servers)
        .and_then(Value::as_object_mut)
        .is_some_and(|s| s.shift_remove(e.name).is_some())
    {
        // The containers it leaves empty go too: removing gives back the file as it was.
        for depth in (1..=path.len()).rev() {
            let empty = next
                .pointer(&pointer(&path[..depth]))
                .and_then(Value::as_object)
                .is_some_and(serde_json::Map::is_empty);
            if !empty {
                break;
            }
            if let Some(parent) = next
                .pointer_mut(&pointer(&path[..depth - 1]))
                .and_then(Value::as_object_mut)
            {
                parent.shift_remove(path[depth - 1]);
            }
        }
    }
    Ok(next)
}

/// Codex and Grok keep their servers alike: `[mcp_servers.<name>]`.
fn toml_agent(agent: &str) -> bool {
    matches!(agent, "codex" | "grok")
}

fn toml_change(
    e: &Entry,
    doc: &mut config::toml::toml_edit::DocumentMut,
    program: &Path,
    install: bool,
) -> Result<(), String> {
    use config::toml::toml_edit::{Array, Item, Table, value};
    if let Some(servers) = doc.get("mcp_servers")
        && !servers.is_table()
    {
        return Err("The mcp_servers entry is not a table. Nothing was changed.".into());
    }
    if let Some(entry) = doc.get("mcp_servers").and_then(|s| s.get(e.name)) {
        let ours = (entry.get("command").and_then(Item::as_str) == program.to_str()
            || entry
                .get("env")
                .and_then(|env| env.get(e.managed))
                .and_then(Item::as_str)
                == Some("1"))
            && entry
                .get("args")
                .and_then(Item::as_array)
                .is_some_and(|args| args.len() == 1 && args.get(0).and_then(|a| a.as_str()) == Some(e.arg));
        if !ours {
            return Err(foreign(e));
        }
    }
    if install {
        if doc.get("mcp_servers").is_none() {
            // Implicit: the file gets `[mcp_servers.<name>]` alone, as the agents' own `mcp add` writes.
            let mut servers = Table::new();
            servers.set_implicit(true);
            doc["mcp_servers"] = Item::Table(servers);
        }
        let mut entry = Table::new();
        entry["command"] = value(program.to_str().ok_or("The app path is not UTF-8.")?);
        let mut args = Array::new();
        args.push(e.arg);
        entry["args"] = value(args);
        if let Some(seconds) = e.timeout {
            entry["tool_timeout_sec"] = value(seconds);
        }
        let mut env = Table::new();
        env[e.managed] = value("1");
        entry["env"] = Item::Table(env);
        doc["mcp_servers"][e.name] = Item::Table(entry);
    } else if let Some(servers) = doc.get_mut("mcp_servers").and_then(Item::as_table_mut)
        && servers.remove(e.name).is_some()
        && servers.is_empty()
    {
        doc.remove("mcp_servers");
    }
    Ok(())
}

/// What installing (or removing) the entry would change in `path`. Reads only.
pub fn preview(
    e: &Entry,
    agent: &str,
    path: &Path,
    program: &Path,
    install: bool,
) -> Result<config::Preview, String> {
    program.to_str().ok_or("The app path is not UTF-8.")?;
    if agent == "opencode" && !path.exists() && path.with_extension("jsonc").exists() {
        return Err(
            "OpenCode reads opencode.jsonc here, which Vults does not edit. Nothing was changed.".into(),
        );
    }
    let mut failure = None;
    let preview = if toml_agent(agent) {
        config::toml::preview(path, |doc| {
            failure = toml_change(e, doc, program, install).err();
        })
    } else if agent == "hermes" {
        config::text::preview(path, |text| match yaml::change(e, text, program, install) {
            Ok(next) => next,
            Err(error) => {
                failure = Some(error);
                text.to_string()
            }
        })
    } else {
        let shape = Json::of(agent).ok_or(UNSUPPORTED)?;
        config::preview(path, |current| {
            match json_change(e, shape, current, program, install) {
                Ok(next) => next,
                Err(error) => {
                    failure = Some(error);
                    current.clone()
                }
            }
        })
    }
    .map_err(|e| e.to_string())?;
    if let Some(error) = failure {
        return Err(error);
    }
    Ok(preview)
}

/// Writes what `seen` showed, only while the file still reads as it did then. Gives the dated
/// backup, if there was a file to back up.
pub fn apply(
    e: &Entry,
    agent: &str,
    path: &Path,
    program: &Path,
    install: bool,
    seen: &config::Preview,
    now: SystemTime,
) -> Result<Option<PathBuf>, String> {
    // Revalidate the exact plan before using the library's fingerprint/dated-backup/atomic write.
    let current = preview(e, agent, path, program, install)?;
    if current != *seen {
        return Err("The configuration changed. Review a new diff.".into());
    }
    if toml_agent(agent) {
        config::toml::apply(
            path,
            &seen.fingerprint,
            |doc| {
                // The same bytes passed validation; no other part of the document is edited.
                let _ = toml_change(e, doc, program, install);
            },
            now,
        )
    } else if agent == "hermes" {
        // Its backup goes beside it, as every other config's does.
        let beside = path.parent().unwrap_or(Path::new("."));
        config::text::apply(
            path,
            &seen.fingerprint,
            |text| yaml::change(e, text, program, install).unwrap_or_else(|_| text.to_string()),
            beside,
            "vults",
            now,
        )
    } else {
        let shape = Json::of(agent).ok_or(UNSUPPORTED)?;
        config::apply(
            path,
            &seen.fingerprint,
            |current| json_change(e, shape, current, program, install).unwrap_or_else(|_| current.clone()),
            now,
        )
    }
    .map_err(|e| e.to_string())
}

/// Whether the entry is there now; an error when the file cannot be read or safely edited.
pub fn installed(e: &Entry, agent: &str, path: &Path, program: &Path) -> Result<bool, String> {
    preview(e, agent, path, program, false).map(|p| !p.is_noop())
}

#[path = "mcp_entry_yaml.rs"]
mod yaml;

#[cfg(test)]
#[path = "mcp_entry_tests.rs"]
mod tests;
