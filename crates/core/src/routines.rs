//! Scheduled tasks (t3-parity section 5): when a task runs next, whether a late one still runs or
//! is missed, and what an unattended run may answer without a person. Pure: the clock and the
//! time zone come in as arguments, so DST and a computer asleep are tested without either.

/// A run found more than this late (asleep, off) is missed: recorded once, never run late.
pub const LATE_MS: i64 = 10 * 60 * 1000;
/// How long a card in an unattended run waits for a person by default, in minutes.
pub const CARD_WAIT_MIN: u32 = 15;
/// The shortest and longest card wait a task may choose, in minutes.
pub const CARD_WAIT_RANGE: std::ops::RangeInclusive<u32> = 1..=24 * 60;
/// Every N hours: from 1 to a day.
pub const HOURS_RANGE: std::ops::RangeInclusive<u8> = 1..=24;

const DAY_S: i64 = 86_400;
const HOUR_MS: i64 = 3_600_000;

/// Day names in canonical week order (`Monday`..`Sunday`), paired with [`weekday`] bit indices.
const WEEKDAYS: [(&str, u8); 7] = [
    ("mon", 1),
    ("tue", 2),
    ("wed", 3),
    ("thu", 4),
    ("fri", 5),
    ("sat", 6),
    ("sun", 0),
];

fn valid_date(year: i32, month: u8, day: u8) -> bool {
    if !(1970..=9999).contains(&year) || !(1..=12).contains(&month) || day == 0 {
        return false;
    }
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let max_day = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return false,
    };
    day <= max_day
}

/// When a task runs, in the computer's local time.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Schedule {
    /// Once at this local date and minute of the day.
    Once {
        year: i32,
        month: u8,
        day: u8,
        minute: u16,
    },
    /// Every day at this minute of the day (0..1440).
    Daily { minute: u16 },
    /// Monday to Friday at this minute of the day.
    Weekdays { minute: u16 },
    /// Selected days of the week (bit `0` = Sunday .. `6` = Saturday) at this minute.
    Weekly { days: u8, minute: u16 },
    /// Every N hours of elapsed time from the task's anchor (its creation or last edit).
    EveryHours { hours: u8 },
}

impl Schedule {
    /// The store's form: `once YYYY-MM-DD HH:MM`, `daily 18:00`, `weekdays 09:30`,
    /// `weekly mon,thu 09:00`, `every 6h`.
    pub fn text(self) -> String {
        match self {
            Self::Once {
                year,
                month,
                day,
                minute,
            } => format!(
                "once {year:04}-{month:02}-{day:02} {:02}:{:02}",
                minute / 60,
                minute % 60
            ),
            Self::Daily { minute } => format!("daily {:02}:{:02}", minute / 60, minute % 60),
            Self::Weekdays { minute } => format!("weekdays {:02}:{:02}", minute / 60, minute % 60),
            Self::Weekly { days, minute } => {
                let list: Vec<&str> = WEEKDAYS
                    .iter()
                    .filter(|(_, bit)| (days & (1 << bit)) != 0)
                    .map(|(name, _)| *name)
                    .collect();
                format!("weekly {} {:02}:{:02}", list.join(","), minute / 60, minute % 60)
            }
            Self::EveryHours { hours } => format!("every {hours}h"),
        }
    }

