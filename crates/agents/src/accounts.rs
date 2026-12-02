//! Which account an agent is signed in to, as a mark that tells two accounts apart and names
//! neither: a SHA-256 of the account's id, never the id, a token or a name. The app compares the
//! mark of this computer's Claude Code and Codex with a WSL distro's (the bridge reads that one
//! there), so a distro signed in to the same account is not read or shown twice.
//!
//! Claude Code: `oauthAccount.accountUuid` in its state file (`~/.claude.json`). Codex:
//! `tokens.account_id` in its `auth.json`. Only that one field is taken from each file; nothing
//! else of it is kept or sent.

use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::Dirs;

/// The marks of the accounts an agent's files name; none for an agent signed out or unreadable.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Marks {
    #[serde(default)]
    pub claude: Option<String>,
    #[serde(default)]
    pub codex: Option<String>,
}

/// Larger than any real file of the two: read no further.
const MAX_FILE: u64 = 4 * 1024 * 1024;

fn field(path: &Path, pointer: &str) -> Option<String> {
    let meta = std::fs::symlink_metadata(path).ok()?;
    if !meta.is_file() || meta.len() > MAX_FILE {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    let value: Value = serde_json::from_slice(&bytes).ok()?;
    let id = value.pointer(pointer)?.as_str()?.trim();
    (!id.is_empty() && id.len() <= 256).then(|| id.to_string())
}

fn mark(agent: &str, id: &str) -> String {
    // Salted by the agent: a Claude and a Codex account never share a mark.
    format!(
        "{:x}",
        Sha256::digest(format!("vults-account\0{agent}\0{id}").as_bytes())
    )
}

/// The marks of the accounts this machine's Claude Code and Codex are signed in to.
pub fn marks(dirs: &Dirs) -> Marks {
    Marks {
        claude: field(&crate::claude_state_file(dirs), "/oauthAccount/accountUuid")
            .map(|id| mark("claude", &id)),
        codex: field(&crate::codex_home(dirs).join("auth.json"), "/tokens/account_id")
            .map(|id| mark("codex", &id)),
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn home(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-accounts-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join(".codex")).unwrap();
        dir
    }

    #[test]
    fn the_same_account_gives_the_same_mark_and_names_nothing() {
        let (a, b) = (home("a"), home("b"));
        for dir in [&a, &b] {
            std::fs::write(
                dir.join(".claude.json"),
                r#"{"oauthAccount":{"accountUuid":"acct-one","emailAddress":"x@example.test"}}"#,
            )
            .unwrap();
            std::fs::write(
                dir.join(".codex").join("auth.json"),
                r#"{"tokens":{"access_token":"not-sent","account_id":"codex-one"}}"#,
            )
            .unwrap();
        }
        let (ma, mb) = (marks(&Dirs::new(&a, |_| None)), marks(&Dirs::new(&b, |_| None)));
        assert_eq!(ma, mb);
        let text = serde_json::to_string(&ma).unwrap();
        for secret in ["acct-one", "codex-one", "not-sent", "example.test"] {
            assert!(!text.contains(secret), "{secret}");
        }
        // Another account, another mark; and the two agents never share one.
        std::fs::write(
            b.join(".claude.json"),
            r#"{"oauthAccount":{"accountUuid":"acct-two"}}"#,
        )
        .unwrap();
        assert_ne!(marks(&Dirs::new(&b, |_| None)).claude, ma.claude);
        assert_ne!(mark("claude", "x"), mark("codex", "x"));
        for dir in [a, b] {
            std::fs::remove_dir_all(dir).unwrap();
        }
    }

    #[test]
    fn signed_out_or_unreadable_is_no_mark() {
        let dir = home("none");
        assert_eq!(marks(&Dirs::new(&dir, |_| None)), Marks::default());
        std::fs::write(dir.join(".claude.json"), "not json").unwrap();
        std::fs::write(
            dir.join(".codex").join("auth.json"),
            r#"{"tokens":{"account_id":""}}"#,
        )
        .unwrap();
        assert_eq!(marks(&Dirs::new(&dir, |_| None)), Marks::default());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
