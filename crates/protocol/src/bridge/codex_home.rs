//! Protocol 13 (`docs/dev/wsl.md`, E3 and E13): clean Codex home inside a WSL distro.

use serde::{Deserialize, Serialize};

use super::ops::{Op, is_own_key};

pub const CODEX_HOME: Op = Op {
    name: "codex.home",
    v: 1,
};

pub const HOME_EXTERNAL: &str = "external";
pub const HOME_LOST: &str = "lost";
pub const HOME_FAILED: &str = "failed";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct CodexHome {
    pub scope: String,
    pub account: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thread: Option<String>,
    #[serde(default)]
    pub own: bool,
}

impl CodexHome {
    /// Whether its words may name folders: no path in either.
    pub fn is_valid(&self) -> bool {
        is_own_key(&self.scope) && is_own_key(&self.account)
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct CodexHomeAt {
    pub root: String,
    pub home: String,
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_codex_home_is_asked_by_words_and_never_by_a_path() {
        let ask = CodexHome {
            scope: "s0011aabb".into(),
            account: "ab".repeat(32),
            thread: None,
            own: false,
        };
        assert!(ask.is_valid());
        assert_eq!(
            serde_json::to_value(&ask).unwrap(),
            json!({ "scope": "s0011aabb", "account": "ab".repeat(32), "own": false })
        );
        for (scope, account) in [("../x", "a1"), ("s1", "a/b"), ("", "a1"), ("s1", "")] {
            let bad = CodexHome {
                scope: scope.into(),
                account: account.into(),
                ..ask.clone()
            };
            assert!(!bad.is_valid(), "{scope:?} {account:?}");
        }
        assert!(super::super::ops::ALL.contains(&CODEX_HOME));
    }
}
