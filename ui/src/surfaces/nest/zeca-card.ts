// Zeca is the roster's first row in the Specialists tab, and this card is his detail: on or off,
// his look, his memory and his chat. Settings → Zeca stays his one editor; this card only links there.
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";
import { zecaSet } from "../../island/flock";
import { faceCanvas } from "./face";

export interface ZecaCardActions {
  setOn: (on: boolean) => void;
  look: () => void;
  memory: () => void;
  chat: () => void;
  settings: () => void;
}

export function createZecaCard(on: ZecaCardActions) {
  const title = el("h2", { class: "zeca-card-title" });
  const about = el("p", { class: "note" });
  const toggle = el("button", { class: "btn secondary zeca-card-toggle" });
  const chat = el("button", { class: "btn primary" });
  const look = el("button", { class: "btn secondary" });
  const memory = el("button", { class: "btn secondary" });
  const settings = el("button", { class: "btn secondary" });
  for (const b of [toggle, chat, look, memory, settings]) b.type = "button";
  let zecaOn = false;
  const watchers: Array<() => void> = [];
  toggle.addEventListener("click", () => on.setOn(!zecaOn));
  chat.addEventListener("click", on.chat);
  look.addEventListener("click", on.look);
  memory.addEventListener("click", on.memory);
  settings.addEventListener("click", on.settings);
  const portrait = el("div", { class: "zeca-card-face" });
  const element = el("section", { class: "zeca-card" }, portrait,
    el("div", { class: "zeca-card-text" }, title, about),
    el("div", { class: "zeca-card-actions" }, chat, look, memory, settings, toggle));
  const paint = () => {
    // His species and look can change in Settings: drawn again with the words.
    portrait.replaceChildren(faceCanvas(zecaSet(), 96));
    portrait.classList.toggle("off", !zecaOn);
    title.textContent = "Zeca";
    about.textContent = zecaOn
      ? t("Your companion. He reads the flock, remembers what you teach him and never answers a permission.")
      : t("Zeca is off. Turn him on to chat with him and see his lines on the island.");
    toggle.textContent = zecaOn ? t("Turn Zeca off") : t("Turn Zeca on");
    toggle.setAttribute("aria-pressed", String(zecaOn));
    chat.replaceChildren(icon("chat", 13, 2), el("span", { text: t("Chat") }));
    look.textContent = t("Look");
    memory.textContent = t("Memory");
    settings.replaceChildren(icon("gear", 13, 2), el("span", { text: t("Settings") }));
    chat.hidden = memory.hidden = !zecaOn;
    // Off, turning him on is the one thing to do here.
    toggle.classList.toggle("primary", !zecaOn);
    toggle.classList.toggle("secondary", zecaOn);
    for (const watch of watchers) watch();
  };
  paint();
  return {
    element,
    relabel: paint,
    setOn(next: boolean) { zecaOn = next; paint(); },
    on: () => zecaOn,
    face: () => faceCanvas(zecaSet(), 44),
    watch(change: () => void) { watchers.push(change); },
  };
}
