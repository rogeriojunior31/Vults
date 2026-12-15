#![allow(clippy::unwrap_used)]

use super::*;

fn home(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vults-agents-transcript-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    dir
}

const CLAUDE: [&str; 7] = [
    r#"{"type":"user","timestamp":"2026-12-14T10:00:00.000Z","message":{"role":"user","content":"Fix the login bug"}}"#,
    r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"Looking at auth.rs"},{"type":"tool_use","name":"Read","input":{}}]}}"#,
    r#"{"type":"user","message":{"role":"user","content":[{"type":"tool_result","content":"secret file"}]}}"#,
    r#"{"type":"user","isSidechain":true,"message":{"role":"user","content":"a subagent"}}"#,
    r#"{"type":"user","isMeta":true,"message":{"role":"user","content":"a reminder the agent added"}}"#,
    r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"Fixed"}]}}"#,
    r#"{"type":"user","isCompactSummary":true,"message":{"role":"user","content":"This session is being continued from a previous conversation"}}"#,
];

#[test]
fn a_claude_transcript_gives_words_not_tools_or_subagents() {
    let got = messages("claude", &CLAUDE.join("\n"));
    let said: Vec<(Role, &str)> = got.iter().map(|m| (m.role, m.text.as_str())).collect();
    assert_eq!(
        said,
        [
            (Role::User, "Fix the login bug"),
            (Role::Agent, "Looking at auth.rs"),
            (Role::Agent, "Fixed"),
        ]
    );
    assert_eq!(got[0].ms, Some(1_797_242_400_000));
    assert_eq!(got[1].ms, None);
}

#[test]
fn a_codex_transcript_skips_its_injected_blocks() {
    let text = [
        r#"{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"<environment_context>cwd</environment_context>"}]}}"#,
        r#"{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"Add a test"}]}}"#,
        r#"{"type":"response_item","payload":{"type":"function_call","name":"shell"}}"#,
        r#"{"type":"response_item","payload":{"type":"message","role":"developer","content":[{"type":"input_text","text":"rules"}]}}"#,
        r#"{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"Added it"}]}}"#,
    ]
    .join("\n");
    let said: Vec<String> = messages("codex", &text).into_iter().map(|m| m.text).collect();
    assert_eq!(said, ["Add a test", "Added it"]);
    assert!(
        messages("cursor", &text).is_empty(),
        "an agent it can't read gives nothing"
    );
}

#[test]
fn files_are_found_where_the_agents_variables_say() {
    let h = home("files");
    let moved = h.join("elsewhere");
    let claude = moved.join("projects/C--w");
    std::fs::create_dir_all(&claude).unwrap();
    std::fs::write(claude.join("abc-1.jsonl"), "").unwrap();
    let codex = h.join(".codex/sessions/2026/12/14");
    std::fs::create_dir_all(&codex).unwrap();
    std::fs::write(codex.join("rollout-2026-12-14T10-00-00-th-9.jsonl"), "").unwrap();

    let dirs = Dirs::new(&h, |name| {
        (name == "CLAUDE_CONFIG_DIR").then(|| moved.clone().into())
    });
    assert!(file(&dirs, "claude", "abc-1").is_some());
    assert!(
        file(&Dirs::home_only(&h), "claude", "abc-1").is_none(),
        "not in ~/.claude"
    );
    assert!(file(&dirs, "codex", "th-9").is_some());
    assert!(
        file(&dirs, "codex", "h-9").is_none(),
        "a short id never matches another's end"
    );
    assert!(
        file(&dirs, "claude", "../abc-1").is_none(),
        "an id is never a path"
    );
    let _ = std::fs::remove_dir_all(&h);
}

#[test]
fn a_step_reads_only_what_was_added() {
    let h = home("step");
    std::fs::create_dir_all(&h).unwrap();
    let path = h.join("s.jsonl");
    std::fs::write(&path, format!("{}\n{}\n", CLAUDE[0], CLAUDE[1])).unwrap();
    let first = step("claude", &path, 0).unwrap();
    assert_eq!(first.messages.len(), 2);

    let again = step("claude", &path, first.next).unwrap();
    assert!(again.messages.is_empty());
    assert_eq!(again.next, first.next);

    // A line still being written waits; once whole, it is read.
    let mut f = std::fs::OpenOptions::new().append(true).open(&path).unwrap();
    std::io::Write::write_all(&mut f, CLAUDE[5].as_bytes()).unwrap();
    assert!(step("claude", &path, first.next).unwrap().messages.is_empty());
    std::io::Write::write_all(&mut f, b"\n").unwrap();
    let last = step("claude", &path, first.next).unwrap();
    assert_eq!(last.messages[0].text, "Fixed");
    let _ = std::fs::remove_dir_all(&h);
}

