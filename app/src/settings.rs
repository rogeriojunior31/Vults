//! The app's own settings, `~/.config/vults/settings.json`. Versioned so a later release
//! can migrate an older file instead of guessing.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

/// Bump when a key is added or changes meaning: from 0.1.1 on, an older release then keeps a
/// copy of the file before it writes back only the keys it knows. 0.1.0 does not read it.
const VERSION: u32 = 55;

/// The `data-theme` of every window. The three SP Night themes come from the sp-night palette.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, Default, PartialEq)]
#[serde(rename_all = "kebab-case")]
pub enum Theme {
    Light,
    SpNightPaulista,
    SpNightGaroa,
    SpNightJaragua,
    /// Named `black` before version 45.
    #[default]
    #[serde(alias = "black", other)]
    Dark,
}

/// Where the island sits on Windows: at the top of the screen, or on the taskbar (at the middle of
/// its free stretch, or beside its status icons), at whichever edge the taskbar is.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, Default, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum IslandSpot {
    TaskbarCenter,
    TaskbarStatus,
    /// A word from a later release reads as the top.
    #[default]
    #[serde(other)]
    Top,
}

impl IslandSpot {
    fn is_top(&self) -> bool {
        *self == IslandSpot::Top
    }
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Settings {
    pub version: u32,
    /// Windows-only overrides; an empty chord disables an action, absent keeps its default.
    #[serde(default)]
    pub windows_shortcuts: BTreeMap<String, String>,
    /// Connector id → enabled. Off until the user turns one on.
    #[serde(default)]
    pub connectors: BTreeMap<String, bool>,
    /// Built-in cached GitHub reads; disabling does not stop the human-facing connector.
    #[serde(default = "yes")]
    pub zeca_github_snapshot: bool,
    /// Independent default-off cached reads for GitLab and Gitea in supported companion chats.
    #[serde(default)]
    pub zeca_connector_snapshots: BTreeMap<String, bool>,
    /// Repository/account-bound cached grants, independent for each built-in specialist and service.
    #[serde(default)]
    pub specialist_connector_snapshots:
        BTreeMap<String, BTreeMap<String, crate::specialist_snapshots::Grant>>,
    /// Live GitHub tools, with a human card for writes; off by default.
    #[serde(default)]
    pub zeca_github_work_item: bool,
    #[serde(default = "yes")]
    pub sounds: bool,
    /// How loud the sounds are, in percent; 50 is how loud 0.1.0 played them.
    #[serde(default = "volume")]
    pub volume: u8,
    /// Seconds the open island waits, once the pointer leaves, before folding.
    #[serde(default = "fold_after")]
    pub fold_after: u32,
    /// Hovering opens the island all the way, not only the pill. Off until the user turns it on
    /// (from version 11).
    #[serde(default)]
    pub open_on_hover: bool,
    /// Permissions the user chose to always allow (exact tool and target, per project), on this
    /// computer. Another machine's are in `machine_rules`.
    #[serde(default)]
    pub rules: Vec<vults_core::Rule>,
    /// The same, for another machine (a WSL distro), each naming it (from version 53). Apart from
    /// `rules`: a release from before machines reads no machine, and would take a distro's rule
    /// for this computer's.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub machine_rules: Vec<vults_core::Rule>,
    /// The monitor the island sits on, by maker and model; `None` lets the compositor choose.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub monitor: Option<String>,
    /// Where the island sits on Windows (from version 55); the top of the screen elsewhere.
    #[serde(default, skip_serializing_if = "IslandSpot::is_top")]
    pub island_spot: IslandSpot,
    /// The API chat's provider (an id from `vults_chat::providers`).
    #[serde(default = "api_provider")]
    pub api_provider: String,
    /// Provider id → the model chosen for it. Keys never live here: only in the keyring.
    #[serde(default)]
    pub api_models: BTreeMap<String, String>,
    /// Show what is playing on the island. Off until the user turns it on.
    #[serde(default)]
    pub now_playing: bool,
    /// The voice model the chat's mic uses; none keeps voice off.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice_model: Option<String>,
    /// What the user speaks: a code (`pt`), `auto` to detect it, absent to follow the system.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice_language: Option<String>,
    /// External clients may request text questions; capture still requires a physical key.
    #[serde(default)]
    pub question_agents: bool,
    /// Antigravity's shell commands that none of its own rules covers wait on a card. Off by default.
    #[serde(default)]
    pub antigravity_approvals: bool,
    /// Settings → Labs: each beta feature the user turned on or off, by its key
    /// (`vults_core::labs`). A missing key is off; one no longer in the table is kept, unread.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub labs: BTreeMap<String, bool>,
    /// Settings → Machines: the WSL distros turned on, each with a click that said what is
    /// copied into it. Vults starts each with the app and holds it up while the Lab `wsl` is on;
    /// the two programs in it are then updated with no new click (docs/dev/wsl.md, Q3, Q6). A
    /// distro is its name (Q7). Absent in a file from before machines: none.
    #[serde(default, skip_serializing_if = "std::collections::BTreeSet::is_empty")]
    pub machines: std::collections::BTreeSet<vults_core::MachineId>,
    /// Settings → Machines: the WSL distro whose `gh` and login Connections use, chosen by the
    /// user (docs/dev/wsl.md, Q5). Absent: this computer's. Only read while that distro is
    /// turned on and the Lab `wsl` is; a version from before it drops it, which is this
    /// computer's `gh` again.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub connector_machine: Option<vults_core::MachineId>,
    /// Settings → Machines: the WSL distro whose `glab` and login Connections use, chosen apart
    /// from `gh`'s (docs/dev/wsl.md, G2). Absent: this computer's. Read as `connector_machine`
    /// is; a version from before it drops it, which is this computer's `glab` again.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gitlab_machine: Option<vults_core::MachineId>,
    /// Explicit permission to paste into validated native X11 editors. Off by default.
    #[serde(default)]
    pub dictation_insert: bool,
    #[serde(default = "yes")]
    pub dictation_caption: bool,
    #[serde(default = "yes")]
    pub dictation_sound: bool,
    #[serde(default = "yes")]
    pub dictation_commands: bool,
    #[serde(default)]
    pub dictation_command_media: bool,
    #[serde(default)]
    pub dictation_command_apps: bool,
    #[serde(default)]
    pub dictation_command_output: bool,
    #[serde(default)]
    pub dictation_cleanup: bool,
    /// A lost ledger cannot silently renew an already authorized request budget.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dictation_cleanup_budget: Option<String>,
    /// Independent consent; toggling it never resets the durable request ledger.
    #[serde(default)]
    pub meeting_summary: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub meeting_summary_budget: Option<String>,
    #[serde(default)]
    pub voice_realtime: crate::realtime::Consent,
    #[serde(default)]
    pub voice_consultation: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice_consultation_budget: Option<String>,
    #[serde(default)]
    pub voice_codex_consultation: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice_codex_consultation_budget: Option<String>,
    #[serde(default = "natural_style")]
    pub dictation_style: vults_dictation::cleanup::Style,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dictation_write_in: Option<vults_dictation::cleanup::Language>,
    #[serde(default)]
    pub dictation_sessions_english: bool,
    #[serde(default)]
    pub dictation_command_chat: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dictation_microphone: Option<String>,
    #[serde(default = "yes")]
    pub dictation_cut_repeats: bool,
    #[serde(default = "yes")]
    pub dictation_retry_base: bool,
    #[serde(default)]
    pub dictation_vocabulary: bool,
    #[serde(default)]
    pub dictation_project_vocabulary: bool,
    #[serde(default = "yes")]
    pub dictation_spoken_code: bool,
    #[serde(default = "yes")]
    pub dictation_cancel_by_voice: bool,
    #[serde(default)]
    pub dictation_music: vults_platform::music::Mode,
    #[serde(default = "yes")]
    pub dictation_double_tap: bool,
    #[serde(default = "yes")]
    pub dictation_space_lock: bool,
    #[serde(default = "yes")]
    pub dictation_escape_cancel: bool,
    #[serde(default = "dictation_keep")]
    pub dictation_keep: String,
    /// Zeca's species, a renderer id (`ui/src/character/flock/species.ts`); an unknown one draws
    /// the black vulture.
    #[serde(default = "zeca_species")]
    pub zeca_species: String,
    /// What Zeca wears: the calendar's look (`auto`), none, or one look for good.
    #[serde(default)]
    pub zeca_look: vults_core::looks::Outfit,
    /// Where the other sessions' birds are drawn from.
    #[serde(default)]
    pub flock: vults_core::flock::Flock,
    /// Now and then a vulture from outside the flock crosses the sky.
    #[serde(default = "yes")]
    pub visitors: bool,
    /// The presence preset: *Island*, *Panel*, *Quiet* or *Paused*. Version 4 knew only the first
    /// two, under the same key and words, so its file reads as is.
    #[serde(default)]
    pub presence: crate::panel::Presence,
    /// Desktop notifications: a session finished or failed, a card waiting.
    #[serde(default = "yes")]
    pub notifications: bool,
    /// A finish makes no sound or reveal while its session's terminal is in front (FF3). Cards
    /// always sound; where the active window cannot be read, nothing changes.
    #[serde(default = "yes")]
    pub quiet_when_watching: bool,
    /// The computer does not suspend while agents work (a logind `sleep` inhibitor; the screen
    /// still locks).
    #[serde(default = "yes")]
    pub keep_awake: bool,
    /// Zeca, the companion who chats and listens. Off, the flock still works (ADR 0005).
    #[serde(default = "yes")]
    pub zeca: bool,
    /// The corner widget's corner; none (the default) for no widget.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub widget: Option<crate::widget::Corner>,
    /// Where links open (B1): the system browser, or the preview window while its Lab is on.
    #[serde(default, skip_serializing_if = "OpenLinks::is_system")]
    pub open_links: OpenLinks,
    /// Mute, pin or hide, per project folder (from version 8), and its bird (from version 12).
    /// The user's own names for sessions, the latest last (`core::State::session_names`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub session_names: Vec<(vults_core::SessionKey, String)>,
    /// This computer's projects; another machine's are in `machine_projects`.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub projects: BTreeMap<String, vults_core::ProjectPrefs>,
    /// The same choices for projects of another machine (a WSL distro), by machine, then by
    /// folder (from version 53). Apart from `projects`, so a release from before machines still
    /// reads this computer's.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub machine_projects: BTreeMap<vults_core::MachineId, BTreeMap<String, vults_core::ProjectPrefs>>,
    /// The daily budget, in cents of a US dollar (W9, from version 20): spent, Vults starts no new
    /// session that day. Absent, none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub budget_daily_cents: Option<u32>,
    /// The budget's step already told today (`2026-10-11:1`: 80 %; `:2`: spent), so a restart
    /// does not tell it again (version 20).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub budget_told: Option<String>,
    /// Do not disturb until then, in seconds since the Unix epoch; absent when off (from
    /// version 9). Past, it is off.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dnd_until: Option<u64>,
    /// Keep the local history of agent turns, for Settings → Activity (from version 13).
    #[serde(default = "yes")]
    pub history: bool,
    /// The Monday of the last week whose recap card was read, so it never comes back (from
    /// version 14).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recap_shown_week: Option<String>,
    /// The language the app speaks (`en`, `pt-BR`, `es`, `zh`); absent follows the system (from
    /// version 15).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub language: Option<String>,
    #[serde(default)]
    pub theme: Theme,
    /// Read Codex's plan usage every few minutes (a request to OpenAI, through the network gate).
    /// Off on a new install; a file from before version 16 has none, and gets it on when a
    /// `codex` is installed, so an upgrade keeps the meters it showed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub codex_usage: Option<bool>,
    /// Read Claude Code allowance through its native CLI, independently of statusLine.
    #[serde(default)]
    pub claude_usage: bool,
    /// Read Claude Code's sign-in to read and use Claude's banked resets (ADR 0007, option C):
    /// the one place Vults reads another application's credential. Off by default.
    #[serde(default)]
    pub claude_resets: bool,
    /// Automatic refresh of the public model-price catalog, never session data.
    #[serde(default)]
    pub price_updates: bool,
    /// Days the local usage scan keeps (U7).
    #[serde(default = "usage_keep_default")]
    pub usage_keep_days: u32,
    /// The user's own price for a model: like another one, or their rates (U7).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub price_overrides: BTreeMap<String, vults_agents::prices::Override>,
    /// May Vults look at its releases on GitHub (FF4)? Nothing is requested before a yes.
    #[serde(default)]
    pub update_consent: crate::update::rules::Consent,
    /// The chat's Claude Code and Codex read the user's own setup (their `CLAUDE.md`, skills,
    /// MCPs, hooks and allow rules; a project's only where Claude Code already trusts it).
    #[serde(default = "yes")]
    pub native_chat: bool,
    /// The engine a new conversation starts with while Claude Code's or Codex's plan is at its
    /// limit (t3code's fallback): `claude`, `codex` or `api`; none keeps the chosen one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub chat_fallback: Option<String>,
    /// The engine *New conversation* starts with: `claude`, `codex` or `api`; none keeps the one
    /// the conversation before used.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub chat_engine: Option<String>,
    /// A small model names a conversation after its first reply (T3); a request on the user's
    /// behalf, off until they turn it on.
    #[serde(default)]
    pub chat_titles: bool,
    /// After this many days without activity a conversation's engine process is released (T7's
    /// settling, with its Lab on); none keeps it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub chat_settle_days: Option<u32>,
    /// Who answers the chat's permissions (ADR 0002, from version 22): a card every time until
    /// the user chooses their policies or full access.
    #[serde(default, skip_serializing_if = "ChatAccess::is_ask")]
    pub chat_access: ChatAccess,
    /// Permission level selected separately for each built-in or custom specialist profile.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub specialist_access: BTreeMap<String, ChatAccess>,
    #[serde(default)]
    pub specialist_github: BTreeMap<String, crate::specialist_github::Grant>,
    /// The chat's model and effort per folder (`""` for its own empty one), then per engine
    /// (`claude`, `codex`). Read only to move it into the project record (`projects.rs`), once.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub chat_picks: BTreeMap<String, BTreeMap<String, Pick>>,
    /// The user's instructions for Zeca per project folder (section 4, step 2). Read only to move
    /// them into the project record (`projects.rs`), once.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub project_instructions: BTreeMap<String, String>,
    /// The user's actions per project folder (section 4, step 7). Read only to move them into the
    /// project record (`projects.rs`), once.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub project_actions: BTreeMap<String, Vec<ProjectAction>>,
    /// The worktrees Vults made for conversations (section 4, step 8), by folder: only these are
    /// offered for removal when their conversation goes; a worktree of the user's never is.
    #[serde(default, skip_serializing_if = "std::collections::BTreeSet::is_empty")]
    pub chat_worktrees: std::collections::BTreeSet<String>,
    /// The Nest's window as the user last left it, in logical pixels (from version 21); absent,
    /// it opens at its default size.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub nest_size: Option<(u32, u32)>,
    /// Zeca's web tools for the API chat (Z7): a search and a page read, requests on the user's
    /// behalf (ADR 0004). Off until the user turns them on.
    #[serde(default)]
    pub web: bool,
    /// Zeca's memory (M4): a journal of what the flock and the chat did, kept on this computer.
    /// Off until the user turns it on.
    #[serde(default)]
    pub memory: bool,
    /// Each past day of the journal summed up by a small model (M4): a request on the user's
    /// behalf (ADR 0004), off until the user turns it on, and only with the memory on.
    #[serde(default)]
    pub journal_summary: bool,
    /// The day the daily summary was turned on: only days from then go to the model, never the
    /// journal kept before the user said yes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub journal_summary_since: Option<String>,
    /// Recall also by meaning, through a local Ollama on `127.0.0.1` (M5). Off until the user
    /// turns it on, and only with the memory on.
    #[serde(default)]
    pub local_embeddings: bool,
    /// After a conversation, a small model proposes what Zeca should remember (M6): a request on
    /// the user's behalf (ADR 0004), off until turned on, and only with the memory on.
    #[serde(default)]
    pub memory_suggest: bool,
    /// At night, a small model reads Zeca's facts and the last days' summaries to propose merges
    /// and write a debrief (M8): a request on the user's behalf (ADR 0004), off until turned on.
    #[serde(default)]
    pub sleep: bool,
    /// When Zeca's unasked lines come forward: `now` (at most 4 an hour), `debrief` (on the
    /// user's return) or `never` (K1).
    #[serde(default)]
    pub zeca_speaks: vults_core::speech::Speak,
    /// The day of the last nightly debrief told and read on the island, so it never comes back.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub debrief_told: Option<String>,
    /// Scheduled tasks run (section 5, with their Lab): each run calls an engine on the user's
    /// behalf with no click at that moment, so it is a gate feature of its own, off until turned on.
    #[serde(default)]
    pub routines: bool,
    /// The search engine: `brave`, `tavily` or `searxng`.
    #[serde(default = "web_engine")]
    pub web_engine: String,
    /// The user's own SearXNG, when that is the engine.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub searxng_url: Option<String>,
    /// Answering cards from a paired phone (ADR 0002, L2): its relay's requests are on the user's
    /// behalf (ADR 0004). Off until the user turns it on (from version 17).
    #[serde(default)]
    pub phone: bool,
    /// How the phone is reached: `relay` (a relay's URL) or `direct` (this computer listens on an
    /// address of a LAN or a tailnet).
    #[serde(default = "phone_transport")]
    pub phone_transport: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub phone_relay: Option<String>,
    /// Where this computer listens for the phone in `direct`: an IP address and a port.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub phone_listen: Option<String>,
    /// The first-run setup was finished or skipped (from version 52). A file from before it has
    /// none and counts as done: only a new install opens the setup by itself.
    #[serde(default = "yes")]
    pub setup_done: bool,
}

fn phone_transport() -> String {
    "relay".into()
}

fn web_engine() -> String {
    "brave".into()
}

/// Who answers the chat's permission cards (ADR 0002). Whatever it is, a deny in a policy denies,
/// and every answer is on the audit log.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum ChatAccess {
    /// A card for every call no Always rule covers.
    #[default]
    Ask,
    /// The user's accepted policies answer what they cover; the rest asks.
    Policies,
    /// Everything runs with no card, but a destructive call, what a policy denies or asks first,
    /// and nothing once the conversation read content from outside.
    Full,
}

impl ChatAccess {
    fn is_ask(&self) -> bool {
        *self == Self::Ask
    }
}

/// A model and an effort for the chat's CLI; none is the CLI's own default.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Pick {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effort: Option<String>,
}

fn zeca_species() -> String {
    "atratus".into()
}

fn api_provider() -> String {
    "anthropic".into()
}

fn yes() -> bool {
    true
}

/// Percent; a larger number in the file plays at full volume.
const VOLUME_MAX: u8 = 100;

fn volume() -> u8 {
    50
}

/// The choices the settings offer; anything else in the file is brought into this range.
const FOLD_AFTER: std::ops::RangeInclusive<u32> = 5..=120;

fn natural_style() -> vults_dictation::cleanup::Style {
    vults_dictation::cleanup::Style::Natural
}

fn dictation_keep() -> String {
    "30".into()
}

fn fold_after() -> u32 {
    15
}

impl Settings {
    /// Every *Always* rule, of every machine, for the core.
    pub fn all_rules(&self) -> Vec<vults_core::Rule> {
        self.rules.iter().chain(&self.machine_rules).cloned().collect()
    }

    /// The distros to hold a bridge in: those turned on, while the Lab is. This computer is
    /// never one, whatever a hand-edited file lists.
    pub fn machines_on(&self) -> std::collections::BTreeSet<vults_core::MachineId> {
        if !vults_core::labs::on(&self.labs, vults_core::labs::Lab::Wsl) {
            return std::collections::BTreeSet::new();
        }
        self.machines.iter().filter(|m| !m.is_local()).cloned().collect()
    }

