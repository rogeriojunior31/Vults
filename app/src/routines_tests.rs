use super::*;

fn task(next: Option<i64>) -> Task {
    Task {
        id: 1,
        name: "Review".into(),
        profile: "custom-1".into(),
        prompt: "Look.".into(),
        folder: None,
        schedule: Schedule::EveryHours { hours: 1 },
        enabled: true,
        full_access: false,
        card_wait_min: 15,
        species: None,
        look: None,
        run_mode: "new".into(),
        anchor_ms: 0,
        next_ms: next,
        last_ms: None,
        last_outcome: None,
    }
}

const H: i64 = 3_600_000;

#[test]
fn the_scheduler_runs_on_time_misses_after_a_sleep_and_waits_for_a_busy_specialist() {
    // On time: run, and the next is planned from the planned time.
    assert_eq!(
        step(&task(Some(H)), H + 1_000, false, false, false),
        Step::Run {
            planned: H,
            next: Some(2 * H)
        }
    );
    // Not yet, off, or running already: nothing.
    assert_eq!(step(&task(Some(H)), H - 1, false, false, false), Step::Skip);
    assert_eq!(step(&task(Some(H)), H, true, false, false), Step::Skip);
    let off = Task {
        enabled: false,
        ..task(Some(H))
    };
    assert_eq!(step(&off, H, false, false, false), Step::Skip);
    // Asleep for five hours: one missed run, the next planned from now, not five late runs.
    assert_eq!(
        step(&task(Some(H)), 6 * H + 60_000, false, false, false),
        Step::Missed {
            planned: H,
            next: Some(7 * H)
        }
    );
    // Its specialist busy: it waits, and runs when free even past the late window.
    assert_eq!(step(&task(Some(H)), H, false, false, true), Step::Hold);
    assert_eq!(
        step(&task(Some(H)), H + routines::LATE_MS + 1, false, true, false),
        Step::Run {
            planned: H,
            next: Some(2 * H)
        }
    );
    // No next run yet: planned.
    assert_eq!(step(&task(None), 30, false, false, false), Step::Plan(Some(H)));
}

#[test]
fn a_run_ends_done_failed_or_timed_out_never_answered_for_the_user() {
    assert_eq!(
        outcome(Ok((Delegated::Answered("ok".into()), Some(3))), false),
        (Outcome::Done, None, Some(3))
    );
    assert_eq!(
        outcome(Ok((Delegated::Failed("no engine".into()), None)), false).0,
        Outcome::Failed
    );
    assert_eq!(outcome(Err("busy".into()), false).0, Outcome::Failed);
    // A card nobody answered stopped it: timed out, whatever the turn said after.
    assert_eq!(
        outcome(Ok((Delegated::Answered("partial".into()), Some(3))), true).0,
        Outcome::TimedOut
    );
    assert_eq!(outcome(Ok((Delegated::Stopped, None)), true).0, Outcome::TimedOut);
}

#[test]
fn once_tasks_with_no_next_run_are_skipped_and_full_access_diff_verifies_state() {
    let once = Task {
        schedule: Schedule::Once {
            year: 2026,
            month: 12,
            day: 5,
            minute: 9 * 60,
        },
        ..task(None)
    };
    assert_eq!(step(&once, 10_000, false, false, false), Step::Skip);

    let base = task(Some(10_000));
    let (diff, fp) = full_access_diff(&base, "Reviewer", crate::settings::ChatAccess::Full, true);
    assert!(diff.contains("-full_access: false"));
    assert!(diff.contains("+full_access: true"));
    let (_, fp_other_access) =
        full_access_diff(&base, "Reviewer", crate::settings::ChatAccess::Policies, true);
    assert_ne!(fp, fp_other_access);
    let (_, fp_disable) = full_access_diff(&base, "Reviewer", crate::settings::ChatAccess::Full, false);
    assert_ne!(fp, fp_disable);
    assert!(validate_appearance(Some("papa"), Some("crown")).is_ok());
    assert!(validate_appearance(Some("not-a-species"), None).is_err());
    assert!(validate_appearance(None, Some("auto")).is_err());
}
