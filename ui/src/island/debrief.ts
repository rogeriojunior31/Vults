// What Zeca says unasked (K1) and the debrief on return (K2). The core decides, with its hour's
// budget and the user's choice, whether a line may bring the island forward; the island only
// follows `speak`. Cards never pass through here: they open the island on their own path.
import type { DebriefView } from "../view.gen";
import { el } from "../dom";
import { t } from "../i18n";
import { icon } from "./icons";

/** Whether a line may open the island by itself. A view from before K1 has no `speak`: it may. */
export const speaks = (line: { speak?: boolean } | null | undefined): boolean => !!line && line.speak !== false;

/** The debrief in Quick's news: the held lines, then last night's debrief said as Zeca's reading;
 *  × reads it. */
export function debriefBox(d: DebriefView, dismiss: () => void): HTMLElement {
  const close = el("button", { class: "icon-btn", onclick: dismiss }, icon("close", 11));
  close.title = t("Dismiss");
  close.setAttribute("aria-label", t("Dismiss the debrief"));
  const body = el("div", { class: "debrief-body" },
    el("strong", { class: "debrief-title", text: t("While you were away") }),
    ...d.lines.map(line => el("span", { class: "digest-text", text: line })),
    ...(d.night ? [
      el("span", { class: "debrief-night-label", text: t("Zeca's reading of the last days' summaries:") }),
      el("span", { class: "digest-text debrief-night", text: d.night }),
    ] : []));
  const box = el("div", { class: "digest debrief" }, icon("moon", 13), body, close);
  box.setAttribute("role", "status");
  return box;
}

/** Shown once: once the open island has shown a debrief, folding it reads it, and it never comes
 *  back. `step` is called on every render; it says when to dismiss. */
export class DebriefOnce {
  private shown: number | null = null;

  step(d: DebriefView | null | undefined, onScreen: boolean): boolean {
    if (!d) {
      this.shown = null;
      return false;
    }
    if (onScreen) {
      this.shown = d.seq;
      return false;
    }
    if (this.shown === d.seq) {
      this.shown = null;
      return true;
    }
    return false;
  }
}
