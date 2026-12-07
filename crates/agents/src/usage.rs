//! The subscription's usage, as each CLI hands it out. Never read through a token of ours: only
//! what the CLI itself reports.

use serde::Serialize;
use serde_json::Value;
use vults_protocol::AgentKind;

/// Which subscription plan a usage window or source belongs to.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[serde(rename_all = "lowercase")]
pub enum PlanAgent {
    Claude,
    Codex,
    Antigravity,
    Grok,
}

impl PlanAgent {
    pub fn from_kind(kind: AgentKind) -> Option<Self> {
        match kind {
            AgentKind::Claude => Some(Self::Claude),
            AgentKind::Codex => Some(Self::Codex),
            _ => None,
        }
    }
}

impl PartialEq<AgentKind> for PlanAgent {
    fn eq(&self, other: &AgentKind) -> bool {
        Self::from_kind(*other) == Some(*self)
    }
}

/// One rate-limit window ("5 hours", "a week") and how much of it is used.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Window {
    pub agent: PlanAgent,
    /// The window's length. Codex's slots say nothing about it: on some plans the first slot is
    /// the weekly window and there is no 5-hour one.
    pub minutes: u32,
    pub used_percent: u8,
    /// Epoch seconds.
    pub resets_at: Option<i64>,
    /// What the window counts when it is not the whole plan: a model's own weekly allowance (its
    /// name), [`SPEND`] for a monthly spend cap, [`CREDITS`] for Codex's monthly credit limit.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scope: Option<String>,
}

/// The scope of a monthly spend cap (Claude's extra usage).
pub const SPEND: &str = "spend";
/// The scope of Codex's monthly credit limit.
pub const CREDITS: &str = "credits";
/// A month, for windows the CLI gives no length.
const MONTH: u32 = 30 * 1440;

/// A garbled payload (a ratio sent as a percentage, milliseconds sent as seconds) shows nothing
/// rather than a wrong gauge: a little over 100 is real overuse, far over it is not a percentage.
const MAX_PERCENT: f64 = 200.0;
/// No plan's window resets further out than this; a later time is not epoch seconds.
const MAX_RESET_AHEAD: i64 = 400 * 24 * 3600;

/// `now` is epoch seconds, to judge the reset time.
fn window(agent: PlanAgent, minutes: u32, used: f64, resets_at: Option<i64>, now: i64) -> Option<Window> {
    if !(0.0..=MAX_PERCENT).contains(&used) {
        return None;
    }
    Some(Window {
        agent,
        minutes,
        used_percent: used.round().min(100.0) as u8,
        resets_at: resets_at.filter(|t| *t <= now + MAX_RESET_AHEAD),
        scope: None,
    })
}

fn scoped(w: Option<Window>, scope: &str) -> Option<Window> {
    w.map(|w| Window {
        scope: Some(scope.to_owned()),
        ..w
    })
}

/// From the result of `account/rateLimits/read` (`codex app-server`), shortest window first.
/// `now` is epoch seconds.
pub fn codex(result: &Value, now: i64) -> Vec<Window> {
    // New servers identify the authoritative quota by bucket. Do not substitute another
    // model's allowance when a legacy top-level snapshot disagrees with it.
    let limits = result
        .get("rateLimitsByLimitId")
        .and_then(|all| all.get("codex"))
        .unwrap_or(&result["rateLimits"]);
    let monthly_plan = matches!(limits["planType"].as_str(), Some("free" | "go"));
    let mut windows: Vec<Window> = [("primary", monthly_plan.then_some(MONTH)), ("secondary", None)]
        .iter()
        .filter_map(|(slot, fallback)| {
            let w = &limits[*slot];
            let minutes = match w["windowDurationMins"].as_u64() {
                Some(m) => u32::try_from(m).ok()?,
                None => (*fallback)?,
            };
            window(
                PlanAgent::Codex,
                minutes,
                w["usedPercent"].as_f64()?,
                w["resetsAt"].as_i64(),
                now,
            )
        })
        .collect();
    let credit = &limits["individualLimit"];
    if let Some(left) = credit["remainingPercent"].as_f64() {
        windows.extend(scoped(
            window(
                PlanAgent::Codex,
                MONTH,
                100.0 - left,
                credit["resetsAt"].as_i64(),
                now,
            ),
            CREDITS,
        ));
    }
    windows.sort_by_key(|w| (w.minutes, w.scope.is_some()));
    windows
}

