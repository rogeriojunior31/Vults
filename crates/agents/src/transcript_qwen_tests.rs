#![allow(clippy::unwrap_used)]

use super::*;
use crate::memory_source;
use crate::transcript::{self, Role};

const QWEN: &str = "5e456bda-62e5-4adb-b70d-41edc98afa49";
const COPILOT: &str = "48f6d590-c6e8-4c2c-b91e-6f0da83a8f3f";

fn home(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vults-agents-qwen-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    dir
}

fn write(path: &Path, lines: &[&str]) {
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, lines.join("\n") + "\n").unwrap();
}

// Lines of a real Qwen Code 0.30.3 session (scripts/spike.sh qwen), shortened.
const QWEN_LINES: &[&str] = &[
    r#"{"uuid":"a","sessionId":"5e456bda-62e5-4adb-b70d-41edc98afa49","timestamp":"2026-12-15T23:06:24.746Z","type":"user","provenance":"real_user","cwd":"/home/me/work","version":"0.30.3","message":{"role":"user","parts":[{"text":"do the steps"}]}}"#,
    r#"{"uuid":"b","timestamp":"2026-12-15T23:06:24.778Z","type":"system","provenance":"system","cwd":"/home/me/work","subtype":"permission_context_snapshot","message":{"role":"user","parts":[{"text":"<system-reminder>\nEffective permissions</system-reminder>"}]}}"#,
    r#"{"uuid":"c","timestamp":"2026-12-15T23:06:25.005Z","type":"assistant","provenance":"assistant_output","cwd":"/home/me/work","message":{"role":"model","parts":[{"functionCall":{"id":"call_2","name":"run_shell_command","args":{"command":"echo hi > out.txt"}}}]}}"#,
    r#"{"uuid":"d","timestamp":"2026-12-15T23:06:25.213Z","type":"tool_result","provenance":"tool_result","cwd":"/home/me/work","message":{"role":"user","parts":[{"functionResponse":{"id":"call_2","name":"run_shell_command","response":{"output":"Exit Code: 0"}}}]}}"#,
    r#"{"uuid":"e","timestamp":"2026-12-15T23:06:25.620Z","type":"assistant","provenance":"assistant_output","cwd":"/home/me/work","message":{"role":"model","parts":[{"text":"thinking it over","thought":true},{"text":"done"}]}}"#,
];

// Events of a real Copilot CLI 1.0.127 session (scripts/spike.sh copilot), shortened.
const COPILOT_LINES: &[&str] = &[
    r#"{"type":"session.start","data":{"sessionId":"48f6d590-c6e8-4c2c-b91e-6f0da83a8f3f","copilotVersion":"1.0.127","context":{"cwd":"/home/me/work"}},"timestamp":"2026-12-15T23:07:10.410Z"}"#,
    r#"{"type":"hook.start","data":{"hookType":"userPromptSubmitted","input":{"prompt":"do the steps"}},"timestamp":"2026-12-15T23:07:10.685Z"}"#,
    r#"{"type":"user.message","data":{"content":"do the steps","transformedContent":"<current_datetime>x</current_datetime>\n\ndo the steps","turnId":"0"},"timestamp":"2026-12-15T23:07:10.690Z"}"#,
    r#"{"type":"system.message","data":{"role":"system","content":"You are the GitHub Copilot CLI"},"timestamp":"2026-12-15T23:07:10.691Z"}"#,
    r#"{"type":"assistant.message","data":{"content":"","toolRequests":[{"toolCallId":"call_2","name":"bash","arguments":{"command":"echo hi > out.txt"}}],"turnId":"0"},"timestamp":"2026-12-15T23:07:10.720Z"}"#,
    r#"{"type":"tool.execution_complete","data":{"toolCallId":"call_2","success":true,"result":{"content":"done here"}},"timestamp":"2026-12-15T23:07:10.758Z"}"#,
    r#"{"type":"assistant.message","data":{"content":"done","toolRequests":[],"turnId":"4"},"timestamp":"2026-12-15T23:07:10.821Z"}"#,
];

fn said(step: &transcript::Step) -> Vec<(Role, &str)> {
    step.messages.iter().map(|m| (m.role, m.text.as_str())).collect()
}

#[test]
fn a_qwen_chat_gives_the_prompt_and_the_answer_and_nothing_of_its_own() {
    let h = home("qwen");
    let path = qwen_root(&Dirs::home_only(&h))
        .join("-home-me-work/chats")
        .join(format!("{QWEN}.jsonl"));
    write(&path, QWEN_LINES);
    // Its other files beside the chat are not sessions.
    write(&path.with_file_name(format!("{QWEN}.runtime.json")), &["{}"]);
    let step = transcript::step("qwen", &path, 0).unwrap();
    assert_eq!(said(&step), [(Role::User, "do the steps"), (Role::Agent, "done")]);
    assert_eq!(step.cwd.as_deref(), Some("/home/me/work"));
    assert!(!step.outside);
    assert_eq!(step.messages[0].ms, Some(1_797_375_984_746));

    let dirs = Dirs::home_only(&h);
    let found = memory_source::list(&dirs, &h, 0, None);
    assert_eq!(found.len(), 1);
    assert_eq!(
        (found[0].agent.as_str(), found[0].session.as_str()),
        ("qwen", QWEN)
    );
    assert!(memory_source::is_listed(
        &dirs,
        "qwen",
        QWEN,
        path.to_str().unwrap()
    ));
    let _ = std::fs::remove_dir_all(h);
}

