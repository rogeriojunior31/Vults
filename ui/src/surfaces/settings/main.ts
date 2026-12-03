import { createDictationNavigation, DICTATION_SETTINGS, dictationSetting, dictationSettingAbout, type DictationSetting } from "../nest/dictation/navigation";
import { VOICE_MODEL_LABELS } from "../../voice-command-readiness";
import { failure } from "../../errors";
import { dictationStatus } from "../../island/dictation";
import { sidePanel } from "../nest/panels";
import { createRecentAnswers } from "../nest/records";
import { applyTheme, DEFAULT_THEME, THEMES } from "../../theme";
import { ISLAND_WIDTHS, restoreWidth, saveWidth, watchWidth } from "../../island/geometry";
// Settings, a webview of the Nest's window (ADR 0006): a sidebar and one page per section. Installing hooks always goes through a
// diff the user reviews first.
import { getVersion } from "@tauri-apps/api/app";
import { Bridge, type WebEngine, type WebSettings, type ApiProvider, type ConnectorStatus, type Flock, type InstallAgent, type InstallPreview, type InstallStatus, type Corner, type Presence, type ZecaSpeaks, type ProjectPrefs, type Rule, type VoiceStatus, type ChatAccess, type ChatProvider, type ModelChoice, type UpdateStatus, type DictationPermission, type DictationMusic, type Theme, type MachineRow, type MachineProject, type IslandSpot } from "../../bridge";
import { SPECIES, speciesSet } from "../../character/flock";
import { LOOK_GROUPS, dress } from "../../character/looks";
import { drawFrame, frameAt, type Frame } from "../../character/sprites";
import { perchOf } from "../../character/zeca";
import { AGENTS as REGISTRY } from "../../agents";
import { acpSummary, apiSummary, dot, engineSummary } from "./provider-status";
import { brandMark } from "../../brands";
import { setPlaceShown, createSettingsSearch, setListedRows, settingsRow, type Found } from "./search";
import { LABS, labOn } from "../../labs";
import { CONNECTORS, connectorError } from "../../connectors";
import { FLOCK_POOLS, FLOCKS } from "./flock-pools";
import { el } from "../../dom";
import { button, confirmed, diff, disclosure, row, saveSetting, setDefaults, takeDefault, toggle, withDefault } from "./pieces";
import { policiesSection, policyCount, policyEditing, refreshPolicies } from "./policies";
import { routinesSection } from "./routines";
import { createDoctor } from "./doctor";
import { createMeetingAssets } from "./meeting-assets";
import { createRealtimeSettings } from "./realtime";
import { createMeetingSettings } from "./meeting-summary";
import { createCleanupSettings } from "./dictation-styles";
import { createQuestionAgents } from "./question-agents";
import { createDictationDoctor } from "./dictation-doctor";
import { createWindowsPlayerAudio } from "./windows-player-audio";
import { createGitea } from "./gitea";
import { createGithubCheck } from "./github-check";
import { createWindowsShortcuts } from "./windows-shortcuts";
import { LANGUAGES as APP_LANGUAGES, locale, setLang, t, tk } from "../../i18n";
import { readHiddenModels, setModelHidden } from "../../model-prefs";
import { historyCard, type Activity, type ActivityActions } from "./activity";
import { createBudget } from "./budget";
import { phoneEvent, phonePage, refreshPhone } from "./phone";
import { machinesEvent, machinesOff, machinesOn, machinesPage, refreshMachines } from "./machines";
import { Sound } from "../../sound";
import { icon } from "../../island/icons";
import { GROUPS, PAGES, pageShown, type Page } from "./pages";
import { tabByKey } from "../nest/head";
import { openLinksRow } from "./open-links";
import type { OpenLinks } from "../../links";

/** The agents Settings installs, from the registry; a retired one shows only while its hooks are still there, to remove
 *  them. */
const AGENTS: { kind: InstallAgent; name: string; plugin: boolean; retired: boolean }[] = REGISTRY.filter((a) => a.setup !== "none").map(
  (a) => ({ kind: a.id as InstallAgent, name: a.name, plugin: a.setup === "plugin", retired: a.setup === "remove-only" }),
);

/** What the installer writes for an agent: hooks in its config, or a plugin file of ours. */
const setupWord = (kind: InstallAgent): string => (AGENTS.find((a) => a.kind === kind)?.plugin ? "plugin" : "hooks");

interface Panel {
  status: InstallStatus | null;
  message: { text: string; error: boolean } | null;
  pending: { install: boolean; preview: InstallPreview } | null;
}

const dictation = dictationStatus(true);
const meetingAssets = createMeetingAssets({ status: Bridge.meetingAssetsStatus, review: Bridge.meetingAssetsReview,
  begin: Bridge.meetingAssetsBegin, cancel: Bridge.meetingAssetsCancel });
const realtimeSettings = createRealtimeSettings({ load: Bridge.voiceRealtimeSettings, save: Bridge.setVoiceRealtime }, () => { apiSelected = "openai"; choosePage("agents"); });
const meetingSettings = createMeetingSettings({ load: Bridge.appSettings, providers: Bridge.apiProviders, enable: Bridge.setMeetingSummary }, () => choosePage("agents"));
const dictationDoctor = createDictationDoctor({ report: Bridge.dictationDoctor, start: Bridge.dictationMicStart,
  status: Bridge.dictationMicStatus, stop: Bridge.dictationMicStop });
/** The same six-second test under the microphone picker: a level to see before dictating. */
const voiceMicTest = createDictationDoctor({ report: Bridge.dictationDoctor, start: Bridge.dictationMicStart,
  status: Bridge.dictationMicStatus, stop: Bridge.dictationMicStop }, true);
const questionAgents = createQuestionAgents({ settings: Bridge.appSettings, set: Bridge.setQuestionAgents,
  status: Bridge.questionInstallStatus, preview: Bridge.questionInstallPreview, apply: Bridge.questionInstallApply });
const cleanupSettings = createCleanupSettings({ load: Bridge.appSettings, providers: Bridge.apiProviders, apps: Bridge.dictationStyles,
  enable: Bridge.setDictationCleanup, options: Bridge.setDictationStyleOptions, app: Bridge.setDictationAppStyle }, () => choosePage("agents"));
Bridge.onDictationStyles(() => { if (page === "dictation") cleanupSettings.refresh(); });
const root = document.getElementById("settings")!;
const gitea = createGitea({ read: Bridge.giteaConnection, save: Bridge.setGiteaConnection });
const githubCheck = createGithubCheck({ check: Bridge.checkGithubAccess }, () => {
  const st = connectorStatus.get("github");
  return st?.account && st.host ? `${st.account} (${st.host})` : null;
});
window.addEventListener("pagehide", () => gitea.hide());
document.addEventListener("visibilitychange", () => gitea.context(page === "connectors" && !document.hidden, connectorStatus.get("gitea")?.enabled ?? false));
let boundShortcuts: Record<string, string> = {};
const boundKeys = (...ids: string[]) => ids.map(id => boundShortcuts[id]?.trim() || t("Not bound")).join(" · ");
const keepShortcuts = (keys: Record<string, string>) => {
  boundShortcuts = keys;
  if (page === "general" || page === "appearance" || page === "island" || page === "sound" || page === "shortcuts" || page === "dictation") render();
};
Bridge.onShortcutKeys(keepShortcuts);
void Bridge.shortcutKeys().then(keepShortcuts, () => {});
const windowsShortcuts = createWindowsShortcuts({ read: Bridge.windowsShortcuts, save: Bridge.setWindowsShortcuts }, () => {
  if (page === "general" || page === "appearance" || page === "island" || page === "sound" || page === "shortcuts" || page === "dictation") render();
}, () => {
  // The sidebar marks keys waiting for Apply without a redraw: the field being edited keeps its focus.
  const nav = root.querySelector<HTMLElement>('.sidebar .nav[data-page="shortcuts"]');
  if (nav) navMark(nav, "shortcuts");
});
windowsShortcuts.initialize();
const playerAudio = createWindowsPlayerAudio({ status: Bridge.mediaAudioStatus, list: Bridge.mediaAudioChoices, select: Bridge.mediaAudioSelect }, () => { if (page === "dictation") render(); });


Bridge.onMediaAudioCleared(() => playerAudio.changed());

const budget = createBudget({ today: Bridge.spendToday, setBudget: Bridge.budgetSet });
Bridge.onSpend(() => { if (page === "activity") budget.refresh(); });
// Settings is a dialog over the Nest: its own small header (drag, title, close); the Nest stays as it
// was under it, and Esc or the close button returns to it.
const dialogTitle = el("span", { class: "dialog-title" });
const dialogWarn = el("span", { class: "dialog-warn" });
dialogWarn.setAttribute("role", "alert");
dialogWarn.hidden = true;
let closeArmed = false;
const hasUnsavedDraft = () => policyEditing() || windowsShortcuts.pending() > 0;
const clearCloseWarn = () => {
  closeArmed = false;
  dialogWarn.textContent = "";
  dialogWarn.hidden = true;
};
const requestCloseSettings = () => {
  if (hasUnsavedDraft() && !closeArmed) {
    closeArmed = true;
    dialogWarn.textContent = t("Unsaved changes. Press Esc or close again to discard.");
    dialogWarn.hidden = false;
    return;
  }
  clearCloseWarn();
  void Bridge.closeSettings();
};
const dialogClose = el("button", { class: "dialog-close", onclick: requestCloseSettings }, icon("close", 16, 2));
const dialogHead = el("header", { class: "dialog-head" }, dialogTitle, dialogWarn, dialogClose);
dialogHead.setAttribute("data-tauri-drag-region", "");
dialogTitle.setAttribute("data-tauri-drag-region", "");
const relabelDialog = () => {
  dialogTitle.textContent = t("Settings");
  dialogClose.setAttribute("aria-label", t("Close settings"));
  dialogClose.title = t("Close settings (Esc)");
};
relabelDialog();
root.before(dialogHead);
document.body.classList.add("dialog");
// Dictation's pages read which session is in front, for their context.
Bridge.onView((v) => dictation.context(v));
// Alt+1 to 5 go to a Nest tab (Settings closes); Ctrl+F or / focuses search; Esc closes Settings, unless a field or menu takes it.
window.addEventListener("keydown", (e) => {
  const pick = tabByKey(e, zeca);
  const inField = !!(e.target as Element | null)?.closest?.("input, textarea, select, [contenteditable]");
  if (pick) {
    e.preventDefault();
    void Bridge.openNest(pick);
  } else if (((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "f") || (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === "/" && !inField)) {
    const searchInput = root.querySelector<HTMLInputElement>(".settings-search");
    if (searchInput) {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
  } else if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing && !inField) {
    e.preventDefault();
    requestCloseSettings();
  }
});
const asked = (section: string): Page | null => section === "chatmemory" ? "zeca" : section === "dictationdiagnostics" ? "about" : dictationSetting(section) ? "dictation" : PAGES.find((p) => p.id === section)?.id ?? null;
/** The page the app asked for (the tray's Set up agents…), else General until the agents are read:
 *  Agents when one has no hooks yet or older ones (`chooseStart`). */
/** Opened from the palette at one row (X3): its page, and the row is landed on once drawn. */
const linkedRow = settingsRow(location.hash.slice(1));
const linkedPlace = linkedRow?.place ?? location.hash.slice(1);
let focusDestination = dictationSetting(linkedPlace) !== null || linkedPlace === "chatmemory";
let chatSection: "memory" | null = linkedPlace === "chatmemory" ? "memory" : null;
let dictationSection: DictationSetting = dictationSetting(linkedPlace) ?? "voice";
const linked = asked(linkedPlace);
let page: Page = linked ?? "general";
/** The user went to a page: the start page no longer moves. */
let navigated = linked !== null;
/** The agents of one machine, as Settings lists them: this computer's on Agents, a WSL distro's
 *  under its card on Machines. One list, one card and one review for both: only where the
 *  installer runs differs, and the app decides that from `machine`. */
interface AgentScope {
  /** `null` for this computer, else the distro's machine (`wsl:<name>`). */
  machine: string | null;
  panels: Map<InstallAgent, Panel>;
  /** The agents whose CLI was found there; null until that is known. */
  present: Set<string> | null;
  /** The agent whose detail shows, kept while Settings is open. */
  selected: string | null;
  /** A distro only: the agents with no Linux build, which nothing can be installed for there
   *  (docs/dev/wsl.md, Q12). */
  unavailable?: Set<string>;
}
const newPanels = () => new Map<InstallAgent, Panel>(AGENTS.map((a) => [a.kind, { status: null, message: null, pending: null }]));
const panels = newPanels();
/** This computer's agents. */
const local: AgentScope = { machine: null, panels, present: null, selected: null };
let connectorStatus = new Map<string, ConnectorStatus>();
/** Read once at least, and whether the last read failed: until then a switch is unknown, not off. */
let connectorsRead = false;
let connectorsFailed = false;
let sounds = true;
/** Percent, as the slider shows it: a repaint mid-drag keeps the drag. */
let volume = 50;
/** Percent, as last saved: a failed save goes back to it. */
let savedVolume = 50;
let nowPlaying = false;
let codexUsage = false;
let claudeUsage = false;
let priceUpdates = false;
/** How long the local usage scan keeps what it read, and the user's own prices (U7). */
let usageKeepDays = 90;
type PriceOverride = { like?: string; input?: number; output?: number; cacheRead?: number; cacheWrite?: number };
let priceOverrides: Record<string, PriceOverride> = {};
/** The *Add a price* form, while it is open. */
let priceDraft: { model: string; like: boolean; target: string; input: string; output: string; cacheRead: string; cacheWrite: string; error: string } | null = null;
/** The update notice; null until read. Distro packages say it is not available. */
let update: UpdateStatus | null = null;
let priceStatus: import("../../bridge").ModelPriceStatus | null = null;
let nativeChat = true;
let chatFallback: ChatProvider | null = null;
/** The engine *New conversation* starts with (null: the one before), and its model for new ones. */
let chatEngine: ChatProvider | null = null;
/** Conversations named by a small model after their first reply (T3). */
let chatTitles = false;
/** Days without activity before a conversation's engine is released (T7's Lab); null, never. */
let chatSettleDays: number | null = null;
/** Each engine's models in Settings → Agents, read on a click (an ACP engine starts a session to list them). */
const engineModels = new Map<string, { models: ModelChoice[] | null; failed: boolean; filter: string; def: string | null }>();
let newModels: { engine: ChatProvider; models: ModelChoice[] | null; model: string | null } | null = null;
let dictationInsert = false;
let dictationCaption = true;
let dictationCommands = true, dictationCommandChat = false;
let dictationCommandMedia = false, dictationCommandMediaChanged = false;
let dictationCommandApps = false, dictationCommandAppsChanged = false;
let dictationCommandOutput = false, dictationCommandOutputChanged = false;
let dictationCommandsChanged = false, dictationCommandChatChanged = false;
let dictationSound = true;
let dictationKeep = "30";
let dictationKeepChanged = false;
let dictationMicrophone: string | null = null;
let dictationMicrophoneChanged = false;
let dictationCutRepeats = true;
let dictationRetryBase = true;
let dictationVocabulary = false;
let dictationProjectVocabulary = false;
let dictationVocabularyChanged = false;
let dictationProjectVocabularyChanged = false;
let dictationCutRepeatsChanged = false;
let dictationRetryBaseChanged = false;
let dictationSpokenCode = true;
let dictationSpokenCodeChanged = false;
let dictationMusic: DictationMusic = "lower";
let dictationMusicChanged = false;
let dictationCancelByVoice = true;
let dictationCancelByVoiceChanged = false;
let microphoneSaving = false;
let microphones: string[] | null = null;
let microphonesLoading = false;
let microphonesFailed = false;
let dictationDoubleTap = true;
let dictationSpaceLock = true;
let dictationEscapeCancel = true;
let dictationDoubleTapChanged = false;
let dictationSpaceLockChanged = false;
let dictationEscapeCancelChanged = false;
let dictationInsertChanged = false;
let dictationEraseConfirm = false;
let dictationErasing = false;
let dictationEraseFailed = false;
let dictationErased = false;
let shortcutsOpening = false;
let shortcutsOpenFailed = false;
let dictationInsertAvailable = false;
const permissionErrors = new Set([
  tk("Dictation insertion is changed in Settings."),
  tk("Dictation insertion requires native X11 or Plasma Wayland."),
  tk("The keyboard permission token is unavailable."),
  tk("Insertion is off, but its saved keyboard token could not be removed. Turn insertion off again."),
  tk("The keyboard permission worker is unavailable."),
  tk("Enable dictation insertion in Settings first."),
  tk("Dictation insertion is unavailable."),
  tk("Windows focus tracking is unavailable."),
]);
async function permissionWrite<T>(write: () => Promise<T>): Promise<T> {
  try { return await write(); } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(permissionErrors.has(message) ? t(message) : message);
  }
}
let permissionFailure: string | null = null;
let dictationWayland = false;
let permissionEvents = 0;
let dictationPermission: DictationPermission = "off";
Bridge.onDictationPermission(state => { permissionEvents++; dictationPermission = state; if (page === "dictation") render(); });
void Bridge.dictationPermission().then(state => { if (permissionEvents) return; dictationPermission = state; if (page === "dictation") render(); }, () => {});
/** Who answers the chat's cards (ADR 0002). */
let chatAccess: ChatAccess = "ask";
/** Zeca's memory (M4): the journal, and each day summed up by a small model. */
let memory = false;
let journalSummary = false;
let localEmbeddings = false;
let memorySuggest = false;
let sleep = false;
/** When Zeca's unasked lines come forward (K1). */
let zecaSpeaks: ZecaSpeaks = "now";
let routinesSwitch = false;
/** Built once and kept across repaints: it loads its own list. */
let routinesList: ReturnType<typeof routinesSection> | null = null;
let antigravityApprovals = false;
/** Settings → Labs: the beta features turned on, by key. */
let labs: Record<string, boolean> = {};
let voice: VoiceStatus | null = null;
/** Model id → percent downloaded, for every download running. */
const downloading = new Map<string, number>();
let voiceError: string | null = null;
let autostart = false;
let keepAwake = true;
let openLinks: OpenLinks = "system";
let foldAfter = 15;
let openOnHover = false;
/** The language chosen, or null to follow the system. */
let language: string | null = null;
let theme: Theme = DEFAULT_THEME;
/** Why the last theme change did not hold, until the next one. */
let themeNote: string | null = null;
/** A theme being saved: the tiles wait, so two clicks never race. */
let themeSaving = false;
/** Seconds the open island waits before folding, as the settings offer them. */
const FOLD_CHOICES = [5, 10, 15, 30, 60];
let zecaSpecies = "atratus";
let zecaLook = "auto";
/** Zeca's looks, as crates/core/src/looks.rs names them. */
const LOOKS = LOOK_GROUPS.flatMap((g) => g.looks);
let flock: Flock = "brazil";
let visitors = true;
let presence: Presence = "island";
let notifications = true;
let quietWhenWatching = true;
/** Do not disturb until then (epoch seconds), or off. */
let dndUntil: number | null = null;
/** The lengths Settings offers, in minutes. */
const DND_CHOICES = [30, 60, 240];
let zeca = true;
let widget: Corner | null = null;
let monitor: string | null = null;
let islandSpot: IslandSpot = "top";
let monitors: { name: string; label: string }[] = [];
let version = "";
let settingsPath = "";
let dataPath = "";
/** What the app keeps on this computer, read when About opens (X8b). */
let spaceUsed: { voiceModels: number; meetings: number; database: number; logs: number } | null | "failed" = null;
let spaceAsked = false;
/** Null until read: an unread list is unknown, never "nothing". A failed read keeps the last one. */
let rules: Rule[] | null = null;
let rulesFailed = false;
let rulesNote: string | null = null;
let projects: Record<string, ProjectPrefs> | null = null;
/** The choices kept for other machines' folders (a WSL distro's own). */
let machineProjects: MachineProject[] = [];
let projectsFailed = false;
let projectsNote: string | null = null;
/** Full access waits for a second, explicit click before it is saved. */
let askingFull = false;
let accessNote: string | null = null;

/** A list that is being read, or could not be: the page says so instead of showing it empty. */
function readState(failed: boolean, reading: string, failure: string, retry: () => void): HTMLElement {
  const card = el(
    "section",
    { class: "card read-state" },
    el("p", { class: failed ? "note error" : "note", text: failed ? failure : reading }),
    failed ? button(t("Try again"), retry) : null,
  );
  card.setAttribute("role", failed ? "alert" : "status");
  return card;
}
let apiProviders: ApiProvider[] = [];
/** The chat's engines as last checked, and when; read when Chat & voice opens, again on request. */
let engines: import("../../bridge").ChatEngines | null = null;
let enginesLoading = false;
let enginesNote: string | null = null;
let apiSelected = "";
/** Provider id → its live model list, or why it couldn't be had. */
const apiModels = new Map<string, { models: string[] } | { error: string }>();
const apiLoading = new Set<string>();
let apiMessage: { text: string; error: boolean } | null = null;
/** Zeca's web tools (Z7), and the last thing their rows said. */
let web: WebSettings | null = null;
let webMessage: { text: string; error: boolean } | null = null;

async function refreshRules(): Promise<void> {
  try {
    rules = await Bridge.rulesList();
    rulesFailed = false;
  } catch {
    rulesFailed = true;
  }
  if (page === "approvals") render();
}

function approvalsPage(): HTMLElement[] {
  const name = (cwd: string) => cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd;
  // What answers without a card, each behind one line: the log is what people come here to read.
  const group = (id: string, title: string, open: boolean, ...body: (HTMLElement | null)[]) => {
    // The page's one fold, as every page-level fold in Settings draws it.
    const d = disclosure(title, ...body.filter((n): n is HTMLElement => n !== null));
    d.classList.add("approvals-group");
    d.dataset.setting = id;
    d.open = open;
    return d;
  };
  const ruleCount = rules?.length;
  return [
    el("h1", { text: t("Approvals") }),
    el("p", { class: "lede", text: t("What answers a card without asking you, and the latest answers.") }),
    // What answers without a card is not only these rules: Zeca's chat access says so here too.
    ...(chatAccess === "ask" ? [] : [el("div", { class: "approvals-banner" },
      icon("warning", 14, 2),
      el("span", { text: chatAccess === "full"
        ? t("Full access: Zeca's chat runs commands and edits without a card. Only a policy's deny still refuses.")
        : t("Zeca's chat follows your policies: what they allow runs without a card.") }),
      button(t("Chat & voice"), () => choosePage("chat")))]),
    el("h2", { class: "settings-group-title", text: t("What answers without a card") }),
    group("approvals-rules", ruleCount === undefined ? t("Always allowed") : t("Always allowed ({n})", { n: ruleCount }), !!rulesNote || rulesFailed || ruleCount !== undefined,
    el("p", {
      class: "lede",
      text: t("What you allowed with Always on a card. Each covers only that exact command or file, agent and folder."),
    }),
    ...(rulesFailed
      ? [readState(true, "", t("Could not read your always-allowed permissions, so what is allowed is unknown."), () => void refreshRules())]
      : []),
    ...(rulesNote ? [el("p", { class: "note error", text: rulesNote })] : []),
    ...(!rules
      ? rulesFailed
        ? []
        : [readState(false, t("Reading your always-allowed permissions…"), "", () => {})]
      : [rules.length
      ? el(
          "section",
          { class: "card rows" },
          ...rules.map((r, i) =>
            el(
              "div",
              { class: "row" },
              el(
                "div",
                { class: "row-text" },
                el("div", { class: "row-title", text: r.target }),
                el("div", { class: "row-about", text: `${AGENTS.find(a => a.kind === r.agent)?.name ?? r.agent} · ${name(r.cwd)} · ${r.cwd}` }),
                // A rule answers on one machine only: another machine's says which.
                r.machine && r.machine !== "local" ? el("div", { class: "row-about", text: t("Answers only in the WSL distro {name}.", { name: r.machine.replace(/^wsl:/, "") }) }) : null,
              ),
              confirmed(t("Remove"), t("This permission asks again on its next request."), t("Remove permission"), () =>
                Bridge.ruleRemove(i).then(
                  () => {
                    rulesNote = null;
                    return refreshRules();
                  },
                  () => {
                    rulesNote = t("Could not remove the permission. It still applies.");
                    render();
                  },
                ),
              ),
            ),
          ),
        )
      : el("section", { class: "card" }, el("p", { class: "note", text: t("No Always rule yet, so every agent permission asks. Choose Always on a card to make one.") }))])),
    group("approvals-policies", t("Policies ({n})", { n: policyCount() }), true, ...policiesSection(render, false)),
    // The rules come first: this page sets them. Every answer, with filters and search, is in
    // Activity's Audit; the last few stay here to show what the rules did.
    el("h2", { class: "settings-group-title", text: t("Latest answers") }),
    el("p", { class: "lede", text: t("Who answered each card, kept 90 days and never changed.") }),
    answersLog.element,
  ];
}

