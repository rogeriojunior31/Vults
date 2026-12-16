use super::*;
use serde_json::json;
use vults_hook::{MAX_PATCH_LINES, cap_patch, truncate_strings};
use vults_protocol::AgentKind;

fn args(agent: AgentKind, event: Option<&str>) -> Args {
    Args {
        agent,
        agent_name: None,
        event: event.map(str::to_string),
        ask: false,
    }
}

#[test]
fn antigravity_statusline_forwards_numeric_cost_context_and_model_without_account_fields() {
    let args = Args::parse(
        ["--agent", "antigravity", "--statusline"]
            .map(str::to_string)
            .into_iter(),
    );
    let event=build_event(&args,br#"{"conversation_id":"c1","email":"private@example.test","cost":{"total_usd":0.0042},"model":{"id":"native-model"},"context_window":{"used_percentage":50,"current_usage":{"input_tokens":10}},"transcript_path":"/private"}"#,None,|_|None).unwrap();
    assert_eq!(event.agent_name.as_deref(), Some("antigravity"));
    assert_eq!(event.payload["session_id"], "c1");
    assert_eq!(event.payload["cost"]["total_usd"], 0.0042);
    assert!(event.payload.get("email").is_none());
    assert!(event.payload.get("transcript_path").is_none());
}

#[test]
fn only_an_antigravity_shell_command_waits_and_gets_its_own_decision() {
    let args = Args::parse(
        ["--agent", "antigravity", "PreToolUse"]
            .map(str::to_string)
            .into_iter(),
    );
    let call = |tool: &str| {
        format!(
            r#"{{"conversationId":"c1","toolCall":{{"name":"{tool}","args":{{"CommandLine":"cargo test"}}}}}}"#
        )
    };
    let waits = |tool: &str| {
        build_event(&args, call(tool).as_bytes(), None, |_| None)
            .unwrap()
            .wants_reply
    };
    assert!(waits("run_command"));
    assert!(waits("default_api:run_command"));
    assert!(!waits("view_file"), "a read never waits");
    let other = Args::parse(
        ["--agent", "antigravity", "PostToolUse"]
            .map(str::to_string)
            .into_iter(),
    );
    assert!(
        !build_event(&other, call("run_command").as_bytes(), None, |_| None)
            .unwrap()
            .wants_reply
    );
    let read = |d| serde_json::from_str::<serde_json::Value>(&output::antigravity_decision(d)).unwrap();
    assert_eq!(
        read(protocol::Decision::Allow),
        serde_json::json!({"decision": "allow"})
    );
    assert_eq!(read(protocol::Decision::Deny)["decision"], "deny");
}

#[test]
fn a_status_line_forwards_metrics_plan_usage_and_a_bounded_model_id() {
    let a = Args::parse(
        ["--agent", "claude", "--statusline"]
            .map(String::from)
            .into_iter(),
    );
    assert_eq!(a.event.as_deref(), Some(protocol::STATUS_LINE_EVENT));
    // Recorded from Claude Code 2.1.286: before the first reply, then after it.
    let mut lines = include_str!("../../agents/tests/fixtures/claude-statusline.jsonl").lines();
    let before = lines.next().unwrap().as_bytes();
    assert!(
        build_event(&a, before, None, |_| None)
            .unwrap()
            .payload
            .get("model")
            .is_some()
    );
    let raw = br#"{"session_id":"s1","cwd":"/home/me/secret","transcript_path":"/t.jsonl","cost":{"total_cost_usd":1.5},"rate_limits":{"five_hour":{"used_percentage":23,"resets_at":1790993400}}}"#;
    let e = build_event(&a, raw, None, |_| None).unwrap();
    assert_eq!(e.event, protocol::STATUS_LINE_EVENT);
    assert!(!e.wants_reply);
    assert_eq!(
        e.payload,
        serde_json::json!({ "session_id": "s1", "cost": { "total_cost_usd": 1.5 }, "rate_limits": { "five_hour": { "used_percentage": 23, "resets_at": 1790993400 } } })
    );
    let after = lines.next().unwrap().as_bytes();
    assert!(build_event(&a, after, None, |_| None).is_some());

    // Recorded from Claude Code 2.1.295 as it starts: the cost is there before any usage, and
    // no paths or repository data go out; only the bounded model identifier is retained.
    let start = include_str!("../../agents/tests/fixtures/claude-statusline-start.json");
    let e = build_event(&a, start.as_bytes(), None, |_| None).unwrap();
    assert_eq!(
        e.payload["cost"],
        serde_json::json!({"total_cost_usd":0,"total_duration_ms":705})
    );
    assert_eq!(e.payload["session_id"], "session-redacted");
    assert!(e.payload.get("cwd").is_none());
    assert!(e.payload.get("transcript_path").is_none());
    let metrics = br#"{"session_id":"s1","cwd":"/private","model":{"id":"private"},"cost":{"total_duration_ms":30000,"total_api_duration_ms":1},"context_window":{"used_percentage":42.5,"current_usage":{"input_tokens":99},"context_window_size":200000}}"#;
    let e = build_event(&a, metrics, None, |_| None).unwrap();
    assert_eq!(
        e.payload,
        serde_json::json!({"session_id":"s1","model":{"id":"private"},"cost":{"total_duration_ms":30000},"context_window":{"used_percentage":42.5,"current_usage":{"input_tokens":99}}})
    );
    assert!(!e.wants_reply);
    assert!(
        build_event(
            &a,
            br#"{"cost":{"total_duration_ms":-1},"context_window":{"used_percentage":101}}"#,
            None,
            |_| None
        )
        .is_none()
    );
    // A cost that is no amount is not one.
    let odd = br#"{"session_id":"s1","cost":{"total_cost_usd":-1}}"#;
    assert!(build_event(&a, odd, None, |_| None).is_none());
}

#[test]
fn parses_agent_and_event() {
    let a = Args::parse(["--agent", "codex", "Stop"].map(String::from).into_iter());
    assert_eq!(a.agent, AgentKind::Codex);
    assert_eq!(a.event.as_deref(), Some("Stop"));
    // Any other tool goes by its own name.
    let a = Args::parse(["--agent", "my-tool"].map(String::from).into_iter());
    assert_eq!(a.agent, AgentKind::Other);
    assert_eq!(a.agent_name.as_deref(), Some("my-tool"));
    // A name it may not use is no agent at all: taken for Claude Code, a third-party tool
    // would get a card, wait for it and read Claude's answer JSON. Nothing is sent.
    let ask = br#"{"hook_event_name":"PermissionRequest","session_id":"s","tool_name":"Bash"}"#;
    for bad in ["My Tool", "my_tool", "other", "", &"x".repeat(40)] {
        let a = Args::parse(
            ["--agent", bad, "PermissionRequest"]
                .map(String::from)
                .into_iter(),
        );
        assert_eq!(
            (a.agent, a.agent_name.as_deref()),
            (AgentKind::Other, None),
            "{bad}"
        );
        assert!(build_event(&a, ask, None, |_| None).is_none(), "{bad}");
    }
    // No --agent at all is Claude Code, as installed before the flag existed.
    let a = Args::parse(["PermissionRequest"].map(String::from).into_iter());
    assert_eq!(a.agent, AgentKind::Claude);
    assert!(build_event(&a, ask, None, |_| None).unwrap().wants_reply);
}

#[test]
fn a_status_line_stays_a_status_line_whatever_the_input_calls_itself() {
    let a = Args::parse(
        ["--agent", "claude", "--statusline"]
            .map(String::from)
            .into_iter(),
    );
    // An older Claude Code named its statusLine input "Status".
    let raw = br#"{"hook_event_name":"Status","cwd":"/home/me/secret","rate_limits":{"seven_day":{"used_percentage":12}}}"#;
    let e = build_event(&a, raw, None, |_| None).unwrap();
    assert_eq!(e.event, protocol::STATUS_LINE_EVENT);
    assert_eq!(
        e.payload,
        serde_json::json!({ "rate_limits": { "seven_day": { "used_percentage": 12 } } })
    );
}

#[test]
fn another_tool_never_waits_for_an_answer() {
    let a = Args {
        agent: AgentKind::Other,
        agent_name: Some("my-tool".into()),
        event: None,
        ask: true,
    };
    let raw = br#"{"hook_event_name":"PermissionRequest","tool_name":"Bash"}"#;
    let e = build_event(&a, raw, None, |_| None).unwrap();
    assert!(!e.wants_reply);
    assert_eq!(e.agent_name.as_deref(), Some("my-tool"));
}

#[test]
fn hooks_left_from_gemini_cli_send_nothing() {
    // Its support ended; the name stays taken, so its entries are a nameless tool.
    let a = Args::parse(["--agent", "gemini", "BeforeTool"].map(String::from).into_iter());
    assert_eq!((a.agent, a.agent_name.as_deref()), (AgentKind::Other, None));
    let raw = br#"{"hook_event_name":"BeforeTool","tool_name":"read_file","session_id":"s"}"#;
    assert!(build_event(&a, raw, None, |_| None).is_none());
}

#[test]
fn a_session_vults_runs_asks_on_its_own_channel_only() {
    let run = |var: &str| (var == protocol::RUN_ENV).then(|| "1".to_string());
    let ask = br#"{"hook_event_name":"PermissionRequest","tool_name":"Bash","session_id":"s"}"#;
    // A hook that would wait for a card relays nothing: the driver's channel asks.
    assert!(
        build_event(&args(AgentKind::Codex, None), ask, None, |_| None)
            .unwrap()
            .wants_reply
    );
    assert!(build_event(&args(AgentKind::Codex, None), ask, None, run).is_none());
    assert!(build_event(&args(AgentKind::Claude, None), ask, None, run).is_none());
    assert!(build_event(&args(AgentKind::Qwen, None), ask, None, run).is_none());
    // Its steps still come.
    let step = br#"{"hook_event_name":"PreToolUse","tool_name":"Read","session_id":"s"}"#;
    assert!(build_event(&args(AgentKind::Codex, None), step, None, run).is_some());
    let end = br#"{"hook_event_name":"SessionEnd","session_id":"s"}"#;
    for kind in [AgentKind::Claude, AgentKind::Codex] {
        assert!(build_event(&args(kind, None), end, None, run).is_none());
        assert!(build_event(&args(kind, None), end, None, |_| None).is_some());
    }
    // A question still waits for the island.
    let question = format!(
        r#"{{"hook_event_name":"PreToolUse","tool_name":"{}","session_id":"s"}}"#,
        protocol::QUESTION_TOOL
    );
    let question = question.as_bytes();
    let mut asking = args(AgentKind::Claude, None);
    asking.ask = true;
    assert!(build_event(&asking, question, None, run).is_some_and(|e| e.wants_reply));
    // Only `1` counts.
    let other = |var: &str| (var == protocol::RUN_ENV).then(|| "yes".to_string());
    assert!(
        build_event(&args(AgentKind::Codex, None), ask, None, other)
            .unwrap()
            .wants_reply
    );
}

#[test]
fn cursor_in_claude_codes_hooks_sends_nothing_and_its_own_sends_no_output() {
    // Cursor runs Claude Code's hooks too: its sessions come through its own file.
    let raw = br#"{"hook_event_name":"PostToolUse","session_id":"c1","cursor_version":"2026.09.15","tool_name":"Shell"}"#;
    assert!(build_event(&args(AgentKind::Claude, None), raw, None, |_| None).is_none());
    let raw = br#"{"hook_event_name":"postToolUse","conversation_id":"c1","cursor_version":"2026.09.15","user_email":"me@x.io","tool_output":"TOKEN=abc"}"#;
    let e = build_event(&args(AgentKind::Other, Some("postToolUse")), raw, None, |_| None);
    assert!(e.is_none(), "no name, no event");
    let cursor = Args {
        agent_name: Some("cursor".into()),
        ..args(AgentKind::Other, None)
    };
    let e = build_event(&cursor, raw, None, |_| None).unwrap();
    assert!(!e.payload.to_string().contains("TOKEN=abc"), "{}", e.payload);
    assert!(!e.payload.to_string().contains("me@x.io"), "{}", e.payload);
}

#[test]
fn copilots_tool_output_stays_and_its_failure_comes() {
    let a = args(AgentKind::Copilot, None);
    let ok = br#"{"toolName":"bash","toolArgs":{"command":"cat secrets.txt"},"toolResult":{"resultType":"success","textResultForLlm":"TOKEN=abc"}}"#;
    let e = build_event(
        &Args {
            event: Some("PostToolUse".into()),
            ..a.clone()
        },
        ok,
        None,
        |_| None,
    )
    .unwrap();
    assert!(!e.payload.to_string().contains("TOKEN=abc"), "{}", e.payload);
    let failed =
        br#"{"toolName":"bash","toolResult":{"resultType":"failure","textResultForLlm":"exit code 1"}}"#;
    let e = build_event(
        &Args {
            event: Some("PostToolUse".into()),
            ..a
        },
        failed,
        None,
        |_| None,
    )
    .unwrap();
    assert_eq!(e.payload["tool_response"], json!({ "error": "exit code 1" }));
    // A command that exited non-zero: its exit code, never its output.
    let exited = br#"{"toolName":"bash","toolResult":{"resultType":"success","textResultForLlm":"secret\n<shellId: 4 completed with exit code 2>"}}"#;
    let e = build_event(
        &Args {
            event: Some("PostToolUse".into()),
            ..args(AgentKind::Copilot, None)
        },
        exited,
        None,
        |_| None,
    )
    .unwrap();
    assert_eq!(e.payload["tool_response"], json!({ "error": "exit code 2" }));
}

#[test]
fn builds_an_event_from_the_hook_json() {
    let raw =
        br#"{"hook_event_name":"PermissionRequest","tool_name":"Bash","tool_response":"huge","cwd":"/w"}"#;
    let env = |var: &str| (var == "TERM_PROGRAM").then(|| "kitty".to_string());
    let e = build_event(&args(AgentKind::Claude, None), raw, None, env).unwrap();
    assert_eq!(e.event, "PermissionRequest");
    assert!(e.wants_reply);
    assert_eq!(
        e.payload,
        json!({ "hook_event_name": "PermissionRequest", "tool_name": "Bash", "cwd": "/w" })
    );
    assert_eq!(e.terminal.cwd.as_deref(), Some("/w"));
    assert_eq!(
        e.terminal.env.get("TERM_PROGRAM").map(String::as_str),
        Some("kitty")
    );
    // A failed tool keeps its error, and only that.
    let raw = br#"{"hook_event_name":"PostToolUse","tool_response":{"llmContent":"huge","error":{"message":"no such file"}}}"#;
    let e = build_event(&args(AgentKind::Qwen, None), raw, None, |_| None).unwrap();
    assert_eq!(
        e.payload["tool_response"],
        json!({ "error": { "message": "no such file" } })
    );
}

#[test]
fn a_question_waits_only_from_the_ask_entry() {
    let raw =
        br#"{"hook_event_name":"PreToolUse","tool_name":"AskUserQuestion","tool_input":{"questions":[]}}"#;
    let ask = Args::parse(
        ["--agent", "claude", "--ask", "PreToolUse"]
            .map(String::from)
            .into_iter(),
    );
    assert!(ask.ask);
    assert!(build_event(&ask, raw, None, |_| None).unwrap().wants_reply);
    // An entry installed before the flag has a short timeout: it must not wait.
    assert!(
        !build_event(&args(AgentKind::Claude, None), raw, None, |_| None)
            .unwrap()
            .wants_reply
    );
    let other_tool = br#"{"hook_event_name":"PreToolUse","tool_name":"Bash"}"#;
    assert!(!build_event(&ask, other_tool, None, |_| None).unwrap().wants_reply);
    let codex = Args {
        agent: AgentKind::Codex,
        ..ask
    };
    assert!(!build_event(&codex, raw, None, |_| None).unwrap().wants_reply);
}

#[test]
fn the_answers_go_back_in_the_uncut_input() {
    let long = "x".repeat(protocol::MAX_FIELD_LEN + 10);
    let raw = format!(
        r#"{{"hook_event_name":"PreToolUse","tool_name":"AskUserQuestion","tool_input":{{"questions":[{{"question":"{long}"}}]}}}}"#
    );
    let e = build_event(&args(AgentKind::Claude, None), raw.as_bytes(), None, |_| None).unwrap();
    assert_ne!(e.payload["tool_input"]["questions"][0]["question"], json!(long));
    assert_eq!(
        original_input(raw.as_bytes()).unwrap()["questions"][0]["question"],
        json!(long)
    );
}

#[test]
fn falls_back_to_argv_and_process_cwd() {
    let raw = "\u{feff}{}".as_bytes();
    let e = build_event(
        &args(AgentKind::Codex, Some("Stop")),
        raw,
        Some("/p".into()),
        |_| None,
    )
    .unwrap();
    assert_eq!(e.event, "Stop");
    assert!(!e.wants_reply);
    assert_eq!(e.terminal.cwd.as_deref(), Some("/p"));
}

/// Antigravity: the event only on the command line, the workspace instead of a cwd, and the
/// hook run from the hooks file's folder.
#[test]
fn antigravity_names_its_workspace() {
    let a = Args::parse(
        ["--agent", "antigravity", "PreToolUse"]
            .map(String::from)
            .into_iter(),
    );
    let raw = br#"{"conversationId":"c1","workspacePaths":["/home/me/proj"],"transcriptPath":"/t","artifactDirectoryPath":"/a",
        "toolCall":{"name":"run_command","args":{"CommandLine":"echo hi"}}}"#;
    let e = build_event(&a, raw, Some("/home/me/.gemini/config".into()), |_| None).unwrap();
    assert_eq!(
        (e.agent, e.agent_name.as_deref()),
        (AgentKind::Other, Some("antigravity"))
    );
    assert_eq!(e.event, "PreToolUse");
    // A shell command waits: the app answers at once unless approvals are on.
    assert!(e.wants_reply);
    assert_eq!(e.terminal.cwd.as_deref(), Some("/home/me/proj"));
    assert_eq!(e.payload.get("transcriptPath"), None);
    assert_eq!(e.payload.get("artifactDirectoryPath"), None);
    assert_eq!(e.payload["toolCall"]["args"]["CommandLine"], "echo hi");
}

