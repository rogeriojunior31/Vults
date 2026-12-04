//! Antigravity (`agy acp`) protocol extensions and output normalization for ACP.

use std::path::Path;

use serde_json::{Value, json};
use vults_agents::driver::{Ask, Effort};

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

const PLAN_MODE_TOOLS: &[&str] = &[
    "read_file",
    "view_file",
    "view_file_outline",
    "view_code_item",
    "view_content_chunk",
    "list_dir",
    "list_directory",
    "grep_search",
    "find",
    "find_by_name",
    "code_search",
    "codebase_search",
    "search_in_file",
    "find_all_references",
    "search_web",
    "read_url_content",
    "update_steps",
    "ask_question",
    "read_resource",
    "list_resources",
];

const ACCEPT_EDITS_TOOLS: &[&str] = &[
    "edit_file",
    "write_file",
    "replace_file_content",
    "multi_replace_file_content",
    "write_to_file",
];

const PATH_KEYS: &[&str] = &[
    "AbsolutePath",
    "TargetFile",
    "filePath",
    "filepath",
    "file_path",
    "path",
    "absolute_path",
];

/// Returns whether the ACP agent registry key is Antigravity (`agy`).
pub fn is_antigravity(agent_name: &str) -> bool {
    agent_name == "antigravity"
}

fn normalize_tool_name(tool_name: &str) -> &str {
    let s = tool_name.trim();
    let s = s.strip_prefix("acp:").map(str::trim).unwrap_or(s);
    s.strip_prefix("Run ")
        .or_else(|| s.strip_prefix("run "))
        .map(str::trim)
        .unwrap_or(s)
}

/// Read-only research allow-list for Antigravity plan mode (`input.plan_mode == true`).
pub fn plan_mode_allows_tool(tool_name: &str) -> bool {
    let norm = normalize_tool_name(tool_name);
    PLAN_MODE_TOOLS.iter().any(|t| norm.eq_ignore_ascii_case(t))
}

/// Returns `true` only for safe file edit tools inside the workspace when `accept_edits` is active.
pub fn accept_edits_allows_tool(tool_name: &str, inside_workspace: bool) -> bool {
    if !inside_workspace {
        return false;
    }
    let norm = normalize_tool_name(tool_name);
    ACCEPT_EDITS_TOOLS.iter().any(|t| norm.eq_ignore_ascii_case(t))
}

fn norm_path(p: &str) -> String {
    let p = p.replace('\\', "/");
    match p.as_bytes() {
        [b'/', d, b':', ..] if d.is_ascii_alphabetic() => p[1..].to_string(),
        _ => p,
    }
}

fn call_inside_workspace(
    call: &Value,
    ask: Option<&Ask>,
    workspace: &Path,
    is_inside: fn(&Path, &str) -> bool,
) -> bool {
    if let Some(ask) = ask
        && ask.tool == "Edit"
    {
        return ask.input["delete"] != true
            && ask.input["paths"][0]
                .as_str()
                .is_some_and(|p| is_inside(workspace, p));
    }
    let mut paths: Vec<String> = call["content"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|c| c["type"] == "diff")
        .filter_map(|c| c["path"].as_str().map(norm_path))
        .collect();
    paths.extend(
        call["locations"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|l| l["path"].as_str().map(norm_path)),
    );
    let raw = &call["rawInput"];
    paths.extend(PATH_KEYS.iter().filter_map(|k| raw[*k].as_str().map(norm_path)));
    !paths.is_empty() && paths.iter().all(|p| is_inside(workspace, p))
}

/// Evaluates Antigravity plan-mode and accept-edits permission policy for `session/request_permission`.
/// Returns `Some(true)` to auto-allow once, `Some(false)` to deny, or `None` to ask the human.
pub(crate) fn permission_decision(
    agent_name: &str,
    plan_mode: bool,
    accept_edits: bool,
    call: &Value,
    ask: Option<&Ask>,
    workspace: &Path,
    is_inside: fn(&Path, &str) -> bool,
) -> Option<bool> {
    if !is_antigravity(agent_name) {
        return None;
    }
    let kind = call["kind"].as_str().unwrap_or_default();
    let tool_name = call["title"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| ask.map(|a| a.tool.as_str()))
        .unwrap_or_default();
    if plan_mode {
        let mutating_or_shell = matches!(kind, "execute" | "edit" | "delete" | "move");
        return Some(!mutating_or_shell && plan_mode_allows_tool(tool_name));
    }
    if accept_edits {
        if matches!(kind, "delete" | "move" | "execute") || ask.is_some_and(|a| a.input["delete"] == true) {
            return None;
        }
        let inside_workspace = call_inside_workspace(call, ask, workspace, is_inside);
        if accept_edits_allows_tool(tool_name, inside_workspace) {
            return Some(true);
        }
    }
    None
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum SilentTurnErrorKind {
    InvalidThinkingSignature,
    ValidationRequired,
    ResourceExhausted,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct SilentTurnError {
    pub kind: SilentTurnErrorKind,
    pub message: String,
}

fn has_429_token(text: &str) -> bool {
    let bytes = text.as_bytes();
    text.match_indices("429").any(|(idx, _)| {
        let prev = idx > 0 && bytes[idx - 1].is_ascii_digit();
        let next = idx + 3 < bytes.len() && bytes[idx + 3].is_ascii_digit();
        !prev && !next
    })
}

/// Detects silent or upstream Antigravity failure markers in ACP error/refusal payloads or
/// empty `end_turn` metadata.
pub(crate) fn extract_silent_turn_error(text: &str, stop_reason: &str) -> Option<SilentTurnError> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return None;
    }
    let upper = trimmed.to_ascii_uppercase();
    let lower = trimmed.to_ascii_lowercase();
    let is_end_turn = stop_reason == "end_turn";
    if upper.contains("INVALID_THINKING_SIGNATURE")
        || (!is_end_turn && lower.contains("invalid thinking signature"))
    {
        return Some(SilentTurnError {
            kind: SilentTurnErrorKind::InvalidThinkingSignature,
            message: "Antigravity rejected the conversation's thinking signature (INVALID_THINKING_SIGNATURE). Start a fresh conversation and try again.".into(),
        });
    }
    if upper.contains("VALIDATION_REQUIRED") || (!is_end_turn && lower.contains("validation required")) {
        return Some(SilentTurnError {
            kind: SilentTurnErrorKind::ValidationRequired,
            message: "Antigravity requires account verification (VALIDATION_REQUIRED). Complete verification in Antigravity, then try again.".into(),
        });
    }
    let quota_ctx = ["error", "status", "code", "quota", "rate", "limit", "exhausted", "too many", "retry", "http"]
        .iter()
        .any(|k| lower.contains(k));
    if upper.contains("RESOURCE_EXHAUSTED")
        || (has_429_token(trimmed) && (!is_end_turn || trimmed.len() <= 400 || quota_ctx))
    {
        return Some(SilentTurnError {
            kind: SilentTurnErrorKind::ResourceExhausted,
            message: "Antigravity quota or rate limit was exceeded (RESOURCE_EXHAUSTED / 429). Wait for your quota to reset, then try again.".into(),
        });
    }
    None
}

