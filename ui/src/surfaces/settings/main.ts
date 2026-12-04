// Settings, a webview of the Nest's window (ADR 0006): a sidebar and one page per section. Installing hooks always goes through a
// diff the user reviews first.
import { getVersion } from "@tauri-apps/api/app";
import { Bridge } from "../../bridge";
import { DiffBridge } from "../../diff-bridge";
import { SPECIES } from "../../character/flock";
import { el } from "../../dom";
import { failure } from "../../errors";
import { setLang, t, tk } from "../../i18n";
import { watchWidth } from "../../island/geometry";
import { dictationStatus } from "../../island/dictation";
import { icon } from "../../island/icons";
import { applyTheme, DEFAULT_THEME } from "../../theme";
import { createDictationNavigation, DICTATION_SETTINGS, dictationSetting, dictationSettingAbout, type DictationSetting } from "../nest/dictation/navigation";
import { tabByKey } from "../nest/head";
import { sidePanel } from "../nest/panels";
import { createRecentAnswers } from "../nest/records";
import { historyCard, type ActivityActions } from "./activity";
import { createBudget } from "./budget";
import { createDictationDoctor } from "./dictation-doctor";
import { createCleanupSettings } from "./dictation-styles";
import { createDoctor } from "./doctor";
import { createGitea } from "./gitea";
import { createGithubCheck } from "./github-check";
import { machinesEvent, machinesOff, machinesPage, refreshMachines } from "./machines";
import { createMeetingAssets } from "./meeting-assets";
import { createMeetingSettings } from "./meeting-summary";
import { GROUPS, PAGES, pageShown, type Page } from "./pages";
import { aboutPage } from "./pages/about";
import { AGENTS, agentsPage, newPanels, refresh } from "./pages/agents";
import { distroAgentsSection } from "./pages/agents-distro";
import { appearancePage } from "./pages/appearance";
import { approvalsPage } from "./pages/approvals";
import { chatPage } from "./pages/chat";
import { connectorsPage } from "./pages/connectors";
import type { AgentScope, SettingsPageContext, SettingsState } from "./pages/context";
import { dictationPage, dictationTool } from "./pages/dictation";
import { flockPage } from "./pages/flock";
import { generalPage } from "./pages/general";
import { FOLD_CHOICES, islandPage } from "./pages/island";
import { labsPage } from "./pages/labs";
import { projectsPage } from "./pages/projects";
import { shortcutsPage } from "./pages/shortcuts";
import { soundPage } from "./pages/sound";
import { zecaPage } from "./pages/zeca";
import { phoneEvent, phonePage, refreshPhone } from "./phone";
import { button, setDefaults } from "./pieces";
import { policyEditing, refreshPolicies } from "./policies";
import { createQuestionAgents } from "./question-agents";
import { createRealtimeSettings } from "./realtime";
import { createSettingsSearch, setListedRows, setPlaceShown, settingsRow, type Found } from "./search";
import { createWindowsPlayerAudio } from "./windows-player-audio";
import { createWindowsShortcuts } from "./windows-shortcuts";

const asked = (section: string): Page | null =>
  section === "chatmemory" ? "zeca" : section === "dictationdiagnostics" ? "about" : dictationSetting(section) ? "dictation" : PAGES.find((p) => p.id === section)?.id ?? null;

const linkedRow = settingsRow(location.hash.slice(1));
const linkedPlace = linkedRow?.place ?? location.hash.slice(1);
const linked = asked(linkedPlace);

const root = document.getElementById("settings")!;
const panels = newPanels();
const local: AgentScope = { machine: null, panels, present: null, selected: null };

