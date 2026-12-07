//! Grok Build's usage: its plan's limit, as `grok usage --json` prints it (the CLI asks its own
//! service), and the tokens each session spent, from the `usage.json` Grok keeps beside it under
//! `$GROK_HOME/agent-host/sessions/<id>/`. Only token counts, models and times are read.

use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::usage::{PlanAgent, Window};
use crate::usage_scan::{Record, Tokens};

/// A `usage.json` bigger than this is no session's usage: skipped, never read into memory.
const MAX_USAGE_BYTES: u64 = 16 * 1024 * 1024;

/// What `grok usage --json` says of the plan.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Plan {
    pub name: Option<String>,
    pub windows: Vec<Window>,
}

/// Parses `grok usage --json`:
/// `{"status":"ok","plan":"Premium","period":"weekly","usedPercent":42.5,"resetsAt":"2026-12-08T11:18:16Z",…}`.
/// `now` is epoch seconds. None for anything but an `ok` answer.
pub fn parse_plan(raw: &str, now: i64) -> Option<Plan> {
    let root: Value = serde_json::from_str(raw.trim()).ok()?;
    if root["status"].as_str() != Some("ok") {
        return None;
    }
    let name = root["plan"]
        .as_str()
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .map(str::to_owned);
    // A period Vults can't size is left out rather than drawn as the wrong window.
    let minutes = match root["period"].as_str() {
        Some("weekly") => Some(10_080),
        Some("daily") => Some(1_440),
        Some("monthly") => Some(30 * 1_440),
        _ => None,
    };
    let used = root["usedPercent"].as_f64().filter(|u| (0.0..=200.0).contains(u));
    let windows = match (minutes, used) {
        (Some(minutes), Some(used)) => vec![Window {
            agent: PlanAgent::Grok,
            minutes,
            used_percent: used.round().min(100.0) as u8,
            resets_at: root["resetsAt"]
                .as_str()
                .and_then(crate::usage::reset_seconds)
                .filter(|t| *t > 0 && *t <= now + 400 * 86_400),
            scope: None,
        }],
        _ => Vec::new(),
    };
    Some(Plan { name, windows })
}

/// Grok's sessions folder: `$GROK_HOME`, else `~/.grok`.
pub fn sessions(dirs: &crate::Dirs) -> PathBuf {
    dirs.agent("GROK_HOME", ".grok")
        .join("agent-host")
        .join("sessions")
}

/// Each session's `usage.json` that exists, in order. Never through a link.
pub fn files(dirs: &crate::Dirs) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(sessions(dirs)) else {
        return Vec::new();
    };
    let mut out: Vec<PathBuf> = entries
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .map(|e| e.path().join("usage.json"))
        .filter(|p| std::fs::symlink_metadata(p).is_ok_and(|m| m.is_file()))
        .collect();
    out.sort();
    out
}

/// The turns of one session's `usage.json`, when it changed since `last` (its modification time
/// at the last read, in milliseconds): one record per model a turn used, and the modification
/// time now. `None` when nothing changed. The store counts each turn once by its key, so a file
/// read again adds only its new turns.
pub fn read(path: &Path, last: u64) -> Result<Option<(Vec<Record>, u64)>, String> {
    let modified = crate::usage_db::modified_ms(path).ok_or("Grok's usage file is gone")?;
    if modified == last {
        return Ok(None);
    }
    let size = std::fs::metadata(path).map_err(|e| e.to_string())?.len();
    if size > MAX_USAGE_BYTES {
        return Err("Grok's usage file is too big".into());
    }
    let text = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    // Grok rewrites the file as a session goes on: a half-written one is read next pass.
    let root: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    Ok(Some((records(&root), modified)))
}

/// The records of a parsed `usage.json`.
pub fn records(root: &Value) -> Vec<Record> {
    let session = root["sessionId"].as_str().unwrap_or_default();
    let mut out = Vec::new();
    for (i, turn) in root["turns"].as_array().into_iter().flatten().enumerate() {
        let Some(at_ms) = turn["endedAt"].as_str().and_then(time_ms) else {
            continue;
        };
        let id = turn["turnId"]
            .as_str()
            .map(str::to_owned)
            .unwrap_or_else(|| format!("{session}:{}", turn["turnNumber"].as_u64().unwrap_or(i as u64)));
        // Each model a turn called is priced as its own; a turn that names none is its primary's.
        let by_model: Vec<(String, &Value)> = match turn["modelUsage"].as_object() {
            Some(models) if !models.is_empty() => models.iter().map(|(m, u)| (m.clone(), u)).collect(),
            _ => vec![(turn["primaryModelId"].as_str().unwrap_or("grok").to_owned(), turn)],
        };
        for (model, usage) in by_model {
            let tokens = tokens(usage);
            if tokens.is_empty() {
                continue;
            }
            out.push(Record {
                at_ms,
                provider: "grok",
                key: Some(format!("grok:{id}:{model}")),
                model,
                tokens,
                cost: None,
            });
        }
    }
    out
}

/// Grok's `inputTokens` include the cached read, and its `outputTokens` the reasoning.
fn tokens(u: &Value) -> Tokens {
    let n = |k: &str| u[k].as_u64().unwrap_or(0);
    let input = n("inputTokens");
    let cached = n("cachedReadTokens").min(input);
    Tokens {
        input: input - cached,
        cache_read: cached,
        cache_write_5m: n("cacheCreationTokens"),
        cache_write_1h: 0,
        output: n("outputTokens"),
        reasoning: n("reasoningTokens"),
    }
}