#[test]
fn a_copilot_session_gives_the_prompt_and_the_answer_and_nothing_of_its_own() {
    let h = home("copilot");
    let path = copilot_root(&Dirs::home_only(&h))
        .join(COPILOT)
        .join("events.jsonl");
    write(&path, COPILOT_LINES);
    let step = transcript::step("copilot", &path, 0).unwrap();
    assert_eq!(said(&step), [(Role::User, "do the steps"), (Role::Agent, "done")]);
    assert_eq!(step.cwd.as_deref(), Some("/home/me/work"));
    assert!(!step.outside);

    let dirs = Dirs::home_only(&h);
    let found = memory_source::list(&dirs, &h, 0, None);
    assert_eq!(found.len(), 1);
    assert_eq!(
        (found[0].agent.as_str(), found[0].session.as_str()),
        ("copilot", COPILOT)
    );
    assert!(memory_source::is_listed(
        &dirs,
        "copilot",
        COPILOT,
        path.to_str().unwrap()
    ));
    let _ = std::fs::remove_dir_all(h);
}

#[test]
fn a_web_or_unknown_tool_marks_the_words_after_it_outside() {
    let qwen_web = r#"{"type":"assistant","message":{"role":"model","parts":[{"functionCall":{"name":"web_fetch","args":{}}}]}}"#;
    let qwen_loaded = r#"{"type":"assistant","message":{"role":"model","parts":[{"functionCall":{"name":"tool_call","args":{}}}]}}"#;
    let copilot_mcp = r#"{"type":"assistant.message","data":{"content":"","toolRequests":[{"name":"github-mcp-server-get_issue"}]}}"#;
    let copilot_task =
        r#"{"type":"assistant.message","data":{"content":"","toolRequests":[{"name":"task"}]}}"#;
    for (agent, line) in [
        ("qwen", qwen_web),
        ("qwen", qwen_loaded),
        ("copilot", copilot_mcp),
        ("copilot", copilot_task),
    ] {
        assert!(outside(agent, &serde_json::from_str(line).unwrap()), "{line}");
    }
    assert!(!outside("qwen", &serde_json::from_str(QWEN_LINES[2]).unwrap()));
    assert!(!outside(
        "copilot",
        &serde_json::from_str(COPILOT_LINES[4]).unwrap()
    ));

    let h = home("outside");
    let path = copilot_root(&Dirs::home_only(&h))
        .join(COPILOT)
        .join("events.jsonl");
    write(&path, &[COPILOT_LINES[2], copilot_mcp, COPILOT_LINES[6]]);
    let step = transcript::step("copilot", &path, 0).unwrap();
    assert!(step.outside);
    assert!(!step.messages[0].outside, "the user's own words never are");
    assert!(step.messages[1].outside);
    let _ = std::fs::remove_dir_all(h);
}

#[test]
fn a_copilot_subagent_keeps_its_words() {
    let line = r#"{"type":"assistant.message","data":{"content":"found it","parentToolCallId":"call_9"}}"#;
    assert_eq!(message("copilot", &serde_json::from_str(line).unwrap()), None);
}

#[test]
fn another_file_is_never_a_session() {
    assert_eq!(
        copilot_session(Path::new("/h/.copilot/session-state/abc/workspace.yaml")),
        None
    );
    assert_eq!(
        qwen_session(Path::new("/h/.qwen/projects/p/chats/a b.jsonl")),
        None
    );
    assert_eq!(
        qwen_session(Path::new("/h/.qwen/projects/p/chats/abc.jsonl")).as_deref(),
        Some("abc")
    );
}

/// A home `scripts/spike.sh` recorded: every session listed in it, and what each says.
/// `VULTS_SPIKE_HOME=~/.cache/vults-spike/qwen-allow/home cargo test -p vults-agents recorded_home -- --ignored --nocapture`
#[test]
#[ignore = "reads a home scripts/spike.sh recorded"]
fn a_recorded_home_reads_back() {
    let h = PathBuf::from(std::env::var("VULTS_SPIKE_HOME").unwrap());
    let found = memory_source::list(&Dirs::home_only(&h), &h, 0, None);
    assert!(!found.is_empty(), "no session in {}", h.display());
    for f in found {
        let step = transcript::step(&f.agent, Path::new(&f.path), 0).unwrap();
        println!(
            "{} {} cwd={:?} outside={}",
            f.agent, f.session, step.cwd, step.outside
        );
        for m in &step.messages {
            println!("  {:?}: {}", m.role, m.text);
        }
        assert!(
            step.messages.iter().any(|m| m.role == Role::User),
            "{}: no prompt",
            f.agent
        );
        assert!(
            step.messages.iter().any(|m| m.role == Role::Agent),
            "{}: no answer",
            f.agent
        );
    }
}
