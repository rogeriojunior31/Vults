//! After a usage limit (T7): knowing a turn failed on the engine's usage limit, waiting until the
//! limit resets, and settling conversations left idle. Pure and clock-free where it decides; the
//! waits run on tokio's timer, so tests drive them with paused time. The app owns what fires.

use std::collections::HashMap;
use std::hash::Hash;
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// Waited past the reset before sending: the plan's clock and this computer's may differ by
/// seconds, and a message sent a moment early fails on the same limit again.
pub const GRACE: Duration = Duration::from_secs(60);

/// What Claude Code and Codex say when a plan's usage limit stops a turn. Never a plain rate limit
/// (an API's 429), which clears in seconds and has no reset to wait for.
pub fn usage_limit(message: &str) -> bool {
    let m = message.to_lowercase();
    [
        "usage limit",
        "usagelimitexceeded",
        "hit your limit",
        "5-hour limit",
        "weekly limit",
        "session limit reached",
        "opus limit reached",
    ]
    .iter()
    .any(|s| m.contains(s))
}

/// The reset time a limit message carries itself, as epoch seconds: Claude Code's
/// `Claude AI usage limit reached|1751871600`. Only that exact form: a clock time in words
/// ("resets 3pm") has no date or zone that can be read without guessing.
pub fn reset_in(message: &str) -> Option<i64> {
    let (head, tail) = message.trim().rsplit_once('|')?;
    if !usage_limit(head) {
        return None;
    }
    let at: i64 = tail.trim().parse().ok()?;
    // Seconds since 2001 and before 2100: anything else is not a reset time.
    (978_307_200..4_102_444_800).contains(&at).then_some(at)
}

/// The reset to wait for after a limit: the message's own, else the latest reset of the engine's
/// plan windows that are spent now (`(used percent, resets at)`, as the app last read them). None
/// when neither says: then nothing resumes by itself.
pub fn reset_after(message: &str, windows: &[(u8, Option<i64>)], now: i64) -> Option<i64> {
    reset_in(message).filter(|at| *at > now).or_else(|| {
        windows
            .iter()
            .filter(|(used, _)| *used >= 100)
            .filter_map(|(_, at)| *at)
            .filter(|at| *at > now)
            .max()
    })
}

/// How long to wait from `now` for a reset at `at` (both epoch seconds), the grace included.
pub fn delay(at: i64, now: i64) -> Duration {
    Duration::from_secs(u64::try_from(at.saturating_sub(now)).unwrap_or(0)) + GRACE
}

/// Whether a conversation last active at `last_ms` is to be settled at `now_ms`, after `days`
/// without activity (none: settling is off).
pub fn settle_due(last_ms: i64, now_ms: i64, days: Option<u32>) -> bool {
    let Some(days) = days.filter(|d| *d > 0) else {
        return false;
    };
    now_ms.saturating_sub(last_ms) >= i64::from(days) * 86_400_000
}

/// Why a wait was not started.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Refused {
    /// The reset is not ahead: nothing to wait for.
    Past,
}

/// The waits running now, one per conversation at most. Each sleeps until its reset, then calls
/// the fire function once; cancelled, it never fires. Kept in memory: a restart drops them all.
#[derive(Debug)]
pub struct Waits<K> {
    running: Mutex<HashMap<K, (i64, tokio::task::AbortHandle)>>,
}

impl<K> Default for Waits<K> {
    fn default() -> Self {
        Self {
            running: Mutex::new(HashMap::new()),
        }
    }
}

