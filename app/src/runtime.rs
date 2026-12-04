//! The one loop that owns the domain state. Hook connections, clicks and timers all become
//! messages to it; it runs `core::reduce`, executes the effects and pushes the view to the UI.

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Deserialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::mpsc;
use vults_core::{self as core, Effect, Input, Intent, RequestId, State, ViewModel};
use vults_ipc::{Endpoint, Incoming, ReplyHandle};
use vults_protocol::{Answer, Decision};

use crate::{ISLAND, NEST};

/// The last view, for a surface that (re)loads or opens after it was pushed: every page asks
/// for it on load (`current_view`).
#[derive(Debug, Default)]
pub struct LastView(Mutex<Option<ViewModel>>);

impl LastView {
    /// The last view, as every window got it.
    pub fn get(&self) -> Option<ViewModel> {
        self.0.lock().ok().and_then(|v| v.clone())
    }

    /// The screen is locked, by the last view.
    pub fn locked(&self) -> bool {
        self.0.lock().is_ok_and(|v| v.as_ref().is_some_and(|v| v.locked))
    }
}

/// Sends the view to every live surface and keeps it for the ones still to load (ADR 0006: one
/// view for every surface). One broadcast, not one emit per window: a page's `listen` hears
/// every target, so an emit per window would reach each page once per window.
pub fn publish_view<R: tauri::Runtime>(app: &AppHandle<R>, view: &ViewModel) {
    if let Ok(mut slot) = app.state::<LastView>().0.lock() {
        *slot = Some(view.clone());
    }
    let attention = view
        .sessions
        .iter()
        .map(|s| s.attention)
        .max()
        .unwrap_or(core::Attention::Quiet);
    crate::flight::record(
        crate::flight::Kind::State,
        "publish_view",
        format!(
            "sessions={} attention={attention:?} approval={}",
            view.sessions.len(),
            view.approval.is_some()
        ),
    );
    crate::mcp::keep_flock(view);
    let _ = app.emit("view", view);
}

#[derive(Debug)]
pub struct Inbox(mpsc::Sender<Msg>);

#[derive(Default)]
struct EarlyMetrics(HashMap<core::SessionKey, (Instant, vults_agents::metrics::Snapshot)>);

impl EarlyMetrics {
    fn remember(&mut self, key: core::SessionKey, report: vults_agents::metrics::Snapshot, now: Instant) {
        self.0
            .retain(|_, (at, _)| now.saturating_duration_since(*at) < Duration::from_secs(60));
        if self.0.len() < 128 || self.0.contains_key(&key) {
            self.0.insert(key, (now, report));
        }
    }

    fn take(&mut self, key: &core::SessionKey, now: Instant) -> Option<vults_agents::metrics::Snapshot> {
        let (at, report) = self.0.remove(key)?;
        (now.saturating_duration_since(at) < Duration::from_secs(60)).then_some(report)
    }
}

#[derive(Debug)]
enum Msg {
    RefreshMetrics,
    /// The app is quitting: running turns go into the history before it does.
    Closing(std::sync::mpsc::SyncSender<()>),
    /// The session whose terminal was in front when a turn ended (FF3), read off this loop.
    Watched(Option<core::SessionKey>),
    RequestGone {
        id: RequestId,
        reply: ReplyHandle,
    },
    MetricsRead(
        Vec<(
            core::SessionKey,
            Instant,
            Instant,
            Option<vults_agents::metrics::Snapshot>,
        )>,
        // Whether these are the sessions of WSL distros, read there by their bridges.
        bool,
    ),
    VoicePreview {
        text: String,
        replacements: Vec<(String, String)>,
        applications: Option<Vec<vults_platform::applications::Application>>,
        reply: tokio::sync::oneshot::Sender<crate::voice_commands::preview::Preview>,
    },
    #[cfg(target_os = "linux")]
    FlockCommand(crate::voice_commands::flock::Request),
    #[cfg(any(target_os = "linux", windows))]
    Question(crate::questions::Command),
    #[cfg(target_os = "linux")]
    RealtimeCommand(crate::realtime::routing::Request),
    #[cfg(any(target_os = "linux", windows))]
    VoiceCommand {
        text: String,
        ticket: crate::dictation::worker::Ticket,
        replacements: Vec<(String, String)>,
        applications: Option<Vec<vults_platform::applications::Application>>,
    },
    #[cfg(any(target_os = "linux", windows))]
    CancelVoiceCommands,
    #[cfg(any(target_os = "linux", windows))]
    DictationSessions {
        reply: std::sync::mpsc::SyncSender<Vec<(core::SessionKey, vults_protocol::Terminal)>>,
    },
    #[cfg(target_os = "linux")]
    DictationSafety {
        session: core::SessionKey,
        terminal: vults_protocol::Terminal,
        reply: std::sync::mpsc::SyncSender<core::DictationSafety>,
    },
    Rules(Vec<core::Rule>),
    /// Every project's choices, after *Forget this machine* removed one machine's.
    Projects(std::collections::BTreeMap<core::ProjectKey, core::ProjectPrefs>),
    /// A machine's bridge went away: its sessions and their cards go with it (`machines`).
    MachineGone(vults_core::MachineId),
    Policies(Vec<core::policies::Active>),
    Flock(core::flock::Flock),
    Outfit(core::looks::Outfit),
    Presence(core::Presence),
    Speech(core::speech::Speak),
    /// A full-screen app came to the front or left (Windows only: see `set_full_screen`).
    #[cfg_attr(not(windows), allow(dead_code))]
    FullScreen(bool),
    /// The last night's debrief, not told yet.
    Night {
        day: String,
        text: String,
    },
    Lang(core::i18n::Lang),
    Dnd(Option<Instant>),
    #[cfg_attr(not(target_os = "linux"), allow(dead_code))]
    Locked(bool),
    Project {
        machine: vults_protocol::MachineId,
        cwd: String,
        prefs: core::ProjectPrefs,
    },
    Hook(Incoming),
    /// An Antigravity request from a distro, back with its bridge's word on whether it is a card
    /// (`antigravity::gate_in_distro`): it is handled as it came, with that answer.
    AgyGated {
        incoming: Incoming,
        card: bool,
    },
    RunEnded(core::AgentUpdate),
    /// A specialist conversation's turn, from its chat's stream (`core::specialist`).
    Specialist(core::specialist::Run, core::specialist::Event),
    Connector(vults_connectors::Update),
    /// A paired phone's answer, its signature and key already checked (`phone`).
    Phone(vults_link::answer::Verified),
    User(Intent),
    Tick,
    /// Whether each watched session's process still runs; `true` for the sessions of distros,
    /// from what their bridges read.
    SessionProcesses(bool, Vec<crate::session_presence::Report>),
    #[cfg(windows)]
    WindowsTerminals(crate::windows_terminals::Report),
    /// `/continue` asks which sessions in a folder may be continued (W7); only the loop knows.
    Continuable {
        cwd: String,
        reply: tokio::sync::oneshot::Sender<Vec<core::handoff::Candidate>>,
    },
    /// A session's repository, read off the loop for the folder it was in (`Input::Repo`).
    Repo {
        session: core::SessionKey,
        cwd: String,
        repo: Option<core::Repo>,
    },
    /// A look at a session's folder, taken off the loop (`folder`): at its turn's start, or end.
    Folder {
        session: core::SessionKey,
        turn: u64,
        end: bool,
        look: Option<FolderLook>,
    },
    /// A distro did not answer for a session's repository: nothing changes but that the reading
    /// is over.
    RepoUnread(core::SessionKey),
    /// The files a distro's turn moved, as its bridge compared its two looks.
    FolderFiles {
        session: core::SessionKey,
        files: Vec<String>,
    },
    /// The project of a distro session's folder, as the distro translated it (`Input::Project`).
    ProjectAt {
        session: core::SessionKey,
        cwd: String,
        project: Option<core::ProjectKey>,
    },
    WorkspaceDiff {
        session: core::SessionKey,
        reply: tokio::sync::oneshot::Sender<Result<core::Diff, String>>,
    },
    /// The island asks for a step's whole diff; only the loop holds it.
    Diff {
        session: core::SessionKey,
        step: u32,
        reply: tokio::sync::oneshot::Sender<Option<core::Diff>>,
    },
}

/// How long a session's branch is trusted before its folder is read again on its next event: a
/// checkout shows up within it (a silent session's waits for its next event), and a session reads
/// its `.git` at most this often.
const REPO_FRESH: Duration = Duration::from_secs(60);

/// When a session's repository was last asked for, for which folder, and whether that reading is
/// still out.
type Readings = HashMap<core::SessionKey, (String, Instant, bool)>;

/// A look at a session's folder: this computer's is held here, a WSL distro's stays in its
/// bridge and is named by its number there (docs/dev/wsl.md, B13).
#[derive(Debug)]
pub enum FolderLook {
    Here(vults_workspace::Look),
    There(u64),
}

/// A session's turn being looked at: the two looks, as they come back.
#[derive(Default)]
struct FolderTurn {
    /// Which turn: a look that comes back for an older one is dropped.
    turn: u64,
    before: Option<FolderLook>,
    after: Option<FolderLook>,
}

/// The turns being looked at, and the sessions whose look is still out.
#[derive(Default)]
struct Folders {
    turns: HashMap<core::SessionKey, FolderTurn>,
    out: HashSet<core::SessionKey>,
    next: u64,
}

/// Takes a look at `cwd` off the loop, for the session's turn starting or ending. One look per
/// session at a time: a folder that hangs holds one blocking thread, not one per turn.
fn look_at_folder(
    app: &AppHandle,
    folders: &mut Folders,
    session: core::SessionKey,
    cwd: String,
    end: bool,
    tx: &mpsc::Sender<Msg>,
) {
    if folders.out.contains(&session) {
        return;
    }
    let turn = if end {
        // An end with no start looked at: nothing to compare.
        match folders.turns.get(&session) {
            Some(t) if t.before.is_some() => t.turn,
            _ => return,
        }
    } else {
        // A new turn replaces one whose end was never looked at (it had no repository then).
        folders.next += 1;
        let turn = folders.next;
        folders.turns.insert(
            session.clone(),
            FolderTurn {
                turn,
                ..FolderTurn::default()
            },
        );
        turn
    };
    folders.out.insert(session.clone());
    let tx = tx.clone();
    // A distro's folder is no path of this computer: its own bridge looks at it there, with the
    // distro's git, and keeps the look (docs/dev/wsl.md, B13).
    if !session.machine.is_local() {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let look = crate::machines::workspace::look(&app, &session.machine, &cwd)
                .await
                .map(FolderLook::There);
            let _ = tx
                .send(Msg::Folder {
                    session,
                    turn,
                    end,
                    look,
                })
                .await;
        });
        return;
    }
    tauri::async_runtime::spawn_blocking(move || {
        let look = vults_workspace::look(std::path::Path::new(&cwd)).map(FolderLook::Here);
        let _ = tx.blocking_send(Msg::Folder {
            session,
            turn,
            end,
            look,
        });
    });
}

/// Reads a session's repository off the loop on a new folder, session start or after [`REPO_FRESH`].
/// Never a second one while one is out: a folder
/// that hangs (a stuck network share) holds one blocking thread, not one per minute.
fn read_repo(
    app: &AppHandle,
    state: &core::State,
    repos: &mut Readings,
    key: core::SessionKey,
    now: Instant,
    tx: &mpsc::Sender<Msg>,
    session_started: bool,
) {
    // A session core forgot (it ended) is read anew if it comes back.
    let Some(cwd) = state.sessions.get(&key).and_then(|s| s.cwd.clone()) else {
        repos.remove(&key);
        return;
    };
    if repos.get(&key).is_some_and(|(at, when, out)| {
        *out || (!session_started && *at == cwd && now.duration_since(*when) < REPO_FRESH)
    }) {
        return;
    }
    repos.insert(key.clone(), (cwd.clone(), now, true));
    let tx = tx.clone();
    // A distro's `.git` is read in the distro, through its bridge (docs/dev/wsl.md, B12), and
    // the distro says whether the folder is one of this computer's (Q9).
    if !key.machine.is_local() {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            use crate::machines::workspace;
            // Only an answer changes the project: a distro that is silent for a moment must not
            // move a session back from its Windows project.
            if let Ok(project) = workspace::windows_project(&app, &key.machine, &cwd).await {
                let _ = tx
                    .send(Msg::ProjectAt {
                        session: key.clone(),
                        cwd: cwd.clone(),
                        project: project.map(core::ProjectKey::local),
                    })
                    .await;
            }
            // The project's names for dictation, read there by the bridge (I2).
            #[cfg(any(target_os = "linux", windows))]
            crate::dictation::project::refresh_distro(&app, &key.machine, &cwd).await;
            // A distro that did not answer leaves the card's repository as it was: only the
            // reading is over, so the next event asks again.
            let read = match workspace::session_repo(&app, &key.machine, &cwd).await {
                Ok(repo) => Msg::Repo {
                    session: key,
                    cwd,
                    repo,
                },
                Err(_) => Msg::RepoUnread(key),
            };
            let _ = tx.send(read).await;
        });
        return;
    }
    #[cfg(any(target_os = "linux", windows))]
    let app = app.clone();
    #[cfg(not(any(target_os = "linux", windows)))]
    let _ = app;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = crate::roosts::repo_of(std::path::Path::new(&cwd));
        #[cfg(any(target_os = "linux", windows))]
        if let Some(repo) = &repo {
            crate::dictation::project::refresh(&app, repo);
        }
        let repo = repo.map(|r| core::Repo {
            key: r.key(),
            name: r.name(),
            branch: r.branch,
        });
        let _ = tx.blocking_send(Msg::Repo {
            session: key,
            cwd,
            repo,
        });
    });
}

