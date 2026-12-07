//! Engine session rewind checks and truncation (`CHAT-1`).

use serde_json::Value;

use crate::{Chat, Provider};

fn is_user_turn_start(msg: &Value) -> bool {
    if msg["role"].as_str() != Some("user") {
        return false;
    }
    let is_tool_result = msg["content"].as_array().is_some_and(|blocks| {
        !blocks.is_empty() && blocks.iter().all(|b| b["type"].as_str() == Some("tool_result"))
    });
    !is_tool_result
}

/// Truncates an API wire history to `keep_turns` user turns.
pub(crate) fn truncate_api_history(history: &[Value], keep_turns: usize) -> Result<Vec<Value>, String> {
    if keep_turns == 0 {
        return Ok(Vec::new());
    }
    let mut turns = 0usize;
    for (idx, msg) in history.iter().enumerate() {
        if is_user_turn_start(msg) {
            if turns == keep_turns {
                return Ok(history[..idx].to_vec());
            }
            turns += 1;
        }
    }
    if turns == keep_turns {
        Ok(history.to_vec())
    } else {
        Err("The API conversation history cannot be rewound to that turn.".into())
    }
}

impl Chat {
    /// Whether this conversation's engine state can be rolled back / reset cleanly to `keep_turns`.
    pub fn can_rewind(&self, keep_turns: usize) -> bool {
        if keep_turns == 0 || !self.started() {
            return true;
        }
        if self.provider == Provider::ClaudeApi {
            return truncate_api_history(&self.history, keep_turns).is_ok();
        }
        // A CLI session cannot be cut: it is dropped, and the next one starts from the handoff.
        true
    }

    /// Rolls back or resets the in-memory engine state to `keep_turns`. For CLI engines with
    /// `keep_turns > 0`, drops the live driver session and attaches `handoff` so the next turn
    /// starts a fresh session from the rewound history.
    pub fn apply_rewind(&mut self, keep_turns: usize, handoff: Option<String>) -> Result<(), String> {
        if !self.can_rewind(keep_turns) {
            return Err("This engine session cannot roll back to that turn.".into());
        }
        if keep_turns == 0 {
            self.reset();
            self.handoff = None;
            return Ok(());
        }
        if self.provider == Provider::ClaudeApi {
            self.history = truncate_api_history(&self.history, keep_turns)?;
            self.handoff = None;
            return Ok(());
        }
        self.driver = None;
        self.handoff = handoff;
        if let Ok(mut rules) = self.rules.lock() {
            rules.clear();
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::path::PathBuf;

    #[test]
    fn api_history_truncates_at_turn_boundaries_ignoring_tool_results() {
        let history = vec![
            json!({ "role": "user", "content": [{ "type": "text", "text": "t0" }] }),
            json!({ "role": "assistant", "content": [{ "type": "tool_use", "id": "1" }] }),
            json!({ "role": "user", "content": [{ "type": "tool_result", "tool_use_id": "1", "content": "ok" }] }),
            json!({ "role": "assistant", "content": [{ "type": "text", "text": "a0" }] }),
            json!({ "role": "user", "content": [{ "type": "text", "text": "t1" }] }),
            json!({ "role": "assistant", "content": [{ "type": "text", "text": "a1" }] }),
        ];
        assert!(truncate_api_history(&history, 0).unwrap().is_empty());
        assert_eq!(truncate_api_history(&history, 1).unwrap().len(), 4);
        assert_eq!(truncate_api_history(&history, 2).unwrap().len(), 6);
        assert!(truncate_api_history(&history, 3).is_err());
    }

    #[test]
    fn a_specialist_rewinds_mid_conversation_into_a_fresh_session_with_its_brief() {
        let spec = vults_agents::driver::Spec::in_dir(PathBuf::from("."));
        let mut chat = Chat::specialist(spec, Some("sess-1".into()), "Brief".into()).unwrap();
        assert!(chat.can_rewind(1));
        chat.apply_rewind(1, Some("kept so far".into())).unwrap();
        assert!(!chat.started(), "the old session is dropped");
        assert!(chat.is_specialist());
        assert_eq!(chat.specialist_brief(), Some("Brief"));
        assert_eq!(chat.handoff.as_deref(), Some("kept so far"));
        chat.apply_rewind(0, None).unwrap();
        assert!(chat.handoff.is_none());
    }
}
