use super::*;
use vults_protocol::Terminal;

/// Hook calls recorded from a real agy 1.2.16 session (read a file, list the folder, search
/// it), as `[event from the command line, stdin]`, with the home and project paths trimmed.
const SESSION: &str = include_str!("../tests/fixtures/antigravity-session.jsonl");

fn event(name: &str, payload: Value) -> Event {
    Event {
        v: vults_protocol::VERSION,
        id: "r1".into(),
        agent: AgentKind::Other,
        agent_name: Some(NAME.into()),
        event: name.into(),
        wants_reply: false,
        wants_context: false,
        zeca: false,
        terminal: Terminal {
            cwd: Some("/home/me/.gemini/config".into()),
            ..Terminal::default()
        },
        payload,
    }
}

fn updates() -> Vec<AgentUpdate> {
    SESSION
        .lines()
        .map(|l| serde_json::from_str::<(String, Value)>(l).unwrap())
        .filter_map(|(name, stdin)| crate::parse(&event(&name, stdin)))
        .collect()
}

#[test]
fn cli_metric_setup_preserves_and_restores_the_previous_status_command() {
    let root = std::env::temp_dir().join(format!("vults-agy-metrics-{}", std::process::id()));
    let settings = root.join(".gemini/antigravity-cli/settings.json");
    std::fs::create_dir_all(settings.parent().unwrap()).unwrap();
    let original =
        json!({"theme":"light","statusLine":{"type":"command","command":"printf mine","padding":2}});
    std::fs::write(&settings, original.to_string()).unwrap();
    let dirs = Dirs::home_only(&root);
    let hook = root.join("bin/vults-hook");
    let files = metrics_files(&dirs, &hook, true).unwrap();
    let plan = vults_agent_config::json_bundle::preview(&files).unwrap();
    assert!(plan.diff.contains("--agent antigravity --statusline"));
    vults_agent_config::json_bundle::apply(&files, &plan.fingerprint, std::time::SystemTime::now()).unwrap();
    assert_eq!(
        vults_agent_config::read_json(&settings).unwrap()["theme"],
        "light"
    );
    assert_eq!(
        vults_agent_config::read_json(&hook.with_file_name("statusline-antigravity-previous.json")).unwrap()
            ["command"],
        "printf mine"
    );
    let files = metrics_files(&dirs, &hook, false).unwrap();
    let plan = vults_agent_config::json_bundle::preview(&files).unwrap();
    vults_agent_config::json_bundle::apply(&files, &plan.fingerprint, std::time::SystemTime::now()).unwrap();
    assert_eq!(vults_agent_config::read_json(&settings).unwrap(), original);
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn an_installed_status_line_stays_current_after_agy_saves_its_settings() {
    let root = std::env::temp_dir().join(format!("vults-agy-refresh-{}", std::process::id()));
    let settings = root.join(".gemini/antigravity-cli/settings.json");
    std::fs::create_dir_all(settings.parent().unwrap()).unwrap();
    let dirs = Dirs::home_only(&root);
    let hook = root.join("bin/vults-hook");
    let files = metrics_files(&dirs, &hook, true).unwrap();
    let plan = vults_agent_config::json_bundle::preview(&files).unwrap();
    vults_agent_config::json_bundle::apply(&files, &plan.fingerprint, std::time::SystemTime::now()).unwrap();
    // agy rewrites its settings with only the keys it knows; nothing of ours may be one it drops.
    let written = vults_agent_config::read_json(&settings).unwrap();
    assert!(written["statusLine"].get("refreshInterval").is_none());
    let again = metrics_files(&dirs, &hook, true).unwrap();
    assert!(
        again.iter().all(|(_, before, next)| before == next),
        "a second install changes nothing"
    );
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn a_real_session_reads_as_steps() {
    let updates = updates();
    let first = &updates[0];
    assert_eq!(first.session.agent, AgentKind::Other);
    assert_eq!(
        first.session.session_id,
        "antigravity/847b8379-6531-45dc-8820-601246678e26"
    );
    // The workspace, not the folder the hook runs in.
    assert_eq!(first.cwd.as_deref(), Some("/home/me/proj"));

    let events: Vec<&AgentEvent> = updates.iter().map(|u| &u.event).collect();
    assert_eq!(events[0], &AgentEvent::PromptSubmitted);
    assert_eq!(
        events[1],
        &AgentEvent::ToolStarted(Step {
            activity: Activity::Read,
            detail: Some("rec.sh".into()),
            tool: "view_file".into(),
        })
    );
    assert_eq!(
        events[2],
        &AgentEvent::ToolFinished {
            failed: false,
            target: Some("view_file · /home/me/proj/rec.sh".into()),
            diff: None,
        }
    );
    assert_eq!(events.last(), Some(&&AgentEvent::Stopped { message: None }));
    // PostInvocation says nothing; every other call is one update.
    let posts = SESSION
        .lines()
        .filter(|l| l.starts_with("[\"PostInvocation\""))
        .count();
    assert_eq!(updates.len(), SESSION.lines().count() - posts);
}

#[test]
fn a_command_shows_what_it_runs() {
    let u = Antigravity
        .parse(&event(
            "PreToolUse",
            json!({ "conversationId": "c1", "toolCall": { "name": "run_command",
                    "args": { "CommandLine": "echo hi", "Cwd": "/p", "toolSummary": "Run echo command" } } }),
        ))
        .unwrap();
    assert_eq!(
        u.event,
        AgentEvent::ToolStarted(Step {
            activity: Activity::Run,
            detail: Some("echo hi".into()),
            tool: "run_command".into(),
        })
    );
    // No workspace in the payload: the terminal's folder is all there is.
    assert_eq!(u.cwd.as_deref(), Some("/home/me/.gemini/config"));
}

#[test]
fn a_question_waits_on_the_user_and_says_what_it_asks() {
    for tool in ["ask_question", "server:ask_question"] {
        let u = Antigravity
            .parse(&event(
                "PreToolUse",
                json!({ "conversationId": "c1", "toolCall": { "name": tool,
                        "args": { "questions": [{ "question": "Which database?" }] } } }),
            ))
            .unwrap();
        assert_eq!(
            u.event,
            AgentEvent::Question {
                message: "Which database?".into()
            }
        );
    }
    let bare = Antigravity
        .parse(&event(
            "PreToolUse",
            json!({ "conversationId": "c1", "toolCall": { "name": "ask_question", "args": {} } }),
        ))
        .unwrap();
    assert_eq!(
        bare.event,
        AgentEvent::Question {
            message: String::new()
        }
    );
}

#[test]
fn failures_say_so() {
    let failed = Antigravity
        .parse(&event(
            "PostToolUse",
            json!({ "conversationId": "c1", "error": "exit status 1",
                    "toolCall": { "name": "run_command", "args": { "CommandLine": "false" } } }),
        ))
        .unwrap();
    assert!(matches!(
        failed.event,
        AgentEvent::ToolFinished { failed: true, .. }
    ));
    let stopped = Antigravity
        .parse(&event(
            "Stop",
            json!({ "conversationId": "c1", "terminationReason": "error", "error": "quota" }),
        ))
        .unwrap();
    assert_eq!(
        stopped.event,
        AgentEvent::StopFailed {
            error: Some("quota".into())
        }
    );
}

#[test]
fn no_conversation_no_session() {
    assert!(Antigravity.parse(&event("Stop", json!({}))).is_none());
    assert!(
        Antigravity
            .parse(&event("PostInvocation", json!({ "conversationId": "c1" })))
            .is_none()
    );
}

#[test]
fn the_hooks_file_gets_one_key_that_never_blocks() {
    // cmd on Windows, where single quotes are no quotes at all.
    let (exe, hook, new) = if cfg!(windows) {
        ("C:/opt/vults-hook", "C:/opt/vults-hook", "C:/new/vults-hook")
    } else {
        ("/opt/vults-hook", "'/opt/vults-hook'", "/new/vults-hook")
    };
    let (exe, new) = (Path::new(exe), Path::new(new));
    let file = json!({ "lint": { "PostToolUse": [ { "matcher": "run_command", "hooks": [ { "command": "./lint.sh" } ] } ] } });
    let installed = Antigravity.install(&file, exe);
    assert_eq!(installed["lint"], file["lint"]);
    assert_eq!(
        installed[KEY]["PreToolUse"],
        json!([{ "matcher": "*", "hooks": [{ "type": "command",
            "command": format!("{hook} --agent antigravity PreToolUse || exit 0"), "timeout": 120 }] }])
    );
    assert_eq!(
        installed[KEY]["Stop"],
        json!([{ "type": "command", "command": format!("{hook} --agent antigravity Stop || exit 0"), "timeout": 5 }])
    );
    assert!(Antigravity.installed(&installed));
    assert!(Antigravity.up_to_date(&installed, exe));
    assert!(!Antigravity.up_to_date(&installed, new));
    assert_eq!(
        crate::other_hook(&Antigravity, &installed, new),
        Some(exe.to_path_buf())
    );
    assert_eq!(Antigravity.uninstall(&installed), file);
}

#[test]
fn its_name_is_a_tools_name() {
    assert!(vults_protocol::valid_agent_name(NAME));
    assert!(crate::installable(NAME).is_some());
    assert!(crate::installable("other").is_none());
    assert!(crate::installable("my-tool").is_none());
    // Gemini CLI's way out goes by its old name, as a tool's.
    assert_eq!(crate::installable("gemini").unwrap().kind(), AgentKind::Other);
}

/// Through the real preview and apply on a temp file: a dated backup of the exact bytes,
/// and the other tools' keys come back with the same text, before and after uninstall.
#[test]
fn install_on_disk_backs_up_and_keeps_other_keys_bytes() {
    use vults_agent_config as config;
    let dir = std::env::temp_dir().join(format!("vultures-agy-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("hooks.json");
    let lint = "  \"lint\": {\n    \"PostToolUse\": [\n      {\n        \"matcher\": \"run_command\",\n        \"hooks\": [\n          {\n            \"command\": \"./lint.sh\"\n          }\n        ]\n      }\n    ]\n  }";
    let guard = "  \"guard\": {\n    \"enabled\": false,\n    \"Stop\": []\n  }";
    let original = format!("{{\n{lint},\n{guard}\n}}\n");
    std::fs::write(&path, &original).unwrap();
    let exe = Path::new("/opt/vults-hook");

    let plan = config::preview(&path, |v| Antigravity.install(v, exe)).unwrap();
    assert!(!plan.is_noop());
    let backup = config::apply(
        &path,
        &plan.fingerprint,
        |v| Antigravity.install(v, exe),
        std::time::SystemTime::now(),
    )
    .unwrap()
    .expect("a backup");
    assert_eq!(std::fs::read_to_string(&backup).unwrap(), original);
    let written = std::fs::read_to_string(&path).unwrap();
    assert!(written.contains(lint) && written.contains(guard), "{written}");
    assert!(Antigravity.installed(&config::read_json(&path).unwrap()));

    let plan = config::preview(&path, |v| Antigravity.uninstall(v)).unwrap();
    config::apply(
        &path,
        &plan.fingerprint,
        |v| Antigravity.uninstall(v),
        std::time::SystemTime::now(),
    )
    .unwrap();
    assert_eq!(std::fs::read_to_string(&path).unwrap(), original);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_users_hook_with_our_name_blocks_the_install() {
    let file = json!({ KEY: { "Stop": [ { "command": "~/bin/wrap.sh" } ] } });
    assert!(Antigravity.install_blocked(&file).is_some());
    assert_eq!(Antigravity.install(&file, Path::new("/x/vults-hook")), file);
    let ours = Antigravity.install(&json!({}), Path::new("/x/vults-hook"));
    assert!(Antigravity.install_blocked(&ours).is_none());
    assert!(Antigravity.install_blocked(&json!({})).is_none());
}

/// A broken hook must not stop agy: run the command as agy does, with a binary that is gone.
#[cfg(unix)]
#[test]
fn a_missing_hook_still_exits_0() {
    let command = &Antigravity.hook_entries(Path::new("/nonexistent/vults-hook"))[0].command;
    let out = std::process::Command::new("sh")
        .args(["-c", command])
        .output()
        .unwrap();
    assert!(out.status.success());
    assert!(out.stdout.is_empty());
}

#[test]
fn cli_v2_file_tools_carry_paths_activities_and_diffs() {
    let mk = |ev: &str, name: &str, args: Value| {
        event(
            ev,
            json!({
                "conversationId": "conv-1",
                "workspacePaths": ["C:/work/Vults"],
                "toolCall": { "name": name, "args": args },
            }),
        )
    };
    let read = Antigravity
        .parse(&mk(
            "PreToolUse",
            "read_file",
            json!({ "Path": "C:/work/Vults/ui/a.ts" }),
        ))
        .unwrap();
    assert!(
        matches!(read.event, AgentEvent::ToolStarted(Step { activity: Activity::Read, detail: Some(ref d), .. }) if d.contains("a.ts"))
    );

    let edit_args = json!({ "Path": "C:/work/Vults/ui/a.ts", "Target": "old", "Replacement": "new1\nnew2" });
    let edit_start = Antigravity
        .parse(&mk("PreToolUse", "edit_file", edit_args.clone()))
        .unwrap();
    assert!(
        matches!(edit_start.event, AgentEvent::ToolStarted(Step { activity: Activity::Edit, detail: Some(ref d), .. }) if d.contains("a.ts"))
    );
    let edit_done = Antigravity
        .parse(&mk("PostToolUse", "edit_file", edit_args))
        .unwrap();
    match edit_done.event {
        AgentEvent::ToolFinished { diff: Some(d), .. } => {
            assert_eq!(d.files.len(), 1);
            assert_eq!(d.files[0].added, 2);
            assert_eq!(d.files[0].removed, 1);
        }
        other => panic!("expected edit_file diff, got {other:?}"),
    }

    let write_done = Antigravity
        .parse(&mk(
            "PostToolUse",
            "write_file",
            json!({ "Path": "C:/work/Vults/ui/b.ts", "Content": "a\nb\n" }),
        ))
        .unwrap();
    assert!(
        matches!(write_done.event, AgentEvent::ToolFinished { diff: Some(ref d), .. } if d.files[0].added == 2)
    );
}

#[test]
fn update_steps_extracts_active_title_and_swarm_tools_map_to_subagent() {
    let mk = |name: &str, args: Value| {
        event(
            "PreToolUse",
            json!({
                "conversationId": "conv-1",
                "toolCall": { "name": name, "args": args },
            }),
        )
    };
    let plan = Antigravity
        .parse(&mk(
            "update_steps",
            json!({
                "steps": [
                    { "status": "done", "title": "Inspect schema" },
                    { "status": "in_progress", "title": "Wire local metrics" },
                    { "status": "pending", "title": "Run clippy" },
                ]
            }),
        ))
        .unwrap();
    assert_eq!(
        plan.event,
        AgentEvent::ToolStarted(Step {
            activity: Activity::Plan,
            detail: Some("Wire local metrics".into()),
            tool: "update_steps".into(),
        })
    );
    let done_only = Antigravity
        .parse(&mk(
            "update_steps",
            json!({
                "steps": [{ "status": "done", "title": "All done" }],
                "toolSummary": "Update checklist",
            }),
        ))
        .unwrap();
    assert_eq!(
        done_only.event,
        AgentEvent::ToolStarted(Step {
            activity: Activity::Plan,
            detail: Some("Update checklist".into()),
            tool: "update_steps".into(),
        })
    );
    for tool in [
        "swarm",
        "manage_subagents",
        "send_message",
        "read_board",
        "post_message",
        "swarm_wait",
    ] {
        let sub = Antigravity.parse(&mk(tool, json!({}))).unwrap();
        assert!(
            matches!(
                sub.event,
                AgentEvent::ToolStarted(Step {
                    activity: Activity::Subagent,
                    ..
                })
            ),
            "{tool}"
        );
    }
}

/// A subagent's hooks name their root conversation: they join its session as its subagent;
/// `FilePath` reads as the file.
#[test]
fn a_subagents_hooks_join_the_root_session() {
    let parse = |name: &str, conv: &str, extra: Value| {
        let mut p = json!({ "conversationId": conv, "rootConversationId": "root" });
        p.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        Antigravity.parse(&event(name, p)).unwrap()
    };
    let start = parse("PreInvocation", "kid", json!({}));
    let key = (start.session.session_id.as_str(), start.agent_id.as_deref());
    assert_eq!(key, ("antigravity/root", Some("kid")));
    assert_eq!(start.event, AgentEvent::SubagentStarted(SubagentInfo::default()));
    let args = json!({ "toolCall": { "name": "view_file", "args": { "FilePath": "/w/main.rs" } } });
    let step = parse("PreToolUse", "kid", args).event;
    assert!(matches!(&step, AgentEvent::ToolStarted(s) if s.detail.as_deref() == Some("main.rs")));
    let stop = parse("Stop", "kid", json!({ "error": "quota" })).event;
    assert!(matches!(stop, AgentEvent::SubagentStopped(i) if i.failed));
    // The root's own events stay the main agent's.
    let own = parse("Stop", "root", json!({}));
    assert_eq!(own.agent_id, None);
    assert_eq!(own.event, AgentEvent::Stopped { message: None });
}