/// Milliseconds since the epoch of Grok's `2026-12-07T00:15:31.758901200+00:00`.
fn time_ms(s: &str) -> Option<i64> {
    match s.strip_suffix("+00:00") {
        Some(utc) => crate::usage_scan::time_ms(&format!("{utc}Z")),
        None => crate::usage_scan::time_ms(s).or_else(|| crate::usage::reset_seconds(s).map(|t| t * 1000)),
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    const NOW: i64 = 1_796_600_000;

    #[test]
    fn the_plan_s_weekly_limit_is_one_window_with_its_name() {
        let raw = r#"{"status":"ok","plan":"Premium","period":"weekly","usedPercent":42.556879739978335,
            "resetsAt":"2026-12-08T11:18:16Z","payAsYouGo":{"mode":"unlimited","usedCents":0},"partialFailure":null}"#;
        let plan = parse_plan(raw, NOW).unwrap();
        assert_eq!(plan.name.as_deref(), Some("Premium"));
        assert_eq!(
            plan.windows,
            [Window {
                agent: PlanAgent::Grok,
                minutes: 10_080,
                used_percent: 43,
                resets_at: Some(1_796_728_696),
                scope: None,
            }]
        );
    }

    #[test]
    fn an_answer_that_is_not_ok_or_not_sized_shows_nothing_wrong() {
        assert_eq!(parse_plan("not json", NOW), None);
        assert_eq!(parse_plan(r#"{"status":"error","plan":"Premium"}"#, NOW), None);
        let odd = parse_plan(
            r#"{"status":"ok","plan":"Premium","period":"hourly","usedPercent":5}"#,
            NOW,
        );
        assert_eq!(odd.unwrap().windows, []);
        let garbled = parse_plan(r#"{"status":"ok","period":"weekly","usedPercent":4200}"#, NOW).unwrap();
        assert_eq!((garbled.name, garbled.windows), (None, vec![]));
    }

    /// The shape Grok Build 2.0 writes, trimmed to two turns, an empty one and one without models.
    const USAGE: &str = r#"{
      "sessionId": "f61d7e89",
      "updatedAt": "2026-12-07T00:15:31.758901200+00:00",
      "session": {"inputTokens": 94311, "outputTokens": 1071, "primaryModelId": "grok-4.7"},
      "turns": [
        {"turnNumber": 1, "endedAt": "2026-12-07T00:14:36.214005600+00:00", "turnId": "t1",
         "inputTokens": 22690, "outputTokens": 813, "cachedReadTokens": 2560, "cacheCreationTokens": 0,
         "reasoningTokens": 811, "primaryModelId": "grok-4.7",
         "modelUsage": {
           "grok-4.7": {"inputTokens": 20000, "outputTokens": 800, "cachedReadTokens": 2560,
                        "cacheCreationTokens": 0, "reasoningTokens": 811},
           "grok-code-fast-1": {"inputTokens": 2690, "outputTokens": 13, "cachedReadTokens": 0}
         }},
        {"turnNumber": 3, "endedAt": "2026-12-07T00:15:31.758901200+00:00", "turnId": "t3",
         "inputTokens": 0, "outputTokens": 0, "turnCount": 1},
        {"turnNumber": 4, "endedAt": "2026-12-07T00:15:31.758901200+00:00",
         "inputTokens": 24251, "outputTokens": 115, "cachedReadTokens": 23680, "reasoningTokens": 72,
         "primaryModelId": "grok-4.7"}
      ]
    }"#;

    #[test]
    fn each_turn_s_models_become_records_once_by_key() {
        let got = records(&serde_json::from_str(USAGE).unwrap());
        let keys: Vec<_> = got.iter().map(|r| r.key.clone().unwrap()).collect();
        assert_eq!(
            keys,
            [
                "grok:t1:grok-4.7",
                "grok:t1:grok-code-fast-1",
                "grok:f61d7e89:4:grok-4.7"
            ]
        );
        assert_eq!(got[0].at_ms, 1_796_602_476_214);
        assert_eq!(got[0].provider, "grok");
        assert_eq!(
            got[0].tokens,
            Tokens {
                input: 17_440,
                cache_read: 2560,
                cache_write_5m: 0,
                cache_write_1h: 0,
                output: 800,
                reasoning: 811
            }
        );
        assert_eq!((got[2].tokens.input, got[2].tokens.cache_read), (571, 23_680));
    }

    #[test]
    fn a_session_file_is_read_again_only_when_it_changed() {
        let home = std::env::temp_dir().join(format!("vults-grok-usage-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&home);
        let grok = home.join("custom-grok");
        let session = grok.join("agent-host").join("sessions").join("f61d7e89");
        std::fs::create_dir_all(&session).unwrap();
        std::fs::create_dir_all(grok.join("agent-host/sessions/no-usage-yet")).unwrap();
        std::fs::write(
            session.join("meta.json"),
            r#"{"sessionId":"f61d7e89","workspacePaths":["/w"]}"#,
        )
        .unwrap();
        std::fs::write(session.join("usage.json"), USAGE).unwrap();
        let dirs = crate::Dirs::new(&home, |v| (v == "GROK_HOME").then(|| grok.clone().into()));
        let found = files(&dirs);
        assert_eq!(found, [session.join("usage.json")]);
        assert!(
            files(&crate::Dirs::home_only(&home)).is_empty(),
            "GROK_HOME moves the folder"
        );
        let (got, modified) = read(&found[0], 0).unwrap().unwrap();
        assert_eq!(got.len(), 3);
        assert_eq!(read(&found[0], modified).unwrap(), None, "unchanged: not read");
        std::fs::write(session.join("usage.json"), "{\"turns\": [").unwrap();
        assert!(
            read(&found[0], 0).is_err(),
            "a half-written file waits for the next pass"
        );
        let _ = std::fs::remove_dir_all(&home);
    }
}
