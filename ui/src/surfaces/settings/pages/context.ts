import type {
  AgentRow,
  ApiProvider,
  ChatAccess,
  ChatEngines,
  ChatProvider,
  ChatWorkLog,
  ConnectorStatus,
  ConnectorZecaTools,
  Corner,
  DictationMusic,
  DictationPermission,
  Flock,
  Cast,
  InstallAgent,
  InstallPreview,
  InstallStatus,
  IslandSpot,
  MachineProject,
  ModelChoice,
  ModelPriceStatus,
  OpenLinks,
  Presence,
  ProjectPrefs,
  ProviderSnapshot,
  Rule,
  Theme,
  UpdateStatus,
  VoiceStatus,
  WebSettings,
  ZecaSpeaks,
} from "../../../bridge";
import type { DictationSetting } from "../../nest/dictation/navigation";
import type { Activity } from "../activity";
import type { createBudget } from "../budget";
import type { createCleanupSettings } from "../dictation-styles";
import type { createDictationDoctor } from "../dictation-doctor";
import type { createDoctor } from "../doctor";
import type { createGitea } from "../gitea";
import type { createGithubCheck } from "../github-check";
import type { createMeetingAssets } from "../meeting-assets";
import type { createMeetingSettings } from "../meeting-summary";
import type { Page } from "../pages";
import type { createQuestionAgents } from "../question-agents";
import type { createRealtimeSettings } from "../realtime";
import type { createNestRoutines } from "../../nest/routines";
import type { createWindowsPlayerAudio } from "../windows-player-audio";
import type { createWindowsShortcuts } from "../windows-shortcuts";
import type { createRecentAnswers } from "../../nest/records";
import type { dictationStatus } from "../../../island/dictation";
import type { Found } from "../search";

export interface Panel {
  status: InstallStatus | null;
  message: { text: string; error: boolean } | null;
  pending: { install: boolean; preview: InstallPreview } | null;
}

/** The agents of one machine, as Settings lists them: this computer's on Agents, a WSL distro's
 *  under its card on Machines. */
export interface AgentScope {
  /** `null` for this computer, else the distro's machine (`wsl:<name>`). */
  machine: string | null;
  panels: Map<InstallAgent, Panel>;
  /** The agents whose CLI was found there; null until that is known. */
  present: Set<string> | null;
  /** The agent whose detail shows, kept while Settings is open. */
  selected: string | null;
  /** A distro only: the agents with no Linux build, which nothing can be installed for there. */
  unavailable?: Set<string>;
}

export type PriceOverride = {
  like?: string;
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
};

export type PriceDraft = {
  model: string;
  like: boolean;
  target: string;
  input: string;
  output: string;
  cacheRead: string;
  cacheWrite: string;
  error: string;
};