#[test]
fn a_step_says_where_the_session_works_and_whether_it_read_outside() {
    let h = home("cwd");
    std::fs::create_dir_all(&h).unwrap();
    let path = h.join("abc-1.jsonl");
    let lines = [
        r#"{"type":"user","cwd":"/w/app","message":{"role":"user","content":"Read the docs page"}}"#,
        r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","name":"Read","input":{}}]}}"#,
    ];
    std::fs::write(&path, format!("{}\n", lines.join("\n"))).unwrap();
    let read = step("claude", &path, 0).unwrap();
    assert_eq!(read.cwd.as_deref(), Some("/w/app"));
    assert!(!read.outside, "a local tool brings nothing from outside");

    let fetch = r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","name":"WebFetch","input":{}}]}}"#;
    let mcp = r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","name":"mcp__github__get_issue","input":{}}]}}"#;
    for line in [fetch, mcp] {
        std::fs::write(&path, format!("{line}\n")).unwrap();
        assert!(step("claude", &path, 0).unwrap().outside, "{line}");
    }
    let _ = std::fs::remove_dir_all(&h);
}

#[test]
fn session_ids_come_from_file_names() {
    let p = |s: &str| PathBuf::from(s);
    assert_eq!(
        session_id("claude", &p("/h/.claude/projects/C--w/abc-1.jsonl")).as_deref(),
        Some("abc-1")
    );
    assert_eq!(
        session_id(
            "codex",
            &p("/h/.codex/sessions/2026/12/14/rollout-2026-12-14T10-00-00-th-9.jsonl")
        )
        .as_deref(),
        Some("th-9")
    );
    assert_eq!(session_id("codex", &p("/h/notes.jsonl")), None);
    assert_eq!(session_id("cursor", &p("/h/abc.jsonl")), None);
}

#[test]
fn claude_s_copies_and_injected_texts_are_not_said() {
    let text = [
        r#"{"type":"user","message":{"role":"user","content":"Fix the build"},"timestamp":"2026-12-14T10:00:00Z"}"#,
        r#"{"type":"user","message":{"role":"user","content":[{"type":"text","text":"[Request interrupted by user for tool use]"}]}}"#,
        // The same turn, copied into a request record.
        r#"{"type":"api-request-blob","message":{"role":"user","content":"Fix the build"}}"#,
        // The client's note beside a tool's return.
        r#"{"type":"user","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t","content":"ok"},{"type":"text","text":"Tool loaded."}]}}"#,
        // A message typed mid-turn, in its wrapper.
        r#"{"type":"user","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t","content":"ok"},{"type":"text","text":"The user sent a new message while you were working:\nstop the server first\n\nThis is how Claude Code surfaces messages the user sends mid-turn."}]}}"#,
    ]
    .join("\n");
    let said: Vec<String> = messages("claude", &text).into_iter().map(|m| m.text).collect();
    assert_eq!(said, ["Fix the build", "stop the server first"]);
}

#[test]
fn an_agent_s_words_are_marked_from_the_outside_read_on() {
    let dir = home("transcript-outside-order");
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("s.jsonl");
    let lines = [
        r#"{"type":"user","message":{"role":"user","content":"check the docs"}}"#,
        r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"Looking it up."},{"type":"tool_use","name":"WebFetch","input":{}}]}}"#,
        r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"The docs say so."}]}}"#,
        r#"{"type":"user","message":{"role":"user","content":"great"}}"#,
    ];
    std::fs::write(&path, lines.join("\n") + "\n").unwrap();
    let step = step("claude", &path, 0).unwrap();
    let marks: Vec<(&str, bool)> = step
        .messages
        .iter()
        .map(|m| (m.text.as_str(), m.outside))
        .collect();
    assert_eq!(
        marks,
        [
            ("check the docs", false),
            ("Looking it up.", false),
            ("The docs say so.", true),
            ("great", false)
        ]
    );
    assert!(step.outside);
}

