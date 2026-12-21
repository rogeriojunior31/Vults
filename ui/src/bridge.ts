export type AudioChoice = { token: string; app: string; output: string | null; pid: number; percent: number };
// The only file that talks to Tauri: views in, intents out.
import { invoke } from "@tauri-apps/api/core";
import { emitTo } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listenEvent, onEvent, watchSnapshot, type Dispose } from "./watch";
export type { Dispose } from "./watch";
import type { AgentKind, Diff, Outfit, RowView, SessionView, ViewModel } from "./view.gen";
import type { InstallAgent } from "./agents.gen";
import type { BtwAnswer } from "./chat/types";
import { sessionRef, type SessionId } from "./session-key";
import { installWindowsDrop, type FileDropTransport } from "./windows-drop";
import { followLinkClicks, systemBrowser } from "./links";
import type {
  Activity as SettingsActivity, Addressed, AddressedLine, Addressee, ActorId, AgentDefaults, ApiStatus, AppSettings, BranchFailure, BranchState,
  ChatAccess, ChatActivity, ChatActivityEvent, ChatAnswer, ChatDraft, ChatMention, ChatProvider, ChatQueued, ChatWorkLog,
  ConversationSnapshot, Corner, CreatePr,
  DictationCommandsKey, DictationGestureKey, DictationProcessingKey,
  DictationMusic,
  DictationOutputLanguage,
  DictationStyle,
  EditorFound,
  EventName,
  FilePage,
  Flock, Cast,
  GithubGrid,
  IslandSpot,
  IssueAct,
  IssuePage,
  IssueQuery,
  ItemDetail,
  LatestRelease,
  LineComment,
  LocalUsage, NewRoutine, OpenLinks, PrAct, Presence, PriceOverride, ProjectPrefs,
  RestoreSafety, ResumeView, ReviewEvent, RewindPreview, SkippedPath,
  RoutineAccessPreview, RoutineList, RoutineRun, RoutineSpecialist, RoutineTask, ScheduleOrigin,
  SettingsChange, SettingsPatch, SpecialistProfileView, SteerOutcome, Theme, TurnCheckpointView, WaitingView, Workspace, WorktreeRow, ZecaSpeaks,
} from "./contracts";

export type {
  Addressed, AddressedLine, Addressee, ActorId, AgentDefaults, ApiStatus, AppSettings, BranchFailure, BranchState,
  ChatAccess, ChatActivity, ChatActivityEvent, ChatAnswer, ChatDraft, ChatMention, ChatProvider, ChatQueued, ChatWorkLog,
  ConversationSnapshot, Corner, CreatePr,
  DictationCommandsKey, DictationGestureKey, DictationProcessingKey,
  DictationMusic, DictationOutputLanguage, DictationStyle,
  EditorFound, EventName, FilePage, Flock, Cast, GithubGrid,
  IslandSpot, IssueAct, IssuePage, IssueQuery, ItemDetail, LatestRelease, LineComment, LocalUsage,
  NewRoutine, OpenLinks, PrAct, Presence, PriceOverride, ProjectPrefs, RestoreSafety, ResumeView, ReviewEvent, RewindPreview, SkippedPath,
  RoutineAccessPreview, RoutineList, RoutineRun, RoutineSpecialist, RoutineTask, ScheduleOrigin,
  SettingsChange, SettingsPatch, SpecialistProfileView, SteerOutcome, Theme, TurnCheckpointView, WaitingView, Workspace, WorktreeRow, ZecaSpeaks,
};

// Every page that opens a link notes whether its click was a Ctrl+click (links.ts).
if (typeof window !== "undefined" && typeof window.addEventListener === "function") followLinkClicks(window);
// The core's view, generated from crates/core (see `mod ts` in view.rs); the island imports it from here.
  /** The four sizes of attention (ADR 0006): the pill, the island, the Nest, the Nest on the whole screen. */
export type Size = "mini" | "quick" | "room" | "full";
export interface VoiceConversation {
  id: string;
  response: string | null;
  capture: string | null;
  routed: boolean;
  semanticFallback: boolean;
  followUp: boolean;
  phase: "preparing" | "starting" | "recording" | "transcribing" | "responding" | "speaking" | "interrupting" | "waiting" | "finished" | "cancelled" | "failed" | "recovery";
  reason: string | null;
  draft: string | null;
  reply: string | null;
}
export interface VoiceRouteSelection { token: string; mode: "headphones" | "echo"; source: string; sink: string; confirmed: boolean }
export interface VoiceRoutes { token: string; sources: { name: string; label: string }[]; sinks: { name: string; label: string }[]; pairs: { source: string; sink: string }[] }
export interface VoiceRealtimeSettings {
  /** Saved opt-in, not a live-session or readiness indicator. */
  on: boolean;
  model: string;
  /** Exact persisted microdollars, including values beyond JavaScript's safe integer range. */
  limitMicrousd: string;
}
export type QuestionAction = "edit" | "send" | "cancel" | "stop-dictation" | "apply-dictation";
export interface TextQuestionView {
  seq: number;
  surface: string;
  phase: string;
  offer: { token: string; question: string; draft: string; clientPid: number; distro?: string | null; seconds: number; dictation?: { id: number; phase: string; text: string | null } | null } | null;
}
export interface QuestionInstallStatus {
  agent: "claude" | "codex";
  path: string;
  installed: boolean;
  error: string | null;
  /** The WSL distro whose agent this is; absent for this computer's. */
  machine?: string;
}
export interface FlockPlace {
  query: string;
  onlyNeeds: boolean;
  detail: "session" | "diff" | "activity" | "context" | "zeca";
  status?: "working" | "failed" | "quiet" | null;
  change?: { owner: string; step: number; focused: boolean } | null;
}
/** A side or corner of the Nest's window, as the compositor takes a resize from it. */
export type ResizeEdge = "North" | "South" | "East" | "West" | "NorthEast" | "NorthWest" | "SouthEast" | "SouthWest";

export type {
  Activity,
  AgentKind,
  AlertLevel,
  AlertView,
  ApprovalView,
  Attention,
  BoardView,
  CardView,
  Checks,
  ChatView,
  ChatSuggestion,
  ChatFollowup,
  Choice,
  Diff,
  DiffSummary,
  DigestView,
  EndedView,
  FileDiff,
  Group,
  Hunk,
  Outcome,
  Outfit,
  Question,
  RowView,
  SessionRef,
  SessionView,
  Silence,
  Status,
  Verdict,
  ViewModel,
} from "./view.gen";

/** The song on screen, from the system's media players. */
export interface NowPlaying {
  title: string;
  artist: string | null;
  playing: boolean;
}
/** Read-only command interpretation; recognition never grants execution. */
export interface CommandPreview {
  status: string;
  actions: { action: string; target: string | null; value: number | null; status: string; candidates: string[] }[];
}
/** Shared local speech model/language inventory; readiness does not verify microphone capture. */
export interface VoiceStatus {
  models: { id: string; label: string; size: number; installed: boolean }[];
  selected: string | null;
  /** As chosen: a code, `auto`, or null to follow the system. */
  language: string | null;
  /** The system's language code. */
  system: string | null;
  downloading: string[];
  ready: boolean;
}
export interface MeetingAssetsStatus {
  id: string;
  phase: "idle" | "checking" | "review" | "downloading" | "cancelling" | "installed" | "cancelled" | "failed" | "unsupported";
  artifact: string;
  downloaded: number;
  total: number;
  error: "verification" | "admission" | "installation" | null;
  bundle: string;
  downloadBytes: number;
}
export type MediaAction = "playpause" | "next" | "previous";

/** One rate-limit window of a subscription, as its CLI reports it. */
/** GH1r: why GitHub access works or not (`check_github_access`). Never gh's own words. */
export type GithubAccess = "ready" | "noCli" | "signedOut" | "rejected" | "rateLimited" | "sso" | "forbidden" | "notFound" | "incomplete" | "failed";
export interface GithubDiagnosis {
  account: GithubAccess;
  login: string | null;
  host: string | null;
  repository: { name: string; access: GithubAccess; push: boolean | null; archived: boolean | null; private: boolean | null } | null;
}

export interface ModelPriceStatus { enabled: boolean; checkedAt: number | null; stale: boolean; updating: boolean; failed: boolean }

/** The update notice (FF4): asked for once, at most one look a day, never an install. */
export type UpdateConsent = { state: "unasked" } | { state: "asked"; atMs: number } | { state: "yes" } | { state: "no" };
export interface UpdateRelease { version: string; name: string; notes: string; url: string }
export interface UpdateStatus {
  /** False in distro packages: the feature is compiled out. */
  available: boolean;
  consent: UpdateConsent;
  /** The island may ask its one question now. */
  ask: boolean;
  current: string | null;
  checkedAtMs: number | null;
  checking: boolean;
  failed: boolean;
  /** A newer release, not snoozed. */
  notice: UpdateRelease | null;
}

export interface UsageWindow {
  agent: AgentKind | "antigravity" | "grok";
  /** The window's length: 300 is 5 hours, 10080 a week. */
  minutes: number;
  used_percent: number;
  /** Epoch seconds. */
  resets_at: number | null;
  /** Not the whole plan: a model's weekly allowance (its name), "spend" (a monthly spend cap) or
   *  "credits" (Codex's monthly credit limit). */
  scope?: string;
}

/** Who the chat talks through: a CLI, or a provider's API with the user's key (or a local model). */
/** The paired phone (L2) as Settings shows it. */
export type PhoneDevice = { id: string; name: string; pairedAt: number; revoked: boolean };
export type PhoneSettings = {
  on: boolean;
  transport: "relay" | "direct";
  relay: string | null;
  listen: string | null;
  devices: PhoneDevice[];
};
/** A pairing QR: its text, and its modules row by row ("1" dark). */
export type Pairing = { text: string; size: number; cells: string; seconds: number };
/** How a pairing on screen ended. */
export type PhoneEvent = { paired?: string; expired?: boolean; error?: "closed" | "save" | "serve"; detail?: string };
/** Where Zeca's web search goes (Z7). */
export type WebEngine = "brave" | "tavily" | "searxng";
/** The web tools as Settings shows them: whether a key is saved, never the key. */
export type WebSettings = { on: boolean; engine: WebEngine; searxngUrl: string | null; hasKey: boolean };
/** A model the chat's CLI may run, with the efforts it takes. */
/** `default`: the model its CLI runs when none is picked; `defaultEffort`: the effort it runs at. */
export type ModelChoice = { id: string; label: string; efforts: string[]; default?: boolean; defaultEffort?: string };
/** A model and an effort for the chat's CLI; none is its own default. */
export type ChatPick = { model?: string | null; effort?: string | null };
/** A project folder's action: what its button says and the shell line it runs in a terminal. */
export type ProjectAction = { name: string; command: string; icon?: string | null };
/** A project's defaults (section 4): what a new conversation in its folders starts with. */
export type ProjectDefaults = { title: string | null; engine: "claude" | "codex" | null; model: string | null; effort: string | null };
/** Each CLI engine of the chat: off the PATH, there, or there and signed in. */
export type EngineState = "missing" | "installed" | "signed-in";
/** `distro`: the WSL distro these are the engines of (a conversation in a folder inside it runs its CLIs there); absent for this computer's. */
export type ChatEngines = { claude: EngineState; codex: EngineState; acp?: { id: `acp:${string}`; title: string }[]; distro?: string | null };

/** The API chat as the island sees it: usable now, and through whom. */

/** One provider in Settings → Chat. Whether a key is saved, never the key itself. */
export interface ApiProvider {
  id: string;
  label: string;
  local: boolean;
  keyHint: string;
  defaultModel: string;
  hasKey: boolean;
  model: string;
}

/** Where the flock draws its birds from. */

/** A reply to one question: a choice or the user's own words, or several for a multi-select. */
export type Answer = string | string[];

export interface ConnectorZecaTools { cachedSnapshots?: Record<string, boolean>; cachedSnapshotUsage?: Record<string, { calls: number; lastUsed: number | null }>; snapshot: boolean; calls: number; lastUsed: number | null; workItem: boolean; liveReadCalls: number; liveReadLastUsed: number | null; budget: number }

