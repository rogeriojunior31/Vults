// A specialist's chat commands, one list for every surface (the Nest and Quick): a feature wired
// here reaches both. Each is the chat's own command scoped to the profile, or its read-only reads.
import { Bridge } from "../bridge";
import type { SpecialistChatBackend } from "./specialist";

const actor = (profile: string) => ({ kind: "specialist" as const, profile });

export const specialistChatApi: SpecialistChatBackend = {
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
  checkpoints: (profile) => Bridge.chatCheckpoints(actor(profile)),
  rewindPreview: (profile, keepTurns, undo) => Bridge.chatRewindPreview(actor(profile), keepTurns, undo),
  rewind: (profile, keepTurns, restoreFiles, seenMark, generation, undo) => Bridge.chatRewind(actor(profile), keepTurns, restoreFiles, seenMark, generation, undo),
  btw: (profile, question, folder, generation) => Bridge.chatBtw(actor(profile), question, folder, generation),
  btwFork: (profile, question, answer, folder, generation) => Bridge.chatBtwFork(actor(profile), question, answer, folder, generation),
  fork: (profile, keep, generation) => Bridge.chatFork(keep, generation, actor(profile)),
  continueNew: (profile, generation) => Bridge.chatContinue(generation, actor(profile)),
  paste: Bridge.chatPaste,
  models: Bridge.chatModels,
  engines: Bridge.chatEngines,
  pick: Bridge.specialistChatPick,
  switchTo: Bridge.specialistChatSwitch,
  voice: { start: (profile, tap, generation) => Bridge.voiceStart(tap, generation, profile), stop: () => Bridge.voiceStop(), cancel: () => void Bridge.voiceCancel() },
};