pub fn start(app: AppHandle) {
    let (tx, rx) = mpsc::channel(64);
    app.manage(Inbox(tx.clone()));
    app.manage(LastView::default());
    #[cfg(any(target_os = "linux", windows))]
    app.manage(crate::questions::Active::default());
    #[cfg(any(target_os = "linux", windows))]
    app.manage(crate::questions::install::Plans::default());
    crate::memory::refresh_attention(&app);

    let (hooks_tx, mut hooks_rx) = mpsc::channel(64);
    // A WSL distro's hooks arrive on the same queue as the pipe's, each from its bridge.
    crate::machines::page::start(&app, hooks_tx.clone());
    tauri::async_runtime::spawn(async move {
        match Endpoint::for_current_user() {
            Ok(endpoint) => {
                if let Err(err) = vults_ipc::serve(endpoint, hooks_tx).await {
                    tracing::error!("hook server stopped: {err}");
                }
            }
            Err(err) => tracing::error!("no hook endpoint: {err}"),
        }
    });
    // Silence from every agent is not a quiet day when the endpoint never opened: said once.
    let told = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(15)).await;
        if vults_ipc::endpoint_busy() {
            tracing::warn!("hook endpoint held by another program: no agent event reaches this run");
            let (title, body) = vults_core::i18n::hooks_unreachable(crate::settings::lang(&told));
            crate::notify::plain(&told, title.into(), body.into());
        }
    });
    let forward = tx.clone();
    tauri::async_runtime::spawn(async move {
        while let Some(incoming) = hooks_rx.recv().await {
            if forward.send(Msg::Hook(incoming)).await.is_err() {
                break;
            }
        }
    });
    let (alerts_tx, mut alerts_rx) = mpsc::channel(64);
    crate::connectors::start(&app, alerts_tx);
    let forward = tx.clone();
    tauri::async_runtime::spawn(async move {
        while let Some(event) = alerts_rx.recv().await {
            if forward.send(Msg::Connector(event)).await.is_err() {
                break;
            }
        }
    });
    let (phone_tx, mut phone_rx) = mpsc::channel(16);
    crate::phone::start(&app, phone_tx);
    let forward = tx.clone();
    tauri::async_runtime::spawn(async move {
        while let Some(answer) = phone_rx.recv().await {
            if forward.send(Msg::Phone(answer)).await.is_err() {
                break;
            }
        }
    });
    // Once a minute, check closed processes and expire stale cards. Silence is not closure. One message a minute is
    // all it costs when nothing is going on.
    let ticker = tx.clone();
    let memory_app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut every = tokio::time::interval(Duration::from_secs(60));
        loop {
            every.tick().await;
            crate::memory::refresh_attention(&memory_app);
            if ticker.send(Msg::Tick).await.is_err() {
                break;
            }
        }
    });
    let metrics = tx.clone();
    tauri::async_runtime::spawn(async move {
        let mut every = tokio::time::interval(Duration::from_secs(2));
        every.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            every.tick().await;
            if metrics.send(Msg::RefreshMetrics).await.is_err() {
                break;
            }
        }
    });
    #[cfg(any(target_os = "linux", windows))]
    {
        let (questions_tx, mut questions_rx) = mpsc::channel(32);
        crate::questions::transport::hand_over(questions_tx.clone());
        tauri::async_runtime::spawn(async move {
            if let Ok(path) = crate::questions::transport::path()
                && let Err(error) = crate::questions::transport::serve(path, questions_tx).await
            {
                tracing::warn!(%error, "question transport stopped");
            }
        });
        let forward = tx.clone();
        tauri::async_runtime::spawn(async move {
            while let Some(command) = questions_rx.recv().await {
                if forward.send(Msg::Question(command)).await.is_err() {
                    break;
                }
            }
        });
    }
    tauri::async_runtime::spawn(run(app, rx, tx));
}

