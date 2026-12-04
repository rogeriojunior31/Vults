//! What a distro's bridge reads, and how a report crosses to the app.
#![allow(clippy::unwrap_used)]
use super::*;

#[test]
fn a_codex_log_is_found_by_its_session_id_among_the_days_folders() {
    let home = std::env::temp_dir().join(format!("vults-codex-by-name-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&home);
    let day = home.join("sessions/2026/12/01");
    std::fs::create_dir_all(&day).unwrap();
    let id = "019a8f3e-1111-7222-8333-444455556666";
    let log = day.join(format!("rollout-2026-12-01T10-00-00-{id}.jsonl"));
    std::fs::write(&log, "").unwrap();
    std::fs::write(day.join(format!("notes-{id}.jsonl")), "").unwrap();
    assert_eq!(codex_rollout(&home, id), Some(log));
    assert_eq!(codex_rollout(&home, "019a8f3e-0000-7222-8333-444455556666"), None);
    // An id that is a pattern or a path names no file.
    for id in ["", "short", "../../../etc/passwd", "019a8f3e*"] {
        assert_eq!(codex_rollout(&home, id), None, "{id}");
    }
    let _ = std::fs::remove_dir_all(&home);
}

#[test]
fn a_report_crosses_as_json_with_unknown_kept_unknown() {
    let report = Snapshot {
        cost_usd: Some(0.25),
        context_tokens: Some(1200),
        info: MetricInfo {
            model: Some("gpt-6.2".into()),
            time_kind: Some(TimeKind::Execution),
            cost_source: Some(CostSource::Catalog),
            ..MetricInfo::default()
        },
        ..Snapshot::default()
    };
    let wire = serde_json::to_value(&report).unwrap();
    assert_eq!(serde_json::from_value::<Snapshot>(wire).unwrap(), report);
    let empty: Snapshot = serde_json::from_str("{}").unwrap();
    assert_eq!(empty, Snapshot::default());
    assert_eq!(empty.context_percent, None);
}

#[test]
fn a_distro_s_sessions_are_read_there_for_the_same_agents_as_here() {
    let distro = vults_core::MachineId::wsl("Ubuntu").unwrap();
    let key = |agent, id: &str, machine: &vults_core::MachineId| SessionKey {
        agent,
        session_id: id.into(),
        machine: machine.clone(),
    };
    for (agent, id) in [
        // Claude Code's consumption, from its transcript where it runs.
        (AgentKind::Claude, "s1"),
        (AgentKind::Codex, "t1"),
        (AgentKind::Qwen, "q1"),
        (AgentKind::Copilot, "c1"),
        (AgentKind::Other, "kimi/k1"),
        (AgentKind::Other, "droid/d1"),
        // Their databases are read by the bridge, which links SQLite (F4, B10).
        (AgentKind::OpenCode, "o1"),
        (AgentKind::Other, "hermes/h1"),
    ] {
        assert!(readable_there(&key(agent, id, &distro)), "{id}");
        assert!(
            !readable(&key(agent, id, &distro)),
            "{id}: never from this computer's files"
        );
        assert!(!readable_there(&key(agent, id, &vults_core::MachineId::local())));
    }
    // Its numbers come in its hooks' own payloads.
    for (agent, id) in [(AgentKind::Other, "other/x")] {
        assert!(!readable_there(&key(agent, id, &distro)), "{id}");
    }
}
