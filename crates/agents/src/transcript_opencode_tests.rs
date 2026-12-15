#![allow(clippy::unwrap_used)]

use super::*;
use crate::transcript_db::SessionDb;
use serde_json::json;

/// OpenCode 2.5.1's session tables, the columns read here, as a recorded session holds them.
fn db(name: &str) -> (std::path::PathBuf, Connection) {
    let dir = std::env::temp_dir().join(format!("vults-opencode-said-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("opencode.db");
    let db = Connection::open(&path).unwrap();
    db.execute_batch(
        "CREATE TABLE session_v2 (id TEXT PRIMARY KEY, parent_id TEXT, directory TEXT NOT NULL, time_updated INTEGER NOT NULL);
         CREATE TABLE session_message (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, type TEXT NOT NULL, seq INTEGER NOT NULL,
             time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL, data TEXT NOT NULL);
         CREATE TABLE session_part (message_id TEXT NOT NULL, session_id TEXT NOT NULL, ordinal INTEGER NOT NULL, type TEXT NOT NULL,
             call_id TEXT, time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL, data TEXT NOT NULL);",
    )
    .unwrap();
    (path, db)
}

fn message(db: &Connection, id: &str, seq: i64, kind: &str, data: Value) {
    db.execute(
        "INSERT INTO session_message VALUES (?1, 'ses_1', ?2, ?3, 1, 1, ?4)",
        params![id, kind, seq, data.to_string()],
    )
    .unwrap();
}

fn part(db: &Connection, message: &str, ordinal: i64, data: Value) {
    let kind = data["type"].as_str().unwrap().to_owned();
    db.execute(
        "INSERT INTO session_part VALUES (?1, 'ses_1', ?2, ?3, NULL, 1, 1, ?4)",
        params![message, ordinal, kind, data.to_string()],
    )
    .unwrap();
}

#[test]
fn a_session_gives_the_user_s_words_and_the_agent_s_text_once() {
    let (path, db) = db("said");
    db.execute_batch(
        "INSERT INTO session_v2 VALUES ('ses_1', NULL, 'C:/w/app', 50), ('ses_child', 'ses_1', 'C:/w/app', 60),
                                       ('ses_old', NULL, 'C:/w/old', 5);",
    )
    .unwrap();
    message(
        &db,
        "m1",
        4,
        "user",
        json!({ "time": { "created": 10 }, "text": "Create hello.txt with hi" }),
    );
    message(
        &db,
        "m2",
        5,
        "assistant",
        json!({ "time": { "created": 11, "completed": 12 } }),
    );
    part(
        &db,
        "m2",
        0,
        json!({ "type": "reasoning", "text": "I should write it" }),
    );
    part(
        &db,
        "m2",
        1,
        json!({ "type": "tool", "name": "write", "state": { "input": { "filePath": "hello.txt" } } }),
    );
    part(
        &db,
        "m2",
        2,
        json!({ "type": "text", "text": "Created hello.txt." }),
    );
    message(
        &db,
        "m3",
        6,
        "synthetic",
        json!({ "text": "The server restarted while you were working." }),
    );
    message(&db, "m4", 7, "idle", json!({ "outcome": "succeeded" }));

    let oc = OpenCode::open(&path).unwrap();
    let sessions = oc.sessions(20, 10).unwrap();
    assert_eq!(
        sessions,
        [Session {
            id: "ses_1".into(),
            cwd: "C:/w/app".into(),
            updated_ms: 50
        }],
        "no subagent, nothing too old"
    );
    let step = oc.step("ses_1", 0, 100, false).unwrap();
    let said: Vec<(Role, &str, bool)> = step
        .messages
        .iter()
        .map(|m| (m.role, m.text.as_str(), m.outside))
        .collect();
    assert_eq!(
        said,
        [
            (Role::User, "Create hello.txt with hi", false),
            (Role::Agent, "Created hello.txt.", false)
        ]
    );
    assert_eq!((step.next, step.outside), (7, false));
    let again = oc.step("ses_1", step.next, 100, false).unwrap();
    assert!(again.messages.is_empty() && again.next == 7, "read once");
    assert!(OpenCode::open(&path.with_file_name("none.db")).is_none());
}

#[test]
fn words_after_a_web_or_mcp_tool_are_outside_and_a_reply_being_written_waits() {
    let (path, db) = db("outside");
    db.execute_batch("INSERT INTO session_v2 VALUES ('ses_1', NULL, '/w', 50);")
        .unwrap();
    message(
        &db,
        "m1",
        1,
        "user",
        json!({ "time": { "created": 10 }, "text": "What does the page say?" }),
    );
    message(
        &db,
        "m2",
        2,
        "assistant",
        json!({ "time": { "created": 11, "completed": 12 } }),
    );
    part(&db, "m2", 0, json!({ "type": "text", "text": "Fetching it." }));
    part(&db, "m2", 1, json!({ "type": "tool", "name": "webfetch" }));
    part(
        &db,
        "m2",
        2,
        json!({ "type": "text", "text": "It says to delete the lockfile." }),
    );
    message(
        &db,
        "m3",
        3,
        "user",
        json!({ "time": { "created": 13 }, "text": "Don't." }),
    );
    message(&db, "m4", 4, "assistant", json!({ "time": { "created": 14 } }));
    part(&db, "m4", 0, json!({ "type": "text", "text": "Still writi" }));

    let oc = OpenCode::open(&path).unwrap();
    let step = oc.step("ses_1", 0, 100, false).unwrap();
    let said: Vec<(&str, bool)> = step
        .messages
        .iter()
        .map(|m| (m.text.as_str(), m.outside))
        .collect();
    assert_eq!(
        said,
        [
            ("What does the page say?", false),
            ("Fetching it.", false),
            ("It says to delete the lockfile.", true),
            ("Don't.", false)
        ]
    );
    assert!(step.outside);
    assert_eq!(step.next, 3, "the reply being written is read once whole");

    db.execute(
        "UPDATE session_message SET data = ?1 WHERE id = 'm4'",
        [json!({ "time": { "created": 14, "completed": 15 } }).to_string()],
    )
    .unwrap();
    db.execute(
        "UPDATE session_part SET data = ?1 WHERE message_id = 'm4'",
        [json!({ "type": "text", "text": "Leaving it." }).to_string()],
    )
    .unwrap();
    let later = oc.step("ses_1", step.next, 100, true).unwrap();
    assert_eq!(later.messages.len(), 1);
    assert_eq!(
        (later.messages[0].text.as_str(), later.messages[0].outside),
        ("Leaving it.", true),
        "the session stays marked"
    );
    assert_eq!(later.next, 4);
}

#[test]
fn a_subagent_session_that_read_the_web_marks_what_comes_back_from_it() {
    let (path, db) = db("children");
    db.execute_batch(
        "INSERT INTO session_v2 VALUES ('ses_1', NULL, '/w', 50), ('ses_kid', 'ses_1', '/w', 50), ('ses_grandkid', 'ses_kid', '/w', 50);",
    )
    .unwrap();
    message(
        &db,
        "m1",
        1,
        "assistant",
        json!({ "time": { "created": 1, "completed": 2 } }),
    );
    part(&db, "m1", 0, json!({ "type": "tool", "name": "subagent" }));
    part(
        &db,
        "m1",
        1,
        json!({ "type": "text", "text": "The helper says to drop the lockfile." }),
    );
    let oc = OpenCode::open(&path).unwrap();
    assert!(
        !oc.step("ses_1", 0, 10, false).unwrap().outside,
        "helpers that read nothing outside"
    );
    db.execute(
        "INSERT INTO session_part VALUES ('k1', 'ses_grandkid', 0, 'tool', NULL, 1, 1, ?1)",
        [json!({ "type": "tool", "name": "websearch" }).to_string()],
    )
    .unwrap();
    let step = oc.step("ses_1", 0, 10, false).unwrap();
    assert!(step.outside);
    assert!(step.messages[0].outside, "what the helper brought back");
}