const state: SettingsState = {
  page: linked ?? "general",
  navigated: linked !== null,
  focusDestination: dictationSetting(linkedPlace) !== null || linkedPlace === "chatmemory",
  chatSection: linkedPlace === "chatmemory" ? "memory" : null,
  dictationSection: dictationSetting(linkedPlace) ?? "voice",
  boundShortcuts: {},
  connectorStatus: new Map(),
  connectorsRead: false,
  connectorsFailed: false,
  zecaTools: null,
  zecaToolsFailed: false,
  sounds: true,
  volume: 50,
  savedVolume: 50,
  nowPlaying: false,
  codexUsage: false,
  claudeUsage: false,
  priceUpdates: false,
  usageKeepDays: 90,
  priceOverrides: {},
  priceDraft: null,
  update: null,
  priceStatus: null,
  nativeChat: true,
  chatFallback: null,
  chatEngine: null,
  chatTitles: false,
  chatSettleDays: null,
  engineModels: new Map(),
  newModels: null,
  dictationInsert: false,
  dictationCaption: true,
  dictationCommands: true,
  dictationCommandChat: false,
  dictationCommandMedia: false,
  dictationCommandMediaChanged: false,
  dictationCommandApps: false,
  dictationCommandAppsChanged: false,
  dictationCommandOutput: false,
  dictationCommandOutputChanged: false,
  dictationCommandsChanged: false,
  dictationCommandChatChanged: false,
  dictationSound: true,
  dictationKeep: "30",
  dictationKeepChanged: false,
  dictationMicrophone: null,
  dictationMicrophoneChanged: false,
  dictationCutRepeats: true,
  dictationRetryBase: true,
  dictationVocabulary: false,
  dictationProjectVocabulary: false,
  dictationVocabularyChanged: false,
  dictationProjectVocabularyChanged: false,
  dictationCutRepeatsChanged: false,
  dictationRetryBaseChanged: false,
  dictationSpokenCode: true,
  dictationSpokenCodeChanged: false,
  dictationMusic: "lower",
  dictationMusicChanged: false,
  dictationCancelByVoice: true,
  dictationCancelByVoiceChanged: false,
  microphoneSaving: false,
  microphones: null,
  microphonesLoading: false,
  microphonesFailed: false,
  dictationDoubleTap: true,
  dictationSpaceLock: true,
  dictationEscapeCancel: true,
  dictationDoubleTapChanged: false,
  dictationSpaceLockChanged: false,
  dictationEscapeCancelChanged: false,
  dictationInsertChanged: false,
  dictationEraseConfirm: false,
  dictationErasing: false,
  dictationEraseFailed: false,
  dictationErased: false,
  shortcutsOpening: false,
  shortcutsOpenFailed: false,
  dictationInsertAvailable: false,
  permissionFailure: null,
  dictationWayland: false,
  permissionEvents: 0,
  dictationPermission: "off",
  chatAccess: "ask", chatWorkLog: "all",
  memory: false,
  journalSummary: false,
  localEmbeddings: false,
  memorySuggest: false,
  sleep: false,
  zecaSpeaks: "now",
  routinesSwitch: false,
  routinesList: null,
  antigravityApprovals: false,
  labs: {},
  voice: null,
  downloading: new Map(),
  voiceError: null,
  voiceTest: null,
  voiceGpu: null,
  voiceGpuAsked: false,
  autostart: false,
  keepAwake: true,
  openLinks: "system",
  foldAfter: 15,
  openOnHover: false,
  language: null,
  theme: DEFAULT_THEME,
  themeNote: null,
  themeSaving: false,
  zecaSpecies: "atratus",
  zecaLook: "auto",
  flock: "brazil",
  visitors: true,
  presence: "island",
  notifications: true,
  quietWhenWatching: true,
  dndUntil: null,
  zeca: true,
  widget: null,
  monitor: null,
  islandSpot: "top",
  monitors: [],
  version: "",
  settingsPath: "",
  dataPath: "",
  spaceUsed: null,
  spaceAsked: false,
  rules: null, rulesFailed: false, rulesNote: null,
  projects: null, projectOverrides: { engine: [], model: [], instructions: [] }, machineProjects: [], projectsFailed: false, projectsNote: null,
  askingFull: false,
  accessNote: null,
  apiProviders: [],
  engines: null,
  enginesLoading: false,
  enginesNote: null,
  apiSelected: "",
  apiModels: new Map(),
  apiLoading: new Set(),
  apiMessage: null,
  web: null,
  webMessage: null,
  activity: null,
  clearing: false,
  doctorAsked: false,
  aboutNote: null,
  aboutCopied: false,
  previews: undefined,
  searchTarget: linkedRow,
};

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
  try {
    return await write();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(permissionErrors.has(message) ? t(message) : message);
  }
}

const dictation = dictationStatus(true);
const meetingAssets = createMeetingAssets({ status: Bridge.meetingAssetsStatus, review: Bridge.meetingAssetsReview, begin: Bridge.meetingAssetsBegin, cancel: Bridge.meetingAssetsCancel });
const realtimeSettings = createRealtimeSettings({ load: Bridge.voiceRealtimeSettings, save: Bridge.setVoiceRealtime }, () => {
  state.apiSelected = "openai";
  choosePage("agents");
});
const meetingSettings = createMeetingSettings({ load: Bridge.appSettings, providers: Bridge.apiProviders, enable: Bridge.setMeetingSummary }, () => choosePage("agents"));
const dictationDoctor = createDictationDoctor({
  report: Bridge.dictationDoctor,
  start: Bridge.dictationMicStart,
  status: Bridge.dictationMicStatus,
  stop: Bridge.dictationMicStop,
});
const voiceMicTest = createDictationDoctor(
  { report: Bridge.dictationDoctor, start: Bridge.dictationMicStart, status: Bridge.dictationMicStatus, stop: Bridge.dictationMicStop },
  true,
);
const questionAgents = createQuestionAgents({
  settings: Bridge.appSettings,
  set: Bridge.setQuestionAgents,
  status: Bridge.questionInstallStatus,
  preview: Bridge.questionInstallPreview,
  apply: Bridge.questionInstallApply,
});
const cleanupSettings = createCleanupSettings(
  {
    load: Bridge.appSettings,
    providers: Bridge.apiProviders,
    apps: Bridge.dictationStyles,
    enable: Bridge.setDictationCleanup,
    options: Bridge.setDictationStyleOptions,
    app: Bridge.setDictationAppStyle,
  },
  () => choosePage("agents"),
);
const gitea = createGitea({ read: Bridge.giteaConnection, save: Bridge.setGiteaConnection });
const githubCheck = createGithubCheck({ check: Bridge.checkGithubAccess }, () => {
  const st = state.connectorStatus.get("github");
  return st?.account && st.host ? `${st.account} (${st.host})` : null;
});
const windowsShortcuts = createWindowsShortcuts({ read: Bridge.windowsShortcuts, save: Bridge.setWindowsShortcuts }, () => {
  if (state.page === "general" || state.page === "appearance" || state.page === "island" || state.page === "sound" || state.page === "shortcuts" || state.page === "dictation") render();
}, () => {
  const nav = root.querySelector<HTMLElement>('.sidebar .nav[data-page="shortcuts"]');
  if (nav) navMark(nav, "shortcuts");
});
windowsShortcuts.initialize();
const playerAudio = createWindowsPlayerAudio({ status: Bridge.mediaAudioStatus, list: Bridge.mediaAudioChoices, select: Bridge.mediaAudioSelect }, () => {
  if (state.page === "dictation") render();
});
const budget = createBudget({ today: Bridge.spendToday, setBudget: Bridge.budgetSet });
const doctor = createDoctor(
  (fresh) => Bridge.agentsDoctor(fresh),
  (rows) => {
    const found = rows.filter((r) => r.path !== null).map((r) => r.id).sort().join(" ");
    if (local.present !== null && [...local.present].sort().join(" ") === found) return;
    local.present = new Set(found ? found.split(" ") : []);
    if (state.page === "agents" && ![...panels.values()].some((p) => p.pending)) render();
  },
);
const answersLog = createRecentAnswers(() => Bridge.nestAudit(), 5, () => void Bridge.openNest("audit"));

