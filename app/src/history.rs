//! The local history of agent turns (docs/guide/activity.md), kept in the local database
//! (`vults-store`): each finished turn for 12 weeks and each day's totals for a year, which the grid
//! reads. Counts and folder names only, nothing leaves the machine; Settings → Activity stops it or
//! clears it.

use std::path::{Path, PathBuf};

use serde::Serialize;
use vults_core::looks::Date;
use vults_store::Store;

/// A finished turn, as the history keeps it.
pub use vults_core::recap::Entry as Record;

pub fn unix_now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| i64::try_from(d.as_secs()).unwrap_or(0))
}

/// The desktop's UTC offset at that instant; UTC when it can't say (the day may then be off by one).
pub fn local_offset(unix: i64) -> i32 {
    vults_platform::utc_offset(unix).unwrap_or_else(|| {
        tracing::debug!("no local time zone: history days in UTC");
        0
    })
}

/// Today, in the user's own calendar.
pub fn today() -> Date {
    let now = unix_now();
    Date::of(now, local_offset(now))
}

pub fn dir() -> PathBuf {
    crate::paths::data_dir()
}

/// The database in `dir`, with 0.1.x's `history.jsonl` and `days.json` copied in on first use.
fn open(dir: &Path) -> std::io::Result<Store> {
    let mut store = Store::open(dir).map_err(std::io::Error::other)?;
    match store.import_old_history(dir) {
        Ok(n) => {
            if n > 0 {
                tracing::info!("history: {n} turns moved into {}", vults_store::FILE);
            }
            // Copied, but a file could not be removed: harmless (never copied twice), worth a word.
            let left = [vults_store::history::OLD_TURNS, vults_store::history::OLD_DAYS]
                .iter()
                .any(|f| dir.join(f).exists());
            static LEFT: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
            if left && !LEFT.swap(true, std::sync::atomic::Ordering::Relaxed) {
                tracing::warn!("history: an old history file could not be removed; it stays, already copied");
            }
        }
        // The old files stay for the next try; the database still works. Said once per run.
        Err(e) => {
            static SAID: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
            if !SAID.swap(true, std::sync::atomic::Ordering::Relaxed) {
                tracing::warn!("history: the old files did not move in: {e}");
            }
        }
    }
    Ok(store)
}

/// Keeps a finished turn, and adds it to its day's totals.
pub fn append(dir: &Path, record: &Record) -> std::io::Result<()> {
    open(dir)?.append_turn(record).map_err(std::io::Error::other)
}

/// Every kept turn, oldest first; none when the database can't be read (logged).
pub fn turns(dir: &Path) -> Vec<Record> {
    open(dir)
        .and_then(|s| s.turns().map_err(std::io::Error::other))
        .unwrap_or_else(|e| {
            tracing::warn!("history: can't read the turns: {e}");
            Vec::new()
        })
}

/// Drops the turns past 12 weeks and the days past a year, counted back from `today`.
pub fn prune(dir: &Path, today: Date) -> std::io::Result<()> {
    open(dir)?.prune_history(today).map_err(std::io::Error::other)
}

