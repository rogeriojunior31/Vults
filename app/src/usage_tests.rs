use super::*;

fn window(resets_at: Option<i64>) -> Window {
    Window {
        agent: PlanAgent::Codex,
        minutes: 300,
        used_percent: 40,
        resets_at,
        scope: None,
    }
}

#[test]
fn a_distro_signed_in_to_this_computers_account_is_marked_once_per_account() {
    let distro = MachineId::wsl("SameAccountTest").unwrap();
    assert!(!same_account(&distro, AgentKind::Claude));
    // The first match drops what was read there; the next ones change nothing.
    assert!(mark_same(&distro, AgentKind::Claude, true));
    assert!(!mark_same(&distro, AgentKind::Claude, true));
    assert!(same_account(&distro, AgentKind::Claude));
    assert!(!same_account(&distro, AgentKind::Codex), "each agent on its own");
    // Signed in to another account later: read and shown again.
    assert!(!mark_same(&distro, AgentKind::Claude, false));
    assert!(!same_account(&distro, AgentKind::Claude));
}

#[test]
fn a_reset_before_the_next_read_brings_the_read_forward() {
    let now = 1_790_000_000;
    assert_eq!(after_read(&[], now), EVERY);
    // Resets in 2 minutes: read 30 s after it.
    let soon = [window(Some(now + 3600)), window(Some(now + 120)), window(None)];
    assert_eq!(after_read(&soon, now), Duration::from_secs(150));
    // Further out than the usual wait, or already past: the usual wait.
    assert_eq!(after_read(&[window(Some(now + 3600))], now), EVERY);
    assert_eq!(after_read(&[window(Some(now - 10)), window(None)], now), EVERY);
    // Resetting this second: just the half minute.
    assert_eq!(after_read(&[window(Some(now + 1))], now), Duration::from_secs(31));
}

#[test]
fn a_read_with_one_window_keeps_the_other_until_its_reset() {
    let now = 1_790_000_000;
    let w = |minutes, used_percent, resets_at| Window {
        agent: PlanAgent::Claude,
        minutes,
        used_percent,
        resets_at,
        scope: None,
    };
    let both = merge(
        &[],
        vec![w(10080, 20, Some(now + 9000)), w(300, 40, Some(now + 600))],
        now,
    );
    assert_eq!(
        both,
        [w(300, 40, Some(now + 600)), w(10080, 20, Some(now + 9000))]
    );
    // The statusLine only carried the 5-hour window: the week stays.
    let five = merge(&both, vec![w(300, 45, Some(now + 600))], now);
    assert_eq!(
        five,
        [w(300, 45, Some(now + 600)), w(10080, 20, Some(now + 9000))]
    );
    // Past its reset, a window not reported again goes; with no reset time, it stays.
    let later = now + 10_000;
    assert_eq!(
        merge(&five, vec![w(300, 1, Some(later + 600))], later),
        [w(300, 1, Some(later + 600))]
    );
    assert_eq!(
        merge(&[w(10080, 20, None)], vec![w(300, 1, None)], now),
        [w(300, 1, None), w(10080, 20, None)]
    );
    // An idle session's older copy never moves a meter back: same reset and less used, an
    // earlier reset, or no reset at all against a live one.
    assert_eq!(
        merge(&five, vec![w(300, 40, Some(now + 600))], now)[0],
        w(300, 45, Some(now + 600))
    );
    assert_eq!(
        merge(&five, vec![w(300, 90, Some(now - 60))], now)[0],
        w(300, 45, Some(now + 600))
    );
    assert_eq!(
        merge(&five, vec![w(300, 0, None)], now)[0],
        w(300, 45, Some(now + 600))
    );
    // A newer window replaces it, past its reset anything does.
    assert_eq!(
        merge(&five, vec![w(300, 2, Some(now + 900))], now)[0],
        w(300, 2, Some(now + 900))
    );
    assert_eq!(
        merge(&five, vec![w(300, 50, Some(now + 600))], now)[0],
        w(300, 50, Some(now + 600))
    );
    // Nothing reported clears: the switch went off.
    assert!(merge(&five, Vec::new(), now).is_empty());
}

#[test]
fn only_the_two_plans_have_a_usage_page() {
    assert!(plan_page("claude").is_some_and(|u| u.starts_with("https://claude.ai/")));
    assert!(plan_page("codex").is_some_and(|u| u.starts_with("https://chatgpt.com/")));
    assert_eq!(plan_page("https://evil.example"), None);
    assert_eq!(plan_page("opencode"), None);
}

#[test]
fn a_failed_read_keeps_the_last_good_one_and_says_so() {
    let mut seen = Seen::default();
    seen.read("account", Some("Pro".into()), false, 100);
    seen.failed(false, 400);
    assert_eq!(
        seen.read_at,
        Some(100),
        "the figures stay, marked stale by the failure"
    );
    assert_eq!(seen.failed_at, Some(400));
    assert_eq!(seen.plan.as_deref(), Some("Pro"));
    // A read with no plan name keeps the one already known.
    seen.read("statusline", None, false, 500);
    assert_eq!(
        (seen.read_at, seen.failed_at, seen.via),
        (Some(500), None, Some("statusline"))
    );
    assert_eq!(seen.plan.as_deref(), Some("Pro"));
    seen.failed(true, 600);
    assert!(
        seen.unsupported,
        "an API key has no plan limits: said, not retried as a failure"
    );
}
