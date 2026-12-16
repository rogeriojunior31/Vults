#![allow(clippy::unwrap_used)]

use super::*;

const MAIN: &str = "13178604-4607-464c-b2ed-3cc556f9286b";
const KID: &str = "193163c6-3808-4127-b802-0eb3df08875f";

fn home(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vults-agents-agy-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    dir
}

fn log(home: &Path, id: &str, lines: &[&str]) -> PathBuf {
    let dir = home
        .join(".gemini/antigravity-cli/brain")
        .join(id)
        .join(".system_generated/logs");
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("transcript.jsonl");
    std::fs::write(&path, lines.join("\n") + "\n").unwrap();
    path
}

#[test]
fn a_conversation_gives_the_request_and_the_replies_and_its_subagents_are_not_sessions() {
    let h = home("said");
    let path = log(
        &h,
        MAIN,
        &[
            r#"{"step_index":0,"source":"SYSTEM","type":"SYSTEM_MESSAGE","status":"DONE","created_at":"2026-12-04T14:07:33Z","content":"The following is a <SYSTEM_MESSAGE>"}"#,
            r#"{"step_index":1,"source":"USER_EXPLICIT","type":"USER_INPUT","status":"DONE","created_at":"2026-12-04T14:07:34Z","content":"<USER_REQUEST>\nUpdate every repo here\n</USER_REQUEST>\n<ADDITIONAL_METADATA>cwd</ADDITIONAL_METADATA>"}"#,
            r#"{"step_index":2,"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","created_at":"2026-12-04T14:07:40Z","thinking":"hmm","content":"Writing update-all.ps1","tool_calls":[{"name":"write_file"}]}"#,
            r#"{"step_index":3,"source":"MODEL","type":"GENERIC","status":"DONE","created_at":"2026-12-04T14:07:41Z","content":"Created At: tool output"}"#,
            r#"{"step_index":4,"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","created_at":"2026-12-04T14:08:00Z","content":"Done: it finds the repos itself."}"#,
        ],
    );
    log(
        &h,
        KID,
        &[
            r#"{"step_index":0,"source":"USER_EXPLICIT","type":"USER_INPUT","status":"DONE","created_at":"2026-12-04T14:07:34Z","content":"<USER_REQUEST>a helper's task</USER_REQUEST>"}"#,
        ],
    );
    let subagents = h
        .join(".gemini/antigravity-cli/brain")
        .join(MAIN)
        .join(".system_generated/subagents");
    std::fs::create_dir_all(&subagents).unwrap();
    std::fs::write(
        subagents.join("s1.json"),
        format!(r#"{{"conversationId":"{KID}","state":"SUBAGENT_STATE_DONE"}}"#),
    )
    .unwrap();
    std::fs::write(
        h.join(".gemini/antigravity-cli/history.jsonl"),
        format!(r#"{{"display":"Update every repo here","timestamp":1,"workspace":"C:\\w\\repos","conversationId":"{MAIN}"}}"#),
    )
    .unwrap();

    let dirs = Dirs::new(&h, |_| None);
    assert_eq!(
        logs(&dirs),
        std::slice::from_ref(&path),
        "the subagent's conversation is not a session"
    );
    assert_eq!(
        workspaces(&dirs).get(MAIN).map(String::as_str),
        Some(r"C:\w\repos")
    );
    assert_eq!(
        crate::transcript::session_id("antigravity", &path).as_deref(),
        Some(MAIN)
    );
    let step = crate::transcript::step("antigravity", &path, 0).unwrap();
    let said: Vec<(Role, &str)> = step.messages.iter().map(|m| (m.role, m.text.as_str())).collect();
    assert_eq!(
        said,
        [
            (Role::User, "Update every repo here"),
            (Role::Agent, "Writing update-all.ps1"),
            (Role::Agent, "Done: it finds the repos itself.")
        ]
    );
    assert_eq!(
        step.messages[0].ms,
        crate::usage_scan::time_ms("2026-12-04T14:07:34Z")
    );
    assert!(!step.outside);
    let _ = std::fs::remove_dir_all(&h);
}

#[test]
fn the_web_or_a_subagent_that_read_it_marks_what_follows() {
    let h = home("outside");
    let reply = r#"{"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","created_at":"2026-12-04T14:08:00Z","content":"Here is what I found"}"#;
    let web = log(
        &h,
        MAIN,
        &[
            r#"{"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","created_at":"2026-12-04T14:07:40Z","content":"Searching","tool_calls":[{"name":"search_web"}]}"#,
            reply,
        ],
    );
    let step = crate::transcript::step("antigravity", &web, 0).unwrap();
    assert_eq!(
        step.messages.iter().map(|m| m.outside).collect::<Vec<_>>(),
        [false, true]
    );

    let path = log(
        &h,
        MAIN,
        &[
            r#"{"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","created_at":"2026-12-04T14:07:40Z","content":"Asking a helper","tool_calls":[{"name":"invoke_subagent"}]}"#,
            reply,
        ],
    );
    let subagents = h
        .join(".gemini/antigravity-cli/brain")
        .join(MAIN)
        .join(".system_generated/subagents");
    std::fs::create_dir_all(&subagents).unwrap();
    std::fs::write(
        subagents.join("s1.json"),
        format!(r#"{{"conversationId":"{KID}"}}"#),
    )
    .unwrap();
    log(
        &h,
        KID,
        &[
            r#"{"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","content":"x","tool_calls":[{"name":"read_file"}]}"#,
        ],
    );
    assert!(
        !crate::transcript::step("antigravity", &path, 0).unwrap().outside,
        "a helper that stayed local"
    );
    log(
        &h,
        KID,
        &[
            r#"{"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","content":"x","tool_calls":[{"name":"mcp_github_search"}]}"#,
        ],
    );
    let step = crate::transcript::step("antigravity", &path, 0).unwrap();
    assert_eq!(
        step.messages.iter().map(|m| m.outside).collect::<Vec<_>>(),
        [false, true]
    );
    let _ = std::fs::remove_dir_all(&h);
}

#[test]
fn the_last_request_is_read_by_the_conversation_s_id_only() {
    let h = home("last");
    log(
        &h,
        MAIN,
        &[
            r#"{"step_index":1,"source":"USER_EXPLICIT","type":"USER_INPUT","status":"DONE","content":"<USER_REQUEST>first ask</USER_REQUEST>"}"#,
            r#"{"step_index":2,"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","content":"done"}"#,
            r#"{"step_index":3,"source":"USER_EXPLICIT","type":"USER_INPUT","status":"DONE","content":"<USER_REQUEST>\nrun the nextest suite\n</USER_REQUEST>"}"#,
            r#"{"step_index":4,"source":"SYSTEM","type":"SYSTEM_MESSAGE","status":"DONE","content":"<USER_REQUEST>not the user</USER_REQUEST>"}"#,
        ],
    );
    let dirs = Dirs::home_only(&h);
    assert_eq!(
        last_request(&dirs, MAIN).as_deref(),
        Some("run the nextest suite")
    );
    assert_eq!(last_request(&dirs, KID), None, "no log");
    assert_eq!(last_request(&dirs, "../../etc"), None, "an id, never a path");
}
