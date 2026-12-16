//! The network gate (ADR 0004; docs/safety.md): every request the app makes on its own, without a
//! click at that moment, asks here first. Each feature has the user's switch, a budget over the
//! last 24 hours, and a local trace of each request (a `request` span). Today: the connectors'
//! polls, the update notice's look at the releases list, the Codex usage read, a plan's banked
//! resets (read, and used on a confirmed click), Zeca's web tools, the phone's relay, the journal's daily
//! summary, the memory's suggestions, Zeca's sleep, scheduled tasks' runs, opted-in dictation
//! clean-up, meeting summaries, tool-free voice consultations and skill packs installed by a click.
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
/// Antigravity's CLI usage probe (`agy usage --json`), at most 400 reads per day, behind
/// **Antigravity usage**.
pub const ANTIGRAVITY_USAGE: &str = "antigravity-usage";
/// Grok Build's CLI usage probe (`grok usage --json`), at most 400 reads per day, behind **Grok usage**.
pub const GROK_USAGE: &str = "grok-usage";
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
/// The deep memory's digest (ADR 0009): one call per quiet session; a day of 20 is the lesson of
/// a digest that once spent a whole plan unasked.
pub const DIGEST: &str = "memory-digest";
pub const DIGEST_BUDGET: usize = 20;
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
/// A community skill pack the user clicked Install or Update on (SPEC-7c): a click, so no switch;
/// one GET per file, about 35 for every pack, so a day of trying them all twice fits.
pub const SKILL_PACKS: &str = "skill-packs";
pub const SKILL_PACKS_BUDGET: usize = 100;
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
        USAGE | CLAUDE_USAGE | ANTIGRAVITY_USAGE | GROK_USAGE => USAGE_BUDGET,
        CODEX_RESET | CLAUDE_RESET => RESET_BUDGET,
        CLAUDE_RESETS_READ => CLAUDE_RESETS_READ_BUDGET,
        MODEL_PRICES => 120,
        GITHUB_CHECK => GITHUB_CHECK_BUDGET,
        SKILL_PACKS => SKILL_PACKS_BUDGET,
        UPDATE | UPDATE_NOW => UPDATE_BUDGET,
        WEB => WEB_BUDGET,
        PHONE => PHONE_BUDGET,
        JOURNAL => JOURNAL_BUDGET,
        TITLES => TITLES_BUDGET,
        SUGGEST => SUGGEST_BUDGET,
        SLEEP => SLEEP_BUDGET,
        DIGEST => DIGEST_BUDGET,
        ROUTINES => ROUTINES_BUDGET,
        CLEANUP => CLEANUP_BUDGET,
        MEETING_SUMMARY => MEETING_SUMMARY_BUDGET,
        VOICE_CONSULTATION => VOICE_CONSULTATION_BUDGET,
        VOICE_CODEX_CONSULTATION => VOICE_CODEX_CONSULTATION_BUDGET,
        meeting_assets::FEATURE => meeting_assets::BUDGET,
        // Built-in or from a pack: the connectors' registry says, not a list here.
        f if vults_connectors::is_connector(f) => CONNECTOR_BUDGET,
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
    } else if feature == ANTIGRAVITY_USAGE {
        s.antigravity_usage.unwrap_or(false)
    } else if feature == GROK_USAGE {
        s.grok_usage
    } else if feature == GITHUB_CHECK || feature == SKILL_PACKS {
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
    } else if feature == DIGEST {
        s.memory && vults_core::labs::on(&s.labs, vults_core::labs::Lab::DeepMemoryDigest)
    } else if feature == ROUTINES {
        // Its own switch in Settings → Scheduled tasks.
        s.routines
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
        features.extend([
            USAGE,
            CLAUDE_USAGE,
            ANTIGRAVITY_USAGE,
            GROK_USAGE,
            CODEX_RESET,
            CLAUDE_RESETS_READ,
            CLAUDE_RESET,
            MODEL_PRICES,
            GITHUB_CHECK,
            UPDATE,
            UPDATE_NOW,
            WEB,
            PHONE,
            JOURNAL,
            TITLES,
            SUGGEST,
            SLEEP,
            DIGEST,
            ROUTINES,
            CLEANUP,
            MEETING_SUMMARY,
            VOICE_CONSULTATION,
            VOICE_CODEX_CONSULTATION,
            SKILL_PACKS,
        ]);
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
        USAGE | CLAUDE_USAGE | ANTIGRAVITY_USAGE | GROK_USAGE | MODEL_PRICES | CLAUDE_RESETS_READ => "usage",
        CODEX_RESET | CLAUDE_RESET => "plan-reset",
        WEB => "web",
        PHONE => "phone",
        JOURNAL => "journal",
        TITLES => "chat-titles",
        SUGGEST => "memory",
        SLEEP => "sleep",
        DIGEST => "memory-digest",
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
#[path = "gate_tests.rs"]
mod tests;
