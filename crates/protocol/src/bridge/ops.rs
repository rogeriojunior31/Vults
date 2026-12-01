//! The request kinds of [`super::Frame::Req`]: what the app asks a bridge to do in its distro,
//! each with a name and its own version. A bridge that lacks a kind, or has it in another
//! version, answers [`super::ERR_UNSUPPORTED`]: the app then says the distro's bridge must be
//! updated, and nothing else on the stream changes.
//!
//! A request's `args` and its `ok` are the JSON of the types here. An `err` is a code
//! ([`super::ERR_ARGS`] and its neighbours), never a sentence. What a kind itself refuses (an
//! agent's file changed since its preview, a config that cannot be read) is not an `err`: it is
//! an [`Outcome::Refused`] inside `ok`, in the words the same refusal has on this computer.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// A request kind, in the version this build speaks.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Op {
    pub name: &'static str,
    pub v: u32,
}

/// How an agent's setup stands in the distro. Takes [`Agent`], gives the install status
/// (`vults_agents::install::Status`). Reads only.
pub const CONFIG_STATUS: Op = Op {
    name: "config.status",
    v: 1,
};
/// What installing or removing an agent's hooks would change. Takes [`Change`], gives the diff
/// and its fingerprint (`vults_agents::install::Preview`). Reads only.
pub const CONFIG_PREVIEW: Op = Op {
    name: "config.preview",
    v: 1,
};
/// Writes what a preview showed, after a dated backup. Takes [`Apply`], gives [`Applied`]. The
/// one kind that writes an agent's config: the bridge reads the files again and refuses when
/// they are no longer the ones `fingerprint` was computed from.
pub const CONFIG_APPLY: Op = Op {
    name: "config.apply",
    v: 1,
};
/// Where commands are, by the `PATH` of the user's login shell (a CLI installed by mise or nvm
/// is on no other). Takes [`Which`], gives [`Found`]. Runs none of the commands it finds.
pub const WHICH: Op = Op { name: "which", v: 1 };

/// Whether processes of the distro still run: how the app learns that an agent whose terminal was
/// closed is gone, since a Linux pid means nothing on the Windows side. Takes [`Pids`], gives
/// [`Births`]. Reads `/proc` only.
pub const PROC_ALIVE: Op = Op {
    name: "proc.alive",
    v: 1,
};

/// Every kind this build has.
pub const ALL: [Op; 5] = [CONFIG_STATUS, CONFIG_PREVIEW, CONFIG_APPLY, WHICH, PROC_ALIVE];

/// Most process ids one [`Pids`] may ask about.
pub const MAX_PIDS: usize = 256;

/// [`PROC_ALIVE`]: process ids, as the distro's hooks reported them.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Pids {
    pub pids: Vec<u32>,
}

/// What a [`PROC_ALIVE`] found. A pid the bridge could tell about is here: with its start time
/// while it runs (a pid given to another process later has another), with none once it is gone.
/// A pid that is not here could not be told (another user's process, an unreadable entry) and
/// proves nothing.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Births {
    #[serde(default)]
    pub births: BTreeMap<u32, Option<u64>>,
}

/// Most names one [`Which`] may ask for, and the longest of them.
pub const MAX_NAMES: usize = 64;
pub const MAX_NAME: usize = 64;

/// What a kind answers inside `ok`: its result, or why it refused, as a sentence the installer
/// wrote (shown after the app's own sentence, as a local refusal is).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Outcome<T> {
    Done(T),
    Refused(String),
}

impl<T> Outcome<T> {
    pub fn of(result: Result<T, String>) -> Self {
        match result {
            Ok(done) => Self::Done(done),
            Err(why) => Self::Refused(why),
        }
    }

    pub fn into_result(self) -> Result<T, String> {
        match self {
            Self::Done(done) => Ok(done),
            Self::Refused(why) => Err(why),
        }
    }
}

/// [`CONFIG_STATUS`]: the agent, by the name its hooks run with (`claude`, `codex`…).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Agent {
    pub agent: String,
}

/// [`CONFIG_PREVIEW`]: install the agent's hooks, or take them out.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Change {
    pub agent: String,
    pub install: bool,
}

