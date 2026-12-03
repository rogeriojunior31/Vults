// The chat panel: Zeca on the left (his perch comes in from the island), the conversation on the
// right. Its DOM is built once and updated in place, so the input keeps its focus and text while
// session views re-render the island around it, and a streaming reply only touches its own
// message. No Tauri here: the backend comes in.
import { applyActivity, emptyActivity, readActivity } from "./chat-activity";
import { brandMark } from "../brands";
import type { AgentGithubGrant, AgentSnapshotGrant, SpecialistFiles, AgentDefaults, AgentProfileState, AgentProvider, ChatActivity, ChatActivityEvent } from "../bridge";
import { Clock } from "../clock";
import type { ChatDraft, ChatMention, UsageWindow, SessionView, ChatView } from "../bridge";
import { NAME_BY_KIND } from "../agents";
import { sameSession } from "../session-key";
import { dress } from "../character/looks";
import { speciesSet } from "../character/flock";
import { drawFrame, type SpriteSet } from "../character/sprites";
import { ZECA } from "../character/zeca";
import type { AgentKind, ApiStatus, ChatAccess, ChatEngines, ChatAnswer, ChatDelta, ChatPick, ChatProvider, ChatSync, ConversationView, ModelChoice, OpenedConversation, WorktreePlan } from "../bridge";
import { el } from "../dom";
import { Sound } from "../sound";
import { icon } from "./icons";
import { clickOnly, refuseAllowKey } from "./allow-key";
import { renderFull } from "./markdown";
import { copyTextButton } from "../clipboard";
import { HIDDEN_MODELS_KEY, readHiddenModels } from "../model-prefs";
import { locale, t, tk } from "../i18n";
import { failure } from "../errors";
import { distroOf } from "../distro-folder";
import { SHARED_CHECKOUT } from "../worktree";
import { pace, paceLabel, tokens, usageLabel, usageLevel, usageWindowLabel } from "../cost";

const GITHUB_CONTROL_EFFECT: Record<string, string> = {
  "github_pull_request_merge": tk("Merge the exact commit below using the selected method and all branch rules. A required merge queue is not a completed merge. Keep the branch."),
  "github_pull_request_delete_branch": tk("Delete only the unchanged branch of the merged pull request below. This is a separate action from merging."),
  "github_actions_rerun_failed": tk("Rerun all failed jobs and their dependent jobs for the exact attempt and commit below. This may consume Actions minutes."),
  "github_actions_rerun_run": tk("Rerun the entire workflow, including jobs that already passed, for the exact attempt and commit below. This may consume Actions minutes."),
  "github_actions_rerun_job": tk("Rerun the selected failed job and its dependent jobs for the exact attempt and commit below. This may consume Actions minutes."),
  "github_actions_cancel": tk("Request cancellation of the exact active run attempt and commit below. Acceptance does not mean cancellation has completed."),

  "github_pull_request_create": tk("Create the pull request shown below. Check its draft choice, branches and commits before allowing."),
  "github_pull_request_edit": tk("Change the pull request fields shown below. The current refs and commits will be checked again."),
  "github_pull_request_ready": tk("Mark this draft ready for review. GitHub may request reviews from code owners."),
  "github_pull_request_draft": tk("Convert this pull request to a draft. It cannot be merged until it is marked ready again."),
  "github_pull_request_request_reviewers": tk("Request reviews from the exact people and teams shown below. GitHub will notify them."),
  "github_pull_request_review_comment": tk("Publish this comment review and its inline comments on the exact commit shown below."),
  "github_pull_request_review_approve": tk("Publish this approval review and its inline comments on the exact commit shown below."),
  "github_pull_request_review_request_changes": tk("Publish this request for changes and its inline comments on the exact commit shown below."),
};

/** A conversation stopped at its engine's usage limit (T7): the reset, if the engine said, and
 *  whether a resume waits for it. */
export type ResumeView = { conversation: number; at: number | null; waiting: boolean; gone?: boolean };

type ChatReset = { provider: ChatProvider; generation: number } & Pick<OpenedConversation, "profileTitle" | "profileRevision" | "profileSpecies" | "profileLook">;

export interface ChatBackend {
  setSpecialistChoice?: (choice: AgentDefaults | null, generation?: number) => Promise<{generation:number;choice?:AgentDefaults|null}>;
  draft?: () => Promise<ChatDraft>;
  prepareZeca?: (generation?: number) => Promise<void>;
  current?: () => Promise<OpenedConversation | null>;
  saveDraft?: (draft: ChatDraft, generation?: number) => Promise<void>;
  /** Takes the next queued message out of the saved draft; only the window that gets it sends it. */
  takeQueued?: (generation?: number) => Promise<{ text: string; files: string[]; mentions: ChatMention[] } | null>;
  send(text: string, files: string[], folder: string | null, mentions?: ChatMention[], generation?: number): Promise<void>;
  decide(id: string, answer: ChatAnswer): void | Promise<void>;
  /** Stops the turn running now. */
  stop(): void | Promise<void>;
  /** Sends a message into the reply running now (X7): true when the engine took it. */
  steer?(text: string, generation?: number): Promise<boolean>;
  reset(provider: ChatProvider | null, generation?: number): Promise<ChatProvider | ChatReset>;
  /** The models the provider's CLI offers. */
  /** The models `provider`'s CLI offers on the machine `folder` is on (a WSL distro's CLI for a folder inside it). */
  models(provider: ChatProvider, folder?: string | null): Promise<ModelChoice[]>;
  /** The model and effort a new conversation in `folder` (null: the chat's own) starts with, by engine. */
  pick(folder: string | null): Promise<Record<string, ChatPick>>;
  setPick(folder: string | null, provider: ChatProvider, pick: ChatPick): Promise<void>;
  /** *Resume when it resets* (T7, a Lab): the shown conversation's offer, null with none. */
  resumeState?(): Promise<ResumeView | null>;
  /** Waits for the reset, then sends continue once in this conversation; only a click calls it. */
  resumeWait?(): Promise<ResumeView>;
  resumeCancel?(): Promise<void>;
  /** The engine a new conversation in `folder` starts with, from its project's defaults; null for none. */
  projectEngine?(folder: string): Promise<ChatProvider | null>;
  /** The saved conversations, the latest used first. */
  conversations(): Promise<ConversationView[]>;
  /** Goes on with a saved conversation. */
  open(id: number, generation?: number): Promise<OpenedConversation>;
  /** Another engine takes this conversation over, with what was said so far. */
  switchEngine?(provider: ChatProvider, generation?: number): Promise<OpenedConversation>;
  /** *Fork from this reply* (T4): a new conversation with the first `keep` messages of this one. */
  fork?(keep: number, generation?: number): Promise<OpenedConversation>;
  /** *Continue in a new conversation* (section 4, step 5): same folder and engine, its first turn
   *  carrying what was said in this one; nothing is sent until the user sends. */
  continueNew?(generation?: number): Promise<OpenedConversation>;
  rename(id: number, title: string): Promise<void>;
  /** Deletes one; true when the chat was in it (and now starts a new one). */
  remove(id: number): Promise<boolean | (ChatReset & { current: boolean })>;
  /** Pins or unpins one, archives it or brings it back (T2); null leaves that as it is. */
  mark?(id: number, pinned: boolean | null, archived: boolean | null): Promise<void>;
  keyboard(on: boolean, exclusive?: boolean): void;
  /** Speech to text; absent while no engine is set up, and then there is no mic button. */
  voice?: VoiceBackend;
  /** Opens the conversation in the Nest; absent in the Nest itself. */
  openNest?: () => void;
  /** Opens the existing Flock without answering or starting anything. */
  openFlock?: () => void;
  /** The paperclip: the system's file chooser, titled in the user's language; what it picks comes
   *  back as a drop does. */
  pickFiles?: (title: string) => void;
  chooseFiles?: (title: string, generation?: number) => Promise<SpecialistFiles>;
  /** `/remember` and `/forget` (M6): what the memory says back, or null for any other text. */
  memory?: (text: string, folder: string | null, generation?: number) => Promise<MemorySaid | null>;
  /** `/continue` (W7): words for a stopped session in the folder, or null for any other text. */
  handoff?: (text: string, folder: string | null, generation?: number) => Promise<MemorySaid | null>;
  /** Who answers the chat's cards (ADR 0002); the app takes only less access from here. */
  setAccess?: (access: ChatAccess) => Promise<void>;
  /** Settings' Chat page, where more access is given. */
  openSettings?: () => void;
  /** Where the chat works: the system's folder chooser, a typed path checked, the recent ones. */
  pickFolder?: (title: string) => Promise<string | null>;
  checkFolder?: (path: string) => Promise<string>;
  recentFolders?: () => Promise<string[]>;
  /** *In a new worktree* (section 4, step 8): where one of the folder's repository would go, then
   *  made on the user's click; its folder. */
  worktreePlan?: (folder: string) => Promise<WorktreePlan>;
  worktreeAdd?: (folder: string, path: string, branch: string) => Promise<string>;
  /** Claude Code's skills for this folder, read locally. */
  skills?: (folder: string | null) => Promise<{ name: string; about: string }[]>;
  /** A no with the user's own words, for the card waiting: why not, or what they chose. */
  reply?: (id: string, text: string) => Promise<void>;
  /** Writes something pasted (an image, long text) to the inbox; its copy's path. */
  paste?: (name: string, bytes: number[]) => Promise<string>;
  /** Files and folders of the conversation's folder matching `query`, by relative path. */
  paths?: (folder: string | null, query: string) => Promise<{ path: string; dir: boolean }[]>;
  /** Opens a terminal running the engine's own sign-in, on the machine `folder` is on. */
  signIn?: (provider: ChatProvider, folder?: string | null) => Promise<void>;
  /** The environment new conversations start in: the user's own setup, or a clean one. */
  setNative?: (on: boolean) => Promise<void>;
  /** Whether each CLI engine is installed and signed in on the machine `folder` is on, for the engine menu. */
  engines?: (folder?: string | null) => Promise<ChatEngines>;
}

/** The first line of a continued conversation: the one it continues, by id and title then. */
function continuedLink(text: string): { id: number; title: string } | undefined {
  try {
    const link = JSON.parse(text) as { id?: unknown; title?: unknown };
    return typeof link.id === "number" && typeof link.title === "string" ? { id: link.id, title: link.title } : undefined;
  } catch {
    return undefined;
  }
}

/** Every sentence a `/remember` or `/forget` may say back (app/src/memory.rs). */
const MEMORY_SAID = new Set([
  tk("Turn on Zeca's memory in Settings, Chat & voice, first."),
  tk("Say what to remember: /remember followed by the fact."),
  tk("This conversation is not in a repository."),
  tk("Remembered."),
  tk("Remembered for the project:"),
  tk("Not remembered:"),
  tk("Say what to forget: /forget followed by words of the fact."),
  tk("Nothing is remembered yet."),
  tk("Not forgotten:"),
  tk("Nothing remembered holds that."),
  tk("Forgotten."),
  tk("More than one fact holds that; say more:"),
  // `/continue` (app/src/handoff.rs, continuation.rs).
  tk("No session in this folder stopped in the last ten minutes."),
  tk("That session is still open in its terminal: tell it there."),
  tk("Vults can't tell whether that session is still open: tell it in its terminal."),
  tk("That session can't be continued from here."),
  tk("On Windows, Vults can't continue a Claude Code session: it runs one only in Claude Code's sandbox, which Windows lacks. Tell it in its terminal."),
  tk("Another session is being continued: wait for it, or /continue stop."),
  tk("Today's budget is spent: Vults starts no new session until tomorrow."),
  tk("Continuing this session; it shows in the flock:"),
  tk("Stopped."),
  tk("No session is being continued."),
  tk("Say what to tell it: /continue followed by your words."),
  tk("This conversation has no folder: pick one first."),
  tk("That session couldn't be resumed:"),
  tk("It is still starting: try again in a moment."),
  tk("This conversation's folder is in a WSL distro that cannot be reached now. Turn the distro on in Settings → Machines, then try again."),
]);

/** Every reason the app gives for not waiting on a limit's reset (app/src/resume.rs). */
const RESUME_SAID = new Set([
  tk("Turn on Resume after a usage limit in Settings, Labs."),
  tk("This conversation has no limit to wait for."),
  tk("The engine did not say when its limit resets, so Vults cannot wait for it."),
  tk("That limit has reset already: send your message now."),
  tk("The chat's resume belongs to the island or the Nest."),
]);

const REFERENCE_ERRORS = new Set([
  tk("That folder doesn't exist."),
  tk("That folder no longer exists. Choose another one."),
  tk("This Codex conversation belongs to another login or its local runtime is missing. Start a new conversation."),
  tk("Sign in to Codex with ChatGPT in your terminal, then try again."),
  tk("Could not use the Codex subscription in the isolated runtime. Sign in again in your terminal."),
  tk("The managed Codex runtime contains external configuration."),
  tk("A clean Codex runs on this computer only."),

  tk("That conversation is gone."),
  tk("That conversation belongs to another profile."),
  tk("Chat is busy."),
  tk("Attach at most 16 files and 20 MB in total."),
  tk("An attachment is unavailable. Remove it and choose the file again."),
  tk("Only files selected through Vults can be attached. Choose the file again."),
  tk("Choose each attachment only once."),
  tk("A file chooser is already open."),
  tk("Could not choose files. Your draft stays here."),
  tk("This agent is archived. Restore it before sending a new message."),
  tk("The selected executor is saved but is not available for new specialist conversations yet."),
  tk("The saved effort is not supported by this model."),
  tk("API specialists cannot access projects. Start a new conversation to clear the project."),
  tk("That project is unavailable."),
  tk("The conversation project changed. Start a new conversation to choose another project."),
  tk("Choose a model in this agent's conversation defaults."),
  tk("Specialist conversations do not accept voice commands or flock mentions."),
  tk("This action belongs to Zeca's conversation. Open Zeca before trying again."),
  tk("The conversation changed before sending. Review your draft and try again."),
  tk("Chat references are invalid or too large."),
  tk("A referenced session or project is no longer in the flock. Remove its reference and choose again."),
  tk("Choose flock references from the @ suggestions again before sending."),
  tk("Could not prepare the chat's flock references. Try again."),
]);

/** What a `/remember` or `/forget` says back: an English sentence to translate, and the memory's
 * own detail (why it refused, the facts to choose from). */
export interface MemorySaid {
  said: string;
  detail: string | null;
}

/** Where a chat panel lives: the island or the Nest. Both answer its cards (ADR 0006). */
export interface ChatPanelOptions {
  /** The window's label, to tell its own actions from the other window's. */
  window: "island" | "nest";
  specialist?: { github?: AgentGithubGrant; snapshots?: Record<string, AgentSnapshotGrant>; name: string; builtIn?: boolean; revision: number; latestRevision?: number; state?: AgentProfileState; choice?: AgentDefaults | null; providers?: AgentProvider[]; species: string; look: string };
  /** How a reply is drawn: the island's light Markdown, or the Nest's full one. */
  render?: (text: string) => DocumentFragment;
}

export interface VoiceBackend {
  /** Starts recording; levels come back through `ChatPanel.voiceLevel`. `tap`: started by a click,
   *  so `ChatPanel.voiceSilence` comes when the user stops talking (if the app can tell). */
  start(tap: boolean, generation?: number): Promise<void>;
  /** Stops recording and resolves with the transcript. */
  stop(): Promise<string>;
  /** Drops the recording. */
  cancel(): void;
}

type Voice = "off" | "listening" | "transcribing";
/** Bars in the waveform: the last levels, newest on the right. */
const WAVE_BARS = 32;
/** Bars beside the words heard so far. */
const WAVE_BARS_HEARD = 10;

/** A folder the chat could work in: the project of a session on the wire. */
export interface Folder {
  cwd: string;
  project: string;
}

/** A file the island would not take, and why. */
export interface Refused {
  name: string;
  reason: "folder" | "too-big" | "unreadable";
}

type Ask = {
  who: "ask";
  id: string;
  tool: string;
  target: string;
  description: string | null;
  full: string | null;
  added: number;
  removed: number;
  always: boolean;
  /** The conversation read content from outside (through this tool) before this card. */
  outside: string | null;
  /** This very call reads content from outside: its own card warns before it runs (Z8). */
  fetches?: boolean;
  answer?: ChatAnswer;
  cancelled?: boolean;
  /** The agent's questions (AskUserQuestion), the options picked so far, and the words sent back. */
  questions?: { question: string; options: string[] }[];
  picks?: string[];
  replied?: string;
};

/** A turn's activity; `took` is how long the turn ran, when this window saw it run. */
type ActivityMessage = { who: "activity"; data: ChatActivity; ended: boolean; took?: number };

type ToolNode = { node: HTMLDetailsElement; status: HTMLElement; detail: HTMLElement; output: HTMLElement; diff: HTMLElement; counts: HTMLElement; target: HTMLElement; kids: HTMLElement; shown: string | undefined };

/** A tool's argument as one short line, for its row and the status line. */
function brief(detail: string, max = 72): string {
  const line = detail.trim().split("\n")[0] ?? "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/** A duration as the chat says it: seconds, then minutes and seconds. */
function duration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? t("{seconds} s", { seconds: s }) : t("{minutes} min {seconds} s", { minutes: Math.floor(s / 60), seconds: s % 60 });
}

/** What a running tool is doing, as the status line says it. */
function doing(tool: string, detail: string): string {
  const what = brief(detail, 56);
  const name = tool.replace(/^mcp__[^_]+__/, "");
  if (!what) return t("Using {tool}…", { tool: name });
  if (/^(Agent|Task|spawn_agent|delegate_task)$/i.test(tool)) return t("Delegating: {what}…", { what });
  if (tool === "Background") return t("In the background: {what}…", { what });
  if (/^(Bash|shell|exec|execute|run_shell_command|commandExecution)$/i.test(tool)) return t("Running {what}…", { what });
  if (/^(Edit|MultiEdit|Write|NotebookEdit|apply_patch|edit|write_file|replace)$/i.test(tool)) return t("Editing {what}…", { what: shortName(what) });
  if (/^(Read|read_file|view|cat)$/i.test(tool)) return t("Reading {what}…", { what: shortName(what) });
  if (/^(Grep|Glob|search|grep|glob|web_search|WebSearch|find)$/i.test(tool)) return t("Searching for {what}…", { what });
  return t("Using {tool}…", { tool: name });
}

/** When a message was said: the time today, the day and time before; its whole date on hover. */
function stamp(at: number | undefined): HTMLElement | null {
  if (!at) return null;
  const when = new Date(at);
  const today = new Date().toDateString() === when.toDateString();
  const time = el("time", { class: "msg-time", text: today
    ? when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : when.toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) });
  time.setAttribute("datetime", when.toISOString());
  time.title = when.toLocaleString();
  return time;
}

/** A diff's lines, colored: added, removed, a file or hunk header, context. */
function diffNode(diff: string): { node: HTMLElement; added: number; removed: number } {
  let added = 0, removed = 0;
  const lines = diff.split("\n").map(line => {
    const kind = line.startsWith("@@") ? "hunk" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "ctx";
    if (kind === "add") added++;
    if (kind === "del") removed++;
    return el("span", { class: `d-line d-${kind}`, text: kind === "hunk" ? line.replace(/^@@\s?/, "") : line || " " });
  });
  return { node: el("div", { class: "diff-lines" }, ...lines), added, removed };
}

type Message =
  | ActivityMessage
  | { who: "you"; text: string; files: string[]; mentions?: ChatMention[]; at?: number }
  | { who: "zeca"; text: string; error?: boolean; retry?: boolean; at?: number }
  /** `worktree`: the folder a *Continue in a new worktree* beside the note starts from. */
  | { who: "note"; text: string; worktree?: string; continues?: { id: number; title: string } }
  | Ask;

/** Every effort the CLIs share, as the picker names them. */
/** How a CLI engine stands, as its menu row says it. */
/** The agents the flock draws by name; any other ACP agent is drawn as "other". */
const AGENT_KINDS = ["claude", "codex", "opencode", "qwen", "copilot"] as const;

/** The ACP agents whose own sign-in the engine menu opens, and the command it runs. */
const ACP_SIGN_IN: Partial<Record<string, string>> = { "acp:antigravity": "agy acp --login", "acp:opencode": "opencode auth login" };

const ENGINE_STATE = { "signed-in": tk("Signed in"), installed: tk("Installed"), missing: tk("Not installed") } as const;

const EFFORTS: Record<string, string> = {
  low: tk("Low"),
  medium: tk("Medium"),
  high: tk("High"),
  xhigh: tk("Extra high"),
  max: tk("Max"),
};

/** The model and effort a pick runs: what it names, else what its CLI runs by default (the app
 * sends that, so the picker never shows a vague "default"). */
function running(pick: ChatPick, models: ModelChoice[]): { model: ModelChoice | null; id: string | null; effort: string | null } {
  const model = (pick.model ? models.find((m) => m.id === pick.model) : models.find((m) => m.default)) ?? null;
  return { model, id: pick.model ?? model?.id ?? null, effort: pick.effort ?? model?.defaultEffort ?? null };
}

/** Who answers the chat's cards, from the least access to the most (ADR 0002). */
const ACCESS: { id: ChatAccess; label: string; about: string }[] = [
  { id: "ask", label: tk("Asks first"), about: tk("A card before every command or edit.") },
  { id: "policies", label: tk("Your policies"), about: tk("Your accepted policies answer what they cover; the rest asks.") },
  { id: "full", label: tk("Full access"), about: tk("Everything runs without a card. Only what a policy of yours denies is refused.") },
];

/** How long Zeca takes to swallow a dropped file. */
const SWALLOW_MS = 1500;
/** How long a vulture takes to carry a dropped file across the drop zone. */
const CARRY_MS = 1300;
/** Ways to start, offered while the conversation is empty. */
const SUGGESTIONS = [
  tk("What is this project?"),
  tk("What changed recently?"),
  tk("Explain the last error"),
];
/** The input grows up to this many lines, then scrolls. */
const MAX_INPUT_LINES = 6;
/** Pasted text this long or longer goes in as a file rather than into the draft. */
const LONG_PASTE = 32 * 1024;
/** A streamed reply repaints at most this often. */
const STREAM_MS = 80;
/** A turn shows how long it has run once it takes longer than this. */
const SHOW_ELAPSED_MS = 3000;
/** Closer than this to the end of the log counts as reading the end: new text keeps it in view. */
const FOLLOW_PX = 28;
/** Quick's transcript height when it opens, and while a footer menu is open (CSS px). */
const QUICK_REST = 200;
/** Rows a markdown table shows in Quick before handing the rest to the Room. */
const QUICK_TABLE_ROWS = 6;
/** A model's provider when its label reads "provider/Name" (OpenCode's), else null. */
const modelGroup = (label: string): string | null => /^[\w.-]+\/./.test(label) ? label.slice(0, label.indexOf("/")) : null;
/** A model's label without its provider prefix. */
const modelName = (label: string): string => modelGroup(label) === null ? label : label.slice(label.indexOf("/") + 1);
/** Models the picker lists before *More models*. */
const PICKER_FIRST = 6;
const QUICK_MENU_ROOM = 330;
const SCROLL_COOLDOWN_MS = 150;
const REFUSED: Record<Refused["reason"], (name: string) => string> = {
  folder: (n) => t("{name} is a folder. Drop the files inside it instead.", { name: n }),
  "too-big": (n) => t("{name} is over 20 MB, too big to read whole.", { name: n }),
  unreadable: (n) => t("{name} couldn't be read.", { name: n }),
};

const FAVORITES_KEY = "vults.chat.favorite-models";

function readFavorites(): Set<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((x): x is string => typeof x === "string").slice(0, 100) : []);
  } catch {
    return new Set();
  }
}

function saveFavorites(favorites: Set<string>): void {
  try { localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites])); } catch { /* private mode: kept for this window */ }
}

/** The chat's own commands, for the `/` menu: what each does, in a few words. */
const COMMANDS: { name: string; about: string }[] = [
  { name: "remember", about: tk("Zeca keeps a fact in his memory") },
  { name: "forget", about: tk("Zeca drops a fact from his memory") },
  { name: "continue", about: tk("Go on with a session that stopped in this folder") },
  { name: "new", about: tk("Start a new conversation") },
];

/** What a permission asks for, in a few words. */
function asks(tool: string, name?: string): string {
  if (name) return t("{name} requests {tool}", { name, tool });
  if (tool === "Bash") return t("Zeca wants to run");
  if (tool === "Edit" || tool === "Write" || tool === "MultiEdit")
    return t("Zeca wants to change");
  return t("Zeca wants to use {tool}", { tool });
}

const folderName = (cwd: string) =>
  cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd;

let chatNumber = 0;

export class ChatPanel {
  private readonly menuId = `chat-menu-${++chatNumber}`;
  private draftEdited = false;
  private draftSaved: Promise<void> = Promise.resolve();
  private restored = false;
  private restoring: Promise<void> | null = null;
  private conversationVersion = 0;
  private sourceVersion = 0;
  private generation: number | undefined;
  private liveEnded = false;

  /** Failed reads stay retryable; never write over a draft the surface could not read. */
  restore(): Promise<void> {
    if (this.restored || !this.backend.draft) return Promise.resolve();
    if (!this.restoring) {
      const version = this.conversationVersion;
      const source = this.sourceVersion;
      this.restoring = Promise.all([this.backend.current?.(), this.backend.draft()]).then(([current, draft]) => {
        if (source === this.sourceVersion) {
          if (current && current.generation !== draft.generation) throw tk("The conversation changed before sending. Review your draft and try again.");
          this.generation = draft.generation;
        }
        // Live events or an opened/reset conversation outrank the startup snapshot.
        if (current && source === this.sourceVersion) this.load(current, false, version !== this.conversationVersion);
        this.restoreDraft(draft, true);
        this.restored = true;
      }).catch((error: unknown) => {
        this.restoring = null;
        throw error;
      });
    }
    return this.restoring;
  }

  /** Save before a native window transition; serial writes keep fast typing in order. */
  flushDraft(): Promise<void> {
    if (!this.restored && this.backend.draft) return this.restore().then(() => this.flushDraft());
    this.draftEdited = true;
    this.mentions = this.mentions.filter(m => this.input.value.includes(m.token));
    const draft = { text: this.input.value, files: [...this.files], folder: this.folder, provider: this.provider, ...(this.mentions.length ? { mentions: [...this.mentions] } : {}), ...(this.queued.length ? { queued: this.queued.map(q => ({ ...q, files: [...q.files], mentions: [...q.mentions] })) } : {}) };
    const generation = this.generation;
    this.draftSaved = this.draftSaved.catch(() => {}).then(() => this.backend.saveDraft?.(draft, generation));
    return this.draftSaved;
  }

  private keepDraft(): void {
    this.draftEdited = true;
    void this.flushDraft().catch(() => {});
  }

