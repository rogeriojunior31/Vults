// One sentence and one dot for how each engine and API provider stands, so every list says it the
// same way (t3code's provider summary). Each headline is a whole sentence of its own.
import { el } from "../../dom";
import { t } from "../../i18n";
import type { ApiProvider } from "../../bridge";

export type Dot = "ok" | "warn" | "off" | "unknown";

export interface Summary {
  dot: Dot;
  headline: string;
}

/** An API provider: its key, or the local model it needs. */
export function apiSummary(p: ApiProvider): Summary {
  if (p.local) return { dot: "ok", headline: t("Runs on this computer; no key needed.") };
  return p.hasKey ? { dot: "ok", headline: t("Key saved in the system keyring.") } : { dot: "off", headline: t("No key yet.") };
}

export function dot(kind: Dot): HTMLElement {
  const d = el("span", { class: `status-dot ${kind}` });
  d.setAttribute("aria-hidden", "true");
  return d;
}
