import { connectQuestions } from "../../question-bridge";
import { dictationStatus } from "../../island/dictation";
import { applyTheme, DEFAULT_THEME } from "../../theme";
import { watchChatTextSize } from "../../chat/text-size";
// The Nest: the Panel and Full sizes (ADR 0006), a window built when opened and gone when closed
// (ADR 0006, D6). It opens with Zeca off too, without its Chat. Its Chat is the island's
// conversation in full Markdown: the same chat, so a message sent in either shows in both. Its
// cards, and the flock's, are answered here while the user is in it (ADR 0006).
import { Bridge } from "../../bridge";
import { DiffBridge } from "../../diff-bridge";
import { isLocal, machineLabel } from "../../session-key";
import { serverFailure } from "../../machine-errors";
import { setLang, t } from "../../i18n";
import { el } from "../../dom";
import { savedTransition } from "./close";
import { createNest } from "./render";
import { restoreNavigation } from "./navigation";
import { shownKeys } from "../../island/views";
import { moltSeason, setMolt } from "../../character/director";
import { followClock, onDayPart } from "../../island/daypart";

let asked = location.hash.slice(1);
watchChatTextSize();
let navigationRevision = 0;
let navigationReady = false;
const dictation = dictationStatus(true);
Bridge.onDictationOverlayReady(dictation.relocated);
const nest = createNest(
  document.getElementById("nest")!,
  {
    chat: {
      draft: Bridge.chatDraft,
      current: Bridge.chatCurrent,
      saveDraft: Bridge.chatDraftSet,
    takeQueued: (generation) => Bridge.chatTakeQueued(generation),
      prepareZeca: Bridge.chatPrepareZeca,
      send: (text, files, folder, mentions, generation, planMode) => Bridge.chatSend(text, files, folder, mentions, generation, planMode),
      savePlan: Bridge.chatSavePlan,
      decide: (id, answer) => void Bridge.chatDecide(id, answer),
      stop: () => void Bridge.chatStop(),
      steer: (text: string, generation?: number) => Bridge.chatSteer(text, generation ?? 0),
      reset: (provider, generation) => Bridge.chatReset(provider, generation),
      keyboard: () => {},
      models: (provider, folder) => Bridge.chatModels(provider, folder),
      pick: (folder) => Bridge.chatPick(folder),
      projectEngine: (folder) => Bridge.chatProjectDefaults(folder).then(d => d.engine),
      resumeState: () => Bridge.chatResumeState(),
      resumeWait: () => Bridge.chatResumeWait(),
      resumeCancel: () => Bridge.chatResumeCancel(),
      setPick: (folder, provider, pick) =>
        Bridge.setChatPick(folder, provider, pick),
      conversations: () => Bridge.chatConversations(),
      open: (id, generation) => Bridge.chatOpen(id, generation),
      rename: (id, title) => Bridge.chatRename(id, title),
      remove: (id) => Bridge.chatDelete(id),
      mark: (id, pinned, archived) => Bridge.chatMark(id, pinned, archived),
      memory: (text, folder, generation) => Bridge.memoryCommand(text, folder, generation),
      handoff: (text, folder, generation) => Bridge.continueCommand(text, folder, generation),
      setAccess: (access) => Bridge.setChatAccess(access),
      openSettings: () => void Bridge.openSettings("chat"),
    setNative: (on) => Bridge.setNativeChat(on),
    switchEngine: (provider, generation) => Bridge.chatSwitchEngine(provider, generation),
    fork: (keep, generation) => Bridge.chatFork(keep, generation),
    continueNew: (generation) => Bridge.chatContinue(generation),
    checkpoints: () => Bridge.chatCheckpoints({ kind: "zeca" }),
    rewindPreview: (keepTurns, undo) => Bridge.chatRewindPreview({ kind: "zeca" }, keepTurns, undo),
    rewind: (keepTurns, restoreFiles, seenMark, generation, undo) => Bridge.chatRewind({ kind: "zeca" }, keepTurns, restoreFiles, seenMark, generation, undo),
    btw: (question, folder, generation) => Bridge.chatBtw({ kind: "zeca" }, question, folder, generation),
    btwFork: (question, answer, folder, generation) => Bridge.chatBtwFork({ kind: "zeca" }, question, answer, folder, generation),
    signIn: (provider, folder) => Bridge.chatSignIn(provider, folder),
    paths: (folder, query) => Bridge.chatPaths(folder, query),
    paste: (name, bytes) => Bridge.chatPaste(name, bytes),
    reply: (id, text) => Bridge.chatReply(id, text),
    pickFolder: (title) => Bridge.chatPickFolder(title),
    checkFolder: (path) => Bridge.chatCheckFolder(path),
    recentFolders: () => Bridge.chatRecentFolders(),
    worktreePlan: (folder) => Bridge.chatWorktreePlan(folder),
    worktreeAdd: (folder, path, branch) => Bridge.chatWorktreeAdd(folder, path, branch),
    skills: (folder) => Bridge.chatSkills(folder),
      engines: (folder) => Bridge.chatEngines(folder),
      openFlock: () => void changeSize(async () => nest.open("flock")),
      pickFiles: (title) => Bridge.chatPickFiles(title),
      voice: {
        start: (tap, generation) => Bridge.voiceStart(tap, generation),
        stop: () => Bridge.voiceStop(),
        cancel: () => void Bridge.voiceCancel(),
      },
    },
    workspace: { read: Bridge.chatWorkspace, worktrees: Bridge.chatWorktrees },
    openIn: { found: Bridge.editorsFound, open: Bridge.openIn },
    folderFor: Bridge.chatFolderFor,
    searchChats: Bridge.chatSearch,
    removeWorktree: Bridge.chatWorktreeRemove,
    chatProjects: {
      read: Bridge.chatProjects,
      mark: (root, change) => Bridge.chatProjectMark(root, change.pinned ?? null, change.archived ?? null),
    },
    folderDiff: {
      read: Bridge.chatFolderDiff,
      commit: Bridge.chatCommit,
      branch: Bridge.chatBranchDiff,
      commits: DiffBridge.workspaceCommits,
      diffV2: DiffBridge.workspaceDiffV2,
      ship: {
        isDefaultBranch: DiffBridge.workspaceDefaultBranch,
        createBranch: DiffBridge.workspaceCreateBranch,
        push: Bridge.chatPush,
        proposePr: (act) => Bridge.githubPrPropose(act),
        confirmPr: Bridge.githubIssueConfirm,
        cancelPr: Bridge.githubIssueCancel,
        openPr: Bridge.githubIssueOpen,
        githubSignedIn: () => Bridge.connectorsStatus().then((list) => list.some((c) => c.id === "github" && c.enabled && !c.error)),
      },
    },
    projectNotes: { read: Bridge.chatProjectInstructions, write: Bridge.setChatProjectInstructions },
    projectDefaults: { read: Bridge.chatProjectDefaults, write: Bridge.setChatProjectDefaults },
    projectActions: { read: Bridge.chatProjectActions, write: Bridge.setChatProjectActions, run: Bridge.chatProjectActionRun, proposed: Bridge.chatProjectActionsFile },
    retitle: Bridge.chatRetitle,
    usageLocal: Bridge.usageLocal,
    openPlanPage: Bridge.openPlanPage,
    usageReadNow: Bridge.usageReadNow,
    useReset: Bridge.planUseReset,
    forge: {
      branch: Bridge.githubBranchState,
      propose: (act) => Bridge.githubPrPropose(act),
      confirm: Bridge.githubIssueConfirm,
      cancel: Bridge.githubIssueCancel,
      open: Bridge.githubIssueOpen,
      connections: () => nest.open("connections"),
      push: (folder, branch) => Bridge.chatPush(folder, branch),
    },
    roosts: {
      query: Bridge.projectQuery,
      load: () => Bridge.roosts(),
      preview: (key) => Bridge.roostSharePreview(key),
      apply: (key, file, fingerprint) =>
        Bridge.roostShareApply(key, file, fingerprint),
      open: (item) => void Bridge.boardOpen("github", item),
      week: () => Bridge.activity(null).then((a) => a.week),
      focus: (kind, id, machine) => {
        void Bridge.sessionFocus({ agent: kind, id, machine: machine ?? undefined });
        nest.open("flock");
      },
      preferences: () => void Bridge.openSettings("projects"),
    },
    memory: {
      load: () => Bridge.memoryView(),
      decide: (id, accept) => Bridge.memoryDecide(id, accept),
      undo: (id) => Bridge.memoryUndo(id),
    },
    dictation: {
      commandCheck: Bridge.commandCheck,
      commandReadiness: () => Bridge.commandReadiness(),
      conversation: { options: Bridge.voiceConversationOptions, routes: Bridge.voiceConversationRoutes, start: Bridge.voiceConversationStart, status: Bridge.voiceConversationStatus, control: Bridge.voiceConversationControl, copy: text => navigator.clipboard.writeText(text) },
      meetings: {
        archive: { save: Bridge.meetingSave, list: Bridge.meetingArchiveList, read: Bridge.meetingArchiveRead,
          remove: Bridge.meetingArchiveDelete, rename: Bridge.meetingArchiveRename, export: Bridge.meetingArchiveExport },
        status: Bridge.meetingStatus, transcript: Bridge.meetingTranscript, prepare: Bridge.meetingPrepare, begin: Bridge.meetingBegin,
        end: Bridge.meetingEnd, recover: Bridge.meetingRecover,
        summary: { settings: Bridge.appSettings, providers: Bridge.apiProviders, status: Bridge.meetingSummaryStatus,
          begin: Bridge.meetingSummaryBegin, cancel: Bridge.meetingSummaryCancel },
      },
      statistics: Bridge.dictationStatistics,
      load: Bridge.dictationHistory, remove: Bridge.dictationDelete,
      voiceInstalled: () => Bridge.voiceStatus().then((s) => s.models.some((m) => m.installed)),
      clear: Bridge.dictationClear, again: Bridge.dictationPasteAgain,
      words: Bridge.dictationWords, change: Bridge.changeDictationWords, trySentence: Bridge.dictationTry,
    },
    spend: () => Bridge.spendToday(),
    records: {
      query: Bridge.recordQuery,
      history: () => Bridge.nestHistory(),
      usage: () => Bridge.nestUsage(),
      traces: () => Bridge.nestTraces(),
      audit: () => Bridge.nestAudit(),
      rules: () => void Bridge.openSettings("approvals"),
    },
    week: {
      activity: (monday) => Bridge.activity(monday),
      github: () => Bridge.githubCalendar(),
      saveImage: (name, png) => Bridge.saveRecapImage(name, png),
      settings: () => void Bridge.openSettings("activity"),
      connectors: () => void Bridge.openSettings("connectors"),
    },
    profiles: Bridge.agentProfiles,
    profileSave: Bridge.agentProfileSave,
    profileState: Bridge.agentProfileStateSet,
    profileAccess: Bridge.setSpecialistChatAccess,
    profileGithub: Bridge.setSpecialistGithub,
    profileSnapshot: Bridge.setSpecialistSnapshot,
    routines: {
      list: Bridge.routinesList,
      add: Bridge.routineAdd,
      update: Bridge.routineUpdate,
      enable: Bridge.routineEnable,
      runNow: Bridge.routineRunNow,
      remove: Bridge.routineDelete,
      runs: Bridge.routineRuns,
      fullAccessPreview: Bridge.routineFullAccessPreview,
      fullAccessApply: Bridge.routineFullAccessApply,
    },
    profileChat: {
      current: Bridge.specialistChatCurrent,
      choice: Bridge.specialistChatChoiceSet,
      pickFiles: Bridge.specialistChatPickFiles,
      saveDraft: Bridge.specialistChatDraftSet,
      rename: Bridge.specialistChatRename,
      remove: Bridge.specialistChatDelete,
      conversations: Bridge.specialistChatConversations,
      send: Bridge.specialistChatSend,
      savePlan: Bridge.chatSavePlan,
      open: Bridge.specialistChatOpen,
      reset: Bridge.specialistChatReset,
      stop: Bridge.specialistChatStop,
      steer: Bridge.specialistChatSteer,
      decide: Bridge.specialistChatDecide,
      reply: Bridge.specialistChatReply,
      checkpoints: (profile) => Bridge.chatCheckpoints({ kind: "specialist", profile }),
      rewindPreview: (profile, keepTurns, undo) => Bridge.chatRewindPreview({ kind: "specialist", profile }, keepTurns, undo),
      rewind: (profile, keepTurns, restoreFiles, seenMark, generation, undo) => Bridge.chatRewind({ kind: "specialist", profile }, keepTurns, restoreFiles, seenMark, generation, undo),
      btw: (profile, question, folder, generation) => Bridge.chatBtw({ kind: "specialist", profile }, question, folder, generation),
      btwFork: (profile, question, answer, folder, generation) => Bridge.chatBtwFork({ kind: "specialist", profile }, question, answer, folder, generation),
      fork: (profile, keep, generation) => Bridge.chatFork(keep, generation, { kind: "specialist", profile }),
      continueNew: (profile, generation) => Bridge.chatContinue(generation, { kind: "specialist", profile }),
      paste: Bridge.chatPaste,
      pick: Bridge.specialistChatPick,
      switchTo: Bridge.specialistChatSwitch,
      voice: { start: (profile, tap, generation) => Bridge.voiceStart(tap, generation, profile), stop: () => Bridge.voiceStop(), cancel: () => void Bridge.voiceCancel() },
    },
    specialistShown: (profile, inView) => void Bridge.specialistShown(profile, inView).catch(() => {}),
    flock: {
      loadPlace: Bridge.flockPlace,
      savePlace: Bridge.flockPlaceSet,
      focus: (s) => void Bridge.sessionFocus(s),
      jump: (s) => void Bridge.sessionJump(s),
      // The card waits on the Flock, its session in front (ADR 0006).
      review: (s) => {
        void Bridge.sessionFocus(s);
        nest.open("flock");
      },
      decide: (request, decision) => void Bridge.decide(request, decision),
      decideAlways: (request) => void Bridge.decideAlways(request),
      decidePlan: (request) => void Bridge.decidePlan(request),
      revisePlan: (request, feedback) => void Bridge.revisePlan(request, feedback),
      answer: (request, answers) => void Bridge.questionAnswer(request, answers),
      release: (request) => void Bridge.questionRelease(request),
      skip: (request) => void Bridge.cardSkip(request),
      diff: (s, step) => Bridge.stepDiff(s, step),
      workspaceDiff: s => Bridge.workspaceDiff(s),
      usage: () => Bridge.usage(),
      hush: (s, hush) => void Bridge.sessionHush(s, hush),
      openFolder: (s) => void Bridge.sessionOpenFolder(s),
      openServer: (url, s) => Bridge.openLocalServer(url, isLocal(s.machine) ? null : s.machine).then(
        () => null,
        (e) => serverFailure(e, machineLabel(s))),
      projectPref: (s, pref, on) => void Bridge.sessionProjectPref(s, pref, on),
      rename: (s, name) => void Bridge.sessionRename(s, name),
    },
    connections: {
      zecaSettings: () => void Bridge.openSettings("connectors"),
      loadPlace: Bridge.connectionsPlace,
      savePlace: Bridge.connectionsPlaceSet,
      open: (connector, item) => void Bridge.boardOpen(connector, item),
      status: () => Bridge.connectorsStatus(),
      refresh: () => Bridge.connectorsRefresh(),
      settings: () => void Bridge.openSettings("connectors"),
      merge: (connector, item) => Bridge.boardMerge(connector, item),
      itemDetail: (repository, number, before) => Bridge.githubItemDetail(repository, number, before),
      issues: (q, after) => Bridge.githubIssues(q, after),
      openIssue: (repository, number) => void Bridge.githubIssueOpen(repository, number),
      prFiles: (repository, number, page) => Bridge.githubPrFiles(repository, number, page),
      rowReads: { failure: Bridge.githubBranchFailure, release: Bridge.githubLatestRelease },
      issueActs: {
        propose: act => Bridge.githubIssuePropose(act),
        confirm: id => Bridge.githubIssueConfirm(id),
        cancel: id => Bridge.githubIssueCancel(id),
        labels: repository => Bridge.githubRepoLabels(repository),
        review: act => Bridge.githubPrPropose(act),
        pr: act => Bridge.githubPrPropose(act),
        rerun: (repository, headSha) => Bridge.githubRerunPropose(repository, headSha),
        thread: (id, resolve) => Bridge.githubThreadPropose(id, resolve),
      },
      onMerged: (cb) => Bridge.onRowMerged(cb),
    },
    settings: (section) => void Bridge.openSettings(section),
    // The app's `settings` event applies it here and in every other window.
    setTheme: (theme) => void Bridge.setTheme(theme).catch((e: unknown) => console.warn("theme not changed", e)),
    savePlace: async tab => { ++navigationRevision; questions.depart(); await Bridge.nestTabSet(tab); },
    openDictation: () => void Bridge.openNest("dictation"),
    setZeca: (on) => void Bridge.setZeca(on),
    // Back to the island is Quick: the Nest closes and the island opens (ADR 0006).
    island: () => void changeSize(() => Bridge.setSize("quick", nest.current())),
    sound: (on) => void Bridge.setSounds(on),
    media: (action) => void Bridge.mediaControl(action),
    endDnd: () => void Bridge.setDnd(null).catch(() => {}),
    look: () => void Bridge.openSettings("flock"),
    size: (size) => void changeSize(() => Bridge.setSize(size, nest.current())),
  },
  false,
);
const questions = connectQuestions("nest", card => {
  if (card && card.parentElement !== document.getElementById("nest")) {
    nest.chat.cancelVoice();
    document.getElementById("nest")!.append(card);
  }
}, () => {});
const closeError = el("p", { class: "nest-close-error" });
closeError.hidden = true;
closeError.setAttribute("role", "alert");
document.getElementById("nest")!.append(closeError);
const closingFailed = () => {
  closeError.textContent = t("Could not close the window. Your draft stays here; try again.");
  closeError.hidden = false;
  // The Nest also saves when Settings is visible in their shared window.
  void Bridge.openNest(nest.current()).catch(() => {});
};
const flush = async () => {
  closeError.hidden = true;
  await nest.flushState();
};
const changeSize = savedTransition(flush, () => {
  closeError.textContent = t("Could not change the view. Your draft stays here; try again.");
  closeError.hidden = false;
});
const closeNest = savedTransition(flush, closingFailed);
void Bridge.onNestClose(async event => {
  // Native close must be prevented before the asynchronous draft decision.
  event.preventDefault();
  nest.beforeLeave(() => { void closeNest(Bridge.closeNest); });
}).catch(closingFailed);
Bridge.onNestFull((full) => nest.setFull(full));
void Bridge.nestIsFull().then((full) => nest.setFull(full), () => {});
void restoreNavigation(Bridge.onNestTab, Bridge.nestTabReady, tab => {
  navigationReady = true;
  ++navigationRevision;
  asked = tab;
  nest.open(import.meta.env.DEV && import.meta.env.VITE_AGENTS_PREVIEW === "1" ? "flock-profiles" : tab);
}, () => navigationRevision, asked);
Bridge.onMemory(() => nest.memoryChanged());
Bridge.onChatTitled(() => nest.chatTitled());
Bridge.onChatBehind(() => nest.chatBehind());
Bridge.onChatResume(() => nest.chat.refreshResume());
Bridge.onDictationHistory(erased => nest.dictationChanged(erased));
Bridge.onMeetingArchiveErased(() => nest.meetingsErased());
Bridge.onUsage((windows) => { nest.chat.setUsage(windows); nest.usageChanged(); });
Bridge.onSpend(() => nest.spendChanged());
Bridge.onRoutines(() => nest.routinesChanged());

