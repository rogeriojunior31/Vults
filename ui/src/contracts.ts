// Shared wire contracts between Rust (`contracts.gen.ts`), `bridge.ts`, and UI surfaces.
// `bridge.ts` imports exclusively from here and `./view.gen` — never from `./surfaces/` or `./island/`.
import type { ChatAccess, ChatProvider } from "./contracts.gen";
import type { GridDay, WeekView, Diff } from "./view.gen";

export type {
  ApiStatus,
  AppSettings,
  ChatAccess,
  ChatProvider,
  ChatWorkLog,
  Corner,
  DictationCommandsKey,
  DictationGestureKey,
  DictationMusic,
  DictationOutputLanguage,
  DictationProcessingKey,
  DictationStyle,
  EventName,
  Flock,
  Cast,
  IslandSpot,
  OpenLinks,
  Presence,
  PriceOverride,
  ProjectPrefs,
  SettingsChange,
  SettingsPatch,
  SteerOutcome,
  Theme,
  ZecaSpeaks,
} from "./contracts.gen";

export interface Activity {
  history: boolean;
  today: string;
  /** Mondays to page through, newest first. */
  weeks: string[];
  week: WeekView;
  previous: WeekView;
  grid: GridDay[];
  dictatedWords: number | null;
}

/** The *GitHub* tab: the user's contribution calendar, only with the GitHub connector on. */
export type GithubGrid =
  | { state: "off" }
  | { state: "ready"; total: number; days: { day: string; count: number; level: number }[] }
  | { state: "error"; message: string };

export interface ScheduleOrigin {
  taskId: number;
  taskName: string;
  schedule: string;
}

export interface RoutineTask {
  id: number;
  name: string;
  profile: string;
  prompt: string;
  folder: string | null;
  schedule: string;
  enabled: boolean;
  fullAccess: boolean;
  cardWaitMin: number;
  species: string | null;
  look: string | null;
  runMode: "new" | "continue";
  nextMs: number | null;
  lastMs: number | null;
  lastOutcome: string | null;
  lastDetail: string | null;
  running: boolean;
}

export interface RoutineSpecialist {
  id: string;
  title: string;
  species: string;
  look: string;
  engine: string;
  access: ChatAccess;
}

export interface RoutineList {
  tasks: RoutineTask[];
  specialists: RoutineSpecialist[];
  switch: boolean;
}

export interface NewRoutine {
  name: string;
  profile: string;
  prompt: string;
  folder: string | null;
  schedule: string;
  cardWaitMin?: number | null;
  species?: string | null;
  look?: string | null;
  runMode?: "new" | "continue";
}

export interface RoutineRun {
  id: number;
  task: number;
  plannedMs: number | null;
  startedMs: number;
  endedMs: number | null;
  outcome: string;
  detail: string | null;
  conversation: number | null;
  profile: string;
}

export interface RoutineAccessPreview {
  diff: string;
  fingerprint: string;
}

export type BranchFailure = {
  commit: string | null;
  /** False when the branch has no Actions runs: its checks come from another service. */
  actions: boolean;
  jobs: {
    workflow: string; name: string; steps: string[];
    errors: { message: string; path: string | null; line: number | null }[];
    /** With no error marked by GitHub: the log's error lines and what led to them. */
    excerpt?: string | null;
  }[];
};

export type LatestRelease = {
  tag: string | null; name: string | null; author: string | null; notes: string; cut: boolean;
  assets: { name: string; size: number | null; downloads: number | null }[]; moreAssets: number;
} | null;

export type PrFile = {
  path: string; previous: string | null; status: string; additions: number; deletions: number;
  patch: string | null; patchOmitted: boolean;
};

export type FilePage = { files: PrFile[]; next: number | null };

/** A comment on a line of the diff, drafted here and sent with the review (C9). */
export type LineComment = { path: string; line: number; side: "LEFT" | "RIGHT"; body: string };

