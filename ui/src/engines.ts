// What the UI knows about each chat engine, in one table: its name, its maker's mark and its own
// sign-in. Code asks the table instead of comparing a provider to "claude" (ARCH-6); what an engine
// can do lives in capabilities.gen.ts. scripts/check-engine-branches.mjs keeps new branches out.
import { AGENTS } from "./agents.gen";

/** The engines Vults runs as their own CLI: each has an install / sign-in state and plan windows.
 *  Every other engine is an ACP agent (`acp:<id>`) or the API. */
export type CliEngine = "claude" | "codex";

interface CliEngineInfo {
  name: string;
  /** Its name in a sentence about the user's model ("Claude", not the CLI's name). */
  short: string;
  /** Whose mark the plan rows draw (brands.ts). */
  maker: string;
  /** With no model picked, the CLI takes any effort; others take only what all their models share. */
  anyEffortByDefault: boolean;
}

export const CLI_ENGINES: Readonly<Record<CliEngine, CliEngineInfo>> = {
  claude: { name: "Claude Code", short: "Claude", maker: "anthropic", anyEffortByDefault: true },
  codex: { name: "Codex", short: "Codex", maker: "openai", anyEffortByDefault: false },
};

export const isCliEngine = (p: string | null | undefined): p is CliEngine => p === "claude" || p === "codex";

/** The engines whose own sign-in Vults can open in a terminal, and the command it runs there: the
 *  registry's (agents.gen.ts), keyed as the chat names the engine. */
export const SIGN_IN: Readonly<Partial<Record<string, string>>> = Object.fromEntries(
  AGENTS.filter((a) => a.signIn && a.run !== "no").map((a) => [a.run === "acp" ? `acp:${a.id}` : a.id, a.signIn!]),
);