const boundKeys = (...ids: string[]) => ids.map((id) => state.boundShortcuts[id]?.trim() || t("Not bound")).join(" · ");

const ctx: SettingsPageContext = {
  root,
  state,
  local,
  dictation,
  meetingAssets,
  realtimeSettings,
  meetingSettings,
  cleanupSettings,
  dictationDoctor,
  voiceMicTest,
  questionAgents,
  gitea,
  githubCheck,
  windowsShortcuts,
  playerAudio,
  budget,
  doctor,
  answersLog,
  permissionErrors,
  permissionWrite,
  boundKeys,
  render,
  choosePage,
  chooseDictation,
  refreshRules,
  refreshProjects,
  refreshConnectors,
  refreshApi,
  refreshVoice,
  refreshMicrophones,
  checkEngines,
  listSearchRows,
};

async function refreshRules(): Promise<void> {
  try {
    state.rules = await Bridge.rulesList();
    state.rulesFailed = false;
  } catch {
    state.rulesFailed = true;
  }
  if (state.page === "approvals") render();
}

async function refreshActivity(): Promise<void> {
  try {
    state.activity = await Bridge.activity(null);
  } catch {
    state.activity = null;
  }
  if (state.page === "activity") render();
}

const activityActions: Pick<ActivityActions, "history" | "confirmClear" | "clear"> = {
  history: async (on) => {
    await Bridge.setHistory(on);
    if (state.activity) state.activity = { ...state.activity, history: on };
  },
  confirmClear: (on) => {
    state.clearing = on;
    render();
  },
  clear: async () => {
    await Bridge.clearHistory();
    state.clearing = false;
    await refreshActivity();
  },
};

async function refreshProjects(): Promise<void> {
  try {
    const [projects, machineProjects, overrides] = await Promise.all([
      Bridge.projectsList(),
      Bridge.machineProjectsList(),
      DiffBridge.projectOverrideSummary().catch(() => ({ engine: [], model: [], instructions: [] })),
    ]);
    state.projects = projects;
    state.machineProjects = machineProjects;
    state.projectOverrides = overrides;
    state.projectsFailed = false;
  } catch { state.projectsFailed = true; }
  if (["projects", "chat", "sound", "flock"].includes(state.page)) render();
}

async function refreshConnectors(): Promise<void> {
  try {
    state.connectorStatus = new Map((await Bridge.connectorsStatus()).map((c) => [c.id, c]));
    state.connectorsRead = true;
    state.connectorsFailed = false;
  } catch {
    state.connectorsFailed = true;
  }
  try {
    state.zecaTools = await Bridge.connectorZecaTools();
    state.zecaToolsFailed = false;
  } catch {
    state.zecaToolsFailed = true;
  }
  if (state.page === "connectors") render();
}

async function refreshMicrophones(): Promise<void> {
  if (state.microphonesLoading || state.microphoneSaving) return;
  state.microphonesLoading = true;
  state.microphonesFailed = false;
  if (state.page === "dictation") render();
  try {
    state.microphones = await Bridge.dictationMicrophones();
  } catch {
    state.microphonesFailed = true;
  } finally {
    state.microphonesLoading = false;
    if (state.page === "dictation") render();
  }
}

function checkEngines(): void {
  if (state.enginesLoading) return;
  state.enginesLoading = true;
  Bridge.chatEngines()
    .then(
      (e) => {
        state.engines = e;
        state.enginesNote = null;
      },
      (e) => {
        state.enginesNote = failure(t("Could not check the engines."), e);
      },
    )
    .finally(() => {
      state.enginesLoading = false;
      if (state.page === "chat" || state.page === "agents") render();
    });
}

async function refreshVoice(): Promise<void> {
  state.voice = await Bridge.voiceStatus();
  for (const id of state.voice.downloading) if (!state.downloading.has(id)) state.downloading.set(id, 0);
  render();
}

async function refreshApi(): Promise<void> {
  try {
    const r = await Bridge.apiProviders();
    for (const x of r.providers) {
      const before = state.apiProviders.find((y) => y.id === x.id);
      if (before && before.hasKey !== x.hasKey) state.apiModels.delete(x.id);
    }
    state.apiProviders = r.providers;
    listSearchRows();
    state.apiSelected = r.selected;
  } catch {
    state.apiProviders = [];
  }
  try {
    state.web = await Bridge.webSettings();
  } catch {
    state.web = null;
  }
  if (state.page === "chat" || state.page === "agents") render();
}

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

let drawn: string | null = null;
const expanded = new Map<string, Set<string>>();
const dictationScroll = new Map<string, number>();

function renderPhone(): void {
  if (state.page === "phone") render();
}

const usesMachines = (id: string): boolean => ["machines", "agents", "approvals", "connectors"].includes(id);

function renderMachines(): void {
  if (usesMachines(state.page)) render();
}

function chooseDictation(section: DictationSetting): void {
  state.focusDestination = true;
  state.dictationSection = section;
  choosePage("dictation");
}

function choosePage(next: Page, section?: "memory"): void {
  state.page = next;
  if (next === "shortcuts") void refreshVoice().catch(() => {});
  state.chatSection = next === "zeca" ? section ?? null : null;
  state.navigated = true;
  location.hash = next === "dictation" ? `dictation${state.dictationSection}` : state.chatSection === "memory" ? "chatmemory" : next;
  state.apiMessage = null;
  if (next === "agents") state.doctorAsked = false;
  if (next === "approvals") {
    void refreshRules();
    void refreshPolicies(() => state.page === "approvals" && render());
    answersLog.refresh();
  }
  if (next === "projects") void refreshProjects();
  if (next === "activity") {
    state.clearing = false;
    void refreshActivity();
    budget.refresh();
  }
  if (next === "chat" || next === "agents") void refreshApi();
  if (next === "phone") void refreshPhone(renderPhone);
  if (usesMachines(next) && pageShown("machines", state.labs)) void refreshMachines(renderMachines);
  if (next === "connectors") void refreshConnectors();
  if (next === "dictation" && !dictationTool(ctx) && state.microphones === null && !state.microphonesFailed) void refreshMicrophones();
  render();
}

