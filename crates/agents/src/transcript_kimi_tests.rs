#![allow(clippy::unwrap_used)]

use super::*;
use crate::memory_source;
use crate::transcript::{self, Role};

const KIMI: &str = "session_487aa107-6ca3-4393-80e4-e1c9708024e6";
const DROID: &str = "23f35f83-3aff-4fed-b7fc-5114a4a065cc";

fn home(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vults-agents-kimi-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    dir
}

fn write(path: &Path, lines: &[&str]) {
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, lines.join("\n") + "\n").unwrap();
}

// Events of a real Kimi Code 2.10.1 session (scripts/spike.sh kimi), shortened.
const KIMI_LINES: &[&str] = &[
    r#"{"type":"metadata","protocol_version":"1.5","created_at":1797464461788}"#,
    r#"{"type":"changeNotifier.snapshot","agentId":"main","subagentNames":["plan","agent","coder","explore"],"workspacePrimaryByWorkspace":{"wd_work_5f70420e2b3f":"/home/me/work"},"workspaceAdditionalDirs":[],"time":1797464461839}"#,
    r#"{"type":"turn.prompt","agentId":"main","input":[{"type":"text","text":"do the steps"}],"origin":{"kind":"user"},"promptId":"msg_01","turnId":0,"trigger":"normal","time":1797464461878}"#,
    r#"{"type":"context.append_message","agentId":"main","message":{"role":"user","content":[{"type":"text","text":"do the steps"}],"origin":{"kind":"user"}},"time":1797464461881}"#,
    r#"{"type":"context.append_message","agentId":"main","message":{"role":"user","content":[{"type":"text","text":"<system-reminder>\nToday's date is 2026-12-16.\n</system-reminder>"}],"origin":{"kind":"injection","variant":"date_change"}},"time":1797464461906}"#,
    r#"{"type":"context.append_loop_event","agentId":"main","event":{"type":"tool.call","toolCallId":"toolu_2","name":"Bash","args":{"command":"echo hi > out.txt"}},"time":1797464462009}"#,
    r#"{"type":"context.append_loop_event","agentId":"main","event":{"type":"tool.result","toolCallId":"toolu_2","result":{"output":"Command executed successfully.","isError":false}},"time":1797464462031}"#,
    r#"{"type":"context.append_loop_event","agentId":"main","event":{"type":"content.part","turnId":"0","step":5,"block":0,"part":{"type":"text","text":"done"}},"time":1797464462167}"#,
    r#"{"type":"turn.ended","agentId":"main","turnId":0,"reason":"completed","time":1797464462169}"#,
];

// Lines of a real Factory Droid 1.35.0 session (scripts/spike.sh droid), shortened.
const DROID_LINES: &[&str] = &[
    r#"{"type":"session_start","id":"23f35f83-3aff-4fed-b7fc-5114a4a065cc","title":"do the steps","version":2,"cwd":"/home/me/work"}"#,
    r#"{"type":"message","id":"a","timestamp":"2026-12-16T23:41:03.910Z","message":{"role":"user","content":[],"visibility":"user_only","hookEventName":"UserPromptSubmit","hookStatus":"completed"},"seq":1}"#,
    r#"{"type":"message","id":"context-b","timestamp":"2026-12-16T23:41:04.014Z","message":{"role":"user","content":[{"type":"text","text":"<system-reminder>\nUnified tool catalog\n</system-reminder>"}]},"seq":2}"#,
    r#"{"type":"message","id":"b","parentId":"context-b","timestamp":"2026-12-16T23:41:04.016Z","message":{"role":"user","content":[{"type":"text","text":"do the steps"}],"interactionMode":"auto"},"seq":3}"#,
    r#"{"type":"message","id":"c","parentId":"b","timestamp":"2026-12-16T23:41:04.112Z","message":{"role":"assistant","content":[{"type":"tool_use","id":"call_0","name":"Execute","input":{"command":"echo hi > out.txt"}}],"modelId":"custom:Spike-0"},"seq":4}"#,
    r#"{"type":"message","id":"d","parentId":"c","timestamp":"2026-12-16T23:41:04.181Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"call_0","is_error":false,"content":"Command completed successfully"}]},"seq":7}"#,
    r#"{"type":"message","id":"e","parentId":"d","timestamp":"2026-12-16T23:41:04.424Z","message":{"role":"assistant","content":[{"type":"text","text":"done"}],"modelId":"custom:Spike-0"},"seq":20}"#,
    r#"{"type":"agent_turn_outcome","turnId":"b","reason":"completed","answerMessageId":"e","resultKind":"text"}"#,
];

fn said(step: &transcript::Step) -> Vec<(Role, &str)> {
    step.messages.iter().map(|m| (m.role, m.text.as_str())).collect()
}

fn kimi_path(h: &Path) -> PathBuf {
    kimi_root(&Dirs::home_only(h))
        .join("wd_work_5f70420e2b3f")
        .join(KIMI)
        .join("agents/main/wire.jsonl")
}

