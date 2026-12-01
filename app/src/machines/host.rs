//! What drives the supervisors: one per distro turned on in Settings → Machines while the Lab
//! `wsl` is on (docs/dev/wsl.md, A6). It turns each [`Action`] into the real thing through a
//! [`World`] (the bridge's process, the copy, the core's sessions), feeds back what happened as
//! an [`Input`], keeps the time of each backoff, and says every change of state.
//!
//! One task owns every supervisor, so nothing here is locked while a process runs. The `World`
//! is the only part that touches `wsl.exe`, which is what the tests replace.

use std::collections::{BTreeMap, BTreeSet};
use std::pin::Pin;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tokio::sync::{mpsc, oneshot};
use tokio::task::JoinHandle;
use vults_protocol::MachineId;

use super::{Action, Input, Reason, State, Supervisor};

/// Who an input comes from.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum From {
    /// The bridge started as this generation of its machine: one from an earlier start is late
    /// news of a process already given up on.
    Bridge(u64),
    Install,
}

#[derive(Debug)]
enum Cmd {
    /// The machines that should run now. `clicked`: the one the user just turned on or asked to
    /// install, whose first copy needs no second click.
    Sync {
        wanted: BTreeSet<MachineId>,
        clicked: Option<MachineId>,
    },
    Retry(MachineId),
    Report {
        machine: MachineId,
        from: From,
        input: Input,
    },
    /// The app is closing: every bridge's input is closed; answered when they have left.
    Close(std::sync::mpsc::SyncSender<()>),
}

/// How a task tells the host what happened to its machine.
#[derive(Clone, Debug)]
pub struct Reporter {
    machine: MachineId,
    from: From,
    tx: mpsc::UnboundedSender<Cmd>,
}

impl Reporter {
    pub fn send(&self, input: Input) {
        let _ = self.tx.send(Cmd::Report {
            machine: self.machine.clone(),
            from: self.from,
            input,
        });
    }
}

pub type Task = Pin<Box<dyn Future<Output = ()> + Send>>;

/// Everything the host does outside itself.
pub trait World: Send + 'static {
    /// The bridge of `machine`: finds it in the distro, starts it and serves it, reporting
    /// [`Input::Missing`], [`Input::SpawnFailed`], or what [`super::bridge::run`] reports. `stop`
    /// ends it with no report, closing the bridge's input.
    fn bridge(
        &mut self,
        machine: &MachineId,
        hello_wait: Duration,
        report: Reporter,
        stop: oneshot::Receiver<()>,
    ) -> Task;
    /// Copies the app's bridge and hook over the distro's, then reports [`Input::Installed`] or
    /// [`Input::InstallFailed`].
    fn install(&mut self, machine: &MachineId, report: Reporter) -> Task;
    /// The machine's hooks are no longer heard: the core retires its sessions and their cards.
    fn forget_sessions(&mut self, machine: &MachineId);
    /// A state changed.
    fn changed(&mut self, statuses: &BTreeMap<MachineId, Status>);
}

/// A machine as Settings shows it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Status {
    pub state: State,
    /// A copy is running.
    pub installing: bool,
    /// The last copy failed, and nothing has been tried since.
    pub install_failed: bool,
}

struct Slot {
    supervisor: Supervisor,
    /// Counts the bridges started for this machine.
    generation: u64,
    stop: Option<oneshot::Sender<()>>,
    task: Option<JoinHandle<()>>,
    wake: Option<std::time::Instant>,
    /// The user's click stands for the copy this start may find it needs.
    click: bool,
    installing: bool,
    install_failed: bool,
}

/// The app's handle on the host.
#[derive(Clone, Debug)]
pub struct Host {
    tx: mpsc::UnboundedSender<Cmd>,
    statuses: Arc<Mutex<BTreeMap<MachineId, Status>>>,
}

impl Host {
    /// The handle, and the task to spawn: it runs until every handle is dropped. `build` is the
    /// build of the pair the app carries.
    pub fn new(world: impl World, build: &str) -> (Self, impl Future<Output = ()> + Send) {
        let (tx, rx) = mpsc::unbounded_channel();
        let statuses = Arc::new(Mutex::new(BTreeMap::new()));
        let host = Self {
            tx: tx.clone(),
            statuses: statuses.clone(),
        };
        (host, run(world, build.to_owned(), rx, tx.downgrade(), statuses))
    }