const DICTATION_SECTION_TITLES: Record<string, () => string> = {
  voice: () => t("Voice input"),
  keys: () => t("Recording"),
  paste: () => t("Text delivery"),
  privacy: () => t("History and privacy"),
  words: () => t("Recognition and vocabulary"),
  commands: () => t("Voice commands"),
  conversation: () => t("Talk with Zeca"),
  meetings: () => t("Meetings"),
  agents: () => t("Spoken answers for agents"),
};

function placeName(place: string): string {
  const section = DICTATION_SETTINGS.find((s) => `dictation${s.id}` === place);
  if (section) return `${t("Dictation")} · ${DICTATION_SECTION_TITLES[section.id]?.() ?? t(section.label)}`;
  const p = PAGES.find((p) => p.id === place);
  return p ? t(p.label) : place;
}

function listSearchRows(): void {
  setListedRows([
    ...AGENTS.map((a) => ({ place: "agents", title: a.name, key: `agent:${a.kind}`, terms: tk("agent, hooks, install, reinstall, remove hooks") })),
    ...state.apiProviders.map((p) => ({ place: "agents", title: p.label, key: `provider:${p.id}`, terms: tk("API key, key, provider, model") })),
    ...SPECIES.filter((s) => s.id !== "papa").map((s) => ({ place: "zeca", title: s.name, key: `species:${s.id}`, terms: s.latin })),
  ]);
}
setPlaceShown((place) => pageShown(place, state.labs));
listSearchRows();
const narrowSettings = typeof window.matchMedia === "function" ? window.matchMedia("(max-width: 650px)") : null;
narrowSettings?.addEventListener("change", () => render());

function goToRow(foundRow: Found): void {
  state.searchTarget = foundRow;
  const agent = AGENTS.find((a) => foundRow.key === `agent:${a.kind}`);
  if (agent) local.selected = agent.kind;
  const section = DICTATION_SETTINGS.find((s) => `dictation${s.id}` === foundRow.place);
  if (section) chooseDictation(section.id);
  else choosePage(foundRow.place as Page);
}
const settingsSearch = createSettingsSearch(placeName, goToRow, () => render());
const dictationNavigation = createDictationNavigation(
  "dictationstyles",
  (id) => void Bridge.openNest(`dictation-${id}`),
  chooseDictation,
  () => chooseDictation("voice"),
);

function navMark(nav: HTMLElement, id: Page): void {
  nav.querySelector(".nav-mark")?.remove();
  const label =
    (id === "chat" || id === "approvals") && state.chatAccess === "full"
      ? t("Full access is on")
      : id === "shortcuts" && windowsShortcuts.pending() > 0
        ? t("Shortcuts not applied")
        : "";
  if (!label) return;
  const mark = el("span", { class: `nav-mark${id === "shortcuts" ? "" : " warn"}` });
  mark.title = label;
  mark.append(el("span", { class: "sr-only", text: label }));
  nav.append(mark);
}