    /// Reads [`Schedule::text`]; anything else is none.
    pub fn parse(s: &str) -> Option<Self> {
        let (kind, rest) = s.trim().split_once(' ')?;
        let clock = |t: &str| -> Option<u16> {
            let (h, m) = t.split_once(':')?;
            if h.len() != 2 || m.len() != 2 {
                return None;
            }
            let (h, m): (u16, u16) = (h.parse().ok()?, m.parse().ok()?);
            (h < 24 && m < 60).then_some(h * 60 + m)
        };
        match kind {
            "once" => {
                let (date, time) = rest.split_once(' ')?;
                let mut parts = date.split('-');
                let (y, m, d) = (parts.next()?, parts.next()?, parts.next()?);
                if parts.next().is_some() || y.len() != 4 || m.len() != 2 || d.len() != 2 {
                    return None;
                }
                let (year, month, day): (i32, u8, u8) = (y.parse().ok()?, m.parse().ok()?, d.parse().ok()?);
                if !valid_date(year, month, day) {
                    return None;
                }
                clock(time).map(|minute| Self::Once {
                    year,
                    month,
                    day,
                    minute,
                })
            }
            "daily" => clock(rest).map(|minute| Self::Daily { minute }),
            "weekdays" => clock(rest).map(|minute| Self::Weekdays { minute }),
            "weekly" => {
                let (days_str, time) = rest.split_once(' ')?;
                let mut days = 0u8;
                for part in days_str.split(',') {
                    let bit = WEEKDAYS.iter().find(|(name, _)| *name == part)?.1;
                    days |= 1 << bit;
                }
                if days == 0 {
                    return None;
                }
                clock(time).map(|minute| Self::Weekly { days, minute })
            }
            "every" => {
                let hours: u8 = rest.strip_suffix('h')?.parse().ok()?;
                HOURS_RANGE.contains(&hours).then_some(Self::EveryHours { hours })
            }
            _ => None,
        }
    }
}

/// Day of the week of a day counted from 1970-01-01 (a Thursday): 0 is Sunday.
fn weekday(day: i64) -> i64 {
    (day + 4).rem_euclid(7)
}

/// The instant (Unix seconds) a local wall-clock time names. `offset` is the zone's UTC offset in
/// seconds at an instant. A time the clocks skip (spring forward) runs at the same distance past
/// the gap's start, as a wall clock would read it after the jump; a time they pass twice (fall back)
/// is its first pass, so it runs once.
pub fn instant(local: i64, offset: &dyn Fn(i64) -> i32) -> i64 {
    let before = i64::from(offset(local - DAY_S));
    let after = i64::from(offset(local + DAY_S));
    let fits = |u: i64| u + i64::from(offset(u)) == local;
    match (fits(local - before), fits(local - after)) {
        (true, true) => (local - before).min(local - after),
        (true, false) => local - before,
        (false, true) => local - after,
        // In the gap: read with the offset before it, it lands that far past the jump.
        (false, false) => local - before,
    }
}

/// The first run of `schedule` strictly after `after_ms` (Unix ms). `anchor_ms` is where an
/// *every N hours* task counts from. None only for a schedule that never matches (none today).
pub fn next(schedule: Schedule, after_ms: i64, anchor_ms: i64, offset: &dyn Fn(i64) -> i32) -> Option<i64> {
    let minute = match schedule {
        Schedule::Once {
            year,
            month,
            day,
            minute,
        } => {
            let day_secs = crate::looks::Date::new(year, month, day).days() * DAY_S;
            let t = instant(day_secs + i64::from(minute) * 60, offset) * 1000;
            return (t > after_ms).then_some(t);
        }
        Schedule::EveryHours { hours } => {
            let every = i64::from(hours.max(1)) * HOUR_MS;
            if after_ms < anchor_ms {
                return Some(anchor_ms);
            }
            let k = (after_ms - anchor_ms) / every + 1;
            return Some(anchor_ms + k * every);
        }
        Schedule::Daily { minute } | Schedule::Weekdays { minute } | Schedule::Weekly { minute, .. } => {
            i64::from(minute)
        }
    };
    let after = after_ms.div_euclid(1000);
    let today = (after + i64::from(offset(after))).div_euclid(DAY_S);
    // A day back too: just past midnight, yesterday's late slot may still be ahead in UTC.
    (today - 1..today + 9)
        .filter(|d| match schedule {
            Schedule::Weekdays { .. } => (1..=5).contains(&weekday(*d)),
            Schedule::Weekly { days, .. } => (days & (1 << weekday(*d))) != 0,
            _ => true,
        })
        .map(|d| instant(d * DAY_S + minute * 60, offset) * 1000)
        .find(|t| *t > after_ms)
}

