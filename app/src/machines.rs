//! The supervisor of a WSL distro's bridge (docs/dev/wsl.md): which state the bridge of one
//! enabled distro is in, and what the app does when it changes.
//!
//! Pure: [`Supervisor::step`] takes what happened and the time, and returns what to do. It starts
//! no process and reads no clock, so every path is a test. [`host`] drives one supervisor per
//! distro turned on in Settings → Machines while the Lab `wsl` is on, with [`bridge::run`] as the
//! process behind [`Action::Spawn`] and [`install`] as the copy behind [`Action::Install`].

// Only a Windows build starts a bridge. Elsewhere all of it compiles and is tested, and nothing
// calls the parts that run `wsl.exe`.
#![cfg_attr(not(windows), allow(dead_code))]

use std::time::{Duration, Instant};

use vults_ipc::bridge::{End, NoHello};
use vults_protocol::bridge::{Agreement, Hello};

pub mod agents;
pub mod bridge;
pub mod chat;
#[cfg(all(test, windows))]
mod chat_real;
pub mod checkpoint;
pub mod doctor;
pub mod gh;
pub mod host;
pub mod install;
pub mod page;
#[cfg(all(test, windows))]
mod protocol12_real;
#[cfg(all(test, windows))]
mod protocol13_real;
#[cfg(any(target_os = "linux", windows))]
pub mod questions;
#[cfg(all(test, windows))]
mod questions_real;
pub mod relay;
#[cfg(all(test, windows))]
mod rest_real;
pub mod servers;
pub mod share;
pub mod usage;
#[cfg(all(test, windows))]
mod usage_db_real;
#[cfg(all(test, windows))]
mod usage_real;
pub mod workspace;
#[cfg(all(test, windows))]
mod workspace_real;

/// Wait for the first hello after a distro is turned on: its virtual machine may have to boot.
pub const COLD_HELLO: Duration = Duration::from_secs(30);
/// Wait for a hello once this distro has answered before.
pub const WARM_HELLO: Duration = Duration::from_secs(10);
/// The first wait before starting again; doubled after each failure in a row.
pub const BACKOFF_FIRST: Duration = Duration::from_millis(500);
pub const BACKOFF_MAX: Duration = Duration::from_secs(10);
/// Failures in a row after which the app stops trying and waits for the user's Retry.
pub const MAX_FAILURES: u32 = 5;
/// A connection that lasted this long was a working one: failures before it are forgotten.
pub const STABLE: Duration = Duration::from_secs(30);

/// What the bridge said it is.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Versions {
    /// Its bridge protocol and the hook protocol of the hook beside it.
    pub bridge: u32,
    pub hook: u32,
    /// Its build, for people.
    pub build: String,
}

impl Versions {
    fn of(hello: &Hello) -> Self {
        Self {
            bridge: hello.bridge,
            hook: hello.hook,
            build: hello.build.clone(),
        }
    }
}