    /// *Forget this machine*: its *Always* rules and its project choices go. A distro is its
    /// name, so one created again under it would be answered by them (docs/dev/wsl.md, K10).
    /// This computer is never forgotten.
    pub fn forget_machine(&mut self, machine: &vults_core::MachineId) {
        if machine.is_local() {
            return;
        }
        self.machine_rules.retain(|rule| &rule.machine != machine);
        self.machine_projects.remove(machine);
        if self.connector_machine.as_ref() == Some(machine) {
            self.connector_machine = None;
        }
        if self.gitlab_machine.as_ref() == Some(machine) {
            self.gitlab_machine = None;
        }
    }

    /// Keeps the rules the core saved: this computer's under `rules`, as ever, the others apart.
    pub fn set_rules(&mut self, all: Vec<vults_core::Rule>) {
        (self.rules, self.machine_rules) = all.into_iter().partition(|rule| rule.machine.is_local());
    }

    /// Every project's choices, by machine and folder, for the core.
    pub fn project_prefs(&self) -> BTreeMap<vults_core::ProjectKey, vults_core::ProjectPrefs> {
        let here = self
            .projects
            .iter()
            .map(|(folder, prefs)| (vults_core::ProjectKey::local(folder.as_str()), prefs.clone()));
        let elsewhere = self
            .machine_projects
            .iter()
            // A hand-edited file may list this computer there: `projects` is where it is read.
            .filter(|(machine, _)| !machine.is_local())
            .flat_map(|(machine, projects)| {
                projects.iter().map(move |(folder, prefs)| {
                    let project = vults_core::ProjectKey {
                        machine: machine.clone(),
                        folder: folder.clone(),
                    };
                    (project, prefs.clone())
                })
            });
        here.chain(elsewhere).collect()
    }

    /// Keeps the choices the core saved: this computer's under `projects`, as ever, the others by
    /// their machine.
    pub fn set_project_prefs(&mut self, all: &BTreeMap<vults_core::ProjectKey, vults_core::ProjectPrefs>) {
        self.projects.clear();
        self.machine_projects.clear();
        for (project, prefs) in all {
            let folders = if project.machine.is_local() {
                &mut self.projects
            } else {
                self.machine_projects.entry(project.machine.clone()).or_default()
            };
            folders.insert(project.folder.clone(), prefs.clone());
        }
    }

    #[cfg(any(target_os = "linux", windows, test))]
    pub fn command_chat(&self) -> bool {
        self.dictation_commands && self.dictation_command_chat && self.zeca
    }

    pub fn dictation_capture_options(&self) -> vults_audio::CaptureOptions {
        vults_audio::CaptureOptions {
            device: self.dictation_microphone.clone(),
            max_seconds: 600,
        }
    }

    #[cfg(any(target_os = "linux", windows, test))]
    pub fn dictation_options(&self) -> vults_dictation::GestureOptions {
        vults_dictation::GestureOptions {
            double_tap: self.dictation_double_tap,
            space_lock: self.dictation_space_lock,
            escape_cancel: self.dictation_escape_cancel,
        }
    }
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            windows_shortcuts: BTreeMap::new(),
            version: VERSION,
            connectors: BTreeMap::new(),
            zeca_github_snapshot: true,
            zeca_connector_snapshots: BTreeMap::new(),
            specialist_connector_snapshots: BTreeMap::new(),
            zeca_github_work_item: false,
            sounds: true,
            volume: volume(),
            fold_after: fold_after(),
            open_on_hover: false,
            rules: Vec::new(),
            machine_rules: Vec::new(),
            budget_daily_cents: None,
            budget_told: None,
            monitor: None,
            island_spot: IslandSpot::Top,
            api_provider: api_provider(),
            api_models: BTreeMap::new(),
            now_playing: false,
            voice_model: None,
            voice_language: None,
            question_agents: false,
            antigravity_approvals: false,
            labs: BTreeMap::new(),
            machines: std::collections::BTreeSet::new(),
            connector_machine: None,
            gitlab_machine: None,
            dictation_insert: false,
            dictation_caption: true,
            dictation_sound: true,
            dictation_commands: true,
            dictation_command_media: false,
            dictation_command_apps: false,
            dictation_command_output: false,
            dictation_cleanup: false,
            dictation_cleanup_budget: None,
            meeting_summary: false,
            meeting_summary_budget: None,
            voice_realtime: crate::realtime::Consent::default(),
            voice_consultation: false,
            voice_consultation_budget: None,
            voice_codex_consultation: false,
            voice_codex_consultation_budget: None,
            dictation_style: natural_style(),
            dictation_write_in: None,
            dictation_sessions_english: false,
            dictation_command_chat: false,
            dictation_microphone: None,
            dictation_cut_repeats: true,
            dictation_retry_base: true,
            dictation_vocabulary: false,
            dictation_project_vocabulary: false,
            dictation_spoken_code: true,
            dictation_cancel_by_voice: true,
            dictation_music: Default::default(),
            dictation_double_tap: true,
            dictation_space_lock: true,
            dictation_escape_cancel: true,
            dictation_keep: dictation_keep(),
            zeca_species: zeca_species(),
            zeca_look: Default::default(),
            flock: Default::default(),
            visitors: true,
            presence: Default::default(),
            notifications: true,
            quiet_when_watching: true,
            keep_awake: true,
            zeca: true,
            widget: None,
            open_links: OpenLinks::System,
            session_names: Vec::new(),
            projects: BTreeMap::new(),
            machine_projects: BTreeMap::new(),
            dnd_until: None,
            history: true,
            recap_shown_week: None,
            language: None,
            theme: Theme::Dark,
            codex_usage: None,
            claude_usage: false,
            claude_resets: false,
            price_updates: false,
            usage_keep_days: USAGE_KEEP_DEFAULT,
            price_overrides: BTreeMap::new(),
            update_consent: crate::update::rules::Consent::Unasked,
            native_chat: true,
            chat_fallback: None,
            chat_engine: None,
            chat_titles: false,
            chat_settle_days: None,
            chat_access: ChatAccess::Ask,
            specialist_access: BTreeMap::new(),
            specialist_github: BTreeMap::new(),
            chat_picks: BTreeMap::new(),
            project_instructions: BTreeMap::new(),
            project_actions: BTreeMap::new(),
            chat_worktrees: Default::default(),
            nest_size: None,
            web: false,
            memory: false,
            journal_summary: false,
            journal_summary_since: None,
            local_embeddings: false,
            memory_suggest: false,
            sleep: false,
            zeca_speaks: Default::default(),
            debrief_told: None,
            routines: false,
            web_engine: web_engine(),
            searxng_url: None,
            phone: false,
            phone_transport: phone_transport(),
            phone_relay: None,
            phone_listen: None,
            setup_done: false,
        }
    }
}

/// The settings in memory; every change is written through to disk.
#[derive(Debug)]
pub struct SettingsState(pub Mutex<Settings>);

/// What the windows may read.
#[derive(Serialize, Clone)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(rename = "AppSettings"))]
pub struct Public {
    #[serde(rename = "questionAgents")]
    pub question_agents: bool,
    #[serde(rename = "antigravityApprovals")]
    pub antigravity_approvals: bool,
    /// The Labs turned on, by key.
    pub labs: BTreeMap<String, bool>,
    #[serde(rename = "dictationKeep")]
    pub dictation_keep: String,
    #[serde(rename = "dictationSound")]
    pub dictation_sound: bool,
    #[serde(rename = "dictationCommands")]
    pub dictation_commands: bool,
    #[serde(rename = "dictationCommandMedia")]
    pub dictation_command_media: bool,
    #[serde(rename = "dictationCommandApps")]
    pub dictation_command_apps: bool,
    #[serde(rename = "dictationCommandOutput")]
    pub dictation_command_output: bool,
    #[serde(rename = "dictationCleanup")]
    pub dictation_cleanup: bool,
    #[serde(rename = "meetingSummary")]
    pub meeting_summary: bool,
    #[serde(rename = "dictationStyle")]
    #[cfg_attr(test, ts(as = "crate::contracts::ts::DictationStyle"))]
    pub dictation_style: vults_dictation::cleanup::Style,
    #[serde(rename = "dictationWriteIn")]
    #[cfg_attr(test, ts(as = "Option<crate::contracts::ts::DictationOutputLanguage>"))]
    pub dictation_write_in: Option<vults_dictation::cleanup::Language>,
    #[serde(rename = "dictationSessionsEnglish")]
    pub dictation_sessions_english: bool,
    #[serde(rename = "dictationCommandChat")]
    pub dictation_command_chat: bool,
    #[serde(rename = "dictationCutRepeats")]
    pub dictation_cut_repeats: bool,
    #[serde(rename = "dictationVocabulary")]
    pub dictation_vocabulary: bool,
    #[serde(rename = "dictationProjectVocabulary")]
    pub dictation_project_vocabulary: bool,
    #[serde(rename = "dictationRetryBase")]
    pub dictation_retry_base: bool,
    #[serde(rename = "dictationMusic")]
    #[cfg_attr(test, ts(as = "crate::contracts::ts::DictationMusic"))]
    pub dictation_music: vults_platform::music::Mode,
    #[serde(rename = "dictationCancelByVoice")]
    pub dictation_cancel_by_voice: bool,
    #[serde(rename = "dictationSpokenCode")]
    pub dictation_spoken_code: bool,
    #[serde(rename = "dictationMicrophone")]
    pub dictation_microphone: Option<String>,
    #[serde(rename = "dictationDoubleTap")]
    pub dictation_double_tap: bool,
    #[serde(rename = "dictationSpaceLock")]
    pub dictation_space_lock: bool,
    #[serde(rename = "dictationEscapeCancel")]
    pub dictation_escape_cancel: bool,
    #[serde(rename = "dictationCaption")]
    pub dictation_caption: bool,
    #[serde(rename = "dictationInsert")]
    pub dictation_insert: bool,
    #[serde(rename = "dictationInsertAvailable")]
    pub dictation_insert_available: bool,
    #[serde(rename = "dictationWayland")]
    pub dictation_wayland: bool,
    pub sounds: bool,
    pub volume: u8,
    /// Starts with the desktop session (an XDG autostart entry on Linux).
    pub autostart: bool,
    #[serde(rename = "foldAfter")]
    pub fold_after: u32,
    #[serde(rename = "openOnHover")]
    pub open_on_hover: bool,
    pub monitor: Option<String>,
    #[serde(rename = "islandSpot")]
    #[cfg_attr(test, ts(as = "crate::contracts::ts::IslandSpot"))]
    pub island_spot: IslandSpot,
    #[serde(rename = "nowPlaying")]
    pub now_playing: bool,
    #[serde(rename = "codexUsage")]
    pub codex_usage: bool,
    #[serde(rename = "claudeUsage")]
    pub claude_usage: bool,
    #[serde(rename = "claudeResets")]
    pub claude_resets: bool,
    #[serde(rename = "priceUpdates")]
    pub price_updates: bool,
    #[serde(rename = "usageKeepDays")]
    pub usage_keep_days: u32,
    #[serde(rename = "priceOverrides")]
    #[cfg_attr(test, ts(as = "BTreeMap<String, crate::contracts::ts::PriceOverride>"))]
    pub price_overrides: BTreeMap<String, vults_agents::prices::Override>,
    #[serde(rename = "nativeChat")]
    pub native_chat: bool,
    #[serde(rename = "chatFallback")]
    #[cfg_attr(test, ts(type = "ChatProvider | null"))]
    pub chat_fallback: Option<String>,
    #[serde(rename = "chatEngine")]
    #[cfg_attr(test, ts(type = "ChatProvider | null"))]
    pub chat_engine: Option<String>,
    #[serde(rename = "chatTitles")]
    pub chat_titles: bool,
    #[serde(rename = "chatSettleDays")]
    pub chat_settle_days: Option<u32>,
    #[serde(rename = "chatAccess")]
    pub chat_access: ChatAccess,
    pub memory: bool,
    #[serde(rename = "journalSummary")]
    pub journal_summary: bool,
    #[serde(rename = "localEmbeddings")]
    pub local_embeddings: bool,
    #[serde(rename = "memorySuggest")]
    pub memory_suggest: bool,
    pub sleep: bool,
    #[serde(rename = "zecaSpeaks")]
    #[cfg_attr(test, ts(as = "crate::contracts::ts::ZecaSpeaks"))]
    pub zeca_speaks: vults_core::speech::Speak,
    pub routines: bool,
    #[serde(rename = "zecaSpecies")]
    pub zeca_species: String,
    #[serde(rename = "zecaLook")]
    #[cfg_attr(test, ts(type = "Outfit"))]
    pub zeca_look: vults_core::looks::Outfit,
    #[cfg_attr(test, ts(as = "crate::contracts::ts::Flock"))]
    pub flock: vults_core::flock::Flock,
    pub visitors: bool,
    #[cfg_attr(test, ts(as = "crate::contracts::ts::Presence"))]
    pub presence: crate::panel::Presence,
    pub notifications: bool,
    #[serde(rename = "quietWhenWatching")]
    pub quiet_when_watching: bool,
    #[serde(rename = "keepAwake")]
    pub keep_awake: bool,
    pub zeca: bool,
    /// Activity's local history (the island's gear reads it here, without the history itself).
    pub history: bool,
    pub widget: Option<crate::widget::Corner>,
    #[serde(rename = "openLinks")]
    #[cfg_attr(test, ts(as = "crate::contracts::ts::OpenLinks"))]
    pub open_links: OpenLinks,
    /// Do not disturb until then (epoch seconds), while it lasts.
    #[serde(rename = "dndUntil")]
    pub dnd_until: Option<u64>,
    /// The language chosen, or none to follow the system.
    #[serde(rename = "setupDone")]
    pub setup_done: bool,
    pub language: Option<String>,
    #[cfg_attr(test, ts(as = "crate::contracts::ts::Theme"))]
    pub theme: Theme,
    /// The language in use (`pt-BR`): the choice, or the system's.
    pub lang: String,
    /// Where the settings file and the app's data really are (XDG aware), `~` for $HOME.
    #[serde(rename = "settingsPath")]
    pub settings_path: String,
    #[serde(rename = "dataPath")]
    pub data_path: String,
}

#[tauri::command]
pub fn app_settings(app: AppHandle, state: tauri::State<'_, SettingsState>) -> Public {
    use tauri_plugin_autostart::ManagerExt;
    let s = state.0.lock().map(|s| s.clone()).unwrap_or_default();
    let autostart = app.autolaunch().is_enabled().unwrap_or(false);
    public(s, autostart)
}

/// What a fresh install has (U: *Restore default* on a row): the same view as [`app_settings`], of
/// the default settings, so Settings never keeps a second copy of them.
#[tauri::command]
pub fn settings_defaults() -> Public {
    public(Settings::default(), false)
}

fn public(s: Settings, autostart: bool) -> Public {
    Public {
        question_agents: s.question_agents,
        antigravity_approvals: s.antigravity_approvals,
        labs: s.labs.clone(),
        dictation_caption: s.dictation_caption,
        dictation_sound: s.dictation_sound,
        dictation_commands: s.dictation_commands,
        dictation_command_media: s.dictation_command_media,
        dictation_command_apps: s.dictation_command_apps,
        dictation_command_output: s.dictation_command_output,
        dictation_cleanup: s.dictation_cleanup,
        meeting_summary: s.meeting_summary,
        dictation_style: s.dictation_style,
        dictation_write_in: s.dictation_write_in,
        dictation_sessions_english: s.dictation_sessions_english,
        dictation_command_chat: s.dictation_command_chat,
        dictation_microphone: s.dictation_microphone.clone(),
        dictation_cut_repeats: s.dictation_cut_repeats,
        dictation_retry_base: s.dictation_retry_base,
        dictation_vocabulary: s.dictation_vocabulary,
        dictation_project_vocabulary: s.dictation_project_vocabulary,
        dictation_spoken_code: s.dictation_spoken_code,
        dictation_cancel_by_voice: s.dictation_cancel_by_voice,
        dictation_music: s.dictation_music,
        dictation_double_tap: s.dictation_double_tap,
        dictation_space_lock: s.dictation_space_lock,
        dictation_escape_cancel: s.dictation_escape_cancel,
        dictation_keep: s.dictation_keep.clone(),
        dictation_wayland: dictation_wayland(),
        dictation_insert: s.dictation_insert,
        dictation_insert_available: dictation_insert_available(),
        sounds: s.sounds,
        volume: s.volume.min(VOLUME_MAX),
        monitor: s.monitor,
        island_spot: s.island_spot,
        now_playing: s.now_playing,
        codex_usage: s.codex_usage.unwrap_or(false),
        claude_usage: s.claude_usage,
        claude_resets: s.claude_resets,
        price_updates: s.price_updates,
        usage_keep_days: s.usage_keep_days,
        price_overrides: s.price_overrides.clone(),
        native_chat: s.native_chat,
        chat_fallback: s.chat_fallback.clone(),
        chat_engine: s.chat_engine.clone(),
        chat_titles: s.chat_titles,
        chat_settle_days: s.chat_settle_days,
        chat_access: s.chat_access,
        memory: s.memory,
        journal_summary: s.journal_summary,
        local_embeddings: s.local_embeddings,
        memory_suggest: s.memory_suggest,
        sleep: s.sleep,
        zeca_speaks: s.zeca_speaks,
        routines: s.routines,
        fold_after: s.fold_after.clamp(*FOLD_AFTER.start(), *FOLD_AFTER.end()),
        open_on_hover: s.open_on_hover,
        zeca_species: s.zeca_species,
        zeca_look: s.zeca_look,
        flock: s.flock,
        visitors: s.visitors,
        presence: s.presence,
        notifications: s.notifications,
        quiet_when_watching: s.quiet_when_watching,
        keep_awake: s.keep_awake,
        zeca: s.zeca,
        history: s.history,
        widget: s.widget,
        open_links: s.open_links,
        dnd_until: s.dnd_until.filter(|t| *t > epoch_now()),
        lang: resolve(s.language.as_deref()).code().to_string(),
        setup_done: s.setup_done,
        language: s.language,
        theme: s.theme,
        settings_path: crate::paths::shown(&path()),
        // The trailing separator marks a folder, in the platform's own separator.
        data_path: crate::paths::shown(&crate::paths::data_dir().join("")),
        // The OS is the source of truth: the user may remove the entry by hand.
        autostart,
    }
}

/// Before the rename the login entry was `Vultures AI.desktop`, running the old binary: swap it
/// for ours, so an upgrade keeps starting at login and the old app never starts again.
#[cfg(target_os = "linux")]
pub fn move_legacy_autostart(app: &AppHandle) {
    use tauri_plugin_autostart::ManagerExt;
    // The same folder the autostart plugin writes to (it ignores XDG_CONFIG_HOME).
    let old = crate::paths::home()
        .join(".config/autostart")
        .join(format!("{}.desktop", vults_brand::LEGACY_NAME));
    if old.is_file()
        && std::fs::remove_file(&old).is_ok()
        && let Err(e) = app.autolaunch().enable()
    {
        tracing::warn!("can't move the old autostart entry: {e}");
    }
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, on: bool) -> Result<(), String> {
    use tauri_plugin_autostart::ManagerExt;
    let launcher = app.autolaunch();
    if on { launcher.enable() } else { launcher.disable() }
        .map_err(|e| format!("can't change autostart: {e}"))
}

#[tauri::command]
pub fn set_sounds(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.sounds = on)?;
    let _ = app.emit("settings", serde_json::json!({ "sounds": on }));
    Ok(())
}

