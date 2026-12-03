//! The network gate (ADR 0004; docs/safety.md): every request the app makes on its own, without a
//! click at that moment, asks here first. Each feature has the user's switch, a budget over the
//! last 24 hours, and a local trace of each request (a `request` span). Today: the connectors'
//! polls, the update notice's look at the releases list, the Codex usage read, a plan's banked
//! resets (read, and used on a confirmed click), Zeca's web tools, the phone's relay, the journal's daily
//! summary, the memory's suggestions, Zeca's sleep, scheduled tasks' runs, opted-in dictation
//! clean-up, meeting summaries and tool-free voice consultations.
//! Nothing of the trace leaves the machine. `scripts/check-network.sh` keeps any other
//! way out from appearing unlisted. Explicit meeting installation uses its own one-use review
//! adapter below, with durable admission for every HTTP attempt.

mod meeting_assets;
pub(crate) mod realtime;
pub use meeting_assets::MeetingAssetsGate;

use std::collections::{BTreeMap, VecDeque};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde_json::json;
use tauri::AppHandle;
use vults_store::traces::Span;

/// Requests a connector may make in any 24 hours: the GitHub poll makes at most ~1,500 (every
/// minute while checks run), so only a runaway loop meets it.
pub const CONNECTOR_BUDGET: usize = 3000;
/// The Codex usage read, every 5 minutes at most: 288 a day.
pub const USAGE: &str = "codex-usage";
/// Claude's independent CLI allowance probe, at most 400 reads per day.
pub const CLAUDE_USAGE: &str = "claude-usage";
/// Conditional public metadata refresh every 15 minutes, with room for manual refreshes.
pub const MODEL_PRICES: &str = "model-prices";
pub const USAGE_BUDGET: usize = 400;
/// Using one of Codex's banked resets (ADR 0007): a confirmed click each, behind **Codex usage**.
pub const CODEX_RESET: &str = "codex-reset";
/// Claude's banked-reset count, every 30 minutes at most, behind **Claude's banked resets**.
pub const CLAUDE_RESETS_READ: &str = "claude-resets-read";
pub const CLAUDE_RESETS_READ_BUDGET: usize = 60;
/// Using one of Claude's banked resets: a confirmed click each, behind the same switch.
pub const CLAUDE_RESET: &str = "claude-reset";
/// A reset spends account value: a few attempts a day, retries included, are plenty.
pub const RESET_BUDGET: usize = 10;
/// Zeca's web tools (Z7): searches and page reads the model asks for in a chat turn.
pub const WEB: &str = "web";
/// A busy day of questions; only a model looping on its tools meets it.
pub const WEB_BUDGET: usize = 200;
/// The phone's relay: a long poll every 25 s per paired phone is about 3,500 a day, plus the
/// cards sent; this covers two phones with room for a busy day.
pub const PHONE: &str = "phone";
pub const PHONE_BUDGET: usize = 10_000;
/// Zeca's journal, each past day summed up by a small model (M4): one request a day, a few more
/// after days away.
pub const JOURNAL: &str = "journal-summary";
/// A conversation named by a small model (T3): one request per conversation, and each *Name again*.
pub const TITLES: &str = "chat-titles";
pub const TITLES_BUDGET: usize = 40;
pub const JOURNAL_BUDGET: usize = 8;
/// Memory suggestions (M6): a small model reads a finished conversation; one per conversation.
pub const SUGGEST: &str = "memory-suggest";
pub const SUGGEST_BUDGET: usize = 20;
/// Zeca's sleep (M8): one call a day; a few more for a day whose call failed (it is tried again on
/// a later pass).
pub const SLEEP: &str = "sleep";
pub const SLEEP_BUDGET: usize = 4;
/// A scheduled task's run (section 5, S4): an engine called on the user's behalf with no click at
/// that moment. One admission per run; a task every hour is 24 a day, so two of those fit.
pub const ROUTINES: &str = "routines";
pub const ROUTINES_BUDGET: usize = 48;
/// Settings' *Check access* for GitHub (GH1r): a click, so no switch; up to two reads each.
pub const GITHUB_CHECK: &str = "github-check";
pub const GITHUB_CHECK_BUDGET: usize = 20;
pub const CLEANUP: &str = "dictation-cleanup";
pub const CLEANUP_BUDGET: usize = 2000;
pub const MEETING_SUMMARY: &str = "meeting-summary";
pub const MEETING_SUMMARY_BUDGET: usize = 20;
pub const VOICE_REALTIME: &str = "voice-realtime";
pub const VOICE_CONSULTATION: &str = "voice-consultation";
pub const VOICE_CONSULTATION_BUDGET: usize = 20;
pub const VOICE_CODEX_CONSULTATION: &str = "voice-codex-consultation";
pub const VOICE_CODEX_CONSULTATION_BUDGET: usize = 20;
/// The update notice (FF4): one look at the releases list a day; a few more for *Check now*.
pub const UPDATE: &str = "update";
pub const UPDATE_BUDGET: usize = 4;
/// Settings' *Check now*: a click, so no switch, but its own budget and trace.
pub const UPDATE_NOW: &str = "update-now";
const DAY_MS: i64 = 24 * 3600 * 1000;
const DAY: Duration = Duration::from_secs(24 * 3600);