async fn run(app: AppHandle, mut rx: mpsc::Receiver<Msg>, tx: mpsc::Sender<Msg>) {
    let mut state = State::default();
    #[cfg(any(target_os = "linux", windows))]
    let mut questions = crate::questions::Questions::default();
    #[cfg(any(target_os = "linux", windows))]
    let mut voice_commands = crate::voice_commands::Commands::new(Instant::now());
    if let Ok(s) = app.state::<crate::settings::SettingsState>().0.lock() {
        state.rules = s.all_rules();
        state.policies = crate::policies::active();
        state.flock = s.flock;
        state.outfit = s.zeca_look;
        state.presence = s.presence;
        state.speech.mode = s.zeca_speaks;
        state.projects = s.project_prefs();
        state.session_names = s.session_names.clone();
        state.dnd_until = crate::settings::dnd_instant(s.dnd_until);
        state.lang = crate::settings::resolve(s.language.as_deref());
    }
    if let Some(date) = today() {
        core::reduce(&mut state, Input::Today(date), Instant::now());
    }
    // Each paired phone's highest counter, so an answer replayed after a restart is still one.
    // Without them no phone is heard this run: a replay could pass.
    let counters_read = match vults_store::Store::open(&crate::history::dir()).and_then(|s| s.devices()) {
        Ok(devices) => {
            let counters = devices.into_iter().map(|d| (d.id, d.counter)).collect();
            core::reduce(&mut state, Input::DeviceCounters(counters), Instant::now());
            true
        }
        Err(e) => {
            tracing::warn!(error = %e, "paired devices not read: phone answers refused");
            false
        }
    };
    // The history, the audit log and the traces forget what is past their keep, once per start.
    tauri::async_runtime::spawn_blocking(|| {
        let today = crate::history::today();
        if let Err(e) = crate::history::prune(&crate::history::dir(), today) {
            tracing::warn!(error = %e, "history not pruned");
        }
        if let Err(e) = crate::audit::prune() {
            tracing::warn!(error = %e, "audit log not pruned");
        }
        if let Err(e) = crate::traces::prune() {
            tracing::warn!(error = %e, "traces not pruned");
        }
    });
    // A new season on every start: the flock draws its species anew.
    state.season = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos() as u64);
    let mut waiting: HashMap<RequestId, ReplyHandle> = HashMap::new();
    let mut last_view: Option<ViewModel> = None;
    let mut notifier = core::notify::Notifier::default();
    // The Monday card's week once looked at, with or without turns: the history is read once a week.
    let mut recap_looked: Option<core::looks::Date> = None;
    recap_due(&app, &mut state, &mut recap_looked);
    // When each session's repository was last read, and for which folder.
    let mut repos = Readings::new();
    // The turns whose folder is being looked at.
    let mut folders = Folders::default();
    let reader = std::sync::Arc::new(Mutex::new(vults_agents::metrics::Reader::default()));
    let mut metrics_reading = false;
    // The same for the sessions of WSL distros, read there by their bridges.
    let mut distro_metrics_reading = false;
    let process_watcher = std::sync::Arc::new(Mutex::new(crate::session_presence::Watcher::default()));
    let mut processes_reading = false;
    // A distro's sessions have a watcher of their own: each look forgets what it was not shown.
    let distro_watcher = std::sync::Arc::new(Mutex::new(crate::session_presence::Watcher::default()));
    let mut distros_reading = false;
    #[cfg(windows)]
    let mut windows_terminals = crate::windows_terminals::Routes::default();
    #[cfg(windows)]
    let (mut windows_reading, mut windows_scan) = (false, None::<Instant>);
    // A statusLine may beat SessionStart through the socket. Keep only a short, bounded
    // buffer; metrics alone must never create a session or resurrect an ended one.
    let mut early_metrics = EarlyMetrics::default();

    while let Some(msg) = {
        #[cfg_attr(not(target_os = "linux"), allow(unused_mut))]
        let mut wake = state.next_rest().map(|at| (at, false));
        #[cfg(any(target_os = "linux", windows))]
        if questions.active() {
            let at = Instant::now() + Duration::from_millis(250);
            if wake.is_none_or(|(next, _)| at < next) {
                wake = Some((at, true));
            }
        }
        match wake {
            Some((at, question)) => tokio::select! {
                msg = rx.recv() => msg,
                _ = tokio::time::sleep_until(at.into()) => {
                    #[cfg(any(target_os = "linux", windows))]
                    if question { Some(Msg::Question(crate::questions::Command::Tick)) } else { Some(Msg::Tick) }
                    #[cfg(not(any(target_os = "linux", windows)))]
                    { let _ = question; Some(Msg::Tick) }
                },
            },
            None => rx.recv().await,
        }
    } {
        let now = Instant::now();
        #[cfg(windows)]
        if !windows_reading
            && !state.locked
            && windows_scan.is_none_or(|at| now.duration_since(at) >= Duration::from_secs(2))
        {
            let candidates = windows_terminals.candidates();
            if !candidates.is_empty() {
                windows_reading = true;
                windows_scan = Some(now);
                let tx = tx.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let _ =
                        tx.blocking_send(Msg::WindowsTerminals(crate::windows_terminals::scan(candidates)));
                });
            }
        }
        #[cfg_attr(not(target_os = "linux"), allow(unused_mut))]
        let mut command_effects: Option<Vec<Effect>> = None;
        #[cfg(target_os = "linux")]
        let mut command_reply = None;
        #[cfg(target_os = "linux")]
        let mut flock_reply = None;
        #[cfg(target_os = "linux")]
        let mut flock_text = String::new();
        #[cfg(target_os = "linux")]
        let mut flock_ok = true;
        #[cfg(any(target_os = "linux", windows))]
        if questions.active() || matches!(msg, Msg::Question(_)) {
            let surface = if state.view().approval.is_some()
                && matches!(msg, Msg::Question(crate::questions::Command::Open { .. }))
            {
                ""
            } else {
                crate::question_surface(&app)
            };
            let visible = crate::question_visible(&app, questions.surface());
            let locked = crate::lock::locked(&app) || state.locked;
            let transition = |questions: &mut crate::questions::Questions, command| {
                crate::questions::with_access(&app, |enabled, changed| {
                    questions.allow_external(enabled, changed);
                    questions.handle(command, surface, locked, visible)
                })
            };
            let work = if let Msg::Question(command) = msg {
                let work = transition(&mut questions, command);
                crate::questions::publish(&app, &mut questions);
                if let Some((connection, records)) = work {
                    let app = app.clone();
                    tauri::async_runtime::spawn(async move {
                        let kept = crate::questions::persist(records).await;
                        let _ = question(&app, crate::questions::Command::Audited(connection, kept)).await;
                    });
                }
                continue;
            } else {
                transition(&mut questions, crate::questions::Command::Tick)
            };
            let _ = work;
            crate::questions::publish(&app, &mut questions);
        }
        // The session's own title, once its event made the session known.
        let mut titled = None;
        // Local servers a finished call's output named (B2), for its session's card.
        let mut servers_seen = None;
        let (msg, agy_card) = match msg {
            Msg::AgyGated { incoming, card } => (Msg::Hook(incoming), Some(card)),
            msg => (msg, None),
        };
        let input = match msg {
            // Made a `Hook` above.
            Msg::AgyGated { .. } => continue,
            Msg::RequestGone { id, reply } => {
                if !waiting
                    .get(&id)
                    .is_some_and(|current| current.same_request(&reply))
                {
                    continue;
                }
                Some(Input::RequestGone { request: id })
            }
            Msg::RefreshMetrics => {
                if state.locked || crate::lock::locked(&app) {
                    continue;
                }
                // A distro's sessions: their numbers are read where their logs are (B10).
                let there: Vec<_> = state
                    .sessions
                    .iter()
                    .filter(|(key, _)| vults_agents::metrics::readable_there(key))
                    .map(|(key, session)| (key.clone(), session.started, session.event_at))
                    .collect();
                if !distro_metrics_reading && !there.is_empty() {
                    distro_metrics_reading = true;
                    let (metrics_app, tx) = (app.clone(), tx.clone());
                    tauri::async_runtime::spawn(async move {
                        let reports = crate::machines::usage::session_metrics(&metrics_app, there).await;
                        let _ = tx.send(Msg::MetricsRead(reports, true)).await;
                    });
                }
                if metrics_reading {
                    continue;
                }
                let sessions: Vec<_> = state
                    .sessions
                    .iter()
                    .filter(|(key, _)| vults_agents::metrics::readable(key))
                    .map(|(key, session)| (key.clone(), session.started, session.event_at))
                    .collect();
                if sessions.is_empty() {
                    continue;
                }
                metrics_reading = true;
                let reader = reader.clone();
                let metrics_app = app.clone();
                let tx = tx.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let keys: Vec<_> = sessions.iter().map(|(key, _, _)| key.clone()).collect();
                    let data = crate::paths::agent_data_home();
                    let prices = crate::pricing::book(&metrics_app);
                    let mut reader = reader.lock().unwrap_or_else(|e| e.into_inner());
                    reader.set_prices(prices);
                    let reports = reader.read(&crate::paths::agent_dirs(), &data, &keys);
                    // Include failed reads: silence must not look like a healthy source.
                    let mut reports: HashMap<_, _> = reports.into_iter().collect();
                    let reports = sessions
                        .into_iter()
                        .map(|(key, started, event)| {
                            let report = reports.remove(&key);
                            (key, started, event, report)
                        })
                        .collect();
                    let _ = tx.blocking_send(Msg::MetricsRead(reports, false));
                });
                continue;
            }
            Msg::MetricsRead(reports, there) => {
                if there {
                    distro_metrics_reading = false;
                } else {
                    metrics_reading = false;
                }
                if state.locked || crate::lock::locked(&app) {
                    continue;
                }
                let mut lifecycle_effects = Vec::new();
                for (key, started, event, report) in reports {
                    if let Some(session) = state.sessions.get(&key).filter(|s| s.started == started) {
                        let Some(report) = report else {
                            // The CLI can register the session before creating its local log/index.
                            if now.saturating_duration_since(started) < Duration::from_secs(10) {
                                continue;
                            }
                            core::reduce(
                                &mut state,
                                if vults_agents::metrics::is_hermes(&key) {
                                    core::Input::SessionCostUnavailable { session: key }
                                } else {
                                    core::Input::SessionMetricsUnavailable { session: key }
                                },
                                now,
                            );
                            continue;
                        };
                        // A resumed native event wins over an older database close report.
                        let closed = report.session_closed.then(|| key.clone());
                        if closed.is_some() && session.event_at != event {
                            continue;
                        }
                        if let Some(usd) = report.cost_usd.filter(|usd| session.cost_usd != Some(*usd)) {
                            if key.machine.is_local() {
                                crate::spend::watched(
                                    &app,
                                    key.agent,
                                    key.session_id.clone(),
                                    session.cwd.clone(),
                                    "",
                                    usd,
                                );
                            } else {
                                let roost = session.repo.as_ref().map(|r| r.key.clone()).unwrap_or_default();
                                crate::spend::watched_there(
                                    &app,
                                    &key.machine,
                                    key.agent,
                                    key.session_id.clone(),
                                    roost,
                                    usd,
                                );
                            }
                        }
                        let metrics = if vults_agents::metrics::is_hermes(&key) {
                            Input::SessionCost {
                                info: report.info,
                                session: key,
                                cost_usd: report.cost_usd,
                            }
                        } else {
                            report.input(key)
                        };
                        core::reduce(&mut state, metrics, now);
                        if let Some(session) = closed {
                            // Keep the last native cost before retiring its durable conversation.
                            lifecycle_effects.extend(core::reduce(
                                &mut state,
                                Input::Agent(core::AgentUpdate {
                                    session,
                                    cwd: None,
                                    terminal: Default::default(),
                                    agent_id: None,
                                    call_id: None,
                                    received: None,
                                    event: core::AgentEvent::SessionEnded,
                                }),
                                now,
                            ));
                        }
                    }
                }
                command_effects = Some(lifecycle_effects);
                None
            }
            Msg::VoicePreview {
                text,
                replacements,
                applications,
                reply,
            } => {
                let _ = reply.send(crate::voice_commands::preview::interpret(
                    &state,
                    &text,
                    &replacements,
                    applications.as_deref(),
                ));
                continue;
            }
            #[cfg(any(target_os = "linux", windows))]
            Msg::Question(_) => unreachable!("handled before domain input"),
            #[cfg(any(target_os = "linux", windows))]
            Msg::CancelVoiceCommands => {
                voice_commands.cancel();
                continue;
            }
            #[cfg(target_os = "linux")]
            Msg::RealtimeCommand(request) => {
                let Some(mut completion) = request.dispatch(&app, &mut state) else {
                    continue;
                };
                command_effects = Some(std::mem::take(&mut completion.report.effects));
                command_reply = Some(completion);
                None
            }
            #[cfg(target_os = "linux")]
            Msg::FlockCommand(request) => {
                if state.locked || crate::lock::locked(&app) {
                    let _ = request.reply.send(Err(()));
                    continue;
                }
                let preflight = !matches!(request.kind, crate::voice_commands::flock::Kind::Apply(_));
                let usage = serde_json::to_value(crate::usage::usage(app.clone())).unwrap_or_default();
                let settings = app.state::<crate::settings::SettingsState>();
                let Ok(saved) = settings.0.lock() else {
                    let _ = request.reply.send(Err(()));
                    continue;
                };
                if !request.consent(&saved) {
                    let _ = request.reply.send(Err(()));
                    continue;
                }
                let result = request.dispatch(&mut state, usage, now, || crate::lock::locked(&app));
                drop(saved);
                match result {
                    Ok((effects, text)) if !preflight => {
                        command_effects = Some(effects);
                        flock_text = text;
                        flock_reply = Some(crate::voice_commands::flock::Completion::new(request));
                    }
                    Ok(_) => {
                        let _ = request.reply.send(Ok(String::new()));
                        continue;
                    }
                    _ => {
                        let _ = request.reply.send(Err(()));
                        continue;
                    }
                }
                None
            }
            #[cfg(any(target_os = "linux", windows))]
            Msg::VoiceCommand {
                text,
                ticket,
                replacements,
                applications,
            } => {
                #[cfg(windows)]
                let native_locked = vults_platform::windows_session::locked() != Some(false);
                #[cfg(not(windows))]
                let native_locked = false;
                if native_locked || crate::lock::locked(&app) {
                    voice_commands.cancel();
                    continue;
                }
                let usage = serde_json::to_value(crate::usage::usage(app.clone())).unwrap_or_default();
                let settings = app.state::<crate::settings::SettingsState>();
                let Ok(saved) = settings.0.lock() else {
                    continue;
                };
                if !saved.dictation_commands {
                    voice_commands.cancel();
                    continue;
                }
                let report = ticket.dispatch(|| {
                    voice_commands.execute_with_applications(
                        &mut state,
                        &text,
                        &replacements,
                        usage,
                        now,
                        applications.as_deref(),
                    )
                });
                let fallback = saved.dictation_command_chat;
                drop(saved);
                let Some(mut report) = report else {
                    continue;
                };
                if report.chat_fallback(fallback) {
                    crate::chat::voice_command(app.clone(), text, ticket);
                    continue;
                }
                if !report.desktop.is_empty() {
                    crate::voice_commands::start_desktop(app.clone(), text, ticket, report, state.lang);
                    continue;
                }
                command_effects = Some(std::mem::take(&mut report.effects));
                crate::dictation::command_result(
                    &app,
                    &ticket,
                    &text,
                    report,
                    voice_commands.question_deadline(),
                );
                None
            }
            #[cfg(target_os = "linux")]
            Msg::DictationSafety {
                session,
                terminal,
                reply,
            } => {
                let _ = reply.send(state.dictation_safety(&session, &terminal));
                continue;
            }
            #[cfg(any(target_os = "linux", windows))]
            Msg::DictationSessions { reply } => {
                let _ = reply.send(local_terminals(&state));
                continue;
            }
            Msg::Closing(reply) => {
                let history = crate::settings::history(&app);
                for effect in core::reduce(&mut state, Input::Closing, Instant::now()) {
                    if let Effect::Turn(turn) = effect
                        && history
                    {
                        keep_turn(&turn);
                    }
                }
                let _ = reply.send(());
                continue;
            }
            Msg::Hook(Incoming::Event { machine, event }) => {
                tracing::debug!(agent = ?event.agent, event = %event.event, "hook");
                // The plan's usage, not a session's: it goes to the header, never to the core. The
                // session's cost goes to its card.
                if event.agent == vults_protocol::AgentKind::Other
                    && event.agent_name.as_deref() == Some("hermes")
                    && event.event == "SessionMetrics"
                {
                    let Some(id) = event.payload["session_id"].as_str().filter(|id| !id.is_empty()) else {
                        continue;
                    };
                    let Some(report) = vults_agents::metrics::Snapshot::hermes(&event.payload) else {
                        continue;
                    };
                    let session = core::SessionKey {
                        machine: machine.clone(),
                        agent: event.agent,
                        session_id: format!("hermes/{id}"),
                    };
                    if !state.sessions.contains_key(&session) {
                        early_metrics.remember(session.clone(), report.clone(), now);
                    }
                    Some(report.input(session))
                } else if event.agent == vults_protocol::AgentKind::Other
                    && ((event.agent_name.as_deref() == Some("antigravity")
                        && event.event == vults_protocol::STATUS_LINE_EVENT)
                        || (event.agent_name.as_deref() == Some("cursor") && event.event == "preCompact"))
                {
                    let agent = event.agent_name.as_deref().unwrap_or_default();
                    let Some(id) = event.payload["session_id"]
                        .as_str()
                        .or_else(|| event.payload["conversation_id"].as_str())
                        .filter(|s| !s.is_empty())
                    else {
                        continue;
                    };
                    let report = if agent == "antigravity" {
                        vults_agents::metrics::Snapshot::antigravity(&event.payload)
                    } else {
                        let Some(report) = vults_agents::metrics::Snapshot::cursor(&event.payload) else {
                            continue;
                        };
                        report
                    };
                    let session = core::SessionKey {
                        machine: machine.clone(),
                        agent: event.agent,
                        session_id: format!("{agent}/{id}"),
                    };
                    if !state.sessions.contains_key(&session) {
                        early_metrics.remember(session.clone(), report.clone(), now);
                    }
                    Some(report.input(session))
                } else if event.agent == vults_protocol::AgentKind::Claude
                    && event.event == vults_protocol::STATUS_LINE_EVENT
                {
                    let windows = vults_agents::usage::claude(&event.payload, crate::usage::epoch_now());
                    // Only a subscription reports its windows: its costs are at API prices.
                    let plan = if windows.is_empty() { "" } else { "subscription" };
                    // A plan is its account's, and a distro's account may be another one: its
                    // windows are kept under its machine, for its own card on the Plans tab, and
                    // never move the header's meters (docs/dev/wsl.md, F5).
                    let here = machine.is_local();
                    if !windows.is_empty() {
                        crate::usage::note_read_on(&machine, vults_agents::usage::PlanAgent::Claude, "statusline", None, false);
                        crate::usage::set_on(&app, &machine, vults_agents::usage::PlanAgent::Claude, windows);
                    }
                    let usd = vults_agents::usage::claude_cost(&event.payload);
                    let Some(id) = event.payload.get("session_id").and_then(|v| v.as_str()) else {
                        continue;
                    };
                    let session = core::SessionKey {
                        machine: machine.clone(),
                        agent: event.agent,
                        session_id: id.to_string(),
                    };
                    // The day's spend (W9): what the session's total grew by. Only a session the
                    // flock knows, so a stray statusLine never adds to the user's spend.
                    if let Some(usd) = usd
                        && let Some(known) = state.sessions.get(&session)
                        && known.cost_usd != Some(usd)
                    {
                        if here {
                            crate::spend::watched(
                                &app,
                                event.agent,
                                id.to_string(),
                                known.cwd.clone(),
                                plan,
                                usd,
                            );
                        } else {
                            // A distro's session: once, under its own name in the ledger and
                            // the roost its repository has there (F7).
                            let roost = known.repo.as_ref().map(|r| r.key.clone()).unwrap_or_default();
                            crate::spend::watched_there(
                                &app,
                                &machine,
                                event.agent,
                                id.to_string(),
                                roost,
                                usd,
                            );
                        }
                    }
                    let report = vults_agents::metrics::Snapshot::claude(&event.payload);
                    if !state.sessions.contains_key(&session) {
                        early_metrics.remember(session.clone(), report.clone(), now);
                    }
                    Some(report.input(session))
                } else {
                    titled = vults_agents::claude_title(&event, &machine);
                    let parsed = parse(&event, &machine);
                    // An agent that names no session: what was first asked names it.
                    if titled.is_none()
                        && let Some(Input::Agent(u)) = &parsed
                        && matches!(u.event, core::AgentEvent::PromptSubmitted)
                        && state.sessions.get(&u.session).is_none_or(|s| s.title.is_none())
                        && let Some(title) = vults_agents::prompt_title(&event.payload)
                    {
                        titled = Some(Input::SessionTitled {
                            session: u.session.clone(),
                            title,
                        });
                    }
                    if let Some(Input::Agent(u)) = &parsed
                        && matches!(u.event, core::AgentEvent::ToolFinished { .. })
                    {
                        let urls = vults_agents::servers::local_servers(&event.payload);
                        if !urls.is_empty() {
                            servers_seen = Some(Input::Servers {
                                session: u.session.clone(),
                                urls,
                            });
                        }
                    }
                    parsed
                }
            }
            Msg::Hook(Incoming::Request {
                machine,
                event,
                reply,
                received,
            }) => {
                if !request_live(&reply, received, now) {
                    crate::flight::record(
                        crate::flight::Kind::Hook,
                        event.agent.name(),
                        format!("declined stale {}", event.event),
                    );
                    reply.decline();
                    continue;
                }
                tracing::info!(agent = ?event.agent, event = %event.event, "request for a human");
                // An Antigravity shell command is a card only when the user's switch, agy's hook
                // timeout and agy's own rules say so; otherwise it is the step it always was, and
                // the hook, declined, leaves agy to ask.
                let card = match agy_card {
                    Some(card) => card,
                    // A distro's agy keeps its rules and hooks file there: its bridge is asked,
                    // off this loop, and the request comes back with the answer.
                    None if !machine.is_local() && crate::antigravity::asked(&event).is_some() => {
                        let (tx, app) = (tx.clone(), app.clone());
                        tauri::async_runtime::spawn(async move {
                            let card = crate::antigravity::gate_in_distro(&app, &machine, &event).await;
                            let incoming = Incoming::Request {
                                machine,
                                event,
                                reply,
                                received,
                            };
                            let _ = tx.send(Msg::AgyGated { incoming, card }).await;
                        });
                        continue;
                    }
                    None => crate::antigravity::gate(&app, &event),
                };
                let mut input = if card {
                    vults_agents::antigravity_permission(&event).map(|mut update| {
                        update.session.machine = machine.clone();
                        Input::Agent(update)
                    })
                } else {
                    parse(&event, &machine)
                };
                if let Some(Input::Agent(update)) = &mut input {
                    update.received = Some(received);
                }
                if is_card(&input) {
                    crate::flight::record(
                        crate::flight::Kind::Hook,
                        event.agent.name(),
                        format!("card {}", event.event),
                    );
                    let id = RequestId(event.id.clone());
                    let monitor = reply.clone();
                    if let Some(old) = waiting.insert(id.clone(), reply) {
                        old.decline();
                    }
                    let gone = tx.clone();
                    tauri::async_runtime::spawn(async move {
                        monitor.closed().await;
                        let _ = gone.send(Msg::RequestGone { id, reply: monitor }).await;
                    });
                } else {
                    // Nothing here can decide it (a question, an unknown event): the terminal asks now.
                    crate::flight::record(
                        crate::flight::Kind::Hook,
                        event.agent.name(),
                        format!("declined {}", event.event),
                    );
                    reply.decline();
                }
                input
            }
            Msg::Connector(vults_connectors::Update::Event(e)) => {
                if e.connector == "gitea"
                    && e.url
                        .as_deref()
                        .and_then(|raw| connector_url(&e.connector, &e.key, raw))
                        .is_none()
                {
                    continue;
                }
                tracing::info!(connector = %e.connector, level = ?e.level, "connector news");
                Some(Input::Connector(alert(e, state.lang)))
            }
            Msg::RunEnded(update) => Some(Input::RunEnded(update)),
            Msg::Specialist(run, event) => Some(Input::Specialist { run, event }),
            Msg::Connector(vults_connectors::Update::Board { connector, rows }) => {
                let rows = rows.map(|rows| {
                    rows.into_iter()
                        .filter(|r| {
                            connector != "gitea"
                                || r.url
                                    .as_deref()
                                    .and_then(|raw| connector_url(&connector, &r.item, raw))
                                    .is_some()
                        })
                        .map(|r| connector_row(&connector, r))
                        .collect()
                });
                Some(Input::Board { connector, rows })
            }
            Msg::User(intent) => {
                crate::flight::record(crate::flight::Kind::Command, "intent", intent_label(&intent));
                Some(Input::User(intent))
            }
            // Its counter is saved before core sees it, so nothing it does (an Always's rule
            // included) can outlive a counter that was not kept. A counter spent on an answer the
            // ledger then refuses costs nothing.
            Msg::Phone(answer) if counters_read => {
                match crate::phone::save_counter(answer.device.clone(), answer.counter).await {
                    Ok(()) => Some(answer.input()),
                    Err(e) => {
                        tracing::warn!(error = %e, "phone answer dropped: its counter was not saved");
                        None
                    }
                }
            }
            Msg::Phone(_) => None,
            Msg::Rules(rules) => Some(Input::SetRules(rules)),
            Msg::Projects(projects) => Some(Input::SetProjects(projects)),
            Msg::MachineGone(machine) => {
                tracing::info!(%machine, "machine gone: its sessions retire");
                Some(Input::MachineGone(machine))
            }
            Msg::Policies(list) => Some(Input::SetPolicies(list)),
            Msg::Flock(flock) => Some(Input::SetFlock(flock)),
            Msg::Outfit(outfit) => Some(Input::SetOutfit(outfit)),
            Msg::Presence(presence) => Some(Input::SetPresence(presence)),
            Msg::Speech(speaks) => Some(Input::SetSpeech(speaks)),
            Msg::FullScreen(full) => Some(Input::FullScreen(full)),
            Msg::Night { day, text } => Some(Input::Night { day, text }),
            Msg::Lang(lang) => Some(Input::SetLang(lang)),
            Msg::Dnd(until) => Some(Input::SetDnd(until)),
            // Back at the screen: the news the notifications held back joins the digest.
            Msg::Locked(locked) => Some(Input::Locked {
                locked,
                missed: if locked { Vec::new() } else { notifier.missed() },
            }),
            // Settings lists every machine's projects, each row naming its own.
            Msg::Project { machine, cwd, prefs } => Some(Input::SetProject { machine, cwd, prefs }),
            #[cfg(windows)]
            Msg::WindowsTerminals(report) => {
                windows_reading = false;
                windows_terminals.apply(report);
                Some(Input::Tick)
            }
            Msg::SessionProcesses(distro, reports) => {
                if distro {
                    distros_reading = false;
                } else {
                    processes_reading = false;
                }
                for (key, event, pid, alive) in reports {
                    if state
                        .sessions
                        .get(&key)
                        .is_some_and(|s| s.event_at == event && s.terminal.pid == Some(pid))
                    {
                        core::reduce(
                            &mut state,
                            Input::SessionPresence {
                                session: key,
                                pid,
                                alive,
                            },
                            now,
                        );
                    }
                }
                Some(Input::Tick)
            }
            Msg::Tick => {
                if !processes_reading {
                    // Hermes conversations can outlive/reconnect to a gateway worker; their
                    // explicit session lifecycle remains authoritative, not that worker's PID.
                    let candidates: Vec<_> = state
                        .sessions
                        .iter()
                        .filter(|(key, _)| !vults_agents::metrics::is_hermes(key))
                        .filter_map(|(key, s)| crate::session_presence::candidate(key, s))
                        .collect();
                    if !candidates.is_empty() {
                        processes_reading = true;
                        let watcher = process_watcher.clone();
                        let tx = tx.clone();
                        tauri::async_runtime::spawn_blocking(move || {
                            let reports = watcher
                                .lock()
                                .unwrap_or_else(|e| e.into_inner())
                                .read(&candidates);
                            let _ = tx.blocking_send(Msg::SessionProcesses(false, reports));
                        });
                    }
                }
                if !distros_reading {
                    // A distro's pids are Linux pids: only its bridge can look them up.
                    let candidates: Vec<_> = state
                        .sessions
                        .iter()
                        .filter(|(key, _)| !vults_agents::metrics::is_hermes(key))
                        .filter_map(|(key, s)| crate::session_presence::distro_candidate(key, s))
                        .collect();
                    if !candidates.is_empty() {
                        distros_reading = true;
                        let watcher = distro_watcher.clone();
                        let tx = tx.clone();
                        let app = app.clone();
                        tauri::async_runtime::spawn(async move {
                            let births = crate::machines::agents::births(&app, &candidates).await;
                            let reports = watcher
                                .lock()
                                .unwrap_or_else(|e| e.into_inner())
                                .judge(&candidates, |key, pid| {
                                    births.get(&key.machine)?.get(&pid).copied()
                                });
                            let _ = tx.send(Msg::SessionProcesses(true, reports)).await;
                        });
                    }
                }
                // A new day may bring a new look: the date rides on the minute's tick.
                if let Some(date) = today() {
                    core::reduce(&mut state, Input::Today(date), now);
                }
                recap_due(&app, &mut state, &mut recap_looked);
                // Do not disturb ends by the wall clock, which goes on through a suspend.
                let dnd = crate::settings::dnd_instant(crate::settings::dnd_until(&app));
                let was = state.dnd_until.is_some();
                core::reduce(&mut state, Input::SetDnd(dnd), now);
                if was && state.dnd_until.is_none() {
                    // An open Settings page shows it off.
                    let _ = app.emit("settings", serde_json::json!({ "dndUntil": null }));
                }
                Some(Input::Tick)
            }
            Msg::WorkspaceDiff { session, reply } => {
                let cwd = state.sessions.get(&session).and_then(|s| s.cwd.clone());
                if state.locked || crate::lock::locked(&app) || cwd.is_none() {
                    let _ = reply.send(Err("The session folder is unavailable".into()));
                    continue;
                }
                let app = app.clone();
                // A distro's repository is read in the distro (docs/dev/wsl.md, D8): the same
                // read, by the same code, with the distro's git.
                if !session.machine.is_local() {
                    tauri::async_runtime::spawn(async move {
                        use crate::machines::workspace;
                        let folder = cwd.unwrap_or_default();
                        let result = match workspace::place(&app, Some(&session.machine), &folder).await {
                            Ok(place) => workspace::shown(&app, &place).await.and_then(|shown| {
                                shown
                                    .map(|shown| shown.diff)
                                    .ok_or_else(|| "Could not read repository changes".to_string())
                            }),
                            Err(why) => Err(why),
                        };
                        let _ = reply.send(if crate::lock::locked(&app) {
                            Err("The screen is locked".into())
                        } else {
                            result
                        });
                    });
                    continue;
                }
                tauri::async_runtime::spawn_blocking(move || {
                    let result =
                        vults_workspace::workspace_diff(std::path::Path::new(&cwd.unwrap_or_default()))
                            .ok_or_else(|| "Could not read repository changes".to_string());
                    let _ = reply.send(if crate::lock::locked(&app) {
                        Err("The screen is locked".into())
                    } else {
                        result
                    });
                });
                continue;
            }
            Msg::Diff { session, step, reply } => {
                let _ = reply.send(state.diff(&session, step).cloned());
                continue;
            }
            Msg::Folder {
                session,
                turn,
                end,
                look,
            } => {
                folders.out.remove(&session);
                // A look for an older turn is dropped.
                let Some(turn) = folders.turns.get_mut(&session).filter(|t| t.turn == turn) else {
                    continue;
                };
                let Some(look) = look else {
                    folders.turns.remove(&session);
                    continue;
                };
                if end {
                    turn.after = Some(look);
                } else {
                    turn.before = Some(look);
                }
                let files = match (&turn.before, &turn.after) {
                    (Some(FolderLook::Here(before)), Some(FolderLook::Here(after))) => {
                        vults_workspace::changed(before, after)
                    }
                    // The distro's bridge holds both looks: it compares them, and the files come
                    // back as their own message.
                    (Some(FolderLook::There(before)), Some(FolderLook::There(after))) => {
                        let (app, tx, before, after) = (app.clone(), tx.clone(), *before, *after);
                        let session = session.clone();
                        tauri::async_runtime::spawn(async move {
                            let files =
                                crate::machines::workspace::changed(&app, &session.machine, before, after)
                                    .await;
                            if !files.is_empty() {
                                let _ = tx.send(Msg::FolderFiles { session, files }).await;
                            }
                        });
                        Vec::new()
                    }
                    (Some(_), Some(_)) => Vec::new(),
                    _ => continue,
                };
                folders.turns.remove(&session);
                (!files.is_empty()).then_some(Input::FolderChanged { session, files })
            }
            Msg::FolderFiles { session, files } => Some(Input::FolderChanged { session, files }),
            Msg::RepoUnread(session) => {
                // Read again at the session's next event, not a minute from now.
                repos.remove(&session);
                continue;
            }
            Msg::ProjectAt {
                session,
                cwd,
                project,
            } => Some(Input::Project {
                session,
                cwd,
                project,
            }),
            Msg::Repo { session, cwd, repo } => {
                if let Some(r) = repos.get_mut(&session) {
                    r.2 = false;
                }
                Some(Input::Repo { session, cwd, repo })
            }
            Msg::Watched(session) => Some(Input::Watched(session)),
            Msg::Continuable { cwd, reply } => {
                let _ = reply.send(state.continuable(&cwd, now));
                continue;
            }
        };
        if let Some(seen) = servers_seen {
            core::reduce(&mut state, seen, now);
        }
        let effects = if let Some(input) = input {
            let heard = match &input {
                Input::Agent(update) | Input::RunEnded(update) => Some((
                    update.session.clone(),
                    matches!(update.event, core::AgentEvent::SessionStarted),
                )),
                _ => None,
            };
            if matches!(input, Input::Tick) {
                repos.retain(|key, _| state.sessions.contains_key(key));
                folders.turns.retain(|key, _| state.sessions.contains_key(key));
            }
            // Each step keeps the wall-clock time it started, which the core cannot read itself.
            if matches!(input, Input::Agent(_) | Input::RunEnded(_) | Input::Tick)
                && let Ok(d) = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
            {
                let unix = i64::try_from(d.as_secs()).unwrap_or(0);
                let hour = ((unix + i64::from(crate::history::local_offset(unix))).div_euclid(3600))
                    .rem_euclid(24) as u8;
                core::reduce(&mut state, Input::LocalHour(hour), now);
                core::reduce(&mut state, Input::Clock(unix), now);
            }

            let ended = matches!(
                &input,
                Input::Agent(u) | Input::RunEnded(u)
                    if matches!(u.event, core::AgentEvent::Stopped { .. } | core::AgentEvent::StopFailed { .. })
            );
            let effects = core::reduce(&mut state, input, now);
            if let Some(titled) = titled {
                core::reduce(&mut state, titled, now);
            }
            if ended {
                read_watched(&app, &state, &tx);
            }
            if let Some((key, started)) = heard {
                if let Some(report) = early_metrics.take(&key, now) {
                    core::reduce(&mut state, report.input(key.clone()), now);
                }
                read_repo(&app, &state, &mut repos, key, now, &tx, started);
            }
            effects
        } else if let Some(effects) = command_effects {
            effects
        } else {
            continue;
        };
        #[cfg(any(target_os = "linux", windows))]
        if questions.active() && state.view().approval.is_some() {
            let surface = questions.surface().to_owned();
            questions.handle(crate::questions::Command::Depart(surface), "", false, true);
            crate::questions::publish(&app, &mut questions);
        }
        #[cfg(windows)]
        windows_terminals.observe(&state);
        let mut effects: std::collections::VecDeque<_> = effects.into();
        while let Some(effect) = effects.pop_front() {
            match effect {
                Effect::AckPermission(id) => {
                    let expired = state.pending.iter().find(|p| p.request == id).is_some_and(|p| {
                        now.saturating_duration_since(p.since) >= vults_protocol::limits::ACK_TIMEOUT
                    });
                    if expired || !waiting.get(&id).is_some_and(ReplyHandle::ack) {
                        effects.extend(core::reduce(
                            &mut state,
                            Input::RequestGone { request: id.clone() },
                            now,
                        ));
                        if let Some(h) = waiting.remove(&id) {
                            h.decline();
                        }
                        continue;
                    }
                    // A tick at each step of the card's attention ladder (each reminder); and one when
                    // its offer ends, so the core drops it then. Both count from the card's `since`:
                    // when ipc read the hook's line.
                    let tick = tx.clone();
                    let since = state
                        .pending
                        .iter()
                        .find(|p| p.request == id)
                        .map_or_else(tokio::time::Instant::now, |p| {
                            tokio::time::Instant::from_std(p.since)
                        });
                    tauri::async_runtime::spawn(async move {
                        let start = since;
                        let steps = core::notify::ladder().into_iter().chain([core::PENDING_TTL]);
                        for at in steps {
                            tokio::time::sleep_until(start + at).await;
                            if tick.send(Msg::Tick).await.is_err() {
                                return;
                            }
                        }
                    });
                }
                Effect::RespondPermission { request, decision } => {
                    tracing::info!(?decision, "permission answered");
                    crate::flight::record(
                        crate::flight::Kind::Effect,
                        "respond_permission",
                        format!("{decision:?}"),
                    );
                    if let Some(h) = waiting.remove(&request) {
                        h.decide(decision);
                    }
                }
                Effect::RespondPlan { request } => {
                    tracing::info!("plan allowed, accepting edits");
                    crate::flight::record(crate::flight::Kind::Effect, "respond_plan", "allow_accept_edits");
                    if let Some(h) = waiting.remove(&request) {
                        h.allow_accepting_edits();
                    }
                }
                Effect::RevisePlan { request, feedback } => {
                    tracing::info!("plan sent back with what to change");
                    crate::flight::record(crate::flight::Kind::Effect, "revise_plan", "deny_with_feedback");
                    if let Some(h) = waiting.remove(&request) {
                        h.deny_with(feedback);
                    }
                }
                Effect::AnswerQuestion { request, answers } => {
                    tracing::info!(count = answers.len(), "question answered");
                    crate::flight::record(
                        crate::flight::Kind::Effect,
                        "answer_question",
                        format!("answers={}", answers.len()),
                    );
                    if let Some(h) = waiting.remove(&request) {
                        h.answer(answers);
                    }
                }
                Effect::ReleasePermission(id) => {
                    tracing::debug!("permission released to the terminal");
                    crate::flight::record(crate::flight::Kind::Effect, "release_permission", "terminal");
                    if let Some(h) = waiting.remove(&id) {
                        h.decline();
                    }
                }
                Effect::SaveRules(rules) => {
                    let count = rules.len();
                    match crate::settings::edit(&app, |s| s.set_rules(rules)) {
                        Ok(()) => tracing::info!(count, "always-allow rules saved"),
                        // The rule still applies until the app quits; only the file is behind.
                        Err(e) => tracing::warn!(count, error = %e, "always-allow rules not saved"),
                    }
                }
                Effect::NameAgentSession { session, name } => {
                    let app = app.clone();
                    tauri::async_runtime::spawn(async move {
                        let written = if session.machine.is_local() {
                            let id = session.session_id.clone();
                            tauri::async_runtime::spawn_blocking(move || {
                                vults_agents::rename::claude_rename(&crate::paths::agent_dirs(), &id, &name)
                                    .map(|_| ())
                                    .map_err(|e| format!("{e:?}"))
                            })
                            .await
                            .unwrap_or_else(|_| Err("stopped".into()))
                        } else {
                            name_in_distro(&app, &session, name).await
                        };
                        match written {
                            Ok(()) => {
                                tracing::info!(machine = %session.machine, "session name written to Claude Code")
                            }
                            // Vults keeps the name either way; only the agent's copy is missing.
                            Err(why) => {
                                tracing::warn!(machine = %session.machine, why, "session name not written to Claude Code")
                            }
                        }
                    });
                }
                Effect::SaveSessionNames(names) => {
                    let count = names.len();
                    match crate::settings::edit(&app, |s| s.session_names = names) {
                        Ok(()) => tracing::info!(count, "session names saved"),
                        // The name holds until the app quits; only the file is behind.
                        Err(e) => tracing::warn!(count, error = %e, "session names not saved"),
                    }
                }
                Effect::SaveProjects(projects) => {
                    let count = projects.len();
                    let save = || match crate::settings::edit(&app, |s| s.set_project_prefs(&projects)) {
                        Ok(()) => {
                            tracing::info!(count, "project choices saved");
                            true
                        }
                        Err(e) => {
                            tracing::warn!(count, error = %e, "project choices not saved");
                            false
                        }
                    };
                    #[cfg(target_os = "linux")]
                    if let Some(completion) = &mut command_reply {
                        completion.work().run(&app, || save().into());
                    } else {
                        let saved = save();
                        if flock_reply.is_some() {
                            flock_ok &= saved;
                        }
                    }
                    #[cfg(not(target_os = "linux"))]
                    save();
                    // An open Settings lists them: this computer's, as `projects_list` does.
                    let here: std::collections::BTreeMap<&str, &core::ProjectPrefs> = projects
                        .iter()
                        .filter(|(project, _)| project.machine.is_local())
                        .map(|(project, prefs)| (project.folder.as_str(), prefs))
                        .collect();
                    let _ = app.emit("settings", serde_json::json!({ "projects": here }));
                }
                Effect::Folder { session, cwd, end } => {
                    look_at_folder(&app, &mut folders, session, cwd, end, &tx)
                }
                // The local history (docs/guide/activity.md): off the loop, a line and a day.
                Effect::Turn(turn) => {
                    // Zeca's journal (M4) has its own switch, apart from the history's.
                    crate::journal::turn(&app, &turn);
                    if crate::settings::history(&app) {
                        tauri::async_runtime::spawn_blocking(move || keep_turn(&turn));
                    }
                }
                Effect::Audit(line) => {
                    crate::journal::decision(&app, &line);
                    crate::audit::keep(line);
                }
                // Saved before the answer reached core (`Msg::Phone`).
                Effect::DeviceCounter { .. } => {}
                Effect::RecapSeen(monday) => {
                    if let Err(e) = crate::settings::edit(&app, |s| s.recap_shown_week = Some(monday)) {
                        tracing::warn!(error = %e, "recap card not saved as read");
                    }
                }
                Effect::NightTold(day) => {
                    if let Err(e) = crate::settings::edit(&app, |s| s.debrief_told = Some(day)) {
                        tracing::warn!(error = %e, "nightly debrief not saved as told");
                    }
                }
                Effect::JumpToTerminal(terminal) => {
                    #[cfg(windows)]
                    let windows_anchor = windows_terminals.anchor(&terminal);
                    // Native discovery and activation must not hold up hook delivery.
                    let app = app.clone();
                    #[cfg(target_os = "linux")]
                    let work = command_reply.as_mut().map(|completion| completion.work());
                    #[cfg(target_os = "linux")]
                    let flock_work = flock_reply.as_mut().map(|completion| completion.work());
                    tauri::async_runtime::spawn_blocking(move || {
                        let jump = |allowed: &dyn Fn() -> bool| {
                            #[cfg(target_os = "linux")]
                            let found = vults_platform::jump::jump_if(&terminal, allowed);
                            #[cfg(windows)]
                            let found = windows_anchor.is_some_and(|anchor| {
                                vults_platform::jump::jump_if(anchor, &terminal, &|| {
                                    allowed() && !crate::lock::locked(&app)
                                })
                            });
                            #[cfg(not(any(target_os = "linux", windows)))]
                            let found = {
                                let _ = (&terminal, allowed);
                                false
                            };
                            if !found {
                                tracing::info!("no terminal to bring forward");
                                let _ = app.emit_to(ISLAND, "jump-failed", ());
                            }
                            found
                        };
                        #[cfg(target_os = "linux")]
                        if let Some(work) = flock_work {
                            work.run(&app, |allowed| jump(allowed));
                        } else if let Some(work) = work {
                            work.run(&app, || {
                                crate::realtime::routing::Receipt::submitted(jump(&|| true))
                            });
                        } else {
                            jump(&|| true);
                        }
                        #[cfg(not(target_os = "linux"))]
                        jump(&|| true);
                    });
                }
                // Checks the disk and may start the editor: off the loop.
                Effect::OpenFolder(path) => {
                    let app = app.clone();
                    #[cfg(target_os = "linux")]
                    let work = command_reply.as_mut().map(|completion| completion.work());
                    #[cfg(target_os = "linux")]
                    let flock_work = flock_reply.as_mut().map(|completion| completion.work());
                    tauri::async_runtime::spawn_blocking(move || {
                        #[cfg(target_os = "linux")]
                        let open = |allowed: &dyn Fn() -> bool| crate::open::folder_if(&app, &path, allowed);
                        #[cfg(target_os = "linux")]
                        if let Some(work) = flock_work {
                            work.run(&app, |allowed| open(allowed));
                        } else if let Some(work) = work {
                            work.run(&app, || {
                                crate::realtime::routing::Receipt::submitted(open(&|| true))
                            });
                        } else {
                            crate::open::folder(&app, &path);
                        }
                        #[cfg(not(target_os = "linux"))]
                        crate::open::folder(&app, &path);
                    });
                }
                Effect::OpenFile { path, line } => {
                    let app = app.clone();
                    tauri::async_runtime::spawn_blocking(move || crate::open::file(&app, &path, line));
                }
                // A distro's folder or file: its bridge says how this computer names it, and the
                // editor opens it its own way for WSL (docs/dev/wsl.md, B18, D12).
                Effect::OpenFolderOn { machine, path } => {
                    let app = app.clone();
                    tauri::async_runtime::spawn(async move {
                        if let Err(why) = crate::open::distro_quick(&app, &machine, &path, None, true).await {
                            tracing::info!(%machine, why, "quick action: a distro's folder was not opened");
                        }
                    });
                }
                Effect::OpenFileOn { machine, path, line } => {
                    let app = app.clone();
                    tauri::async_runtime::spawn(async move {
                        if let Err(why) = crate::open::distro_quick(&app, &machine, &path, line, false).await
                        {
                            tracing::info!(%machine, why, "quick action: a distro's file was not opened");
                        }
                    });
                }
                Effect::OpenUrl { url, system } => {
                    let _ = crate::preview::open_link(&app, url.as_str(), system);
                }
                Effect::MergeRow {
                    connector,
                    item,
                    head,
                } => {
                    tauri::async_runtime::spawn(crate::connectors::merge(app.clone(), connector, item, head));
                }
            }
        }

        #[cfg(target_os = "linux")]
        if let Some(completion) = command_reply {
            completion.finish(state.lang);
        }
        crate::phone::sync(&app, &state, now);
        let mut view = state.view();
        #[cfg(windows)]
        windows_terminals.decorate(&mut view);
        if crate::settings::zeca(&app) {
            view.inbox.extend(crate::chat::attention(&app));
            view.inbox.extend(crate::memory::attention(&app));
        }
        view.inbox.sort_by_key(|i| std::cmp::Reverse(i.level));
        if last_view.as_ref() != Some(&view) {
            publish_view(&app, &view);
            crate::tray::show(&app, &view);
            crate::awake::flock(
                &app,
                view.sessions
                    .iter()
                    .any(|s| matches!(s.status, core::Status::Thinking | core::Status::Working)),
            );
            last_view = Some(view);
        }
        #[cfg(target_os = "linux")]
        if let Some(reply) = flock_reply {
            reply.finish(flock_text, flock_ok, state.lang);
        }
        let notifications_on = crate::settings::notifications(&app);
        #[cfg(windows)]
        let notifications_on = notifications_on && !state.locked;
        let prefs = core::notify::Prefs { on: notifications_on };
        crate::notify::send(&app, notifier.update(&state, prefs));
    }
}