  restoreDraft(draft: ChatDraft, initial = false): void {
    // A late startup read must not replace typing or a newer sync event.
    if (initial && this.draftEdited) return;
    this.draftEdited = true;
    this.input.value = draft.text;
    this.mentions = (draft.mentions ?? []).filter(m => draft.text.includes(m.token));
    this.closeMentions();
    this.files = [...draft.files];
    if (!this.started && (draft.text || draft.files.length || draft.folder)) {
      this.folder = draft.folder;
      this.picked = true;
    }
    if (!this.started && draft.provider) this.provider = draft.provider;
    // The queue comes with the draft: what was written mid-turn survives leaving and the other window.
    this.queued = (draft.queued ?? []).map(q => ({ text: q.text, files: [...q.files], mentions: [...(q.mentions ?? [])] }));
    this.paintQueue();
    this.grow();
    this.paint();
    this.changed();
  }
  readonly element = el("section", { class: "chat" });
  /** The island moves its perch here; the Nest keeps its own scene in the same slot. */
  readonly perchSlot = el("div", { class: "chat-perch" });
  private readonly greeting = el("h2", { class: "chat-greeting" });
  private readonly profileNotice = el("p", { class: "chat-profile-notice" });
  private readonly caption = el("p", { class: "chat-caption" });
  /** The empty chat's engine not ready: what to do, with its own sign-in a click away. */
  private readonly setupNotice = el("div", { class: "chat-setup-notice" });
  private readonly intro = el("div", { class: "chat-intro" }, this.greeting, this.caption, this.setupNotice);
  private readonly suggestions = el("div", { class: "suggestions" });
  private readonly replySuggestions = el("div", { class: "reply-chips" });
  private readonly apiNotice = el("p");
  private offers: ChatView | null = null;
  private open = false;
  private provider: ChatProvider = "claude";
  /** The API chat: offered only while it can be used (a key saved, or a local model). */
  private api: ApiStatus = { ready: false, label: t("API") };
  /** How each CLI engine stands, asked each time the menu opens; none until it answers. */
  private engines: ChatEngines | null = null;
  private enginesAsked = 0;
  /** The machine the engines and models in hand were read for: a distro's name, or "" for this computer. */
  private enginesMachine = "";
  private messages: Message[] = [];
  private selectedAsk: string | null = null;
  private approvalQueueKey = "";
  private askNodes = new WeakMap<Ask, HTMLElement>();
  private readonly activityNodes = new WeakMap<ActivityMessage, { node: HTMLDetailsElement; summary: HTMLElement; reasoning: HTMLElement; tools: HTMLElement; decisions: HTMLElement; warning: HTMLElement; plan: HTMLElement; toolNodes: Map<string, ToolNode> }>();
  /** Each message's node, kept while what it shows stays the same: a repaint rebuilds none of them. */
  private rendered = new WeakMap<Message, { key: string; node: HTMLElement }>();
  /** Where a new conversation asked for from outside (a project's *Chat here*) works. */
  private pendingPlace: string | null = null;
  /** The folders the chat last worked in, read when the place menu opens. */
  private recentFolders: string[] = [];
  /** Claude Code's skills, for the `/` menu while the conversation uses your setup; by folder. */
  private skills: { folder: string | null; list: { name: string; about: string }[] } | null = null;
  /** What the place menu's path field says went wrong, until the next try. */
  private placeError = "";
  /** A new worktree shown in the place menu before it is made: where, on which branch, or why not. */
  private worktreeOffer: { from: string; plan: WorktreePlan | null; error: string; making: boolean } | null = null;
  private readonly placeInput = el("input", { class: "place-input" }) as HTMLInputElement;
  /** How full the model's context is, as its engine last said; the meter beside Send. */
  private context: { used?: number; window?: number } = {};
  private readonly contextMeter = el("span", { class: "context-meter" });
  /** Where ↑ and ↓ are in the user's earlier messages; none while writing a new one. */
  private recallAt: number | null = null;
  /** Find in the conversation: its words, and which match is current. */
  private findOpen = false;
  private findAt = 0;
  private readonly findInput = el("input", { class: "find-input" }) as HTMLInputElement;
  private readonly findCount = el("span", { class: "find-count" });
  private readonly findBar = el("div", { class: "chat-find" });
  private activityTimer: number | undefined;
  private replyBreak = false;
  private readonly approvalQueue = el("div", { class: "approval-queue" });
  /** Announce lifecycle events, never streaming tokens or transcript redraws. */
  private readonly announcement = el("div", { class: "sr-only" });
  private announcementTimer: number | undefined;
  /** The rendered messages, one node per message. */
  private nodes: HTMLElement[] = [];
  private readonly appeared = new WeakSet<Message>();
  private readonly attachmentNodes = new Map<string, HTMLElement>();
  private files: string[] = [];
  private busy = false;
  /** When the turn running now began, for the thinking line's seconds. */
  private turnSince = 0;
  /** The thinking line while a turn runs, and the timer that counts its seconds. */
  private thinking: HTMLElement | null = null;
  private ticking: number | undefined;
  /** Where the conversation works, fixed once it starts. */
  private folder: string | null = null;
  /** The user chose the folder; otherwise it follows the session in front. */
  private picked = false;
  private folders: Folder[] = [];
  private started = false;
  private swallowUntil = 0;
  private searching = false;
  private reaction: { clip: "listen" | "speak"; until: number } | null = null;
  private reactionTimer: number | undefined;
  /** The pending repaint of the reply being streamed. */
  private streaming: number | undefined;
  /** A follow waiting for the user's scrolling to settle. */
  private followTimer: number | undefined;
  private dragOver = false;
  /** The drop zone shown from the + tab, until a file comes or it is dismissed. */
  /** Asking before a new conversation clears this one: what was asked for. */
  /** The saved conversations' list: open, what it shows, and the row being renamed or deleted. */
  private historyOpen = false;
  private saved: ConversationView[] = [];
  private renaming: number | null = null;
  private deleting: number | null = null;
  private historyPending: symbol | null = null;
  private navigating = false;
  private historyError = "";
  private historyReadError = "";
  private historyRead = 0;
  private renameDraft: string | null = null;
  private menuOpen = false;
  private keys: Record<string, string> = {};
  private readonly recipient = el("span", { class: "chat-recipient" });
  /** Quick's header names who you talk to by their face once the conversation has messages (the
   *  perch gives way then); the name stays in its tooltip and accessible name. */
  private readonly headFace = el("img", { class: "chat-head-face" }) as HTMLImageElement;
  private readonly place = el("button", { class: "place" });
  /** The CLI reads the user's own setup (Settings → Chat): shown for the conversation it began. */
  private readonly setup = el("button", { class: "setup" }, icon("person", 12, 2));
  private readonly setupExplanation = el("p", { class: "setup-explanation" });
  private readonly setupSettings = el("button", { class: "btn setup-settings" });
  private readonly setupMine = el("button", { class: "setup-choice" });
  private readonly setupClean = el("button", { class: "setup-choice" });
  private readonly setupChoices = el("div", { class: "setup-choices" }, this.setupMine, this.setupClean);
  private readonly setupMenu = el("div", { class: "menu setup-menu" }, this.setupChoices, this.setupExplanation, this.setupSettings);
  private readonly setupBox = el("div", { class: "setup-box" }, this.setup, this.setupMenu);
  private setupOpen = false;
  /** The switch as it is now; the badge keeps what the conversation started with. */
  private nativeSetting = true;
  private native = true;
  private readonly menu = el("div", { class: "menu" });
  /** The model and effort: picked per folder before the first message, fixed after it. */
  private readonly modelButton = el("button", { class: "place model" });
  private readonly planUsage = el("span", { class: "model-usage" });
  private usage: UsageWindow[] = [];
  /** The engine an empty conversation moves to while the chosen one is at its plan's limit. */
  private fallback: ChatProvider | null = null;
  /** Said once the new conversation is drawn: why it starts with the fallback. */
  private fallbackNote: string | null = null;
  private usageTimer: number | undefined;
  private selectionLabel = "";
  private readonly modelMenu = el("div", { class: "menu model-menu" });
  /** The engine whose models the picker shows; null shows the one in use. */
  private browsing: ChatProvider | null = null;
  /** What the picker's model search holds. */
  private modelQuery = "";
  /** The picker shows every model, not only the first ones (its *More models* was opened). */
  private modelsAll = false;
  /** Starred models, `engine:model`, first in the picker; kept on this computer for every window. */
  private favorites = readFavorites();
  /** Models hidden from the picker in Settings → Agents (`engine:model`). */
  private hiddenModels = readHiddenModels();
  private modelOpen = false;
  private specialistChoiceSaving = false;
  private specialistChoiceRequest = 0;
  private specialistChoiceError = "";
  private specialistUseDefaults = true;
  private specialistChoiceDraft: AgentDefaults | null = null;
  /** The human chooses access here; authority changes only after persistence. */
  private access: ChatAccess = "ask";
  private accessSaving = false;
  private accessFailure = false;
  private readonly accessButton = el("button", { class: "place access" });
  private readonly accessMenu = el("div", { class: "menu access-menu" });
  private accessOpen = false;
  /** Full access was picked in the menu and waits for its explicit grant. */
  private accessConfirm = false;
  /** The picks for `picksFor`, by engine. */
  private picks: Record<string, ChatPick> = {};
  private picksFor: string | null | undefined = undefined;
  /** The folder whose project engine was taken: once per choice of folder, so an engine the user
   *  picks after it stays theirs. */
  private projectEngineFor: string | null = null;
  /** The shown conversation's usage-limit offer (T7), as the app last said; its node, kept while
   *  it says the same, so a repaint keeps a selection. */
  private resume: ResumeView | null = null;
  private resumeSeq = 0;
  private resumeSaid = "";
  private resumeNode: { key: string; node: HTMLElement } | null = null;
  /** Bumped on each read of the picks: an older answer never overwrites a newer one. */
  private picksSeq = 0;
  private models: Partial<Record<ChatProvider, ModelChoice[]>> = {};
  /** The provider's CLI did not list its models the last time it was asked. */
  private modelsFailed: Partial<Record<ChatProvider, boolean>> = {};
  private readonly historyButton = el("button", { class: "ghost history" });
  private readonly newButton = el("button", { class: "ghost chat-new", onclick: () => this.ask("new") });
  private readonly historyMenu = el("div", { class: "menu history-menu" });
  private readonly log = el("div", { class: "log" });
  /** *Quote* (X5): over text selected in one of Zeca's replies, it puts that text in the draft. */
  private readonly quoteButton = el("button", { class: "quote-selection" });
  private following = true;
  private lastScrollInput = -Infinity;
  private readonly jump = el("button", {
    class: "jump-end",
    text: t("↓ new text"),
    onclick: () => this.toEnd(),
  });
  private readonly chips = el("div", { class: "chips" });
  /** Messages written while a turn runs: each goes, in order, when the one before ends well. */
  private queued: { text: string; files: string[]; mentions: ChatMention[] }[] = [];
  /** Sent with *Send now* and not read back by the engine yet: a turn that ends before it reads
   *  them hands them back, so no message is lost. */
  private steering: string[] = [];
  private readonly queueBox = el("div", { class: "chat-queue" });
  /** The Nest has the room to say how the composer's keys work. */
  private readonly attachLabel = el("span");
  private readonly input = document.createElement("textarea");
  private mentions: ChatMention[] = [];
  private sessions: SessionView[] = [];
  private readonly mentionMenu = el("div", { class: "menu mention-menu" });
  /** A row is a flock reference (`mention`) or a path of the folder, which goes in as plain text. */
  private mentionRows: { label: string; detail: string; mention: ChatMention; path?: string; command?: string }[] = [];
  /** The folder's paths for the last query asked, so the menu repaints when they arrive. */
  private pathHits: { folder: string | null; query: string; hits: { path: string; dir: boolean }[] } | null = null;
  private pathsAsked = 0;
  private mentionIndex = 0;
  private mentionStart = 0;
  private readonly send = el("button", {
    class: "send",
    onclick: () => this.sendOrStop(),
  });
  private voice: Voice = "off";
  private voiceRun = 0;
  /** The mic opening, for a stop that comes before it is open. */
  private starting: Promise<void> | null = null;
  /** A voice model is chosen and downloaded: the mic shows. */
  private voiceReady = false;
  private levels: number[] = Array(WAVE_BARS).fill(0);
  /** What the user has said so far, decoded while they speak (only with a GPU); dimmed, and never
   *  the input's text: only the final transcription goes there. */
  private partial = "";
  private readonly mic = el("button", {
    class: "mic",
    onclick: () => void this.toggleVoice(),
  });
  /** The voice wave takes the draft's place only while recording; hidden from the start. */
  private readonly wave = Object.assign(el("div", { class: "wave" }), { hidden: true });
  /** Files just dropped: carried across the drop zone, then on the next message. */
  private carried: { paths: string[] } | null = null;
  private readonly dropBody = el("div", { class: "drop-body" });
  private readonly drop = el("div", { class: "drop-zone" }, this.dropBody);

