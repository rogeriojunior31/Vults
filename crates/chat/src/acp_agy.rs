//! Antigravity (`agy acp`) protocol extensions and output normalization for ACP.

use serde_json::{Value, json};
use vults_agents::driver::Effort;

const CHUNK_ARTIFACT_PREFIX: &str = "&_a_m_p_;_";

/// Returns whether the agent's `initialize` result advertises support for
/// appending a system prompt via `_meta.antigravity.systemPrompt.append` on `session/new`.
pub(crate) fn supports_system_prompt_append(init_result: &Value) -> bool {
    init_result.pointer("/agentCapabilities/_meta/antigravity/systemPrompt/append")
        == Some(&Value::Bool(true))
        || init_result.pointer("/_meta/antigravity/systemPrompt/append") == Some(&Value::Bool(true))
}

/// Builds the `_meta` payload for `session/new` when system-prompt append is supported
/// and `system_prompt` contains non-whitespace content.
pub(crate) fn session_new_meta(system_prompt: Option<&str>, supports_append: bool) -> Option<Value> {
    if !supports_append {
        return None;
    }
    let prompt = system_prompt.filter(|p| !p.trim().is_empty())?;
    Some(json!({
        "antigravity": {
            "systemPrompt": {
                "append": prompt,
            }
        }
    }))
}

fn push_option_value(out: &mut Vec<String>, item: &Value) {
    if let Some(value) = item["value"]
        .as_str()
        .or_else(|| item.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        out.push(value.to_string());
    }
}

/// Extracts `(config_id, allowed_values)` for the `thought_level` entry in `configOptions`,
/// matching either `category == "thought_level"` or `id == "thought_level"`.
pub(crate) fn parse_thought_level_options(config_options: &[Value]) -> Option<(String, Vec<String>)> {
    let entry = config_options.iter().find(|opt| {
        opt["category"].as_str() == Some("thought_level") || opt["id"].as_str() == Some("thought_level")
    })?;
    let id = entry["id"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())?
        .to_string();
    let options = entry["options"].as_array()?;
    let mut values = Vec::new();
    for item in options {
        if let Some(nested) = item["options"].as_array() {
            for sub in nested {
                push_option_value(&mut values, sub);
            }
        } else {
            push_option_value(&mut values, item);
        }
    }
    (!values.is_empty()).then_some((id, values))
}

/// Maps Vults' [`Effort`] to a server-accepted `thought_level` option value.
pub(crate) fn resolve_thought_level(effort: Effort, allowed: &[String]) -> Option<&str> {
    let candidates: &[&str] = match effort {
        Effort::Low => &["low", "minimal"],
        Effort::Medium => &["medium"],
        Effort::High => &["high"],
        Effort::XHigh => &["xhigh", "high"],
        Effort::Max => &["max", "xhigh", "high"],
    };
    candidates
        .iter()
        .find_map(|want| allowed.iter().find(|v| v.eq_ignore_ascii_case(want)).map(String::as_str))
}

/// Strips the leading `&_a_m_p_;_` artifact that `agy acp` emits on `agent_message_chunk`
/// right after tool calls, leaving normal text and non-leading text untouched.
pub(crate) fn strip_agy_chunk_artifact(text: &str, after_tool: bool) -> &str {
    if !after_tool {
        return text;
    }
    let mut out = text;
    while let Some(rest) = out.strip_prefix(CHUNK_ARTIFACT_PREFIX) {
        out = rest;
    }
    out
}

fn is_update_steps_tool(tool_name: &str) -> bool {
    let trimmed = tool_name.trim();
    trimmed.eq_ignore_ascii_case("update_steps") || trimmed.eq_ignore_ascii_case("run update_steps")
}