    /// Exactly these machines run from now on; any other is stopped.
    pub fn sync(&self, wanted: BTreeSet<MachineId>, clicked: Option<MachineId>) {
        let _ = self.tx.send(Cmd::Sync { wanted, clicked });
    }

    pub fn retry(&self, machine: MachineId) {
        let _ = self.tx.send(Cmd::Retry(machine));
    }

    pub fn statuses(&self) -> BTreeMap<MachineId, Status> {
        self.statuses.lock().map(|s| s.clone()).unwrap_or_default()
    }

    /// Closes every bridge's input and waits, for `wait` at most, until they have left.
    pub fn close(&self, wait: Duration) {
        let (done, left) = std::sync::mpsc::sync_channel(1);
        if self.tx.send(Cmd::Close(done)).is_ok() {
            let _ = left.recv_timeout(wait);
        }
    }
}

async fn run(
    mut world: impl World,
    build: String,
    mut rx: mpsc::UnboundedReceiver<Cmd>,
    tx: mpsc::WeakUnboundedSender<Cmd>,
    statuses: Arc<Mutex<BTreeMap<MachineId, Status>>>,
) {
    let mut slots: BTreeMap<MachineId, Slot> = BTreeMap::new();
    // Bridges told to stop, until they have.
    let mut leaving: Vec<JoinHandle<()>> = Vec::new();
    loop {
        let wake = slots.values().filter_map(|slot| slot.wake).min();
        let cmd = tokio::select! {
            cmd = rx.recv() => match cmd {
                Some(cmd) => Some(cmd),
                // Every handle is gone.
                None => break,
            },
            () = async {
                match wake {
                    Some(at) => tokio::time::sleep_until(tokio::time::Instant::from_std(at)).await,
                    None => std::future::pending().await,
                }
            } => None,
        };
        // The supervisors' clock is the runtime's, so a test moves it.
        let now = tokio::time::Instant::now().into_std();
        let Some(tx) = tx.upgrade() else { break };
        let mut ctx = Ctx {
            world: &mut world,
            tx: &tx,
            leaving: &mut leaving,
            now,
        };
        match cmd {
            // A backoff ran out.
            None => {
                for (machine, slot) in &mut slots {
                    if slot.wake.is_some_and(|at| at <= now) {
                        slot.wake = None;
                        ctx.step(machine, slot, Input::Tick);
                    }
                }
            }
            Some(Cmd::Sync { wanted, clicked }) => {
                for (machine, slot) in &mut slots {
                    if !wanted.contains(machine) {
                        ctx.step(machine, slot, Input::Disable);
                    }
                }
                slots.retain(|machine, _| wanted.contains(machine));
                for machine in wanted {
                    let slot = slots.entry(machine.clone()).or_insert_with(|| Slot {
                        supervisor: Supervisor::expecting(&build),
                        generation: 0,
                        stop: None,
                        task: None,
                        wake: None,
                        click: false,
                        installing: false,
                        install_failed: false,
                    });
                    let clicked = clicked.as_ref() == Some(&machine);
                    slot.click |= clicked;
                    match slot.supervisor.state() {
                        // Whether the pair is in the distro is the start's first question.
                        State::Stopped { reason: Reason::Off } => {
                            ctx.step(&machine, slot, Input::Enable { installed: true })
                        }
                        State::NotInstalled if clicked && !slot.installing => ctx.install(&machine, slot),
                        State::Stopped {
                            reason: Reason::Failed(_),
                        } if clicked => ctx.step(&machine, slot, Input::Retry),
                        _ => {}
                    }
                }
            }
            Some(Cmd::Retry(machine)) => {
                if let Some(slot) = slots.get_mut(&machine) {
                    slot.install_failed = false;
                    if matches!(slot.supervisor.state(), State::NotInstalled) {
                        if !slot.installing {
                            ctx.install(&machine, slot);
                        }
                    } else {
                        ctx.step(&machine, slot, Input::Retry);
                    }
                }
            }
            Some(Cmd::Report { machine, from, input }) => {
                let Some(slot) = slots.get_mut(&machine) else {
                    continue;
                };
                match from {
                    From::Bridge(generation) if generation != slot.generation => continue,
                    From::Bridge(_) => {}
                    From::Install => {
                        slot.installing = false;
                        slot.install_failed = matches!(input, Input::InstallFailed);
                    }
                }
                let missing = matches!(input, Input::Missing);
                ctx.step(&machine, slot, input);
                // The click that turned the machine on is the consent for its first copy.
                if missing && matches!(slot.supervisor.state(), State::NotInstalled) && slot.click {
                    ctx.install(&machine, slot);
                }
            }
            Some(Cmd::Close(done)) => {
                for (machine, slot) in &mut slots {
                    ctx.step(machine, slot, Input::Disable);
                }
                slots.clear();
                for task in leaving.drain(..) {
                    let _ = tokio::time::timeout(super::bridge::CLOSE_GRACE * 2, task).await;
                }
                let _ = done.send(());
            }
        }
        leaving.retain(|task| !task.is_finished());
        let fresh: BTreeMap<MachineId, Status> = slots
            .iter()
            .map(|(machine, slot)| {
                let status = Status {
                    state: slot.supervisor.state().clone(),
                    installing: slot.installing,
                    install_failed: slot.install_failed,
                };
                (machine.clone(), status)
            })
            .collect();
        let changed = statuses.lock().is_ok_and(|mut kept| {
            let changed = *kept != fresh;
            *kept = fresh.clone();
            changed
        });
        if changed {
            world.changed(&fresh);
        }
    }
}

