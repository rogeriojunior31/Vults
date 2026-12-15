#![allow(clippy::unwrap_used)]

use super::*;
use crate::transcript_db::SessionDb;

/// Hermes 0.22.5's tables, the columns read here.
fn db(name: &str) -> (PathBuf, Connection) {
    let dir = std::env::temp_dir().join(format!("vults-hermes-said-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("state.db");
    let db = Connection::open(&path).unwrap();
    db.execute_batch(
        "CREATE TABLE sessions (id TEXT PRIMARY KEY, parent_session_id TEXT, cwd TEXT, started_at REAL NOT NULL, last_activity_at REAL);
         CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT,
             tool_name TEXT, timestamp REAL NOT NULL, active INTEGER, display_kind TEXT);",
    )
    .unwrap();
    (path, db)
}

fn said(db: &Connection, session: &str, role: &str, content: &str, tool: Option<&str>) {
    db.execute(
        "INSERT INTO messages (session_id, role, content, tool_name, timestamp, active) VALUES (?1, ?2, ?3, ?4, 1.5, 1)",
        params![session, role, content, tool],
    )
    .unwrap();
}

#[test]
fn a_session_gives_the_user_s_words_and_the_agent_s_replies_once() {
    let (path, db) = db("said");
    db.execute_batch(
        "INSERT INTO sessions VALUES ('local-1', NULL, 'C:\\Users\\me', 100.0, 200.0), ('kid', 'local-1', 'C:\\Users\\me', 100.0, 300.0),
                                    ('old', NULL, '/w', 1.0, 2.0);",
    )
    .unwrap();
    said(
        &db,
        "local-1",
        "user",
        "[System note: first-run onboarding]",
        None,
    );
    said(&db, "local-1", "user", "Tidy my downloads folder", None);
    said(&db, "local-1", "assistant", "", None);
    said(&db, "local-1", "tool", "a.zip b.zip", Some("terminal"));
    said(&db, "local-1", "assistant", "Moved the zips to Archive.", None);
    db.execute(
        "INSERT INTO messages (session_id, role, content, timestamp, active) VALUES ('local-1', 'assistant', 'A rewound reply', 2.0, 0)",
        [],
    )
    .unwrap();

    let h = Hermes::open(&path).unwrap();
    let sessions = h.sessions(150_000, 10).unwrap();
    assert_eq!(
        sessions,
        [Session {
            id: "local-1".into(),
            cwd: "C:\\Users\\me".into(),
            updated_ms: 200_000
        }],
        "no delegated session, nothing too old"
    );
    let step = h.step("local-1", 0, 100, false).unwrap();
    let got: Vec<(Role, &str, bool)> = step
        .messages
        .iter()
        .map(|m| (m.role, m.text.as_str(), m.outside))
        .collect();
    assert_eq!(
        got,
        [
            (Role::User, "Tidy my downloads folder", false),
            (Role::Agent, "Moved the zips to Archive.", false)
        ]
    );
    assert_eq!(step.messages[0].ms, Some(1_500));
    assert_eq!(step.next, 6);
    assert!(
        h.step("local-1", step.next, 100, false)
            .unwrap()
            .messages
            .is_empty(),
        "read once"
    );
}

#[test]
fn words_after_the_web_or_a_delegate_that_read_it_are_outside() {
    let (path, db) = db("outside");
    db.execute_batch(
        "INSERT INTO sessions VALUES ('local-1', NULL, '/w', 1.0, 2.0), ('kid', 'local-1', '/w', 1.0, 2.0);",
    )
    .unwrap();
    said(&db, "local-1", "user", "What changed in the release?", None);
    said(&db, "local-1", "tool", "{}", Some("delegate_task"));
    said(&db, "local-1", "assistant", "The helper found nothing new.", None);
    let h = Hermes::open(&path).unwrap();
    assert!(
        !h.step("local-1", 0, 100, false).unwrap().outside,
        "a helper that stayed local"
    );
    said(&db, "kid", "tool", "<html>", Some("web_extract"));
    let step = h.step("local-1", 0, 100, false).unwrap();
    assert!(step.outside);
    assert_eq!(
        (step.messages[1].text.as_str(), step.messages[1].outside),
        ("The helper found nothing new.", true)
    );
    assert!(!step.messages[0].outside, "the user's own words never are");
}