/// Removes the whole history, and the audit log with it, but for one line that says it was
/// cleared. The user's consents stay (`vults_store::consents`).
pub fn clear(dir: &Path) -> std::io::Result<()> {
    // The flock's snapshot for Zeca's MCP server goes too; the next view writes it anew.
    let _ = std::fs::remove_file(crate::mcp::flock_file());
    crate::dictation_history::clearing(|| open(dir)?.clear_all(dir).map_err(std::io::Error::other))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;
    use vults_core::recap::DayTotal;

    fn days(dir: &Path) -> BTreeMap<String, DayTotal> {
        open(dir).unwrap().days().unwrap()
    }
    use std::time::Duration;
    use vults_core::turns::Turn;
    use vults_protocol::AgentKind;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-history-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    fn turn(secs: u64) -> Turn {
        Turn {
            agent: AgentKind::Claude,
            agent_name: None,
            project: "site".into(),
            secs,
            ago: Duration::ZERO,
            steps: 3,
            commands: 1,
            files: 2,
            added: 10,
            removed: 4,
            allowed: 1,
            denied: 0,
            answered: 0,
            questions: 0,
            failed: false,
            machine: vults_core::MachineId::local(),
        }
    }

    /// 2026-10-09 12:00 UTC.
    const NOON: i64 = 1_791_547_200;

    #[test]
    fn a_turn_is_kept_and_read_back_with_its_day() {
        let dir = temp("append");
        let a = Record::new(&turn(60), NOON, 0);
        let b = Record::new(&turn(30), NOON + 3600, -3 * 3600);
        append(&dir, &a).unwrap();
        append(&dir, &b).unwrap();
        assert_eq!(turns(&dir), vec![a.clone(), b]);
        assert_eq!(a.day, "2026-10-09");
        assert_eq!(days(&dir)["2026-10-09"], DayTotal { turns: 2, secs: 90 });
    }

    #[test]
    fn a_silent_turn_ends_when_its_last_event_was() {
        let t = Turn {
            ago: Duration::from_secs(13 * 3600),
            ..turn(5)
        };
        let r = Record::new(&t, NOON, 0);
        assert_eq!(r.end, NOON - 13 * 3600);
        assert_eq!(r.day, "2026-10-08");
    }

    #[test]
    fn prune_keeps_twelve_weeks_of_turns_and_a_year_of_days() {
        let dir = temp("prune");
        let day = 24 * 3600;
        for ago in [0, 80, 90, 300, 400] {
            append(&dir, &Record::new(&turn(60), NOON - ago * day, 0)).unwrap();
        }
        prune(&dir, Date::new(2026, 10, 9)).unwrap();
        let kept: Vec<String> = turns(&dir).into_iter().map(|r| r.day).collect();
        assert_eq!(kept.len(), 2, "{kept:?}");
        assert_eq!(days(&dir).len(), 4, "a year of days");
    }

    #[test]
    fn an_unreadable_history_is_not_an_empty_dashboard() {
        let dir = temp("unreadable");
        std::fs::write(&dir, "not a directory").unwrap();
        assert!(
            activity(
                &dir,
                true,
                Date::new(2026, 10, 9),
                None,
                vults_core::i18n::Lang::En
            )
            .is_err()
        );
    }

    #[test]
    fn the_page_pages_through_this_week_and_every_kept_one() {
        let dir = temp("activity");
        let day = 24 * 3600;
        // 2026-10-09 is a Friday; turns on it and two weeks before.
        append(&dir, &Record::new(&turn(600), NOON, 0)).unwrap();
        append(&dir, &Record::new(&turn(300), NOON - 14 * day, 0)).unwrap();
        let today = Date::new(2026, 10, 9);
        let a = activity(&dir, true, today, None, vults_core::i18n::Lang::En).unwrap();
        assert_eq!(a.weeks, ["2026-10-05", "2026-09-21"]);
        assert_eq!((a.week.monday.as_str(), a.week.turns), ("2026-10-05", 1));
        assert_eq!(a.previous.monday, "2026-09-28");
        assert_eq!(a.previous.turns, 0);
        assert_eq!(
            a.week.agents,
            [vults_core::recap::AgentTurns {
                agent: vults_protocol::AgentKind::Claude,
                agent_name: None,
                turns: 1,
            }]
        );
        assert_eq!(a.grid.last().map(|d| d.day.as_str()), Some("2026-10-09"));
        let older = activity(&dir, true, today, Some("2026-09-23"), vults_core::i18n::Lang::En).unwrap();
        assert_eq!(
            (older.week.monday.as_str(), older.week.active_secs),
            ("2026-09-21", 300)
        );
        // A quiet week still shows this week first.
        let later = activity(
            &dir,
            true,
            Date::new(2026, 10, 20),
            None,
            vults_core::i18n::Lang::En,
        )
        .unwrap();
        assert_eq!(later.weeks[0], "2026-10-19");
        assert_eq!(later.week.turns, 0);
    }

    #[test]
    fn dictation_only_weeks_remain_available_without_agent_history() {
        let dir = temp("dictation-only-week");
        let entry = vults_store::dictations::Entry {
            at: NOON,
            app: None,
            session: None,
            output_language: None,
            heard: "heard words".into(),
            text: "written words".into(),
            style: "verbatim".into(),
            language: None,
            secs: 30.0,
            words: 135,
            fixes: None,
            outcome: "copied".into(),
            timings: Default::default(),
        };
        Store::open(&dir)
            .unwrap()
            .dictation_add(
                &entry,
                Date::new(2026, 9, 25),
                vults_store::dictations::Retention::NotKept,
                NOON,
            )
            .unwrap();
        let result = activity(
            &dir,
            false,
            Date::new(2026, 10, 9),
            Some("2026-09-21"),
            vults_core::i18n::Lang::En,
        )
        .unwrap();
        assert!(!result.history);
        assert_eq!(result.weeks, ["2026-10-05", "2026-09-21"]);
        assert_eq!(result.week.turns, 0);
        assert_eq!(result.dictated_words, Some(135));
        assert_eq!(serde_json::to_value(result).unwrap()["dictatedWords"], 135);
    }

    #[test]
    fn clear_leaves_nothing() {
        let dir = temp("clear");
        append(&dir, &Record::new(&turn(60), NOON, 0)).unwrap();
        clear(&dir).unwrap();
        assert!(turns(&dir).is_empty() && days(&dir).is_empty());
        clear(&dir).expect("clearing nothing is fine");
    }

    #[test]
    fn clear_takes_the_audit_log_too() {
        use vults_core::audit::{Act, Actor, Audit};
        let dir = temp("clear-audit");
        let line = Audit::new(Actor::Human, Act::Allow, "claude", "site", "Bash", "ls");
        open(&dir).unwrap().append_audit(unix_now(), &line).unwrap();
        clear(&dir).unwrap();
        let left = open(&dir).unwrap().audit(10).unwrap();
        assert_eq!(left.len(), 1, "only the line that says it was cleared");
        assert_eq!(left[0].act, "audit-cleared");
    }
}

