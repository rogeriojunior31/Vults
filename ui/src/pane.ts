// A list beside the chosen item's detail (t3code's providers): groups, a mark, a name, one line and
// a dot per item. Every list and detail pane in the app is drawn here, so they all move the same way.
import { el } from "./dom";

export interface PaneItem {
  id: string;
  mark: Element;
  name: string;
  line: string;
  /** Beside the name, in mono: the version its CLI printed. */
  version?: string;
  dot?: HTMLElement;
  /** `data-setting`, so a repaint finds the item again (focus, Settings search). */
  setting?: string;
}

export interface PaneGroup {
  label: string;
  items: PaneItem[];
}

export interface PaneOptions {
  label: string;
  groups: PaneGroup[];
  selected: string | null;
  /** "follow": moving through the list shows each item, as a radio group does. "manual": arrows only
   *  move; Enter or a click chooses. Manual is for a list whose choice changes something. */
  activation: "follow" | "manual";
  choose: (id: string) => void;
  /** The chosen item's detail, and a class for its column. */
  detail: (HTMLElement | null)[];
  detailClass?: string;
  /** Extra class on the list, e.g. one that caps its height. */
  listClass?: string;
  /** Nothing to list yet: muted rows stand in for the items. */
  loading?: boolean;
  /** Below the items, outside their arrow keys: an action on the list itself (t3code's "+ Add"). */
  footer?: HTMLElement | null;
}

export function listPane(o: PaneOptions): HTMLElement {
  const follow = o.activation === "follow";
  const list = el("div", { class: `provider-list${o.listClass ? ` ${o.listClass}` : ""}` });
  list.setAttribute("role", follow ? "radiogroup" : "listbox");
  list.setAttribute("aria-label", o.label);
  const ids = o.groups.flatMap((g) => g.items.map((i) => i.id));
  // One stop in the Tab order: the chosen item, else the first.
  const tabStop = ids.includes(o.selected ?? "") ? o.selected : (ids[0] ?? null);
  const detail = el("div", { class: `provider-detail${o.detailClass ? ` ${o.detailClass}` : ""}` }, ...o.detail);
  if (o.loading) {
    list.setAttribute("aria-busy", "true");
    for (let i = 0; i < 4; i++) {
      const ghost = el("div", { class: "provider-item ghost" }, el("span", { class: "ghost-mark" }), el("span", { class: "provider-text" }, el("span", { class: "ghost-bar" }), el("span", { class: "ghost-bar short" })));
      ghost.setAttribute("aria-hidden", "true");
      list.append(ghost);
    }
  }
  for (const group of o.groups) {
    if (!group.items.length) continue;
    const heading = el("span", { class: "provider-group", text: group.label });
    list.append(heading);
    for (const item of group.items) {
      const on = item.id === o.selected;
      const b = el(
        "button",
        { class: `provider-item${on ? " on" : ""}` },
        item.mark,
        el(
          "span",
          { class: "provider-text" },
          el("span", { class: "provider-title" }, el("span", { class: "provider-name", text: item.name }), item.version ? el("span", { class: "provider-version", text: item.version }) : null),
          el("span", { class: "provider-state", text: item.line }),
        ),
        item.dot ?? null,
      );
      b.setAttribute("role", follow ? "radio" : "option");
      b.setAttribute(follow ? "aria-checked" : "aria-selected", String(on));
      b.tabIndex = item.id === tabStop ? 0 : -1;
      if (item.setting) b.dataset.setting = item.setting;
      b.addEventListener("click", (event) => {
        // Stacked: a click by mouse brings the detail it opened into view, once the page has repainted.
        if (event.detail > 0 && narrow(list)) scrollTo = o.label;
        if (item.id !== o.selected) return o.choose(item.id);
        if (scrollTo === o.label) {
          scrollTo = null;
          bringIntoView(detail);
        }
      });
      list.append(b);
    }
  }
  list.addEventListener("keydown", (event) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = [...list.querySelectorAll<HTMLButtonElement>(".provider-item")];
    if (!items.length) return;
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (at + step + items.length) % items.length;
    event.preventDefault();
    const target = items[next]!;
    for (const b of items) b.tabIndex = b === target ? 0 : -1;
    target.focus();
    if (follow) target.click();
  });
  if (o.footer) list.append(o.footer);
  // A repaint draws a new list: it opens where the old one was scrolled, so the chosen item stays in view.
  list.addEventListener("scroll", () => scrolled.set(o.label, list.scrollTop));
  const kept = scrolled.get(o.label);
  if (kept) queueMicrotask(() => (list.scrollTop = kept));
  if (scrollTo === o.label) {
    scrollTo = null;
    queueMicrotask(() => bringIntoView(detail));
  }
  return el("div", { class: "provider-pane" }, list, detail);
}

/** How far each list was scrolled, by its label. */
const scrolled = new Map<string, number>();
/** The list whose next repaint scrolls its detail into view. */
let scrollTo: string | null = null;

// The list sits above its detail when the pane is narrow (pane.css); its width says so.
const narrow = (list: HTMLElement) => (list.parentElement?.clientWidth ?? Infinity) < 560;
const bringIntoView = (detail: HTMLElement) => {
  if (!detail.isConnected) return;
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  detail.scrollIntoView?.({ behavior: still ? "auto" : "smooth", block: "nearest" });
};