type ItemText = { text: string; cut: boolean };
type ItemLabel = { name: string; color: string | null };
type ItemRef = { number: number; title: string; url: string; state: string | null; repository: string };

export type TimelineEvent = {
  kind: string; at: string; actor: string | null;
  body?: ItemText; state?: string | null; label?: ItemLabel; who?: string | null;
  from?: string; to?: string; source?: ItemRef; oid?: string; headline?: string;
};

export type ItemDetail = {
  kind: "issue" | "pr"; repository: string; number: number; title: string; url: string;
  state: string; draft: boolean; author: string | null; createdAt: string | null; updatedAt: string | null;
  body: ItemText; labels: ItemLabel[]; assignees: string[]; reactions: { content: string; count: number }[];
  linked: ItemRef[]; timeline: { total: number; events: TimelineEvent[]; older: string | null };
  pr?: {
    base: string; head: string; headOid: string | null; additions: number; deletions: number; changedFiles: number;
    reviewDecision: string | null; threadsTotal: number;
    threads: { id?: string | null; path: string; line: number | null; resolved: boolean; outdated: boolean; more: number;
      comments: { actor: string | null; at: string; body: ItemText; url: string }[] }[];
  } | null;
};

/** An issue action the Nest proposes (C4, C5); the app reads GitHub before anything is written. */
export type IssueAct =
  | { operation: "comment"; repository: string; number: number; body: string }
  | { operation: "close" | "reopen"; repository: string; number: number }
  | { operation: "add_labels" | "remove_labels"; repository: string; number: number; labels: string[] }
  | { operation: "set_assignees"; repository: string; number: number; assignees: string[] };

export type ReviewEvent = "COMMENT" | "APPROVE" | "REQUEST_CHANGES";
export type MergeMethod = "squash" | "merge" | "rebase";
export type PrAct =
  | { operation: "ready" | "draft"; repository: string; number: number }
  | { operation: "merge"; repository: string; number: number; head_sha: string; method: MergeMethod };

export type BranchPr = { number: number; title: string; url: string | null; draft: boolean; base: string | null; checks: "passing" | "failing" | "pending" | null };
export type BranchState = { base: string | null; pushed: boolean; pr: BranchPr | null };
export type CreatePr = { operation: "create"; repository: string; base: string; head: string; title: string; body: string; draft: boolean };

export type IssueQuery = {
  involvement: "owned" | "involves" | "assigned" | "author" | "mentions";
  state: "open" | "closed" | "all";
  sort: "updated" | "created";
  words: string;
};

export type IssueRow = {
  repository: string; number: number; title: string; url: string; state: string;
  author: string | null; createdAt: string | null; updatedAt: string | null;
  labels: { name: string; color: string | null }[]; comments: number;
};

export type IssuePage = { total: number; items: IssueRow[]; next: string | null };

/** `ahead`: commits on the branch its upstream lacks; null with no upstream. */
export type Workspace = { name: string; github: string | null; branch: string | null; worktree: boolean; root: string; ahead?: number | null; /** The WSL distro the folder is in; none on this computer. */ distro?: string | null };
export type WorktreeRow = { path: string; branch: string | null; current: boolean; changes: number | null };

export type EditorFound = { id: string; name: string };

export type UsageCostSource = "reported" | "priced" | "unpriced";
export type UsageHour = {
  hour: number; provider: string; model: string;
  input: number; cacheRead: number; cacheWrite5m: number; cacheWrite1h: number; output: number; reasoning: number;
  replies: number;
  cost: { input: number; cacheRead: number; cacheWrite: number; output: number; savings: number; source: UsageCostSource };
  /** Where it was spent: `local`, or `wsl:<distro>`. One model's hour on two machines is two rows;
   *  every total here adds them up. */
  machine?: string;
};
/** What the backend answers: the hours, and from when this computer keeps them (epoch ms). */
export type LocalUsage = { hours: UsageHour[]; keptFromMs: number };

/** A conversation stopped at its engine's usage limit (T7): the reset, if the engine said, and
 *  whether a resume waits for it. */