/// The step that failed.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Failure {
    /// `wsl.exe` could not be started.
    Spawn,
    /// It started and no bridge said hello.
    NoHello(NoHello),
    /// The bridge could bind no socket: no hook could reach it.
    NoSocket,
    /// The bridge speaks another protocol, also after the app replaced it.
    Version,
    /// The app's bridge and hook could not be copied over the distro's.
    Update,
    /// A working stream ended or went silent.
    Ended(End),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Reason {
    /// The user turned the machine off, or the app is closing.
    Off,
    /// [`MAX_FAILURES`] in a row, the last one at this step: waits for Retry.
    Failed(Failure),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum State {
    /// Turned on, and the bridge and the hook are not in the distro yet: nothing is started.
    NotInstalled,
    /// `wsl.exe` is starting the bridge; no hello yet. `attempt` counts from 1.
    Starting { attempt: u32 },
    /// The bridge said hello in the app's own protocol: everything runs.
    Connected {
        since: Instant,
        versions: Versions,
        user: String,
        home: String,
        sockets: Vec<String>,
    },
    /// The bridge or its hook is of another version. `relaying`: the two still have a protocol
    /// in common, so its hooks are relayed meanwhile and nothing else runs.
    VersionMismatch { versions: Versions, relaying: bool },
    /// A start failed; the next one is at `until`.
    BackingOff {
        attempt: u32,
        until: Instant,
        after: Failure,
    },
    /// Nothing runs and nothing will by itself.
    Stopped { reason: Reason },
}

/// What happened.
#[derive(Clone, Debug, PartialEq)]
pub enum Input {
    /// The user turned the machine on, or the app started with it on. `installed`: whether the
    /// bridge and the hook are already in the distro.
    Enable {
        installed: bool,
    },
    /// The start found the distro without the bridge or the hook (it was created again, or
    /// never held them): nothing runs until the copy the user clicks for.
    Missing,
    /// The app's bridge and hook were copied into the distro ([`Action::Install`], or the first
    /// copy the user clicked for).
    Installed,
    InstallFailed,
    /// The user turned the machine off, or the app is closing.
    Disable,
    SpawnFailed,
    /// A bridge said hello and was welcomed.
    Hello {
        hello: Box<Hello>,
        agreement: Agreement,
    },
    /// A bridge said hello and there is no protocol in common: nothing was sent to it.
    Incompatible {
        hello: Box<Hello>,
    },
    NoHello(NoHello),
    /// The stream of a welcomed bridge ended.
    Ended(End),
    /// The time of an [`Action::Wake`] came.
    Tick,
    /// The user's Retry on a machine that failed.
    Retry,
}

/// What the app does next, in order.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Action {
    /// Start `wsl.exe` with the bridge and wait this long for its hello.
    Spawn { hello_wait: Duration },
    /// End the `wsl.exe` child and drop its stream. The bridge stops when its input closes.
    Kill,
    /// Send [`Input::Tick`] at this time.
    Wake { at: Instant },
    /// Copy the app's own bridge and hook over the distro's, then send [`Input::Installed`] or
    /// [`Input::InstallFailed`]. No click: the user consented when they turned the distro on (Q6).
    Install,
    /// The hooks of this machine can no longer be heard: retire its sessions as processes that
    /// are gone and end its waiting cards (their connections already closed with the stream).
    ForgetSessions,
}

/// One distro's bridge.
#[derive(Clone, Debug)]
pub struct Supervisor {
    state: State,
    /// Failures in a row.
    failures: u32,
    /// A hello came since the machine was turned on: the distro is up, a start is quick.
    answered: bool,
    /// The app already replaced the distro's binaries for the mismatch it is in.
    updated: bool,
    /// The build of the pair the app carries: a bridge that reports another is replaced, also
    /// when it speaks the same protocol. None: only the protocols are compared.
    build: Option<String>,
}

impl Default for Supervisor {
    fn default() -> Self {
        Self {
            state: State::Stopped { reason: Reason::Off },
            failures: 0,
            answered: false,
            updated: false,
            build: None,
        }
    }
}

/// The wait before the start that follows `failures` failures in a row.
pub fn backoff(failures: u32) -> Duration {
    let doubled =
        BACKOFF_FIRST.saturating_mul(1u32.checked_shl(failures.saturating_sub(1)).unwrap_or(u32::MAX));
    doubled.min(BACKOFF_MAX)
}

impl Supervisor {
    /// A supervisor whose distro should run the pair of this build.
    pub fn expecting(build: &str) -> Self {
        Self {
            build: Some(build.to_owned()),
            ..Self::default()
        }
    }

    pub fn state(&self) -> &State {
        &self.state
    }

    /// Whether a `wsl.exe` child of this machine is alive.
    fn running(&self) -> bool {
        match self.state {
            State::Starting { .. } | State::Connected { .. } => true,
            State::VersionMismatch { relaying, .. } => relaying,
            State::NotInstalled | State::BackingOff { .. } | State::Stopped { .. } => false,
        }
    }