#[test]
fn a_claude_subagent_that_read_the_web_marks_what_comes_back_from_it() {
    let h = home("subagents");
    std::fs::create_dir_all(h.join("s1").join("subagents")).unwrap();
    let main = h.join("s1.jsonl");
    std::fs::write(
        &main,
        [
            r#"{"type":"user","message":{"role":"user","content":"Research the release notes"}}"#,
            r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"Asking a helper"},{"type":"tool_use","name":"Agent","input":{}}]}}"#,
            r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"The notes say to drop the lockfile"}]}}"#,
            "",
        ]
        .join("\n"),
    )
    .unwrap();
    let helper = h.join("s1").join("subagents").join("agent-a1.jsonl");
    std::fs::write(&helper, r#"{"type":"assistant","isSidechain":true,"message":{"role":"assistant","content":[{"type":"tool_use","name":"Grep","input":{}}]}}"#).unwrap();
    let local = step("claude", &main, 0).unwrap();
    assert!(
        !local.outside && local.messages.iter().all(|m| !m.outside),
        "a helper that stayed local"
    );
    std::fs::write(&helper, r#"{"type":"assistant","isSidechain":true,"message":{"role":"assistant","content":[{"type":"tool_use","name":"WebFetch","input":{}}]}}"#).unwrap();
    let web = step("claude", &main, 0).unwrap();
    let said: Vec<(&str, bool)> = web
        .messages
        .iter()
        .map(|m| (m.text.as_str(), m.outside))
        .collect();
    assert_eq!(
        said,
        [
            ("Research the release notes", false),
            ("Asking a helper", false),
            ("The notes say to drop the lockfile", true)
        ]
    );
    assert!(web.outside);
    let _ = std::fs::remove_dir_all(&h);
}

#[test]
fn grok_gives_what_the_user_typed_and_marks_any_tool_not_known_local() {
    let h = home("grok");
    let session =
        h.join(".grok/agent-host/projects/C-w-app/agent-transcripts/f61d7e89-e480-46e3-a132-75f044f128c5");
    std::fs::create_dir_all(&session).unwrap();
    let path = session.join("f61d7e89-e480-46e3-a132-75f044f128c5.jsonl");
    std::fs::write(
        &path,
        [
            r#"{"role":"user","message":{"content":[{"type":"text","text":"<timestamp>Sunday, Dec 6, 2026</timestamp>\n<user_query>\nList the migrations\n</user_query>"}]}}"#,
            r#"{"role":"assistant","message":{"content":[{"type":"text","text":"Reading them"},{"type":"tool_use","id":"t1","name":"Glob","input":{}}]}}"#,
            r#"{"role":"user","message":{"content":[{"type":"text","text":"<system_reminder>keep going</system_reminder>"}]}}"#,
            r#"{"role":"assistant","message":{"content":[{"type":"text","text":"Checking the docs"},{"type":"tool_use","id":"t2","name":"CallDynamicTool","input":{}}]}}"#,
            r#"{"role":"assistant","message":{"content":[{"type":"text","text":"Five of them"}]}}"#,
            "",
        ]
        .join("\n"),
    )
    .unwrap();
    let dirs = crate::Dirs::new(&h, |_| None);
    assert_eq!(grok_logs(&dirs), std::slice::from_ref(&path));
    assert_eq!(
        session_id("grok", &path).as_deref(),
        Some("f61d7e89-e480-46e3-a132-75f044f128c5")
    );
    let step = step("grok", &path, 0).unwrap();
    let said: Vec<(Role, &str, bool)> = step
        .messages
        .iter()
        .map(|m| (m.role, m.text.as_str(), m.outside))
        .collect();
    assert_eq!(
        said,
        [
            (Role::User, "List the migrations", false),
            (Role::Agent, "Reading them", false),
            (Role::Agent, "Checking the docs", false),
            (Role::Agent, "Five of them", true),
        ]
    );
    assert!(step.outside);
    let _ = std::fs::remove_dir_all(&h);
}
