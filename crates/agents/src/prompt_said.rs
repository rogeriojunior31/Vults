//! The deep memory's floor (docs/adr/0009-deep-memory.md, MEM-11): for an agent whose memory row
//! reads `Events` (no transcript of its own to read), what the user typed, from the prompt its hook
//! relays. Only the user's words: its hook carries no agent's reply.

use serde_json::Value;
use vults_protocol::{AgentKind, Event};

use crate::caps::{MemoryRead, memory_caps};

/// One prompt to keep: whose session, where, and what was typed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Prompt {
    /// The registry's agent id (`qwen`, `copilot`, `kimi`).
    pub agent: String,
    /// The session as the app keys it (`kimi/session_…` for Kimi Code).
    pub session: String,
    /// Its folder; empty when the event names none.
    pub cwd: String,
    pub text: String,
}

/// The registry id of the agent that sent `event`.
fn agent_id(event: &Event) -> Option<&str> {
    match event.agent {
        AgentKind::Other => event.agent_name.as_deref(),
        kind => Some(kind.name()),
    }
}

/// A prompt's text: a string, or Kimi Code's list of parts, the text ones joined.
fn text_of(prompt: &Value) -> Option<String> {
    let text = match prompt {
        Value::String(s) => s.clone(),
        Value::Array(parts) => parts
            .iter()
            .filter(|p| p["type"] == "text")
            .filter_map(|p| p["text"].as_str())
            .collect::<Vec<_>>()
            .join("\n"),
        _ => return None,
    };
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_owned())
}

/// The prompt `event` relays, when it is one of a session of an `Events` agent. Never one of
/// Vults' own conversations: the journal keeps those.
pub fn prompt_said(event: &Event) -> Option<Prompt> {
    if event.zeca || event.event != "UserPromptSubmit" {
        return None;
    }
    let agent = agent_id(event)?;
    if memory_caps(agent)?.read != MemoryRead::Events {
        return None;
    }
    let text = text_of(event.payload.get("prompt")?)?;
    let update = crate::parse(event)?;
    Some(Prompt {
        agent: agent.to_owned(),
        session: update.session.session_id,
        cwd: update.cwd.unwrap_or_default(),
        text,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn event(agent: AgentKind, name: Option<&str>, event: &str, payload: Value) -> Event {
        Event {
            v: vults_protocol::VERSION,
            id: "r1".into(),
            agent,
            agent_name: name.map(str::to_owned),
            event: event.into(),
            wants_reply: false,
            wants_context: false,
            zeca: false,
            terminal: Default::default(),
            payload,
        }
    }

    /// The first prompt of each recorded session: its line as the hook relays it.
    fn recorded(fixture: &str) -> Event {
        let line = fixture.lines().find(|l| l.contains("UserPromptSubmit")).unwrap();
        let v: Value = serde_json::from_str(line).unwrap();
        match v {
            Value::Array(pair) => event(
                AgentKind::Copilot,
                None,
                pair[0].as_str().unwrap(),
                pair[1].clone(),
            ),
            v if v["client_type"] == "kimi_code_cli" => {
                event(AgentKind::Other, Some("kimi"), "UserPromptSubmit", v)
            }
            v => event(AgentKind::Qwen, None, "UserPromptSubmit", v),
        }
    }

    #[test]
    fn each_recorded_session_of_an_events_agent_gives_its_prompt() {
        let cases = [
            (
                include_str!("../tests/fixtures/qwen-session.jsonl"),
                "qwen",
                "do shell",
            ),
            (
                include_str!("../tests/fixtures/copilot-session.jsonl"),
                "copilot",
                "do the steps",
            ),
            (
                include_str!("../tests/fixtures/kimi-session.jsonl"),
                "kimi",
                "do the steps",
            ),
        ];
        for (fixture, agent, text) in cases {
            let said = prompt_said(&recorded(fixture)).unwrap_or_else(|| panic!("{agent}: no prompt"));
            assert_eq!(
                (said.agent.as_str(), said.text.as_str(), said.cwd.as_str()),
                (agent, text, "/home/me/notes")
            );
            assert!(!said.session.is_empty(), "{agent}");
        }
        let kimi = prompt_said(&recorded(include_str!("../tests/fixtures/kimi-session.jsonl"))).unwrap();
        assert!(
            kimi.session.starts_with("kimi/session_"),
            "keyed as the app keys it"
        );
    }

    #[test]
    fn nothing_from_a_transcript_agent_a_tool_step_zeca_or_an_empty_prompt() {
        let prompt = json!({ "session_id": "s", "cwd": "/w", "prompt": "fix it" });
        assert!(
            prompt_said(&event(
                AgentKind::Claude,
                None,
                "UserPromptSubmit",
                prompt.clone()
            ))
            .is_none(),
            "read from its transcript"
        );
        assert!(prompt_said(&event(AgentKind::Qwen, None, "PreToolUse", prompt.clone())).is_none());
        let mut own = event(AgentKind::Qwen, None, "UserPromptSubmit", prompt.clone());
        own.zeca = true;
        assert!(prompt_said(&own).is_none(), "Vults' own conversation");
        let empty = json!({ "session_id": "s", "cwd": "/w", "prompt": "  " });
        assert!(prompt_said(&event(AgentKind::Qwen, None, "UserPromptSubmit", empty)).is_none());
        assert!(prompt_said(&event(AgentKind::Qwen, None, "UserPromptSubmit", prompt)).is_some());
        let parts =
            json!([{ "type": "image" }, { "type": "text", "text": "a" }, { "type": "text", "text": "b" }]);
        assert_eq!(text_of(&parts).as_deref(), Some("a\nb"));
    }
}