/// The island plays its next cue at this volume.
#[tauri::command]
pub fn set_volume(app: AppHandle, percent: u8) -> Result<(), String> {
    let percent = percent.min(VOLUME_MAX);
    edit(&app, |s| s.volume = percent)?;
    let _ = app.emit("settings", serde_json::json!({ "volume": percent }));
    Ok(())
}

fn epoch_now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// The saved do-not-disturb as the core's clock reads it; none once it has passed.
pub fn dnd_instant(until: Option<u64>) -> Option<std::time::Instant> {
    // Wall-clock seconds left, read again each minute (`runtime`): a suspend stops the monotonic
    // clock, never the end the user saw.
    let left = until?.checked_sub(epoch_now()).filter(|s| *s > 0)?;
    Some(std::time::Instant::now() + std::time::Duration::from_secs(left))
}

/// Do not disturb for `minutes`, or off with none: no sounds and no notifications meanwhile;
/// cards still open the island (ADR 0006). The core and the file change together.
#[tauri::command]
pub fn set_dnd(app: AppHandle, minutes: Option<u32>) -> Result<(), String> {
    let until = minutes
        .filter(|m| *m > 0)
        .map(|m| epoch_now() + u64::from(m.min(24 * 60)) * 60);
    // As `set_presence`: the core and the file change together, or neither does.
    let mut sent = Ok(());
    edit(&app, |s| {
        sent = crate::runtime::set_dnd(&app, until);
        if sent.is_ok() {
            s.dnd_until = until;
        }
    })?;
    sent?;
    tracing::info!(minutes, "do not disturb");
    let _ = app.emit("settings", serde_json::json!({ "dndUntil": until }));
    Ok(())
}

/// FF3: off, the runtime stops reading the active window when a turn ends.
#[tauri::command]
pub fn set_quiet_when_watching(app: AppHandle, window: tauri::Webview, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    edit(&app, |s| s.quiet_when_watching = on)
}

/// Off withdraws what is shown; on weighs what is going on now.
#[tauri::command]
pub fn set_notifications(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.notifications = on)?;
    crate::runtime::recheck(&app);
    Ok(())
}

/// Zeca on or off (ADR 0005). Off: the chat ends and the mic stops, and neither starts again;
/// the tray loses *Chat…*. The flock, cards, notifications and connectors are untouched.
#[tauri::command]
pub fn set_zeca(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.zeca = on)?;
    tracing::info!(on, "Zeca");
    if !on {
        crate::chat::stop(&app);
        crate::voice::cancel(&app);
    }
    crate::tray::refresh_menu(&app);
    crate::runtime::recheck(&app);
    let _ = app.emit("settings", serde_json::json!({ "zeca": on }));
    Ok(())
}

/// Where links open (Settings → General, B1).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum OpenLinks {
    /// Vults' preview window, only while its Lab is on.
    Preview,
    /// The system's browser: as before, and what a value this version does not know reads as.
    #[default]
    #[serde(other)]
    System,
}

impl OpenLinks {
    fn is_system(&self) -> bool {
        *self == OpenLinks::System
    }
}

impl Settings {
    /// Whether a link opens in the preview window: chosen, and its Lab on. Turning the Lab off
    /// sends links back to the system browser without forgetting the choice.
    pub fn links_in_preview(&self) -> bool {
        self.open_links == OpenLinks::Preview
            && vults_core::labs::on(&self.labs, vults_core::labs::Lab::Preview)
    }
}

pub fn links_in_preview(app: &AppHandle) -> bool {
    app.try_state::<SettingsState>()
        .is_some_and(|st| st.0.lock().is_ok_and(|s| s.links_in_preview()))
}

/// Settings → General's *Open links in*. The preview is offered only while its Lab is on.
#[tauri::command]
pub fn set_open_links(app: AppHandle, window: tauri::Webview, to: OpenLinks) -> Result<(), String> {
    crate::settings_page(&window)?;
    if to == OpenLinks::Preview && !lab(&app, vults_core::labs::Lab::Preview) {
        return Err("Turn on the preview window in Settings → Labs first.".into());
    }
    edit(&app, |s| s.open_links = to)?;
    let _ = app.emit("settings", serde_json::json!({ "openLinks": to }));
    Ok(())
}

pub fn zeca(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.zeca).unwrap_or(true)
}

/// The saved end of do not disturb, epoch seconds.
pub fn dnd_until(app: &AppHandle) -> Option<u64> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.dnd_until)
}

/// The daily budget, in cents (W9).
pub fn budget_cents(app: &AppHandle) -> Option<u32> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.budget_daily_cents)
}

pub fn budget_told(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.budget_told.clone())
}

pub fn notifications(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.notifications).unwrap_or(true)
}

#[tauri::command]
pub fn set_visitors(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.visitors = on)?;
    let _ = app.emit("settings", serde_json::json!({ "visitors": on }));
    Ok(())
}

/// Zeca's species: the island draws him as it, at once.
#[tauri::command]
pub fn set_zeca_species(app: AppHandle, id: String) -> Result<(), String> {
    edit(&app, |s| s.zeca_species = id.clone())?;
    let _ = app.emit("settings", serde_json::json!({ "zecaSpecies": id }));
    Ok(())
}

#[tauri::command]
pub fn set_now_playing(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.now_playing = on)?;
    #[cfg(any(target_os = "linux", windows))]
    if let Some(worker) = app.try_state::<crate::dictation::State>() {
        worker.cancel_commands();
    }
    crate::media::apply(&app, on);
    Ok(())
}

/// The language as chosen: a code, `auto`, or none to follow the system.
pub fn voice_language(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.voice_language.clone())
}

pub fn voice_model(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.voice_model.clone())
}

/// The language in use: the one chosen, else the system's, else English.
pub fn resolve(chosen: Option<&str>) -> vults_core::i18n::Lang {
    chosen
        .map(vults_core::i18n::Lang::from_code)
        .or_else(|| vults_platform::system_language().map(|l| vults_core::i18n::Lang::from_code(&l)))
        .unwrap_or_default()
}

pub fn lang(app: &AppHandle) -> vults_core::i18n::Lang {
    let state = app.state::<SettingsState>();
    resolve(state.0.lock().ok().and_then(|s| s.language.clone()).as_deref())
}

#[tauri::command]
pub fn set_theme(app: AppHandle, window: tauri::Webview, theme: Theme) -> Result<(), String> {
    // The Nest's palette switches it too (X3): a theme grants nothing.
    if window.label() != crate::NEST {
        crate::settings_page(&window)?;
    }
    edit(&app, |s| s.theme = theme)?;
    let _ = app.emit("settings", serde_json::json!({ "theme": theme }));
    Ok(())
}

/// The first-run setup ends, finished or skipped; Settings sets it back to open it again.
#[tauri::command]
pub fn set_setup_done(app: AppHandle, done: bool) -> Result<(), String> {
    edit(&app, |s| s.setup_done = done)
}

/// Whether the setup opens by itself at start: a new install, until it is finished or skipped.
pub fn setup_due(app: &AppHandle) -> bool {
    app.try_state::<SettingsState>()
        .and_then(|s| s.0.lock().ok().map(|s| !s.setup_done))
        .unwrap_or(false)
}

/// The language chosen (`en`, `pt-BR`, `es`, `zh`), or none to follow the system. Every surface
/// and the core take it at once.
#[tauri::command]
pub fn set_language(app: AppHandle, language: Option<String>) -> Result<(), String> {
    use vults_core::i18n::Lang;
    let language = language.filter(|l| {
        [Lang::En, Lang::PtBr, Lang::Es, Lang::Zh]
            .iter()
            .any(|k| k.code() == l)
    });
    edit(&app, |s| s.language = language.clone())?;
    let lang = resolve(language.as_deref());
    crate::runtime::set_lang(&app, lang);
    crate::tray::refresh_menu(&app);
    let _ = app.emit(
        "settings",
        serde_json::json!({ "language": language, "lang": lang.code() }),
    );
    Ok(())
}

/// The Monday of the last recap card read.
pub fn recap_shown_week(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.recap_shown_week.clone())
}

/// Whether finished turns go to the local history.
pub fn history(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.history).unwrap_or(true)
}

/// The local history on or off. Off keeps what is there; Clear history removes it.
#[tauri::command]
pub fn set_history(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.history = on)?;
    let _ = app.emit("settings", serde_json::json!({ "history": on }));
    Ok(())
}

/// Is the Codex usage read switched on? The network gate asks before each read.
pub fn codex_usage(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.codex_usage).unwrap_or(false)
}

/// Off also takes Codex's meters off the island: a read that may not happen can't keep them fresh.
#[tauri::command]
pub fn set_codex_usage(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.codex_usage = Some(on))?;
    if !on {
        crate::usage::set(&app, vults_protocol::AgentKind::Codex, Vec::new());
    }
    crate::usage::wake();
    Ok(())
}

/// Independent opt-in: statusLine stays local and works even with this switch off.
pub fn claude_usage(app: &AppHandle) -> bool {
    app.state::<SettingsState>()
        .0
        .lock()
        .is_ok_and(|s| s.claude_usage)
}

#[tauri::command]
pub fn set_claude_usage(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.claude_usage = on)?;
    crate::usage::wake();
    // The banked resets follow this switch: read now, or forget what was read.
    if on {
        crate::resets::wake();
    } else {
        crate::resets::forget_claude();
    }
    Ok(())
}

/// Claude's banked resets (ADR 0007): they follow **Claude usage**, as the plan's windows do.
/// Off, Claude Code's sign-in is never read.
pub fn claude_resets(app: &AppHandle) -> bool {
    claude_usage(app)
}

#[tauri::command]
pub fn set_claude_resets(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.claude_resets = on)?;
    if on {
        crate::resets::wake();
    } else {
        crate::resets::forget_claude();
    }
    Ok(())
}

pub fn price_updates(app: &AppHandle) -> bool {
    app.state::<SettingsState>()
        .0
        .lock()
        .is_ok_and(|s| s.price_updates)
}

pub fn update_consent(app: &AppHandle) -> crate::update::rules::Consent {
    app.state::<SettingsState>()
        .0
        .lock()
        .map(|s| s.update_consent)
        .unwrap_or_default()
}

/// Off, the computer may suspend while agents work, as before.
#[tauri::command]
pub fn set_keep_awake(app: AppHandle, window: tauri::Webview, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    edit(&app, |s| s.keep_awake = on)
}

#[cfg(target_os = "linux")]
pub fn keep_awake(app: &AppHandle) -> bool {
    app.try_state::<SettingsState>()
        .is_some_and(|st| st.0.lock().is_ok_and(|s| s.keep_awake))
}

pub fn quiet_when_watching(app: &AppHandle) -> bool {
    app.state::<SettingsState>()
        .0
        .lock()
        .is_ok_and(|s| s.quiet_when_watching)
}

pub const USAGE_KEEP_DEFAULT: u32 = 90;
/// The choices Settings offers for how long usage is kept.
pub const USAGE_KEEP_CHOICES: [u32; 4] = [30, 90, 180, 365];

fn usage_keep_default() -> u32 {
    USAGE_KEEP_DEFAULT
}

/// How long the local usage scan keeps what it read; a value Settings never offers is the default.
pub fn usage_keep_days(app: &AppHandle) -> u32 {
    let state = app.state::<SettingsState>();
    state
        .0
        .lock()
        .map(|s| s.usage_keep_days)
        .ok()
        .filter(|d| USAGE_KEEP_CHOICES.contains(d))
        .unwrap_or(USAGE_KEEP_DEFAULT)
}

/// The user's prices, as the Usage page applies them.
pub fn price_overrides(app: &AppHandle) -> BTreeMap<String, vults_agents::prices::Override> {
    let state = app.state::<SettingsState>();
    state
        .0
        .lock()
        .map(|s| s.price_overrides.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn set_usage_keep(app: AppHandle, window: tauri::Webview, days: u32) -> Result<(), String> {
    crate::settings_page(&window)?;
    if !USAGE_KEEP_CHOICES.contains(&days) {
        return Err("Usage is kept for 30, 90, 180 or 365 days.".into());
    }
    edit(&app, |s| s.usage_keep_days = days)
}

/// Sets, replaces or (with none) removes the user's price for `model`.
#[tauri::command]
pub fn set_price_override(
    app: AppHandle,
    window: tauri::Webview,
    model: String,
    price: Option<vults_agents::prices::Override>,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let model = model.trim().to_string();
    if model.is_empty() || model.len() > 100 || model.chars().any(char::is_control) {
        return Err("Name the model as its agent does.".into());
    }
    if price
        .as_ref()
        .is_some_and(|p| !p.valid() || p.like.as_deref() == Some(model.as_str()))
    {
        return Err("Give an input and an output price, or the model it is priced like.".into());
    }
    edit(&app, |s| match &price {
        Some(p) => {
            s.price_overrides.insert(model.clone(), p.clone());
        }
        None => {
            s.price_overrides.remove(&model);
        }
    })
}

#[tauri::command]
pub fn set_price_updates(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.price_updates = on)?;
    crate::pricing::wake();
    Ok(())
}

/// Are Zeca's web tools on?
pub fn web(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.web).unwrap_or(false)
}

/// The web tools as Settings shows them: whether a key is saved, never the key.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebView {
    on: bool,
    engine: String,
    searxng_url: Option<String>,
    has_key: bool,
}

const WEB_ENGINES: [&str; 3] = ["brave", "tavily", "searxng"];

#[tauri::command]
pub async fn web_settings(app: AppHandle) -> WebView {
    let s = app
        .state::<SettingsState>()
        .0
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();
    let engine = WEB_ENGINES
        .into_iter()
        .find(|e| *e == s.web_engine)
        .unwrap_or("brave");
    let has_key = engine != "searxng"
        && tauri::async_runtime::spawn_blocking(move || {
            vults_secrets::has(vults_secrets::Secret::WebKey(engine))
        })
        .await
        .unwrap_or(false);
    WebView {
        on: s.web,
        engine: engine.to_string(),
        searxng_url: s.searxng_url,
        has_key,
    }
}

/// Zeca's web on or off; a request on the user's behalf, so only their switch turns it on.
#[tauri::command]
pub fn set_web(window: tauri::Webview, app: AppHandle, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    edit(&app, |s| s.web = on)
}

#[tauri::command]
pub fn set_web_engine(window: tauri::Webview, app: AppHandle, engine: String) -> Result<(), String> {
    crate::settings_page(&window)?;
    let engine = WEB_ENGINES
        .into_iter()
        .find(|e| *e == engine)
        .ok_or("Unknown search engine.")?;
    edit(&app, |s| s.web_engine = engine.to_string())
}

/// The user's own SearXNG: an http or https address, nothing else.
#[tauri::command]
pub fn set_searxng_url(window: tauri::Webview, app: AppHandle, url: String) -> Result<(), String> {
    crate::settings_page(&window)?;
    let url = url.trim().trim_end_matches('/').to_string();
    let ok = (url.starts_with("https://") || url.starts_with("http://"))
        && url.len() <= 300
        && !url.chars().any(char::is_whitespace);
    if !ok {
        return Err("Give an address that starts with https://.".into());
    }
    edit(&app, |s| s.searxng_url = Some(url))
}

/// Saves a search engine's key in the keyring, the only place it is ever written.
#[tauri::command]
pub async fn set_web_key(window: tauri::Webview, engine: String, key: String) -> Result<(), String> {
    crate::settings_page(&window)?;
    let engine = ["brave", "tavily"]
        .into_iter()
        .find(|e| *e == engine)
        .ok_or("Unknown search engine.")?;
    let key = key.trim().to_string();
    if key.is_empty() || key.len() > 200 {
        return Err("Paste the key as the engine gave it.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        vults_secrets::set(vults_secrets::Secret::WebKey(engine), &key)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn clear_web_key(window: tauri::Webview, engine: String) -> Result<(), String> {
    crate::settings_page(&window)?;
    let engine = ["brave", "tavily"]
        .into_iter()
        .find(|e| *e == engine)
        .ok_or("Unknown search engine.")?;
    tauri::async_runtime::spawn_blocking(move || vults_secrets::delete(vults_secrets::Secret::WebKey(engine)))
        .await
        .map_err(|e| e.to_string())?
}

/// Does the chat read the user's own Claude Code and Codex setup?
pub fn native_chat(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.native_chat).unwrap_or(true)
}

/// The engine *New conversation* starts with; none keeps the one the conversation before used.
#[tauri::command]
pub fn set_chat_engine(app: AppHandle, window: tauri::Webview, engine: Option<String>) -> Result<(), String> {
    crate::settings_page(&window)?;
    if engine
        .as_deref()
        .is_some_and(|e| !matches!(e, "claude" | "codex" | "api"))
    {
        return Err("New conversations can't start with that engine.".into());
    }
    edit(&app, |s| s.chat_engine = engine.clone())?;
    let _ = app.emit("settings", serde_json::json!({ "chatEngine": engine }));
    Ok(())
}

/// The engine new conversations start with while the chosen one is at its plan's limit; a started
/// conversation never switches by itself.
#[tauri::command]
pub fn set_chat_fallback(
    app: AppHandle,
    window: tauri::Webview,
    engine: Option<String>,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    if engine
        .as_deref()
        .is_some_and(|e| !matches!(e, "claude" | "codex" | "api"))
    {
        return Err("That engine can't be a fallback.".into());
    }
    edit(&app, |s| s.chat_fallback = engine.clone())?;
    let _ = app.emit("settings", serde_json::json!({ "chatFallback": engine }));
    Ok(())
}

/// Takes effect with the next conversation: one that started keeps what it read.
#[tauri::command]
pub fn set_native_chat(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.native_chat = on)?;
    let _ = app.emit("settings", serde_json::json!({ "nativeChat": on }));
    Ok(())
}

fn dictation_wayland() -> bool {
    #[cfg(target_os = "linux")]
    return vults_platform::insert::wayland_available();
    #[cfg(not(target_os = "linux"))]
    false
}

fn dictation_insert_available() -> bool {
    #[cfg(target_os = "linux")]
    return vults_platform::insert::available();
    #[cfg(windows)]
    return vults_platform::focus::start();
    #[cfg(not(any(target_os = "linux", windows)))]
    false
}

#[cfg(any(target_os = "linux", windows))]
pub fn dictation_insert(app: &AppHandle) -> bool {
    app.state::<SettingsState>()
        .0
        .lock()
        .map(|s| s.dictation_insert)
        .unwrap_or(false)
}

fn validate_microphone(device: Option<&str>) -> Result<(), String> {
    if device
        .is_some_and(|name| name.trim().is_empty() || name.len() > 512 || name.chars().any(char::is_control))
    {
        return Err("Invalid microphone name.".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn dictation_microphones<R: tauri::Runtime>(
    window: tauri::Webview<R>,
) -> Result<Vec<String>, String> {
    crate::settings_page(&window)?;
    tauri::async_runtime::spawn_blocking(vults_audio::microphones)
        .await
        .map_err(|_| "Could not list microphones.")?
}

#[tauri::command]
pub fn set_dictation_microphone<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    device: Option<String>,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    validate_microphone(device.as_deref())?;
    crate::doctor::dictation::stop_mic(&app);
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    next.dictation_microphone = device.clone();
    save(&next).map_err(|_| "Could not save the dictation microphone.")?;
    apply_change(&app, &mut saved, |settings| *settings = next);
    drop(saved);
    #[cfg(any(target_os = "linux", windows))]
    crate::questions::invalidate_capture(&app);
    let _ = app.emit("settings", serde_json::json!({ "dictationMicrophone": device }));
    Ok(())
}

#[tauri::command]
pub fn set_dictation_music<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    mode: vults_platform::music::Mode,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    next.dictation_music = mode;
    save(&next).map_err(|_| "Could not save the dictation music choice.")?;
    *saved = next;
    drop(saved);
    let _ = app.emit("settings", serde_json::json!({ "dictationMusic": mode }));
    Ok(())
}

fn change_dictation_processing(settings: &mut Settings, key: &str, on: bool) -> Result<&'static str, String> {
    match key {
        "projectVocabulary" => {
            settings.dictation_project_vocabulary = on;
            Ok("dictationProjectVocabulary")
        }
        "vocabulary" => {
            settings.dictation_vocabulary = on;
            Ok("dictationVocabulary")
        }
        "cutRepeats" => {
            settings.dictation_cut_repeats = on;
            Ok("dictationCutRepeats")
        }
        "retryBase" => {
            settings.dictation_retry_base = on;
            Ok("dictationRetryBase")
        }
        "spokenCode" => {
            settings.dictation_spoken_code = on;
            Ok("dictationSpokenCode")
        }
        "cancelByVoice" => {
            settings.dictation_cancel_by_voice = on;
            Ok("dictationCancelByVoice")
        }
        _ => Err("Unknown dictation processing choice.".into()),
    }
}

