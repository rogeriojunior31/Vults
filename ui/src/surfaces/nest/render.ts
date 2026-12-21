import { specialistBackend } from "../../island/specialist"; import { createProfiles } from "./profiles";
import { DICTATION_WORK_PAGES } from "./dictation/navigation";
import { createDictationArea, type DictationAreaBackend } from "./dictation/area";
import { createDictationStatistics } from "./dictation/statistics";
import { sidePanel } from "./panels";
import { rosterColumn } from "./roster"; import { createProfilePanel } from "./profile-panel";
import { zecaSet, zecaSpecies } from "../../island/flock";
import { createWorkspace } from "./workspace";
import { createWorkspaceBar } from "./workspace-bar";
import { createActionBar } from "./project-actions";
import { createOpenIn, replyOpeners } from "./open-in";
import { createForge } from "./workspace-forge";
import { matchNestShortcut, type ShortcutContext } from "./shortcuts";
import { createUsagePage } from "./usage-page";
import { createPlans } from "./plans";
// The Nest's page takes its backend: four tabs and the gear (ADR 0006). Chat keeps
// Memory beside it; Activity holds Week, By project, History, Cost, Traces and Audit.
// Specialist recipients remain available with Zeca off.
import type { AgentProfileState, AgentProfile, MediaAction, NowPlaying, Size, SpendToday, Theme } from "../../bridge";
import { currentTheme } from "../../theme"; import { el } from "../../dom";
import { createPalette, paletteItems } from "../../palette";
import { t } from "../../i18n"; import { sameSession, sessionKey } from "../../session-key";
import { ChatPanel, type ChatBackend } from "../../island/chat";
import { Clock } from "../../clock";
import { FOCUS_SCENE, Scene } from "../../island/scene";
import { wireZecaPortrait } from "../../character/reactions";
import { setZecaLook, setZecaSpecies, zecaLook } from "../../island/flock"; import { castNow, loadUserCasts, onCastsChanged, onFigureReady, setCast } from "../../character/casts";
import { icon } from "../../island/icons";
import { sessionName, skipButton, statusText } from "../../island/views";
import { handleOptionHotkey } from "../../cards/decision-card";
import { renderFull } from "../../island/markdown";
import type { SessionView, ViewModel } from "../../view.gen";
import { createConnections, type ConnectionsActions } from "./connections";
import { createFlock, needsYou, type FlockActions } from "./flock";
import { createZecaCard } from "./zeca-card";
import { createNestFoot, createNestHead, NEST_TABS, tabByKey, type NestTab } from "./head";
import { spentLine } from "../../cost";
import { viewState } from "./view-state";
import { createMemory, type MemoryBackend } from "./memory";
import { renameOnTitle, stepConversation } from "./chat-title";
import { createRecent, shownMoved } from "./recent";
import { createAudit, createHistory, createTraces, createUsage, type RecordsBackend } from "./records";
import { createRoosts, type RoostsBackend } from "./roosts";
import { createWeek, type WeekBackend } from "./week";

export interface Nest {
  /** Resolve an unsaved meeting before an explicit surface departure. */
  beforeLeave: (proceed: () => void) => void;
  flushState: () => Promise<void>;
  chat: ChatPanel;
  /** The flock's view, as each surface gets it. */
  view: (v: ViewModel) => void;
  /** The header's words again, in the language just set. */
  relabel: () => void;
  /** The memory changed: its panel reads it again, when open. */
  memoryChanged: () => void;
  /** A conversation was named by a model (T3): its title and the list read again. */
  chatTitled: () => void;
  /** A conversation replying behind the shown one changed (R7): Recent's mark follows. */
  chatBehind: () => void;
  dictationChanged: (erased?: boolean) => void;
  commandContextChanged: () => void;
  meetingsErased: () => void;
  /** Spend or its budget changed: refresh the open records. */
  spendChanged: () => void;
  /** Zeca switched on or off: the Chat tab comes or goes. */
  setZeca: (on: boolean) => void;
  /** The Labs that are on, for the palette's Settings pages. */
  setLabs: (on: Record<string, boolean>) => void;
  /** Opens a tab by its id (`flock`, `chat`, `activity`, `connections`, or an Activity
   *  sub-tab such as `cost`), as `open_nest` asks; an unknown id is ignored. */
  open: (id: string) => void;
  /** The tab shown now. */
  current: () => string;
  /** The window went Full, or back to Room. */
  setFull: (full: boolean) => void;
  /** The sounds went on or off. */
  setSound: (on: boolean) => void;
  /** The song your player is playing, or none. */
  setMedia: (now: NowPlaying | null) => void;
  /** Zeca's species, for the footer's mark. */
  setSpecies: (id: string) => void;
  /** The plans' usage changed. */
  usageChanged: () => void;
  /** The keys the desktop bound for the shortcuts, for the cards' buttons. */
  setKeys: (keys: Record<string, string>) => void;
  setWorkLog: (mode: import("../../bridge").ChatWorkLog) => void;
  /** Allow or Deny's key while the user is in the Nest: answers the card on screen, if one is
   *  (the Chat's in its tab, the session in front's on the Flock). */
  shortcut: (id: string) => void;
  profileStateChanged: (profile: string, state: AgentProfileState) => void;
  receiveSpecialistChat: (profile: string, delta: import("../../bridge").ChatDelta) => void;
  syncSpecialistChat: (profile: string, sync: import("../../bridge").ChatSync) => void;
  routinesChanged: () => void;
}

export interface NestBackend {
  profiles?: () => Promise<AgentProfile[]>;
  profileSave?: typeof import("../../bridge").Bridge.agentProfileSave; skillLibrary?: typeof import("../../bridge").Bridge.skillLibrary;
  profileState?: typeof import("../../bridge").Bridge.agentProfileStateSet; profileDelete?: typeof import("../../bridge").Bridge.agentProfileDelete;
  profileGithub?: typeof import("../../bridge").Bridge.setSpecialistGithub;
  profileSnapshot?: typeof import("../../bridge").Bridge.setSpecialistSnapshot; profileCheck?: typeof import("../../bridge").Bridge.setSpecialistCheck;
  profileAccess?: typeof import("../../bridge").Bridge.setSpecialistChatAccess;
  profileChat?: import("../../island/specialist").SpecialistChatBackend;
  routines?: Omit<import("./routines").NestRoutinesApi, "back" | "onCount" | "labOn" | "openConversation" | "openSettings">;
  /** The Nest's chat shows this specialist (null: Zeca's), in view or not (S8-S9). */
  specialistShown?: (profile: string | null, inView: boolean) => void;
  chat: ChatBackend;
  dictation: DictationAreaBackend;
  roosts: RoostsBackend;
  /** The chat's workspace bar: the folder's repository, branch and worktrees. */
  workspace?: import("./workspace-bar").WorkspaceBarBackend;
  /** Usage on this computer, from the agents' own logs (U4-U6). */
  usageLocal?: import("./usage-page").UsageBackend;
  /** A plan's own usage page in the browser, from the Plans tab. */
  openPlanPage?: (agent: "claude" | "codex") => Promise<void>;
  /** Plans' *Read again*. */
  usageReadNow?: () => Promise<void>;
  useReset?: (agent: "claude" | "codex", kind?: string, machine?: string) => Promise<string>;
  /** Removes a worktree Vults made, with its conversation (section 4, step 8). */
  removeWorktree?: (path: string) => Promise<void>;
  /** *Name again* (T3). */
  retitle?: (id: number) => Promise<string>;
  /** Every conversation's words, searched in the store (T5). */
  searchChats?: (query: string) => Promise<{ id: number; excerpt: string }[]>;
  /** What is uncommitted in the conversation's folder, from git (section 4): Changes' second source. */
  folderDiff?: import("./workspace").GitWork;
  /** Projects pinned or archived in the conversation list (section 4, steps 1 and 3). */
  chatProjects?: NonNullable<import("./recent").RecentActions["projects"]>;
  /** A project folder's instructions for Zeca (the side panel's Project tab). */
  projectNotes?: import("./workspace").ProjectNotes;
  /** A project's defaults: title, and the engine, model and effort a new conversation starts with. */
  projectDefaults?: import("./project-defaults").ProjectDefaultsBackend;
  /** A project folder's actions: kept per folder, each run on a click in a terminal. */
  projectActions?: import("./project-actions").ProjectActionsBackend;
  /** A clone of a GitHub repository on this computer, for *Work on this*. */
  folderFor?: (repository: string) => Promise<string | null>;
  /** GitHub for the chat's branch: its pull request, and creating one. */
  forge?: import("./workspace-forge").ForgeBackend;
  /** *Open in*: the editors on this computer. */
  openIn?: import("./open-in").OpenInBackend;
  openLink?: (url: string) => Promise<void>; // a web link a chat reply shows, on a click
  memory: MemoryBackend;
  records: RecordsBackend;
  spend: () => Promise<SpendToday>;
  week: WeekBackend;
  flock: FlockActions;
  connections: ConnectionsActions;
  /** The gear: Settings. */
  settings: (section?: string) => void;
  /** The palette's *Theme* items; the app announces the change to every window. */
  setTheme?: (theme: Theme) => void;
  /** The footer's switch. */
  setZeca: (on: boolean) => void;
  /** The footer's way back. */
  island: () => void;
  /** The header's sound button. */
  sound: (on: boolean) => void;
  /** The header's song controls. */
  media: (action: MediaAction) => void;
  /** The header's moon: ends do not disturb. */
  endDnd: () => void;
  /** The footer's *Zeca's look* opens Settings › Flock & Zeca; his card picks one in place. */
  look: () => void; dressZeca: (next: { species: string; look: string }) => Promise<void>;
  /** The size switch (ADR 0006), with the tab shown now to keep the place. */
  size: (size: Size, tab: string) => void;
  savePlace?: (tab: string) => Promise<void>;
  openDictation?: () => void;
}

