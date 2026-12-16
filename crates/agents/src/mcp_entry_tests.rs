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
fn every_other_agent_takes_the_shape_its_own_mcp_add_writes() {
    round_trip(
        "antigravity",
        "mcp_config.json",
        "{\n  \"mcpServers\": {\n    \"other\": {\n      \"command\": \"x\"\n    }\n  }\n}\n",
    );
    round_trip(
        "opencode",
        "opencode.json",
        "{\n  \"$schema\": \"https://opencode.ai/config.json\",\n  \"mcp\": {\n    \"servers\": {\n      \"other\": {\n        \"type\": \"local\",\n        \"command\": [\n          \"x\"\n        ]\n      }\n    }\n  }\n}\n",
    );
    round_trip("opencode", "opencode.json", "{\n  \"theme\": \"dark\"\n}\n");
    round_trip("grok", "config.toml", "[cli]\nchannel = \"stable\"\n");
    round_trip(
        "hermes",
        "config.yaml",
        "_config_version: 51\nmodel:\n  default: x\n",
    );

    let d = dir("shapes");
    let program = Path::new("/opt/vults/vults");
    let added = |agent: &str, file: &str| {
        let path = d.join(file);
        let _ = std::fs::remove_file(&path);
        preview(&MEMORY, agent, &path, program, true).unwrap().diff
    };
    let opencode = added("opencode", "opencode.json");
    assert!(
        opencode.contains("\"servers\"") && opencode.contains("\"environment\""),
        "{opencode}"
    );
    assert!(opencode.contains("\"type\": \"local\""), "{opencode}");
    let agy = added("antigravity", "mcp_config.json");
    assert!(
        agy.contains("\"mcpServers\"") && !agy.contains("\"type\""),
        "{agy}"
    );
    let grok = added("grok", "config.toml");
    assert!(
        grok.contains("+[mcp_servers.vults-memory]") && !grok.contains("+[mcp_servers]\n"),
        "{grok}"
    );
}

#[test]
fn opencode_jsonc_is_left_alone() {
    let d = dir("jsonc");
    std::fs::write(d.join("opencode.jsonc"), "{ // theirs\n}\n").unwrap();
    let err = preview(
        &MEMORY,
        "opencode",
        &d.join("opencode.json"),
        Path::new("/opt/vults/vults"),
        true,
    )
    .unwrap_err();
    assert!(err.contains("opencode.jsonc"), "{err}");
}

#[test]
fn each_agent_has_its_config_file() {
    let dirs = crate::Dirs::home_only(Path::new("/home/me"));
    for agent in MEMORY_AGENTS {
        assert!(target(agent, &dirs).is_ok(), "{agent}");
    }
    assert!(target("kimi", &dirs).is_err());
    assert!(
        target("antigravity", &dirs)
            .unwrap()
            .ends_with(".gemini/config/mcp_config.json")
    );
    assert!(
        target("opencode", &dirs)
            .unwrap()
            .ends_with(".config/opencode/opencode.json")
    );
    assert!(target("grok", &dirs).unwrap().ends_with(".grok/config.toml"));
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
