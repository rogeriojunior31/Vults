//! Hermes Agent's `config.yaml`: the entry under `mcp_servers:`, as `hermes mcp add` writes it.
//! A text edit of the lines of that one entry: the rest of the file, its comments included, stays
//! byte for byte. Only a block `mcp_servers:` is edited; any other form is refused.

use std::path::Path;

use super::{Entry, foreign};

const KEY: &str = "mcp_servers:";

fn indent(line: &str) -> usize {
    line.len() - line.trim_start().len()
}

/// A line that ends a block at `depth` or less: blank lines and comments never do.
fn ends(line: &str, depth: usize) -> bool {
    let body = line.trim_start();
    !body.is_empty() && !body.starts_with('#') && indent(line) <= depth
}

fn quoted(text: &str) -> String {
    format!("'{}'", text.replace('\'', "''"))
}

fn unquoted(value: &str) -> &str {
    let value = value.trim();
    value
        .strip_prefix('\'')
        .and_then(|v| v.strip_suffix('\''))
        .or_else(|| value.strip_prefix('"').and_then(|v| v.strip_suffix('"')))
        .unwrap_or(value)
}

fn block(e: &Entry, program: &str, at: usize) -> Vec<String> {
    let (a, b, c) = (" ".repeat(at), " ".repeat(at + 2), " ".repeat(at + 4));
    vec![
        format!("{a}{}:", e.name),
        format!("{b}command: {}", quoted(program)),
        format!("{b}args:"),
        format!("{c}- {}", quoted(e.arg)),
        format!("{b}env:"),
        format!("{c}{}: '1'", e.managed),
        format!("{b}enabled: true"),
    ]
}

/// Whether the entry's lines are the ones Vults writes: its command or its marker, and its one
/// argument.
fn ours(e: &Entry, lines: &[&str], program: &str) -> bool {
    let value = |key: &str| {
        lines
            .iter()
            .find_map(|l| l.trim_start().strip_prefix(key).map(unquoted))
    };
    let marked = value(&format!("{}:", e.managed)) == Some("1");
    let command = value("command:") == Some(program);
    let args: Vec<&str> = lines
        .iter()
        .filter_map(|l| l.trim_start().strip_prefix("- ").map(unquoted))
        .collect();
    (marked || command) && args == [e.arg]
}

