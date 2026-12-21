import type { AgentProfile, Bridge, ChatAnswer, ChatDraft, ChatProvider, SpecialistConversationView, SpecialistCurrent, SpecialistFiles } from "../bridge";
import type { ChatBackend, ChatPanelOptions } from "./chat";
import type { sharedChat } from "../chat/shared-backend";
import { t } from "../i18n";

export interface SpecialistChatBackend {
  current: (profile: string) => Promise<SpecialistCurrent>;
  choice?: typeof Bridge.specialistChatChoiceSet;
  pickFiles?: (profile: string, generation: number, title: string) => Promise<SpecialistFiles>;
  conversations: (profile: string) => Promise<SpecialistConversationView[]>;
  send: (profile: string, text: string, generation: number, folder?: string | null, files?: string[], planMode?: boolean) => Promise<void>;
  savePlan?: typeof Bridge.chatSavePlan;
  open: (profile: string, id: number, generation: number) => ReturnType<typeof Bridge.conversationOpen>;
  reset: (profile: string, generation: number) => Promise<SpecialistCurrent & { provider: ChatProvider }>;
  stop: (profile: string) => Promise<void>;
  steer?: (profile: string, text: string, generation: number) => ReturnType<typeof Bridge.conversationSteer>;
  decide: (profile: string, id: string, answer: ChatAnswer) => Promise<void>;
  reply?: (profile: string, id: string, text: string) => Promise<void>;
  saveDraft: (profile: string, draft: ChatDraft, generation: number) => Promise<void>;
  rename: (profile: string, id: number, title: string) => Promise<void>;
  remove: (profile: string, id: number) => ReturnType<typeof Bridge.conversationDelete>;
  mark?: (profile: string, id: number, pinned: boolean | null, archived: boolean | null) => Promise<void>;
  checkpoints?: (profile: string) => ReturnType<typeof Bridge.chatCheckpoints>;
  rewindPreview?: (profile: string, keepTurns: number, undo?: boolean) => ReturnType<typeof Bridge.chatRewindPreview>;
  rewind?: (profile: string, keepTurns: number, restoreFiles: boolean, seenMark: string | null, generation?: number, undo?: boolean) => ReturnType<typeof Bridge.chatRewind>;
  btw?: (profile: string, question: string, folder: string | null, generation?: number) => ReturnType<typeof Bridge.chatBtw>;
  btwFork?: (profile: string, question: string, answer: string, folder: string | null, generation?: number) => ReturnType<typeof Bridge.chatBtwFork>;
  fork?: (profile: string, keep: number, generation?: number) => ReturnType<typeof Bridge.chatFork>;
  continueNew?: (profile: string, generation?: number) => ReturnType<typeof Bridge.chatContinue>;
  /** What every chat does the same whoever speaks: folders, the @ search, worktrees, engines, models, paste. */
  shared?: typeof sharedChat;
  pick?: typeof Bridge.specialistChatPick;
  switchTo?: typeof Bridge.specialistChatSwitch;
  /** Its conversation stopped at a usage limit waits for the reset as Zeca's does (T7). */
  resume?: { state: (profile: string) => ReturnType<typeof Bridge.chatResumeState>; wait: (profile: string) => ReturnType<typeof Bridge.chatResumeWait>; cancel: (profile: string) => Promise<void> };
  voice?: { start: (profile: string, tap: boolean, generation?: number) => Promise<void>; stop: () => Promise<string>; cancel: () => void };
}

