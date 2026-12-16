use super::*;

fn gate(on: bool, budget: usize, seed: BTreeMap<String, Vec<i64>>) -> (NetGate, Arc<Mutex<Vec<Span>>>) {
    let spans = Arc::new(Mutex::new(Vec::new()));
    let sink = spans.clone();
    let g = NetGate::new(
        move |_| on,
        move |_| budget,
        seed,
        move |s| sink.lock().unwrap().push(s),
    );
    (g, spans)
}

fn at(start: Instant, ms: u64) -> Instant {
    start + Duration::from_millis(ms)
}

#[test]
fn with_every_feature_off_nothing_goes_out() {
    let (g, spans) = gate(false, CONNECTOR_BUDGET, BTreeMap::new());
    let start = Instant::now();
    for t in 0..100 {
        assert!(!g.allow_at("github", at(start, t)));
    }
    assert!(spans.lock().unwrap().is_empty());
}

#[test]
fn realtime_cannot_borrow_a_connector_switch_or_a_count_only_allowance() {
    let mut settings = crate::settings::Settings::default();
    settings.connectors.insert(VOICE_REALTIME.into(), true);
    assert!(!switched_on(&settings, VOICE_REALTIME));
    assert_eq!(budget(VOICE_REALTIME), 0);
    let (gate, _) = gate(true, usize::MAX, BTreeMap::new());
    assert!(!vults_connectors::Gate::allow(&gate, VOICE_REALTIME));
}

