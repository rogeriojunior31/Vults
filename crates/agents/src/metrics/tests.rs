use super::*;

/// NTFS hands a file made again under the same name its old creation time: only its index
/// on the volume tells the two apart.
#[cfg(windows)]
#[test]
fn a_log_made_again_under_its_name_is_another_file() {
    let path = std::env::temp_dir().join(format!("vults-stamp-{}.jsonl", std::process::id()));
    std::fs::write(
        &path, b"{}
",
    )
    .unwrap();
    let first = Stamp::of(&File::open(&path).unwrap()).unwrap();
    std::fs::remove_file(&path).unwrap();
    std::fs::write(
        &path, b"{}
",
    )
    .unwrap();
    let second = Stamp::of(&File::open(&path).unwrap()).unwrap();
    assert!(first.identity.is_some());
    assert!(!first.same_file(&second));
    assert!(second.same_file(&Stamp::of(&File::open(&path).unwrap()).unwrap()));
    std::fs::remove_file(&path).unwrap();
}
use serde_json::json;

fn key(agent: AgentKind, id: &str) -> SessionKey {
    SessionKey {
        machine: vults_core::MachineId::local(),
        agent,
        session_id: id.into(),
    }
}

#[test]
fn event_metrics_preserve_native_units_and_explicit_context_resets() {
    let native = Snapshot::antigravity(
        &json!({"cost":{"total_usd":0.0042,"total_cost_usd":99},"model":{"id":"native-model"},"context_window":{"used_percentage":50,"current_usage":{"input_tokens":3,"cache_read_input_tokens":2,"cache_creation_input_tokens":1}}}),
    );
    assert_eq!(native.cost_usd, Some(0.0042));
    assert_eq!(native.info.cost_source, Some(CostSource::AgentEstimate));
    assert_eq!(native.context_tokens, Some(6));
    assert_eq!(native.elapsed_ms, None);
    let cursor = Snapshot::cursor(&json!({"context_tokens":100,"context_usage_percent":50})).unwrap();
    assert_eq!(cursor.context_percent, Some(50.0));
    assert!(cursor.partial);
    assert_eq!(cursor.cost_usd, None);
    assert!(Snapshot::cursor(&json!({"context_tokens":-1,"context_usage_percent":101})).is_none());
    let reset = Snapshot::claude(&json!({"context_window":{"current_usage":null}}));
    assert!(reset.reset_context);
    let usage = Snapshot::claude(
        &json!({"context_window":{"total_input_tokens":999,"total_output_tokens":111,"current_usage":{"input_tokens":10}}}),
    );
    assert_eq!(
        usage.info.input_tokens, None,
        "Claude status-line context totals are not cumulative session consumption"
    );
}