  constructor(
    private readonly backend: ChatBackend,
    private readonly changed: () => void,
    private readonly opts: ChatPanelOptions = { window: "island" },
  ) {
    this.input.rows = 1;
    this.mentionMenu.id = `${this.menuId}-mentions`;
    this.mentionMenu.setAttribute("role", "listbox");
    this.mentionMenu.setAttribute("aria-label", t("Sessions and projects"));
    this.input.setAttribute("aria-autocomplete", "list");
    this.input.setAttribute("aria-controls", this.mentionMenu.id);
    this.closeMentions();
    this.planUsage.setAttribute("aria-hidden", "true");
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.clearReaction();
      this.paintUsage();
    });
    window.addEventListener?.("resize", () => this.sizeMentions());
    // Settings hides a model in another window: the picker follows.
    window.addEventListener?.("storage", (event: StorageEvent) => {
      if (event.key !== HIDDEN_MODELS_KEY) return;
      this.hiddenModels = readHiddenModels();
      if (this.modelOpen) this.paintHead();
    });
    this.setup.type = "button";
    this.setupMenu.tabIndex = 0;
    this.setupExplanation.tabIndex = 0;
    this.setup.addEventListener("click", () => {
      const open = !this.setupOpen;
      this.closeMenus();
      this.setupOpen = open;
      this.paintHead(); this.changed();
    });
    this.setupSettings.addEventListener("click", () => { this.closeMenus(); this.backend.openSettings?.(); });
    // The environment is chosen before the first message: a conversation keeps what its CLI read.
    const environment = (on: boolean) => () => {
      if (this.started || this.native === on || !this.backend.setNative) return;
      this.backend.setNative(on).then(() => this.setNative(on), () => {});
    };
    this.setupChoices.setAttribute("role", "radiogroup");
    this.setupMine.type = this.setupClean.type = "button";
    this.setupMine.addEventListener("click", environment(true));
    this.setupClean.addEventListener("click", environment(false));
    this.input.addEventListener("keydown", (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.shiftKey && (e.key === "Enter" || e.key === "Tab")) { this.closeMentions(); return; }
      if (this.mentionMenu.classList.contains("on") && ["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key)) {
        e.preventDefault(); e.stopPropagation();
        if (e.key === "Escape") this.closeMentions();
        else if (e.key === "Enter" || e.key === "Tab") this.pickMention();
        else {
          this.mentionIndex = (this.mentionIndex + (e.key === "ArrowDown" ? 1 : -1) + this.mentionRows.length) % this.mentionRows.length;
          this.paintMentions();
        }
        return;
      }
      // Escape is the island's: it closes the chat from anywhere.
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        void this.submit();
      } else if (e.key === "ArrowUp" && !e.altKey && (!this.input.value || (this.recallAt !== null && !this.input.value.slice(0, this.input.selectionStart ?? 0).includes("\n"))) && this.recallStep(-1)) e.preventDefault();
      else if (e.key === "ArrowDown" && !e.altKey && this.recallAt !== null && !this.input.value.slice(this.input.selectionEnd ?? this.input.value.length).includes("\n") && this.recallStep(1)) e.preventDefault();
    });
    this.input.addEventListener("input", (event) => {
      this.recallAt = null;
      this.grow();
      this.paintSend();
      this.keepDraft();
      if (!this.busy) {
        const before = this.clip(Clock.now());
        if (this.input.value.trim()) this.react("listen");
        else this.clearReaction();
        if (before !== this.clip(Clock.now())) this.changed();
      }
      if (!(event as InputEvent | undefined)?.isComposing) this.findMentions();
    });
    this.input.addEventListener("paste", (event) => this.pasted(event as ClipboardEvent));
    this.input.addEventListener("compositionstart", () => this.closeMentions());
    this.input.addEventListener("compositionend", () => this.findMentions());
    this.input.addEventListener("click", () => this.findMentions());
    this.input.addEventListener("keyup", (e) => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) this.findMentions(); });
    this.placeInput.addEventListener("keydown", event => {
      if (event.isComposing || event.keyCode === 229 || event.key !== "Enter") return;
      event.preventDefault();
      event.stopPropagation();
      const typed = this.placeInput.value.trim();
      if (!typed || !this.backend.checkFolder) return;
      void this.backend.checkFolder(typed).then(
        folder => { this.placeInput.value = ""; this.setPlace(folder); },
        error => { this.placeError = String(error); this.paintHead(); this.changed(); },
      );
    });
    this.placeInput.addEventListener("input", () => { if (this.placeError) { this.placeError = ""; this.paintHead(); } });
    this.place.addEventListener("click", () => {
      // A started conversation stays in its folder: picking another starts a new one there.
      if (this.navigating || this.busy || this.provider === "api") return;
      this.setupOpen = false;
      this.menuOpen = !this.menuOpen;
      this.placeError = "";
      if (this.menuOpen) void this.backend.recentFolders?.().then(folders => {
        this.recentFolders = folders;
        if (this.menuOpen) { this.paintHead(); this.changed(); }
      }, () => {});
      this.modelOpen = this.accessOpen = this.historyOpen = false;
      this.paintHead();
      this.changed();
    });
    this.historyButton.append(icon("list", 14, 2));
    this.historyButton.addEventListener("click", () => {
      if (this.busy || this.navigating || this.historyPending || this.specialistChoiceSaving) return;
      this.setupOpen = false;
      this.historyOpen = !this.historyOpen;
      this.menuOpen = this.modelOpen = this.accessOpen = false;
      this.renaming = this.deleting = null;
      if (this.historyOpen) void this.loadSaved();
      this.paintHead();
      this.changed();
    });
    this.accessButton.addEventListener("click", () => {
      if (this.provider === "api") return;
      this.setupOpen = false;
      this.accessOpen = !this.accessOpen;
      this.menuOpen = this.modelOpen = this.historyOpen = false;
      this.paintHead();
      this.changed();
    });
    this.modelButton.addEventListener("click", () => {
      this.setupOpen = false;
      if (this.opts.specialist) {
        if (this.started || this.navigating || this.historyPending || this.specialistChoiceSaving) return;
        this.modelOpen = !this.modelOpen;
        this.modelsAll = false;
        if (this.modelOpen) {
          this.specialistChoiceDraft = structuredClone(this.specialistDefaults());
          this.specialistUseDefaults = !this.opts.specialist.choice;
          this.specialistChoiceError = "";
          this.menuOpen = this.accessOpen = this.historyOpen = false;
        }
        this.paintHead(); this.changed(); return;
      }
      // It is the engine's pill too, in both windows: the engine can change whatever was said.
      this.modelOpen = !this.modelOpen;
      this.modelsAll = false;
      this.menuOpen = this.accessOpen = this.historyOpen = false;
      // Model and effort change any time: the next turn runs with them (the API chat has none).
      if (this.modelOpen) {
        if (this.modelsFailed[this.provider]) this.models[this.provider] = undefined;
        this.loadModels(this.provider);
      }
      if (this.modelOpen) {
        // Only the latest answer counts: an older one arriving late is stale.
        const asked = ++this.enginesAsked;
        void this.backend.engines?.(this.folder).then(
          (e) => {
            if (asked !== this.enginesAsked) return;
            this.engines = e;
            // Each state adds a line on the island: measured again, so the menu stays clickable.
            if (this.modelOpen) {
              this.paintHead();
              this.changed();
            }
          },
          () => {},
        );
      }
      this.paintHead();
      this.changed();
    });
    for (const { id, menu, trigger } of this.menuPanels()) {
      menu.id = `${this.menuId}-${id}`;
      menu.setAttribute("role", "region");
      trigger.setAttribute("aria-controls", menu.id);
      trigger.addEventListener("keydown", event => {
        if (event.isComposing || event.keyCode === 229 || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
        event.preventDefault();
        if (!menu.classList.contains("on")) trigger.click();
        queueMicrotask(() => {
          if (!menu.classList.contains("on")) return;
          const buttons = [...menu.querySelectorAll<HTMLButtonElement>("button")].filter(button => !button.disabled);
          (event.key === "ArrowUp" ? buttons.at(-1) : buttons[0])?.focus();
        });
      });
      menu.addEventListener("keydown", event => {
        if (event.isComposing || event.keyCode === 229 || (event.target as HTMLElement)?.matches("input, textarea")) return;
        if ((event.target as HTMLElement)?.closest?.(".setup-explanation")) return;
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        const buttons = [...menu.querySelectorAll<HTMLButtonElement>("button")].filter(button => !button.disabled);
        if (!buttons.length) return;
        event.preventDefault();
        event.stopPropagation();
        const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
          : (current + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next].focus();
      });
    }
    // Ctrl+F (⌘F) finds in the conversation; Enter steps through, Escape closes.
    const step = (dir: 1 | -1) => () => { this.findAt += dir; this.paintFind(true); };
    const findButton = (label: string, glyph: "chevronUp" | "chevronDown" | "close", onclick: () => void) => {
      const b = el("button", { class: "ghost find-step", onclick }, icon(glyph, 14, 2));
      b.setAttribute("aria-label", label);
      b.title = label;
      return b;
    };
    this.element.classList.add(`window-${this.opts.window ?? "quick"}`);
    this.findCount.setAttribute("aria-live", "polite");
    this.findBar.append(this.findInput, this.findCount,
      findButton(t("Previous match"), "chevronUp", step(-1)), findButton(t("Next match"), "chevronDown", step(1)),
      findButton(t("Close search"), "close", () => this.closeFind()));
    this.findInput.addEventListener("input", () => { this.findAt = 0; this.paintFind(true); });
    this.findInput.addEventListener("keydown", event => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Enter") { event.preventDefault(); step(event.shiftKey ? -1 : 1)(); }
      else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); this.closeFind(); }
    });
    this.element.addEventListener("keydown", event => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "f" && this.messages.length) {
        event.preventDefault();
        event.stopPropagation();
        this.findOpen = true;
        this.paintFind(true);
        this.findInput.focus();
        this.findInput.select?.();
        return;
      }
      if (event.key !== "Escape" || event.isComposing || event.keyCode === 229 || event.defaultPrevented || this.voice !== "off") return;
      if (this.closeMenus(true)) { event.preventDefault(); event.stopPropagation(); }
    });
    document.addEventListener("pointerdown", event => {
      if (!this.element.isConnected) return;
      const target = event.target as Node | null;
      if (this.mentionMenu.contains(target) || target === this.input) return;
      this.closeMentions();
      if (this.menuPanels().some(({ menu, trigger }) => menu.contains(target) || trigger.contains(target))) return;
      this.closeMenus();
    });
    const pauseFollow = () => {
      this.lastScrollInput = performance.now();
      this.following = false;
    };
    this.log.tabIndex = 0;
    this.log.setAttribute("role", "region");
    this.announcement.setAttribute("role", "status");
    this.announcement.setAttribute("aria-live", "polite");
    this.announcement.setAttribute("aria-atomic", "true");
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.clearAnnouncement(); });
    this.log.addEventListener("wheel", pauseFollow, { passive: true });
    this.log.addEventListener("touchmove", pauseFollow, { passive: true });
    this.log.addEventListener("pointerdown", pauseFollow);
    this.log.addEventListener("keydown", (e) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) pauseFollow();
    });
    this.log.addEventListener("scroll", () => {
      this.following = this.atEnd();
      // A quote button left behind would point at text that moved.
      this.quoteButton.hidden = true;
      this.log.classList.toggle("scrolled", this.log.scrollTop > 2);
      if (this.following) this.jump.classList.remove("on");
    });
    // One header for who it talks to and the conversation; what runs and where sits in the
    // composer's own footer, under the draft, in Quick and the Room alike.
    const compact = this.compact;
    const head = compact
      ? el(
          "div",
          { class: "chat-head" },
          this.headFace,
          this.recipient,
          this.intro,
          // Quick keeps its footer for the message: where it works and who answers sit up here.
          el("div", { class: "place-box" }, this.place, this.menu),
          el("div", { class: "access-box" }, this.accessButton, this.accessMenu),
          el("div", { class: "history-box" }, this.historyButton, this.historyMenu),
          this.newButton,
          ...(this.backend.openNest ? [this.nestButton()] : []),
        )
      : el(
      "div",
      { class: "chat-head" },
      this.recipient,
      el("div", { class: "history-box" }, this.historyButton, this.historyMenu),
      ...(this.backend.openNest ? [this.nestButton()] : []),
      this.newButton,
    );
    const main = el(
      "div",
      { class: "chat-main" },
      head,
      this.approvalQueue,
      this.profileNotice,
      el("div", { class: "log-box" }, this.findBar, this.log, this.jump, this.quoteButton),
      el("div", { class: "composer" },
        this.mentionMenu,
        this.queueBox,
        this.chips,
        el("div", { class: "composer-row" }, this.input, this.wave),
        el("div", { class: "composer-foot" },
          this.opts.specialist && !this.backend.chooseFiles ? null : this.attachButton(),
          el("div", { class: "model-box engine-box" }, this.modelButton, this.modelMenu),
          ...(compact ? [] : [el("div", { class: "place-box" }, this.place, this.menu), el("div", { class: "access-box" }, this.accessButton, this.accessMenu)]),
          this.setupBox,
          el("div", { class: "composer-tools" }, this.contextMeter, this.mic, this.send)),
      ),
    );
    this.quoteButton.hidden = true;
    // Pressed before the click, the selection would be gone by then: keep it until the click.
    this.quoteButton.addEventListener("mousedown", e => e.preventDefault());
    this.quoteButton.addEventListener("click", () => this.quoteSelection());
    this.log.addEventListener("mouseup", () => queueMicrotask(() => this.paintQuote()));
    this.log.addEventListener("keyup", () => this.paintQuote());
    document.addEventListener("selectionchange", () => { if (!this.quoteButton.hidden && !this.selectedReply()) this.quoteButton.hidden = true; });
    this.drop.prepend(dashes());
    this.element.append(this.perchSlot, main, this.drop, this.announcement);
    this.relabel();
    void this.restore().catch(() => {});
  }

  /** Its words again: the language is known now, or changed. The panel is built before the app
   *  says which one, so the first call comes from there too. */
  relabel(): void {
    this.askNodes = new WeakMap();
    this.rendered = new WeakMap();
    this.paintContext();
    this.findInput.placeholder = t("Find in conversation");
    this.findInput.setAttribute("aria-label", this.findInput.placeholder);
    // Quick is for asking fast: no name, no introduction.
    this.input.placeholder = this.opts.specialist ? t("Message {name}…", { name: this.recipientName() }) : this.compact ? t("Ask anything…") : t("Ask Zeca…");
    this.input.setAttribute("aria-label", this.input.placeholder);
    this.input.title = t("Type @ to reference a file, folder, session or project.");
    this.log.setAttribute("aria-label", t("Chat"));
    this.attachLabel.textContent = t("Attach a file");
    // Built before the language was known: their names follow it from here.
    for (const b of this.element.querySelectorAll<HTMLElement>(".composer-foot .attach")) { b.title = t("Attach a file"); b.setAttribute("aria-label", b.title); }
    for (const b of this.element.querySelectorAll<HTMLElement>(".open-room")) { b.title = t("Open in the Nest"); b.setAttribute("aria-label", b.title); }
    this.historyButton.setAttribute("aria-label", t("Conversations"));
    this.paintQueue();
    this.chips.setAttribute("role", "group");
    this.chips.setAttribute("aria-label", t("Attachments"));
    this.setup.setAttribute("aria-label", t("Your setup"));
    this.setup.title = t("Your setup");
    this.setupMenu.setAttribute("aria-label", t("Your setup"));
    this.setupMine.textContent = t("Your setup");
    this.setupClean.textContent = t("Clean");
    this.setupSettings.textContent = t("Open Chat settings");
    this.setupSettings.hidden = !this.backend.openSettings;
    this.historyButton.title = t("Conversations");
    if (this.opts.window === "island") {
      this.newButton.replaceChildren(icon("plus", 14, 2));
      this.newButton.title = t("New");
      this.newButton.setAttribute("aria-label", t("New"));
    } else this.newButton.textContent = t("New");
    // A drawn chevron, not a text arrow: the pill says where it goes.
    this.jump.replaceChildren(icon("chevronDown", 13, 2), el("span", { text: t("Scroll to the end") }));
    if (this.opts.specialist) {
      this.input.title = t("This profile and its pinned skills");
    }
    this.paint();
  }

  isOpen(): boolean {
    return this.open;
  }

  recipientName(): string {
    const profile = this.opts.specialist;
    return profile ? profile.builtIn ? t(profile.name) : profile.name : "Zeca";
  }

  setProfileGithub(github: AgentGithubGrant | undefined): void {
    if (this.opts.specialist) { this.opts.specialist.github=github; this.paintHead(); }
  }
  setProfileSnapshots(snapshots: Record<string, AgentSnapshotGrant> | undefined): void {
    if (this.opts.specialist) { this.opts.specialist.snapshots = snapshots; this.paintHead(); }
  }

  setProfileRevision(revision: number): void {
    if (this.opts.specialist) { this.opts.specialist.latestRevision = revision; this.paintHead(); }
  }

  setProfileState(state: AgentProfileState | undefined): void {
    const profile = this.opts.specialist;
    if (!profile || (state && state.version < (profile.state?.version ?? 0))) return;
    profile.state = state;
    if(state?.archived)this.modelOpen=false;
    this.paintHead(); this.paintSend();
  }

  private specialistDefaults(): AgentDefaults {
    return this.opts.specialist?.choice ?? this.opts.specialist?.state?.defaults ?? {executor:"claude",model:null,effort:null};
  }

  private profileBlocked(): boolean {
    if (!this.opts.specialist) return false;
    const defaults=this.specialistDefaults();
    return !!this.opts.specialist.state?.archived || this.specialistChoiceSaving || (!this.started && defaults.executor === "api" && !!this.folder);
  }

  private specialistEngineLabel(): string {
    if (this.provider === "codex") return t("{engine} · isolated", { engine: "Codex" });
    return this.provider === "api" ? t("{engine} · isolated", { engine: this.api.label }) : t("Claude Code · isolated");
  }

  specialistAppearance(): SpriteSet | null {
    const profile = this.opts.specialist;
    return profile ? dress(speciesSet(profile.species), profile.look) : null;
  }

  /** Which bird talks: the API chat is Claude too. */
  agent(): AgentKind {
    if (this.provider === "api") return "claude";
    // An ACP agent is the bird its registry key names when Vults knows it (opencode, qwen…).
    if (this.provider.startsWith("acp:")) {
      const key = this.provider.slice(4);
      return (AGENT_KINDS as readonly string[]).includes(key) ? key as AgentKind : "other";
    }
    return this.provider as "claude" | "codex";
  }

  /** The app's cached plan windows; this never asks a provider or changes the conversation. */
  setFallback(engine: ChatProvider | null): void {
    this.fallback = engine;
    this.fallBack();
  }

  /** When `provider`'s plan is spent until a reset still ahead (a model's or spend row aside). */
  private limitedUntil(provider: ChatProvider): number | null {
    const now = Date.now() / 1000;
    const spent = this.usage.filter(w => w.agent === provider && !w.scope && w.used_percent >= 100 && w.resets_at !== null && w.resets_at > now);
    return spent.length ? Math.max(...spent.map(w => w.resets_at!)) : null;
  }

  /** t3code's fallback: an empty conversation whose engine is at its limit starts with the one chosen
   *  in Settings, and says so. A started conversation never switches by itself. */
  private fallBack(): void {
    const to = this.fallback;
    if (!to || to === this.provider || this.started || this.opts.specialist || this.busy || this.navigating || this.historyPending) return;
    if (this.provider !== "claude" && this.provider !== "codex") return;
    const until = this.limitedUntil(this.provider);
    if (until === null || this.limitedUntil(to) !== null) return;
    const ready = to === "api" ? this.api.ready : this.engines?.[to as "claude" | "codex"] === "signed-in";
    if (!ready) return;
    this.fallbackNote = t("{engine} is at its limit until {time}, so this conversation starts with {fallback}.", {
      engine: this.engineName(this.provider),
      time: new Date(until * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }),
      fallback: this.engineName(to),
    });
    this.ask(to);
  }

  setUsage(windows: UsageWindow[]): void {
    this.usage = windows;
    queueMicrotask(() => this.fallBack());
    this.paintUsage();
  }

  private paintUsage(): void {
    window.clearTimeout(this.usageTimer);
    this.usageTimer = undefined;
    const now = Date.now() / 1000;
    // API chat borrows Claude's bird, never its subscription.
    const live = this.usage.filter(w => this.provider !== "api" && w.agent === this.provider
      && Number.isFinite(w.used_percent) && w.used_percent >= 0 && w.used_percent <= 100
      && (w.resets_at === null || w.resets_at > now));
    const fullest = live.filter(w => w.scope !== "spend").reduce<UsageWindow | null>((a, w) => !a || w.used_percent > a.used_percent ? w : a, null);
    this.planUsage.hidden = !fullest;
    const hint = this.compact ? "" : this.started
      ? t("A conversation keeps its model; New starts another.")
      : t("The model and effort for new conversations in this folder.");
    this.modelButton.setAttribute("aria-label", this.selectionLabel);
    this.modelButton.title = hint;
    if (!fullest) return;
    const percent = Math.round(fullest.used_percent);
    const summary = t("{engine} plan: {percent}% used · {status}", { engine: this.engineName(this.provider), percent, status: usageLabel(percent) });
    const ring = el("span", { class: "usage-ring" });
    ring.style.setProperty("--used", `${percent}%`);
    this.planUsage.className = `model-usage ${usageLevel(percent)}`;
    // The pace word beside the figure, as the Nest's plans show it (X13): 60% means little alone.
    const p = pace(fullest, now);
    this.planUsage.replaceChildren(ring, el("span", { text: `${percent}%` }),
      ...(p ? [el("span", { class: `usage-pace ${p}`, text: paceLabel(p) })] : []));
    this.modelButton.setAttribute("aria-label", t("{selection}. {usage}", { selection: this.selectionLabel, usage: p ? `${summary}. ${paceLabel(p)}` : summary }));
    const windows = live.map(w => {
      const vars = { window: usageWindowLabel(w), percent: w.used_percent };
      return w.resets_at === null
        ? t("{window}: {percent}% used", vars)
        : t("{window}: {percent}% used. Resets {when}.", { ...vars, when: new Date(w.resets_at * 1000).toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" }) });
    });
    this.modelButton.title = [hint, summary, ...windows, p ? paceLabel(p) : ""].filter(Boolean).join("\n");
    const next = Math.min(...live.flatMap(w => w.resets_at === null ? [] : [w.resets_at]));
    if (Number.isFinite(next) && this.enabled && this.open && !document.hidden) {
      this.usageTimer = window.setTimeout(() => this.paintUsage(), Math.min(2_147_483_647, Math.max(1, (next - now) * 1000)));
    }
  }

  setVoiceReady(on: boolean): void {
    if (on === this.voiceReady) return;
    this.voiceReady = on;
    if (!on) this.cancelVoice();
    this.paintVoice();
    this.changed();
  }

  /** Settings → Chat's choice of who answers the cards: it holds at once, mid-conversation too. */
  setAccess(access: ChatAccess): void {
    if (access === this.access) return;
    this.access = access;
    this.paintHead();
    this.changed();
  }

  /** Settings → Chat's switch; a conversation that started keeps what its CLI read. */
  setNative(on: boolean): void {
    this.nativeSetting = on;
    if (this.started || this.native === on) return;
    this.native = on;
    this.paintHead();
    this.changed();
  }

  setApi(api: ApiStatus): void {
    // A conversation that began keeps its provider (the next one takes Settings' choice).
    const pinned = this.provider === "api" && this.started;
    const next = pinned ? { ...api, label: this.api.label } : api;
    if (next.ready === this.api.ready && next.label === this.api.label) return;
    this.api = next;
    this.paintHead();
    this.changed();
  }

  /** The island's chat: the prototype's compact form (ADR 0006). */
  private get compact(): boolean {
    return this.opts.window === "island";
  }

  /** The engine as the island's pill names it. */
  private engineName(p: ChatProvider): string {
    if (p.startsWith("acp:")) return this.engines?.acp?.find((a) => a.id === p)?.title ?? p.slice(4);
    return p === "api" ? this.api.label : p === "claude" ? "Claude Code" : "Codex";
  }

  private name(p: ChatProvider): string {
    if (p.startsWith("acp:")) return this.engineName(p);
    return p === "api" ? this.api.label : p === "claude" ? "Claude" : "Codex";
  }

  setKeys(keys: Record<string, string>): void {
    this.keys = keys;
    this.paint();
  }

  /** The folders of the sessions on the wire, and the one in front (the default). */
  setFolders(folders: Folder[], front: string | null): void {
    const sig = (fs: Folder[]) => fs.map((f) => f.cwd).join("|");
    const changed = sig(folders) !== sig(this.folders);
    this.folders = folders;
    if (!this.started && !this.picked && !this.input.value && !this.files.length && front !== this.folder) {
      this.folder = front;
      this.paintHead();
    } else if (changed) this.paintHead();
  }

  setSessions(sessions: SessionView[]): void {
    this.sessions = sessions;
    if (this.mentionMenu.classList.contains("on")) this.findMentions();
  }

  /** Core offers are presentation only: no model call, notification, sound or turn. */
  setOffers(offers: ChatView | null): void {
    if (JSON.stringify(offers) === JSON.stringify(this.offers)) return;
    this.offers = offers;
    this.paintOffers();
  }

  private sessionMention(s: SessionView): { label: string; mention: ChatMention } {
    const agent = s.agent_name ?? (s.agent === "other" ? t("Agent") : NAME_BY_KIND[s.agent]);
    const duplicates = this.sessions.filter(other => other.agent === s.agent && other.project === s.project).length > 1;
    // Two sessions in one project: the agent's own title tells which.
    const name = duplicates && s.title ? `${s.project} · ${s.title}` : s.project;
    const label = t("Session: {session}", { session: `${agent} · ${name}` });
    const tokenLabel = duplicates ? `${label} · ${s.id}` : label;
    return { label, mention: { token: `@${JSON.stringify(tokenLabel)}`, target: { kind: "session", agent: s.agent, id: s.id } } };
  }

  private chooseSuggestion(id: string): void {
    if (!this.enabled) return;
    const offered = this.offers?.suggestions.find(q => q.id === id);
    if (!offered) {
      if (!this.offers && SUGGESTIONS.includes(id)) this.draft(t(id));
      return;
    }
    let text = offered.text;
    if (offered.session) {
      const session = this.sessions.find(s => sameSession(s, offered.session));
      if (!session) return;
      this.mentions = this.mentions.filter(m => this.input.value.includes(m.token));
      let reference = this.mentions.find(m => m.target.kind === "session" && m.target.agent === session.agent && m.target.id === session.id);
      if (!reference) {
        if (this.mentions.length >= 8) return;
        reference = this.sessionMention(session).mention;
        this.mentions.push(reference);
      }
      if (!this.input.value.includes(reference.token)) text += `\n${reference.token}`;
    }
    this.draft(text);
  }

  private chooseFollowup(id: string): void {
    const last = this.messages[this.messages.length - 1];
    if (!this.enabled || this.busy || last?.who !== "zeca" || last.error || !last.text.trim() || !this.offers?.followups.includes(id as ChatView["followups"][number])) return;
    if (id === "flock") {
      this.backend.openFlock?.();
    } else this.draft(id === "explain" ? t("Explain your last reply more simply.") : t("What should I check next?"));
  }

  /**
   * The conversation's folder moved to another machine (into a WSL distro, out of one): what was
   * read for the old one (its engines, their models) is dropped and asked again.
   */
  private followMachine(): void {
    const machine = distroOf(this.folder) ?? "";
    if (machine === this.enginesMachine || this.opts.specialist) return;
    this.enginesMachine = machine;
    this.engines = null;
    this.models = {};
    this.modelsFailed = {};
    if (this.open) this.refreshEngines();
  }

  /** In an empty chat, says when its engine can't answer yet: not installed, or not signed in. */
  private paintSetupNotice(): void {
    this.followMachine();
    const p = this.provider;
    const state = p === "claude" || p === "codex" ? this.engines?.[p] : undefined;
    const show = !this.opts.specialist && !this.messages.length && !this.busy && !!state && state !== "signed-in";
    this.setupNotice.hidden = !show;
    if (!show || (p !== "claude" && p !== "codex")) { this.setupNotice.replaceChildren(); return; }
    const name = this.engineName(p);
    // A conversation in a WSL distro's folder runs the distro's CLI: the notice names the distro.
    const distro = this.engines?.distro ?? null;
    const text = el("p", {
      text: state === "missing"
        ? distro
          ? t("{engine} isn't installed in the WSL distro {distro}. Install it there, then pick it again here.", { engine: name, distro })
          : t("{engine} isn't installed on this computer. Install it, then pick it again here.", { engine: name })
        : distro
          ? t("{engine} is installed in the WSL distro {distro} but not signed in. Sign in once, in a terminal of that distro, and Zeca can use it.", { engine: name, distro })
          : t("{engine} is installed but not signed in. Sign in once, in its own terminal, and Zeca can use it.", { engine: name }),
    });
    const signIn = state === "installed" && this.backend.signIn
      ? el("button", { class: "btn", text: t("Sign in"), onclick: () => {
          this.backend.signIn?.(p, this.folder).then(() => this.refreshEngines(), () => {
            this.messages.push({ who: "note", text: this.noTerminal(p === "claude" ? "claude auth login" : "codex login", distro) });
            this.paint();
          });
        } })
      : null;
    const check = el("button", { class: "btn", text: t("Check again"), onclick: () => this.refreshEngines() });
    this.setupNotice.replaceChildren(text, el("div", { class: "chat-setup-actions" }, ...(signIn ? [signIn] : []), check));
  }

  /** What to say when no terminal opened for a sign-in: the command to run, and where. */
  private noTerminal(command: string, distro: string | null): string {
    return distro
      ? t("Could not open a terminal. Run {command} in a terminal of the WSL distro {distro}.", { command, distro })
      : t("Could not open a terminal. Run {command} in your own terminal.", { command });
  }

  /** Reads the engines' state again (after a sign-in in the terminal, or on opening). */
  private refreshEngines(): void {
    const asked = ++this.enginesAsked;
    this.enginesMachine = distroOf(this.folder) ?? "";
    void this.backend.engines?.(this.folder).then((e) => {
      if (asked !== this.enginesAsked) return;
      this.engines = e;
      this.paintOffers();
      this.paintHead();
      this.changed();
    }, () => {});
  }

  private paintOffers(): void {
    this.greeting.textContent = this.opts.specialist ? this.recipientName() : this.offers?.greeting ?? t("Ask Zeca");
    const api = t("Ask anything, or drop a file on the island. This chat only talks: it can't run commands or open your project.");
    this.caption.textContent = this.offers?.caption ?? t("Ask anything, or drop a file on the island.");
    this.caption.hidden = this.compact || (!this.offers && this.provider === "api");
    this.greeting.hidden = this.compact && !this.opts.specialist;
    if (this.opts.specialist) {
      this.caption.textContent = this.provider === "api"
        ? t("This agent uses its own instructions, messages and selected files. GitHub is available only when enabled for this profile.")
        : t("This agent uses its pinned instructions and the project you choose. It never uses Zeca memory or flock tools.");
      this.caption.hidden = false;
    }
    this.apiNotice.textContent = api;
    this.apiNotice.hidden = this.provider !== "api" || !!this.opts.specialist;
    this.paintSetupNotice();
    this.intro.hidden = this.compact && (this.messages.length > 0 || this.busy);
    const questions = this.compact || this.opts.specialist ? [] : this.offers?.suggestions ?? (this.provider === "api" ? [] : SUGGESTIONS.map(q => ({ id: q, text: t(q), session: null })));
    this.offerButtons(this.suggestions, questions.map(q => ({ id: q.id, text: q.text })), id => this.chooseSuggestion(id));
    const labels = { explain: t("Explain more simply"), next: t("What should I check next?"), flock: t("Open Flock") };
    // Only what fits the reply at hand, never the same three every time: simpler when it was long
    // or dense, next when something failed, the Flock when it speaks of a session there.
    const last = [...this.messages].reverse().find(m => m.who === "zeca") as { text: string } | undefined;
    const reply = last?.text ?? "";
    const turn = [...this.messages].reverse().find(m => m.who === "activity") as ActivityMessage | undefined;
    const fits: Record<string, boolean> = {
      explain: reply.length > 700 || /```|^\s*\|.*\|\s*$/m.test(reply),
      next: !!turn?.data.tools.some(tool => tool.ok === false) || /\b(erro|error|falh|fail|quebr|broke)/i.test(reply),
      flock: this.sessions.some(s => !!s.project && reply.includes(s.project)),
    };
    const followups = (this.offers?.followups ?? []).filter(id => fits[id] && (id !== "flock" || !!this.backend.openFlock));
    this.offerButtons(this.replySuggestions, followups.map(id => ({ id, text: labels[id] })), id => this.chooseFollowup(id));
    this.replySuggestions.setAttribute("role", "group");
    this.replySuggestions.setAttribute("aria-label", t("Continue the conversation"));
    this.suggestions.setAttribute("role", "group");
    this.suggestions.setAttribute("aria-label", t("Suggested questions"));
  }

  private offerButtons(container: HTMLElement, rows: { id: string; text: string }[], choose: (id: string) => void): void {
    const buttons = [...container.querySelectorAll<HTMLButtonElement>("button")];
    const active = buttons.find(b => b === document.activeElement)?.dataset.offer;
    container.replaceChildren(...rows.map(row => {
      const kept = buttons.find(b => b.dataset.offer === row.id);
      const button = kept ?? el("button", { class: container === this.suggestions ? "suggestion" : "reply-chip", onclick: () => choose(row.id) });
      button.dataset.offer = row.id;
      button.textContent = row.text;
      return button;
    }));
    if (active) {
      const kept = [...container.querySelectorAll<HTMLButtonElement>("button")].find(b => b.dataset.offer === active);
      (kept ?? this.input).focus({ preventScroll: true });
    }
  }

  private closeMentions(): void {
    this.mentionMenu.classList.remove("on");
    this.input.setAttribute("aria-expanded", "false");
    this.input.setAttribute("aria-activedescendant", "");
    this.mentionRows = [];
    this.mentionIndex = 0;
  }

  private findMentions(): void {
    if (this.opts.specialist) return;
    if (!this.enabled) { this.closeMentions(); return; }
    const end = this.input.selectionStart ?? this.input.value.length;
    const before = this.input.value.slice(0, end);
    // `/` at the start of the draft: the chat's own commands.
    const slash = /^\/([a-z0-9_:-]*)$/u.exec(before)?.[1];
    if (slash !== undefined && !this.opts.specialist) {
      if (this.menuOpen || this.modelOpen || this.accessOpen || this.historyOpen) this.closeMenus();
      this.mentionStart = 0;
      // With your Claude Code setup, its skills run as `/name` too (t3code's skills in the menu).
      const skilled = this.provider === "claude" && this.native && !!this.backend.skills;
      if (skilled && this.skills?.folder !== this.folder) {
        const folder = this.folder;
        this.skills = { folder, list: [] };
        void this.backend.skills!(folder).then(list => {
          if (this.skills?.folder !== folder) return;
          this.skills = { folder, list };
          if (/^\/[a-z0-9_:-]*$/u.test(this.input.value)) this.findMentions();
        }, () => {});
      }
      const skills = skilled ? (this.skills?.list ?? []).filter(s => !COMMANDS.some(c => c.name === s.name)) : [];
      this.mentionRows = [
        ...COMMANDS.filter(c => c.name.startsWith(slash)).map(c => ({ name: c.name, about: t(c.about) })),
        ...skills.filter(s => s.name.startsWith(slash)).map(s => ({ name: s.name, about: s.about || t("A Claude Code skill") })),
      ].slice(0, 30).map(c => ({
        label: `/${c.name}`, detail: c.about, command: c.name,
        mention: { token: `/${c.name}`, target: { kind: "project", cwd: "" } },
      }));
      if (!this.mentionRows.length) { this.closeMentions(); return; }
      this.mentionIndex = Math.min(this.mentionIndex, this.mentionRows.length - 1);
      this.paintMentions();
      return;
    }
    const typed = /(?:^|\s)@([^@"\n]*)$/u.exec(before)?.[1];
    if (typed === undefined || this.mentions.length >= 8 || this.input.selectionEnd !== null && this.input.selectionEnd !== undefined && this.input.selectionEnd !== end) {
      this.closeMentions(); return;
    }
    const query = typed.toLocaleLowerCase();
    if (this.menuOpen || this.modelOpen || this.accessOpen || this.historyOpen) this.closeMenus();
    const previous = this.mentionRows[this.mentionIndex]?.mention.token;
    const rows: typeof this.mentionRows = [];
    const projects = new Map(this.sessions.filter(s => s.cwd).map(s => [s.cwd!, s.project]));
    for (const [cwd, project] of projects) {
      const duplicates = [...projects.values()].filter(p => p === project).length > 1;
      const label = t("Project: {project}", { project });
      const tokenLabel = duplicates ? t("Project: {project}", { project: cwd }) : label;
      rows.push({ label, detail: cwd, mention: { token: `@${JSON.stringify(tokenLabel)}`, target: { kind: "project", cwd } } });
    }
    for (const s of this.sessions) {
      rows.push({ ...this.sessionMention(s), detail: [s.cwd, s.id].filter(Boolean).join(" · ") });
    }
    this.mentionStart = end - (typed.length + 1);
    // The conversation folder's files and folders first once something is typed: what the agent
    // works on. They come from the app; the menu paints again when they arrive.
    const pathRows: typeof this.mentionRows = [];
    if (query && this.folder && this.backend.paths) {
      const hits = this.pathHits;
      if (hits && hits.folder === this.folder && hits.query === query) {
        for (const hit of hits.hits) {
          const token = /[\s"]/u.test(hit.path) ? `@${JSON.stringify(hit.path)}` : `@${hit.path}`;
          pathRows.push({
            label: hit.dir ? t("Folder: {path}", { path: hit.path }) : t("File: {path}", { path: hit.path }),
            detail: this.folder,
            mention: { token, target: { kind: "project", cwd: this.folder } },
            path: token,
          });
        }
      } else {
        const asked = ++this.pathsAsked;
        const folder = this.folder;
        void this.backend.paths(folder, query).then(found => {
          if (asked !== this.pathsAsked) return;
          this.pathHits = { folder, query, hits: Array.isArray(found) ? found : [] };
          this.findMentions();
        }, () => {});
      }
    }
    const flock = rows.filter(r => `${r.label} ${r.detail}`.toLocaleLowerCase().includes(query)
      && !this.mentions.some(m => m.token === r.mention.token));
    this.mentionRows = [...pathRows, ...flock].slice(0, 8);
    if (!this.mentionRows.length) { this.closeMentions(); return; }
    this.mentionIndex = Math.max(0, this.mentionRows.findIndex(r => r.mention.token === previous));
    this.paintMentions();
  }

  private paintMentions(): void {
    this.mentionMenu.replaceChildren(...this.mentionRows.map((row, i) => {
      const button = el("button", { class: `menu-item${i === this.mentionIndex ? " on" : ""}`, onclick: () => { this.mentionIndex = i; this.pickMention(); } },
        el("strong", { text: row.label }), el("small", { text: row.detail }));
      button.id = `${this.mentionMenu.id}-${i}`;
      button.setAttribute("role", "option");
      button.tabIndex = -1;
      button.setAttribute("aria-selected", String(i === this.mentionIndex));
      button.addEventListener("pointerdown", event => event.preventDefault());
      return button;
    }));
    this.mentionMenu.classList.add("on");
    this.sizeMentions();
    this.input.setAttribute("aria-expanded", "true");
    this.input.setAttribute("aria-activedescendant", `${this.mentionMenu.id}-${this.mentionIndex}`);
    this.mentionMenu.children[this.mentionIndex]?.scrollIntoView?.({ block: "nearest" });
  }

  private sizeMentions(): void {
    if (!this.mentionMenu.classList.contains("on")) return;
    const box = this.element.getBoundingClientRect();
    const composer = this.mentionMenu.parentElement?.getBoundingClientRect();
    const zoom = box.height / this.element.offsetHeight || 1;
    if (composer && Number.isFinite(composer.top - box.top)) {
      this.mentionMenu.style.maxHeight = `${Math.max(40, Math.min(240, (composer.top - box.top) / zoom - 6))}px`;
    }
  }

  private pickMention(): void {
    const row = this.mentionRows[this.mentionIndex];
    if (!row) return;
    if (row.command) {
      this.closeMentions();
      // /new acts at once; the others wait for their words.
      if (row.command === "new") {
        this.input.value = "";
        this.grow(); this.paintSend(); this.keepDraft();
        this.ask("new");
        return;
      }
      this.input.value = `/${row.command} `;
      const caret = this.input.value.length;
      this.input.setSelectionRange(caret, caret);
      this.grow(); this.paintSend(); this.keepDraft(); this.input.focus();
      return;
    }
    const end = this.input.selectionStart ?? this.input.value.length;
    const inserted = `${row.path ?? row.mention.token} `;
    this.input.value = this.input.value.slice(0, this.mentionStart) + inserted + this.input.value.slice(end);
    // A path is plain text for the agent, which opens it in the folder; a flock reference is kept.
    if (!row.path) this.mentions.push(row.mention);
    const caret = this.mentionStart + inserted.length;
    this.input.setSelectionRange(caret, caret);
    this.closeMentions();
    this.grow(); this.paintSend(); this.keepDraft(); this.input.focus();
  }

  /** What Zeca does while the chat is open. */
  clip(now: number): string {
    if (!this.enabled) return "idle";
    if (this.messages.some(m => m.who === "ask" && !m.answer)) return "question";
    if (now < this.swallowUntil) return "swallow";
    if (this.dragOver) return "gape";
    if (this.voice === "listening") return "listen";
    if (this.voice === "transcribing") return "think";
    if (this.busy && this.searching) return "search";
    if (this.reaction && now < this.reaction.until) return this.reaction.clip;
    return this.busy ? "think" : "idle";
  }

  private clearReaction(): void {
    window.clearTimeout(this.reactionTimer);
    this.reactionTimer = undefined;
    this.reaction = null;
  }

  /** Only live events get a brief reaction; saved replies and hidden surfaces never replay it. */
  private react(clip: "listen" | "speak"): void {
    this.clearReaction();
    if (!this.enabled || !this.open || document.hidden) return;
    this.reaction = { clip, until: Clock.now() + (clip === "listen" ? 1500 : 1600) };
    this.reactionTimer = window.setTimeout(() => {
      this.clearReaction();
      this.changed();
    }, clip === "listen" ? 1500 : 1600);
  }

  // ── Voice ────────────────────────────────────────────────────────────────

  /** The microphone's level now, 0..1, while listening. */
  voiceLevel(level: number): void {
    if (this.voice !== "listening") return;
    this.levels = [...this.levels.slice(1), Math.max(0, Math.min(1, level))];
    this.paintVoice();
  }

  /** The text heard so far, while listening. Late ones (the final is on its way) are dropped. */
  voicePartial(text: string): void {
    if (this.voice !== "listening" || text === this.partial) return;
    this.partial = text;
    this.paintVoice();
  }

  /** Lab only: shows a voice state without a backend round trip. */
  showVoice(state: Voice, levels?: number[]): void {
    this.voice = state;
    if (state === "off") this.partial = "";
    if (levels) this.levels = levels.slice(-WAVE_BARS);
    this.paintVoice();
    this.changed();
  }

  private async toggleVoice(): Promise<void> {
    if (this.voice === "off") await this.startVoice(true);
    else if (this.voice === "listening") await this.stopVoice();
  }

  /** Tap-to-talk heard the user finish: stop as the click would. Held recordings never get it. */
  voiceSilence(): void {
    if (this.voice === "listening") void this.stopVoice();
  }

  private async startVoice(tap: boolean): Promise<void> {
    const voice = this.backend.voice;
    if (!voice) return;
    const run = ++this.voiceRun;
    this.levels = Array(WAVE_BARS).fill(0);
    this.partial = "";
    this.showVoice("listening");
    this.starting = this.restore().then(() => {
      if (run !== this.voiceRun) return;
      return voice.start(tap, this.generation);
    }).catch((e) => {
      if (run !== this.voiceRun) return;
      this.showVoice("off");
      this.receive({ kind: "error", message: String(e) });
    });
    await this.starting;
  }

  private async stopVoice(): Promise<void> {
    const voice = this.backend.voice;
    if (!voice) return;
    const run = this.voiceRun;
    // A key let go before the mic opened: stop once it has, or the stop finds nothing.
    await this.starting;
    if (run !== this.voiceRun || this.voice !== "listening") return;
    this.showVoice("transcribing");
    try {
      const text = (await voice.stop()).trim();
      if (run !== this.voiceRun) return;
      if (text) {
        const before = this.input.value.trimEnd();
        this.input.value = before ? `${before} ${text}` : text;
        this.keepDraft();
      }
    } catch (e) {
      if (run !== this.voiceRun) return;
      this.receive({ kind: "error", message: String(e) });
    }
    if (run !== this.voiceRun) return;
    this.showVoice("off");
    // Measured once the input shows again: hidden while transcribing, it would measure 0.
    this.grow();
    this.paintSend();
    this.input.focus();
  }

  /** Another conversation can be opened or started now. Zeca's own goes on replying behind it
   *  (R7); a specialist's, or one with messages queued for after its turn, waits. */
  canLeave(): boolean {
    if (this.navigating || this.historyPending || this.specialistChoiceSaving) return false;
    return !this.busy || (!this.opts.specialist && !this.queued.length);
  }

  /** A turn runs: no other conversation can be opened or started until it ends. */
  isBusy(): boolean {
    return this.busy || this.navigating || !!this.historyPending || this.specialistChoiceSaving;
  }

  /** The saved conversations, newest first (the Nest's *Recent*). */
  conversations(): Promise<ConversationView[]> {
    return this.backend.conversations();
  }

  /** Renames a saved conversation (the Nest's *Recent*); false when it was not saved. */
  renameConversation(id: number, title: string): Promise<boolean> {
    return this.writeHistory(id, title);
  }

  /** Deletes a saved conversation, after the person confirmed it; the chat starts a new one when
   *  it was in it. False when nothing was deleted. */
  deleteConversation(id: number): Promise<boolean> {
    return this.writeHistory(id);
  }

  /** Pins, unpins, archives or brings back a saved conversation (T2). */
  async markConversation(id: number, change: { pinned?: boolean; archived?: boolean }): Promise<void> {
    // A specialist's history has no pins: the list says it could not save.
    if (!this.backend.mark) throw new Error("not supported");
    await this.backend.mark(id, change.pinned ?? null, change.archived ?? null);
    await this.loadSaved();
    this.paintHead();
    this.changed();
  }

  /** Goes on with a saved conversation (the Nest's *Recent*); never while a turn runs. */
  openConversation(id: number): void {
    if (this.specialistChoiceSaving) return;
    void this.openSaved(id);
  }

  /** A new conversation, the one so far saved in the list (the Nest's *New conversation*). */
  newConversation(): void {
    this.ask("new");
  }

  /** The chat in `folder`: this one if nothing was said yet, else a new conversation there.
   *  False while a reply comes (nothing changes then). */
  workIn(folder: string): boolean {
    if (this.busy || this.navigating || this.opts.specialist) return false;
    if (this.started || this.messages.length) {
      this.pendingPlace = folder;
      this.ask("new");
    } else this.setPlace(folder);
    this.input.focus();
    return true;
  }

  /** External questions keep the recipient and any draft typed while preparation was pending. */
  async askZeca(text?: string): Promise<boolean> {
    if (!this.enabled || !this.backend.prepareZeca) return false;
    let source = this.sourceVersion;
    let generation = this.generation;
    const bound = this.restored || generation !== undefined;
    try {
      await this.restore();
      if (!this.enabled || (bound && (source !== this.sourceVersion || generation !== this.generation))) return false;
      source = this.sourceVersion;
      generation = this.generation;
      await this.flushDraft();
      if (!this.enabled || source !== this.sourceVersion || generation !== this.generation) return false;
      await this.backend.prepareZeca(generation);
      if (!this.enabled || source !== this.sourceVersion || generation !== this.generation) return false;
      if (text) {
        this.draft(text);
        await this.flushDraft();
      }
      return this.enabled && source === this.sourceVersion && generation === this.generation;
    } catch (e) {
      if (this.enabled && source === this.sourceVersion && generation === this.generation) {
        const message = String(e);
        this.messages.push({ who: "note", text: REFERENCE_ERRORS.has(message) ? t(message) : message });
        this.paint();
        this.changed();
      }
      return false;
    }
  }

  /** Puts words in the composer for the user to finish or send (the Nest's *Ask Zeca*); after
   *  what was already typed there, never over it. */
  /** The files this conversation's agent changed, from its edits' diffs: each with its lines
   *  added and removed, relative to the folder, in the order first changed. */
  changes(): { path: string; added: number; removed: number; diffs: string[] }[] {
    const by = new Map<string, { path: string; added: number; removed: number; diffs: string[] }>();
    const relative = (path: string) => {
      const folder = this.folder?.replace(/[\\/]+$/, "");
      const p = path.replace(/\\/g, "/");
      const f = folder?.replace(/\\/g, "/");
      return f && p.toLowerCase().startsWith(`${f.toLowerCase()}/`) ? p.slice(f.length + 1) : p;
    };
    for (const m of this.messages) {
      if (m.who !== "activity") continue;
      for (const tool of m.data.tools) {
        if (!tool.diff) continue;
        // A diff may hold several files, each under its `@@ path` (a hunk's `@@ -1 +1 @@` is not one).
        let path = relative(brief(tool.detail, 4096).split(", ")[0] ?? tool.tool);
        let lines: string[] = [];
        const flush = () => {
          if (!lines.length) return;
          const entry = by.get(path) ?? { path, added: 0, removed: 0, diffs: [] };
          entry.added += lines.filter(l => l.startsWith("+")).length;
          entry.removed += lines.filter(l => l.startsWith("-")).length;
          entry.diffs.push(lines.join("\n"));
          by.set(path, entry);
          lines = [];
        };
        for (const line of tool.diff.split("\n")) {
          if (line.startsWith("@@ ") && !/^@@ -\d/.test(line)) { flush(); path = relative(line.slice(3).trim()); continue; }
          lines.push(line);
        }
        flush();
      }
    }
    return [...by.values()];
  }

  /** The conversation's folder, where its agent works. */
  workFolder(): string | null {
    return this.folder;
  }

  /** Files and folders in the conversation's folder that match, as @ lists them. */
  findPaths(query: string): Promise<{ path: string; dir: boolean }[]> {
    if (!this.folder || !this.backend.paths) return Promise.resolve([]);
    return this.backend.paths(this.folder, query);
  }

  /** Where the chat works, chosen: kept with the draft, and the menu closes. */
  private setPlace(cwd: string | null): void {
    if (this.started) {
      this.menuOpen = false;
      if (cwd !== this.folder) {
        if (cwd) this.pendingPlace = cwd;
        this.ask("new");
      }
      this.paintHead();
      this.changed();
      return;
    }
    this.folder = cwd;
    this.picked = true;
    this.projectEngineFor = null;
    this.menuOpen = false;
    this.placeError = "";
    this.keepDraft();
    this.paintHead();
    this.changed();
  }

  /** The send went nowhere: another conversation's turn works in this checkout. The message goes
   *  back to the composer and a note offers a worktree of its own instead of racing that agent. */
  private heldBack(sent: Message, wasStarted: boolean, folder: string | null): void {
    this.started = wasStarted;
    const at = this.messages.indexOf(sent);
    if (at >= 0) this.messages.splice(at, 1);
    if (sent.who === "you" && !this.input.value && !this.files.length) {
      this.input.value = sent.text;
      this.files = sent.files;
      this.mentions = sent.mentions ?? [];
      this.grow(); this.keepDraft();
    }
    this.busy = false;
    this.searching = false;
    this.clearReaction();
    this.messages.push({ who: "note", text: t(SHARED_CHECKOUT), ...(folder ? { worktree: folder } : {}) });
    this.announce(t(SHARED_CHECKOUT));
    this.paint(); this.paintHead(); this.paintSend(); this.changed();
  }

  /** *In a new worktree* (section 4, step 8): the place menu says where it would go and on which
   *  branch; nothing is made until the user clicks Create. False where there is none to offer. */
  offerWorktree(from: string | null = this.folder): boolean {
    if (!from || !this.backend.worktreePlan || this.opts.specialist || this.navigating || this.provider === "api") return false;
    const offer = { from, plan: null as WorktreePlan | null, error: "", making: false };
    this.worktreeOffer = offer;
    this.menuOpen = true;
    this.paintHead();
    this.backend.worktreePlan(from).then(
      plan => { if (this.worktreeOffer === offer) { offer.plan = plan; this.paintHead(); } },
      error => { if (this.worktreeOffer === offer) { offer.error = failure(t("Could not read the repository."), error); this.paintHead(); } },
    );
    return true;
  }

  /** Makes the worktree shown, and the chat works there: this conversation if nothing was said yet,
   *  else a new one (the draft goes with it). */
  private async makeWorktree(): Promise<void> {
    const offer = this.worktreeOffer;
    if (!offer?.plan || offer.making || !this.backend.worktreeAdd) return;
    offer.making = true; offer.error = "";
    this.paintHead();
    try {
      const path = await this.backend.worktreeAdd(offer.from, offer.plan.path, offer.plan.branch);
      if (this.worktreeOffer !== offer) return;
      this.worktreeOffer = null;
      this.setPlace(path);
    } catch (error) {
      if (this.worktreeOffer !== offer) return;
      offer.making = false;
      offer.error = failure(t("Could not make the worktree."), error);
      this.paintHead();
    }
  }

  /** The place menu's worktree offer: the effect said before the click that makes it. */
  private worktreeBox(): HTMLElement[] {
    const offer = this.worktreeOffer;
    if (!offer) {
      if (!this.folder || !this.backend.worktreePlan || this.opts.specialist) return [];
      const start = el("button", { class: "menu-item place-worktree-start", onclick: () => { this.offerWorktree(this.folder); } },
        icon("branch", 13), el("span", { text: t("In a new worktree…") }));
      start.title = t("Start in a new git worktree of this folder's repository, on a branch of its own.");
      return [start];
    }
    const plan = offer.plan;
    const said = offer.error || (!plan ? t("Reading the repository…")
      : plan.base ? t("Creates the folder {folder} on a new branch {branch}, from {base}.", { folder: plan.path, branch: plan.branch, base: plan.base })
      : t("Creates the folder {folder} on a new branch {branch}, from the commit checked out.", { folder: plan.path, branch: plan.branch }));
    const text = el("p", { class: "menu-hint place-worktree-said" + (offer.error ? " place-error" : ""), text: said });
    const make = plan ? el("button", { class: "btn place-worktree-make", text: offer.making ? t("Creating…") : t("Create worktree"), onclick: () => void this.makeWorktree() }) : null;
    if (make) make.disabled = offer.making;
    const cancel = el("button", { class: "btn secondary place-worktree-cancel", text: t("Cancel"), onclick: () => { this.worktreeOffer = null; this.paintHead(); } });
    cancel.disabled = offer.making;
    const box = el("div", { class: "place-worktree" }, text, el("div", { class: "place-worktree-acts" }, make, cancel));
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", t("New worktree"));
    return [box];
  }

  /** *Fork from this reply* (T4): the messages up to it, yours and Zeca's, go to a new conversation. */
  private async forkFrom(reply: Message): Promise<void> {
    if (this.isBusy() || this.navigating || !this.backend.fork) return;
    const upto = this.messages.indexOf(reply);
    const keep = this.messages.slice(0, upto + 1).filter(m => (m.who === "you" || m.who === "zeca") && m.text.trim()).length;
    this.navigating = true;
    const source = this.sourceVersion;
    this.paintHead(); this.paintSend(); this.changed();
    try {
      await this.flushDraft();
      const opened = await this.backend.fork(keep, this.generation);
      if (source !== this.sourceVersion) return;
      this.load(opened);
      this.messages.push({ who: "note", text: t("A new conversation, forked from that reply. The one before stays as it was.") });
      this.paint();
    } catch {
      if (source === this.sourceVersion) {
        this.messages.push({ who: "note", text: t("Could not fork the conversation. It stays as it was.") });
        this.paint();
      }
    } finally {
      this.navigating = false;
      this.paintHead(); this.paintSend(); this.changed();
    }
  }

  /** Whether *Continue in a new conversation* is offered: a started conversation of Zeca's with
   *  something said, no reply running. Quick's Conversations menu and the Nest's Recent ask. */
  canContinueNew(): boolean {
    const said = this.messages.some(m => (m.who === "you" || m.who === "zeca") && m.text.trim());
    return said && this.started && !this.busy && !this.opts.specialist && !!this.backend.continueNew;
  }

  /** *Continue in a new conversation*: the new one opens here; its first turn, when the user sends
   *  it, carries what was said in this one. */
  async continueNew(): Promise<void> {
    if (!this.canContinueNew() || this.isBusy() || this.navigating) return;
    this.navigating = true;
    this.historyOpen = false;
    const source = this.sourceVersion;
    this.paintHead(); this.paintSend(); this.changed();
    try {
      await this.flushDraft();
      const opened = await this.backend.continueNew!(this.generation);
      if (source !== this.sourceVersion) return;
      this.load(opened);
      this.paint();
    } catch {
      if (source === this.sourceVersion) {
        this.messages.push({ who: "note", text: t("Could not start the new conversation. This one stays as it was.") });
        this.paint();
      }
    } finally {
      this.navigating = false;
      this.paintHead(); this.paintSend(); this.changed();
    }
  }

  /** The text selected inside one reply of Zeca's, or null (a selection across messages, in your
   *  own words or outside the log is not quoted). */
  private selectedReply(): { text: string; rect: DOMRect } | null {
    const sel = document.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const reply = (n: Node | null) => (n instanceof Element ? n : n?.parentElement)?.closest(".msg.zeca");
    const a = reply(sel.anchorNode);
    if (!a || a !== reply(sel.focusNode) || !this.log.contains(a) || a.classList.contains("error")) return null;
    const text = sel.toString().trim();
    return text ? { text, rect: sel.getRangeAt(0).getBoundingClientRect() } : null;
  }

  private paintQuote(): void {
    const picked = this.selectedReply();
    this.quoteButton.hidden = !picked;
    if (!picked) return;
    const box = this.quoteButton.parentElement!.getBoundingClientRect();
    this.quoteButton.textContent = t("Quote");
    this.quoteButton.setAttribute("aria-label", t("Quote the selected text in your message"));
    this.quoteButton.style.left = `${Math.max(4, Math.min(picked.rect.left - box.left, box.width - 80))}px`;
    this.quoteButton.style.top = `${Math.max(4, picked.rect.top - box.top - 32)}px`;
  }

  /** Puts the selected reply text in the draft as a quote, at most 2,000 characters. */
  private quoteSelection(): void {
    const picked = this.selectedReply();
    this.quoteButton.hidden = true;
    if (!picked) return;
    const text = picked.text.length > 2000 ? `${picked.text.slice(0, 2000)}…` : picked.text;
    this.draft(text.split("\n").map(l => `> ${l}`.trimEnd()).join("\n") + "\n\n");
    document.getSelection()?.removeAllRanges();
  }

  /** A path into the draft at the caret, as @ puts it: plain text the agent opens in the folder. */
  reference(path: string): void {
    const token = /[\s"]/u.test(path) ? `@${JSON.stringify(path)}` : `@${path}`;
    const at = this.input.selectionStart ?? this.input.value.length;
    const before = this.input.value.slice(0, at);
    const inserted = `${before && !/\s$/.test(before) ? " " : ""}${token} `;
    this.input.value = before + inserted + this.input.value.slice(this.input.selectionEnd ?? at);
    const caret = at + inserted.length;
    this.input.setSelectionRange(caret, caret);
    this.grow(); this.paintSend(); this.keepDraft(); this.input.focus();
  }

  draft(text: string): void {
    const typed = this.input.value.trim();
    this.input.value = typed ? `${typed}\n\n${text}` : text;
    this.grow();
    this.paintSend();
    this.keepDraft();
    this.input.focus();
  }

  /** Cancellation invalidates opening, recording and transcription before another turn can start. */
  cancelVoice(): boolean {
    if (this.voice === "off") return false;
    this.voiceRun++;
    this.backend.voice?.cancel();
    this.showVoice("off");
    return true;
  }

  private paintVoice(): void {
    const on = this.voice !== "off";
    this.mic.hidden = !this.backend.voice || !this.voiceReady;
    this.mic.classList.toggle("on", this.voice === "listening");
    // Only when the state changes: this runs on every mic level (each 50 ms), and a button whose
    // icon is replaced between press and release never gets the click.
    const glyph = this.voice === "listening" ? "stop" : "mic";
    if (this.mic.dataset.glyph !== glyph) {
      this.mic.dataset.glyph = glyph;
      this.mic.replaceChildren(glyph === "stop" ? icon("stop", 12, 2.4) : icon("mic", 16, 2));
    }
    this.mic.title = this.voice === "listening" ? t("Stop and transcribe") : t("Speak");
    this.mic.setAttribute("aria-label", this.mic.title);
    this.mic.toggleAttribute("disabled", this.voice === "transcribing");
    this.input.hidden = on;
    this.wave.hidden = !on;
    this.wave.classList.toggle("busy", this.voice === "transcribing");
    this.wave.classList.toggle("heard", !!this.partial);
    // With words to show, a short waveform leaves them the room.
    const levels = this.partial ? this.levels.slice(-WAVE_BARS_HEARD) : this.levels;
    this.wave.replaceChildren(
      ...levels.map((l) => {
        const bar = el("span");
        bar.style.height = `${Math.round(8 + l * 92)}%`;
        return bar;
      }),
      // The partial stays, dimmed, until the final text replaces it; its end shows, where the
      // words are coming in.
      this.partial
        ? el("em", { class: "partial" }, el("span", { text: this.partial }))
        : el("em", {
            text: this.voice === "transcribing" ? t("Transcribing…") : t("Listening…"),
          }),
    );
  }

  /** Zeca on or off: off, the chat closes and nothing opens it (ADR 0005). */
  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.cancelVoice();
      this.toggle(false);
    }
    this.paintUsage();
  }
  private enabled = true;

  private clearAnnouncement(): void {
    window.clearTimeout(this.announcementTimer);
    this.announcementTimer = undefined;
    this.announcement.textContent = "";
  }

  private announce(text: string): void {
    this.clearAnnouncement();
    if (!this.open || document.hidden || !this.element.isConnected || this.element.offsetParent === null) return;
    // A separate update lets repeated lifecycle messages be announced again.
    this.announcementTimer = window.setTimeout(() => {
      this.announcementTimer = undefined;
      if (this.open && !document.hidden && this.element.isConnected && this.element.offsetParent !== null)
        this.announcement.textContent = text;
    }, 80);
  }

  private announceReply(): void {
    let start = this.messages.length - 1;
    while (start >= 0 && this.messages[start].who !== "you") start--;
    const reply = this.messages.slice(start + 1)
      .flatMap(message => message.who === "zeca" && !message.error && message.text.trim() ? [message.text] : [])
      .join("\n\n");
    this.announce([t("{name} finished replying.", { name: this.recipientName() }), reply].filter(Boolean).join("\n\n"));
  }

  toggle(open = !this.open): void {
    if (open && !this.enabled) return;
    if (!open) {
      this.cancelVoice();
      this.clearReaction();
      this.clearAnnouncement();
      this.setupOpen = false;
    }
    if (open === this.open) return;
    this.open = open;
    if (open && !this.engines && !this.opts.specialist) this.refreshEngines();
    this.closeMentions();
    this.paintDrop();
    this.menuOpen = false;
    this.modelOpen = false;
    this.accessOpen = false;
    this.backend.keyboard(open);
    if (open) queueMicrotask(() => this.input.focus());
    this.paintHead();
    if (open) {
      const pending = this.pendingAsk();
      if (pending) this.announce(t("{name} needs your permission for {tool}.", { name: this.recipientName(), tool: pending.tool }));
      else if (this.busy) this.announce(t("{name} is replying.", { name: this.recipientName() }));
    }
    this.changed();
  }

  /** Something is dragged over the island: the chat opens on the drop zone. */
  setDragOver(on: boolean): void {
    if (on === this.dragOver) return;
    this.dragOver = on;
    if (on) this.toggle(true);
    this.paintDrop();
    this.changed();
  }

  isShowingDrop(): boolean {
    return this.dragOver;
  }

  /** The drop zone in its phase: waiting for a file, carrying it in, then gone (the files are on the next message). */
  private paintDrop(): void {
    const c = this.carried;
    const phase = this.dragOver ? "waiting" : c ? "carrying" : null;
    this.drop.classList.toggle("on", phase !== null);
    // A class, not :has(): the chat repaints a level every 60 ms while it listens.
    this.element.classList.toggle("dropping", phase !== null);
    // Shown from the tab (nothing dragged yet): it explains, and a click puts it away.
    if (this.drop.dataset.phase === `${phase}|${c?.paths.length ?? 0}`) return;
    this.drop.dataset.phase = `${phase}|${c?.paths.length ?? 0}`;
    const label = c ? (c.paths.length === 1 ? shortName(c.paths[0]) : t("{n} files", { n: c.paths.length })) : "";
    if (phase === "carrying") {
      const bird = el("span", { class: "carry-bird" });
      bird.style.backgroundImage = `url(${flightStrip()})`;
      this.dropBody.replaceChildren(
        el("span", { class: "drop-title", text: t("Taking {name}", { name: label }) }),
        el("span", { class: "carry" }, bird, el("span", { class: "carry-track" }, el("span", { class: "carry-fill" }))),
      );
    } else {
      this.dropBody.replaceChildren(
        el("span", { class: "drop-title", text: t("Drop files here") }),
        el("span", { class: "drop-kinds" }, ...["PDF", "Images", "Code", "Text"].map((k) => el("span", { class: "kind", text: k }))),
      );
    }
  }

  /** Carried in: the files stay on the next message, and the input takes the keyboard. */
  private keepDropped(): void {
    this.carried = null;
    this.paintDrop();
    this.changed();
    this.input.focus();
  }

  attach(paths: string[], refused: Refused[] = [], folders: string[] = []): void {
    this.setDragOver(false);
    this.paintDrop();
    // A folder dropped on a chat that hasn't started is where it works; on one going, it goes into
    // the draft by its path, for the agent to look in.
    if (folders.length === 1 && !paths.length && !this.started && !this.messages.length && !this.opts.specialist && this.provider !== "api") {
      this.setPlace(folders[0]);
      folders = [];
    }
    if (folders.length && !this.opts.specialist) {
      const refs = folders.map(f => /[\s"]/u.test(f) ? `@${JSON.stringify(f)}` : `@${f}`).join(" ");
      this.input.value = this.input.value ? `${this.input.value.replace(/\s+$/u, "")} ${refs} ` : `${refs} `;
      this.grow(); this.paintSend(); this.keepDraft();
    }
    for (const r of refused)
      this.messages.push({ who: "note", text: REFUSED[r.reason](r.name) });
    if (paths.length) {
      const fresh = paths.filter((p) => !this.files.includes(p));
      this.files.push(...fresh);
      this.keepDraft();
      this.swallowUntil = Clock.now() + SWALLOW_MS;
      window.setTimeout(() => Sound.play("swallow"), 450);
      window.setTimeout(() => this.changed(), SWALLOW_MS);
      // Carried across the zone, then onto the next message. The zone is the island's: the Nest's
      // paperclip puts them straight on the next message.
      const carried = { paths: fresh };
      this.carried = carried;
      if (!this.compact) {
        this.keepDropped();
        this.toggle(true);
        this.paint();
        this.changed();
        return;
      }
      this.paintDrop();
      // Carried in, it is on the next message (its chip, × to take it off): no question asked.
      window.setTimeout(() => {
        if (this.carried !== carried) return;
        Sound.play("alertOk");
        this.keepDropped();
      }, CARRY_MS);
    }
    this.toggle(true);
    this.paint();
    this.changed();
  }

  receive(d: ChatDelta): void {
    this.conversationVersion++;
    if (d.kind === "done" || d.kind === "stopped" || d.kind === "error") this.liveEnded = true;
    if (d.kind === "activity") {
      // A tool's end, output or change goes to the stretch it started in, even after words.
      const event = d.event;
      const owner = event.type === "end" || event.type === "output" || event.type === "diff"
        ? [...this.messages].reverse().find((m): m is ActivityMessage => m.who === "activity" && m.data.tools.some(tool => tool.id === event.id))
        : undefined;
      if (!owner && (event.type === "end" || event.type === "output" || event.type === "diff")) return;
      const activity = owner ?? this.turnActivity();
      if (d.event.type === "start") this.replyBreak = true;
      applyActivity(activity.data, d.event);
      if (this.activityTimer === undefined) this.activityTimer = window.setTimeout(() => {
        this.activityTimer = undefined;
        const follow = this.following && this.atEnd();
        this.paint(); this.after(follow); this.changed();
      }, STREAM_MS);
      return;
    }
    if (d.kind === "context") {
      if (d.used !== null) this.context.used = d.used;
      if (d.window !== null) this.context.window = d.window;
      this.paintContext();
      return;
    }
    if (d.kind === "toolstate") {
      this.clearReaction();
      this.searching = d.active;
      this.changed();
      return;
    }
    const last = this.messages[this.messages.length - 1];
    const follow = this.following && this.atEnd();
    if (d.kind === "steered") {
      const sent = this.steering.indexOf(d.text);
      if (sent >= 0) this.steering.splice(sent, 1);
      // The user's message, read by the engine now: it follows the reply so far, which ends.
      this.messages.push({ who: "you", text: d.text, files: [], at: Date.now() });
      this.replyBreak = true;
      this.paint();
      this.after(follow);
      this.changed();
      return;
    }
    if (d.kind === "text") {
      if (d.text) {
        this.react("speak");
      }
      if (last?.who === "zeca" && !last.error && !this.replyBreak) {
        // Streaming: only the message being written changes. Tokens come many a second, and each
        // repaint re-reads its markdown and renders the island: at most one every STREAM_MS.
        last.text += d.text;
        if (this.streaming === undefined) {
          const i = this.messages.length - 1;
          this.streaming = window.setTimeout(() => {
            this.streaming = undefined;
            // Reset or rebuilt meanwhile: whatever painted last already shows it.
            if (this.messages[i] !== last) return;
            const follow = this.following && this.atEnd();
            this.replace(i);
            this.after(follow);
            this.changed();
          }, STREAM_MS);
        }
        return;
      }
      this.replyBreak = false;
      this.messages.push({ who: "zeca", text: d.text, at: Date.now() });
    } else if (d.kind === "permission") {
      this.clearReaction();
      const { id, tool, target, description, full, added, removed, always, outside } = d;
      this.messages.push({
        who: "ask",
        id,
        tool,
        target,
        description,
        full,
        added,
        removed,
        always,
        outside,
        fetches: d.fetches ?? false,
        questions: d.questions?.length ? d.questions : undefined,
      });
      this.announce(t("{name} needs your permission for {tool}.", { name: this.recipientName(), tool }));
      Sound.play("approval");
    } else if (d.kind === "tool") {
      this.replyBreak = true;
      this.clearReaction();
      // The API chat's own tools only read: a line says which one it used, no card.
      const activity = this.turnActivity();
      if (!activity.data.tools.some(tool => tool.tool === d.tool)) applyActivity(activity.data, { type: "start", id: `api:${activity.data.tools.length}`, tool: d.tool, detail: "" });
    } else if (d.kind === "settled") {
      this.clearReaction();
      // The user's choice answered with no card: the chat says what ran, and on whose word.
      this.addActivity({ type: "decision", tool: d.tool, target: d.target, answer: d.allow ? "allow" : "deny", by: d.by });
    } else if (d.kind === "allowed") {
      this.clearReaction();
      this.addActivity({ type: "decision", tool: d.tool, target: d.target, answer: "allow", by: "conversation" });
    } else {
      // Only a turn's failure can be sent again; a mic that would not open has nothing to resend.
      const turn = this.busy;
      this.clearReaction();
      this.searching = false;
      if (d.kind === "done" && turn && last?.who === "zeca" && !last.error && last.text.trim()) this.react("speak");
      this.busy = false;
      if (d.kind === "error")
        this.messages.push({ who: "zeca", text: REFERENCE_ERRORS.has(d.message) ? t(d.message) : d.message, error: true, retry: turn });
      if (d.kind === "stopped")
        this.messages.push({ who: "note", text: t("Stopped.") });
      if (d.kind === "error") this.announce(t("Chat error. Review the message in the conversation."));
      else if (d.kind === "stopped") this.announce(t("Stopped."));
      else if (d.kind === "done" && turn) this.announceReply();
      // How long the turn ran, on its activity: what the user waited for.
      if (turn) {
        let start = this.messages.length - 1;
        while (start >= 0 && this.messages[start].who !== "you") start--;
        const activity = this.messages.slice(start + 1).reverse().find((m): m is ActivityMessage => m.who === "activity");
        if (activity && activity.took === undefined) activity.took = Clock.now() - this.turnSince;
      }
      for (const message of this.messages) if (message.who === "activity") message.ended = true;
      // Sent now but never read: back at the queue's head, as if never taken from it.
      if (this.steering.length) {
        this.queued = [...this.steering.map(text => ({ text, files: [], mentions: [] })), ...this.queued];
        this.steering = [];
        this.paintQueue();
        this.keepDraft();
      }
      // The queue moves on after a turn that ended well; Stop or an error hands it back to the draft.
      if (this.queued.length) {
        if (d.kind === "done") queueMicrotask(() => void this.sendQueued());
        else void this.unqueue();
      }
      // Anything still waiting is a no now: it can't be answered any more.
      for (const m of this.messages)
        if (m.who === "ask" && !m.answer) { m.answer = "deny"; m.cancelled = true; this.askNodes.delete(m); }
    }
    this.paint();
    this.after(follow);
    this.changed();
  }

  /** What the other window did (`chat-sync`), shown here too. */
  sync(s: ChatSync): void {
    if (s.kind === "reset") this.generation = s.generation;
    if (s.from === this.opts.window) return;
    if (s.kind === "draft") {
      if (s.generation !== this.generation) return;
      this.restoreDraft(s.draft);
      return;
    }
    this.conversationVersion++;
    if (s.kind !== "answered") this.sourceVersion++;
    if (s.kind === "sent") {
      this.clearReaction();
      this.searching = false;
      this.draftEdited = true;
      this.liveEnded = false;
      // A conversation that began in the other window: shown where and how it runs.
      if (!this.started) {
        this.provider = s.provider;
        this.folder = s.folder;
        this.picked = true;
        this.picksFor = s.folder;
        this.picksSeq++;
        this.picks = { [s.provider]: { model: s.model, effort: s.effort } };
      }
      this.messages.push({ who: "you", at: Date.now(), text: s.text, files: s.files, mentions: s.mentions });
      this.busy = true;
      this.turnSince = Clock.now();
      this.announce(t("{name} is replying.", { name: this.recipientName() }));
      this.started = true;
      this.menuOpen = this.modelOpen = this.accessOpen = this.historyOpen = false;
      this.setupOpen = false;
      this.paint();
      this.toEnd();
      this.changed();
    } else if (s.kind === "reset") this.cleared(s.provider, s.draft);
    else if (s.kind === "opened") {
      // Back from a hand-off (X11): the unsent words stay; any other open starts clean.
      this.load(s.conversation, !s.draft);
      if (s.draft) this.restoreDraft(s.draft);
    }
    else {
      const m = this.messages.find((m): m is Ask => m.who === "ask" && m.id === s.id);
      if (!m || m.answer) return;
      m.answer = s.answer;
      this.askNodes.delete(m);
      this.paint();
      this.changed();
    }
  }

  /** Answers the permission waiting in the chat, if one is; for the global shortcuts. */
  answerWaiting(allow: boolean): boolean {
    if (!this.open || !this.enabled || document.hidden || !this.element.isConnected || this.element.offsetParent === null) return false;
    const waiting = this.pendingAsk();
    const node = waiting && this.askNodes.get(waiting);
    if (node) {
      const card = node.getBoundingClientRect(), viewport = this.log.getBoundingClientRect();
      if (Number.isFinite(card.top)) {
        const operation = node.querySelector(".code")?.getBoundingClientRect();
        const actions = node.querySelector(".actions")?.getBoundingClientRect();
        if (card.bottom <= viewport.top || card.top >= viewport.bottom || !operation || !actions
          || operation.bottom <= viewport.top || operation.top >= viewport.bottom
          || actions.top < viewport.top || actions.bottom > viewport.bottom) return false;
      }
    }
    if (!waiting) return false;
    // Where Deny is the bright button (destructive, or steered by outside content), only a click allows.
    if (allow && (!waiting.always || waiting.outside)) { refuseAllowKey(node); return true; }
    this.answer(waiting, allow ? "allow" : "deny");
    return true;
  }

  // ── Sending ──────────────────────────────────────────────────────────────

  private sendOrStop(): void {
    if (this.busy) {
      const source = this.sourceVersion;
      void Promise.resolve(this.backend.stop()).catch(error => { if (source === this.sourceVersion) { this.messages.push({ who: "note", text: String(error) }); this.paint(); } });
      return;
    }
    void this.submit();
  }

  /** The last thing the user sent, back in the composer to change or send again. */
  private recall(): boolean {
    const you = this.lastYou();
    if (!you?.text) return false;
    this.input.value = you.text;
    this.mentions = [...(you.mentions ?? [])];
    this.grow();
    this.paintSend();
    this.keepDraft();
    const end = this.input.value.length;
    this.input.setSelectionRange(end, end);
    return true;
  }

  /** One step through the user's earlier messages: back (-1) or forward (1), past the newest to
   *  an empty composer. False when there is nowhere to go, so the key does what it always does. */
  private recallStep(dir: -1 | 1): boolean {
    const sent = this.messages.filter((m): m is Extract<Message, { who: "you" }> => m.who === "you" && !!m.text);
    if (!sent.length) return false;
    const at = (this.recallAt ?? sent.length) + dir;
    if (at < 0) return true;
    if (at >= sent.length) {
      if (this.recallAt === null) return false;
      this.recallAt = null;
      this.input.value = "";
      this.mentions = [];
    } else {
      this.recallAt = at;
      this.input.value = sent[at].text;
      this.mentions = [...(sent[at].mentions ?? [])];
    }
    this.grow();
    this.paintSend();
    this.keepDraft();
    const end = this.input.value.length;
    this.input.setSelectionRange(end, end);
    return true;
  }

  private lastYou(): Extract<Message, { who: "you" }> | undefined {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const m = this.messages[i];
      if (m.who === "you") return m;
    }
    return undefined;
  }

  /** The turn that failed, sent again as it was: its words and its files. */
  private retry(): void {
    const you = this.lastYou();
    if (this.busy || !you) return;
    this.input.value = you.text;
    this.mentions = [...(you.mentions ?? [])];
    this.files = [...new Set([...this.files, ...you.files])];
    void this.submit();
  }

  /** An image pasted, or text too long for the draft, becomes an attachment of its own. */
  private pasted(event: ClipboardEvent): void {
    const data = event.clipboardData;
    if (!data || !this.backend.paste || this.opts.specialist) return;
    const images = [...(data.files ?? [])].filter(f => f.type.startsWith("image/"));
    const text = images.length ? "" : data.getData("text/plain");
    if (!images.length && text.length < LONG_PASTE) return;
    event.preventDefault();
    const save = async (name: string, bytes: Uint8Array) => {
      try {
        const path = await this.backend.paste!(name, [...bytes]);
        this.attach([path]);
      } catch (error) {
        this.attach([], [{ name, reason: String(error) === "too-big" ? "too-big" : "unreadable" }]);
      }
    };
    if (images.length) {
      for (const image of images) void image.arrayBuffer().then(b => save(image.name || "pasted.png", new Uint8Array(b)));
    } else {
      void save("pasted.txt", new TextEncoder().encode(text));
      this.messages.push({ who: "note", text: t("The long text you pasted is attached as a file.") });
      this.paint();
    }
  }

  /** The queue, above the draft: what waits, each removable. */
  private paintQueue(): void {
    this.queueBox.hidden = !this.queued.length;
    this.queueBox.setAttribute("aria-label", t("Queued messages"));
    this.queueBox.replaceChildren(...this.queued.map((q, i) => {
      const words = q.text || t("{n} files", { n: q.files.length });
      const remove = el("button", { class: "queue-remove", onclick: () => { this.queued.splice(i, 1); this.paintQueue(); this.keepDraft(); this.changed(); } });
      remove.replaceChildren(icon("close", 10, 2.2));
      remove.title = t("Remove from the queue");
      remove.setAttribute("aria-label", remove.title);
      // Into the reply running now, for an engine that reads words mid-turn (X7).
      const now = this.backend.steer && this.busy && q.text && !q.files.length && !q.mentions.length && this.provider === "claude"
        ? el("button", { class: "queue-now", text: t("Send now"), onclick: () => void this.steerQueued(i) })
        : null;
      if (now) now.title = t("Zeca reads it before his next step, without waiting for the reply to end.");
      return el("div", { class: "queue-item" }, el("span", { class: "queue-label", text: t("Queued") }), el("span", { class: "queue-text", text: words }), now, remove);
    }));
  }

  /** A queued message goes into the reply running now; it stays queued when the engine can't
   *  take it (the reply ended meanwhile, or this engine reads no words mid-turn). */
  private async steerQueued(i: number): Promise<void> {
    const q = this.queued[i];
    if (!q || !this.backend.steer || !this.busy) return;
    const took = await this.backend.steer(q.text, this.generation).catch(() => false);
    if (!took) {
      this.announce(t("Zeca can't read it now: it stays queued for after his reply."));
      return;
    }
    const at = this.queued.indexOf(q);
    if (at >= 0) this.queued.splice(at, 1);
    this.steering.push(q.text);
    this.paintQueue();
    this.keepDraft();
    this.changed();
  }

  /** The next queued message goes, as if typed and sent now. With both windows open, the one that
   *  takes it from the saved draft sends it; the other only sees the queue shrink. */
  private async sendQueued(): Promise<void> {
    if (this.busy || !this.queued.length) return;
    let next: { text: string; files: string[]; mentions: ChatMention[] } | undefined;
    if (this.backend.takeQueued) {
      await this.flushDraft().catch(() => {});
      const taken = await this.backend.takeQueued(this.generation).catch(() => null);
      if (!taken) return;
      next = { text: taken.text, files: [...taken.files], mentions: [...(taken.mentions ?? [])] };
      this.queued.shift();
    } else next = this.queued.shift();
    this.paintQueue();
    if (!next || this.busy) { if (next) this.queued.unshift(next); this.paintQueue(); return; }
    const draft = { text: this.input.value, files: this.files, mentions: this.mentions };
    this.input.value = next.text;
    this.files = next.files;
    this.mentions = next.mentions;
    void this.submit().finally(() => {
      // Whatever the user typed meanwhile stays theirs.
      if (!this.input.value && (draft.text || draft.files.length)) {
        this.input.value = draft.text; this.files = draft.files; this.mentions = draft.mentions;
        this.grow(); this.keepDraft(); this.paint();
      }
    });
  }

  /** Stopped or failed: nothing goes on its own; the queued words come back into the draft (taken
   *  from the saved draft first, so with both windows open they come back once). */
  private async unqueue(): Promise<void> {
    let back = this.queued;
    if (this.backend.takeQueued) {
      // The saved draft is what is taken: it must hold this window's queue as it is now.
      await this.flushDraft().catch(() => {});
      back = [];
      for (let taken = await this.backend.takeQueued(this.generation).catch(() => null); taken; taken = await this.backend.takeQueued(this.generation).catch(() => null))
        back.push({ text: taken.text, files: [...taken.files], mentions: [...(taken.mentions ?? [])] });
      if (!back.length) { this.queued = []; this.paintQueue(); return; }
    }
    const text = [...back.map(q => q.text).filter(Boolean), this.input.value].filter(Boolean).join("\n\n");
    this.files = [...back.flatMap(q => q.files), ...this.files];
    this.mentions = [...back.flatMap(q => q.mentions), ...this.mentions];
    this.queued = [];
    this.input.value = text;
    this.grow(); this.keepDraft(); this.paintQueue();
  }

  private async submit(): Promise<void> {
    try {
      await this.restore();
    } catch (error) {
      this.receive({ kind: "error", message: String(error) });
      return;
    }
    const text = this.input.value.trim();
    // A card waits: what is typed now is the answer to it, a no with these words for the agent.
    const waiting = this.pendingAsk();
    if (waiting && text && !this.opts.specialist && this.backend.reply) {
      this.input.value = "";
      this.grow(); this.keepDraft();
      this.reply(waiting, text);
      return;
    }
    // Written while a reply streams: it waits in the queue and goes when the turn ends well.
    if (this.busy && !this.navigating && !this.historyPending && !this.opts.specialist && (text || this.files.length)) {
      this.queued.push({ text, files: this.files, mentions: this.mentions.filter(m => text.includes(m.token)) });
      this.input.value = "";
      this.files = [];
      this.mentions = [];
      this.grow(); this.keepDraft();
      this.paintQueue(); this.paintSend(); this.paint(); this.changed();
      return;
    }
    // Typing ahead is fine while a reply streams; sending waits for it.
    if (this.busy || this.navigating || this.historyPending || this.profileBlocked() || (!text && !this.files.length)) return;
    const files = this.files;
    const source = this.sourceVersion;
    const generation = this.generation;
    const folder = this.folder;
    // The user's own words for memory or continuation, kept by the app: never a turn, never sent to
    // a model. With files attached the command takes only the text, and the files wait for the next
    // message; where nothing keeps commands (the lab), nothing is sent.
    const memory = /^\/(remember|forget)(\s|$)/.test(text);
    const handoff = /^\/continue(\s|$)/.test(text);
    if (!this.opts.specialist && (memory || handoff)) {
      const command = memory ? this.backend.memory : this.backend.handoff;
      if (!command) return;
      let answer: MemorySaid | null;
      try {
        answer = await command(text, folder, generation);
      } catch (e) {
        if (source === this.sourceVersion) this.receive({ kind: "error", message: String(e) });
        return;
      }
      if (source !== this.sourceVersion) return;
      if (answer) {
        if (this.input.value.trim() === text) {
          this.input.value = "";
          this.keepDraft();
        }
        this.messages.push({ who: "you", at: Date.now(), text, files: [] });
        const said = MEMORY_SAID.has(answer.said) ? t(answer.said) : answer.said;
        this.messages.push({ who: "zeca", text: answer.detail ? `${said}\n${answer.detail}` : said });
        this.announceReply();
        this.paint();
        this.toEnd();
        return;
      }
    }
    const mentions = this.mentions.filter(m => text.includes(m.token));
    const wasStarted = this.started;
    const sentMessage: Message = { who: "you", at: Date.now(), text, files, mentions };
    this.messages.push(sentMessage);
    this.mentions = [];
    this.closeMentions();
    this.files = [];
    this.input.value = "";
    this.input.style.height = "";
    this.keepDraft();
    this.clearReaction();
    this.searching = false;
    this.busy = true;
    this.turnSince = Clock.now();
    this.announce(t("{name} is replying.", { name: this.recipientName() }));
    this.started = true;
    this.setupOpen = false;
    this.menuOpen = false;
    this.modelOpen = false;
    this.accessOpen = false;
    this.historyOpen = false;
    this.paint();
    this.toEnd();
    this.changed();
    try {
      await this.draftSaved;
      if (source !== this.sourceVersion) return;
      await this.backend.send(text, files, folder, mentions, generation);
    } catch (e) {
      if (source !== this.sourceVersion) return;
      if (String(e) === SHARED_CHECKOUT) return this.heldBack(sentMessage, wasStarted, folder);
      if (REFERENCE_ERRORS.has(String(e))) {
        this.started = wasStarted;
        // A rejected reference starts no turn; keep it editable without replacing newer typing.
        if (!this.input.value && !this.files.length) {
          this.input.value = text;
          this.files = files;
          this.mentions = mentions;
          this.grow(); this.keepDraft();
        }
      }
      // Stop pressed before the turn reached its engine: stopped, not a failure to retry.
      if (String(e) === "Chat turn was stopped before sending.") this.receive({ kind: "stopped" });
      else this.receive({ kind: "error", message: String(e) });
    }
  }

  /** The other engine takes this conversation over: its lines stay, and Zeca says who goes on. */
  private async switchEngine(provider: ChatProvider): Promise<void> {
    if (this.isBusy() || this.navigating || !this.backend.switchEngine) return;
    this.navigating = true;
    const source = this.sourceVersion;
    this.paintHead(); this.paintSend(); this.changed();
    try {
      await this.flushDraft();
      const opened = await this.backend.switchEngine(provider, this.generation);
      if (source !== this.sourceVersion) return;
      this.load(opened);
      // Back to its own session with nothing new: the conversation is just where it was.
      if (!opened.sameSession) this.messages.push({ who: "note", text: t("{engine} continues this conversation from here, with what was said so far.", { engine: this.engineName(provider) }) });
      this.paint();
    } catch (error) {
      if (source === this.sourceVersion) {
        this.messages.push({ who: "note", text: t("Could not switch the engine. The conversation stays with the one it had.") });
        this.paint();
      }
    } finally {
      this.navigating = false;
      this.paintHead(); this.paintSend(); this.changed();
    }
  }

  /** New, or another provider: the conversation so far stays saved, in the list. */
  private ask(what: ChatProvider | "new"): void {
    // A new conversation, or another engine for this one: switching engines waits for the reply.
    if (!this.canLeave() || (what !== "new" && this.busy) || this.opts.specialist?.state?.archived) return;
    void this.navigate({ provider: what === "new" ? null : what });
  }

  private async navigate(target: { id: number } | { provider: ChatProvider | null }): Promise<void> {
    if (!this.canLeave()) return;
    this.navigating = true;
    let source = this.sourceVersion;
    this.paintHead(); this.paintSend(); this.changed();
    try {
      await this.restore();
      if (source !== this.sourceVersion) return;
      source = this.sourceVersion;
      await this.flushDraft();
      if (source !== this.sourceVersion) return;
      if ("id" in target) {
        const opened = await this.backend.open(target.id, this.generation);
        if (source === this.sourceVersion) {
          this.load(opened, true);
          if (opened.handedFrom) {
            this.messages.push({ who: "note", text: t("{from} is not available here, so {engine} goes on with this conversation, with what was said so far.", { from: opened.handedFrom, engine: this.engineName(opened.provider) }) });
            this.paint();
          }
        }
      } else {
        const reset = await this.backend.reset(target.provider, this.generation);
        if (source !== this.sourceVersion) return;
        if (typeof reset !== "string") { this.generation = reset.generation; this.identify(reset); }
        this.cleared(typeof reset === "string" ? reset : reset.provider);
      }
    } catch (error) {
      this.fallbackNote = null;
      if (source === this.sourceVersion) {
        this.messages.push({ who: "note", text: REFERENCE_ERRORS.has(String(error)) ? t(String(error)) : t("Could not switch conversations. Your draft stays here.") });
        this.paint();
      }
    } finally {
      this.navigating = false;
      this.paintHead(); this.paintSend(); this.changed();
    }
  }

  /** A new conversation with `provider`, here or (synced) in the other window. */
  private cleared(provider: ChatProvider, draft?: ChatDraft | null): void {
    this.refreshResume();
    this.context = {};
    this.paintContext();
    this.queued = [];
    this.paintQueue();
    this.setupOpen = false;
    this.clearAnnouncement();
    this.historyRead++; this.historyPending = null; this.historyError = this.historyReadError = ""; this.renaming = this.deleting = null; this.renameDraft = null;
    this.cancelVoice();
    this.clearReaction();
    this.searching = false;
    this.mentions = [];
    this.closeMentions();
    this.conversationVersion++;
    this.sourceVersion++;
    this.liveEnded = false;
    this.input.value = "";
    this.files = [];
    this.provider = provider;
    this.busy = false;
    this.menuOpen = this.accessOpen = this.historyOpen = false;
    // The folder's pick for new conversations, not the one just left.
    this.picksFor = undefined;
    this.messages = [];
    this.started = false;
    this.modelOpen = false;
    this.native = this.nativeSetting;
    this.picked = false;
    if (this.opts.specialist) { this.folder = null; this.opts.specialist.choice = null; }
    if (this.pendingPlace) { this.folder = this.pendingPlace; this.picked = true; this.pendingPlace = null; }
    this.specialistChoiceRequest++;this.specialistChoiceSaving=false;
    this.specialistChoiceDraft=null;this.specialistChoiceError="";
    if (draft) this.restoreDraft(draft);
    if (this.fallbackNote) { this.messages.push({ who: "note", text: this.fallbackNote }); this.fallbackNote = null; }
    else queueMicrotask(() => this.fallBack());
    this.keepDraft();
    this.paint();
    this.changed();
  }

  /** Answers the waiting card with the user's words: a no the agent reads (or their choice). */
  private reply(m: Ask, text: string): void {
    if (m.answer || this.pendingAsk() !== m || !this.messages.includes(m) || !this.backend.reply) return;
    m.answer = "deny";
    m.replied = text;
    this.askNodes.delete(m);
    const version = this.sourceVersion;
    void this.backend.reply(m.id, text).catch(error => {
      if (version !== this.sourceVersion || !this.messages.includes(m)) return;
      m.answer = undefined; m.replied = undefined; this.askNodes.delete(m);
      this.messages.push({ who: "note", text: String(error) }); this.paint(); this.changed();
    });
    this.messages.push({ who: "you", at: Date.now(), text, files: [] });
    this.paint();
    this.reviewApproval();
    this.changed();
  }

  /** An option picked for one of the agent's questions; once each has one, they go back together. */
  private pickOption(m: Ask, index: number, option: string): void {
    // Only a click the user can see answers, as with Allow and Deny.
    if (m.answer || !m.questions || !this.enabled || !this.open || document.hidden) return;
    m.picks = [...(m.picks ?? m.questions.map(() => ""))];
    m.picks[index] = option;
    this.askNodes.delete(m);
    if (m.picks.every(Boolean)) {
      const text = m.questions.length === 1
        ? t("I chose: {answer}", { answer: m.picks[0] })
        : m.questions.map((q, i) => `${q.question} ${m.picks![i]}`).join("\n");
      this.reply(m, text);
    } else this.paint();
  }

  private answer(m: Ask, answer: ChatAnswer): void {
    if (m.answer || this.pendingAsk() !== m || !this.messages.includes(m) || !this.enabled || !this.open || document.hidden || !this.element.isConnected || this.element.offsetParent === null) return;
    m.answer = answer;
    this.askNodes.delete(m);
    Sound.play(answer === "deny" ? "deny" : "allow");
    const version = this.sourceVersion;
    void Promise.resolve(this.backend.decide(m.id, answer)).catch(error => {
      if (version !== this.sourceVersion || !this.messages.includes(m)) return;
      m.answer = undefined; this.askNodes.delete(m);
      this.messages.push({ who: "note", text: String(error) }); this.paint(); this.changed();
    });
    this.paint();
    this.reviewApproval();
    this.changed();
  }

  // ── Scrolling ────────────────────────────────────────────────────────────

  private atEnd(): boolean {
    return (
      this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight <
      FOLLOW_PX
    );
  }

  private toEnd(): void {
    this.following = true;
    this.lastScrollInput = -Infinity;
    this.log.scrollTop = this.log.scrollHeight;
    this.log.classList.toggle("scrolled", this.log.scrollTop > 2);
    this.jump.classList.remove("on");
  }

  /** After the log changed: keep following the end, or say there is more below. */
  private after(follow: boolean): void {
    // Check again after a queued stream repaint: user input outranks the earlier snapshot.
    const wait = SCROLL_COOLDOWN_MS - (performance.now() - this.lastScrollInput);
    if (follow && this.following) {
      if (wait <= 0) { this.toEnd(); return; }
      // Scrolling at the end right now: follow once the input settles, with no button meanwhile.
      window.clearTimeout(this.followTimer);
      this.followTimer = window.setTimeout(() => {
        this.followTimer = undefined;
        if (this.following && performance.now() - this.lastScrollInput >= SCROLL_COOLDOWN_MS) this.toEnd();
        else this.jump.classList.toggle("on", !this.atEnd());
      }, wait);
      return;
    }
    // The button only says there is more below what is on screen.
    this.jump.classList.toggle("on", !this.atEnd());
  }

  /** Measure content before the island measures its native hit region; menus never size the log. */
  fitContents(): void {
    this.sizeMentions();
    if (!this.compact || !this.element.isConnected) return;
    const top = this.log.scrollTop;
    const height = this.log.style.height;
    this.log.style.height = "auto";
    const content = this.messages.length || this.busy || this.provider === "api" ? this.log.scrollHeight : 0;
    this.log.style.height = height;
    // Quick opens with room to read and a footer menu opens with room to show itself: a resting
    // height, more while the model, folder or access menu is open (they open above the composer).
    const menu = this.modelOpen || this.menuOpen || this.accessOpen ? QUICK_MENU_ROOM : QUICK_REST;
    this.element.style.setProperty("--chat-content-height", `${Math.ceil(Math.max(content, menu))}px`);
    const foot = this.element.querySelector<HTMLElement>(".composer");
    const head = this.element.querySelector<HTMLElement>(".chat-head");
    this.element.style.setProperty("--chat-menu-height", `${Math.max(0, this.element.clientHeight - (foot?.offsetHeight ?? 0) - (head?.offsetHeight ?? 0) - 16)}px`);
    this.log.scrollTop = this.following && performance.now() - this.lastScrollInput >= SCROLL_COOLDOWN_MS
      ? this.log.scrollHeight : top;
  }

  // ── Painting ─────────────────────────────────────────────────────────────

  private grow(): void {
    const before = this.input.style.height;
    this.input.style.height = "auto";
    const line = parseFloat(getComputedStyle(this.input).lineHeight) || 18;
    const border = this.input.offsetHeight - this.input.clientHeight;
    this.input.style.height = `${Math.min(this.input.scrollHeight + border, line * MAX_INPUT_LINES + 16 + border)}px`;
    // Only a new line reshapes the island: a keystroke within one renders nothing else.
    if (this.input.style.height !== before) this.changed();
  }

  /** What a message's node shows: the same key, the same node. Cards and activity keep their own. */
  private nodeKey(m: Message): string | null {
    const last = m === this.messages[this.messages.length - 1];
    if (m.who === "zeca") {
      const signed = this.opts.window === "nest" && this.messages[this.messages.indexOf(m) - 1]?.who !== "zeca";
      const signature = signed ? [this.recipientName(), this.opts.specialist ? this.specialistEngineLabel() : this.name(this.provider)] : null;
      return JSON.stringify([m.text, !!m.error, !!m.retry, last, last && this.busy, signature]);
    }
    if (m.who === "you") return JSON.stringify([m.text, m.files, m === this.lastYou() && !this.busy]);
    if (m.who === "note") return m.text;
    return null;
  }

  private node(m: Message): HTMLElement {
    const key = this.nodeKey(m);
    const kept = key === null ? undefined : this.rendered.get(m);
    if (kept && kept.key === key) {
      // Put back in the log, its entrance must not play again.
      kept.node.classList.remove("message-enter");
      return kept.node;
    }
    const node = this.messageNode(m);
    if (!this.appeared.has(m) && (m.who === "you" || (m.who === "zeca" && !m.error))) node.classList.add("message-enter");
    this.appeared.add(m);
    if (key !== null) this.rendered.set(m, { key, node });
    return node;
  }

  private messageNode(m: Message): HTMLElement {
    if (m.who === "activity") return this.activityNode(m);
    if (m.who === "zeca") {
      const last = m === this.messages[this.messages.length - 1];
      if (m.error) {
        // Only the latest failure offers it: an older one was already followed by something else.
        if (!m.retry || !last || this.busy) return el("p", { class: "msg zeca error", text: m.text });
        const again = el("button", { class: "msg-tool", onclick: () => this.retry() }, icon("retry", 12, 2), el("span", { text: t("Try again") }));
        return el("div", { class: "msg zeca error" }, el("span", { text: m.text }), el("div", { class: "msg-tools" }, again));
      }
      // The latest reply, once it is whole, keeps its tools in view; the others show them on hover.
      const b = el("div", { class: `msg zeca${last && !this.busy ? " settled" : ""}` });
      // In the Nest's wide column a turn's reply is signed, so each one reads apart from the next.
      if (this.opts.window === "nest" && this.messages[this.messages.indexOf(m) - 1]?.who !== "zeca") b.append(this.signature());
      const body = (this.opts.render ?? renderFull)(m.text);
      if (this.compact) this.capTables(body);
      const tools = el("div", { class: "msg-tools" }, this.copyButton(m.text), stamp(m.at));
      // A saved conversation, between turns: a new one goes on from this reply, this one stays.
      if (this.backend.fork && this.started && !this.busy && !this.opts.specialist && m.text.trim()) {
        const fork = el("button", { class: "msg-tool", onclick: () => void this.forkFrom(m) }, icon("branch", 12, 2), el("span", { text: t("Fork from here") }));
        fork.title = t("Start a new conversation from this reply; this one stays as it is.");
        tools.append(fork);
      }
      b.append(body, tools);
      if (last && !this.busy && m.text.trim()) b.append(this.replySuggestions);
      return b;
    }
    if (m.who === "note" && m.worktree && this.backend.worktreePlan) {
      const from = m.worktree;
      return el("div", { class: "msg note note-act" }, el("p", { text: m.text }),
        el("button", { class: "btn secondary", text: t("Continue in a new worktree"), onclick: () => { this.offerWorktree(from); } }));
    }
    if (m.who === "note" && m.continues) {
      const { id, title } = m.continues;
      const back = el("button", { class: "msg-link", text: this.saved.find(c => c.id === id)?.title ?? title, onclick: () => { void this.openSaved(id); } });
      back.setAttribute("aria-label", t("Open {title}", { title: back.textContent ?? title }));
      return el("p", { class: "msg note note-link" }, el("span", { text: m.text }), back);
    }
    if (m.who === "note") return el("p", { class: "msg note", text: m.text });
    if (m.who === "you") {
      const tools = el("div", { class: "msg-tools" });
      const time = stamp(m.at);
      if (time) tools.append(time);
      if (m.text) {
        const copy = copyTextButton(m.text, "msg-tool", t("Copy message"));
        copy.prepend(icon("copy", 12, 2));
        tools.append(copy);
      }
      // The last one, between turns: back in the composer, to change and send again.
      if (m.text && m === this.lastYou() && !this.busy) {
        const edit = el("button", { class: "msg-tool", onclick: () => { this.recall(); this.input.focus(); } }, icon("retry", 12, 2), el("span", { text: t("Edit and send again") }));
        tools.append(edit);
      }
      return el(
        "div",
        { class: "msg you" },
        ...(tools.children.length ? [tools] : []),
        ...(m.text ? [el("span", { text: m.text })] : []),
        ...(m.files.length
          ? [
              el(
                "span",
                { class: "files" },
                ...m.files.map((f) =>
                  el(
                    "span",
                    { class: "file" },
                    icon("file", 11),
                    el("span", { text: shortName(f) }),
                  ),
                ),
              ),
            ]
          : []),
      );
    }
    return this.askNode(m);
  }

  private turnActivity(): ActivityMessage {
    let start = this.messages.length - 1;
    while (start >= 0 && this.messages[start].who !== "you") start--;
    // The turn reads in the order it ran: activity after words is a stretch of its own, below them.
    let at = this.messages.length - 1;
    while (at > start && this.messages[at].who !== "activity") at--;
    const said = this.messages.slice(Math.max(at, start) + 1).some(m => m.who === "zeca" && !m.error && !!m.text.trim());
    if (at > start && !said) return this.messages[at] as ActivityMessage;
    const activity: ActivityMessage = { who: "activity", data: emptyActivity(), ended: !this.busy };
    if (said) { this.messages.push(activity); this.replyBreak = true; }
    else this.messages.splice(start + 1, 0, activity);
    return activity;
  }

  private addActivity(event: ChatActivityEvent): void {
    applyActivity(this.turnActivity().data, event);
  }

  private activityNode(m: ActivityMessage): HTMLElement {
    let kept = this.activityNodes.get(m);
    if (!kept) {
      const summary = el("summary");
      const reasoning = el("pre", { class: "activity-reasoning" });
      reasoning.tabIndex = 0;
      reasoning.setAttribute("role", "region");
      reasoning.setAttribute("aria-label", t("Thinking details"));
      const tools = el("div", { class: "activity-tools" });
      const decisions = el("div", { class: "activity-decisions" });
      const warning = el("p", { class: "activity-warning" });
      const plan = el("ol", { class: "activity-plan" });
      plan.setAttribute("aria-label", t("Plan"));
      const node = el("details", { class: "chat-activity" }, summary,
        el("div", { class: "activity-body" }, plan, el("h4", { text: t("Thinking details") }), reasoning, tools, decisions, warning));
      node.addEventListener("toggle", () => this.changed());
      kept = { node, summary, reasoning, tools, decisions, warning, plan, toolNodes: new Map() };
      this.activityNodes.set(m, kept);
    }
    const { data } = m;
    // An ended stretch with nothing in it (an engine's empty thinking) is not saved, so it does not
    // show either: the conversation reads the same live and reopened.
    kept.node.hidden = m.ended && !data.reasoning.trim() && !data.tools.length && !data.decisions.length && !data.plan?.length;
    // How the turn worked, in one line: how long, how many tools, and while it runs, what it runs.
    // A subagent's steps (`sub:<call>:<id>`) sit inside the row of the call that launched it.
    const ids = new Set(data.tools.map(tool => tool.id));
    const parentOf = (id: string): string | undefined => {
      const call = /^sub:(.+?):/.exec(id)?.[1];
      if (!call) return undefined;
      return ids.has(`task:${call}`) ? `task:${call}` : ids.has(call) ? call : undefined;
    };
    const top = data.tools.filter(tool => !parentOf(tool.id)).length;
    const count = top === 1 ? t("1 tool") : top ? t("{n} tools", { n: top }) : "";
    const running = !m.ended ? [...data.tools].reverse().find(tool => tool.ok === null) : undefined;
    // Work the agent left running past its reply (background subagents, commands): the turn waits.
    const held = !m.ended ? data.tools.filter(tool => tool.id.startsWith("task:") && tool.ok === null) : [];
    const agents = held.filter(tool => tool.tool === "Agent").length;
    const headline = !m.ended
      ? agents === 1 && held.length === 1 ? t("Waiting on a subagent…")
        : agents === held.length && agents > 1 ? t("Waiting on {n} subagents…", { n: agents })
        : held.length ? t("Waiting on background work…")
        : t("Working…")
      : m.took !== undefined ? t("Worked for {time}", { time: duration(m.took) }) : t("Activity");
    kept.summary.replaceChildren(
      icon("chevron", 12, 2),
      el("span", { class: "activity-headline", text: headline }),
      ...(count ? [el("span", { class: "activity-took", text: count })] : []),
      ...(running ? [el("span", { class: "activity-now", text: `${running.tool} ${brief(running.detail)}`.trim() })] : []),
      // How far its plan is, on the closed line too.
      ...(data.plan?.length ? [el("span", { class: "activity-took", text: t("Plan {done} of {total}", { done: data.plan.filter(s => s.status === "completed").length, total: data.plan.length }) })] : []),
    );
    const steps = data.plan ?? [];
    kept.plan.hidden = !steps.length;
    const planKey = JSON.stringify(steps);
    if (kept.plan.dataset.key !== planKey) {
      kept.plan.dataset.key = planKey;
      kept.plan.replaceChildren(...steps.map(s => el("li", { class: `plan-step ${s.status}` },
        el("span", { class: "plan-mark" }, ...(s.status === "completed" ? [icon("check", 10, 3)] : [])),
        el("span", { text: s.text }))));
    }
    const reasoning = data.reasoning.trim() ? data.reasoning : t("This engine has not provided thinking details.");
    if (kept.reasoning.textContent !== reasoning) kept.reasoning.textContent = reasoning;
    const toolNodes = data.tools.map(tool => {
      const status = tool.ok === true ? t("Completed") : tool.ok === false ? t("Failed") : m.ended ? t("No result reported") : t("Running");
      let entry = kept!.toolNodes.get(tool.id);
      if (!entry) {
        const label = el("span", { class: "tool-status" });
        const target = el("span", { class: "tool-target", text: brief(tool.detail) });
        const counts = el("span", { class: "tool-counts" });
        // The change an edit makes, above what it returned.
        const diff = el("div", { class: "activity-diff" });
        diff.tabIndex = 0;
        diff.setAttribute("role", "region");
        diff.setAttribute("aria-label", t("Changes"));
        const detail = el("pre", { text: tool.detail || t("No arguments reported.") });
        detail.tabIndex = 0;
        detail.setAttribute("role", "region");
        detail.setAttribute("aria-label", tool.tool);
        // What it printed or returned, under its arguments, once it reports any.
        const output = el("pre", { class: "activity-output" });
        output.tabIndex = 0;
        output.setAttribute("role", "region");
        output.setAttribute("aria-label", t("Output"));
        // A subagent's own steps, when this row launched one.
        const kids = el("div", { class: "activity-children" });
        kids.setAttribute("role", "group");
        kids.setAttribute("aria-label", t("Its steps"));
        kids.hidden = true;
        const node = el("details", { class: "activity-tool" }, el("summary", {}, el("span", { class: "tool-name", text: tool.tool }), target, counts, label), detail, diff, output, kids);
        node.addEventListener("toggle", () => this.changed());
        entry = { node, status: label, detail, output, diff, counts, target, kids, shown: undefined };
        kept!.toolNodes.set(tool.id, entry);
      }
      entry.status.textContent = status;
      entry.status.classList.toggle("failed", tool.ok === false);
      entry.output.hidden = !tool.output;
      entry.diff.hidden = !tool.diff;
      if (tool.diff !== entry.shown) {
        entry.shown = tool.diff;
        const drawn = tool.diff ? diffNode(tool.diff) : null;
        entry.diff.replaceChildren(...(drawn ? [drawn.node] : []));
        entry.counts.replaceChildren(...(drawn ? [el("span", { class: "d-add", text: `+${drawn.added}` }), el("span", { class: "d-del", text: `−${drawn.removed}` })] : []));
        if (drawn) entry.counts.setAttribute("aria-label", t("{added} lines added, {removed} removed", { added: drawn.added, removed: drawn.removed }));
      }
      if (tool.output && entry.output.textContent !== tool.output) entry.output.textContent = tool.output;
      return { id: tool.id, node: entry.node };
    });
    const children = new Map<string, HTMLElement[]>();
    for (const { id, node } of toolNodes) {
      const parent = parentOf(id);
      if (parent) children.set(parent, [...(children.get(parent) ?? []), node]);
    }
    for (const [id, entry] of kept.toolNodes) {
      const mine = children.get(id) ?? [];
      entry.kids.hidden = !mine.length;
      if (entry.kids.children.length !== mine.length) entry.kids.replaceChildren(...mine);
    }
    const topNodes = toolNodes.filter(({ id }) => !parentOf(id)).map(({ node }) => node);
    if (kept.tools.children.length !== topNodes.length) kept.tools.replaceChildren(...topNodes);
    kept.decisions.replaceChildren(...data.decisions.map(d => {
      const text = d.by === "full-access" ? t("Ran with full access: {target}", { target: d.target })
        : d.by === "agent" ? t("Ran by the agent's own settings, without asking: {target}", { target: d.target })
        : d.by === "policy" ? (d.answer === "deny" ? t("Denied by your policy: {target}", { target: d.target }) : t("Allowed by your policy: {target}", { target: d.target }))
        : d.by === "conversation" || d.answer === "always" ? t("Allowed for this conversation: {target}", { target: d.target })
        : d.answer === "deny" ? t("You denied: {target}", { target: d.target }) : t("You allowed: {target}", { target: d.target });
      return el("p", { text });
    }));
    kept.warning.textContent = data.truncated ? t("Activity details were shortened to keep this conversation responsive.") : "";
    return kept.node;
  }

  hasWaitingApproval(): boolean {
    return this.messages.some(m => m.who === "ask" && !m.answer);
  }

  private pendingAsk(): Ask | undefined {
    const pending = this.messages.filter((m): m is Ask => m.who === "ask" && !m.answer);
    const selected = pending.find(m => m.id === this.selectedAsk) ?? pending[0];
    this.selectedAsk = selected?.id ?? null;
    return selected;
  }

  private reviewApproval(): void {
    const request = this.pendingAsk();
    const node = request && this.askNodes.get(request);
    if (!node) return;
    node.scrollIntoView?.({ block: "nearest" });
    node.querySelector<HTMLElement>(".code")?.scrollIntoView?.({ block: "nearest" });
    node.querySelector<HTMLButtonElement>(".actions button")?.focus({ preventScroll: true });
  }

  private paintApprovalQueue(): void {
    const pending = this.messages.filter((m): m is Ask => m.who === "ask" && !m.answer);
    const key = JSON.stringify([locale(), this.pendingAsk()?.id, pending.map(m => m.id)]);
    if (key === this.approvalQueueKey) return;
    this.approvalQueueKey = key;
    this.approvalQueue.classList.toggle("on", pending.length > 0);
    if (!pending.length) { this.approvalQueue.replaceChildren(); return; }
    const current = this.pendingAsk()!;
    const select = (step: number) => {
      this.selectedAsk = pending[(pending.indexOf(current) + step + pending.length) % pending.length].id;
      this.paint(); this.reviewApproval(); this.changed();
    };
    const review = el("button", { class: "approval-review", text: t("Review approval {index} of {total}", { index: pending.indexOf(current) + 1, total: pending.length }), onclick: () => this.reviewApproval() });
    const previous = el("button", { text: "‹", onclick: () => select(-1) });
    previous.setAttribute("aria-label", t("Previous approval"));
    const next = el("button", { text: "›", onclick: () => select(1) });
    next.setAttribute("aria-label", t("Next approval"));
    const settings = this.backend.openSettings ? el("button", { class: "approval-settings", text: t("Permissions"), onclick: () => this.backend.openSettings?.() }) : null;
    if (settings) settings.title = t("To reduce repeated requests, choose your policies in Settings. Destructive actions still ask.");
    this.approvalQueue.replaceChildren(review, ...(pending.length > 1 ? [previous, next] : []), ...(settings ? [settings] : []));
  }

  private askNode(m: Ask): HTMLElement {
    if (!m.answer && this.pendingAsk() !== m) return el("span", { class: "chat-hidden" });
    const kept = this.askNodes.get(m);
    if (kept) return kept;
    const diff =
      m.added || m.removed
        ? el(
            "span",
            { class: "diff" },
            el("span", { class: "add", text: `+${m.added}` }),
            el("span", { class: "del", text: `−${m.removed}` }),
          )
        : null;
    const kbd = (k: string | undefined) =>
      k ? el("span", { class: "kbd", text: k }) : null;
    const button = (
      text: string,
      kind: string,
      answer: ChatAnswer,
      keys: string | undefined,
    ) =>
      el(
        "button",
        { class: `btn ${kind}`, onclick: () => this.answer(m, answer) },
        el("span", { text }),
        kbd(keys),
      );
    const always = button(t("Always in this chat"), "secondary", "always", undefined);
    always.title = t("Allows this exact command again, without asking, until this conversation ends. A different command still asks.");
    const settled: Record<ChatAnswer, string> = {
      allow: t("Allowed"),
      deny: t("Denied"),
      always: t("Allowed for this conversation"),
    };
    const githubChange = this.provider === "api" && !this.opts.specialist && Object.hasOwn(GITHUB_CONTROL_EFFECT, m.tool);
    const description = githubChange ? t(GITHUB_CONTROL_EFFECT[m.tool]) : m.description;
    const asking = !!m.questions?.length;
    const questions = asking
      ? el("div", { class: "ask-questions" }, ...m.questions!.map((q, i) =>
          el("div", { class: "ask-question" },
            el("p", { class: "ask-question-text", text: q.question }),
            el("div", { class: "ask-options" }, ...q.options.map(option => {
              const picked = m.picks?.[i] === option;
              const b = el("button", { class: `btn ${picked ? "primary" : "secondary"}`, text: option, onclick: () => this.pickOption(m, i, option) });
              b.disabled = !!m.answer;
              return b;
            })),
          )),
          m.answer ? null : el("p", { class: "ask-hint", text: t("Or type your own answer below and press Enter.") }))
      : null;
    const operation = el("pre", { class: "code", text: m.full ? `${m.tool} · ${m.full}` : m.target });
    operation.tabIndex = 0;
    operation.setAttribute("role", "region");
    operation.setAttribute("aria-label", t("Code"));
    const card = el(
      "div",
      { class: `ask${m.answer ? ` ${m.answer === "always" ? "allow" : m.answer}` : ""}` },
      el(
        "div",
        { class: "who" },
        el("span", { class: "ask-heading" },
          el("span", { class: "ask-state", text: asking ? (m.answer ? t("Question answered") : t("Question")) : m.answer ? t("Permission answered") : t("Permission required") }),
          el("span", { class: "label", text: asks(m.tool, this.opts.specialist ? this.recipientName() : undefined) }),
        ),
        diff,
      ),
      el("div", { class: "ask-context" }, el("span", { text: githubChange ? t("Repository") : t("Folder") }),
        el("code", { text: githubChange ? m.target.split(" · ")[0] : this.folder ?? t("An empty folder") })),
      ...(m.outside
        ? [
            el("div", {
              class: "ask-outside",
              text: t("This conversation read content from outside ({tool}). It may be steering this request: check it carefully.", { tool: m.outside === "attachments" ? t("Attachments") : m.outside }),
            }),
          ]
        : []),
      ...(m.fetches
        ? [
            el("div", {
              class: "ask-outside ask-fetches",
              text: t("{tool} reads content from outside this computer. What it reads may try to steer this conversation: check the requests that follow carefully.", { tool: m.tool }),
            }),
          ]
        : []),
      ...(description && !asking
        ? [el("div", { class: "ask-what", text: description })]
        : []),
      asking ? questions : operation,
      m.answer
        ? el(
            "div",
            { class: `settled-label ${m.answer === "always" ? "allow" : m.answer}` },
            icon(m.answer === "deny" ? "close" : "check", 12, 2.6),
            el("span", { text: m.cancelled ? t("Cancelled") : m.replied ? t("Answered: {text}", { text: m.replied }) : settled[m.answer] }),
          )
        : el(
            "div",
            { class: "actions" },
            asking ? null : button(t("Deny"), !m.always || m.outside ? "primary" : "secondary", "deny", this.keys.deny),
            asking ? button(t("Skip the question"), "secondary", "deny", undefined)
            : !m.always || m.outside
              ? (() => { const b = button(t("Allow"), "secondary allow-by-click", "allow", undefined); b.append(clickOnly()); return b; })()
              : button(t("Allow"), "primary", "allow", this.keys.allow),
            m.always ? el("details", { class: "ask-more" }, el("summary", { class: "btn secondary", text: t("More choices") }), always) : null,
          ),
    );
    if (m.answer) {
      const receipt = el("details", { class: "approval-receipt" }, el("summary", { text: `${m.cancelled ? t("Cancelled") : settled[m.answer]} · ${m.tool}` }), card);
      receipt.addEventListener("toggle", () => this.changed());
      this.askNodes.set(m, receipt);
      return receipt;
    }
    if (!this.appeared.has(m)) card.classList.add("approval-enter");
    card.addEventListener("animationend", event => { if (event.target === card) card.classList.remove("approval-enter"); });
    this.askNodes.set(m, card);
    return card;
  }

  /** Re-renders one message in place. */
  private replace(i: number): void {
    const m = this.messages[i];
    const next = this.node(m);
    // Keep the bubble itself: streaming must not cancel and restart its entrance.
    const current = this.nodes[i];
    if (!current || current === next) return;
    current.replaceChildren(...Array.from(next.childNodes));
    const key = this.nodeKey(m);
    if (key !== null) this.rendered.set(m, { key, node: current });
  }

  /** The API choice only while a key is saved (or while its conversation is open). */
  private providers(): ChatProvider[] {
    // The ACP agents installed here join the CLIs (OpenCode, Qwen Code…), the current one always.
    const acp: ChatProvider[] = (this.engines?.acp ?? []).map((a) => a.id);
    if (this.provider.startsWith("acp:") && !acp.includes(this.provider)) acp.push(this.provider);
    return [
      "claude", "codex", ...acp,
      ...(this.api.ready || this.provider === "api" ? ["api" as const] : []),
    ];
  }

  private async loadSaved(): Promise<void> {
    const read = ++this.historyRead;
    try {
      const saved = await this.backend.conversations();
      if (read !== this.historyRead) return;
      this.saved = saved;
      this.historyReadError = "";
    } catch (error) {
      if (read !== this.historyRead) return;
      this.historyReadError = t("Could not load conversations. Try again.");
    }
    this.paintHead();
    this.changed();
  }

  /** Goes on with a saved conversation, as it was. */
  private async openSaved(id: number): Promise<void> {
    await this.navigate({ id });
  }

  private identify(c: Pick<OpenedConversation, "profileTitle" | "profileRevision" | "profileSpecies" | "profileLook">): void {
    const profile = this.opts.specialist;
    if (!profile) return;
    profile.name = c.profileTitle ?? profile.name;
    profile.revision = c.profileRevision ?? profile.revision;
    profile.species = c.profileSpecies ?? profile.species;
    profile.look = c.profileLook ?? profile.look;
  }

  /** Shows a saved conversation, as it was: opened here, in the other window, or the Nest's start. */
  load(c: OpenedConversation, clearDraft = false, preserveLive = false): void {
    if (!preserveLive) { this.context = {}; this.paintContext(); }
    this.refreshResume();
    if (!preserveLive) this.setupOpen = false;
    if (!preserveLive) this.clearAnnouncement();
    this.historyRead++; this.historyPending = null; this.historyError = this.historyReadError = ""; this.renaming = this.deleting = null; this.renameDraft = null;
    this.specialistChoiceRequest++;this.specialistChoiceSaving=false;
    if (clearDraft) this.cancelVoice();
    this.generation = c.generation;
    this.identify(c);
    if (!preserveLive) {
      this.clearReaction();
      this.searching = c.busy && !!c.tools;
    }
    this.conversationVersion++;
    this.sourceVersion++;
    if (clearDraft) {
      this.input.value = "";
      this.mentions = [];
      this.closeMentions();
      this.files = [];
    }
    this.menuOpen = this.modelOpen = this.accessOpen = this.historyOpen = false;
    if (!preserveLive) this.busy = false;
    this.provider = c.provider;
    // Pinned to its API provider, whatever Settings chose since.
    if (c.provider === "api") this.api = { ...this.api, label: c.label };
    this.folder = c.folder;
    this.picked = true;
    this.started = c.started || !!this.opts.specialist;
    // Its own model and effort, not the folder's pick for new conversations.
    this.picksFor = c.folder;
    this.picksSeq++;
    this.picks = { [c.provider]: { model: c.model, effort: c.effort } };
    const saved = c.lines.map((l): Message => {
      if (l.who === "you") return { who: "you", text: l.text, files: l.files, at: l.ms };
      if (l.who === "error") return { who: "zeca", text: l.text, error: true, at: l.ms };
      if (l.who === "activity") return { who: "activity", data: readActivity(l.text), ended: true };
      if (l.who === "stopped") return { who: "note", text: t("Stopped.") };
      if (l.who === "continued") return { who: "note", text: t("This conversation continues an earlier one."), continues: continuedLink(l.text) };
      return { who: "zeca", text: l.text, at: l.ms };
    });
    for (const message of saved) this.appeared.add(message);
    if (preserveLive) {
      // The owner is unchanged: bind its source without replacing newer cards or ending events.
      this.messages = [...saved, ...this.messages];
      if (!this.busy && c.busy && !this.liveEnded) {
        this.busy = true;
        this.turnSince = Clock.now();
      }
      this.paint();
      this.changed();
      return;
    }
    this.liveEnded = false;
    this.messages = saved;
    // Opened mid-turn: the reply so far and the cards waiting; the rest streams in.
    if (c.busy) {
      this.busy = true;
      // Its start is not known here: counted from now.
      this.turnSince = Clock.now();
      if (c.activity) this.messages.push({ who: "activity", data: readActivity(JSON.stringify(c.activity)), ended: false });
      if (c.partial) this.messages.push({ who: "zeca", text: c.partial });
      for (const w of c.waiting)
        this.messages.push({ who: "ask", id: w.id, tool: w.tool, target: w.target, description: w.description ?? null, full: w.full ?? null, added: w.added ?? 0, removed: w.removed ?? 0, always: w.always ?? false, outside: w.outside, fetches: w.fetches ?? false });
    }
    if (clearDraft) this.keepDraft();
    for (const message of this.messages) this.appeared.add(message);
    this.paint();
    this.toEnd();
    this.changed();
  }

  private async writeHistory(id: number, title?: string): Promise<boolean> {
    if (this.busy || this.navigating || this.historyPending) return false;
    const request = Symbol();
    const source = this.sourceVersion;
    this.historyPending = request; this.historyError = "";
    this.paintHead(); this.changed();
    try {
      if (title !== undefined) await this.backend.rename(id, title);
      else {
        const result = await this.backend.remove(id);
        if (source !== this.sourceVersion) return false;
        const current = typeof result === "boolean" ? result : result.current;
        if (current) {
          if (typeof result !== "boolean") { this.generation = result.generation; this.identify(result); }
          this.folder = null;
          this.cleared(typeof result === "boolean" ? this.provider : result.provider);
        }
      }
      if (source === this.sourceVersion) {
        this.renaming = this.deleting = null; this.renameDraft = null;
      }
      await this.loadSaved();
      return true;
    } catch (error) {
      if (source === this.sourceVersion) this.historyError = REFERENCE_ERRORS.has(String(error)) ? t(String(error)) : t("Could not save this history change. Try again.");
      return false;
    } finally {
      if (this.historyPending === request) this.historyPending = null;
      this.paintHead(); this.changed();
    }
  }

  private paintHistory(): void {
    this.historyButton.classList.toggle("on", this.historyOpen);
    this.historyMenu.classList.toggle("on", this.historyOpen);
    if (!this.historyOpen) return;
    const row = (c: ConversationView): HTMLElement => {
      const place = c.folder ? t("{engine} in {folder}", { engine: c.label, folder: folderName(c.folder) }) : c.label;
      // When it was last used tells two conversations of the same title apart.
      const when = c.updatedMs ? new Date(c.updatedMs).toLocaleDateString(locale(), { day: "numeric", month: "short" }) : "";
      const where = when ? `${place} · ${when}` : place;
      if (this.renaming === c.id) {
        const input = document.createElement("input");
        input.className = "rename";
        input.setAttribute("aria-label", t("Rename"));
        input.dataset.choice = `rename:${c.id}`;
        input.value = this.renameDraft ?? c.title;
        input.disabled = !!this.historyPending;
        input.addEventListener("input", () => { this.renameDraft = input.value; });
        input.addEventListener("keydown", (e) => {
          if (e.isComposing || e.keyCode === 229) return;
          if (e.key === "Enter") {
            e.preventDefault();
            const title = input.value.trim();
            this.renameDraft = input.value;
            if (title) void this.writeHistory(c.id, title);
          } else if (e.key === "Escape") {
            // The island's own Escape closes the chat: this one only ends the renaming.
            e.stopPropagation();
            if (this.historyPending) return;
            this.renaming = null; this.renameDraft = null;
            this.paintHead();
            this.changed();
          }
        });
        queueMicrotask(() => input.focus());
        return el("div", { class: "saved-row" }, input);
      }
      const edit = el("button", { class: "ghost icon", onclick: () => { if (this.historyPending) return; this.renaming = c.id; this.deleting = null; this.renameDraft = null; this.historyError = ""; this.paintHead(); this.changed(); } });
      edit.append(icon("pencil", 12, 2));
      edit.title = t("Rename");
      edit.setAttribute("aria-label", t("Rename {title}", { title: c.title }));
      const remove =
        this.deleting === c.id
          ? el("button", {
              class: "ghost danger",
              text: t("Delete"),
              onclick: () => void this.writeHistory(c.id),
            })
          : el("button", { class: "ghost icon", onclick: () => { if (this.historyPending) return; this.deleting = c.id; this.renaming = null; this.historyError = ""; this.paintHead(); this.changed(); } });
      if (this.deleting !== c.id) {
        // A bin, not a cross: a cross reads as "close", and this one deletes (after a second click).
        remove.append(icon("trash", 12, 2));
        remove.title = t("Delete");
        remove.setAttribute("aria-label", t("Delete {title}", { title: c.title }));
      }
      edit.disabled = remove.disabled = !!this.historyPending;
      this.choice(edit, `rename-button:${c.id}`);
      this.choice(remove, `delete:${c.id}`);
      return el(
        "div",
        { class: `saved-row${c.current ? " on" : ""}` },
        this.choice(el(
          "button",
          { class: "saved-open", onclick: () => void this.openSaved(c.id) },
          el("span", { class: "saved-title" }, c.pinned ? icon("pin", 11, 2) : null, document.createTextNode(c.title)),
          el("span", { class: "saved-where", text: where }),
        ), `conversation:${c.id}`),
        edit,
        remove,
      );
    };
    const error = this.historyError || this.historyReadError;
    // Archived ones live in the Nest's Archived list; pinned ones come first (T2). Quick keeps fifty.
    const listed = [...this.saved.filter(c => c.pinned && !c.archived), ...this.saved.filter(c => !c.pinned && !c.archived)].slice(0, 50);
    this.historyMenu.setAttribute("aria-busy", String(!!this.historyPending));
    // t3code's *Copy thread*: the open conversation as Markdown, what was said, not how it is drawn.
    const said = this.messages.some(m => (m.who === "you" || m.who === "zeca") && m.text.trim());
    const copy = said ? copyTextButton(() => this.markdown(), "saved-copy", t("Copy this conversation as Markdown"), t("Copy as Markdown")) : null;
    copy?.prepend(icon("copy", 12, 2));
    // A long conversation goes on in a fresh one that starts from what was said (section 4, step 5).
    const goOn = this.canContinueNew()
      ? el("button", { class: "saved-copy saved-continue", onclick: () => void this.continueNew() }, icon("branch", 12, 2), el("span", { text: t("Continue in a new conversation") }))
      : null;
    if (goOn) goOn.title = t("A new conversation in the same folder, with the same engine, starts from what was said here. This one stays as it is.");
    this.historyMenu.replaceChildren(
      el("span", { class: "menu-label", text: t("Conversations") }),
      ...(copy ? [copy] : []),
      ...(goOn ? [goOn] : []),
      ...(error ? [el("span", { class: "saved-empty", text: error })] : []),
      ...(listed.length
        ? listed.map(row)
        : [el("span", { class: "saved-empty", text: t("No saved conversations yet.") })]),
    );
    if (error) this.historyMenu.querySelector(".saved-empty")?.setAttribute("role", "alert");
  }

  /** Zeca's head and name over a reply, with the engine that wrote it. */
  private signature(): HTMLElement {
    const face = el("img", { class: "msg-face" });
    face.alt = "";
    face.src = faceImage(this.specialistAppearance() ?? ZECA);
    face.classList.toggle("msg-face-profile", !!this.opts.specialist);
    return el("div", { class: "msg-who" }, face, el("span", { class: "msg-name", text: this.recipientName() }), el("span", { class: "msg-engine", text: this.opts.specialist ? this.specialistEngineLabel() : this.name(this.provider) }));
  }

  /** The open conversation as Markdown: its title, then each turn under who said it. Notes,
   *  tools and questions stay out; a reply is copied as written. */
  private markdown(): string {
    const title = this.saved.find(c => c.current)?.title;
    const parts = title ? [`# ${title}`] : [];
    for (const m of this.messages) {
      if ((m.who !== "you" && m.who !== "zeca") || !m.text.trim()) continue;
      parts.push(`**${m.who === "you" ? t("You") : this.recipientName()}**`, m.text.trim());
    }
    return parts.join("\n\n") + "\n";
  }

  /** Quick is for short answers: a table past QUICK_TABLE_ROWS rows shows its first ones and offers
   *  the whole of it in the Room, where there is room to read it. */
  private capTables(body: DocumentFragment | HTMLElement): void {
    for (const table of body.querySelectorAll<HTMLTableElement>("table")) {
      const rows = [...table.querySelectorAll<HTMLElement>("tr")].filter(row => row.parentElement?.tagName === "TBODY");
      if (rows.length <= QUICK_TABLE_ROWS) continue;
      for (const row of rows.slice(QUICK_TABLE_ROWS)) row.hidden = true;
      const more = el("button", { class: "ghost table-more", onclick: () => this.backend.openNest?.() },
        el("span", { text: t("See all {n} rows in the Nest", { n: rows.length }) }), icon("openOut", 12, 2));
      if (!this.backend.openNest) more.hidden = true;
      // The table sits in its scrolling region (`.table`); the action goes after that region.
      const region = table.parentElement?.classList.contains("table") ? table.parentElement : table;
      region.after(more);
    }
  }

  /** Copies a whole reply, as Markdown: what was written, not how it is drawn. */
  private copyButton(text: string): HTMLElement {
    const button = copyTextButton(text, "msg-tool", t("Copy reply"));
    button.prepend(icon("copy", 12, 2));
    return button;
  }

  /** The paperclip: the file chooser, the files then swallowed as a drop's. */
  private attachButton(): HTMLElement {
    let picking = false;
    const b = el("button", { class: "attach", onclick: () => {
      if (!this.backend.chooseFiles) { this.backend.pickFiles?.(t("Attach a file")); return; }
      if (picking || this.navigating || this.profileBlocked()) return;
      const source = this.sourceVersion;
      picking = true; b.dataset.picking = "true"; b.disabled = true;
      void this.restore().then(async () => {
        if (source !== this.sourceVersion || this.profileBlocked()) return;
        const picked = await this.backend.chooseFiles!(t("Attach a file"), this.generation);
        if (source === this.sourceVersion && picked.generation === this.generation && !this.profileBlocked() && (picked.copied.length > 0 || picked.refused.length > 0))
          this.attach(picked.copied, picked.refused);
      }).catch(error => {
        if (source !== this.sourceVersion) return;
        this.messages.push({ who: "note", text: REFERENCE_ERRORS.has(String(error)) ? t(String(error)) : t("Could not choose files. Your draft stays here.") });
        this.paint(); this.changed();
      }).finally(() => { picking = false; delete b.dataset.picking; b.disabled = this.navigating || this.profileBlocked(); });
    } }, icon("clip", 16, 1.8), this.attachLabel);
    b.title = t("Attach a file"); b.setAttribute("aria-label", t("Attach a file"));
    return b;
  }

  private nestButton(): HTMLElement {
    const b = el("button", { class: "ghost history open-room", onclick: () => this.backend.openNest?.() });
    b.append(icon("openOut", 14, 2));
    b.title = t("Open in the Nest");
    b.setAttribute("aria-label", b.title);
    return b;
  }

  /** The picks for the folder now chosen, read once per folder. */
  private loadPicks(): void {
    const folder = this.folder;
    if (this.picksFor === folder) return;
    this.picksFor = folder;
    this.picks = {};
    const seq = ++this.picksSeq;
    void this.backend.pick(folder).then(
      (picks) => {
        if (seq !== this.picksSeq) return;
        this.picks = picks;
        this.paintHead();
        this.changed();
      },
      () => {},
    );
    // A new conversation in a project starts with the engine its defaults name (section 4).
    if (folder && folder !== this.projectEngineFor && this.backend.projectEngine && !this.started && !this.opts.specialist)
      void this.backend.projectEngine(folder).then(engine => {
        if (seq !== this.picksSeq || !engine || engine === this.provider) return;
        if (this.started || this.busy || this.navigating || this.historyPending || this.folder !== folder) return;
        this.projectEngineFor = folder;
        this.ask(engine);
      }, () => {});
  }

  /** The provider's models, asked once (Codex asks the codex the user logged into). */
  private loadModels(provider: ChatProvider): void {
    if (provider === "api" || this.models[provider]) return;
    this.models[provider] = [];
    this.modelsFailed[provider] = false;
    void this.backend.models(provider, this.folder).then(
      (models) => {
        this.models[provider] = models;
        this.paintHead();
        this.changed();
      },
      () => {
        // Asked again next time the picker opens.
        this.modelsFailed[provider] = true;
        this.paintHead();
        this.changed();
      },
    );
  }

  private choose(pick: ChatPick, provider: ChatProvider = this.provider): void {
    const before = this.picks;
    this.picks = { ...this.picks, [provider]: pick };
    // A read still on its way has the old picks.
    this.picksSeq++;
    this.backend.setPick(this.folder, provider, pick).catch(() => {
      // Not saved: the turn would run without it, so the picker says so too.
      if (this.picks[provider] === pick) this.picks = before;
      this.paintHead();
      this.changed();
    });
    this.paintHead();
    this.changed();
  }

  private paintSpecialistChoice(): void {
    const defaults = this.opts.specialist?.state?.defaults ?? { executor: "claude" as const, model: null, effort: null };
    const draft = this.specialistUseDefaults ? structuredClone(defaults)
      : this.specialistChoiceDraft ??= structuredClone(this.specialistDefaults());
    const form = el("form", { class: "specialist-choice" });
    const useDefaults = el("input"); useDefaults.dataset.choice = "specialist:defaults"; useDefaults.type = "checkbox"; useDefaults.checked = this.specialistUseDefaults;
    useDefaults.disabled = this.specialistChoiceSaving;
    useDefaults.addEventListener("change", () => { this.specialistUseDefaults = useDefaults.checked; this.paintHead(); });
    const executor = el("select"); executor.dataset.choice = "specialist:executor"; executor.setAttribute("aria-label", t("Executor"));
    const executors: [string, string, boolean][] = [
      ["claude", "Claude Code", false], ["codex", "Codex", false],
      ...(this.opts.specialist?.providers ?? []).map(p => [`api:${p.id}`, p.label, false] as [string, string, boolean]),
    ];
    for (const [value, label, disabled] of executors) {
      const option = el("option", { text: label }); option.value = value; option.disabled = disabled; executor.append(option);
    }
    executor.value = draft.executor === "api" ? `api:${draft.provider}` : draft.executor;
    executor.disabled = this.specialistUseDefaults || this.specialistChoiceSaving;
    executor.addEventListener("change", () => {
      this.specialistChoiceDraft = executor.value.startsWith("api:")
        ? { executor: "api", provider: executor.value.slice(4), model: null }
        : { executor: executor.value === "codex" ? "codex" : "claude", model: null, effort: null };
      this.paintHead();
    });
    // Empty runs the executor's own default: named here, as the chat's picker names it.
    if (draft.executor !== "api") this.loadModels(draft.executor);
    const real = draft.executor === "api" ? null : running({ model: draft.model, effort: draft.effort }, this.models[draft.executor] ?? []);
    const model = el("input"); model.dataset.choice = "specialist:model"; model.type = "text"; model.value = draft.model ?? ""; model.maxLength = 100;
    model.setAttribute("aria-label", t("Model"));
    model.placeholder = real?.model && !draft.model ? modelName(real.model.label) : t("Use the executor default");
    model.disabled = this.specialistUseDefaults || this.specialistChoiceSaving;
    model.addEventListener("input", () => { draft.model = model.value.trim() || null; });
    const fields = el("div", { class: "specialist-choice-fields" },
      el("label", {}, el("span", { text: t("Executor") }), executor),
      el("label", {}, el("span", { text: t("Model") }), model));
    if (draft.executor !== "api") {
      const effort = el("select"); effort.dataset.choice = "specialist:effort"; effort.setAttribute("aria-label", t("Effort"));
      const own = real?.model?.defaultEffort;
      for (const [value, label] of [["", own ? t(EFFORTS[own] ?? own) : t("Default effort")], ...Object.entries(EFFORTS).filter(([value]) => value !== own).map(([value, label]) => [value, t(label)])]) {
        const option = el("option", { text: label }); option.value = value; effort.append(option);
      }
      effort.value = draft.effort && draft.effort !== own ? draft.effort : ""; effort.disabled = this.specialistUseDefaults || this.specialistChoiceSaving;
      effort.addEventListener("change", () => { draft.effort = effort.value || null; });
      fields.append(el("label", {}, el("span", { text: t("Effort") }), effort));
    }
    const apply = el("button", { class: "menu-item specialist-choice-apply",
      text: this.specialistChoiceSaving ? t("Saving…") : t("Apply to this conversation") });
    apply.dataset.choice = "specialist:apply"; apply.type = "submit"; apply.disabled = this.specialistChoiceSaving;
    form.append(el("strong", { text: t("Conversation setup") }),
      el("label", { class: "specialist-choice-defaults" }, useDefaults, el("span", { text: t("Use agent defaults") })), fields,
      el("p", { class: "menu-hint", text: t("This changes only this conversation. The agent's defaults stay unchanged.") }), apply);
    if (this.specialistChoiceError) {
      const error = el("p", { class: "specialist-choice-error", text: this.specialistChoiceError });
      error.setAttribute("role", "alert"); form.append(error);
    }
    form.addEventListener("submit", event => { event.preventDefault(); void this.saveSpecialistChoice(); });
    this.modelMenu.replaceChildren(form);
  }

  private async saveSpecialistChoice(): Promise<void> {
    if (this.started || this.busy || this.specialistChoiceSaving || !this.backend.setSpecialistChoice || !this.opts.specialist) return;
    const source = this.sourceVersion;
    const request = ++this.specialistChoiceRequest;
    const choice = this.specialistUseDefaults ? null : structuredClone(this.specialistChoiceDraft ?? this.specialistDefaults());
    this.specialistChoiceSaving = true; this.specialistChoiceError = ""; this.paintHead(); this.paintSend();
    try {
      await this.flushDraft();
      if (source !== this.sourceVersion) return;
      const saved = await this.backend.setSpecialistChoice(choice, this.generation);
      if (source !== this.sourceVersion) return;
      this.generation = saved.generation; this.sourceVersion++;
      this.opts.specialist.choice = saved.choice ?? null; this.modelOpen = false;
      this.paintHead(); this.keepDraft();
    } catch (error) {
      if (source === this.sourceVersion) this.specialistChoiceError = REFERENCE_ERRORS.has(String(error))
        ? t(String(error)) : t("Could not update this conversation. Your previous choice is still active.");
    } finally {
      if (request === this.specialistChoiceRequest) {
        this.specialistChoiceSaving = false; this.paintHead(); this.paintSend(); this.changed();
      }
    }
  }

  private paintModel(api: boolean): void {
    if (this.opts.specialist) {
      this.modelButton.classList.add("engine");
      const defaults = this.specialistDefaults();
      const model = this.started ? this.picks[this.provider]?.model : defaults?.model;
      const label = this.specialistEngineLabel();
      this.modelButton.replaceChildren(el("span", { class: `engine-dot ${this.provider}` }), el("span", { class: "engine-labels", text: label }), ...(model ? [el("span", { class: "model-name", text: model })] : []));
      this.modelButton.disabled = this.navigating || this.started || this.specialistChoiceSaving || !!this.opts.specialist.state?.archived || !this.backend.setSpecialistChoice;
      this.modelButton.setAttribute("aria-label", label);
      this.modelButton.setAttribute("aria-expanded", String(this.modelOpen && !this.started));
      this.modelMenu.classList.toggle("on", this.modelOpen && !this.started);
      if (this.modelOpen && !this.started) this.paintSpecialistChoice();
      return;
    }
    // Read for every engine: the button names the model that runs, its CLI's default included.
    this.loadModels(this.provider);
    const pick = this.picks[this.provider] ?? {};
    const choices = this.models[this.provider] ?? [];
    const real = running(pick, choices);
    const model = real.id ? modelName(real.model?.label ?? real.id) : t("Default model");
    const label = real.effort ? `${model} · ${t(EFFORTS[real.effort] ?? real.effort)}` : model;
    {
      // One control retains the engine, model and effort; Quick stacks its labels to save width.
      this.modelButton.classList.add("engine");
      this.modelButton.replaceChildren(
        brandMark(this.provider === "api" ? this.api.label : this.provider, this.engineName(this.provider), 16),
        el("span", { class: "engine-labels" },
          el("span", { class: "engine-name", text: this.engineName(this.provider) }),
          ...(api ? [] : [el("span", { class: "engine-model", text: label })]),
        ),
        this.planUsage,
        icon("chevronDown", 11, 2.2),
      );
      this.selectionLabel = api ? this.engineName(this.provider) : t("{engine}, {model}", { engine: this.engineName(this.provider), model: label });
      this.modelButton.setAttribute("aria-expanded", String(this.modelOpen));
    }
    this.paintUsage();
    this.modelMenu.classList.toggle("on", this.modelOpen);
    if (!this.modelOpen) return;
    // Two panes, as t3code's picker: the engines on the left, the chosen one's models on the right
    // (searchable, starred first), and its effort in one row under them. Looking at another
    // engine's models does not switch yet; picking one of its models does.
    const browsing = this.browsing && this.providers().includes(this.browsing) ? this.browsing : this.provider;
    if (browsing !== "api") this.loadModels(browsing);
    const ready = (p: ChatProvider) => {
      const state = p === "api" ? null : p.startsWith("acp:") ? "installed" as const : this.engines?.[p as "claude" | "codex"];
      return { state, ok: p === "api" ? this.api.ready : state === "signed-in" || state === "installed" && p.startsWith("acp:") };
    };
    const switchTo = (p: ChatProvider) => {
      if (p === this.provider) return;
      // Mid-reply nothing switches (ask waits for the turn). A started conversation goes on with
      // the other engine; an empty one simply starts with it.
      if (this.started && !this.opts.specialist && this.backend.switchEngine) void this.switchEngine(p);
      else this.ask(p);
    };
    const engineRow = (p: ChatProvider) => {
      const { state, ok } = ready(p);
      const b = el("button", {
        class: `menu-item engine-row${p === browsing ? " on" : ""}${p === this.provider ? " current" : ""}`,
        onclick: () => {
          if (p === "api") { this.modelOpen = false; switchTo(p); this.paintHead(); this.changed(); return; }
          this.browsing = p; this.modelQuery = ""; this.modelsAll = false;
          this.paintHead();
          [...this.modelMenu.querySelectorAll<HTMLElement>(".engine-row")].find(n => n.dataset.choice === `engine:${p}`)?.focus({ preventScroll: true });
        },
      },
        brandMark(p === "api" ? this.api.label : p, this.engineName(p), 16),
        el("span", { class: "engine-row-name", text: this.engineName(p) }),
        el("span", { class: `engine-dot-state${ok ? " ok" : state === "missing" ? " off" : ""}` }));
      b.title = p === "api"
        ? t("{provider} through its API. It only talks: no commands, no edits. Change it in Settings → Chat & voice.", { provider: this.api.label })
        : state ? t(ENGINE_STATE[state]) : "";
      return this.choice(b, `engine:${p}`, p === browsing);
    };
    const settings = this.backend.openSettings;
    const providers = this.providers();
    const enginesPane = el("div", { class: "picker-engines" },
      ...providers.map(engineRow),
      settings ? el("button", { class: "menu-item engine-settings", onclick: () => { this.modelOpen = false; this.paintHead(); this.changed(); settings(); } },
        icon("gear", 13, 2), el("span", { text: t("Settings") })) : null);
    enginesPane.setAttribute("role", "group");
    enginesPane.setAttribute("aria-label", t("Engines"));

    // The right pane: what the browsed engine needs first (its sign-in), then its models.
    const { state } = ready(browsing);
    const acpSignIn = ACP_SIGN_IN[browsing];
    const needsSignIn = ((state === "installed" && (browsing === "claude" || browsing === "codex")) || !!acpSignIn) && !!this.backend.signIn;
    const signIn = needsSignIn ? el("button", {
      class: "menu-item engine-sign-in",
      onclick: () => {
        this.backend.signIn?.(browsing, this.folder).then(
          () => { this.engines = null; },
          () => { this.messages.push({ who: "note", text: this.noTerminal(acpSignIn ?? (browsing === "claude" ? "claude auth login" : "codex login"), this.engines?.distro ?? null) }); this.paint(); },
        );
      },
    }, icon("terminal", 13, 2), el("span", { text: t("Sign in") })) : null;
    if (signIn) signIn.title = t("Opens a terminal with {engine}'s own sign-in. Vults never sees your login.", { engine: this.engineName(browsing) });

    const bpick = this.picks[browsing] ?? {};
    const all = this.models[browsing] ?? [];
    const breal = running(bpick, all);
    const query = this.modelQuery.trim().toLowerCase();
    const bchoices = all
      // A hidden model stays out unless it is the one in use.
      .filter((m) => !this.hiddenModels.has(`${browsing}:${m.id}`) || (browsing === this.provider && m.id === breal.id))
      .filter((m) => !query || `${m.label} ${m.id}`.toLowerCase().includes(query))
      .sort((x, y) => Number(this.favorites.has(`${browsing}:${y.id}`)) - Number(this.favorites.has(`${browsing}:${x.id}`)));
    const choose = (next: ChatPick) => {
      this.modelOpen = false;
      this.choose(next, browsing);
      switchTo(browsing);
      this.paintHead(); this.changed();
    };
    const modelRow = (label: string, on: boolean, next: ChatPick, key: string, id?: string) => {
      const item = this.choice(el("button", { class: `menu-item model-item${on ? " on" : ""}`, onclick: () => choose(next) },
        el("span", { class: "model-item-name", text: label }),
        on ? icon("check", 13, 2.2) : null), key, on);
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(on));
      if (!id) return el("div", { class: "model-row" }, item);
      const favKey = `${browsing}:${id}`;
      const starred = this.favorites.has(favKey);
      const star = el("button", { class: `ghost icon model-star${starred ? " on" : ""}`, onclick: () => {
        if (starred) this.favorites.delete(favKey); else this.favorites.add(favKey);
        saveFavorites(this.favorites);
        this.paintHead();
      } }, icon("star", 12, 2));
      star.setAttribute("aria-label", starred ? t("Remove {model} from favorites", { model: label }) : t("Add {model} to favorites", { model: label }));
      star.setAttribute("aria-pressed", String(starred));
      return el("div", { class: "model-row" }, item, star);
    };
    const search = el("input", { class: "picker-search" }) as HTMLInputElement;
    queueMicrotask(() => { if (this.modelOpen && document.activeElement !== search && !this.modelMenu.contains(document.activeElement)) search.focus({ preventScroll: true }); });
    search.type = "search";
    search.placeholder = t("Search models");
    search.setAttribute("aria-label", t("Search models"));
    search.value = this.modelQuery;
    search.addEventListener("input", () => {
      this.modelQuery = search.value;
      this.paintHead();
      const again = this.modelMenu.querySelector<HTMLInputElement>(".picker-search");
      again?.focus(); again?.setSelectionRange(search.value.length, search.value.length);
    });
    const failed = this.modelsFailed[browsing];
    const list = el("div", { class: "picker-list" },
      // Only when the CLI names no default: otherwise that model is listed, and marked, by its name.
      ...(query || all.some((m) => m.default) ? [] : [modelRow(t("Default model"), browsing === this.provider ? !bpick.model : false, { effort: bpick.effort }, "model:default")]),
      // The first models (the CLI lists its newest first), the starred and the chosen one; the
      // rest behind *More models*, so a long catalog never fills the picker. A search sees all.
      // OpenCode names its models "provider/Name": the provider becomes a heading over its models.
      ...bchoices
        .filter((m, i) => query || this.modelsAll || i < PICKER_FIRST || this.favorites.has(`${browsing}:${m.id}`) || (browsing === this.provider && m.id === breal.id))
        .flatMap((m, i, shown) => {
          const group = modelGroup(m.label);
          const heading = group && group !== modelGroup(shown[i - 1]?.label ?? "")
            ? [el("span", { class: "menu-label picker-group", text: group })] : [];
          return [...heading, modelRow(modelName(m.label), browsing === this.provider && m.id === breal.id, {
            model: m.id,
            effort: bpick.effort && m.efforts.includes(bpick.effort) ? bpick.effort : null,
          }, `model:${m.id}`, m.id)];
        }),
      ...(!query && !this.modelsAll && bchoices.length > PICKER_FIRST + 1
        ? [this.choice(el("button", { class: "menu-item picker-more", onclick: () => { this.modelsAll = true; this.paintHead(); } },
            el("span", { text: t("More models ({n})", { n: bchoices.length - PICKER_FIRST }) }), icon("chevronDown", 12, 2)), "model:more")]
        : []),
      ...(failed ? [el("p", { class: "picker-note", text: t("{name} did not list its models.", { name: this.name(browsing) }) })]
        : query && !bchoices.length ? [el("p", { class: "picker-note", text: t("No model matches.") })] : []),
    );
    // Effort: only what the chosen model takes (all of them for Claude's default).
    const bcurrent = breal.model;
    const shared = all.length ? Object.keys(EFFORTS).filter((e) => all.every((m) => m.efforts.includes(e))) : Object.keys(EFFORTS);
    const efforts = bcurrent ? bcurrent.efforts : bpick.model ? [] : browsing === "claude" ? Object.keys(EFFORTS) : shared;
    const effortRow = efforts.length && browsing !== "api" ? el("div", { class: "picker-effort" },
      el("span", { class: "menu-label", text: t("Effort") }),
      el("div", { class: "picker-effort-options" },
        // A "Default" only when the CLI does not say which effort it runs at; else that one is on.
        ...(breal.effort ? [] : [this.choice(el("button", { class: "menu-item effort-item on", text: t("Default"), onclick: () => choose({ model: bpick.model, effort: null }) }), "effort:default", true)]),
        ...efforts.map((e) => this.choice(el("button", { class: `menu-item effort-item${e === breal.effort ? " on" : ""}`, text: t(EFFORTS[e] ?? e), onclick: () => choose({ model: bpick.model, effort: e }) }), `effort:${e}`, e === breal.effort)))) : null;
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", t("Models"));
    const modelsPane = el("div", { class: "picker-models" },
      el("div", { class: "picker-models-head" }, brandMark(browsing === "api" ? this.api.label : browsing, this.engineName(browsing), 16),
        el("span", { class: "picker-models-title", text: this.engineName(browsing) }), signIn),
      ...(browsing === "api" ? [el("p", { class: "picker-note", text: t("{provider} through its API. It only talks: no commands, no edits. Change it in Settings → Chat & voice.", { provider: this.api.label }) })]
        : [...(all.length > 6 ? [search] : []), list, effortRow]));
    this.modelMenu.classList.add("picker");
    this.modelMenu.replaceChildren(enginesPane, modelsPane);
  }

  private saveAccess(id: ChatAccess): void {
    if (!this.backend.setAccess) return;
    this.accessSaving = true; this.accessFailure = false; this.accessConfirm = false; this.paintHead();
    void this.backend.setAccess(id).then(() => {
      this.access = id; this.accessOpen = false;
    }, () => { this.accessFailure = true; this.accessOpen = true; }).finally(() => {
      this.accessSaving = false; this.paintHead(); this.changed();
    });
  }

  /** What full access stops asking, with Cancel (focused) and the grant: the same choice Settings asks. */
  private accessConfirmBlock(): HTMLElement {
    const about = el("p", { class: "access-confirm-about" }, icon("warning", 13, 2), el("span", { text: t("With full access Zeca runs commands, edits files and reaches the network without asking, destructive commands included. Add deny lines to a policy for anything that must never run.") }));
    about.id = "chat-full-access-effect";
    const cancel = el("button", { class: "ghost access-cancel", text: t("Cancel"), onclick: () => { this.accessConfirm = false; this.paintHead(); this.accessButton.focus(); } });
    const grant = el("button", { class: "ghost access-grant", text: t("Turn on full access"), onclick: () => this.saveAccess("full") });
    grant.setAttribute("aria-describedby", about.id);
    grant.dataset.choice = "access:grant-full";
    cancel.disabled = grant.disabled = this.accessSaving;
    const box = el("div", { class: "access-confirm" }, about, el("div", { class: "access-confirm-actions" }, cancel, grant));
    box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); cancel.click(); } });
    return box;
  }

  private paintAccess(api: boolean): void {
    const now = ACCESS.find((a) => a.id === this.access) ?? ACCESS[0];
    // The API chat runs nothing: there is nothing to answer.
    this.accessButton.hidden = api;
    this.accessButton.disabled = this.accessSaving;
    this.accessButton.classList.toggle("full", this.access === "full");
    // Full access is a mode, not an error: it carries the warning shape and says what it means.
    const full = this.access === "full";
    this.accessButton.replaceChildren(...(full ? [icon("warning", 12, 2)] : []), el("span", { text: t(now.label) }), icon("chevronDown", 11, 2.2));
    this.accessButton.title = full
      ? t("Full access: commands and edits run without a card. Only what a policy of yours denies is refused.")
      : this.opts.specialist ? t("Access for this profile") : t("Who answers Zeca's cards in this chat.");
    this.accessMenu.classList.toggle("on", this.accessOpen && !api);
    if (!this.accessOpen) { this.accessConfirm = false; return; }
    this.accessMenu.replaceChildren(
      el("span", { class: "menu-label", text: t("Who answers the cards") }),
      ...ACCESS.map((a) => {
        const button = el("button", {
          class: `menu-item access-item${a.id === this.access ? " on" : ""}`,
          onclick: () => {
            if (this.accessSaving || !this.backend.setAccess) return;
            if (a.id === this.access) { this.accessOpen = false; this.accessConfirm = false; this.paintHead(); return; }
            // Full access stops the cards: it is asked first, as in Settings, and nothing is saved yet.
            if (a.id === "full") {
              this.accessConfirm = true; this.accessFailure = false; this.paintHead();
              this.accessMenu.querySelector<HTMLElement>(".access-confirm .access-cancel")?.focus();
              return;
            }
            this.saveAccess(a.id);
          },
        }, el("span", { class: "access-name", text: t(a.label) }), el("span", { class: "access-about", text: t(a.about) }));
        button.disabled = this.accessSaving || !this.backend.setAccess;
        return this.choice(button, `access:${a.id}`, a.id === this.access);
      }),
      ...(this.accessConfirm ? [this.accessConfirmBlock()] : []),
      ...(this.accessFailure ? [el("p", { class: "access-save-error", text: t("Could not save access. Your previous choice is still active.") })] : []),
    );
    this.accessMenu.querySelector(".access-save-error")?.setAttribute("role", "alert");
  }

  private menuPanels(): { id: string; menu: HTMLElement; trigger: HTMLElement; name: string }[] {
    return [
      { id: "folder", menu: this.menu, trigger: this.place, name: t("Folder") },
      { id: "model", menu: this.modelMenu, trigger: this.modelButton, name: t("Model") },
      { id: "access", menu: this.accessMenu, trigger: this.accessButton, name: t("Who answers the cards") },
      { id: "history", menu: this.historyMenu, trigger: this.historyButton, name: t("Conversations") },
      { id: "setup", menu: this.setupMenu, trigger: this.setup, name: t("Your setup") },
    ];
  }

  /** Nest may place this panel's existing controls in its own header. */
  dismissMenus(returnFocus = false): boolean { return this.closeMenus(returnFocus); }

  private closeMenus(returnFocus = false): boolean {
    if (this.mentionMenu.classList.contains("on")) {
      this.closeMentions();
      if (returnFocus) this.input.focus();
      return true;
    }
    const open = this.menuPanels().find(({ menu }) => menu.classList.contains("on"));
    if (!open) return false;
    this.menuOpen = this.modelOpen = this.accessOpen = this.historyOpen = false;
    this.setupOpen = false;
    this.renaming = this.deleting = null;
    this.paintHead();
    if (returnFocus) open.trigger.focus();
    this.changed();
    return true;
  }

  private choice<T extends HTMLElement>(button: T, key: string, selected?: boolean): T {
    button.dataset.choice = key;
    if (selected !== undefined) button.setAttribute("aria-pressed", String(selected));
    return button;
  }

  private paintHead(): void {
    this.followMachine();
    const profile = this.opts.specialist;
    if (profile && !this.started) {
      const defaults = this.specialistDefaults();
      this.provider = defaults?.executor === "api" ? "api" : defaults?.executor === "codex" ? "codex" : "claude";
      if (defaults?.executor === "api") this.api.label = profile.providers?.find(p => p.id === defaults.provider)?.label ?? defaults.provider;
      this.paintOffers();
    }
    const blocked = profile?.state?.archived ? t("This agent is archived. Restore it before sending a new message.") : !!profile && this.specialistDefaults().executor === "api" && !this.started && this.folder ? t("API specialists cannot access projects. Start a new conversation to clear the project.") : this.specialistChoiceSaving ? t("Saving…") : this.profileBlocked() ? t("The selected executor is saved but is not available for new specialist conversations yet.") : "";
    this.input.readOnly = this.navigating || this.profileBlocked();
    const attach = this.element.querySelector<HTMLButtonElement>(".attach");
    if (attach) attach.disabled = this.navigating || this.profileBlocked() || attach.dataset.picking === "true";
    this.newButton.disabled = this.navigating || !!this.historyPending || !!profile?.state && (profile.state.archived || this.specialistChoiceSaving);
    const snapshots = Object.entries(profile?.snapshots ?? {}).filter(([provider, grant]) => ["gitlab", "gitea"].includes(provider) && grant.enabled);
    this.profileNotice.hidden = !blocked && !profile?.github?.enabled && !snapshots.length && (!profile || !profile.latestRevision || profile.revision === profile.latestRevision);
    this.profileNotice.textContent = blocked || (profile && profile.latestRevision && profile.revision !== profile.latestRevision ? t("This conversation uses profile revision {revision}. Start a new conversation to use revision {latest}.", { revision: profile.revision, latest: profile.latestRevision! }) : "");
    if (profile?.github?.enabled) this.profileNotice.textContent += (this.profileNotice.textContent ? " " : "") + t("GitHub: {repository} · {account} on {host}. Writes require approval.",{repository:profile.github.repository,account:profile.github.account,host:profile.github.host});
    for (const [provider, grant] of snapshots) this.profileNotice.textContent += (this.profileNotice.textContent ? " " : "") + t("{provider}: {repository} · {account} on {host}. Cached read only.", { provider: provider === "gitlab" ? "GitLab" : "Gitea", repository: grant.repository, account: grant.account, host: grant.host });
    if (snapshots.length && (this.provider !== "api" || profile?.providers?.find(p => p.label === this.api.label)?.local)) this.profileNotice.textContent += " " + t("Cached connector tools require a supported API provider.");
    if (profile?.github?.enabled && this.provider === "api" && profile.providers?.find(p=>p.label===this.api.label)?.local)
      this.profileNotice.textContent += " " + t("This provider does not support GitHub tools.");
    if (this.opts.specialist) {
      this.input.placeholder = t("Message {name}…", { name: this.recipientName() });
      this.input.setAttribute("aria-label", this.input.placeholder);
    }
    this.recipient.textContent = this.recipientName();
    this.headFace.src = faceImage(this.specialistAppearance() ?? ZECA);
    this.headFace.alt = this.recipientName();
    this.headFace.title = this.recipientName();
    this.recipient.hidden = this.compact && !this.opts.specialist;
    this.recipient.title = t("Recipient: {name}", { name: this.recipientName() });
    this.recipient.setAttribute("aria-label", this.recipient.title);
    if (this.menuOpen || this.modelOpen || this.accessOpen || this.historyOpen) this.closeMentions();
    const active = document.activeElement as HTMLInputElement | null;
    const panel = active ? this.menuPanels().find(({ menu }) => menu.contains(active)) : null;
    const choice = panel ? active?.dataset.choice : null;
    const draft = panel && active?.tagName === "INPUT" && active.type !== "checkbox" && active.type !== "radio" ? { value: active.value, start: active.selectionStart, end: active.selectionEnd } : null;
    if (!this.opts.specialist) this.loadPicks();
    // The API chat has no tools, so it works nowhere in particular.
    const api = this.provider === "api";
    this.element.classList.toggle("chat-api", api);
    this.place.hidden = api;
    this.place.disabled = this.profileBlocked();
    this.setup.hidden = api || !!this.opts.specialist;
    this.setup.classList.toggle("clean", !this.native);
    const setupName = this.native ? t("Your setup") : t("Clean setup");
    this.setup.title = setupName;
    this.setup.setAttribute("aria-label", setupName);
    for (const [button, on] of [[this.setupMine, true], [this.setupClean, false]] as const) {
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", String(this.native === on));
      button.classList.toggle("on", this.native === on);
      button.disabled = this.started || !this.backend.setNative;
    }
    this.setupExplanation.textContent = this.native
      ? t("Claude Code and Codex read your own setup here: your CLAUDE.md, skills, MCP servers, hooks and allow rules. A project's settings join only in a folder you already trust in Claude Code.")
      : distroOf(this.folder) !== null
        // A clean Codex in a distro is handed this computer's Codex sign-in, in memory only.
        ? t("Claude Code and Codex start clean here: none of your CLAUDE.md, skills, MCP servers, hooks or rules. Codex gets a home of its own in the WSL distro, and the login of Codex on this computer is handed to it only in memory.")
        : t("Claude Code and Codex start clean here: none of your CLAUDE.md, skills, MCP servers, hooks or rules. Codex gets a home of its own, with your login kept only in memory.");
    if (this.started) this.setupExplanation.textContent += " " + t("A conversation keeps the setup it started with; New starts another.");
    this.setupBox.hidden = this.setup.hidden;
    if (this.setup.hidden) this.setupOpen = false;
    this.setup.setAttribute("aria-expanded", String(this.setupOpen));
    this.setupMenu.classList.toggle("on", this.setupOpen);
    this.paintModel(api);
    this.paintAccess(api);
    this.place.classList.remove("fixed");
    this.place.replaceChildren(
      icon("folder", 12, 2),
      el("span", {
        text: this.folder ? t("in {folder}", { folder: folderName(this.folder) }) : t("in an empty folder"),
      }),
      icon("chevronDown", 11, 2.2),
    );
    this.place.title = this.started
      ? t("{folder}. Pick another to start a new conversation there.", { folder: this.folder ?? t("An empty folder") })
      : (this.folder ?? "A folder of its own, empty");
    const live = [...new Set(this.folders.map((f) => f.cwd))];
    const recent = this.recentFolders.filter(f => !live.includes(f));
    this.menu.classList.toggle("on", this.menuOpen && !api);
    const folderButton = (cwd: string | null) => {
      const button = el("button", {
        class: `menu-item${cwd === this.folder ? " on" : ""}`,
        text: cwd ? folderName(cwd) : t("An empty folder"),
        onclick: () => this.setPlace(cwd),
      });
      button.title = cwd ?? t("An empty folder");
      return this.choice(button, `folder:${cwd ?? "empty"}`, cwd === this.folder);
    };
    this.placeInput.placeholder = t("Type or paste a folder's path");
    this.placeInput.setAttribute("aria-label", this.placeInput.placeholder);
    const choose = this.backend.pickFolder
      ? el("button", { class: "menu-item place-choose", onclick: () => {
          this.menuOpen = false;
          this.paintHead();
          // A folder picked inside a WSL distro that could not be asked says why, where a typed one does.
          void this.backend.pickFolder!(t("Choose where the chat works")).then(folder => { if (folder) this.setPlace(folder); }, error => {
            this.placeError = String(error); this.menuOpen = true; this.paintHead(); this.changed();
          });
        } }, icon("folder", 13), el("span", { text: t("Choose a folder…") }))
      : null;
    if (!this.menuOpen && this.worktreeOffer && !this.worktreeOffer.making) this.worktreeOffer = null;
    this.menu.replaceChildren(
      ...(this.started ? [el("p", { class: "menu-hint", text: t("Another folder starts a new conversation there.") })] : []),
      ...this.worktreeBox(),
      ...(live.length ? [el("span", { class: "menu-label", text: t("Where your agents work now") }), ...live.map(folderButton)] : []),
      ...(recent.length ? [el("span", { class: "menu-label", text: t("Recent") }), ...recent.map(folderButton)] : []),
      ...(this.backend.checkFolder ? [this.placeInput] : []),
      ...(this.placeError ? [el("p", { class: "menu-hint place-error", text: t(this.placeError) })] : []),
      ...(choose ? [choose] : []),
      folderButton(null),
    );
    this.paintHistory();
    for (const { id, menu, trigger, name } of this.menuPanels()) {
      trigger.setAttribute("aria-expanded", String(menu.classList.contains("on")));
      menu.setAttribute("aria-label", name);
      for (const control of menu.querySelectorAll<HTMLElement>("button, input")) control.dataset.choice ??= `${id}:${control.textContent}`;
    }
    if (choice && panel?.menu.classList.contains("on")) {
      const next = [...panel.menu.querySelectorAll<HTMLElement>("button, input")].find(control => control.dataset.choice === choice);
      if (next) {
        if (draft) {
          const input = next as HTMLInputElement;
          input.value = draft.value;
          if (draft.start !== null && draft.end !== null) input.setSelectionRange(draft.start, draft.end);
        }
        next.focus({ preventScroll: true });
      } else panel.trigger.focus();
    } else if (choice && panel && !panel.trigger.hidden) panel.trigger.focus();
  }

  private paintSend(): void {
    const stop = this.busy;
    this.send.classList.toggle("stop", stop);
    this.send.replaceChildren(
      stop ? icon("stop", 12, 2.4) : icon("chevron", 14, 2.4),
    );
    this.send.title = stop ? t("Stop") : t("Send (Enter)");
    this.send.setAttribute("aria-label", this.send.title);
    this.send.toggleAttribute(
      "disabled",
      !stop && (this.navigating || !!this.historyPending || this.profileBlocked() || (!this.input.value.trim() && !this.files.length)),
    );
  }

  /** The thinking line: its dots, and how long the turn has run once that is worth saying. */
  private paintThinking(on: boolean): void {
    if (!on) {
      window.clearInterval(this.ticking);
      this.ticking = undefined;
      this.thinking = null;
      return;
    }
    // One line for the turn, its words changed in place: a repaint keeps the log's nodes, and a
    // selection in them.
    if (!this.thinking) {
      this.thinking = el("div", { class: "typing" }, el("span", { class: "typing-dots" }, el("i", {}), el("i", {}), el("i", {})),
        el("span", { class: "typing-words" }), el("span", { class: "typing-time" }));
    }
    const [, words, time] = Array.from(this.thinking.children) as HTMLElement[];
    const running = this.runningTool();
    const step = running ? undefined : this.currentStep();
    const said = running ? doing(running.tool, running.detail) : step ? `${step}…` : this.searching ? t("Using tools…") : t("Working…");
    if (words.textContent !== said) words.textContent = said;
    const tick = () => {
      const ms = Clock.now() - this.turnSince;
      const shown = ms < SHOW_ELAPSED_MS ? "" : duration(ms);
      if (time.textContent !== shown) time.textContent = shown;
    };
    tick();
    // Only its own words change: the island is not rendered again for a second going by.
    if (this.ticking === undefined) this.ticking = window.setInterval(tick, 1000);
  }

  /** The context meter: how much of the window the conversation fills, once the engine said. */
  private paintContext(): void {
    const { used, window } = this.context;
    const meter = this.contextMeter;
    meter.hidden = used === undefined;
    if (used === undefined) return;
    const share = window ? Math.min(1, used / window) : null;
    meter.textContent = share === null ? t("{tokens} of context", { tokens: tokens(used) }) : t("{pct}% of context", { pct: Math.round(share * 100) });
    meter.style.setProperty("--share", share === null ? "0" : String(share));
    meter.classList.toggle("full", share !== null && share >= 0.8);
    const label = window
      ? t("Context: {used} of {window} tokens. Near the end, start a new conversation or let the engine compact it.", { used: tokens(used), window: tokens(window) })
      : t("Context: {used} tokens", { used: tokens(used) });
    meter.title = label;
    meter.setAttribute("aria-label", label);
    meter.setAttribute("role", "img");
  }

  /** What a message says, as find reads it. */
  private findText(m: Message): string {
    if (m.who === "you" || m.who === "zeca" || m.who === "note") return m.text;
    if (m.who === "ask") return `${m.target}\n${m.description ?? ""}\n${m.replied ?? ""}`;
    return m.data.tools.map(tool => `${tool.tool} ${tool.detail}`).join("\n");
  }

  private closeFind(): void {
    this.findOpen = false;
    this.findInput.value = "";
    this.paintFind(false);
    this.input.focus();
  }

  /** Marks the messages that match; `go` brings the current one into view. */
  private paintFind(go: boolean): void {
    this.findBar.classList.toggle("on", this.findOpen);
    const query = this.findOpen ? this.findInput.value.trim().toLowerCase() : "";
    const hits = query ? this.messages.flatMap((m, i) => this.findText(m).toLowerCase().includes(query) ? [i] : []) : [];
    if (hits.length) this.findAt = ((this.findAt % hits.length) + hits.length) % hits.length;
    this.nodes.forEach((node, i) => {
      node.classList.toggle("found", hits.includes(i));
      node.classList.toggle("found-current", hits[this.findAt] === i);
    });
    this.findCount.textContent = !query ? "" : hits.length ? t("{n} of {total}", { n: this.findAt + 1, total: hits.length }) : t("No matches");
    // The words themselves, marked where the webview can (CSS highlights); the message is marked anyway.
    const highlights = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
    const Highlight = (globalThis as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
    if (highlights && Highlight) {
      const ranges: Range[] = [];
      for (const i of hits) {
        const walker = document.createTreeWalker(this.nodes[i], NodeFilter.SHOW_TEXT);
        for (let text = walker.nextNode(); text; text = walker.nextNode()) {
          const raw = text.textContent ?? "";
          const value = raw.toLowerCase();
          // Lowercasing that changes the length (İ) would put the ranges off: such text is marked by its message only.
          if (value.length !== raw.length) continue;
          for (let at = value.indexOf(query); at >= 0; at = value.indexOf(query, at + query.length)) {
            const range = document.createRange();
            range.setStart(text, at);
            range.setEnd(text, at + query.length);
            ranges.push(range);
          }
        }
      }
      if (ranges.length) highlights.set("chat-find", new Highlight(...ranges));
      else highlights.delete("chat-find" as never);
    }
    if (go && hits.length) {
      this.following = false;
      this.nodes[hits[this.findAt]]?.scrollIntoView?.({ block: "center" });
    }
  }

  /** The step the turn's plan is on, the latest plan's. */
  private currentStep(): string | undefined {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const m = this.messages[i];
      if (m.who === "you") return undefined;
      const step = m.who === "activity" ? m.data.plan?.find(s => s.status === "in_progress") : undefined;
      if (m.who === "activity" && m.data.plan?.length) return step ? brief(step.text, 72) : undefined;
    }
    return undefined;
  }

  /** The tool the turn is running now: the latest one started and not ended. */
  private runningTool(): { tool: string; detail: string } | undefined {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const m = this.messages[i];
      if (m.who === "you") return undefined;
      const running = m.who === "activity" ? [...m.data.tools].reverse().find(tool => tool.ok === null) : undefined;
      if (running) return running;
    }
    return undefined;
  }

  /** The app said the usage-limit offer changed (`chat-resume`), or the conversation did: the
   *  shown one's is read again. The app knows which conversation is shown; this panel never guesses. */
  refreshResume(): void {
    if (!this.backend.resumeState || this.opts.specialist) return;
    const seq = ++this.resumeSeq;
    this.backend.resumeState().then(view => {
      if (seq !== this.resumeSeq) return;
      this.resume = view && !view.gone ? view : null;
      this.resumeSaid = "";
      this.paint();
      this.changed();
    }, () => {});
  }

  /** Under the stopped reply: when it resets and *Resume when it resets*, the wait with *Cancel*,
   *  or why nothing resumes by itself. */
  private resumeOffer(): HTMLElement[] {
    const r = this.resume;
    if (!r || !this.messages.length) return [];
    const when = r.at === null ? "" : new Date(r.at * 1000).toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" });
    const key = JSON.stringify([r, this.resumeSaid, locale()]);
    if (this.resumeNode?.key === key) return [this.resumeNode.node];
    const say = (text: string) => el("p", { text });
    let node: HTMLElement;
    if (r.at === null) {
      node = el("div", { class: "msg note note-act resume-offer" },
        say(t("The usage limit stopped this reply, and the engine did not say when it resets, so nothing resumes by itself.")));
    } else if (r.waiting) {
      const cancel = el("button", { class: "btn secondary", text: t("Cancel"), onclick: () => void this.cancelResume() });
      cancel.setAttribute("aria-label", t("Cancel the resume"));
      node = el("div", { class: "msg note note-act resume-offer" },
        say(t("Vults sends continue here when the limit resets, {when}. Stop, quitting or restarting Vults cancels it.", { when })), cancel);
    } else {
      node = el("div", { class: "msg note note-act resume-offer" },
        say(t("The usage limit stopped this reply. It resets {when}.", { when })),
        el("button", { class: "btn secondary", text: t("Resume when it resets"), onclick: () => void this.waitResume() }));
    }
    if (this.resumeSaid) node.append(el("p", { class: "resume-said", text: this.resumeSaid }));
    node.setAttribute("role", "status");
    this.resumeNode = { key, node };
    return [node];
  }

  private async waitResume(): Promise<void> {
    if (!this.backend.resumeWait || this.busy) return;
    const seq = ++this.resumeSeq;
    try {
      const view = await this.backend.resumeWait();
      if (seq !== this.resumeSeq) return;
      this.resume = view;
      this.resumeSaid = "";
    } catch (error) {
      if (seq !== this.resumeSeq) return;
      const why = String(error);
      this.resumeSaid = RESUME_SAID.has(why) ? t(why) : why;
    }
    this.paint();
    this.changed();
  }

  private async cancelResume(): Promise<void> {
    if (!this.backend.resumeCancel) return;
    try { await this.backend.resumeCancel(); } catch { /* The app says what stands through chat-resume. */ }
    this.refreshResume();
  }

  private paint(): void {
    this.element.classList.toggle("has-messages", this.messages.length > 0 || this.busy);
    this.paintOffers();
    this.paintHead();
    this.paintVoice();
    // While a turn runs and nothing waits on the user: before the first word, and between a
    // reply's words and its tools, when the CLI can go quiet for a while.
    const waiting = this.busy && !this.pendingAsk();
    this.paintThinking(waiting);
    this.paintApprovalQueue();
    const focused = document.activeElement && this.log.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    this.nodes = this.messages.map((m) => this.node(m));
    const children = [
      ...(this.messages.length
        ? this.nodes
        : [
            ...(this.compact ? (this.provider === "api" ? [el("div", { class: "hint" }, this.apiNotice)] : []) : [el("div", { class: "hint" }, this.intro, this.apiNotice)]),
            this.suggestions,
          ]),
      ...(waiting && this.thinking ? [this.thinking] : []),
      ...(this.busy ? [] : this.resumeOffer()),
    ];
    // The same nodes in the same order stay where they are: a selection in them survives.
    const current = Array.from(this.log.childNodes);
    if (children.length !== current.length || children.some((node, i) => node !== current[i])) this.log.replaceChildren(...children);
    this.paintFind(false);
    if (focused?.isConnected) focused.focus({ preventScroll: true });
    for (const path of this.attachmentNodes.keys()) if (!this.files.includes(path)) this.attachmentNodes.delete(path);
    const attachments = this.files.map((file) => {
      const kept = this.attachmentNodes.get(file);
      if (kept) {
        kept.querySelector("button")?.setAttribute("aria-label", t("Remove {name}", { name: shortName(file) }));
        const kind = kept.querySelector("small");
        if (kind && !kind.dataset.extension) kind.textContent = t("File");
        return kept;
      }
      const remove = el("button", { class: "ghost", onclick: () => {
        this.files = this.files.filter(path => path !== file);
        this.keepDraft(); this.paint(); this.changed();
      } }, icon("close", 14));
      remove.setAttribute("aria-label", t("Remove {name}", { name: shortName(file) }));
      const name = shortName(file);
      const extension = name.match(/^.+\.([a-z\d]{1,10})$/i)?.[1]?.toUpperCase();
      const kind = el("small", { text: extension ?? t("File") });
      if (extension) kind.dataset.extension = extension;
      const chip = el("div", { class: "chip attachment-enter" },
        el("span", { class: "file-icon" }, icon("file", 20)),
        el("span", { class: "file-info" }, el("span", { text: name }), kind),
        remove,
      );
      chip.title = file;
      this.attachmentNodes.set(file, chip);
      return chip;
    });
    if (attachments.length !== this.chips.children.length || attachments.some((node, i) => this.chips.children[i] !== node)) {
      this.chips.replaceChildren(...attachments);
    }
    this.paintSend();
  }
}