/** The last answers, read when Approvals opens; the whole log opens in the Nest's Activity. */
const answersLog = createRecentAnswers(() => Bridge.nestAudit(), 5, () => void Bridge.openNest("audit"));

let activity: Activity | null = null;
let clearing = false;

async function refreshActivity(): Promise<void> {
  try {
    activity = await Bridge.activity(null);
  } catch {
    activity = null;
  }
  if (page === "activity") render();
}

const activityActions: Pick<ActivityActions, "history" | "confirmClear" | "clear"> = {
  history: async (on) => {
    await Bridge.setHistory(on);
    if (activity) activity = { ...activity, history: on };
  },
  confirmClear: (on) => {
    clearing = on;
    render();
  },
  clear: async () => {
    await Bridge.clearHistory();
    clearing = false;
    await refreshActivity();
  },
};

async function refreshProjects(): Promise<void> {
  try {
    projects = await Bridge.projectsList();
    machineProjects = await Bridge.machineProjectsList();
    projectsFailed = false;
  } catch {
    projectsFailed = true;
  }
  if (page === "projects") render();
}

/** Mute, pin and hide, per project folder: set from a session's quick actions on the island. */
function projectsPage(): HTMLElement[] {
  const name = (cwd: string) => cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd;
  const known = projects ?? {};
  const folders = Object.keys(known).sort((a, b) => name(a).localeCompare(name(b)));
  // This computer's projects, then each other machine's, each row naming its machine.
  const entries: { machine: string | null; distro: string | null; cwd: string; prefs: ProjectPrefs }[] = [
    ...folders.map((cwd) => ({ machine: null, distro: null, cwd, prefs: known[cwd] })),
    ...machineProjects.map((p) => ({ machine: p.machine, distro: p.name, cwd: p.cwd, prefs: p.prefs })),
  ];
  const set = (cwd: string, change: ProjectPrefs, machine: string | null, prefs: ProjectPrefs) => async (on: boolean) => {
    const next = { ...prefs, ...Object.fromEntries(Object.keys(change).map((k) => [k, on])) };
    await Bridge.projectSet(cwd, next, machine);
    await refreshProjects();
  };
  const choice = (label: string, on: boolean, change: (on: boolean) => Promise<void>) =>
    el("label", { class: "project-choice" }, toggle(on, change), el("span", { text: label }));
  return [
    el("h1", { text: t("Projects") }),
    el("p", {
      class: "lede",
      text: t("Choices per project folder, for all its sessions. Set them from a session's menu, on the island or in the Nest's Flock."),
    }),
    el("details", { class: "row-more" }, el("summary", { text: t("What each choice does") }), el("p", { text: t("Muted: no sounds or notifications, except on cards. Pinned: shown first. Hidden: off the island, except its cards. Bird: one species for all its sessions, or Automatic.") })),
    ...(projectsFailed
      ? [readState(true, "", t("Could not show your project choices, but they still apply."), () => void refreshProjects())]
      : []),
    ...(projectsNote ? [el("p", { class: "note error", text: projectsNote })] : []),
    ...(!projects
      ? projectsFailed
        ? []
        : [readState(false, t("Reading your project choices…"), "", () => {})]
      : [entries.length
      ? el(
          "section",
          { class: "card rows" },
          ...entries.map(({ machine, distro, cwd, prefs: p }) => {
            return el(
              "div",
              { class: "row" },
              el("div", { class: "row-text" }, el("div", { class: "row-title", text: name(cwd) }), el("div", { class: "row-about", text: cwd }),
                // A folder of a distro's own: the same name on this computer is another project.
                distro ? el("div", { class: "row-about", text: t("In the WSL distro {name}.", { name: distro }) }) : null),
              el(
                "div",
                { class: "project-choices" },
                choice(t("Muted"), !!p.mute, set(cwd, { mute: true }, machine, p)),
                choice(t("Pinned"), !!p.pin, set(cwd, { pin: true }, machine, p)),
                choice(t("Hidden"), !!p.hide, set(cwd, { hide: true }, machine, p)),
                dropdown(
                  [
                    { value: null as string | null, label: t("Automatic bird") },
                    // The king vulture is a role, never a project's breed.
                    ...SPECIES.filter((x) => x.id !== "papa").map((x) => ({ value: x.id as string | null, label: x.name })),
                  ],
                  p.species ?? null,
                  async (species) => {
                    await Bridge.projectSet(cwd, { ...p, species: species ?? undefined }, machine);
                    await refreshProjects();
                  },
                ),
                confirmed(t("Forget"), t("This project's choices are cleared."), t("Forget project"), () =>
                  Bridge.projectSet(cwd, {}, machine).then(
                    () => {
                      projectsNote = null;
                      return refreshProjects();
                    },
                    () => {
                      projectsNote = t("Could not forget the project. Its choices still apply.");
                      render();
                    },
                  ),
                ),
              ),
            );
          }),
        )
      : el("section", { class: "card" }, el("p", { class: "note", text: t("No project choices yet. Every session shows in arrival order, with sounds.") }),
          // The choices are made where the sessions are: one click there, not a trip to find it.
          el("div", { class: "actions" }, button(t("Open the Flock in the Nest"), () => void Bridge.openNest("flock"))))]),
  ];
}

// ── Pieces ───────────────────────────────────────────────────────────────────


/** Full access, asked: what it stops asking, Cancel (focused) and the grant. */
function fullAccessConfirm(warning: string): HTMLElement {
  const about = el("p", { class: "note warn with-icon" }, icon("warning", 14, 2), el("span", { text: warning }));
  about.id = "full-access-effect";
  const stop = () => {
    askingFull = false;
    render();
  };
  const grant = el("button", { class: "btn danger", text: t("Turn on full access") });
  grant.setAttribute("aria-describedby", about.id);
  grant.onclick = () => {
    grant.disabled = true;
    Bridge.setChatAccess("full").then(
      () => {
        chatAccess = "full";
        askingFull = false;
        render();
      },
      () => {
        askingFull = false;
        accessNote = t("Could not turn on full access. Zeca's cards still ask.");
        render();
      },
    );
  };
  const box = el("div", { class: "row access-confirm" }, el("div", { class: "row-text" }, about), el("div", { class: "actions" }, button(t("Cancel"), stop), grant));
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    stop();
  });
  return box;
}

function segmented<T>(choices: { value: T; label: string }[], current: T, change: (v: T) => Promise<void>, gate?: (v: T) => boolean): HTMLElement {
  const box = el("div", { class: "segmented" });
  const buttons = choices.map(c => {
    const button = el("button", { text: c.label, onclick: () => {
      if (button.getAttribute("aria-pressed") === "true" || box.getAttribute("aria-busy") === "true") return;
      if (gate && !gate(c.value)) return;
      const before = choices[buttons.findIndex(button => button.getAttribute("aria-pressed") === "true")]?.value ?? current;
      paint(c.value);
      saveSetting(box, () => change(c.value), () => paint(before));
    } });
    return button;
  });
  box.append(...buttons);
  const paint = (value: T) => {
    buttons.forEach((button, i) => {
      button.classList.toggle("on", choices[i].value === value);
      button.setAttribute("aria-pressed", String(choices[i].value === value));
    });
  };
  paint(current);
  return box;
}

/** A choice that erases something asks first: what it erases, Cancel (focused) and the choice. */
type Guard<T> = (next: T, saved: T) => { effect: string; confirm: string } | null;

function dropdown<T>(
  choices: { value: T; label: string; title?: string }[],
  current: T,
  change: (v: T) => Promise<void>,
  guard?: Guard<T>,
): HTMLElement {
  const fallback = takeDefault();
  const box = el("select", { class: "field dropdown" });
  for (const [i, c] of choices.entries()) {
    const option = el("option", { text: c.label });
    option.value = String(i);
    if (c.title) option.title = c.title;
    option.selected = c.value === current;
    box.append(option);
  }
  box.dataset.savedValue = String(choices.findIndex(c => c.value === current));
  const defaultIndex = fallback ? choices.findIndex(c => c.value === fallback.value) : -1;
  if (defaultIndex >= 0) box.dataset.defaultIndex = String(defaultIndex);
  const ask = el("div", { class: "inline-confirm" });
  ask.hidden = true;
  // A guarded choice's row is keyed on the wrapper, so its pending save survives a repaint.
  const wrapper = guard ? el("div", { class: "guarded-choice" }, box, ask) : box;
  const save = (index: string, before: string) => {
    box.value = index;
    saveSetting(wrapper, () => change(choices[Number(index)]!.value), () => { box.value = before; });
  };
  box.addEventListener("change", () => {
    if (box.getAttribute("aria-busy") === "true") return;
    const index = box.value;
    const before = box.dataset.savedValue!;
    // Restore default and a pick both arrive here, so neither erases without the same question.
    const asked = guard?.(choices[Number(index)]!.value, choices[Number(before)]!.value);
    if (!asked) { ask.hidden = true; save(index, before); return; }
    box.value = before;
    const cancel = button(t("Cancel"), () => { ask.hidden = true; box.focus(); });
    const go = Object.assign(button(asked.confirm, () => { ask.hidden = true; save(index, before); box.focus(); }), { className: "btn danger" });
    const effect = el("p", { class: "note warn", text: asked.effect });
    effect.setAttribute("role", "alert");
    ask.replaceChildren(effect, el("div", { class: "actions" }, cancel, go));
    ask.hidden = false;
    cancel.focus();
  });
  return wrapper;
}

/** The volume, saved and heard once the slider is let go of. */
function slider(current: number, disabled: boolean): HTMLElement {
  const input = el("input", { class: "slider" });
  input.type = "range";
  input.min = "0";
  input.max = "100";
  input.step = "5";
  input.value = String(current);
  input.disabled = disabled;
  input.setAttribute("aria-label", t("Volume"));
  const shown = el("span", { class: "slider-value", text: `${current}%` });
  input.addEventListener("input", () => {
    volume = Number(input.value);
    shown.textContent = `${volume}%`;
  });
  input.addEventListener("change", () => {
    const percent = Number(input.value);
    saveSetting(
      input,
      async () => {
        await Bridge.setVolume(percent);
        savedVolume = percent;
        // The island may have muted the sounds since: then the preview stays quiet too.
        if (!sounds) return;
        Sound.setVolume(percent);
        Sound.play("approval");
      },
      () => {
        volume = savedVolume;
        input.value = String(volume);
        shown.textContent = `${volume}%`;
      },
    );
  });
  return el("div", { class: "slider-box" }, input, shown);
}


function badge(text: string, kind: "ok" | "warn" | "error" | "off"): HTMLElement {
  return el("span", { class: `badge ${kind}`, text });
}




function ago(secs: number): string {
  const s = Math.max(0, Math.round(Date.now() / 1000 - secs));
  return s < 60 ? t("just now") : s < 3600 ? t("{n} min ago", { n: Math.round(s / 60) }) : t("{n} h ago", { n: Math.round(s / 3600) });
}

// ── Agents ───────────────────────────────────────────────────────────────────

async function refresh(kind: InstallAgent, scope: AgentScope = local): Promise<void> {
  const panel = scope.panels.get(kind)!;
  try {
    panel.status = await Bridge.installStatus(kind, scope.machine);
  } catch (e) {
    panel.message = { text: machineFailure(t("Could not read this agent's setup."), e), error: true };
    // Unreadable: that is for the Agents page to say (this computer's only: a distro's is on Machines).
    if (!navigated && !scope.machine) {
      navigated = true;
      page = "agents";
    }
  }
  if (!scope.machine) chooseStart();
  render();
}

/** Opened with no page asked for: Agents when an agent's hooks are older than this version, or
 *  none is installed yet (nothing works without them); General otherwise. An agent the user does
 *  not use is simply not installed, which is fine. Decided once every agent was read. */
function chooseStart(): void {
  if (navigated) return;
  const all = [...panels.values()].map((p) => p.status);
  if (all.some((s) => s === null)) return;
  navigated = true;
  const work = all.some((s) => s?.outdated) || all.every((s) => !s?.installed);
  if (work && page !== "agents") {
    page = "agents";
    location.hash = page;
  }
}

async function preview(kind: InstallAgent, install: boolean, scope: AgentScope = local): Promise<void> {
  const panel = scope.panels.get(kind)!;
  panel.message = null;
  try {
    panel.pending = { install, preview: await Bridge.installPreview(kind, install, scope.machine) };
  } catch (e) {
    panel.message = { text: machineFailure(t("Could not prepare the review."), e), error: true };
  }
  await refresh(kind, scope);
}

async function apply(kind: InstallAgent, scope: AgentScope = local): Promise<void> {
  const panel = scope.panels.get(kind)!;
  if (!panel.pending) return;
  const { install, preview } = panel.pending;
  panel.pending = null;
  try {
    const backup = await Bridge.installApply(kind, install, preview.fingerprint, scope.machine);
    const plugin = setupWord(kind) === "plugin";
    const done = plugin ? (install ? t("Plugin installed.") : t("Plugin removed.")) : install ? t("Hooks installed.") : t("Hooks removed.");
    panel.message = { text: backup ? t("{done} Backup: {path}", { done, path: backup }) : done, error: false };
  } catch (e) {
    // A distro that never said whether it wrote: the state below is read again, and says.
    panel.message = { text: writeUnconfirmed(e) ?? machineFailure(t("Could not write the file."), e), error: true };
  }
  await refresh(kind, scope);
}

function agentStatus(s: InstallStatus): HTMLElement {
  if (s.error) return badge(t("Can't read"), "error");
  if (!s.installed) return badge(t("Not installed"), "off");
  if (s.codex?.error) return badge(t("Codex's config unreadable"), "error");
  if (s.codex?.hooksDisabled) return badge(t("Hooks off in Codex"), "error");
  if (s.codex && s.codex.untrusted > 0) return badge(t("{n} to trust", { n: s.codex.untrusted }), "warn");
  if (s.outdated) return badge(t("Update available"), "warn");
  return badge(t("Installed"), "ok");
}

/** How an agent works with Vults: read on request, so its card shows its state first. */
function howItWorks(text: string): HTMLElement {
  return disclosure(t("How it works"), el("p", { class: "note", text }));
}

/** A step that undoes (Remove): present, never the eye's first stop. */
function quiet(b: HTMLButtonElement): HTMLButtonElement {
  b.classList.add("quiet");
  return b;
}

function agentCard(kind: InstallAgent, name: string, found = true, scope: AgentScope = local): HTMLElement {
  const { status: s, message, pending } = scope.panels.get(kind)!;
  // An agent with no Linux build has nothing to install in a distro: said, with no button.
  if (scope.unavailable?.has(kind)) {
    return el("section", { class: "card" }, el("div", { class: "card-title", text: name }),
      el("p", { class: "note", text: t("{name} is not available on Linux, so it cannot run in a WSL distro. Nothing is installed for it here.", { name }) }));
  }
  const notice = message ? el("p", { class: message.error ? "note error" : "note ok", text: message.text }) : null;
  if (!s) return el("section", { class: "card" }, el("div", { class: "card-title", text: name }), notice);

  const codexHelp = s.codex?.error
    ? el("p", { class: "note error", text: t("Vults can't read Codex's config.toml, so it can't see Codex's hooks: {error}", { error: s.codex.error }) })
    : s.codex && s.installed && !s.codex.hooksDisabled && s.codex.untrusted > 0
      ? el("p", {
          class: "note warn",
          text: t("Codex runs only hooks you trust and turn on: open Codex, type /hooks and trust or turn on the {n} Vults hooks.", { n: s.codex.untrusted }),
        })
      : null;
  // Installing would be refused (`install_blocked` in installer.rs): say why instead of offering it.
  const updateHelp = kind === "gemini"
    ? null
    : s.installBlocked
    ? el("p", { class: "note warn", text: s.installBlocked })
    : s.installed && s.outdated
      ? el("p", {
          class: "note warn",
          text: s.otherHookPath
            ? t("These hooks report to another copy of Vults, at {path}. Update them to use this app.", { path: s.otherHookPath })
            : kind === "claude"
              ? t("These hooks are outdated. Update them to answer Claude Code from the island.")
              : kind === "opencode"
                ? t("This plugin is outdated. Update it, then restart OpenCode.")
                : t("These hooks are outdated. Update them to get every island feature."),
        })
      : null;
  // The plan's usage reaches the island only through a statusLine of ours.
  const usageHelp =
    s.installed && s.statusLine === "none"
      ? howItWorks(t("Reinstall the hooks to see your plan's usage on the island. It adds a hidden status line to Claude Code."))
      : s.statusLine === "theirs"
        ? el("p", {
            class: "note",
            text: s.installed
              ? t("Reinstall the hooks to see your plan's usage on the island too. Your status line stays; removing the hooks restores it.")
              : t("Installing the hooks also shows your plan's usage on the island. Your status line stays; removing the hooks restores it."),
          })
        : null;
  const review = pending
    ? el(
        "div",
        { class: "review" },
        el("div", { class: "review-title", text: pending.install ? t("Review the install") : t("Review the removal") }),
        pending.preview.diff ? diff(pending.preview.diff) : howItWorks(t("Nothing to change.")),
        el(
          "div",
          { class: "actions" },
          button(t("Cancel"), () => {
            scope.panels.get(kind)!.pending = null;
            render();
          }),
          pending.preview.diff ? button(t("Write the file"), () => void apply(kind, scope), true) : null,
        ),
      )
    : null;

  return el(
    "section",
    { class: "card" },
    el("div", { class: "card-head" }, el("div", { class: "card-title brand-title" }, brandMark(kind, name, 20), el("span", { text: name })), agentStatus(s)),
    el("div", { class: "path", text: s.configPath }),
    s.hookReady ? null : el("p", { class: "note error", text: t("The hook relay is missing at {path}.", { path: s.hookPath }) }),
    s.error ? el("p", { class: "note error", text: s.error }) : null,
    codexHelp,
    updateHelp,
    usageHelp,
    kind === "gemini"
      ? el("p", {
          class: "note warn",
          text: t("Gemini CLI is no longer supported; Antigravity replaced it. Remove its hooks from Gemini's settings."),
        })
      : kind === "antigravity"
        ? el(
            "div",
            {},
            howItWorks(t("Hooks watch Antigravity's CLI, desktop and IDE sessions. Cost and context come only from the CLI's status line, which keeps your old command.")),
            // The switch is this computer's Antigravity's: a distro's rules are not read yet.
            s.installed && !scope.machine
              ? row(t("Approve commands from the island"), t("Shell commands no Antigravity rule covers wait on a card: Allow runs, Deny stops, no answer falls back to Antigravity's prompt. Older hooks need Update hooks… first."), toggle(withDefault("antigravityApprovals", antigravityApprovals), async (on) => {
                  await Bridge.setAntigravityApprovals(on);
                  antigravityApprovals = on;
                }))
              : null,
          )
        : kind === "opencode"
          ? howItWorks(t("OpenCode loads a plugin, not hooks: restart it after installing. Answer permissions on the island or in OpenCode; in OpenCode 2, questions only in its terminal."))
          : kind === "hermes"
            ? howItWorks(t("After installing, run hermes plugins enable vults and open a new Hermes session. Sessions, tools and changes show in Flock; permissions and questions stay in Hermes."))
          : kind === "qwen"
            ? howItWorks(t("Restart Qwen Code after installing. Permissions show on the island, then in Qwen's terminal if unanswered. Questions stay in its terminal."))
            : kind === "copilot"
              ? howItWorks(t("Vults adds its own file to ~/.copilot/hooks/. Restart Copilot after installing. Permissions show on the island, then in Copilot's terminal if unanswered."))
              : kind === "cursor"
                ? howItWorks(t("One hooks file for the editor and cursor-agent; other hooks in it stay. Cursor asks permissions itself. Restart Cursor after installing."))
                : kind === "droid"
                  ? howItWorks(t("Hooks run in Droid's CLI; Droid asks permissions in its own prompt. Restart Droid after installing."))
                  : kind === "kimi"
                    ? howItWorks(t("Hooks go in Kimi's config.toml, beside your settings; Kimi asks permissions itself. Restart Kimi after installing."))
                    : null,
    notice,
    s.error || pending
      ? null
      : el(
          "div",
          { class: "actions" },
          s.installBlocked
            ? null
            : // The white button is the step that is due: installing, updating, or a reinstall a note asks
              // for. A reinstall of hooks that are up to date is just there.
              button(
                setupWord(kind) === "plugin"
                  ? s.outdated ? t("Update plugin…") : s.installed ? t("Reinstall plugin…") : t("Install plugin…")
                  : s.outdated ? t("Update hooks…") : s.installed ? t("Reinstall hooks…") : t("Install hooks…"),
                () => void preview(kind, true, scope),
                // An agent that is not on this computer has nothing due: its install stays a plain button.
                (found && !s.installed) || s.outdated || usageHelp !== null,
              ),
          s.installed ? quiet(button(setupWord(kind) === "plugin" ? t("Remove plugin…") : t("Remove hooks…"), () => void preview(kind, false, scope))) : null,
        ),
    review,
  );
}

/** What each agent can do (W1): built once, asked again each time the page is opened. */
const doctor = createDoctor((fresh) => Bridge.agentsDoctor(fresh), (rows) => {
  const found = rows.filter((r) => r.path !== null).map((r) => r.id).sort().join(" ");
  if (local.present !== null && [...local.present].sort().join(" ") === found) return;
  // The agents the doctor found on this computer; null until it answered.
  local.present = new Set(found ? found.split(" ") : []);
  // A review in progress keeps its place: the grouping follows on the next paint.
  if (page === "agents" && ![...panels.values()].some((p) => p.pending)) render();
});
let doctorAsked = false;

// ── A WSL distro's agents (Settings → Machines) ─────────────────────────────

/** Why a distro's agents cannot be listed at all, by the app's code (`machines/agents.rs`), and
 *  what failed on the way to one of them. */
const MACHINE_ERRORS: Record<string, string> = {
  "machine:lab_off": tk("Turn on Agents in WSL in Settings → Labs first."),
  "machine:not_connected": tk("This distro is not connected right now. Check its state above, then try again."),
  "machine:outdated": tk("The copy of Vults inside this distro is older than this app, so its agents cannot be set up from here yet. It must be updated: turn the distro off and on again to copy this app's version into it."),
  "machine:gone": tk("The distro stopped answering before it was done. Check its state above, then try again."),
  "machine:timed_out": tk("The distro took too long to answer. Try again."),
  "machine:busy": tk("The distro is busy with other requests. Try again in a moment."),
  "machine:failed": tk("The distro answered something Vults could not read."),
};
const machineCode = (e: unknown): string => (e instanceof Error ? e.message : String(e)).trim();

/** A failure the user reads: a distro's own reason as its sentence, anything else as `failure`. */
function machineFailure(sentence: string, e: unknown): string {
  const known = MACHINE_ERRORS[machineCode(e)];
  return known ? t(known) : failure(sentence, e);
}

/** An apply the distro never answered: the file may or may not have been written. */
function writeUnconfirmed(e: unknown): string | null {
  const code = machineCode(e);
  return code === "machine:timed_out" || code === "machine:gone"
    ? t("The distro did not say whether it wrote the file. Its state is read again below: check it before trying again.")
    : null;
}

/** What Settings knows of one distro's agents while its bridge is connected. */
interface DistroAgents {
  scope: AgentScope;
  /** Why they cannot be listed (the distro's copy of Vults is older, it went away); null when they can. */
  blocked: string | null;
  /** The login shell did not answer: only the usual folders were searched. */
  shellSilent: boolean;
  checking: boolean;
}
const distroAgents = new Map<string, DistroAgents>();

/** Reads which agent CLIs the distro has and how each one's setup stands. `fresh` asks the
 *  distro's login shell again (Check again). */
async function readDistroAgents(machine: string, fresh: boolean): Promise<void> {
  const known = distroAgents.get(machine);
  if (!known || known.checking) return;
  known.checking = true;
  render();
  const mine = known;
  try {
    const found = await Bridge.machineAgents(machine, fresh);
    mine.scope.present = new Set(found.present);
    mine.scope.unavailable = new Set(found.unavailable ?? []);
    mine.shellSilent = !found.login;
    mine.blocked = null;
  } catch (e) {
    mine.blocked = machineFailure(t("Could not read this distro's agents."), e);
  }
  mine.checking = false;
  // Forgotten meanwhile (the distro disconnected): its answer is of a bridge that is gone.
  if (distroAgents.get(machine) !== mine) return;
  render();
  if (!mine.blocked) for (const a of AGENTS) if (!mine.scope.panels.get(a.kind)?.pending) void refresh(a.kind, mine.scope);
}

/** A distro's agents under its card, while it is connected: the same list, card and review as
 *  Settings → Agents, with the installer running inside the distro. */
