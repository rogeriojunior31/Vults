// Settings → General, *Open links in* (B1): the system browser, or Vults' preview window while
// its Lab is on. A Ctrl+click always takes the system browser (links.ts).
import { el } from "../../dom";
import { t } from "../../i18n";
import type { OpenLinks } from "../../links";
import { row, saveSetting } from "./pieces";

/** Where links open now: the preview only while its Lab is on, whatever was chosen. */
export function linksOpenIn(chosen: OpenLinks, previewLab: boolean): OpenLinks {
  return chosen === "preview" && previewLab ? "preview" : "system";
}

/** The row: two choices; the preview's is offered only while its Lab is on. */
export function openLinksRow(chosen: OpenLinks, previewLab: boolean, change: (to: OpenLinks) => Promise<void>): HTMLElement {
  const current = linksOpenIn(chosen, previewLab);
  const box = el("div", { class: "segmented" });
  box.dataset.setting = "openLinks";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", t("Open links in"));
  const choices: { value: OpenLinks; label: string }[] = [
    { value: "system", label: t("System browser") },
    { value: "preview", label: t("Preview window") },
  ];
  const buttons = choices.map(c => {
    const b = el("button", { text: c.label, onclick: () => {
      if (b.getAttribute("aria-pressed") === "true" || b.disabled) return;
      const before = choices.find((_, i) => buttons[i].getAttribute("aria-pressed") === "true")?.value ?? current;
      paint(c.value);
      saveSetting(box, () => change(c.value), () => paint(before));
    } });
    b.type = "button";
    b.dataset.value = c.value;
    if (c.value === "preview" && !previewLab) b.disabled = true;
    return b;
  });
  const paint = (value: OpenLinks) => buttons.forEach((b, i) => {
    b.classList.toggle("on", choices[i].value === value);
    b.setAttribute("aria-pressed", String(choices[i].value === value));
  });
  paint(current);
  box.append(...buttons);
  return row(
    t("Open links in"),
    previewLab
      ? t("Links from cards, Connections and a session's local servers open here. Ctrl+click always opens the system browser.")
      : t("Links open in the system browser. Turn on the preview window in Settings → Labs to open them in Vults instead."),
    box,
  );
}