let lastView: Parameters<typeof nest.view>[0] | null = null;
const dictationContext = () => dictation.context(lastView ?? { sessions: [], approval: null }, nest.chat.hasWaitingApproval());
Bridge.onChat((d) => { nest.chat.receive(d); dictationContext(); });
Bridge.onAgentProfileState(({ profile, state }) => nest.profileStateChanged(profile, state));
Bridge.onSpecialistChat(({ profile, delta }) => nest.receiveSpecialistChat(profile, delta));
Bridge.onSpecialistChatSync(({ profile, sync }) => nest.syncSpecialistChat(profile, sync));
// Allow and Deny's keys come here while the user is in the Nest (ADR 0006).
Bridge.onShortcut((id) => nest.shortcut(id));
void Bridge.shortcutKeys().then((keys) => nest.setKeys(shownKeys(keys)), () => {});
Bridge.onShortcutKeys((keys) => nest.setKeys(shownKeys(keys)));
// The song in the header, as on the island.
Bridge.onMedia((now) => nest.setMedia(now));
void Bridge.mediaNow().then((now) => nest.setMedia(now), () => {});
// The Nest's paperclip: the files it picked, never the island's.
Bridge.onFiles((d) => d.to === "nest" && nest.chat.attach(d.copied, d.refused, d.folders));
Bridge.onChatSync((s) => { nest.chat.sync(s); dictationContext(); });
Bridge.onVoiceLevel((level) => nest.chat.voiceLevel(level));
Bridge.onVoiceSilence(() => nest.chat.voiceSilence());
Bridge.onVoicePartial((text) => nest.chat.voicePartial(text));
void Bridge.voiceStatus().then((v) => nest.chat.setVoiceReady(v.ready), () => {});
// The sessions' folders, for a new conversation (the view comes now, then with each change).
// The hour turning changes what the habitat's idle birds do (sunning, sleeping).
onDayPart(() => lastView && nest.view(lastView));
Bridge.onView((v) => {
  lastView = v;
  dictationContext();
  nest.chat.setSessions(v.sessions);
  nest.chat.setOffers(v.chat ?? null);
  const folders = v.sessions.flatMap((s) =>
    s.cwd ? [{ cwd: s.cwd, project: s.project }] : [],
  );
  nest.chat.setFolders(folders, null);
  nest.view(v);
});
void Bridge.appSettings().then((s) => {
  dictation.captions(s.dictationCaption, true);
  applyTheme(s.theme ?? DEFAULT_THEME, true);
  setLang(s.lang);
  questions.relabel();
  dictation.relabel();
  nest.setZeca(s.zeca);
  nest.setLabs(s.labs ?? {});
  nest.setSound(s.sounds);
  nest.setSpecies(s.zecaSpecies);
  nest.chat.setNative(s.nativeChat);
  nest.chat.setFallback(s.chatFallback ?? null);
  nest.chat.setAccess(s.chatAccess);
  nest.setWorkLog(s.chatWorkLog ?? "all");
  // Asked for the Chat before Zeca was known to be on.
  // Not if the user went elsewhere meanwhile.
  if (navigationReady && s.zeca && ["chat", "memory"].includes(asked) && nest.current() === "flock") nest.open(asked);
});
void Bridge.apiKeyStatus().then((api) => nest.chat.setApi(api));
Bridge.onSettings((s) => {
  if (s.voice !== undefined || s.dictationCommands !== undefined || s.dictationCommandMedia !== undefined || s.dictationCommandApps !== undefined || s.dictationCommandOutput !== undefined || s.dictationMicrophone !== undefined) nest.commandContextChanged();
  if (s.meetingSummary !== undefined || s.api !== undefined || s.dictationCleanup !== undefined || s.dictationStyle !== undefined || s.dictationWriteIn !== undefined || s.dictationSessionsEnglish !== undefined) nest.dictationChanged();
  if (s.dictationKeep !== undefined) nest.dictationChanged(true);
  if (s.dictationCaption !== undefined) dictation.captions(s.dictationCaption);
  applyTheme(s.theme);
  if (s.lang !== undefined) {
    setLang(s.lang);
  questions.relabel();
    dictation.relabel();
    nest.relabel();
  }
  if (s.zeca !== undefined) nest.setZeca(s.zeca);
  if (s.labs !== undefined) nest.setLabs(s.labs);
  if (s.sounds !== undefined) nest.setSound(s.sounds);
  if (s.zecaSpecies !== undefined) nest.setSpecies(s.zecaSpecies);
  if (s.api !== undefined) nest.chat.setApi(s.api);
  if (s.nativeChat !== undefined) nest.chat.setNative(s.nativeChat);
  if (s.chatFallback !== undefined) nest.chat.setFallback(s.chatFallback);
  if (s.chatAccess !== undefined) nest.chat.setAccess(s.chatAccess);
  if (s.chatWorkLog !== undefined) nest.setWorkLog(s.chatWorkLog);
  if (s.voice !== undefined) nest.chat.setVoiceReady(s.voice);
});
// The flock's flights molt in summer, as on the island.
setMolt(moltSeason(new Date()));
window.setInterval(() => setMolt(moltSeason(new Date())), 3_600_000);

// The idle flock keeps a vulture's day by the local clock (dawn, day, dusk, night).
followClock();

// Settings is a dialog over the Nest: the Nest dims and waits under it, as it was, and a click on
// the dim closes Settings.
{
  const scrim = document.createElement("div");
  scrim.className = "settings-scrim";
  scrim.hidden = true;
  scrim.addEventListener("click", () => void Bridge.closeSettings());
  document.body.append(scrim);
  const dim = (open: boolean) => {
    scrim.hidden = !open;
    document.getElementById("nest")?.toggleAttribute("inert", open);
  };
  Bridge.onSettingsModal(dim);
  // Opened with Settings already over it (the Nest's window was built for Settings).
  void Bridge.settingsIsOpen().then(dim, () => {});
}