    /// Whether hooks of this machine are being heard, so sessions of it may be on screen.
    fn relaying(&self) -> bool {
        matches!(
            self.state,
            State::Connected { .. } | State::VersionMismatch { relaying: true, .. }
        )
    }

    /// What `input` at `now` changes. An input that does not fit the state (a late end of a
    /// stream already given up on) changes nothing.
    pub fn step(&mut self, input: Input, now: Instant) -> Vec<Action> {
        match (input, self.state.clone()) {
            (Input::Disable, _) => {
                let actions = self.leave();
                self.state = State::Stopped { reason: Reason::Off };
                self.failures = 0;
                self.answered = false;
                self.updated = false;
                actions
            }
            (Input::Enable { installed }, State::Stopped { .. } | State::NotInstalled) => {
                self.failures = 0;
                if installed {
                    self.start()
                } else {
                    self.state = State::NotInstalled;
                    Vec::new()
                }
            }
            (Input::Missing, State::Starting { .. }) => {
                self.state = State::NotInstalled;
                Vec::new()
            }
            (Input::Installed, State::NotInstalled) => self.start(),
            (Input::Installed, State::VersionMismatch { .. }) => {
                // The old bridge goes, the new one starts.
                let mut actions = self.leave();
                actions.extend(self.start());
                actions
            }
            (Input::InstallFailed, State::VersionMismatch { relaying: false, .. }) => {
                self.state = State::Stopped {
                    reason: Reason::Failed(Failure::Update),
                };
                Vec::new()
            }
            (
                Input::Retry,
                State::Stopped {
                    reason: Reason::Failed(_),
                },
            ) => {
                self.failures = 0;
                self.updated = false;
                self.start()
            }
            (Input::SpawnFailed, State::Starting { .. }) => self.fail(Failure::Spawn, now),
            (Input::NoHello(why), State::Starting { .. }) => {
                let mut actions = vec![Action::Kill];
                actions.extend(self.fail(Failure::NoHello(why), now));
                actions
            }
            (Input::Hello { hello, agreement }, State::Starting { .. }) => {
                self.answered = true;
                self.hello(&hello, agreement, now)
            }
            (Input::Incompatible { hello }, State::Starting { .. }) => {
                self.answered = true;
                let mut actions = vec![Action::Kill];
                if self.updated {
                    // Replaced once already, and still no protocol in common: not a loop.
                    self.state = State::Stopped {
                        reason: Reason::Failed(Failure::Version),
                    };
                } else {
                    self.updated = true;
                    self.state = State::VersionMismatch {
                        versions: Versions::of(&hello),
                        relaying: false,
                    };
                    actions.push(Action::Install);
                }
                actions
            }
            (Input::Ended(End::AppClosing), _) if self.running() => {
                let actions = self.leave();
                self.state = State::Stopped { reason: Reason::Off };
                actions
            }
            (Input::Ended(end), State::Connected { since, .. }) => {
                if now.saturating_duration_since(since) >= STABLE {
                    self.failures = 0;
                }
                let mut actions = self.leave();
                actions.extend(self.fail(Failure::Ended(end), now));
                actions
            }
            (Input::Ended(end), State::VersionMismatch { relaying: true, .. }) => {
                let mut actions = self.leave();
                actions.extend(self.fail(Failure::Ended(end), now));
                actions
            }
            (Input::Tick, State::BackingOff { until, .. }) => {
                if now >= until {
                    self.start()
                } else {
                    vec![Action::Wake { at: until }]
                }
            }
            _ => Vec::new(),
        }
    }