export interface ConnectorStatus {
  id: string;
  enabled: boolean;
  lastOk: number | null;
  error: string | null;
  watching: number;
  /** The network gate's daily budget for it is spent (ADR 0004): it waits. */
  overBudget: boolean;
  account: string | null;
  host: string | null;
}

/** What the user chose for one project folder; a choice left out is off. */
export type ProjectPref = "mute" | "pin" | "hide";
/** The answer to a quiet bird (crates/core `silence::Hush`). */
export type Hush = "snooze" | "keep-going" | "dismiss";

/** A permission the user chose to always allow: this exact tool and target, in this folder. */
export interface Rule {
  agent: AgentKind;
  cwd: string;
  tool: string;
  target: string;
  /** The machine it answers on when that is not this computer (`wsl:<distro>`). */
  machine?: string;
}

/** A project of another machine, as Settings → Projects lists it. */
export interface MachineProject {
  machine: string;
  /** The distro's name. */
  name: string;
  cwd: string;
  prefs: ProjectPrefs;
}

/** CLI execution engines, from the agents' registry. */
export type { Engine } from "./agents.gen";

/** A policy the user accepted (ADR 0002), as it stands. */
export interface PolicyRow {
  consent: number;
  /** Its folder, with `~`; null holds everywhere. */
  project: string | null;
  text: string;
  /** Unix seconds. */
  at: number;
  /** The WSL distro it holds in, by its name; null for this computer. */
  machine: string | null;
}

export interface PolicyError {
  line: number;
  kind: "unknown-word" | "unknown-what" | "destructive" | "missing" | "metacharacters" | "not-absolute" | "twice" | "unknown-agent" | "empty" | "never-allowed";
}

export interface PolicyPreview {
  /** Against the policy in place for the same folder; empty when it is that one already. */
  diff: string;
  error: PolicyError | null;
  /** The edited policy's folder (or `everywhere`) when accepting revokes it too. */
  revokes: string | null;
}

/** An agent the installer sets up, by the name its hooks run with (the agents' registry): OpenCode gets a plugin file
 *  instead of hooks. */
export type { InstallAgent } from "./agents.gen";

export interface InstallStatus {
  agent: InstallAgent;
  configPath: string;
  hookPath: string;
  hookReady: boolean;
  installed: boolean;
  /** Installed, but older than what this version writes: reinstalling brings what is new. */
  outdated: boolean;
  /** Outdated only because the hooks run the hook at this other path (another data folder). */
  otherHookPath: string | null;
  error: string | null;
  /** Why installing or updating would be refused now (the user's status line sits beside another data folder's hook). */
  installBlocked: string | null;
  /** Codex only: whether it will run our hooks. */
  /** `error`: its config.toml could not be read or parsed, and the counts say nothing. */
  codex: { hooksDisabled: boolean; untrusted: number; total: number; error: string | null } | null;
  /** Claude Code only: whose statusLine the config has. Installing over theirs keeps it running behind ours. */
  statusLine: "none" | "ours" | "theirs" | null;
}

export interface InstallPreview {
  diff: string;
  fingerprint: string;
}

/** A repository the flock works in, with its sessions, GitHub rows and memory (M3). */
export type RoostView = {
  key: string;
  name: string;
  github: string | null;
  /** `machine`: the WSL distro the folder is in, by its name; null on this computer. */
  trees: { path: string; branch: string | null; machine: string | null }[];
  /** `kind` and `id` say which session, to put it in front. */
  sessions: { agent: string; status: SessionView["status"]; step: string | null; kind: AgentKind; id: string; machine: string | null }[];
  /** `item` and `link` are the GitHub card's row: `boardOpen("github", item)` opens it. */
  prs: { name: string; title: string; checks: RowView["checks"]; review: RowView["review"]; item: string; link: boolean }[];
  checks: RowView["checks"];
  /** The card's row for the default branch's checks, when it opens something. */
  checksItem: string | null;
  memory: string[];
  /** Whether Claude Code reads the AGENTS.md Codex reads (M9): "shared", "offer" or "". */
  agents: "shared" | "offer" | "";
  /** What its agents cost, today and in all (W9); null before anything was spent here. */
  cost: { today: number; total: number; subscription: boolean } | null;
};

/** The Nest's records (W11): finished turns (counts only), the audit log, Zeca's traces, usage. */
export type TurnRow = {
  end: number;
  agent: AgentKind;
  project: string;
  secs: number;
  steps: number;
  commands: number;
  files: number;
  added: number;
  removed: number;
  failed: boolean;
  /** The WSL distro its agent ran in; absent for this computer. A project of the same name on
   *  two machines is two groups. */
  machineName?: string;
};
export type HistoryView = { on: boolean; turns: TurnRow[] };
export type AuditRow = {
  at: number;
  actor: string;
  act: string;
  agent: string;
  project: string;
  tool: string;
  target: string;
  consent: number | null;
  /** The WSL distro the answer was given to, by its name; null for this computer. */
  machine: string | null;
};
export type TraceRow = {
  startMs: number;
  ms: number;
  name: string;
  kind: string;
  status: string;
  child: boolean;
  input: number | null;
  output: number | null;
  costUsd: number | null;
  /** The WSL distro a chat turn's CLI ran in, by its name; null for this computer. */
  machine?: string | null;
};
/** How a plan's figures were last read. Epoch seconds; none is unknown, never zero. */
export type PlanSource = {
  agent: "claude" | "codex" | "antigravity" | "grok";
  on: boolean;
  plan: string | null;
  read_at: number | null;
  via: "account" | "statusline" | null;
  failed_at: number | null;
  unsupported: boolean;
  /** May a banked reset be used from the card (Codex usage, or Claude's banked-resets switch). */
  resets?: boolean;
};
export type UsageView = {
  windows: { agent: string; minutes: number; used_percent: number; resets_at: number | null; scope?: string }[];
  /** Banked resets of a plan's limit (Codex's, and Claude's with its switch on): how many are left, when the next expires. */
  credits?: { agent: string; left: number; next_expiry: number | null; options?: { kind: string; left: number; expiry: number | null }[] }[];
  /** Each readable plan (Claude's, Codex's): its switch, name and how fresh its figures are. */
  plans?: PlanSource[];
  /** The same three lists for the accounts signed in inside each connected WSL distro: a plan is
   *  its account's, read where that account lives. `machine` is what a command takes. */
  machines?: {
    machine: string;
    name: string;
    windows: UsageView["windows"];
    credits?: UsageView["credits"];
    plans?: PlanSource[];
  }[];
  days: { day: string; usd: number; tokens: number }[];
  roosts: { name: string; today: number; total: number }[];
  budget: number | null;
  subscription: boolean;
};

/** Today's spend and the daily budget (W9). */
export type SpendToday = { usd: number; tokens: number; budget: number | null; subscription: boolean };

/** The change that would let Claude Code read a project's AGENTS.md, to see before writing. */
export type SharePreview = { path: string; file: string; diff: string; fingerprint: string };

/** Zeca's memory as the Memory beside the Nest's Chat shows it (M6). */
export type MemoryView = {
  on: boolean;
  files: { place: string; path: string; facts: string[]; used: number; limit: number }[];
  pending: { id: number; op: "add" | "replace" | "remove"; place: string; folder: string; old: string; new: string; reason: string; source: "tool" | "extraction" | "sleep" }[];
  history: { id: string; message: string; by: "you" | "zeca" | "zeca-alone" | "sleep" | "other"; seconds: number }[];
  accepted: number;
  rejected: number;
  /** The last night's sleep (M8), if it ran in the last two days. */
  night: { day: string; debrief: string } | null;
};

/** One agent in Settings → Agents (W1): what it can do with Vults, and what this computer has. */
export type AgentRow = {
  id: string;
  name: string;
  command: string;
  permissions: "card" | "terminal";
  questions: "card" | "terminal";
  diffs: "numbered" | "lines" | "none";
  stop: "interrupt" | "no";
  sandbox: "bubblewrap" | "codex" | "container" | "no";
  starts: boolean;
  path: string | null;
  version: string | null;
  update: string | null;
  hooks: "ok" | "outdated" | "missing" | "untrusted" | "error" | "broken";
};

/** A saved conversation in the chat's list. */
export type ConversationView = { id: number; title: string; provider: ChatProvider; label: string; folder: string | null; updatedMs: number; current: boolean; running?: boolean; /** Replying behind the one shown with a card that waits for an answer (R7). */ waiting?: boolean; /** Its last turn ended in an error. */ failed?: boolean; pinned?: boolean; archived?: boolean; worktree?: boolean; /** A worktree's repository (its main checkout), which Recent groups it under. */ project?: string; schedule?: ScheduleOrigin };
/** A new worktree, as the chat shows it before it is made. */
export type WorktreePlan = { path: string; branch: string; base: string | null };
export type SpecialistConversationView = ConversationView & { profileTitle: string; profileRevision: number };
export type AgentGithubGrant = { version:number; enabled:boolean; repository:string; host:string; account:string };
export type AgentSnapshotGrant = AgentGithubGrant & { namespace: string };
export type SpecialistCurrent = { choice?: AgentDefaults | null; generation: number; conversation: OpenedConversation | null; draft: ChatDraft; profileTitle: string; profileRevision: number; profileSpecies: string; profileLook: string };
export type SpecialistChatEvent = { profile: string; delta: ChatDelta };
export type SpecialistChatSync = { profile: string; sync: ChatSync };
/** A saved conversation, opened: what the chat goes on with. */
export type OpenedConversation = {
  generation?: number;
  /** A turn runs: what Zeca said so far, and the cards it waits on. */
  busy: boolean;
  partial: string;
  tools?: boolean;
  activity?: ChatActivity;
  waiting: { id: string; tool: string; target: string; outside: string | null; fetches?: boolean; description?: string | null; full?: string | null; plan?: string | null; added?: number; removed?: number; always?: boolean; questions?: { question: string; options: string[] }[] }[];
  provider: ChatProvider;
  /** Who it talks to: Claude, Codex, or the API provider it was pinned to. */
  label: string;
  folder: string | null;
  started: boolean;
  model: string | null;
  effort: string | null;
  lines: { who: string; text: string; files: string[]; ms?: number; provider?: ChatProvider }[];
  profileTitle?: string;
  profileRevision?: number;
  profileSpecies?: string;
  profileLook?: string;
  /** Reopened with another engine, its own no longer here: the one it had. */
  handedFrom?: string;
  /** Back to the engine's own session with nothing said since it left: nothing to announce. */
  sameSession?: boolean;
  scheduleOrigin?: ScheduleOrigin;
};

/** What one of the chat's windows did, for the other to show too; each skips its own (`from`). */
/** The step a distro's connection stopped at. */
export type MachineStep = "start" | "hello" | "socket" | "version" | "copy" | "ended";
/** A WSL distro's state, as Settings → Machines says it. */
export type MachineState =
  | { kind: "off" }
  | { kind: "wsl1" }
  | { kind: "missing" }
  | { kind: "not_installed"; failed: boolean }
  | { kind: "installing" }
  | { kind: "starting"; attempt: number }
  | { kind: "connected"; build: string; bridge: number; hook: number; user: string }
  | { kind: "updating"; build: string; relaying: boolean }
  | { kind: "reconnecting"; attempt: number; step: MachineStep }
  | { kind: "failed"; step: MachineStep };
export interface MachineRow {
  /** `wsl:<name>`: what the commands take back. */
  machine: string;
  name: string;
  /** WSL's default distro. */
  default: boolean;
  /** 1 or 2; 0 when the distro is gone. */
  version: number;
  running: boolean;
  enabled: boolean;
  state: MachineState;
  /** Always rules, project choices and policies saved for this machine. */
  rules: number;
  projects: number;
  policies: number;
  /** Connections use this distro's `gh` and its login. */
  gh: boolean;
  /** Connections use this distro's `glab` and its login. */
  glab: boolean;
}
export interface MachinesView {
  /** `unsupported`: not Windows; `failed`: the distros could not be listed. */
  wsl: "ready" | "not_installed" | "unsupported" | "failed";
  /** This app's build, the one its bridge should report. */
  build: string;
  distros: MachineRow[];
}
export type ConnectionsPlace = {
  chosen: string | null;
  picked: string | null;
  repo: string | null;
  tab: "repos" | "inbox" | "prs" | "runs" | "rels" | "issues" | null;
  detailOpen: boolean;
  zeca?: boolean;
};
export type ChatSync =
  | { kind: "draft"; from: string; draft: ChatDraft; generation?: number }
  | { kind: "sent"; from: string; text: string; files: string[]; provider: ChatProvider; folder: string | null; model: string | null; effort: string | null; mentions?: ChatMention[] }
  | { kind: "reset"; from: string; provider: ChatProvider; generation?: number; draft?: ChatDraft | null }
  | { kind: "opened"; from: string; conversation: OpenedConversation; draft?: ChatDraft | null }
  | { kind: "answered"; from: string; id: string; answer: ChatAnswer };