fn request_live(reply: &ReplyHandle, received: Instant, now: Instant) -> bool {
    !reply.is_gone() && now.saturating_duration_since(received) < vults_protocol::limits::ACK_TIMEOUT
}

/// Weighs the notifications again now (a setting changed), rather than at the next event.
pub fn recheck(app: &AppHandle) {
    if let Some(inbox) = app.try_state::<Inbox>() {
        let _ = inbox.0.try_send(Msg::Tick);
    }
}

fn alert(e: vults_connectors::Event, lang: core::i18n::Lang) -> core::Alert {
    use core::i18n::News;
    use vults_connectors::{Level, StoryKind};
    // The connector's English title, said in the user's language when it says what the news is.
    let title = match &e.story {
        Some(s) => core::i18n::news(
            lang,
            match s.kind {
                StoryKind::ReviewRequested => News::ReviewRequested,
                StoryKind::ChecksFailed => News::ChecksFailed,
                StoryKind::ChecksPassed => News::ChecksPassed,
                StoryKind::Approved => News::Approved,
                StoryKind::ChangesRequested => News::ChangesRequested,
            },
            &s.name,
            s.branch.as_deref(),
        ),
        None => e.title,
    };
    let url = e
        .url
        .as_deref()
        .and_then(|raw| connector_url(&e.connector, &e.key, raw));
    core::Alert {
        key: e.key,
        topic: e.topic,
        seq: 0,
        connector: e.connector,
        level: match e.level {
            Level::Info => core::AlertLevel::Info,
            Level::Ok => core::AlertLevel::Ok,
            Level::Warn => core::AlertLevel::Warn,
            Level::Error => core::AlertLevel::Error,
        },
        title,
        detail: e.detail,
        // Checked here, once: the UI can only ask to open an alert, never a URL.
        url,
    }
}