/// Parses `update_steps` tool input (`steps: [{ title, status }]`) into `(title, status)` pairs
/// normalized with [`crate::activity::step_status`].
pub(crate) fn extract_update_steps(tool_name: &str, raw_input: &Value) -> Option<Vec<(String, String)>> {
    if !is_update_steps_tool(tool_name) {
        return None;
    }
    let steps = raw_input.get("steps")?.as_array()?;
    let parsed: Vec<(String, String)> = steps
        .iter()
        .filter_map(|step| {
            let title = step["title"].as_str().map(str::trim).filter(|s| !s.is_empty())?;
            let status = crate::activity::step_status(step["status"].as_str().unwrap_or("pending"));
            Some((title.to_string(), status.to_string()))
        })
        .collect();
    (!parsed.is_empty()).then_some(parsed)
}

/// Formats a readable progress summary (e.g. `"Plan (2/4): Implement helpers"`) for
/// `update_steps` / `Run update_steps` tool calls.
pub(crate) fn extract_update_steps_summary(tool_name: &str, raw_input: &Value) -> Option<String> {
    let steps = extract_update_steps(tool_name, raw_input)?;
    let total = steps.len();
    let completed = steps.iter().filter(|(_, status)| status == "completed").count();
    if let Some((idx, (title, _))) = steps.iter().enumerate().find(|(_, (_, s))| s == "in_progress") {
        return Some(format!("Plan ({}/{}): {title}", idx + 1, total));
    }
    if completed == total {
        return Some(format!("Plan ({total}/{total}): Completed"));
    }
    let (title, _) = steps.iter().find(|(_, s)| s == "pending")?;
    Some(format!("Plan ({completed}/{total}): {title}"))
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn detects_system_prompt_append_capability_from_initialize() {
        let under_capabilities = json!({
            "protocolVersion": 1,
            "agentCapabilities": {
                "loadSession": true,
                "_meta": {
                    "antigravity": {
                        "systemPrompt": { "append": true }
                    }
                }
            }
        });
        assert!(supports_system_prompt_append(&under_capabilities));

        let top_level_meta = json!({
            "protocolVersion": 1,
            "_meta": {
                "antigravity": {
                    "systemPrompt": { "append": true }
                }
            }
        });
        assert!(supports_system_prompt_append(&top_level_meta));

        let disabled = json!({
            "agentCapabilities": {
                "_meta": {
                    "antigravity": {
                        "systemPrompt": { "append": false }
                    }
                }
            }
        });
        assert!(!supports_system_prompt_append(&disabled));
        assert!(!supports_system_prompt_append(&json!({ "protocolVersion": 1 })));
        assert!(!supports_system_prompt_append(&json!({
            "_meta": { "antigravity": { "systemPrompt": { "append": "true" } } }
        })));
    }

    #[test]
    fn builds_session_new_meta_only_when_supported_and_non_empty() {
        let meta = session_new_meta(Some("You are Zeca."), true).unwrap();
        assert_eq!(
            meta,
            json!({
                "antigravity": {
                    "systemPrompt": {
                        "append": "You are Zeca."
                    }
                }
            })
        );
        assert_eq!(session_new_meta(Some("You are Zeca."), false), None);
        assert_eq!(session_new_meta(None, true), None);
        assert_eq!(session_new_meta(Some(""), true), None);
        assert_eq!(session_new_meta(Some("   \n\t "), true), None);
    }

    #[test]
    fn parses_and_resolves_thought_level_config_options() {
        let session = json!({
            "sessionId": "ses_agy_1",
            "configOptions": [
                {
                    "id": "model",
                    "category": "model",
                    "currentValue": "gemini-4-hydrogen",
                    "options": [{ "value": "gemini-4-hydrogen", "name": "Gemini 4 Hydrogen" }]
                },
                {
                    "id": "thinking_level",
                    "category": "thought_level",
                    "currentValue": "medium",
                    "options": [
                        { "value": "low", "name": "Low" },
                        { "value": "medium", "name": "Medium" },
                        { "value": "high", "name": "High" }
                    ]
                }
            ]
        });
        let (id, values) = parse_thought_level_options(session["configOptions"].as_array().unwrap()).unwrap();
        assert_eq!(id, "thinking_level");
        assert_eq!(values, vec!["low", "medium", "high"]);
        assert_eq!(resolve_thought_level(Effort::Low, &values), Some("low"));
        assert_eq!(resolve_thought_level(Effort::Medium, &values), Some("medium"));
        assert_eq!(resolve_thought_level(Effort::High, &values), Some("high"));
        assert_eq!(resolve_thought_level(Effort::XHigh, &values), Some("high"));
        assert_eq!(resolve_thought_level(Effort::Max, &values), Some("high"));

        let by_id = json!([{
            "id": "thought_level",
            "options": [{ "group": "All", "options": [{ "value": "LOW" }, { "value": "MAX" }] }]
        }]);
        let (id, upper) = parse_thought_level_options(by_id.as_array().unwrap()).unwrap();
        assert_eq!(id, "thought_level");
        assert_eq!(upper, vec!["LOW", "MAX"]);
        assert_eq!(resolve_thought_level(Effort::Low, &upper), Some("LOW"));
        assert_eq!(resolve_thought_level(Effort::Max, &upper), Some("MAX"));

        assert_eq!(parse_thought_level_options(&[]), None);
        assert_eq!(
            parse_thought_level_options(&[json!({ "id": "thought_level", "options": [] })]),
            None
        );
    }

    #[test]
    fn strips_agy_chunk_artifact_only_at_start_after_tool() {
        assert_eq!(strip_agy_chunk_artifact("&_a_m_p_;_Done.", true), "Done.");
        assert_eq!(
            strip_agy_chunk_artifact("&_a_m_p_;_&_a_m_p_;_Done.", true),
            "Done."
        );
        assert_eq!(strip_agy_chunk_artifact("&_a_m_p_;_", true), "");
        assert_eq!(strip_agy_chunk_artifact("&_a_m_p_;_Done.", false), "&_a_m_p_;_Done.");
        assert_eq!(
            strip_agy_chunk_artifact("Literal &_a_m_p_;_ inside text", true),
            "Literal &_a_m_p_;_ inside text"
        );
        assert_eq!(strip_agy_chunk_artifact("Normal reply", true), "Normal reply");
        assert_eq!(strip_agy_chunk_artifact("Normal reply", false), "Normal reply");
    }

    #[test]
    fn extracts_update_steps_summary_and_normalized_plan() {
        let payload = json!({
            "steps": [
                { "title": "Inspect ACP protocol", "status": "done" },
                { "title": "Implement AGY helpers", "status": "in_progress" },
                { "title": "Wire into driver", "status": "pending" },
                { "title": "Run verification", "status": "pending" }
            ]
        });
        assert_eq!(
            extract_update_steps_summary("update_steps", &payload).as_deref(),
            Some("Plan (2/4): Implement AGY helpers")
        );
        assert_eq!(
            extract_update_steps_summary("Run update_steps", &payload).as_deref(),
            Some("Plan (2/4): Implement AGY helpers")
        );
        assert_eq!(
            extract_update_steps("Run update_steps", &payload).unwrap(),
            vec![
                ("Inspect ACP protocol".into(), "completed".into()),
                ("Implement AGY helpers".into(), "in_progress".into()),
                ("Wire into driver".into(), "pending".into()),
                ("Run verification".into(), "pending".into()),
            ]
        );

        let all_done = json!({
            "steps": [
                { "title": "Step A", "status": "completed" },
                { "title": "Step B", "status": "done" }
            ]
        });
        assert_eq!(
            extract_update_steps_summary("update_steps", &all_done).as_deref(),
            Some("Plan (2/2): Completed")
        );

        let pending_only = json!({
            "steps": [
                { "title": "Step A", "status": "completed" },
                { "title": "Step B", "status": "pending" },
                { "title": "Step C", "status": "pending" }
            ]
        });
        assert_eq!(
            extract_update_steps_summary("update_steps", &pending_only).as_deref(),
            Some("Plan (1/3): Step B")
        );

        assert_eq!(extract_update_steps_summary("Bash", &payload), None);
        assert_eq!(extract_update_steps_summary("update_steps", &json!({ "steps": [] })), None);
        assert_eq!(extract_update_steps_summary("update_steps", &json!({})), None);
    }
}