/** The drop zone's border: a dashed rounded rectangle that marches. */
function dashes(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "drop-dashes");
  svg.setAttribute("aria-hidden", "true");
  const rect = document.createElementNS(ns, "rect");
  // Its size comes from the CSS (calc() is no SVG attribute).
  for (const [k, v] of Object.entries({ x: "1", y: "1", rx: "16" }))
    rect.setAttribute(k, v);
  svg.append(rect);
  return svg;
}

/** Inbox copies are named `<millis>-<original name>`. */
const shortName = (path: string) =>
  (path.split(/[\\/]/).pop() ?? path).replace(/^\d+-/, "");

/** Zeca's flight frames side by side (wings up, gliding, down), drawn once, for the carrying bird. */
let strip: string | null = null;
function flightStrip(): string {
  if (strip) return strip;
  const parts = ["fly_up", "glide", "fly_down"];
  const w = 37;
  const h = 17;
  const canvas = document.createElement("canvas");
  canvas.width = w * parts.length;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  parts.forEach((part, i) => drawFrame(ctx, ZECA, { ms: 0, dx: 0, dy: 0, layers: [[part, 0, 0]] }, i * w, 0, 1));
  strip = canvas.toDataURL();
  return strip;
}

/** Cache the complete resting sprite, including accessories above or beside its body. */
const faces = new WeakMap<SpriteSet, string>();
function faceImage(set: SpriteSet): string {
  const cached = faces.get(set);
  if (cached) return cached;
  const frame = set.clips.idle?.frames[0] ?? Object.values(set.clips)[0].frames[0];
  const minX = Math.min(...frame.layers.map(([, x]) => x));
  const minY = Math.min(...frame.layers.map(([, , y]) => y));
  const maxX = Math.max(...frame.layers.map(([part, x]) => x + Math.max(...set.parts[part].map(row => row.length))));
  const maxY = Math.max(...frame.layers.map(([part, , y]) => y + set.parts[part].length));
  const canvas = document.createElement("canvas");
  canvas.width = maxX - minX;
  canvas.height = maxY - minY;
  drawFrame(canvas.getContext("2d")!, set, { ...frame, dx: 0, dy: 0 }, -minX, -minY, 1);
  const image = canvas.toDataURL();
  faces.set(set, image);
  return image;
}