function render(): void {
  gitea.context(state.page === "connectors" && !document.hidden, state.connectorStatus.get("gitea")?.enabled ?? false);
  githubCheck.relabel();
  playerAudio.context(
    state.page === "dictation" && state.dictationSection === "commands" && windowsShortcuts.supported() && !document.hidden,
    state.dictationCommands && state.dictationCommandMedia && state.nowPlaying,
  );
  const tool = state.page === "dictation" && dictationTool(ctx);
  const preferences = state.page === "dictation" && !tool;
  const place = tool ? `dictation${state.dictationSection}` : state.page === "zeca" && state.chatSection === "memory" ? "chatmemory" : state.page;
  if (state.page === "activity") budget.relabel();
  const currentScroll = root.querySelector("main.page")?.scrollTop ?? 0;
  const sidebarScroll = root.querySelector(".sidebar")?.scrollTop ?? 0;
  if (drawn?.startsWith("dictation")) dictationScroll.set(drawn, currentScroll);
  const scroll = place === drawn ? currentScroll : dictationScroll.get(place) ?? 0;
  if (drawn) expanded.set(drawn, new Set([...root.querySelectorAll<HTMLDetailsElement>("details")].filter((node) => node.open).map((node) => node.dataset.setting ?? "")));
  const active = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
  const focus = drawn === place && active && root.contains(active) && active.dataset.setting ? active : null;
  const editable = focus && (focus.tagName === "TEXTAREA" || (focus.tagName === "INPUT" && !["checkbox", "range"].includes(focus.type))) && !focus.readOnly;
  questionAgents.visible(state.page === "dictation" && !tool && !document.hidden);
  questionAgents.relabel();
  meetingAssets.visible(state.page === "dictation" && !tool && !document.hidden);
  realtimeSettings.visible(state.page === "dictation" && !tool && !document.hidden);
  meetingSettings.visible(state.page === "dictation" && !tool && !document.hidden);
  meetingSettings.relabel();
  realtimeSettings.relabel();
  cleanupSettings.visible(state.page === "dictation" && state.dictationSection === "styles" && !document.hidden);
  cleanupSettings.relabel();
  meetingAssets.relabel();
  dictationDoctor.visible(state.page === "about" && !document.hidden);
  dictationDoctor.relabel();
  voiceMicTest.visible(state.page === "dictation" && !tool && !document.hidden);
  voiceMicTest.relabel();

  const content =
    state.page === "general"
      ? generalPage(ctx)
      : state.page === "appearance"
        ? appearancePage(ctx)
        : state.page === "island"
          ? islandPage(ctx)
          : state.page === "sound"
            ? soundPage(ctx)
            : state.page === "shortcuts"
              ? shortcutsPage(ctx)
              : state.page === "dictation"
                ? dictationPage(ctx)
                : state.page === "agents"
                  ? agentsPage(ctx)
                  : state.page === "chat"
                    ? chatPage(ctx)
                    : state.page === "approvals"
                      ? approvalsPage(ctx)
                      : state.page === "projects"
                        ? projectsPage(ctx)
                        : state.page === "activity"
                          ? [
                              el("h1", { text: t("History and budget") }),
                              el("p", { class: "lede", text: t("What Vults keeps on this computer, and how much it may spend a day.") }),
                              el("h2", { class: "settings-group-title", text: t("Budget") }),
                              budget.element,
                              el("h2", { class: "settings-group-title", text: t("History") }),
                              historyCard(state.activity, { confirming: state.clearing }, activityActions),
                              el("div", { class: "actions" }, button(t("Open Activity in the Nest"), () => void Bridge.openNest("week"))),
                            ]
                          : state.page === "connectors"
                            ? connectorsPage(ctx)
                            : state.page === "phone"
                              ? phonePage()
                              : state.page === "machines"
                                ? pageShown("machines", state.labs)
                                  ? machinesPage((m) => distroAgentsSection(ctx, m))
                                  : machinesOff(() => choosePage("labs"))
                                : state.page === "flock"
                                  ? flockPage(ctx)
                                  : state.page === "zeca"
                                    ? zecaPage(ctx)
                                    : state.page === "labs"
                                      ? labsPage(ctx)
                                      : aboutPage(ctx);
  if (state.page !== "zeca") window.clearInterval(state.previews);
  const navButton = (p: (typeof PAGES)[number]) => {
    const b = el(
      "button",
      {
        class: `nav${p.id === state.page ? " on" : ""}`,
        onclick: () => (p.id === "dictation" ? chooseDictation("voice") : choosePage(p.id)),
      },
      icon(p.icon, 14, 1.6),
      el("span", { text: t(p.label) }),
    );
    if (p.id === state.page) b.setAttribute("aria-current", "page");
    b.dataset.page = p.id;
    navMark(b, p.id);
    return b;
  };
  const searching = document.activeElement === settingsSearch.input;
  settingsSearch.relabel();
  const narrow = narrowSettings?.matches ?? false;
  const results = settingsSearch.active() ? settingsSearch.results() : null;
  const nav = el(
    "nav",
    { class: "sidebar" },
    ...(narrow ? [] : [settingsSearch.input]),
    ...(results && !narrow
      ? [results]
      : GROUPS.flatMap((g) => [el("p", { class: "nav-group", text: t(g.label) }), ...PAGES.filter((p) => p.group === g.id && pageShown(p.id, state.labs)).map(navButton)])),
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
    for (const p of PAGES.filter((item) => item.group === g.id && pageShown(item.id, state.labs))) {
      const option = el("option", { text: t(p.label) });
      option.value = p.id;
      option.selected = p.id === state.page;
      group.append(option);
    }
    picker.append(group);
  }
  picker.addEventListener("change", () => (picker.value === "dictation" ? chooseDictation("voice") : choosePage(picker.value as Page)));
  const title = content.find((node) => node.tagName === "H1");
  const intro = content.find((node) => node.classList.contains("lede"));
  const main = el(
    "main",
    { class: `page${place !== drawn ? " page-enter" : ""}` },
    el(
      "header",
      { class: "settings-heading" },
      el("div", { class: "settings-title-line" }, icon(tool ? DICTATION_SETTINGS.find((p) => p.id === state.dictationSection)!.icon : PAGES.find((p) => p.id === state.page)!.icon, 20, 1.6), title ?? null),
      intro ?? (tool ? el("p", { class: "lede", text: dictationSettingAbout(state.dictationSection) }) : null),
    ),
    ...content.filter((node) => node !== title && node !== intro),
  );
  main.tabIndex = -1;
  for (const node of main.querySelectorAll<HTMLDetailsElement>("details")) node.open = expanded.get(place)?.has(node.dataset.setting ?? "") ?? node.open;
  root.classList.toggle("dictation-workspace", tool);
  root.classList.toggle("dictation-preferences", preferences);
  if (tool) {
    main.id = "nest-pane-dictation";
    main.setAttribute("role", "tabpanel");
    main.setAttribute("aria-label", t("Dictation"));
    dictationNavigation.select(`dictation${state.dictationSection}`);
    root.replaceChildren(dictationNavigation.element, main);
    dictationNavigation.relabel();
  } else root.replaceChildren(...(narrowSearch ? [narrowSearch] : []), picker, nav, main);
  if (preferences) {
    const target = main.querySelector<HTMLElement>(`[data-dictation-section="${state.dictationSection}"]`);
    if (target?.tagName === "DETAILS" && state.focusDestination) (target as HTMLDetailsElement).open = true;
  }
  nav.scrollTop = sidebarScroll;
  if (place !== drawn) nav.querySelector<HTMLElement>(state.page === "dictation" ? `[data-dictation-page="dictation${state.dictationSection}"]` : "[aria-current=page]")?.scrollIntoView?.({ block: "nearest" });
  main.scrollTop = scroll;
  if (preferences && state.focusDestination) main.querySelector<HTMLElement>(`[data-dictation-section="${state.dictationSection}"]`)?.scrollIntoView?.({ block: "start" });
  if (focus) {
    const next = [...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-setting]")].find((node) => node.dataset.setting === focus.dataset.setting && node.tagName === focus.tagName);
    if (next) {
      if (editable) next.value = focus.value;
      next.focus({ preventScroll: true });
      if (editable && focus.selectionStart !== null) next.setSelectionRange(focus.selectionStart, focus.selectionEnd);
    }
  }
  if (searching) settingsSearch.input.focus({ preventScroll: true });
  if (state.searchTarget) {
    const { title: targetTitle, key } = state.searchTarget;
    state.searchTarget = null;
    const shownTitle = t(targetTitle);
    const keyed = [...main.querySelectorAll<HTMLElement>("[data-setting]")].filter((node) => (key ? node.dataset.setting === key : node.dataset.setting === shownTitle || node.dataset.setting === targetTitle));
    const control = keyed.find((node) => node.tagName !== "DETAILS") ?? keyed[0];
    const rowNode = control?.closest<HTMLElement>(".row") ?? control;
    if (rowNode) {
      if (control?.tagName === "DETAILS") (control as HTMLDetailsElement).open = true;
      rowNode.scrollIntoView?.({ block: "center" });
      rowNode.classList.add("found");
      rowNode.addEventListener("focusout", (event) => {
        if (!rowNode.contains(event.relatedTarget as Node | null)) rowNode.classList.remove("found");
      });
      const target =
        control && !control.matches("input, select, textarea, button, summary")
          ? control.querySelector<HTMLElement>('[aria-pressed="true"], [aria-checked="true"], input:checked') ?? control.querySelector<HTMLElement>("input, select, textarea, button") ?? control
          : control?.tagName === "DETAILS"
            ? control.querySelector<HTMLElement>("summary") ?? control
            : control;
      (target ?? rowNode).focus({ preventScroll: true });
      state.focusDestination = false;
    }
  }
  if (state.focusDestination) {
    const destination = state.page === "zeca" && state.chatSection === "memory" ? main.querySelector<HTMLElement>('[data-chat-section="memory"]') : null;
    destination?.scrollIntoView?.({ block: "start" });
    (destination ?? main).focus({ preventScroll: true });
    state.focusDestination = false;
  }
  drawn = place;
  const logo = root.querySelector<HTMLImageElement>("img.logo");
  if (logo) logo.src = "/icon.png";
}