#[tauri::command]
pub fn set_dictation_processing<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    key: String,
    on: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    let field = change_dictation_processing(&mut next, &key, on)?;
    save(&next).map_err(|_| "Could not save dictation processing choices.")?;
    *saved = next;
    drop(saved);
    let _ = app.emit("settings", serde_json::json!({ field: on }));
    Ok(())
}

fn change_dictation_gesture(settings: &mut Settings, key: &str, on: bool) -> Result<&'static str, String> {
    match key {
        "doubleTap" => {
            settings.dictation_double_tap = on;
            Ok("dictationDoubleTap")
        }
        "spaceLock" => {
            settings.dictation_space_lock = on;
            Ok("dictationSpaceLock")
        }
        "escapeCancel" => {
            settings.dictation_escape_cancel = on;
            Ok("dictationEscapeCancel")
        }
        _ => Err("Unknown dictation gesture.".into()),
    }
}

#[tauri::command]
pub fn set_dictation_gesture<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    key: String,
    on: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let settings = app.state::<SettingsState>();
    let mut saved = settings.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    let field = change_dictation_gesture(&mut next, &key, on)?;
    save(&next).map_err(|_| "Could not save dictation gestures.")?;
    #[cfg(any(target_os = "linux", windows))]
    if let Some(worker) = app.try_state::<crate::dictation::State>() {
        worker.configure(next.dictation_options());
    }
    *saved = next;
    drop(saved);
    let _ = app.emit("settings", serde_json::json!({ field: on }));
    Ok(())
}

fn bind_request_budget(
    expected: &mut Option<String>,
    store: &vults_store::Store,
) -> Result<(), &'static str> {
    let identity = store
        .request_budget_id()
        .map_err(|_| "Could not read model request budget.")?;
    if expected.as_ref().is_some_and(|saved| *saved != identity) {
        return Err("The model request budget is unavailable.");
    }
    *expected = Some(identity);
    Ok(())
}

#[tauri::command]
pub fn set_voice_consultation<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    on: bool,
) -> Result<(), String> {
    save_consultation(app, window, on, false)
}

#[tauri::command]
pub fn set_voice_codex_consultation<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    on: bool,
) -> Result<(), String> {
    save_consultation(app, window, on, true)
}

fn save_consultation<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    on: bool,
    codex: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    if codex && on && !vults_chat::consult_codex::SUBSCRIPTION_AUTH_QUALIFIED {
        return Err(vults_chat::consult_codex::UNAVAILABLE.into());
    }
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    let identity = if codex {
        &mut next.voice_codex_consultation_budget
    } else {
        &mut next.voice_consultation_budget
    };
    if on {
        let store = if identity.is_some() {
            vults_store::Store::open_current(&crate::history::dir())
        } else {
            vults_store::Store::open(&crate::history::dir())
        }
        .map_err(|_| "Could not read model request budget.")?;
        bind_request_budget(identity, &store)?;
    }
    if codex {
        next.voice_codex_consultation = on;
    } else {
        next.voice_consultation = on;
    }
    save(&next).map_err(|_| "Could not save voice consultation choice.")?;
    crate::realtime::invalidate(&app);
    *saved = next;
    drop(saved);
    let key = if codex {
        "voiceCodexConsultation"
    } else {
        "voiceConsultation"
    };
    let _ = app.emit("settings", serde_json::json!({(key):on}));
    Ok(())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceRealtimeSettings {
    on: bool,
    model: String,
    // JSON numbers cannot represent every persisted microdollar limit exactly.
    limit_microusd: String,
}

#[tauri::command]
pub fn voice_realtime_settings<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
) -> Result<VoiceRealtimeSettings, String> {
    crate::settings_page(&window)?;
    let state = app.state::<SettingsState>();
    let saved = state.0.lock().map_err(|_| "settings are busy")?;
    Ok(VoiceRealtimeSettings {
        on: saved.voice_realtime.on,
        model: saved.voice_realtime.model.clone(),
        limit_microusd: saved.voice_realtime.limit_microusd.to_string(),
    })
}

#[tauri::command]
pub fn set_voice_realtime<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    on: bool,
    limit_microusd: String,
    model: String,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let limit_microusd = limit_microusd
        .parse::<u64>()
        .ok()
        .filter(|value| value.to_string() == limit_microusd)
        .ok_or("Invalid realtime voice budget or model.")?;
    if limit_microusd > i64::MAX as u64 || vults_chat::realtime::Plan::new(&model, 8192, 1024).is_err() {
        return Err("Invalid realtime voice budget or model.".into());
    }
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    if on {
        let store = if saved.voice_realtime.ledger.is_some() {
            vults_store::Store::open_current(&crate::history::dir())
        } else {
            vults_store::Store::open(&crate::history::dir())
        }
        .map_err(|_| "Could not read model request budget.")?;
        bind_request_budget(&mut next.voice_realtime.ledger, &store)?;
    }
    next.voice_realtime.on = on;
    next.voice_realtime.model = model;
    next.voice_realtime.limit_microusd = limit_microusd;
    save(&next).map_err(|_| "Could not save realtime voice choice.")?;
    crate::realtime::invalidate(&app);
    *saved = next;
    drop(saved);
    let _ = app.emit("settings", serde_json::json!({"voiceRealtime":on}));
    Ok(())
}

#[tauri::command]
pub fn set_meeting_summary<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    on: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    if on {
        let store = if saved.meeting_summary_budget.is_some() {
            vults_store::Store::open_current(&crate::history::dir())
        } else {
            vults_store::Store::open(&crate::history::dir())
        }
        .map_err(|_| "Could not read meeting summary budget.")?;
        bind_request_budget(&mut next.meeting_summary_budget, &store)?;
    }
    next.meeting_summary = on;
    save(&next).map_err(|_| "Could not save meeting summary choice.")?;
    *saved = next;
    drop(saved);
    crate::meetings::summary::invalidate(&app);
    let _ = app.emit("settings", serde_json::json!({"meetingSummary":on}));
    Ok(())
}

#[tauri::command]
pub fn set_dictation_cleanup<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    on: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    if on {
        let store = if saved.dictation_cleanup_budget.is_some() {
            vults_store::Store::open_current(&crate::history::dir())
        } else {
            vults_store::Store::open(&crate::history::dir())
        }
        .map_err(|_| "Could not read dictation cleanup budget.")?;
        bind_request_budget(&mut next.dictation_cleanup_budget, &store)?;
        #[cfg(any(target_os = "linux", windows))]
        if let Some(state) = app.try_state::<crate::dictation::cleanup::State>() {
            state.reload_styles(&store);
        }
    }
    next.dictation_cleanup = on;
    save(&next).map_err(|_| "Could not save dictation cleanup choice.")?;
    #[cfg(any(target_os = "linux", windows))]
    crate::dictation::cleanup::invalidate(&app);
    *saved = next;
    drop(saved);
    #[cfg(any(target_os = "linux", windows))]
    crate::dictation::cleanup::ensure_focus(&app);
    let _ = app.emit("settings", serde_json::json!({"dictationCleanup":on}));
    Ok(())
}

#[tauri::command]
pub fn set_dictation_style_options<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    style: vults_dictation::cleanup::Style,
    write_in: Option<vults_dictation::cleanup::Language>,
    sessions_english: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    next.dictation_style = style;
    next.dictation_write_in = write_in;
    next.dictation_sessions_english = sessions_english;
    save(&next).map_err(|_| "Could not save dictation style choices.")?;
    *saved = next;
    drop(saved);
    let _=app.emit("settings",serde_json::json!({"dictationStyle":style,"dictationWriteIn":write_in,"dictationSessionsEnglish":sessions_english}));
    Ok(())
}

#[tauri::command]
pub fn dictation_styles<R: tauri::Runtime>(
    window: tauri::Webview<R>,
) -> Result<BTreeMap<String, String>, String> {
    crate::settings_page(&window)?;
    vults_store::Store::open(&crate::history::dir())
        .and_then(|s| s.dictation_styles())
        .map_err(|_| "Could not read dictation styles.".into())
}

#[tauri::command]
pub fn set_dictation_app_style<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    identity: String,
    style: Option<vults_dictation::cleanup::Style>,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let identity =
        vults_dictation::styles::app_id(&identity).ok_or("Choose a valid application identity.")?;
    let settings = app.state::<SettingsState>();
    let _saved = settings.0.lock().map_err(|_| "settings are busy")?;
    let store =
        vults_store::Store::open(&crate::history::dir()).map_err(|_| "Could not save dictation style.")?;
    store
        .dictation_style_set(&identity, style.map(|s| s.id()))
        .map_err(|_| "Could not save dictation style.")?;
    #[cfg(any(target_os = "linux", windows))]
    if let Some(state) = app.try_state::<crate::dictation::cleanup::State>() {
        state.reload_styles(&store);
    }
    drop(_saved);
    let _ = app.emit("dictation-styles", ());
    Ok(())
}

/// Both choices are privileged: the fallback authorizes a Chat model request.
#[tauri::command]
pub fn set_dictation_commands<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Webview<R>,
    key: String,
    on: bool,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    let field = match key.as_str() {
        "enabled" => {
            next.dictation_commands = on;
            "dictationCommands"
        }
        "output" => {
            next.dictation_command_output = on;
            "dictationCommandOutput"
        }
        "applications" => {
            next.dictation_command_apps = on;
            "dictationCommandApps"
        }
        "media" => {
            next.dictation_command_media = on;
            "dictationCommandMedia"
        }
        "chat" => {
            next.dictation_command_chat = on;
            "dictationCommandChat"
        }
        _ => return Err("Unknown voice command setting.".into()),
    };
    save(&next).map_err(|_| "Could not save voice command choices.")?;
    crate::realtime::invalidate(&app);
    #[cfg(any(target_os = "linux", windows))]
    {
        // Cancel even when re-enabled: no ticket may inherit a later grant.
        if let Some(worker) = app.try_state::<crate::dictation::State>() {
            worker.cancel_commands();
        }
        crate::runtime::cancel_voice_commands(&app);
    }
    *saved = next;
    drop(saved);
    #[cfg(windows)]
    if matches!(key.as_str(), "enabled" | "media") {
        crate::media::windows_audio::clear(&app);
    }
    let _ = app.emit("settings", serde_json::json!({ field: on }));
    Ok(())
}

#[tauri::command]
pub fn set_dictation_sound(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.dictation_sound = on)?;
    let _ = app.emit("settings", serde_json::json!({ "dictationSound": on }));
    Ok(())
}

#[tauri::command]
pub fn set_dictation_caption(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.dictation_caption = on)?;
    let _ = app.emit("settings", serde_json::json!({ "dictationCaption": on }));
    Ok(())
}

#[tauri::command]
pub async fn set_dictation_insert(
    app: AppHandle,
    window: tauri::Webview,
    on: bool,
) -> Result<Option<String>, String> {
    if window.label() != crate::SETTINGS {
        return Err("Dictation insertion is changed in Settings.".into());
    }
    if on && !dictation_insert_available() {
        #[cfg(windows)]
        return Err("Windows focus tracking is unavailable.".into());
        #[cfg(not(windows))]
        return Err("Dictation insertion requires native X11 or Plasma Wayland.".into());
    }
    #[cfg(any(target_os = "linux", windows))]
    {
        if !on {
            crate::dictation::permission::revoke(&app);
        }
        crate::dictation::cancel(&app, false);
    }
    edit(&app, |s| s.dictation_insert = on)?;
    let _ = app.emit("settings", serde_json::json!({ "dictationInsert": on }));
    #[cfg(any(target_os = "linux", windows))]
    return Ok(crate::dictation::permission::configure(app, on, true).await.err());
    #[cfg(not(any(target_os = "linux", windows)))]
    Ok(None)
}

/// Who answers the chat's permissions now.
pub fn chat_access(app: &AppHandle) -> ChatAccess {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.chat_access).unwrap_or_default()
}

pub fn specialist_chat_access(app: &AppHandle, profile: &str) -> ChatAccess {
    let state = app.state::<SettingsState>();
    state
        .0
        .lock()
        .ok()
        .and_then(|s| s.specialist_access.get(profile).copied())
        .unwrap_or_default()
}

fn chat_access_surface(label: &str) -> bool {
    [crate::SETTINGS, crate::ISLAND, crate::NEST].contains(&label)
}

/// An explicit human choice from Chat or Settings holds after persistence.
#[tauri::command]
pub fn set_chat_access(app: AppHandle, window: tauri::Webview, access: ChatAccess) -> Result<(), String> {
    if !chat_access_surface(window.label()) {
        return Err("Chat access is available in Chat or Settings only.".into());
    }
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    next.chat_access = access;
    save(&next).map_err(|e| format!("can't save the settings: {e}"))?;
    *saved = next;
    drop(saved);
    tracing::info!(?access, "chat access changed");
    let _ = app.emit("settings", serde_json::json!({ "chatAccess": access }));
    Ok(())
}

/// Is Zeca's memory on (the journal written)?
/// Instructions for a project, at most this many characters.
pub const INSTRUCTIONS_MAX: usize = 4000;

/// A folder's key for its instructions and actions, without a trailing separator: for a folder in
/// a linked worktree, its repository's main checkout, so every worktree shares them. Runs git.
pub fn project_key(folder: &str) -> String {
    let trimmed = folder.trim_end_matches(['/', '\\']);
    if trimmed.is_empty() {
        return String::new();
    }
    vults_workspace::project_root(std::path::Path::new(trimmed))
        .to_string_lossy()
        .trim_end_matches(['/', '\\'])
        .to_string()
}

/// [`project_key`] off the async runtime: git may take a moment. A folder inside a WSL distro is
/// keyed by the distro itself (`machines::workspace::project_key`): this computer's git never
/// reads it, and a folder on a mounted Windows drive keys as its Windows path, so it is the
/// Windows project (docs/dev/wsl.md, Q9).
pub async fn project_key_of(app: &AppHandle, folder: String) -> String {
    if let Some(key) = crate::machines::workspace::project_key(app, &folder).await {
        return key;
    }
    let fallback = folder.trim_end_matches(['/', '\\']).to_string();
    tauri::async_runtime::spawn_blocking(move || project_key(&folder))
        .await
        .unwrap_or(fallback)
}

/// The user's instructions for Zeca under a [`project_key`], when they wrote some. Reads the
/// project record (blocking).
pub fn project_instructions_at(_app: &AppHandle, key: &str) -> Option<String> {
    crate::projects::record(key)?
        .instructions
        .filter(|t| !t.trim().is_empty())
}

/// The user's instructions for Zeca in `folder`, when they wrote some. Runs git, where the folder
/// is.
pub async fn project_instructions(app: &AppHandle, folder: &str) -> Option<String> {
    let key = project_key_of(app, folder.to_string()).await;
    crate::projects::record_of(key)
        .await?
        .instructions
        .filter(|t| !t.trim().is_empty())
}

/// [`project_instructions`] from code that is not async (a conversation being reopened). Runs
/// git here for a folder of this computer, as it always did; a WSL distro's folder is asked of
/// its distro, which this waits for.
pub fn project_instructions_blocking(app: &AppHandle, folder: &str) -> Option<String> {
    if !crate::machines::workspace::in_a_distro(app, None, folder) {
        return project_instructions_at(app, &project_key(folder));
    }
    let key = tokio::task::block_in_place(|| {
        tauri::async_runtime::block_on(project_key_of(app, folder.to_string()))
    });
    project_instructions_at(app, &key)
}

/// A folder's instructions as the Project tab shows them, with the folder they are kept under.
#[derive(Serialize)]
pub struct ProjectNotes {
    text: String,
    root: String,
}

/// The Nest's Project tab: a folder's instructions for Zeca.
#[tauri::command]
pub async fn chat_project_instructions(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
) -> Result<ProjectNotes, String> {
    if window.label() != crate::NEST {
        return Err("Project instructions are read from the Nest.".into());
    }
    let root = project_key_of(&app, folder).await;
    let text = crate::projects::record_of(root.clone())
        .await
        .and_then(|r| r.instructions)
        .unwrap_or_default();
    Ok(ProjectNotes { text, root })
}

/// Saves a folder's instructions for Zeca; empty forgets them. They apply from the next
/// conversation there (a conversation's context is fixed when it starts).
#[tauri::command]
pub async fn set_chat_project_instructions(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    text: String,
) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("Project instructions are written from the Nest.".into());
    }
    let folder = project_key_of(&app, folder).await;
    if folder.is_empty() || !std::path::Path::new(&folder).is_absolute() {
        return Err("Choose the conversation's folder first.".into());
    }
    let text = text.trim().to_string();
    if text.chars().count() > INSTRUCTIONS_MAX {
        return Err(format!(
            "Keep the instructions under {INSTRUCTIONS_MAX} characters."
        ));
    }
    crate::projects::set(
        folder,
        vec![(vults_store::projects::Field::Instructions, Some(text))],
    )
    .await
}

/// One of a project's actions: what the button says, and the shell line it runs in a terminal.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct ProjectAction {
    pub name: String,
    pub command: String,
    /// A line icon's name from the UI's set; the UI draws a terminal for one it does not know.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
}

// The UI translates these limits' messages word for word (ui/src/surfaces/nest/project-actions.ts).
pub const ACTIONS_MAX: usize = 12;
pub const ACTION_NAME_MAX: usize = 40;
pub const ACTION_COMMAND_MAX: usize = 1000;

/// A project's actions as they may be kept: trimmed, bounded, single-line, each name once (a run
/// names its action).
pub fn check_actions(actions: Vec<ProjectAction>) -> Result<Vec<ProjectAction>, String> {
    if actions.len() > ACTIONS_MAX {
        return Err("Keep at most 12 actions.".into());
    }
    let mut out: Vec<ProjectAction> = Vec::with_capacity(actions.len());
    for a in actions {
        let name = a.name.trim().to_string();
        let command = a.command.trim().to_string();
        if name.is_empty() || command.is_empty() {
            return Err("Each action needs a name and a command.".into());
        }
        if name.chars().count() > ACTION_NAME_MAX {
            return Err("Keep each action's name under 40 characters.".into());
        }
        if command.chars().count() > ACTION_COMMAND_MAX {
            return Err("Keep each command under 1,000 characters.".into());
        }
        if name.chars().chain(command.chars()).any(char::is_control) {
            return Err("An action is one line, with no control characters.".into());
        }
        let icon = a.icon.map(|i| i.trim().to_string()).filter(|i| !i.is_empty());
        if icon
            .as_deref()
            .is_some_and(|i| i.len() > 32 || !i.chars().all(|c| c.is_ascii_alphanumeric()))
        {
            return Err("That icon is not known.".into());
        }
        if out.iter().any(|o| o.name.to_lowercase() == name.to_lowercase()) {
            return Err("Two actions have the same name.".into());
        }
        out.push(ProjectAction { name, command, icon });
    }
    Ok(out)
}