export type ChatDelta =
  | { kind: "text"; text: string }
  /** Words the user sent mid-turn reached the engine (X7): the reply so far ends, their message follows. */
  | { kind: "steered"; text: string }
  /** How full the model's context is: each part only when the engine says. */
  | { kind: "context"; used: number | null; window: number | null }
  | { kind: "activity"; event: ChatActivityEvent }
  | {
      kind: "permission";
      id: string;
      tool: string;
      target: string;
      description: string | null;
      full: string | null;
      plan?: string | null;
      added: number;
      removed: number;
      diff?: Diff | null;
      /** The card may offer *Always in this chat*: a rule could bind to this very call. */
      always: boolean;
      /** The conversation read content from outside, through this tool: the card warns. */
      outside: string | null;
      /** This very call reads content from outside: the card warns before it runs. */
      fetches?: boolean;
      /** The agent asks the user: each question with its options. */
      questions?: { question: string; options: string[] }[];
    }
  | { kind: "allowed"; tool: string; target: string }
  /** The user's own choice for the chat answered with no card (ADR 0002). */
  | { kind: "settled"; tool: string; target: string; allow: boolean; by: "policy" | "accept-edits" | "full-access" }
  | { kind: "tool"; tool: string; outside: boolean }
  | { kind: "toolstate"; active: boolean }
  | { kind: "done" }
  | { kind: "stopped" }
  | { kind: "error"; message: string };

/** Files dropped on the island or picked with a paperclip: the inbox copies, the ones refused with
 *  why, and the page whose chat takes them. */
export type SpecialistFiles = Dropped & { generation: number };
export interface Dropped {
  copied: string[];
  refused: { name: string; reason: "folder" | "too-big" | "unreadable" }[];
  /** Folders dropped, by absolute path: named in the draft, never copied. */
  folders?: string[];
  to: "island" | "nest";
  /** A drop on the island: the specialist whose chat it showed, null for Zeca's. Attached only
   *  while the island still shows that one. */
  recipient?: string | null;
}

export type DictationWords = {
  words: string[];
  replacements: { id: number; from: string; to: string }[];
  snippets: { id: number; trigger: string; text: string }[];
};
export type DictationWordsChange =
  | { action: "addWord" | "deleteWord"; word: string }
  | { action: "setReplacement"; from: string; to: string }
  | { action: "deleteReplacement" | "deleteSnippet"; id: number }
  | { action: "addSnippet"; trigger: string; text: string };

export type DictationTry = { text: string; cancelled: boolean; segments: { text: string; kind: "snippet" | "replacement" | "spelling" | "spokenCode" | null; rule: string | null }[] };

/** `strip` is the taskbar's thickness when the island sits on it (0 otherwise); `align` where its
 *  shape stands across the window. */
export type Place = { presence: Presence; dock: "top" | "bottom"; strip?: number; align?: "center" | "end" };

export type AgentProfileEdit =
  | { action: "create"; title: string; instructions: string; species: string; look: string; skill_ids: string[] }
  | { action: "copy"; preset: string; title: string; instructions: string; species: string; look: string; skill_ids: string[] }
  | { action: "update"; id: number; revision: number; title: string; instructions: string; species: string; look: string; skill_ids: string[] };

export interface AgentProfileState { version: number; defaults: AgentDefaults; archived: boolean } /** Where an agent stands on this computer or in a distro (provider status): kept from the last good check when one fails. */ export interface ProviderSnapshot { id: string; distro: string | null; state: "missing" | "timed-out" | "failed" | "signed-out" | "ready"; version: string | null; signedIn: boolean | null; detail: string | null; checkedMs: number; failedMs: number | null }
export type AgentStateChange = { action: "defaults"; defaults: AgentDefaults } | { action: "archive"; archived: boolean };
export interface AgentPreferenceEdit { version: number; defaults: AgentDefaults }
export interface AgentProvider { id: string; label: string; local: boolean }
export interface AgentSkill { id: string; revision: number; title: string; content: string; /** When to use it; the catalog's only. */ about?: string; /** Its library row: the user's own or a pack's. */ library?: number | null; /** "own", a pack's id, or "built-in". */ source?: string; files?: Array<{ name: string; content: string }> }

export interface AgentProfile {
  github?: AgentGithubGrant;
  connector_snapshots?: Record<string, AgentSnapshotGrant>;
  built_in: boolean;
  id: string;
  revision: number;
  title: string;
  about: string;
  species: string;
  look: string;
  instructions: string;
  skills: AgentSkill[];
  skill_catalog: AgentSkill[]; skill_packs?: SkillPack[]; /** A template's task to try it on. */ sample?: string;
  access: ChatAccess; /** Who checks its answers before they go back (SPEC-2); none when off. */ check?: string | null;
  state?: AgentProfileState;
  providers?: AgentProvider[];
}

export type WindowsShortcuts = { requested: Record<string, string>; active: Record<string, string>; defaults: Record<string, string>; conflicts: string[] };
/** One of the user's own skills (SPEC-7b): `id` 0 and `revision` 0 for a new one. */ export interface LibrarySkill { id: number; name: string; revision: number; title: string; about: string; content: string } /** A pack in a folder, checked, before Install (app/src/user_packs.rs). */ export interface PackInspect { id: string; version: string; title: string; author: string; license: string; label: string; members: [string, string][]; files: number; bytes: number; shown: string; installed: boolean }
/** A community pack (SPEC-7c) pinned to `commit`; `installed` holds the commit the library has and its license text. */ export interface SkillPack { id: string; title: string; author: string; home: string; license: string; commit: string; skills: string[]; installed: { id: string; commit: string; license: string; notice: string; installed_at: number } | null } export interface SkillLibrary { skills: AgentSkill[]; packs: SkillPack[]; preview?: PackPreview } /** What a pack's update changes, file by file, before the click that applies it. */ export interface PackPreview { id: string; commit: string; files: { path: string; status: "added" | "changed" | "removed"; diff: string }[] }

