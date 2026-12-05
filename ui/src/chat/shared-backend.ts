// What every chat reads and does the same whoever speaks (Zeca or a specialist): folders, the @
// search, worktrees, engines, models, sign-in, pasted files. Each surface spreads it into its
// backend, so a chat feature built on these reaches every recipient without wiring of its own.
import { Bridge, type ActorId, type ChatAnswer, type ChatDraft } from "../bridge";
import type { ChatBackend } from "./types";

export const sharedChat = {
  models: (provider, folder) => Bridge.chatModels(provider, folder),
  engines: (folder) => Bridge.chatEngines(folder),
  signIn: (provider, folder) => Bridge.chatSignIn(provider, folder),
  paths: (folder, query) => Bridge.chatPaths(folder, query),
  paste: (name, bytes) => Bridge.chatPaste(name, bytes),
  pickFolder: (title) => Bridge.chatPickFolder(title),
  checkFolder: (path) => Bridge.chatCheckFolder(path),
  recentFolders: () => Bridge.chatRecentFolders(),
  worktreePlan: (folder) => Bridge.chatWorktreePlan(folder),
  worktreeAdd: (folder, path, branch) => Bridge.chatWorktreeAdd(folder, path, branch),
  openSettings: () => void Bridge.openSettings("chat"),
} satisfies Partial<ChatBackend>;

/** One conversation's own actions, for Zeca's chat or a profile's: the same commands, by who speaks. */
export function actorChat(actor: ActorId) {
  return {
    decide: (id: string, answer: ChatAnswer) => Bridge.conversationDecide(actor, id, answer),
    reply: (id: string, text: string) => Bridge.conversationReply(actor, id, text),
    steer: (text: string, generation?: number) => Bridge.conversationSteer(actor, text, generation ?? 0),
    stop: () => Bridge.conversationStop(actor),
    rename: (id: number, title: string) => Bridge.conversationRename(actor, id, title),
    chooseFiles: (title: string, generation?: number) => Bridge.conversationPickFiles(actor, generation ?? 0, title),
    open: (id: number, generation?: number) => Bridge.conversationOpen(actor, id, generation),
    saveDraft: (draft: ChatDraft, generation?: number) => Bridge.conversationDraftSet(actor, draft, generation),
    /** Whether it was the one shown, and a specialist's fresh view then. */
    remove: (id: number) => Bridge.conversationDelete(actor, id),
    checkpoints: () => Bridge.chatCheckpoints(actor),
    rewindPreview: (keepTurns: number, undo?: boolean) => Bridge.chatRewindPreview(actor, keepTurns, undo),
    rewind: (keepTurns: number, restoreFiles: boolean, seenMark: string | null, generation?: number, undo?: boolean) => Bridge.chatRewind(actor, keepTurns, restoreFiles, seenMark, generation, undo),
    btw: (question: string, folder: string | null, generation?: number) => Bridge.chatBtw(actor, question, folder, generation),
    btwFork: (question: string, answer: string, folder: string | null, generation?: number) => Bridge.chatBtwFork(actor, question, answer, folder, generation),
    fork: (keep: number, generation?: number) => Bridge.chatFork(keep, generation, actor),
    continueNew: (generation?: number) => Bridge.chatContinue(generation, actor),
  };
}
