//! Context for an agent at a session's start and at a prompt (docs/adr/0009-deep-memory.md,
//! MEM-41): which events ask the app for it, and how each agent reads it on stdout. Only agents
//! a recorded session showed taking it: Claude Code (`hookSpecificOutput.additionalContext`, at
//! `SessionStart` and `UserPromptSubmit`) and Codex, whose hooks declare the same fields.

use serde_json::json;
use vults_protocol::AgentKind;

/// Whether `event` of `agent` asks the app for context. The app answers nothing unless the user
/// turned the memory's context on.
pub fn wants(agent: AgentKind, event: &str) -> bool {
    matches!(agent, AgentKind::Claude | AgentKind::Codex)
        && matches!(event, "SessionStart" | "UserPromptSubmit")
}

/// What the hook prints for `text`, for an event that [`wants`] it; none for an empty text.
pub fn output(agent: AgentKind, event: &str, text: &str) -> Option<String> {
    if !wants(agent, event) || text.trim().is_empty() {
        return None;
    }
    let text: String = text.chars().take(vults_protocol::MAX_CONTEXT).collect();
    Some(json!({ "hookSpecificOutput": { "hookEventName": event, "additionalContext": text } }).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_start_or_a_prompt_of_claude_or_codex_asks_and_gets_its_own_event_back() {
        assert!(wants(AgentKind::Claude, "SessionStart") && wants(AgentKind::Codex, "UserPromptSubmit"));
        assert!(!wants(AgentKind::Claude, "PreToolUse"));
        assert!(
            !wants(AgentKind::Qwen, "UserPromptSubmit"),
            "not shown to take it yet"
        );
        let out: serde_json::Value =
            serde_json::from_str(&output(AgentKind::Claude, "UserPromptSubmit", "a pitfall").unwrap())
                .unwrap();
        assert_eq!(out["hookSpecificOutput"]["hookEventName"], "UserPromptSubmit");
        assert_eq!(out["hookSpecificOutput"]["additionalContext"], "a pitfall");
        assert!(output(AgentKind::Claude, "SessionStart", "  ").is_none());
        let long = "x".repeat(vults_protocol::MAX_CONTEXT + 50);
        let out = output(AgentKind::Codex, "SessionStart", &long).unwrap();
        assert!(out.len() < vults_protocol::MAX_CONTEXT + 100);
    }
}