fn connector_url(connector: &str, item: &str, raw: &str) -> Option<core::SafeUrl> {
    if connector == "gitea" {
        vults_connectors::gitea::trusted_link(item, raw)
    } else {
        core::SafeUrl::parse(raw)
    }
}

fn connector_row(connector: &str, r: vults_connectors::Row) -> core::board::Row {
    use core::board::{Checks, Group, Verdict};
    use vults_connectors as c;
    let url = r
        .url
        .as_deref()
        .and_then(|raw| connector_url(connector, &r.item, raw));
    core::board::Row {
        item: r.item,
        group: match r.group {
            c::Group::Yours => Group::Yours,
            c::Group::ToReview => Group::ToReview,
            c::Group::Branches => Group::Branches,
            c::Group::Releases => Group::Releases,
        },
        name: r.name,
        title: r.title,
        checks: r.checks.map(|c| match c {
            c::Checks::Passing => Checks::Passing,
            c::Checks::Failing => Checks::Failing,
            c::Checks::Running => Checks::Running,
        }),
        review: r.review.map(|v| match v {
            c::Review::Approved => Verdict::Approved,
            c::Review::Changes => Verdict::Changes,
        }),
        // Checked here, once, as an alert's link.
        url,
        head: r.head,
        facts: facts(r.facts),
    }
}

fn facts(f: vults_connectors::Facts) -> core::board::Facts {
    use core::board::{CheckRun, CheckState, Release, Reviewer, RowDiff, Said};
    use vults_connectors as c;
    core::board::Facts {
        repo: f.repo,
        branch: f.branch,
        diff: f.diff.map(|d| RowDiff {
            added: d.added,
            removed: d.removed,
            files: d.files,
        }),
        author: f.author,
        reviewers: f
            .reviewers
            .into_iter()
            .map(|r| Reviewer {
                login: r.login,
                said: match r.said {
                    c::Said::Approved => Said::Approved,
                    c::Said::Changes => Said::Changes,
                    c::Said::Commented => Said::Commented,
                    c::Said::Waiting => Said::Waiting,
                },
            })
            .collect(),
        updated: f.updated,
        runs: f
            .runs
            .into_iter()
            .map(|r| CheckRun {
                name: r.name,
                state: match r.state {
                    c::RunState::Passed => CheckState::Passed,
                    c::RunState::Failed => CheckState::Failed,
                    c::RunState::Running => CheckState::Running,
                    c::RunState::Waiting => CheckState::Waiting,
                    c::RunState::Skipped => CheckState::Skipped,
                },
            })
            .collect(),
        release: f.release.map(|r| match r {
            c::Release::Latest => Release::Latest,
            c::Release::Prerelease => Release::Prerelease,
            c::Release::Draft => Release::Draft,
        }),
        command: f.command,
    }
}

fn intent_label(intent: &Intent) -> &'static str {
    match intent {
        Intent::Decide {
            decision: Decision::Allow,
            ..
        } => "decide:allow",
        Intent::Decide {
            decision: Decision::Deny,
            ..
        } => "decide:deny",
        Intent::DecideAlways { .. } => "decide_always",
        Intent::DecidePlan { .. } => "decide_plan",
        Intent::RevisePlan { .. } => "revise_plan",
        Intent::Answer { .. } => "answer",
        Intent::Skip { .. } => "skip",
        Intent::Review { .. } => "review",
        Intent::Release { .. } => "release",
        Intent::OpenAlert { .. } => "open_alert",
        Intent::Jump { .. } => "jump",
        Intent::DismissAlert { .. } => "dismiss_alert",
        Intent::OpenRow { .. } => "open_row",
        Intent::MergeRow { .. } => "merge_row",
        Intent::Focus { .. } => "focus",
        Intent::FocusNext => "focus_next",
        Intent::FocusPrevious => "focus_previous",
        Intent::OpenFolder { .. } => "open_folder",
        Intent::OpenFile { .. } => "open_file",
        Intent::Hush { .. } => "hush",
        Intent::DismissDigest => "dismiss_digest",
        Intent::DismissRecap => "dismiss_recap",
        Intent::DismissDebrief => "dismiss_debrief",
        Intent::SetProjectPref { .. } => "set_project_pref",
        Intent::SetProjectBird { .. } => "set_project_bird",
        Intent::Rename { .. } => "rename",
        Intent::SpecialistShown { .. } => "specialist_shown",
        Intent::SpecialistSeen { .. } => "specialist_seen",
    }
}

/// A request a card can answer: a session's permission or question. Anything else, the chat's own
/// among them, is declined at once and the terminal asks.
fn is_card(input: &Option<Input>) -> bool {
    matches!(
        input,
        Some(Input::Agent(core::AgentUpdate {
            event: core::AgentEvent::PermissionRequested { .. } | core::AgentEvent::QuestionAsked { .. },
            ..
        }))
    )
}

/// A hook's event for the core, on the machine its listener said (`Incoming`): the event itself
/// never names one.
fn parse(event: &vults_protocol::Event, machine: &vults_protocol::MachineId) -> Option<Input> {
    let mut update = vults_agents::parse(event)?;
    update.session.machine = machine.clone();
    // The chat's own CLI (native mode loads the user's hooks): Zeca's work, never a session.
    Some(if event.zeca {
        Input::Chat(update)
    } else {
        Input::Agent(update)
    })
}

