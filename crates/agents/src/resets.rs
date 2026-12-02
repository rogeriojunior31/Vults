//! Using a plan's banked reset (docs/adr/0007-plan-resets.md): what Claude's and Codex's answers
//! mean. Pure: the requests are made in `vults-chat`, behind the app's gate. Every parser fails
//! closed: an answer of another shape is never read as a reset.

use serde::Serialize;
use serde_json::Value;
use vults_protocol::AgentKind;

use crate::usage::{CreditOption, Credits, reset_seconds};

/// Claude Code's own files; `.claude.json` holds its project history and can grow.
const MAX_SIGN_IN_FILE: u64 = 64 * 1024 * 1024;

/// Claude Code's sign-in, read from its own files for one call to Anthropic (ADR 0007, option
/// C). Lives only inside that call: never stored, never logged, never part of an error. Its
/// `Debug` prints neither value.
#[derive(Clone, Default, PartialEq, Eq)]
pub struct SignIn {
    /// The OAuth access token; none when signed out.
    pub token: Option<String>,
    /// The organisation's id; none when not asked for or not there.
    pub organization: Option<String>,
}

impl std::fmt::Debug for SignIn {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SignIn")
            .field("token", &self.token.is_some())
            .field("organization", &self.organization.is_some())
            .finish()
    }
}

/// A file was there and could not be read as Claude Code writes it. Says nothing of its content.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Unreadable;

fn sign_in_json(path: &std::path::Path) -> Result<Option<Value>, Unreadable> {
    match std::fs::metadata(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(Unreadable),
        Ok(m) if m.len() > MAX_SIGN_IN_FILE => return Err(Unreadable),
        Ok(_) => {}
    }
    let text = std::fs::read_to_string(path).map_err(|_| Unreadable)?;
    serde_json::from_str(&text).map(Some).map_err(|_| Unreadable)
}

/// Whether `token` has the shape of an access token: printable ASCII, of a sane length. Checked
/// where it is read and again where it arrives from a distro's bridge.
pub fn token_ok(token: &str) -> bool {
    !token.is_empty() && token.len() <= 8192 && token.bytes().all(|b| b.is_ascii_graphic())
}

/// Whether `id` has the shape of an organisation's id: it becomes part of a request's path.
pub fn organization_ok(id: &str) -> bool {
    (1..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

/// Reads Claude Code's sign-in where `dirs` says its files are: this computer's for the app, a
/// distro's for its bridge. The organisation only when `organization` asks (using a reset
/// needs it; reading the count does not). A Mac keeps the sign-in in the Keychain, which is
/// never opened: signed out.
pub fn claude_sign_in(dirs: &crate::Dirs, organization: bool) -> Result<SignIn, Unreadable> {
    if cfg!(target_os = "macos") {
        return Ok(SignIn::default());
    }
    let credentials = dirs
        .agent("CLAUDE_CONFIG_DIR", ".claude")
        .join(".credentials.json");
    let token = sign_in_json(&credentials)?
        .and_then(|v| {
            v["claudeAiOauth"]["accessToken"]
                .as_str()
                .map(str::trim)
                .map(str::to_owned)
        })
        .filter(|t| token_ok(t));
    let organization = if organization && token.is_some() {
        sign_in_json(&crate::claude_state_file(dirs))?
            .and_then(|v| {
                v["oauthAccount"]["organizationUuid"]
                    .as_str()
                    .map(str::trim)
                    .map(str::to_owned)
            })
            .filter(|id| organization_ok(id))
    } else {
        None
    };
    Ok(SignIn { token, organization })
}

/// How one attempt to use a reset ended. Only [`ResetOutcome::Unconfirmed`] and
/// [`ResetOutcome::Failed`] are unsettled: the next attempt reuses their idempotency key, so a
/// retry can never spend a second reset.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ResetOutcome {
    /// One reset spent; the plan's windows were cleared.
    Reset,
    /// No window was limited: nothing was spent.
    NothingToReset,
    /// No reset is banked (or the one shown is no longer usable).
    NoCredit,
    /// This same attempt had already used its reset.
    AlreadyRedeemed,
    /// Claude: the sign-in was refused or could not be read.
    SignedOut,
    /// Claude: too many attempts; try again soon.
    RateLimited,
    /// Claude: resets are cooling down; try again later.
    CoolingDown,
    /// Asked, but the answer does not say whether a reset was spent.
    Unconfirmed,
    /// No answer (timeout, network, a server error, an answer of another shape).
    Failed,
}

impl ResetOutcome {
    /// A settled answer ends the attempt; an unsettled one keeps its key for the retry.
    pub fn settled(self) -> bool {
        !matches!(self, Self::Unconfirmed | Self::Failed)
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Reset => "reset",
            Self::NothingToReset => "nothing-to-reset",
            Self::NoCredit => "no-credit",
            Self::AlreadyRedeemed => "already-redeemed",
            Self::SignedOut => "signed-out",
            Self::RateLimited => "rate-limited",
            Self::CoolingDown => "cooling-down",
            Self::Unconfirmed => "unconfirmed",
            Self::Failed => "failed",
        }
    }
}

