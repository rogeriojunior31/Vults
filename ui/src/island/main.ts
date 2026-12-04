import { connectQuestions } from "../question-bridge";
import { applyTheme } from "../theme";
import { watchChatTextSize } from "../chat/text-size";
// The island window: Tauri in, DOM out.
import { Bridge, type Place } from "../bridge";
import * as Dock from "./dock";
import { setZecaLook, setZecaSpecies } from "./flock";
import { resting, setNestHolds, setNestOpen } from "./fsm";
import { createIsland } from "./render";
import { moltSeason, setMolt } from "../character/director";
import { Sound } from "../sound";
import { setLang, t } from "../i18n";
import { followClock } from "./daypart";
import { savedTransition } from "../surfaces/nest/close";

import { dictationStatus } from "./dictation";

Dock.restorePlace();
watchChatTextSize();
const island = createIsland(document.getElementById("island")!, {
  textQuestionDepart: () => questions.depart(),
  decide: (request, decision) => void Bridge.decide(request, decision),
  decideAlways: (request) => void Bridge.decideAlways(request),
  decidePlan: (request) => void Bridge.decidePlan(request),
  revisePlan: (request, feedback) => void Bridge.revisePlan(request, feedback),
  answer: (request, answers) => void Bridge.questionAnswer(request, answers),
  release: (request) => void Bridge.questionRelease(request),
  skip: (request) => void Bridge.cardSkip(request),
  reviewRequest: (request) => Bridge.cardReview(request),
  layout: (x, y, w, h) => Dock.layout(x, y, w, h, resting()),
  openAlert: (key) => void Bridge.alertOpen(key),
  jump: (agent, id, machine) => void Bridge.sessionJump({ agent, id, machine }),
  focus: (agent, id, machine) => void Bridge.sessionFocus({ agent, id, machine }),
  unfocus: () => void Bridge.sessionFocus(null),
  openFolder: (agent, id, machine) => void Bridge.sessionOpenFolder({ agent, id, machine }),
  openFile: (agent, id, step, file, machine) => void Bridge.sessionOpenFile({ agent, id, machine }, step, file),
  editorFound: () => Bridge.editorFound(),
  projectPref: (agent, id, pref, on, machine) => void Bridge.sessionProjectPref({ agent, id, machine }, pref, on),
  rename: (agent, id, name, machine) => void Bridge.sessionRename({ agent, id, machine }, name),
  projectBird: (agent, id, species, machine) => void Bridge.sessionProjectBird({ agent, id, machine }, species),
  hush: (agent, id, hush, machine) => void Bridge.sessionHush({ agent, id, machine }, hush),
  endDnd: () => void Bridge.setDnd(null),
  dismissDigest: () => void Bridge.digestDismiss(),
  dismissDebrief: () => void Bridge.debriefDismiss(),
  dismissRecap: () => void Bridge.recapDismiss(),
  specialistShown: (profile, inView) => void Bridge.specialistShown(profile, inView).catch(() => {}),
  specialistSeen: (profile) => void Bridge.specialistSeen(profile).catch(() => {}),
  updateChecks: (on) => void Bridge.setUpdateChecks(on).then(island.setUpdate, () => {}),
  updateQuestionShown: () => void Bridge.updateQuestionShown().catch(() => {}),
  updateLater: () => void Bridge.updateLater().catch(() => {}),
  openUpdatePage: () => void Bridge.openUpdatePage().catch(() => {}),
  openActivity: () => {
    void changeView(() => Bridge.openNest("week"));
    void Bridge.recapDismiss();
  },
  openRoutine: (taskId) => void changeView(() => Bridge.openNest(`flock-routine:${taskId}`)),
  openSpecialists: () => void changeView(() => Bridge.openNest("specialists")),
  stepDiff: (agent, id, step, machine) => Bridge.stepDiff({ agent, id, machine }, step).catch(() => null),
  openSettings: (page) => void Bridge.openSettings(page),
  setSize: (size, tab) => void changeView(() => Bridge.setSize(size, tab)),
  quickSettings: () =>
    Bridge.appSettings().then((s) => ({ presence: s.presence, foldAfter: s.foldAfter, history: s.history, zeca: s.zeca, flock: s.flock })),
  setHistory: (on) => Bridge.setHistory(on),
  setFlock: (f) => Bridge.setFlock(f),
  setZecaSetting: (on) => Bridge.setZeca(on),
  setPresence: (p) => void Bridge.setPresence(p),
  setFoldAfter: (n) => void Bridge.setFoldAfter(n),
  // The week before is seven days back, whatever was done in it (the history snaps a day to its Monday).
  week: (previous) => Bridge.activity(previous ? weekAgo() : null).then((a) => ({ week: a.week, history: a.history })),
  // Refused (the app busy): the picker marks what is saved again.
  setLook: (look) =>
    void Bridge.setZecaLook(look).catch(() => Bridge.appSettings().then((s) => island.setLookSetting(s.zecaLook), () => {})),
  opened: () => void Bridge.connectorsRefresh(),
  media: (action) => void Bridge.mediaControl(action),
  setSounds: (on) => {
    Sound.setEnabled(on);
    void Bridge.setSounds(on);
  },
  dismissAlert: (key) => void Bridge.alertDismiss(key),
  openRow: (connector, item) => void Bridge.boardOpen(connector, item),
  mergeRow: (connector, item) => void Bridge.boardMerge(connector, item).catch(() => island.merged(connector, item, t("The app did not take it."))),
  connectorStatus: (id) => Bridge.connectorsStatus().then((all) => all.find((c) => c.id === id) ?? null),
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
    models: (provider, folder) => Bridge.chatModels(provider, folder),
    conversations: () => Bridge.chatConversations(),
    open: (id, generation) => Bridge.chatOpen(id, generation),
    rename: (id, title) => Bridge.chatRename(id, title),
    remove: (id) => Bridge.chatDelete(id),
    mark: (id, pinned, archived) => Bridge.chatMark(id, pinned, archived),
    openNest: () => void changeView(() => Bridge.openNest("chat")),
    openFlock: () => void changeView(() => Bridge.openNest("flock")),
    pickFiles: (title) => Bridge.chatPickFiles(title),
    memory: (text, folder, generation) => Bridge.memoryCommand(text, folder, generation),
    handoff: (text, folder, generation) => Bridge.continueCommand(text, folder, generation),
    pick: (folder) => Bridge.chatPick(folder),
    setPick: (folder, provider, pick) => Bridge.setChatPick(folder, provider, pick),
    projectEngine: (folder) => Bridge.chatProjectDefaults(folder).then(d => d.engine),
    resumeState: () => Bridge.chatResumeState(),
    resumeWait: () => Bridge.chatResumeWait(),
    resumeCancel: () => Bridge.chatResumeCancel(),
    keyboard: (on, exclusive) => void Bridge.islandKeyboard(on, exclusive),
    setAccess: (access) => Bridge.setChatAccess(access),
    openSettings: () => void Bridge.openSettings("chat"),
    setNative: (on) => Bridge.setNativeChat(on),
    switchEngine: (provider, generation) => Bridge.chatSwitchEngine(provider, generation),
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
    voice: {
      start: (tap, generation) => Bridge.voiceStart(tap, generation),
      stop: () => Bridge.voiceStop(),
      cancel: () => void Bridge.voiceCancel(),
    },
  },
  // A specialist in Quick runs through the Nest's own commands (UX8-QS).
  profiles: Bridge.agentProfiles,
  profileAccess: Bridge.setSpecialistChatAccess,
  profileChat: {
    current: Bridge.specialistChatCurrent,
    choice: Bridge.specialistChatChoiceSet,
    pickFiles: Bridge.specialistChatPickFiles,
    conversations: Bridge.specialistChatConversations,
    send: Bridge.specialistChatSend,
    savePlan: Bridge.chatSavePlan,
    open: Bridge.specialistChatOpen,
    reset: Bridge.specialistChatReset,
    stop: Bridge.specialistChatStop,
    steer: Bridge.specialistChatSteer,
    decide: Bridge.specialistChatDecide,
    reply: Bridge.specialistChatReply,
    saveDraft: Bridge.specialistChatDraftSet,
    rename: Bridge.specialistChatRename,
    remove: Bridge.specialistChatDelete,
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
});
const questions = connectQuestions("island", card => island.setQuestion(card), on => { void Bridge.islandKeyboard(on); });
let dictationViewReady = false;
let dictationSettingsReady = false;
// Only the persistent island owns audio; other surfaces render the same status silently.
const dictation = dictationStatus(false, island.setDictation, () => {
  if (dictationViewReady && dictationSettingsReady && !island.last().locked) Sound.play("peek");
});
island.onDictationLayout(dictation.layout);
Bridge.onDictationOverlayReady(dictation.relocated);
const changeView = savedTransition(() => island.chat.flushDraft(), () => {
  island.chat.toggle(true);
  island.chat.receive({ kind: "error", message: t("Could not change the view. Your draft stays here; try again.") });
});
Dock.routeLayout((x, y, w, h) => void Bridge.layout(x, y, w, h));
island.render({ sessions: [], approval: null, alerts: [] });
// Where it lives first: only the Island preset says hello (by the panel it would open the island
// by the tray at every start; Quiet and Paused show nothing at rest). The hello waits for the
// name, and goes without it if the app cannot say. A new preset redraws at once (Paused empties
// the island).
const place = (p: Place) => {
  Dock.setPlace(p, resting);
  island.setPresence(p.presence);
  island.render(island.last());
};
void Bridge.islandPlace().then(place, () => {});
Bridge.onPlace(place);
// The Nest open is the same surface grown larger (ADR 0006): the island steps aside, and its
// region with it, until the Nest closes, goes back to Quick or is minimized.
const nestOpen = (open: boolean) => {
  // Its chat went to the Nest with Room or Full: the island lets it go, or it would stay open
  // over the Nest. A waiting card keeps it (D1).
  if (open && island.chat.isOpen()) island.chat.toggle(false);
  setNestOpen(open);
  nestShown = open;
  dictation.visible(!open);
  island.render(island.last());
};
Bridge.onNestOpen(nestOpen);
void Bridge.nestIsOpen().then(nestOpen, () => {});
// In the Nest the user answers a card there; leaving it, the island takes the card (ADR 0006).
const nestHolds = (holds: boolean) => {
  setNestHolds(holds);
  island.render(island.last());
};
Bridge.onNestHolds(nestHolds);
void Bridge.nestHoldsCards().then(nestHolds, () => {});
// No hello at start: an empty wire stays calm, and Zeca is met in his chat.
const settings = Bridge.appSettings().then(s => { applyTheme(s.theme, true); return s; });
Bridge.onView((view) => {
  // A card waiting in any of Quick's chats keeps dictation away, shown or not.
  dictation.context(view, island.chats().some(chat => chat.hasWaitingApproval()));
  setZecaLook(view.look ?? null);
  island.render(view);
  dictationViewReady = true;
});
// Zeca's stream is his chat's, whichever recipient Quick shows; a specialist's goes to its own.
Bridge.onChat((d) => island.companion.receive(d));
Bridge.onChatSync((s) => island.companion.sync(s));
Bridge.onChatResume(() => island.companion.refreshResume());
Bridge.onSpecialistChat((e) => island.receiveSpecialist(e.profile, e.delta));
Bridge.onSpecialistChatSync((e) => island.syncSpecialist(e.profile, e.sync));
// Every page hears it; the island takes its own drop and paperclip, and the Nest's files when the
// Nest closed while its chooser was open (they would wait for nobody).
let nestShown = false;
Bridge.onFiles((d) => (d.to === "island" || !nestShown) && island.dropped(d));
Bridge.onDrag((over) => island.chat.setDragOver(over));
Bridge.onOpenChat(() => island.chat.toggle(true));
Bridge.onOpenNow(() => island.openNow());
Bridge.onJumpFailed(() => island.jumpFailed());
Bridge.onRowMerged((m) => island.merged(m.connector, m.item, m.error, m.status));
void Bridge.editorFound().then(island.setEditor, () => {});
Bridge.onShortcut((id) => island.shortcut(id));
Bridge.onPointer((inside) => island.pointer(inside));
Bridge.onAway(() => island.away());
// The corner widget only brings the island up; it never answers a card (ADR 0006).
Bridge.onOpenIsland(() => island.shortcut("open"));
Bridge.onMedia(island.setMedia);
void Bridge.mediaNow().then(island.setMedia);
Bridge.onVoiceLevel((level) => island.chat.voiceLevel(level));
Bridge.onVoiceSilence(() => island.chat.voiceSilence());
Bridge.onVoicePartial((text) => island.chat.voicePartial(text));
void Bridge.voiceStatus().then((v) => { for (const chat of island.chats()) chat.setVoiceReady(v.ready); });
Bridge.onUsage(island.setUsage);
Bridge.onUpdateNotice(island.setUpdate);
void Bridge.updateStatus().then(island.setUpdate, () => {});
Bridge.onShortcutKeys((keys) => island.setKeys(keys));
void Bridge.shortcutKeys().then((keys) => island.setKeys(keys));
void settings.then((s) => {
  dictation.captions(s.dictationCaption, true);
  dictation.startSound(s.dictationSound, true);
  setLang(s.lang);
  questions.relabel();
  dictation.relabel();
  for (const chat of island.chats()) chat.relabel();
  Sound.setEnabled(s.sounds);
  Sound.setVolume(s.volume);
  dictationSettingsReady = true;
  island.setFoldAfter(s.foldAfter);
  island.setOpenOnHover(s.openOnHover);
  setZecaSpecies(s.zecaSpecies);
  island.setVisitors(s.visitors);
  island.setZeca(s.zeca);
  island.companion.setNative(s.nativeChat);
  island.companion.setFallback(s.chatFallback ?? null);
  island.companion.setAccess(s.chatAccess);
  island.setWorkLog(s.chatWorkLog ?? "all");
  island.setLookSetting(s.zecaLook);
  island.render(island.last());
});
void Bridge.apiKeyStatus().then((api) => island.companion.setApi(api));
Bridge.onSettings((s) => {
  if (s.dictationSound !== undefined) dictation.startSound(s.dictationSound);
  if (s.dictationCaption !== undefined) dictation.captions(s.dictationCaption);
  applyTheme(s.theme);
  if (s.lang !== undefined) {
    setLang(s.lang);
    questions.relabel();
    dictation.relabel();
    for (const chat of island.chats()) chat.relabel();
  }
  if (s.sounds !== undefined) Sound.setEnabled(s.sounds);
  if (s.volume !== undefined) Sound.setVolume(s.volume);
  if (s.api !== undefined) island.companion.setApi(s.api);
  if (s.foldAfter !== undefined) island.setFoldAfter(s.foldAfter);
  if (s.openOnHover !== undefined) island.setOpenOnHover(s.openOnHover);
  if (s.voice !== undefined) for (const chat of island.chats()) chat.setVoiceReady(s.voice);
  if (s.zecaSpecies !== undefined) setZecaSpecies(s.zecaSpecies);
  if (s.visitors !== undefined) island.setVisitors(s.visitors);
  // Changed elsewhere (Settings): the gear shows it too.
  if (s.history !== undefined) island.settingsChanged({ history: s.history });
  if (s.flock !== undefined) island.settingsChanged({ flock: s.flock });
  if (s.zeca !== undefined) island.setZeca(s.zeca);
  if (s.nativeChat !== undefined) island.companion.setNative(s.nativeChat);
  if (s.chatFallback !== undefined) island.companion.setFallback(s.chatFallback);
  if (s.chatAccess !== undefined) island.companion.setAccess(s.chatAccess);
  if (s.chatWorkLog !== undefined) island.setWorkLog(s.chatWorkLog);
  if (s.zecaLook !== undefined) island.setLookSetting(s.zecaLook);
  island.render(island.last());
});

// The summer molt follows the calendar; checked again every hour, for an island left running.
setMolt(moltSeason(new Date()));
window.setInterval(() => setMolt(moltSeason(new Date())), 3_600_000);

// The idle flock keeps a vulture's day by the local clock (dawn, day, dusk, night).
followClock();

/** The local date seven days ago, as the history reads a day (`2026-10-05`). */
function weekAgo(): string {
  const d = new Date();
  d.setDate(d.getDate() - 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
