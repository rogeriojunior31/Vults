import type { AgentDefaults, ChatProvider } from "../bridge";

/** The executors that run on the ACP agent of the same name (the app's SPECIALIST_ACP). */
export const ACP_EXECUTORS = ["antigravity", "grok"] as const;
export type AcpExecutor = typeof ACP_EXECUTORS[number];
const acpExecutor = (executor: string): AcpExecutor | undefined => ACP_EXECUTORS.find(e => e === executor);

/** The chat engine an executor runs on: Antigravity and Grok Build are the ACP agents of that name. */
export const executorEngine = (executor: string): ChatProvider =>
  executor === "local" || executor === "api" ? "api" : acpExecutor(executor) ? `acp:${executor}` : executor as ChatProvider;

/** The chat engine a profile's executor runs on. */
export const executorProvider = (d: AgentDefaults): ChatProvider => executorEngine(d.executor);

/** The executor a specialist's chat engine is saved as: Claude Code for any other. */
export const providerExecutor = (p: ChatProvider): "claude" | "codex" | AcpExecutor =>
  p === "codex" ? "codex" : ACP_EXECUTORS.find(e => p === `acp:${e}`) ?? "claude";

/** The ACP engines a specialist's chat offers: Grok Build only while its Lab lists it among the
 *  chat's engines (or it is the conversation's own). */
export const specialistAcp = (engines: ChatProvider[], current: ChatProvider): ChatProvider[] =>
  ["acp:antigravity", ...(engines.includes("acp:grok") || current === "acp:grok" ? ["acp:grok" as const] : [])];

/** A specialist on Claude Code with no model pinned runs on Codex when only Codex is signed in
 * (the app's best_defaults): the chat says so before the first message. */
export const fallsBackToCodex = (d: AgentDefaults, e: { claude: string; codex: string } | null): boolean =>
  d.executor === "claude" && !d.model && !!e && e.claude !== "signed-in" && e.codex === "signed-in";