export interface SettingsState {
  page: Page;
  navigated: boolean;
  focusDestination: boolean;
  chatSection: "memory" | null;
  dictationSection: DictationSetting;
  boundShortcuts: Record<string, string>;
  connectorStatus: Map<string, ConnectorStatus>;
  connectorsRead: boolean;
  connectorsFailed: boolean;
  zecaTools: ConnectorZecaTools | null;
  zecaToolsFailed: boolean;
  sounds: boolean;
  volume: number;
  savedVolume: number;
  nowPlaying: boolean;
  codexUsage: boolean;
  antigravityUsage: boolean;
  grokUsage: boolean;
  claudeUsage: boolean;
  priceUpdates: boolean;
  usageKeepDays: number;
  priceOverrides: Record<string, PriceOverride>;
  priceDraft: PriceDraft | null;
  update: UpdateStatus | null;
  priceStatus: ModelPriceStatus | null;
  nativeChat: boolean;
  chatFallback: ChatProvider | null;
  chatEngine: ChatProvider | null;
  chatTitles: boolean;
  chatSettleDays: number | null;
  engineModels: Map<string, { models: ModelChoice[] | null; failed: boolean; filter: string; def: string | null }>;
  /** Each CLI engine's models and the one a new conversation starts with (Settings → Chat). */
  newModels: Partial<Record<"claude" | "codex", { models: ModelChoice[] | null; model: string | null }>>;
  dictationInsert: boolean;
  dictationCaption: boolean;
  dictationCommands: boolean;
  dictationCommandChat: boolean;
  dictationCommandMedia: boolean;
  dictationCommandMediaChanged: boolean;
  dictationCommandApps: boolean;
  dictationCommandAppsChanged: boolean;
  dictationCommandOutput: boolean;
  dictationCommandOutputChanged: boolean;
  dictationCommandsChanged: boolean;
  dictationCommandChatChanged: boolean;
  dictationSound: boolean;
  dictationKeep: string;
  dictationKeepChanged: boolean;
  dictationMicrophone: string | null;
  dictationMicrophoneChanged: boolean;
  dictationCutRepeats: boolean;
  dictationRetryBase: boolean;
  dictationVocabulary: boolean;
  dictationProjectVocabulary: boolean;
  dictationVocabularyChanged: boolean;
  dictationProjectVocabularyChanged: boolean;
  dictationCutRepeatsChanged: boolean;
  dictationRetryBaseChanged: boolean;
  dictationSpokenCode: boolean;
  dictationSpokenCodeChanged: boolean;
  dictationMusic: DictationMusic;
  dictationMusicChanged: boolean;
  dictationCancelByVoice: boolean;
  dictationCancelByVoiceChanged: boolean;
  microphoneSaving: boolean;
  microphones: string[] | null;
  microphonesLoading: boolean;
  microphonesFailed: boolean;
  dictationDoubleTap: boolean;
  dictationSpaceLock: boolean;
  dictationEscapeCancel: boolean;
  dictationDoubleTapChanged: boolean;
  dictationSpaceLockChanged: boolean;
  dictationEscapeCancelChanged: boolean;
  dictationInsertChanged: boolean;
  dictationEraseConfirm: boolean;
  dictationErasing: boolean;
  dictationEraseFailed: boolean;
  dictationErased: boolean;
  shortcutsOpening: boolean;
  shortcutsOpenFailed: boolean;
  dictationInsertAvailable: boolean;
  permissionFailure: string | null;
  dictationWayland: boolean;
  permissionEvents: number;
  dictationPermission: DictationPermission;
  chatAccess: ChatAccess;
  chatWorkLog: ChatWorkLog;
  memory: boolean;
  journalSummary: boolean;
  localEmbeddings: boolean;
  memorySuggest: boolean;
  sleep: boolean;
  zecaSpeaks: ZecaSpeaks;
  routinesSwitch: boolean;
  routinesList: ReturnType<typeof createNestRoutines> | null;
  antigravityApprovals: boolean;
  labs: Record<string, boolean>;
  voice: VoiceStatus | null;
  downloading: Map<string, number>;
  voiceError: string | null;
  voiceTest: { id: string; phase: "recording" | "transcribing" | "done" | "failed"; text: string } | null;
  voiceGpu: boolean | null;
  voiceGpuAsked: boolean;
  autostart: boolean;
  keepAwake: boolean;
  openLinks: OpenLinks;
  foldAfter: number;
  openOnHover: boolean;
  language: string | null;
  theme: Theme;
  themeNote: string | null;
  themeSaving: boolean;
  zecaSpecies: string;
  zecaLook: string;
  flock: Flock;
  cast: Cast;
  visitors: boolean;
  presence: Presence;
  notifications: boolean;
  quietWhenWatching: boolean;
  dndUntil: number | null;
  widget: Corner | null;
  monitor: string | null;
  islandSpot: IslandSpot;
  monitors: { name: string; label: string }[];
  version: string;
  settingsPath: string;
  dataPath: string;
  spaceUsed: { voiceModels: number; meetings: number; database: number; logs: number } | null | "failed";
  spaceAsked: boolean;
  rules: Rule[] | null;
  rulesFailed: boolean;
  rulesNote: string | null;
  projects: Record<string, ProjectPrefs> | null;
  projectOverrides: { engine: string[]; model: string[]; instructions: string[] };
  machineProjects: MachineProject[];
  projectsFailed: boolean;
  projectsNote: string | null;
  askingFull: boolean;
  accessNote: string | null;
  apiProviders: ApiProvider[];
  engines: ChatEngines | null;
  /** Where every agent stands (provider status), here and in each distro; null until read. */
  providers: ProviderSnapshot[] | null;
  enginesLoading: boolean;
  enginesNote: string | null;
  apiSelected: string;
  apiModels: Map<string, { models: string[] } | { error: string }>;
  apiLoading: Set<string>;
  apiMessage: { text: string; error: boolean } | null;
  web: WebSettings | null;
  webMessage: { text: string; error: boolean } | null;
  activity: Activity | null;
  clearing: boolean;
  doctorAsked: boolean;
  /** What each agent on this computer can do, from the doctor; null until it answers. */
  doctorRows: AgentRow[] | null;
  /** The machine whose agents Settings → Agents shows: null for this computer, else a distro. */
  agentsMachine: string | null;
  aboutNote: string | null;
  aboutCopied: boolean;
  previews: number | undefined;
  searchTarget: Found | null;
}

export interface SettingsPageContext {
  root: HTMLElement;
  state: SettingsState;
  local: AgentScope;
  dictation: ReturnType<typeof dictationStatus>;
  meetingAssets: ReturnType<typeof createMeetingAssets>;
  realtimeSettings: ReturnType<typeof createRealtimeSettings>;
  meetingSettings: ReturnType<typeof createMeetingSettings>;
  cleanupSettings: ReturnType<typeof createCleanupSettings>;
  dictationDoctor: ReturnType<typeof createDictationDoctor>;
  voiceMicTest: ReturnType<typeof createDictationDoctor>;
  questionAgents: ReturnType<typeof createQuestionAgents>;
  gitea: ReturnType<typeof createGitea>;
  githubCheck: ReturnType<typeof createGithubCheck>;
  windowsShortcuts: ReturnType<typeof createWindowsShortcuts>;
  playerAudio: ReturnType<typeof createWindowsPlayerAudio>;
  budget: ReturnType<typeof createBudget>;
  doctor: ReturnType<typeof createDoctor>;
  answersLog: ReturnType<typeof createRecentAnswers>;
  permissionErrors: Set<string>;
  permissionWrite: <T>(write: () => Promise<T>) => Promise<T>;
  boundKeys: (...ids: string[]) => string;
  render: () => void;
  choosePage: (next: Page, section?: "memory") => void;
  chooseDictation: (section: DictationSetting) => void;
  refreshRules: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  refreshConnectors: () => Promise<void>;
  refreshApi: () => Promise<void>;
  refreshVoice: () => Promise<void>;
  refreshMicrophones: () => Promise<void>;
  /** Reads the engines and where each agent stands; `again` asks every agent anew. */
  checkEngines: (again?: boolean) => void;
  listSearchRows: () => void;
}
