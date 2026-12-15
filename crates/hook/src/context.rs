//! Context for an agent at a session's start and at a prompt (docs/adr/0009-deep-memory.md,
//! MEM-41): which events ask the app for it, and how each agent reads it on stdout. Only agents
//! whose own hook contract takes it, each checked in a real session: Claude Code
//! (`hookSpecificOutput.additionalContext`, at `SessionStart` and `UserPromptSubmit`), Codex, whose
//! hooks declare the same fields, and Antigravity (`injectSteps` with a `systemMessage`, at a turn's
//! first `PreInvocation`). Grok Build drops what an allowing prompt hook prints, and reads only a
//! `systemMessage` for the user at a start: it takes none (MEM-40).

use serde_json::{Value, json};
use vults_protocol::AgentKind;

fn antigravity(agent: AgentKind, name: Option<&str>) -> bool {
    agent == AgentKind::Other && name == Some("antigravity")
}

/// A turn's first model call: `PreInvocation` runs before every one, and protojson leaves a zero
/// out.
fn first_call(payload: &Value) -> bool {
    match payload.get("invocationNum") {
        None | Some(Value::Null) => true,
        Some(n) => n.as_i64() == Some(0) || n.as_str() == Some("0"),
    }
}

/// Whether `event` of `agent` (`name` for one that is not built in) asks the app for context. The
/// app answers nothing unless the user turned the memory's context on.
pub fn wants(agent: AgentKind, name: Option<&str>, event: &str, payload: &Value) -> bool {
    match agent {
        AgentKind::Claude | AgentKind::Codex => matches!(event, "SessionStart" | "UserPromptSubmit"),
        _ if antigravity(agent, name) => event == "PreInvocation" && first_call(payload),
        _ => false,
    }
}

/// What the hook prints for `text`, for an event that asked for it; none for an empty text.
pub fn output(agent: AgentKind, name: Option<&str>, event: &str, text: &str) -> Option<String> {
    if text.trim().is_empty() {
        return None;
    }
    let text: String = text.chars().take(vults_protocol::MAX_CONTEXT).collect();
    match agent {
        AgentKind::Claude | AgentKind::Codex if matches!(event, "SessionStart" | "UserPromptSubmit") => Some(
            json!({ "hookSpecificOutput": { "hookEventName": event, "additionalContext": text } })
                .to_string(),
        ),
        // Its output is read strictly: these keys and no other, or nothing is injected.
        _ if antigravity(agent, name) && event == "PreInvocation" => {
            Some(json!({ "injectSteps": [{ "systemMessage": { "systemMessage": text } }] }).to_string())
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const AGY: Option<&str> = Some("antigravity");

    #[test]
    fn only_a_start_or_a_prompt_of_claude_or_codex_asks_and_gets_its_own_event_back() {
        let none = Value::Null;
        assert!(wants(AgentKind::Claude, None, "SessionStart", &none));
        assert!(wants(AgentKind::Codex, None, "UserPromptSubmit", &none));
        assert!(!wants(AgentKind::Claude, None, "PreToolUse", &none));
        assert!(
            !wants(AgentKind::Qwen, None, "UserPromptSubmit", &none),
            "not shown to take it yet"
        );
        assert!(
            !wants(AgentKind::Other, Some("grok"), "UserPromptSubmit", &none),
            "Grok drops it"
        );
        let out: Value =
            serde_json::from_str(&output(AgentKind::Claude, None, "UserPromptSubmit", "a pitfall").unwrap())
                .unwrap();
        assert_eq!(out["hookSpecificOutput"]["hookEventName"], "UserPromptSubmit");
        assert_eq!(out["hookSpecificOutput"]["additionalContext"], "a pitfall");
        assert!(output(AgentKind::Claude, None, "SessionStart", "  ").is_none());
        let long = "x".repeat(vults_protocol::MAX_CONTEXT + 50);
        let out = output(AgentKind::Codex, None, "SessionStart", &long).unwrap();
        assert!(out.len() < vults_protocol::MAX_CONTEXT + 100);
    }

    #[test]
    fn antigravity_asks_at_a_turn_s_first_call_and_gets_exactly_its_strict_shape() {
        assert!(wants(
            AgentKind::Other,
            AGY,
            "PreInvocation",
            &json!({"conversationId": "c"})
        ));
        assert!(wants(
            AgentKind::Other,
            AGY,
            "PreInvocation",
            &json!({"invocationNum": 0})
        ));
        assert!(!wants(
            AgentKind::Other,
            AGY,
            "PreInvocation",
            &json!({"invocationNum": 2})
        ));
        assert!(!wants(
            AgentKind::Other,
            AGY,
            "PreInvocation",
            &json!({"invocationNum": "3"})
        ));
        assert!(
            !wants(AgentKind::Other, AGY, "SessionStart", &Value::Null),
            "not registered"
        );
        assert!(!wants(
            AgentKind::Other,
            Some("hermes"),
            "PreInvocation",
            &Value::Null
        ));
        let out: Value =
            serde_json::from_str(&output(AgentKind::Other, AGY, "PreInvocation", "a pitfall").unwrap())
                .unwrap();
        assert_eq!(
            out,
            json!({"injectSteps": [{"systemMessage": {"systemMessage": "a pitfall"}}]})
        );
        assert!(output(AgentKind::Other, AGY, "PreToolUse", "x").is_none());
    }
}