/// What the scheduler does with a task whose planned run is `planned_ms`, at `now_ms`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Due {
    NotYet,
    /// On time, or late by less than [`LATE_MS`].
    Run,
    /// Later than that: the computer was asleep or off. Recorded once, the next run planned from
    /// now: however many slots went by, one missed run, never a storm of late ones.
    Missed,
}

pub fn due(planned_ms: i64, now_ms: i64) -> Due {
    if now_ms < planned_ms {
        Due::NotYet
    } else if now_ms - planned_ms <= LATE_MS {
        Due::Run
    } else {
        Due::Missed
    }
}

/// The access a specialist has in its own window.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Access {
    /// A card for every call no rule covers.
    Ask,
    /// Non-destructive file edits inside the project folder run without asking; commands ask.
    AcceptEdits,
    /// The user's accepted policies answer what they cover; the rest asks.
    Policies,
    /// Everything runs but what a policy denies.
    Full,
}

/// The access an unattended run has: the specialist's own, never more, and full access only when
/// the user also chose it for this task (a diff they saw and clicked). Otherwise full access falls
/// to the user's policies: what they cover runs, the rest waits for a person.
pub fn cap(specialist: Access, task_full_access: bool) -> Access {
    match specialist {
        Access::Full if !task_full_access => Access::Policies,
        other => other,
    }
}

/// A card in an unattended run, `waited_ms` after it came up. Nothing here ever answers it yes:
/// it waits for a person until the deadline, then the run stops and fails.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Card {
    Waiting,
    /// Nobody answered in time: the call is refused and the run ends as failed.
    Expired,
}

pub fn card(waited_ms: i64, wait_min: u32) -> Card {
    if waited_ms >= i64::from(wait_min) * 60_000 {
        Card::Expired
    } else {
        Card::Waiting
    }
}

/// How a run ended, as the store keeps it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    Running,
    Done,
    Failed,
    /// A card waited past its deadline.
    TimedOut,
    /// Its time passed while the computer was asleep or off.
    Missed,
    /// The gate refused it: the switch off or the day's budget spent.
    Refused,
}

