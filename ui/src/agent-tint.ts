import type { SessionView } from "./view.gen";

/**
 * The band a session's bird wears, by its agent: the six the core names, and the other tools it
 * reports by name (`agent_name`), each with its own `--agent-<tint>` color, so a Cursor bird and a
 * Kimi bird no longer share the violet of "any other tool".
 */
export const TINTS = ["claude", "claude-desktop", "codex", "opencode", "qwen", "copilot", "antigravity", "cursor", "droid", "kimi", "grok", "hermes", "other"] as const;
export type Tint = (typeof TINTS)[number];

export function tintOf(s: Pick<SessionView, "agent" | "agent_name">): Tint {
  // Claude Desktop runs Claude Code, yet its birds are told apart from a terminal's.
  if (s.agent_name === "claude-desktop") return "claude-desktop";
  if (s.agent !== "other") return s.agent;
  const name = s.agent_name as Tint | null | undefined;
  return name && (TINTS as readonly string[]).includes(name) ? name : "other";
}

/** A session's agent as CSS classes: Claude Desktop keeps Claude's rules and adds its own color. */
export const agentClass = (s: Pick<SessionView, "agent" | "agent_name">): string =>
  tintOf(s) === "claude-desktop" ? "claude claude-desktop" : s.agent;