function distroAgentsSection(m: MachineRow): HTMLElement[] {
  if (m.state.kind !== "connected") {
    // A new connection is a new bridge: what was read is of the old one.
    distroAgents.delete(m.machine);
    distroDoctors.delete(m.machine);
    return [];
  }
  let known = distroAgents.get(m.machine);
  if (!known) {
    known = { scope: { machine: m.machine, panels: newPanels(), present: null, selected: null }, blocked: null, shellSilent: false, checking: false };
    distroAgents.set(m.machine, known);
    // After this paint: reading repaints, and a paint must not start inside another.
    queueMicrotask(() => void readDistroAgents(m.machine, false));
  }
  const title = el("h3", { class: "shortcut-subtitle", text: t("Agents in {name}", { name: m.name }) });
  // What the search finds this part of the page by.
  title.dataset.setting = tk("Agents in this distro");
  if (known.blocked) {
    const alert = el("p", { class: "note error", text: known.blocked });
    alert.setAttribute("role", "alert");
    const again = button(t("Check again"), () => void readDistroAgents(m.machine, true));
    again.setAttribute("aria-label", t("Check {name} again", { name: m.name }));
    return [title, el("section", { class: "card read-state" }, alert, again)];
  }
  if (known.scope.present === null) {
    const wait = el("section", { class: "card read-state" }, el("p", { class: "note", text: t("Looking for agents in this distro…") }));
    wait.setAttribute("role", "status");
    return [title, wait];
  }
  const again = button(known.checking ? t("Checking…") : t("Check again"), () => void readDistroAgents(m.machine, true));
  again.setAttribute("aria-label", t("Check {name} again", { name: m.name }));
  again.disabled = known.checking;
  const section = el("div", { class: "machine-agents" },
    title,
    el("p", { class: "note", text: t("Each install writes the agent's own configuration inside the distro, after you review the change. A dated backup is kept beside the file.") }),
    known.shellSilent ? el("p", { class: "note warn", text: t("This distro's login shell did not answer, so only the usual folders were searched. An agent installed elsewhere shows as not found.") }) : null,
    ...agentCards(known.scope),
    el("div", { class: "actions" }, again),
    distroDoctor(m));
  section.dataset.machineAgents = m.machine;
  return [section];
}

/** One distro's group on Settings → Agents: its name, then its agents as on Machines, or why
 *  they cannot be listed now. */
function distroAgentsGroup(m: MachineRow): HTMLElement[] {
  // Connected: the list names its distro itself, as on Machines.
  if (m.state.kind === "connected") return distroAgentsSection(m);
  const title = el("h3", { class: "shortcut-subtitle", text: t("Agents in {name}", { name: m.name }) });
  // Not connected: nothing of its agents is known. Said, with the way to the page that fixes it.
  distroAgentsSection(m);
  const card = el("section", { class: "card read-state" },
    el("p", { class: "note", text: t("This distro is not connected right now, so its agents cannot be listed. Check its state in Settings → Machines.") }),
    button(t("Machines"), () => choosePage("machines")));
  card.setAttribute("role", "status");
  return [title, card];
}

/** What each agent can do in a distro: the doctor's rows read there (the CLI's place and
 *  version, its hooks), kept per distro while its bridge is connected. */
const distroDoctors = new Map<string, ReturnType<typeof createDoctor>>();
function distroDoctor(m: MachineRow): HTMLElement {
  let doctor = distroDoctors.get(m.machine);
  if (!doctor) {
    doctor = createDoctor((fresh) => Bridge.machineDoctor(m.machine, fresh));
    distroDoctors.set(m.machine, doctor);
    doctor.refresh();
  }
  const fold = disclosure(t("What each agent can do in {name}", { name: m.name }),
    el("p", { class: "note", text: t("What each agent in this distro can do with Vults: its CLI and version there, and its hooks. Asking runs each CLI found with --version, inside the distro.") }),
    doctor.element);
  // Each distro's own fold: one opened must not open the others on the next repaint.
  fold.dataset.setting = `machine-doctor:${m.machine}`;
  return fold;
}

/** The agents on this computer first, each with the step that is due; the others fold away. Before
 *  the doctor answers, or if its check fails, every agent shows as it always did. */

/** One agent in Zeca's chat: how its engine stands and its own sign-in; none for one that is not an
 *  engine. One still in Labs says so. */
/** An engine's models: how many, what a new conversation starts with, a filter, and which ones the
 *  chat's picker leaves out (kept on this computer, beside the favorites). */
function engineModelRows(engine: ChatProvider): HTMLElement[] {
  const known = engineModels.get(engine);
  const load = () => {
    engineModels.set(engine, { models: null, failed: false, filter: "", def: null });
    render();
    void Promise.all([Bridge.chatModels(engine), Bridge.chatPick(null).catch(() => ({}) as Record<string, { model?: string | null }>)]).then(
      ([models, picks]) => {
        const key = engine.startsWith("acp:") ? engine.slice(4) : engine;
        // None picked: the model its CLI runs by default, named like any other.
        engineModels.set(engine, { models, failed: false, filter: "", def: picks[key]?.model ?? models.find(m => m.default)?.id ?? null });
        render();
      },
      () => { engineModels.set(engine, { models: [], failed: true, filter: "", def: null }); render(); },
    );
  };
  if (!known) return [row(t("Models"), t("What this engine offers in the chat, and which ones its picker shows."), button(t("Show models"), load))];
  if (!known.models) return [row(t("Models"), t("Reading the models…"), el("span"))];
  if (known.failed || !known.models.length)
    return [row(t("Models"), known.failed ? t("This engine did not list its models.") : t("This engine lists no models."), button(t("Read again"), load))];
  const models = known.models;
  const hidden = readHiddenModels();
  const shown = models.filter(m => !hidden.has(`${engine}:${m.id}`)).length;
  const def = known.def ? models.find(m => m.id === known.def)?.label ?? known.def : t("Default model");
  const filter = known.filter.trim().toLowerCase();
  const list = el("div", { class: "engine-models" });
  list.setAttribute("role", "group");
  list.setAttribute("aria-label", t("Models"));
  const paint = () => {
    const now = readHiddenModels();
    list.replaceChildren(...models
      .filter(m => !filter || `${m.label} ${m.id}`.toLowerCase().includes(filter))
      .map(m => {
        const box = el("input") as HTMLInputElement;
        box.type = "checkbox";
        box.checked = !now.has(`${engine}:${m.id}`);
        box.addEventListener("change", () => { setModelHidden(engine, m.id, !box.checked); render(); });
        return el("label", { class: "engine-model" }, box,
          el("span", { class: "engine-model-name", text: m.label }),
          ...(m.id === known.def ? [el("span", { class: "badge", text: t("New conversations") })] : []));
      }));
  };
  paint();
  const search = el("input", { class: "field engine-models-filter" }) as HTMLInputElement;
  search.type = "search";
  search.placeholder = t("Filter models");
  search.value = known.filter;
  search.setAttribute("aria-label", t("Filter models"));
  search.addEventListener("input", () => { known.filter = search.value; render(); queueMicrotask(() => { const again = document.querySelector<HTMLInputElement>(".engine-models-filter"); again?.focus(); again?.setSelectionRange(search.value.length, search.value.length); }); });
  return [
    row(t("Models"),
      t("{shown} of {total} in the picker. New conversations start with {model}.", { shown, total: models.length, model: def }),
      button(t("Read again"), load)),
    el("div", { class: "engine-models-box" }, ...(models.length > 6 ? [search] : []), list,
      el("p", { class: "note", text: t("A model you clear stays out of the chat's picker on this computer. The one a conversation uses always shows.") })),
  ];
}

function agentEngine(kind: string): HTMLElement | null {
  const id = kind === "claude" || kind === "codex" ? kind : `acp:${kind}`;
  const lab = LABS.find(l => l.id === `acp-${kind}`);
  if (!engines && !enginesLoading && !enginesNote) checkEngines();
  const listed = id === "claude" || id === "codex" || (engines?.acp ?? []).some(a => a.id === id);
  const head = el("h3", { class: "shortcut-subtitle", text: t("In Zeca's chat") });
  if (lab && !labOn(labs, lab.id))
    return el("div", { class: "agent-engine" }, head,
      el("div", { class: "row" }, el("div", { class: "row-text" }, el("div", { class: "row-about", text: t("It joins the chat once you turn it on in Labs.") })),
        button(t("Labs"), () => choosePage("labs"))));
  if (!listed || !engines) return engines || lab ? null : el("div", { class: "agent-engine" }, head, el("p", { class: "note", text: t("Checking the engines…") }));
  const summary = id === "claude" || id === "codex" ? engineSummary(engines[id]) : acpSummary();
  const SIGN_IN = ["claude", "codex", "acp:antigravity", "acp:opencode"];
  const canSignIn = SIGN_IN.includes(id) && (id.startsWith("acp:") || engines[id as "claude" | "codex"] === "installed");
  const signIn = canSignIn
    ? button(t("Sign in"), () => {
        Bridge.chatSignIn(id as import("../../bridge").ChatProvider).then(
          () => { enginesNote = t("Finish signing in in the terminal that opened, then check again."); render(); },
          e => { enginesNote = failure(t("Could not open a terminal."), e); render(); },
        );
      })
    : null;
  return el("div", { class: "agent-engine" }, head,
    el("div", { class: "row engine-row" },
      el("div", { class: "row-about engine-state" }, dot(summary.dot), el("span", { text: summary.headline })),
      el("div", { class: "engine-actions" }, ...(signIn ? [signIn] : []), button(enginesLoading ? t("Checking…") : t("Check again"), () => checkEngines()))),
    enginesNote ? el("p", { class: "note", text: enginesNote }) : null,
    ...engineModelRows(id as ChatProvider));
}

function agentCards(scope: AgentScope = local): HTMLElement[] {
  const { panels } = scope;
  // A distro's words say "this distro" where this computer's say "this computer".
  const distro = scope.machine !== null;
  const listed = AGENTS.filter((a) => !a.retired || panels.get(a.kind)?.status?.installed || panels.get(a.kind)?.message);
  const known = scope.present;
  const here = (a: (typeof AGENTS)[number]) => {
    const p = panels.get(a.kind);
    return !known || known.has(a.kind) || !!p?.status?.installed || !!p?.status?.error || !!p?.message || !!p?.pending;
  };
  // No Linux build: its own group in a distro, never among what could be installed there.
  const noBuild = listed.filter((a) => scope.unavailable?.has(a.kind));
  const found = listed.filter((a) => here(a) && !noBuild.includes(a)), others = listed.filter((a) => !here(a) && !noBuild.includes(a));
  const due = listed.filter((a) => panels.get(a.kind)?.status?.outdated).length;
  // As t3code lists its providers: what is connected first, then what is here to set up, then the rest.
  const connected = found.filter((a) => !a.retired && panels.get(a.kind)?.status?.installed);
  const toSetUp = found.filter((a) => !a.retired && !panels.get(a.kind)?.status?.installed);
  const retired = found.filter((a) => a.retired);
  const groups: [string, typeof found][] = [
    [t("Connected to Vults"), connected],
    [known ? (distro ? t("In this distro, not connected yet") : t("On this computer, not connected yet")) : distro ? t("Checking this distro…") : t("Checking this computer…"), toSetUp],
    [t("No longer supported"), retired], [distro ? t("Not found in this distro") : t("Not found on this computer"), others],
    [t("Not available on Linux"), noBuild],
  ];
  const all = groups.flatMap(([, list]) => list);
  if (!all.some(a => a.kind === scope.selected)) scope.selected = all[0]?.kind ?? null;
  const state = (a: (typeof AGENTS)[number]): [string, "ok" | "warn" | "off"] => {
    const s = panels.get(a.kind)?.status;
    if (noBuild.includes(a)) return [t("Not available on Linux"), "off"];
    if (a.retired) return [t("No longer supported"), "warn"];
    if (s?.error) return [t("Can't read"), "warn"];
    if (s?.installed) return s.outdated ? [t("Update available"), "warn"] : [t("Connected"), "ok"];
    // Until the scan says what is here, an agent is not called "not connected": it may not be installed.
    if (!known) return [t("Checking…"), "off"];
    return others.includes(a) ? [distro ? t("Not in this distro") : t("Not on this computer"), "off"] : [t("Not connected yet"), "off"];
  };
  const list = el("div", { class: "provider-list agent-list" });
  list.setAttribute("role", "radiogroup");
  list.setAttribute("aria-label", distro ? t("Agents in this distro") : t("Agents"));
  const of = scope.machine ?? "local";
  for (const [title, agents] of groups) {
    if (!agents.length) continue;
    list.append(el("span", { class: "provider-group", text: title }));
    for (const a of agents) {
      const [line, kind] = state(a);
      const on = a.kind === scope.selected;
      const item = el("button", { class: `provider-item${on ? " on" : ""}` },
        brandMark(a.kind, a.name, 18),
        el("span", { class: "provider-text" }, el("span", { class: "provider-name", text: a.name }), el("span", { class: "provider-state", text: line })),
        dot(kind));
      item.addEventListener("click", (event) => {
        scope.selected = a.kind;
        render();
        if (event.detail > 0 && window.matchMedia?.("(max-width: 700px)").matches) {
          // This list's own detail: Machines may show one list per distro.
          const pane = [...root.querySelectorAll<HTMLElement>(".provider-pane")].find(n => n.dataset.agentsOf === of);
          pane?.querySelector<HTMLElement>(".agent-detail")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
        }
      });
      item.setAttribute("role", "radio");
      item.setAttribute("aria-checked", String(on));
      item.tabIndex = on ? 0 : -1;
      item.dataset.setting = distro ? `machine-agent:${scope.machine}:${a.kind}` : `agent:${a.kind}`;
      list.append(item);
    }
  }
  list.addEventListener("keydown", event => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = [...list.querySelectorAll<HTMLButtonElement>(".provider-item")];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    event.preventDefault();
    const target = items[next];
    if (!target) return;
    target.focus();
    target.click();
  });
  const chosen = all.find(a => a.kind === scope.selected);
  const detail = chosen
    // Zeca's chat runs its engines on this computer: a distro's agent has no engine row yet.
    ? el("div", { class: "provider-detail agent-detail" }, agentCard(chosen.kind, chosen.name, !others.includes(chosen), scope), distro ? null : agentEngine(chosen.kind))
    : el("div", { class: "provider-detail" }, el("p", { class: "note", text: t("No supported agent found. Install one, then reopen this page.") }));
  const pane = el("div", { class: "provider-pane" }, list, detail);
  pane.dataset.agentsOf = of;
  return [
    ...(due ? [el("p", { class: "note warn with-icon" }, icon("warning", 14, 2), el("span", { text: due === 1 ? t("1 agent needs an update.") : t("{n} agents need an update.", { n: due }) }))]
      : connected.length ? [el("p", { class: "note ok with-icon" }, icon("check", 14, 2), el("span", { text: t("All connected agents are up to date.") }))] : []),
    el("section", { class: "card provider-card" }, pane),
  ];
}

/** The API providers: the list beside the chosen one's key and model (t3code's providers). */
function apiSection(): HTMLElement[] {
  const p = apiProviders.find((x) => x.id === apiSelected);
  const message = apiMessage ? el("p", { class: `note${apiMessage.error ? " error" : " ok"}`, text: apiMessage.text }) : null;
  const done = (text: string, error = false) => {
    apiMessage = { text, error };
    void refreshApi();
  };

  // As t3code shows its providers: the list beside the chosen one's detail (stacked when narrow).
  const summary = p ? apiSummary(p) : null;
  const detail = p
    ? el("div", { class: "provider-detail" },
        el("div", { class: "provider-detail-head" },
          el("div", { class: "provider-detail-name" }, brandMark(p.id, p.label, 22), el("span", { text: p.label }), dot(summary!.dot))),
        el("div", { class: "rows" }, row(...keyRow(p, done)), row(...modelRow(p))),
        message)
    : el("div", { class: "provider-detail" }, el("p", { class: "note", text: t("Choose a provider on the left.") }));
  const rows: (HTMLElement | null)[] = [
    el("div", { class: "provider-pane" }, providerList(), detail),
  ];
  const apiNote = t("The API chat can't run commands or edit files. It reads files you drop and, when needed, what the island shows, and sends it to the provider. Keys stay in the system keyring and go only to their provider.");

  return [
    el("h2", { class: "settings-group-title", text: t("API providers") }),
    el("section", { class: "card provider-card" }, ...rows),
    el("p", { class: "note", text: apiNote }),
  ];
}

function agentsPage(): HTMLElement[] {
  if (!doctorAsked) {
    doctorAsked = true;
    doctor.refresh();
  }
  return [
    el("h1", { text: t("Agents") }),
    el("p", {
      class: "lede",
      text: t("Every agent and provider in one place: what Vults watches in your flock, and what runs Zeca's chat."),
    }),
    el("h2", { class: "settings-group-title", text: t("Agents on this computer") }),
    ...agentCards(),
    // Grouped by machine: each WSL distro turned on, with its own agents and their state.
    ...(pageShown("machines", labs) ? machinesOn().flatMap(distroAgentsGroup) : []),
    ...apiSection(),
    disclosure(t("What each agent can do"),
      el("p", { class: "note", text: t("What each agent on this computer can do with Vults, used by the router and your policies.") }),
      doctor.element,
    ),
  ];
}

// ── Connectors ───────────────────────────────────────────────────────────────

/** What Zeca may do with each connection: read here, chosen on this page (moved from the Nest). */
let zecaTools: import("../../bridge").ConnectorZecaTools | null = null;
let zecaToolsFailed = false;

async function refreshConnectors(): Promise<void> {
  try {
    connectorStatus = new Map((await Bridge.connectorsStatus()).map((c) => [c.id, c]));
    connectorsRead = true;
    connectorsFailed = false;
  } catch {
    connectorsFailed = true;
  }
  try {
    zecaTools = await Bridge.connectorZecaTools();
    zecaToolsFailed = false;
  } catch {
    zecaToolsFailed = true;
  }
  if (page === "connectors") render();
}

/** One connection's part of *What Zeca can do*: each tool in plain words, its use in the last day,
 *  its technical name under More. */
function zecaToolRows(id: string): HTMLElement | null {
  const z = zecaTools;
  if (!z || !["github", "gitlab", "gitea"].includes(id)) return null;
  const used = (calls: number, last: number | null) => last == null
    ? t("Not used yet.")
    : t("Used {n} times in the last 24 hours, last {when}.", { n: calls, when: ago(last / 1000) });
  const tool = (title: string, about: string, on: boolean, name: string, use: string, save: (on: boolean) => Promise<void>) =>
    row(title, `${about} ${use}`, toggle(on, async (next) => { await save(next); zecaTools = await Bridge.connectorZecaTools().catch(() => zecaTools); }),
      t("Technical name: {name}.", { name }));
  const rows = id === "github"
    ? [
        tool(t("Read the latest board"), t("Zeca reads pull requests, checks and review requests from the last sync. No new request to GitHub."),
          z.snapshot, "github_snapshot", used(z.calls, z.lastUsed), Bridge.setConnectorZecaSnapshot),
        tool(t("Read GitHub and propose changes"), t("Zeca reads repositories, issues, pull requests and Actions live. Every change he proposes shows an approval card first; merges too."),
          z.workItem, "github_work_item", used(z.liveReadCalls, z.liveReadLastUsed), Bridge.setConnectorZecaWorkItem),
      ]
    : [
        tool(t("Read the latest board"), id === "gitlab"
          ? t("Zeca reads the GitLab board from the last sync, in API chats and realtime voice. No new request.")
          : t("Zeca reads the Gitea board from the last sync, in API chats and realtime voice. No new request."),
          z.cachedSnapshots?.[id] === true, `${id}_snapshot`,
          used(z.cachedSnapshotUsage?.[id]?.calls ?? 0, z.cachedSnapshotUsage?.[id]?.lastUsed ?? null),
          (on) => Bridge.setConnectorSnapshot(id, on)),
      ];
  return el("div", { class: "connector-zeca" }, el("p", { class: "connector-zeca-head", text: t("What Zeca can do") }), ...rows);
}

/** Whose GitHub CLI Connections use, when the user chose a WSL distro's on Settings →
 *  Machines: said on the connection itself, with the way to change it. */
function githubMachineNote(): HTMLElement | null {
  const distro = pageShown("machines", labs) ? machinesOn().find((m) => m.gh) : undefined;
  if (!distro) return null;
  return el("div", { class: "row" },
    el("p", { class: "note", text: t("Uses the GitHub CLI (gh) of the WSL distro {name}, with its own login, while that distro is connected. Change it in Settings → Machines.", { name: distro.name }) }),
    button(t("Machines"), () => choosePage("machines")));
}

/** The same for GitLab's CLI, chosen apart (docs/dev/wsl.md, G2). */
function gitlabMachineNote(): HTMLElement | null {
  const distro = pageShown("machines", labs) ? machinesOn().find((m) => m.glab) : undefined;
  if (!distro) return null;
  return el("div", { class: "row" },
    el("p", { class: "note", text: t("Uses the GitLab CLI (glab) of the WSL distro {name}, with its own login, while that distro is connected. Change it in Settings → Machines.", { name: distro.name }) }),
    button(t("Machines"), () => choosePage("machines")));
}

function connectorsPage(): HTMLElement[] {
  return [
    el("h1", { text: t("Connection setup") }),
    el("p", { class: "lede", text: t("News from outside services on the island. Each one is off until you switch it on.") }),
    ...(presence === "paused" ? [el("div", { class: "inline" }, el("p", { class: "note", text: t("Paused: connectors do not check anything until you pick another presence in Island.") }), button(t("Island"), () => choosePage("island")))] : []),
    ...(connectorsFailed
      ? [readState(true, "", t("Could not read which connections are on. Their switches stay as they are."), () => void refreshConnectors())]
      : !connectorsRead ? [readState(false, t("Reading your connections…"), "", () => {})] : []),
    ...CONNECTORS.map((c) => {
      const st = connectorStatus.get(c.id);
      const control = toggle(st?.enabled ?? false, async (on) => {
        await Bridge.connectorEnable(c.id, on);
        await refreshConnectors();
      });
      if (!connectorsRead) control.disabled = true;
      control.setAttribute("aria-label", c.name);
      const state = !st?.enabled
        ? badge(t("Off"), "off")
        : st.overBudget
          ? badge(t("Budget spent"), "warn")
          : st.error
          ? badge(t("Error"), "error")
          : st.lastOk
            ? badge(t("Watching {what}", { what: st.watching }), "ok")
            : badge(t("Checking…"), "warn");
      return el(
        "section",
        { class: "card" },
        el(
          "div",
          { class: "card-head" },
          el("div", { class: "card-title brand-title" }, brandMark(c.id, c.name, 20), el("span", { text: c.name })),
          el(
            "div",
            { class: "head-right" },
            st?.enabled ? state : null,
            control,
          ),
        ),
        el("p", { class: "row-about", text: t(c.about) }),
        c.id === "gitea" ? gitea.element : null,
        c.id === "github" ? githubCheck.element : null,
        c.id === "github" ? githubMachineNote() : null,
        c.id === "gitlab" ? gitlabMachineNote() : null,
        zecaToolRows(c.id),
        c.id === "gitea" && st?.account && st.host ? el("p", { class: "note", text: t("Last successful Gitea account: {account} on {host}.", { account: st.account, host: st.host }) }) : null,
        c.id === "github" && st?.account && st.host ? el("p", { class: "note", text: t("Last successful GitHub CLI account: {account} on {host}.", { account: st.account, host: st.host }) }) : null,
        c.id === "gitlab" && st?.account && st.host ? el("p", { class: "note", text: t("Last successful GitLab CLI account: {account} on {host}.", { account: st.account, host: st.host }) }) : null,
        st?.enabled && st.lastOk && !st.error ? el("p", { class: "note", text: t("Last checked {when}.", { when: ago(st.lastOk) }) }) : null,
        st?.enabled && st.error ? el("p", { class: "note error", text: connectorError(st.error) }) : null,
        st?.enabled && st.overBudget
          ? el("p", { class: "note warn", text: t("Today's check limit is reached. It checks again once it has room.") })
          : null,
      );
    }),
    ...(zecaToolsFailed ? [el("p", { class: "note error", text: t("Could not load Zeca's connector tools.") })] : []),
    ...(zecaTools ? [el("p", { class: "note", text: t("Cached reads use no network budget. Live GitHub tools and connector polling share a limit of {n} per 24 hours.", { n: zecaTools.budget }) })] : []),
  ];
}

// ── General ──────────────────────────────────────────────────────────────────

/** A dollars-per-million field's value: a number from 0 to 100,000, or none when empty. */
function rate(text: string): number | null | undefined {
  if (!text.trim()) return undefined;
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 100_000 ? n : null;
}

