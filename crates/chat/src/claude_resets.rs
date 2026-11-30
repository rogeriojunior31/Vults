//! Claude's banked resets (docs/adr/0007-plan-resets.md, option C): the one place Vults reads
//! another application's credential. Claude Code's OAuth access token is read from its own file at
//! the moment of each call, lives only inside that call, and goes only to api.anthropic.com in the
//! `Authorization` header: never stored, logged, traced, or put in an error. Only behind its own
//! default-off switch and the app's network gate (`app/src/resets.rs`). Linux and Windows only: on
//! a Mac the sign-in is in the Keychain, which Vults does not open.

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde_json::Value;
use vults_agents::resets::{self, ClaudeResets, ResetOutcome};

const API: &str = "https://api.anthropic.com";
/// The beta header Claude's OAuth endpoints expect.
const BETA: &str = "oauth-2025-04-20";
/// The redeem's program name, as Claude Code sends it.
const PROGRAM: &str = "cedar_ember";
const READ_TIMEOUT: Duration = Duration::from_secs(10);
const CLAIM_TIMEOUT: Duration = Duration::from_secs(25);
/// Both answers are a few hundred bytes.
const MAX_BODY: usize = 256 * 1024;
/// Claude Code's own files; `.claude.json` holds its project history and can grow.
const MAX_FILE: u64 = 64 * 1024 * 1024;

/// Where Claude Code keeps its sign-in (`.credentials.json`) and its account (`.claude.json`).
#[derive(Clone, Debug)]
pub struct ClaudeFiles {
    pub credentials: PathBuf,
    pub account: PathBuf,
}

fn json(path: &Path) -> Result<Option<Value>, ()> {
    match std::fs::metadata(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(()),
        Ok(m) if m.len() > MAX_FILE => return Err(()),
        Ok(_) => {}
    }
    let text = std::fs::read_to_string(path).map_err(|_| ())?;
    serde_json::from_str(&text).map(Some).map_err(|_| ())
}

/// The access token, or none when signed out. Err: the file could not be read.
fn token(files: &ClaudeFiles) -> Result<Option<String>, ()> {
    if cfg!(target_os = "macos") {
        return Ok(None);
    }
    Ok(json(&files.credentials)?
        .and_then(|v| {
            v["claudeAiOauth"]["accessToken"]
                .as_str()
                .map(str::trim)
                .map(str::to_owned)
        })
        .filter(|t| !t.is_empty() && t.len() <= 8192 && t.bytes().all(|b| b.is_ascii_graphic())))
}

fn organization(files: &ClaudeFiles) -> Result<Option<String>, ()> {
    Ok(json(&files.account)?
        .and_then(|v| {
            v["oauthAccount"]["organizationUuid"]
                .as_str()
                .map(str::trim)
                .map(str::to_owned)
        })
        .filter(|id| {
            (1..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        }))
}

fn client(timeout: Duration) -> Result<reqwest::Client, ()> {
    reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(timeout)
        .user_agent(concat!("Vults/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|_| ())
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

/// Claude's banked resets (`GET /api/oauth/usage?cedar_ember=1&skip_spend=1`). Ok(None): signed
/// out, or the account has none to offer. Err: no answer of the known shape.
pub async fn read(files: &ClaudeFiles, now: i64) -> Result<Option<ClaudeResets>, String> {
    let Some(token) = token(files).map_err(|_| "Could not read Claude Code's sign-in.")? else {
        return Ok(None);
    };
    let client = client(READ_TIMEOUT).map_err(|_| "Claude is unavailable.")?;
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
    Ok(match block.get("cedar_ember") {
        None | Some(Value::Null) => None,
        Some(block) => resets::claude_credits(block, now),
    })
}

/// Uses Claude's `grant` (`POST /api/organizations/{org}/reset_rate_limits`). `request_id` is the
/// attempt's idempotency key: the same one on every retry until a settled outcome.
pub async fn redeem(files: &ClaudeFiles, grant: &str, request_id: &str) -> ResetOutcome {
    if !resets::grant_id_ok(grant) || !resets::request_id_ok(request_id) {
        return ResetOutcome::NoCredit;
    }
    let (Ok(Some(token)), Ok(Some(org))) = (token(files), organization(files)) else {
        return ResetOutcome::SignedOut;
    };
    let Ok(client) = client(CLAIM_TIMEOUT) else {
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

    static NEXT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

    fn files(credentials: &str, account: &str) -> (PathBuf, ClaudeFiles) {
        let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!("vults-claude-resets-{}-{n}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(".credentials.json"), credentials).unwrap();
        std::fs::write(dir.join(".claude.json"), account).unwrap();
        let f = ClaudeFiles {
            credentials: dir.join(".credentials.json"),
            account: dir.join(".claude.json"),
        };
        (dir, f)
    }

    #[test]
    #[cfg(not(target_os = "macos"))]
    fn the_sign_in_and_organisation_are_read_strictly() {
        let (dir, f) = files(
            r#"{"claudeAiOauth":{"accessToken":" oauth-token "}}"#,
            r#"{"oauthAccount":{"organizationUuid":"0b6f6c1e-1d2a-4c3b-9a8f-123456789abc"}}"#,
        );
        assert_eq!(token(&f).unwrap().as_deref(), Some("oauth-token"));
        assert_eq!(
            organization(&f).unwrap().as_deref(),
            Some("0b6f6c1e-1d2a-4c3b-9a8f-123456789abc")
        );
        // A path in place of an id, or a token with a line break, is not used.
        std::fs::write(&f.account, r#"{"oauthAccount":{"organizationUuid":"../x"}}"#).unwrap();
        assert_eq!(organization(&f).unwrap(), None);
        std::fs::write(&f.credentials, "{\"claudeAiOauth\":{\"accessToken\":\"a\\nb\"}}").unwrap();
        assert_eq!(token(&f).unwrap(), None);
        std::fs::write(&f.credentials, "not json").unwrap();
        assert!(token(&f).is_err());
        std::fs::remove_file(&f.credentials).unwrap();
        assert_eq!(token(&f).unwrap(), None, "signed out");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn malformed_ids_send_nothing() {
        let (dir, f) = files("{}", "{}");
        assert_eq!(redeem(&f, "Bad Grant", "r-1").await, ResetOutcome::NoCredit);
        assert_eq!(redeem(&f, "grant_a", "has space").await, ResetOutcome::NoCredit);
        // Signed out: answered before any request.
        assert_eq!(redeem(&f, "grant_a", "r-1").await, ResetOutcome::SignedOut);
        assert_eq!(read(&f, 0).await, Ok(None));
        let _ = std::fs::remove_dir_all(dir);
    }
}