/// What Settings → Activity shows: one week's recap, the weeks there are, and the grid.
#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Activity {
    pub history: bool,
    /// Today (`2026-10-09`), in the user's calendar.
    pub today: String,
    /// The Mondays to page through, newest first: this week's, and every kept week with a turn.
    pub weeks: Vec<String>,
    pub week: vults_core::recap::WeekView,
    pub previous: vults_core::recap::WeekView,
    pub grid: Vec<vults_core::recap::GridDay>,
    pub dictated_words: Option<i64>,
}

/// The page's data for the week of `monday` (this week's when none, or one that does not read).
pub fn activity(
    dir: &Path,
    history: bool,
    today: Date,
    monday: Option<&str>,
    lang: vults_core::i18n::Lang,
) -> std::io::Result<Activity> {
    let store = open(dir)?;
    let entries = store.turns().map_err(std::io::Error::other)?;
    let days = store.days().map_err(std::io::Error::other)?;
    let this_week = today.monday();
    let mut weeks = vults_core::recap::weeks_with_turns(&entries);
    weeks.extend(
        store
            .dictation_days()
            .map_err(std::io::Error::other)?
            .keys()
            .filter_map(|day| Date::parse(day))
            .map(Date::monday),
    );
    if !weeks.contains(&this_week) {
        weeks.push(this_week);
    }
    weeks.sort_unstable_by(|a, b| b.cmp(a));
    weeks.dedup();
    let monday = monday.and_then(Date::parse).map_or(this_week, Date::monday);
    Ok(Activity {
        history,
        today: today.iso(),
        weeks: weeks.iter().map(|d| d.iso()).collect(),
        week: vults_core::recap::week(lang, &entries, monday),
        previous: vults_core::recap::week(lang, &entries, monday.plus(-7)),
        grid: vults_core::recap::grid(&vults_core::recap::merged_days(&days, &entries), today),
        dictated_words: {
            let usage = store
                .dictation_usage(monday, monday.plus(6))
                .map_err(std::io::Error::other)?;
            (usage.count > 0).then_some(usage.words)
        },
    })
}

/// Bigger than any recap image: anything past it is not one.
const MAX_IMAGE: usize = 16 * 1024 * 1024;
const PNG_MAGIC: &[u8] = b"\x89PNG\r\n\x1a\n";

/// A file name for the image: letters, digits, `-`, `_` and `.` only, ending in `.png`.
fn image_name(name: &str) -> String {
    let stem: String = name
        .trim_end_matches(".png")
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.') {
                c
            } else {
                '-'
            }
        })
        .take(80)
        .collect();
    let stem = stem.trim_matches(['-', '.']);
    format!("{}.png", if stem.is_empty() { "vults-week" } else { stem })
}

/// Settings → Activity's *Save as image…*: the PNG the page drew, written only where the user
/// picks in the desktop's own dialog. The path it went to, `~` for home; none when the user
/// cancelled.
#[tauri::command]
pub async fn save_recap_image(
    app: tauri::AppHandle,
    name: String,
    png: Vec<u8>,
) -> Result<Option<String>, String> {
    if png.len() > MAX_IMAGE || !png.starts_with(PNG_MAGIC) {
        return Err("not a PNG image".into());
    }
    let name = image_name(&name);
    #[cfg(target_os = "linux")]
    let path = {
        let _ = app;
        match vults_platform::save::png("Save the week as an image", &name).await {
            Some(path) => path,
            None => return Ok(None),
        }
    };
    #[cfg(not(target_os = "linux"))]
    let path = {
        use tauri::Manager;
        use tauri_plugin_dialog::DialogExt;
        // The Pictures folder Windows knows, wherever it was moved (OneDrive included).
        let mut dialog = app
            .dialog()
            .file()
            .set_title("Save the week as an image")
            .set_file_name(&name)
            .add_filter("PNG", &["png"]);
        if let Ok(pictures) = app.path().picture_dir() {
            dialog = dialog.set_directory(pictures);
        }
        let picked = tauri::async_runtime::spawn_blocking(move || dialog.blocking_save_file())
            .await
            .map_err(|e| e.to_string())?;
        match picked.and_then(|p| p.into_path().ok()) {
            Some(path) => path,
            None => return Ok(None),
        }
    };
    let shown = crate::paths::shown(&path);
    tauri::async_runtime::spawn_blocking(move || std::fs::write(&path, png))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("can't save {shown}: {e}"))?;
    Ok(Some(shown))
}

#[cfg(test)]
mod image_tests {
    use super::image_name;

    #[test]
    fn the_image_name_is_tame() {
        assert_eq!(
            image_name("vults-week-2026-10-05.png"),
            "vults-week-2026-10-05.png"
        );
        assert_eq!(image_name("../../etc/passwd"), "etc-passwd.png");
        assert_eq!(image_name("my week \u{e9}"), "my-week.png");
        assert_eq!(image_name(""), "vults-week.png");
    }
}