#[test]
fn a_finished_edit_keeps_its_patch_and_nothing_else_of_the_output() {
    let raw = br#"{"hook_event_name":"PostToolUse","tool_name":"Edit","tool_input":{"file_path":"/w/a.rs"},
        "tool_response":{"originalFile":"huge","structuredPatch":[{"oldStart":1,"oldLines":1,"newStart":1,"newLines":1,"lines":["-a","+b"]}]}}"#;
    let e = build_event(&args(AgentKind::Claude, None), raw, None, |_| None).unwrap();
    assert_eq!(
        e.payload["tool_response"],
        json!({ "structuredPatch": [ { "oldStart": 1, "oldLines": 1, "newStart": 1, "newLines": 1, "lines": ["-a", "+b"] } ] })
    );
    // Only once the edit is done: before, it may still be refused.
    let raw =
        br#"{"hook_event_name":"PreToolUse","tool_name":"Edit","tool_response":{"structuredPatch":[]}}"#;
    let e = build_event(&args(AgentKind::Claude, None), raw, None, |_| None).unwrap();
    assert!(e.payload.get("tool_response").is_none());
}

#[test]
fn a_long_patch_is_cut_to_its_first_lines() {
    let hunk = |n: usize| json!({ "oldStart": 1, "newStart": 1, "lines": vec!["+x"; n] });
    let (kept, cut) = cap_patch(&[hunk(300), hunk(300), hunk(5)]);
    assert!(cut);
    assert_eq!(kept.len(), 2);
    assert_eq!(kept[1]["lines"].as_array().unwrap().len(), MAX_PATCH_LINES - 300);
    let (kept, cut) = cap_patch(&[hunk(3)]);
    assert!(!cut);
    assert_eq!(kept, [hunk(3)]);
}