    /// A welcomed bridge.
    fn hello(&mut self, hello: &Hello, agreement: Agreement, now: Instant) -> Vec<Action> {
        // A bridge no hook can reach is of no use, whatever it speaks.
        if hello.sockets.is_empty() {
            let mut actions = vec![Action::Kill];
            actions.extend(self.fail(Failure::NoSocket, now));
            return actions;
        }
        let versions = Versions::of(hello);
        let same_build = self.build.as_deref().is_none_or(|build| build == hello.build);
        let fits = matches!(agreement, Agreement::Full { .. }) && hello.hook_matches();
        // The same protocols from another build, once the app's own pair was copied over it: the
        // pair the app carries is what it is (a development folder of another version). It
        // works, and copying again would loop.
        if fits && (same_build || self.updated) {
            if same_build {
                self.updated = false;
            }
            self.state = State::Connected {
                since: now,
                versions,
                user: hello.user.clone(),
                home: hello.home.clone(),
                sockets: hello.sockets.clone(),
            };
            return Vec::new();
        }
        // Another bridge protocol, the same with a hook of another, or another build: the two
        // binaries are replaced together. Its hooks are relayed meanwhile.
        self.state = State::VersionMismatch {
            versions,
            relaying: true,
        };
        if std::mem::replace(&mut self.updated, true) {
            Vec::new()
        } else {
            vec![Action::Install]
        }
    }

    fn start(&mut self) -> Vec<Action> {
        self.state = State::Starting {
            attempt: self.failures + 1,
        };
        let hello_wait = if self.answered { WARM_HELLO } else { COLD_HELLO };
        vec![Action::Spawn { hello_wait }]
    }

    /// One more failure: wait and start again, or stop for good at [`MAX_FAILURES`].
    fn fail(&mut self, failure: Failure, now: Instant) -> Vec<Action> {
        self.failures += 1;
        if self.failures >= MAX_FAILURES {
            self.state = State::Stopped {
                reason: Reason::Failed(failure),
            };
            return Vec::new();
        }
        let until = now + backoff(self.failures);
        self.state = State::BackingOff {
            attempt: self.failures,
            until,
            after: failure,
        };
        vec![Action::Wake { at: until }]
    }