/** How often By project may ask again while the flock moves: each ask reads the repositories. */
const ROOSTS_EVERY_MS = 1500;

type Tab = NestTab;
type Sub = "week" | "projects" | "history" | "cost" | "plans" | "traces" | "audit" | "dictation-statistics";
const TABS = NEST_TABS;
const SUBS: Sub[] = ["week", "dictation-statistics", "projects", "history", "cost", "plans", "traces", "audit"];
/** One Log tab holds the three records few people open: the agents' turns, Zeca's work, and the
 *  audit of answers and changes. Each keeps its own search, figures and saved place. */
const RECORDS: Sub[] = ["history", "traces", "audit"];
type Nav = Exclude<Sub, "history" | "traces" | "audit"> | "records";
const NAV: Nav[] = ["week", "dictation-statistics", "projects", "cost", "plans", "records"];

/** Activity owns figures; only Settings edits the daily budget (ADR 0006). */
function costPart(
  today: () => Promise<SpendToday>,
  usage: { element: HTMLElement; refresh: () => void },
  settings: () => void,
  local: { element: HTMLElement; refresh: () => void } | null = null,
): { element: HTMLElement; refresh: () => void } {
  const title = el("h2");
  const about = el("p");
  const spend = el("section", { class: "cost-today" });
  const configure = el("button", { class: "btn", onclick: settings });
  let loaded: SpendToday | null = null;
  let asked = 0;
  const draw = (error?: unknown) => {
    spend.replaceChildren(
      // The Cost list below says once that a subscription is priced, not charged.
      ...(loaded ? [el("p", { text: spentLine(loaded, false) }),
        ...(loaded.budget !== null && loaded.usd >= loaded.budget
          ? [el("p", { text: t("Today's budget is spent: Vults starts no new session until tomorrow.") })] : [])] : []),
      ...(error !== undefined ? [viewState("error", t("Could not load {name}.", { name: t("Cost") }),
        loaded ? t("The last loaded view is kept and may be out of date.") : undefined,
        el("button", { class: "btn", text: t("Try again"), onclick: refresh }), String(error))]
        : loaded ? [] : [viewState("loading", t("Loading {name}…", { name: t("Cost") }))]),
    );
  };
  const refresh = () => {
    title.textContent = t("Cost");
    about.textContent = t("What the agents cost on this computer, against your daily budget. Plan windows are in Plans.");
    configure.textContent = t("Budget settings");
    const mine = ++asked;
    draw();
    void today().then(value => { if (mine === asked) { loaded = value; draw(); } },
      error => { if (mine === asked) draw(error); });
    usage.refresh();
    local?.refresh();
  };
  return {
    element: el("div", { class: "nest-cost" },
      el("header", { class: "activity-heading" }, el("div", {}, title, about), configure),
      spend, ...(local ? [local.element] : []), usage.element,
    ),
    refresh,
  };
}