/// Own a durable admission until its async caller receives it, including detached blocking work.
pub(crate) struct Reservation {
    span: Option<Span>,
    directory: std::path::PathBuf,
    started: Instant,
}
impl Reservation {
    pub(crate) fn new(span: Span, directory: std::path::PathBuf) -> Self {
        Self {
            span: Some(span),
            directory,
            started: Instant::now(),
        }
    }
    pub(crate) fn take(mut self) -> Option<Span> {
        self.span.take()
    }
}
impl Drop for Reservation {
    fn drop(&mut self) {
        if let Some(mut span) = self.span.take() {
            span.end_ms = span
                .start_ms
                .saturating_add(i64::try_from(self.started.elapsed().as_millis()).unwrap_or(i64::MAX));
            span.status = "error".into();
            span.attrs["vults.outcome"] = json!("cancelled");
            if let Ok(mut store) = vults_store::Store::open_current(&self.directory) {
                let _ = store.finish_request(&span);
            }
        }
    }
}

/// The features whose account lives on a machine: a plan's usage read, its banked resets, and
/// using one. Each has one budget and one trace per machine (docs/dev/wsl.md, Q11): what is read
/// of a distro's account never spends this computer's budget. Their switches stay one per
/// feature.
const PER_MACHINE: [&str; 5] = [USAGE, CLAUDE_USAGE, CODEX_RESET, CLAUDE_RESETS_READ, CLAUDE_RESET];

/// The gate's key of `feature` on `machine`: the feature's own name for this computer (so its
/// budget and traces from before machines still count), `<feature>@<machine>` for another.
pub fn on(feature: &str, machine: &vults_protocol::MachineId) -> String {
    if machine.is_local() {
        feature.to_owned()
    } else {
        format!("{feature}@{machine}")
    }
}

/// A key's feature and, when it is another machine's, that machine as written.
fn parts(key: &str) -> (&str, Option<&str>) {
    match key.split_once('@') {
        Some((feature, machine)) => (feature, Some(machine)),
        None => (key, None),
    }
}

/// The feature a key is counted as: its own, or none when it names a machine and the feature
/// has no budget per machine (so no key can be made up to get a second budget).
fn base(key: &str) -> Option<&str> {
    match parts(key) {
        (feature, None) => Some(feature),
        (feature, Some(_)) => PER_MACHINE.contains(&feature).then_some(feature),
    }
}