/// Codex's `account/rateLimitResetCredit/consume` result: `{ "outcome": … }`.
pub fn codex_claim(result: &Value) -> ResetOutcome {
    match result["outcome"].as_str() {
        Some("reset") => ResetOutcome::Reset,
        Some("nothingToReset") => ResetOutcome::NothingToReset,
        Some("noCredit") => ResetOutcome::NoCredit,
        Some("alreadyRedeemed") => ResetOutcome::AlreadyRedeemed,
        // An outcome this build does not know: maybe spent, so the key is kept.
        _ => ResetOutcome::Unconfirmed,
    }
}

/// Claude's `reset_rate_limits` answer: its HTTP status and, on 2xx, its JSON body.
pub fn claude_claim(status: u16, body: Option<&Value>) -> ResetOutcome {
    match status {
        429 => return ResetOutcome::RateLimited,
        401 | 403 => return ResetOutcome::SignedOut,
        200..=299 => {}
        _ => return ResetOutcome::Failed,
    }
    match body.and_then(|b| b["result"].as_str()) {
        Some("reset") => ResetOutcome::Reset,
        Some("not_limited") => ResetOutcome::NothingToReset,
        Some("already_used") => ResetOutcome::AlreadyRedeemed,
        Some("ineligible") => ResetOutcome::NoCredit,
        Some("cooldown") => ResetOutcome::CoolingDown,
        // `unavailable`, or a result this build does not know: unconfirmed, key kept.
        Some(_) => ResetOutcome::Unconfirmed,
        None => ResetOutcome::Failed,
    }
}

/// Claude's banked resets, from the `cedar_ember` block of its OAuth usage read: the count, the
/// next one's expiry, and the grant a click would use.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ClaudeResets {
    pub credits: Credits,
    /// The grant Claude names as the next to use; none when it names no usable one.
    pub next_grant: Option<String>,
    /// Per kind (see [`CreditOption`]), the grant a click on that kind uses: its first live one.
    pub grants: Vec<(&'static str, String)>,
    /// Grants Claude listed that are not offered, as `(kind, why, resets left)`: for the log, so a
    /// count that differs from Claude's own page can be explained. No id, nothing of the account.
    pub held: Vec<(&'static str, &'static str, u64)>,
}

/// Why a listed grant is not offered now; none for one that is.
fn held_reason(g: &Value, now: i64) -> Option<&'static str> {
    if live_grant(g, now).is_some() {
        return (g["resets_left"].as_u64() == Some(0)).then_some("none left");
    }
    Some(
        if g["id"].as_str().is_none_or(|id| !grant_id_ok(id)) || g["resets_left"].as_u64().is_none() {
            "not understood"
        } else if g.get("paused").and_then(Value::as_bool) == Some(true) {
            "paused"
        } else if g.get("usable_now").and_then(Value::as_bool) != Some(true) {
            "not usable now"
        } else {
            "expired or with an expiry not understood"
        },
    )
}

