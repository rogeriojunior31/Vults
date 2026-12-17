use super::*;

const PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../ui/src/agents.gen.ts");
const CAPS_TS_PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../ui/src/capabilities.gen.ts");
const CAPS_MD_PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../docs/dev/capabilities.gen.md");

#[test]
fn agents_ts_is_up_to_date() {
    let fresh = typescript();
    if std::env::var_os("VULTS_REGEN").is_some() {
        std::fs::write(PATH, &fresh).expect("write agents.gen.ts");
    }
    let committed = std::fs::read_to_string(PATH).unwrap_or_default();
    assert!(
        committed == fresh,
        "ui/src/agents.gen.ts is stale: run `VULTS_REGEN=1 cargo test -p vults-agents agents_ts`"
    );
}

#[test]
fn capabilities_gen() {
    let fresh_ts = capabilities_typescript();
    let fresh_md = capabilities_markdown();
    if std::env::var_os("VULTS_REGEN").is_some() {
        std::fs::write(CAPS_TS_PATH, &fresh_ts).expect("write capabilities.gen.ts");
        std::fs::write(CAPS_MD_PATH, &fresh_md).expect("write capabilities.gen.md");
    }
    let committed_ts = std::fs::read_to_string(CAPS_TS_PATH).unwrap_or_default();
    assert!(
        committed_ts == fresh_ts,
        "ui/src/capabilities.gen.ts is stale: run `VULTS_REGEN=1 cargo test -p vults-agents capabilities_gen`"
    );
    let committed_md = std::fs::read_to_string(CAPS_MD_PATH).unwrap_or_default();
    assert!(
        committed_md == fresh_md,
        "docs/dev/capabilities.gen.md is stale: run `VULTS_REGEN=1 cargo test -p vults-agents capabilities_gen`"
    );
}

#[test]
fn every_listed_agent_has_a_memory_row() {
    for (e, _) in listed() {
        assert!(memory_caps(e.id).is_some(), "{} has no memory row", e.id);
    }
    assert!(memory_caps("nobody").is_none());
    // Only what a recording proved: Claude Code and Codex pull; they, Qwen Code, Copilot CLI, Kimi
    // Code and Factory Droid are pushed to at both moments, Antigravity and OpenCode at a prompt.
    for e in &ALL {
        let Some(m) = memory_caps(e.id) else { continue };
        let proven = matches!(e.id, "claude" | "codex");
        assert_eq!(m.pull, proven, "{} pull", e.id);
        let push = match e.id {
            "claude" | "codex" | "qwen" | "copilot" | "kimi" | "droid" => MemoryPush::StartAndPrompt,
            "antigravity" | "opencode" => MemoryPush::Prompt,
            _ => MemoryPush::No,
        };
        assert_eq!(m.push, push, "{} push", e.id);
    }
}

#[test]
fn chat_and_surface_caps_match_main() {
    let claude = chat_caps("claude");
    assert!(claude.steer);
    assert!(claude.reply_with_text);
    assert!(claude.mcp_tools);
    assert!(claude.session_resume);
    assert!(claude.subagents);
    assert!(claude.titles);
    assert!(claude.plan_mode);
    assert!(claude.accept_edits);

    let codex = chat_caps("codex");
    assert!(codex.steer);
    assert!(!codex.reply_with_text);
    assert!(codex.mcp_tools);
    assert!(codex.session_resume);
    assert!(codex.subagents);
    assert!(codex.titles);

    let api = chat_caps("api");
    assert!(!api.mcp_tools);
    assert!(!api.session_resume);
    assert!(api.titles);
    assert_eq!(chat_caps("api:anthropic"), api);

    assert!(chat_caps("opencode").subagents);
    assert_eq!(chat_caps("acp:opencode"), chat_caps("opencode"));
    let agy = chat_caps("antigravity");
    assert!(agy.plan_mode && agy.accept_edits && agy.steer);
    assert!(!agy.reply_with_text);
    assert!(agy.mcp_tools && agy.session_resume && agy.subagents && agy.titles);
    assert_eq!(chat_caps("acp:antigravity"), agy);
    assert!(!chat_caps("qwen").subagents);
    assert!(chat_caps("acp:qwen").mcp_tools);
    assert!(chat_caps("acp:qwen").session_resume);
    assert!(!chat_caps("acp:qwen").titles);
    assert_eq!(chat_caps("unknown"), ChatCaps::NONE);

    let quick = surface_caps("quick").unwrap();
    let nest = surface_caps("nest").unwrap();
    assert!(quick.plan_revision && nest.plan_revision);
    assert!(quick.option_hotkeys && nest.option_hotkeys);
    assert!(surface_caps("phone").unwrap().approvals);
    assert!(!surface_caps("phone").unwrap().chat);
    assert!(!surface_caps("mini").unwrap().approvals);
    assert!(!surface_caps("widget").unwrap().approvals);
    assert!(!surface_caps("preview").unwrap().approvals);
    assert!(!surface_caps("settings").unwrap().approvals);
    assert!(surface_caps("wsl").unwrap().chat);
}