export const Bridge = {
  agentProfiles: () => invoke<AgentProfile[]>("agent_profiles"), castSheet: (cast: string, member: string) => invoke<ArrayBuffer>("cast_sheet", { cast, member }), userCasts: () => invoke<import("./character/casts").CastFile[]>("user_casts"), packInspect: (path: string) => invoke<PackInspect>("pack_inspect", { path }), packInstall: (path: string, shown: string) => invoke<void>("pack_install", { path, shown }), // checked by app/src/packs.rs
  agentProfileSave: (edit: AgentProfileEdit, preferences?: AgentPreferenceEdit) => invoke<AgentProfile>("agent_profile_save", { edit, preferences: preferences ?? null }),
  skillLibrary: { save: (skill: LibrarySkill) => invoke<SkillLibrary>("skill_library_edit", { edit: { action: "save", skill } }), remove: (id: number) => invoke<SkillLibrary>("skill_library_edit", { edit: { action: "delete", id } }), installPack: (id: string) => invoke<SkillLibrary>("skill_library_edit", { edit: { action: "installPack", id } }), previewPack: (id: string) => invoke<SkillLibrary>("skill_library_edit", { edit: { action: "previewPack", id } }), removePack: (id: string) => invoke<SkillLibrary>("skill_library_edit", { edit: { action: "removePack", id } }) },
  agentProfileStateSet: (profile: string, version: number, change: AgentStateChange) => invoke<AgentProfileState>("agent_profile_state_set", { profile, version, change }), agentProfileDelete: (profile: string, version: number) => invoke<void>("agent_profile_delete", { profile, version }),
  onAgentProfileState(cb: (event: {profile: string; state: AgentProfileState}) => void): Dispose { return onEvent("agent-profile-state", cb); }, onProviderSnapshots(cb: (list: ProviderSnapshot[]) => void): Dispose { return onEvent("provider-snapshots", cb); },
  setSpecialistGithub: (profile:string,version:number,enabled:boolean,repository:string) => invoke<AgentGithubGrant>("set_specialist_github",{profile,version,enabled,repository}),
  setSpecialistSnapshot: (profile: string, provider: string, version: number, enabled: boolean, repository: string) => invoke<AgentSnapshotGrant>("set_specialist_snapshot", { profile, provider, version, enabled, repository }),
  setSpecialistChatAccess: (profile: string, access: ChatAccess) => invoke<void>("set_specialist_chat_access", { profile, access }), setSpecialistCheck: (profile: string, checker: string | null) => invoke<void>("set_specialist_check", { profile, checker }),
  onView(cb: (v: ViewModel) => void): Dispose {
    return watchSnapshot("view", () => invoke<ViewModel | null>("current_view"), cb);
  },
  decide: (request: string, decision: "allow" | "deny") => invoke<void>("decide", { request, decision }),
  layout: (x: number, y: number, width: number, height: number) =>
    invoke<void>("layout", { x, y, width, height }),
  /** `machine`: null for this computer, else the WSL distro (`wsl:<name>`) whose bridge runs the installer there. */
  installStatus: (agent: InstallAgent, machine: string | null = null) => invoke<InstallStatus>("install_status", { agent, machine }),
  installPreview: (agent: InstallAgent, install: boolean, machine: string | null = null) =>
    invoke<InstallPreview>("install_preview", { agent, install, machine }),
  /** The backup's path where the file is: on this computer, or inside the distro. */
  installApply: (agent: InstallAgent, install: boolean, fingerprint: string, machine: string | null = null) =>
    invoke<string | null>("install_apply", { agent, install, fingerprint, machine }),
  decideAlways: (request: string) => invoke<void>("decide_always", { request }),
  /** A Claude Code plan allowed, its session accepting edits (ADR 0002). */
  decidePlan: (request: string) => invoke<void>("decide_plan", { request }),
  revisePlan: (request: string, feedback: string) => invoke<void>("revise_plan", { request, feedback }),
  setQuestionAgents: (on: boolean) => invoke<void>("question_agents_set", { on }),
  questionInstallStatus: () => invoke<QuestionInstallStatus[]>("question_install_status"),
  questionInstallPreview: (agent: string, install: boolean, machine?: string) => invoke<InstallPreview>("question_install_preview", { agent, install, machine: machine ?? null }),
  questionInstallApply: (agent: string, install: boolean, fingerprint: string, machine?: string) => invoke<string | null>("question_install_apply", { agent, install, fingerprint, machine: machine ?? null }),
  textQuestionStatus: (token: string | null) => invoke<TextQuestionView>("text_question_status", { token }),
  textQuestionAction: (token: string, action: QuestionAction, text: string, capture: number | null = null) => invoke<void>("text_question_action", { token, action, text, capture }),
  textQuestionDepart: () => invoke<TextQuestionView>("text_question_depart"),
  onTextQuestion(cb: (view: TextQuestionView) => void): Dispose { return onEvent("text-question", cb); },
  questionAnswer: (request: string, answers: Answer[]) => invoke<void>("question_answer", { request, answers }),
  questionRelease: (request: string) => invoke<void>("question_release", { request }),
  cardSkip: (request: string) => invoke<void>("card_skip", { request }),
  cardReview: (request: string) => invoke<void>("card_review", { request }),
  rulesList: () => invoke<Rule[]>("rules_list"),
  policiesList: () => invoke<PolicyRow[]>("policies_list"),
  /** `replaces`: the policy being edited, revoked too when the text moves it to another folder. */
  policyPreview: (text: string, replaces: number | null, machine: string | null = null) => invoke<PolicyPreview>("policy_preview", { text, replaces, machine }),
  /** The click: `shown` is the diff the user saw, refused if it is no longer the one. */
  policyAccept: (text: string, shown: string, replaces: number | null, machine: string | null = null) => invoke<void>("policy_accept", { text, shown, replaces, machine }),
  policyRevoke: (consent: number) => invoke<void>("policy_revoke", { consent }),
  ruleRemove: (index: number) => invoke<void>("rule_remove", { index }),
  sessionJump: (s: SessionId) => invoke<void>("session_jump", sessionRef(s)), // with its machine: an id alone may be another's
  /** Puts a session in front; null gives the choice back to core's rule. */
  sessionFocus: (s: SessionId | null) => invoke<void>("session_focus", s ? sessionRef(s) : { agent: null, id: null, machine: null }),
  /** Quick actions: the session's folder, a file of a step's diff, or one it changed, in the editor. */
  sessionOpenFolder: (s: SessionId) => invoke<void>("session_open_folder", sessionRef(s)),
  sessionOpenFile: (s: SessionId, step: number, file: number) => invoke<void>("session_open_file", { ...sessionRef(s), step, file }),
  sessionOpenTouched: (s: SessionId, path: string) => invoke<void>("session_open_touched", { ...sessionRef(s), path }),
  /** A quick action: mute, pin or hide the session's project (its folder), or undo it. */
  /** The user's own name for a session; empty gives the name back to the agent. */
  sessionRename: (s: SessionId, name: string) => invoke<void>("session_rename", { ...sessionRef(s), name }),
  sessionProjectPref: (s: SessionId, pref: ProjectPref, on: boolean) => invoke<void>("session_project_pref", { ...sessionRef(s), pref, on }),
  sessionProjectBird: (s: SessionId, species: string | null) => invoke<void>("session_project_bird", { ...sessionRef(s), species }),
  /** The answer to a quiet bird: it changes only its flag, never the agent. */
  sessionHush: (s: SessionId, hush: Hush) => invoke<void>("session_hush", { ...sessionRef(s), hush }),
  /** Every project with a choice on, by folder. */
  projectsList: () => invoke<Record<string, ProjectPrefs>>("projects_list"),
  /** One project's choices from Settings; all off forgets it. */
  projectSet: (cwd: string, prefs: ProjectPrefs, machine: string | null = null) => invoke<void>("project_set", { cwd, machine, prefs: { mute: !!prefs.mute, pin: !!prefs.pin, hide: !!prefs.hide, species: prefs.species ?? null } }),
  /** The project choices kept for other machines (a WSL distro's own folders). */
  machineProjectsList: () => invoke<MachineProject[]>("machine_projects_list"),
  /** Whether `code` is on the PATH, for the quick actions' words. */
  editorFound: () => invoke<boolean>("editor_found"),
  stepDiff: (s: SessionId, step: number) => invoke<Diff | null>("step_diff", { ...sessionRef(s), step }),
  workspaceDiff: (s: SessionId) => invoke<Diff>("workspace_diff", sessionRef(s)),
  /** Opens a session's local server (`http://localhost:5173`) where links open (Settings → General). */
  /** `machine` is the session's when it runs in a WSL distro: the server is tried from this
   *  computer first, and a failure is a code (`server:not_forwarded`, `server:stopped`, `server:unknown`). */
  openLocalServer: (url: string, machine: string | null = null) => invoke<void>("open_local_server", { url, machine, system: systemBrowser() }),
  /** What is uncommitted in a conversation's folder, from git (null outside a repository). */
  /** A project folder's instructions for Zeca, empty when none. */
  chatProjectInstructions: (folder: string) => invoke<{ text: string; root: string }>("chat_project_instructions", { folder }),
  setChatProjectInstructions: (folder: string, text: string) => invoke<void>("set_chat_project_instructions", { folder, text }),
  /** A folder's project defaults (title, engine, model, effort) and the folder they are kept under. */
  chatProjectDefaults: (folder: string) => invoke<ProjectDefaults & { root: string }>("chat_project_defaults", { folder }),
  setChatProjectDefaults: (folder: string, defaults: ProjectDefaults) => invoke<void>("set_chat_project_defaults", { folder, defaults }),
  /** A project folder's actions (name, command, icon), empty when none. */
  /** The actions the folder's repository proposes in `.vults/actions.json`: read, never kept or run. */
  chatProjectActionsFile: (folder: string) => invoke<{ name: string; command: string; icon?: string | null }[] | null>("chat_project_actions_file", { folder }),
  chatProjectActions: (folder: string) => invoke<ProjectAction[]>("chat_project_actions", { folder }),
  setChatProjectActions: (folder: string, actions: ProjectAction[]) => invoke<void>("set_chat_project_actions", { folder, actions }),
  /** Opens a terminal in the folder running the action, if it still runs `command` (the line shown). */
  chatProjectActionRun: (folder: string, name: string, command: string) => invoke<void>("chat_project_action_run", { folder, name, command }),
  /** The folder's branch against its base: base, commits ahead and the diff (null outside git). */
  chatBranchDiff: (folder: string) => invoke<{ base: string; ahead: number; diff: Diff } | null>("chat_branch_diff", { folder }),
  chatFolderDiff: (folder: string) => invoke<{ diff: Diff; mark: string } | null>("chat_folder_diff", { folder }),
  /** Commits everything uncommitted in the folder, if it still reads as `mark`; its short id. */
  /** Pushes the folder's branch to origin (the forge bar's Push). */
  chatPush: (folder: string, branch: string) => invoke<void>("chat_push", { folder, branch }),
  chatCommit: (folder: string, message: string, mark: string) => invoke<string>("chat_commit", { folder, message, mark }),
  alertOpen: (key: string) => invoke<void>("alert_open", { key, system: systemBrowser() }),
  alertDismiss: (key: string) => invoke<void>("alert_dismiss", { key }),
  boardOpen: (connector: string, item: string) => invoke<void>("board_open", { connector, item, system: systemBrowser() }),
  /** *Squash and merge*, confirmed: the core merges only a row it offered it for. */
  boardMerge: (connector: string, item: string) => invoke<void>("board_merge", { connector, item }),
  /** How a confirmed merge went: `error` is GitHub's refusal, none once merged. */
  onRowMerged(cb: (m: { connector: string; item: string; error: string | null; status?: string }) => void): Dispose {
    return onEvent("row-merged", cb);
  },
  connectorZecaTools: () => invoke<ConnectorZecaTools>("connector_zeca_tools"),
  setConnectorZecaSnapshot: (on: boolean) => invoke<void>("set_connector_zeca_snapshot", { on }),
  setConnectorSnapshot: (provider: string, on: boolean) => invoke<void>("set_connector_snapshot", { provider, on }),
  setConnectorZecaWorkItem: (on: boolean) => invoke<void>("set_connector_zeca_work_item", { on }),
  connectorsStatus: () => invoke<ConnectorStatus[]>("connectors_status"),
  checkGithubAccess: (repository: string | null) => invoke<GithubDiagnosis>("check_github_access", { repository }),
  giteaConnection: () => invoke<{ baseUrl: string; generation: string }>("gitea_connection"),
  setGiteaConnection: (baseUrl: string, token: string, generation: string, clear: boolean) => invoke<{ baseUrl: string; generation: string }>("set_gitea_connection", { baseUrl, token, generation, clear }),
  connectorEnable: (id: string, on: boolean) => invoke<void>("connector_enable", { id, on }),
  connectorsRefresh: () => invoke<void>("connectors_refresh"),
  /** Opens Settings, at one page (`agents`…) when given. */
  openSettings: (section?: string) => invoke<void>("open_settings_window", { section: section ?? null }),
  /** The first-run setup, in its own window (Settings' "Run the setup again"). */
  openSetup: () => invoke<void>("open_setup"),
  closeSetup: () => invoke<void>("close_setup"),
  setSetupDone: (done: boolean) => Bridge.applySettingsPatch({ field: "setupDone", value: done }),
  closeSettings: () => invoke<void>("close_settings"),
  /** What broke on a failing branch's newest commit, read on GitHub for its detail. */
  githubBranchFailure: (repository: string, branch: string) =>
    invoke<BranchFailure>("github_branch_failure", { repository, branch }),
  /** A repository's newest release: notes and files. */
  githubLatestRelease: (repository: string) =>
    invoke<LatestRelease>("github_latest_release", { repository }),
  githubItemDetail: (repository: string, number: number, before: string | null) =>
    invoke<ItemDetail>("github_item_detail", { repository, number, before }),
  githubPrFiles: (repository: string, number: number, page: number) =>
    invoke<FilePage>("github_pr_files", { repository, number, page }),
  githubIssueOpen: (repository: string, number: number) => invoke<void>("github_issue_open", { repository, number, system: systemBrowser() }),
  githubIssuePropose: (act: IssueAct) =>
    invoke<{ id: number; login: string | null }>("github_issue_propose", { act }),
  githubIssueConfirm: (id: number) => invoke<unknown>("github_issue_confirm", { id }),
  githubRerunPropose: (repository: string, headSha: string) =>
    invoke<{ id: number; name: string; login: string | null }[]>("github_rerun_propose", { repository, headSha }),
  githubThreadPropose: (id: string, resolve: boolean) =>
    invoke<{ id: number; login: string | null; path: string | null; line: number | null }>("github_thread_propose", { id, resolve }),
  githubBranchState: (repository: string, branch: string) =>
    invoke<BranchState>("github_branch_state", { repository, branch }),
  githubPrPropose: (act: PrAct | CreatePr | { operation: "review"; repository: string; number: number; event: ReviewEvent; body: string; comments: LineComment[] }) =>
    invoke<{ id: number; login: string | null; head: string | null }>("github_pr_propose", { act }),
  githubIssueCancel: (id: number) => invoke<void>("github_issue_cancel", { id }),
  githubRepoLabels: (repository: string) =>
    invoke<{ name: string; color: string | null }[]>("github_repo_labels", { repository }),
  githubIssues: (q: IssueQuery, after: string | null) =>
    invoke<IssuePage>("github_issues", { ...q, after }),
  settingsIsOpen: () => invoke<boolean>("settings_is_open"),
  /** About's Documentation: the app opens its fixed docs address in the browser. */
  openDocs: () => invoke<void>("open_docs"),
  /** The app asks an open Settings to show one page. */
  onSettingsSection(cb: (section: string) => void): Dispose {
    return onEvent("settings-section", cb);
  },
  /** The Nest: Settings opened or closed over it. */
  onSettingsModal(cb: (open: boolean) => void): Dispose {
    return onEvent("settings-modal", cb);
  },
  /** Build capability only; this does not inspect model files or microphone readiness. */
  voiceConversationOptions: () => invoke<{ available: boolean; semantic: boolean }>("voice_conversation_options"),
  voiceConversationRoutes: () => invoke<VoiceRoutes>("voice_conversation_routes"),
  voiceConversationStart: (autoFinish = false, route?: VoiceRouteSelection, semantic = false, followUp = false) => invoke<VoiceConversation>("voice_conversation_start", { autoFinish, route, semantic, followUp }),
  voiceConversationStatus: (id: string) => invoke<VoiceConversation>("voice_conversation_status", { id }),
  voiceConversationControl: (id: string, action: "finish" | "cancel" | "next" | "interrupt", response?: string, capture?: string) => invoke<void>("voice_conversation_control", { id, action, response, capture }),
  voiceRealtimeSettings: () => invoke<VoiceRealtimeSettings>("voice_realtime_settings"),
  setVoiceRealtime: (on: boolean, limitMicrousd: string, model: string) =>
    typeof limitMicrousd === "string" && /^(0|[1-9]\d{0,18})$/.test(limitMicrousd) && BigInt(limitMicrousd) <= 9223372036854775807n
      ? invoke<void>("set_voice_realtime", { on, limitMicrousd, model })
      : Promise.reject(new Error("Invalid realtime voice budget.")),
  applySettingsPatch: (patch: SettingsPatch) => invoke<void>("settings_apply", { patch }),
  settingsDefaults: () => invoke<AppSettings>("settings_defaults"),
  appSettings: () => invoke<AppSettings>("app_settings"),
  /** "While you were away" read: it goes. */
  digestDismiss: () => invoke<void>("digest_dismiss"),
  debriefDismiss: () => invoke<void>("debrief_dismiss"),
  recapDismiss: () => invoke<void>("recap_dismiss"),
  /** This window shows that specialist's chat (null: Zeca's), in view or not (S8-S9). */
  specialistShown: (profile: string | null, inView: boolean) => invoke<void>("specialist_shown", { profile, inView }),
  /** A specialist's ended run dismissed: its bird leaves. */
  specialistSeen: (profile: string) => invoke<void>("specialist_seen", { profile }),
  /** Do not disturb for this many minutes, or off with null: no sounds or notifications; cards still show. */
  setDnd: (minutes: number | null) => Bridge.applySettingsPatch({ field: "dnd", value: minutes }),
  /** Desktop notifications (finished, failed, a card waiting): on or off. */
  setNotifications: (on: boolean) => Bridge.applySettingsPatch({ field: "notifications", value: on }),
  setQuietWhenWatching: (on: boolean) => Bridge.applySettingsPatch({ field: "quietWhenWatching", value: on }),
  setKeepAwake: (on: boolean) => Bridge.applySettingsPatch({ field: "keepAwake", value: on }),
  /** Where links open: the system browser, or the preview window (its Lab on). */
  setOpenLinks: (to: OpenLinks) => Bridge.applySettingsPatch({ field: "openLinks", value: to }),
  /** The preview window's bar (its own webview; the page it shows has no IPC). */
  previewState: () => invoke<string>("preview_state"),
  previewGo: (url: string) => invoke<string>("preview_go", { url }),
  previewStep: (step: "back" | "forward" | "reload") => invoke<void>("preview_step", { step }),
  previewExternal: () => invoke<void>("preview_external"),
  previewScreenshot: () => invoke<"island" | "nest">("preview_screenshot"),
  onPreviewPage(cb: (page: { url: string; loading: boolean }) => void): Dispose {
    return onEvent("preview-page", cb);
  },
  onPreviewHistory(cb: (history: { back: boolean; forward: boolean }) => void): Dispose {
    return onEvent("preview-history", cb);
  },
  onPreviewTitle(cb: (title: string) => void): Dispose {
    return onEvent("preview-title", cb);
  },
  onPreviewRefused(cb: (url: string) => void): Dispose {
    return onEvent("preview-refused", cb);
  },
  /** The presence preset: Island, Panel (by the tray), Quiet or Paused. Switches at once. */
  setPresence: (presence: Presence) => Bridge.applySettingsPatch({ field: "presence", value: presence }),
  /** Where the island is now, for its page on load. */
  islandPlace: () => invoke<Place>("island_place"),
  onPlace(cb: (p: Place) => void): Dispose {
    return onEvent("place", cb);
  },
  /** Rare visitors crossing the sky: on or off. */
  setVisitors: (on: boolean) => Bridge.applySettingsPatch({ field: "visitors", value: on }),
  /** Zeca's species, by id (ui/src/character/flock/species.ts). */
  setZecaSpecies: (id: string) => Bridge.applySettingsPatch({ field: "zecaSpecies", value: id }),
  /** Zeca's look: "auto" (the calendar), "none", or a look id. The island gets it in the view. */
  setZecaLook: (look: string) => Bridge.applySettingsPatch({ field: "zecaLook", value: look as Outfit }),
  /** Where the other sessions' birds are drawn from; their birds are drawn again at once. */
  setFlock: (flock: Flock) => Bridge.applySettingsPatch({ field: "flock", value: flock }), setCast: (cast: Cast) => Bridge.applySettingsPatch({ field: "cast", value: cast }),
  setNowPlaying: (on: boolean) => Bridge.applySettingsPatch({ field: "nowPlaying", value: on }),
  setCodexUsage: (on: boolean) => Bridge.applySettingsPatch({ field: "codexUsage", value: on }), setAntigravityUsage: (on: boolean) => Bridge.applySettingsPatch({ field: "antigravityUsage", value: on }), setGrokUsage: (on: boolean) => Bridge.applySettingsPatch({ field: "grokUsage", value: on }),
  setClaudeUsage: (on: boolean) => Bridge.applySettingsPatch({ field: "claudeUsage", value: on }),
  setClaudeResets: (on: boolean) => Bridge.applySettingsPatch({ field: "claudeResets", value: on }),
  setPriceUpdates: (on: boolean) => Bridge.applySettingsPatch({ field: "priceUpdates", value: on }),
  modelPriceStatus: () => invoke<ModelPriceStatus>("model_price_status"),
  refreshModelPrices: () => invoke<ModelPriceStatus>("refresh_model_prices"),
  onModelPrices: (cb: (status: ModelPriceStatus) => void): Dispose => onEvent("model-prices", cb),
  updateStatus: () => invoke<UpdateStatus>("update_status"),
  setUpdateChecks: (on: boolean) => invoke<UpdateStatus>("set_update_checks", { on }),
  updateQuestionShown: () => invoke<void>("update_question_shown"),
  updateLater: () => invoke<void>("update_later"),
  openUpdatePage: () => invoke<void>("open_update_page"),
  checkUpdateNow: () => invoke<UpdateStatus>("check_update_now"),
  onUpdateNotice: (cb: (status: UpdateStatus) => void): Dispose => onEvent("update-notice", cb),
  dictationPermission: () => invoke<DictationPermission>("dictation_permission"),
  onDictationPermission: (cb: (state: DictationPermission) => void): Dispose => onEvent("dictation-permission", cb),
  retryDictationPermission: () => invoke<void>("retry_dictation_permission"),
  dictationWords: () => invoke<DictationWords>("dictation_words"),
  dictationTry: (text: string, terminal: boolean) => invoke<DictationTry>("dictation_try", { text, terminal }),
  changeDictationWords: (edit: DictationWordsChange) => invoke<void>("dictation_words_change", { edit }),
  meetingSummaryStatus: (id: number) => invoke<MeetingSummaryStatus>("meeting_summary_status", { id }),
  meetingSummaryBegin: (id: number) => invoke<MeetingSummaryStatus>("meeting_summary_begin", { id }),
  meetingSummaryCancel: (id: number) => invoke<void>("meeting_summary_cancel", { id }),
  setMeetingSummary: (on: boolean) => Bridge.applySettingsPatch({ field: "meetingSummary", value: on }),
  meetingTranscript: (id: number) => invoke<MeetingTranscript | null>("meeting_transcript", { id }),
  meetingSave: (id: number, title: string) => invoke<string>("meeting_save", { id, title }),
  meetingArchiveList: () => invoke<{ epoch: number; rows: MeetingEntry[] }>("meeting_archive_list", { limit: 500 }),
  meetingArchiveRead: (id: string) => invoke<{ epoch: number; meeting: SavedMeeting | null }>("meeting_archive_read", { id }),
  meetingArchiveDelete: (id: string) => invoke<boolean>("meeting_archive_delete", { id }),
  meetingArchiveRename: (id: string, source: MeetingSource, speaker: number, name: string | null) => invoke<boolean>("meeting_archive_rename", { id, source, speaker, name }),
  meetingArchiveExport: (id: string, format: "markdown" | "srt" | "vtt", source: MeetingSource | null, title: string) => invoke<boolean>("meeting_archive_export", { id, format, source, title }),
  onMeetingArchiveErased(cb: () => void): Dispose { return onEvent("meeting-archive-erased", () => cb()); },
  meetingStatus: (id: number | null) => invoke<MeetingStatus>("meeting_status", { id }),
  meetingAssetsStatus: () => invoke<MeetingAssetsStatus>("meeting_assets_status"),
  meetingAssetsReview: () => invoke<MeetingAssetsStatus>("meeting_assets_review"),
  meetingAssetsBegin: (id: string, consent: boolean) => invoke<MeetingAssetsStatus>("meeting_assets_begin", { id, consent }),
  meetingAssetsCancel: (id: string) => invoke<MeetingAssetsStatus>("meeting_assets_cancel", { id }),
  meetingPrepare: () => invoke<MeetingStatus>("meeting_prepare"),
  meetingBegin: (id: number, consent: boolean, identifySpeakers = false) => invoke<MeetingStatus>("meeting_begin", { id, consent, identifySpeakers }),
  meetingEnd: (id: number, cancel: boolean) => invoke<MeetingStatus>("meeting_end", { id, cancel }),
  meetingRecover: () => invoke<MeetingStatus>("meeting_recover"),
  dictationHistory: () => invoke<DictationHistory>("dictation_history"),
  dictationStatistics: (period: DictationPeriod) => invoke<DictationStatistics>("dictation_statistics", { period }),
  dictationDelete: (id: number) => invoke<void>("dictation_delete", { id }),
  dictationClear: () => invoke<void>("dictation_clear"),
  dictationPasteAgain: (id: number) => invoke<void>("dictation_paste_again", { id }),
  setDictationKeep: (value: string) => Bridge.applySettingsPatch({ field: "dictationKeep", value }),
  onDictationHistory(cb: (erased: boolean) => void): Dispose { return onEvent("dictation-history", cb); },
  dictationDoctor: () => invoke<DictationDiagnostics>("dictation_doctor"),
  dictationMicStart: () => invoke<number>("dictation_mic_start"),
  dictationMicStatus: (id: number) => invoke<DictationMicTest>("dictation_mic_status", { id }),
  dictationMicStop: (id: number) => invoke<void>("dictation_mic_stop", { id }),
  dictationMicrophones: () => invoke<string[]>("dictation_microphones"),
  setDictationMicrophone: (device: string | null) => Bridge.applySettingsPatch({ field: "dictationMicrophone", value: device }),
  setDictationMusic: (mode: DictationMusic) => Bridge.applySettingsPatch({ field: "dictationMusic", value: mode }),
  setDictationProcessing: (key: DictationProcessingKey, on: boolean) => Bridge.applySettingsPatch({ field: "dictationProcessing", value: { key, on } }),
  setDictationGesture: (key: DictationGestureKey, on: boolean) => Bridge.applySettingsPatch({ field: "dictationGesture", value: { key, on } }),
  dictationStyles: () => invoke<Record<string, string>>("dictation_styles"),
  setDictationStyleOptions: (style: DictationStyle, writeIn: DictationOutputLanguage | null, sessionsEnglish: boolean) => Bridge.applySettingsPatch({ field: "dictationStyleOptions", value: { style, writeIn, sessionsEnglish } }),
  setDictationAppStyle: (identity: string, style: DictationStyle | null) => invoke<void>("set_dictation_app_style", { identity, style }),
  onDictationStyles: (cb: () => void): Dispose => onEvent("dictation-styles", () => cb()),
  setDictationCleanup: (on: boolean) => Bridge.applySettingsPatch({ field: "dictationCleanup", value: on }),
  mediaAudioChoices: () => invoke<AudioChoice[]>("media_audio_choices"),
  mediaAudioStatus: () => invoke<AudioChoice | null>("media_audio_status"),
  mediaAudioSelect: (token: string | null) => invoke<void>("media_audio_select", { token }),
  setDictationCommands: (key: DictationCommandsKey, on: boolean) => Bridge.applySettingsPatch({ field: "dictationCommands", value: { key, on } }),
  setDictationSound: (on: boolean) => Bridge.applySettingsPatch({ field: "dictationSound", value: on }),
  setDictationCaption: (on: boolean) => Bridge.applySettingsPatch({ field: "dictationCaption", value: on }),
  setDictationInsert: (on: boolean) => invoke<string | null>("set_dictation_insert", { on }),
  setNativeChat: (on: boolean) => Bridge.applySettingsPatch({ field: "nativeChat", value: on }),
  setChatFallback: (engine: ChatProvider | null) => Bridge.applySettingsPatch({ field: "chatFallback", value: engine }),
  setChatEngine: (engine: ChatProvider | null) => Bridge.applySettingsPatch({ field: "chatEngine", value: engine }),
  /** More access only from Settings; the chat's picker only gives some back. */
  setChatAccess: (access: ChatAccess) => Bridge.applySettingsPatch({ field: "chatAccess", value: access }),
  setChatWorkLog: (mode: ChatWorkLog) => Bridge.applySettingsPatch({ field: "chatWorkLog", value: mode }),
  setMemory: (on: boolean) => Bridge.applySettingsPatch({ field: "memory", value: on }),
  setJournalSummary: (on: boolean) => Bridge.applySettingsPatch({ field: "journalSummary", value: on }),
  setLocalEmbeddings: (on: boolean) => Bridge.applySettingsPatch({ field: "localEmbeddings", value: on }),
  setMemorySuggest: (on: boolean) => Bridge.applySettingsPatch({ field: "memorySuggest", value: on }),
  setSleep: (on: boolean) => Bridge.applySettingsPatch({ field: "sleep", value: on }),
  setZecaSpeaks: (speaks: ZecaSpeaks) => Bridge.applySettingsPatch({ field: "zecaSpeaks", value: speaks }),
  setAntigravityApprovals: (on: boolean) => Bridge.applySettingsPatch({ field: "antigravityApprovals", value: on }),
  /** A Labs feature on or off (Settings → Labs only). */
  setLab: (id: string, on: boolean) => Bridge.applySettingsPatch({ field: "lab", value: { id, on } }),
  webSettings: () => invoke<WebSettings>("web_settings"),
  setWeb: (on: boolean) => Bridge.applySettingsPatch({ field: "web", value: on }),
  setWebEngine: (engine: WebEngine) => Bridge.applySettingsPatch({ field: "webEngine", value: engine }),
  setSearxngUrl: (url: string) => Bridge.applySettingsPatch({ field: "searxngUrl", value: url }),
  setWebKey: (engine: WebEngine, key: string) => invoke<void>("set_web_key", { engine, key }),
  clearWebKey: (engine: WebEngine) => invoke<void>("clear_web_key", { engine }),
  phoneSettings: () => invoke<PhoneSettings>("phone_settings"),
  setPhone: (on: boolean) => invoke<void>("set_phone", { on }),
  setPhoneTransport: (transport: PhoneSettings["transport"]) => invoke<void>("set_phone_transport", { transport }),
  setPhoneRelay: (url: string) => invoke<void>("set_phone_relay", { url }),
  setPhoneListen: (addr: string) => invoke<void>("set_phone_listen", { addr }),
  phonePair: () => invoke<Pairing>("phone_pair"),
  phonePairCancel: () => invoke<void>("phone_pair_cancel"),
  phonePairCopy: (text: string) => invoke<void>("phone_pair_copy", { text }),
  phoneRevoke: (id: string) => invoke<void>("phone_revoke", { id }),
  /** The machines agents run on; `refresh` reads WSL's distro list again. */
  machinesList: (refresh: boolean) => invoke<MachinesView>("machines_list", { refresh }),
  /** The consent click: turns the distro on, copying the two programs when they are missing. */
  machineEnable: (machine: string) => invoke<MachinesView>("machine_enable", { machine }),
  machineDisable: (machine: string) => invoke<MachinesView>("machine_disable", { machine }),
  machineRetry: (machine: string) => invoke<MachinesView>("machine_retry", { machine }),
  /** Removes that machine's Always rules, policies and project choices; the distro is untouched. */
  machineForget: (machine: string) => invoke<MachinesView>("machine_forget", { machine }),
  /** Connections use this distro's `gh` and login (`on`), or this computer's again. */
  machineGh: (machine: string, on: boolean) => invoke<MachinesView>("machine_gh", { machine, on }),
  /** Connections use this distro's `glab` and login (`on`), or this computer's again. */
  machineGlab: (machine: string, on: boolean) => invoke<MachinesView>("machine_glab", { machine, on }),
  /** The agents' doctor for a distro: each CLI there, its version and its hooks. */
  machineDoctor: (machine: string, fresh: boolean) => invoke<AgentRow[]>("machine_doctor", { machine, fresh }),
  /** The agent CLIs a connected distro has, by its login shell's PATH; `fresh` asks the shell again. */
  /** `unavailable`: the agents with no Linux build, which a distro can never have. */
  machineAgents: (machine: string, fresh: boolean) => invoke<{ present: string[]; login: boolean; unavailable?: string[] }>("machine_agents", { machine, fresh }),
  onMachines: (cb: (view: MachinesView) => void): Dispose => onEvent("machines", cb),
  onPhone: (cb: (e: PhoneEvent) => void): Dispose => onEvent("phone", cb),
  mediaControl: (action: MediaAction) => invoke<void>("media_control", { action }),
  /** The song on screen now, for an island that loads after it was sent. */
  mediaNow: () => invoke<NowPlaying | null>("media_now"),
  commandCheck: (text: string) => invoke<CommandPreview>("voice_command_check", { text }),
  commandReadiness: async (includeMicrophones = false) => {
    const [voice, settings, microphones] = await Promise.allSettled([
      Bridge.voiceStatus(), Bridge.appSettings(), includeMicrophones ? Bridge.dictationMicrophones() : Promise.resolve(null),
    ]);
    if (voice.status === "rejected" && settings.status === "rejected" && (!includeMicrophones || microphones.status === "rejected")) {
      throw new Error("Could not read command setup.");
    }
    return {
      voice: voice.status === "fulfilled" ? voice.value : null,
      settings: settings.status === "fulfilled" ? settings.value : null,
      microphones: microphones.status === "fulfilled" ? microphones.value : null,
    };
  },
  voiceStatus: () => invoke<VoiceStatus>("voice_status"),
  voiceDownload: (id: string) => invoke<void>("voice_download", { id }),
  voiceSelect: (id: string) => invoke<void>("voice_select", { id }),
  voiceRemove: (id: string) => invoke<void>("voice_remove", { id }),
  voiceLanguageSet: (language: string | null) => invoke<void>("voice_language_set", { language }),
  voiceOff: () => invoke<void>("voice_off"),
  /** `tap`: a click started it, so `onVoiceSilence` says when the user stopped talking. */
  voiceStart: (tap: boolean, generation?: number, profile?: string) => invoke<void>("voice_start", { tap, generation, profile: profile ?? null }),
  voiceStop: () => invoke<string>("voice_stop"),
  voiceTest: (id: string) => invoke<string>("voice_test", { id }),
  voiceCancel: () => invoke<void>("voice_cancel"),
  /** The last usage read, for an island that loads after it. */
  usage: () => invoke<UsageWindow[]>("usage"),
  /** Connected monitors, by maker and model. */
  monitors: () => invoke<{ name: string; label: string }[]>("monitors"),
  /** A screen was plugged in or removed. */
  onMonitors: (cb: () => void): Dispose => onEvent("monitors", () => cb()),
  /** `null` lets the desktop choose. */
  setMonitor: (name: string | null) => Bridge.applySettingsPatch({ field: "monitor", value: name }),
  setIslandSpot: (spot: IslandSpot) => Bridge.applySettingsPatch({ field: "islandSpot", value: spot }),
  setFoldAfter: (seconds: number) => Bridge.applySettingsPatch({ field: "foldAfter", value: seconds }),
  setOpenOnHover: (on: boolean) => Bridge.applySettingsPatch({ field: "openOnHover", value: on }),
  setTheme: (theme: Theme) => Bridge.applySettingsPatch({ field: "theme", value: theme }),
  /** `en`, `pt-BR`, `es`, `zh`, or null to follow the system. */
  setLanguage: (language: string | null) => Bridge.applySettingsPatch({ field: "language", value: language }),
  /** Settings → Activity: the week of `monday` (this week's when null), the weeks, the grid. */
  activity: (monday: string | null) => invoke<SettingsActivity>("activity", { monday }),
  setHistory: (on: boolean) => Bridge.applySettingsPatch({ field: "history", value: on }),
  clearHistory: () => invoke<void>("clear_history"),
  /** The user's GitHub contribution calendar, only with the GitHub connector on (kept an hour). */
  githubCalendar: () => invoke<GithubGrid>("github_calendar"),
  /** Writes the week's PNG where the user picks (the desktop's dialog); where it went, or null if cancelled. */
  saveRecapImage: (name: string, png: Uint8Array) => invoke<string | null>("save_recap_image", { name, png: Array.from(png) }),
  setAutostart: (on: boolean) => invoke<void>("set_autostart", { on }),
  setSounds: (on: boolean) => Bridge.applySettingsPatch({ field: "sounds", value: on }),
  /** Percent, 0 to 100. */
  setVolume: (percent: number) => Bridge.applySettingsPatch({ field: "volume", value: percent }),
  /** `open_nest` asked the open Nest for a tab. */
  onNestTab: (cb: (tab: string) => void): Promise<Dispose> => listenEvent("nest-tab", cb),
  nestTabReady: () => invoke<string | null>("nest_tab_ready"),
  /** A setting changed somewhere; only the fields that changed are present. */
  onSettings(cb: (s: SettingsChange) => void): Dispose {
    return onEvent("settings", cb);
  },
  /** Whether the API chat can be used now; keys themselves never come back. */
  apiKeyStatus: () => invoke<ApiStatus>("api_key_status"),
  /** The engines of the machine `folder` is on: this computer's, or those of the WSL distro the folder is inside. */
  chatEngines: (folder?: string | null) => invoke<ChatEngines>("chat_engines", { folder: folder ?? null }),
  apiKeySet: (provider: string, key: string) => invoke<void>("api_key_set", { provider, key }),
  apiKeyClear: (provider: string) => invoke<void>("api_key_clear", { provider }),
  apiProviders: () => invoke<{ selected: string; providers: ApiProvider[] }>("api_providers"),
  apiProviderSet: (provider: string) => invoke<void>("api_provider_set", { provider }),
  apiModels: (provider: string) => invoke<string[]>("api_models", { provider }),
  apiModelSet: (provider: string, model: string) => invoke<void>("api_model_set", { provider, model }),
  chatSavePlan: (folder: string, filename: string, content: string, overwrite = false) => invoke<{ path: string; relativePath: string }>("chat_save_plan", { folder, filename, content, overwrite }),
  /** The system's folder chooser for where the chat works; null when cancelled. */
  chatPickFolder: (title: string) => invoke<string | null>("chat_pick_folder", { title }),
  /** A typed or pasted folder, as the system resolves it; refused when it isn't one. */
  chatCheckFolder: (path: string) => invoke<string>("chat_check_folder", { path }),
  /** The folders the chat last worked in that are still there, newest first. */
  chatRecentFolders: () => invoke<string[]>("chat_recent_folders"),
  chatSkills: (folder: string | null) => invoke<{ name: string; about: string; command?: boolean }[]>("chat_skills", { folder }),
  diagnosticReport: () => invoke<string>("diagnostic_report"),
  openLogs: () => invoke<void>("open_logs"),
  spaceUsed: () => invoke<{ voiceModels: number; meetings: number; database: number; logs: number }>("space_used"),
  chatPaste: (name: string, bytes: number[]) => invoke<string>("chat_paste", { name, bytes }),
  chatPaths: (folder: string | null, query: string) => invoke<{ path: string; dir: boolean }[]>("chat_paths", { folder, query }),
  chatWorkspace: (folder: string | null) => invoke<Workspace | null>("chat_workspace", { folder }),
  chatSearch: (query: string) => invoke<{ id: number; excerpt: string }[]>("chat_search", { query }),
  chatFolderFor: (repository: string) => invoke<string | null>("chat_folder_for", { repository }),
  editorsFound: () => invoke<EditorFound[]>("editors_found"),
  openIn: (id: string, path: string, line: number | null) => invoke<void>("open_in", { id, path, line }),
  /** A web link in a chat reply, on a click: where links open (Settings), the system browser on a Ctrl+click. */
  chatOpenLink: (url: string) => invoke<void>("chat_open_link", { url, system: systemBrowser() }),
  chatWorktrees: (folder: string | null) => invoke<WorktreeRow[]>("chat_worktrees", { folder }),
  /** Where a new worktree of the folder's repository would go, and its branch (section 4, step 8). */
  chatWorktreePlan: (folder: string) => invoke<WorktreePlan>("chat_worktree_plan", { folder }),
  /** Makes the worktree the plan showed; its folder. */
  chatWorktreeAdd: (folder: string, path: string, branch: string) => invoke<string>("chat_worktree_add", { folder, path, branch }),
  /** Removes a worktree Vults made, only while nothing in it is uncommitted. */
  chatWorktreeRemove: (path: string) => invoke<void>("chat_worktree_remove", { path }),
  chatSignIn: (provider: ChatProvider, folder?: string | null) => invoke<void>("chat_sign_in", { provider, folder: folder ?? null }), providerSnapshots: () => invoke<ProviderSnapshot[]>("provider_snapshots"), providerRecheck: () => invoke<ProviderSnapshot[]>("provider_recheck"),
  chatSwitchEngine: (provider: ChatProvider, generation?: number) => invoke<OpenedConversation>("chat_switch_engine", { provider, generation }),
  chatFork: (keep: number, generation?: number, actor?: ActorId) => invoke<OpenedConversation>("chat_fork", { keep, generation, actor: actor ?? null }),
  chatCheckpoints: (actor: ActorId) => invoke<TurnCheckpointView[]>("chat_checkpoints", { actor }),
  chatRewindPreview: (actor: ActorId, keepTurns: number, undo = false) => invoke<RewindPreview>("chat_rewind_preview", { actor, keepTurns, undo }),
  chatRewind: (actor: ActorId, keepTurns: number, restoreFiles: boolean, seenMark: string | null, generation?: number, undo = false) => invoke<OpenedConversation>("chat_rewind", { actor, keepTurns, restoreFiles, seenMark, generation, undo }),
  chatBtw: (actor: ActorId, question: string, folder: string | null, generation?: number) => invoke<BtwAnswer>("chat_btw", { actor, question, folder, generation }),
  chatBtwFork: (actor: ActorId, question: string, answer: string, folder: string | null, generation?: number) => invoke<OpenedConversation>("chat_btw_fork", { actor, question, answer, folder, generation }),
  /** *Continue in a new conversation*: a new one whose first turn carries what was said in this one. */
  chatContinue: (generation?: number, actor?: ActorId) => invoke<OpenedConversation>("chat_continue", { generation, actor: actor ?? null }),
  chatDraft: () => invoke<ChatDraft>("chat_draft"),
  chatPrepareZeca: (generation?: number) => invoke<void>("chat_prepare_zeca", { generation }),
  chatTakeQueued: (generation?: number) => invoke<ChatQueued | null>("chat_take_queued", { generation }),
  connectionsPlace: () => invoke<ConnectionsPlace | null>("nest_connections_place"),
  connectionsPlaceSet: (place: ConnectionsPlace) => invoke<void>("nest_connections_place_set", { place }),
  nestTabSet: (tab: string) => invoke<void>("nest_tab_set", { tab }),
  recordQuery: (tab: "history" | "audit", query?: string) => invoke<string>("nest_record_query", { tab, query: query ?? null }),
  projectQuery: (query?: string) => invoke<string>("nest_record_query", { tab: "projects", query: query ?? null }),
  flockPlace: () => invoke<FlockPlace | null>("nest_flock_place", { place: null }),
  flockPlaceSet: (place: FlockPlace) => invoke<void>("nest_flock_place", { place }),
  closeNest: () => invoke<void>("nest_close"),
  onNestClose: (handler: (event: { preventDefault(): void }) => Promise<void>) => getCurrentWindow().onCloseRequested(handler),
  /** The Nest, at `tab` when given (a tab or Activity sub-tab id of `surfaces/nest/render.ts`). */
  openNest: (tab?: string, full?: boolean) => invoke<void>("open_nest_window", { tab: tab ?? null, full: full ?? null }),
  /** The size switch (ADR 0006); `tab` keeps the place across it. */
  setSize: (size: Size, tab?: string) => invoke<void>("set_size", { size, tab: tab ?? null }),
  nestIsFull: () => invoke<boolean>("nest_is_full"),
  /** Resizes the Nest's window from that edge, the press held: it has no system frame to pull. */
  startResize: (edge: ResizeEdge) => {
    // Outside Tauri (the lab) there is no window to ask.
    try {
      void getCurrentWindow().startResizeDragging(edge).catch(() => {});
    } catch {
      /* no window */
    }
  },
  /** Whether the Nest is open and in sight: the island steps aside meanwhile (ADR 0006). */
  nestIsOpen: () => invoke<boolean>("nest_is_open"),
  onNestOpen(cb: (open: boolean) => void): Dispose {
    return onEvent("nest-open", cb);
  },
  /** Whether the user is in the Nest (its window has the focus and shows the Nest, not Settings):
   *  there the Nest answers the cards, and the island stays aside (ADR 0006). */
  nestHoldsCards: () => invoke<boolean>("nest_holds_cards"),
  onNestHolds(cb: (holds: boolean) => void): Dispose {
    return onEvent("nest-holds", cb);
  },
  /** The Nest went Full or back to Room. */
  onNestFull(cb: (full: boolean) => void): Dispose {
    return onEvent("nest-full", cb);
  },
  onChatSync: (cb: (s: ChatSync) => void): Dispose => onEvent("chat-sync", cb),
  onSpecialistChat(cb: (event: SpecialistChatEvent) => void): Dispose {
    return onEvent("specialist-chat", cb);
  },
  onSpecialistChatSync(cb: (event: SpecialistChatSync) => void): Dispose {
    return onEvent("specialist-chat-sync", cb);
  },
  specialistChatChoiceSet: (profile: string, choice: AgentDefaults | null, generation: number) => invoke<SpecialistCurrent>("specialist_chat_choice_set", { profile, choice, generation }),
  specialistChatPick: (profile: string, model: string | null, effort: string | null, generation: number) => invoke<void>("specialist_chat_pick", { profile, generation, model, effort }), specialistChatSwitch: (profile: string, executor: AgentDefaults, generation: number) => invoke<OpenedConversation>("specialist_chat_switch", { profile, generation, executor }),
  conversationSteer: (actor: ActorId, text: string, generation: number) => invoke<SteerOutcome>("conversation_steer", { actor, text, generation }),
  conversationDecide: (actor: ActorId, id: string, answer: ChatAnswer) => invoke<void>("conversation_decide", { actor, id, answer }),
  conversationReply: (actor: ActorId, id: string, text: string) => invoke<void>("conversation_reply", { actor, id, text }),
  conversationSnapshot: (actor: ActorId) => invoke<ConversationSnapshot>("conversation_snapshot", { actor }),
  /** Deletes one of the actor's conversations; `reset` is a specialist's fresh view when it was the one shown. */
  conversationDelete: (actor: ActorId, id: number) => invoke<{ current: boolean; reset: (SpecialistCurrent & { provider: ChatProvider }) | null }>("conversation_delete", { actor, id }),
  conversationDraftSet: (actor: ActorId, draft: ChatDraft, generation?: number) => invoke<void>("conversation_draft_set", { actor, draft, generation }),
  /** The actor's own conversations: Zeca's with their project, a specialist's with their routine. */
  conversationList: <A extends ActorId>(actor: A) => invoke<A extends { kind: "zeca" } ? ConversationView[] : SpecialistConversationView[]>("conversation_list", { actor }),
  /** The system's file chooser; the files copied in come back while the same conversation shows. */
  conversationPickFiles: (actor: ActorId, generation: number, title: string) => invoke<SpecialistFiles>("conversation_pick_files", { actor, generation, title }),
  /** Opens one of the actor's conversations; one still replying behind comes back as it is. */
  conversationOpen: (actor: ActorId, id: number, generation?: number) => invoke<OpenedConversation>("conversation_open", { actor, id, generation }),
  /** *New conversation*: Zeca's gives its engine and generation, a specialist's its whole view. */
  conversationReset: <A extends ActorId>(actor: A, provider: ChatProvider | null, generation?: number) => invoke<A extends { kind: "zeca" } ? { provider: ChatProvider; generation: number } : SpecialistCurrent & { provider: ChatProvider }>("conversation_reset", { actor, provider, generation }),
  /** What a window shows when it opens: Zeca's conversation (or none), a specialist's whole view. */
  conversationCurrent: <A extends ActorId>(actor: A) => invoke<A extends { kind: "zeca" } ? OpenedConversation | null : SpecialistCurrent>("conversation_current", { actor }),
  /** A message to the actor's conversation in front; flock mentions are Zeca's only. */
  conversationSend: (actor: ActorId, text: string, files: string[], folder: string | null, mentions: ChatMention[] = [], generation?: number, planMode?: boolean) => invoke<void>("conversation_send", { actor, text, files, folder, mentions, generation, planMode }),
  conversationStop: (actor: ActorId) => invoke<void>("conversation_stop", { actor }),
  conversationRename: (actor: ActorId, id: number, title: string) => invoke<void>("conversation_rename", { actor, id, title }),
  roosts: () => invoke<RoostView[]>("roosts"),
  agentsDoctor: (fresh: boolean) => invoke<AgentRow[]>("agents_doctor", { fresh }),
  roostSharePreview: (key: string) => invoke<SharePreview>("roost_share_preview", { key }),
  roostShareApply: (key: string, file: string, fingerprint: string) => invoke<void>("roost_share_apply", { key, file, fingerprint }),
  continueCommand: (text: string, folder: string | null, generation?: number) => invoke<{ said: string; detail: string | null } | null>("continue_command", { text, folder, generation }),
  specialistAddressees: () => invoke<Addressee[]>("specialist_addressees"), specialistAddress: (profile: string, text: string) => invoke<Addressed>("specialist_address", { profile, text }), addressedKeep: (line: AddressedLine) => invoke<void>("addressed_keep", { line }),
  nestHistory: () => invoke<HistoryView>("nest_history"),
  nestAudit: () => invoke<AuditRow[]>("nest_audit"),
  nestTraces: () => invoke<TraceRow[]>("nest_traces"),
  nestUsage: () => invoke<UsageView>("nest_usage"),
  spendToday: () => invoke<SpendToday>("spend_today"),
  budgetSet: (cents: number | null) => invoke<void>("budget_set", { cents }),
  onSpend(cb: () => void): Dispose {
    return onEvent("spend-changed", () => cb());
  },
  memoryCommand: (text: string, folder: string | null, generation?: number) => invoke<{ said: string; detail: string | null } | null>("memory_command", { text, folder, generation }),
  memoryView: () => invoke<MemoryView>("memory_view"),
  memoryDecide: (id: number, accept: boolean) => invoke<void>("memory_decide", { id, accept }),
  memoryUndo: (id: string) => invoke<void>("memory_undo", { id }),
  onMemory(cb: () => void): Dispose {
    return onEvent("memory", () => cb());
  },
  /** A conversation was named by a model (T3). */
  onChatTitled(cb: (id: number, title: string) => void): Dispose {
    return onEvent<{ id: number; title: string }>("chat-titled", e => cb(e.id, e.title));
  },
  usageLocal: (fromMs: number, toMs: number, scan: boolean) => invoke<LocalUsage>("usage_local", { fromMs, toMs, scan }),
  /** A plan's own usage page in the browser (Plans tab): fixed addresses, Claude's or Codex's. */
  openPlanPage: (agent: "claude" | "codex") => invoke<void>("open_plan_page", { agent }),
  /** Plans' *Read again*: both plan reads now, each still behind its switch and the gate. */
  usageReadNow: () => invoke<void>("usage_read_now"),
  /** Plans' *Use a reset*, after its confirm: spends one banked reset; answers the outcome's name. */
  planUseReset: (agent: "claude" | "codex", kind?: string, machine?: string) => invoke<string>("plan_use_reset", { agent, kind: kind ?? null, machine: machine ?? null }),
  chatRetitle: (id: number) => invoke<string>("chat_retitle", { id }),
  setUsageKeep: (days: number) => Bridge.applySettingsPatch({ field: "usageKeep", value: days }),
  setPriceOverride: (model: string, price: PriceOverride | null) => invoke<void>("set_price_override", { model, price }),
  setChatTitles: (on: boolean) => Bridge.applySettingsPatch({ field: "chatTitles", value: on }),
  /** Scheduled runs (the network gate's switch for scheduled tasks, with their Lab). */
  setRoutines: (on: boolean) => Bridge.applySettingsPatch({ field: "routines", value: on }),
  routinesList: () => invoke<RoutineList>("routines_list"),
  routineAdd: (task: NewRoutine) => invoke<number>("routine_add", { task: { ...task, cardWaitMin: task.cardWaitMin ?? null, species: task.species ?? null, look: task.look ?? null, runMode: task.runMode ?? null } }),
  routineUpdate: (id: number, task: NewRoutine) => invoke<void>("routine_update", { id, task: { ...task, cardWaitMin: task.cardWaitMin ?? null, species: task.species ?? null, look: task.look ?? null, runMode: task.runMode ?? null } }),
  routineEnable: (id: number, on: boolean) => invoke<void>("routine_enable", { id, on }),
  routineRunNow: (id: number) => invoke<void>("routine_run_now", { id }),
  routineDelete: (id: number) => invoke<void>("routine_delete", { id }),
  routineRuns: (id: number) => invoke<RoutineRun[]>("routine_runs", { id }),
  routineFullAccessPreview: (id: number, enable: boolean) => invoke<RoutineAccessPreview>("routine_full_access_preview", { id, enable }),
  routineFullAccessApply: (id: number, enable: boolean, fingerprint: string) => invoke<void>("routine_full_access_apply", { id, enable, fingerprint }),
  /** A scheduled task's run started, ended or was missed: the list reads again. */
  onRoutines(cb: () => void): Dispose { return onEvent("routines", () => cb()); },
  /** The Chat projects the user pinned or archived, by root folder. */
  chatProjects: () => invoke<{ root: string; pinned: boolean; archived: boolean }[]>("chat_projects"),
  chatProjectMark: (root: string, pinned: boolean | null, archived: boolean | null) => invoke<void>("chat_project_mark", { root, pinned, archived }),
  chatMark: (id: number, pinned: boolean | null, archived: boolean | null, actor: ActorId | null = null) => invoke<void>("chat_mark", { id, pinned, archived, actor }),
  chatModels: (provider: ChatProvider, folder?: string | null) => invoke<ModelChoice[]>("chat_models", { provider, folder: folder ?? null }),
  chatPick: (folder: string | null) => invoke<Record<string, ChatPick>>("chat_pick", { folder }),
  setChatPick: (folder: string | null, provider: ChatProvider, pick: ChatPick) => invoke<void>("set_chat_pick", { folder, provider, model: pick.model ?? null, effort: pick.effort ?? null }),
  /** `exclusive`: the island was opened from the keyboard, with no click to give it the focus. */
  islandKeyboard: (on: boolean, exclusive = false) => invoke<void>("surface_keyboard", { on, exclusive }),
  firstName: () => invoke<string | null>("first_name"),
  /** A conversation replying behind the one shown changed: it waits on a card, or it ended (R7). */
  onChatBehind(cb: (e: { conversation: number | null; waiting?: boolean; ended?: boolean }) => void): Dispose { return onEvent("chat-behind", cb); },
  /** A conversation's usage-limit offer changed (T7): the shown one's is read again. */
  onChatResume(cb: () => void): Dispose { return onEvent("chat-resume", () => cb()); },
  chatResumeState: (actor?: ActorId) => invoke<ResumeView | null>("chat_resume_state", { actor: actor ?? null }),
  chatResumeWait: (actor?: ActorId) => invoke<ResumeView>("chat_resume_wait", { actor: actor ?? null }),
  chatResumeCancel: (actor?: ActorId) => invoke<void>("chat_resume_cancel", { actor: actor ?? null }),
  setChatSettleDays: (days: number | null) => Bridge.applySettingsPatch({ field: "chatSettleDays", value: days }),
  onChat(cb: (d: ChatDelta) => void): Dispose {
    return onEvent("chat", cb);
  },
  /** Files dropped on the island. */
  onFiles(cb: (dropped: Dropped) => void): Dispose {
    return onEvent("files", cb);
  },
  /** Something is dragged over the island (true), or it left (false). */
  onDrag(cb: (over: boolean) => void): Dispose {
    const disposeDrag = onEvent<boolean>("drag", cb);
    let disposeDropReady: Dispose | null = null;
    const transport = (window as Window & { chrome?: { webview?: Partial<FileDropTransport> } }).chrome?.webview;
    if (transport) {
      let ready = false;
      if (typeof transport.postMessageWithAdditionalObjects === "function") {
        disposeDropReady = watchSnapshot(
          "file-drop-ready",
          () => invoke<boolean>("file_drop_ready").catch(() => false),
          value => { ready = value; },
        );
      }
      installWindowsDrop(window, transport as FileDropTransport, () => ready,
        over => { void invoke("file_drop_hover", { over }); },
        files => { void emitTo("island", "files", {
          copied: [], refused: files.map(file => ({ name: file.name, reason: "unreadable" })), to: "island",
        }); });
    }
    return () => {
      disposeDrag();
      disposeDropReady?.();
    };
  },
  /** A global shortcut was pressed: "allow" or "deny". */
  /** The pointer came onto or left the island's window (GTK's word, in order; see `pointer`). */
  /** The mic's loudness (0..1) while recording, every 50 ms. */
  dictationOverlayStarted: () => invoke<void>("dictation_overlay_started"),
  onDictationOverlayReady(cb: (ready: boolean) => void): Dispose {
    return watchSnapshot(
      "dictation-overlay-ready",
      () => invoke<boolean>("dictation_overlay_ready").catch(() => false),
      cb,
    );
  },
  dictationStatus: () => invoke<DictationStatus | null>("dictation_status"),
  onDictation(cb: (status: DictationStatus) => void): Dispose {
    return onEvent("dictation", cb);
  },
  onVoiceLevel(cb: (level: number) => void): Dispose {
    return onEvent("voice-level", cb);
  },
  /** A tap-to-talk recording heard speech and then a pause: time to stop it. */
  onVoiceSilence(cb: () => void): Dispose {
    return onEvent("voice-silence", () => cb());
  },
  /** While listening on a GPU: the text heard so far, about every 0.8 s. Not the final text. */
  onVoicePartial(cb: (text: string) => void): Dispose {
    return onEvent("voice-partial", cb);
  },
  onVoiceDownload(cb: (p: { id: string; done: number; total: number }) => void): Dispose {
    return onEvent("voice-download", cb);
  },
  /** What is playing, while the setting is on; null when nothing is. */
  onMediaAudioCleared(cb: () => void): Dispose { return onEvent("media-audio-cleared", () => cb()); },
  onMedia(cb: (now: NowPlaying | null) => void): Dispose {
    return onEvent("media", cb);
  },
  /** Subscribe before reading the cache; a late startup read cannot replace a live update. */
  onUsage(cb: (windows: UsageWindow[]) => void): Dispose {
    return watchSnapshot("usage", () => invoke<UsageWindow[]>("usage"), cb);
  },
  onPointer(cb: (inside: boolean) => void): Dispose {
    return onEvent("pointer", cb);
  },
  /** The user went to another of the app's windows (Settings): by the panel, the island folds. */
  onAway(cb: () => void): Dispose {
    return onEvent("away", () => cb());
  },
  /** The corner widget was clicked: the island comes up (on the card, when one waits). */
  openIsland: () => emitTo("island", "open-island"),
  onOpenIsland(cb: () => void): Dispose {
    return onEvent("open-island", () => cb());
  },
  /** The corner widget in a corner, or none. It comes, moves or goes at once. */
  setWidget: (corner: Corner | null) => Bridge.applySettingsPatch({ field: "widget", value: corner }),
  /** Settings was clicked: the island hears `onAway` ("island" is `ISLAND` in app/src/lib.rs). */
  away: () => emitTo("island", "away"),
  onShortcut(cb: (id: string) => void): Dispose {
    return onEvent("shortcut", cb);
  },
  /** The keys bound so far (the binding may have happened before this window loaded). */
  shortcutKeys: () => invoke<Record<string, string>>("shortcut_keys"),
  windowsShortcuts: () => invoke<WindowsShortcuts | null>("windows_shortcut_settings"),
  setWindowsShortcuts: (bindings: Record<string, string>) => invoke<WindowsShortcuts>("set_windows_shortcuts", { bindings }),
  openShortcutSettings: () => invoke<void>("open_shortcut_settings"),
  /** The keys the desktop bound, by shortcut id, to show on the buttons. */
  onShortcutKeys(cb: (keys: Record<string, string>) => void): Dispose {
    return onEvent("shortcut-keys", cb);
  },
  /** Open terminal found nothing to bring forward. */
  onJumpFailed(cb: () => void): Dispose {
    return onEvent("jump-failed", () => cb());
  },
  onOpenChat(cb: () => void): Dispose {
    return onEvent("open-chat", () => cb());
  },
  onOpenNow(cb: () => void): Dispose {
    return onEvent("open-now", () => cb());
  },
};

