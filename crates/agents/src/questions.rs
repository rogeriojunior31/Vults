//! The question-only MCP server's entry in Claude Code's and Codex's own configs: one server named
//! [`NAME`] that runs `program` [`ARG`]. On this computer `program` is the app; in a WSL distro it
//! is the bridge (`vults-wsl --questions-mcp`), which relays the server to the app
//! (docs/dev/wsl.md, C14). The same edit on both sides: strict read, diff, fingerprint, dated
//! backup, atomic write (`vults_agent_config`), and a foreign server of that name is never
//! replaced.
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use serde_json::{Value, json};
use vults_agent_config as config;

use crate::Dirs;

/// The server's name in the agent's config.
pub const NAME: &str = "vults-questions";
/// The argument that runs `program` as the question server.
pub const ARG: &str = "--questions-mcp";
/// What marks an entry as written by Vults, whatever `program` it names now.
const MANAGED: &str = "VULTS_QUESTIONS_MANAGED";
/// The agents whose config takes the entry.
pub const AGENTS: [&str; 2] = ["claude", "codex"];

/// The config file the entry goes in, for `agent`.
pub fn target(agent: &str, dirs: &Dirs) -> Result<PathBuf, String> {
    match agent {
        "claude" => Ok(dirs
            .var("CLAUDE_CONFIG_DIR")
            .unwrap_or(dirs.home())
            .join(".claude.json")),
        "codex" => Ok(crate::codex_home(dirs).join("config.toml")),
        _ => Err("Question setup supports Claude Code and Codex on Linux.".into()),
    }
}

fn ours(entry: &Value, program: &Path) -> bool {
    (entry["command"].as_str() == program.to_str() || entry["env"][MANAGED] == "1")
        && entry["args"] == json!([ARG])
}

fn json_change(current: &Value, program: &Path, install: bool) -> Result<Value, String> {
    let mut next = current.clone();
    if let Some(servers) = next.get("mcpServers")
        && !servers.is_object()
    {
        return Err("The mcpServers entry is not an object. Nothing was changed.".into());
    }
    if let Some(entry) = next.get("mcpServers").and_then(|s| s.get(NAME))
        && !ours(entry, program)
    {
        return Err("A different server already uses vults-questions. Nothing was changed.".into());
    }
    if install {
        if next.get("mcpServers").is_none() {
            next["mcpServers"] = json!({});
        }
        next["mcpServers"][NAME] = json!({"type":"stdio","command":program,"args":[ARG],"env":{MANAGED:"1"}});
    } else if let Some(servers) = next.get_mut("mcpServers").and_then(Value::as_object_mut)
        && servers.shift_remove(NAME).is_some()
        && servers.is_empty()
        && let Some(object) = next.as_object_mut()
    {
        object.shift_remove("mcpServers");
    }
    Ok(next)
}

fn toml_change(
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
    if let Some(entry) = doc.get("mcp_servers").and_then(|s| s.get(NAME)) {
        let ours = (entry.get("command").and_then(Item::as_str) == program.to_str()
            || entry
                .get("env")
                .and_then(|env| env.get(MANAGED))
                .and_then(Item::as_str)
                == Some("1"))
            && entry
                .get("args")
                .and_then(Item::as_array)
                .is_some_and(|args| args.len() == 1 && args.get(0).and_then(|a| a.as_str()) == Some(ARG));
        if !ours {
            return Err("A different server already uses vults-questions. Nothing was changed.".into());
        }
    }
    if install {
        if doc.get("mcp_servers").is_none() {
            doc["mcp_servers"] = Item::Table(Table::new());
        }
        let mut entry = Table::new();
        entry["command"] = value(program.to_str().ok_or("The app path is not UTF-8.")?);
        let mut args = Array::new();
        args.push(ARG);
        entry["args"] = value(args);
        entry["tool_timeout_sec"] = value(150);
        let mut env = Table::new();
        env[MANAGED] = value("1");
        entry["env"] = Item::Table(env);
        doc["mcp_servers"][NAME] = Item::Table(entry);
    } else if let Some(servers) = doc.get_mut("mcp_servers").and_then(Item::as_table_mut)
        && servers.remove(NAME).is_some()
        && servers.is_empty()
    {
        doc.remove("mcp_servers");
    }
    Ok(())
}

/// What installing (or removing) the entry would change in `path`. Reads only.
pub fn preview(agent: &str, path: &Path, program: &Path, install: bool) -> Result<config::Preview, String> {
    program.to_str().ok_or("The app path is not UTF-8.")?;
    let mut failure = None;
    let preview = if agent == "codex" {
        config::toml::preview(path, |doc| {
            failure = toml_change(doc, program, install).err();
        })
    } else {
        config::preview(path, |current| match json_change(current, program, install) {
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
    agent: &str,
    path: &Path,
    program: &Path,
    install: bool,
    seen: &config::Preview,
    now: SystemTime,
) -> Result<Option<PathBuf>, String> {
    // Revalidate the exact plan before using the library's fingerprint/dated-backup/atomic write.
    let current = preview(agent, path, program, install)?;
    if current != *seen {
        return Err("The configuration changed. Review a new diff.".into());
    }
    if agent == "codex" {
        config::toml::apply(
            path,
            &seen.fingerprint,
            |doc| {
                // The same bytes passed validation; no other part of the document is edited.
                let _ = toml_change(doc, program, install);
            },
            now,
        )
    } else {
        config::apply(
            path,
            &seen.fingerprint,
            |current| json_change(current, program, install).unwrap_or_else(|_| current.clone()),
            now,
        )
    }
    .map_err(|e| e.to_string())
}

/// Whether the entry is there now; an error when the file cannot be read or safely edited.
pub fn installed(agent: &str, path: &Path, program: &Path) -> Result<bool, String> {
    preview(agent, path, program, false).map(|p| !p.is_noop())
}