/// Requests one feature may make in any 24 hours, on each machine for the features that have
/// an account there. A feature not named here has none: it must choose its budget before its
/// first request.
pub fn budget(feature: &str) -> usize {
    let Some(feature) = base(feature) else {
        return 0;
    };
    match feature {
        USAGE | CLAUDE_USAGE => USAGE_BUDGET,
        CODEX_RESET | CLAUDE_RESET => RESET_BUDGET,
        CLAUDE_RESETS_READ => CLAUDE_RESETS_READ_BUDGET,
        MODEL_PRICES => 120,
        GITHUB_CHECK => GITHUB_CHECK_BUDGET,
        UPDATE | UPDATE_NOW => UPDATE_BUDGET,
        WEB => WEB_BUDGET,
        PHONE => PHONE_BUDGET,
        JOURNAL => JOURNAL_BUDGET,
        TITLES => TITLES_BUDGET,
        SUGGEST => SUGGEST_BUDGET,
        SLEEP => SLEEP_BUDGET,
        ROUTINES => ROUTINES_BUDGET,
        CLEANUP => CLEANUP_BUDGET,
        MEETING_SUMMARY => MEETING_SUMMARY_BUDGET,
        VOICE_CONSULTATION => VOICE_CONSULTATION_BUDGET,
        VOICE_CODEX_CONSULTATION => VOICE_CODEX_CONSULTATION_BUDGET,
        meeting_assets::FEATURE => meeting_assets::BUDGET,
        "github" | "gitlab" | "gitea" => CONNECTOR_BUDGET,
        _ => 0,
    }
}

/// Is `feature` switched on in these settings? The gate asks before every request.
pub fn switched_on(s: &crate::settings::Settings, feature: &str) -> bool {
    // Another machine's key opens only for a distro the user turned on (with its Lab), and
    // then by the feature's one switch.
    let feature = match parts(feature) {
        (feature, None) => feature,
        (feature, Some(machine)) => {
            let known = machine
                .parse::<vults_protocol::MachineId>()
                .is_ok_and(|machine| s.machines_on().contains(&machine));
            if !known || !PER_MACHINE.contains(&feature) {
                return false;
            }
            feature
        }
    };
    if feature == VOICE_CODEX_CONSULTATION {
        vults_chat::consult_codex::SUBSCRIPTION_AUTH_QUALIFIED
            && s.voice_codex_consultation
            && s.voice_codex_consultation_budget.is_some()
    } else if feature == VOICE_CONSULTATION {
        s.voice_consultation && s.voice_consultation_budget.is_some()
    } else if feature == VOICE_REALTIME {
        s.voice_realtime.enabled()
    } else if feature == meeting_assets::FEATURE {
        false
    } else if feature == MEETING_SUMMARY {
        s.meeting_summary && s.meeting_summary_budget.is_some()
    } else if feature == CLEANUP {
        s.dictation_cleanup && s.dictation_cleanup_budget.is_some()
    } else if feature == GITHUB_CHECK {
        true
    } else if feature == MODEL_PRICES {
        s.price_updates
    } else if feature == UPDATE {
        s.update_consent.allows_checks()
    } else if feature == UPDATE_NOW {
        cfg!(feature = "update-notice")
    } else if feature == CLAUDE_USAGE {
        s.claude_usage
    } else if feature == USAGE || feature == CODEX_RESET {
        s.codex_usage.unwrap_or(false)
    } else if feature == CLAUDE_RESETS_READ || feature == CLAUDE_RESET {
        // Claude's banked resets follow Claude usage (settings::claude_resets).
        s.claude_usage
    } else if feature == WEB {
        s.web
    } else if feature == PHONE {
        s.phone
    } else if feature == JOURNAL {
        s.memory && s.journal_summary
    } else if feature == TITLES {
        s.chat_titles
    } else if feature == SUGGEST {
        s.memory && s.memory_suggest
    } else if feature == SLEEP {
        s.memory && s.sleep
    } else if feature == ROUTINES {
        // Its own switch, and only while the Lab is on.
        s.routines && vults_core::labs::on(&s.labs, vults_core::labs::Lab::ScheduledTasks)
    } else {
        s.connectors.get(feature).copied().unwrap_or(false)
    }
}

/// Reads back the last day's requests of a key the gate was not built with.
type LateSeed = Box<dyn Fn(&str) -> Vec<i64> + Send + Sync>;

pub struct NetGate {
    /// Is this feature (a connector, or the usage read) switched on by the user?
    switch: Box<dyn Fn(&str) -> bool + Send + Sync>,
    budget: Box<dyn Fn(&str) -> usize + Send + Sync>,
    /// When each connector's recent requests went out, on the monotonic clock: a
    /// wall clock set back or forward never resets the budget or locks a connector out.
    sent: Mutex<BTreeMap<String, VecDeque<Instant>>>,
    /// Where each request's span goes.
    trace: Box<dyn Fn(Span) + Send + Sync>,
    /// The last day's requests of a key first asked for after the gate was built (another
    /// machine's, turned on later): read back once, as the seed is, so a restart gives it no
    /// fresh budget either.
    late: Option<LateSeed>,
    /// This run's clock at the gate's start, to place those times on it.
    born: (Instant, i64),
}

