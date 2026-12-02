//! Claude's banked resets (docs/adr/0007-plan-resets.md, option C): the one place Vults uses
//! another application's credential. Claude Code's OAuth access token is read from its own file at
//! the moment of each call (`vults_agents::resets::claude_sign_in`: by the app for this computer,
//! by a distro's bridge for the Claude Code there), lives only inside that call, and goes only to
//! api.anthropic.com in the `Authorization` header: never stored, logged, traced, or put in an
//! error. Only behind its own default-off switch and the app's network gate (`app/src/resets.rs`).
//! Linux and Windows only: on a Mac the sign-in is in the Keychain, which Vults does not open.

use std::path::Path;
use std::time::Duration;

use serde_json::Value;
use vults_agents::resets::{self, ClaudeResets, ResetOutcome, SignIn};

use crate::launch::{Launcher, Pipes};

const API: &str = "https://api.anthropic.com";
/// The beta header Claude's OAuth endpoints expect.
const BETA: &str = "oauth-2025-04-20";
/// The redeem's program name, as Claude Code sends it.
const PROGRAM: &str = "cedar_ember";
const READ_TIMEOUT: Duration = Duration::from_secs(10);
const CLAIM_TIMEOUT: Duration = Duration::from_secs(25);
/// Both answers are a few hundred bytes.
const MAX_BODY: usize = 256 * 1024;

fn client(timeout: Duration, version: &str) -> Result<reqwest::Client, ()> {
    reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(timeout)
        .user_agent(format!("claude-cli/{version} (external, cli)"))
        .build()
        .map_err(|_| ())
}

/// The version of the Claude Code installed on `launcher`'s machine (`claude --version`): the
/// endpoints answer the banked-reset block to Claude Code's own client. This computer's is asked
/// once per run; a distro's each time (a short process there, and it may be updated behind the
/// app). `dir` is a folder of that machine to start it in.
pub async fn version(launcher: &dyn Launcher, dir: &Path) -> Result<String, String> {
    static KNOWN: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    if launcher.is_local()
        && let Some(v) = KNOWN.get()
    {
        return Ok(v.clone());
    }
    let mut cmd = launcher.command("claude");
    cmd.arg("--version");
    if launcher.is_local() {
        cmd.envs(vults_agents::shell_env());
    } else {
        cmd.current_dir(dir);
    }
    let said = async {
        use tokio::io::AsyncReadExt;
        let mut child = launcher
            .start(&mut cmd, Pipes::NONE)
            .await
            .map_err(|_| "Claude Code is not installed or not on PATH")?;
        let mut out = Vec::new();
        if let Some(stdout) = child.stdout.take() {
            let _ = stdout.take(4096).read_to_end(&mut out).await;
        }
        let _ = child.wait().await;
        Ok::<_, String>(out)
    };
    let out = tokio::time::timeout(Duration::from_secs(15), said)
        .await
        .map_err(|_| "claude --version did not answer")??;
    let version =
        parse_version(&String::from_utf8_lossy(&out)).ok_or("claude --version answered no version")?;
    if launcher.is_local() {
        let _ = KNOWN.set(version.clone());
    }
    Ok(version)
}

/// `2.1.299 (Claude Code)` → `2.1.299`.
fn parse_version(out: &str) -> Option<String> {
    let v = out.split_whitespace().next()?;
    let parts: Vec<&str> = v.split('.').collect();
    (parts.len() >= 3
        && parts
            .iter()
            .all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit())))
    .then(|| v.to_owned())
}

fn signed(request: reqwest::RequestBuilder, token: &str) -> reqwest::RequestBuilder {
    let mut auth = reqwest::header::HeaderValue::from_str(&format!("Bearer {token}"))
        .unwrap_or_else(|_| reqwest::header::HeaderValue::from_static(""));
    auth.set_sensitive(true);
    request
        .header(reqwest::header::AUTHORIZATION, auth)
        .header("anthropic-beta", BETA)
}

/// The body, up to [`MAX_BODY`]; none when it is larger or unreadable.
async fn body(mut response: reqwest::Response) -> Option<Value> {
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if chunk.len() > MAX_BODY.saturating_sub(bytes.len()) {
            return None;
        }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).ok()
}