impl<K: Eq + Hash + Clone + Send + 'static> Waits<K> {
    /// Waits for `id` until `at` (epoch seconds, `now` being now), then runs `fire` once. A
    /// conversation already waiting keeps its wait: the time it waits for is returned either way.
    pub fn start<F, Fut>(self: &Arc<Self>, id: K, at: i64, now: i64, fire: F) -> Result<i64, Refused>
    where
        F: FnOnce() -> Fut + Send + 'static,
        Fut: std::future::Future<Output = ()> + Send + 'static,
    {
        let mut running = self.running.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((kept, _)) = running.get(&id) {
            return Ok(*kept);
        }
        if at <= now {
            return Err(Refused::Past);
        }
        let waits = Arc::downgrade(self);
        let key = id.clone();
        // Fixed now, not when the task first runs: a busy runtime must not push the resume later.
        let deadline = tokio::time::Instant::now() + delay(at, now);
        let task = tokio::spawn(async move {
            tokio::time::sleep_until(deadline).await;
            // Out of the list before firing: the turn it sends may hit the limit and wait again.
            let Some(waits) = waits.upgrade() else { return };
            let ours = waits
                .running
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .remove(&key)
                .is_some();
            if ours {
                fire().await;
            }
        });
        running.insert(id, (at, task.abort_handle()));
        Ok(at)
    }

    /// Cancels `id`'s wait; whether there was one.
    pub fn cancel(&self, id: &K) -> bool {
        let gone = self.running.lock().unwrap_or_else(|e| e.into_inner()).remove(id);
        gone.map(|(_, task)| task.abort()).is_some()
    }

    /// Cancels every wait (Zeca off, quitting).
    pub fn cancel_all(&self) {
        let all: Vec<_> = self
            .running
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .drain()
            .collect();
        for (_, (_, task)) in all {
            task.abort();
        }
    }

    /// The reset `id` waits for, if it waits.
    pub fn waiting(&self, id: &K) -> Option<i64> {
        self.running
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(id)
            .map(|(at, _)| *at)
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    #[test]
    fn a_usage_limit_is_told_from_other_failures() {
        assert!(usage_limit("Claude AI usage limit reached|1751871600"));
        assert!(usage_limit(
            "You've hit your limit · resets 3pm (America/Sao_Paulo)"
        ));
        assert!(usage_limit("5-hour limit reached ∙ resets 3pm"));
        assert!(usage_limit(
            "You've hit your usage limit. Upgrade to Pro or try again later."
        ));
        assert!(usage_limit("usageLimitExceeded"));
        assert!(!usage_limit("Claude stopped: rate limited"));
        assert!(!usage_limit("API Error: 429 rate_limit_error"));
        assert!(!usage_limit("Prompt is too long: context limit"));
        assert!(!usage_limit("no conversation found"));
    }

    #[test]
    fn the_reset_is_read_never_guessed() {
        assert_eq!(
            reset_in("Claude AI usage limit reached|1751871600"),
            Some(1_751_871_600)
        );
        // Words with a clock time and no date: not read.
        assert_eq!(reset_in("You've hit your limit · resets 3pm"), None);
        assert_eq!(reset_in("something|1751871600"), None, "not a limit message");
        assert_eq!(reset_in("usage limit reached|12"), None, "not a time");
        let now = 1_000_000_000;
        // The message's own reset first.
        assert_eq!(
            reset_after("usage limit reached|1000003600", &[(100, Some(now + 60))], now),
            Some(now + 3600)
        );
        // Else the latest spent window's.
        assert_eq!(
            reset_after(
                "You've hit your limit",
                &[
                    (100, Some(now + 60)),
                    (100, Some(now + 600)),
                    (40, Some(now + 9000))
                ],
                now
            ),
            Some(now + 600)
        );
        // A window not spent, or a reset gone by, or none: no time, no automatic resume.
        assert_eq!(
            reset_after("You've hit your limit", &[(99, Some(now + 60))], now),
            None
        );
        assert_eq!(
            reset_after("You've hit your limit", &[(100, Some(now - 1))], now),
            None
        );
        assert_eq!(reset_after("You've hit your limit", &[(100, None)], now), None);
        assert_eq!(reset_after("You've hit your limit", &[], now), None);
    }

    #[test]
    fn settling_waits_for_its_days_and_is_off_without_them() {
        let day = 86_400_000;
        assert!(!settle_due(0, 100 * day, None));
        assert!(!settle_due(0, 100 * day, Some(0)));
        assert!(!settle_due(0, 3 * day - 1, Some(3)));
        assert!(settle_due(0, 3 * day, Some(3)));
    }

    fn counter() -> (
        Arc<AtomicUsize>,
        impl Fn() -> std::pin::Pin<Box<dyn std::future::Future<Output = ()> + Send>> + Clone,
    ) {
        let fired = Arc::new(AtomicUsize::new(0));
        let f = fired.clone();
        (fired, move || {
            let f = f.clone();
            Box::pin(async move {
                f.fetch_add(1, Ordering::SeqCst);
            })
        })
    }

    async fn advance(d: Duration) {
        tokio::time::advance(d).await;
        // Let the woken task run.
        for _ in 0..5 {
            tokio::task::yield_now().await;
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a_wait_fires_once_at_the_reset_and_not_before() {
        let waits = Arc::new(Waits::<i64>::default());
        let (fired, fire) = counter();
        let now = 1_000;
        assert_eq!(waits.start(7, now + 3600, now, fire.clone()), Ok(now + 3600));
        assert_eq!(waits.waiting(&7), Some(now + 3600));
        advance(Duration::from_secs(3600)).await;
        assert_eq!(
            fired.load(Ordering::SeqCst),
            0,
            "not before the grace after the reset"
        );
        advance(GRACE).await;
        assert_eq!(fired.load(Ordering::SeqCst), 1);
        assert_eq!(waits.waiting(&7), None, "a fired wait is gone");
        advance(Duration::from_secs(86_400)).await;
        assert_eq!(fired.load(Ordering::SeqCst), 1, "once");
    }

    #[tokio::test(start_paused = true)]
    async fn one_wait_per_conversation_and_a_cancelled_one_never_fires() {
        let waits = Arc::new(Waits::<i64>::default());
        let (fired, fire) = counter();
        let now = 1_000;
        assert_eq!(waits.start(1, now + 100, now, fire.clone()), Ok(now + 100));
        // A second ask keeps the first wait and its time.
        assert_eq!(waits.start(1, now + 5000, now, fire.clone()), Ok(now + 100));
        assert_eq!(waits.start(2, now + 100, now, fire.clone()), Ok(now + 100));
        assert!(waits.cancel(&1));
        assert!(!waits.cancel(&1));
        advance(Duration::from_secs(100) + GRACE).await;
        assert_eq!(fired.load(Ordering::SeqCst), 1, "only the one not cancelled");
        // Every wait cancelled at once (quitting, Zeca off).
        waits.start(3, now + 200, now, fire.clone()).unwrap();
        waits.start(4, now + 200, now, fire.clone()).unwrap();
        waits.cancel_all();
        advance(Duration::from_secs(400) + GRACE).await;
        assert_eq!(fired.load(Ordering::SeqCst), 1);
        // A reset not ahead is refused: no wait, nothing fires.
        assert_eq!(waits.start(5, now, now, fire), Err(Refused::Past));
        assert_eq!(waits.waiting(&5), None);
    }
}
