// A specialist's chat commands, one list for every surface (the Nest and Quick): a feature wired
// here reaches both. Each is the chat's own command scoped to the profile, or its read-only reads.
import { Bridge } from "../bridge";
import { actorChat, sharedChat } from "../chat/shared-backend";
import type { SpecialistChatBackend } from "./specialist";

const actor = (profile: string) => ({ kind: "specialist" as const, profile });
const on = (profile: string) => actorChat(actor(profile));

export const specialistChatApi: SpecialistChatBackend = {
  current: (profile) => Bridge.conversationCurrent(actor(profile)),
  choice: Bridge.specialistChatChoiceSet,
  pickFiles: (profile, generation, title) => on(profile).chooseFiles(title, generation),
  saveDraft: (profile, draft, generation) => on(profile).saveDraft(draft, generation),
  rename: (profile, id, title) => on(profile).rename(id, title),
  remove: (profile, id) => on(profile).remove(id),
  mark: (profile, id, pinned, archived) => Bridge.chatMark(id, pinned, archived, actor(profile)),
  conversations: (profile) => Bridge.conversationList(actor(profile)),
  send: (profile, text, generation, folder, files, planMode) => Bridge.conversationSend(actor(profile), text, files ?? [], folder ?? null, [], generation, planMode),
  savePlan: Bridge.chatSavePlan,
  open: (profile, id, generation) => on(profile).open(id, generation),
  reset: (profile, generation) => Bridge.conversationReset(actor(profile), null, generation),
  stop: (profile) => on(profile).stop(),
  steer: (profile, text, generation) => on(profile).steer(text, generation),
  decide: (profile, id, answer) => on(profile).decide(id, answer),
  reply: (profile, id, text) => on(profile).reply(id, text),
  checkpoints: (profile) => on(profile).checkpoints(),
  rewindPreview: (profile, keepTurns, undo) => on(profile).rewindPreview(keepTurns, undo),
  rewind: (profile, keepTurns, restoreFiles, seenMark, generation, undo) => on(profile).rewind(keepTurns, restoreFiles, seenMark, generation, undo),
  btw: (profile, question, folder, generation) => on(profile).btw(question, folder, generation),
  btwFork: (profile, question, answer, folder, generation) => on(profile).btwFork(question, answer, folder, generation),
  fork: (profile, keep, generation) => on(profile).fork(keep, generation),
  continueNew: (profile, generation) => on(profile).continueNew(generation),
  shared: sharedChat,
  pick: Bridge.specialistChatPick,
  switchTo: Bridge.specialistChatSwitch,
  resume: {
    state: profile => Bridge.chatResumeState(actor(profile)),
    wait: profile => Bridge.chatResumeWait(actor(profile)),
    cancel: profile => Bridge.chatResumeCancel(actor(profile)),
  },
  voice: { start: (profile, tap, generation) => Bridge.voiceStart(tap, generation, profile), stop: () => Bridge.voiceStop(), cancel: () => void Bridge.voiceCancel() },
};
