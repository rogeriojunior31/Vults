//! Grok's hook JSON as its hooks guide (Grok 2.0.13) describes it: not recorded from a real
//! session yet, since that needs a signed-in Grok.

use super::*;
use serde_json::json;
use vults_core::{Activity, AgentEvent};

fn event(payload: Value) -> Event {
    Event {
        v: vults_protocol::VERSION,
        id: "r1".into(),
        agent: AgentKind::Other,
        agent_name: Some(NAME.into()),
        event: payload["hook_event_name"].as_str().unwrap_or_default().into(),
        wants_reply: false,
        wants_context: false,
        zeca: false,
        terminal: Default::default(),
        payload,
    }
}

/// Grok's envelope: camelCase keys with Claude Code's snake_case aliases.
fn hook(name: &str, extra: Value) -> Value {
    let mut p = json!({ "hookEventName": name.to_lowercase(), "hook_event_name": name,
        "sessionId": "abc-123", "session_id": "abc-123", "cwd": "/home/me/notes",
        "workspaceRoot": "/home/me/notes", "permissionMode": "default" });
    p.as_object_mut()
        .unwrap()
        .extend(extra.as_object().unwrap().clone());
    p
}

fn parse(name: &str, extra: Value) -> Option<AgentUpdate> {
    crate::parse(&event(hook(name, extra)))
}

#[test]
fn its_tools_read_as_claude_codes() {
    let started = |tool: &str, input: Value| match parse(
        "PreToolUse",
        json!({ "tool_name": tool, "tool_input": input }),
    )
    .map(|u| u.event)
    {
        Some(AgentEvent::ToolStarted(s)) => (s.activity, s.detail.unwrap_or_default()),
        other => panic!("{other:?}"),
    };
    assert_eq!(
        started("run_terminal_command", json!({ "command": "npm test" })),
        (Activity::Run, "npm test".into())
    );
    assert_eq!(
        started("read_file", json!({ "path": "src/main.rs" })),
        (Activity::Read, "main.rs".into())
    );
    assert_eq!(
        started(
            "search_replace",
            json!({ "file_path": "notes.txt", "old_string": "a", "new_string": "b" })
        ),
        (Activity::Edit, "notes.txt".into())
    );
    assert_eq!(
        started("StrReplace", json!({ "path": "new.txt" })),
        (Activity::Edit, "new.txt".into())
    );
    assert_eq!(started("web_search", json!({ "query": "rust" })).0, Activity::Web);
    assert_eq!(started("spawn_subagent", json!({})).0, Activity::Subagent);
    // An MCP tool, `<server>__<tool>`, reads as Claude Code's `mcp__` one.
    assert_eq!(
        started("github__search_repositories", json!({})),
        (Activity::Web, "github · search_repositories".into())
    );
    let u = parse("SessionStart", json!({})).unwrap();
    assert_eq!(u.session.agent, AgentKind::Other);
    assert_eq!(u.session.session_id, "grok/abc-123");
    assert_eq!(u.cwd.as_deref(), Some("/home/me/notes"));
}

#[test]
fn an_edit_has_its_lines_and_a_cancelled_turn_ends() {
    let edit = parse(
        "PostToolUse",
        json!({ "tool_name": "search_replace",
            "tool_input": { "file_path": "notes.txt", "old_string": "a\n", "new_string": "b\n" } }),
    )
    .unwrap();
    assert!(
        matches!(edit.event, AgentEvent::ToolFinished { diff: Some(ref d), .. } if (d.files[0].added, d.files[0].removed) == (1, 1)),
        "{:?}",
        edit.event
    );
    let cancelled = parse("StopCancelled", json!({ "reason": "user_interrupt" })).unwrap();
    assert!(
        matches!(cancelled.event, AgentEvent::Stopped { .. }),
        "{:?}",
        cancelled.event
    );
}

#[test]
fn a_waiting_prompt_is_a_question_for_its_terminal() {
    let u = parse(
        "Notification",
        json!({ "notification_type": "permission_prompt", "message": "Allow run_terminal_command: rm -rf build" }),
    )
    .unwrap();
    assert!(
        matches!(u.event, AgentEvent::Question { ref message } if message.contains("rm -rf build")),
        "{:?}",
        u.event
    );
    // An idle ping says nothing the island shows.
    assert!(
        parse(
            "Notification",
            json!({ "notification_type": "idle_prompt", "message": "Idle" })
        )
        .is_none()
    );
}

#[test]
fn a_subagents_own_session_is_not_a_bird() {
    assert!(
        parse(
            "PreToolUse",
            json!({ "subagentType": "explore", "tool_name": "read_file" })
        )
        .is_none()
    );
    assert!(parse("SessionEnd", json!({ "subagentType": "explore" })).is_none());
    let stop = parse("SubagentStop", json!({ "subagentType": "explore" })).unwrap();
    assert!(
        matches!(stop.event, AgentEvent::SubagentStopped(ref s) if s.kind.as_deref() == Some("explore")),
        "{:?}",
        stop.event
    );
}

#[test]
fn its_hooks_go_in_a_file_of_its_hooks_folder() {
    // Absolute on every OS: a relative override is ignored, and "/w/g" is relative on Windows.
    let home = &crate::dirs::abs("/home/me");
    assert_eq!(
        Grok.config_file(&Dirs::home_only(home)),
        home.join(".grok/hooks/vults.json")
    );
    let moved = Dirs::new(home, |v| {
        (v == "GROK_HOME").then(|| crate::dirs::abs("/w/g").into())
    });
    assert_eq!(
        Grok.config_file(&moved),
        crate::dirs::abs("/w/g").join("hooks/vults.json")
    );

    let exe = Path::new("/x/vults-hook");
    let theirs =
        json!({ "hooks": { "Stop": [{ "hooks": [{ "type": "command", "command": "notify-send done" }] }] } });
    let file = Grok.install(&theirs, exe);
    assert!(Grok.installed(&file) && Grok.up_to_date(&file, exe));
    assert!(file["hooks"].get("StopCancelled").is_some());
    assert!(file["hooks"].get("PermissionRequest").is_none());
    assert!(!file.to_string().contains("statusMessage"), "{file}");
    assert_eq!(Grok.uninstall(&file), theirs);
}
