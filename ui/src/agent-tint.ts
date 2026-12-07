import type { SessionView } from "./view.gen";

/**
 * The band a session's bird wears, by its agent: the six the core names, and the other tools it
 * reports by name (`agent_name`), each with its own `--agent-<tint>` color, so a Cursor bird and a
 * Kimi bird no longer share the violet of "any other tool".
 */
export const TINTS = ["claude", "codex", "opencode", "qwen", "copilot", "antigravity", "cursor", "droid", "kimi", "grok", "hermes", "other"] as const;
export type Tint = (typeof TINTS)[number];

export function tintOf(s: Pick<SessionView, "agent" | "agent_name">): Tint {
  if (s.agent !== "other") return s.agent;
  const name = s.agent_name as Tint | null | undefined;
  return name && (TINTS as readonly string[]).includes(name) ? name : "other";
}