#[tauri::command]
pub fn current_view(views: tauri::State<'_, LastView>) -> Option<ViewModel> {
    views.0.lock().ok().and_then(|v| v.clone())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UiDecision {
    Allow,
    Deny,
}

/// The island and the Nest answer a card, wherever the user is (ADR 0006); another webview's call
/// (Settings, the widget) is dropped, whatever its page does.
pub(crate) fn card_host(window: &tauri::Webview) -> bool {
    matches!(window.label(), ISLAND | NEST)
}

/// Allow / Deny. The core ignores ids that are not the card on screen.
#[tauri::command]
pub async fn decide(
    window: tauri::Webview,
    request: String,
    decision: UiDecision,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    if !card_host(&window) {
        return Err(());
    }
    let decision = match decision {
        UiDecision::Allow => Decision::Allow,
        UiDecision::Deny => Decision::Deny,
    };
    inbox
        .0
        .send(Msg::User(Intent::Decide {
            request: RequestId(request),
            decision,
        }))
        .await
        .map_err(|_| ())
}

/// A click on Always: allow it, and every identical request in this project.
#[tauri::command]
pub async fn decide_always(
    window: tauri::Webview,
    request: String,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    if !card_host(&window) {
        return Err(());
    }
    inbox
        .0
        .send(Msg::User(Intent::DecideAlways {
            request: RequestId(request),
        }))
        .await
        .map_err(|_| ())
}

/// "Send to Claude" under a plan's "Change plan…": the core takes it for a Claude Code plan only.
#[tauri::command]
pub async fn revise_plan(
    window: tauri::Webview,
    request: String,
    feedback: String,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    if !card_host(&window) {
        return Err(());
    }
    inbox
        .0
        .send(Msg::User(Intent::RevisePlan {
            request: RequestId(request),
            feedback,
        }))
        .await
        .map_err(|_| ())
}

/// A click on a plan's "Allow and accept edits": the core takes it for a Claude Code plan only.
#[tauri::command]
pub async fn decide_plan(
    window: tauri::Webview,
    request: String,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    if !card_host(&window) {
        return Err(());
    }
    inbox
        .0
        .send(Msg::User(Intent::DecidePlan {
            request: RequestId(request),
        }))
        .await
        .map_err(|_| ())
}

/// The replies to a question card, one per question. The core drops any that don't fit it.
#[tauri::command]
pub async fn question_answer(
    window: tauri::Webview,
    request: String,
    answers: Vec<Answer>,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    if !card_host(&window) {
        return Err(());
    }
    inbox
        .0
        .send(Msg::User(Intent::Answer {
            request: RequestId(request),
            answers,
        }))
        .await
        .map_err(|_| ())
}

/// Reopen one exact offer without answering it.
#[tauri::command]
pub async fn card_review(
    window: tauri::Webview,
    request: String,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    if !card_host(&window) {
        return Err(());
    }
    inbox
        .0
        .send(Msg::User(Intent::Review {
            request: RequestId(request),
        }))
        .await
        .map_err(|_| ())
}

/// Defer a card; the hook's reply handle and deadline are unchanged.
#[tauri::command]
pub async fn card_skip(
    window: tauri::Webview,
    request: String,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    if !card_host(&window) {
        return Err(());
    }
    inbox
        .0
        .send(Msg::User(Intent::Skip {
            request: RequestId(request),
        }))
        .await
        .map_err(|_| ())
}

/// "Reply in the terminal": the card goes, and the agent asks there.
#[tauri::command]
pub async fn question_release(
    window: tauri::Webview,
    request: String,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    if !card_host(&window) {
        return Err(());
    }
    inbox
        .0
        .send(Msg::User(Intent::Release {
            request: RequestId(request),
        }))
        .await
        .map_err(|_| ())
}

/// The always-allow rules, for Settings: this computer's first, then each other machine's, each
/// naming its machine (docs/dev/wsl.md, K2).
#[tauri::command]
pub fn rules_list(state: tauri::State<'_, crate::settings::SettingsState>) -> Vec<core::Rule> {
    state.0.lock().map(|s| s.all_rules()).unwrap_or_default()
}

/// Removes a rule (by its position in the list [`rules_list`] gives) and tells the core.
#[tauri::command]
pub async fn rule_remove(app: AppHandle, index: usize, inbox: tauri::State<'_, Inbox>) -> Result<(), String> {
    let mut rules = Vec::new();
    crate::settings::edit(&app, |s| {
        // The core holds every machine's.
        rules = s.all_rules();
        if index < rules.len() {
            rules.remove(index);
        }
        s.set_rules(rules.clone());
    })?;
    tracing::info!(count = rules.len(), "always-allow rule removed");
    inbox
        .0
        .send(Msg::Rules(rules))
        .await
        .map_err(|_| "the app is busy".to_string())
}

/// A request for a human that the app makes itself, for an agent it runs whose approvals come on
/// its own channel (a continued Codex session): the same path as a hook's request, so the same card,
/// rules, policies, phone and audit; its answer comes back here. No answer in a hook's time is a
/// decline.
pub async fn ask_human(
    app: &AppHandle,
    machine: vults_protocol::MachineId,
    event: vults_protocol::Event,
) -> vults_ipc::Local {
    let (reply, answer) = vults_ipc::ReplyHandle::local();
    let request = Msg::Hook(Incoming::Request {
        // The app runs these agents itself: `machine` is where it started this one, this
        // computer or a WSL distro through its bridge. Never a name an agent gave.
        machine,
        event,
        reply,
        received: std::time::Instant::now(),
    });
    if app.state::<Inbox>().0.send(request).await.is_err() {
        return vults_ipc::Local::Decline;
    }
    answer
        .answer(vults_protocol::limits::SERVER_DECISION_TIMEOUT)
        .await
}

/// End an owned driver's turn with its actual result, independent of its CLI's hook vocabulary.
pub async fn run_ended(app: &AppHandle, update: core::AgentUpdate) {
    let _ = app.state::<Inbox>().0.send(Msg::RunEnded(update)).await;
}

/// A specialist's turn started or ended: awaited, so its bird arrives before any step and leaves
/// after the last.
pub async fn specialist(app: &AppHandle, run: core::specialist::Run, event: core::specialist::Event) {
    // An ended run's bird shows its pose for a while: a tick when it is over lets it leave on time.
    let pose = matches!(event, core::specialist::Event::Ended(ref e) if *e != core::specialist::End::Stopped);
    let inbox = app.state::<Inbox>().0.clone();
    let _ = inbox.send(Msg::Specialist(run, event)).await;
    if pose {
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(core::specialist::DONE_FOR).await;
            let _ = inbox.send(Msg::Tick).await;
        });
    }
}

/// Longest profile id a window may name: ids are short (`custom-3`), and nothing longer is kept.
const PROFILE_ID: usize = 64;

/// A window shows a specialist's chat (`profile`), in view or not (folded, another tab), or Zeca's
/// (none). The island's also says where its drops go; in view is seen (S8-S9).
#[tauri::command]
pub async fn specialist_shown(
    window: tauri::Webview,
    profile: Option<String>,
    in_view: bool,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    if !card_host(&window) || profile.as_ref().is_some_and(|p| p.len() > PROFILE_ID) {
        return Err(());
    }
    if window.label() == crate::ISLAND {
        crate::chat::set_island_recipient(profile.clone());
    }
    inbox
        .0
        .send(Msg::User(Intent::SpecialistShown {
            window: window.label().to_owned(),
            profile: profile.filter(|_| in_view),
        }))
        .await
        .map_err(|_| ())
}

/// A window that shows no chat any more (the Nest closed).
pub fn specialist_hidden(app: &AppHandle, window: &str) {
    if let Some(inbox) = app.try_state::<Inbox>() {
        let _ = inbox.0.try_send(Msg::User(Intent::SpecialistShown {
            window: window.to_owned(),
            profile: None,
        }));
    }
}

/// A specialist's ended run dismissed on its card: its bird leaves.
#[tauri::command]
pub async fn specialist_seen(
    window: tauri::Webview,
    profile: String,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    if !card_host(&window) || profile.len() > PROFILE_ID {
        return Err(());
    }
    inbox
        .0
        .send(Msg::User(Intent::SpecialistSeen { profile }))
        .await
        .map_err(|_| ())
}

/// A specialist's step, from the chat's stream without waiting: a step lost to a full queue only
/// leaves the bird's last one showing.
pub fn specialist_step(app: &AppHandle, run: core::specialist::Run, event: core::specialist::Event) {
    let _ = app.state::<Inbox>().0.try_send(Msg::Specialist(run, event));
}

/// Request context without doing process IO on the domain loop.
#[cfg(any(target_os = "linux", windows))]
/// The sessions whose terminal is a process of this computer, for whatever matches one to a
/// window or a pid here. A distro's session holds a Linux pid: read as a Windows one it would
/// name an unrelated process, so it is never in this list (docs/dev/wsl.md, B9, B16, B17).
fn local_terminals(state: &core::State) -> Vec<(core::SessionKey, vults_protocol::Terminal)> {
    state
        .sessions
        .iter()
        .filter(|(key, _)| key.machine.is_local())
        .map(|(key, session)| (key.clone(), session.terminal.clone()))
        .collect()
}

/// FF3: one read of the active window when a turn ends, never a poll. The renderer waits a
/// moment before a finish's cue, so the answer lands before it; a late or missing one stays loud.
fn read_watched(app: &AppHandle, state: &core::State, tx: &mpsc::Sender<Msg>) {
    #[cfg(any(target_os = "linux", windows))]
    {
        use std::sync::atomic::{AtomicBool, Ordering};
        // A stalled display server must not pile up one blocked reader per finish.
        static BUSY: AtomicBool = AtomicBool::new(false);
        if !crate::settings::quiet_when_watching(app) {
            if state.watched.is_some() {
                let _ = tx.try_send(Msg::Watched(None));
            }
            return;
        }
        if BUSY.swap(true, Ordering::AcqRel) {
            return;
        }
        let sessions = local_terminals(state);
        let tx = tx.clone();
        let spawned = std::thread::Builder::new()
            .name("watched-focus".into())
            .spawn(move || {
                let watched = vults_platform::focus::read()
                    .and_then(|window| vults_platform::focus::session(&window, &sessions).cloned());
                BUSY.store(false, Ordering::Release);
                let _ = tx.blocking_send(Msg::Watched(watched));
            });
        if spawned.is_err() {
            BUSY.store(false, Ordering::Release);
        }
    }
    #[cfg(not(any(target_os = "linux", windows)))]
    let _ = (app, state, tx);
}

/// A machine's hooks can no longer be heard (its bridge ended, or it was turned off): the core
/// retires its sessions as processes that are gone, and ends their waiting cards.
pub(crate) fn machine_gone(app: &AppHandle, machine: vults_core::MachineId) {
    let Some(inbox) = app.try_state::<Inbox>() else {
        return;
    };
    let inbox = inbox.0.clone();
    tauri::async_runtime::spawn(async move {
        let _ = inbox.send(Msg::MachineGone(machine)).await;
    });
}

/// *Forget this machine* changed the saved rules and project choices: the core takes them.
pub(crate) async fn machine_forgotten(
    app: &AppHandle,
    rules: Vec<core::Rule>,
    projects: std::collections::BTreeMap<core::ProjectKey, core::ProjectPrefs>,
) {
    if let Some(inbox) = app.try_state::<Inbox>() {
        let _ = inbox.0.send(Msg::Rules(rules)).await;
        let _ = inbox.0.send(Msg::Projects(projects)).await;
    }
}

/// Keeps the running turns before the app quits; waits a moment at most, never holding the exit.
pub(crate) fn closing(app: &AppHandle) {
    let (reply, receive) = std::sync::mpsc::sync_channel(1);
    if let Some(inbox) = app.try_state::<Inbox>()
        && inbox.0.try_send(Msg::Closing(reply)).is_ok()
    {
        let _ = receive.recv_timeout(Duration::from_secs(2));
    }
}

pub(crate) fn dictation_sessions(
    app: &AppHandle,
) -> std::sync::mpsc::Receiver<Vec<(core::SessionKey, vults_protocol::Terminal)>> {
    let (reply, receive) = std::sync::mpsc::sync_channel(1);
    if let Some(inbox) = app.try_state::<Inbox>() {
        let _ = inbox.0.try_send(Msg::DictationSessions { reply });
    }
    receive
}

#[cfg(target_os = "linux")]
pub(crate) fn dictation_safety(
    app: &AppHandle,
    session: core::SessionKey,
    terminal: vults_protocol::Terminal,
) -> core::DictationSafety {
    let (reply, receive) = std::sync::mpsc::sync_channel(1);
    if let Some(inbox) = app.try_state::<Inbox>() {
        let _ = inbox.0.try_send(Msg::DictationSafety {
            session,
            terminal,
            reply,
        });
    }
    // A late answer carries no action and can never release queued input.
    receive
        .recv_timeout(Duration::from_millis(100))
        .unwrap_or(core::DictationSafety::Unavailable)
}

/// The sessions in `cwd` that may be continued (`handoff`), the latest first.
pub async fn continuable(app: &AppHandle, cwd: String) -> Vec<core::handoff::Candidate> {
    let (reply, answer) = tokio::sync::oneshot::channel();
    if app
        .state::<Inbox>()
        .0
        .send(Msg::Continuable { cwd, reply })
        .await
        .is_err()
    {
        return Vec::new();
    }
    answer.await.unwrap_or_default()
}

/// Hands the core the policies that stand now (`policies`).
pub async fn set_policies(app: &AppHandle, list: Vec<core::policies::Active>) -> Result<(), String> {
    app.state::<Inbox>()
        .0
        .send(Msg::Policies(list))
        .await
        .map_err(|_| "the app is busy".to_string())
}

/// The project choices, for Settings.
#[tauri::command]
pub fn projects_list(
    state: tauri::State<'_, crate::settings::SettingsState>,
) -> std::collections::BTreeMap<String, core::ProjectPrefs> {
    state.0.lock().map(|s| s.projects.clone()).unwrap_or_default()
}

/// A project of another machine, as Settings → Projects lists it under this computer's.
#[derive(serde::Serialize, Clone, Debug, PartialEq)]
pub struct MachineProject {
    pub machine: vults_core::MachineId,
    /// The distro's name, for people.
    pub name: String,
    pub cwd: String,
    pub prefs: core::ProjectPrefs,
}

/// The project choices kept for other machines (a WSL distro's own folders), for Settings.
#[tauri::command]
pub fn machine_projects_list(state: tauri::State<'_, crate::settings::SettingsState>) -> Vec<MachineProject> {
    let Ok(settings) = state.0.lock() else {
        return Vec::new();
    };
    settings
        .machine_projects
        .iter()
        .filter(|(machine, _)| !machine.is_local())
        .flat_map(|(machine, projects)| {
            projects.iter().map(move |(cwd, prefs)| MachineProject {
                machine: machine.clone(),
                name: machine.distro().unwrap_or_default().to_string(),
                cwd: cwd.clone(),
                prefs: prefs.clone(),
            })
        })
        .collect()
}

/// One project's choices, from the settings (unhide, unmute, unpin, forget). Core applies them
/// and saves the list (`Effect::SaveProjects`), as for a quick action: one writer, no race.
/// `machine` is absent for a project of this computer.
#[tauri::command]
pub async fn project_set(
    cwd: String,
    prefs: core::ProjectPrefs,
    machine: Option<vults_core::MachineId>,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), String> {
    let machine = machine.unwrap_or_default();
    inbox
        .0
        .send(Msg::Project { machine, cwd, prefs })
        .await
        .map_err(|_| "the app is busy".to_string())
}

/// A quick action: mute, pin or hide the session's project, or undo it.
#[tauri::command]
pub async fn session_project_pref(
    agent: vults_protocol::AgentKind,
    id: String,
    machine: Option<vults_core::MachineId>,
    pref: UiProjectPref,
    on: bool,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    let session = core::SessionKey {
        machine: machine.unwrap_or_default(),
        agent,
        session_id: id,
    };
    let pref = match pref {
        UiProjectPref::Mute => core::ProjectPref::Mute,
        UiProjectPref::Pin => core::ProjectPref::Pin,
        UiProjectPref::Hide => core::ProjectPref::Hide,
    };
    inbox
        .0
        .send(Msg::User(Intent::SetProjectPref { session, pref, on }))
        .await
        .map_err(|_| ())
}

