use super::*;
use serde_json::json;
use vults_core::SessionKey;
use vults_protocol::AgentKind;

fn temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vults-agy-local-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn reads_transcript_metrics_and_rejects_traversal() {
    let root = temp_dir("transcript");
    let conv = "conv-123_abc";
    let logs = root
        .join(".gemini/antigravity-cli/brain")
        .join(conv)
        .join(".system_generated/logs");
    std::fs::create_dir_all(&logs).unwrap();
    let l1 = json!({"step_index":0,"type":"SYSTEM_MESSAGE","created_at":"2026-12-04T14:00:00Z"}).to_string();
    let l2 = json!({"step_index":1,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T14:00:10Z","model":"gemini-4-hydrogen-tiered-high","input_tokens":100_000,"output_tokens":250,"cache_read_tokens":50_000}).to_string();
    let l3 = json!({"step_index":2,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T14:01:30.500Z","model":"claude-sonnet-4-5","input_tokens":50_000,"output_tokens":400,"cache_read_tokens":10_000}).to_string();
    std::fs::write(logs.join("transcript.jsonl"), format!("{l1}\n{l2}\n{l3}\n")).unwrap();

    let dirs = Dirs::home_only(&root);
    let snap = read_metrics(&dirs, &format!("antigravity/{conv}"), None).unwrap();
    assert_eq!(snap.info.model.as_deref(), Some("claude-sonnet-4-5"));
    assert_eq!(
        (
            snap.context_tokens,
            snap.info.input_tokens,
            snap.info.output_tokens,
            snap.info.cached_tokens
        ),
        (Some(60_000), Some(150_000), Some(650), Some(60_000))
    );
    assert_eq!(
        (snap.elapsed_ms, snap.context_percent, snap.session_closed),
        (Some(90_500), Some(30.0), false)
    );
    assert!(read_metrics(&dirs, "antigravity/../secret", None).is_none());
    assert!(read_metrics(&dirs, "antigravity/missing", None).is_none());

    let key = SessionKey {
        machine: vults_core::MachineId::local(),
        agent: AgentKind::Other,
        session_id: format!("antigravity/{conv}"),
    };
    assert!(crate::metrics::readable(&key));
    let reports = crate::metrics::Reader::default().read(&dirs, &root, std::slice::from_ref(&key));
    assert_eq!(reports.len(), 1);
    assert_eq!(reports[0].1.context_tokens, Some(60_000));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn tail_read_bounds_huge_files_and_oversized_lines() {
    let root = temp_dir("tail");
    let conv = "big-conv";
    let logs = root
        .join(".gemini/antigravity-cli/brain")
        .join(conv)
        .join(".system_generated/logs");
    std::fs::create_dir_all(&logs).unwrap();
    let first =
        json!({"step_index":0,"type":"SYSTEM_MESSAGE","created_at":"2026-12-04T10:00:00Z"}).to_string();
    let filler = json!({"step_index":1,"type":"GENERIC","content":"x".repeat(4096)}).to_string();
    let huge = json!({"step_index":2,"type":"GENERIC","content":"y".repeat(600 * 1024)}).to_string();
    let last = json!({"step_index":3,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T10:05:00Z","model":"gemini-4-neon","input_tokens":250_000,"output_tokens":12,"cache_read_tokens":0}).to_string();
    let body = format!("{first}\n{}{huge}\n{last}\n", format!("{filler}\n").repeat(160));
    std::fs::write(logs.join("transcript.jsonl"), body).unwrap();

    let snap = read_metrics(&Dirs::home_only(&root), conv, None).unwrap();
    assert_eq!(snap.info.model.as_deref(), Some("gemini-4-neon"));
    assert_eq!(
        (snap.context_tokens, snap.context_percent, snap.elapsed_ms),
        (Some(250_000), Some(25.0), Some(300_000))
    );
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn estimates_cumulative_cost_and_total_context_across_turns() {
    let root = temp_dir("cost");
    let conv = "cost-conv";
    let logs = root
        .join(".gemini/antigravity-cli/brain")
        .join(conv)
        .join(".system_generated/logs");
    std::fs::create_dir_all(&logs).unwrap();
    let t1 = json!({"step_index":1,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T14:00:00Z","model":"Gemini 3.1 Pro","input_tokens":100_000,"output_tokens":1_000,"cache_read_tokens":0}).to_string();
    let t2 = json!({"step_index":2,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T14:01:00Z","model":"Gemini 4 Neon (Medium)","input_tokens":40_000,"output_tokens":2_000,"cache_read_tokens":300_000}).to_string();
    let t3 = json!({"step_index":3,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T14:02:00Z","model":"Claude Opus 4.6","input_tokens":10_000,"output_tokens":500,"cache_read_tokens":50_000}).to_string();
    let t4_zero = json!({"step_index":4,"type":"PLANNER_RESPONSE","created_at":"2026-12-04T14:03:00Z","input_tokens":0,"output_tokens":0,"cache_read_tokens":0}).to_string();
    std::fs::write(
        logs.join("transcript.jsonl"),
        format!("{t1}\n{t2}\n{t3}\n{t4_zero}\n"),
    )
    .unwrap();

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs() as i64;
    let catalog = Catalog::from_models_dev(
        &json!({
            "google": {"models": {"gemini-3.1-pro-preview": {"cost": {"input": 2.0, "output": 12.0, "cache_read": 0.2}}}},
            "anthropic": {"models": {"claude-opus-4-6": {"cost": {"input": 5.0, "output": 25.0, "cache_read": 0.5}}}}
        }),
        now,
        None,
    )
    .unwrap();

    let dirs = Dirs::home_only(&root);
    let snap = read_metrics(&dirs, &format!("antigravity/{conv}"), Some(&catalog)).unwrap();
    // Context comes from latest non-zero turn (t3: 10k + 50k = 60k), not overwritten by t4_zero.
    assert_eq!(snap.context_tokens, Some(10_000 + 50_000));
    assert_eq!(snap.context_percent, Some(30.0));
    assert_eq!(snap.info.input_tokens, Some(150_000));
    assert_eq!(snap.info.output_tokens, Some(3_500));
    assert_eq!(snap.info.cached_tokens, Some(350_000));
    assert!(snap.cost_estimated);
    assert_eq!(snap.price_checked_at, Some(now));
    assert_eq!(snap.info.cost_source, Some(CostSource::Catalog));
    // t1 (Gemini 3.1 Pro via catalog): 100k*2 + 1k*12 = 0.212
    // t2 (Gemini 4 Neon fallback >200k): 40k*4 + 2k*18 + 300k*0.4 = 0.316
    // t3 (Claude Opus 4.6 via catalog): 10k*5 + 500*25 + 50k*0.5 = 0.0875
    let expected = 0.212 + 0.316 + 0.0875;
    assert!((snap.estimated_cost_usd.unwrap() - expected).abs() < 1e-12);

    let mut reader = crate::metrics::Reader::default();
    reader.set_prices(Some(std::sync::Arc::new(catalog)));
    let key = SessionKey {
        machine: vults_core::MachineId::local(),
        agent: AgentKind::Other,
        session_id: format!("antigravity/{conv}"),
    };
    let reports = reader.read(&dirs, &root, std::slice::from_ref(&key));
    assert_eq!(reports.len(), 1);
    assert!((reports[0].1.estimated_cost_usd.unwrap() - expected).abs() < 1e-12);

    // Zero-token transcript never emits context_tokens or context_percent = 0.0.
    let zero_logs = root.join(".gemini/antigravity-cli/brain/zero-conv/.system_generated/logs");
    std::fs::create_dir_all(&zero_logs).unwrap();
    std::fs::write(zero_logs.join("transcript.jsonl"), format!("{t4_zero}\n")).unwrap();
    let zero_snap = read_metrics(&dirs, "antigravity/zero-conv", None).unwrap();
    assert_eq!(
        (zero_snap.context_tokens, zero_snap.context_percent),
        (None, None)
    );

    let _ = std::fs::remove_dir_all(&root);
}

#[cfg(feature = "sqlite")]
#[test]
fn reads_sqlite_summary_and_active_subagents() {
    let root = temp_dir("sqlite");
    let agy = root.join(".gemini/antigravity-cli");
    let sub_dir = agy.join("brain/parent-1/.system_generated/subagents");
    std::fs::create_dir_all(&sub_dir).unwrap();
    let db = rusqlite::Connection::open(agy.join("conversation_summaries.db")).unwrap();
    db.execute_batch(
        "CREATE TABLE conversation_summaries (conversation_id TEXT PRIMARY KEY, title TEXT, step_count INTEGER, status TEXT, killed NUMERIC, last_modified_time DATETIME, parent_conversation_id TEXT);
        INSERT INTO conversation_summaries VALUES
            ('parent-1', 'Main task', 12, 'CASCADE_RUN_STATUS_RUNNING', 0, '2026-12-04 12:10:00+00:00', ''),
            ('child-db', 'Child running', 3, 'CASCADE_RUN_STATUS_RUNNING', 0, '2026-12-04 12:09:00+00:00', 'parent-1'),
            ('child-dead', 'Child killed', 2, 'CASCADE_RUN_STATUS_RUNNING', 1, '2026-12-04 12:09:00+00:00', 'parent-1'),
            ('child-idle', 'Child idle', 4, 'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-04 12:09:00+00:00', 'parent-1');",
    ).unwrap();
    drop(db);
    std::fs::write(
        sub_dir.join("child-json.json"),
        json!({"conversationId":"child-json","state":"SUBAGENT_STATE_ALIVE"}).to_string(),
    )
    .unwrap();
    std::fs::write(
        sub_dir.join("child-killed.json"),
        json!({"conversationId":"child-killed","state":"SUBAGENT_STATE_KILLED"}).to_string(),
    )
    .unwrap();

    let summary = read_summary(&root, "antigravity/parent-1").unwrap();
    assert_eq!(
        (summary.title.as_str(), summary.step_count, summary.killed),
        ("Main task", 12, false)
    );
    assert_eq!(
        active_subagents(&root, "parent-1"),
        vec!["child-db", "child-json"]
    );

    let logs = agy.join("brain/child-dead/.system_generated/logs");
    std::fs::create_dir_all(&logs).unwrap();
    std::fs::write(
        logs.join("transcript.jsonl"),
        json!({"created_at":"2026-12-04T12:05:00Z"}).to_string() + "\n",
    )
    .unwrap();
    let snap = read_metrics(&Dirs::home_only(&root), "antigravity/child-dead", None).unwrap();
    assert!(snap.session_closed);
    assert_eq!(snap.elapsed_ms, Some(240_000));
    let _ = std::fs::remove_dir_all(&root);
}