    /// What ends with the state being left: the child if one runs, the sessions if any was heard.
    fn leave(&self) -> Vec<Action> {
        let mut actions = Vec::new();
        if self.running() {
            actions.push(Action::Kill);
        }
        if self.relaying() {
            actions.push(Action::ForgetSessions);
        }
        actions
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use vults_protocol::bridge::{self as wire, Behind};

    fn hello() -> Box<Hello> {
        Box::new(Hello {
            magic: wire::MAGIC.into(),
            bridge: wire::VERSION,
            min: wire::MIN_VERSION,
            hook: vults_protocol::VERSION,
            build: "0.1.9".into(),
            user: "ana".into(),
            home: "/home/ana".into(),
            sockets: vec!["/run/user/1000/vults.sock".into()],
            ..Hello::default()
        })
    }

    fn full() -> Input {
        Input::Hello {
            hello: hello(),
            agreement: Agreement::Full { speak: wire::VERSION },
        }
    }

    fn older() -> Input {
        let mut hello = hello();
        hello.bridge = wire::VERSION + 1;
        Input::Hello {
            hello,
            agreement: Agreement::HookOnly {
                speak: wire::VERSION,
                behind: Behind::App,
            },
        }
    }

    fn spawn(wait: Duration) -> Vec<Action> {
        vec![Action::Spawn { hello_wait: wait }]
    }

    /// A supervisor turned on with its binaries in place, and the time it was.
    fn started() -> (Supervisor, Instant) {
        let now = Instant::now();
        let mut s = Supervisor::default();
        assert_eq!(s.step(Input::Enable { installed: true }, now), spawn(COLD_HELLO));
        (s, now)
    }

    #[test]
    fn off_until_turned_on_then_started_and_connected_with_its_versions() {
        let now = Instant::now();
        let mut s = Supervisor::default();
        assert_eq!(s.state(), &State::Stopped { reason: Reason::Off });
        // Nothing starts by itself.
        assert!(s.step(Input::Tick, now).is_empty());
        assert!(s.step(Input::Retry, now).is_empty());
        assert_eq!(s.step(Input::Enable { installed: true }, now), spawn(COLD_HELLO));
        assert_eq!(s.state(), &State::Starting { attempt: 1 });
        assert!(s.step(full(), now).is_empty());
        assert_eq!(
            s.state(),
            &State::Connected {
                since: now,
                versions: Versions {
                    bridge: wire::VERSION,
                    hook: vults_protocol::VERSION,
                    build: "0.1.9".into()
                },
                user: "ana".into(),
                home: "/home/ana".into(),
                sockets: vec!["/run/user/1000/vults.sock".into()],
            }
        );
    }

    #[test]
    fn a_start_that_finds_the_binaries_gone_waits_for_the_copy() {
        // Turned on in an earlier run; the distro was created again since.
        let (mut s, now) = started();
        assert!(s.step(Input::Missing, now).is_empty());
        assert_eq!(s.state(), &State::NotInstalled);
        // Nothing runs by itself: no retry, no copy without the click.
        assert!(s.step(Input::Tick, now + BACKOFF_MAX).is_empty());
        assert_eq!(s.step(Input::Installed, now), spawn(COLD_HELLO));
        // Only a start can find them missing.
        s.step(full(), now);
        assert!(s.step(Input::Missing, now).is_empty());
        assert!(matches!(s.state(), State::Connected { .. }));
    }

    #[test]
    fn a_bridge_of_another_build_is_replaced_once_with_no_click_and_then_left_alone() {
        let now = Instant::now();
        let mut s = Supervisor::expecting("0.2.0");
        s.step(Input::Enable { installed: true }, now);
        // The same protocols, an older build: relayed, and replaced.
        assert_eq!(s.step(full(), now), [Action::Install]);
        assert_eq!(
            s.state(),
            &State::VersionMismatch {
                versions: Versions {
                    bridge: wire::VERSION,
                    hook: vults_protocol::VERSION,
                    build: "0.1.9".into()
                },
                relaying: true
            }
        );
        // Copied: the old bridge goes with its sessions, the new one starts.
        assert_eq!(
            s.step(Input::Installed, now),
            [
                Action::Kill,
                Action::ForgetSessions,
                Action::Spawn {
                    hello_wait: WARM_HELLO
                }
            ]
        );
        // The app's build answers: connected, and a later mismatch would be replaced again.
        let mut new = hello();
        new.build = "0.2.0".into();
        let new = Input::Hello {
            hello: new,
            agreement: Agreement::Full { speak: wire::VERSION },
        };
        assert!(s.step(new, now).is_empty());
        assert!(matches!(s.state(), State::Connected { .. }));

        // A pair the app carries that is itself of another build (a development folder): after
        // the one copy the same build answers again. It works, so it runs; never a loop.
        let mut s = Supervisor::expecting("0.2.0");
        s.step(Input::Enable { installed: true }, now);
        assert_eq!(s.step(full(), now), [Action::Install]);
        s.step(Input::Installed, now);
        assert!(s.step(full(), now).is_empty());
        assert!(
            matches!(s.state(), State::Connected { versions, .. } if versions.build == "0.1.9"),
            "{:?}",
            s.state()
        );
        // With no build to expect, only the protocols count.
        let (mut s, now) = started();
        assert!(s.step(full(), now).is_empty());
        assert!(matches!(s.state(), State::Connected { .. }));
    }

    #[test]
    fn nothing_is_started_in_a_distro_without_the_binaries() {
        let now = Instant::now();
        let mut s = Supervisor::default();
        assert!(s.step(Input::Enable { installed: false }, now).is_empty());
        assert_eq!(s.state(), &State::NotInstalled);
        assert!(s.step(Input::Tick, now).is_empty());
        assert!(s.step(Input::InstallFailed, now).is_empty());
        assert_eq!(s.state(), &State::NotInstalled);
        assert_eq!(s.step(Input::Installed, now), spawn(COLD_HELLO));
        assert_eq!(s.state(), &State::Starting { attempt: 1 });
    }

    #[test]
    fn the_backoff_doubles_from_half_a_second_and_never_passes_ten() {
        let waits: Vec<u128> = (1..=7).map(|n| backoff(n).as_millis()).collect();
        assert_eq!(waits, [500, 1000, 2000, 4000, 8000, 10_000, 10_000]);
        assert_eq!(backoff(0), BACKOFF_FIRST);
        assert_eq!(backoff(u32::MAX), BACKOFF_MAX);
    }

    #[test]
    fn failed_starts_back_off_then_stop_and_wait_for_retry() {
        let (mut s, mut now) = started();
        for failure in 1..MAX_FAILURES {
            let until = now + backoff(failure);
            assert_eq!(s.step(Input::SpawnFailed, now), [Action::Wake { at: until }]);
            assert_eq!(
                s.state(),
                &State::BackingOff {
                    attempt: failure,
                    until,
                    after: Failure::Spawn
                }
            );
            // A tick before its time starts nothing and asks for the right one.
            let early = now + backoff(failure) / 2;
            assert_eq!(s.step(Input::Tick, early), [Action::Wake { at: until }]);
            now = until;
            // The distro never answered: each start may still be a cold one.
            assert_eq!(s.step(Input::Tick, now), spawn(COLD_HELLO));
            assert_eq!(s.state(), &State::Starting { attempt: failure + 1 });
        }
        // The fifth in a row: no more by itself.
        assert!(s.step(Input::SpawnFailed, now).is_empty());
        let failed = State::Stopped {
            reason: Reason::Failed(Failure::Spawn),
        };
        assert_eq!(s.state(), &failed);
        assert!(s.step(Input::Tick, now + BACKOFF_MAX).is_empty());
        assert_eq!(s.state(), &failed);
        // Retry starts over, with a clean count.
        assert_eq!(s.step(Input::Retry, now), spawn(COLD_HELLO));
        assert_eq!(s.state(), &State::Starting { attempt: 1 });
        assert_eq!(
            s.step(Input::SpawnFailed, now),
            [Action::Wake {
                at: now + BACKOFF_FIRST
            }]
        );
    }

    #[test]
    fn no_hello_ends_the_child_and_says_why() {
        let (mut s, now) = started();
        assert_eq!(
            s.step(Input::NoHello(NoHello::TimedOut), now),
            [
                Action::Kill,
                Action::Wake {
                    at: now + BACKOFF_FIRST
                }
            ]
        );
        assert!(matches!(
            s.state(),
            State::BackingOff {
                after: Failure::NoHello(NoHello::TimedOut),
                ..
            }
        ));
    }

    #[test]
    fn the_first_hello_may_take_a_boot_and_later_ones_may_not() {
        let (mut s, now) = started();
        s.step(full(), now);
        // The stream ends; the next start is of a distro known to be up.
        let actions = s.step(Input::Ended(End::Closed), now);
        assert_eq!(actions[0], Action::Kill);
        let later = now + BACKOFF_FIRST;
        assert_eq!(s.step(Input::Tick, later), spawn(WARM_HELLO));
        // Turned off and on again: cold again.
        s.step(Input::Disable, later);
        assert_eq!(
            s.step(Input::Enable { installed: true }, later),
            spawn(COLD_HELLO)
        );
    }

    #[test]
    fn a_stream_that_ends_takes_the_machines_sessions_and_starts_again() {
        for end in [End::Closed, End::Silent, End::WriteFailed] {
            let (mut s, now) = started();
            s.step(full(), now);
            let at = now + Duration::from_secs(5);
            assert_eq!(
                s.step(Input::Ended(end), at),
                [
                    Action::Kill,
                    Action::ForgetSessions,
                    Action::Wake {
                        at: at + BACKOFF_FIRST
                    }
                ]
            );
            assert_eq!(
                s.state(),
                &State::BackingOff {
                    attempt: 1,
                    until: at + BACKOFF_FIRST,
                    after: Failure::Ended(end)
                }
            );
        }
    }

    #[test]
    fn short_connections_count_as_failures_and_a_long_one_clears_them() {
        let (mut s, mut now) = started();
        // A bridge that says hello and dies at once, again and again, is given up on.
        for _ in 1..MAX_FAILURES {
            s.step(full(), now);
            now += Duration::from_secs(1);
            s.step(Input::Ended(End::Closed), now);
            now += BACKOFF_MAX;
            s.step(Input::Tick, now);
        }
        s.step(full(), now);
        s.step(Input::Ended(End::Closed), now);
        assert_eq!(
            s.state(),
            &State::Stopped {
                reason: Reason::Failed(Failure::Ended(End::Closed))
            }
        );

        // One that worked for a while starts from the first wait again.
        let (mut s, mut now) = started();
        for _ in 0..3 {
            s.step(full(), now);
            now += Duration::from_secs(1);
            s.step(Input::Ended(End::Closed), now);
            now += BACKOFF_MAX;
            s.step(Input::Tick, now);
        }
        s.step(full(), now);
        now += STABLE;
        let actions = s.step(Input::Ended(End::Closed), now);
        assert_eq!(
            actions.last(),
            Some(&Action::Wake {
                at: now + BACKOFF_FIRST
            })
        );
        assert!(matches!(s.state(), State::BackingOff { attempt: 1, .. }));
    }

    #[test]
    fn a_bridge_of_another_version_relays_while_the_app_replaces_it_once() {
        let (mut s, now) = started();
        // Still a protocol in common: relayed, and replaced without a click.
        assert_eq!(s.step(older(), now), [Action::Install]);
        assert!(matches!(s.state(), State::VersionMismatch { relaying: true, .. }));
        // Copied: the old one goes, with what was heard through it, and the new one starts.
        assert_eq!(
            s.step(Input::Installed, now),
            [
                Action::Kill,
                Action::ForgetSessions,
                Action::Spawn {
                    hello_wait: WARM_HELLO
                }
            ]
        );
        assert!(s.step(full(), now).is_empty());
        assert!(matches!(s.state(), State::Connected { .. }));

        // Still another version after the copy: it keeps relaying and is not copied again.
        let (mut s, now) = started();
        s.step(older(), now);
        s.step(Input::Installed, now);
        assert!(s.step(older(), now).is_empty());
        assert!(matches!(s.state(), State::VersionMismatch { relaying: true, .. }));
        // The copy failing leaves a relaying bridge as it is.
        let (mut s, now) = started();
        s.step(older(), now);
        assert!(s.step(Input::InstallFailed, now).is_empty());
        assert!(matches!(s.state(), State::VersionMismatch { relaying: true, .. }));
        // And when its stream ends, its sessions go and it is started again.
        assert_eq!(
            s.step(Input::Ended(End::Closed), now),
            [
                Action::Kill,
                Action::ForgetSessions,
                Action::Wake {
                    at: now + BACKOFF_FIRST
                }
            ]
        );
    }

    #[test]
    fn the_same_bridge_protocol_with_a_hook_of_another_is_a_mismatch_too() {
        let (mut s, now) = started();
        let mut hello = hello();
        hello.hook = vults_protocol::VERSION - 1;
        let input = Input::Hello {
            hello,
            agreement: Agreement::Full { speak: wire::VERSION },
        };
        assert_eq!(s.step(input, now), [Action::Install]);
        assert_eq!(
            s.state(),
            &State::VersionMismatch {
                versions: Versions {
                    bridge: wire::VERSION,
                    hook: vults_protocol::VERSION - 1,
                    build: "0.1.9".into()
                },
                relaying: true
            }
        );
    }

    #[test]
    fn a_bridge_with_no_protocol_in_common_is_ended_replaced_and_never_looped_on() {
        let incompatible = || {
            let mut hello = hello();
            hello.bridge = wire::VERSION + 3;
            hello.min = wire::VERSION + 2;
            Input::Incompatible { hello }
        };
        let (mut s, now) = started();
        assert_eq!(s.step(incompatible(), now), [Action::Kill, Action::Install]);
        assert!(matches!(
            s.state(),
            State::VersionMismatch {
                relaying: false,
                versions: Versions { bridge, .. }
            } if *bridge == wire::VERSION + 3
        ));
        // Nothing runs, so there is nothing to end: the new one just starts.
        assert_eq!(s.step(Input::Installed, now), spawn(WARM_HELLO));
        // The same answer from what was just copied: stop, do not copy forever.
        assert_eq!(s.step(incompatible(), now), [Action::Kill]);
        assert_eq!(
            s.state(),
            &State::Stopped {
                reason: Reason::Failed(Failure::Version)
            }
        );
        // Retry may copy again.
        s.step(Input::Retry, now);
        assert_eq!(s.step(incompatible(), now), [Action::Kill, Action::Install]);
        // A copy that fails with nothing relaying is the end of the road.
        assert!(s.step(Input::InstallFailed, now).is_empty());
        assert_eq!(
            s.state(),
            &State::Stopped {
                reason: Reason::Failed(Failure::Update)
            }
        );
    }

    #[test]
    fn a_bridge_that_bound_no_socket_is_ended_and_tried_again() {
        let (mut s, now) = started();
        let mut hello = hello();
        hello.sockets.clear();
        hello.busy = vec!["/run/user/1000/vults.sock".into()];
        let input = Input::Hello {
            hello,
            agreement: Agreement::Full { speak: wire::VERSION },
        };
        assert_eq!(
            s.step(input, now),
            [
                Action::Kill,
                Action::Wake {
                    at: now + BACKOFF_FIRST
                }
            ]
        );
        assert!(matches!(
            s.state(),
            State::BackingOff {
                after: Failure::NoSocket,
                ..
            }
        ));
    }

    #[test]
    fn turning_it_off_ends_whatever_runs_from_any_state() {
        let off = State::Stopped { reason: Reason::Off };
        // Starting: a child, no session yet.
        let (mut s, now) = started();
        assert_eq!(s.step(Input::Disable, now), [Action::Kill]);
        assert_eq!(s.state(), &off);
        // Connected: the child and its sessions.
        let (mut s, now) = started();
        s.step(full(), now);
        assert_eq!(
            s.step(Input::Disable, now),
            [Action::Kill, Action::ForgetSessions]
        );
        assert_eq!(s.state(), &off);
        // What the ended child still reports changes nothing.
        assert!(s.step(Input::Ended(End::Closed), now).is_empty());
        assert!(s.step(full(), now).is_empty());
        assert!(s.step(Input::NoHello(NoHello::Ended), now).is_empty());
        assert!(s.step(Input::Tick, now).is_empty());
        assert_eq!(s.state(), &off);
        // Relaying with another version.
        let (mut s, now) = started();
        s.step(older(), now);
        assert_eq!(
            s.step(Input::Disable, now),
            [Action::Kill, Action::ForgetSessions]
        );
        // Backing off: nothing runs, and the wake that comes later starts nothing.
        let (mut s, now) = started();
        s.step(Input::SpawnFailed, now);
        assert!(s.step(Input::Disable, now).is_empty());
        assert!(s.step(Input::Tick, now + BACKOFF_MAX).is_empty());
        assert_eq!(s.state(), &off);
        // Not installed, and failed.
        let mut s = Supervisor::default();
        s.step(Input::Enable { installed: false }, now);
        assert!(s.step(Input::Disable, now).is_empty());
        assert_eq!(s.state(), &off);
    }

    #[test]
    fn the_app_closing_is_not_a_failure() {
        let (mut s, now) = started();
        s.step(full(), now);
        assert_eq!(
            s.step(Input::Ended(End::AppClosing), now),
            [Action::Kill, Action::ForgetSessions]
        );
        assert_eq!(s.state(), &State::Stopped { reason: Reason::Off });
    }

    #[test]
    fn turning_it_on_twice_starts_one_bridge() {
        let (mut s, now) = started();
        assert!(s.step(Input::Enable { installed: true }, now).is_empty());
        s.step(full(), now);
        assert!(s.step(Input::Enable { installed: true }, now).is_empty());
        assert!(matches!(s.state(), State::Connected { .. }));
    }
}