/// Settings → Activity: the week of `monday` (this week's when none), the weeks there are, and
/// the grid.
#[tauri::command]
pub async fn activity(app: AppHandle, monday: Option<String>) -> Result<crate::history::Activity, String> {
    let history = crate::settings::history(&app);
    let lang = crate::settings::lang(&app);
    tauri::async_runtime::spawn_blocking(move || {
        crate::history::activity(
            &crate::history::dir(),
            history,
            crate::history::today(),
            monday.as_deref(),
            lang,
        )
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

/// Removes the local history: every turn and day, at once.
#[tauri::command]
pub async fn clear_history(app: AppHandle) -> Result<(), String> {
    let cleared =
        tauri::async_runtime::spawn_blocking(|| crate::history::clear(&crate::history::dir())).await;
    let _ = app.emit("dictation-history", true);
    let _ = app.emit("meeting-archive-erased", ());
    cleared
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("can't clear the history: {e}"))?;
    // Its saved record is gone with the rest: the chat's next message starts a new one.
    crate::chat::forget_current(&app).await;
    Ok(())
}

/// A quick action: the session's project's bird, or none to go back to the pool's draw.
#[tauri::command]
pub async fn session_project_bird(
    agent: vults_protocol::AgentKind,
    id: String,
    machine: Option<vults_core::MachineId>,
    species: Option<String>,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    let session = core::SessionKey {
        machine: machine.unwrap_or_default(),
        agent,
        session_id: id,
    };
    inbox
        .0
        .send(Msg::User(Intent::SetProjectBird { session, species }))
        .await
        .map_err(|_| ())
}

/// The user's own name for a session; empty gives the name back to the agent.
#[tauri::command]
pub async fn session_rename(
    agent: vults_protocol::AgentKind,
    id: String,
    machine: Option<vults_core::MachineId>,
    name: String,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    let session = core::SessionKey {
        machine: machine.unwrap_or_default(),
        agent,
        session_id: id,
    };
    inbox
        .0
        .send(Msg::User(Intent::Rename { session, name }))
        .await
        .map_err(|_| ())
}

/// The answer to a quiet bird: only its flag changes; nothing reaches the agent.
#[tauri::command]
pub async fn session_hush(
    agent: vults_protocol::AgentKind,
    id: String,
    machine: Option<vults_core::MachineId>,
    hush: UiHush,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    let session = core::SessionKey {
        machine: machine.unwrap_or_default(),
        agent,
        session_id: id,
    };
    let hush = match hush {
        UiHush::Snooze => core::silence::Hush::Snooze,
        UiHush::KeepGoing => core::silence::Hush::KeepGoing,
        UiHush::Dismiss => core::silence::Hush::Dismiss,
    };
    inbox
        .0
        .send(Msg::User(Intent::Hush { session, hush }))
        .await
        .map_err(|_| ())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiHush {
    Snooze,
    KeepGoing,
    Dismiss,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UiProjectPref {
    Mute,
    Pin,
    Hide,
}

/// The pool the flock draws from: saved, and the sessions' birds are drawn again from it.
#[tauri::command]
pub async fn set_flock(
    app: AppHandle,
    flock: core::flock::Flock,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), String> {
    // Sent while the settings are locked, so the core sees choices in the order the file does.
    let mut sent = Ok(());
    crate::settings::edit(&app, |s| {
        sent = inbox.0.try_send(Msg::Flock(flock));
        // Saved only once the core has it: a full inbox leaves both as they were.
        if sent.is_ok() {
            s.flock = flock;
        }
    })?;
    sent.map_err(|_| "the app is busy".to_string())?;
    // Every page that shows it (Settings, the island's gear) follows.
    let _ = app.emit("settings", serde_json::json!({ "flock": flock }));
    Ok(())
}

/// The screen locked or unlocked (`lock`): waits for room rather than lose an unlock, and keeps
/// the order of the changes.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub async fn set_locked(app: &AppHandle, locked: bool) {
    let Some(inbox) = app.try_state::<Inbox>().map(|i| i.0.clone()) else {
        return;
    };
    let _ = inbox.send(Msg::Locked(locked)).await;
}

/// Last week's recap card read, or opened in Settings: it goes, and never comes back.
#[tauri::command]
pub async fn recap_dismiss(inbox: tauri::State<'_, Inbox>) -> Result<(), ()> {
    inbox
        .0
        .send(Msg::User(Intent::DismissRecap))
        .await
        .map_err(|_| ())
}

/// The debrief on return read, or seen and folded away: it goes for good (K2).
#[tauri::command]
pub async fn debrief_dismiss(inbox: tauri::State<'_, Inbox>) -> Result<(), ()> {
    inbox
        .0
        .send(Msg::User(Intent::DismissDebrief))
        .await
        .map_err(|_| ())
}

/// When Zeca's unasked lines come forward, for the core (`settings::set_zeca_speaks`).
pub fn set_speech(app: &AppHandle, speaks: core::speech::Speak) -> Result<(), String> {
    app.state::<Inbox>()
        .0
        .try_send(Msg::Speech(speaks))
        .map_err(|_| "the app is busy".to_string())
}

/// A full-screen app is in front, or left. Only Windows says so (its notification state); on
/// Linux the compositor tells no app, so nothing there is ever full screen to Zeca.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn set_full_screen(app: &AppHandle, full: bool) {
    if let Some(inbox) = app.try_state::<Inbox>() {
        let _ = inbox.0.try_send(Msg::FullScreen(full));
    }
}

/// The last night's debrief, for the island to tell on the user's return: only with the memory
/// on, and only a night not told before (`debrief_told`). At start-up and after each sleep.
pub async fn tell_night(app: &AppHandle) {
    if !crate::settings::memory(app) {
        return;
    }
    let told = crate::settings::debrief_told(app);
    let last = tauri::async_runtime::spawn_blocking(|| {
        vults_store::Store::open(&crate::history::dir()).and_then(|s| s.sleep_last())
    })
    .await;
    let Ok(Ok(Some(run))) = last else {
        return;
    };
    if run.debrief.trim().is_empty() || told.as_deref() >= Some(run.day.as_str()) {
        return;
    }
    if let Some(inbox) = app.try_state::<Inbox>() {
        let _ = inbox
            .0
            .send(Msg::Night {
                day: run.day,
                text: run.debrief,
            })
            .await;
    }
}

/// The digest ("While you were away") read and closed on the island.
#[tauri::command]
pub async fn digest_dismiss(inbox: tauri::State<'_, Inbox>) -> Result<(), ()> {
    inbox
        .0
        .send(Msg::User(Intent::DismissDigest))
        .await
        .map_err(|_| ())
}

/// Do not disturb until then (epoch seconds), or off: the core hears it now, and a tick comes
/// when it ends so it ends on time.
pub fn set_dnd(app: &AppHandle, until: Option<u64>) -> Result<(), String> {
    let inbox = app.state::<Inbox>();
    let at = crate::settings::dnd_instant(until);
    inbox
        .0
        .try_send(Msg::Dnd(at))
        .map_err(|_| "the app is busy".to_string())?;
    if let Some(at) = at {
        let tick = inbox.0.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep_until(at.into()).await;
            let _ = tick.send(Msg::Tick).await;
        });
    }
    Ok(())
}

/// The presence preset: core and the file change together, or neither does (as `set_flock`).
pub fn set_presence(app: &AppHandle, presence: core::Presence) -> Result<(), String> {
    let inbox = app.state::<Inbox>();
    let mut sent = Ok(());
    crate::settings::edit(app, |s| {
        sent = inbox.0.try_send(Msg::Presence(presence));
        if sent.is_ok() {
            s.presence = presence;
        }
    })?;
    sent.map_err(|_| "the app is busy".to_string())
}

/// The language changed: the core speaks it from the next view on.
pub fn set_lang(app: &AppHandle, lang: core::i18n::Lang) {
    let _ = app.state::<Inbox>().0.try_send(Msg::Lang(lang));
}

/// Zeca's look: saved, and the island wears it with the next view.
#[tauri::command]
pub async fn set_zeca_look(
    app: AppHandle,
    look: core::looks::Outfit,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), String> {
    // As `set_flock`: the core and the file change together, or neither does.
    let mut sent = Ok(());
    crate::settings::edit(&app, |s| {
        sent = inbox.0.try_send(Msg::Outfit(look));
        if sent.is_ok() {
            s.zeca_look = look;
        }
    })?;
    sent.map_err(|_| "the app is busy".to_string())?;
    // Picked on the island or in Settings: the other one marks it too.
    let _ = app.emit("settings", serde_json::json!({ "zecaLook": look }));
    Ok(())
}

/// The user's date, in their time zone; none where the OS can't say (the looks then wait).
/// On Monday from 08:00, last week's recap, once: the core gets it if last week had a turn and its
/// card was never read. The history is read at most once for each week.
fn recap_due(app: &AppHandle, state: &mut core::State, looked: &mut Option<core::looks::Date>) {
    let now = crate::history::unix_now();
    let shown = crate::settings::recap_shown_week(app);
    let Some(monday) = core::recap::card_due(now, crate::history::local_offset(now), shown.as_deref()) else {
        return;
    };
    if *looked == Some(monday) {
        return;
    }
    *looked = Some(monday);
    let entries = crate::history::turns(&crate::history::dir());
    let week = core::recap::week(state.lang, &entries, monday);
    if week.turns > 0 {
        core::reduce(
            state,
            Input::Recap {
                monday: week.monday,
                headline: week.headline,
            },
            Instant::now(),
        );
    }
}

fn keep_turn(turn: &core::turns::Turn) {
    let now = crate::history::unix_now();
    let record = crate::history::Record::new(turn, now, crate::history::local_offset(now));
    if let Err(e) = crate::history::append(&crate::history::dir(), &record) {
        tracing::warn!(error = %e, "turn not kept in the history");
    }
}

fn today() -> Option<core::looks::Date> {
    #[cfg(target_os = "linux")]
    return vults_platform::linux::today().map(|(y, m, d)| core::looks::Date::new(y, m, d));
    // The local day as the history dates its turns: the clock and the desktop's zone.
    #[cfg(not(target_os = "linux"))]
    Some(crate::history::today())
}

/// A click on a session row: bring its terminal forward.
#[tauri::command]
pub async fn session_jump(
    agent: vults_protocol::AgentKind,
    id: String,
    machine: Option<vults_core::MachineId>,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    let session = core::SessionKey {
        machine: machine.unwrap_or_default(),
        agent,
        session_id: id,
    };
    inbox
        .0
        .send(Msg::User(Intent::Jump { session }))
        .await
        .map_err(|_| ())
}

/// A global shortcut's intent (next or previous session), or a notification's *Open*. Dropped
/// when the inbox is full: a key press is not worth waiting for.
#[cfg(any(target_os = "linux", windows))]
pub fn shortcut_intent(app: &AppHandle, intent: Intent) {
    if let Some(inbox) = app.try_state::<Inbox>() {
        let _ = inbox.0.try_send(Msg::User(intent));
    }
}

/// A click on a session's bird or row: put it in front. No agent and id gives the choice back to
/// core's rule.
#[tauri::command]
pub async fn session_focus(
    agent: Option<vults_protocol::AgentKind>,
    id: Option<String>,
    machine: Option<vults_core::MachineId>,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    let session = agent.zip(id).map(|(agent, session_id)| core::SessionKey {
        machine: machine.unwrap_or_default(),
        agent,
        session_id,
    });
    inbox
        .0
        .send(Msg::User(Intent::Focus { session }))
        .await
        .map_err(|_| ())
}

/// A quick action: the session's folder in the editor or the file manager.
#[tauri::command]
pub async fn session_open_folder(
    agent: vults_protocol::AgentKind,
    id: String,
    machine: Option<vults_core::MachineId>,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    let session = core::SessionKey {
        machine: machine.unwrap_or_default(),
        agent,
        session_id: id,
    };
    inbox
        .0
        .send(Msg::User(Intent::OpenFolder { session }))
        .await
        .map_err(|_| ())
}

/// A quick action: one file of a kept step's diff, in the editor.
#[tauri::command]
pub async fn session_open_file(
    agent: vults_protocol::AgentKind,
    id: String,
    machine: Option<vults_core::MachineId>,
    step: u32,
    file: usize,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    let session = core::SessionKey {
        machine: machine.unwrap_or_default(),
        agent,
        session_id: id,
    };
    inbox
        .0
        .send(Msg::User(Intent::OpenFile { session, step, file }))
        .await
        .map_err(|_| ())
}

/// Whether `url` is exactly a local server's origin as `vults_agents::servers` writes it: this
/// computer's address and a port, nothing else (no path, no user, no other host).
fn local_origin(url: &str) -> bool {
    let Some(rest) = url
        .strip_prefix("http://")
        .or_else(|| url.strip_prefix("https://"))
    else {
        return false;
    };
    let Some((host, port)) = rest.rsplit_once(':') else {
        return false;
    };
    matches!(host, "localhost" | "127.0.0.1" | "[::1]")
        && !port.is_empty()
        && port.len() <= 5
        && port.chars().all(|c| c.is_ascii_digit())
        && port.parse::<u32>().is_ok_and(|p| (1..=65535).contains(&p))
}

/// *Open* on a session's local server (B2): where Settings → General opens links (the system
/// browser, or the preview window), from the Nest only; `system` is a Ctrl+click.
/// `machine` is the session's when it runs in a WSL distro: the server is then tried from this
/// computer first, and a code says why it does not open (`machines::servers`).
#[tauri::command]
pub async fn open_local_server(
    app: AppHandle,
    window: tauri::Webview,
    url: String,
    machine: Option<vults_core::MachineId>,
    system: Option<bool>,
) -> Result<(), String> {
    if window.label() != crate::NEST || !local_origin(&url) {
        return Err("Only a local server's address opens here.".into());
    }
    if let Some(machine) = machine.filter(|machine| !machine.is_local()) {
        crate::machines::servers::check(&app, &machine, &url).await?;
    }
    crate::preview::open_link(&app, &url, system.unwrap_or(false))
}

#[cfg(test)]
mod local_origin_tests {
    #[test]
    fn only_this_computers_origin_opens() {
        for ok in [
            "http://localhost:5173",
            "https://127.0.0.1:8443",
            "http://[::1]:3000",
        ] {
            assert!(super::local_origin(ok), "{ok}");
        }
        for bad in [
            "http://localhost:5173/x",
            "http://evil.com:80",
            "http://localhost",
            "file:///etc",
            "http://user@localhost:1",
            "http://localhost:70000",
            "javascript:alert(1)",
        ] {
            assert!(!super::local_origin(bad), "{bad}");
        }
    }
}

/// Local read-only working-tree preview for a session the core actually knows.
#[tauri::command]
pub async fn workspace_diff(
    agent: vults_protocol::AgentKind,
    id: String,
    machine: Option<vults_core::MachineId>,
    inbox: tauri::State<'_, Inbox>,
) -> Result<core::Diff, String> {
    static READ: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(1);
    let _permit = READ
        .try_acquire()
        .map_err(|_| "Repository changes are already being read")?;
    let (reply, answer) = tokio::sync::oneshot::channel();
    inbox
        .0
        .send(Msg::WorkspaceDiff {
            session: core::SessionKey {
                machine: machine.unwrap_or_default(),
                agent,
                session_id: id,
            },
            reply,
        })
        .await
        .map_err(|_| "The app is unavailable")?;
    answer.await.map_err(|_| "The app is unavailable")?
}

/// A step's whole diff, for the island's diff card; `None` once the step is gone.
#[tauri::command]
pub async fn step_diff(
    agent: vults_protocol::AgentKind,
    id: String,
    machine: Option<vults_core::MachineId>,
    step: u32,
    inbox: tauri::State<'_, Inbox>,
) -> Result<Option<core::Diff>, ()> {
    let (reply, answer) = tokio::sync::oneshot::channel();
    let session = core::SessionKey {
        machine: machine.unwrap_or_default(),
        agent,
        session_id: id,
    };
    inbox
        .0
        .send(Msg::Diff { session, step, reply })
        .await
        .map_err(|_| ())?;
    answer.await.map_err(|_| ())
}

#[tauri::command]
pub async fn alert_open(key: String, system: Option<bool>, inbox: tauri::State<'_, Inbox>) -> Result<(), ()> {
    inbox
        .0
        .send(Msg::User(Intent::OpenAlert {
            key,
            system: system.unwrap_or(false),
        }))
        .await
        .map_err(|_| ())
}

/// A click on a row of a connector's card: the core opens its link, if it has a safe one.
#[tauri::command]
pub async fn board_open(
    connector: String,
    item: String,
    system: Option<bool>,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    let system = system.unwrap_or(false);
    inbox
        .0
        .send(Msg::User(Intent::OpenRow {
            connector,
            item,
            system,
        }))
        .await
        .map_err(|_| ())
}

/// *Squash and merge* confirmed on a row: the core checks it is one the card offers.
#[tauri::command]
pub async fn board_merge(
    connector: String,
    item: String,
    window: tauri::Webview,
    inbox: tauri::State<'_, Inbox>,
) -> Result<(), ()> {
    // A click in the island or the Nest, never another page's request.
    if window.label() != ISLAND && window.label() != crate::NEST {
        return Err(());
    }
    inbox
        .0
        .send(Msg::User(Intent::MergeRow { connector, item }))
        .await
        .map_err(|_| ())
}