/** The production ChatPanel keeps one owner for messages, drafts, history and approvals. */
export function specialistBackend(api: SpecialistChatBackend, profile: AgentProfile, identity: NonNullable<ChatPanelOptions["specialist"]>): ChatBackend {
  let reading: ReturnType<SpecialistChatBackend["current"]> | null = null;
  const identify = (snapshot: Awaited<ReturnType<SpecialistChatBackend["current"]>>) => {
    identity.choice = snapshot.choice ?? null;
    identity.name = snapshot.profileTitle;
    identity.revision = snapshot.profileRevision;
    identity.species = snapshot.profileSpecies;
    identity.look = snapshot.profileLook;
    return snapshot;
  };
  const read = () => reading ??= api.current(profile.id).then(identify).finally(() => { reading = null; });
  const generation = (value?: number) => {
    if (value === undefined) throw new Error(t("The conversation changed before sending. Review your draft and try again."));
    return value;
  };
  return {
    ...api.shared,
    chooseFiles: api.pickFiles ? (title,expected) => api.pickFiles!(profile.id,generation(expected),title) : undefined,
    setSpecialistChoice: api.choice ? async (choice,expected) => { return api.choice!(profile.id,choice,generation(expected)); } : undefined,
    current: () => read().then(snapshot => snapshot.conversation),
    draft: () => read().then(snapshot => ({ ...snapshot.draft, generation: snapshot.generation })),
    saveDraft: (draft: ChatDraft, expected) => api.saveDraft(profile.id, draft, generation(expected)),
    send: (text, files, folder, mentions, expected, planMode) => {
      if (mentions?.length) return Promise.reject("Specialist conversations do not accept voice commands or flock mentions.");
      return planMode ? api.send(profile.id, text, generation(expected), folder, files, true) : api.send(profile.id, text, generation(expected), folder, files);
    },
    savePlan: api.savePlan,
    decide: (id, answer) => api.decide(profile.id, id, answer),
    reply: api.reply ? (id, text) => api.reply!(profile.id, id, text) : undefined,
    stop: () => api.stop(profile.id),
    steer: api.steer ? (text, expected) => api.steer!(profile.id, text, generation(expected)) : undefined,
    reset: (_provider, expected) => api.reset(profile.id, generation(expected)),
    models: api.shared?.models ?? (async () => []), pick: async () => ({}), setPick: async () => {},
    conversations: () => api.conversations(profile.id),
    open: (id, expected) => api.open(profile.id, id, generation(expected)),
    checkpoints: api.checkpoints ? () => api.checkpoints!(profile.id) : undefined,
    rewindPreview: api.rewindPreview ? (keepTurns, undo) => api.rewindPreview!(profile.id, keepTurns, undo) : undefined,
    rewind: api.rewind ? (keepTurns, restoreFiles, seenMark, expected, undo) => api.rewind!(profile.id, keepTurns, restoreFiles, seenMark, generation(expected), undo) : undefined,
    btw: api.btw ? (question, folder, expected) => api.btw!(profile.id, question, folder, generation(expected)) : undefined,
    btwFork: api.btwFork ? (question, answer, folder, expected) => api.btwFork!(profile.id, question, answer, folder, generation(expected)) : undefined,
    fork: api.fork ? (keep, expected) => api.fork!(profile.id, keep, generation(expected)) : undefined,
    continueNew: api.continueNew ? expected => api.continueNew!(profile.id, generation(expected)) : undefined,
    ...(api.resume ? { resumeState: () => api.resume!.state(profile.id), resumeWait: () => api.resume!.wait(profile.id), resumeCancel: () => api.resume!.cancel(profile.id) } : {}),
    switchSpecialist: api.switchTo ? (executor, expected) => api.switchTo!(profile.id, executor, generation(expected)) : undefined,
    setSpecialistPick: api.pick ? (model, effort, expected) => api.pick!(profile.id, model, effort, generation(expected)) : undefined,
    voice: api.voice ? { start: (tap, expected) => api.voice!.start(profile.id, tap, generation(expected)), stop: api.voice.stop, cancel: api.voice.cancel } : undefined,
    rename: (id, title) => api.rename(profile.id, id, title),
    mark: api.mark ? (id, pinned, archived) => api.mark!(profile.id, id, pinned, archived) : undefined,
    remove: async id => {
      const result = await api.remove(profile.id, id);
      if (result.reset) return { ...result.reset, current: result.current };
      return result.current;
    },
    keyboard: () => {},
  };
}