impl NetGate {
    pub fn new(
        switch: impl Fn(&str) -> bool + Send + Sync + 'static,
        budget: impl Fn(&str) -> usize + Send + Sync + 'static,
        seed: BTreeMap<String, Vec<i64>>,
        trace: impl Fn(Span) + Send + Sync + 'static,
    ) -> Self {
        // The traces' wall-clock times, once, as instants on this run's clock.
        let (now, now_ms) = (Instant::now(), crate::traces::now_ms());
        let at = |t: i64| now.checked_sub(Duration::from_millis(u64::try_from(now_ms - t).unwrap_or(0)));
        let sent = seed
            .into_iter()
            .map(|(k, v)| (k, v.into_iter().filter_map(at).collect()))
            .collect();
        Self {
            switch: Box::new(switch),
            budget: Box::new(budget),
            sent: Mutex::new(sent),
            trace: Box::new(trace),
            late: None,
            born: (now, now_ms),
        }
    }

    /// With the last day's requests of a key the seed did not hold, read when it is first asked.
    pub fn with_late_seed(mut self, late: impl Fn(&str) -> Vec<i64> + Send + Sync + 'static) -> Self {
        self.late = Some(Box::new(late));
        self
    }

    /// A key's recent requests, read back first when the gate never held it.
    fn times<'a>(
        &self,
        sent: &'a mut BTreeMap<String, VecDeque<Instant>>,
        key: &str,
    ) -> &'a mut VecDeque<Instant> {
        if !sent.contains_key(key)
            && let Some(late) = &self.late
        {
            let (born, born_ms) = self.born;
            let at =
                |t: i64| born.checked_sub(Duration::from_millis(u64::try_from(born_ms - t).unwrap_or(0)));
            sent.insert(key.to_owned(), late(key).into_iter().filter_map(at).collect());
        }
        sent.entry(key.to_owned()).or_default()
    }

    /// How long ago `key`'s last request went out, restarts included; none when none did in the
    /// last day. For a read that must not be repeated by an app started again and again.
    pub fn since_last(&self, key: &str) -> Option<Duration> {
        let mut sent = self.sent.lock().ok()?;
        let now = Instant::now();
        self.times(&mut sent, key)
            .iter()
            .map(|at| now.saturating_duration_since(*at))
            .min()
    }

    fn allow_at(&self, connector: &str, now: Instant) -> bool {
        if !(self.switch)(connector) {
            crate::flight::record(crate::flight::Kind::Gate, connector, "denied switch=off");
            return false;
        }
        let Ok(mut sent) = self.sent.lock() else {
            crate::flight::record(crate::flight::Kind::Gate, connector, "denied lock");
            return false;
        };
        let times = self.times(&mut sent, connector);
        // Whatever their order (a seed, a clock): only the last 24 hours count.
        times.retain(|t| now.duration_since(*t) < DAY);
        let budget = (self.budget)(connector);
        if times.len() >= budget {
            tracing::warn!(connector, budget, "daily request budget spent");
            crate::flight::record(
                crate::flight::Kind::Gate,
                connector,
                format!("denied budget={budget}"),
            );
            return false;
        }
        times.push_back(now);
        crate::flight::record(
            crate::flight::Kind::Gate,
            connector,
            format!("admitted count={}/{budget}", times.len()),
        );
        true
    }
}

impl vults_connectors::Gate for NetGate {
    fn allow(&self, connector: &str) -> bool {
        connector != CLEANUP
            && connector != MEETING_SUMMARY
            && connector != VOICE_REALTIME
            && connector != VOICE_CONSULTATION
            && connector != VOICE_CODEX_CONSULTATION
            && connector != meeting_assets::FEATURE
            && self.allow_at(connector, Instant::now())
    }