/** Your prices (U7): a model priced like another one, or by your own rates, over the catalog's. */
function priceOverrideRows(): HTMLElement[] {
  const describe = (o: PriceOverride) => o.like
    ? t("Priced like {model}", { model: o.like })
    : t("${input} in, ${output} out per million tokens", { input: String(o.input ?? 0), output: String(o.output ?? 0) });
  const rows: HTMLElement[] = Object.entries(priceOverrides).map(([model, o]) => row(model, describe(o), button(t("Remove"), async () => {
    await Bridge.setPriceOverride(model, null);
    const { [model]: _gone, ...rest } = priceOverrides;
    priceOverrides = rest;
    render();
  })));
  if (!priceDraft) {
    rows.push(row(t("Your prices"), t("Price a model the catalog doesn't know, or differently: like another model, or by your own rates. Usage on this computer uses them."),
      button(t("Add a price"), () => { priceDraft = { model: "", like: true, target: "", input: "", output: "", cacheRead: "", cacheWrite: "", error: "" }; render(); })));
    return rows;
  }
  const d = priceDraft;
  const field = (label: string, value: string, set: (v: string) => void, wide = false) => {
    const input = el("input", { class: "field" });
    input.value = value;
    input.addEventListener("input", () => set(input.value));
    if (!wide) input.inputMode = "decimal";
    return el("label", { class: `price-field${wide ? " wide" : ""}` }, el("span", { text: label }), input);
  };
  const save = button(t("Save price"), async () => {
    const model = d.model.trim();
    let price: PriceOverride;
    if (d.like) price = { like: d.target.trim() };
    else {
      const [input, output, cacheRead, cacheWrite] = [d.input, d.output, d.cacheRead, d.cacheWrite].map(rate);
      if (input == null || output == null || cacheRead === null || cacheWrite === null) {
        d.error = t("Give an input and an output price, from 0 to 100,000 dollars per million tokens.");
        render();
        return;
      }
      price = { input, output, ...(cacheRead !== undefined ? { cacheRead } : {}), ...(cacheWrite !== undefined ? { cacheWrite } : {}) };
    }
    if (!model || (d.like && !price.like)) { d.error = t("Name the model, and the model it is priced like."); render(); return; }
    try {
      await Bridge.setPriceOverride(model, price);
      priceOverrides = { ...priceOverrides, [model]: price };
      priceDraft = null;
    } catch {
      d.error = t("Could not save this price. Check the names and the numbers.");
    }
    render();
  }, true);
  const kind = segmented<boolean>([{ value: true, label: t("Like another model") }, { value: false, label: t("My rates") }], d.like, async (v) => { d.like = v; render(); });
  rows.push(el("div", { class: "row price-draft" },
    el("div", { class: "row-title", text: t("Add a price") }),
    el("div", { class: "price-fields" },
      field(t("Model, as its agent names it"), d.model, v => { d.model = v; }, true),
      kind,
      ...(d.like
        ? [field(t("Priced like (a model in the catalog)"), d.target, v => { d.target = v; }, true)]
        : [field(t("Input $/M"), d.input, v => { d.input = v; }), field(t("Output $/M"), d.output, v => { d.output = v; }),
           field(t("Cache read $/M"), d.cacheRead, v => { d.cacheRead = v; }), field(t("Cache write $/M"), d.cacheWrite, v => { d.cacheWrite = v; })])),
    d.error ? el("p", { class: "note error", text: d.error }) : null,
    el("div", { class: "price-acts" }, save, button(t("Cancel"), () => { priceDraft = null; render(); }))));
  return rows;
}

function priceCatalogRow(): HTMLElement {
  const checked = priceStatus?.checkedAt;
  const text = checked == null ? t("No price catalog yet.") : `models.dev · ${t("Prices checked: {time}", { time: new Date(checked * 1000).toLocaleString(locale()) })}`;
  const state = priceStatus?.failed ? t("Price refresh failed.") : priceStatus?.stale && checked != null ? t("Cached prices have expired.") : "";
  const refresh = button(priceStatus?.updating ? t("Updating prices…") : t("Refresh prices"), () => {
    refresh.disabled = true;
    void Bridge.refreshModelPrices().then(status => { priceStatus = status; render(); }, () => {
      priceStatus = { enabled: priceUpdates, checkedAt: checked ?? null, stale: priceStatus?.stale ?? true, updating: false, failed: true }; render();
    });
  });
  refresh.disabled = !priceUpdates || !!priceStatus?.updating;
  return row(t("Price catalog"), [text, state].filter(Boolean).join(" · "), refresh);
}

Bridge.onModelPrices(status => { priceStatus = status; priceUpdates = status.enabled; if (page === "general") render(); });
Bridge.onUpdateNotice(status => { update = status; if (page === "general") render(); });

/** What the last look found, in one sentence. */
function updateState(u: UpdateStatus): string {
  if (u.checking) return t("Looking for a new version…");
  if (u.notice) return t("Vults {version} is available. You have {current}.", { version: u.notice.version, current: u.current ?? "?" });
  if (u.failed) return t("The last look failed. Vults tries again tomorrow, or now with Check now.");
  if (u.checkedAtMs != null) return t("You have the latest version, {current}. Checked {time}.", { current: u.current ?? "?", time: new Date(u.checkedAtMs).toLocaleString(locale()) });
  return t("Not checked yet.");
}

function updatesSection(): HTMLElement[] {
  const u = update;
  if (!u?.available) return [];
  const check = button(u.checking ? t("Checking…") : t("Check now"), () => {
    check.disabled = true;
    void Bridge.checkUpdateNow().then(status => { update = status; render(); }, () => { if (update) update = { ...update, checking: false, failed: true }; render(); });
  });
  check.disabled = u.checking;
  const controls = el("div", { class: "actions" }, check);
  if (u.notice) controls.append(button(t("Open release page"), () => void Bridge.openUpdatePage().catch(() => {})));
  return [
    el("h2", { class: "settings-group-title", text: t("Updates") }),
    el("section", { class: "card rows" },
      row(
        t("Look for new versions"),
        t("Once a day, Vults checks GitHub's public release list for a newer version. Nothing about you is sent; nothing is downloaded or installed."),
        toggle(u.consent.state === "yes", async on => { update = await Bridge.setUpdateChecks(on); render(); }),
      ),
      row(t("Version"), updateState(u), controls),
    ),
  ];
}

/** A small picture of Vults in `value`'s own colors: the island with its flock on the wire, the
 *  Nest's list with its chosen item, a card. Its colors are the theme's tokens, scoped to it. */
function themePreview(value: Theme): HTMLElement {
  const bird = (agent: string) => el("span", { class: `tp-bird tp-${agent}` });
  const preview = el("div", { class: "tp" },
    el("div", { class: "tp-island" }, el("span", { class: "tp-wire" }), bird("claude"), bird("codex"), bird("zeca")),
    el("div", { class: "tp-nest" },
      el("div", { class: "tp-side" }, el("span", { class: "tp-item on" }), el("span", { class: "tp-item" }), el("span", { class: "tp-item" })),
      el("div", { class: "tp-card" }, el("span", { class: "tp-title" }), el("span", { class: "tp-line" }), el("span", { class: "tp-line short" }),
        el("span", { class: "tp-chip" }))));
  preview.dataset.theme = value;
  preview.setAttribute("aria-hidden", "true");
  return preview;
}

/** The themes as tiles, each a picture of Vults in its colors; one radio group, arrows move. */
function themeTiles(): HTMLElement {
  const group = el("div", { class: "theme-tiles" });
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", t("Theme"));
  group.setAttribute("aria-busy", String(themeSaving));
  const tiles = THEMES.map(([value, label]) => {
    // SP Night's three keep the family as a tag, so each flavor's own name fits its tile.
    const night = value.startsWith("sp-night") ? label.replace(/^SP Night: /, "") : null;
    const name = night ?? t(label);
    const on = value === theme;
    const tile = el("button", { class: `theme-tile${on ? " on" : ""}`, onclick: () => choose(value) },
      themePreview(value),
      el("span", { class: "theme-name" },
        el("span", { text: name }),
        value === DEFAULT_THEME ? el("span", { class: "theme-tag", text: t("Default") }) : null));
    tile.setAttribute("aria-label", night ? label : name);
    tile.setAttribute("role", "radio");
    tile.setAttribute("aria-checked", String(on));
    tile.setAttribute("aria-disabled", String(themeSaving));
    tile.tabIndex = on ? 0 : -1;
    tile.dataset.setting = `theme:${value}`;
    return tile;
  });
  async function choose(value: Theme): Promise<void> {
    if (value === theme || themeSaving) return;
    const before = theme;
    theme = value;
    themeSaving = true;
    themeNote = null;
    render();
    document.querySelector?.<HTMLElement>(`[data-setting="theme:${value}"]`)?.focus();
    try {
      await Bridge.setTheme(value);
    } catch (e) {
      theme = before;
      themeNote = failure(t("Could not change the theme."), e);
    } finally {
      themeSaving = false;
      render();
    }
  }
  group.addEventListener("keydown", event => {
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const at = THEMES.findIndex(([value]) => value === theme);
    const n = THEMES.length;
    const next = event.key === "Home" ? 0 : event.key === "End" ? n - 1
      : (at + (event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1) + n) % n;
    void choose(THEMES[next][0]);
  });
  // Dark and Light first; SP Night's three views under their family's name.
  const family = el("span", { class: "theme-family", text: "SP Night" });
  family.setAttribute("aria-hidden", "true");
  const first = THEMES.findIndex(([value]) => value.startsWith("sp-night"));
  group.append(...tiles.slice(0, first), family, ...tiles.slice(first));
  return group;
}

function generalPage(): HTMLElement[] {
  return [
    el("h1", { text: t("General") }),
    el("p", { class: "lede", text: t("Startup, where links open, plan usage and the price list Vults uses for cost estimates.") }),
    el("h2", { class: "settings-group-title", text: t("Startup") }),
    el("section", { class: "card rows" },
      row(
        t("Start with the desktop"),
        t("Opens Vults when you log in."),
        toggle(withDefault("autostart", autostart), async (on) => {
          await Bridge.setAutostart(on);
          autostart = on;
        }),
      ),
      row(
        t("Keep the computer awake while agents work"),
        t("It won't suspend while a session or a chat turn runs. The screen still locks."),
        toggle(withDefault("keepAwake", keepAwake), async (on) => {
          await Bridge.setKeepAwake(on);
          keepAwake = on;
        }),
      ),
      row(
        t("First-run setup"),
        t("Your agents, Zeca and the flock, dictation and connections, one step each."),
        button(t("Run the setup again"), () => void Bridge.openSetup()),
      ),
    ),
    el("h2", { class: "settings-group-title", text: t("Links") }),
    el("section", { class: "card rows" },
      openLinksRow(openLinks, labOn(labs, "preview"), async to => {
        await Bridge.setOpenLinks(to);
        openLinks = to;
      }),
    ),
    el("h2", { class: "settings-group-title", text: t("Usage and prices") }),
    el("section", { class: "card rows" },
      row(
        t("Codex usage"),
        // With WSL distros on, the switch also covers the accounts signed in there: said here,
        // where it is turned on.
        labOn(labs, "wsl")
          ? t("Shows your Codex plan's usage. Asks codex every 5 minutes, which reaches OpenAI; the codex of each WSL distro you turned on is asked too, for the account signed in there. Off, nothing is asked.")
          : t("Shows your Codex plan's usage. Asks codex every 5 minutes, which reaches OpenAI. Off, nothing is asked."),
        toggle(withDefault("codexUsage", codexUsage), async (on) => {
          await Bridge.setCodexUsage(on);
          codexUsage = on;
        }),
      ),
      row(
        t("Claude usage"),
        labOn(labs, "wsl")
          ? t("Reads your Claude plan's usage via Claude Code every 5 minutes, and its banked resets with Claude Code's sign-in, sent only to Anthropic; no prompt sent, nothing spent without your click. The same is read for the Claude Code of each WSL distro you turned on, with the sign-in of that distro's Claude Code. Session reports work when off.")
          : t("Reads your Claude plan's usage via Claude Code every 5 minutes, and its banked resets with Claude Code's sign-in, sent only to Anthropic; no prompt sent, nothing spent without your click. Session reports work when off."),
        toggle(withDefault("claudeUsage", claudeUsage), async (on) => {
          await Bridge.setClaudeUsage(on);
          claudeUsage = on;
        }),
      ),
      row(
        t("Automatic model prices"),
        t("Checks models.dev every 15 minutes; no session data is sent. Estimates use standard API prices, cached up to 24 hours."),
        toggle(withDefault("priceUpdates", priceUpdates), async on => { await Bridge.setPriceUpdates(on); priceUpdates = on; render(); }),
      ),
      priceCatalogRow(),
      row(
        t("Keep usage for"),
        t("How long Usage on this computer keeps the token counts it read from the agents' logs."),
        dropdown<number>([30, 90, 180, 365].map(d => ({ value: d, label: t("{n} days", { n: d }) })), withDefault("usageKeepDays", usageKeepDays), async (v) => {
          await Bridge.setUsageKeep(v);
          usageKeepDays = v;
        }, (next, saved) => next < saved
          ? { effect: t("Usage older than {n} days is erased within 10 minutes. This can't be undone.", { n: next }), confirm: t("Keep less") }
          : null),
      ),
      ...priceOverrideRows(),
    ),
    ...updatesSection(),
  ];
}

/** Settings → Appearance: how every window looks (t3code's Colors & themes, then Interface). */
function appearancePage(): HTMLElement[] {
  return [
    el("h1", { text: t("Appearance") }),
    el("p", { class: "lede", text: t("Colors, width and language for every window.") }),
    el("h2", { class: "settings-group-title", text: t("Colors and themes") }),
    el("section", { class: "card rows" },
      el("div", { class: "row theme-row" },
        el("div", { class: "row-title", text: t("Theme") }),
        el("div", { class: "row-about", text: t("Dark, light or SP Night. Every window follows it.") }),
        themeTiles(),
        themeNote ? el("p", { class: "note error", text: themeNote }) : null),
    ),
    el("h2", { class: "settings-group-title", text: t("Window and language") }),
    el("section", { class: "card rows" },
      row(t("Mini and Quick width"), t("Shared width, limited to the available screen space."),
        dropdown(ISLAND_WIDTHS.map(value => ({ value, label: value ? `${value} px` : t("Default") })), restoreWidth(), async value => {
          if (!saveWidth(value)) throw new Error(t("Could not save the width. Choose it again to retry."));
        })),
      row(
        t("Language"),
        t("For the island, settings, tray and notifications. System follows your desktop."),
        dropdown(
          [{ value: null as string | null, label: t("System") }, ...APP_LANGUAGES.map((l) => ({ value: l.code as string | null, label: l.name }))],
          language,
          async (code) => {
            await Bridge.setLanguage(code);
            language = code;
          },
        ),
      ),
    ),
  ];
}

/** Settings → Island. */
function islandPage(): HTMLElement[] {
  return [
    el("h1", { text: t("Island") }),
    el("p", { class: "lede", text: t("Where the island sits, how it opens and folds, and how present it is.") }),
    el("h2", { class: "settings-group-title", text: t("Behavior") }),
    el("section", { class: "card rows" },
      row(
        t("Presence"),
        t("Choose how Vults stays visible. A card always opens the island with its sound."),
        segmented(
          [
            { value: "island" as Presence, label: t("Island") },
            { value: "panel" as Presence, label: t("Panel") },
            { value: "quiet" as Presence, label: t("Quiet") },
            { value: "paused" as Presence, label: t("Paused") },
          ],
          presence,
          async (p) => {
            await Bridge.setPresence(p);
            presence = p;
          },
        ),
        t("Island: the flock at the top. Panel: Zeca in the tray. Quiet: cards only. Paused: agents ask in their terminals; connectors and notifications stop."),
      ),
      row(
        t("Fold the island"),
        t("How long the island stays open after the pointer leaves. A permission keeps it open."),
        segmented(
          FOLD_CHOICES.map((n) => ({ value: n, label: `${n} s` })),
          foldAfter,
          async (n) => {
            await Bridge.setFoldAfter(n);
            foldAfter = n;
          },
        ),
      ),
      row(
        t("Open on hover"),
        t("Hover to open the island fully, no click needed. It folds when the pointer leaves, unless you clicked in it. Not in Panel."),
        toggle(withDefault("openOnHover", openOnHover), async (on) => {
          await Bridge.setOpenOnHover(on);
          openOnHover = on;
        }),
      ),
    ),
    el("h2", { class: "settings-group-title", text: t("Placement") }),
    el("section", { class: "card rows" },
      row(
        t("Corner widget"),
        t("A corner window with up to three birds and how many sessions work or need you."),
        dropdown(
          [
            { value: null as Corner | null, label: t("Off") },
            { value: "top-left" as Corner | null, label: t("Top left") },
            { value: "top-right" as Corner | null, label: t("Top right") },
            { value: "bottom-left" as Corner | null, label: t("Bottom left") },
            { value: "bottom-right" as Corner | null, label: t("Bottom right") },
          ],
          widget,
          async (c) => {
            await Bridge.setWidget(c);
            widget = c;
          },
        ),
        t("A click opens the island, on the card when one waits; it never answers one."),
      ),
      // Windows only: elsewhere a panel of the desktop's own takes the tray (Panel mode).
      ...(navigator.userAgent.includes("Windows") ? [row(
        t("Island position"),
        t("On the taskbar, the island sits in it, at the top or the bottom of the screen, and opens away from it."),
        dropdown(
          [
            { value: "top" as IslandSpot, label: t("Top of the screen") },
            { value: "taskbar-center" as IslandSpot, label: t("Taskbar, in the middle") },
            { value: "taskbar-status" as IslandSpot, label: t("Taskbar, beside the status icons") },
          ],
          islandSpot,
          async (spot) => {
            await Bridge.setIslandSpot(spot);
            islandSpot = spot;
          },
        ),
      )] : []),
      row(
        t("Screen"),
        t("Automatic lets the desktop choose. If the chosen screen is unplugged, the island moves until it returns."),
        // A list, not buttons: screen names are long and a narrow window would break them.
        dropdown(
          [
            { value: null as string | null, label: t("Automatic") },
            ...monitors.map((m) => ({ value: m.name as string | null, label: m.label, title: m.name })),
            // Keep showing a saved screen that is unplugged right now.
            ...(monitor && !monitors.some((m) => m.name === monitor)
              ? [{ value: monitor as string | null, label: t("{name} (not connected)", { name: monitor }), title: monitor }]
              : []),
          ],
          monitor,
          async (m) => {
            await Bridge.setMonitor(m);
            monitor = m;
          },
        ),
      ),
    ),
  ];
}

/** Settings → Sound and notifications. */
function soundPage(): HTMLElement[] {
  return [
    el("h1", { text: t("Sound and notifications") }),
    el("p", { class: "lede", text: t("What Vults plays and shows when an agent finishes, fails or needs you.") }),
    el("h2", { class: "settings-group-title", text: t("Sounds") }),
    el("section", { class: "card rows" },
      row(
        t("Play sounds"),
        t("8-bit blips when a session needs you, finishes or fails, and for connector news."),
        toggle(withDefault("sounds", sounds), async (on) => {
          await Bridge.setSounds(on);
          sounds = on;
          render();
        }),
      ),
      row(t("Volume"), t("Sound volume. A cue plays when you release the slider."), slider(volume, !sounds)),
      // On, but at 0%: nothing would be heard, and nothing else says why.
      ...(sounds && volume === 0 ? [el("p", { class: "note warn with-icon" }, icon("warning", 14, 2), el("span", { text: t("The volume is at 0%: raise it to hear the sounds.") }))] : []),
      row(
        t("Now playing"),
        t("Shows what your music player is playing, with controls, and Zeca dances. Nothing leaves this computer."),
        toggle(withDefault("nowPlaying", nowPlaying), async (on) => {
          await Bridge.setNowPlaying(on);
          nowPlaying = on;
        }),
      ),
    ),
    el("h2", { class: "settings-group-title", text: t("Notifications") }),
    el("section", { class: "card rows" },
      row(
        t("Do not disturb"),
        dndUntil
          ? t("On until {time}: no sounds, notifications or reminders. A card still opens the island with its sound.", { time: new Date(dndUntil * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) })
          : t("No sounds or notifications for a while; it ends by itself. A card still opens the island with its sound."),
        segmented(
          [{ value: 0, label: t("Off") }, ...DND_CHOICES.map((m) => ({ value: m, label: m < 60 ? t("{n} min", { n: m }) : t("{n} h", { n: m / 60 }) }))],
          // On, no length is marked: the time left is in the words.
          dndUntil ? -1 : 0,
          async (m) => {
            await Bridge.setDnd(m || null);
            dndUntil = m ? Math.floor(Date.now() / 1000) + m * 60 : null;
            render();
          },
        ),
      ),
      row(
        t("Desktop notifications"),
        t("Panel only: a desktop notification when a session finishes, fails, goes quiet or a card waits."),
        toggle(withDefault("notifications", notifications), async (on) => {
          await Bridge.setNotifications(on);
          notifications = on;
        }),
        t("In Island and Quiet, the island shows it all. Its only button opens the island, never answers a card."),
      ),
      row(
        t("Stay quiet when I am looking"),
        t("No sound and no island when a session ends while its terminal is in front. Cards always sound and open."),
        toggle(withDefault("quietWhenWatching", quietWhenWatching), async (on) => {
          await Bridge.setQuietWhenWatching(on);
          quietWhenWatching = on;
        }),
        t("Vults checks the active window once, when a turn ends. On GNOME Wayland and Windows terminals, every finish still sounds."),
      ),
    ),
  ];
}

/** Dictation's keys, on the Keyboard shortcuts page once dictation is set up: the global
 *  shortcuts, how the talk key records, and X11's recording keys. */
function dictationShortcuts(): HTMLElement[] {
  const shortcutEditor = button(t("Change in KDE…"), () => {
    if (shortcutsOpening) return;
    shortcutsOpening = true;
    shortcutsOpenFailed = false;
    render();
    void Bridge.openShortcutSettings().catch(() => { shortcutsOpenFailed = true; }).finally(() => {
      shortcutsOpening = false;
      if (page === "shortcuts") render();
    });
  });
  (shortcutEditor as HTMLButtonElement).disabled = shortcutsOpening;
  const shortcutFeedback = el("p", { class: `note${shortcutsOpenFailed ? " error" : ""}`, text: shortcutsOpenFailed
    ? t("Could not open KDE Shortcuts. Open your desktop's shortcut settings, or try again.")
    : t("Opening KDE Shortcuts…") });
  shortcutFeedback.setAttribute("role", shortcutsOpenFailed ? "alert" : "status");
  return [
      el("section", { class: "card rows" },
        // Where Windows edits these keys, the editor's own rows stand here instead of keycaps.
        ...(windowsShortcuts.supported() ? [windowsShortcuts.render("voice")] : [
          row(t("Dictation"), t("Hold to dictate into the current app. Needs a local model in Settings > Dictation > Voice input."), keycaps(boundKeys("talk"))),
          row(t("Voice command"), t("Hold to control Vults, then release. Nothing is typed into another app."), keycaps(boundKeys("talk-command"))),
          row(t("Copy last dictation"), t("Copy the last dictation again, to paste yourself."), keycaps(boundKeys("talk-again"))),
          row(t("Cancel voice"), t("Discard the current dictation or Chat recording."), keycaps(boundKeys("talk-cancel"))),
        ]),
        ...(windowsShortcuts.desktopEditor() ? [row(t("Desktop shortcut settings"), t("Opens KDE System Settings → Shortcuts. Other desktops use their own settings."), shortcutEditor)] : []),
        ...(shortcutsOpening || shortcutsOpenFailed ? [shortcutFeedback] : []),
      ),
      el("h3", { class: "shortcut-subtitle", text: t("Recording") }),
      el("section", { class: "card rows" },
        row(t("Recording mode"), t("Hold to dictate. Double-tap to go hands-free, then press again to finish."),
          dropdown([{ value: true, label: t("Hold + double tap") }, { value: false, label: t("Hold only") }], withDefault("dictationDoubleTap", dictationDoubleTap), async on => {
            await Bridge.setDictationGesture("doubleTap", on);
            dictationDoubleTap = on; dictationDoubleTapChanged = true;
          })),
      ),
      ...(windowsShortcuts.supported() ? [] : [(() => {
        const keys = disclosure(t("X11 recording keys"),
          row(t("Space locks recording"), t("X11 only. Space keeps recording after you release the shortcut; when off, Space can discard it."), (() => {
            const control = toggle(withDefault("dictationSpaceLock", dictationSpaceLock), async on => {
              await Bridge.setDictationGesture("spaceLock", on);
              dictationSpaceLock = on; dictationSpaceLockChanged = true;
            });
            if (dictationWayland) control.setAttribute("disabled", "");
            return control;
          })()),
          row(t("Esc cancels dictation"), t("X11 only. Esc discards the recording or transcription."), (() => {
            const control = toggle(withDefault("dictationEscapeCancel", dictationEscapeCancel), async on => {
              await Bridge.setDictationGesture("escapeCancel", on);
              dictationEscapeCancel = on; dictationEscapeCancelChanged = true;
            });
            if (dictationWayland) control.setAttribute("disabled", "");
            return control;
          })()),
        );
        keys.dataset.setting = "dictation-x11-keys";
        return keys;
      })()]),
  ];
}

