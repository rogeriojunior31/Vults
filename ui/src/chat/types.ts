import type {
  Addressed,
  AddressedLine,
  Addressee,
  AgentDefaults,
  AgentGithubGrant,
  AgentProfileState,
  AgentProvider,
  AgentSnapshotGrant,
  ChatAccess,
  ChatActivity,
  ChatAnswer,
  ChatDraft,
  ChatEngines,
  ChatMention,
  ChatPick,
  ChatProvider,
  ChatWorkLog,
  ConversationView,
  Diff,
  ModelChoice,
  OpenedConversation,
  ResumeView,
  RewindPreview,
  SpecialistFiles,
  SteerOutcome,
  TurnCheckpointView,
  WorktreePlan,
} from "../bridge";
import { t, tk } from "../i18n";

export type { ResumeView };

export type BtwAnswer = {
  question: string;
  answer: string;
  engineLabel: string;
  generation: number;
};

export type ChatReset = { provider: ChatProvider; generation: number } & Pick<
  OpenedConversation,
  "profileTitle" | "profileRevision" | "profileSpecies" | "profileLook"
>;

export interface ChatBackend {
  /** A started specialist conversation's model and effort, for its next turn. */
  /** A started specialist conversation going on with another executor. */
  switchSpecialist?: (executor: AgentDefaults, generation?: number) => Promise<OpenedConversation>;
  setSpecialistPick?: (model: string | null, effort: string | null, generation?: number) => Promise<void>;
  setSpecialistChoice?: (choice: AgentDefaults | null, generation?: number) => Promise<{ generation: number; choice?: AgentDefaults | null }>;
  draft?: () => Promise<ChatDraft>;
  prepareZeca?: (generation?: number) => Promise<void>;
  current?: () => Promise<OpenedConversation | null>;
  saveDraft?: (draft: ChatDraft, generation?: number) => Promise<void>;
  /** Takes the next queued message out of the saved draft; only the window that gets it sends it. */
  takeQueued?: (generation?: number) => Promise<{ text: string; files: string[]; mentions: ChatMention[]; plan_mode?: boolean } | null>;
  send(text: string, files: string[], folder: string | null, mentions?: ChatMention[], generation?: number, planMode?: boolean): Promise<void>;
  savePlan?(folder: string, filename: string, content: string, overwrite?: boolean): Promise<{ path: string; relativePath: string }>;
  decide(id: string, answer: ChatAnswer): void | Promise<void>;
  /** Stops the turn running now. */
  stop(): void | Promise<void>;
  /** Sends a message into the reply running now (X7). */
  steer?(text: string, generation?: number): Promise<SteerOutcome>;
  reset(provider: ChatProvider | null, generation?: number): Promise<ChatProvider | ChatReset>;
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
  checkpoints?(): Promise<TurnCheckpointView[]>;
  /** With `undo`, previews putting back the files saved right before the last file rewind. */
  rewindPreview?(keepTurns: number, undo?: boolean): Promise<RewindPreview>;
  rewind?(keepTurns: number, restoreFiles: boolean, seenMark: string | null, generation?: number, undo?: boolean): Promise<OpenedConversation>;
  btw?(question: string, folder: string | null, generation?: number): Promise<BtwAnswer>;
  btwFork?(question: string, answer: string, folder: string | null, generation?: number): Promise<OpenedConversation>;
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
  chooseFiles?: (title: string, generation?: number) => Promise<SpecialistFiles>;
  /** `/remember` and `/forget` (M6): what the memory says back, or null for any other text. */
  memory?: (text: string, folder: string | null, generation?: number) => Promise<MemorySaid | null>;
  /** `/continue` (W7): words for a stopped session in the folder, or null for any other text. */
  handoff?: (text: string, folder: string | null, generation?: number) => Promise<MemorySaid | null>;
  /** `@Specialist` at the start of a message: who can be addressed, and the message sent to one. */
  addressees?: () => Promise<Addressee[]>;
  address?: (profile: string, text: string) => Promise<Addressed>;
  keepAddressed?: (line: AddressedLine) => Promise<void>;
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
  skills?: (folder: string | null) => Promise<{ name: string; about: string; command?: boolean }[]>;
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
  specialist?: {
    github?: AgentGithubGrant;
    snapshots?: Record<string, AgentSnapshotGrant>;
    name: string;
    builtIn?: boolean;
    revision: number;
    latestRevision?: number;
    state?: AgentProfileState;
    choice?: AgentDefaults | null;
    providers?: AgentProvider[];
    species: string;
    look: string;
    /** A template's task, offered in its empty chat. */
    sample?: string;
  };
  /** Initial work log visibility mode (defaults to `"all"`). */
  workLog?: ChatWorkLog;
  /** How a reply is drawn: the island's light Markdown, or the Nest's full one. */
  render?: (text: string) => DocumentFragment;
  /** A web link in a reply, on a click; the app opens only a web address. */
  openLink?: (url: string) => void;
  /** A file a reply names (relative to the chat's folder), at its line, in the user's editor. */
  openFile?: (path: string, line: number | null) => void;
  /** Jumps straight to a scheduled task in the editor from a scheduled conversation's banner (S11). */
  onEditTask?: (taskId: number) => void;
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

export type Ask = {
  who: "ask";
  id: string;
  tool: string;
  target: string;
  description: string | null;
  full: string | null;
  plan?: string | null;
  added: number;
  removed: number;
  diff?: Diff | null;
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
export type ActivityMessage = { who: "activity"; data: ChatActivity; ended: boolean; took?: number; superseded?: boolean };

export type Message =
  | ActivityMessage
  | { who: "you"; text: string; files: string[]; mentions?: ChatMention[]; at?: number }
  /** `provider`: the engine that wrote it, kept when the conversation moves to another. */
  | { who: "zeca"; text: string; error?: boolean; retry?: boolean; at?: number; provider?: ChatProvider }
  /** `worktree`: the folder a *Continue in a new worktree* beside the note starts from. */
  | { who: "note"; text: string; worktree?: string; continues?: { id: number; title: string };
      /** A message the user addressed to a specialist and how it ended; `text` is its answer or error. */
      addressed?: { name: string; asked: string; state: "working" | AddressedLine["state"] } }
  | Ask;

/** Rows a markdown table shows in Quick before handing the rest to the Room. */
export const QUICK_TABLE_ROWS = 6;

export const GITHUB_CONTROL_EFFECT: Record<string, string> = {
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

/** Every sentence a `/remember` or `/forget` may say back (app/src/memory.rs). */
export const MEMORY_SAID = new Set([
  tk("Turn on Zeca's memory in Settings, Memory, first."),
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
export const RESUME_SAID = new Set([
  tk("Turn on Resume after a usage limit in Settings, Labs."),
  tk("This conversation has no limit to wait for."),
  tk("The engine did not say when its limit resets, so Vults cannot wait for it."),
  tk("That limit has reset already: send your message now."),
  tk("The chat's resume belongs to the island or the Nest."),
]);

export const REFERENCE_ERRORS = new Set([
  tk("That folder doesn't exist."),
  tk("An API specialist works without a project. Start a new conversation to use it."),
  tk("This conversation already runs there."),
  tk("Antigravity is not available on this computer."),
  tk("Grok Build is not available on this computer."),
  tk("Grok Build is in Labs: turn it on in Settings → Labs to use it for an agent."),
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

/** What the user reads for a refusal the app explains: a known sentence, or a missing folder
 *  (the app names it). None for any other failure, which keeps its own generic sentence. */
export function referenceError(error: unknown): string | null {
  const said = String(error);
  if (REFERENCE_ERRORS.has(said)) return t(said);
  const gone = /^That conversation's folder is gone: (.+)$/s.exec(said);
  return gone ? t("This conversation's folder is gone: {folder}. Restore it, or start a new conversation.", { folder: gone[1] }) : null;
}