#[test]
fn codex_cost_uses_deltas_once_and_running_time_follows_native_turns() {
    let prices = Catalog::from_models_dev(
        &json!({"vendor":{"models":{"unit":{"cost":{"input":2,"output":10,"cache_read":0.1}}}}}),
        1000,
        None,
    )
    .unwrap();
    let mut totals = CodexTotals::default();
    totals.record(
        &json!({"type":"session_meta","payload":{"model_provider":"vendor"}}),
        Some(&prices),
    );
    totals.record(
        &json!({"type":"turn_context","payload":{"model":"unit"}}),
        Some(&prices),
    );
    let sample = |input, output, cached| {
        json!({"type":"event_msg","payload":{"type":"token_count","info":{
        "total_token_usage":{"input_tokens":input,"output_tokens":output,"cached_input_tokens":cached},
        "last_token_usage":{"input_tokens":100,"output_tokens":20,"cached_input_tokens":50}}}})
    };
    totals.record(&sample(100, 20, 50), Some(&prices));
    let first = totals.cost;
    totals.record(&sample(100, 20, 50), Some(&prices));
    assert_eq!(
        totals.cost, first,
        "Repeated cumulative snapshots do not charge twice"
    );
    totals.record(&sample(200, 40, 100), Some(&prices));
    assert!((totals.cost - 0.00061).abs() < 1e-12);
    assert!(totals.priced);
    let event = |kind, id, start, duration| json!({"type":"event_msg","payload":{"type":kind,"turn_id":id,"started_at":start,"duration_ms":duration}});
    totals.record(
        &event("task_started", json!("one"), json!(1000), json!(null)),
        None,
    );
    assert_eq!(totals.elapsed(1_005_000), Some(5000));
    totals.record(
        &event("task_complete", json!("one"), json!(1000), json!(12000)),
        None,
    );
    totals.record(
        &event("task_complete", json!("one"), json!(1000), json!(12000)),
        None,
    );
    totals.record(
        &event("task_started", json!("two"), json!(1020), json!(null)),
        None,
    );
    assert_eq!(totals.elapsed(1_030_000), Some(22000));
    totals.record(
        &event("turn_aborted", json!(null), json!(1020), json!(15000)),
        None,
    );
    assert_eq!(totals.elapsed(5_000_000), Some(27000));
    totals.record(
        &event("task_started", json!("three"), json!(1040), json!(null)),
        None,
    );
    totals.record(
        &json!({"timestamp":"1970-01-01T00:17:25Z","type":"event_msg",
        "payload":{"type":"turn_aborted","turn_id":"three"}}),
        None,
    );
    assert_eq!(
        totals.elapsed(9_000_000),
        Some(32000),
        "An abort timestamp ends the active timer"
    );
}