/// Banked resets of a plan's limit (Codex's `rateLimitResetCredits`): how many are left and when
/// the next one expires. Spent only on a click (`resets`, docs/adr/0007-plan-resets.md).
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Credits {
    pub agent: AgentKind,
    pub left: u32,
    /// Epoch seconds.
    pub next_expiry: Option<i64>,
    /// Claude: the banked resets by what they clear, each used on its own (Codex has one kind).
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub options: Vec<CreditOption>,
}

/// One kind of banked reset: `full` (the 5 hours and the week), `weekly`, `session` (the 5
/// hours) or `fable` (gives back what Fable used of the week), how many, and the first expiry.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct CreditOption {
    pub kind: &'static str,
    pub left: u32,
    pub expiry: Option<i64>,
}

/// From the same `account/rateLimits/read` result: none when the plan has no reset credits.
pub fn codex_credits(result: &Value, now: i64) -> Option<Credits> {
    let summary = &result["rateLimitResetCredits"];
    let left = u32::try_from(summary["availableCount"].as_u64()?).ok()?;
    let next_expiry = summary["credits"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|c| c["status"] == "available")
        .filter_map(|c| c["expiresAt"].as_i64())
        .filter(|t| *t > now && *t <= now + MAX_RESET_AHEAD)
        .min();
    Some(Credits {
        agent: AgentKind::Codex,
        left,
        next_expiry,
        options: Vec::new(),
    })
}

/// The session's cost so far, in US dollars, from Claude Code's statusLine input: what its tokens
/// would cost at API prices, which a subscription does not charge.
pub fn claude_cost(payload: &Value) -> Option<f64> {
    payload["cost"]["total_cost_usd"]
        .as_f64()
        .filter(|usd| usd.is_finite() && *usd >= 0.0)
}

/// The session's running time, including resumed runs, as the CLI reports it.
pub fn claude_elapsed(payload: &Value) -> Option<u64> {
    payload["cost"]["total_duration_ms"].as_u64()
}

/// The current context occupancy, not cumulative tokens or a subscription limit.
pub fn claude_context(payload: &Value) -> Option<f64> {
    payload["context_window"]["used_percentage"]
        .as_f64()
        .filter(|used| (0.0..=100.0).contains(used))
}

/// From Claude Code's statusLine input, relayed by the hook: `rate_limits.five_hour` and
/// `.seven_day`, each one there only while its window is open. `now` is epoch seconds.
pub fn claude(payload: &Value, now: i64) -> Vec<Window> {
    [("five_hour", 300), ("seven_day", 10080)]
        .iter()
        .filter_map(|(key, minutes)| {
            let w = &payload["rate_limits"][*key];
            window(
                PlanAgent::Claude,
                *minutes,
                w["used_percentage"].as_f64()?,
                w["resets_at"].as_i64(),
                now,
            )
        })
        .collect()
}

/// Claude Code's read-only `get_usage` control response. Unlike statusLine, percentages are
/// named `utilization` and reset times are RFC 3339. Missing windows remain unknown.
pub fn claude_account(payload: &Value, now: i64) -> Vec<Window> {
    if payload["rate_limits_available"] != true {
        return Vec::new();
    }
    let limits = &payload["rate_limits"];
    let mut windows: Vec<Window> = [("five_hour", 300), ("seven_day", 10080)]
        .into_iter()
        .filter_map(|(key, minutes)| {
            let value = &limits[key];
            window(
                PlanAgent::Claude,
                minutes,
                value["utilization"].as_f64()?,
                value["resets_at"].as_str().and_then(reset_seconds),
                now,
            )
        })
        .collect();
    // A model's own weekly allowance, named as the CLI names it.
    for entry in limits["model_scoped"].as_array().into_iter().flatten() {
        let Some(name) = entry["display_name"].as_str().filter(|n| !n.trim().is_empty()) else {
            continue;
        };
        let Some(used) = entry["utilization"].as_f64() else {
            continue;
        };
        let resets = entry["resets_at"].as_str().and_then(reset_seconds);
        windows.extend(scoped(
            window(PlanAgent::Claude, 10080, used, resets, now),
            name.trim(),
        ));
    }
    if let Some(used) = spend_percent(&limits["extra_usage"]) {
        windows.extend(scoped(window(PlanAgent::Claude, MONTH, used, None, now), SPEND));
    }
    windows
}