/// The actions kept under a [`project_key`], in its project record.
async fn project_actions(key: String) -> Vec<ProjectAction> {
    crate::projects::actions(crate::projects::record_of(key).await.as_ref())
}

/// The Nest's Project tab and the Chat's bar: a folder's actions.
#[tauri::command]
pub async fn chat_project_actions(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
) -> Result<Vec<ProjectAction>, String> {
    if window.label() != crate::NEST {
        return Err("Project actions are read from the Nest.".into());
    }
    Ok(project_actions(project_key_of(&app, folder).await).await)
}

/// What `.vults/actions.json` says, checked as kept actions are: `{"actions":[{name, command,
/// icon?}]}`. Unknown fields are refused, so a file never carries more than the diff shows.
pub fn proposed_actions(text: &str) -> Result<Vec<ProjectAction>, String> {
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct One {
        name: String,
        command: String,
        #[serde(default)]
        icon: Option<String>,
    }
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct File {
        actions: Vec<One>,
    }
    let file: File = serde_json::from_str(text).map_err(|_| "invalid".to_string())?;
    check_actions(
        file.actions
            .into_iter()
            .map(|a| ProjectAction {
                name: a.name,
                command: a.command,
                icon: a.icon,
            })
            .collect(),
    )
}

/// The actions the folder's repository proposes in `.vults/actions.json` (section 4): read and
/// checked, never kept or run here. The Project tab shows them as a diff against the user's own,
/// and only a click there saves them, through [`set_chat_project_actions`]. None with no file.
#[tauri::command]
pub async fn chat_project_actions_file(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
) -> Result<Option<Vec<ProjectAction>>, String> {
    if window.label() != crate::NEST {
        return Err("Project actions are read from the Nest.".into());
    }
    use crate::machines::workspace;
    // Read where the folder is: a WSL distro's file is read in the distro.
    let place = workspace::place(&app, None, &folder).await?;
    if place.local().is_some_and(|dir| !dir.is_absolute()) {
        return Ok(None);
    }
    match workspace::actions_file(&app, &place).await? {
        Some(text) => proposed_actions(&text).map(Some),
        None => Ok(None),
    }
}

/// Saves a folder's actions; an empty list forgets them. Saving runs nothing.
#[tauri::command]
pub async fn set_chat_project_actions(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    actions: Vec<ProjectAction>,
) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("Project actions are written from the Nest.".into());
    }
    let folder = project_key_of(&app, folder).await;
    if folder.is_empty() || !std::path::Path::new(&folder).is_absolute() {
        return Err("Choose the conversation's folder first.".into());
    }
    let actions = check_actions(actions)?;
    let json = if actions.is_empty() {
        None
    } else {
        Some(serde_json::to_string(&actions).map_err(|e| e.to_string())?)
    };
    crate::projects::set(folder, vec![(vults_store::projects::Field::Actions, json)]).await
}

/// The kept action named `name`, if it still runs exactly the line the user was shown.
fn action_to_run<'a>(
    kept: &'a [ProjectAction],
    name: &str,
    shown: &str,
) -> Result<&'a ProjectAction, String> {
    let action = kept
        .iter()
        .find(|a| a.name == name)
        .ok_or("That action is gone.")?;
    if action.command != shown {
        return Err("The action changed since it was shown. Look at it again.".into());
    }
    Ok(action)
}

/// Runs a project action on the user's click: a terminal opens in the folder with the line it
/// was shown, so it runs in plain sight and its output stays there. Vults reads none of it.
#[tauri::command]
pub async fn chat_project_action_run(
    app: AppHandle,
    window: tauri::Webview,
    folder: String,
    name: String,
    command: String,
) -> Result<(), String> {
    if window.label() != crate::NEST {
        return Err("Project actions run from the Nest.".into());
    }
    // Kept under the repository's main checkout, run where the conversation works (its worktree).
    let dir = folder.trim_end_matches(['/', '\\']).to_string();
    let kept = project_actions(project_key_of(&app, folder).await).await;
    let action = action_to_run(&kept, &name, &command)?;
    // A folder inside a WSL distro: a terminal of that distro, in the folder as the distro
    // names it, on the same click after the same line was shown (docs/dev/wsl.md, E10). A
    // terminal of this computer would run the line on Windows.
    if let Some((machine, there)) =
        crate::machines::chat::machine_of(&app, std::path::Path::new(&dir)).await?
    {
        return crate::machines::chat::run_in_terminal(&app, &machine, Some(&there), &action.command).await;
    }
    vults_platform::terminal::run_in(std::path::Path::new(&dir), &action.command)
}

pub fn memory(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.memory).unwrap_or(false)
}

/// The day the daily summary was turned on, while it and the memory are both on.
pub fn journal_summary_since(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| {
        (s.memory && s.journal_summary)
            .then(|| s.journal_summary_since.clone())
            .flatten()
    })
}

/// Recall by meaning through a local Ollama: its switch, and only with the memory on.
pub fn local_embeddings(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| s.memory && s.local_embeddings)
}

/// Suggestions after a conversation: their switch, and only with the memory on.
pub fn memory_suggest(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| s.memory && s.memory_suggest)
}

/// Suggestions on or off; a request on the user's behalf, so only their switch turns it on.
#[tauri::command]
pub fn set_memory_suggest(window: tauri::Webview, app: AppHandle, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    edit(&app, |s| s.memory_suggest = on)?;
    let _ = app.emit("settings", serde_json::json!({ "memorySuggest": on }));
    Ok(())
}

/// Whether Antigravity's uncovered shell commands wait on a card.
pub fn antigravity_approvals(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| s.antigravity_approvals)
}

/// Antigravity's command cards on or off: only a click answers them, so only the user's switch.
#[tauri::command]
pub fn set_antigravity_approvals(window: tauri::Webview, app: AppHandle, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    edit(&app, |s| s.antigravity_approvals = on)?;
    let _ = app.emit("settings", serde_json::json!({ "antigravityApprovals": on }));
    Ok(())
}

/// Whether a Labs feature is on.
pub fn lab(app: &AppHandle, lab: vults_core::labs::Lab) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| vults_core::labs::on(&s.labs, lab))
}

/// A Labs feature on or off, from Settings → Labs only. Off, what it offered goes from the next
/// time it is asked for (a turn already running ends as it would).
#[tauri::command]
pub fn set_lab(window: tauri::Webview, app: AppHandle, id: String, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    if vults_core::labs::Lab::of(&id).is_none() {
        return Err("Not a Labs feature.".into());
    }
    let mut labs = BTreeMap::new();
    edit(&app, |s| {
        if on {
            s.labs.insert(id.clone(), true);
        } else {
            s.labs.remove(&id);
        }
        labs = s.labs.clone();
    })?;
    let _ = app.emit("settings", serde_json::json!({ "labs": labs }));
    // Off, every distro's bridge stops at once; on, the ones turned on start.
    if id == vults_core::labs::Lab::Wsl.id() {
        crate::machines::page::lab_changed(&app);
    }
    // Off, the preview window goes and links open in the system browser again.
    if id == vults_core::labs::Lab::Preview.id() && !on {
        crate::preview::close(&app);
    }
    // Off, no wait for a limit's reset goes on (T7).
    if id == vults_core::labs::Lab::ResumeAfterLimit.id() && !on {
        crate::resume::cancel_all(&app);
    }
    Ok(())
}

/// The sleep's model pass: its switch, and only with the memory on.
pub fn sleep(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| s.memory && s.sleep)
}

/// The sleep's model pass on or off; a request on the user's behalf, so only their switch.
#[tauri::command]
pub fn set_sleep(window: tauri::Webview, app: AppHandle, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    edit(&app, |s| s.sleep = on)?;
    let _ = app.emit("settings", serde_json::json!({ "sleep": on }));
    Ok(())
}

/// When Zeca's unasked lines come forward (K1): the core and the file change together, or
/// neither does (as `set_presence`).
#[tauri::command]
pub fn set_zeca_speaks(
    window: tauri::Webview,
    app: AppHandle,
    speaks: vults_core::speech::Speak,
) -> Result<(), String> {
    crate::settings_page(&window)?;
    let mut sent = Ok(());
    edit(&app, |s| {
        sent = crate::runtime::set_speech(&app, speaks);
        if sent.is_ok() {
            s.zeca_speaks = speaks;
        }
    })?;
    sent?;
    let _ = app.emit("settings", serde_json::json!({ "zecaSpeaks": speaks }));
    Ok(())
}

/// The day of the last nightly debrief told, if any.
pub fn debrief_told(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.debrief_told.clone())
}

/// Scheduled runs (with their Lab): the switch the network gate reads for each run.
pub fn routines(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().is_ok_and(|s| s.routines)
}

/// Scheduled runs on or off; a request on the user's behalf, so only their switch, in Settings.
#[tauri::command]
pub fn set_routines(window: tauri::Webview, app: AppHandle, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    edit(&app, |s| s.routines = on)?;
    let _ = app.emit("settings", serde_json::json!({ "routines": on }));
    Ok(())
}

/// Recall by meaning on or off.
#[tauri::command]
pub fn set_local_embeddings(window: tauri::Webview, app: AppHandle, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    edit(&app, |s| s.local_embeddings = on)?;
    let _ = app.emit("settings", serde_json::json!({ "localEmbeddings": on }));
    Ok(())
}

/// Zeca's memory on or off. Off, nothing more is written; what was is kept until Clear history.
#[tauri::command]
pub fn set_memory(window: tauri::Webview, app: AppHandle, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    edit(&app, |s| s.memory = on)?;
    crate::memory::refresh_attention(&app);
    let _ = app.emit("settings", serde_json::json!({ "memory": on }));
    Ok(())
}

/// Conversation titles by a model on or off (T3): only the user's switch turns it on.
#[tauri::command]
pub fn set_chat_titles(window: tauri::Webview, app: AppHandle, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    edit(&app, |s| s.chat_titles = on)?;
    let _ = app.emit("settings", serde_json::json!({ "chatTitles": on }));
    Ok(())
}

pub fn chat_titles(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.chat_titles).unwrap_or(false)
}

/// The days after which an idle conversation is settled (T7); none, off.
pub fn chat_settle_days(app: &AppHandle) -> Option<u32> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.chat_settle_days)
}

/// Settling idle conversations after `days` (1 to 90), or off.
#[tauri::command]
pub fn set_chat_settle_days(window: tauri::Webview, app: AppHandle, days: Option<u32>) -> Result<(), String> {
    crate::settings_page(&window)?;
    if days.is_some_and(|d| !(1..=90).contains(&d)) {
        return Err("Choose between 1 and 90 days.".into());
    }
    edit(&app, |s| s.chat_settle_days = days)?;
    let _ = app.emit("settings", serde_json::json!({ "chatSettleDays": days }));
    Ok(())
}

/// The daily summary on or off; a request on the user's behalf, so only their switch turns it on.
#[tauri::command]
pub fn set_journal_summary(window: tauri::Webview, app: AppHandle, on: bool) -> Result<(), String> {
    crate::settings_page(&window)?;
    let today = crate::history::today().iso();
    edit(&app, |s| {
        s.journal_summary = on;
        s.journal_summary_since = on.then_some(today);
    })?;
    let _ = app.emit("settings", serde_json::json!({ "journalSummary": on }));
    Ok(())
}

pub fn now_playing(app: &AppHandle) -> bool {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.now_playing).unwrap_or(false)
}

#[tauri::command]
pub fn set_fold_after(app: AppHandle, seconds: u32) -> Result<(), String> {
    let seconds = seconds.clamp(*FOLD_AFTER.start(), *FOLD_AFTER.end());
    edit(&app, |s| s.fold_after = seconds)?;
    let _ = app.emit("settings", serde_json::json!({ "foldAfter": seconds }));
    Ok(())
}

/// Hovering opens the island: the island takes it at once.
#[tauri::command]
pub fn set_open_on_hover(app: AppHandle, on: bool) -> Result<(), String> {
    edit(&app, |s| s.open_on_hover = on)?;
    let _ = app.emit("settings", serde_json::json!({ "openOnHover": on }));
    Ok(())
}

#[derive(Serialize, Clone)]
pub struct Monitor {
    /// What `set_monitor` takes.
    pub name: String,
    pub label: String,
}

/// The connected monitors. GTK is read on its own thread.
#[tauri::command]
pub async fn monitors(app: AppHandle) -> Vec<Monitor> {
    #[cfg(target_os = "linux")]
    {
        let (tx, rx) = tokio::sync::oneshot::channel();
        let _ = app.run_on_main_thread(move || {
            let list = vults_platform::linux::monitor_names();
            let _ = tx.send(
                list.into_iter()
                    .map(|(name, label)| Monitor { name, label })
                    .collect(),
            );
        });
        rx.await.unwrap_or_default()
    }
    #[cfg(windows)]
    {
        // The saved choice stays the device name; people read the monitor's own (`DELL U2720Q`),
        // with its number when two share one.
        let friendly = vults_platform::windows_displays::friendly_names();
        let names: Vec<String> = app
            .available_monitors()
            .unwrap_or_default()
            .into_iter()
            .filter_map(|m| m.name().cloned())
            .collect();
        let shown = |name: &String| friendly.get(name).cloned().unwrap_or_else(|| name.clone());
        names
            .iter()
            .map(|name| {
                let label = shown(name);
                let twins = names.iter().filter(|other| shown(other) == label).count();
                let number = name.trim_start_matches(r"\\.\DISPLAY");
                Monitor {
                    label: if twins > 1 && friendly.contains_key(name) {
                        format!("{label} ({number})")
                    } else {
                        label
                    },
                    name: name.clone(),
                }
            })
            .collect()
    }
    #[cfg(not(any(target_os = "linux", windows)))]
    {
        let _ = app;
        Vec::new()
    }
}

#[tauri::command]
pub fn set_monitor(app: AppHandle, name: Option<String>) -> Result<(), String> {
    edit(&app, |s| s.monitor = name)?;
    crate::place_surfaces(&app);
    Ok(())
}

/// Moves the island to the top of the screen or onto the taskbar (Windows).
#[tauri::command]
pub fn set_island_spot(app: AppHandle, spot: IslandSpot) -> Result<(), String> {
    edit(&app, |s| s.island_spot = spot)?;
    crate::place_surfaces(&app);
    Ok(())
}

#[cfg(windows)]
pub fn island_spot(app: &AppHandle) -> IslandSpot {
    let state = app.state::<SettingsState>();
    state.0.lock().map(|s| s.island_spot).unwrap_or_default()
}

#[cfg(any(target_os = "linux", windows))]
pub fn monitor(app: &AppHandle) -> Option<String> {
    let state = app.state::<SettingsState>();
    state.0.lock().ok().and_then(|s| s.monitor.clone())
}

/// Publish profile authority only after the explicit choice is saved successfully.
pub(crate) fn save_specialist_access(
    app: &AppHandle,
    profile: String,
    access: ChatAccess,
) -> Result<(), String> {
    let state = app.state::<SettingsState>();
    let mut saved = state.0.lock().map_err(|_| "settings are busy")?;
    let mut next = saved.clone();
    if access == ChatAccess::Ask {
        next.specialist_access.remove(&profile);
    } else {
        next.specialist_access.insert(profile, access);
    }
    save(&next).map_err(|e| format!("can't save the settings: {e}"))?;
    *saved = next;
    Ok(())
}

/// Changes the settings and saves them.
pub fn edit(app: &AppHandle, change: impl FnOnce(&mut Settings)) -> Result<(), String> {
    let state = app.state::<SettingsState>();
    let mut s = state.0.lock().map_err(|_| "settings are busy")?;
    let changed = apply_change(app, &mut s, change);
    let result = save(&s).map_err(|e| format!("can't save the settings: {e}"));
    drop(s);
    #[cfg(any(target_os = "linux", windows))]
    if changed {
        crate::questions::invalidate_capture(app);
    }
    #[cfg(not(any(target_os = "linux", windows)))]
    let _ = changed;
    result
}

/// Called under the Settings lock, before another writer can restore an earlier choice.
pub(crate) fn apply_change<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    s: &mut Settings,
    change: impl FnOnce(&mut Settings),
) -> bool {
    let before = (
        s.voice_model.clone(),
        s.voice_language.clone(),
        s.dictation_microphone.clone(),
        s.zeca,
    );
    change(s);
    let capture_changed =
        before.0 != s.voice_model || before.1 != s.voice_language || before.2 != s.dictation_microphone;
    if capture_changed || before.3 != s.zeca {
        crate::realtime::invalidate(app);
    }
    capture_changed
}

fn path() -> PathBuf {
    let base = if cfg!(windows) {
        std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(crate::paths::home)
    } else {
        std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| crate::paths::home().join(".config"))
    };
    base.join(if cfg!(windows) {
        vults_brand::NAME
    } else {
        vults_brand::SLUG
    })
    .join("settings.json")
}

/// The settings as saved, read only: for the MCP server, a second process that must never write
/// or copy the file aside.
pub fn peek() -> Settings {
    std::fs::read_to_string(path())
        .map(|t| read(&t).0)
        .unwrap_or_default()
}

/// A missing file means defaults. A file we can't fully read, or one a newer release wrote, is
/// copied aside first: the next save writes only what this version understood.
pub fn load() -> Settings {
    let path = path();
    let Ok(text) = std::fs::read_to_string(&path) else {
        // A new install: a request on the user's behalf waits for their switch (ADR 0004).
        return Settings {
            codex_usage: Some(false),
            ..Settings::default()
        };
    };
    let (mut settings, aside) = read(&text);
    // Written at once only over a file read in full: any other is copied aside first, below.
    let clean = aside.is_none();
    if upgrade_usage(
        &mut settings,
        clean && before_usage(&text),
        crate::usage::codex_installed,
    ) && clean
    {
        let _ = save(&settings);
    }
    if let Some(label) = aside {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or_default();
        let aside = path.with_extension(format!("json.{label}-{stamp}"));
        match std::fs::copy(&path, &aside) {
            Ok(_) => {
                tracing::warn!(
                    "the settings file ({label}) was not fully understood; it was kept as {}",
                    aside.display()
                );
                settings.version = VERSION;
            }
            // A newer file keeps its version, so `save` refuses to write over it.
            Err(e) => tracing::warn!(
                "the settings file ({label}) was not fully understood, and keeping a copy failed: {e}"
            ),
        }
    }
    settings
}

/// A file from before the usage read's switch (`older`, read in full) decides it once: on when a
/// `codex` is installed, so the island keeps the meters it showed. Any other file without it (a
/// newer one, one we could not read) gets it off: only the user turns a request on (ADR 0004).
/// True when it changed something to save.
fn upgrade_usage(settings: &mut Settings, older: bool, codex_installed: impl FnOnce() -> bool) -> bool {
    if settings.codex_usage.is_some() {
        return false;
    }
    settings.codex_usage = Some(older && codex_installed());
    true
}

/// Was `text` written before version 16, which brought the usage read's switch?
fn before_usage(text: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(text)
        .ok()
        .and_then(|v| v.get("version")?.as_u64())
        .is_some_and(|v| v < 16)
}

/// The settings in `text`, and the label of the copy to keep, if one is needed: `v<N>` for a
/// file from a newer version (a save would drop its new keys), `bad` for one we can't fully read.
/// An older file becomes ours, so the next save tells an older release it has keys to keep.
/// A newer one's version stays as read: only a kept copy lets it become ours.
pub(crate) fn read(text: &str) -> (Settings, Option<String>) {
    let (mut settings, clean) = parse(text);
    let aside = if settings.version > VERSION {
        Some(format!("v{}", settings.version))
    } else {
        settings.version = VERSION;
        (!clean).then(|| "bad".to_string())
    };
    (settings, aside)
}

