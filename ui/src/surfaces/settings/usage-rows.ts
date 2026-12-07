// The plan-usage switches (each a gate feature of its own): in General beside the prices, and in each
// agent's Status on Agents, so usage is set where the agent is. One row, the same words, both places.
import { Bridge } from "../../bridge";
import { t } from "../../i18n";
import { labOn } from "../../labs";
import { row, toggle, withDefault } from "./pieces";
import type { SettingsPageContext } from "./pages/context";

export type UsageAgent = "claude" | "codex" | "antigravity" | "grok";

export const hasUsage = (kind: string): kind is UsageAgent => ["claude", "codex", "antigravity", "grok"].includes(kind);

export function usageRow(ctx: SettingsPageContext, kind: UsageAgent): HTMLElement {
  const { state } = ctx;
  // With WSL distros on, a switch also covers the accounts signed in there: said where it is turned on.
  const wsl = labOn(state.labs, "wsl");
  if (kind === "codex")
    return row(
      t("Codex usage"),
      wsl
        ? t("Shows your Codex plan's usage. Asks codex every 5 minutes, which reaches OpenAI; the codex of each WSL distro you turned on is asked too, for the account signed in there. Off, nothing is asked.")
        : t("Shows your Codex plan's usage. Asks codex every 5 minutes, which reaches OpenAI. Off, nothing is asked."),
      toggle(withDefault("codexUsage", state.codexUsage), async (on) => {
        await Bridge.setCodexUsage(on);
        state.codexUsage = on;
      }),
    );
  if (kind === "antigravity")
    return row(
      t("Antigravity usage"),
      t("Shows your Antigravity plan's usage. Asks agy every few minutes, which reaches Google. Off, nothing is asked."),
      toggle(withDefault("antigravityUsage", state.antigravityUsage), async (on) => {
        await Bridge.setAntigravityUsage(on);
        state.antigravityUsage = on;
      }),
    );
  if (kind === "grok")
    return row(
      t("Grok usage"),
      t("Shows your Grok plan's weekly limit. Asks grok every few minutes, which reaches xAI. Off, nothing is asked."),
      toggle(withDefault("grokUsage", state.grokUsage), async (on) => {
        await Bridge.setGrokUsage(on);
        state.grokUsage = on;
      }),
    );
  return row(
    t("Claude usage"),
    wsl
      ? t("Reads your Claude plan's usage via Claude Code every 5 minutes, and its banked resets with Claude Code's sign-in, sent only to Anthropic; no prompt sent, nothing spent without your click. The same is read for the Claude Code of each WSL distro you turned on, with the sign-in of that distro's Claude Code. Session reports work when off.")
      : t("Reads your Claude plan's usage via Claude Code every 5 minutes, and its banked resets with Claude Code's sign-in, sent only to Anthropic; no prompt sent, nothing spent without your click. Session reports work when off."),
    toggle(withDefault("claudeUsage", state.claudeUsage), async (on) => {
      await Bridge.setClaudeUsage(on);
      state.claudeUsage = on;
    }),
  );
}