/// [`CONFIG_APPLY`]: the change, and the fingerprint of the preview the user saw.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Apply {
    pub agent: String,
    pub install: bool,
    pub fingerprint: String,
}

/// What a [`CONFIG_APPLY`] wrote, as paths in the distro.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Applied {
    /// The file written: the agent's config, or the first file of its plugin.
    pub path: String,
    /// The dated backup beside it; none when there was no file to back up.
    #[serde(default)]
    pub backup: Option<String>,
}

/// [`WHICH`]: command names, each a bare file name.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Which {
    pub names: Vec<String>,
    /// Ask the login shell again instead of using what it said before (the page's *Check
    /// again*: a CLI was installed since).
    #[serde(default)]
    pub fresh: bool,
}

/// What a [`WHICH`] found.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Found {
    /// Each name that is on the `PATH`, with the file it names. A name not here was not found.
    #[serde(default)]
    pub paths: BTreeMap<String, String>,
    /// Whether the login shell gave its `PATH`. When it did not (it failed, or took too long),
    /// the bridge's own `PATH` and the usual per-user folders were searched instead.
    #[serde(default)]
    pub login: bool,
}

/// Whether `name` may be looked for: a bare file name, nothing a path or a shell would read.
pub fn is_command_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= MAX_NAME
        && name != "."
        && name != ".."
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '+'))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn what_a_bridge_read_of_processes_tells_running_gone_and_unknown_apart() {
        let births: Births = serde_json::from_str(r#"{"births":{"842":5120,"900":null}}"#).unwrap();
        assert_eq!(
            births.births.get(&842),
            Some(&Some(5120)),
            "running, with its start time"
        );
        assert_eq!(births.births.get(&900), Some(&None), "gone");
        assert_eq!(births.births.get(&7), None, "not told: nothing is concluded");
        assert_eq!(
            serde_json::to_value(Pids { pids: vec![842] }).unwrap(),
            serde_json::json!({ "pids": [842] })
        );
        assert!(ALL.contains(&PROC_ALIVE));
    }
    use serde_json::json;

    #[test]
    fn the_kinds_and_their_wire_names() {
        let names: Vec<_> = ALL.iter().map(|op| (op.name, op.v)).collect();
        assert_eq!(
            names,
            [
                ("config.status", 1),
                ("config.preview", 1),
                ("config.apply", 1),
                ("which", 1),
                ("proc.alive", 1)
            ]
        );
    }

    #[test]
    fn arguments_and_answers_as_json() {
        assert_eq!(
            serde_json::to_value(Apply {
                agent: "claude".into(),
                install: true,
                fingerprint: "00ff".into()
            })
            .unwrap(),
            json!({ "agent": "claude", "install": true, "fingerprint": "00ff" })
        );
        let done = Outcome::Done(Applied {
            path: "/home/ana/.claude/settings.json".into(),
            backup: None,
        });
        assert_eq!(
            serde_json::to_value(&done).unwrap(),
            json!({ "done": { "path": "/home/ana/.claude/settings.json", "backup": null } })
        );
        let refused: Outcome<Applied> = serde_json::from_value(json!({ "refused": "changed" })).unwrap();
        assert_eq!(refused.into_result(), Err("changed".to_string()));
        // An older bridge's answer without a field added later still reads.
        let found: Found = serde_json::from_value(json!({ "paths": { "claude": "/bin/claude" } })).unwrap();
        assert_eq!(found.paths["claude"], "/bin/claude");
        assert!(!found.login);
    }

    #[test]
    fn a_command_name_is_a_bare_file_name() {
        for name in ["claude", "agy", "cursor-agent", "qwen_code", "python3.12", "g++"] {
            assert!(is_command_name(name), "{name}");
        }
        let long = "a".repeat(MAX_NAME + 1);
        for name in [
            "",
            ".",
            "..",
            "a/b",
            "/bin/sh",
            "a b",
            "a;b",
            "$(x)",
            "a\nb",
            "caf\u{e9}",
            &long,
        ] {
            assert!(!is_command_name(name), "{name:?}");
        }
    }
}