struct Ctx<'a, W> {
    world: &'a mut W,
    tx: &'a mpsc::UnboundedSender<Cmd>,
    leaving: &'a mut Vec<JoinHandle<()>>,
    now: std::time::Instant,
}

impl<W: World> Ctx<'_, W> {
    fn reporter(&self, machine: &MachineId, from: From) -> Reporter {
        Reporter {
            machine: machine.clone(),
            from,
            tx: self.tx.clone(),
        }
    }

    fn install(&mut self, machine: &MachineId, slot: &mut Slot) {
        slot.click = false;
        slot.installing = true;
        slot.install_failed = false;
        tokio::spawn(self.world.install(machine, self.reporter(machine, From::Install)));
    }

    /// One input to the machine's supervisor, and everything it asks for.
    fn step(&mut self, machine: &MachineId, slot: &mut Slot, input: Input) {
        if matches!(input, Input::Disable) {
            slot.wake = None;
        }
        for action in slot.supervisor.step(input, self.now) {
            match action {
                Action::Spawn { hello_wait } => {
                    slot.generation += 1;
                    let (stop, stopped) = oneshot::channel();
                    let report = self.reporter(machine, From::Bridge(slot.generation));
                    let task = tokio::spawn(self.world.bridge(machine, hello_wait, report, stopped));
                    // One that ended by itself left nothing to stop.
                    slot.stop = Some(stop);
                    slot.task = Some(task);
                }
                Action::Kill => {
                    // Whatever it still says is of a process given up on.
                    slot.generation += 1;
                    if let Some(stop) = slot.stop.take() {
                        let _ = stop.send(());
                    }
                    self.leaving.extend(slot.task.take());
                }
                Action::Wake { at } => slot.wake = Some(at),
                Action::Install => self.install(machine, slot),
                Action::ForgetSessions => self.world.forget_sessions(machine),
            }
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use std::time::Duration;

    use vults_ipc::bridge::End;
    use vults_protocol::bridge::{self as wire, Agreement, Hello};

    use super::*;
    use crate::machines::{BACKOFF_FIRST, COLD_HELLO, Failure, WARM_HELLO};

    #[derive(Clone, Debug, PartialEq)]
    enum Did {
        Bridge(String, Duration),
        Stopped(String),
        Install(String),
        Forgot(String),
    }

    #[derive(Clone, Default)]
    struct Fake {
        did: Arc<Mutex<Vec<Did>>>,
        /// The reporter of each machine's last bridge and last copy.
        bridges: Arc<Mutex<BTreeMap<MachineId, Reporter>>>,
        installs: Arc<Mutex<BTreeMap<MachineId, Reporter>>>,
        changes: Arc<Mutex<usize>>,
    }

    impl Fake {
        fn did(&self) -> Vec<Did> {
            std::mem::take(&mut self.did.lock().unwrap())
        }

        fn bridge(&self, machine: &MachineId) -> Reporter {
            self.bridges.lock().unwrap().get(machine).unwrap().clone()
        }

        fn copy(&self, machine: &MachineId) -> Reporter {
            self.installs.lock().unwrap().get(machine).unwrap().clone()
        }
    }

    impl World for Fake {
        fn bridge(
            &mut self,
            machine: &MachineId,
            hello_wait: Duration,
            report: Reporter,
            stop: oneshot::Receiver<()>,
        ) -> Task {
            let name = machine.to_string();
            self.did
                .lock()
                .unwrap()
                .push(Did::Bridge(name.clone(), hello_wait));
            self.bridges.lock().unwrap().insert(machine.clone(), report);
            let did = self.did.clone();
            Box::pin(async move {
                // Only a stop ends it; a sender dropped is a bridge left to itself.
                if stop.await.is_ok() {
                    did.lock().unwrap().push(Did::Stopped(name));
                }
            })
        }

        fn install(&mut self, machine: &MachineId, report: Reporter) -> Task {
            self.did.lock().unwrap().push(Did::Install(machine.to_string()));
            self.installs.lock().unwrap().insert(machine.clone(), report);
            Box::pin(async {})
        }

        fn forget_sessions(&mut self, machine: &MachineId) {
            self.did.lock().unwrap().push(Did::Forgot(machine.to_string()));
        }

        fn changed(&mut self, _statuses: &BTreeMap<MachineId, Status>) {
            *self.changes.lock().unwrap() += 1;
        }
    }

    const BUILD: &str = "0.2.0";

    fn hello(build: &str) -> Input {
        Input::Hello {
            hello: Box::new(Hello {
                magic: wire::MAGIC.into(),
                bridge: wire::VERSION,
                min: wire::MIN_VERSION,
                hook: vults_protocol::VERSION,
                build: build.into(),
                user: "ana".into(),
                home: "/home/ana".into(),
                sockets: vec!["/run/user/1000/vults.sock".into()],
                ..Hello::default()
            }),
            agreement: Agreement::Full { speak: wire::VERSION },
        }
    }

    fn distro(name: &str) -> MachineId {
        MachineId::wsl(name).unwrap()
    }

    fn started() -> (Host, Fake) {
        let fake = Fake::default();
        let (host, task) = Host::new(fake.clone(), BUILD);
        tokio::spawn(task);
        (host, fake)
    }

    /// Lets the host take what was sent to it. The clock is paused: it moves a millisecond.
    async fn settle() {
        tokio::time::sleep(Duration::from_millis(1)).await;
    }

    fn state(host: &Host, machine: &MachineId) -> State {
        host.statuses().get(machine).unwrap().state.clone()
    }

    #[tokio::test(start_paused = true)]
    async fn a_machine_turned_on_gets_one_bridge_and_turned_off_loses_it_and_its_sessions() {
        let (host, world) = started();
        let (arch, ubuntu) = (distro("archlinux"), distro("Ubuntu"));
        // Nothing is wanted: nothing is started.
        host.sync(BTreeSet::new(), None);
        settle().await;
        assert!(world.did().is_empty() && host.statuses().is_empty());
        host.sync(BTreeSet::from([arch.clone(), ubuntu.clone()]), None);
        settle().await;
        assert_eq!(
            world.did(),
            [
                Did::Bridge("wsl:Ubuntu".into(), COLD_HELLO),
                Did::Bridge("wsl:archlinux".into(), COLD_HELLO)
            ]
        );
        assert_eq!(state(&host, &arch), State::Starting { attempt: 1 });
        world.bridge(&arch).send(hello(BUILD));
        settle().await;
        assert!(matches!(state(&host, &arch), State::Connected { .. }));
        // Asked again for the same machines: no second bridge.
        host.sync(BTreeSet::from([arch.clone(), ubuntu.clone()]), None);
        settle().await;
        assert!(world.did().is_empty());
        // One is turned off: its bridge is stopped and its sessions retire; the other stays.
        host.sync(BTreeSet::from([ubuntu.clone()]), None);
        settle().await;
        assert_eq!(
            world.did(),
            [
                Did::Forgot("wsl:archlinux".into()),
                Did::Stopped("wsl:archlinux".into())
            ]
        );
        assert_eq!(host.statuses().keys().collect::<Vec<_>>(), [&ubuntu]);
        // Late news of the stopped bridge changes nothing.
        world.bridge(&arch).send(Input::Ended(End::Closed));
        settle().await;
        assert!(world.did().is_empty());
        assert!(*world.changes.lock().unwrap() >= 3);
    }

    #[tokio::test(start_paused = true)]
    async fn a_bridge_that_goes_away_retires_its_sessions_and_is_started_again_after_its_backoff() {
        let (host, world) = started();
        let arch = distro("archlinux");
        host.sync(BTreeSet::from([arch.clone()]), None);
        settle().await;
        world.bridge(&arch).send(hello(BUILD));
        settle().await;
        world.did();
        let old = world.bridge(&arch);
        old.send(Input::Ended(End::Closed));
        settle().await;
        // The stop reaches the old task a moment after the sessions are let go.
        assert_eq!(
            world.did(),
            [
                Did::Forgot("wsl:archlinux".into()),
                Did::Stopped("wsl:archlinux".into())
            ]
        );
        assert!(matches!(
            state(&host, &arch),
            State::BackingOff {
                attempt: 1,
                after: Failure::Ended(End::Closed),
                ..
            }
        ));
        // Nothing before the backoff is over, then one start: the distro is known to be up.
        tokio::time::sleep(BACKOFF_FIRST / 2).await;
        assert!(world.did().is_empty());
        tokio::time::sleep(BACKOFF_FIRST).await;
        assert_eq!(world.did(), [Did::Bridge("wsl:archlinux".into(), WARM_HELLO)]);
        // What the old bridge still says is not this one's.
        old.send(Input::SpawnFailed);
        settle().await;
        assert_eq!(state(&host, &arch), State::Starting { attempt: 2 });
        // Five failures in a row: it stops, and Retry starts over.
        for _ in 0..4 {
            world.bridge(&arch).send(Input::SpawnFailed);
            tokio::time::sleep(Duration::from_secs(11)).await;
        }
        assert!(matches!(
            state(&host, &arch),
            State::Stopped {
                reason: Reason::Failed(Failure::Spawn)
            }
        ));
        world.did();
        tokio::time::sleep(Duration::from_secs(60)).await;
        assert!(world.did().is_empty(), "a failed machine waits for the user");
        host.retry(arch.clone());
        settle().await;
        assert_eq!(world.did(), [Did::Bridge("wsl:archlinux".into(), WARM_HELLO)]);
    }

    #[tokio::test(start_paused = true)]
    async fn a_bridge_of_another_build_is_copied_over_once_with_no_click() {
        let (host, world) = started();
        let arch = distro("archlinux");
        host.sync(BTreeSet::from([arch.clone()]), None);
        settle().await;
        world.did();
        world.bridge(&arch).send(hello("0.1.9"));
        settle().await;
        // Its hooks are relayed meanwhile; the copy starts by itself.
        assert_eq!(world.did(), [Did::Install("wsl:archlinux".into())]);
        let status = host.statuses()[&arch].clone();
        assert!(status.installing);
        assert!(matches!(
            status.state,
            State::VersionMismatch { relaying: true, .. }
        ));
        world.copy(&arch).send(Input::Installed);
        settle().await;
        let did = world.did();
        assert!(did.contains(&Did::Stopped("wsl:archlinux".into())), "{did:?}");
        assert!(did.contains(&Did::Forgot("wsl:archlinux".into())), "{did:?}");
        assert!(
            did.contains(&Did::Bridge("wsl:archlinux".into(), WARM_HELLO)),
            "{did:?}"
        );
        world.bridge(&arch).send(hello(BUILD));
        settle().await;
        assert!(matches!(state(&host, &arch), State::Connected { .. }));
        assert!(!host.statuses()[&arch].installing);
        assert!(world.did().is_empty(), "one copy, no loop");
    }

    #[tokio::test(start_paused = true)]
    async fn the_first_copy_waits_for_the_users_click() {
        let (host, world) = started();
        let arch = distro("archlinux");
        // Turned on in an earlier run (the app starting): the distro no longer holds the pair.
        host.sync(BTreeSet::from([arch.clone()]), None);
        settle().await;
        world.bridge(&arch).send(Input::Missing);
        settle().await;
        assert_eq!(world.did(), [Did::Bridge("wsl:archlinux".into(), COLD_HELLO)]);
        assert_eq!(state(&host, &arch), State::NotInstalled);
        tokio::time::sleep(Duration::from_secs(120)).await;
        assert!(world.did().is_empty(), "nothing is copied without a click");
        // The click in Settings: the copy, then the start.
        host.sync(BTreeSet::from([arch.clone()]), Some(arch.clone()));
        settle().await;
        assert_eq!(world.did(), [Did::Install("wsl:archlinux".into())]);
        assert!(host.statuses()[&arch].installing);
        // A copy that fails says so and starts nothing; Retry copies again.
        world.copy(&arch).send(Input::InstallFailed);
        settle().await;
        let status = host.statuses()[&arch].clone();
        assert_eq!(
            (status.state, status.installing, status.install_failed),
            (State::NotInstalled, false, true)
        );
        host.retry(arch.clone());
        settle().await;
        assert_eq!(world.did(), [Did::Install("wsl:archlinux".into())]);
        world.copy(&arch).send(Input::Installed);
        settle().await;
        assert_eq!(world.did(), [Did::Bridge("wsl:archlinux".into(), COLD_HELLO)]);
        assert!(!host.statuses()[&arch].install_failed);

        // Turned on by a click: the start that finds nothing there copies at once.
        let ubuntu = distro("Ubuntu");
        host.sync(
            BTreeSet::from([arch.clone(), ubuntu.clone()]),
            Some(ubuntu.clone()),
        );
        settle().await;
        world.did();
        world.bridge(&ubuntu).send(Input::Missing);
        settle().await;
        assert_eq!(world.did(), [Did::Install("wsl:Ubuntu".into())]);
        // The click was for that copy alone: a later start that finds it missing asks again.
        world.copy(&ubuntu).send(Input::Installed);
        settle().await;
        world.did();
        world.bridge(&ubuntu).send(Input::Missing);
        settle().await;
        assert!(world.did().is_empty());
        assert_eq!(state(&host, &ubuntu), State::NotInstalled);
    }

    #[tokio::test(start_paused = true)]
    async fn closing_the_app_closes_every_bridge_and_waits_for_them() {
        let (host, world) = started();
        let (arch, ubuntu) = (distro("archlinux"), distro("Ubuntu"));
        host.sync(BTreeSet::from([arch.clone(), ubuntu.clone()]), None);
        settle().await;
        world.bridge(&arch).send(hello(BUILD));
        settle().await;
        world.did();
        // `close` blocks its caller, as the app's exit does: off the runtime's threads.
        let closing = host.clone();
        let closed = tokio::task::spawn_blocking(move || closing.close(Duration::from_secs(5)));
        closed.await.unwrap();
        let did = world.did();
        // The connected one retires its sessions; both bridges were told to leave, and had.
        assert!(did.contains(&Did::Forgot("wsl:archlinux".into())), "{did:?}");
        assert!(!did.contains(&Did::Forgot("wsl:Ubuntu".into())), "{did:?}");
        assert!(did.contains(&Did::Stopped("wsl:archlinux".into())), "{did:?}");
        assert!(did.contains(&Did::Stopped("wsl:Ubuntu".into())), "{did:?}");
        assert!(host.statuses().is_empty());
    }
}
