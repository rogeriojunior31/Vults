use super::*;
use serde_json::json;

#[test]
fn classify_mcp_unknown_and_failure_messages() {
    assert_eq!(
        classify(r#"{"id":"s2","method":"mcpServer/elicitation/request","params":{}}"#),
        Msg::ApproveMcp {
            id: json!("s2"),
            params: json!({})
        }
    );
    assert_eq!(
        classify(r#"{"id":"s3","method":"some/unknown/request","params":{}}"#),
        Msg::Request { id: json!("s3") }
    );
    assert_eq!(
        classify(r#"{"method":"error","params":{"error":{"message":"x"},"willRetry":true}}"#),
        Msg::Other
    );
    assert_eq!(
        classify(r#"{"method":"remoteControl/status/changed","params":{}}"#),
        Msg::Other
    );
    assert_eq!(
        classify(r#"{"id":4,"error":{"code":-1,"message":"no such thread"}}"#),
        Msg::Failure {
            id: 4,
            message: "no such thread".into()
        }
    );
}

#[test]
fn token_usage_reads_the_last_turn() {
    assert_eq!(
        classify(
            r#"{"method":"thread/tokenUsage/updated","params":{"threadId":"t","tokenUsage":{"total":{"inputTokens":9000},"last":{"inputTokens":1200,"cachedInputTokens":800,"outputTokens":40}}}}"#
        ),
        Msg::Usage {
            total: Usage {
                input: 9000,
                ..Usage::default()
            },
            last: Usage {
                input: 1200,
                output: 40,
                cache_read: 800,
                ..Usage::default()
            },
            window: None,
        }
    );
}

#[test]
fn a_turn_with_tools_counts_every_request_once() {
    let u = |input, output| Usage {
        input,
        output,
        ..Usage::default()
    };
    let mut t = TurnTokens::default();
    t.note(u(6000, 30), &u(1000, 30));
    t.note(u(7500, 70), &u(1500, 40));
    t.note(u(7500, 70), &u(1500, 40));
    assert_eq!(t.turn(), Some(u(2500, 70)));
    assert_eq!(TurnTokens::default().turn(), None);
}

#[test]
fn a_stale_notification_at_the_next_turns_start_counts_nothing() {
    let u = |input, output| Usage {
        input,
        output,
        ..Usage::default()
    };
    let mut t = TurnTokens::from(Some(u(7500, 70)));
    t.note(u(7500, 70), &u(1500, 40));
    t.note(u(9500, 90), &u(2000, 20));
    assert_eq!(t.turn(), Some(u(2000, 20)));
}
