// One sentence and one dot for how each agent and API provider stands, so every list, badge and
// status row says it the same way (t3code's provider summary). Each headline is a whole sentence of its own.
import { el } from "../../dom";
import { t } from "../../i18n";
import type { ApiProvider, InstallStatus, ProviderSnapshot } from "../../bridge";

export type Dot = "ok" | "warn" | "off" | "unknown";

export interface Summary {
  dot: Dot;
  headline: string;
}

/** An agent in the list and on its card: its setup first, then its sign-in. */
export function agentSummary(s: InstallStatus | null | undefined, snap?: ProviderSnapshot): Summary {
  if (!s) return { dot: "unknown", headline: t("Checking…") };
  if (s.error) return { dot: "warn", headline: t("Can't read") };
  if (!s.installed) return { dot: "off", headline: t("Not connected yet") };
  if (s.codex?.error) return { dot: "warn", headline: t("Codex's config unreadable") };
  if (s.codex?.hooksDisabled) return { dot: "warn", headline: t("Hooks off in Codex") };
  if (s.codex && s.codex.untrusted > 0) return { dot: "warn", headline: t("{n} to trust", { n: s.codex.untrusted }) };
  if (s.outdated) return { dot: "warn", headline: t("Update available") };
  if (snap?.state === "signed-out") return { dot: "warn", headline: t("Not signed in") };
  return { dot: "ok", headline: t("Connected") };
}

/** Where its CLI stands, the detail's Status row: found, answering, signed in. */
export function snapshotSummary(s: ProviderSnapshot): Summary {
  switch (s.state) {
    case "missing":
      return { dot: "off", headline: s.distro ? t("Not installed in {distro}.", { distro: s.distro }) : t("Not installed on this computer.") };
    case "timed-out":
      return { dot: "warn", headline: t("It did not answer in time.") };
    case "failed":
      return { dot: "warn", headline: t("It answered with an error.") };
    case "signed-out":
      return { dot: "warn", headline: t("Installed, not signed in.") };
    default:
      return s.signedIn ? { dot: "ok", headline: t("Signed in and ready.") } : { dot: "unknown", headline: t("Installed. Sign-in is checked in its own app.") };
  }
}

/** An API provider: its key, or the local model it needs. */
export function apiSummary(p: ApiProvider): Summary {
  if (p.local) return { dot: "ok", headline: t("Runs on this computer; no key needed.") };
  return p.hasKey ? { dot: "ok", headline: t("Key saved in the system keyring.") } : { dot: "off", headline: t("No key yet.") };
}

/** The version a CLI printed, without the name some add after it ("2.1.3 (Claude Code)"). */
export const shortVersion = (v: string | null | undefined): string | undefined => v?.trim().split(/\s+/)[0] || undefined;

export function dot(kind: Dot): HTMLElement {
  const d = el("span", { class: `status-dot ${kind}` });
  d.setAttribute("aria-hidden", "true");
  return d;
}