export interface DictationStatus {
  command?: boolean;
  result?: string | null;
  expires_at?: number | null;
  words?: number | null;
  text?: string | null;
  caption_until?: number | null;
  bands?: number[];
  partial?: string | null;
  app?: string | null;
  terminal?: boolean;
  session?: { agent: string; session_id: string } | null;
  session_name?: string | null;
  sequence: number;
  generation: number;
  phase: "session" | "held" | "pasted" | "listening" | "locked" | "finishing" | "working" | "retrying" | "copied" | "empty" | "cancelled" | "failed" | "commanded" | "answered" | "asked" | "refused" | "unknown";
  error: string | null;
}

export type DictationPermission = "off" | "requesting" | "ready" | "temporary" | "unavailable";

export interface DictationRow {
  id: number; at: number; app: string | null; session: string | null;
  heard: string; text: string; style: string; language: string | null; outputLanguage: DictationOutputLanguage | null;
  secs: number; words: number; fixes: number | null; outcome: string;
  timings: DictationTimings;
}
export interface DictationTimings {
  total_ms: number | null; stt_ms: number | null; pipeline_ms: number | null;
  cleanup_ms: number | null; insert_ms: number | null;
}
export interface DictationTimingDistribution {
  count: number; p50_ms: number | null; p95_ms: number | null;
}
export interface DictationHistory {
  retention: string;
  rows: DictationRow[];
  today: { words: number; secs: number; count: number } | null;
  timing_summary: Record<"total" | "stt" | "pipeline" | "cleanup" | "insert", DictationTimingDistribution>;
}