render();

const keepShortcuts = (keys: Record<string, string>) => {
  state.boundShortcuts = keys;
  if (state.page === "general" || state.page === "appearance" || state.page === "island" || state.page === "sound" || state.page === "shortcuts" || state.page === "dictation") render();
};
Bridge.onShortcutKeys(keepShortcuts);
void Bridge.shortcutKeys().then(keepShortcuts, () => {});
Bridge.onDictationStyles(() => {
  if (state.page === "dictation") cleanupSettings.refresh();
});
Bridge.onMediaAudioCleared(() => playerAudio.changed());
Bridge.onSpend(() => {
  if (state.page === "activity") budget.refresh();
});
Bridge.onView((v) => dictation.context(v));
Bridge.onDictationPermission((perm) => {
  state.permissionEvents++;
  state.dictationPermission = perm;
  if (state.page === "dictation") render();
});
void Bridge.dictationPermission().then(
  (perm) => {
    if (state.permissionEvents) return;
    state.dictationPermission = perm;
    if (state.page === "dictation") render();
  },
  () => {},
);
Bridge.onModelPrices((status) => {
  state.priceStatus = status;
  state.priceUpdates = status.enabled;
  if (state.page === "general") render();
});
Bridge.onUpdateNotice((status) => {
  state.update = status;
  if (state.page === "general") render();
});
window.addEventListener("pagehide", () => {
  gitea.hide();
  playerAudio.context(false, state.dictationCommands && state.dictationCommandMedia && state.nowPlaying);
  realtimeSettings.visible(false);
  questionAgents.visible(false);
  dictationDoctor.visible(false);
  voiceMicTest.visible(false);
  meetingAssets.visible(false);
  meetingSettings.visible(false);
});
document.addEventListener("visibilitychange", () => {
  gitea.context(state.page === "connectors" && !document.hidden, state.connectorStatus.get("gitea")?.enabled ?? false);
  playerAudio.context(
    state.page === "dictation" && state.dictationSection === "commands" && windowsShortcuts.supported() && !document.hidden,
    state.dictationCommands && state.dictationCommandMedia && state.nowPlaying,
  );
  const tool = state.page === "dictation" && dictationTool(ctx);
  questionAgents.visible(state.page === "dictation" && !tool && !document.hidden);
  meetingAssets.visible(state.page === "dictation" && !tool && !document.hidden);
  realtimeSettings.visible(state.page === "dictation" && !tool && !document.hidden);
  meetingSettings.visible(state.page === "dictation" && !tool && !document.hidden);
  cleanupSettings.visible(state.page === "dictation" && state.dictationSection === "styles" && !document.hidden);
  dictationDoctor.visible(state.page === "about" && !document.hidden);
  voiceMicTest.visible(state.page === "dictation" && !tool && !document.hidden);
  if (!document.hidden) void refreshConnectors();
});
window.addEventListener("keydown", (e) => {
  const pick = tabByKey(e, state.zeca);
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

if (state.page === "dictation" && !dictationTool(ctx)) void refreshMicrophones();
window.addEventListener("pointerdown", () => void Bridge.away().catch(() => {}), { capture: true });
if (state.page === "activity") {
  void refreshActivity();
  budget.refresh();
}
if (state.page === "phone") void refreshPhone(renderPhone);
Bridge.onPhone(phoneEvent);
Bridge.onMachines(machinesEvent);
watchWidth(() => {
  if (state.page === "appearance") render();
});

void (Bridge.settingsDefaults?.() ?? Promise.resolve({})).then(
  (d) => {
    setDefaults(d);
    render();
  },
  () => {},
);
void Bridge.appSettings().then((s) => {
  state.dictationCaption = dictation.captions(s.dictationCaption, true);
  state.dictationSound = dictation.startSound(s.dictationSound, true);
  if (!state.dictationCommandOutputChanged) state.dictationCommandOutput = s.dictationCommandOutput ?? false;
  if (!state.dictationCommandAppsChanged) state.dictationCommandApps = s.dictationCommandApps ?? false;
  if (!state.dictationCommandMediaChanged) state.dictationCommandMedia = s.dictationCommandMedia ?? false;
  if (!state.dictationCommandsChanged) state.dictationCommands = s.dictationCommands;
  if (!state.dictationCommandChatChanged) state.dictationCommandChat = s.dictationCommandChat;
  if (!state.dictationKeepChanged) state.dictationKeep = s.dictationKeep;
  if (!state.dictationMicrophoneChanged) state.dictationMicrophone = s.dictationMicrophone;
  if (!state.dictationCutRepeatsChanged) state.dictationCutRepeats = s.dictationCutRepeats;
  if (!state.dictationRetryBaseChanged) state.dictationRetryBase = s.dictationRetryBase;
  if (!state.dictationVocabularyChanged) state.dictationVocabulary = s.dictationVocabulary ?? false;
  if (!state.dictationProjectVocabularyChanged) state.dictationProjectVocabulary = s.dictationProjectVocabulary ?? false;
  if (!state.dictationSpokenCodeChanged) state.dictationSpokenCode = s.dictationSpokenCode;
  if (!state.dictationMusicChanged) state.dictationMusic = s.dictationMusic;
  if (!state.dictationCancelByVoiceChanged) state.dictationCancelByVoice = s.dictationCancelByVoice;
  if (!state.dictationDoubleTapChanged) state.dictationDoubleTap = s.dictationDoubleTap;
  if (!state.dictationSpaceLockChanged) state.dictationSpaceLock = s.dictationSpaceLock;
  if (!state.dictationEscapeCancelChanged) state.dictationEscapeCancel = s.dictationEscapeCancel;
  state.sounds = s.sounds;
  state.volume = state.savedVolume = s.volume;
  state.autostart = s.autostart;
  state.keepAwake = s.keepAwake ?? true;
  state.openLinks = s.openLinks ?? "system";
  state.foldAfter = FOLD_CHOICES.reduce((a, b) => (Math.abs(b - s.foldAfter) < Math.abs(a - s.foldAfter) ? b : a));
  state.openOnHover = s.openOnHover;
  state.language = s.language;
  state.theme = applyTheme(s.theme ?? DEFAULT_THEME, true);
  setLang(s.lang);
  dictation.relabel();
  relabelDialog();
  state.monitor = s.monitor;
  state.islandSpot = s.islandSpot ?? "top";
  state.nowPlaying = s.nowPlaying;
  state.codexUsage = s.codexUsage;
  state.claudeUsage = s.claudeUsage ?? false;
  state.priceUpdates = s.priceUpdates ?? false;
  state.usageKeepDays = s.usageKeepDays ?? 90;
  state.priceOverrides = s.priceOverrides ?? {};
  void Bridge.modelPriceStatus().then(
    (status) => {
      state.priceStatus = status;
      if (state.page === "general") render();
    },
    () => {},
  );
  void Bridge.updateStatus().then(
    (status) => {
      state.update = status;
      if (state.page === "general") render();
    },
    () => {},
  );
  state.nativeChat = s.nativeChat;
  state.chatFallback = s.chatFallback ?? null;
  state.chatEngine = s.chatEngine ?? null;
  state.chatTitles = s.chatTitles ?? false;
  state.chatSettleDays = s.chatSettleDays ?? null;
  if (!state.dictationInsertChanged) state.dictationInsert = s.dictationInsert;
  state.dictationInsertAvailable = s.dictationInsertAvailable;
  state.dictationWayland = s.dictationWayland;
  state.chatAccess = s.chatAccess; state.chatWorkLog = s.chatWorkLog ?? "all";
  state.memory = s.memory;
  state.journalSummary = s.journalSummary;
  state.localEmbeddings = s.localEmbeddings;
  state.memorySuggest = s.memorySuggest;
  state.sleep = s.sleep;
  state.zecaSpeaks = s.zecaSpeaks ?? "now";
  state.routinesSwitch = s.routines ?? false;
  state.antigravityApprovals = s.antigravityApprovals;
  state.labs = s.labs ?? {};
  if (usesMachines(state.page) && pageShown("machines", state.labs)) void refreshMachines(renderMachines);
  state.zecaSpecies = s.zecaSpecies;
  state.zecaLook = s.zecaLook;
  state.flock = s.flock;
  state.visitors = s.visitors;
  state.presence = s.presence;
  state.notifications = s.notifications;
  state.quietWhenWatching = s.quietWhenWatching ?? true;
  state.dndUntil = s.dndUntil;
  state.zeca = s.zeca;
  state.widget = s.widget;
  state.settingsPath = s.settingsPath;
  state.dataPath = s.dataPath;
  render();
});
void refreshVoice();
Bridge.onVoiceDownload((p) => {
  const percent = Math.floor((p.done / p.total) * 100);
  if (!state.downloading.has(p.id) || state.downloading.get(p.id) === percent) return;
  state.downloading.set(p.id, percent);
  render();
});
const refreshMonitors = () =>
  Bridge.monitors()
    .then((m) => {
      state.monitors = m;
      if (state.page === "island") render();
    })
    .catch(() => {});
void refreshMonitors();
Bridge.onSettingsSection((section) => {
  const rowFound = settingsRow(section);
  if (rowFound) {
    goToRow(rowFound);
    return;
  }
  const p = asked(section);
  if (p) {
    state.focusDestination = true;
    const selected = dictationSetting(section);
    if (selected) chooseDictation(selected);
    else choosePage(p, section === "chatmemory" ? "memory" : undefined);
  }
});
Bridge.onRoutines(() => state.routinesList?.reload());
Bridge.onSettings((s) => {
  if (s.routines !== undefined) state.routinesSwitch = s.routines;
  if (s.labs !== undefined) {
    state.labs = s.labs;
    if (usesMachines(state.page) && pageShown("machines", state.labs)) void refreshMachines(renderMachines);
    render();
  }
  if (s.openLinks !== undefined) {
    state.openLinks = s.openLinks;
    if (state.page === "general") render();
  }
  if (s.questionAgents !== undefined) questionAgents.changed(s.questionAgents);
  cleanupSettings.update(s);
  meetingSettings.update(s);
  if (s.voiceRealtime !== undefined) realtimeSettings.changed();
  if (s.dictationMusic !== undefined) {
    state.dictationMusic = s.dictationMusic;
    state.dictationMusicChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationCancelByVoice !== undefined) {
    state.dictationCancelByVoice = s.dictationCancelByVoice;
    state.dictationCancelByVoiceChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationSpokenCode !== undefined) {
    state.dictationSpokenCode = s.dictationSpokenCode;
    state.dictationSpokenCodeChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationCutRepeats !== undefined) {
    state.dictationCutRepeats = s.dictationCutRepeats;
    state.dictationCutRepeatsChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationVocabulary !== undefined) {
    state.dictationVocabulary = s.dictationVocabulary;
    state.dictationVocabularyChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationProjectVocabulary !== undefined) {
    state.dictationProjectVocabulary = s.dictationProjectVocabulary;
    state.dictationProjectVocabularyChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationRetryBase !== undefined) {
    state.dictationRetryBase = s.dictationRetryBase;
    state.dictationRetryBaseChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationMicrophone !== undefined) {
    state.dictationMicrophone = s.dictationMicrophone;
    state.dictationMicrophoneChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationDoubleTap !== undefined) {
    state.dictationDoubleTap = s.dictationDoubleTap;
    state.dictationDoubleTapChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationSpaceLock !== undefined) {
    state.dictationSpaceLock = s.dictationSpaceLock;
    state.dictationSpaceLockChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationCommandOutput !== undefined) {
    state.dictationCommandOutput = s.dictationCommandOutput;
    state.dictationCommandOutputChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationCommandApps !== undefined) {
    state.dictationCommandApps = s.dictationCommandApps;
    state.dictationCommandAppsChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationCommandMedia !== undefined) {
    state.dictationCommandMedia = s.dictationCommandMedia;
    state.dictationCommandMediaChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationCommands !== undefined) {
    state.dictationCommands = s.dictationCommands;
    state.dictationCommandsChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationCommandChat !== undefined) {
    state.dictationCommandChat = s.dictationCommandChat;
    state.dictationCommandChatChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationEscapeCancel !== undefined) {
    state.dictationEscapeCancel = s.dictationEscapeCancel;
    state.dictationEscapeCancelChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationKeep !== undefined) {
    state.dictationKeep = s.dictationKeep;
    state.dictationKeepChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.dictationSound !== undefined) {
    state.dictationSound = dictation.startSound(s.dictationSound);
    if (state.page === "dictation") render();
  }
  if (s.dictationCaption !== undefined) {
    state.dictationCaption = dictation.captions(s.dictationCaption);
    if (state.page === "dictation") render();
  }
  applyTheme(s.theme);
  if (s.dictationInsert !== undefined) {
    state.dictationInsert = s.dictationInsert;
    state.dictationInsertChanged = true;
    if (state.page === "dictation") render();
  }
  if (s.theme !== undefined) {
    state.theme = s.theme;
    render();
  }
  if (s.flock !== undefined && s.flock !== state.flock) {
    state.flock = s.flock;
    render();
  }
  if (s.history !== undefined && state.activity && state.activity.history !== s.history) {
    state.activity = { ...state.activity, history: s.history };
    render();
  }
  if (s.lang !== undefined) {
    setLang(s.lang);
    dictation.relabel();
    relabelDialog();
    if (s.language !== undefined) state.language = s.language;
    render();
  }
  if (s.zeca !== undefined) {
    state.zeca = s.zeca;
    render();
  }
  if (s.zecaLook !== undefined && s.zecaLook !== state.zecaLook) {
    state.zecaLook = s.zecaLook;
    render();
  }
  if (s.presence !== undefined) {
    state.presence = s.presence;
    render();
  }
  if (s.chatAccess !== undefined && s.chatAccess !== state.chatAccess) { state.chatAccess = s.chatAccess; if (state.page === "chat" || state.page === "approvals") render(); }
  if (s.chatWorkLog !== undefined && s.chatWorkLog !== state.chatWorkLog) { state.chatWorkLog = s.chatWorkLog; if (state.page === "chat") render(); }
  if (s.dndUntil !== undefined) {
    state.dndUntil = s.dndUntil;
    if (state.page === "sound") render();
  }
  if (s.projects !== undefined) {
    state.projects = s.projects;
    if (state.page === "projects") render();
  }
  if (s.sounds === undefined && s.volume === undefined) return;
  if (s.sounds !== undefined) state.sounds = s.sounds;
  if (s.volume !== undefined) state.volume = state.savedVolume = s.volume;
  render();
});
Bridge.onMonitors(() => void refreshMonitors());
for (const a of AGENTS) void refresh(ctx, a.kind);
void refreshConnectors();
void refreshRules();
void refreshPolicies(() => {
  if (state.page === "approvals") render();
});
if (state.page === "approvals") answersLog.refresh();
void refreshProjects();
void refreshApi();
void getVersion()
  .then((v) => {
    state.version = v;
    if (state.page === "about") render();
  })
  .catch(() => {});
window.setInterval(() => {
  if (!document.hidden) void refreshConnectors();
}, 15_000);
window.addEventListener("focus", () => {
  playerAudio.refreshStatus();
  for (const a of AGENTS) if (!panels.get(a.kind)?.pending) void refresh(ctx, a.kind);
});

if (import.meta.env.DEV && import.meta.env.VITE_AGENTS_PREVIEW === "1") void Bridge.openNest("flock-profiles");