export function createNest(
  root: HTMLElement,
  backend: NestBackend,
  zeca: boolean,
  startFull = false,
): Nest {
  // Its wire leaves 32 rows: a character's staff and a condor's hop go over them.
  const portrait = new Scene({ ...FOCUS_SCENE, headroom: 42 });
  portrait.setActive(false);
  let mounted = false;
  // The side pane's Changes follow the conversation; it is made further down.
  let workspaceChanged = () => {};
  let workspaceBar: ReturnType<typeof createWorkspaceBar> | null = null;
  // A change in the conversation (a message, New, another one opened) may change Recent.
  let recentTimer: number | undefined;
  const chatChanged = () => {
    if (mounted) paintPortrait();
    workspaceChanged();
    workspaceBar?.refresh();
    window.clearTimeout(recentTimer);
    if (shownMoved(chat, chat.shownGeneration())) refreshRecent(); else recentTimer = window.setTimeout(() => refreshRecent(), 400);
  };
  const replyLinks = replyOpeners(backend.openLink, () => openIn, () => chat.workFolder()); // openIn: built below, before a click
  let chat = new ChatPanel(backend.chat, chatChanged, { window: "nest", render: renderFull, ...replyLinks });
  const companionChat = chat;
  let activeProfile: AgentProfile | null = null;
  const profilePanels = new Map<string, ChatPanel>();
  window.addEventListener("pagehide", () => { flock.destroy(); companionChat.destroy(); for (const p of profilePanels.values()) p.destroy(); });
  const panelHeads = new Map<ChatPanel, HTMLElement>();
  const recipientProfiles = new Map<string, AgentProfile>();
  const rememberProfile = (profile: AgentProfile) => {
    const current = recipientProfiles.get(profile.id);
    if ((current?.state?.version ?? 0) > (profile.state?.version ?? 0)) profile = { ...profile, state: current!.state };
    recipientProfiles.set(profile.id, profile);
    return profile;
  };
  let recipientRequest = 0;
  let chatKeys: Record<string, string> = {};
  let chatWorkLog: import("../../bridge").ChatWorkLog = "all";
  const portraitButton = el("button", { class: "chat-character", onclick: () => {
    if (chat.clip(Clock.now()) === "idle" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      && !document.body.classList.contains("still")) portrait.react("hello");
  } }, el("span", { class: "perch" }, portrait.canvas));
  wireZecaPortrait(portrait, portrait.canvas, portraitButton);
  portrait.canvas.setAttribute("aria-hidden", "true");
  chat.perchSlot.append(portraitButton);
  // Outside the scrolling log, the same scene introduces an empty chat and perches by its draft.
  chat.element.querySelector(".log-box")?.prepend(chat.perchSlot);
  const flock = createFlock({
    ...backend.flock,
    // A specialist's bird opens its chat here, the Nest's (S8).
    openSpecialist: (s) => { if (s.specialist) void openProfileChat(s.specialist.profile); }, openProfile: (s) => { if (s.specialist) manageProfile(s.specialist.profile); },
    setup: () => backend.settings("agents"),
    // Ask Zeca about a session: the Chat, with the question ready to finish or send.
    ask: (s) => {
      void askCompanion(t("What is {project} doing now?", { project: sessionName(s) }));
    },
  });
  const memory = createMemory(backend.memory, () => backend.settings("chatmemory"));
  // A row's question for Zeca opens the Chat with it in the composer; nothing is sent.
  const connections = createConnections({
    ...backend.connections,
    // *Work on this* (X6) and *Send to the session*: the Chat in the folder given, else in a clone
    // of the repository when one is known, the draft ready; nothing is sent.
    work: (repository, draft, folder) => { void workIn(repository, draft, folder); },
    zeca: () =>
      zecaOn
        ? (text: string) => {
            void askCompanion(text);
          }
        : null,
  });
  const dictationArea = createDictationArea(
    backend.dictation,
    section => backend.settings(section ?? "dictation"),
    () => { if (mounted) paintPortrait(); },
    () => { if (mounted && tab === "dictation") rememberPlace(); },
  );
  // Activity's parts, each read again when its sub-tab opens.
  const parts: Record<Sub, { element: HTMLElement; refresh: () => void; flush?: () => Promise<void> }> = {
    week: createWeek(backend.week),
    "dictation-statistics": createDictationStatistics(backend.dictation.statistics, () => backend.settings("dictation")),
    projects: createRoosts({ ...backend.roosts, chatHere: (path) => { void chatIn(path); } }),
    history: createHistory(backend.records.history, backend.records.query, backend.records.sessions),
    cost: (() => {
      const usage = createUsage(backend.records.usage);
      return costPart(backend.spend, usage, () => backend.settings("activity"), backend.usageLocal ? createUsagePage(backend.usageLocal) : null);
    })(),
    // Each plan's windows, resets and pace; Cost keeps the money (one place for each).
    plans: createPlans({ load: backend.records.usage, settings: section => backend.settings(section),
      openPage: backend.openPlanPage, readNow: backend.usageReadNow, useReset: backend.useReset }),
    traces: createTraces(backend.records.traces),
    // The whole log lives here, with its filters and search; Settings › Approvals keeps the rules.
    audit: createAudit(backend.records.audit, backend.records.query),
  };

  // Chat: the conversation, and Zeca's memory beside it when asked for.
  const memoryBack = el("button", { class: "nest-memory-back", text: t("Back to Chat") });
  // The side pane: Memory, the conversation's Changes, and its folder's Files.
  const openIn = backend.openIn ? createOpenIn(backend.openIn) : null;
  const actionBar = backend.projectActions ? createActionBar(backend.projectActions) : null;
  // A commit from Changes says where it goes next, and the bar reads the branch's commits ahead again.
  const gitWork = backend.folderDiff
    ? { ...backend.folderDiff, onGitHub: () => workspaceBar?.github() ?? false, committed: () => workspaceBar?.refresh(true) }
    : null;
  const reviewChips = el("div", { class: "review-chips" });
  reviewChips.hidden = true;
  const addReviewChip = (chip: { label: string; snippet: string }) => {
    const remove = el("button", { class: "review-chip-remove", onclick: () => { tag.remove(); reviewChips.hidden = reviewChips.children.length === 0; } }, icon("close", 11, 2));
    remove.setAttribute("aria-label", t("Remove review chip"));
    const tag = el("span", { class: "review-chip" }, el("span", { text: chip.label }), remove);
    reviewChips.append(tag);
    reviewChips.hidden = false;
    const composer = chat.element.querySelector(".composer");
    const rowEl = composer?.querySelector(".composer-row");
    if (composer && rowEl && reviewChips.parentElement !== composer) composer.insertBefore(reviewChips, rowEl);
    chat.draft(chip.snippet);
  };
  const workspace = createWorkspace(memory.element, () => chat, openIn, gitWork, backend.projectNotes ?? null,
    backend.projectActions ? { backend: backend.projectActions, saved: () => workspaceBar?.refresh(true) } : null,
    backend.projectDefaults ?? null, addReviewChip);
  // The editor's dialog closed: a new specialist opens in the Chat, an edited one repaints its panel.
  const edited = (id: string | null) => { const p = id ? recipientProfiles.get(id) : undefined; roster.refresh(); if (p && activeProfile?.id === id) profilePanel.show(p); else if (p) void selectRecipient(p); };
  const profilePanel = createProfilePanel({ sessions: () => last?.sessions ?? [], showSession: s => { backend.flock.focus(s); show("flock"); }, edit: p => { void profiles.edit(p.id, edited); }, copy: p => { void profiles.edit(p.id, edited, true); }, get manage() { return profiles.manage; }, // made further down
    removed: p => { recipientProfiles.delete(p.id); profilePanels.delete(p.id); void selectRecipient(null).then(() => roster.refresh()); }, routines: { open: () => profiles.openRoutines(), count: () => profiles.routineCount() },
    setAccess: async (p, access) => { await backend.profileAccess?.(p.id, access); profiles.updateAccess(p.id, access); profilePanels.get(p.id)?.setAccess(access); if (activeProfile?.id === p.id) activeProfile.access = access; } });
  const memoryPane = el("aside", { class: "nest-memory" }, memoryBack, workspace.element, profilePanel.element);
  const memoryPanel = sidePanel(memoryPane, "memory", "Side panel", 360, "right", 360, 1120, 0.72, () => setMemory(false, true)); // min: its four tabs and two buttons fit
  memoryPane.hidden = true; memoryPane.addEventListener("click", (ev) => { if ((ev.target as HTMLElement | null)?.closest(".workspace-layout-toggle")) queueMicrotask(() => { if (memoryPane.querySelector(".diff-split")) memoryPanel.ensureWidth(780); }); });
  const memoryLabel = el("span", { class: "nest-memory-label", text: t("Side panel") });
  const memoryButton = el(
    "button",
    { class: "chat-ico nest-memory-toggle" },
    icon("sideRight", 15, 1.6),
    memoryLabel,
  );
  const setMemory = (open: boolean, returnFocus = false) => {
    memoryPane.hidden = !open;
    memoryButton.classList.toggle("on", open);
    memoryButton.setAttribute("aria-pressed", String(open));
    if (open) {
      if (window.innerWidth <= 1100) setRecent(false);
      if (!activeProfile) memory.refresh();
      if (matchMedia("(max-width: 600px)").matches) {
        chat.cancelVoice();
        memoryBack.focus();
      }
    } else if (returnFocus) memoryButton.focus();
    if (mounted) paintPortrait();
  };
  workspaceChanged = () => workspace.changed();
  memoryButton.addEventListener("click", () => { setMemory(memoryPane.hasAttribute("hidden")); closeChatOptions(false); });
  memoryBack.addEventListener("click", () => setMemory(false, true));
  memoryButton.setAttribute("aria-pressed", "false");
  // Recent, beside the conversation in a wide window: the saved ones and a new one.
  const recent = createRecent({
    list: () => chat.conversations(),
    open: (id) => { chat.openConversation(id); if (!wide.matches) setRecent(false, true); }, fresh: () => { chat.newConversation(); if (!wide.matches) setRecent(false, true); },
    freshIn: (folder) => { if (chat.workIn(folder) && !wide.matches) setRecent(false, true); },
    busy: () => !chat.canLeave(),
    close: () => setRecent(false, true),
    rename: (id, title) => chat.renameConversation(id, title).then(ok => { if (ok) refreshTitle(); return ok; }),
    remove: (id) => chat.deleteConversation(id),
    ...(backend.removeWorktree ? { removeWorktree: (path: string) => chat === companionChat ? backend.removeWorktree!(path) : Promise.reject(new Error("not supported")) } : {}),
    mark: (id, change) => chat.markConversation(id, change),
    ...(backend.chatProjects ? { projects: backend.chatProjects } : {}),
    continueNew: { can: () => chat.canContinueNew(), run: () => { void chat.continueNew(); if (!wide.matches) setRecent(false, true); } },
    ...(backend.retitle ? { retitle: (id: number) => backend.retitle!(id) } : {}),
    // Zeca's conversations only: a specialist's history is listed apart.
    searchText: (query) => (chat === companionChat && backend.searchChats ? backend.searchChats(query) : Promise.resolve([])),
  });
  /** A sidebar when wide, a separate view on explicit request when narrow. */
  const wide = window.matchMedia("(min-width: 900px)");
  // The title bar, as the prototype draws it: the conversations' column, the conversation's title,
  // the chat's own pickers (moved here from its head) and the Memory panel.
  const chatTitle = el("h2", { class: "chat-title" });
  renameOnTitle(chatTitle, () => chat, () => refreshTitle());
  workspaceBar = backend.workspace
    ? createWorkspaceBar(backend.workspace, {
      folder: () => chat.workFolder(),
      chatHere: (path) => { void chatIn(path); },
      newWorktree: () => { chat.offerWorktree(); },
      ...(actionBar ? { actions: actionBar } : {}),
      ...(openIn ? { openIn: openIn.button(() => chat.workFolder()) } : {}),
      ...(backend.forge ? { forge: createForge(backend.forge, {
        title: () => chatTitle.textContent ?? "",
        files: () => chat.changes().map(c => c.path),
      }) } : {}),
      onWorkspace: (w) => workspace.setRepoState(w ? { isRepo: true, branch: w.branch, githubRepo: w.github, ahead: w.ahead ?? 0 } : null),
    })
    : null;
  const chatTitleGroup = el("div", { class: "chat-title-group" }, chatTitle, workspaceBar?.element ?? null);
  const recentButton = el("button", {
    class: "chat-ico recent-toggle",
    onclick: () => {
      setRecent(wide.matches ? chatPane.classList.contains("no-recent") : !chatPane.classList.contains("recent-open"));
    },
  }, icon("sideLeft", 15, 1.6));
  recentButton.setAttribute("aria-pressed", String(wide.matches));
  recentButton.setAttribute("aria-controls", "nest-recent");
  recent.element.id = "nest-recent";
  const recentPanel = sidePanel(recent.element, "recent", "Chat", 272, "left", 220, 400);
  const { roster, showAll } = rosterColumn(recent, {
    zeca: () => ({ on: zecaOn, set: zecaSet(), key: `${zecaSpecies()}/${zecaLook()}/${castNow()}` }), profiles: () => [...recipientProfiles.values()], sessions: () => last?.sessions ?? [],
    active: () => activeProfile?.id ?? null, conversations: () => chat.conversations(), select: (profile) => { void selectRecipient(profile); },
    open: (id) => { chat.openConversation(id); if (!wide.matches) setRecent(false, true); },
    fresh: () => { chat.newConversation(); if (!wide.matches) setRecent(false, true); },
    create: () => { void profiles.edit(null, edited); }, busy: () => !chat.canLeave(), routines: { open: () => profiles.openRoutines(), count: () => profiles.routineCount() },
  }, silent => loadRecipients(silent));
  /** The conversation going on, for the title: asked with Recent, whatever the window's width. */
  let titled = 0;
  const refreshTitle = () => {
    const mine = ++titled;
    void chat.conversations().then(rows => { if (mine === titled) chatTitle.textContent = rows.find(c => c.current)?.title || t("New conversation"); }, () => {});
  };
  const refreshRecent = () => {
    if (tab !== "chat") return;
    refreshTitle(); void loadRecipients(true);
    workspaceBar?.refresh();
    if (wide.matches && !chatPane.classList.contains("no-recent") || !wide.matches && chatPane.classList.contains("recent-open")) {
      if (recent.element.classList.contains("all")) recent.refresh(); else roster.refresh();
    }
  };
  wide.addEventListener("change", () => {
    recentButton.setAttribute("aria-pressed", String(wide.matches ? !chatPane.classList.contains("no-recent") : chatPane.classList.contains("recent-open")));
    refreshRecent();
    if (!wide.matches && !chatPane.classList.contains("recent-open") && recent.element.contains(document.activeElement)) recentButton.focus();
    if (mounted) paintPortrait();
  });
  const recipientErrorMessage = el("p");
  recipientErrorMessage.setAttribute("role", "alert");
  const recipientErrorDetail = el("pre");
  const recipientErrorSummary = el("summary", { text: t("Technical details") });
  const recipientErrorDetails = el("details", {}, recipientErrorSummary, recipientErrorDetail);
  let recipientRetry: (() => void) | null = null;
  let recipientErrorKind: "load" | "open" | null = null;
  const recipientFailureMessage = (kind: "load" | "open") => kind === "load"
    ? t("Could not load recipients. Your current conversation stays open.")
    : t("Could not open this conversation. Your current conversation stays open.");
  const recipientRetryButton = el("button", { class: "btn", text: t("Try again"), onclick: () => recipientRetry?.() });
  const recipientError = el("div", { class: "nest-close-error chat-recipient-error" }, recipientErrorMessage, recipientRetryButton, recipientErrorDetails);
  recipientError.hidden = true;
  const restoreRecipientFocus = (requested: boolean) => {
    if (!requested) return;
    const active = document.activeElement;
    // A late recovery must not interrupt someone who has moved to another control.
    if (active !== document.body && !recipientError.contains(active)) return;
    (recipientError.hidden ? chat.element.querySelector<HTMLTextAreaElement>("textarea") : recipientRetryButton)?.focus({ preventScroll: true });
  };
  const clearRecipientError = () => {
    recipientError.hidden = true;
    recipientErrorMessage.textContent = "";
    recipientErrorDetail.textContent = "";
    recipientErrorDetails.open = false;
    recipientRetry = null;
    recipientErrorKind = null;
    recipientRetryButton.disabled = false;
    recipientError.setAttribute("aria-busy", "false");
  };
  const showRecipientError = (kind: "load" | "open", error: unknown, retry: () => void) => {
    recipientErrorKind = kind;
    recipientErrorMessage.textContent = recipientFailureMessage(kind);
    recipientErrorDetail.textContent = String(error);
    recipientErrorDetails.open = false;
    recipientRetry = retry;
    recipientError.hidden = false;
  };
  const fillRecipients = () => { roster.refresh(); }; // the roster repaints when a bird is added, renamed, archived or chosen
  // A user's Retry and the silent preload count apart: one never orphans the other's busy state.
  let profilesRequest = 0, silentLoad = false, profilesLoaded = false;
  const loadRecipients = async (silent = false) => {
    if (!backend.profiles || (silent && (profilesLoaded || silentLoad))) return;
    const mine = silent ? profilesRequest : ++profilesRequest;
    const selection = recipientRequest, returnFocus = !silent && recipientError.contains(document.activeElement);
    if (silent) silentLoad = true; else { recipientRetryButton.disabled = true; recipientError.setAttribute("aria-busy", "true"); }
    try {
      const rows = await backend.profiles(); profilesLoaded = true;
      if (selection !== recipientRequest || (!silent && mine !== profilesRequest)) return;
      for (const profile of rows) rememberProfile(profile);
      fillRecipients();
      if (!silent || (recipientErrorKind === "load" && mine === profilesRequest)) clearRecipientError();
    } catch (error) {
      if (silent || mine !== profilesRequest || selection !== recipientRequest) return;
      showRecipientError("load", error, () => { void loadRecipients(); });
    } finally {
      if (silent) silentLoad = false;
      else if (mine === profilesRequest) {
        recipientRetryButton.disabled = false; recipientError.setAttribute("aria-busy", "false");
        if (selection === recipientRequest) restoreRecipientFocus(returnFocus);
      }
    }
  };
  const companionHead = chat.element.querySelector<HTMLElement>(".chat-head")!;
  panelHeads.set(chat, companionHead);
  const chatControls = el("div", { class: "chat-controls" }, companionHead);
  const shortChat = window.matchMedia("(max-width: 760px) and (max-height: 560px)");
  const optionsSummary = el("summary", { class: "chat-ico" }, icon("chevronDown", 14));
  const optionsBody = el("div", { class: "nest-chat-options-body" });
  const chatOptions = el("details", { class: "nest-chat-options" }, optionsSummary, optionsBody);
  const chatTitlebar = el("header", { class: "chat-titlebar" }, recentButton, chatTitleGroup, chatControls, memoryButton, chatOptions);
  let controlHead = companionHead;
  const headOrder = new WeakMap<HTMLElement, Node[]>();
  function closeChatOptions(returnFocus: boolean): void {
    chat.dismissMenus();
    chatOptions.open = false;
    if (returnFocus) optionsSummary.focus();
  }
  function restoreChatHeader(): void {
    const order = headOrder.get(controlHead);
    if (order) controlHead.replaceChildren(...order);
    // The short header moved the title into its menu: back beside the workspace bar.
    chatTitleGroup.prepend(chatTitle);
    chatTitlebar.replaceChildren(recentButton, chatTitleGroup, chatControls, memoryButton, chatOptions);
    optionsBody.replaceChildren();
  }
  function arrangeChatHeader(): void {
    const focused = document.activeElement as HTMLElement | null;
    const wasOpen = chatOptions.open;
    restoreChatHeader();
    chatTitlebar.classList.toggle("short-chat-header", shortChat.matches);
    chatOptions.hidden = !shortChat.matches;
    if (shortChat.matches) {
      const order = headOrder.get(controlHead) ?? [...controlHead.childNodes];
      headOrder.set(controlHead, order);
      // Move the actual controls; their drafts, owners and listeners stay intact.
      optionsBody.append(chatTitle, ...order.filter(node => node instanceof HTMLElement
        && node.matches(".place-box, .setup-box, .chat-new")), memoryButton);
      chatOptions.open = wasOpen || !!focused && optionsBody.contains(focused);
    } else chatOptions.open = false;
    if (focused === optionsSummary && !shortChat.matches) recentButton.focus({ preventScroll: true });
    else if (focused && chatTitlebar.contains(focused)) focused.focus({ preventScroll: true });
  }
  shortChat.addEventListener("change", arrangeChatHeader);
  chatTitlebar.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
    if (chat.dismissMenus(true)) { event.preventDefault(); event.stopPropagation(); return; }
    if (shortChat.matches && chatOptions.open) {
      closeChatOptions(true); event.preventDefault(); event.stopPropagation();
    }
  });
  optionsBody.addEventListener("click", event => {
    if ((event.target as Element | null)?.closest(".chat-new")) closeChatOptions(false);
  });
  document.addEventListener("pointerdown", event => {
    if (shortChat.matches && chatOptions.open && !chatOptions.contains(event.target as Node)) closeChatOptions(false);
  });
  const chatMain = el("div", { class: "nest-chat-main" }, chat.element);
  const chatPane = el(
    "div",
    { class: "nest-chat" },
    chatTitlebar,
    el(
      "div",
      { class: "nest-chat-body" },
      // After the conversation in the page, so the keyboard meets the composer first; drawn left.
      chatMain,
      recent.element,
      memoryPane,
    ),
    recipientError,
  );
  arrangeChatHeader();

  /** A specialist's chat from its bird or tag: its profile read first if it was not yet. */
  /** A specialist's settings: its chat, with the side panel open on Settings. */
  function manageProfile(id: string): void { void profiles.sync().then(() => openProfileChat(id)).then(() => { if (activeProfile?.id !== id) return; show("chat"); profilePanel.show(activeProfile, "settings"); setMemory(true); }); }
  async function openProfileChat(id: string): Promise<void> {
    if (!recipientProfiles.has(id)) await loadRecipients();
    const profile = recipientProfiles.get(id);
    if (profile) await selectRecipient(profile);
  }

  /** What the Nest last told the app its chat shows, so it is said once per change. */
  let toldShown = "";
  /** In view is seen: a specialist's run ending then is no news (S8-S9). */
  function tellShown(): void {
    const profile = activeProfile?.id ?? null;
    const inView = !!profile && tab === "chat" && !document.hidden;
    const said = JSON.stringify([profile, inView]);
    if (said === toldShown) return;
    toldShown = said;
    backend.specialistShown?.(profile, inView);
  }

  async function selectRecipient(profile: AgentProfile | null): Promise<boolean> {
    const mine = ++recipientRequest;
    const previous = chat;
    const returnFocus = recipientError.contains(document.activeElement);
    clearRecipientError();
    // The picker names the new recipient already: nothing typed meanwhile may go to the old one.
    roster.element.inert = true; previous.element.inert = true;
    try {
      if (!profile && !zecaOn) throw new Error(t("Zeca is off (Settings → Zeca)."));
      // A deleted specialist's draft has nowhere to go: its failure never keeps the user there.
      await previous.flushDraft().catch(e => { if (previous === companionChat || [...profilePanels.values()].includes(previous)) throw e; }); if (mine !== recipientRequest) return false;
      let next = companionChat;
      if (profile) {
        const selectedProfile = rememberProfile(profile);
        if (!backend.profileChat) throw new Error(t("Could not load {name}.", { name: t("Chat") }));
        const existing = profilePanels.get(selectedProfile.id);
        if (existing) next = existing;
        else {
          const identity = { github:selectedProfile.github, snapshots:selectedProfile.connector_snapshots, name: selectedProfile.title, builtIn: selectedProfile.built_in, revision: selectedProfile.revision, latestRevision: selectedProfile.revision, state: selectedProfile.state, providers: selectedProfile.providers, species: selectedProfile.species, look: selectedProfile.look };
          let panel: ChatPanel | undefined;
          const adapter = specialistBackend(backend.profileChat, selectedProfile, identity);
          adapter.setAccess = async access => { await backend.profileAccess?.(selectedProfile.id, access); selectedProfile.access = access; profiles.updateAccess(selectedProfile.id, access); };
          adapter.openSettings = () => manageProfile(selectedProfile.id);
          panel = new ChatPanel(adapter, () => { if (panel && chat === panel) chatChanged(); }, { window: "nest", render: renderFull, ...replyLinks, specialist: identity, workLog: chatWorkLog, onEditTask: taskId => profiles.openRoutines(taskId) });
          panel.setKeys(chatKeys);
          panel.setAccess(selectedProfile.access);
          profilePanels.set(selectedProfile.id, panel);
          panelHeads.set(panel, panel.element.querySelector<HTMLElement>(".chat-head")!);
          next = panel;
        }
        next.setAccess(selectedProfile.access);
        next.setProfileRevision(selectedProfile.revision);
        next.setProfileState(selectedProfile.state);
        next.setProfileGithub(selectedProfile.github);
        next.setProfileSnapshots(selectedProfile.connector_snapshots);
      }
      await next.restore();
      if (profile) next.setFolders(last?.sessions.flatMap(s => s.cwd ? [{cwd:s.cwd,project:s.project}] : []) ?? [], null);
      if (mine !== recipientRequest) return false;
      restoreChatHeader();
      previous.toggle(false);
      chat = next; activeProfile = profile;
      recent.clear(); showAll(false);
      chatTitle.textContent = t("New conversation");
      controlHead = panelHeads.get(chat)!;
      chatControls.replaceChildren(controlHead);
      chatMain.replaceChildren(chat.element);
      chat.element.querySelector(".log-box")?.prepend(chat.perchSlot);
      chat.perchSlot.append(portraitButton);
      workspace.element.hidden = !!profile; profilePanel.show(profile); if (!profile && !memoryPane.hidden) memory.refresh(); // one side panel: its tabs follow the chosen bird
      arrangeChatHeader();
      head.setZeca(zecaOn || !!profile);
      clearRecipientError();
      fillRecipients();
      show("chat");
      return true;
    } catch (error) {
      if (mine !== recipientRequest) return false;
      fillRecipients();
      showRecipientError("open", error, () => { void selectRecipient(profile); });
      return false;
    } finally {
      if (mine === recipientRequest) {
        roster.element.inert = false; previous.element.inert = false;
        restoreRecipientFocus(returnFocus);
      }
    }
  }

  /** Zeca's chat working in `folder`: a project's *Chat here*. */
  async function chatIn(folder: string): Promise<void> {
    if (!zecaOn) return;
    const selected = await selectRecipient(null);
    if (!selected || chat !== companionChat) return;
    show("chat");
    companionChat.workIn(folder);
  }

  async function workIn(repository: string, draft: string, given: string | null): Promise<void> {
    if (!zecaOn) return;
    const folder = given ?? await backend.folderFor?.(repository).catch(() => null) ?? null;
    if (folder) await chatIn(folder);
    else {
      const selected = await selectRecipient(null);
      if (!selected || chat !== companionChat) return;
      show("chat");
    }
    companionChat.draft(draft);
  }

  async function askCompanion(text: string): Promise<void> {
    const selected = await selectRecipient(null);
    if (selected && chat === companionChat && zecaOn) await companionChat.askZeca(text);
  }

  function setRecent(open: boolean, returnFocus = false): void {
    if (open && window.innerWidth <= 1100) setMemory(false);
    if (wide.matches) chatPane.classList.toggle("no-recent", !open);
    else {
      chatPane.classList.toggle("recent-open", open);
      if (open) chat.cancelVoice();
    }
    recentButton.setAttribute("aria-pressed", String(open));
    if (open) {
      if (recent.element.classList.contains("all")) { recent.refresh(); recent.element.querySelector<HTMLInputElement>(".nest-recent-search")?.focus(); }
      else { roster.refresh(); roster.focus(); }
    } else if (returnFocus) recentButton.focus();
    if (mounted) paintPortrait();
  }

  let lastRecord: Sub = "history";
  const subButtons = NAV.map((id) => {
    const b = el("button", { class: "nest-sub", onclick: () => showSub(id === "records" ? lastRecord : id) });
    b.dataset.sub = id;
    return b;
  });
  const recordButtons = RECORDS.map((id) => {
    const b = el("button", { onclick: () => showSub(id) });
    b.dataset.record = id;
    return b;
  });
  const recordSwitch = el("div", { class: "segmented records-switch" }, ...recordButtons);
  recordSwitch.setAttribute("role", "group");
  recordSwitch.hidden = true;
  const part = (id: Sub) => {
    const p = el(
      "div",
      { class: `nest-part nest-${id}-part` },
      parts[id].element,
    );
    p.hidden = true;
    return p;
  };
  const subPanes: Record<Sub, HTMLElement> = {
    week: part("week"),
    "dictation-statistics": part("dictation-statistics"),
    projects: part("projects"),
    history: part("history"),
    cost: part("cost"),
    plans: part("plans"),
    traces: part("traces"),
    audit: part("audit"),
  };
  const activityPane = el(
    "div",
    { class: "nest-activity" },
    el("nav", { class: "nest-subs" }, ...subButtons),
    recordSwitch,
    ...SUBS.map((id) => subPanes[id]),
  );

  // True while the Specialists tab shows: the Flock's live keys and need strip read it.
  const profiles = createProfiles(() => backend.profiles?.() ?? Promise.reject(), backend.profileSave, backend.profileAccess, async (profile, draft) => {
    if (!await selectRecipient(profile)) throw new Error(recipientError.textContent ?? t("Could not load {name}.", { name: t("Chat") })); if (draft) chat.draft(draft);
  }, profile => {
    profile = rememberProfile(profile);
    profilePanels.get(profile.id)?.setAccess(profile.access);
    profilePanels.get(profile.id)?.setProfileRevision(profile.revision);
    profilePanels.get(profile.id)?.setProfileState(profile.state);
    profilePanels.get(profile.id)?.setProfileGithub(profile.github);
    profilePanels.get(profile.id)?.setProfileSnapshots(profile.connector_snapshots);
    if (activeProfile?.id === profile.id) { activeProfile = profile; profilePanel.show(profile); }
    fillRecipients();
  }, backend.profileState, backend.profileGithub, backend.profileSnapshot, backend.routines ? {
    ...backend.routines, openSettings: () => backend.settings("tasks"),
    openConversation: async (profileId, convId) => { if (profileId === "zeca") { await selectRecipient(null); show("chat"); } else await openProfileChat(profileId); chat.openConversation(convId); },
  } : undefined, backend.profileCheck, backend.skillLibrary, backend.profileDelete); profiles.routinesChanged(); // no page of its own reads the count now
  const zecaCard = createZecaCard({ setOn: on => backend.setZeca(on), dress: next => backend.dressZeca(next), memory: () => open("memory"),
    chat: () => { void selectRecipient(null).then(() => show("chat")); }, settings: () => backend.settings("zeca") }); profiles.link(zecaCard, s => { backend.flock.focus(s); show("flock"); });
  const panes: Record<Tab, HTMLElement> = {
    flock: el("div", { class: "nest-pane nest-flock-pane" }, flock.element),
    chat: chatPane,
    activity: activityPane,
    dictation: el("div", { class: "nest-pane nest-dictation-pane" }, dictationArea.element),
    connections: el("div", { class: "nest-pane nest-connections-pane" }, connections.element),
  };
  for (const id of TABS) {
    panes[id].id = `nest-pane-${id}`;
    panes[id].setAttribute("role", "tabpanel");
    panes[id].setAttribute("aria-labelledby", `nest-tab-${id}`);
  }
  const head = createNestHead({
    tab: (id) => chooseTab(id),
    gear: () => guardLeave(() => backend.settings()),
    size: (s) => { if (s === "mini" || s === "quick") guardLeave(() => backend.size(s, currentPlace())); else backend.size(s, currentPlace()); },
    search: () => openPalette(),
    sound: backend.sound,
    media: backend.media,
    endDnd: backend.endDnd,
  });
  let zecaOn = zeca;
  /** The session in front, whose terminal the footer opens. */
  const front = () => {
    const f = last?.focus;
    return f ? last?.sessions.find((s) => sameSession(s, f)) : undefined;
  };
  const foot = createNestFoot({
    zeca: (on) => backend.setZeca(on),
    look: () => guardLeave(backend.look),
    terminal: () => {
      const s = front();
      if (s) backend.flock.jump(s);
    },
    island: () => guardLeave(backend.island),
  });
  let full = startFull;

  let tab: Tab = "flock";
  let last: ViewModel | null = null;
  let sub: Sub = "week";
  const currentPlace = () => tab === "activity" ? sub : tab === "dictation" ? `dictation-${dictationArea.current()}` : tab;
  /** Unsaved work in the tab shown asks first: a meeting's text, a specialist's draft. */
  const guardLeave = (proceed: () => void) => tab === "dictation" ? dictationArea.beforeLeave(proceed) : proceed();
  const portraitSpace = window.matchMedia("(min-height: 561px)");
  const portraitNarrow = window.matchMedia("(max-width: 600px)");
  function paintPortrait(): void {
    const voice = tab === "dictation" ? dictationArea.character() : null;
    dictationArea.perch.hidden = !voice || !zecaOn;
    const welcome = tab === "flock" && zecaOn ? flock.element.querySelector<HTMLElement>(".flock-welcome:not([hidden]) .flock-welcome-perch") : null;
    const destination = voice?.element ?? welcome ?? portraitButton.querySelector(".perch")!;
    // Only the visible conversation owns this canvas; voice feedback never opens another surface.
    if (portrait.canvas.parentElement !== destination) destination.append(portrait.canvas);
    const available = voice ? zecaOn : zecaOn || !!activeProfile;
    const name = voice ? "Zeca" : chat.recipientName();
    portraitButton.setAttribute("aria-label", t("Greet {name}", { name }));
    portraitButton.title = t("Greet {name}", { name });
    portrait.setActive(available && !document.hidden && !last?.locked
      && root.isConnected && portraitSpace.matches && (!!voice || !!welcome || tab === "chat"
        && !(portraitNarrow.matches && !memoryPane.hidden)
        && (wide.matches || !chatPane.classList.contains("recent-open"))));
    portrait.update([], null, available ? { clip: voice?.clip ?? chat.clip(Clock.now()), agent: voice ? "other" : chat.agent(), immediate: !!voice, set: voice ? undefined : chat.specialistAppearance() ?? undefined } : null);
  }
  portraitSpace.addEventListener("change", paintPortrait);
  portraitNarrow.addEventListener("change", paintPortrait);
  let navigationReady = false;
  let placeSaved: Promise<void> = Promise.resolve();
  const rememberPlace = () => {
    if (!navigationReady) return;
    const place = currentPlace();
    placeSaved = placeSaved.catch(() => {}).then(() => backend.savePlace?.(place));
    void placeSaved.catch(() => {});
  };

  // A narrower window can push the selected part out of the strip: bring it back.
  window.addEventListener("resize", () => subButtons.find((b) => b.dataset.sub === sub)?.scrollIntoView({ block: "nearest", inline: "nearest" }));
  function showSub(id: Sub): void {
    sub = id;
    for (const s of SUBS) subPanes[s].hidden = s !== id;
    const inRecords = RECORDS.includes(id);
    if (inRecords) lastRecord = id;
    recordSwitch.hidden = !inRecords;
    for (const b of recordButtons) {
      const on = b.dataset.record === id;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    }
    subButtons.forEach((b) => {
      const selected = b.dataset.sub === id || (b.dataset.sub === "records" && inRecords);
      b.classList.toggle("on", selected);
      b.setAttribute("aria-pressed", String(selected));
      if (selected) b.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    parts[id].refresh();
    rememberPlace();
  }
  function chooseTab(id: Tab): void {
    if (id === "dictation" && backend.openDictation) backend.openDictation();
    else show(id);
  }
  function show(id: Tab, confirmed = false): void {
    if (!confirmed && tab !== id) { guardLeave(() => show(id, true)); return; }
    if (id === "chat" && !zecaOn && !activeProfile) id = "flock";
    tab = id;
    if (id !== "chat") closeChatOptions(false);
    if (id !== "activity") rememberPlace();
    for (const k of TABS) panes[k].hidden = k !== id;
    head.set(id);
    paintNeeds();
    // The habitat draws only while it is in sight.
    flock.setActive(id === "flock" && !document.hidden && !last?.locked);
    if (id === "activity") showSub(sub);
    if (id === "connections") connections.refresh();
    dictationArea.setActive(id === "dictation" && !last?.locked);
    if (id === "dictation") dictationArea.refresh();
    if (id === "chat") {
      chat.toggle(true);
      refreshRecent();
    } else chat.toggle(false);
    paintPortrait();
    tellShown();
  }
  const relabel = () => {
    recipientRetryButton.textContent = t("Try again");
    recipientErrorSummary.textContent = t("Technical details");
    optionsSummary.title = t("Conversation options");
    optionsSummary.setAttribute("aria-label", t("Conversation options"));
    optionsBody.setAttribute("aria-label", t("Conversation options"));
    optionsBody.setAttribute("role", "region");
    if (recipientErrorKind) recipientErrorMessage.textContent = recipientFailureMessage(recipientErrorKind);
    profiles.relabel();
    zecaCard.relabel();
    const subWords: Record<Nav, string> = {
      week: t("Week"),
      "dictation-statistics": t("Dictation"),
      projects: t("By project"),
      cost: t("Cost"),
      plans: t("Plans"),
      records: t("Log"),
    };
    for (const b of subButtons) b.textContent = subWords[b.dataset.sub as Nav];
    const recordWords: Record<string, string> = { history: t("Agents"), traces: t("Zeca"), audit: t("Answers and changes") };
    for (const b of recordButtons) b.textContent = recordWords[b.dataset.record!]!;
    recordSwitch.setAttribute("aria-label", t("Log"));
    memoryButton.title = t("Side panel");
    memoryButton.setAttribute("aria-label", t("Side panel"));
    memoryLabel.textContent = t("Side panel");
    openIn?.relabel();
    workspaceBar?.relabel();
    memoryBack.textContent = t("Back to Chat");
    recentButton.title = t("Specialists and conversations");
    recentButton.setAttribute("aria-label", t("Specialists and conversations"));
    memoryPanel.relabel(); recentPanel.relabel(); workspace.relabel(); profilePanel.relabel();
    foot.relabel();
    head.relabel();
    companionChat.relabel();
    for (const panel of profilePanels.values()) panel.relabel();
    fillRecipients();
    // What the tabs drew is in the old language too.
    if (last) flock.update(last);
    connections.redraw();
    dictationArea.relabel();
    if (tab === "activity") parts[sub].refresh();
    refreshRecent();
    paintPortrait();
  };
  /** The Labs that are on: the palette offers a Settings page behind one only then. */
  let labs: Record<string, boolean> = {};
  const setZeca = (on: boolean) => {
    zecaOn = on;
    companionChat.setEnabled(on);
    head.setZeca(on || !!activeProfile);
    fillRecipients();
    foot.setZeca(on);
    flock.setZeca(on);
    zecaCard.setOn(on);
    paintPortrait();
    relabel();
    if (!on && tab === "chat" && !activeProfile) show("flock");
  };

  // Over every tab but the Flock (which shows them on the wire), who needs you: a tag each, as the
  // prototype draws it; a click puts that session in front on the Flock, where its card waits.
  const needStrip = el("div", { class: "need-strip nest-need" });
  const paintNeeds = () => {
    // Drawn on every view: the tag that had the focus gets it back.
    const had = needStrip.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : null;
    const wanting = tab === "flock" ? [] : (last?.sessions ?? []).filter((s) => !s.skipped && (needsYou(s) || s.status === "failed" || s.attention === "failed"));
    needStrip.hidden = !wanting.length;
    needStrip.setAttribute("aria-label", wanting.length === 1 ? t("1 session needs you") : t("{n} sessions need you", { n: wanting.length }));
    needStrip.replaceChildren(
      ...wanting.map((s: SessionView) => {
        const failed = s.status === "failed" || s.attention === "failed";
        const b = el(
          "button",
          {
            class: `need-tag${failed ? " failed" : ""}`,
            onclick: () => {
              if (s.specialist) return void openProfileChat(s.specialist.profile);
              backend.flock.focus(s);
              chooseTab("flock");
            },
          },
          icon(failed ? "close" : "warning", 12, 2.2),
          el("span", { text: sessionName(s) }),
        );
        b.dataset.key = sessionKey(s);
        b.title = [sessionName(s), statusText(s)].join(" · ");
        const skip = s.request ? skipButton(s.request, backend.flock.skip, t("Skip {project} for now", { project: sessionName(s) })) : null;
        if (skip) skip.dataset.key = b.dataset.key;
        return el("span", { class: "need-chip" }, b, skip);
      }),
      ...(wanting.filter(s => s.request).length > 1 ? [(() => {
        const all = el("button", { class: "needs-skip-all", text: t("Skip all"), onclick: () => wanting.forEach(s => s.request && backend.flock.skip(s.request)) });
        all.dataset.key = "skip-all";
        return all;
      })()] : []),
    );
    if (had) (needStrip.querySelector<HTMLElement>(`[data-key="${CSS.escape(had)}"]`)
      ?? needStrip.querySelector<HTMLElement>(".need-tag") ?? root.querySelector<HTMLElement>(".suite-tab.on"))?.focus();
  };
  root.append(
    ...head.elements,
    needStrip,
    ...TABS.map((id) => panes[id]),
    foot.element,
  );
  mounted = true;
  setZeca(zeca);
  show("flock");
  navigationReady = true;

  // Hidden (minimized, covered) or locked, nobody is looking: the habitat rests.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) chat.cancelVoice();
    dictationArea.visible(!document.hidden);
    flock.setActive(tab === "flock" && !document.hidden && !last?.locked);
    paintPortrait();
    tellShown();
  });
  let waiting: number | null = null; onFigureReady(() => { zecaCard.relabel(); paintPortrait(); roster.redraw(); }); onCastsChanged(() => { zecaCard.relabel(); paintPortrait(); roster.redraw(); if (last) view(last); }); // a sheet arrived; a pack's cast joined
  const view = (v: ViewModel) => {
    dictationArea.commandTargetsChanged(v.sessions);
    last = v;
    for (const panel of profilePanels.values()) panel.setFolders(v.sessions.flatMap(s => s.cwd ? [{cwd:s.cwd,project:s.project}] : []), null);
    dictationArea.setActive(tab === "dictation" && !v.locked);
    if (v.locked) chat.cancelVoice();
    void loadUserCasts(); if ((v.look ?? null) !== zecaLook() || v.cast !== castNow()) { setZecaLook(v.look ?? null); setCast(v.cast); zecaCard.relabel(); roster.refresh(); }
    paintPortrait();
    head.setDnd(!!v.dnd);
    head.setCounts({
      sessions: v.sessions.length,
      needs: v.sessions.filter(needsYou).length,
      connections: (v.boards ?? []).reduce((n, b) => n + b.rows.filter((r) => r.group !== "releases").length, 0),
    });
    const f = front();
    foot.setTerminal(!!f && f.raise !== false);
    flock.setActive(tab === "flock" && !document.hidden && !v.locked);
    flock.update(v);
    if (mounted) paintPortrait();
    connections.update(v); profiles.updateSessions(v.sessions); profilePanel.refresh();
    paintNeeds();
    // A moving flock may move By project; it reads the repositories, so not on every view.
    if (tab !== "activity" || sub !== "projects" || waiting !== null) return;
    waiting = window.setTimeout(() => {
      waiting = null;
      if (tab === "activity" && sub === "projects") parts.projects.refresh();
    }, ROOSTS_EVERY_MS);
  };
  const memoryChanged = () => {
    if (!memoryPane.hidden) memory.refresh();
  };
  const spendChanged = () => {
    // A run's spend or answers may have changed what an open record shows.
    if (tab === "activity" && sub !== "week" && sub !== "projects")
      parts[sub].refresh();
  };
  const open = (id: string) => {
    // Saved before Specialists had its tab, a place under the Flock opens there.
    if (id === "flock-routines") { profiles.openRoutines(); return; }
    if (id.startsWith("flock-routine:")) { const tid = Number(id.slice(14)); if (Number.isInteger(tid) && tid > 0) profiles.openRoutines(tid); else profiles.openRoutines(); return; }
    // Specialists had a tab of their own; they live in the Chat now.
    if (id === "flock-profiles" || id === "specialists") { profiles.closeRoutines(); show("chat"); if (activeProfile) manageProfile(activeProfile.id); return; }
    if (id === "memory") {
      if (zecaOn) { void selectRecipient(null).then(() => setMemory(true)); }
      return;
    }
    if (id.startsWith("connection:")) {
      const parts = id.split(":");
      if (parts.length === 3) {
        try {
          show("connections");
          connections.select(decodeURIComponent(parts[1]!), decodeURIComponent(parts[2]!));
        } catch { /* An invalid navigation link changes no connection. */ }
      }
      return;
    }
    const workPage = DICTATION_WORK_PAGES.find(p => id === `dictation-${p}`);
    if (workPage) { dictationArea.select(workPage); show("dictation"); return; }
    if ((TABS as string[]).includes(id)) return show(id as Tab);
    if ((SUBS as string[]).includes(id)) {
      sub = id as Sub;
      show("activity");
    }
  };
  // Ctrl+K: the palette, over the tab (it never answers a card: a waiting session leads to its card).
  const palette = createPalette(() => (paletteHost.hidden = true));
  const paletteHost = el("div", { class: "palette-host" }, palette.element);
  paletteHost.hidden = true;
  paletteHost.addEventListener("click", (e) => {
    if (e.target === paletteHost) paletteHost.hidden = true;
  });
  root.append(paletteHost);
  function openPalette(): void {
    paletteHost.hidden = false;
    const items = (conversations: { id: number; title: string; label: string }[] = []) => paletteItems({
      sessions: last?.sessions ?? [],
      focus: backend.flock.focus,
      review: backend.flock.review,
      command: zecaOn
        ? (text) => {
            void askCompanion(text);
          }
        : null,
      tab: id => { if (id === "dictation") chooseTab("dictation"); else open(id); },
      conversations,
      open: id => { chooseTab("chat"); chat.openConversation(id); },
      fresh: () => { chooseTab("chat"); chat.newConversation(); },
      settings: page => backend.settings(page),
      labs,
      theme: backend.setTheme ? { set: backend.setTheme, current: currentTheme() } : undefined,
    });
    palette.open(items());
    // The saved conversations come a moment later; what was typed stays.
    if (zecaOn) void chat.conversations().then(list => { if (!paletteHost.hidden) palette.update(items(list)); }, () => {});
  }
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !e.isComposing && !e.defaultPrevented && tab === "chat" && chat.cancelVoice()) { e.preventDefault(); return; }
    if (e.key === "Escape" && !e.isComposing && !e.defaultPrevented && paletteHost.hidden && tab === "chat" && !wide.matches && chatPane.classList.contains("recent-open")) { e.preventDefault(); setRecent(false, true); return; }
    const targetEl = e.target as Element | null;
    const typing = Boolean(targetEl?.closest?.("input, textarea, select, [contenteditable]"));
    if (e.isComposing || e.defaultPrevented) return;
    if (e.key === "Escape" && !paletteHost.hidden) { e.preventDefault(); paletteHost.hidden = true; return; }
    if (e.key === "Escape" && !typing && tab === "chat" && !memoryPane.hidden && matchMedia("(max-width: 600px)").matches) { e.preventDefault(); setMemory(false, true); return; }
    const scCtx: ShortcutContext = {
      composerFocus: Boolean(targetEl?.closest?.(".composer textarea")), turnRunning: chat.isBusy(),
      modalOpen: !paletteHost.hidden || Boolean(document.querySelector(".settings-scrim:not([hidden])")), inputFocus: typing,
      cardPending: tab === "chat" ? chat.hasWaitingApproval() : tab === "flock" && (last?.sessions ?? []).some((s) => Boolean(s.request)),
      chatTab: tab === "chat", flockTab: tab === "flock", zecaOn, full, sidePanelOpen: !memoryPane.hidden,
    };
    const matched = matchNestShortcut(e, scCtx);
    if (matched) {
      e.preventDefault();
      if (matched.id === "palette") openPalette();
      else if (matched.id === "new-chat") { chooseTab("chat"); chat.newConversation(); }
      else if (matched.id === "toggle-recent") recentButton.click();
      else if (matched.id === "toggle-changes") { workspace.show("changes"); setMemory(memoryPane.hasAttribute("hidden")); }
      else if (matched.id === "focus-composer") chat.element.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus();
      else if (matched.id === "send-steer") chat.element.querySelector<HTMLButtonElement>(".composer .send")?.click();
      else if (matched.id === "answer-allow") { if (tab === "chat") chat.answerWaiting(true); else if (tab === "flock") flock.shortcut(true); }
      else if (matched.id === "answer-deny") { if (tab === "chat") chat.answerWaiting(false); else if (tab === "flock") flock.shortcut(false); }
      else if (matched.id === "exit-full") backend.size("room", currentPlace());
      else if (matched.id === "toggle-plan") chat.togglePlanMode();
      else if (matched.id === "prev-chat" || matched.id === "next-chat") void stepConversation(chat, matched.id === "next-chat" ? 1 : -1);
      return;
    }
    if (typing) return;
    if (tab === "flock" && paletteHost.hidden && !last?.locked && handleOptionHotkey(e, flock.element)) return;
    const pick = tabByKey(e, zecaOn || !!activeProfile);
    if (pick) { e.preventDefault(); chooseTab(pick); }
  });
  const setFull = (on: boolean) => {
    full = on;
    root.classList.toggle("full", on);
    head.setFull(on);
    flock.setFull(on);
  };
  setFull(startFull);
  return {
    beforeLeave: (proceed: () => void) => guardLeave(proceed),
    flushState: async () => {
      chat.cancelVoice();
      await chat.flushDraft();
      await connections.flush();
      await flock.flush();
      await Promise.all([parts.projects.flush?.(), parts.history.flush?.(), parts.audit.flush?.()]);
      rememberPlace();
      await placeSaved;
    },
    chat: companionChat,
    view,
    relabel,
    memoryChanged,
    chatTitled: () => { refreshTitle(); if (tab === "chat") recent.refresh(); },
    chatBehind: () => { if (tab === "chat") recent.refresh(); },
    dictationChanged: (erased = false) => {
      if (erased) dictationArea.invalidate();
      if (tab === "dictation") dictationArea.refresh();
      if (tab === "activity" && (sub === "dictation-statistics" || sub === "week")) parts[sub].refresh();
    },
    commandContextChanged: dictationArea.commandContextChanged,
    meetingsErased: dictationArea.meetingsErased,
    spendChanged,
    setZeca, setLabs: (on: Record<string, boolean>) => { labs = on; profiles.labsChanged(on); },
    routinesChanged: () => profiles.routinesChanged(), open, current: currentPlace,
    setFull, setSound: head.setSound, setMedia: head.setMedia,
    setSpecies: (id) => { setZecaSpecies(id); foot.setSpecies(id); zecaCard.relabel(); paintPortrait(); },
    usageChanged: () => { flock.usageChanged(); if (tab === "activity" && (sub === "cost" || sub === "plans")) parts[sub].refresh(); },
    setKeys: (k) => { chatKeys = k; companionChat.setKeys(k); for (const p of profilePanels.values()) p.setKeys(k); flock.setKeys(k); dictationArea.setKeys(k); },
    setWorkLog: (mode: import("../../bridge").ChatWorkLog) => { chatWorkLog = mode; companionChat.setWorkLog(mode); for (const p of profilePanels.values()) p.setWorkLog(mode); },
    shortcut: (id) => {
      if (id === "talk-cancel") {
        chat.cancelVoice();
        return;
      }
      if (id !== "allow" && id !== "deny") return;
      const allow = id === "allow";
      if (tab === "chat") chat.answerWaiting(allow);
      else if (tab === "flock") flock.shortcut(allow);
    },
    profileStateChanged: (id, state) => {
      const profile = recipientProfiles.get(id);
      if (profile && state.version >= (profile.state?.version ?? 0)) {
        profile.state = state;
        if (activeProfile?.id === id) activeProfile = profile;
        profilePanels.get(id)?.setProfileState(state);
        profiles.updateState(id, state); fillRecipients();
      }
    },
    receiveSpecialistChat: (profile, delta) => profilePanels.get(profile)?.receive(delta),
    syncSpecialistChat: (profile, sync) => profilePanels.get(profile)?.sync(sync),
  };
}
