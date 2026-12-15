//! The app's own settings, `~/.config/vults/settings.json`. Versioned so a later release
//! can migrate an older file instead of guessing.

use std::collections::BTreeMap;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

mod defaults;
use defaults::{api_provider, fold_after, volume, zeca_species};
pub mod chat_web;
pub mod dictation;
pub mod general;
pub mod patch;
pub mod projects;
pub mod public;
pub mod storage;

#[cfg(test)]
mod tests_features;
#[cfg(test)]
mod tests_migration;

pub use chat_web::*;
pub use dictation::*;
pub use general::*;
pub use patch::*;
pub use projects::*;
pub use public::*;
pub use storage::*;

/// Bump when a key is added or changes meaning: from 0.1.1 on, an older release then keeps a
/// copy of the file before it writes back only the keys it knows. 0.1.0 does not read it.
pub(crate) const VERSION: u32 = 56;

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

/// Who answers the chat's permission cards (ADR 0002). Whatever it is, a deny in a policy denies,
/// and every answer is on the audit log.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum ChatAccess {
    /// A card for every call no Always rule covers.
    #[default]
    Ask,
    /// Non-destructive file edits inside the project folder run without asking; commands and external calls still ask.
    AcceptEdits,
    /// The user's accepted policies answer what they cover; the rest asks.
    Policies,
    /// Everything runs with no card, destructive calls included; only a policy's deny still denies.
    /// An unattended run gets it only when its task has it too.
    Full,
}

impl ChatAccess {
    fn is_ask(&self) -> bool {
        *self == Self::Ask
    }
}

/// What the chat's work log shows (`CHAT-3`).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ChatWorkLog {
    /// Hide succeeded tool rows, keeping running and failed rows visible.
    HideSucceeded,
    /// Show only failed tool rows and denials.
    Errors,
    /// Hide the work log completely (final replies and active decision cards only).
    Zen,
    /// Show all steps (folded once a turn finishes).
    #[default]
    #[serde(other)]
    All,
}

impl ChatWorkLog {
    fn is_all(&self) -> bool {
        *self == Self::All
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

/// Percent; a larger number in the file plays at full volume.
pub(crate) const VOLUME_MAX: u8 = 100;

/// The choices the settings offer; anything else in the file is brought into this range.
pub(crate) const FOLD_AFTER: std::ops::RangeInclusive<u32> = 5..=120;

pub const USAGE_KEEP_DEFAULT: u32 = 90;
/// The choices Settings offers for how long usage is kept.
pub const USAGE_KEEP_CHOICES: [u32; 4] = [30, 90, 180, 365];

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
    /// Hovering opens the island all the way, not only the pill. Off until turned on (version 11).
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
    /// Agents the user keeps out of the deep memory's context at each prompt (Lab `memory-context`).
    #[serde(default, skip_serializing_if = "std::collections::BTreeSet::is_empty")]
    pub memory_context_off: std::collections::BTreeSet<String>,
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
    /// What every bird is drawn as: a vulture of its species, or a Vults Warrior.
    #[serde(default)]
    pub cast: vults_core::flock::Cast,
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
    /// The computer does not suspend while agents work (a logind `sleep` inhibitor; the screen still locks).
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
    /// The Monday of the last week whose recap card was read, so it never comes back (version 14).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recap_shown_week: Option<String>,
    /// The language the app speaks (`en`, `pt-BR`, `es`, `zh`); absent follows the system (version 15).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub language: Option<String>,
    #[serde(default)]
    pub theme: Theme,
    /// Read Codex's plan usage every few minutes (a request to OpenAI, through the network gate).
    /// Off on a new install; a file from before version 16 has none, and gets it on when a
    /// `codex` is installed, so an upgrade keeps the meters it showed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub codex_usage: Option<bool>,
    /// Read Antigravity's plan usage (`agy usage`) every few minutes, through the network gate.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub antigravity_usage: Option<bool>,
    /// Read Grok Build's plan limit (`grok usage`) every few minutes, through the network gate.
    #[serde(default)]
    pub grok_usage: bool,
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
    /// What the chat's work log shows (`all`, `hide-succeeded`, `errors`, `zen`, from version 56).
    #[serde(default, skip_serializing_if = "ChatWorkLog::is_all")]
    pub chat_work_log: ChatWorkLog,
    /// Permission level selected separately for each built-in or custom specialist profile.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub specialist_access: BTreeMap<String, ChatAccess>,
    #[serde(default)]
    pub specialist_github: BTreeMap<String, crate::specialist_github::Grant>,
    /// Who checks a specialist's answer before it goes back (SPEC-2): profile id -> checker id.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub specialist_check: BTreeMap<String, String>,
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

pub(crate) fn phone_transport() -> String {
    "relay".into()
}

pub(crate) fn web_engine() -> String {
    "brave".into()
}

fn yes() -> bool {
    true
}

pub(crate) fn natural_style() -> vults_dictation::cleanup::Style {
    vults_dictation::cleanup::Style::Natural
}

pub(crate) fn dictation_keep() -> String {
    "30".into()
}

fn usage_keep_default() -> u32 {
    USAGE_KEEP_DEFAULT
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

    /// Whether a link opens in the preview window: chosen, and its Lab on. Turning the Lab off
    /// sends links back to the system browser without forgetting the choice.
    pub fn links_in_preview(&self) -> bool {
        self.open_links == OpenLinks::Preview
            && vults_core::labs::on(&self.labs, vults_core::labs::Lab::Preview)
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
            memory_context_off: Default::default(),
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
            cast: Default::default(),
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
            antigravity_usage: None,
            grok_usage: false,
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
            chat_work_log: ChatWorkLog::All,
            specialist_access: BTreeMap::new(),
            specialist_github: BTreeMap::new(),
            specialist_check: BTreeMap::new(),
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
