// What every chat reads and does the same whoever speaks (Zeca or a specialist): folders, the @
// search, worktrees, engines, models, sign-in, pasted files. Each surface spreads it into its
// backend, so a chat feature built on these reaches every recipient without wiring of its own.
import { Bridge } from "../bridge";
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