#[test]
fn the_table_keeps_its_promises() {
    // The table's own claims, pinned so a change to one is a change on purpose: the parsers and
    // the chat's drivers sit in other crates, which this one can't see.
    let ids: Vec<&str> = ALL.iter().map(|e| e.id).collect();
    let unique: std::collections::HashSet<_> = ids.iter().collect();
    assert_eq!(unique.len(), ids.len(), "ids are unique");
    // Settings lists the agents it installs, with what each can do.
    let shown: Vec<&str> = listed().map(|(e, _)| e.id).collect();
    assert_eq!(
        shown,
        [
            "claude",
            "codex",
            "antigravity",
            "opencode",
            "hermes",
            "qwen",
            "copilot",
            "cursor",
            "droid",
            "kimi",
            "grok"
        ]
    );
    assert!(
        ALL.iter()
            .all(|e| e.caps.is_some()
                == matches!(e.setup, Setup::Hooks(_) | Setup::Plugin(_) | Setup::Toml(_)))
    );
    // Only the engines the chat runs start from Vults today.
    let starts: Vec<&str> = listed().filter(|(_, c)| c.starts).map(|(e, _)| e.id).collect();
    assert_eq!(starts, ["claude", "codex"]);
    // Only a turn Vults started can be stopped, so only an agent it starts.
    assert!(listed().all(|(_, c)| c.starts || c.stop == Stop::No));
    // Antigravity, Cursor, Droid, Kimi and Grok are the agents whose permissions get no card.
    let terminal: Vec<&str> = listed()
        .filter(|(_, c)| c.permissions == Permissions::Terminal)
        .map(|(e, _)| e.id)
        .collect();
    assert_eq!(
        terminal,
        ["antigravity", "hermes", "cursor", "droid", "kimi", "grok"]
    );
    // Kimi Code's session is put in its asking mode: its config's own may ask nothing.
    assert!(matches!(
        of("kimi").map(|e| e.run),
        Some(Run::Acp(Acp {
            mode: Some("default"),
            ..
        }))
    ));
    // Grok Build's process asks, whatever mode its config.toml starts sessions in.
    assert!(matches!(
        of("grok").map(|e| e.run),
        Some(Run::Acp(Acp {
            args: ["--permission-mode", "default", ..],
            ..
        }))
    ));
    // Only Claude Code's diffs carry line numbers (its structuredPatch).
    assert_eq!(
        of("claude").and_then(|e| e.caps).map(|c| c.diffs),
        Some(Diffs::Numbered)
    );
    assert!(of("nope").is_none());
}

#[test]
fn each_agent_travels_by_its_own_name() {
    for e in &ALL {
        match e.wire {
            // Its kind is the protocol's, under the same name.
            Wire::Kind(kind) => assert_eq!(AgentKind::parse(e.id), Some(kind), "{}", e.id),
            // A named one goes by a name the protocol lets a tool use, but Gemini CLI's,
            // kept taken so its old hooks send nothing.
            Wire::Named => assert_eq!(vults_protocol::valid_agent_name(e.id), e.current(), "{}", e.id),
        }
        // The installer's agent is the one whose kind it is.
        if let Setup::Hooks(a) | Setup::RemoveOnly(a) = e.setup {
            assert_eq!(a.kind(), e.agent().0, "{}", e.id);
        }
    }
}