#[test]
fn codex_keeps_more_of_a_patch() {
    let patch = format!(
        "*** Begin Patch\n*** Add File: a\n{}*** Add File: b\n+y\n*** End Patch",
        "+x\n".repeat(2_000)
    );
    let raw = |event: &str| {
        serde_json::to_vec(&json!({ "hook_event_name": event, "tool_name": "apply_patch", "tool_input": { "command": patch } }))
            .unwrap()
    };
    // Before it runs too: a file named past the field cap must reach the approval card.
    for event in ["PostToolUse", "PreToolUse", "PermissionRequest"] {
        let e = build_event(&args(AgentKind::Codex, None), &raw(event), None, |_| None).unwrap();
        assert_eq!(e.payload["tool_input"]["command"], patch, "{event}");
    }
}

#[test]
fn no_event_name_or_bad_json_sends_nothing() {
    assert!(build_event(&args(AgentKind::Claude, None), b"{}", None, |_| None).is_none());
    assert!(build_event(&args(AgentKind::Claude, Some("Stop")), b"[]", None, |_| None).is_none());
}

#[test]
fn long_strings_are_cut_on_a_char_boundary() {
    let mut v = json!({ "tool_input": { "content": "é".repeat(4000) } }); // check-english:allow (multi-byte test input)
    truncate_strings(&mut v, protocol::MAX_FIELD_LEN);
    let s = v["tool_input"]["content"].as_str().unwrap();
    assert!(s.len() <= protocol::MAX_FIELD_LEN + '…'.len_utf8());
    assert!(s.ends_with('…'));
}