export type ResumeView = { conversation: number; at: number | null; waiting: boolean; gone?: boolean };

/** Which conversation owner a command, state slot, or snapshot belongs to (`ARCH-4`). */
export type ActorId = { kind: "zeca" } | { kind: "specialist"; profile: string };

export type ChatAnswer = "allow" | "deny" | "always" | "accept-edits";
/** A specialist a message in Zeca's chat can start with (`@Reviewer …`), and how its run ended. */
export type Addressee = { id: string; title: string; about: string; builtIn: boolean };
/** A message addressed to a specialist as Zeca's conversation keeps it (a line of kind `addressed`). */
export type AddressedLine = { name: string; asked: string; state: "answered" | "stopped" | "failed"; text: string };
export type Addressed =
  | { kind: "answered"; text: string; conversation: number | null }
  | { kind: "stopped"; conversation: number | null }
  | { kind: "failed"; message: string; conversation: number | null };
export type ChatMention = { token: string; target: { kind: "session"; agent: string; id: string } | { kind: "project"; cwd: string } };
export type ChatQueued = { text: string; files: string[]; mentions: ChatMention[]; plan_mode?: boolean };
export type ChatDraft = { generation?: number; text: string; files: string[]; folder: string | null; provider: ChatProvider | null; mentions?: ChatMention[]; plan_mode?: boolean; queued?: ChatQueued[] };
export type AgentDefaults =
  | { executor: "claude" | "codex" | "antigravity" | "grok"; model: string | null; effort: string | null }
  | { executor: "api"; provider: string; model: string | null };
export type ChatActivityEvent =
  | { type: "reasoning"; text: string }
  | { type: "start"; id: string; tool: string; detail: string }
  | { type: "end"; id: string; ok: boolean }
  | { type: "output"; id: string; text: string }
  | { type: "diff"; id: string; diff: string }
  | { type: "decision"; tool: string; target: string; answer: string; by: string }
  | { type: "plan"; steps: { text: string; status: string }[] };
export type ChatActivity = {
  reasoning: string;
  tools: { id: string; tool: string; detail: string; ok: boolean | null; output?: string; diff?: string }[];
  decisions: { tool: string; target: string; answer: string; by: string }[];
  truncated: boolean;
  plan?: { text: string; status: string }[];
};
export type WaitingView = {
  id: string;
  tool: string;
  target: string;
  outside: string | null;
  fetches?: boolean;
  description?: string | null;
  full?: string | null;
  plan?: string | null;
  added?: number;
  removed?: number;
  always?: boolean;
  questions?: { question: string; options: string[] }[];
};
export type SpecialistProfileView = { title: string; revision: number; species: string; look: string };
export type TurnCheckpointView = {
  turnIndex: number;
  beforeRef: string | null;
  afterRef: string | null;
  createdMs: number;
};

export type RestoreSafety =
  | { kind: "conversationOnly"; reason: string }
  | { kind: "conversationAndFiles" };

/** A path the restore changes that has no text diff. */
export type SkippedPath = {
  path: string;
  reason: "binary" | "tooLarge" | "symlink" | "folder" | "notShown";
  stamp: string;
};

export type RewindPreview = {
  safety: RestoreSafety;
  engineCanRollback: boolean;
  diff: Diff | null;
  /** Paths the restore changes without a text diff; the seen mark covers them too. */
  skipped: SkippedPath[];
  mark: string | null;
  checkpointRef: string | null;
  /** The files from right before the last file rewind are saved and can be put back. */
  undoAvailable: boolean;
};

export type ConversationSnapshot = {
  actor: ActorId;
  seq: number;
  generation: number;
  current: number | null;
  busy: boolean;
  tools: boolean;
  started: boolean;
  partial: string;
  activity: ChatActivity;
  waiting: WaitingView[];
  draft: ChatDraft;
  choice: AgentDefaults | null;
  profile: SpecialistProfileView | null;
};
