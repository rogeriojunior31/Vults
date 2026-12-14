// Tauri command wrappers for the deep memory's MCP entry in the agents' configs (MEM-31).
// Kept separate from ui/src/bridge.ts to stay strictly under the file-size ratchet.
import { invoke } from "@tauri-apps/api/core";
import type { InstallPreview } from "./bridge";

/** One agent's config, and whether `vults-memory` is in it. */
export type MemoryAgentStatus = { agent: "claude" | "codex"; path: string; installed: boolean; error: string | null };

export const memoryAgentsStatus = () => invoke<MemoryAgentStatus[]>("memory_agents_status");
export const memoryAgentsPreview = (agent: string, install: boolean) => invoke<InstallPreview>("memory_agents_preview", { agent, install });
/** Writes the reviewed diff; the dated backup's path when there was a file. */
export const memoryAgentsApply = (agent: string, install: boolean, fingerprint: string) =>
  invoke<string | null>("memory_agents_apply", { agent, install, fingerprint });