/// A plan's name as its card shows it: Claude's `subscriptionType` (`claude_max_subscription`,
/// `pro`) or Codex's `planType` (`plus`, `pro`), as a short product word. A product name, so never
/// translated; anything odd (long, or not plain letters and digits) shows no name rather than junk.
pub fn plan_name(raw: &str) -> Option<String> {
    let squashed: String = raw
        .chars()
        .filter(|c| !matches!(c, ' ' | '_' | '-'))
        .collect::<String>()
        .to_ascii_lowercase();
    let known = match squashed.as_str() {
        "" => return None,
        "claudemaxsubscription" | "claudemax5xsubscription" | "max" | "maxplan" | "max5" => "Max",
        "claudemax20xsubscription" | "max20" => "Max 20x",
        "claudeprosubscription" | "pro" => "Pro",
        "claudeteamsubscription" | "team" => "Team",
        "claudeenterprisesubscription" | "enterprise" => "Enterprise",
        "claudefreesubscription" | "free" => "Free",
        "plus" => "Plus",
        "prolite" => "Pro Lite",
        "go" => "Go",
        "business" => "Business",
        "edu" => "Edu",
        _ => "",
    };
    if !known.is_empty() {
        return Some(known.into());
    }
    if raw.len() > 32
        || !raw
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '_' | '-'))
    {
        return None;
    }
    let words: Vec<String> = raw
        .split(['_', '-', ' '])
        .filter(|w| !w.is_empty())
        .map(|w| {
            let mut c = w.chars();
            c.next()
                .map(|f| f.to_ascii_uppercase().to_string() + &c.as_str().to_ascii_lowercase())
                .unwrap_or_default()
        })
        .collect();
    (!words.is_empty()).then(|| words.join(" "))
}

/// The plan Codex's `account/rateLimits/read` names, where it names one.
pub fn codex_plan(result: &Value) -> Option<String> {
    let limits = result
        .get("rateLimitsByLimitId")
        .and_then(|all| all.get("codex"))
        .unwrap_or(&result["rateLimits"]);
    limits["planType"].as_str().and_then(plan_name)
}

/// The plan Claude Code's own `initialize` answer names for the signed-in account; none for an API
/// key or a CLI that does not say.
pub fn claude_plan(init: &Value) -> Option<String> {
    let account = &init["account"];
    account["subscriptionType"]
        .as_str()
        .or_else(|| account["subscription_type"].as_str())
        .and_then(plan_name)
}

/// How much of the monthly spend cap is used, when extra usage is on and has a cap.
fn spend_percent(extra: &Value) -> Option<f64> {
    if extra["is_enabled"] != true {
        return None;
    }
    match (extra["used_credits"].as_f64(), extra["monthly_limit"].as_f64()) {
        (Some(used), Some(limit)) if limit > 0.0 => Some(used / limit * 100.0),
        _ => extra["utilization"].as_f64(),
    }
}

/// Parses `agy usage --json` output into quota windows, 5h before weekly within each group.
pub fn parse_antigravity_usage(raw: &str) -> Option<Vec<Window>> {
    let root: Value = serde_json::from_str(raw).ok()?;
    if root
        .get("status")
        .and_then(Value::as_str)
        .is_some_and(|s| s != "SUCCESS")
    {
        return None;
    }
    let groups = root.pointer("/command/data/groups")?.as_array()?;
    let mut windows = Vec::new();
    for group in groups {
        let group_name = group["name"].as_str().unwrap_or_default().trim();
        let mut group_windows = Vec::new();
        for bucket in group["buckets"].as_array().into_iter().flatten() {
            let minutes = match bucket["window"].as_str() {
                Some("5h") => 300,
                Some("weekly") => 10_080,
                _ => continue,
            };
            let Some(remaining) = bucket["remaining_fraction"].as_f64().filter(|f| f.is_finite()) else {
                continue;
            };
            let used_percent = ((1.0 - remaining.clamp(0.0, 1.0)) * 100.0).round() as u8;
            let resets_at = bucket["reset_time"]
                .as_str()
                .and_then(reset_seconds)
                .filter(|&t| t > 0);
            let id = bucket["id"].as_str().unwrap_or_default();
            let scope = if group_name == "Gemini Models" || id.starts_with("gemini-") {
                Some("Gemini".to_owned())
            } else if group_name == "Claude and GPT models" || id.starts_with("3p-") {
                Some("Claude & GPT".to_owned())
            } else if !group_name.is_empty() {
                Some(group_name.to_owned())
            } else {
                None
            };
            group_windows.push(Window {
                agent: PlanAgent::Antigravity,
                minutes,
                used_percent,
                resets_at,
                scope,
            });
        }
        group_windows.sort_by_key(|w| w.minutes);
        windows.extend(group_windows);
    }
    Some(windows)
}