/// The kinds in the order the card offers them: the widest first.
pub const RESET_KINDS: [&str; 4] = ["full", "weekly", "session", "fable"];

/// Claude Code's own grouping: a grant that gives back weekly usage is a Fable reset, else its
/// declared type, else what it clears (the 5 hours only, other limits only, or both).
fn grant_kind(g: &Value) -> &'static str {
    if g.get("gives_back_weekly").and_then(Value::as_bool) == Some(true) {
        return "fable";
    }
    match g.get("type").and_then(Value::as_str) {
        Some("session") => return "session",
        Some("weekly") => return "weekly",
        Some("full") => return "full",
        _ => {}
    }
    let clears: Vec<&str> = g
        .get("clears")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    let session = clears.contains(&"five_hour");
    let other = clears.iter().any(|c| *c != "five_hour");
    match (session, other) {
        (true, false) => "session",
        (false, true) => "weekly",
        _ => "full",
    }
}

/// A grant id as Claude sends it; anything else is not sent back.
pub fn grant_id_ok(id: &str) -> bool {
    (1..=40).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_' || b == b'-')
}

/// An idempotency key Vults made and Claude accepts as a `request_id`.
pub fn request_id_ok(id: &str) -> bool {
    (1..=64).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// None when the account is not eligible or the block is not of the known shape. A grant counts
/// only while usable now, not paused, and before a well-formed expiry; the count is zero when the
/// next grant Claude names is not one of them (nothing to use).
pub fn claude_credits(block: &Value, now: i64) -> Option<ClaudeResets> {
    let block = block.as_object()?;
    if !block.get("eligible")?.as_bool()? {
        return None;
    }
    let grants = match block.get("grants") {
        None | Some(Value::Null) => &[][..],
        Some(Value::Array(grants)) => grants.as_slice(),
        Some(_) => return None,
    };
    let next_id = match block.get("next_grant_id") {
        None | Some(Value::Null) => None,
        Some(Value::String(id)) => Some(id.as_str()),
        Some(_) => return None,
    };
    let live: Vec<(&str, u64, Option<i64>, &'static str)> = grants
        .iter()
        .filter_map(|g| live_grant(g, now).map(|(id, n, ends)| (id, n, ends, grant_kind(g))))
        .collect();
    let next = live.iter().find(|(id, ..)| Some(*id) == next_id);
    let left = next.map_or(0, |_| live.iter().map(|(_, n, ..)| *n).sum::<u64>());
    // Each kind is offered on its own, as Claude Code does: a Fable reset is not a full one.
    let mut options = Vec::new();
    let mut by_kind = Vec::new();
    if next.is_some() {
        for kind in RESET_KINDS {
            let of: Vec<_> = live.iter().filter(|(_, n, _, k)| *n > 0 && *k == kind).collect();
            let Some(first) = of.first() else { continue };
            let sum: u64 = of.iter().map(|(_, n, ..)| *n).sum();
            options.push(CreditOption {
                kind,
                left: u32::try_from(sum).unwrap_or(u32::MAX),
                expiry: first.2,
            });
            by_kind.push((kind, first.0.to_owned()));
        }
    }
    let held = grants
        .iter()
        .filter_map(|g| {
            held_reason(g, now).map(|why| (grant_kind(g), why, g["resets_left"].as_u64().unwrap_or(0)))
        })
        .collect();
    Some(ClaudeResets {
        held,
        credits: Credits {
            agent: AgentKind::Claude,
            left: u32::try_from(left).unwrap_or(u32::MAX),
            next_expiry: next.and_then(|(_, _, ends, _)| *ends),
            options,
        },
        next_grant: next.map(|(id, ..)| (*id).to_owned()),
        grants: by_kind,
    })
}

/// One grant that can be used now: its id, resets left and expiry.
fn live_grant(g: &Value, now: i64) -> Option<(&str, u64, Option<i64>)> {
    let id = g["id"].as_str().filter(|id| grant_id_ok(id))?;
    let left = g["resets_left"].as_u64()?;
    let flag = |key: &str| match g.get(key) {
        None => Some(false),
        Some(v) => v.as_bool(),
    };
    if flag("paused")? || !flag("usable_now")? {
        return None;
    }
    let ends = match g.get("ends_at") {
        None | Some(Value::Null) => None,
        Some(Value::String(at)) => Some(reset_seconds(at).filter(|t| *t > now)?),
        Some(_) => return None,
    };
    Some((id, left, ends))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// 2026-09-22T12:00:00Z.
    const NOW: i64 = 1_790_078_400;

    #[test]
    #[cfg(not(target_os = "macos"))]
    #[allow(clippy::unwrap_used)]
    fn the_sign_in_and_organisation_are_read_strictly_and_never_printed() {
        let home = std::env::temp_dir().join(format!("vults-sign-in-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&home);
        std::fs::create_dir_all(home.join(".claude")).unwrap();
        let credentials = home.join(".claude").join(".credentials.json");
        let account = home.join(".claude.json");
        let dirs = crate::Dirs::home_only(&home);
        assert_eq!(claude_sign_in(&dirs, true), Ok(SignIn::default()), "signed out");
        std::fs::write(
            &credentials,
            r#"{"claudeAiOauth":{"accessToken":" oauth-token "}}"#,
        )
        .unwrap();
        std::fs::write(
            &account,
            r#"{"oauthAccount":{"organizationUuid":"0b6f6c1e-1d2a-4c3b-9a8f-123456789abc"}}"#,
        )
        .unwrap();
        let read = claude_sign_in(&dirs, true).unwrap();
        assert_eq!(read.token.as_deref(), Some("oauth-token"));
        assert_eq!(
            read.organization.as_deref(),
            Some("0b6f6c1e-1d2a-4c3b-9a8f-123456789abc")
        );
        let printed = format!("{read:?}");
        assert!(
            !printed.contains("oauth-token") && !printed.contains("0b6f"),
            "{printed}"
        );
        // Reading the count never opens the account file.
        std::fs::write(&account, "not json").unwrap();
        assert_eq!(claude_sign_in(&dirs, false).unwrap().organization, None);
        assert_eq!(claude_sign_in(&dirs, true), Err(Unreadable));
        // A path in place of an id, or a token with a line break, is not used.
        std::fs::write(&account, r#"{"oauthAccount":{"organizationUuid":"../x"}}"#).unwrap();
        assert_eq!(claude_sign_in(&dirs, true).unwrap().organization, None);
        std::fs::write(&credentials, "{\"claudeAiOauth\":{\"accessToken\":\"a\\nb\"}}").unwrap();
        assert_eq!(claude_sign_in(&dirs, true).unwrap(), SignIn::default());
        std::fs::write(&credentials, "not json").unwrap();
        assert_eq!(claude_sign_in(&dirs, false), Err(Unreadable));
        // Claude Code's own folder variable moves both files.
        let moved = home.join("elsewhere");
        std::fs::create_dir_all(&moved).unwrap();
        std::fs::write(
            moved.join(".credentials.json"),
            r#"{"claudeAiOauth":{"accessToken":"other"}}"#,
        )
        .unwrap();
        let dirs = crate::Dirs::new(&home, |name| {
            (name == "CLAUDE_CONFIG_DIR").then(|| moved.clone().into_os_string())
        });
        assert_eq!(
            claude_sign_in(&dirs, true).unwrap().token.as_deref(),
            Some("other")
        );
        let _ = std::fs::remove_dir_all(&home);
    }

    fn grant(extra: Value) -> Value {
        let mut g = json!({ "id": "grant_a", "resets_left": 1, "usable_now": true });
        g.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        g
    }

    #[test]
    fn claude_offers_each_kind_on_its_own() {
        // Two full resets and one Fable reset, as a Max account can bank them.
        let block = json!({ "eligible": true, "next_grant_id": "full_a", "grants": [
            grant(json!({ "id": "fable_a", "gives_back_weekly": true, "clears": ["seven_day_fable"] })),
            grant(json!({ "id": "full_a", "resets_left": 2, "clears": ["five_hour", "seven_day"], "ends_at": "2026-10-01T00:00:00Z" })),
            grant(json!({ "id": "weekly_spent", "type": "weekly", "resets_left": 0 })),
            grant(json!({ "id": "five_a", "clears": ["five_hour"], "usable_now": false })),
        ] });
        let read = claude_credits(&block, NOW).unwrap();
        let kinds: Vec<_> = read.credits.options.iter().map(|o| (o.kind, o.left)).collect();
        assert_eq!(
            kinds,
            [("full", 2), ("fable", 1)],
            "a spent or unusable grant is not offered"
        );
        assert_eq!(read.credits.left, 3);
        assert_eq!(
            read.grants,
            [("full", "full_a".to_owned()), ("fable", "fable_a".to_owned())]
        );
        assert_eq!(read.credits.options[0].expiry, Some(1_790_812_800));
        assert_eq!(
            read.held,
            [("weekly", "none left", 0), ("session", "not usable now", 1)],
            "what is not offered says why"
        );
        assert_eq!(grant_kind(&json!({ "type": "session" })), "session");
        assert_eq!(grant_kind(&json!({ "clears": ["seven_day"] })), "weekly");
        assert_eq!(grant_kind(&json!({})), "full");
    }

    #[test]
    fn claude_counts_live_grants_and_pins_the_next_one() {
        let block = json!({ "eligible": true, "next_grant_id": "grant_a", "grants": [
            grant(json!({ "resets_left": 2, "ends_at": "2026-10-01T00:00:00Z" })),
            grant(json!({ "id": "paused", "paused": true })),
            grant(json!({ "id": "expired", "ends_at": "2026-09-01T00:00:00Z" })),
            grant(json!({ "id": "garbled", "ends_at": "not a date" })),
            grant(json!({ "id": "date_only", "ends_at": "2026-10-01" })),
            grant(json!({ "id": "impossible", "ends_at": "2027-02-30T00:00:00Z" })),
            grant(json!({ "id": "empty", "ends_at": "" })),
            grant(json!({ "id": "Not Valid" })),
            grant(json!({ "id": "grant_b", "resets_left": 3, "usable_now": false })),
        ] });
        let read = claude_credits(&block, NOW).unwrap();
        assert_eq!(read.next_grant.as_deref(), Some("grant_a"));
        assert_eq!(read.credits.left, 2);
        assert_eq!(read.credits.agent, AgentKind::Claude);
        assert_eq!(read.credits.next_expiry, Some(1_790_812_800));
    }

    #[test]
    fn claude_sums_every_kind_of_live_grant() {
        let block = json!({ "eligible": true, "next_grant_id": "weekly_a", "grants": [
            grant(json!({ "id": "weekly_a", "clears": ["seven_day"], "ends_at": "2026-12-10T22:00:00Z" })),
            grant(json!({ "id": "other_a", "gives_back_weekly": true, "ends_at": "2027-03-09T07:59:00Z" })),
            grant(json!({ "id": "other_b", "gives_back_weekly": true, "type": "weekly" })),
            grant(json!({ "id": "session_a", "type": "session" })),
            grant(json!({ "id": "spent", "clears": ["seven_day"], "resets_left": 0 })),
        ] });
        let read = claude_credits(&block, NOW).unwrap();
        assert_eq!(
            (read.credits.left, read.next_grant.as_deref()),
            (4, Some("weekly_a"))
        );
    }

    #[test]
    fn claude_offers_nothing_without_a_usable_next_grant_or_an_eligible_account() {
        let unusable = json!({ "eligible": true, "next_grant_id": "grant_a", "grants": [grant(json!({ "usable_now": false }))] });
        let read = claude_credits(&unusable, NOW).unwrap();
        assert_eq!((read.credits.left, read.next_grant), (0, None));
        let unnamed = json!({ "eligible": true, "grants": [grant(json!({}))] });
        assert_eq!(claude_credits(&unnamed, NOW).unwrap().credits.left, 0);
        assert_eq!(
            claude_credits(&json!({ "eligible": false, "grants": [grant(json!({}))] }), NOW),
            None
        );
        assert_eq!(claude_credits(&Value::Null, NOW), None);
        // Another shape fails closed.
        for odd in [
            json!({ "eligible": "yes" }),
            json!({ "eligible": true, "grants": {} }),
            json!({ "eligible": true, "next_grant_id": 7 }),
            json!([]),
        ] {
            assert_eq!(claude_credits(&odd, NOW), None, "{odd}");
        }
        let odd_flag = json!({ "eligible": true, "next_grant_id": "grant_a",
            "grants": [grant(json!({ "paused": "no" }))] });
        assert_eq!(claude_credits(&odd_flag, NOW).unwrap().next_grant, None);
    }

    #[test]
    fn claude_claims_map_to_outcomes() {
        let ok = |result: &str| claude_claim(200, Some(&json!({ "result": result })));
        assert_eq!(ok("reset"), ResetOutcome::Reset);
        assert_eq!(ok("not_limited"), ResetOutcome::NothingToReset);
        assert_eq!(ok("already_used"), ResetOutcome::AlreadyRedeemed);
        assert_eq!(ok("ineligible"), ResetOutcome::NoCredit);
        assert_eq!(ok("cooldown"), ResetOutcome::CoolingDown);
        assert_eq!(ok("unavailable"), ResetOutcome::Unconfirmed);
        assert_eq!(ok("something_new"), ResetOutcome::Unconfirmed);
        assert_eq!(claude_claim(200, Some(&json!({}))), ResetOutcome::Failed);
        assert_eq!(claude_claim(200, None), ResetOutcome::Failed);
        assert_eq!(claude_claim(429, None), ResetOutcome::RateLimited);
        assert_eq!(claude_claim(401, None), ResetOutcome::SignedOut);
        assert_eq!(claude_claim(403, None), ResetOutcome::SignedOut);
        assert_eq!(
            claude_claim(500, Some(&json!({ "result": "reset" }))),
            ResetOutcome::Failed
        );
        // Settled answers end the attempt; the rest keep the key.
        for settled in [
            ok("cooldown"),
            claude_claim(429, None),
            claude_claim(401, None),
            ok("reset"),
        ] {
            assert!(settled.settled(), "{settled:?}");
        }
        for open in [claude_claim(500, None), ok("unavailable")] {
            assert!(!open.settled(), "{open:?}");
        }
    }

    #[test]
    fn codex_claims_map_to_outcomes() {
        let claim = |outcome: Value| codex_claim(&json!({ "outcome": outcome }));
        assert_eq!(claim(json!("reset")), ResetOutcome::Reset);
        assert_eq!(claim(json!("nothingToReset")), ResetOutcome::NothingToReset);
        assert_eq!(claim(json!("noCredit")), ResetOutcome::NoCredit);
        assert_eq!(claim(json!("alreadyRedeemed")), ResetOutcome::AlreadyRedeemed);
        assert_eq!(claim(json!("somethingNew")), ResetOutcome::Unconfirmed);
        assert_eq!(claim(json!(1)), ResetOutcome::Unconfirmed);
        assert_eq!(codex_claim(&Value::Null), ResetOutcome::Unconfirmed);
        assert!(!codex_claim(&Value::Null).settled());
    }

    #[test]
    fn ids_sent_back_are_checked() {
        assert!(grant_id_ok("grant_a-1"));
        assert!(!grant_id_ok("Bad Grant") && !grant_id_ok("") && !grant_id_ok(&"a".repeat(41)));
        assert!(request_id_ok("0b6f6c1e-1d2a-4c3b-9a8f-123456789abc"));
        assert!(!request_id_ok("has space") && !request_id_ok(&"a".repeat(65)));
    }
}