/// The file's text with the entry added (or removed).
pub(super) fn change(e: &Entry, text: &str, program: &Path, install: bool) -> Result<String, String> {
    let program = program.to_str().ok_or("The app path is not UTF-8.")?;
    let mut lines: Vec<&str> = text.lines().collect();
    let key = lines.iter().position(|l| l.starts_with(KEY));
    let Some(key) = key else {
        if !install {
            return Ok(text.to_string());
        }
        let mut next = text.to_string();
        if !next.is_empty() && !next.ends_with('\n') {
            next.push('\n');
        }
        next.push_str(KEY);
        next.push('\n');
        for line in block(e, program, 2) {
            next.push_str(&line);
            next.push('\n');
        }
        return Ok(next);
    };
    let rest = lines[key][KEY.len()..].trim();
    if !rest.is_empty() && !rest.starts_with('#') {
        if !install {
            return Ok(text.to_string());
        }
        return Err("The mcp_servers entry is not a block Vults can edit. Nothing was changed.".into());
    }
    let end = (key + 1..lines.len())
        .find(|&i| ends(lines[i], 0))
        .unwrap_or(lines.len());
    let depth = (key + 1..end)
        .find(|&i| ends(lines[i], usize::MAX))
        .map_or(2, |i| indent(lines[i]));
    let name = format!("{}:", e.name);
    let found = (key + 1..end).find(|&i| indent(lines[i]) == depth && lines[i].trim_start() == name);
    let span = found.map(|at| {
        let stop = (at + 1..end).find(|&i| ends(lines[i], depth)).unwrap_or(end);
        // Blank lines and comments just before the next entry are not this one's.
        let stop = (at + 1..stop)
            .rev()
            .find(|&i| !lines[i].trim().is_empty() && !lines[i].trim_start().starts_with('#'))
            .map_or(at + 1, |i| i + 1);
        (at, stop)
    });
    if let Some((at, stop)) = span
        && !ours(e, &lines[at..stop], program)
    {
        return Err(foreign(e));
    }
    let ours_lines = block(e, program, depth);
    match (span, install) {
        (Some((at, stop)), true) => {
            lines.splice(at..stop, ours_lines.iter().map(String::as_str));
        }
        (None, true) => {
            lines.splice(key + 1..key + 1, ours_lines.iter().map(String::as_str));
        }
        (Some((at, stop)), false) => {
            lines.drain(at..stop);
            // Its key goes too when nothing but blank lines is left under it.
            let end = (key + 1..lines.len())
                .find(|&i| ends(lines[i], 0))
                .unwrap_or(lines.len());
            if lines[key + 1..end].iter().all(|l| l.trim().is_empty()) && lines[key].trim() == KEY {
                lines.remove(key);
            }
        }
        (None, false) => return Ok(text.to_string()),
    }
    let mut next = lines.join("\n");
    if !lines.is_empty() && (text.ends_with('\n') || text.is_empty()) {
        next.push('\n');
    }
    Ok(next)
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;
    use crate::mcp_entry::MEMORY;

    const PROGRAM: &str = "C:\\Program Files\\Vults\\vults.exe";

    fn add(text: &str) -> String {
        change(&MEMORY, text, Path::new(PROGRAM), true).unwrap()
    }

    fn remove(text: &str) -> String {
        change(&MEMORY, text, Path::new(PROGRAM), false).unwrap()
    }

    #[test]
    fn a_file_without_servers_gets_the_block_and_gives_it_back() {
        let before = "_config_version: 51\n# keep me\nmodel:\n  default: x\n";
        let after = add(before);
        assert!(after.starts_with(before), "{after}");
        assert!(after.ends_with(
            "mcp_servers:\n  vults-memory:\n    command: 'C:\\Program Files\\Vults\\vults.exe'\n    args:\n      - '--memory-mcp'\n    env:\n      VULTS_MEMORY_MANAGED: '1'\n    enabled: true\n"
        ));
        assert_eq!(add(&after), after, "adding twice changes nothing");
        assert_eq!(remove(&after), before);
    }

    #[test]
    fn other_servers_and_their_comments_stay() {
        let before = "mcp_servers:\n    other:\n        command: npx\n\n    # theirs\n    last:\n        url: https://example.com\nmodel: x\n";
        let after = add(before);
        assert!(after.contains("    vults-memory:\n      command: "), "{after}");
        assert!(after.contains("    other:\n        command: npx\n\n    # theirs\n    last:"));
        assert_eq!(remove(&after), before);
    }

    #[test]
    fn hermes_own_entry_counts_as_ours() {
        let theirs = "mcp_servers:\n  vults-memory:\n    command: C:/x/vults.exe\n    args:\n      - --memory-mcp\n    env:\n      VULTS_MEMORY_MANAGED: '1'\n    enabled: false\n";
        assert_eq!(remove(theirs), "");
    }

    #[test]
    fn a_foreign_server_of_that_name_or_a_flow_map_is_refused() {
        let foreign = "mcp_servers:\n  vults-memory:\n    command: other\n    args:\n      - --memory-mcp\n";
        assert!(change(&MEMORY, foreign, Path::new(PROGRAM), true).is_err());
        assert!(change(&MEMORY, foreign, Path::new(PROGRAM), false).is_err());
        let flow = "mcp_servers: {}\n";
        assert!(change(&MEMORY, flow, Path::new(PROGRAM), true).is_err());
        assert_eq!(remove(flow), flow);
    }
}
