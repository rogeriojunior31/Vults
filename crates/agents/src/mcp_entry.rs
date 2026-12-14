//! A Vults MCP server's entry in Claude Code's and Codex's own configs: one server named
//! [`Entry::name`] that runs `program` [`Entry::arg`]. Every edit is the same: strict read, diff,
//! fingerprint, dated backup, atomic write (`vults_agent_config`), and a foreign server of that
//! name is never replaced (rule 3). The question server and the deep memory's use it.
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

/// The agents whose config takes an entry.
pub const AGENTS: [&str; 2] = ["claude", "codex"];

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
        _ => Err("This setup supports Claude Code and Codex.".into()),
    }
}

fn ours(e: &Entry, entry: &Value, program: &Path) -> bool {
    (entry["command"].as_str() == program.to_str() || entry["env"][e.managed] == "1")
        && entry["args"] == json!([e.arg])
}

fn json_change(e: &Entry, current: &Value, program: &Path, install: bool) -> Result<Value, String> {
    let mut next = current.clone();
    if let Some(servers) = next.get("mcpServers")
        && !servers.is_object()
    {
        return Err("The mcpServers entry is not an object. Nothing was changed.".into());
    }
    if let Some(entry) = next.get("mcpServers").and_then(|s| s.get(e.name))
        && !ours(e, entry, program)
    {
        return Err(foreign(e));
    }
    if install {
        if next.get("mcpServers").is_none() {
            next["mcpServers"] = json!({});
        }
        next["mcpServers"][e.name] =
            json!({"type":"stdio","command":program,"args":[e.arg],"env":{e.managed:"1"}});
    } else if let Some(servers) = next.get_mut("mcpServers").and_then(Value::as_object_mut)
        && servers.shift_remove(e.name).is_some()
        && servers.is_empty()
        && let Some(object) = next.as_object_mut()
    {
        object.shift_remove("mcpServers");
    }
    Ok(next)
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
            doc["mcp_servers"] = Item::Table(Table::new());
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
    let mut failure = None;
    let preview = if agent == "codex" {
        config::toml::preview(path, |doc| {
            failure = toml_change(e, doc, program, install).err();
        })
    } else {
        config::preview(path, |current| match json_change(e, current, program, install) {
            Ok(next) => next,
            Err(error) => {
                failure = Some(error);
                current.clone()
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
    if agent == "codex" {
        config::toml::apply(
            path,
            &seen.fingerprint,
            |doc| {
                // The same bytes passed validation; no other part of the document is edited.
                let _ = toml_change(e, doc, program, install);
            },
            now,
        )
    } else {
        config::apply(
            path,
            &seen.fingerprint,
            |current| json_change(e, current, program, install).unwrap_or_else(|_| current.clone()),
            now,
        )
    }
    .map_err(|e| e.to_string())
}

/// Whether the entry is there now; an error when the file cannot be read or safely edited.
pub fn installed(e: &Entry, agent: &str, path: &Path, program: &Path) -> Result<bool, String> {
    preview(e, agent, path, program, false).map(|p| !p.is_noop())
}

#[cfg(test)]
#[path = "mcp_entry_tests.rs"]
mod tests;