#[test]
fn a_kimi_session_gives_the_prompt_and_the_answer_and_nothing_of_its_own() {
    let h = home("kimi");
    let path = kimi_path(&h);
    write(&path, KIMI_LINES);
    // A subagent's own log is not a session; its state.json beside it neither.
    write(
        &path.parent().unwrap().with_file_name("coder").join("wire.jsonl"),
        KIMI_LINES,
    );
    write(&path.ancestors().nth(3).unwrap().join("state.json"), &["{}"]);
    let step = transcript::step("kimi", &path, 0).unwrap();
    assert_eq!(said(&step), [(Role::User, "do the steps"), (Role::Agent, "done")]);
    assert_eq!(step.cwd.as_deref(), Some("/home/me/work"));
    assert!(!step.outside);
    assert_eq!(step.messages[0].ms, Some(1_797_464_461_878));

    let dirs = Dirs::home_only(&h);
    let found = memory_source::list(&dirs, &h, 0, None);
    assert_eq!(found.len(), 1);
    assert_eq!(
        (found[0].agent.as_str(), found[0].session.as_str()),
        ("kimi", KIMI)
    );
    assert!(memory_source::is_listed(
        &dirs,
        "kimi",
        KIMI,
        path.to_str().unwrap()
    ));
    let _ = std::fs::remove_dir_all(h);
}

#[test]
fn a_droid_session_gives_the_prompt_and_the_answer_and_nothing_of_its_own() {
    let h = home("droid");
    let folder = droid_root(&Dirs::home_only(&h)).join("-home-me-work");
    let path = folder.join(format!("{DROID}.jsonl"));
    write(&path, DROID_LINES);
    write(&folder.join(format!("{DROID}.settings.json")), &["{}"]);
    let step = transcript::step("droid", &path, 0).unwrap();
    assert_eq!(said(&step), [(Role::User, "do the steps"), (Role::Agent, "done")]);
    assert_eq!(step.cwd.as_deref(), Some("/home/me/work"));
    assert!(!step.outside);
    assert_eq!(step.messages[0].ms, Some(1_797_464_464_016));

    let dirs = Dirs::home_only(&h);
    let found = memory_source::list(&dirs, &h, 0, None);
    assert_eq!(found.len(), 1);
    assert_eq!(
        (found[0].agent.as_str(), found[0].session.as_str()),
        ("droid", DROID)
    );
    assert!(memory_source::is_listed(
        &dirs,
        "droid",
        DROID,
        path.to_str().unwrap()
    ));
    let _ = std::fs::remove_dir_all(h);
}

#[test]
fn a_subagent_web_or_unknown_tool_marks_the_words_after_it_outside() {
    let kimi = |name: &str| {
        format!(
            r#"{{"type":"context.append_loop_event","agentId":"main","event":{{"type":"tool.call","name":"{name}","args":{{}}}}}}"#
        )
    };
    let droid = |name: &str| {
        format!(
            r#"{{"type":"message","message":{{"role":"assistant","content":[{{"type":"tool_use","name":"{name}","input":{{}}}}]}}}}"#
        )
    };
    for line in [
        kimi("Agent"),
        kimi("AgentSwarm"),
        kimi("FetchURL"),
        kimi("mcp__github__get_issue"),
    ] {
        assert!(outside("kimi", &serde_json::from_str(&line).unwrap()), "{line}");
    }
    for line in [droid("Task"), droid("WebSearch"), droid("github___get_issue")] {
        assert!(outside("droid", &serde_json::from_str(&line).unwrap()), "{line}");
    }
    assert!(!outside("kimi", &serde_json::from_str(KIMI_LINES[5]).unwrap()));
    assert!(!outside("droid", &serde_json::from_str(DROID_LINES[4]).unwrap()));

    let h = home("outside");
    let folder = droid_root(&Dirs::home_only(&h)).join("-home-me-work");
    let path = folder.join(format!("{DROID}.jsonl"));
    let task = droid("Task");
    write(&path, &[DROID_LINES[3], &task, DROID_LINES[6]]);
    let step = transcript::step("droid", &path, 0).unwrap();
    assert!(step.outside);
    assert!(!step.messages[0].outside, "the user's own words never are");
    assert!(step.messages[1].outside);
    let _ = std::fs::remove_dir_all(h);
}

#[test]
fn another_file_is_never_a_session() {
    let main = "/h/.kimi-code/sessions/wd/session_abc/agents/main/wire.jsonl";
    assert_eq!(kimi_session(Path::new(main)).as_deref(), Some("session_abc"));
    assert_eq!(
        kimi_session(Path::new(
            "/h/.kimi-code/sessions/wd/session_abc/agents/coder/wire.jsonl"
        )),
        None
    );
    assert_eq!(
        kimi_session(Path::new(
            "/h/.kimi-code/sessions/wd/other/agents/main/wire.jsonl"
        )),
        None
    );
    assert_eq!(droid_session(Path::new("/h/.factory/sessions/f/a b.jsonl")), None);
}
