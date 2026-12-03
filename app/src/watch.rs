//! Sequenced state channels shared between the Rust runtime and Tauri webviews.

use std::fmt;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Runtime};

/// Monotonic sequence number paired with a channel's value.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sequenced<T> {
    pub seq: u64,
    pub value: T,
}

/// Thread-safe channel state that assigns monotonic sequence numbers and emits outside its lock.
pub struct Watched<T> {
    event: &'static str,
    state: Mutex<(u64, T)>,
}

impl<T: fmt::Debug> fmt::Debug for Watched<T> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        f.debug_struct("Watched")
            .field("event", &self.event)
            .field("seq", &guard.0)
            .field("value", &guard.1)
            .finish()
    }
}

impl<T> Watched<T> {
    /// Creates a channel starting at sequence `1`.
    pub fn new(event: &'static str, initial: T) -> Self {
        Self {
            event,
            state: Mutex::new((1, initial)),
        }
    }

    /// Returns the Tauri event name published by this channel.
    pub fn event(&self) -> &'static str {
        self.event
    }

    /// Returns the current sequence number and a clone of the value.
    pub fn snapshot(&self) -> Sequenced<T>
    where
        T: Clone,
    {
        let guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        Sequenced {
            seq: guard.0,
            value: guard.1.clone(),
        }
    }

    /// Returns a clone of the current value.
    pub fn get(&self) -> T
    where
        T: Clone,
    {
        self.state.lock().unwrap_or_else(|e| e.into_inner()).1.clone()
    }

    /// Runs `f` under the lock; bumps `seq` and returns the cloned frame only after releasing
    /// the mutex so callers never emit while holding the lock.
    pub fn modify<F>(&self, f: F) -> Option<Sequenced<T>>
    where
        T: Clone,
        F: FnOnce(&mut T) -> bool,
    {
        let frame = {
            let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
            if !f(&mut guard.1) {
                return None;
            }
            guard.0 = guard.0.saturating_add(1);
            Sequenced {
                seq: guard.0,
                value: guard.1.clone(),
            }
        };
        Some(frame)
    }

    /// Mutates the channel and emits `(self.event, &frame)` when `f` reports a change.
    pub fn update<R: Runtime, F>(&self, app: &AppHandle<R>, f: F) -> Option<Sequenced<T>>
    where
        T: Clone + Serialize,
        F: FnOnce(&mut T) -> bool,
    {
        let frame = self.modify(f)?;
        crate::flight::record(
            crate::flight::Kind::Watch,
            self.event,
            format!("seq={}", frame.seq),
        );
        let _ = app.emit(self.event, &frame);
        Some(frame)
    }

    /// Replaces the value and emits only when `*current != next`.
    pub fn set<R: Runtime>(&self, app: &AppHandle<R>, next: T) -> Option<Sequenced<T>>
    where
        T: Clone + PartialEq + Serialize,
    {
        self.update(app, |current| {
            if *current == next {
                false
            } else {
                *current = next;
                true
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn starts_at_seq_one_with_initial_value() {
        let watched = Watched::new("demo-event", 42_u32);
        assert_eq!(watched.event(), "demo-event");
        assert_eq!(watched.get(), 42);
        assert_eq!(watched.snapshot(), Sequenced { seq: 1, value: 42 });
    }

    #[test]
    fn modify_returns_none_and_keeps_seq_when_unchanged() {
        let watched = Watched::new("demo-event", vec![1_i32, 2]);
        let res = watched.modify(|v| {
            let _ = v.len();
            false
        });
        assert!(res.is_none());
        assert_eq!(
            watched.snapshot(),
            Sequenced {
                seq: 1,
                value: vec![1, 2],
            }
        );
    }

    #[test]
    fn modify_increments_seq_monotonically_on_changes() {
        let watched = Watched::new("demo-event", String::from("a"));
        let first = watched.modify(|s| {
            s.push('b');
            true
        });
        assert_eq!(
            first,
            Some(Sequenced {
                seq: 2,
                value: String::from("ab"),
            })
        );
        let second = watched.modify(|s| {
            s.push('c');
            true
        });
        assert_eq!(
            second,
            Some(Sequenced {
                seq: 3,
                value: String::from("abc"),
            })
        );
        assert_eq!(watched.get(), "abc");
    }

    #[test]
    fn lock_is_released_before_modify_returns_and_across_panics() {
        let watched = Watched::new("demo-event", 10_i32);
        let frame = watched.modify(|v| {
            *v += 5;
            true
        });
        assert_eq!(frame, Some(Sequenced { seq: 2, value: 15 }));
        // Re-acquiring the mutex immediately after modify returns must not deadlock.
        assert!(watched.state.try_lock().is_ok());
        assert_eq!(watched.snapshot(), Sequenced { seq: 2, value: 15 });

        let poisoned = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let _ = watched.modify(|v| {
                *v = 99;
                panic!("simulated failure inside modifier");
            });
        }));
        assert!(poisoned.is_err());
        assert_eq!(watched.snapshot(), Sequenced { seq: 2, value: 99 });
    }

    #[test]
    fn sequenced_serializes_with_seq_and_value() {
        let frame = Sequenced {
            seq: 7,
            value: "ready",
        };
        let json = serde_json::to_value(&frame).expect("serialize Sequenced");
        assert_eq!(json, serde_json::json!({ "seq": 7, "value": "ready" }));
        let decoded: Sequenced<String> = serde_json::from_value(json).expect("deserialize");
        assert_eq!(
            decoded,
            Sequenced {
                seq: 7,
                value: String::from("ready"),
            }
        );
    }

    #[test]
    fn set_no_op_behavior_matches_change_predicate() {
        let watched = Watched::new("demo-event", 5_u32);
        // Simulate set's equality guard without needing an AppHandle in a unit test.
        let unchanged = watched.modify(|current| {
            let next = 5_u32;
            if *current == next {
                false
            } else {
                *current = next;
                true
            }
        });
        assert!(unchanged.is_none());
        let changed = watched.modify(|current| {
            let next = 6_u32;
            if *current == next {
                false
            } else {
                *current = next;
                true
            }
        });
        assert_eq!(changed, Some(Sequenced { seq: 2, value: 6 }));
    }
}