impl Outcome {
    pub fn id(self) -> &'static str {
        match self {
            Self::Running => "running",
            Self::Done => "done",
            Self::Failed => "failed",
            Self::TimedOut => "timed-out",
            Self::Missed => "missed",
            Self::Refused => "refused",
        }
    }

    pub fn of(id: &str) -> Option<Self> {
        [
            Self::Running,
            Self::Done,
            Self::Failed,
            Self::TimedOut,
            Self::Missed,
            Self::Refused,
        ]
        .into_iter()
        .find(|o| o.id() == id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const H: i64 = 3600;

    /// A zone like America/New_York in 2026: UTC-5, UTC-4 from 2026-03-08 07:00 UTC (02:00 local
    /// jumps to 03:00) to 2026-11-01 06:00 UTC (02:00 local falls back to 01:00).
    fn new_york(u: i64) -> i32 {
        let (spring, fall) = (at(2026, 3, 8, 7, 0), at(2026, 11, 1, 6, 0));
        if (spring..fall).contains(&u) {
            -4 * 3600
        } else {
            -5 * 3600
        }
    }

    fn utc(_: i64) -> i32 {
        0
    }

    /// Unix seconds of a UTC date and time.
    fn at(y: i32, mo: u8, d: u8, h: i64, mi: i64) -> i64 {
        crate::looks::Date::new(y, mo, d).days() * DAY_S + h * H + mi * 60
    }

    #[test]
    fn the_schedule_reads_back_what_it_writes() {
        for s in [
            Schedule::Once {
                year: 2026,
                month: 12,
                day: 5,
                minute: 18 * 60,
            },
            Schedule::Daily { minute: 18 * 60 },
            Schedule::Weekdays { minute: 9 * 60 + 5 },
            Schedule::Weekly {
                days: (1 << 1) | (1 << 4),
                minute: 9 * 60,
            },
            Schedule::EveryHours { hours: 6 },
        ] {
            assert_eq!(Schedule::parse(&s.text()), Some(s));
        }
        assert_eq!(
            Schedule::parse("weekly thu,mon 09:00").map(Schedule::text),
            Some("weekly mon,thu 09:00".into())
        );
        for bad in [
            "once 2026-02-30 12:00",
            "once 2026-12-05 24:00",
            "daily 24:00",
            "daily 9:00",
            "weekly funday 09:00",
            "weekly  09:00",
            "every 0h",
            "every 25h",
            "monthly 10:00",
            "",
        ] {
            assert_eq!(Schedule::parse(bad), None, "{bad}");
        }
    }

    #[test]
    fn once_and_weekly_plan_in_local_time() {
        let once = Schedule::Once {
            year: 2026,
            month: 12,
            day: 5,
            minute: 18 * 60,
        };
        assert_eq!(
            next(once, at(2026, 12, 5, 17, 0) * 1000, 0, &utc),
            Some(at(2026, 12, 5, 18, 0) * 1000)
        );
        assert_eq!(next(once, at(2026, 12, 5, 18, 0) * 1000, 0, &utc), None);
        // Weekly on Monday (bit 1) and Thursday (bit 4) at 09:00.
        let weekly = Schedule::Weekly {
            days: (1 << 1) | (1 << 4),
            minute: 9 * 60,
        };
        // Friday 2026-12-04 10:00 UTC -> Monday 2026-12-07 09:00 UTC.
        assert_eq!(
            next(weekly, at(2026, 12, 4, 10, 0) * 1000, 0, &utc),
            Some(at(2026, 12, 7, 9, 0) * 1000)
        );
    }

    #[test]
    fn daily_is_today_if_still_ahead_else_tomorrow_in_local_time() {
        let daily = Schedule::Daily { minute: 18 * 60 };
        // 2026-12-02 15:00 in New York (20:00 UTC): today at 18:00 local, 23:00 UTC.
        let now = at(2026, 12, 2, 20, 0) * 1000;
        assert_eq!(
            next(daily, now, 0, &new_york),
            Some(at(2026, 12, 2, 23, 0) * 1000)
        );
        // 19:00 local: tomorrow.
        let now = at(2026, 12, 3, 0, 0) * 1000;
        assert_eq!(
            next(daily, now, 0, &new_york),
            Some(at(2026, 12, 3, 23, 0) * 1000)
        );
        // Exactly at the time: strictly after, so not the run that just started.
        let now = at(2026, 12, 2, 23, 0) * 1000;
        assert_eq!(
            next(daily, now, 0, &new_york),
            Some(at(2026, 12, 3, 23, 0) * 1000)
        );
    }

    #[test]
    fn weekdays_skip_the_weekend() {
        let s = Schedule::Weekdays { minute: 9 * 60 };
        // Friday 2026-12-04 10:00 UTC: next is Monday 2026-12-07 09:00.
        let now = at(2026, 12, 4, 10, 0) * 1000;
        assert_eq!(next(s, now, 0, &utc), Some(at(2026, 12, 7, 9, 0) * 1000));
        // Thursday 08:00: Thursday 09:00.
        let now = at(2026, 12, 3, 8, 0) * 1000;
        assert_eq!(next(s, now, 0, &utc), Some(at(2026, 12, 3, 9, 0) * 1000));
    }

    #[test]
    fn dst_a_skipped_time_runs_after_the_jump_and_a_doubled_time_runs_once() {
        // 02:30 does not exist on 2026-03-08 in New York: it runs at 03:30 EDT (07:30 UTC).
        let s = Schedule::Daily { minute: 2 * 60 + 30 };
        let now = at(2026, 3, 8, 5, 0) * 1000; // 00:00 EST
        assert_eq!(next(s, now, 0, &new_york), Some(at(2026, 3, 8, 7, 30) * 1000));
        // And the day after, 02:30 EDT again (06:30 UTC).
        let now = at(2026, 3, 8, 8, 0) * 1000;
        assert_eq!(next(s, now, 0, &new_york), Some(at(2026, 3, 9, 6, 30) * 1000));
        // 01:30 happens twice on 2026-11-01: the first (05:30 UTC, EDT) only.
        let s = Schedule::Daily { minute: 90 };
        let now = at(2026, 11, 1, 4, 0) * 1000; // 00:00 EDT
        let first = next(s, now, 0, &new_york).unwrap();
        assert_eq!(first, at(2026, 11, 1, 5, 30) * 1000);
        // After it ran, the second 01:30 (06:30 UTC) is not another run: tomorrow's is.
        assert_eq!(next(s, first, 0, &new_york), Some(at(2026, 11, 2, 6, 30) * 1000));
        // A time far from the change keeps its own offset on each side.
        let s = Schedule::Daily { minute: 18 * 60 };
        assert_eq!(
            next(s, at(2026, 10, 31, 12, 0) * 1000, 0, &new_york),
            Some(at(2026, 10, 31, 22, 0) * 1000)
        );
        assert_eq!(
            next(s, at(2026, 11, 1, 12, 0) * 1000, 0, &new_york),
            Some(at(2026, 11, 1, 23, 0) * 1000)
        );
    }

    #[test]
    fn every_n_hours_counts_elapsed_time_from_its_anchor() {
        let s = Schedule::EveryHours { hours: 6 };
        let anchor = at(2026, 12, 1, 0, 0) * 1000;
        assert_eq!(next(s, anchor, anchor, &utc), Some(anchor + 6 * HOUR_MS));
        assert_eq!(
            next(s, anchor + 7 * HOUR_MS, anchor, &utc),
            Some(anchor + 12 * HOUR_MS)
        );
        // Before the anchor: the anchor itself.
        assert_eq!(next(s, anchor - 1, anchor, &utc), Some(anchor));
        // Elapsed hours: a DST change moves no run (six hours are six hours).
        let a = at(2026, 3, 8, 4, 0) * 1000;
        assert_eq!(next(s, a, a, &new_york), Some(a + 6 * HOUR_MS));
    }

    #[test]
    fn a_long_sleep_is_one_missed_run_and_the_next_from_now() {
        let daily = Schedule::Daily { minute: 9 * 60 };
        let planned = at(2026, 12, 1, 9, 0) * 1000;
        assert_eq!(due(planned, planned - 1), Due::NotYet);
        assert_eq!(due(planned, planned), Due::Run);
        assert_eq!(
            due(planned, planned + LATE_MS),
            Due::Run,
            "ten minutes late still runs"
        );
        // The computer slept three days: one missed, not three, and the next is planned from now.
        let woke = at(2026, 12, 4, 14, 0) * 1000;
        assert_eq!(due(planned, woke), Due::Missed);
        assert_eq!(next(daily, woke, 0, &utc), Some(at(2026, 12, 5, 9, 0) * 1000));
        // Every N hours after a sleep: the next slot after now, not each one in between.
        let s = Schedule::EveryHours { hours: 2 };
        let anchor = planned;
        assert_eq!(next(s, woke, anchor, &utc), Some(at(2026, 12, 4, 15, 0) * 1000));
    }

    #[test]
    fn an_unattended_run_never_has_more_than_its_specialist_and_full_only_by_the_tasks_choice() {
        assert_eq!(cap(Access::Full, false), Access::Policies);
        assert_eq!(cap(Access::Full, true), Access::Full);
        // Choosing full access on the task never raises a specialist that has less.
        assert_eq!(cap(Access::Policies, true), Access::Policies);
        assert_eq!(cap(Access::Ask, true), Access::Ask);
        assert_eq!(cap(Access::Ask, false), Access::Ask);
    }

    #[test]
    fn a_card_waits_then_expires_and_is_never_answered_yes() {
        assert_eq!(card(0, 15), Card::Waiting);
        assert_eq!(card(15 * 60_000 - 1, 15), Card::Waiting);
        assert_eq!(card(15 * 60_000, 15), Card::Expired);
        for o in ["running", "done", "failed", "timed-out", "missed", "refused"] {
            assert_eq!(Outcome::of(o).map(Outcome::id), Some(o));
        }
    }
}