#[test]
fn realtime_receipts_settle_the_reserved_attempt_and_unknown_usage_keeps_its_ceiling() {
    use vults_chat::realtime::{Plan, Session};
    const NOW: i64 = 1_792_368_000_000;
    let dir = std::env::temp_dir().join(format!("vults-realtime-budget-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let mut store = vults_store::Store::open(&dir).unwrap();
    let identity = store.request_budget_id().unwrap();
    let plan = Plan::new("gpt-realtime-2.1-mini", 8192, 1024).unwrap();
    let instructions = plan.session_update()["session"]["instructions"].clone();
    let mut session = Session::new(plan);
    let span = |attempt: &str| {
        let mut span = request_span(VOICE_REALTIME, false, NOW, NOW);
        span.status = "started".into();
        span.span = attempt.into();
        span
    };
    let mut receipts = Vec::new();
    for line in include_str!("../../crates/chat/tests/fixtures/realtime-session.jsonl").lines() {
        let mut event: serde_json::Value = serde_json::from_str(line).unwrap();
        if event["type"] == "session.updated" {
            event["session"]["instructions"] = instructions.clone();
        } else if event["type"] == "response.created" {
            let attempt = event["response"]["metadata"]["vults_attempt"].as_str().unwrap();
            let prepared = session.prepare(attempt, NOW).unwrap();
            assert!(
                store
                    .reserve_cost(
                        &identity,
                        VOICE_REALTIME,
                        1_000_000,
                        Some(prepared.ceiling_microusd),
                        &span(attempt)
                    )
                    .unwrap()
            );
            assert!(
                !store
                    .reserve_cost(
                        &identity,
                        VOICE_REALTIME,
                        1_000_000,
                        Some(820_801),
                        &span("parallel")
                    )
                    .unwrap()
            );
        } else if event["type"] == "response.done" && event["response"]["id"] == "resp_b" {
            event["response"]["usage"] = serde_json::Value::Null;
        }
        if let Some(receipt) = session.receive(&serde_json::to_vec(&event).unwrap()).unwrap() {
            assert!(
                store
                    .settle_cost(
                        &identity,
                        &receipt.attempt,
                        receipt.actual_microusd,
                        NOW,
                        receipt.ok
                    )
                    .unwrap()
            );
            assert!(
                !store
                    .settle_cost(&identity, &receipt.attempt, Some(0), NOW, true)
                    .unwrap()
            );
            receipts.push(receipt);
        }
    }
    assert_eq!(receipts[0].actual_microusd, Some(2059));
    assert_eq!(receipts[1].actual_microusd, None);
    assert!(!receipts[1].ok);
    assert!(!receipts[1].within_bounds);
    assert!(session.prepare("cannot_reopen", NOW).is_err());
    assert!(
        !store
            .reserve_cost(&identity, VOICE_REALTIME, 1_000_000, Some(818_742), &span("over"))
            .unwrap()
    );
    assert!(
        store
            .reserve_cost(
                &identity,
                VOICE_REALTIME,
                1_000_000,
                Some(818_741),
                &span("exact_remaining")
            )
            .unwrap()
    );
    drop(store);
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn a_scheduled_run_needs_its_switch_and_has_a_budget_of_its_own() {
    let mut s = crate::settings::Settings::default();
    assert!(!switched_on(&s, ROUTINES), "off until the user turns it on");
    s.routines = true;
    assert!(switched_on(&s, ROUTINES));
    // The Lab it once was opens nothing on its own.
    s.routines = false;
    s.labs.insert("scheduled-tasks".into(), true);
    assert!(!switched_on(&s, ROUTINES), "an old Lab key opens nothing");
    // No other feature's switch opens it, and no machine key borrows a budget.
    let mut other = crate::settings::Settings::default();
    other.connectors.insert(ROUTINES.into(), true);
    assert!(!switched_on(&other, ROUTINES));
    assert_eq!(budget(ROUTINES), ROUTINES_BUDGET);
    assert_eq!(budget(&format!("{ROUTINES}@wsl:Ubuntu")), 0);
    assert_eq!(feature(ROUTINES), "routines");
    // The budget holds over a day and each run is traced.
    let (g, spans) = gate(true, ROUTINES_BUDGET, BTreeMap::new());
    let start = Instant::now();
    for i in 0..ROUTINES_BUDGET as u64 {
        assert!(g.allow_at(ROUTINES, at(start, i)));
    }
    assert!(
        !g.allow_at(ROUTINES, at(start, 1_000)),
        "the day's runs are spent"
    );
    vults_connectors::Gate::done(&g, ROUTINES, true, Duration::from_secs(60));
    let spans = spans.lock().unwrap();
    assert_eq!(spans[0].name, "request routines");
    assert_eq!(spans[0].attrs["vults.feature"], "routines");
}

#[test]
fn the_budget_holds_over_any_24_hours() {
    let (g, _) = gate(true, 3, BTreeMap::new());
    let s = Instant::now();
    assert!(g.allow_at("github", at(s, 0)));
    assert!(g.allow_at("github", at(s, 10)));
    assert!(g.allow_at("github", at(s, 20)));
    assert!(!g.allow_at("github", at(s, 30)), "the fourth within a day");
    assert!(
        g.allow_at("vercel", at(s, 30)),
        "each connector counts on its own"
    );
    let day = DAY_MS as u64;
    assert!(g.allow_at("github", at(s, day + 1)), "the first one is a day old");
    assert!(!g.allow_at("github", at(s, day + 2)));
}

#[test]
fn a_restart_counts_the_last_days_requests() {
    let now_ms = crate::traces::now_ms();
    let seed = BTreeMap::from([(
        "github".to_string(),
        vec![now_ms - 2000, now_ms - 1000, now_ms - DAY_MS - 5],
    )]);
    let (g, _) = gate(true, 3, seed);
    let s = Instant::now();
    assert!(g.allow_at("github", s), "the one older than a day does not count");
    assert!(!g.allow_at("github", at(s, 1)));
}

/// The real gate in front of the real connector runtime and the real usage loop, for a whole
/// simulated day: with every switch off, neither a poll nor a read starts (ADR 0004's
/// consequence: the machine's count, not only the gate's).
#[tokio::test(start_paused = true)]
async fn a_day_with_every_feature_off_makes_no_request() {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use vults_connectors::{Connector, Event, Poll, Runtime, Snapshot};

    struct Counting(Arc<AtomicUsize>);
    impl Connector for Counting {
        fn id(&self) -> &'static str {
            "counting"
        }
        fn interval(&self, _: &Snapshot) -> Duration {
            Duration::from_secs(60)
        }
        fn poll(&self) -> Poll<'_> {
            self.0.fetch_add(1, Ordering::SeqCst);
            Box::pin(async { Ok(Snapshot::new()) })
        }
        fn diff(&self, _: &Snapshot, _: &Snapshot) -> Vec<Event> {
            Vec::new()
        }
    }

    let (polls, reads) = (Arc::new(AtomicUsize::new(0)), Arc::new(AtomicUsize::new(0)));
    let (g, spans) = gate(false, CONNECTOR_BUDGET, BTreeMap::new());
    let g = Arc::new(g);
    let (tx, _rx) = tokio::sync::mpsc::channel(8);
    let on = BTreeMap::from([("counting".to_string(), true)]);
    let dir = std::env::temp_dir().join(format!("vults-gate-{}", std::process::id()));
    let _rt = Runtime::start(vec![Box::new(Counting(polls.clone()))], &on, dir, tx, g.clone());
    let counted = reads.clone();
    let read = move || {
        counted.fetch_add(1, Ordering::SeqCst);
        async { Ok(Vec::new()) }
    };
    let wake = tokio::sync::Notify::new();
    let usage = crate::usage::run(&*g, USAGE, || false, read, |_| {}, &wake);
    assert!(
        tokio::time::timeout(DAY, usage).await.is_err(),
        "the loop runs all day"
    );
    assert_eq!(
        (polls.load(Ordering::SeqCst), reads.load(Ordering::SeqCst)),
        (0, 0)
    );
    assert!(spans.lock().unwrap().is_empty());
}

/// Switched on, the usage loop reads every 5 minutes, each read traced, within its budget.
#[tokio::test(start_paused = true)]
async fn the_usage_read_goes_through_the_gate() {
    use std::sync::atomic::{AtomicUsize, Ordering};
    let spans = Arc::new(Mutex::new(Vec::new()));
    let sink = spans.clone();
    let g = NetGate::new(
        |f| f == USAGE,
        budget,
        BTreeMap::new(),
        move |s| sink.lock().unwrap().push(s),
    );
    let reads = Arc::new(AtomicUsize::new(0));
    let counted = reads.clone();
    let read = move || {
        counted.fetch_add(1, Ordering::SeqCst);
        async { Ok(Vec::new()) }
    };
    let wake = tokio::sync::Notify::new();
    let _ = tokio::time::timeout(DAY, crate::usage::run(&g, USAGE, || false, read, |_| {}, &wake)).await;
    let n = reads.load(Ordering::SeqCst);
    assert_eq!(n, 24 * 12 + 1, "one at the start, then one every 5 minutes");
    assert!(n <= USAGE_BUDGET);
    let spans = spans.lock().unwrap();
    assert_eq!(spans.len(), n);
    assert_eq!(spans[0].name, "request codex-usage");
    assert_eq!(spans[0].attrs["vults.feature"], "usage");
}

/// Off, the usage read never starts; switched on, a wake reads at once, not after the wait.
#[tokio::test(start_paused = true)]
async fn the_usage_switch_is_heard_at_once() {
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
    let on = Arc::new(AtomicBool::new(false));
    let switch = on.clone();
    let g = NetGate::new(
        move |_| switch.load(Ordering::SeqCst),
        budget,
        BTreeMap::new(),
        |_| {},
    );
    let reads = Arc::new(AtomicUsize::new(0));
    let counted = reads.clone();
    let read = move || {
        counted.fetch_add(1, Ordering::SeqCst);
        async { Ok(Vec::new()) }
    };
    let wake = tokio::sync::Notify::new();
    let run = crate::usage::run(&g, USAGE, || false, read, |_| {}, &wake);
    tokio::pin!(run);
    let _ = tokio::time::timeout(Duration::from_secs(3600), &mut run).await;
    assert_eq!(reads.load(Ordering::SeqCst), 0, "off: no read in an hour");
    on.store(true, Ordering::SeqCst);
    wake.notify_one();
    let _ = tokio::time::timeout(Duration::from_secs(1), &mut run).await;
    assert_eq!(reads.load(Ordering::SeqCst), 1, "on: read within a second");
}

#[test]
fn each_switch_opens_only_its_feature() {
    let mut s = crate::settings::Settings::default();
    assert!(!switched_on(&s, CLAUDE_USAGE) && !switched_on(&s, MODEL_PRICES));
    s.codex_usage = Some(true);
    s.connectors.insert(CLAUDE_USAGE.into(), true);
    s.connectors.insert(MODEL_PRICES.into(), true);
    assert!(!switched_on(&s, CLAUDE_USAGE) && !switched_on(&s, MODEL_PRICES));
    s.claude_usage = true;
    assert!(switched_on(&s, CLAUDE_USAGE));
    assert!(!switched_on(&s, MODEL_PRICES));
    s.price_updates = true;
    assert!(switched_on(&s, MODEL_PRICES));
    assert_eq!(budget(MODEL_PRICES), 120);
    // GitHub's *Check access* is a click: no switch to wait for, but its own budget.
    assert!(switched_on(&crate::settings::Settings::default(), GITHUB_CHECK));
    assert_eq!(budget(GITHUB_CHECK), GITHUB_CHECK_BUDGET);
    assert!(switched_on(&crate::settings::Settings::default(), SKILL_PACKS));
    assert_eq!(budget(SKILL_PACKS), SKILL_PACKS_BUDGET);
    assert!(
        !switched_on(&crate::settings::Settings::default(), "github"),
        "the check never turns the connector on"
    );
    // The update look only after the user's yes; asked or refused is not a yes.
    use crate::update::rules::Consent;
    for consent in [Consent::Unasked, Consent::Asked { at_ms: 1 }, Consent::No] {
        s.update_consent = consent;
        assert!(!switched_on(&s, UPDATE), "{consent:?}");
    }
    s.connectors.insert(UPDATE.into(), true);
    assert!(
        !switched_on(&s, UPDATE),
        "a connector named like it never opens it"
    );
    s.update_consent = Consent::Yes;
    assert!(switched_on(&s, UPDATE) && budget(UPDATE) == UPDATE_BUDGET);
    s.codex_usage = Some(false);
    assert!(!switched_on(&s, USAGE) && !switched_on(&s, "github"));
    s.codex_usage = Some(true);
    assert!(switched_on(&s, USAGE) && !switched_on(&s, "github"));
    s.codex_usage = Some(false);
    s.connectors.insert("github".into(), true);
    assert!(!switched_on(&s, USAGE) && switched_on(&s, "github"));
    // A connector named like the usage read never opens it.
    s.connectors.insert(USAGE.into(), true);
    assert!(!switched_on(&s, USAGE));
    // The phone only by its own switch, and it opens nothing else.
    assert!(!switched_on(&s, PHONE));
    s.connectors.insert(PHONE.into(), true);
    assert!(!switched_on(&s, PHONE));
    s.phone = true;
    assert!(switched_on(&s, PHONE) && !switched_on(&s, WEB));
}

#[test]
fn cleanup_has_an_independent_opt_in_and_durable_non_bypassable_admission() {
    use vults_connectors::Gate;
    let mut settings = crate::settings::Settings::default();
    settings.connectors.insert(CLEANUP.into(), true);
    assert!(!switched_on(&settings, CLEANUP));
    settings.dictation_cleanup = true;
    assert!(!switched_on(&settings, CLEANUP));
    settings.dictation_cleanup_budget = Some("fixture".into());
    assert!(switched_on(&settings, CLEANUP));
    assert_eq!(budget(CLEANUP), 2000);
    let dir = std::env::temp_dir().join(format!("vults-cleanup-gate-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let mut store = vults_store::Store::open(&dir).unwrap();
    let identity = store.request_budget_id().unwrap();
    let (off, _) = gate(false, 2, BTreeMap::new());
    assert!(
        off.reserve_cleanup(&mut store, &identity, "ollama", "fixture", true)
            .is_none()
    );
    let (on, _) = gate(true, 2, BTreeMap::new());
    assert!(
        !on.allow(CLEANUP),
        "Generic admission cannot bypass durable reservation"
    );
    let span = on
        .reserve_cleanup(&mut store, &identity, "ollama", "fixture", true)
        .unwrap();
    assert_eq!(
        span.attrs,
        json!({"vults.feature":"dictation-cleanup","vults.target":"dictation-cleanup","vults.provider":"ollama","gen_ai.request.model":"fixture","vults.local":true})
    );
    assert!(
        on.reserve_cleanup(&mut store, &identity, "ollama", "fixture", true)
            .is_some()
    );
    assert!(
        on.reserve_cleanup(&mut store, &identity, "ollama", "fixture", true)
            .is_none()
    );
    assert_eq!(store.request_attempt_starts(CLEANUP, 0).unwrap().len(), 2);
    assert_eq!(store.spans(10).unwrap().len(), 2);
    drop(store);
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn meeting_summary_requires_separate_consent_and_twenty_durable_attempts_even_locally() {
    use vults_connectors::Gate;
    let mut settings = crate::settings::Settings::default();
    settings.connectors.insert(MEETING_SUMMARY.into(), true);
    settings.dictation_cleanup = true;
    settings.dictation_cleanup_budget = Some("cleanup".into());
    assert!(!switched_on(&settings, MEETING_SUMMARY));
    settings.meeting_summary = true;
    assert!(!switched_on(&settings, MEETING_SUMMARY));
    settings.meeting_summary_budget = Some("summary".into());
    assert!(switched_on(&settings, MEETING_SUMMARY));
    let dir = std::env::temp_dir().join(format!("vults-summary-gate-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let mut store = vults_store::Store::open(&dir).unwrap();
    let identity = store.request_budget_id().unwrap();
    let off = NetGate::new(|_| false, budget, BTreeMap::new(), |_| {});
    assert!(
        off.reserve_meeting_summary(&mut store, &identity, "ollama", "fixture", true)
            .is_none()
    );
    assert_eq!(budget(MEETING_SUMMARY), 20);
    for index in 0..20 {
        // Restarting the gate and alternating destinations cannot refresh this feature's quota.
        let gate = NetGate::new(|_| true, budget, BTreeMap::new(), |_| {});
        assert!(!gate.allow(MEETING_SUMMARY));
        assert!(
            gate.reserve_meeting_summary(
                &mut store,
                &identity,
                if index % 2 == 0 { "ollama" } else { "anthropic" },
                "fixture",
                index % 2 == 0
            )
            .is_some()
        );
    }
    store.clear_all(&dir).unwrap();
    drop(store);
    let mut store = vults_store::Store::open_current(&dir).unwrap();
    let gate = NetGate::new(|_| true, budget, BTreeMap::new(), |_| {});
    assert!(
        gate.reserve_meeting_summary(&mut store, &identity, "ollama", "other-model", true)
            .is_none()
    );
    assert_eq!(
        store.request_attempt_starts(MEETING_SUMMARY, 0).unwrap().len(),
        20
    );
    assert!(
        gate.reserve_cleanup(&mut store, &identity, "ollama", "fixture", true)
            .is_some()
    );
    drop(store);
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn plan_resets_have_their_own_switches_and_small_budgets() {
    let mut s = crate::settings::Settings::default();
    for f in [CODEX_RESET, CLAUDE_RESETS_READ, CLAUDE_RESET] {
        assert!(!switched_on(&s, f), "{f} is off on a new install");
        s.connectors.insert(f.into(), true);
        assert!(!switched_on(&s, f), "a connector named like {f} never opens it");
    }
    // Claude's banked resets follow Claude usage; the old switch of their own opens nothing.
    s.claude_resets = true;
    assert!(!switched_on(&s, CLAUDE_RESET) && !switched_on(&s, CLAUDE_RESETS_READ));
    s.claude_usage = true;
    assert!(switched_on(&s, CLAUDE_RESET) && switched_on(&s, CLAUDE_RESETS_READ));
    assert!(!switched_on(&s, CODEX_RESET));
    s.codex_usage = Some(true);
    assert!(switched_on(&s, CODEX_RESET));
    assert_eq!(budget(CODEX_RESET), 10);
    assert_eq!(budget(CLAUDE_RESET), 10);
    assert_eq!(budget(CLAUDE_RESETS_READ), 60);
}

#[test]
fn a_distro_s_account_has_its_own_budget_trace_and_no_switch_of_its_own() {
    use vults_connectors::Gate;
    let distro = vults_protocol::MachineId::wsl("Ubuntu").unwrap();
    let here = vults_protocol::MachineId::local();
    assert_eq!(
        on(CLAUDE_USAGE, &here),
        CLAUDE_USAGE,
        "this computer's key is unchanged"
    );
    let key = on(CLAUDE_RESETS_READ, &distro);
    assert_eq!(key, "claude-resets-read@wsl:Ubuntu");
    for feature in PER_MACHINE {
        assert_eq!(budget(&on(feature, &distro)), budget(feature), "{feature}");
    }
    // Only the features with an account there: no other key gets a second budget.
    for feature in [WEB, PHONE, "github", CLEANUP, MODEL_PRICES, UPDATE] {
        assert_eq!(budget(&on(feature, &distro)), 0, "{feature}");
    }

    // The switch is the feature's one; the machine must be one the user turned on.
    let mut s = crate::settings::Settings {
        claude_usage: true,
        ..Default::default()
    };
    assert!(switched_on(&s, CLAUDE_RESETS_READ));
    assert!(!switched_on(&s, &key), "a distro that is not on reads nothing");
    s.machines.insert(distro.clone());
    assert!(!switched_on(&s, &key), "nor with the Lab off");
    s.labs.insert(vults_core::labs::Lab::Wsl.id().to_string(), true);
    assert!(switched_on(&s, &key));
    assert!(!switched_on(&s, &on(USAGE, &distro)), "Codex's switch is another");
    s.web = true;
    assert!(!switched_on(&s, &on(WEB, &distro)));
    assert!(!switched_on(&s, "claude-usage@nowhere"));
    s.claude_usage = false;
    assert!(!switched_on(&s, &key), "the switch off closes every machine");

    // Each machine counts its own requests, and a late key is seeded once from its traces.
    let spans = Arc::new(Mutex::new(Vec::new()));
    let sink = spans.clone();
    let asked = Arc::new(Mutex::new(Vec::new()));
    let seen = asked.clone();
    let g = NetGate::new(
        |_| true,
        |_| 2,
        BTreeMap::new(),
        move |s| sink.lock().unwrap().push(s),
    )
    .with_late_seed(move |key| {
        seen.lock().unwrap().push(key.to_owned());
        if key.contains('@') {
            vec![crate::traces::now_ms() - 1000]
        } else {
            Vec::new()
        }
    });
    let start = Instant::now();
    assert!(g.allow_at(CLAUDE_RESETS_READ, start));
    assert!(g.allow_at(CLAUDE_RESETS_READ, start));
    assert!(
        !g.allow_at(CLAUDE_RESETS_READ, start),
        "this computer's two are spent"
    );
    assert!(g.allow_at(&key, start), "the distro's are its own");
    assert!(
        !g.allow_at(&key, start),
        "and one of its two went before this start"
    );
    assert_eq!(
        *asked.lock().unwrap(),
        [CLAUDE_RESETS_READ.to_string(), key.clone()],
        "read back once each"
    );
    assert!(g.since_last(&key).is_some_and(|d| d < Duration::from_secs(5)));
    // A key never asked before reads its last day back too: a second ago, within rounding.
    let ago = g.since_last(&on(CLAUDE_USAGE, &distro)).map(|d| d.as_millis());
    assert!(ago.is_some_and(|ms| (900..5000).contains(&ms)), "{ago:?}");
    g.done(&key, true, Duration::from_millis(5));
    g.done(CLAUDE_RESETS_READ, true, Duration::from_millis(5));
    let spans = spans.lock().unwrap();
    assert_eq!(spans[0].name, "request claude-resets-read@wsl:Ubuntu");
    assert_eq!(spans[0].attrs["vults.machine"], "wsl:Ubuntu");
    assert_eq!(spans[0].attrs["vults.target"], CLAUDE_RESETS_READ);
    assert_eq!(spans[0].attrs["vults.feature"], "usage");
    assert_eq!(spans[1].name, "request claude-resets-read");
    assert!(spans[1].attrs.get("vults.machine").is_none());
}

#[test]
fn every_feature_has_a_budget() {
    for c in vults_connectors::all() {
        assert!(budget(c.id()) > 0, "{}", c.id());
    }
    assert_eq!(budget(USAGE), USAGE_BUDGET);
    assert_eq!(budget(PHONE), PHONE_BUDGET);
    assert_eq!(budget("unknown"), 0);
}

#[test]
fn voice_consultation_has_independent_durable_admission_and_content_free_traces() {
    use vults_connectors::Gate;
    let mut settings = crate::settings::Settings::default();
    settings.voice_realtime.on = true;
    settings.voice_realtime.ledger = Some("voice".into());
    settings.connectors.insert(VOICE_CONSULTATION.into(), true);
    assert!(!switched_on(&settings, VOICE_CONSULTATION));
    settings.voice_consultation = true;
    assert!(!switched_on(&settings, VOICE_CONSULTATION));
    settings.voice_consultation_budget = Some("consultation".into());
    assert!(switched_on(&settings, VOICE_CONSULTATION));
    let directory = std::env::temp_dir().join(format!("vults-consult-gate-{}", crate::traces::new_id()));
    let mut store = vults_store::Store::open(&directory).unwrap();
    let identity = store.request_budget_id().unwrap();
    let off = NetGate::new(|_| false, budget, BTreeMap::new(), |_| {});
    assert!(off.reserve_voice_consultation(&mut store, &identity).is_none());
    for _ in 0..VOICE_CONSULTATION_BUDGET {
        let gate = NetGate::new(|_| true, budget, BTreeMap::new(), |_| {});
        assert!(!gate.allow(VOICE_CONSULTATION));
        let span = gate.reserve_voice_consultation(&mut store, &identity).unwrap();
        assert_eq!(
            span.attrs,
            json!({"vults.feature":"voice-consultation","vults.target":"voice-consultation","vults.provider":"claude","gen_ai.request.model":vults_chat::summary::MODEL,"vults.local":false})
        );
    }
    store.clear_all(&directory).unwrap();
    drop(store);
    let mut store = vults_store::Store::open_current(&directory).unwrap();
    let gate = NetGate::new(|_| true, budget, BTreeMap::new(), |_| {});
    assert!(gate.reserve_voice_consultation(&mut store, &identity).is_none());
    assert!(
        gate.reserve_meeting_summary(&mut store, &identity, "fixture", "fixture", true)
            .is_some()
    );
    let starts = store.request_attempt_starts(VOICE_CONSULTATION, 0).unwrap();
    assert_eq!(starts.len(), VOICE_CONSULTATION_BUDGET);
    drop(store);
    std::fs::remove_dir_all(directory).unwrap();
}

#[test]
fn codex_consultation_cannot_borrow_consent_or_reset_its_own_quota() {
    use vults_connectors::Gate;
    let mut settings = crate::settings::Settings {
        voice_consultation: true,
        voice_consultation_budget: Some("claude".into()),
        ..Default::default()
    };
    settings.connectors.insert(VOICE_CODEX_CONSULTATION.into(), true);
    assert!(!switched_on(&settings, VOICE_CODEX_CONSULTATION));
    settings.voice_codex_consultation = true;
    assert!(!switched_on(&settings, VOICE_CODEX_CONSULTATION));
    settings.voice_codex_consultation_budget = Some("codex".into());
    assert!(!switched_on(&settings, VOICE_CODEX_CONSULTATION));
    settings.voice_consultation = false;
    assert!(!switched_on(&settings, VOICE_CODEX_CONSULTATION));
    let directory = std::env::temp_dir().join(format!("vults-codex-gate-{}", crate::traces::new_id()));
    let mut store = vults_store::Store::open(&directory).unwrap();
    let identity = store.request_budget_id().unwrap();
    let off = NetGate::new(|_| false, budget, BTreeMap::new(), |_| {});
    assert!(off.reserve_codex_consultation(&mut store, &identity).is_none());
    for _ in 0..VOICE_CODEX_CONSULTATION_BUDGET {
        let gate = NetGate::new(|_| true, budget, BTreeMap::new(), |_| {});
        assert!(!gate.allow(VOICE_CODEX_CONSULTATION));
        assert!(
            gate.reserve_codex_consultation(&mut store, "wrong-ledger")
                .is_none()
        );
        let span = gate.reserve_codex_consultation(&mut store, &identity).unwrap();
        assert_eq!(
            span.attrs,
            json!({"vults.feature":"voice-codex-consultation","vults.target":"voice-codex-consultation","vults.provider":"codex","gen_ai.request.model":vults_chat::consult_codex::MODEL,"vults.local":false})
        );
    }
    store.clear_all(&directory).unwrap();
    drop(store);
    let mut store = vults_store::Store::open_current(&directory).unwrap();
    let gate = NetGate::new(|_| true, budget, BTreeMap::new(), |_| {});
    assert!(gate.reserve_codex_consultation(&mut store, &identity).is_none());
    assert!(gate.reserve_voice_consultation(&mut store, &identity).is_some());
    assert_eq!(
        store
            .request_attempt_starts(VOICE_CODEX_CONSULTATION, 0)
            .unwrap()
            .len(),
        VOICE_CODEX_CONSULTATION_BUDGET
    );
    drop(store);
    std::fs::remove_dir_all(directory).unwrap();
}

#[test]
fn the_usage_budget_holds() {
    let g = NetGate::new(|_| true, budget, BTreeMap::new(), |_| {});
    let s = Instant::now();
    for t in 0..USAGE_BUDGET as u64 {
        assert!(g.allow_at(USAGE, at(s, t)));
    }
    assert!(!g.allow_at(USAGE, at(s, USAGE_BUDGET as u64)));
    assert!(g.allow_at("github", at(s, 0)), "connectors keep their own budget");
}

#[test]
fn each_request_is_traced() {
    use vults_connectors::Gate as _;
    let (g, spans) = gate(true, 3, BTreeMap::new());
    g.done("github", false, Duration::from_millis(250));
    let spans = spans.lock().unwrap();
    assert_eq!(spans.len(), 1);
    let s = &spans[0];
    assert_eq!(
        (s.kind.as_str(), s.name.as_str(), s.status.as_str()),
        ("request", "request github", "error")
    );
    assert_eq!(s.end_ms - s.start_ms, 250);
    assert_eq!(s.attrs["vults.target"], "github");
}

#[test]
fn a_cancelled_connector_read_still_leaves_a_failure_trace() {
    let (gate, spans) = gate(true, CONNECTOR_BUDGET, BTreeMap::new());
    let request = ConnectorRequest {
        gate: Arc::new(gate),
        feature: "github",
        started: Instant::now(),
        finished: false,
    };
    drop(request);
    let spans = spans.lock().unwrap();
    assert_eq!(spans.len(), 1);
    assert_eq!(spans[0].status, "error");
    assert_eq!(spans[0].attrs["vults.feature"], "connectors");
    assert_eq!(spans[0].attrs["vults.target"], "github");
}

#[test]
fn antigravity_usage_is_asked_only_with_its_switch() {
    let mut settings = crate::settings::Settings::default();
    assert!(!switched_on(&settings, ANTIGRAVITY_USAGE));
    settings.antigravity_usage = Some(false);
    assert!(!switched_on(&settings, ANTIGRAVITY_USAGE));
    settings.antigravity_usage = Some(true);
    assert!(switched_on(&settings, ANTIGRAVITY_USAGE));
}

#[test]
fn grok_usage_is_asked_only_with_its_switch() {
    let mut settings = crate::settings::Settings::default();
    assert!(!switched_on(&settings, GROK_USAGE));
    settings.grok_usage = true;
    assert!(switched_on(&settings, GROK_USAGE));
    assert_eq!(budget(GROK_USAGE), USAGE_BUDGET);
}

#[test]
fn the_memory_digest_needs_the_memory_and_both_labs() {
    let mut s = crate::settings::Settings::default();
    assert!(!switched_on(&s, DIGEST));
    s.memory = true;
    s.labs.insert("deep-memory-digest".into(), true);
    assert!(!switched_on(&s, DIGEST), "its lab needs the deep memory's");
    s.labs.insert("deep-memory".into(), true);
    assert!(switched_on(&s, DIGEST));
    s.memory = false;
    assert!(!switched_on(&s, DIGEST), "Zeca's memory off, nothing leaves");
    assert_eq!(budget(DIGEST), DIGEST_BUDGET);
}