#[tauri::command]
pub async fn alert_dismiss(key: String, inbox: tauri::State<'_, Inbox>) -> Result<(), ()> {
    inbox
        .0
        .send(Msg::User(Intent::DismissAlert { key }))
        .await
        .map_err(|_| ())
}

/// Logical size of the island window. Fixed: the UI draws the island inside it and reports
/// the island's rectangle, which becomes the only part that takes the mouse.
/// Tall enough for the open island at its zoom (ui render.ts OPEN_ZOOM: 556 x 1.14).
pub const ISLAND_SIZE: (i32, i32) = (880, 640);

#[cfg(windows)]
type SurfaceRect = (i32, i32, i32, i32);
#[cfg(windows)]
static WINDOWS_REGIONS: std::sync::LazyLock<std::sync::Mutex<HashMap<String, SurfaceRect>>> =
    std::sync::LazyLock::new(|| std::sync::Mutex::new(HashMap::new()));

/// Native DPI can change without changing the renderer's logical rectangle.
#[cfg(windows)]
pub(crate) fn refresh_windows_region(app: &AppHandle, label: &str, scale: f64) {
    let rect = WINDOWS_REGIONS
        .lock()
        .ok()
        .and_then(|regions| regions.get(label).copied());
    if let Some(rect) = rect
        && let Some(window) = app.get_webview_window(label)
        && let Ok(hwnd) = window.hwnd()
        && !vults_platform::windows_surface::set_region(hwnd.0 as isize, rect, scale)
    {
        tracing::warn!("the desktop surface input region could not follow its display scale");
    }
}

/// The page measured what it draws; `width == 0` means nothing is shown. Each window sets its
/// own surface's region, never another's.
#[tauri::command]
pub fn layout(app: AppHandle, window: tauri::WebviewWindow, x: i32, y: i32, width: i32, height: i32) {
    if !crate::SURFACES.contains(&window.label()) || window.label() == crate::dictation_overlay::LABEL {
        return;
    }
    let _ = app.run_on_main_thread(move || {
        #[cfg(target_os = "linux")]
        if let Ok(gtk) = window.gtk_window() {
            use vults_platform::linux::{Rect, set_input_region};
            set_input_region(&gtk, window.label(), Some(Rect { x, y, width, height }));
        }
        #[cfg(windows)]
        {
            if let Ok(mut regions) = WINDOWS_REGIONS.lock() {
                regions.insert(window.label().to_owned(), (x, y, width, height));
            }
            if let Ok(scale) = window.scale_factor() {
                refresh_windows_region(window.app_handle(), window.label(), scale);
            }
        }
        #[cfg(not(any(target_os = "linux", windows)))]
        let _ = (window, x, y, width, height);
    });
}

/// The island's chat needs the keyboard; everything else must never take it from the user's
/// terminal. Asked by the window itself.
#[tauri::command]
pub fn surface_keyboard(app: AppHandle, window: tauri::WebviewWindow, on: bool, exclusive: Option<bool>) {
    if !crate::SURFACES.contains(&window.label()) || window.label() == crate::dictation_overlay::LABEL {
        return;
    }
    let _ = app.run_on_main_thread(move || {
        #[cfg(target_os = "linux")]
        if let Ok(gtk) = window.gtk_window() {
            vults_platform::linux::set_keyboard(&gtk, on, exclusive.unwrap_or(false));
        }
        // Only a layer-shell surface has an exclusive mode.
        #[cfg(not(target_os = "linux"))]
        let _ = exclusive;
        #[cfg(windows)]
        {
            use std::collections::HashMap;
            use std::sync::Mutex;
            // Per surface: the window that had the keyboard before it took it.
            static BEFORE: Mutex<Option<HashMap<String, isize>>> = Mutex::new(None);
            let own = window.hwnd().map(|h| h.0 as isize).ok();
            let mut before = BEFORE.lock().unwrap_or_else(|e| e.into_inner());
            let before = before.get_or_insert_with(HashMap::new);
            if on && let Some(previous) = own.and_then(vults_platform::windows_surface::foreground_before) {
                before.insert(window.label().to_owned(), previous);
            }
            let _ = window.set_focusable(on);
            if !on && let (Some(own), Some(previous)) = (own, before.remove(window.label())) {
                vults_platform::windows_surface::give_back(own, previous);
            }
        }
        if on {
            let _ = window.set_focus();
        }
    });
}

/// Without a compositor to center it: the top center of the current monitor.
#[cfg(windows)]
pub(crate) fn surface_monitor(win: &tauri::WebviewWindow) -> Option<tauri::Monitor> {
    crate::settings::monitor(win.app_handle())
        .and_then(|name| {
            win.available_monitors()
                .ok()?
                .into_iter()
                .find(|m| m.name() == Some(&name))
        })
        .or_else(|| win.current_monitor().ok().flatten())
        .or_else(|| win.primary_monitor().ok().flatten())
}

pub fn place_top_center(win: &tauri::WebviewWindow) {
    let (width, height) = ISLAND_SIZE;
    let _ = win.set_size(tauri::LogicalSize::new(width, height));
    #[cfg(windows)]
    let monitor = surface_monitor(win);
    #[cfg(not(windows))]
    let monitor = win.current_monitor().ok().flatten();
    if let Some(monitor) = monitor {
        let scale = monitor.scale_factor();
        let screen = monitor.size().to_logical::<f64>(scale);
        let origin = monitor.position().to_logical::<f64>(scale);
        let x = origin.x + (screen.width - f64::from(width)) / 2.0;
        // A taskbar or app bar at the top of the screen keeps its strip: the island hangs below it.
        #[cfg(windows)]
        let top = monitor
            .work_area()
            .position
            .to_logical::<f64>(scale)
            .y
            .max(origin.y);
        #[cfg(not(windows))]
        let top = origin.y;
        let position = tauri::LogicalPosition::new(x, top);
        #[cfg(windows)]
        let _ = win.set_position(position.to_physical::<i32>(scale));
        #[cfg(not(windows))]
        let _ = win.set_position(position);
    }
}

#[cfg(any(target_os = "linux", windows))]
pub(crate) fn voice_command(
    app: &AppHandle,
    text: String,
    ticket: crate::dictation::worker::Ticket,
    replacements: Vec<(String, String)>,
) -> Result<(), String> {
    let enabled = app
        .state::<crate::settings::SettingsState>()
        .0
        .lock()
        .is_ok_and(|saved| saved.dictation_command_apps);
    #[cfg(windows)]
    let enabled = enabled && crate::voice_commands::needs_application_catalog(&text);
    let applications = enabled.then(vults_platform::applications::installed);
    app.state::<Inbox>()
        .0
        .try_send(Msg::VoiceCommand {
            text,
            ticket,
            replacements,
            applications,
        })
        .map_err(|_| "The voice command worker is unavailable.".into())
}

#[cfg(target_os = "linux")]
pub(crate) async fn flock_command(
    app: &AppHandle,
    kind: crate::voice_commands::flock::Kind,
    ticket: crate::dictation::worker::Ticket,
    deadline: Instant,
    scopes: (bool, bool, bool),
) -> Result<String, ()> {
    let (reply, receive) = tokio::sync::oneshot::channel();
    app.state::<Inbox>()
        .0
        .send(Msg::FlockCommand(crate::voice_commands::flock::Request {
            kind,
            ticket,
            deadline,
            scopes,
            reply,
        }))
        .await
        .map_err(|_| ())?;
    receive.await.map_err(|_| ())?
}

#[cfg(any(target_os = "linux", windows))]
pub(crate) fn cancel_voice_commands<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    if let Some(inbox) = app.try_state::<Inbox>() {
        let _ = inbox.0.try_send(Msg::CancelVoiceCommands);
    }
}

#[cfg(any(target_os = "linux", windows))]
pub(crate) async fn question(app: &AppHandle, command: crate::questions::Command) -> Result<(), String> {
    app.state::<Inbox>()
        .0
        .send(Msg::Question(command))
        .await
        .map_err(|_| "The app is busy.".into())
}
#[cfg(any(target_os = "linux", windows))]
pub(crate) fn question_try(app: &AppHandle, command: crate::questions::Command) {
    if let Some(inbox) = app.try_state::<Inbox>() {
        let _ = inbox.0.try_send(Msg::Question(command));
    }
}

#[cfg(target_os = "linux")]
pub(crate) fn realtime_command(
    app: &AppHandle,
    request: crate::realtime::routing::Request,
) -> Result<(), vults_chat::realtime::transport::Failure> {
    app.state::<Inbox>()
        .0
        .try_send(Msg::RealtimeCommand(request))
        .map_err(|_| vults_chat::realtime::transport::Failure::Busy)
}

/// Read-only parser/resolver query; never enters the voice dispatcher or effect loop.
pub(crate) async fn voice_command_preview(
    app: &AppHandle,
    text: String,
    replacements: Vec<(String, String)>,
    applications: Option<Vec<vults_platform::applications::Application>>,
) -> Result<crate::voice_commands::preview::Preview, String> {
    let (reply, answer) = tokio::sync::oneshot::channel();
    app.state::<Inbox>()
        .0
        .try_send(Msg::VoicePreview {
            text,
            replacements,
            applications,
            reply,
        })
        .map_err(|_| "The command check is unavailable.")?;
    tokio::time::timeout(Duration::from_secs(2), answer)
        .await
        .map_err(|_| "The command check timed out.")?
        .map_err(|_| "The command check is unavailable.".into())
}

#[cfg(test)]
#[cfg(not(windows))]
mod tests {
    use std::sync::{Arc, Mutex};

    use tauri::{Listener, Manager, WebviewUrl, WebviewWindowBuilder};

    use super::*;

    #[test]
    fn requests_must_still_have_a_live_transport_and_ack_budget() {
        let now = Instant::now();
        let (reply, held) = ReplyHandle::local();
        assert!(request_live(&reply, now, now));
        assert!(!request_live(
            &reply,
            now,
            now + vults_protocol::limits::ACK_TIMEOUT
        ));
        drop(held);
        assert!(!request_live(&reply, now, now));
    }

    #[test]
    fn early_metrics_wait_for_their_session_and_expire_without_creating_one() {
        let mut early = EarlyMetrics::default();
        let now = Instant::now();
        let key = |id: &str| core::SessionKey {
            machine: vults_core::MachineId::local(),
            agent: vults_protocol::AgentKind::Claude,
            session_id: id.into(),
        };
        let report = vults_agents::metrics::Snapshot {
            context_percent: Some(42.0),
            ..Default::default()
        };
        early.remember(key("first"), report.clone(), now);
        assert_eq!(early.take(&key("other"), now), None);
        assert_eq!(early.take(&key("first"), now), Some(report.clone()));
        assert_eq!(early.take(&key("first"), now), None);
        for id in 0..129 {
            early.remember(key(&id.to_string()), report.clone(), now);
        }
        assert_eq!(early.0.len(), 128);
        assert_eq!(early.take(&key("0"), now + Duration::from_secs(60)), None);
        early.remember(key("fresh"), report.clone(), now + Duration::from_secs(61));
        assert_eq!(early.0.len(), 1);
        assert_eq!(
            early.take(&key("fresh"), now + Duration::from_secs(62)),
            Some(report)
        );
    }

    /// What each window heard, as (event, payload).
    type Heard = Arc<Mutex<Vec<(String, String)>>>;

    fn window(app: &tauri::App<tauri::test::MockRuntime>, label: &str) -> Heard {
        let win = WebviewWindowBuilder::new(app, label, WebviewUrl::default())
            .build()
            .unwrap();
        let heard: Heard = Arc::default();
        for event in ["view", "pointer"] {
            let heard = heard.clone();
            win.listen(event, move |e| {
                heard
                    .lock()
                    .unwrap()
                    .push((event.to_string(), e.payload().to_string()));
            });
        }
        heard
    }

    #[test]
    fn every_surface_gets_the_same_view_and_island_events_stay_on_the_island() {
        let app = tauri::test::mock_app();
        app.manage(LastView::default());
        let island = window(&app, ISLAND);
        let other = window(&app, "test-surface");
        // Like a page's plain `listen` (bridge.ts): it hears every target, so it counts copies.
        let copies = Arc::new(Mutex::new(0));
        let count = copies.clone();
        app.listen_any("view", move |_| *count.lock().unwrap() += 1);

        let view = State::default().view();
        publish_view(app.handle(), &view);
        assert_eq!(
            *copies.lock().unwrap(),
            1,
            "one view per change, however many windows"
        );
        let _ = app.emit_to(ISLAND, "pointer", true);

        let payload = serde_json::to_string(&view).unwrap();
        let island = island.lock().unwrap().clone();
        let other = other.lock().unwrap().clone();
        assert_eq!(
            island,
            vec![
                ("view".into(), payload.clone()),
                ("pointer".into(), "true".into())
            ]
        );
        assert_eq!(
            other,
            vec![("view".into(), payload)],
            "one view, no island-only event"
        );
        // A surface that opens later asks for the view it missed.
        assert_eq!(current_view(app.state::<LastView>()), Some(view));
    }

    #[test]
    fn the_chats_own_request_is_never_a_card() {
        let event = |zeca: bool| vults_protocol::Event {
            v: vults_protocol::VERSION,
            id: "r".into(),
            agent: vults_protocol::AgentKind::Claude,
            agent_name: None,
            event: "PermissionRequest".into(),
            wants_reply: true,
            zeca,
            terminal: Default::default(),
            payload: serde_json::json!({
                "hook_event_name": "PermissionRequest",
                "session_id": "s",
                "tool_name": "Bash",
                "tool_input": { "command": "ls" },
            }),
        };
        let session = parse(&event(false), &vults_protocol::MachineId::local());
        assert!(matches!(session, Some(Input::Agent(_))) && is_card(&session));
        // Even one that says it waits (a hand-written line): declined, the terminal asks.
        let chat = parse(&event(true), &vults_protocol::MachineId::local());
        assert!(matches!(chat, Some(Input::Chat(_))) && !is_card(&chat));
    }
}

/// A Claude Code session's name, written by its distro's bridge ([`ops::SESSION_NAME`]).
#[cfg(any(target_os = "linux", windows))]
async fn name_in_distro(app: &AppHandle, session: &core::SessionKey, name: String) -> Result<(), String> {
    use vults_protocol::bridge::ops;
    let requests = crate::machines::agents::reach(app, &session.machine).map_err(|e| format!("{e:?}"))?;
    let asked = ops::SessionName {
        agent: "claude".into(),
        session: session.session_id.clone(),
        name,
    };
    crate::machines::agents::call::<ops::Nothing>(
        &requests,
        ops::SESSION_NAME,
        &asked,
        crate::machines::agents::CALL_TIMEOUT,
    )
    .await
    .map(|_| ())
    .map_err(|e| format!("{e:?}"))
}

#[cfg(not(any(target_os = "linux", windows)))]
async fn name_in_distro(_: &AppHandle, _: &core::SessionKey, _: String) -> Result<(), String> {
    Err("no distro here".into())
}