/** A shortcut as keycaps: each key a cap, alternatives apart; one not bound reads as words. */
function keycaps(text: string): HTMLElement {
  const box = el("span", { class: "keycaps" });
  box.setAttribute("aria-label", text);
  text.split(" · ").forEach((combo, i) => {
    if (i) box.append(el("span", { class: "keycaps-or", text: "/" }));
    const trimmed = combo.trim();
    if (!trimmed || trimmed === t("Not bound")) { box.append(el("span", { class: "keycaps-none", text: trimmed || t("Not bound") })); return; }
    for (const key of trimmed.split(/\+(?!$)/)) box.append(el("kbd", { text: key }));
  });
  return box;
}

/** Settings → Keyboard shortcuts. */
function shortcutsPage(): HTMLElement[] {
  // Dictation's keys join once it has a voice model: before, they would do nothing.
  const dictation = voice?.ready
    ? dictationShortcuts()
    : [el("section", { class: "card rows" },
        row(t("Dictation is not set up"), t("Its keys show here once dictation has a voice model."), button(t("Set up dictation"), () => chooseDictation("voice"))))];
  return [
    el("h1", { text: t("Keyboard shortcuts") }),
    el("p", { class: "lede", text: t("Keys that reach Vults from any app, and inside its windows.") }),
    el("h2", { class: "settings-group-title", text: t("Island and flock") }),
    el(
      "section",
      { class: "card rows" },
      windowsShortcuts.render("island"),
      // Where the keys are edited above (Windows), the same keys are not listed again as keycaps.
      ...(windowsShortcuts.supported() ? [] : [
        row(t("Allow / Deny from anywhere"), t("Answer the visible permission card. Change global keys in System Settings → Shortcuts."), keycaps(boundKeys("allow", "deny"))),
        row(t("Next / previous session"), t("Move through the flock. A waiting permission keeps its session in front."), keycaps(boundKeys("next", "previous"))),
        row(t("Open the island"), t("Open the island with keyboard control: ↑ ↓ sessions, Enter terminal, M actions, Y / N answer, C chat, Esc return."), keycaps(boundKeys("open"))),
        row(t("Change size"), t("Switch to Mini, Quick or Room from anywhere."), keycaps(boundKeys("mini", "quick", "room"))),
      ]),
    ),
    el("h2", { class: "settings-group-title", text: t("Inside Vults' windows") }),
    el(
      "section",
      { class: "card rows" },
      ...(windowsShortcuts.supported() ? [row(t("The island's keys"), t("With the island open by its shortcut: ↑ ↓ sessions, Enter terminal, M actions, Y / N answer, C chat, Esc return."), keycaps("↑ ↓ Enter Esc"))] : []),
      row(t("Command palette"), t("Find a session, open a tab or prepare a chat command in Quick or Room."), keycaps("Ctrl+K")),
      row(t("New conversation"), t("Starts a new chat conversation in the Room, as /new does."), keycaps("Ctrl+N")),
      row(t("The Nest's tabs"), t("Choose Flock, Chat, Dictation, Connections or Activity. Esc leaves Full."), keycaps("Alt+1–5")),
      row(t("Conversations panel"), t("Shows or folds the list of conversations beside the Room's Chat."), keycaps("Ctrl+B")),
      row(t("Find in the conversation"), t("Searches what was said in the open conversation."), keycaps("Ctrl+F")),
      row(t("Earlier messages"), t("In an empty message box, brings back what you sent before."), keycaps("↑ ↓")),
    ),
    el("h2", { class: "settings-group-title", text: t("Dictation") }),
    ...dictation,
    // One Apply for every key edited on this page (Windows registers them together).
    ...(windowsShortcuts.supported() ? [windowsShortcuts.actions()] : []),
  ];
}

async function refreshMicrophones(): Promise<void> {
  if (microphonesLoading || microphoneSaving) return;
  microphonesLoading = true;
  microphonesFailed = false;
  if (page === "dictation") render();
  try {
    microphones = await Bridge.dictationMicrophones();
  } catch {
    microphonesFailed = true;
  } finally {
    microphonesLoading = false;
    if (page === "dictation") render();
  }
}

function dictationSectionPage(dictationSection: DictationSetting): HTMLElement[] {
  if (dictationSection === "conversation") return [el("h1", { text: t("Talk with Zeca") }), windowsShortcuts.supported()
    ? el("p", { class: "hint", text: t("Voice conversation is available on Linux only.") })
    : realtimeSettings.element];
  if (dictationSection === "agents") return [el("h1", { text: t("Agents") }), questionAgents.element,
    // With agents in WSL on: where a distro's agents are, said instead of left to be found out.
    ...(pageShown("machines", labs) ? [el("p", { class: "note", text: t("An agent in a WSL distro asks through that distro's bridge, which checks which process is asking. Its agents are listed here while the distro is connected.") })] : [])];
  if (dictationSection === "meetings") return [el("h1", { text: t("Meeting settings") }), meetingSettings.element, meetingAssets.element];
  if (dictationSection === "styles") return [el("h1", { text: t("Styles") }), cleanupSettings.element];
  const microphoneChoices: { value: string | null; label: string }[] = [
    { value: null, label: t("System default microphone") },
    ...(microphones ?? []).map(name => ({ value: name, label: name })),
  ];
  if (dictationMicrophone !== null && !(microphones ?? []).includes(dictationMicrophone)) {
    microphoneChoices.push({ value: dictationMicrophone, label: microphones === null ? dictationMicrophone
      : t("{name} (unavailable)", { name: dictationMicrophone }) });
  }
  const microphone = dropdown(microphoneChoices, withDefault("dictationMicrophone", dictationMicrophone), async device => {
    microphoneSaving = true;
    render();
    try {
      await Bridge.setDictationMicrophone(device);
      dictationMicrophone = device;
      dictationMicrophoneChanged = true;
    } finally {
      microphoneSaving = false;
      if (page === "dictation") render();
    }
  });
  (microphone as HTMLSelectElement).disabled = microphonesLoading;
  const refresh = button(t("Refresh microphones"), () => void refreshMicrophones());
  (refresh as HTMLButtonElement).disabled = microphonesLoading || microphoneSaving;
  refresh.dataset.setting = "Refresh microphones";
  const microphoneFeedback = el("p", { class: `note${microphonesFailed ? " error" : ""}`, text: microphonesLoading
    ? t("Loading microphones…") : microphonesFailed
      ? microphones === null ? t("Could not list microphones. Refresh to try again.")
        : t("Could not refresh microphones; the list may be outdated. Refresh to try again.")
      : t("No microphones found. Connect one and refresh.") });
  microphoneFeedback.setAttribute("role", microphonesFailed ? "alert" : "status");
  const requestErasure = button(t("Erase dictation history…"), () => {
    if (dictationErasing) return;
    dictationEraseConfirm = true; dictationEraseFailed = false; dictationErased = false; render();
    root.querySelector<HTMLElement>('[data-setting="Cancel dictation erasure"]')?.focus();
  });
  requestErasure.dataset.dictationEraseRequest = "";
  (requestErasure as HTMLButtonElement).disabled = dictationErasing;
  const cancelErasure = () => {
    if (dictationErasing) return;
    dictationEraseConfirm = false; dictationEraseFailed = false; render();
    root.querySelector<HTMLElement>("[data-dictation-erase-request]")?.focus({ preventScroll: true });
  };
  const erase = button(t("Erase"), () => {
    if (dictationErasing) return;
    dictationErasing = true;
    dictationEraseFailed = false;
    dictationErased = false;
    render();
    void Bridge.dictationClear().then(() => {
      dictationEraseConfirm = false;
      dictationErased = true;
    }, () => { dictationEraseFailed = true; }).finally(() => {
      dictationErasing = false;
      const active = document.activeElement as HTMLElement | null;
      const restore = dictationSection === "privacy" && (active === document.body || active?.dataset.setting === "Erase dictation confirmation" || active?.dataset.setting === "Cancel dictation erasure");
      if (page === "dictation") {
        render();
        if (restore) root.querySelector<HTMLElement>(dictationEraseFailed ? '[data-setting="Cancel dictation erasure"]' : '[data-dictation-erase-request]')?.focus({ preventScroll: true });
      }
    });
  });
  erase.classList.add("dictation-danger");
  (erase as HTMLButtonElement).disabled = dictationErasing;
  erase.dataset.setting = "Erase dictation confirmation";
  const cancel = button(t("Cancel"), cancelErasure);
  (cancel as HTMLButtonElement).disabled = dictationErasing;
  cancel.dataset.setting = "Cancel dictation erasure";
  const confirmation = el("div", { class: "note dictation-erasure-confirmation" },
    el("p", { text: t("Erase every retained dictation? Usage totals stay.") }),
    el("div", { class: "actions" }, cancel, erase));
  confirmation.setAttribute("role", "group");
  confirmation.setAttribute("aria-label", t("Erase dictation history"));
  confirmation.addEventListener("keydown", event => {
    if (event.key === "Escape" && !dictationErasing) {
      event.preventDefault(); event.stopPropagation(); cancelErasure();
    }
  });
  const feedback = el("p", { class: `note${dictationEraseFailed ? " error" : ""}`, text: dictationErasing
    ? t("Erasing dictation history…") : dictationEraseFailed ? t("Could not erase dictation history. Try again.")
    : t("Dictation history erased. Usage totals stay.") });
  feedback.setAttribute("role", dictationEraseFailed ? "alert" : "status");
  return [
    el("h1", { text: t(DICTATION_SETTINGS.find(p => p.id === dictationSection)!.label) }),
    ...(windowsShortcuts.supported() ? [
      el("p",{class:"hint windows-intro",text:t("Hold the shortcut to record with the local model, release to transcribe. Text is copied; optional insertion works in desktop text fields, not browsers or terminals.")}),
      el("p",{class:"hint windows-intro",text:t("Windows supports navigation, player and app volume, optional system audio commands and installed apps. Dictation can pause media.")}),
    ] : []),
    ...(dictationSection === "keys" ? [
      el("section", { class: "card rows" },
        row(t("Cancel by voice"), t("Say “cancel” or “never mind” alone or at the end. The dictation is discarded, never copied, inserted or saved."), toggle(withDefault("dictationCancelByVoice", dictationCancelByVoice), async on => {
          await Bridge.setDictationProcessing("cancelByVoice", on);
          dictationCancelByVoice = on; dictationCancelByVoiceChanged = true;
        }), `${windowsShortcuts.supported() ? t("English, Portuguese and Spanish.") : t("English, Portuguese and Spanish; works on X11 and Wayland.")} ${t("Standalone dictation only, checked when recording stops. Turn off to dictate a sentence ending in a cancel phrase.")}`),
        // Windows holds and releases through its own hotkeys: no listener sees Space or Esc.
        el("p", { class: "hint", text: windowsShortcuts.supported()
          ? t("Applies to the next dictation. Cancel voice always works.")
          : t("Applies to the next dictation. Cancel voice always works; Space and Esc need X11.") }),
      ),
    ] : []),
    ...(dictationSection === "commands" ? [
      el("section", { class: "card rows" },
        row(t("Enable voice commands"), t("Hold the command key, speak and release to control Vults. It all stays on this computer."), toggle(withDefault("dictationCommands", dictationCommands), async on => {
          await Bridge.setDictationCommands("enabled", on);
          dictationCommands = on; dictationCommandsChanged = true;
          if (page === "dictation") render();
        })),
        row(t("Media voice commands"), windowsShortcuts.supported() ? t("Pause, resume and skip on the selected player. Needs Now playing; for volume, pick its audio app below.") : t("Pause, resume, skip and volume for the selected player. Needs Media controls; project mute only silences its notifications."), toggle(withDefault("dictationCommandMedia", dictationCommandMedia), async on => {
          await Bridge.setDictationCommands("media", on);
          dictationCommandMedia = on; dictationCommandMediaChanged = true;
          if (page === "dictation") render();
        })),
        row(t("Application voice commands"), windowsShortcuts.supported() ? t("Open Start Menu and Microsoft Store apps by name. Names stay local; if several match, you choose. No command lines, URLs or files.") : t("Open installed apps by name. Names stay local; if a project and an app both match, you choose. No command lines, URLs or files are run."), toggle(withDefault("dictationCommandApps", dictationCommandApps), async on => {
          await Bridge.setDictationCommands("applications", on);
          dictationCommandApps = on; dictationCommandAppsChanged = true;
        })),
        row(t("System audio voice commands"), t("Mute or change the volume of the default output, up to 100%. Player controls stay separate."), toggle(withDefault("dictationCommandOutput", dictationCommandOutput), async on => {
          await Bridge.setDictationCommands("output", on);
          dictationCommandOutput = on; dictationCommandOutputChanged = true;
        })),
        ...(windowsShortcuts.supported() ? [playerAudio.render()] : []),
        row(t("Command key"), t("Hold to control Vults, then release. Nothing is typed into another app."), keycaps(boundKeys("talk-command"))),
        row(t("Names it understands"), t("Matches project and agent names and your Dictionary. Close spellings count; on a tie, Vults asks."), button(t("Dictionary"), () => void Bridge.openNest("dictation-dictionary"))),
      ),
      el("section", { class: "card rows" },
        el("p", { class: "dictation-command-routing", text: !dictationCommands ? t("Voice commands are off. Dictation keeps its own shortcut.")
          : dictationCommandChat ? t("Unrecognized phrases may be sent to the current Chat.") : t("Unrecognized phrases stay local.") }),
        row(t("When it is not a command"), t("Sending to Zeca uses the current Chat conversation and its model, access rules and budget."), (() => {
          const control = dropdown([{ value: false, label: t("Say so on the island") }, { value: true, label: t("Send it to Zeca as a message") }], withDefault("dictationCommandChat", dictationCommandChat), async on => {
            await Bridge.setDictationCommands("chat", on);
            dictationCommandChat = on; dictationCommandChatChanged = true;
          });
          (control as HTMLSelectElement).disabled = !dictationCommands;
          return control;
        })(), t("Needs Zeca on and Chat idle, with nothing unsent. Refused or ambiguous commands stay local.")),
      ),
    ] : []),
    ...(dictationSection === "words" ? [
      el("section", { class: "card rows" },
        row(t("Help the model with these words"), t("Give Whisper your dictionary words as local context. Off by default; tested only with Turbo in English."), toggle(withDefault("dictationVocabulary", dictationVocabulary), async on => {
          await Bridge.setDictationProcessing("vocabulary", on);
          dictationVocabulary = on; dictationVocabularyChanged = true;
        })),
        row(t("Project vocabulary"), t("Also add package, file and branch names from the current session or window title. Local only, off by default, Turbo in English only."), toggle(withDefault("dictationProjectVocabulary", dictationProjectVocabulary), async on => {
          await Bridge.setDictationProcessing("projectVocabulary", on);
          dictationProjectVocabulary = on; dictationProjectVocabularyChanged = true;
        })),
        el("p", { class: "hint", text: t("Dictionary words go first, up to 224 tokens. Applies to the next recording; Chat is unchanged.") }),
      ),
    ] : []),
    ...(dictationSection === "voice" ? [
      el("p", { class: "lede", text: t("Speak in another app. Transcription stays on this computer.") }),
      el("h2", { text: t("Model and language") }),
      el("section", { class: "card rows" }, ...voiceRows()),
      el("h2", { text: t("Microphone") }),
      el("section", { class: "card rows" },
        row(t("Dictation microphone"), t("Used for the next dictation; if it is missing, another input is used. Chat keeps the default microphone."), microphone),
        // The chosen one is saved but not connected: say what dictation does meanwhile.
        ...(dictationMicrophone !== null && microphones !== null && !microphones.includes(dictationMicrophone)
          ? [el("p", { class: "note warn with-icon" }, icon("warning", 14, 2), el("span", { text: t("{name} is not connected. Dictation uses another input until it is back.", { name: dictationMicrophone }) }))]
          : []),
        el("div", { class: "actions" }, refresh),
        ...(microphonesLoading || microphonesFailed || microphones?.length === 0 ? [microphoneFeedback] : []),
        voiceMicTest.element,
      ),
      el("h2", { text: t("Sound and feedback") }),
      el("section", { class: "card rows" },
        row(t("Music while you speak"), windowsShortcuts.supported() ? t("Pause playing media while you dictate, and resume it if you did not change it. Leave it is the Windows default.") : t("Lower or pause playing media while you dictate, and restore it afterwards unless you changed it."), dropdown([
          ...(!windowsShortcuts.supported() ? [{ value: "lower" as const, label: t("Lower to 25%") }] : []),
          { value: "pause" as const, label: t("Pause it") },
          { value: "leave" as const, label: t("Leave it") },
        ], windowsShortcuts.supported() && dictationMusic === "lower" ? "leave" : dictationMusic, async mode => {
          await Bridge.setDictationMusic(mode);
          dictationMusic = mode; dictationMusicChanged = true;
        })),
        row(t("Dictation start sound"), t("Play a short cue when recording starts. Respects sound volume and Do Not Disturb."), toggle(withDefault("dictationSound", dictationSound), async (on) => {
          await Bridge.setDictationSound(on);
          dictationSound = dictation.startSound(on);
        })),
        row(t("Dictation captions"), t("Show captions of your words near the island. They take no clicks and vanish two seconds after you finish."), toggle(withDefault("dictationCaption", dictationCaption), async (on) => {
          await Bridge.setDictationCaption(on);
          dictationCaption = dictation.captions(on);
        })),
      ),
      disclosure(t("Advanced processing"), el("section", { class: "card rows" },
        row(t("Remove repeated loops"), t("Collapse short phrases repeated six or more times."), toggle(withDefault("dictationCutRepeats", dictationCutRepeats), async on => {
          await Bridge.setDictationProcessing("cutRepeats", on);
          dictationCutRepeats = on; dictationCutRepeatsChanged = true;
        }), t("Voice commands keep repeats in names. When off, sound tags and silence phrases are still removed.")),
        row(t("Retry empty dictation with Base"), t("If the model returns no text, retry once with an installed Base model. Never downloads a model."), toggle(withDefault("dictationRetryBase", dictationRetryBase), async on => {
          await Bridge.setDictationProcessing("retryBase", on);
          dictationRetryBase = on; dictationRetryBaseChanged = true;
        })),
        el("p", { class: "hint", text: t("Applies to the next dictation. Recordings in progress and Chat are unchanged.") }),
      )),
    ] : []),
    ...(dictationSection === "paste" ? [
      (() => {
        const keyboardReady = !dictationWayland || ["ready", "temporary"].includes(dictationPermission);
        const mode = !dictationInsert ? "clipboard" : !dictationInsertAvailable ? "unavailable" : !keyboardReady ? "waiting" : "insertion";
        const title = mode === "clipboard" ? t("Your words go to the clipboard. Paste them with Ctrl+V.")
          : mode === "unavailable" ? t("Insertion is unavailable on this desktop, so your words go to the clipboard.")
          : mode === "waiting" ? t("Your words go to the clipboard until keyboard access is ready.") : t("Your words are typed where the cursor is, in apps that allow it.");
        const overview = el("section", { class: "card dictation-delivery-state" }, icon(mode === "insertion" ? "sideRight" : "copy", 20),
          // A state, not a section: it is said, never announced as a heading.
          el("div", {}, el("p", { class: "delivery-state", text: title }), el("p", { class: "hint", text: t("Vults never presses Enter for you.") })));
        overview.setAttribute("role", "status"); overview.dataset.deliveryMode = mode;
        return overview;
      })(),
      el("section", { class: "card rows" },
        ...(!windowsShortcuts.supported() ? [el("p", { class: "hint", text: t("App detection works on X11 and Plasma Wayland; GNOME and wlroots may miss it. If background copying is unsupported, dictation shows an error.") })] : []),
        row(windowsShortcuts.supported() ? t("Insert dictation in supported Windows text fields") : t("Insert dictation in supported editors and tmux panes"), windowsShortcuts.supported() ? t("Off by default. Types only into a recognized Windows text field; password fields, terminals and focus changes keep the text copied. Nothing is submitted; direct insertion leaves your clipboard untouched.") : t("Off by default. Pastes into KWrite, GNOME Text Editor, Mousepad, Leafpad or a flock tmux pane in XTerm or Kitty; otherwise the text stays copied. Plasma Wayland needs keyboard permission. Nothing is submitted."), (() => {
          const control = toggle(dictationInsert, async (on) => {
            permissionFailure = await permissionWrite(() => Bridge.setDictationInsert(on));
            dictationInsert = on;
            dictationInsertChanged = true;
            render();
          });
          if (!dictationInsertAvailable && !dictationInsert) control.setAttribute("disabled", "");
          return control;
        })()),
        ...(!windowsShortcuts.supported() ? [el("p", { class: "hint", text: t("Insertion borrows the clipboard and restores only its previous text, up to 64 KiB; images and rich formats are lost. Clipboard history may keep it, depending on the desktop. Needs X11 or Plasma Wayland with ext-data-control.") })] : []),
        ...(permissionFailure ? [el("p", { class: "note error", text: permissionErrors.has(permissionFailure) ? t(permissionFailure) : permissionFailure }),
          ...(!dictationInsert ? [(() => {
            const control = button(t("Retry token removal"), () => saveSetting(control, async () => {
              permissionFailure = await permissionWrite(() => Bridge.setDictationInsert(false));
              render();
            }, () => {}));
            return control;
          })()] : [])] : []),
        ...(dictationInsert && dictationWayland ? [row(t("Wayland keyboard access"), t({
          off: tk("No keyboard access. On Wayland, request it here to enable insertion."),
          requesting: tk("Waiting for the desktop's keyboard permission. Turn insertion off to cancel."),
          ready: tk("Keyboard access is ready. The restore token is kept only in the OS keyring."),
          temporary: tk("Keyboard access is ready until you restart; then request it again."),
          unavailable: tk("Keyboard access is unavailable or was revoked. Dictation keeps copying; retry to ask the desktop again."),
        }[dictationPermission]), (() => {
          const control = button(t("Request keyboard access"), () => saveSetting(control, () => permissionWrite(Bridge.retryDictationPermission), () => {}));
          if (["requesting", "ready", "temporary"].includes(dictationPermission)) control.setAttribute("disabled", "");
          return control;
        })())] : []),
      ),
      el("h2", { text: t("Terminals & sessions") }),
      el("section", { class: "card rows" },
        row(t("Spoken code"), t("In terminals, join words around spoken dot, slash, underscore, dash and colon (English, Portuguese, Spanish)."), toggle(withDefault("dictationSpokenCode", dictationSpokenCode), async on => {
          await Bridge.setDictationProcessing("spokenCode", on);
          dictationSpokenCode = on; dictationSpokenCodeChanged = true;
        }), `${t("Other apps keep their text. Changes apply to the next dictation.")} ${t("Keeps case and punctuation; never adds a final period or submits.")}`),
      ),
    ] : []),
    ...(dictationSection === "privacy" ? [
      el("section", { class: "card rows" },
        row(t("Keep dictation history"), t("Only text is kept on this computer, never audio or clipboard contents. A shorter retention erases older text at once."),
          dropdown([{ value: "0", label: t("Do not keep") }, { value: "7", label: t("7 days") }, { value: "30", label: t("30 days") }, { value: "365", label: t("1 year") }, { value: "all", label: t("Always") }],
            withDefault("dictationKeep", dictationKeep), async value => { await Bridge.setDictationKeep(value); dictationKeep = value; dictationKeepChanged = true; },
            (next, saved) => {
              const days = (v: string) => v === "all" ? Infinity : Number(v);
              if (days(next) >= days(saved)) return null;
              return next === "0"
                ? { effect: t("Every saved dictation is erased now, and none are kept from here on. This can't be undone."), confirm: t("Erase and stop keeping") }
                : { effect: t("Dictations older than {n} days are erased now. This can't be undone.", { n: next }), confirm: t("Erase older text") };
            })),
      ),
      el("section", { class: "card rows dictation-privacy-erasure" },
        row(t("Erase dictation history"), t("Erases every saved dictation. Daily and per-app totals stay."), requestErasure),
        ...(dictationEraseConfirm ? [confirmation] : []),
        ...(dictationErasing || dictationEraseFailed || dictationErased ? [feedback] : []),
      ),
    ] : []),
  ];
}