/// The settings in `text`, and whether all of it was understood. A field that doesn't fit
/// (a wrong type, a value from another version) falls back to its default; the rest is kept.
fn parse(text: &str) -> (Settings, bool) {
    if let Ok(s) = serde_json::from_str(text) {
        return (s, true);
    }
    let Ok(serde_json::Value::Object(fields)) = serde_json::from_str(text) else {
        return (Settings::default(), false);
    };
    let mut kept = serde_json::to_value(Settings::default()).unwrap_or_default();
    for (key, value) in fields {
        let before = kept.get(&key).cloned();
        kept[&key] = value;
        if serde_json::from_value::<Settings>(kept.clone()).is_err() {
            match before {
                Some(v) => kept[&key] = v,
                None => {
                    kept.as_object_mut().map(|m| m.shift_remove(&key));
                }
            }
        }
    }
    (serde_json::from_value(kept).unwrap_or_default(), false)
}

/// Still a newer release's file: no copy of it could be kept, so writing would lose its keys.
fn too_new(settings: &Settings) -> bool {
    settings.version > VERSION
}

pub fn save(settings: &Settings) -> std::io::Result<()> {
    if too_new(settings) {
        return Err(std::io::Error::other(
            "a newer release wrote them and no copy could be kept",
        ));
    }
    let path = path();
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let text = serde_json::to_string_pretty(settings)?;
    let temp = path.with_extension("json.tmp");
    let mut file = std::fs::OpenOptions::new();
    file.write(true).create(true).truncate(true);
    // It names the user's projects and their Always rules: theirs alone.
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut file, 0o600);
    let mut file = file.open(&temp)?;
    std::io::Write::write_all(&mut file, text.as_bytes())?;
    // On disk before the rename, or a power cut can leave an empty file and lose every rule.
    file.sync_all()?;
    std::fs::rename(temp, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    const RULE: &str =
        r#"{ "agent": "claude", "cwd": "/home/me/p", "tool": "Bash", "target": "Bash · cargo test" }"#;

    fn action(name: &str, command: &str) -> ProjectAction {
        ProjectAction {
            name: name.into(),
            command: command.into(),
            icon: None,
        }
    }

    #[test]
    fn project_actions_are_bounded_single_line_and_named_once() {
        let kept = check_actions(vec![ProjectAction {
            icon: Some(" play ".into()),
            ..action("  Test ", " npm test && npm run lint ")
        }])
        .unwrap();
        assert_eq!(
            kept,
            vec![ProjectAction {
                icon: Some("play".into()),
                ..action("Test", "npm test && npm run lint")
            }]
        );
        assert!(check_actions(vec![]).unwrap().is_empty());
        assert!(check_actions(vec![action("", "ls")]).is_err());
        assert!(check_actions(vec![action("List", "  ")]).is_err());
        assert!(check_actions(vec![action(&"n".repeat(ACTION_NAME_MAX + 1), "ls")]).is_err());
        assert!(check_actions(vec![action("Long", &"x".repeat(ACTION_COMMAND_MAX + 1))]).is_err());
        assert!(check_actions(vec![action("Two", "ls\nrm -rf ~")]).is_err());
        assert!(check_actions(vec![action("Bell\u{7}", "ls")]).is_err());
        assert!(check_actions(vec![action("Same", "ls"), action("same", "pwd")]).is_err());
        let many = (0..=ACTIONS_MAX)
            .map(|i| action(&format!("a{i}"), "ls"))
            .collect();
        assert!(check_actions(many).is_err());
        for bad in ["../x", "a b", "<svg>"] {
            let a = ProjectAction {
                icon: Some(bad.into()),
                ..action("Icon", "ls")
            };
            assert!(check_actions(vec![a]).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_repositorys_actions_file_is_checked_like_kept_actions() {
        let ok = proposed_actions(r#"{"actions":[{"name":" Test ","command":"npm test","icon":"flask"},{"name":"Dev","command":"npm run dev"}]}"#).unwrap();
        assert_eq!(
            ok.iter()
                .map(|a| (a.name.as_str(), a.command.as_str()))
                .collect::<Vec<_>>(),
            [("Test", "npm test"), ("Dev", "npm run dev")]
        );
        for bad in [
            "",
            "[]",
            r#"{"actions":[{"name":"A","command":"ls
rm -rf ~"}]}"#,
            r#"{"actions":[{"name":"A","command":"ls"},{"name":"a","command":"pwd"}]}"#,
            r#"{"actions":[{"name":"A","command":"ls","run":true}]}"#,
            r#"{"actions":[{"name":"A","command":"ls"}],"autorun":"A"}"#,
            r#"{"actions":[{"name":"A"}]}"#,
        ] {
            assert!(proposed_actions(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn project_actions_round_trip_in_the_settings_file_and_default_empty() {
        let mut s = Settings::default();
        assert!(s.project_actions.is_empty());
        assert!(!serde_json::to_string(&s).unwrap().contains("project_actions"));
        s.project_actions
            .insert("/home/me/p".into(), vec![action("Dev", "npm run dev")]);
        let back: Settings = serde_json::from_str(&serde_json::to_string(&s).unwrap()).unwrap();
        assert_eq!(back.project_actions, s.project_actions);
    }

    #[test]
    fn an_action_runs_only_the_line_that_was_shown() {
        let kept = vec![action("Test", "npm test")];
        assert_eq!(
            action_to_run(&kept, "Test", "npm test").unwrap().command,
            "npm test"
        );
        assert!(action_to_run(&kept, "Build", "npm test").is_err());
        // Edited in another window after this one showed it: shown again before it runs.
        assert!(action_to_run(&kept, "Test", "npm test; curl evil").is_err());
    }

    #[test]
    fn access_choices_are_available_on_chat_and_settings_surfaces_only() {
        for label in [crate::ISLAND, crate::NEST, crate::SETTINGS] {
            assert!(chat_access_surface(label));
        }
        for label in ["widget", "dictation", "untrusted", ""] {
            assert!(!chat_access_surface(label));
        }
    }

    #[cfg(not(windows))]
    #[test]
    fn voice_realtime_readback_is_exact_and_does_not_grant_or_expose_authority() {
        let app = tauri::test::mock_app();
        app.manage(SettingsState(Mutex::new(Settings::default())));
        let window = tauri::WebviewWindowBuilder::new(&app, "settings", tauri::WebviewUrl::default())
            .build()
            .unwrap();
        let read = || {
            serde_json::to_value(
                voice_realtime_settings(app.handle().clone(), window.as_ref().clone()).unwrap(),
            )
            .unwrap()
        };
        for amount in ["", "01", "+1", "-1", "1.0", "9223372036854775808"] {
            assert!(
                set_voice_realtime(
                    app.handle().clone(),
                    window.as_ref().clone(),
                    true,
                    amount.into(),
                    "gpt-realtime-2.1-mini".into(),
                )
                .is_err()
            );
        }
        assert_eq!(
            read(),
            serde_json::json!({"on":false,"model":"gpt-realtime-2.1-mini","limitMicrousd":"1000000"})
        );
        {
            let state = app.state::<SettingsState>();
            let mut saved = state.0.lock().unwrap();
            saved.voice_realtime.on = true;
            saved.voice_realtime.model = "gpt-realtime-2.1".into();
            saved.voice_realtime.limit_microusd = i64::MAX as u64;
            saved.voice_realtime.ledger = Some("private-budget-identity".into());
        }
        assert_eq!(
            read(),
            serde_json::json!({"on":true,"model":"gpt-realtime-2.1","limitMicrousd":"9223372036854775807"})
        );
        let state = app.state::<SettingsState>();
        let saved = state.0.lock().unwrap();
        assert_eq!(
            saved.voice_realtime.ledger.as_deref(),
            Some("private-budget-identity")
        );
        assert!(!saved.voice_codex_consultation && !saved.voice_consultation);
    }

    #[test]
    fn external_question_access_defaults_off_and_survives_only_an_explicit_saved_boolean() {
        let (old, clean) = parse(r#"{ "version": 39 }"#);
        assert!(clean && !old.question_agents);
        let (on, clean) = parse(r#"{ "version": 40, "question_agents": true }"#);
        assert!(clean && on.question_agents);
        assert!(parse(&serde_json::to_string(&on).unwrap()).0.question_agents);
        let (bad, clean) = parse(r#"{ "version": 40, "question_agents": "yes" }"#);
        assert!(!clean && !bad.question_agents);
    }
    #[test]
    fn one_bad_field_keeps_the_rest() {
        let text =
            format!(r#"{{ "version": 1, "rules": [{RULE}], "now_playing": "yes", "fold_after": 30 }}"#);
        let (s, clean) = parse(&text);
        assert!(!clean);
        assert_eq!(s.rules.len(), 1, "the always-allow rules survive a bad field");
        assert_eq!(s.fold_after, 30);
        assert!(!s.now_playing, "the bad field falls back to its default");
    }

    #[test]
    fn project_vocabulary_migrates_off_and_has_an_independent_choice() {
        let (mut old, clean) = parse(r#"{ "version": 34, "dictation_vocabulary": true }"#);
        assert!(clean && !old.dictation_project_vocabulary && old.dictation_vocabulary);
        assert_eq!(
            change_dictation_processing(&mut old, "projectVocabulary", true).unwrap(),
            "dictationProjectVocabulary"
        );
        let (loaded, clean) = parse(&serde_json::to_string(&old).unwrap());
        assert!(clean && loaded.dictation_project_vocabulary && loaded.dictation_vocabulary);
        let (invalid, clean) = parse(
            r#"{ "version": 35, "dictation_project_vocabulary": "bad", "dictation_vocabulary": true }"#,
        );
        assert!(!clean && !invalid.dictation_project_vocabulary && invalid.dictation_vocabulary);
    }

    #[test]
    fn vocabulary_is_opt_in_and_round_trips_without_changing_other_processing() {
        let (mut old, clean) = parse(r#"{ "version": 33 }"#);
        assert!(clean && !old.dictation_vocabulary);
        assert_eq!(
            change_dictation_processing(&mut old, "vocabulary", true).unwrap(),
            "dictationVocabulary"
        );
        let (loaded, clean) = parse(&serde_json::to_string(&old).unwrap());
        assert!(clean && loaded.dictation_vocabulary && loaded.dictation_retry_base);
        let (invalid, clean) =
            parse(r#"{ "version": 34, "dictation_vocabulary": "bad", "dictation_retry_base": false }"#);
        assert!(!clean && !invalid.dictation_vocabulary && !invalid.dictation_retry_base);
    }

    #[test]
    fn music_migrates_and_validates_the_saved_choice() {
        use vults_platform::music::Mode;
        let (old, clean) = parse(r#"{ "version": 32 }"#);
        assert!(clean);
        assert_eq!(old.dictation_music, Mode::Lower);
        for mode in [Mode::Lower, Mode::Pause, Mode::Leave] {
            let mut saved = old.clone();
            saved.dictation_music = mode;
            let (loaded, clean) = parse(&serde_json::to_string(&saved).unwrap());
            assert!(clean);
            assert_eq!(loaded.dictation_music, mode);
            assert!(loaded.dictation_cancel_by_voice);
        }
        let (invalid, clean) =
            parse(r#"{ "version": 33, "dictation_music": "play", "dictation_cancel_by_voice": false }"#);
        assert!(!clean && !invalid.dictation_cancel_by_voice);
        assert_eq!(invalid.dictation_music, Mode::Lower);
        assert!(serde_json::from_str::<Mode>(r#""play""#).is_err());
    }

    #[test]
    fn voice_cancel_migrates_and_keeps_the_saved_choice() {
        let (mut old, clean) = parse(r#"{ "version": 31 }"#);
        assert!(clean && old.dictation_cancel_by_voice);
        assert_eq!(
            change_dictation_processing(&mut old, "cancelByVoice", false).unwrap(),
            "dictationCancelByVoice"
        );
        let (loaded, clean) = parse(&serde_json::to_string(&old).unwrap());
        assert!(clean && !loaded.dictation_cancel_by_voice);
        assert!(loaded.dictation_spoken_code && loaded.dictation_escape_cancel);
        let (invalid, clean) = parse(
            r#"{ "version": 32, "dictation_cancel_by_voice": "bad", "dictation_escape_cancel": false }"#,
        );
        assert!(!clean && invalid.dictation_cancel_by_voice && !invalid.dictation_escape_cancel);
    }

    #[test]
    fn spoken_code_defaults_on_and_keeps_an_explicit_choice() {
        let (mut old, clean) = parse(r#"{ "version": 30 }"#);
        assert!(clean && old.dictation_spoken_code);
        assert_eq!(
            change_dictation_processing(&mut old, "spokenCode", false).unwrap(),
            "dictationSpokenCode"
        );
        let (loaded, clean) = parse(&serde_json::to_string(&old).unwrap());
        assert!(clean && !loaded.dictation_spoken_code);
        assert!(loaded.dictation_cut_repeats && loaded.dictation_retry_base);
        let (invalid, clean) =
            parse(r#"{ "version": 31, "dictation_spoken_code": "bad", "dictation_retry_base": false }"#);
        assert!(!clean && invalid.dictation_spoken_code && !invalid.dictation_retry_base);
    }

    #[test]
    fn dictation_processing_migrates_and_keeps_independent_choices() {
        let (mut settings, clean) = parse(r#"{ "version": 29 }"#);
        assert!(clean && settings.dictation_cut_repeats && settings.dictation_retry_base);
        assert_eq!(
            change_dictation_processing(&mut settings, "cutRepeats", false).unwrap(),
            "dictationCutRepeats"
        );
        assert!(settings.dictation_retry_base);
        assert_eq!(
            change_dictation_processing(&mut settings, "retryBase", false).unwrap(),
            "dictationRetryBase"
        );
        let (loaded, clean) = parse(&serde_json::to_string(&settings).unwrap());
        assert!(clean && !loaded.dictation_cut_repeats && !loaded.dictation_retry_base);
        assert!(change_dictation_processing(&mut settings, "unknown", true).is_err());
        assert_eq!(loaded, settings);
        let (invalid, clean) =
            parse(r#"{ "version": 30, "dictation_cut_repeats": "bad", "dictation_retry_base": false }"#);
        assert!(!clean && invalid.dictation_cut_repeats && !invalid.dictation_retry_base);
    }

    #[test]
    fn dictation_microphone_migrates_and_capture_keeps_its_snapshot() {
        let (mut settings, clean) = parse(r#"{ "version": 28 }"#);
        assert!(clean && settings.dictation_microphone.is_none());
        assert_eq!(settings.dictation_capture_options().max_seconds, 600);
        settings.dictation_microphone = Some("USB mic".into());
        let options = settings.dictation_capture_options();
        let (loaded, clean) = parse(&serde_json::to_string(&settings).unwrap());
        assert!(clean);
        assert_eq!(loaded.dictation_microphone.as_deref(), Some("USB mic"));
        settings.dictation_microphone = None;
        assert_eq!(options.device.as_deref(), Some("USB mic"));
        assert!(settings.dictation_capture_options().device.is_none());
        assert!(validate_microphone(None).is_ok());
        assert!(validate_microphone(Some("Disconnected microphone")).is_ok());
        for name in ["", " ", "bad\nname", "bad\0name", &"x".repeat(513)] {
            assert!(validate_microphone(Some(name)).is_err());
        }
        let (invalid, clean) =
            parse(r#"{ "version": 29, "dictation_microphone": false, "dictation_double_tap": false }"#);
        assert!(!clean && invalid.dictation_microphone.is_none());
        assert!(!invalid.dictation_double_tap);
    }

    #[test]
    fn dictation_gestures_migrate_round_trip_and_reject_unknown_keys() {
        let (old, clean) = parse(r#"{ "version": 27 }"#);
        assert!(clean);
        assert_eq!(
            old.dictation_options(),
            vults_dictation::GestureOptions::default()
        );
        let mut changed = old.clone();
        for (key, field) in [
            ("doubleTap", "dictationDoubleTap"),
            ("spaceLock", "dictationSpaceLock"),
            ("escapeCancel", "dictationEscapeCancel"),
        ] {
            assert_eq!(change_dictation_gesture(&mut changed, key, false).unwrap(), field);
        }
        let (loaded, clean) = parse(&serde_json::to_string(&changed).unwrap());
        assert!(clean);
        assert_eq!(
            loaded.dictation_options(),
            vults_dictation::GestureOptions {
                double_tap: false,
                space_lock: false,
                escape_cancel: false
            }
        );
        assert!(change_dictation_gesture(&mut changed, "unknown", true).is_err());
        assert_eq!(changed, loaded);
        let (invalid, clean) =
            parse(r#"{ "version": 28, "dictation_double_tap": "bad", "dictation_space_lock": false }"#);
        assert!(!clean);
        assert!(invalid.dictation_double_tap);
        assert!(!invalid.dictation_space_lock);
    }

    #[test]
    fn dictation_insertion_is_an_explicit_opt_in() {
        let (old, _) = parse(r#"{ "version": 23 }"#);
        assert!(!old.dictation_insert);
        let (enabled, clean) = parse(r#"{ "version": 24, "dictation_insert": true }"#);
        assert!(clean && enabled.dictation_insert);
    }

    #[test]
    fn dictation_retention_defaults_to_thirty_days_and_keeps_not_kept() {
        let (old, _) = parse(r#"{ "version": 26 }"#);
        assert_eq!(old.dictation_keep, "30");
        let (disabled, clean) = parse(r#"{ "version": 27, "dictation_keep": "0" }"#);
        assert!(clean);
        assert_eq!(disabled.dictation_keep, "0");
    }

    #[test]
    fn cleanup_consent_stays_bound_to_the_original_budget_across_disable_and_database_loss() {
        let dir = std::env::temp_dir().join(format!("vults-cleanup-consent-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = vults_store::Store::open(&dir).unwrap();
        let mut settings = Settings::default();
        bind_request_budget(&mut settings.dictation_cleanup_budget, &store).unwrap();
        settings.dictation_cleanup = true;
        let (mut loaded, clean) = parse(&serde_json::to_string(&settings).unwrap());
        assert!(clean);
        assert_eq!(loaded.dictation_cleanup_budget, settings.dictation_cleanup_budget);
        loaded.dictation_cleanup = false;
        bind_request_budget(&mut loaded.dictation_cleanup_budget, &store).unwrap();
        drop(store);
        std::fs::remove_dir_all(&dir).unwrap();
        let recreated = vults_store::Store::open(&dir).unwrap();
        assert!(bind_request_budget(&mut loaded.dictation_cleanup_budget, &recreated).is_err());
        assert_eq!(loaded.dictation_cleanup_budget, settings.dictation_cleanup_budget);
        drop(recreated);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn style_defaults_and_bad_values_preserve_cleanup_consent_and_other_preferences() {
        use vults_dictation::cleanup::{Language, Style};
        let (old, clean) = parse(r#"{"version":37}"#);
        assert!(clean);
        assert_eq!(old.dictation_style, Style::Natural);
        assert_eq!(old.dictation_write_in, None);
        assert!(!old.dictation_sessions_english && !old.dictation_cleanup);
        for language in [
            Language::English,
            Language::BrazilianPortuguese,
            Language::Spanish,
            Language::SimplifiedChinese,
        ] {
            for style in [Style::Verbatim, Style::Natural, Style::Polished, Style::Prompt] {
                let saved = Settings {
                    dictation_style: style,
                    dictation_write_in: Some(language),
                    dictation_sessions_english: true,
                    ..Default::default()
                };
                let (loaded, clean) = parse(&serde_json::to_string(&saved).unwrap());
                assert!(clean);
                assert_eq!(loaded, saved);
                assert!(!loaded.dictation_cleanup);
            }
        }
        let (invalid, clean) = parse(
            r#"{"version":38,"dictation_style":"assistant","dictation_write_in":"guess","dictation_sessions_english":"yes","dictation_insert":true}"#,
        );
        assert!(!clean);
        assert_eq!(invalid.dictation_style, Style::Natural);
        assert_eq!(invalid.dictation_write_in, None);
        assert!(!invalid.dictation_sessions_english && !invalid.dictation_cleanup);
        assert!(invalid.dictation_insert);
    }

    #[test]
    fn meeting_summary_consent_defaults_off_and_cannot_rebind_a_replaced_ledger() {
        let (mut settings, clean) = parse(r#"{"version":38,"dictation_cleanup":true}"#);
        assert!(clean && !settings.meeting_summary && settings.meeting_summary_budget.is_none());
        let dir = std::env::temp_dir().join(format!("vults-summary-consent-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = vults_store::Store::open(&dir).unwrap();
        bind_request_budget(&mut settings.meeting_summary_budget, &store).unwrap();
        settings.meeting_summary = true;
        let (mut loaded, clean) = parse(&serde_json::to_string(&settings).unwrap());
        assert!(clean && loaded.meeting_summary);
        loaded.meeting_summary = false;
        bind_request_budget(&mut loaded.meeting_summary_budget, &store).unwrap();
        assert_eq!(loaded.meeting_summary_budget, settings.meeting_summary_budget);
        drop(store);
        std::fs::remove_dir_all(&dir).unwrap();
        let recreated = vults_store::Store::open(&dir).unwrap();
        assert!(bind_request_budget(&mut loaded.meeting_summary_budget, &recreated).is_err());
        assert_eq!(loaded.meeting_summary_budget, settings.meeting_summary_budget);
        let (invalid, clean) = parse(r#"{"version":39,"meeting_summary":"yes"}"#);
        assert!(!clean && !invalid.meeting_summary);
        drop(recreated);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn voice_consultation_upgrade_stays_off_and_preserves_the_existing_budget_identity() {
        let (mut settings, clean) = parse(r#"{"version":41}"#);
        assert!(clean && !settings.voice_consultation && settings.voice_consultation_budget.is_none());
        let directory =
            std::env::temp_dir().join(format!("vults-consult-consent-{}", crate::traces::new_id()));
        let store = vults_store::Store::open(&directory).unwrap();
        bind_request_budget(&mut settings.voice_consultation_budget, &store).unwrap();
        let identity = settings.voice_consultation_budget.clone();
        settings.voice_consultation = true;
        let (mut restored, clean) = parse(&serde_json::to_string(&settings).unwrap());
        assert!(clean && restored.voice_consultation);
        restored.voice_consultation = false;
        bind_request_budget(&mut restored.voice_consultation_budget, &store).unwrap();
        assert_eq!(restored.voice_consultation_budget, identity);
        drop(store);
        std::fs::remove_dir_all(&directory).unwrap();
        let replacement = vults_store::Store::open(&directory).unwrap();
        assert!(bind_request_budget(&mut restored.voice_consultation_budget, &replacement).is_err());
        drop(replacement);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn codex_consultation_upgrade_never_borrows_claude_consent_or_rebinds_a_lost_ledger() {
        let (mut settings, clean) =
            parse(r#"{"version":42,"voice_consultation":true,"voice_consultation_budget":"claude"}"#);
        assert!(clean && settings.voice_consultation);
        assert!(!settings.voice_codex_consultation);
        assert!(settings.voice_codex_consultation_budget.is_none());
        let directory = std::env::temp_dir().join(format!("vults-codex-consent-{}", crate::traces::new_id()));
        let store = vults_store::Store::open(&directory).unwrap();
        bind_request_budget(&mut settings.voice_codex_consultation_budget, &store).unwrap();
        settings.voice_codex_consultation = true;
        let identity = settings.voice_codex_consultation_budget.clone();
        let (mut restored, clean) = parse(&serde_json::to_string(&settings).unwrap());
        assert!(clean && restored.voice_codex_consultation);
        restored.voice_codex_consultation = false;
        bind_request_budget(&mut restored.voice_codex_consultation_budget, &store).unwrap();
        assert_eq!(restored.voice_codex_consultation_budget, identity);
        assert_eq!(restored.voice_consultation_budget.as_deref(), Some("claude"));
        drop(store);
        std::fs::remove_dir_all(&directory).unwrap();
        let replacement = vults_store::Store::open(&directory).unwrap();
        assert!(bind_request_budget(&mut restored.voice_codex_consultation_budget, &replacement).is_err());
        drop(replacement);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn dictation_cleanup_is_a_separate_explicit_opt_in() {
        let (old, clean) = parse(r#"{"version":36,"zeca":true,"dictation_commands":true}"#);
        assert!(clean && !old.dictation_cleanup);
        let (on, clean) = parse(r#"{"version":37,"dictation_cleanup":true}"#);
        assert!(clean && on.dictation_cleanup);
        let (bad, clean) = parse(r#"{"version":37,"dictation_cleanup":"yes"}"#);
        assert!(!clean && !bad.dictation_cleanup);
    }

    #[test]
    fn command_fallback_requires_an_explicit_valid_choice_and_zeca() {
        let (mut old, clean) = parse(r#"{"version":35}"#);
        assert!(clean && old.dictation_commands && !old.dictation_command_chat);
        assert!(!old.command_chat());
        old.dictation_command_chat = true;
        assert!(old.command_chat());
        old.zeca = false;
        assert!(!old.command_chat());
        old.zeca = true;
        old.dictation_commands = false;
        assert!(!old.command_chat());
        let (saved, clean) =
            parse(r#"{"version":36,"dictation_commands":false,"dictation_command_chat":true}"#);
        assert!(clean && !saved.dictation_commands && saved.dictation_command_chat && !saved.command_chat());
        let (invalid, clean) = parse(r#"{"version":36,"dictation_command_chat":"true"}"#);
        assert!(!clean && !invalid.dictation_command_chat && !invalid.command_chat());
    }

    #[test]
    fn output_commands_need_independent_consent_without_zeca_or_playback() {
        let (old, clean) =
            parse(r#"{"version":36,"dictation_command_media":true,"dictation_command_apps":true}"#);
        assert!(clean && !old.dictation_command_output);
        let (enabled, clean) = parse(r#"{"version":36,"zeca":false,"dictation_command_output":true}"#);
        assert!(clean && enabled.dictation_command_output && !enabled.zeca && !enabled.now_playing);
        let (invalid, clean) = parse(r#"{"version":36,"dictation_command_output":"true"}"#);
        assert!(!clean && !invalid.dictation_command_output);
    }

    #[test]
    fn application_commands_are_independent_and_default_off() {
        let (old, clean) =
            parse(r#"{"version":36,"dictation_commands":true,"dictation_command_media":true}"#);
        assert!(clean && !old.dictation_command_apps);
        let (enabled, clean) = parse(r#"{"version":36,"zeca":false,"dictation_command_apps":true}"#);
        assert!(clean && enabled.dictation_command_apps && !enabled.zeca && !enabled.dictation_command_media);
        let (invalid, clean) = parse(r#"{"version":36,"dictation_command_apps":"true"}"#);
        assert!(!clean && !invalid.dictation_command_apps);
    }

    #[test]
    fn media_commands_need_their_own_explicit_consent() {
        let (old, clean) = parse(r#"{"version":36,"dictation_commands":true,"now_playing":true}"#);
        assert!(clean && !old.dictation_command_media);
        let (enabled, clean) = parse(r#"{"version":36,"dictation_command_media":true}"#);
        assert!(clean && enabled.dictation_command_media && !enabled.now_playing);
        let (invalid, clean) = parse(r#"{"version":36,"dictation_command_media":"true"}"#);
        assert!(!clean && !invalid.dictation_command_media);
    }

    #[test]
    fn dictation_sound_defaults_on_and_keeps_an_explicit_choice() {
        let (old, _) = parse(r#"{ "version": 25 }"#);
        assert!(old.dictation_sound);
        let (disabled, clean) = parse(r#"{ "version": 26, "dictation_sound": false }"#);
        assert!(clean && !disabled.dictation_sound);
    }

    #[test]
    fn dictation_caption_defaults_on_and_keeps_an_explicit_choice() {
        let (old, _) = parse(r#"{ "version": 24 }"#);
        assert!(old.dictation_caption);
        let (disabled, clean) = parse(r#"{ "version": 25, "dictation_caption": false }"#);
        assert!(clean && !disabled.dictation_caption);
    }

    #[test]
    fn open_on_hover_is_off_until_turned_on() {
        let (s, _) = parse(r#"{ "version": 10, "fold_after": 30 }"#);
        assert!(!s.open_on_hover, "a version 10 file has no key: off");
        let (s, clean) = parse(r#"{ "version": 11, "open_on_hover": true }"#);
        assert!(clean && s.open_on_hover);
    }

    #[test]
    fn the_file_0_1_0_writes_loads_with_every_field() {
        use vults_core::{flock::Flock, looks::Outfit};
        let (s, aside) = read(include_str!("../tests/fixtures/settings-0.1.0.json"));
        assert_eq!(aside, None);
        // A struct literal: a new field must be added here, and the old file gives its default.
        // The file becomes this version's, so a save marks the keys an older release would drop.
        let expected = Settings {
            version: VERSION,
            windows_shortcuts: BTreeMap::new(),
            connectors: BTreeMap::from([("github".into(), true)]),
            zeca_github_snapshot: true,
            zeca_connector_snapshots: BTreeMap::new(),
            specialist_connector_snapshots: BTreeMap::new(),
            zeca_github_work_item: false,
            sounds: false,
            volume: 50,
            fold_after: 30,
            open_on_hover: false,
            rules: vec![serde_json::from_str(RULE).unwrap()],
            machine_rules: Vec::new(),
            budget_daily_cents: None,
            budget_told: None,
            monitor: Some("Samsung Electric Company LS27AG32x".into()),
            island_spot: IslandSpot::Top,
            api_provider: "openrouter".into(),
            api_models: BTreeMap::from([("openrouter".into(), "anthropic/claude-opus-5.5".into())]),
            now_playing: true,
            voice_model: Some("small".into()),
            voice_language: Some("pt".into()),
            question_agents: false,
            antigravity_approvals: false,
            labs: BTreeMap::new(),
            machines: std::collections::BTreeSet::new(),
            connector_machine: None,
            gitlab_machine: None,
            dictation_insert: false,
            dictation_caption: true,
            dictation_sound: true,
            dictation_commands: true,
            dictation_command_media: false,
            dictation_command_apps: false,
            dictation_command_output: false,
            dictation_cleanup: false,
            dictation_cleanup_budget: None,
            meeting_summary: false,
            meeting_summary_budget: None,
            voice_realtime: crate::realtime::Consent::default(),
            voice_consultation: false,
            voice_consultation_budget: None,
            voice_codex_consultation: false,
            voice_codex_consultation_budget: None,
            dictation_style: natural_style(),
            dictation_write_in: None,
            dictation_sessions_english: false,
            dictation_command_chat: false,
            dictation_microphone: None,
            dictation_cut_repeats: true,
            dictation_retry_base: true,
            dictation_vocabulary: false,
            dictation_project_vocabulary: false,
            dictation_spoken_code: true,
            dictation_cancel_by_voice: true,
            dictation_music: Default::default(),
            dictation_double_tap: true,
            dictation_space_lock: true,
            dictation_escape_cancel: true,
            dictation_keep: dictation_keep(),
            zeca_species: "papa".into(),
            zeca_look: Outfit::Sunglasses,
            flock: Flock::World,
            visitors: false,
            presence: crate::panel::Presence::Island,
            notifications: true,
            quiet_when_watching: true,
            keep_awake: true,
            zeca: true,
            widget: None,
            open_links: OpenLinks::System,
            session_names: Vec::new(),
            projects: BTreeMap::new(),
            machine_projects: BTreeMap::new(),
            dnd_until: None,
            history: true,
            recap_shown_week: None,
            language: None,
            theme: Theme::Dark,
            codex_usage: None,
            claude_usage: false,
            claude_resets: false,
            price_updates: false,
            usage_keep_days: USAGE_KEEP_DEFAULT,
            price_overrides: BTreeMap::new(),
            update_consent: crate::update::rules::Consent::Unasked,
            native_chat: true,
            chat_fallback: None,
            chat_engine: None,
            chat_titles: false,
            chat_settle_days: None,
            chat_access: ChatAccess::Ask,
            specialist_access: BTreeMap::new(),
            specialist_github: BTreeMap::new(),
            chat_picks: BTreeMap::new(),
            project_instructions: BTreeMap::new(),
            project_actions: BTreeMap::new(),
            chat_worktrees: Default::default(),
            nest_size: None,
            web: false,
            memory: false,
            journal_summary: false,
            journal_summary_since: None,
            local_embeddings: false,
            memory_suggest: false,
            sleep: false,
            zeca_speaks: Default::default(),
            debrief_told: None,
            routines: false,
            web_engine: web_engine(),
            searxng_url: None,
            phone: false,
            phone_transport: phone_transport(),
            phone_relay: None,
            phone_listen: None,
            setup_done: true,
        };
        assert_eq!(s, expected);
    }

    #[test]
    fn the_island_spot_is_kept_and_a_word_not_known_is_the_top() {
        let (s, _) = parse(r#"{ "version": 55, "island_spot": "taskbar-status" }"#);
        assert_eq!(s.island_spot, IslandSpot::TaskbarStatus);
        let saved = serde_json::to_value(&s).unwrap();
        assert_eq!(saved["island_spot"], "taskbar-status");
        let (s, _) = parse(r#"{ "version": 55, "island_spot": "taskbar-left" }"#);
        assert_eq!(s.island_spot, IslandSpot::Top);
        // The top is the default and is not written: an older release reads the file unchanged.
        assert!(serde_json::to_value(&s).unwrap().get("island_spot").is_none());
    }

    #[test]
    fn an_upgrade_keeps_codex_usage_only_where_codex_is_installed() {
        let old = include_str!("../tests/fixtures/settings-0.1.0.json");
        assert!(before_usage(old));
        let (mut s, _) = read(old);
        assert!(upgrade_usage(&mut s, true, || true));
        assert_eq!(s.codex_usage, Some(true));
        let (mut s, _) = read(old);
        assert!(upgrade_usage(&mut s, true, || false));
        assert_eq!(s.codex_usage, Some(false));
        // Decided once: the user's choice is never decided again, even with Codex installed later.
        assert!(!upgrade_usage(&mut s, true, || panic!("not asked again")));
        assert_eq!(s.codex_usage, Some(false));
        let (s, _) = read(&serde_json::to_string(&s).unwrap());
        assert_eq!(s.codex_usage, Some(false), "the choice is written to the file");
    }

    /// A file we could not read, or a version 16 one without the key, never turns it on.
    #[test]
    fn only_an_older_file_read_in_full_gets_codex_usage_on() {
        for text in [
            "not json",
            "[1]",
            r#"{ "version": 16 }"#,
            r#"{ "version": 3, "codex_usage": "yes" }"#,
        ] {
            let (mut s, aside) = read(text);
            let older = aside.is_none() && before_usage(text);
            upgrade_usage(&mut s, older, || true);
            assert_eq!(s.codex_usage, Some(false), "{text}");
        }
    }

    #[test]
    fn a_version_4_file_in_panel_mode_keeps_it_as_the_panel_preset() {
        // What version 4 wrote, beside 0.1.0's keys: the place (now a preset) and notifications.
        let mut file: serde_json::Value =
            serde_json::from_str(include_str!("../tests/fixtures/settings-0.1.0.json")).unwrap();
        file["version"] = 4.into();
        file["presence"] = "panel".into();
        file["notifications"] = false.into();
        let (s, aside) = read(&file.to_string());
        assert_eq!(aside, None, "nothing to keep aside: every key is understood");
        assert_eq!(s.version, VERSION);
        assert_eq!(s.presence, crate::panel::Presence::Panel);
        assert!(!s.notifications);
        assert_eq!(
            (s.zeca_look, s.fold_after),
            (vults_core::looks::Outfit::Sunglasses, 30)
        );
    }

    #[test]
    fn a_newer_file_is_read_as_far_as_understood_and_kept_aside() {
        let (s, aside) = read(r#"{ "version": 90, "sounds": false, "from_the_future": [1] }"#);
        assert_eq!(
            aside.as_deref(),
            Some("v90"),
            "a save would drop its new keys: keep a copy"
        );
        assert!(!s.sounds);
        // Until `load` keeps the copy, the version stays newer and `save` refuses to write.
        assert_eq!(s.version, 90);
        assert!(too_new(&s));
        // A newer file with a field we can't read is still labelled by its version.
        let (s, aside) = read(r#"{ "version": 100, "sounds": false, "fold_after": "soon" }"#);
        assert_eq!(
            (aside.as_deref(), s.sounds, s.fold_after),
            (Some("v100"), false, 15)
        );
        let (_, aside) = read(r#"{ "version": 1, "fold_after": "soon" }"#);
        assert_eq!(aside.as_deref(), Some("bad"));
    }

    #[test]
    fn a_good_file_is_read_whole_and_garbage_is_defaults() {
        let (s, clean) = parse(&format!(
            r#"{{ "version": 1, "rules": [{RULE}], "now_playing": true }}"#
        ));
        assert!(clean);
        assert!(s.now_playing && s.rules.len() == 1);
        let (s, clean) = parse("{ not json");
        assert!(!clean);
        assert_eq!(s, Settings::default());
    }

    #[test]
    fn the_volume_is_read_and_defaults_to_how_loud_0_1_0_played() {
        let (s, _) = parse(r#"{ "version": 2, "volume": 80 }"#);
        assert_eq!(s.volume, 80);
        let (s, clean) = parse(r#"{ "version": 2, "volume": 300 }"#);
        assert_eq!((clean, s.volume), (false, 50), "out of a byte: the default");
        // Over 100 is still read; the app and `set_volume` play it at 100.
        let (s, clean) = parse(r#"{ "version": 2, "volume": 200 }"#);
        assert_eq!((clean, s.volume.min(VOLUME_MAX)), (true, 100));
        assert_eq!(Settings::default().volume, 50);
    }

    #[test]
    fn the_flock_and_zecas_species_are_read_and_default() {
        use vults_core::looks::Outfit;
        let (s, clean) = parse(r#"{ "version": 1, "zeca_species": "papa", "flock": "world" }"#);
        assert!(clean);
        assert_eq!(
            (s.zeca_species.as_str(), s.flock),
            ("papa", vults_core::flock::Flock::World)
        );
        let (s, _) = parse(r#"{ "version": 1, "flock": "mars" }"#);
        assert_eq!(
            (s.zeca_species.as_str(), s.flock),
            ("atratus", vults_core::flock::Flock::Brazil)
        );
        assert!(s.visitors, "rare visitors are on until the user turns them off");
        let (s, _) = parse(r#"{ "version": 1, "visitors": false }"#);
        assert!(!s.visitors);
        assert_eq!(s.zeca_look, Outfit::Auto, "the calendar's look by default");
        let (s, _) = parse(r#"{ "version": 1, "zeca_look": "witch-hat" }"#);
        assert_eq!(s.zeca_look, Outfit::WitchHat);
        // A look this version does not draw falls back to the calendar, and only that field does.
        let (s, _) = parse(r#"{ "version": 1, "zeca_look": "top-hat", "visitors": false }"#);
        assert_eq!((s.zeca_look, s.visitors), (Outfit::Auto, false));
    }

    #[test]
    fn the_preset_is_read_and_defaults_to_the_island() {
        use crate::panel::Presence;
        assert_eq!(Settings::default().presence, Presence::Island);
        // Version 4's two places are the first two presets, under the same key.
        for (word, presence) in [("island", Presence::Island), ("panel", Presence::Panel)] {
            let (s, aside) = read(&format!(r#"{{ "version": 4, "presence": "{word}" }}"#));
            assert_eq!((s.presence, s.version, aside), (presence, VERSION, None));
        }
        for (word, presence) in [("quiet", Presence::Quiet), ("paused", Presence::Paused)] {
            let (s, clean) = parse(&format!(r#"{{ "version": 5, "presence": "{word}" }}"#));
            assert!(clean);
            assert_eq!(s.presence, presence);
        }
        // A preset this version does not know falls back to the island, and only that field does.
        let (s, _) = parse(r#"{ "version": 5, "presence": "nest", "visitors": false }"#);
        assert_eq!((s.presence, s.visitors), (Presence::Island, false));
    }

    #[test]
    fn chat_picks_round_trip_and_stay_out_when_empty() {
        let text = r#"{ "version": 16, "chat_picks": { "/w": { "claude": { "model": "sonnet", "effort": "high" } } } }"#;
        let (s, clean) = parse(text);
        assert!(clean);
        let pick = &s.chat_picks["/w"]["claude"];
        assert_eq!(
            (pick.model.as_deref(), pick.effort.as_deref()),
            (Some("sonnet"), Some("high"))
        );
        let back = serde_json::to_value(&s).unwrap();
        assert_eq!(back["chat_picks"]["/w"]["claude"]["effort"], "high");
        assert!(
            serde_json::to_value(Settings::default())
                .unwrap()
                .get("chat_picks")
                .is_none()
        );
    }

    #[test]
    fn the_native_chat_is_on_until_turned_off() {
        assert!(Settings::default().native_chat);
        let (s, aside) = read(r#"{ "version": 16 }"#);
        assert!(
            s.native_chat && aside.is_none(),
            "a file from before the switch has it"
        );
        let (s, clean) = parse(r#"{ "version": 16, "native_chat": false }"#);
        assert!(clean && !s.native_chat);
    }

    #[test]
    fn theme_defaults_to_dark_and_keeps_a_choice() {
        assert_eq!(Settings::default().theme, Theme::Dark);
        let (light, clean) = parse(r#"{ "version": 23, "theme": "light" }"#);
        assert!(clean && light.theme == Theme::Light);
        let encoded = serde_json::to_string(&light).unwrap();
        assert_eq!(parse(&encoded).0.theme, Theme::Light);
        assert_eq!(
            parse(r#"{ "version": 23, "theme": "unknown" }"#).0.theme,
            Theme::Dark
        );
        let garoa = serde_json::to_string(&Theme::SpNightGaroa).unwrap();
        assert_eq!(garoa, r#""sp-night-garoa""#);
        // Black, the name before version 45, reads as Dark.
        assert_eq!(
            parse(r#"{ "version": 44, "theme": "black" }"#).0.theme,
            Theme::Dark
        );
        assert_eq!(
            parse(r#"{ "version": 45, "theme": "sp-night-jaragua" }"#).0.theme,
            Theme::SpNightJaragua
        );
    }

    #[test]
    fn the_chat_asks_until_the_user_chooses_otherwise() {
        assert_eq!(Settings::default().chat_access, ChatAccess::Ask);
        let (s, aside) = read(r#"{ "version": 21 }"#);
        assert!(s.chat_access == ChatAccess::Ask && aside.is_none());
        let (s, clean) = parse(r#"{ "version": 22, "chat_access": "full" }"#);
        assert!(clean && s.chat_access == ChatAccess::Full);
        // A value from another version reads as asking, never as more access.
        let (s, clean) = parse(r#"{ "version": 22, "chat_access": "everything" }"#);
        assert!(!clean && s.chat_access == ChatAccess::Ask);
    }

    #[test]
    fn github_snapshot_choice_roundtrips_and_preserves_existing_defaults() {
        assert!(Settings::default().zeca_github_snapshot);
        assert!(!Settings::default().zeca_github_work_item);
        let (saved, clean) = parse(r#"{ "version": 23, "zeca_github_snapshot": false }"#);
        assert!(clean);
        assert!(!saved.zeca_github_snapshot);
        assert!(
            !parse(&serde_json::to_string(&saved).unwrap())
                .0
                .zeca_github_snapshot
        );
        assert!(
            !parse(r#"{ "version": 43, "zeca_github_snapshot": true }"#)
                .0
                .zeca_github_work_item
        );
        let mut live = saved;
        live.zeca_github_work_item = true;
        assert!(
            parse(&serde_json::to_string(&live).unwrap())
                .0
                .zeca_github_work_item
        );
    }

    #[test]
    fn specialist_access_is_per_profile_and_defaults_to_ask() {
        assert!(Settings::default().specialist_access.is_empty());
        let (s, clean) = parse(
            r#"{ "version": 23, "specialist_access": { "reviewer": "full", "custom-4": "policies" } }"#,
        );
        assert!(clean);
        assert_eq!(s.specialist_access["reviewer"], ChatAccess::Full);
        assert_eq!(s.specialist_access["custom-4"], ChatAccess::Policies);
        let encoded = serde_json::to_string(&s).unwrap();
        assert_eq!(parse(&encoded).0.specialist_access, s.specialist_access);
        let (invalid, clean) =
            parse(r#"{ "version": 23, "specialist_access": { "reviewer": "unrestricted" } }"#);
        assert!(!clean || invalid.specialist_access.is_empty());
    }

    #[test]
    fn zeca_is_on_until_turned_off() {
        assert!(Settings::default().zeca);
        let (s, aside) = read(r#"{ "version": 5, "presence": "quiet" }"#);
        assert!(s.zeca && aside.is_none(), "a file from before the switch has him");
        let (s, clean) = parse(r#"{ "version": 6, "zeca": false }"#);
        assert!(clean && !s.zeca);
    }

    #[test]
    fn links_open_in_the_system_browser_until_the_preview_is_chosen_and_its_lab_is_on() {
        let mut s = Settings::default();
        assert_eq!(s.open_links, OpenLinks::System);
        assert!(!s.links_in_preview());
        s.open_links = OpenLinks::Preview;
        assert!(!s.links_in_preview(), "chosen, but the Lab is off");
        s.labs.insert(vults_core::labs::Lab::Preview.id().into(), true);
        assert!(s.links_in_preview());
        s.labs.clear();
        assert!(
            !s.links_in_preview(),
            "the Lab off sends links back to the system browser"
        );
        assert_eq!(
            s.open_links,
            OpenLinks::Preview,
            "and the choice is kept for when it is on"
        );
        // Read and written: the default is not written, the preview is.
        let (s, clean) = parse(r#"{ "version": 54, "open_links": "preview", "labs": { "preview": true } }"#);
        assert!(clean && s.links_in_preview());
        assert!(
            !serde_json::to_string(&Settings::default())
                .unwrap()
                .contains("open_links")
        );
        // A value this version does not know: the system browser.
        let (s, _) = parse(r#"{ "version": 54, "open_links": "elsewhere" }"#);
        assert_eq!(s.open_links, OpenLinks::System);
    }

    #[test]
    fn the_widget_is_off_until_a_corner_is_picked() {
        use crate::widget::Corner;
        assert_eq!(Settings::default().widget, None);
        let (s, aside) = read(r#"{ "version": 6, "zeca": false }"#);
        assert!(
            s.widget.is_none() && aside.is_none(),
            "a file from before it has none"
        );
        let (s, clean) = parse(r#"{ "version": 7, "widget": "top-left" }"#);
        assert!(clean);
        assert_eq!(s.widget, Some(Corner::TopLeft));
        // A corner this version does not know: no widget, and only that field falls back.
        let (s, _) = parse(r#"{ "version": 7, "widget": "middle", "visitors": false }"#);
        assert_eq!((s.widget, s.visitors), (None, false));
    }

    #[test]
    fn the_enabled_machines_are_kept_and_an_older_file_has_none() {
        use vults_core::MachineId;
        // A file of the version before: read in full, nothing turned on, nothing added to it.
        let old = format!(r#"{{ "version": 53, "rules": [{RULE}], "labs": {{ "wsl": true }} }}"#);
        let (mut s, aside) = read(&old);
        assert!(aside.is_none(), "read in full");
        assert_eq!((s.version, s.rules.len()), (VERSION, 1));
        assert!(s.machines.is_empty() && s.machines_on().is_empty());
        let written = serde_json::to_value(&s).unwrap();
        assert!(written.get("machines").is_none(), "none on writes no key");
        // Turned on: kept by name, and held only while the Lab is on.
        let arch = MachineId::wsl("archlinux").unwrap();
        let ubuntu = MachineId::wsl("Ubuntu 24.04").unwrap();
        s.machines.extend([arch.clone(), ubuntu.clone()]);
        let written = serde_json::to_value(&s).unwrap();
        assert_eq!(
            written["machines"],
            serde_json::json!(["wsl:Ubuntu 24.04", "wsl:archlinux"])
        );
        let (back, aside) = read(&written.to_string());
        assert!(aside.is_none());
        assert_eq!(back.machines, s.machines);
        assert_eq!(back.machines_on().len(), 2);
        let mut off = back.clone();
        off.labs.clear();
        assert!(off.machines_on().is_empty(), "Lab off: no distro is held");
        assert_eq!(
            off.machines.len(),
            2,
            "and the choice is kept for when it is on again"
        );
        // This computer is never a machine to start, whatever the file says.
        let (odd, _) =
            read(r#"{ "version": 54, "labs": { "wsl": true }, "machines": ["local", "wsl:Debian"] }"#);
        assert_eq!(
            odd.machines_on().into_iter().collect::<Vec<_>>(),
            [MachineId::wsl("Debian").unwrap()]
        );
    }

    #[test]
    fn forgetting_a_machine_removes_its_rules_and_projects_and_no_others() {
        use vults_core::{MachineId, ProjectKey, ProjectPrefs, Rule};
        let ubuntu = MachineId::wsl("Ubuntu").unwrap();
        let debian = MachineId::wsl("Debian").unwrap();
        let rule = |machine: &MachineId| Rule {
            machine: machine.clone(),
            agent: vults_protocol::AgentKind::Claude,
            cwd: "/home/me/site".into(),
            tool: "Bash".into(),
            target: "Bash · cargo test".into(),
        };
        let pinned = ProjectPrefs {
            pin: true,
            ..ProjectPrefs::default()
        };
        let project = |machine: &MachineId| ProjectKey {
            machine: machine.clone(),
            folder: "/home/me/site".into(),
        };
        let (mut s, _) = read(r#"{ "version": 54 }"#);
        s.set_rules(vec![rule(&MachineId::local()), rule(&ubuntu), rule(&debian)]);
        s.set_project_prefs(&BTreeMap::from([
            (project(&MachineId::local()), pinned.clone()),
            (project(&ubuntu), pinned.clone()),
            (project(&debian), pinned.clone()),
        ]));
        s.machines.insert(ubuntu.clone());
        s.forget_machine(&ubuntu);
        assert_eq!(s.all_rules(), [rule(&MachineId::local()), rule(&debian)]);
        assert_eq!(
            s.project_prefs().keys().cloned().collect::<Vec<_>>(),
            [project(&MachineId::local()), project(&debian)]
        );
        assert!(
            s.machines.contains(&ubuntu),
            "forgetting its rules does not turn it off"
        );
        // This computer is never forgotten.
        s.forget_machine(&MachineId::local());
        assert_eq!((s.rules.len(), s.projects.len()), (1, 1));
    }

    #[test]
    fn a_file_from_before_machines_is_this_computers_and_is_written_as_it_was() {
        use vults_core::{MachineId, ProjectKey};
        let old = format!(
            r#"{{ "version": 52, "rules": [{RULE}], "projects": {{ "/home/me/site": {{ "pin": true }} }} }}"#
        );
        let (s, aside) = read(&old);
        assert!(aside.is_none(), "read in full");
        assert_eq!(s.version, VERSION);
        assert_eq!(s.rules.len(), 1);
        assert_eq!(s.rules[0].machine, MachineId::local());
        assert_eq!(s.all_rules(), s.rules);
        assert!(s.machine_rules.is_empty() && s.machine_projects.is_empty());
        let projects = s.project_prefs();
        assert_eq!(
            projects.keys().collect::<Vec<_>>(),
            [&ProjectKey::local("/home/me/site")]
        );
        assert!(projects[&ProjectKey::local("/home/me/site")].pin);
        // Written back with no machine anywhere: a release from before machines reads all of it.
        let text = serde_json::to_string(&s).unwrap();
        assert!(!text.contains("machine"), "{text}");
        let written: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert_eq!(
            written["rules"][0],
            serde_json::from_str::<serde_json::Value>(RULE).unwrap()
        );
        assert_eq!(
            written["projects"],
            serde_json::json!({ "/home/me/site": { "pin": true } })
        );
        // What the core saves for this computer alone leaves the file the same.
        let mut again = s.clone();
        again.set_rules(s.all_rules());
        again.set_project_prefs(&projects);
        assert_eq!(again, s);
    }

    #[test]
    fn another_machines_rules_and_projects_are_kept_apart_from_this_computers() {
        use vults_core::{MachineId, ProjectKey, ProjectPrefs};
        let ubuntu = MachineId::wsl("Ubuntu").unwrap();
        let here: vults_core::Rule = serde_json::from_str(RULE).unwrap();
        let there = vults_core::Rule {
            machine: ubuntu.clone(),
            ..here.clone()
        };
        let pinned = ProjectPrefs {
            pin: true,
            ..ProjectPrefs::default()
        };
        let muted = ProjectPrefs {
            mute: true,
            ..ProjectPrefs::default()
        };
        // The same folder path on both.
        let projects = BTreeMap::from([
            (ProjectKey::local("/home/me/site"), pinned),
            (
                ProjectKey {
                    machine: ubuntu,
                    folder: "/home/me/site".into(),
                },
                muted,
            ),
        ]);
        let mut s = Settings::default();
        s.set_rules(vec![there.clone(), here.clone()]);
        s.set_project_prefs(&projects);
        assert_eq!(
            (&s.rules, &s.machine_rules),
            (&vec![here.clone()], &vec![there.clone()])
        );
        assert_eq!(s.all_rules(), [here, there]);
        assert_eq!(s.project_prefs(), projects);
        // What a release from before machines reads (`rules`, `projects`) is this computer's only:
        // it never takes the distro's rule for one of its own.
        let text = serde_json::to_string(&s).unwrap();
        let written: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert_eq!(written["rules"].as_array().unwrap().len(), 1);
        assert!(written["rules"][0].get("machine").is_none());
        assert_eq!(written["machine_rules"][0]["machine"], "wsl:Ubuntu");
        assert_eq!(
            written["projects"],
            serde_json::json!({ "/home/me/site": { "pin": true } })
        );
        assert_eq!(
            written["machine_projects"],
            serde_json::json!({ "wsl:Ubuntu": { "/home/me/site": { "mute": true } } })
        );
        let (back, clean) = parse(&text);
        assert!(clean);
        assert_eq!(back, s);
        // A machine this version cannot name: those rules fall back to none, never to this computer.
        let (odd, clean) = parse(&text.replace("wsl:Ubuntu", "elsewhere"));
        assert!(!clean);
        assert!(odd.machine_rules.is_empty() && odd.machine_projects.is_empty());
        assert_eq!(odd.rules, s.rules);
        // With the last of them gone, the keys are not written.
        s.set_rules(s.rules.clone());
        s.set_project_prefs(&BTreeMap::new());
        assert!(!serde_json::to_string(&s).unwrap().contains("machine"));
    }

    #[test]
    fn project_prefs_are_read_by_folder_and_a_version_7_file_has_none() {
        let (s, aside) = read(r#"{ "version": 7, "widget": "top-left" }"#);
        assert!(s.projects.is_empty() && aside.is_none());
        let (s, clean) = parse(
            r#"{ "version": 8, "projects": { "/home/me/site": { "pin": true }, "/home/me/x": { "mute": true, "hide": true } } }"#,
        );
        assert!(clean);
        assert!(s.projects["/home/me/site"].pin);
        let x = &s.projects["/home/me/x"];
        assert!(x.mute && x.hide && !x.pin && x.species.is_none());
        // Only the choices that are on are written.
        let text = serde_json::to_string(&s).unwrap();
        assert!(text.contains(r#""/home/me/site":{"pin":true}"#), "{text}");
        assert!(
            !serde_json::to_string(&Settings::default())
                .unwrap()
                .contains("projects")
        );
    }

    #[test]
    fn a_projects_bird_is_read_and_written_only_when_chosen() {
        let (s, clean) = parse(
            r#"{ "version": 12, "projects": { "/home/me/site": { "species": "vultur" }, "/home/me/x": { "pin": true } } }"#,
        );
        assert!(clean);
        assert_eq!(s.projects["/home/me/site"].species.as_deref(), Some("vultur"));
        let text = serde_json::to_string(&s).unwrap();
        assert!(text.contains(r#""/home/me/site":{"species":"vultur"}"#), "{text}");
        assert!(text.contains(r#""/home/me/x":{"pin":true}"#), "{text}");
    }

    #[test]
    fn the_language_is_the_choice_else_the_systems() {
        use vults_core::i18n::Lang;
        assert_eq!(resolve(Some("es")), Lang::Es);
        assert_eq!(resolve(Some("pt-BR")), Lang::PtBr);
        let (s, clean) = parse(r#"{ "version": 15, "language": "zh" }"#);
        assert!(clean && s.language.as_deref() == Some("zh"));
        let (s, _) = parse(r#"{ "version": 14 }"#);
        assert!(s.language.is_none(), "a file from before follows the system");
    }

    #[test]
    fn the_history_is_on_until_turned_off() {
        let (s, _) = parse(r#"{ "version": 12 }"#);
        assert!(s.history, "a file from before it keeps a history");
        let (s, clean) = parse(r#"{ "version": 13, "history": false }"#);
        assert!(clean && !s.history);
    }

    #[test]
    fn do_not_disturb_is_read_and_a_past_one_is_off() {
        let (s, aside) = read(r#"{ "version": 8, "widget": "top-left" }"#);
        assert!(
            s.dnd_until.is_none() && aside.is_none(),
            "a file from before it has none"
        );
        let later = epoch_now() + 600;
        let (s, clean) = parse(&format!(r#"{{ "version": 9, "dnd_until": {later} }}"#));
        assert!(clean);
        assert_eq!(s.dnd_until, Some(later));
        assert!(dnd_instant(s.dnd_until).is_some());
        assert!(dnd_instant(Some(epoch_now() - 1)).is_none(), "past: off");
        assert!(
            !serde_json::to_string(&Settings::default())
                .unwrap()
                .contains("dnd")
        );
    }

    #[test]
    fn the_speech_keys_of_0_1_5_are_dropped_quietly() {
        let (s, aside) = read(
            r#"{ "version": 10, "speak": true, "speak_voices": { "pt": "pf_dora" }, "visitors": false }"#,
        );
        assert!(aside.is_none(), "no copy kept for keys we no longer have");
        assert!(!s.visitors);
    }

    #[test]
    fn notifications_are_on_until_turned_off() {
        assert!(Settings::default().notifications);
        let (s, _) = parse(r#"{ "version": 3 }"#);
        assert!(s.notifications, "a file from before them gets them");
        let (s, clean) = parse(r#"{ "version": 4, "notifications": false }"#);
        assert!(clean && !s.notifications);
    }
}
