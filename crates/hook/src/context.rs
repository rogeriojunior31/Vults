//! Context for an agent at a session's start and at a prompt (docs/adr/0009-deep-memory.md,
//! MEM-41): which events ask the app for it, and how each agent reads it on stdout. Only agents
//! whose own hook contract takes it, each checked in a real session: Claude Code
//! (`hookSpecificOutput.additionalContext`, at `SessionStart` and `UserPromptSubmit`), Codex, whose
//! hooks declare the same fields, and Antigravity (`injectSteps` with a `systemMessage`, at a turn's
//! first `PreInvocation`). OpenCode 2 and Hermes Agent take it through the plugin Vults installs,
//! which sends the prompt and reads Claude Code's fields back: OpenCode into the system prompt of
//! the turn's model calls (its `context` hook), Hermes into the turn's message (`pre_llm_call`).
//! Qwen Code, Kimi Code and Factory Droid read Claude Code's fields at a start and at a prompt,
//! Copilot CLI a top-level `additionalContext`: each one's model got it, recorded by
//! `SPIKE_CONTEXT=… scripts/spike.sh`. Grok Build drops what an allowing prompt hook prints, and
//! reads only a `systemMessage` for the user at a start: it takes none (MEM-40).

use serde_json::{Value, json};
use vults_protocol::AgentKind;

fn antigravity(agent: AgentKind, name: Option<&str>) -> bool {
    agent == AgentKind::Other && name == Some("antigravity")
}

/// An agent whose plugin sends the prompt itself and waits for what the hook prints: only an
/// event that carries it asks, so a plugin that does not wait is never held.
fn plugin(agent: AgentKind, name: Option<&str>) -> bool {
    agent == AgentKind::OpenCode || agent == AgentKind::Other && name == Some("hermes")
}

/// An agent whose own hooks take context at a session's start and at a prompt, as Claude Code's.
fn at_start_and_prompt(agent: AgentKind, name: Option<&str>) -> bool {
    matches!(
        agent,
        AgentKind::Claude | AgentKind::Codex | AgentKind::Qwen | AgentKind::Copilot
    ) || agent == AgentKind::Other && matches!(name, Some("kimi" | "droid"))
}

fn has_prompt(payload: &Value) -> bool {
    payload
        .get("prompt")
        .and_then(Value::as_str)
        .is_some_and(|p| !p.trim().is_empty())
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
        _ if at_start_and_prompt(agent, name) => matches!(event, "SessionStart" | "UserPromptSubmit"),
        _ if antigravity(agent, name) => event == "PreInvocation" && first_call(payload),
        _ if plugin(agent, name) => event == "UserPromptSubmit" && has_prompt(payload),
        _ => false,
    }
}

/// What the hook prints for `text`, for an event that asked for it; none for an empty text.
pub fn output(agent: AgentKind, name: Option<&str>, event: &str, text: &str) -> Option<String> {
    if text.trim().is_empty() {
        return None;
    }
    let text: String = text.chars().take(vults_protocol::MAX_CONTEXT).collect();
    let start_or_prompt = matches!(event, "SessionStart" | "UserPromptSubmit");
    match agent {
        // Its hook output has no hookSpecificOutput: the field sits at the top.
        AgentKind::Copilot if start_or_prompt => Some(json!({ "additionalContext": text }).to_string()),
        _ if (at_start_and_prompt(agent, name) && start_or_prompt)
            || (plugin(agent, name) && event == "UserPromptSubmit") =>
        {
            Some(
                json!({ "hookSpecificOutput": { "hookEventName": event, "additionalContext": text } })
                    .to_string(),
            )
        }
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
        assert!(wants(AgentKind::Qwen, None, "SessionStart", &none));
        assert!(wants(AgentKind::Other, Some("kimi"), "UserPromptSubmit", &none));
        assert!(wants(AgentKind::Other, Some("droid"), "SessionStart", &none));
        assert!(
            !wants(AgentKind::Other, Some("cursor"), "UserPromptSubmit", &none),
            "not shown to take it"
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
    fn copilot_gets_its_field_at_the_top_the_others_claude_code_s() {
        let none = Value::Null;
        assert!(wants(AgentKind::Copilot, None, "UserPromptSubmit", &none));
        assert!(!wants(AgentKind::Copilot, None, "PreToolUse", &none));
        let out: Value =
            serde_json::from_str(&output(AgentKind::Copilot, None, "SessionStart", "a pitfall").unwrap())
                .unwrap();
        assert_eq!(out, json!({"additionalContext": "a pitfall"}));
        for (agent, name) in [
            (AgentKind::Qwen, None),
            (AgentKind::Other, Some("kimi")),
            (AgentKind::Other, Some("droid")),
        ] {
            let out: Value =
                serde_json::from_str(&output(agent, name, "UserPromptSubmit", "a pitfall").unwrap()).unwrap();
            assert_eq!(
                out["hookSpecificOutput"]["additionalContext"], "a pitfall",
                "{agent:?} {name:?}"
            );
        }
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

    #[test]
    fn a_plugin_asks_only_with_the_prompt_in_hand() {
        let said = json!({"session_id": "s", "prompt": "fix the migration"});
        assert!(wants(AgentKind::OpenCode, None, "UserPromptSubmit", &said));
        assert!(wants(AgentKind::Other, Some("hermes"), "UserPromptSubmit", &said));
        assert!(
            !wants(
                AgentKind::OpenCode,
                None,
                "UserPromptSubmit",
                &json!({"session_id": "s"})
            ),
            "OpenCode 1's plugin sends no prompt and reads nothing back"
        );
        assert!(!wants(AgentKind::OpenCode, None, "SessionStart", &said));
        let out: Value = serde_json::from_str(
            &output(AgentKind::Other, Some("hermes"), "UserPromptSubmit", "a pitfall").unwrap(),
        )
        .unwrap();
        assert_eq!(out["hookSpecificOutput"]["additionalContext"], "a pitfall");
    }
}