    fn done(&self, connector: &str, ok: bool, took: Duration) {
        let end_ms = crate::traces::now_ms();
        let took_ms = i64::try_from(took.as_millis()).unwrap_or(0);
        (self.trace)(request_span(connector, ok, end_ms - took_ms, end_ms));
    }
}

impl NetGate {
    /// N3 needs a durable admission before sending, including local calls and interrupted attempts.
    #[cfg(any(target_os = "linux", windows, test))]
    pub fn reserve_cleanup(
        &self,
        store: &mut vults_store::Store,
        identity: &str,
        provider: &str,
        model: &str,
        local: bool,
    ) -> Option<Span> {
        self.reserve_text(store, identity, CLEANUP, provider, model, local)
    }

    pub fn reserve_meeting_summary(
        &self,
        store: &mut vults_store::Store,
        identity: &str,
        provider: &str,
        model: &str,
        local: bool,
    ) -> Option<Span> {
        self.reserve_text(store, identity, MEETING_SUMMARY, provider, model, local)
    }
    #[cfg(any(target_os = "linux", test))]
    pub fn reserve_voice_consultation(&self, store: &mut vults_store::Store, identity: &str) -> Option<Span> {
        self.reserve_text(
            store,
            identity,
            VOICE_CONSULTATION,
            "claude",
            vults_chat::summary::MODEL,
            false,
        )
    }

    #[cfg(any(target_os = "linux", test))]
    pub fn reserve_codex_consultation(&self, store: &mut vults_store::Store, identity: &str) -> Option<Span> {
        self.reserve_text(
            store,
            identity,
            VOICE_CODEX_CONSULTATION,
            "codex",
            vults_chat::consult_codex::MODEL,
            false,
        )
    }

    fn reserve_text(
        &self,
        store: &mut vults_store::Store,
        identity: &str,
        feature: &str,
        provider: &str,
        model: &str,
        local: bool,
    ) -> Option<Span> {
        if !self.allow_at(feature, Instant::now()) {
            return None;
        }
        let now = crate::traces::now_ms();
        let mut span = request_span(feature, false, now, now);
        span.status = "started".into();
        span.attrs["vults.provider"] = json!(provider);
        span.attrs["gen_ai.request.model"] = json!(model);
        span.attrs["vults.local"] = json!(local);
        store
            .reserve_request(identity, feature, budget(feature), &span)
            .ok()
            .filter(|ok| *ok)
            .map(|_| span)
    }
}

/// The app's one gate, built on first use with the user's switches and the last day's requests.
pub fn shared(app: &AppHandle) -> Arc<NetGate> {
    static GATE: OnceLock<Arc<NetGate>> = OnceLock::new();
    GATE.get_or_init(|| {
        let mut features: Vec<&str> = vults_connectors::all().iter().map(|c| c.id()).collect();
        features.push(USAGE);
        features.push(CLAUDE_USAGE);
        features.push(CODEX_RESET);
        features.push(CLAUDE_RESETS_READ);
        features.push(CLAUDE_RESET);
        features.push(MODEL_PRICES);
        features.push(GITHUB_CHECK);
        features.push(UPDATE);
        features.push(UPDATE_NOW);
        features.push(WEB);
        features.push(PHONE);
        features.push(JOURNAL);
        features.push(TITLES);
        features.push(SUGGEST);
        features.push(SLEEP);
        features.push(ROUTINES);
        features.push(CLEANUP);
        features.push(MEETING_SUMMARY);
        features.push(VOICE_CONSULTATION);
        features.push(VOICE_CODEX_CONSULTATION);
        let handle = app.clone();
        Arc::new(
            NetGate::new(
                move |feature| {
                    use tauri::Manager;
                    handle
                        .state::<crate::settings::SettingsState>()
                        .0
                        .lock()
                        .is_ok_and(|s| switched_on(&s, feature))
                },
                budget,
                seed(&features),
                |span| crate::writer::send(crate::writer::Job::Span(span)),
            )
            // A machine's own key is not known at start: its last day is read at its first ask.
            .with_late_seed(|key| seed(&[key]).remove(key).unwrap_or_default()),
        )
    })
    .clone()
}