pub(crate) fn silent_turn_error_from_response(
    agent_name: &str,
    reply_text: &str,
    result: &Value,
) -> Option<SilentTurnError> {
    if !is_antigravity(agent_name) {
        return None;
    }
    let stop_reason = result["stopReason"].as_str().unwrap_or_default();
    let meta_parts: Vec<String> = ["error", "message", "reason", "detail", "status", "errorMessage", "_meta"]
        .iter()
        .filter_map(|k| {
            let v = &result[*k];
            (!v.is_null()).then(|| v.as_str().map(str::to_string).unwrap_or_else(|| v.to_string()))
        })
        .collect();
    if !meta_parts.is_empty()
        && let Some(err) = extract_silent_turn_error(&meta_parts.join(" "), stop_reason)
    {
        return Some(err);
    }
    (stop_reason == "refusal" || reply_text.trim().len() <= 512)
        .then(|| extract_silent_turn_error(reply_text, stop_reason))
        .flatten()
}

pub(crate) fn format_failure_message(agent_name: &str, message: &str) -> String {
    if is_antigravity(agent_name)
        && let Some(err) = extract_silent_turn_error(message, "error")
    {
        return err.message;
    }
    message.to_string()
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

    #[test]
    fn identifies_antigravity_and_plan_mode_allow_list() {
        assert!(is_antigravity("antigravity"));
        assert!(!is_antigravity("opencode"));
        assert!(!is_antigravity("claude"));

        for allowed in [
            "read_file", "view_file", "view_file_outline", "view_code_item", "view_content_chunk",
            "list_dir", "list_directory", "grep_search", "find", "find_by_name", "code_search",
            "codebase_search", "search_in_file", "find_all_references", "search_web",
            "read_url_content", "update_steps", "Run update_steps", "ask_question",
            "read_resource", "list_resources", "acp:read_file",
        ] {
            assert!(plan_mode_allows_tool(allowed), "expected allow for {allowed}");
        }
        for denied in [
            "run_command", "edit_file", "write_file", "replace_file_content",
            "multi_replace_file_content", "write_to_file", "Bash", "Edit", "delete_directory",
        ] {
            assert!(!plan_mode_allows_tool(denied), "expected deny for {denied}");
        }
    }

    #[test]
    fn accept_edits_allows_only_in_workspace_safe_edits() {
        for safe in [
            "edit_file", "write_file", "replace_file_content",
            "multi_replace_file_content", "write_to_file",
        ] {
            assert!(accept_edits_allows_tool(safe, true), "in-workspace {safe} allowed");
            assert!(!accept_edits_allows_tool(safe, false), "outside-workspace {safe} denied");
        }
        for unsafe_tool in ["run_command", "Bash", "read_file", "delete_directory", "WebFetch", "Edit"] {
            assert!(!accept_edits_allows_tool(unsafe_tool, true), "{unsafe_tool} denied");
            assert!(!accept_edits_allows_tool(unsafe_tool, false), "{unsafe_tool} denied");
        }
    }

    #[test]
    fn classifies_silent_upstream_turn_errors() {
        let sig = extract_silent_turn_error("INVALID_THINKING_SIGNATURE", "end_turn").unwrap();
        assert_eq!(sig.kind, SilentTurnErrorKind::InvalidThinkingSignature);
        assert!(sig.message.to_lowercase().contains("fresh conversation"));

        let val = extract_silent_turn_error("{\"error\":\"VALIDATION_REQUIRED\"}", "refusal").unwrap();
        assert_eq!(val.kind, SilentTurnErrorKind::ValidationRequired);
        assert!(val.message.to_lowercase().contains("verification"));

        let quota = extract_silent_turn_error("HTTP 429 RESOURCE_EXHAUSTED", "end_turn").unwrap();
        assert_eq!(quota.kind, SilentTurnErrorKind::ResourceExhausted);
        assert!(quota.message.to_lowercase().contains("quota"));

        assert_eq!(extract_silent_turn_error("Port 4290 is listening.", "end_turn"), None);
        assert_eq!(extract_silent_turn_error("All good.", "end_turn"), None);
    }
}