#[test]
fn qwen_native_ledger_is_session_scoped_incremental_and_prices_only_known_models() {
    let root = std::env::temp_dir().join(format!("vults-qwen-ledger-{}", std::process::id()));
    let usage = root.join(".qwen/usage");
    std::fs::create_dir_all(&usage).unwrap();
    let file = usage.join("token-usage-2026-10.jsonl");
    let line = |id: &str, sid: &str, input| {
        json!({"schemaVersion":1,"id":id,"sessionId":sid,"source":"main","model":"unit","authType":"openai","inputTokens":input,"outputTokens":10,"cachedTokens":20,"thoughtsTokens":2,"apiDurationMs":1250}).to_string()+"\n"
    };
    std::fs::write(
        &file,
        line("a", "mine", 100) + &line("a", "mine", 100) + &line("b", "other", 900),
    )
    .unwrap();
    let mut reader = Reader::default();
    reader.set_prices(Some(Arc::new(
        Catalog::from_models_dev(
            &json!({"vendor":{"models":{"unit":{"cost":{"input":2,"output":10,"cache_read":0.1}}}}}),
            epoch(),
            None,
        )
        .unwrap(),
    )));
    let dirs = crate::Dirs::home_only(&root);
    let keys = [key(AgentKind::Qwen, "mine")];
    let first = reader.read(&dirs, &root, &keys).pop().unwrap().1;
    assert_eq!(first.elapsed_ms, Some(1250));
    assert_eq!(first.context_tokens, Some(100));
    assert_eq!(first.info.input_tokens, Some(100));
    assert_eq!(first.info.output_tokens, Some(12));
    assert_eq!(first.info.price_provider.as_deref(), Some("vendor"));
    assert!((first.estimated_cost_usd.unwrap() - 0.000282).abs() < 1e-12);
    assert_eq!(
        reader.read(&dirs, &root, &keys)[0].1,
        first,
        "Polling must not add a completed response twice"
    );
    use std::io::Write;
    File::options()
        .append(true)
        .open(&file)
        .unwrap()
        .write_all(line("c", "mine", 200).as_bytes())
        .unwrap();
    let next = reader.read(&dirs, &root, &keys).pop().unwrap().1;
    assert_eq!(next.elapsed_ms, Some(2500));
    assert_eq!(next.info.input_tokens, Some(300));
    assert_eq!(next.context_tokens, Some(200));
    let worker=json!({"schemaVersion":1,"id":"worker","sessionId":"mine","source":"reviewer","model":"unit","inputTokens":900,"outputTokens":10,"cachedTokens":0,"thoughtsTokens":0,"apiDurationMs":10}).to_string()+"\n";
    File::options()
        .append(true)
        .open(&file)
        .unwrap()
        .write_all(worker.as_bytes())
        .unwrap();
    let parallel = reader.read(&dirs, &root, &keys).pop().unwrap().1;
    assert_eq!(
        parallel.context_tokens,
        Some(200),
        "A subagent must not replace the main agent context"
    );
    assert_eq!(
        parallel.info.input_tokens,
        Some(1200),
        "Subagent usage still contributes to the native session ledger"
    );
    std::fs::write(&file, line("new", "mine", 50)).unwrap();
    assert_eq!(
        reader.read(&dirs, &root, &keys)[0].1.info.input_tokens,
        Some(50),
        "Rewritten logs reset their counters"
    );
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn qwen_usage_uses_the_known_chat_and_does_not_accumulate_repeated_reports() {
    let root = std::env::temp_dir().join(format!("vults-qwen-metrics-{}", std::process::id()));
    let chats = root.join(".qwen/projects/demo/chats");
    std::fs::create_dir_all(&chats).unwrap();
    let report=json!({"type":"assistant","usageMetadata":{"promptTokenCount":50,"cachedContentTokenCount":20,"candidatesTokenCount":9,"thoughtsTokenCount":1,"totalTokenCount":60}}).to_string()+"\n";
    std::fs::write(chats.join("q1.jsonl"), report.repeat(2)).unwrap();
    let mut reader = Reader::default();
    let dirs = crate::Dirs::home_only(&root);
    let rows = reader.read(
        &dirs,
        &root,
        &[
            key(AgentKind::Qwen, "q1"),
            key(AgentKind::Qwen, "missing"),
            key(AgentKind::Qwen, "../q1"),
        ],
    );
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].1.context_tokens, Some(50));
    assert_eq!(rows[0].1.context_percent, None);
    assert_eq!(rows[0].1.cost_usd, None);
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn hermes_cost_is_read_only_and_last_context_is_not_a_cumulative_session_total() {
    let root = std::env::temp_dir().join(format!("vults-hermes-cost-{}", std::process::id()));
    let home = crate::hermes::home(&crate::Dirs::home_only(&root));
    std::fs::create_dir_all(&home).unwrap();
    let db = Connection::open(home.join("state.db")).unwrap();
    db.execute_batch(
        "CREATE TABLE sessions (id TEXT, actual_cost_usd REAL, estimated_cost_usd REAL, cost_status TEXT);
        INSERT INTO sessions VALUES ('estimated',NULL,0.0042,'estimated'), ('actual',0.25,0.2,'actual'),
        ('unknown',NULL,99,'unknown'),('included',NULL,NULL,'included'),
        ('invalid-actual',-1,0.125,'estimated');",
    )
    .unwrap();
    db.execute_batch(
        "ALTER TABLE sessions ADD COLUMN ended_at REAL; UPDATE sessions SET ended_at=100 WHERE id='actual';",
    )
    .unwrap();
    drop(db);
    let dirs = crate::Dirs::home_only(&root);
    let keys: Vec<_> = ["estimated", "actual", "unknown", "included", "invalid-actual"]
        .iter()
        .map(|id| key(AgentKind::Other, &format!("hermes/{id}")))
        .collect();
    let reports = Reader::default().read(&dirs, &root, &keys);
    assert_eq!(
        reports.iter().map(|r| r.1.cost_usd).collect::<Vec<_>>(),
        vec![Some(0.0042), Some(0.25), None, Some(0.0), Some(0.125)]
    );
    assert_eq!(reports[4].1.info.cost_source, Some(CostSource::AgentEstimate));
    assert!(reports[1].1.session_closed);
    assert!(!reports[0].1.session_closed);
    let current =
        Snapshot::hermes(&json!({"context_tokens":420,"context_limit":1000,"elapsed_ms":1250})).unwrap();
    assert_eq!(current.context_percent, Some(42.0));
    assert_eq!(current.elapsed_ms, Some(1250));
    assert!(Snapshot::hermes(&json!({"context_tokens":-1,"elapsed_ms":true})).is_none());
    assert_eq!(
        Snapshot::hermes(&json!({"context_tokens":0,"context_limit":0}))
            .unwrap()
            .context_percent,
        None
    );
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn opencode_response_time_unions_parallel_intervals_and_ignores_streaming_messages() {
    let db = Connection::open_in_memory().unwrap();
    db.execute_batch("CREATE TABLE message (session_id TEXT, data TEXT)")
        .unwrap();
    for (session, role, start, end) in [
        ("a", "assistant", 100, Some(200)),
        ("a", "assistant", 150, Some(250)),
        ("a", "assistant", 400, Some(450)),
        ("a", "assistant", 500, None),
        ("a", "user", 0, Some(9999)),
        ("other", "assistant", 0, Some(9999)),
    ] {
        db.execute(
            "INSERT INTO message VALUES (?1, ?2)",
            [
                session.to_string(),
                json!({"role":role,"time":{"created":start,"completed":end}}).to_string(),
            ],
        )
        .unwrap();
    }
    assert_eq!(opencode_elapsed(&db, "a"), Some(200));
    assert_eq!(opencode_elapsed(&db, "missing"), None);
    db.execute(
        "INSERT INTO message VALUES ('bad', ?1)",
        [json!({"role":"assistant","time":{"created":20,"completed":10}}).to_string()],
    )
    .unwrap();
    assert_eq!(opencode_elapsed(&db, "bad"), None);
}

#[test]
fn context_is_the_last_sample_not_cumulative_and_unknown_is_not_zero() {
    let sample = |used: Value, limit: Value| {
        json!({"type":"event_msg", "payload": {
        "type":"token_count", "info": {"total_token_usage":{"total_tokens":813755},
            "last_token_usage":{"total_tokens":used},"model_context_window":limit}}})
    };
    let context = codex_snapshot(&sample(json!(90619), json!(475000))).unwrap();
    assert_eq!(context.context_tokens, Some(90619));
    assert!((context.context_percent.unwrap() - 19.077684).abs() < 0.00001);
    assert_eq!(context.cost_usd, None, "Codex does not report a monetary cost");
    assert_eq!(
        codex_snapshot(&sample(json!(0), json!(100)))
            .unwrap()
            .context_percent,
        Some(0.0)
    );
    assert_eq!(
        codex_snapshot(&sample(json!(101), json!(100)))
            .unwrap()
            .context_percent,
        Some(100.0)
    );
    assert_eq!(
        codex_snapshot(&sample(json!(10), json!(0)))
            .unwrap()
            .context_percent,
        None
    );
    assert!(codex_snapshot(&sample(json!(null), json!(100))).is_none());
    assert_eq!(Snapshot::claude(&json!({})).cost_usd, None);
    assert_eq!(Snapshot::claude(&json!({})).context_tokens, None);
    let claude = Snapshot::claude(&json!({"context_window":{"used_percentage":25,
        "current_usage":{"input_tokens":100,"cache_creation_input_tokens":200,"cache_read_input_tokens":300,"output_tokens":999}}}));
    assert_eq!(claude.context_tokens, Some(600));
    assert_eq!(claude.context_percent, Some(25.0));
    assert_eq!(
        opencode_tokens(&json!({"tokens":{"total":42,"input":1,"output":2}})),
        Some(42)
    );
}

#[test]
fn read_only_sources_are_scoped_to_known_sessions_and_follow_new_reports() {
    let root = std::env::temp_dir().join(format!("vults-metrics-{}", std::process::id()));
    let codex_home = root.join("codex");
    let sessions = codex_home.join("sessions/2026/10/28");
    let data = root.join("data");
    std::fs::create_dir_all(&sessions).unwrap();
    std::fs::create_dir_all(data.join("opencode")).unwrap();
    let rollout = sessions.join("rollout-c1.jsonl");
    let sample = |used| {
        json!({"type":"event_msg","payload":{"type":"token_count","info":{
        "total_token_usage":{"total_tokens":99999},"last_token_usage":{"total_tokens":used},"model_context_window":1000}}}).to_string()+"\n"
    };
    let large_output =
        json!({"type":"response_item","payload":{"text":"x".repeat(1024 * 1024)}}).to_string() + "\n";
    std::fs::write(&rollout, sample(420) + &large_output).unwrap();
    let index = codex_home.join("state_9.sqlite");
    let db = Connection::open(&index).unwrap();
    db.execute_batch("CREATE TABLE threads (id TEXT, rollout_path TEXT)")
        .unwrap();
    db.execute(
        "INSERT INTO threads VALUES ('c1', ?1)",
        [rollout.to_str().unwrap()],
    )
    .unwrap();
    let outside = root.join("not-a-transcript.jsonl");
    std::fs::write(&outside, sample(999)).unwrap();
    db.execute(
        "INSERT INTO threads VALUES ('outside', ?1)",
        [outside.to_str().unwrap()],
    )
    .unwrap();
    drop(db);
    assert!(
        database(&index)
            .unwrap()
            .execute("DELETE FROM threads", [])
            .is_err()
    );
    let db = Connection::open(data.join("opencode/opencode.db")).unwrap();
    db.execute_batch("CREATE TABLE session (id TEXT, cost REAL); CREATE TABLE message (id TEXT, session_id TEXT, time_created INTEGER, data TEXT); INSERT INTO session VALUES ('o1', 0.125)").unwrap();
    let msg = json!({"role":"assistant","cost":0.125,"time":{"completed":42},"tokens":{
        "input":166,"output":6,"reasoning":3,"cache":{"read":11776,"write":0}}});
    db.execute(
        "INSERT INTO message VALUES ('m1', 'o1', 1, ?1)",
        [msg.to_string()],
    )
    .unwrap();
    // A streaming message with zero counters must not erase the last completed sample.
    db.execute(
        "INSERT INTO message VALUES ('m2', 'o1', 2, ?1)",
        [json!({"role":"assistant","time":{},"tokens":{"input":0,"output":0}}).to_string()],
    )
    .unwrap();
    drop(db);
    let dirs = crate::Dirs::new(&root, |name| {
        (name == "CODEX_HOME").then(|| codex_home.clone().into_os_string())
    });
    let mut reader = Reader::default();
    let c1 = key(AgentKind::Codex, "c1");
    let o1 = key(AgentKind::OpenCode, "o1");
    assert!(reader.read(&dirs, &data, &[]).is_empty());
    let known = [
        c1.clone(),
        o1.clone(),
        key(AgentKind::Codex, "missing"),
        key(AgentKind::Codex, "outside"),
    ];
    let reports = reader.read(&dirs, &data, &known);
    assert_eq!(reports.len(), 2);
    assert_eq!(reports[0].1.context_percent, Some(42.0));
    assert_eq!(reports[1].1.cost_usd, Some(0.125));
    assert_eq!(reports[1].1.context_tokens, Some(11951));
    assert_eq!(
        reports[1].1.context_percent, None,
        "No guessed model context limit"
    );
    assert_eq!(reader.read(&dirs, &data, &known), reports);
    let db = Connection::open(data.join("opencode/opencode.db")).unwrap();
    db.execute_batch("ALTER TABLE session DROP COLUMN cost").unwrap();
    drop(db);
    assert_eq!(reader.read(&dirs, &data, &known)[1].1.cost_usd, Some(0.125));
    // A partial last line is ignored until the writer finishes it.
    use std::io::Write;
    let newer = sample(123);
    let mut file = std::fs::OpenOptions::new().append(true).open(&rollout).unwrap();
    file.write_all(newer.trim_end().as_bytes()).unwrap();
    assert_eq!(reader.read(&dirs, &data, &known)[0].1.context_percent, Some(42.0));
    file.write_all(b"\n").unwrap();
    assert_eq!(reader.read(&dirs, &data, &known)[0].1.context_percent, Some(12.3));
    assert!(reader.read(&dirs, &data, &[]).is_empty());
    assert!(reader.logs.is_empty());
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn cursor_handles_partial_lines_large_output_replacement_and_truncation() {
    use std::io::Write;
    let root = std::env::temp_dir().join(format!("vults-metrics-cursor-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let path = root.join("rollout.jsonl");
    let sample = |used| {
        json!({"type":"event_msg","payload":{"type":"token_count","info":{
        "last_token_usage":{"total_tokens":used},"model_context_window":1000}}})
        .to_string()
            + "\n"
    };
    let read = |cache: &mut Cached| {
        cache
            .read(&mut File::open(&path).unwrap(), AgentKind::Codex, None)
            .unwrap()
    };
    std::fs::write(&path, sample(420)).unwrap();
    let mut cache = Cached::new(path.clone());
    read(&mut cache);
    assert_eq!(cache.snapshot.as_ref().unwrap().context_tokens, Some(420));
    let mut writer = std::fs::OpenOptions::new().append(true).open(&path).unwrap();
    let next = sample(123);
    writer.write_all(&next.as_bytes()[..40]).unwrap();
    read(&mut cache);
    assert_eq!(cache.pending.len(), 40);
    let offset = cache.offset;
    read(&mut cache);
    assert_eq!(cache.offset, offset, "An unfinished line is not read twice");
    writer.write_all(&next.as_bytes()[40..]).unwrap();
    // More than the old tail limit after a new sample must not conceal the reading.
    writer
        .write_all(b"{\"type\":\"response_item\",\"text\":\"")
        .unwrap();
    writer.write_all(&vec![b'x'; 1024 * 1024]).unwrap();
    read(&mut cache);
    assert!(cache.oversized);
    assert_eq!(cache.snapshot.as_ref().unwrap().context_tokens, Some(123));
    writer.write_all(b"\"}\n").unwrap();
    writer.write_all(sample(0).as_bytes()).unwrap();
    read(&mut cache);
    assert!(!cache.oversized && cache.pending.is_empty());
    assert_eq!(cache.snapshot.as_ref().unwrap().context_percent, Some(0.0));
    drop(writer);
    // A different file can occupy the same path, with the same size and mtime.
    let replacement = root.join("replacement");
    std::fs::write(&replacement, sample(7)).unwrap();
    let original = std::fs::metadata(&path).unwrap();
    let replacement_file = std::fs::OpenOptions::new()
        .write(true)
        .open(&replacement)
        .unwrap();
    replacement_file.set_len(original.len()).unwrap();
    replacement_file
        .set_modified(original.modified().unwrap())
        .unwrap();
    drop(replacement_file);
    std::fs::rename(&replacement, &path).unwrap();
    read(&mut cache);
    assert_eq!(cache.snapshot.as_ref().unwrap().context_tokens, Some(7));
    // A rewrite that grows in place is distinguished from a genuine append by its checkpoint.
    std::fs::write(&path, sample(999) + &" ".repeat(original.len() as usize) + "\n").unwrap();
    read(&mut cache);
    assert_eq!(cache.snapshot.as_ref().unwrap().context_tokens, Some(999));
    std::fs::write(&path, b"").unwrap();
    read(&mut cache);
    assert_eq!(cache.snapshot, None);
    assert_eq!(cache.offset, 0);
    assert!(cache.pending.is_empty());
    std::fs::remove_dir_all(root).unwrap();
}