/// A gated connector request that still leaves a failure trace if its caller is cancelled.
pub(crate) struct ConnectorRequest {
    gate: Arc<NetGate>,
    feature: &'static str,
    started: Instant,
    finished: bool,
}

pub(crate) fn connector_request(app: &AppHandle, feature: &'static str) -> Option<ConnectorRequest> {
    let gate = shared(app);
    vults_connectors::Gate::allow(&*gate, feature).then(|| ConnectorRequest {
        gate,
        feature,
        started: Instant::now(),
        finished: false,
    })
}

impl ConnectorRequest {
    pub(crate) fn finish(mut self, ok: bool) {
        vults_connectors::Gate::done(&*self.gate, self.feature, ok, self.started.elapsed());
        self.finished = true;
    }
}

impl Drop for ConnectorRequest {
    fn drop(&mut self) {
        if !self.finished {
            vults_connectors::Gate::done(&*self.gate, self.feature, false, self.started.elapsed());
        }
    }
}

/// The name of a connector's request spans; also how the budget is counted back at start.
pub fn span_name(connector: &str) -> String {
    format!("request {connector}")
}

fn request_span(connector: &str, ok: bool, start_ms: i64, end_ms: i64) -> Span {
    let (target, machine) = parts(connector);
    let mut attrs = json!({ "vults.feature": feature(connector), "vults.target": target });
    // Another machine's request says whose: each machine has its own trace (Q11).
    if let Some(machine) = machine {
        attrs["vults.machine"] = json!(machine);
    }
    Span {
        trace: crate::traces::new_id(),
        span: crate::traces::new_id(),
        parent: None,
        name: span_name(connector),
        kind: "request".into(),
        start_ms,
        end_ms,
        status: if ok { "ok" } else { "error" }.into(),
        attrs,
    }
}

fn feature(key: &str) -> &'static str {
    match parts(key).0 {
        USAGE | CLAUDE_USAGE | MODEL_PRICES | CLAUDE_RESETS_READ => "usage",
        CODEX_RESET | CLAUDE_RESET => "plan-reset",
        WEB => "web",
        PHONE => "phone",
        JOURNAL => "journal",
        TITLES => "chat-titles",
        SUGGEST => "memory",
        SLEEP => "sleep",
        ROUTINES => "routines",
        CLEANUP => "dictation-cleanup",
        MEETING_SUMMARY => "meeting-summary",
        VOICE_CONSULTATION => "voice-consultation",
        VOICE_CODEX_CONSULTATION => "voice-codex-consultation",
        meeting_assets::FEATURE => "meeting-assets",
        _ => "connectors",
    }
}

/// Each feature's requests of the last 24 hours, read back from the traces, so a restart does not
/// give a fresh budget.
pub fn seed(features: &[&str]) -> BTreeMap<String, Vec<i64>> {
    let since = crate::traces::now_ms() - DAY_MS;
    let store = vults_store::Store::open(&crate::history::dir());
    features
        .iter()
        .map(|c| {
            let times = if matches!(
                *c,
                CLEANUP | MEETING_SUMMARY | VOICE_CONSULTATION | VOICE_CODEX_CONSULTATION
            ) {
                store
                    .as_ref()
                    .ok()
                    .and_then(|s| s.request_attempt_starts(c, since).ok())
                    .unwrap_or_else(|| vec![crate::traces::now_ms(); budget(c)])
            } else {
                store
                    .as_ref()
                    .ok()
                    .and_then(|s| s.span_starts("request", &span_name(c), since).ok())
                    .unwrap_or_default()
            };
            (c.to_string(), times)
        })
        .collect()
}

#[cfg(test)]
mod tests {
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
    fn a_scheduled_run_needs_its_switch_and_the_lab_and_has_a_budget_of_its_own() {
        let mut s = crate::settings::Settings::default();
        assert!(!switched_on(&s, ROUTINES), "off until the user turns it on");
        s.routines = true;
        assert!(
            !switched_on(&s, ROUTINES),
            "the switch alone, without the Lab, opens nothing"
        );
        s.labs.insert("scheduled-tasks".into(), true);
        assert!(switched_on(&s, ROUTINES));
        s.routines = false;
        assert!(!switched_on(&s, ROUTINES), "the Lab alone opens nothing either");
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
}