/// Claude's banked resets (`GET /api/oauth/usage?cedar_ember=1&skip_spend=1`), asked as the
/// Claude Code of `version` with the sign-in just read. Ok(None): signed out, or the account has
/// none to offer. Err: no answer of the known shape. A token of another shape (a distro's bridge
/// sent it) is signed out: it never reaches a header.
pub async fn read(version: &str, sign_in: SignIn, now: i64) -> Result<Option<ClaudeResets>, String> {
    let Some(token) = sign_in.token.filter(|t| resets::token_ok(t)) else {
        return Ok(None);
    };
    let client = client(READ_TIMEOUT, version).map_err(|_| "Claude is unavailable.")?;
    let request = signed(
        client.get(format!("{API}/api/oauth/usage?cedar_ember=1&skip_spend=1")),
        &token,
    );
    drop(token);
    let response = request.send().await.map_err(|_| "Claude did not answer.")?;
    if !response.status().is_success() {
        return Err(format!("Claude answered {}.", response.status().as_u16()));
    }
    let value = body(response).await.ok_or("Claude's answer was not readable.")?;
    let block = value.as_object().ok_or("Claude's answer was not readable.")?;
    // An answer of another shape says which fields it had (names and counts only, never a value
    // that identifies the account), so the log shows what changed.
    match block.get("cedar_ember") {
        None | Some(Value::Null) => {
            let keys: Vec<&str> = block.keys().map(String::as_str).collect();
            Err(format!("the answer has no banked-reset block (fields: {keys:?})"))
        }
        Some(cedar) => match resets::claude_credits(cedar, now) {
            Some(read) => Ok(Some(read)),
            None if cedar.get("eligible") == Some(&Value::Bool(false)) => Ok(None),
            None => {
                let keys: Vec<&str> = cedar
                    .as_object()
                    .map(|o| o.keys().map(String::as_str).collect())
                    .unwrap_or_default();
                let grants: Vec<Vec<&str>> = cedar["grants"]
                    .as_array()
                    .map(|g| {
                        g.iter()
                            .filter_map(Value::as_object)
                            .map(|o| o.keys().map(String::as_str).collect())
                            .collect()
                    })
                    .unwrap_or_default();
                Err(format!(
                    "the banked-reset block was not understood (fields: {keys:?}, grants: {grants:?})"
                ))
            }
        },
    }
}

/// Whether a redeem with these ids would be sent at all: checked before the sign-in is read.
pub fn redeemable(grant: &str, request_id: &str) -> bool {
    resets::grant_id_ok(grant) && resets::request_id_ok(request_id)
}

/// Uses Claude's `grant` (`POST /api/organizations/{org}/reset_rate_limits`). `request_id` is the
/// attempt's idempotency key: the same one on every retry until a settled outcome.
pub async fn redeem(version: &str, sign_in: SignIn, grant: &str, request_id: &str) -> ResetOutcome {
    if !redeemable(grant, request_id) {
        return ResetOutcome::NoCredit;
    }
    let (Some(token), Some(org)) = (
        sign_in.token.filter(|t| resets::token_ok(t)),
        sign_in.organization.filter(|id| resets::organization_ok(id)),
    ) else {
        return ResetOutcome::SignedOut;
    };
    let Ok(client) = client(CLAIM_TIMEOUT, version) else {
        return ResetOutcome::Failed;
    };
    let request = signed(
        client
            .post(format!("{API}/api/organizations/{org}/reset_rate_limits"))
            .json(&serde_json::json!({
                "program": PROGRAM,
                "grant_id": grant,
                "request_id": request_id,
            })),
        &token,
    );
    drop(token);
    let Ok(response) = request.send().await else {
        return ResetOutcome::Failed;
    };
    let status = response.status().as_u16();
    let value = if response.status().is_success() {
        body(response).await
    } else {
        None
    };
    resets::claude_claim(status, value.as_ref())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_version_is_three_numbers() {
        assert_eq!(parse_version("2.1.299 (Claude Code)").as_deref(), Some("2.1.299"));
        assert_eq!(parse_version("claude 2.1"), None);
        assert_eq!(parse_version(""), None);
    }

    #[tokio::test]
    async fn malformed_ids_and_a_missing_sign_in_send_nothing() {
        let signed_in = || SignIn {
            token: Some("oauth-token".into()),
            organization: Some("org-1".into()),
        };
        assert_eq!(
            redeem("2.1.0", signed_in(), "Bad Grant", "r-1").await,
            ResetOutcome::NoCredit
        );
        assert_eq!(
            redeem("2.1.0", signed_in(), "grant_a", "has space").await,
            ResetOutcome::NoCredit
        );
        // Signed out, or no organisation: answered before any request.
        assert_eq!(
            redeem("2.1.0", SignIn::default(), "grant_a", "r-1").await,
            ResetOutcome::SignedOut
        );
        let no_org = SignIn {
            organization: None,
            ..signed_in()
        };
        assert_eq!(
            redeem("2.1.0", no_org, "grant_a", "r-1").await,
            ResetOutcome::SignedOut
        );
        assert_eq!(read("2.1.0", SignIn::default(), 0).await, Ok(None));
        // What a distro's bridge sends is checked again here: a token that could split a header,
        // or an organisation that is a path, is signed out and reaches no request.
        let split = SignIn {
            token: Some("a\r\nX-Other: b".into()),
            organization: None,
        };
        assert_eq!(read("2.1.0", split, 0).await, Ok(None));
        let path = SignIn {
            organization: Some("../x".into()),
            ..signed_in()
        };
        assert_eq!(
            redeem("2.1.0", path, "grant_a", "r-1").await,
            ResetOutcome::SignedOut
        );
    }
}
