// A long message of yours folds to its first lines, as a chat does, so the reply under it stays in
// view. Opened, it stays open while the conversation repaints (the log redraws its nodes).
import { el } from "../dom";
import { t } from "../i18n";

const opened = new Set<string>();
const long = (text: string) => text.length > 500 || text.split("\n").length > 8;

export function youText(text: string): HTMLElement {
  const body = el("span", { class: "you-text", text });
  if (!long(text)) return body;
  const box = el("span", { class: "you-long" }, body);
  const toggle = el("button", { class: "msg-link you-more", onclick: () => {
    if (opened.has(text)) opened.delete(text); else opened.add(text);
    paint();
  } });
  const paint = () => {
    const open = opened.has(text);
    box.classList.toggle("folded", !open);
    toggle.textContent = open ? t("Show less") : t("Show whole message");
    toggle.setAttribute("aria-expanded", String(open));
  };
  paint();
  box.append(toggle);
  return box;
}
