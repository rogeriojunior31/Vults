use std::sync::Arc;

use serde_json::json;
use tokio::sync::{mpsc, oneshot};
use vults_agents::driver::{Answer, Role, Settings, Spec};

use crate::{Chat, Delta, Detail, Provider, Turn};

fn args_of(spec: &Spec, turn: &Turn) -> Vec<String> {
    crate::claude::command(spec, turn, None)
        .as_std()
        .get_args()
        .map(|a| a.to_string_lossy().into_owned())
        .collect()
}

#[test]
fn claude_plan_mode_and_accept_edits_reach_command_line() {
    let plan_turn = Turn {
        plan_mode: true,
        ..Turn::default()
    };
    // Plan mode wins even when full_access or accept_edits is set.
    for (full_access, accept_edits) in [(false, false), (false, true), (true, false)] {
        let spec = Spec {
            full_access,
            accept_edits,
            settings: Settings::User,
            ..Spec::in_dir("/w".into())
        };
        let args = args_of(&spec, &plan_turn);
        assert!(
            args.windows(2).any(|w| w == ["--permission-mode", "plan"]),
            "expected --permission-mode plan in {args:?}"
        );
    }

    let build_turn = Turn::default();
    let accept_spec = Spec {
        accept_edits: true,
        settings: Settings::Isolated,
        ..Spec::in_dir("/w".into())
    };
    let args = args_of(&accept_spec, &build_turn);
    assert!(
        args.windows(2).any(|w| w == ["--permission-mode", "default"])
            && !args.iter().any(|a| a == "acceptEdits"),
        "accept edits stays with Vults, never the mode of the CLI: {args:?}"
    );
}

#[test]
fn exit_plan_mode_accept_edits_sets_session_permission_mode() {
    let input = json!({ "plan": "# Plan\n\n1. Update auth" });
    let resp = crate::claude::decision_for("r1", "ExitPlanMode", Some(&Answer::AllowAcceptingEdits), &input);
    let inner = &resp["response"]["response"];
    assert_eq!(inner["behavior"], "allow");
    assert_eq!(inner["updatedInput"], input);
    assert_eq!(
        inner["updatedPermissions"],
        json!([{"type": "setMode", "mode": "default", "destination": "session"}])
    );

    let plain = crate::claude::decision_for("r2", "ExitPlanMode", Some(&Answer::Allow), &input);
    assert!(plain["response"]["response"].get("updatedPermissions").is_none());

    let deny = crate::claude::decision_for(
        "r3",
        "ExitPlanMode",
        Some(&Answer::Reply("Keep auth.rs untouched".into())),
        &input,
    );
    assert_eq!(deny["response"]["response"]["behavior"], "deny");
    assert_eq!(deny["response"]["response"]["message"], "Keep auth.rs untouched");
}

#[test]
fn detail_preserves_full_plan_markdown_beyond_card_preview_limit() {
    let long_plan = format!("# Plan\n\n{}", "x".repeat(5_000));
    let detail = Detail::of("ExitPlanMode", &json!({ "plan": long_plan }));
    assert_eq!(detail.plan.as_deref(), Some(long_plan.as_str()));
    assert!(detail.full.as_ref().is_some_and(|f| f.chars().count() < 2_010));
}

#[tokio::test]
async fn unsupported_specialist_routes_and_companion_context_fail_before_starting() {
    struct Never;
    impl crate::Approver for Never {
        fn wait(&self, _: &str, _: &str, _: &str) -> oneshot::Receiver<Answer> {
            oneshot::channel().1
        }
    }

    for (provider, context, brief) in [
        (Provider::Codex, None, Some("Brief")),
        (Provider::ClaudeApi, None, Some("Brief")),
        (Provider::Claude, Some("PRIVATE_CONTEXT"), Some("Brief")),
        (Provider::Claude, None, None),
    ] {
        let spec = Spec {
            role: Role::Specialist,
            system_append: brief.map(str::to_string),
            ..Spec::in_dir(std::env::temp_dir())
        };
        let mut chat = Chat::resume(provider, spec, None, None, None);
        let (tx, mut rx) = mpsc::channel(4);
        let (_stop_tx, stop) = oneshot::channel();
        chat.send(
            Turn {
                context: context.map(str::to_string),
                ..Turn::default()
            },
            tx,
            Arc::new(Never),
            stop,
        )
        .await;
        assert!(matches!(rx.recv().await, Some(Delta::Error { .. })));
        assert!(chat.driver.is_none());
        assert!(chat.history.is_empty());
    }
}

#[test]
fn full_access_is_claude_codes_own_mode_and_questions_still_come() {
    let mode = |full_access, settings| {
        let spec = Spec {
            full_access,
            settings,
            ..Spec::in_dir("/w".into())
        };
        let args = args_of(&spec, &Turn::default());
        assert!(
            args.windows(2)
                .any(|w| w == ["--permission-prompt-tool", "stdio"])
        );
        args.windows(2)
            .find(|w| w[0] == "--permission-mode")
            .map(|w| w[1].clone())
    };
    for settings in [Settings::Isolated, Settings::User, Settings::Project] {
        assert_eq!(mode(true, settings).as_deref(), Some("bypassPermissions"));
    }
    assert_eq!(mode(false, Settings::User).as_deref(), Some("default"));
    assert_eq!(mode(false, Settings::Isolated), None);
}