const dictationTool = () => dictationSection === "styles";
function dictationPage(): HTMLElement[] {
  if (dictationTool()) return dictationSectionPage(dictationSection);
  // The Windows notes are the page's, said once under its lede: kept from the first group only.
  const intro: HTMLElement[] = [];
  const body = (id: DictationSetting) => dictationSectionPage(id).filter(node => {
    if (!node.classList.contains("windows-intro")) return true;
    if (id === "voice") intro.push(node);
    return false;
  }).filter(node => node.tagName !== "H1" && !node.classList.contains("lede")).map(node => node.tagName === "H2" ? el("h3", { class: "shortcut-subtitle", text: node.textContent ?? "" }) : node);
  const group = (id: string, title: string, children: HTMLElement[], folded = false) => {
    const node = folded ? disclosure(title, ...children) : el("section", { class: "dictation-preference-group" }, el("h2", { text: title }), ...children);
    node.dataset.dictationSection = id;
    node.dataset.setting = `dictation-group-${id}`;
    return node;
  };
  const voice = body("voice");
  const feedback = voice.findIndex(node => node.tagName === "H3" && node.textContent === t("Sound and feedback"));
  const sound = feedback >= 0 ? voice.splice(feedback, 2) : [];
  const processing = voice.pop()!;
  return [el("h1", { text: t("Dictation") }),
    el("p", { class: "lede", text: t("Set up your voice, recording and text delivery.") }),
    // Two paragraphs before the first section were a wall: they open on request.
    ...(intro.length ? [disclosure(t("How dictation works on Windows"), ...intro)] : []),
    group("voice", t("Voice input"), voice),
    group("keys", t("Recording"), [...body("keys"), ...sound]),
    group("paste", t("Text delivery"), body("paste")),
    group("privacy", t("History and privacy"), body("privacy")),
    el("h2", { text: t("Additional features") }),
    group("words", t("Recognition and vocabulary"), [processing, ...body("words")], true),
    group("commands", t("Voice commands"), body("commands"), true),
    group("conversation", t("Talk with Zeca"), body("conversation"), true),
    group("meetings", t("Meetings"), body("meetings"), true),
    group("agents", t("Spoken answers for agents"), body("agents"), true),
  ];
}

// ── Chat ─────────────────────────────────────────────────────────────────────

/** Asks the engines how they stand (each CLI's own word on its login). */
function checkEngines(): void {
  if (enginesLoading) return;
  enginesLoading = true;
  Bridge.chatEngines().then(
    e => { engines = e; enginesNote = null; },
    e => { enginesNote = failure(t("Could not check the engines."), e); },
  ).finally(() => { enginesLoading = false; if (page === "chat" || page === "agents") render(); });
}

/** The API providers as one list: each with its dot and how it stands, the chosen one marked. */
function providerList(): HTMLElement {
  const list = el("div", { class: "provider-list" });
  list.setAttribute("role", "radiogroup");
  list.setAttribute("aria-label", t("Provider"));
  const firstId = apiProviders[0]?.id ?? null;
  const hasSelected = apiProviders.some(x => x.id === apiSelected);
  const item = (x: ApiProvider) => {
    const s = apiSummary(x);
    const on = x.id === apiSelected;
    const b = el("button", { class: `provider-item${on ? " on" : ""}` }, brandMark(x.id, x.label, 18), el("span", { class: "provider-text" }, el("span", { class: "provider-name", text: x.label }), el("span", { class: "provider-state", text: s.headline })), dot(s.dot));
    b.addEventListener("click", (event) => {
      const clicked = event.detail > 0;
      if (x.id !== apiSelected) {
        apiSelected = x.id;
        apiMessage = null;
        render();
        void Bridge.apiProviderSet(x.id).then(() => refreshApi());
      }
      if (clicked && window.matchMedia?.("(max-width: 700px)").matches) {
        root.querySelector<HTMLElement>(".provider-detail:not(.agent-detail)")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      }
    });
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on || (!hasSelected && x.id === firstId) ? 0 : -1;
    b.dataset.setting = `provider:${x.id}`;
    return b;
  };
  const group = (label: string, local: boolean) => {
    const items = apiProviders.filter(x => x.local === local).map(item);
    return items.length ? [el("span", { class: "provider-group", text: label }), ...items] : [];
  };
  list.append(...group(t("Cloud, with your key"), false), ...group(t("On this machine"), true));
  // Arrows move through the list and select, as a radio group does.
  list.addEventListener("keydown", event => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = [...list.querySelectorAll<HTMLButtonElement>(".provider-item")];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    event.preventDefault();
    const target = items[next];
    if (!target) return;
    target.focus();
    target.click();
  });
  return list;
}

/** The engine and model *New conversation* starts with (T1). The model is the chat's own pick for
 *  that engine, the one its picker saves for its empty folder. */
function newConversationRows(): HTMLElement[] {
  const engine: ChatProvider | null = chatEngine;
  const shown = engine === "claude" || engine === "codex" ? engine : null;
  if (shown && newModels?.engine !== shown) {
    newModels = { engine: shown, models: null, model: null };
    void Promise.all([Bridge.chatModels(shown), Bridge.chatPick(null)]).then(([models, picks]) => {
      if (newModels?.engine !== shown) return;
      newModels = { engine: shown, models, model: picks[shown]?.model ?? null };
      render();
    }, () => { if (newModels?.engine === shown) { newModels = { engine: shown, models: [], model: null }; render(); } });
  }
  const rows = [
    row(
      t("New conversations start with"),
      t("The engine New conversation uses. One already going never switches."),
      dropdown<ChatProvider | null>(
        [
          { value: null, label: t("The last one used") },
          { value: "claude", label: "Claude Code" },
          { value: "codex", label: "Codex" },
          { value: "api", label: t("API provider") },
        ],
        withDefault("chatEngine", chatEngine),
        async (v) => {
          await Bridge.setChatEngine(v);
          chatEngine = v;
          render();
        },
      ),
    ),
  ];
  if (shown && newModels?.models?.length) {
    const models = newModels.models;
    rows.push(row(
      t("Its model"),
      t("What a new conversation with {engine} starts with. The chat's model picker changes it too.", { engine: shown === "claude" ? "Claude Code" : "Codex" }),
      // The CLI's default is shown by its name; a vague "Default model" only when it names none.
      dropdown<string | null>(
        [...(models.some(m => m.default) ? [] : [{ value: null, label: t("Default model") }]), ...models.map(m => ({ value: m.id, label: m.label }))],
        newModels.model ?? models.find(m => m.default)?.id ?? null,
        async (v) => {
          await Bridge.setChatPick(null, shown, { model: v, effort: null });
          if (newModels) newModels.model = v;
        },
      ),
    ));
  }
  rows.push(row(
    t("Name conversations with a model"),
    t("After a Claude Code conversation's first reply, Claude's smallest model reads its first message and reply and names it. Off, a conversation keeps its first message as its title."),
    toggle(withDefault("chatTitles", chatTitles), async (on) => {
      await Bridge.setChatTitles(on);
      chatTitles = on;
    }),
  ));
  // Settling idle conversations comes with its Lab (T7): off, nothing is released.
  if (labOn(labs, "resume-after-limit")) {
    const days = (n: number) => n === 1 ? t("After 1 day") : t("After {n} days", { n });
    rows.push(row(
      t("Settle idle conversations"),
      t("A conversation left this long releases its engine's process. Nothing is deleted: your next message there resumes it."),
      dropdown<number | null>(
        [{ value: null, label: t("Never") }, ...[1, 3, 7, 14, 30].map(n => ({ value: n, label: days(n) }))],
        chatSettleDays,
        async (v) => {
          await Bridge.setChatSettleDays(v);
          chatSettleDays = v;
        },
      ),
    ));
  }
  return rows;
}

