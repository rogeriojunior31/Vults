//! What one line of Claude Code's stream-json means.

use serde_json::json;

use super::*;

#[test]
fn stream_lines() {
    assert_eq!(
        parse(r#"{"type":"system","subtype":"init","session_id":"fb2e2e41-1"}"#),
        Line::Session("fb2e2e41-1".into())
    );
    assert_eq!(
        parse(
            r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"hi"}}}"#
        ),
        Line::Text("hi".into())
    );
    assert_eq!(
        parse(
            r#"{"type":"control_request","request_id":"fc62","request":{"subtype":"can_use_tool","tool_name":"Bash","input":{"command":"touch perm-test.txt","description":"Create it"},"description":"Create it"}}"#
        ),
        Line::Permission {
            id: "fc62".into(),
            tool: "Bash".into(),
            input: json!({ "command": "touch perm-test.txt", "description": "Create it" }),
            detail: "touch perm-test.txt".into(),
        }
    );
    assert_eq!(
        parse(r#"{"type":"result","subtype":"success","is_error":false,"result":"ok"}"#),
        Line::Done(None)
    );
    assert_eq!(
        parse(
            r#"{"type":"control_request","request_id":"e1","request":{"subtype":"elicitation","mcp_server_name":"x","message":"Pick"}}"#
        ),
        Line::Elicitation("e1".into())
    );
    assert_eq!(
        elicitation_declined("e1")["response"]["response"]["action"],
        "decline"
    );
    assert_eq!(
        parse(r#"{"type":"result","is_error":true,"result":"Credit balance is too low"}"#),
        Line::Failed("Credit balance is too low".into())
    );
}