pub(crate) fn reset_seconds(raw: &str) -> Option<i64> {
    let value: toml::value::Datetime = raw.parse().ok()?;
    let date = value.date?;
    let time = value.time?;
    let day = vults_core::looks::Date::new(i32::from(date.year), date.month, date.day);
    if vults_core::looks::Date::from_days(day.days()) != day {
        return None;
    }
    let offset = match value.offset? {
        toml::value::Offset::Z => 0,
        toml::value::Offset::Custom { minutes } => i64::from(minutes) * 60,
    };
    Some(
        day.days() * 86400
            + i64::from(time.hour) * 3600
            + i64::from(time.minute) * 60
            + i64::from(time.second?)
            - offset,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// 2026-10-02, when the fixtures were recorded.
    const NOW: i64 = 1790900000;

    #[test]
    fn native_claude_allowance_requires_explicit_availability_and_preserves_units() {
        let report = json!({"rate_limits_available":true,"rate_limits":{
            "five_hour":{"utilization":0,"resets_at":null},
            "seven_day":{"utilization":12.4,"resets_at":"2026-10-10T13:30:00.123+01:30"},
            "seven_day_opus":{"utilization":99}
        }});
        let got = claude_account(&report, NOW);
        assert_eq!(
            got.len(),
            2,
            "Do not mix a model-scoped allowance into the general plan"
        );
        assert_eq!((got[0].used_percent, got[0].resets_at), (0, None));
        assert_eq!(got[1].used_percent, 12);
        assert_eq!(got[1].resets_at, reset_seconds("2026-10-10T12:00:00Z"));
        assert!(got[1].resets_at.is_some());
        assert!(
            claude_account(
                &json!({"rate_limits_available":false,"rate_limits":report["rate_limits"]}),
                NOW
            )
            .is_empty()
        );
        for invalid in [json!(null), json!(-1), json!("12"), json!(250)] {
            assert!(claude_account(&json!({"rate_limits_available":true,"rate_limits":{"five_hour":{"utilization":invalid}}}),NOW).is_empty());
        }
        for invalid in ["2026-02-30T12:00:00Z", "2026-10-10T12:00:00", "not a date"] {
            assert_eq!(reset_seconds(invalid), None);
        }
        let bucket = json!({"primary":{"usedPercent":0,"windowDurationMins":300}});
        let codex = codex(
            &json!({"rateLimitsByLimitId":{"codex":bucket},"rateLimits":{"primary":{"usedPercent":99,"windowDurationMins":300}}}),
            NOW,
        );
        assert_eq!(
            codex[0].used_percent, 0,
            "The keyed bucket outranks the legacy copy"
        );
    }

    #[test]
    fn implausible_values_show_nothing() {
        let line = |pct: f64, reset: i64| {
            let five = json!({ "used_percentage": pct, "resets_at": reset });
            claude(&json!({ "rate_limits": { "five_hour": five } }), NOW)
        };
        // A little past 100 is real overuse: the gauge is full.
        assert_eq!(line(150.0, NOW + 60)[0].used_percent, 100);
        assert!(line(250.0, NOW + 60).is_empty());
        assert!(line(-1.0, NOW + 60).is_empty());
        // Milliseconds where seconds belong: the window stays, its reset time goes.
        let w = &line(10.0, NOW * 1000)[0];
        assert_eq!((w.used_percent, w.resets_at), (10, None));
        // A reset already past is only stale, not wrong.
        assert_eq!(line(10.0, NOW - 60)[0].resets_at, Some(NOW - 60));
    }

    #[test]
    fn claude_session_metrics_keep_unknown_distinct_from_zero() {
        let start: Value =
            serde_json::from_str(include_str!("../tests/fixtures/claude-statusline-start.json")).unwrap();
        assert_eq!(claude_elapsed(&start), Some(705));
        assert_eq!(claude_context(&start), None);
        let report = |ms: Value, used: Value| json!({ "cost": { "total_duration_ms": ms }, "context_window": { "used_percentage": used } });
        let zero = report(json!(0), json!(0));
        assert_eq!(claude_elapsed(&zero), Some(0));
        assert_eq!(claude_context(&zero), Some(0.0));
        assert_eq!(claude_context(&report(json!(42), json!(37.5))), Some(37.5));
        for bad in [json!(null), json!(-1), json!(101), json!("42")] {
            assert_eq!(claude_context(&report(json!(42), bad)), None);
        }
        for bad in [json!(null), json!(-1), json!(1.5), json!("42")] {
            assert_eq!(claude_elapsed(&report(bad, json!(42))), None);
        }
    }

    #[test]
    fn claude_from_a_real_status_line() {
        // Claude Code 2.1.286: no usage before the session's first reply, then both windows.
        let mut lines = include_str!("../tests/fixtures/claude-statusline.jsonl").lines();
        let before: Value = serde_json::from_str(lines.next().unwrap()).unwrap();
        assert!(claude(&before, NOW).is_empty());
        let after: Value = serde_json::from_str(lines.next().unwrap()).unwrap();
        assert_eq!(
            claude(&after, NOW),
            vec![
                Window {
                    agent: PlanAgent::Claude,
                    minutes: 300,
                    used_percent: 23,
                    resets_at: Some(1790993400),
                    scope: None
                },
                Window {
                    agent: PlanAgent::Claude,
                    minutes: 10080,
                    used_percent: 12,
                    resets_at: Some(1791493200),
                    scope: None
                },
            ]
        );
        let half = json!({ "rate_limits": { "seven_day": { "used_percentage": 41.6 } } });
        assert_eq!(claude(&half, NOW)[0].used_percent, 42);
        assert_eq!(claude(&half, NOW)[0].resets_at, None);
    }

    #[test]
    fn codex_from_a_real_read() {
        // codex-cli 0.159.3, a "prolite" plan: the only window is the weekly one, in `primary`.
        let read: Value =
            serde_json::from_str(include_str!("../tests/fixtures/codex-rate-limits.json")).unwrap();
        assert_eq!(
            codex(&read["result"], NOW),
            vec![Window {
                agent: PlanAgent::Codex,
                minutes: 10080,
                used_percent: 0,
                resets_at: Some(1791580268),
                scope: None
            }]
        );
    }

    #[test]
    fn codex_windows_go_by_length_not_slot() {
        let result = json!({ "rateLimits": {
            "primary": { "usedPercent": 41, "windowDurationMins": 10080, "resetsAt": 2 },
            "secondary": { "usedPercent": 130, "windowDurationMins": 300, "resetsAt": null },
        }});
        let got = codex(&result, NOW);
        assert_eq!(got.iter().map(|w| w.minutes).collect::<Vec<_>>(), [300, 10080]);
        assert_eq!(got[0].used_percent, 100);
        assert_eq!(got[0].resets_at, None);
        assert!(codex(&json!({ "rateLimits": null }), NOW).is_empty());
        assert!(codex(&json!({}), NOW).is_empty());
    }

    #[test]
    fn claude_account_reads_model_rows_and_the_spend_cap() {
        let payload = json!({ "rate_limits_available": true, "rate_limits": {
            "five_hour": { "utilization": 10.0, "resets_at": null },
            "model_scoped": [
                { "display_name": "Opus", "utilization": 64.4, "resets_at": null },
                { "display_name": " ", "utilization": 5.0 },
                { "display_name": "Fable" },
            ],
            "extra_usage": { "is_enabled": true, "used_credits": 25.0, "monthly_limit": 100.0 },
        }});
        let got = claude_account(&payload, NOW);
        let rows: Vec<_> = got
            .iter()
            .map(|w| (w.minutes, w.used_percent, w.scope.as_deref()))
            .collect();
        assert_eq!(
            rows,
            [
                (300, 10, None),
                (10080, 64, Some("Opus")),
                (MONTH, 25, Some(SPEND))
            ]
        );
        let off = json!({ "rate_limits_available": true, "rate_limits": {
            "extra_usage": { "is_enabled": false, "utilization": 90.0 } } });
        assert!(
            claude_account(&off, NOW).is_empty(),
            "a cap that is off is no window"
        );
    }

    #[test]
    fn codex_reads_monthly_plans_and_the_credit_limit() {
        let free = json!({ "rateLimits": { "planType": "free",
            "primary": { "usedPercent": 30 },
            "individualLimit": { "remainingPercent": 75.0, "resetsAt": 2 } } });
        let rows: Vec<_> = codex(&free, NOW)
            .iter()
            .map(|w| (w.minutes, w.used_percent, w.scope.clone()))
            .collect();
        assert_eq!(rows, [(MONTH, 30, None), (MONTH, 25, Some(CREDITS.to_owned()))]);
        let paid = json!({ "rateLimits": { "planType": "pro", "primary": { "usedPercent": 30 } } });
        assert!(
            codex(&paid, NOW).is_empty(),
            "a paid plan's slot without a length is not guessed"
        );
    }

    #[test]
    fn codex_reset_credits_count_and_next_expiry() {
        let read = json!({ "rateLimitResetCredits": { "availableCount": 2, "credits": [
            { "status": "available", "expiresAt": NOW + 900 },
            { "status": "used", "expiresAt": NOW + 10 },
            { "status": "available", "expiresAt": NOW + 300 },
        ] } });
        assert_eq!(
            codex_credits(&read, NOW),
            Some(Credits {
                agent: AgentKind::Codex,
                left: 2,
                next_expiry: Some(NOW + 300),
                options: Vec::new(),
            })
        );
        assert_eq!(codex_credits(&json!({}), NOW), None, "no summary, no row");
    }

    #[test]
    fn plan_names_are_short_product_words_or_nothing() {
        assert_eq!(plan_name("claude_max_subscription").as_deref(), Some("Max"));
        assert_eq!(
            plan_name("claude_max_20x_subscription").as_deref(),
            Some("Max 20x")
        );
        assert_eq!(plan_name("pro").as_deref(), Some("Pro"));
        assert_eq!(plan_name("prolite").as_deref(), Some("Pro Lite"));
        assert_eq!(
            plan_name("self_serve_business").as_deref(),
            Some("Self Serve Business")
        );
        assert_eq!(plan_name(""), None);
        assert_eq!(plan_name("<script>"), None, "not plain words: no name");
        assert_eq!(plan_name(&"x".repeat(40)), None);
        let read: Value =
            serde_json::from_str(include_str!("../tests/fixtures/codex-rate-limits.json")).unwrap();
        assert_eq!(codex_plan(&read["result"]).as_deref(), Some("Pro Lite"));
        assert_eq!(
            claude_plan(&json!({ "account": { "subscriptionType": "pro" } })).as_deref(),
            Some("Pro")
        );
        assert_eq!(
            claude_plan(&json!({ "account": { "apiKeySource": "user" } })),
            None
        );
    }

    #[test]
    fn antigravity_usage_parses_groups_and_orders_5h_before_weekly() {
        let raw = r#"{
          "status": "SUCCESS",
          "command": {
            "name": "usage",
            "data": {
              "groups": [
                {
                  "name": "Gemini Models",
                  "buckets": [
                    { "id": "gemini-weekly", "window": "weekly", "remaining_fraction": 0.6899, "reset_time": "2026-12-10T21:52:10Z" },
                    { "id": "gemini-5h", "window": "5h", "remaining_fraction": 0.8048, "reset_time": "2026-12-04T16:36:44Z" }
                  ]
                },
                {
                  "name": "Claude and GPT models",
                  "buckets": [
                    { "id": "3p-weekly", "window": "weekly", "remaining_fraction": 1, "reset_time": "1970-01-01T00:00:00Z" },
                    { "id": "3p-5h", "window": "5h", "remaining_fraction": 1, "reset_time": "1970-01-01T00:00:00Z" }
                  ]
                }
              ]
            }
          }
        }"#;
        let got = parse_antigravity_usage(raw).expect("valid antigravity usage");
        assert_eq!(
            got,
            vec![
                Window {
                    agent: PlanAgent::Antigravity,
                    minutes: 300,
                    used_percent: 20,
                    resets_at: reset_seconds("2026-12-04T16:36:44Z"),
                    scope: Some("Gemini".into()),
                },
                Window {
                    agent: PlanAgent::Antigravity,
                    minutes: 10_080,
                    used_percent: 31,
                    resets_at: reset_seconds("2026-12-10T21:52:10Z"),
                    scope: Some("Gemini".into()),
                },
                Window {
                    agent: PlanAgent::Antigravity,
                    minutes: 300,
                    used_percent: 0,
                    resets_at: None,
                    scope: Some("Claude & GPT".into()),
                },
                Window {
                    agent: PlanAgent::Antigravity,
                    minutes: 10_080,
                    used_percent: 0,
                    resets_at: None,
                    scope: Some("Claude & GPT".into()),
                },
            ]
        );
        assert_eq!(
            serde_json::to_value(&got[0]).unwrap()["agent"],
            json!("antigravity")
        );
        assert_eq!(parse_antigravity_usage("not json"), None);
        assert_eq!(parse_antigravity_usage("{}"), None);
        assert_eq!(
            parse_antigravity_usage(r#"{"status":"ERROR","command":{"data":{"groups":[]}}}"#),
            None
        );
    }
}