/** Bytes as people read them: 0 B, 812 KB, 1.4 GB. */
function bytes(n: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${new Intl.NumberFormat(locale(), { maximumFractionDigits: i && n < 10 ? 1 : 0 }).format(n)} ${units[i]}`;
}

/** One *Space used* line: voice models, meetings, the database and the logs. */
function spaceRow(): HTMLElement {
  if (!spaceAsked) {
    spaceAsked = true;
    void Bridge.spaceUsed().then(s => { spaceUsed = s; render(); }, () => { spaceUsed = "failed"; render(); });
  }
  const used = spaceUsed;
  const text = used === null ? t("Measuring…")
    : used === "failed" ? t("Could not measure the space used.")
    : t("{total} in all: voice models {models}, meetings {meetings}, the database {database}, logs {logs}.", {
        total: bytes(used.voiceModels + used.meetings + used.database + used.logs),
        models: bytes(used.voiceModels), meetings: bytes(used.meetings), database: bytes(used.database), logs: bytes(used.logs),
      });
  return row(t("Space used"), text, button(t("Measure again"), () => { spaceAsked = false; spaceUsed = null; render(); }));
}

function chatPage(): HTMLElement[] {
  return [
    el("h1", { text: t("Chat & voice") }),
    ...(zeca ? [] : [el("div", { class: "inline" }, el("p", { class: "note", text: t("Chat and voice need Zeca. Turn him on in Zeca.") }), button(t("Zeca"), () => choosePage("zeca")))]),
    el("p", {
      class: "lede",
      text: t("How Zeca's chat asks, searches the web and listens. Its agents and providers are in Agents."),
    }),
    el("h2", { class: "settings-group-title", text: t("Conversations") }),
    el(
      "section",
      { class: "card rows" },
      ...newConversationRows(),
      row(
        t("Who answers Zeca's cards"),
        t("Choose who approves commands and edits. Every answer is audited."),
        segmented<ChatAccess>(
          [
            { value: "ask", label: t("Asks first") },
            { value: "policies", label: t("Your policies") },
            { value: "full", label: t("Full access") },
          ],
          chatAccess,
          async (v) => {
            await Bridge.setChatAccess(v);
            chatAccess = v;
            askingFull = false;
            accessNote = null;
            render();
          },
          // Full access is asked first, below, with what it stops asking; nothing is saved by this click.
          (v) => {
            if (v !== "full") return true;
            askingFull = true;
            accessNote = null;
            render();
            document.querySelector<HTMLElement>(".access-confirm .btn")?.focus();
            return false;
          },
        ),
        t("Asks first: a card for every command or edit. Your policies: your accepted policies answer, the rest asks. Full access: everything runs; only what a policy denies is refused."),
      ),
      // What full access does sits right under its control, not under the next row.
      ...(askingFull && chatAccess !== "full"
        ? [fullAccessConfirm(t("Full access runs commands, edits and network requests without asking, destructive ones too. Add deny lines to a policy for what must never run."))]
        : chatAccess === "full"
          ? [el("div", { class: "note warn with-icon access-warning" }, icon("warning", 14, 2),
              el("span", { text: t("Full access runs commands, edits and network requests without asking, destructive ones too. Add deny lines to a policy for what must never run.") }),
              button(t("Edit policies"), () => choosePage("approvals")))]
          : []),
      ...(accessNote ? [el("p", { class: "note error", text: accessNote })] : []),
      row(
        t("When a plan is at its limit"),
        t("New conversations start with this engine until the plan resets. One already going never switches."),
        dropdown<ChatProvider | null>(
          [
            { value: null, label: t("Keep the chosen engine") },
            { value: "claude", label: "Claude Code" },
            { value: "codex", label: "Codex" },
            { value: "api", label: t("API provider") },
          ],
          withDefault("chatFallback", chatFallback),
          async (v) => {
            await Bridge.setChatFallback(v);
            chatFallback = v;
          },
        ),
      ),
    ),
    ...(labOn(labs, "scheduled-tasks") ? scheduledRows() : []),
    el("h2", { class: "settings-group-title", text: t("Setup") }),
    el("section", { class: "card rows" },
      row(
        t("Your Claude Code and Codex setup"),
        t("Use your CLI instructions, skills and tools. Changes apply to the next conversation."),
        toggle(withDefault("nativeChat", nativeChat), async (on) => {
          await Bridge.setNativeChat(on);
          nativeChat = on;
        }),
        t("The chat reads your CLI setup: CLAUDE.md, skills, MCP servers, hooks and allow rules, plus project settings in folders you trust in Claude Code. Cards still ask for what your rules don't allow."),
      )),
    ...(web ? [el("h2", { class: "settings-group-title", text: t("Web") }), el("section", { class: "card rows" }, ...webRows())] : []),
    el("h2", { class: "settings-group-title", text: t("Voice") }),
    el("section", { class: "card rows" },
      row(t("Voice model and language"), t("Dictation and Chat share one local model and spoken language. Manage both in Settings > Dictation > Voice input."), button(t("Dictation settings"), () => chooseDictation("voice")))),
  ];
}


/** Scheduled tasks (Lab): the gate's switch for their runs, and the minimal list (S10 comes later). */
function scheduledRows(): HTMLElement[] {
  routinesList ??= routinesSection({
    list: Bridge.routinesList,
    add: Bridge.routineAdd,
    enable: Bridge.routineEnable,
    runNow: Bridge.routineRunNow,
    remove: Bridge.routineDelete,
  });
  return [
    el("h2", { class: "settings-group-title", text: t("Scheduled tasks") }),
    el("section", { class: "card rows" },
      row(
        t("Scheduled runs"),
        t("Let scheduled tasks start on their own. Each run calls its specialist's engine on your behalf, at most 48 runs a day, each kept in the local trace."),
        toggle(withDefault("routines", routinesSwitch), async (on) => {
          await Bridge.setRoutines(on);
          routinesSwitch = on;
          routinesList?.reload();
        }),
        t("A run answers only what your policies cover, never with full access unless you chose it for that task. Anything else waits for you as a card, and a card nobody answers in time stops the run. Run now works with this off."),
      ),
      routinesList,
    ),
  ];
}

function testButton(id: string): HTMLElement {
  const busy = !!voiceTest && (voiceTest.phase === "recording" || voiceTest.phase === "transcribing");
  const b = button(voiceTest?.id === id && busy ? t("Testing…") : t("Test"), () => testVoice(id));
  (b as HTMLButtonElement).disabled = busy;
  b.title = t("Records four seconds and shows what this model heard. Nothing is saved.");
  return b;
}

/** Settings' *Test* on a voice model: recording, then transcribing, then what it heard. */
let voiceTest: { id: string; phase: "recording" | "transcribing" | "done" | "failed"; text: string } | null = null;

function testVoice(id: string): void {
  if (voiceTest && (voiceTest.phase === "recording" || voiceTest.phase === "transcribing")) return;
  const run = { id, phase: "recording" as "recording" | "transcribing" | "done" | "failed", text: "" };
  voiceTest = run;
  render();
  // The app records four seconds, then transcribes: the note follows the same clock.
  window.setTimeout(() => { if (voiceTest === run && run.phase === "recording") { run.phase = "transcribing"; render(); } }, 4000);
  Bridge.voiceTest(id).then(
    text => { if (voiceTest === run) { run.phase = "done"; run.text = text.trim(); render(); } },
    e => { if (voiceTest === run) { run.phase = "failed"; run.text = failure(t("Could not test the model."), e); render(); } },
  );
}

function voiceTestNote(id: string): HTMLElement | null {
  if (voiceTest?.id !== id) return null;
  const { phase, text } = voiceTest;
  const say = phase === "recording" ? t("Speak now: recording four seconds…")
    : phase === "transcribing" ? t("Transcribing…")
    : phase === "failed" ? text
    : text ? t("It heard: “{text}”", { text }) : t("It heard nothing. Check the microphone in Dictation.");
  const note = el("p", { class: `note${phase === "failed" ? " error" : ""} voice-test-note`, text: say });
  note.setAttribute("role", "status");
  return note;
}

function voiceRows(): HTMLElement[] {
  if (!voice) return [];
  const status = voice;
  const intro = row(
    t("Voice model and language"),
    t("Shared by Dictation and Chat, even with Zeca off. Audio stays on this computer and is never saved."),
    status.ready
      // The button names what it turns off: alone, "Turn off" read as turning everything off.
      ? button(t("Turn off voice input"), async () => {
          await Bridge.voiceOff();
          await refreshVoice();
        })
      : badge(t("Off"), "off"),
  );
  const named = (code: string) => LANGUAGES.find((l) => l.value === code)?.label ?? code;
  const language = row(
    t("Language you speak"),
    t("Setting your language makes short phrases far more reliable than auto-detect."),
    dropdown<string | null>(
      [
        { value: null, label: status.system ? t("System ({name})", { name: named(status.system) }) : t("System") },
        { value: "auto", label: t("Detect it each time") },
        ...LANGUAGES,
      ],
      status.language,
      async (code) => {
        await Bridge.voiceLanguageSet(code);
        await refreshVoice();
      },
    ),
  );
  askVoiceGpu();
  const models = status.models.map((m) => {
    const mb = t("{n} MB", { n: Math.round(m.size / 1_000_000) });
    let control: HTMLElement;
    const progress = downloading.get(m.id);
    // At 100% the file is whole and being checked against its hash before use.
    if (progress !== undefined) control = el("span", { class: "muted", text: progress >= 100 ? t("Verifying…") : t("Downloading… {pct}%", { pct: progress }) });
    else if (m.installed && status.selected === m.id && status.ready)
      control = el("div", { class: "actions" }, badge(t("In use"), "ok"), testButton(m.id));
    else if (m.installed)
      control = el("div", { class: "actions" },
        testButton(m.id),
        button(t("Use"), async () => {
          await Bridge.voiceSelect(m.id);
          await refreshVoice();
        }),
        confirmed(t("Remove"), t("Frees {size}. Downloading it again is one click.", { size: mb }), t("Remove"), async () => {
          voiceError = null;
          try {
            await Bridge.voiceRemove(m.id);
          } catch (e) {
            voiceError = failure(t("Could not remove the model."), e);
          }
          await refreshVoice();
        }));
    else
      control = button(
        t("Download {size}", { size: mb }),
        async () => {
          downloading.set(m.id, 0);
          voiceError = null;
          render();
          try {
            await Bridge.voiceDownload(m.id);
          } catch (e) {
            voiceError = failure(t("Could not download the model."), e);
          }
          downloading.delete(m.id);
          await refreshVoice();
        },
        // The model that suits the spoken language: Base is weak outside English.
        !status.models.some((x) => x.installed) && m.id === (/^(en|auto)/.test(status.language ?? status.system ?? "en") ? "base" : "small"),
      );
    // What sets each model apart, at a glance (t3code's model cards): speed or accuracy, the GPU,
    // and the one that suits the language spoken.
    const recommended = m.id === (/^(en|auto)/.test(status.language ?? status.system ?? "en") ? "base" : "small");
    const tags = [
      recommended ? [t("Recommended"), "ok"] : null,
      m.id === "base" ? [t("Fastest"), "off"] : m.id === "small" ? [t("Balanced"), "off"] : m.id === "turbo" ? [t("Most accurate"), "off"] : null,
      m.id === "turbo" ? voiceGpu === false ? [t("No GPU found: slow here"), "warn"] : [t("Best with a GPU"), "off"] : null,
    ].filter((x): x is string[] => x !== null);
    const modelRow = row(t(VOICE_MODEL_LABELS[m.id] ?? m.label), m.installed ? t("{size}, on this computer", { size: mb }) : t("{size} whisper.cpp model from Hugging Face, checked before use", { size: mb }), control);
    modelRow.classList.add("model-row");
    modelRow.querySelector(".row-title")?.after(el("div", { class: "model-tags" }, ...tags.map(([text, kind]) => badge(text, kind as "ok" | "off"))));
    const heard = voiceTestNote(m.id);
    if (heard) modelRow.querySelector(".row-text")?.append(heard);
    return modelRow;
  });
  return [intro, language, ...models, ...(voiceError ? [el("p", { class: "note error", text: voiceError })] : [])];
}

/** Languages whisper knows well, in their own names. */
const LANGUAGES = [
  { value: "pt", label: "Português" }, // check-english:allow (each language in its own name)
  { value: "en", label: "English" },
  { value: "es", label: "Español" }, // check-english:allow
  { value: "fr", label: "Français" }, // check-english:allow
  { value: "de", label: "Deutsch" },
  { value: "it", label: "Italiano" },
];

/** Whether transcription can use a GPU here, read once from the diagnostics the first time the
 *  models are shown: About said "unavailable" while Dictation still suggested the GPU model. */
let voiceGpu: boolean | null = null, voiceGpuAsked = false;
function askVoiceGpu(): void {
  if (voiceGpuAsked) return;
  voiceGpuAsked = true;
  void Bridge.dictationDoctor().then(r => { voiceGpu = r.system.gpu; if (page === "dictation") render(); }, () => {});
}

async function refreshVoice(): Promise<void> {
  voice = await Bridge.voiceStatus();
  // A download this window did not start (reopened Settings) still shows as one.
  for (const id of voice.downloading) if (!downloading.has(id)) downloading.set(id, 0);
  render();
}

/** The key: saved (Remove), missing (a field), or not needed for a local server. */
function keyRow(p: ApiProvider, done: (text: string, error?: boolean) => void): [string, string, HTMLElement] {
  if (p.local) {
    return [t("Key"), t("None needed: it runs on this machine and nothing leaves it."), badge(t("Local"), "ok")];
  }
  if (p.hasKey) {
    return [
      t("{provider} API key", { provider: p.label }),
      t("Saved in the system keyring."),
      confirmed(t("Remove"), t("Removes the key from the keyring. This provider stops until you save a new one."), t("Remove key"), () =>
        Bridge.apiKeyClear(p.id)
          .then(() => done(t("Key removed from the keyring.")))
          .catch((e) => done(failure(t("Could not remove the key."), e), true)),
      ),
    ];
  }
  const input = document.createElement("input");
  input.type = "password";
  input.className = "field";
  input.placeholder = p.keyHint ? `${p.keyHint}…` : t("Paste the key");
  input.autocomplete = "off";
  input.spellcheck = false;
  let saving = false;
  const saveBtn = button(t("Save"), () => save(), true);
  const syncBtn = () => { saveBtn.disabled = saving || !input.value.trim(); };
  syncBtn();
  input.addEventListener("input", syncBtn);
  const save = () => {
    if (saving || !input.value.trim()) return;
    saving = true;
    syncBtn();
    Bridge.apiKeySet(p.id, input.value.trim())
      .then(() => done(t("Saved. Choose the API in the chat to use it.")))
      .catch((e) => done(failure(t("Could not save the key."), e), true))
      .finally(() => { saving = false; syncBtn(); });
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") save();
  });
  return [
    t("{provider} API key", { provider: p.label }),
    t("Kept in the system keyring, never in a file. Usage is billed to your account there."),
    el("div", { class: "inline" }, input, saveBtn),
  ];
}

/** The model, from the provider's live list once it can be asked. */
function modelRow(p: ApiProvider): [string, string, HTMLElement] {
  const list = apiModels.get(p.id);
  if (!p.local && !p.hasKey) return [t("Model"), t("Listed live from the provider once a key is saved."), badge(t("No key"), "off")];
  if (list === undefined) {
    void loadModels(p.id);
    return [t("Model"), t("Asking {provider} for its models…", { provider: p.label }), badge(t("Loading"), "warn")];
  }
  if ("error" in list) {
    return [t("Model"), list.error, button(t("Try again"), () => void loadModels(p.id))];
  }
  const select = document.createElement("select");
  select.className = "field select";
  const choices = p.model && !list.models.includes(p.model) ? [p.model, ...list.models] : list.models;
  if (!p.model) select.append(new Option(t("Choose a model"), "", true, true));
  for (const m of choices) select.append(new Option(m, m, false, m === p.model));
  select.addEventListener("change", () => {
    const next = select.value;
    const prev = p.model ?? "";
    saveSetting(
      select,
      async () => {
        await Bridge.apiModelSet(p.id, next);
        await refreshApi();
      },
      () => { select.value = prev; },
    );
  });
  const listed = t("Listed live from {provider}: {n} models.", { provider: p.label, n: list.models.length });
  const missing = p.model && !list.models.includes(p.model) ? ` ${t("{model} is no longer listed.", { model: p.model })}` : "";
  return [t("Model"), `${listed}${missing}`, select];
}

async function loadModels(id: string): Promise<void> {
  if (apiLoading.has(id)) return;
  apiLoading.add(id);
  try {
    apiModels.set(id, { models: await Bridge.apiModels(id) });
  } catch (e) {
    apiModels.set(id, { error: String(e) });
  }
  apiLoading.delete(id);
  if (page === "chat" || page === "agents") render();
}

async function refreshApi(): Promise<void> {
  try {
    const r = await Bridge.apiProviders();
    // A key saved or removed changes what the list can say.
    for (const x of r.providers) {
      const before = apiProviders.find((y) => y.id === x.id);
      if (before && before.hasKey !== x.hasKey) apiModels.delete(x.id);
    }
    apiProviders = r.providers;
    listSearchRows();
    apiSelected = r.selected;
  } catch {
    apiProviders = [];
  }
  try {
    web = await Bridge.webSettings();
  } catch {
    web = null;
  }
  if (page === "chat" || page === "agents") render();
}

/** Zeca's web: off until turned on, an engine, its key or address. */
function webRows(): HTMLElement[] {
  if (!web) return [];
  const w = web;
  const said = (text: string, error = false) => {
    webMessage = { text, error };
    void refreshApi();
  };
  const rows: HTMLElement[] = [
    row(
      t("Web for Zeca"),
      t("API chat can search through your engine and open pages. Up to 200 requests a day, logged locally."),
      toggle(w.on, async (on) => {
        await Bridge.setWeb(on);
        w.on = on;
      }),
      t("Each search or page read is a request to your engine or the page's site: at most 200 a day, all logged locally. A separate model with no tools reads each page; Zeca gets only its answer, and search snippets marked untrusted."),
    ),
  ];
  const engine = document.createElement("select");
  engine.className = "field select";
  for (const [id, label] of [["brave", "Brave Search"], ["tavily", "Tavily"], ["searxng", "SearXNG"]] as [WebEngine, string][]) {
    engine.append(new Option(label, id, false, id === w.engine));
  }
  engine.addEventListener("change", () => {
    webMessage = null;
    void Bridge.setWebEngine(engine.value as WebEngine)
      .then(() => refreshApi())
      .catch((e) => {
        webMessage = { text: failure(t("Could not change the search engine."), e), error: true };
        void refreshApi();
      });
  });
  rows.push(row(t("Search engine"), t("Where searches go. SearXNG is one you run yourself."), engine));
  if (w.engine === "searxng") {
    const input = document.createElement("input");
    input.className = "field";
    input.placeholder = "https://search.example.com";
    input.value = w.searxngUrl ?? "";
    input.spellcheck = false;
    let saving = false;
    const saveBtn = button(t("Save"), () => void save(), true);
    const syncBtn = () => { saveBtn.disabled = saving || !input.value.trim(); };
    syncBtn();
    input.addEventListener("input", syncBtn);
    const save = () => {
      if (saving || !input.value.trim()) return;
      saving = true;
      syncBtn();
      return Bridge.setSearxngUrl(input.value.trim())
        .then(() => said(t("Saved.")))
        .catch((e) => said(failure(t("Could not save the address."), e), true))
        .finally(() => { saving = false; syncBtn(); });
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") void save();
    });
    rows.push(row(t("Your SearXNG"), t("Its address; it must answer in JSON (format=json)."), el("div", { class: "inline" }, input, saveBtn)));
  } else if (w.hasKey) {
    rows.push(
      row(
        t("Search key"),
        t("Saved in the system keyring."),
        confirmed(t("Remove"), t("Removes the key from the keyring. Web search stops until you save a new one."), t("Remove key"), () =>
          Bridge.clearWebKey(w.engine)
            .then(() => said(t("Key removed from the keyring.")))
            .catch((e) => said(failure(t("Could not remove the key."), e), true)),
        ),
      ),
    );
  } else {
    const input = document.createElement("input");
    input.type = "password";
    input.className = "field";
    input.placeholder = t("Paste the key");
    input.autocomplete = "off";
    input.spellcheck = false;
    let saving = false;
    const saveBtn = button(t("Save"), () => void save(), true);
    const syncBtn = () => { saveBtn.disabled = saving || !input.value.trim(); };
    syncBtn();
    input.addEventListener("input", syncBtn);
    const save = () => {
      if (saving || !input.value.trim()) return;
      saving = true;
      syncBtn();
      return Bridge.setWebKey(w.engine, input.value.trim())
        .then(() => said(t("Saved.")))
        .catch((e) => said(failure(t("Could not save the key."), e), true))
        .finally(() => { saving = false; syncBtn(); });
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") void save();
    });
    rows.push(row(t("Search key"), t("Kept in the system keyring and sent only to that engine."), el("div", { class: "inline" }, input, saveBtn)));
  }
  if (webMessage) rows.push(el("div", { class: "row" }, el("p", { class: `note${webMessage.error ? " error" : " ok"}`, text: webMessage.text })));
  return rows;
}

// ── About ────────────────────────────────────────────────────────────────────

/** What opening the documentation said, when it failed. */
let aboutNote: string | null = null;
/** The About page's note is a success (the report was copied), not an error. */
let aboutCopied = false;

/** Settings → Labs: each beta feature with its switch, all off until turned on here. */
function labsPage(): HTMLElement[] {
  const rows = LABS.map(lab => {
    const blocked = lab.requires !== null && !labOn(labs, lab.requires);
    const control = toggle(labOn(labs, lab.id), async on => {
      await Bridge.setLab(lab.id, on);
      labs = { ...labs, [lab.id]: on };
    });
    control.disabled = blocked;
    const about = lab.restart ? t("{about} It takes effect after Vults restarts.", { about: t(lab.about) }) : t(lab.about);
    return row(t(lab.name), about, control);
  });
  return [
    el("h1", { text: t("Labs") }),
    el("p", { class: "lede", text: t("Beta features. Each stays off until you turn it on, and may change or break.") }),
    el("h2", { class: "settings-group-title", text: t("Chat engines") }),
    el("section", { class: "card rows" }, ...rows),
  ];
}

function aboutPage(): HTMLElement[] {
  return [
    el("h1", { text: t("About") }),
    el("p", { class: "lede", text: t("This copy of Vults: its version, its files, help and diagnostics.") }),
    el(
      "section",
      { class: "card about" },
      (() => { const logo = el("img", { class: "logo" }); logo.alt = "Vults"; logo.addEventListener("error", () => { logo.hidden = true; }); return logo; })(),
      el(
        "div",
        {},
        el("div", { class: "card-title", text: version ? `Vults ${version}` : "Vults" }),
        el("p", { class: "row-about", text: t("A friendly flock watching your coding agents. MIT licensed; no telemetry.") }),
        el("div", { class: "actions about-actions" }, button(t("Documentation"), () => {
          aboutNote = null;
          Bridge.openDocs().catch((e) => { aboutNote = failure(t("Could not open the documentation."), e); render(); });
        })),
        aboutNote && !aboutCopied ? el("p", { class: "note error", text: aboutNote }) : null,
      ),
    ),
    el("h2", { class: "settings-group-title", text: t("Files on this computer") }),
    el(
      "section",
      { class: "card rows" },
      row(t("Settings file"), t("Every choice on these pages."), el("code", { text: settingsPath })),
      row(t("Data folder"), t("The hook relay, the inbox of dropped files, connector state."), el("code", { text: dataPath })),
      spaceRow(),
    ),
    el("h2", { class: "settings-group-title", text: t("Help") }),
    el(
      "section",
      { class: "card rows" },
      row(t("Logs"), t("What happened, day by day, the last five days. Never what it was about."), button(t("Open folder"), () => {
        aboutNote = null;
        Bridge.openLogs().catch((e) => { aboutNote = failure(t("Could not open the logs folder."), e); render(); });
      })),
      row(t("A report for help"), t("Version, system and each agent's version, copied to paste where you ask. No paths or names."), button(t("Copy report"), () => {
        aboutNote = null;
        Bridge.diagnosticReport()
          .then((text) => navigator.clipboard.writeText(text))
          .then(() => { aboutNote = t("Report copied."); aboutCopied = true; render(); },
            (e) => { aboutNote = failure(t("Could not copy the report."), e); aboutCopied = false; render(); });
      })),
      aboutNote && aboutCopied ? el("p", { class: "note ok", text: aboutNote }) : null,
    ),
    // Every diagnostic lives here, in one place: the microphone, capture and dictation's delivery.
    el("h2", { class: "settings-group-title", text: t("Dictation diagnostics") }),
    el("p", { class: "note", text: t("Test your microphone and inspect capture and delivery problems.") }),
    dictationDoctor.element,
  ];
}

// ── Flock ────────────────────────────────────────────────────────────────────


/** The previews' timer: only while the page is on screen. */
let previews: number | undefined;

/** What Zeca remembers, and what may work on it: the Zeca page's last section (deep link
 *  `chatmemory`, from the Nest's Memory). */
function memorySection(): HTMLElement[] {
  const memoryTitle = el("h2", { class: "settings-group-title", text: t("Memory") });
  memoryTitle.dataset.chatSection = "memory";
  memoryTitle.dataset.setting = "chat-memory-heading";
  memoryTitle.tabIndex = -1;
  return [
    memoryTitle,
    ...(chatSection === "memory" ? [button(t("Back to Chat"), () => void Bridge.openNest("memory"))] : []),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Zeca's memory"),
        t("Keeps a local journal, secrets redacted. What Zeca recalls reaches the chat's model. Off, both stop."),
        toggle(memory, async (on) => {
          await Bridge.setMemory(on);
          memory = on;
          render();
        }),
        t("Logs each turn's time and changes, each card's answer and the chat on this computer, secrets redacted. Only what Zeca recalls reaches a model; Clear history, on the History and budget page, deletes the journal."),
      ),
      ...(memory
        ? [
            row(
              t("A summary of each day"),
              t("Sends yesterday's journal to Claude Code's Haiku, on your subscription, for a summary. Up to 8 requests a day, logged locally."),
              toggle(withDefault("journalSummary", journalSummary), async (on) => {
                await Bridge.setJournalSummary(on);
                journalSummary = on;
              }),
              t("Once a day, Haiku (no tools) writes a short summary of the previous day for Zeca to recall. Only days since you turned this on; at most 8 requests a day, logged locally."),
            ),
            row(
              t("Suggest what to remember"),
              t("Sends the conversation you leave to Claude Code's Haiku, on your subscription, to suggest memories. Up to 20 requests a day; skips ones with outside content."),
              toggle(withDefault("memorySuggest", memorySuggest), async (on) => {
                await Bridge.setMemorySuggest(on);
                memorySuggest = on;
              }),
              t("Haiku (no tools) proposes up to three facts from it; accept or decline each in the Memory beside the Nest's Chat. At most 20 requests a day, logged locally."),
            ),
            row(
              t("Let Zeca sleep on it"),
              t("At night, while idle, Claude Code's Haiku, on your subscription, proposes memory merges in the Nest. Up to 4 requests a day, logged locally."),
              toggle(withDefault("sleep", sleep), async (on) => {
                await Bridge.setSleep(on);
                sleep = on;
              }),
              t("Each night from 2 a.m., while idle, Zeca proposes removing duplicate facts. With this on, Haiku (no tools) also reads his memories and last week's summaries to propose merges, which wait in the Nest, and writes a short debrief."),
            ),
            row(
              t("Recall by meaning"),
              t("Recall by meaning, not only words, with a local Ollama (nomic-embed-text). Nothing leaves this computer."),
              toggle(withDefault("localEmbeddings", localEmbeddings), async (on) => {
                await Bridge.setLocalEmbeddings(on);
                localEmbeddings = on;
              }),
            ),
          ]
        : []),
    ),
  ];
}

/** Now, on your return, or never: the core holds the budget, this only says the choice. */
function speakingChoice(): HTMLElement {
  const box = segmented<ZecaSpeaks>(
    [
      { value: "now", label: t("Now") },
      { value: "debrief", label: t("On your return") },
      { value: "never", label: t("Never") },
    ],
    zecaSpeaks,
    async (speaks) => {
      await Bridge.setZecaSpeaks(speaks);
      zecaSpeaks = speaks;
    },
  );
  box.setAttribute("aria-label", t("When Zeca speaks unasked"));
  box.classList.add("zeca-speaks");
  return box;
}

function zecaPage(): HTMLElement[] {
  const canvases: { id: string; canvas: HTMLCanvasElement }[] = [];
  // Each preview perches on the same wire line, so their sizes compare at a glance.
  const SCALE = 2, W = 44, WIRE = 36;
  const card = (id: string, name: string, latin: string): HTMLElement => {
    const canvas = document.createElement("canvas");
    canvas.width = W * SCALE;
    canvas.height = (WIRE + 4) * SCALE;
    canvas.setAttribute("aria-hidden", "true");
    canvases.push({ id, canvas });
    const button = el(
      "button",
      {
        class: `species${id === zecaSpecies ? " on" : ""}`,
        onclick: () => {
          if (id === zecaSpecies) return;
          saveSetting(
            button,
            async () => {
              await Bridge.setZecaSpecies(id);
              zecaSpecies = id;
              render();
            },
            () => render(),
          );
        },
      },
      canvas,
      el("span", { class: "species-name", text: name }),
      el("span", { class: "species-latin", text: latin }),
    );
    button.setAttribute("aria-pressed", String(id === zecaSpecies));
    button.dataset.setting = `species:${id}`;
    return button;
  };
  const group = (family: string, title: string) => [
    el("h3", { class: "species-family", text: title }),
    el("div", { class: "species-grid" }, ...SPECIES.filter((s) => s.family === family).map((s) => card(s.id, t(s.name), s.latin))),
  ];
  // Zeca in his own feathers, or in the look picked (Auto shows his feathers: the season decides).
  const zecaCanvas = document.createElement("canvas");
  zecaCanvas.className = "zeca-preview";
  // His portrait leads the page: twice the species' scale, still whole pixels.
  const HERO = SCALE * 2;
  zecaCanvas.width = W * HERO;
  zecaCanvas.height = (WIRE + 10) * HERO;
  zecaCanvas.setAttribute("role", "img");
  const labelPreview = () =>
    zecaCanvas.setAttribute("aria-label", !zecaLook || zecaLook === "auto" || zecaLook === "none" ? t("Zeca, in his own feathers") : t("Zeca, in the look you picked"));
  labelPreview();
  zecaCanvas.hidden = !zeca;
  const shown = new WeakMap<HTMLCanvasElement, Frame>();
  const paint = () => {
    // A hidden window draws nothing; the next tick catches up.
    if (document.hidden) return;
    const t = performance.now();
    for (const { id, canvas } of canvases) {
      const set = speciesSet(id);
      // Idle frames last hundreds of ms: most ticks change nothing, and a repaint is a rect per cell.
      const frame = frameAt(set.clips.idle, t);
      if (shown.get(canvas) === frame) continue;
      shown.set(canvas, frame);
      const ctx = canvas.getContext("2d")!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawFrame(ctx, set, frame, 10, WIRE - perchOf(set), SCALE);
    }
    if (zeca) {
      const set = dress(speciesSet(zecaSpecies), !zecaLook || zecaLook === "auto" ? null : zecaLook);
      const frame = frameAt(set.clips.idle, performance.now());
      if (shown.get(zecaCanvas) !== frame) {
        shown.set(zecaCanvas, frame);
        const ctx = zecaCanvas.getContext("2d")!;
        ctx.clearRect(0, 0, zecaCanvas.width, zecaCanvas.height);
        drawFrame(ctx, set, frame, 10, WIRE + 6 - perchOf(set), HERO);
      }
    }
  };
  // One timer at a time: every render of this page replaces it.
  window.clearInterval(previews);
  previews = undefined;
  paint();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) previews = window.setInterval(paint, 100);
  const species = SPECIES.find((x) => x.id === zecaSpecies);
  return [
    el("h1", { text: "Zeca" }),
    el("p", { class: "lede", text: t("The bird who chats, listens and remembers. Choose who he is and how he looks.") }),
    el("section", { class: "card zeca-hero" },
      zecaCanvas,
      el("div", { class: "zeca-hero-body" },
        el("div", { class: "zeca-hero-name" }, el("span", { text: "Zeca" }), species ? el("span", { class: "zeca-hero-species", text: t(species.name) }) : null),
        el("p", { class: "row-about", text: zeca
          ? t("Zeca is the bird in front: the session that needs you, or the one you picked.")
          : t("Zeca is off: the session in front keeps its own bird.") }),
        el("div", { class: "rows" },
          row(
            t("Zeca on"),
            t("Chats and listens. Off, Chat stops; the flock, cards and dictation keep working."),
            toggle(zeca, async (on) => {
              await Bridge.setZeca(on);
              zeca = on;
              render();
            }),
          )))),
    el(
      "div",
      { class: zeca ? "zeca-details" : "zeca-details zeca-inactive" },
      el("h2", { class: "settings-group-title", text: t("Look") }),
      el("section", { class: "card rows" },
        row(
          t("What he wears"),
          t("Only Zeca wears it; the flock keeps its feathers."),
          // The looks are labelled with tk(): translated here, where they are shown.
          dropdown(LOOKS.map(l => ({ ...l, label: t(l.label) })), withDefault("zecaLook", zecaLook), async (look) => {
            await Bridge.setZecaLook(look);
            zecaLook = look;
            shown.delete(zecaCanvas);
            labelPreview();
            paint();
          }),
          t("Auto picks a seasonal hat: witch (Oct 1 to Nov 1), Santa (Dec 1 to 26), party (Dec 31 to Jan 2), bunny ears (Good Friday to Easter Monday). Other outfits only when you pick them."),
        ),
      ),
      el("h2", { class: "settings-group-title", text: t("Speaking") }),
      el("section", { class: "card rows" },
        row(
          t("When Zeca speaks unasked"),
          t("News he brings on his own: what happened while you were away, last week's recap, a connection's alert. Cards always open the island."),
          speakingChoice(),
          t("Now opens the island for at most 4 of these an hour, and never while a full-screen app is in front (on Windows; Linux can't tell). On your return keeps them for when you unlock the screen or end a pause, with last night's debrief. Never leaves them waiting in the island."),
        ),
      ),
      ...memorySection(),
      el("h2", { class: "settings-group-title", text: t("Species") }),
      el("p", { class: "note", text: t("The one you pick is Zeca on the island and in Chat.") }),
      ...group("new-world", t("Vultures of the Americas")),
      disclosure(t("Vultures of Africa, Europe and Asia"), ...group("old-world", t("Vultures of Africa, Europe and Asia")).slice(1)),
    ),
  ];
}

/** The birds the chosen flock perches, still (one frame each): the page shows what it decides. */
function flockBirds(): HTMLElement {
  const SCALE = 2, W = 44, WIRE = 36;
  const ids = FLOCK_POOLS[flock] ?? FLOCK_POOLS.brazil;
  const birds = ids.map(id => {
    const s = SPECIES.find(x => x.id === id);
    const canvas = document.createElement("canvas");
    canvas.width = W * SCALE;
    canvas.height = (WIRE + 4) * SCALE;
    canvas.setAttribute("aria-hidden", "true");
    const set = speciesSet(id);
    drawFrame(canvas.getContext("2d")!, set, set.clips.idle.frames[0]!, 10, WIRE - perchOf(set), SCALE);
    const name = s ? t(s.name) : id;
    const bird = el("li", { class: "flock-bird" }, canvas, el("span", { class: "species-name", text: name }));
    bird.title = s?.latin ?? "";
    return bird;
  });
  const list = el("ul", { class: "flock-birds" }, ...birds);
  list.setAttribute("aria-label", t("Birds this flock draws from"));
  return el("section", { class: "card flock-preview" }, list,
    el("p", { class: "hint", text: t("{n} species, plus a king vulture once three sessions are on the wire.", { n: ids.length }) }));
}

function flockPage(): HTMLElement[] {
  window.clearInterval(previews);
  previews = undefined;
  return [
    el("h1", { text: t("Flock") }),
    el("p", { class: "lede", text: t("Your sessions' birds: where they come from, and who drops by.") }),
    el("h2", { class: "settings-group-title", text: t("Birds") }),
    el("section", { class: "card rows" },
      row(
        t("The flock draws from"),
        t("Where session birds come from: Brazil, the Americas (with both condors), or the whole world."),
        segmented(FLOCKS.map((f) => ({ ...f, label: t(f.label) })), flock, async (f) => {
          await Bridge.setFlock(f);
          flock = f;
          render();
        }),
        t("Each project keeps the same species, and projects on the wire differ while species last. Three or more sessions bring a king vulture."),
      ),
      row(
        t("Rare visitors"),
        t("Now and then a vulture from outside your flock crosses the sky once. It never lands."),
        toggle(withDefault("visitors", visitors), async (on) => {
          await Bridge.setVisitors(on);
          visitors = on;
        }),
      ),
    ),
    flockBirds(),
  ];
}

// ── Layout ───────────────────────────────────────────────────────────────────

/** Dictation keeps each configuration page's reading position during this window's lifetime. */
let drawn: string | null = null;
const expanded = new Map<string, Set<string>>();
const dictationScroll = new Map<string, number>();

/** Draws the page again when it is the phone's (its rows refresh on their own). */
function renderPhone(): void {
  if (page === "phone") render();
}

/** The pages that show what the machines are: Machines itself, and those that name a distro
 *  (its agents, where a policy holds, whose GitHub CLI Connections use). */
const usesMachines = (id: string): boolean => ["machines", "agents", "approvals", "connectors"].includes(id);

/** Draws the page again when it shows the machines (a distro's state changes on its own). */
function renderMachines(): void {
  if (usesMachines(page)) render();
}

function chooseDictation(section: DictationSetting): void {
  focusDestination = true;
  dictationSection = section;
  choosePage("dictation");
}

function choosePage(next: Page, section?: "memory"): void {
  page = next;
  // Dictation's keys show once it is set up: asked again each time the page opens.
  if (next === "shortcuts") void refreshVoice().catch(() => {});
  chatSection = next === "zeca" ? section ?? null : null;
  navigated = true;
  location.hash = next === "dictation" ? `dictation${dictationSection}` : chatSection === "memory" ? "chatmemory" : next;
  apiMessage = null;
  if (next === "agents") doctorAsked = false;
  if (next === "approvals") {
    void refreshRules();
    void refreshPolicies(() => page === "approvals" && render());
    answersLog.refresh();
  }
  if (next === "projects") void refreshProjects();
  if (next === "activity") {
    clearing = false;
    void refreshActivity();
    budget.refresh();
  }
  if (next === "chat" || next === "agents") void refreshApi();
  if (next === "phone") void refreshPhone(renderPhone);
  if (usesMachines(next) && pageShown("machines", labs)) void refreshMachines(renderMachines);
  // Read again on the way in, like Projects and Phone: a stale or failed read is never shown as fresh.
  if (next === "connectors") void refreshConnectors();
  if (next === "dictation" && !dictationTool() && microphones === null && !microphonesFailed) void refreshMicrophones();
  render();
}

/** A page's or Dictation section's name, as a search result says where its row is. */
/** Dictation's sections as the Settings page titles them (the Nest's work area names some apart). */
const DICTATION_SECTION_TITLES: Record<string, () => string> = {
  voice: () => t("Voice input"), keys: () => t("Recording"), paste: () => t("Text delivery"),
  privacy: () => t("History and privacy"), words: () => t("Recognition and vocabulary"),
  commands: () => t("Voice commands"), conversation: () => t("Talk with Zeca"), meetings: () => t("Meetings"),
  agents: () => t("Spoken answers for agents"),
};

function placeName(place: string): string {
  const section = DICTATION_SETTINGS.find(s => `dictation${s.id}` === place);
  if (section) return `${t("Dictation")} · ${DICTATION_SECTION_TITLES[section.id]?.() ?? t(section.label)}`;
  const p = PAGES.find(p => p.id === place);
  return p ? t(p.label) : place;
}

/** The row a search result opened, focused once its page is drawn. */
let searchTarget: Found | null = linkedRow;
/** What the pages list from data, for search: each agent, API provider and species, by its shown name. */
function listSearchRows(): void {
  setListedRows([
    ...AGENTS.map(a => ({ place: "agents", title: a.name, key: `agent:${a.kind}`, terms: tk("agent, hooks, install, reinstall, remove hooks") })),
    ...apiProviders.map(p => ({ place: "agents", title: p.label, key: `provider:${p.id}`, terms: tk("API key, key, provider, model") })),
    ...SPECIES.filter(s => s.id !== "papa").map(s => ({ place: "zeca", title: s.name, key: `species:${s.id}`, terms: s.latin })),
  ]);
}
// A page behind a Lab is found only while that Lab is on.
setPlaceShown(place => pageShown(place, labs));
listSearchRows();
/** Settings at its narrow layout (a page picker for the sidebar), redrawn when it changes. */
const narrowSettings = typeof window.matchMedia === "function" ? window.matchMedia("(max-width: 650px)") : null;
narrowSettings?.addEventListener("change", () => render());

/** Opens the page a row sits on and lands on the row: a search result, or the palette's link. */
function goToRow(row: Found): void {
  searchTarget = row;
  // An agent found opens its detail: choosing one only changes what is shown.
  const agent = AGENTS.find(a => row.key === `agent:${a.kind}`);
  if (agent) local.selected = agent.kind;
  const section = DICTATION_SETTINGS.find(s => `dictation${s.id}` === row.place);
  if (section) chooseDictation(section.id);
  else choosePage(row.place as Page);
}
const settingsSearch = createSettingsSearch(placeName, goToRow, () => render());

const dictationNavigation = createDictationNavigation("dictationstyles", id => void Bridge.openNest(`dictation-${id}`), chooseDictation, () => chooseDictation("voice"));

/** A page's mark in the sidebar, for what must not go unseen from elsewhere: the full access its
 *  pages grant, shortcuts not applied yet. Named for a screen reader, not only drawn. */
function navMark(nav: HTMLElement, id: Page): void {
  nav.querySelector(".nav-mark")?.remove();
  const label = (id === "chat" || id === "approvals") && chatAccess === "full" ? t("Full access is on")
    : id === "shortcuts" && windowsShortcuts.pending() > 0 ? t("Shortcuts not applied")
    : "";
  if (!label) return;
  const mark = el("span", { class: `nav-mark${id === "shortcuts" ? "" : " warn"}` });
  mark.title = label;
  mark.append(el("span", { class: "sr-only", text: label }));
  nav.append(mark);
}

function render(): void {
  gitea.context(page === "connectors" && !document.hidden, connectorStatus.get("gitea")?.enabled ?? false);
  githubCheck.relabel();
  playerAudio.context(page === "dictation" && dictationSection === "commands" && windowsShortcuts.supported() && !document.hidden, dictationCommands && dictationCommandMedia && nowPlaying);
  const tool = page === "dictation" && dictationTool();
  const preferences = page === "dictation" && !tool;
  const place = tool ? `dictation${dictationSection}` : page === "zeca" && chatSection === "memory" ? "chatmemory" : page;
  if (page === "activity") budget.relabel();
  const currentScroll = root.querySelector("main.page")?.scrollTop ?? 0;
  const sidebarScroll = root.querySelector(".sidebar")?.scrollTop ?? 0;
  if (drawn?.startsWith("dictation")) dictationScroll.set(drawn, currentScroll);
  const scroll = place === drawn ? currentScroll : dictationScroll.get(place) ?? 0;
  if (drawn) expanded.set(drawn, new Set([...root.querySelectorAll<HTMLDetailsElement>("details")].filter(node => node.open).map(node => node.dataset.setting ?? "")));
  const active = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
  const focus = drawn === place && active && root.contains(active) && active.dataset.setting ? active : null;
  const editable = focus && (focus.tagName === "TEXTAREA" || (focus.tagName === "INPUT" && !["checkbox", "range"].includes(focus.type))) && !focus.readOnly;
  questionAgents.visible(page === "dictation" && !dictationTool() && !document.hidden);
  questionAgents.relabel();
  meetingAssets.visible(page === "dictation" && !dictationTool() && !document.hidden);
  realtimeSettings.visible(page === "dictation" && !dictationTool() && !document.hidden);
  meetingSettings.visible(page === "dictation" && !dictationTool() && !document.hidden);
  meetingSettings.relabel();
  realtimeSettings.relabel();
  cleanupSettings.visible(page === "dictation" && dictationSection === "styles" && !document.hidden);
  cleanupSettings.relabel();
  meetingAssets.relabel();
  dictationDoctor.visible(page === "about" && !document.hidden);
  dictationDoctor.relabel();
  voiceMicTest.visible(page === "dictation" && !dictationTool() && !document.hidden);
  voiceMicTest.relabel();
  const content =
    page === "general"
      ? generalPage()
      : page === "appearance"
        ? appearancePage()
      : page === "island"
        ? islandPage()
      : page === "sound"
        ? soundPage()
      : page === "shortcuts"
        ? shortcutsPage()
      : page === "dictation"
        ? dictationPage()
      : page === "agents"
        ? agentsPage()
        : page === "chat"
          ? chatPage()
          : page === "approvals"
            ? approvalsPage()
            : page === "projects"
              ? projectsPage()
            : page === "activity"
              ? [el("h1", { text: t("History and budget") }),
                el("p", { class: "lede", text: t("What Vults keeps on this computer, and how much it may spend a day.") }),
                el("h2", { class: "settings-group-title", text: t("Budget") }),
                budget.element,
                el("h2", { class: "settings-group-title", text: t("History") }),
                historyCard(activity, { confirming: clearing }, activityActions),
                el("div", { class: "actions" }, button(t("Open Activity in the Nest"), () => void Bridge.openNest("week")))]
            : page === "connectors"
              ? connectorsPage()
            : page === "phone"
              ? phonePage()
            : page === "machines"
              // A link or a stale place may still land here with the Lab off: it says where to turn it on.
              ? pageShown("machines", labs) ? machinesPage(distroAgentsSection) : machinesOff(() => choosePage("labs"))
              : page === "flock"
                ? flockPage()
              : page === "zeca"
                ? zecaPage()
                : page === "labs"
                  ? labsPage()
                  : aboutPage();
  if (page !== "zeca") window.clearInterval(previews);
  const navButton = (p: (typeof PAGES)[number]) => {
    const b = el(
      "button",
      {
        class: `nav${p.id === page ? " on" : ""}`,
        onclick: () => p.id === "dictation" ? chooseDictation("voice") : choosePage(p.id),
      },
      icon(p.icon, 14, 1.6),
      el("span", { text: t(p.label) }),
    );
    if (p.id === page) b.setAttribute("aria-current", "page");
    b.dataset.page = p.id;
    navMark(b, p.id);
    return b;
  };

  // The Nest's header above already says whose settings these are: groups, then pages.
  const searching = document.activeElement === settingsSearch.input;
  settingsSearch.relabel();
  // Narrow, the sidebar gives way to a page picker: the search goes above it, not away with it.
  const narrow = narrowSettings?.matches ?? false;
  const results = settingsSearch.active() ? settingsSearch.results() : null;
  const nav = el(
    "nav",
    { class: "sidebar" },
    ...(narrow ? [] : [settingsSearch.input]),
    ...(results && !narrow
      ? [results]
      : GROUPS.flatMap((g) => [el("p", { class: "nav-group", text: t(g.label) }), ...PAGES.filter((p) => p.group === g.id && pageShown(p.id, labs)).map(navButton)])),
  );
  const narrowSearch = narrow ? el("div", { class: "settings-narrow-search" }, settingsSearch.input, results) : null;
  sidePanel(nav, "settings", "Settings", 200, "left", 160, 280);
  nav.querySelector(".panel-tools > strong")?.setAttribute("aria-hidden", "true");
  if (!hasUnsavedDraft()) clearCloseWarn();
  const picker = el("select", { class: "settings-page-picker" });
  picker.setAttribute("aria-label", t("Settings page"));
  for (const g of GROUPS) {
    const group = el("optgroup");
    group.label = t(g.label);
    for (const p of PAGES.filter((item) => item.group === g.id && pageShown(item.id, labs))) {
      const option = el("option", { text: t(p.label) });
      option.value = p.id;
      option.selected = p.id === page;
      group.append(option);
    }
    picker.append(group);
  }
  picker.addEventListener("change", () => picker.value === "dictation" ? chooseDictation("voice") : choosePage(picker.value as Page));
  const title = content.find(node => node.tagName === "H1");
  const intro = content.find(node => node.classList.contains("lede"));
  const main = el("main", { class: `page${place !== drawn ? " page-enter" : ""}` },
    el("header", { class: "settings-heading" }, el("div", { class: "settings-title-line" }, icon(tool ? DICTATION_SETTINGS.find(p => p.id === dictationSection)!.icon : PAGES.find(p => p.id === page)!.icon, 20, 1.6), title ?? null), intro ?? (tool ? el("p", { class: "lede", text: dictationSettingAbout(dictationSection) }) : null)),
    ...content.filter(node => node !== title && node !== intro));
  main.tabIndex = -1;
  for (const node of main.querySelectorAll<HTMLDetailsElement>("details")) node.open = expanded.get(place)?.has(node.dataset.setting ?? "") ?? node.open;
  root.classList.toggle("dictation-workspace", tool);
  root.classList.toggle("dictation-preferences", preferences);
  if (tool) {
    main.id = "nest-pane-dictation";
    main.setAttribute("role", "tabpanel"); main.setAttribute("aria-label", t("Dictation"));
    dictationNavigation.select(`dictation${dictationSection}`);
    root.replaceChildren(dictationNavigation.element, main);
    dictationNavigation.relabel();
  } else root.replaceChildren(...(narrowSearch ? [narrowSearch] : []), picker, nav, main);
  if (preferences) {
    const target = main.querySelector<HTMLElement>(`[data-dictation-section="${dictationSection}"]`);
    if (target?.tagName === "DETAILS" && focusDestination) (target as HTMLDetailsElement).open = true;
  }
  nav.scrollTop = sidebarScroll;
  if (place !== drawn) nav.querySelector<HTMLElement>(page === "dictation" ? `[data-dictation-page="dictation${dictationSection}"]` : "[aria-current=page]")?.scrollIntoView?.({ block: "nearest" });
  main.scrollTop = scroll;
  if (preferences && focusDestination) main.querySelector<HTMLElement>(`[data-dictation-section="${dictationSection}"]`)?.scrollIntoView?.({ block: "start" });
  if (focus) {
    const next = [...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-setting]")].find(node => node.dataset.setting === focus.dataset.setting && node.tagName === focus.tagName);
    if (next) {
      if (editable) next.value = focus.value;
      next.focus({ preventScroll: true });
      if (editable && focus.selectionStart !== null) next.setSelectionRange(focus.selectionStart, focus.selectionEnd);
    }
  }
  if (searching) settingsSearch.input.focus({ preventScroll: true });
  if (searchTarget) {
    const { title, key } = searchTarget;
    searchTarget = null;
    // The index holds English titles; a row is keyed by its title as shown, in the user's language.
    // Its control is the target, not its "Mais", which comes first in the row.
    const shownTitle = t(title);
    const keyed = [...main.querySelectorAll<HTMLElement>("[data-setting]")].filter(node => key ? node.dataset.setting === key : node.dataset.setting === shownTitle || node.dataset.setting === title);
    const control = keyed.find(node => node.tagName !== "DETAILS") ?? keyed[0];
    const rowNode = control?.closest<HTMLElement>(".row") ?? control;
    if (rowNode) {
      if (control?.tagName === "DETAILS") (control as HTMLDetailsElement).open = true;
      rowNode.scrollIntoView?.({ block: "center" });
      rowNode.classList.add("found");
      // The mark stays while the focus is in the row: it says where search brought you.
      rowNode.addEventListener("focusout", event => {
        if (!rowNode.contains(event.relatedTarget as Node | null)) rowNode.classList.remove("found");
      });
      // A group of choices is not focusable itself: the chosen one takes the focus (Space on the
      // first would change the setting), else its first control.
      const target = control && !control.matches("input, select, textarea, button, summary")
        ? control.querySelector<HTMLElement>('[aria-pressed="true"], [aria-checked="true"], input:checked')
          ?? control.querySelector<HTMLElement>("input, select, textarea, button") ?? control
        : control?.tagName === "DETAILS" ? control.querySelector<HTMLElement>("summary") ?? control : control;
      (target ?? rowNode).focus({ preventScroll: true });
      focusDestination = false;
    }
  }
  if (focusDestination) {
    const destination = page === "zeca" && chatSection === "memory" ? main.querySelector<HTMLElement>('[data-chat-section="memory"]') : null;
    destination?.scrollIntoView?.({ block: "start" });
    (destination ?? main).focus({ preventScroll: true });
    focusDestination = false;
  }
  drawn = place;
  const logo = root.querySelector<HTMLImageElement>("img.logo");
  if (logo) logo.src = "/icon.png";
}

render();
if (page === "dictation" && !dictationTool()) void refreshMicrophones();
// By the panel the open island may cover this window's corner: a click here folds it, as a click
// outside a panel's popup closes it (the island keeps a waiting card).
window.addEventListener("pointerdown", () => void Bridge.away().catch(() => {}), { capture: true });
if (page === "activity") { void refreshActivity(); budget.refresh(); }
if (page === "phone") void refreshPhone(renderPhone);
Bridge.onPhone(phoneEvent);
Bridge.onMachines(machinesEvent);
watchWidth(() => { if (page === "appearance") render(); });

// What a fresh install has, for each row's *Restore default*; without it, rows offer none.
void (Bridge.settingsDefaults?.() ?? Promise.resolve({})).then(d => { setDefaults(d); render(); }, () => {});
void Bridge.appSettings().then((s) => {
  dictationCaption = dictation.captions(s.dictationCaption, true);
  dictationSound = dictation.startSound(s.dictationSound, true);
  if (!dictationCommandOutputChanged) dictationCommandOutput = s.dictationCommandOutput ?? false;
  if (!dictationCommandAppsChanged) dictationCommandApps = s.dictationCommandApps ?? false;
  if (!dictationCommandMediaChanged) dictationCommandMedia = s.dictationCommandMedia ?? false;
  if (!dictationCommandsChanged) dictationCommands = s.dictationCommands;
  if (!dictationCommandChatChanged) dictationCommandChat = s.dictationCommandChat;
  if (!dictationKeepChanged) dictationKeep = s.dictationKeep;
  if (!dictationMicrophoneChanged) dictationMicrophone = s.dictationMicrophone;
  if (!dictationCutRepeatsChanged) dictationCutRepeats = s.dictationCutRepeats;
  if (!dictationRetryBaseChanged) dictationRetryBase = s.dictationRetryBase;
  if (!dictationVocabularyChanged) dictationVocabulary = s.dictationVocabulary ?? false;
  if (!dictationProjectVocabularyChanged) dictationProjectVocabulary = s.dictationProjectVocabulary ?? false;
  if (!dictationSpokenCodeChanged) dictationSpokenCode = s.dictationSpokenCode;
  if (!dictationMusicChanged) dictationMusic = s.dictationMusic;
  if (!dictationCancelByVoiceChanged) dictationCancelByVoice = s.dictationCancelByVoice;
  if (!dictationDoubleTapChanged) dictationDoubleTap = s.dictationDoubleTap;
  if (!dictationSpaceLockChanged) dictationSpaceLock = s.dictationSpaceLock;
  if (!dictationEscapeCancelChanged) dictationEscapeCancel = s.dictationEscapeCancel;
  sounds = s.sounds;
  volume = savedVolume = s.volume;
  autostart = s.autostart;
  keepAwake = s.keepAwake ?? true;
  openLinks = s.openLinks ?? "system";
  // The nearest choice: the file may hold any number in range.
  foldAfter = FOLD_CHOICES.reduce((a, b) => (Math.abs(b - s.foldAfter) < Math.abs(a - s.foldAfter) ? b : a));
  openOnHover = s.openOnHover;
  language = s.language;
  theme = applyTheme(s.theme ?? DEFAULT_THEME, true);
  setLang(s.lang);
  dictation.relabel();
  relabelDialog();
  monitor = s.monitor;
  islandSpot = s.islandSpot ?? "top";
  nowPlaying = s.nowPlaying;
  codexUsage = s.codexUsage;
  claudeUsage = s.claudeUsage ?? false;
  priceUpdates = s.priceUpdates ?? false;
  usageKeepDays = s.usageKeepDays ?? 90;
  priceOverrides = s.priceOverrides ?? {};
  void Bridge.modelPriceStatus().then(status => { priceStatus = status; if (page === "general") render(); }, () => {});
  void Bridge.updateStatus().then(status => { update = status; if (page === "general") render(); }, () => {});
  nativeChat = s.nativeChat;
  chatFallback = s.chatFallback ?? null;
  chatEngine = s.chatEngine ?? null;
  chatTitles = s.chatTitles ?? false;
  chatSettleDays = s.chatSettleDays ?? null;
  if (!dictationInsertChanged) dictationInsert = s.dictationInsert;
  dictationInsertAvailable = s.dictationInsertAvailable;
  dictationWayland = s.dictationWayland;
  chatAccess = s.chatAccess;
  memory = s.memory;
  journalSummary = s.journalSummary;
  localEmbeddings = s.localEmbeddings;
  memorySuggest = s.memorySuggest;
  sleep = s.sleep;
  zecaSpeaks = s.zecaSpeaks ?? "now";
  routinesSwitch = s.routines ?? false;
  antigravityApprovals = s.antigravityApprovals;
  labs = s.labs ?? {};
  // Opened straight on Machines, or on a page that names a distro: it reads once the Labs are known.
  if (usesMachines(page) && pageShown("machines", labs)) void refreshMachines(renderMachines);
  zecaSpecies = s.zecaSpecies;
  zecaLook = s.zecaLook;
  flock = s.flock;
  visitors = s.visitors;
  presence = s.presence;
  notifications = s.notifications;
  quietWhenWatching = s.quietWhenWatching ?? true;
  dndUntil = s.dndUntil;
  zeca = s.zeca;
  widget = s.widget;
  settingsPath = s.settingsPath;
  dataPath = s.dataPath;
  render();
});
void refreshVoice();
Bridge.onVoiceDownload((p) => {
  const percent = Math.floor((p.done / p.total) * 100);
  // Thousands of chunks: only a new percent repaints.
  if (!downloading.has(p.id) || downloading.get(p.id) === percent) return;
  downloading.set(p.id, percent);
  render();
});
const refreshMonitors = () =>
  Bridge.monitors()
    .then((m) => {
      monitors = m;
      if (page === "island") render();
    })
    .catch(() => {});
void refreshMonitors();
// The tray asks an open window for one page (Set up agents…).
Bridge.onSettingsSection((section) => {
  const row = settingsRow(section);
  if (row) {
    goToRow(row);
    return;
  }
  const p = asked(section);
  if (p) {
    focusDestination = true;
    const selected = dictationSetting(section);
    if (selected) chooseDictation(selected); else choosePage(p, section === "chatmemory" ? "memory" : undefined);
  }
});
// The island's speaker button changes the sounds too: keep the toggle and the slider in step.
Bridge.onRoutines(() => routinesList?.reload());
Bridge.onSettings((s) => {
  if (s.routines !== undefined) routinesSwitch = s.routines;
  if (s.labs !== undefined) {
    labs = s.labs;
    // A Lab brings or takes a page: the sidebar follows, and Machines reads once it exists.
    if (usesMachines(page) && pageShown("machines", labs)) void refreshMachines(renderMachines);
    render();
  }
  if (s.openLinks !== undefined) { openLinks = s.openLinks; if (page === "general") render(); }
  if (s.questionAgents !== undefined) questionAgents.changed(s.questionAgents);
  cleanupSettings.update(s);
  meetingSettings.update(s);
  if (s.voiceRealtime !== undefined) realtimeSettings.changed();
  if (s.dictationMusic !== undefined) { dictationMusic = s.dictationMusic; dictationMusicChanged = true; if (page === "dictation") render(); }
  if (s.dictationCancelByVoice !== undefined) { dictationCancelByVoice = s.dictationCancelByVoice; dictationCancelByVoiceChanged = true; if (page === "dictation") render(); }
  if (s.dictationSpokenCode !== undefined) { dictationSpokenCode = s.dictationSpokenCode; dictationSpokenCodeChanged = true; if (page === "dictation") render(); }
  if (s.dictationCutRepeats !== undefined) { dictationCutRepeats = s.dictationCutRepeats; dictationCutRepeatsChanged = true; if (page === "dictation") render(); }
  if (s.dictationVocabulary !== undefined) { dictationVocabulary = s.dictationVocabulary; dictationVocabularyChanged = true; if (page === "dictation") render(); }
  if (s.dictationProjectVocabulary !== undefined) { dictationProjectVocabulary = s.dictationProjectVocabulary; dictationProjectVocabularyChanged = true; if (page === "dictation") render(); }
  if (s.dictationRetryBase !== undefined) { dictationRetryBase = s.dictationRetryBase; dictationRetryBaseChanged = true; if (page === "dictation") render(); }
  if (s.dictationMicrophone !== undefined) { dictationMicrophone = s.dictationMicrophone; dictationMicrophoneChanged = true; if (page === "dictation") render(); }
  if (s.dictationDoubleTap !== undefined) { dictationDoubleTap = s.dictationDoubleTap; dictationDoubleTapChanged = true; if (page === "dictation") render(); }
  if (s.dictationSpaceLock !== undefined) { dictationSpaceLock = s.dictationSpaceLock; dictationSpaceLockChanged = true; if (page === "dictation") render(); }
  if (s.dictationCommandOutput !== undefined) { dictationCommandOutput = s.dictationCommandOutput; dictationCommandOutputChanged = true; if (page === "dictation") render(); }
  if (s.dictationCommandApps !== undefined) { dictationCommandApps = s.dictationCommandApps; dictationCommandAppsChanged = true; if (page === "dictation") render(); }
  if (s.dictationCommandMedia !== undefined) { dictationCommandMedia = s.dictationCommandMedia; dictationCommandMediaChanged = true; if (page === "dictation") render(); }
  if (s.dictationCommands !== undefined) { dictationCommands = s.dictationCommands; dictationCommandsChanged = true; if (page === "dictation") render(); }
  if (s.dictationCommandChat !== undefined) { dictationCommandChat = s.dictationCommandChat; dictationCommandChatChanged = true; if (page === "dictation") render(); }
  if (s.dictationEscapeCancel !== undefined) { dictationEscapeCancel = s.dictationEscapeCancel; dictationEscapeCancelChanged = true; if (page === "dictation") render(); }
  if (s.dictationKeep !== undefined) { dictationKeep = s.dictationKeep; dictationKeepChanged = true; if (page === "dictation") render(); }
  if (s.dictationSound !== undefined) { dictationSound = dictation.startSound(s.dictationSound); if (page === "dictation") render(); }
  if (s.dictationCaption !== undefined) { dictationCaption = dictation.captions(s.dictationCaption); if (page === "dictation") render(); }
  applyTheme(s.theme);
  if (s.dictationInsert !== undefined) { dictationInsert = s.dictationInsert; dictationInsertChanged = true; if (page === "dictation") render(); }
  if (s.theme !== undefined) { theme = s.theme; render(); }
  // Changed from the island's gear: this page shows it too.
  if (s.flock !== undefined && s.flock !== flock) {
    flock = s.flock;
    render();
  }
  if (s.history !== undefined && activity && activity.history !== s.history) {
    activity = { ...activity, history: s.history };
    render();
  }
  if (s.lang !== undefined) {
    setLang(s.lang);
    dictation.relabel();
    relabelDialog();
    if (s.language !== undefined) language = s.language;
    render();
  }
  if (s.zeca !== undefined) {
    zeca = s.zeca;
    render();
  }
  if (s.zecaLook !== undefined && s.zecaLook !== zecaLook) {
    zecaLook = s.zecaLook;
    render();
  }
  if (s.presence !== undefined) {
    presence = s.presence;
    render();
  }
  // The chat's own picker gave some access back.
  if (s.chatAccess !== undefined && s.chatAccess !== chatAccess) {
    chatAccess = s.chatAccess;
    if (page === "chat" || page === "approvals") render();
  }
  if (s.dndUntil !== undefined) {
    dndUntil = s.dndUntil;
    if (page === "sound") render();
  }
  // A quick action on the island changed a project.
  if (s.projects !== undefined) {
    projects = s.projects;
    if (page === "projects") render();
  }
  if (s.sounds === undefined && s.volume === undefined) return;
  if (s.sounds !== undefined) sounds = s.sounds;
  if (s.volume !== undefined) volume = savedVolume = s.volume;
  render();
});
Bridge.onMonitors(() => void refreshMonitors());
for (const a of AGENTS) void refresh(a.kind);
void refreshConnectors();
void refreshRules();
void refreshPolicies(() => {
  if (page === "approvals") render();
});
if (page === "approvals") answersLog.refresh();
void refreshProjects();
void refreshApi();
void getVersion()
  .then((v) => {
    version = v;
    if (page === "about") render();
  })
  .catch(() => {});
// Statuses age and polls finish in the background; a hidden window reads them when it shows.
window.setInterval(() => {
  if (!document.hidden) void refreshConnectors();
}, 15_000);
window.addEventListener("pagehide", () => { playerAudio.context(false, dictationCommands && dictationCommandMedia && nowPlaying); realtimeSettings.visible(false); questionAgents.visible(false); dictationDoctor.visible(false); voiceMicTest.visible(false); meetingAssets.visible(false); meetingSettings.visible(false); });
document.addEventListener("visibilitychange", () => {
  playerAudio.context(page === "dictation" && dictationSection === "commands" && windowsShortcuts.supported() && !document.hidden, dictationCommands && dictationCommandMedia && nowPlaying);
  questionAgents.visible(page === "dictation" && !dictationTool() && !document.hidden);
  meetingAssets.visible(page === "dictation" && !dictationTool() && !document.hidden);
  realtimeSettings.visible(page === "dictation" && !dictationTool() && !document.hidden);
  meetingSettings.visible(page === "dictation" && !dictationTool() && !document.hidden);
  cleanupSettings.visible(page === "dictation" && dictationSection === "styles" && !document.hidden);
  dictationDoctor.visible(page === "about" && !document.hidden);
  voiceMicTest.visible(page === "dictation" && !dictationTool() && !document.hidden);
  if (!document.hidden) void refreshConnectors();
});
// An agent's files change outside the app (a relay built, a hook edited by hand): read them again
// when the window comes back, unless a review is open (it would lose its diff).
window.addEventListener("focus", () => {
  playerAudio.refreshStatus();
  for (const a of AGENTS) if (!panels.get(a.kind)?.pending) void refresh(a.kind);
});

// Enter the development proposal through the existing Nest route, without changing saved settings.
if (import.meta.env.DEV && import.meta.env.VITE_AGENTS_PREVIEW === "1") void Bridge.openNest("flock-profiles");
