// Tauri command wrappers for the deep memory's MCP entry in the agents' configs (MEM-31).
// Kept separate from ui/src/bridge.ts to stay strictly under the file-size ratchet.
import { invoke } from "@tauri-apps/api/core";
import type { InstallPreview } from "./bridge";

/** One agent's config, and whether `vults-memory` is in it. */
export type MemoryAgentStatus = {
  agent: string; path: string; installed: boolean; error: string | null;
  /** Whether its config takes `vults-memory`; without it the row is only its context switch. */
  mcp: boolean;
  /** Whether it takes the memory's context at each prompt; null with Lab memory-context off. */
  context: boolean | null;
  /** Whether that context also comes when a session starts. */
  contextAtStart: boolean;
};

export const memoryAgentsStatus = () => invoke<MemoryAgentStatus[]>("memory_agents_status");
export const memoryAgentsPreview = (agent: string, install: boolean) => invoke<InstallPreview>("memory_agents_preview", { agent, install });
/** Writes the reviewed diff; the dated backup's path when there was a file. */
export const memoryAgentsApply = (agent: string, install: boolean, fingerprint: string) =>
  invoke<string | null>("memory_agents_apply", { agent, install, fingerprint });
/** Gives one agent the memory's context at each prompt, or stops giving it. */
export const memoryContextSet = (agent: string, on: boolean) => invoke<void>("memory_context_set", { agent, on });