export type DictationPeriod = "week" | "month" | "all";
export interface DictationStatistics {
  period: DictationPeriod; from: string | null; through: string;
  usage: { words: number; secs: number; count: number; saved_minutes: number | null; wpm: number | null };
  days: { day: string; words: number; count: number }[];
  chart_limited: boolean;
  apps: { app: string | null; words: number }[];
  apps_complete: boolean;
}

export interface DictationDiagnostics {
  system: { host: string | null; device: string | null; rate: number | null; session: string;
    shortcuts: string; keyboard: string; kwin: string; gpu: boolean; vad: boolean };
  counters: { loops: number; retries: number; copied: number };
  timings: DictationHistory["timing_summary"] | null;
}
export interface DictationMicTest {
  id: number; phase: "running" | "done" | "stopped" | "error"; elapsed_ms: number;
  bands: number[]; noise_db: number | null;
  verdict: "ok" | "no-signal" | "noisy" | "clipping" | null;
}

export interface MeetingStatus {
  id: number;
  phase: "recovering" | "idle" | "preparing" | "ready" | "starting" | "recording" | "stopping" | "transcribing" | "cancelling" | "finished" | "cancelled" | "failed" | "unsupported";
  elapsedMs: number; maxSeconds: number;
  microphone: string | null; monitor: string | null; fallback: boolean;
  error: "recovery" | "sources" | "capture" | "model" | "transcription" | null;
  modelId: string | null; language: string | null; hasTranscript: boolean;
  identificationAvailable?: boolean;
  progress?: { track: "microphone" | "system"; completedMs: number; totalMs: number; stage?: "transcription" | "speakers" } | null;
}

export interface MeetingTrack {
  durationMs: number;
  attribution?: "analyzed" | "unavailable" | null;
  segments: { startMs: number; endMs: number; text: string; speaker?: number | null }[];
}

export interface MeetingTranscript {
  id: number;
  microphone: MeetingTrack;
  system: MeetingTrack;
}

export interface MeetingNotes {
  title: string;
  summary: string;
  key_points: string[];
  todos: { text: string; owner: string | null; due: string | null }[];
}
export type MeetingSource = "microphone" | "system";
export interface MeetingEntry { id: string; recorded_ms: number; title: string }
export interface SavedMeeting extends MeetingEntry {
  microphone: { duration_ms: number; segments: { start_ms: number; end_ms: number; text: string; speaker: number | null }[] };
  system: SavedMeeting["microphone"];
  speakers: { source: MeetingSource; id: number; name: string | null }[];
  notes: MeetingNotes | null;
}
export interface MeetingSummaryStatus {
  id: number;
  phase: "idle" | "generating" | "finished" | "cancelled" | "failed";
  error: "cancelled" | "configuration" | "quota" | "timeout" | "provider" | "invalid" | null;
  notes: MeetingNotes | null;
}
