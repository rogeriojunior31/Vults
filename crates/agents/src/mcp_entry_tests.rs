#![allow(clippy::unwrap_used)]

use super::*;
use std::time::{Duration, UNIX_EPOCH};

fn dir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("vults-mcp-entry-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

fn round_trip(agent: &str, file: &str, before: &str) {
    let d = dir(&format!("{agent}-trip"));
    let path = d.join(file);
    std::fs::write(&path, before).unwrap();
    let program = Path::new("/opt/vults/vults");
    let now = UNIX_EPOCH + Duration::from_secs(1_797_000_000);
    let seen = preview(&MEMORY, agent, &path, program, true).unwrap();
    assert!(
        seen.diff.contains("vults-memory") && seen.diff.contains("--memory-mcp"),
        "{}",
        seen.diff
    );
    assert!(
        apply(&MEMORY, agent, &path, program, true, &seen, now)
            .unwrap()
            .is_some(),
        "a dated backup"
    );
    assert!(installed(&MEMORY, agent, &path, program).unwrap());
    // The question server's entry is another one: installing the memory's never makes it present.
    assert!(!installed(&crate::questions::ENTRY, agent, &path, program).unwrap());
    let seen = preview(&MEMORY, agent, &path, program, false).unwrap();
    apply(
        &MEMORY,
        agent,
        &path,
        program,
        false,
        &seen,
        now + Duration::from_secs(1),
    )
    .unwrap();
    assert_eq!(
        std::fs::read_to_string(&path).unwrap(),
        before,
        "removing leaves the file as it was"
    );
}

#[test]
fn installing_then_removing_leaves_each_config_as_it_was() {
    round_trip(
        "claude",
        ".claude.json",
        "{\n  \"theme\": \"dark\",\n  \"mcpServers\": {\n    \"other\": {\n      \"command\": \"x\"\n    }\n  }\n}\n",
    );
    round_trip(
        "codex",
        "config.toml",
        "model = \"gpt-5\"\n\n[mcp_servers.other]\ncommand = \"x\"\n",
    );
}

#[test]
fn a_foreign_server_of_the_same_name_is_never_replaced() {
    let d = dir("foreign");
    let path = d.join(".claude.json");
    std::fs::write(
        &path,
        r#"{"mcpServers":{"vults-memory":{"command":"/someone/else","args":["--serve"]}}}"#,
    )
    .unwrap();
    let err = preview(&MEMORY, "claude", &path, Path::new("/opt/vults/vults"), true).unwrap_err();
    assert_eq!(
        err,
        "A different server already uses vults-memory. Nothing was changed."
    );
    let path = d.join("config.toml");
    std::fs::write(
        &path,
        "[mcp_servers.vults-memory]\ncommand = \"/someone/else\"\nargs = [\"--serve\"]\n",
    )
    .unwrap();
    assert!(preview(&MEMORY, "codex", &path, Path::new("/opt/vults/vults"), true).is_err());
}

#[test]
fn the_memory_entry_has_no_human_timeout_and_the_questions_keep_theirs() {
    let d = dir("timeout");
    let path = d.join("config.toml");
    std::fs::write(&path, "").unwrap();
    let mem = preview(&MEMORY, "codex", &path, Path::new("/opt/vults/vults"), true).unwrap();
    assert!(!mem.diff.contains("tool_timeout_sec"));
    let q = preview(
        &crate::questions::ENTRY,
        "codex",
        &path,
        Path::new("/opt/vults/vults"),
        true,
    )
    .unwrap();
    assert!(q.diff.contains("tool_timeout_sec = 150"));
}
