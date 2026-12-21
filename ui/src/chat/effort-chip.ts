// The composer's effort chip: the effort the next turn runs at, one click to change, beside the
// model chip. The model picker keeps its own effort row; this is the shortcut. It only draws:
// the chat owns the pick and `choose` sends it the same way the picker does.
import { el } from "../dom";
import { t } from "../i18n";
import { icon } from "../island/icons";
import { EFFORTS } from "./model-picker";
import "./effort-chip.css";

export interface EffortChipView {
  /** What the running model takes; none hides the chip. */
  efforts: string[];
  /** The effort that runs; null when the CLI does not say (its default). */
  current: string | null;
  disabled: boolean;
}

export function createEffortChip(choose: (effort: string | null) => void): { element: HTMLElement; paint: (v: EffortChipView) => void } {
  const button = el("button", { class: "place effort-chip" });
  button.setAttribute("aria-haspopup", "menu");
  const menu = el("div", { class: "menu effort-menu" });
  menu.setAttribute("role", "menu");
  const element = el("div", { class: "effort-box" }, button, menu);
  let view: EffortChipView = { efforts: [], current: null, disabled: true };
  let open = false;
  const name = (e: string | null) => e ? t(EFFORTS[e] ?? e) : t("Default");
  const items = () => [...menu.querySelectorAll<HTMLElement>(".menu-item")];
  const setOpen = (next: boolean, focus: "item" | "button" | null = null) => {
    open = next && !view.disabled;
    menu.classList.toggle("on", open);
    button.setAttribute("aria-expanded", String(open));
    if (open && focus === "item") (items().find(n => n.getAttribute("aria-checked") === "true") ?? items()[0])?.focus();
    if (!open && focus === "button") button.focus();
  };
  button.addEventListener("click", () => setOpen(!open, "item"));
  menu.addEventListener("keydown", e => {
    const all = items(), at = all.indexOf(document.activeElement as HTMLElement);
    const n = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : null;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false, "button"); return; }
    if (e.key === "Tab") { setOpen(false); return; }
    if (n === null) return;
    e.preventDefault();
    all[(n + all.length) % all.length]?.focus();
  });
  // A press anywhere else closes it, as the composer's other menus do.
  document.addEventListener("pointerdown", e => { if (open && !element.contains(e.target as Node)) setOpen(false); }, true);
  const paint = (v: EffortChipView) => {
    view = v;
    element.hidden = !v.efforts.length;
    button.disabled = v.disabled;
    button.replaceChildren(icon("bars", 13, 2), el("span", { text: name(v.current) }), icon("chevronDown", 11, 2.2));
    const words = t("Effort: {effort}", { effort: name(v.current) });
    button.title = words;
    button.setAttribute("aria-label", words);
    // A "Default" only when the CLI does not say which effort it runs at, as in the picker.
    const options: (string | null)[] = [...(v.current ? [] : [null]), ...v.efforts];
    menu.replaceChildren(el("span", { class: "menu-label", text: t("Effort") }), ...options.map(e => {
      const on = e === v.current;
      const item = el("button", { class: `menu-item effort-option${on ? " on" : ""}`, onclick: () => { setOpen(false, "button"); if (!on) choose(e); } },
        el("span", { text: name(e) }), on ? icon("check", 13, 2.2) : null);
      item.setAttribute("role", "menuitemradio");
      item.setAttribute("aria-checked", String(on));
      item.tabIndex = -1;
      return item;
    }));
    menu.setAttribute("aria-label", t("Effort"));
    if (v.disabled || !v.efforts.length) setOpen(false);
  };
  return { element, paint };
}
