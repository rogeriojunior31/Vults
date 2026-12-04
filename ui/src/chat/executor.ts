import type { AgentDefaults, ChatProvider } from "../bridge";

/** The chat engine a profile's executor runs on: Antigravity is the ACP agent of that name. */
export const executorProvider = (d: AgentDefaults): ChatProvider =>
  d.executor === "api" ? "api" : d.executor === "antigravity" ? "acp:antigravity" : d.executor;

/** A specialist on Claude Code with no model pinned runs on Codex when only Codex is signed in
 * (the app's best_defaults): the chat says so before the first message. */
export const fallsBackToCodex = (d: AgentDefaults, e: { claude: string; codex: string } | null): boolean =>
  d.executor === "claude" && !d.model && !!e && e.claude !== "signed-in" && e.codex === "signed-in";
