// A wizard's step strip (t3code's Wizard): numbered steps, a check on the ones done, a ring on the
// current one, the rest muted. It only shows where the person is; the owner moves between steps.
import { el } from "./dom";
import { t } from "./i18n";
import { icon } from "./island/icons";

export function stepStrip(labels: string[], current: number): HTMLElement {
  const list = el("ol", { class: "steps" });
  list.setAttribute("aria-label", t("Steps"));
  labels.forEach((label, i) => {
    const state = i < current ? "done" : i === current ? "current" : "next";
    const item = el("li", { class: `step ${state}` }, el("span", { class: "step-mark" }, state === "done" ? icon("check", 12, 2.4) : el("span", { text: String(i + 1) })), el("span", { class: "step-label", text: label }));
    if (state === "current") item.setAttribute("aria-current", "step");
    list.append(item);
  });
  return list;
}
