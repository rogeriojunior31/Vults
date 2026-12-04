import type { AgentDefaults, ChatProvider } from "../bridge";

/** The chat engine a profile's executor runs on: Antigravity is the ACP agent of that name. */
export const executorProvider = (d: AgentDefaults): ChatProvider =>
  d.executor === "api" ? "api" : d.executor === "antigravity" ? "acp:antigravity" : d.executor;
