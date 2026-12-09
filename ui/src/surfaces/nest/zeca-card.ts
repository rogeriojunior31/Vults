// Zeca is the roster's first row in the Specialists tab, and this card is his detail: on or off,
// his look (picked here), his memory and his chat. Settings → Zeca keeps the rest of his options.
import { fullSet } from "../../character/casts";
import { perchOf } from "../../character/zeca";
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";
import { zecaLook, zecaSet, zecaSpecies } from "../../island/flock";
import { greetOnHover, liveFigures } from "../settings/figures";
import { faceCanvas } from "./face";
import { zecaLookPicker, type ZecaLookChoice } from "./zeca-look";

export interface ZecaCardActions {
  setOn: (on: boolean) => void;
  dress: (next: ZecaLookChoice) => Promise<void>;
  memory: () => void;
  chat: () => void;
  settings: () => void;
}

/** The portrait's height: his whole body, bird or character, at whole pixels. */
const PORTRAIT = 150;

export function createZecaCard(on: ZecaCardActions) {
  const title = el("h2", { class: "zeca-card-title" });
  const about = el("p", { class: "note" });
  const toggle = el("button", { class: "btn secondary zeca-card-toggle" });
  const chat = el("button", { class: "btn primary" });
  const look = el("button", { class: "btn secondary" });
  const memory = el("button", { class: "btn secondary" });
  const settings = el("button", { class: "btn secondary" });
  for (const b of [toggle, chat, look, memory, settings]) b.type = "button";
  const picker = el("div", { class: "zeca-card-look" });
  picker.id = "zeca-card-look";
  picker.hidden = true;
  look.setAttribute("aria-controls", picker.id);
  let zecaOn = false;
  // What the portrait and the picker were drawn for: a relabel that changes neither keeps them,
  // with the pointer's greeting and the picker's scroll.
  let drawnFor = "";
  let scrollToWorn = false;
  const watchers: Array<() => void> = [];
  toggle.addEventListener("click", () => on.setOn(!zecaOn));
  chat.addEventListener("click", on.chat);
  look.addEventListener("click", () => { picker.hidden = !picker.hidden; drawnFor = ""; paint(); });
  memory.addEventListener("click", on.memory);
  settings.addEventListener("click", on.settings);
  const portrait = el("div", { class: "zeca-card-face" });
  const element = el("section", { class: "zeca-card" }, portrait,
    el("div", { class: "zeca-card-text" }, title, about),
    el("div", { class: "zeca-card-actions" }, chat, look, memory, settings, toggle),
    picker);
  const drawPortrait = () => {
    const set = fullSet(zecaSet());
    const scale = Math.max(1, Math.floor(PORTRAIT / (perchOf(set) + 8)));
    const [canvas] = liveFigures([set], scale, 4);
    canvas!.setAttribute("role", "img");
    canvas!.setAttribute("aria-label", t("Zeca, in the look you picked"));
    portrait.replaceChildren(canvas!);
    greetOnHover(portrait, canvas!);
  };
  const paint = () => {
    const key = `${zecaSpecies()}|${zecaLook() ?? ""}`;
    if (key !== drawnFor) {
      drawnFor = key;
      drawPortrait();
      if (!picker.hidden) picker.replaceChildren(zecaLookPicker(zecaSpecies(), zecaLook(), on.dress));
      scrollToWorn = !picker.hidden;
    }
    portrait.classList.toggle("off", !zecaOn);
    title.textContent = "Zeca";
    about.textContent = zecaOn
      ? t("Your companion. He reads the flock, remembers what you teach him and never answers a permission.")
      : t("Zeca is off. Turn him on to chat with him and see his lines on the island.");
    toggle.textContent = zecaOn ? t("Turn Zeca off") : t("Turn Zeca on");
    toggle.setAttribute("aria-pressed", String(zecaOn));
    chat.replaceChildren(icon("chat", 13, 2), el("span", { text: t("Chat") }));
    look.textContent = t("Look");
    look.setAttribute("aria-expanded", String(!picker.hidden));
    look.classList.toggle("on", !picker.hidden);
    memory.textContent = t("Memory");
    settings.replaceChildren(icon("gear", 13, 2), el("span", { text: t("Settings") }));
    settings.title = t("Zeca's other options, in Settings");
    chat.hidden = memory.hidden = !zecaOn;
    // Off, turning him on is the one thing to do here.
    toggle.classList.toggle("primary", !zecaOn);
    toggle.classList.toggle("secondary", zecaOn);
    for (const watch of watchers) watch();
    // After the watchers: one re-seats the card in the roster, and a moved node loses its scroll.
    if (scrollToWorn) {
      scrollToWorn = false;
      // The one he wears may sit eras down the list.
      const list = picker.querySelector<HTMLElement>(".zeca-look-figures"), worn = picker.querySelector(".species.on");
      if (list && worn) list.scrollTop += worn.getBoundingClientRect().top - list.getBoundingClientRect().top - 24;
    }
  };
  paint();
  return {
    element,
    relabel: () => { drawnFor = ""; paint(); },
    setOn(next: boolean) { zecaOn = next; paint(); },
    on: () => zecaOn,
    face: () => faceCanvas(zecaSet(), 44),
    watch(change: () => void) { watchers.push(change); },
  };
}
