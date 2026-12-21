// The Chat's left column: Zeca and the specialists, each with its face and what it does now; the
// one you talk to opens its latest conversations under it. Choosing a bird is choosing who the
// conversation beside it goes to: there is no separate recipient picker.
import type { AgentProfile, ConversationView } from "../../bridge";
import type { SessionView } from "../../view.gen";
import { el } from "../../dom";
import { locale, t } from "../../i18n";
import { icon } from "../../island/icons";
import { specialistSpriteSet } from "../../character/specialist";
import type { SpriteSet } from "../../character/sprites";
import { liveFace } from "./face";
import { specialistLiveState } from "./specialist-board";
import { recentStatus } from "./recent-status";
import "./roster.css";

export interface RosterActions {
  /** Zeca's figure, and a key that changes with his species, look and cast. */
  zeca: () => { on: boolean; set: SpriteSet; key: string };
  profiles: () => readonly AgentProfile[];
  sessions: () => readonly SessionView[];
  /** The bird whose conversation shows: a profile id, or null for Zeca. */
  active: () => string | null;
  /** The shown bird's saved conversations. */
  conversations: () => Promise<ConversationView[]>;
  select: (profile: AgentProfile | null) => void;
  open: (id: number) => void;
  fresh: () => void;
  /** Every conversation of the shown bird, with search, projects and each row's menu. */
  all: () => void;
  create?: () => void;
  routines?: { open: () => void; count: () => number };
  skills?: () => void;
  /** A turn runs: opening or starting another waits for it. */
  busy: () => boolean;
}

/** Conversations listed under the shown bird before *All conversations*. */
const SHOWN = 5;

/** When a conversation last moved, short: its time today, then Yesterday, a weekday, a date. */
function when(ms: number, now = new Date()): string {
  const date = new Date(ms);
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return t("Yesterday");
  if (now.getTime() - ms < 6 * 86_400_000) return date.toLocaleDateString(locale(), { weekday: "short" });
  return date.toLocaleDateString(locale(), { day: "numeric", month: "short" });
}

const nameOf = (p: AgentProfile) => p.built_in ? t(p.title) : p.title;

export function createRoster(on: RosterActions): { element: HTMLElement; refresh: () => void; focus: () => void; redraw: () => void } {
  const search = el("input", { class: "roster-search" });
  search.type = "search";
  const list = el("div", { class: "roster-list" });
  const foot = el("div", { class: "roster-foot" });
  const element = el("nav", { class: "roster" }, search, list, foot);
  let rows: ConversationView[] = [];
  let asked = 0;
  // Faces are drawn once per bird and look: a repaint keeps them moving instead of restarting.
  const faces = new Map<string, { key: string; canvas: HTMLCanvasElement; host: HTMLElement }>();

  const face = (id: string, key: string, set: SpriteSet, motion: () => string | null) => {
    const kept = faces.get(id);
    if (kept && kept.key === key) return kept;
    const host = el("span", { class: "roster-face" });
    const canvas = liveFace(set, 40, "roster-face-canvas", motion, host);
    host.append(canvas);
    const made = { key, canvas, host };
    faces.set(id, made);
    return made;
  };

  const threads = (query: string): HTMLElement | null => {
    const shown = rows.filter(c => !c.archived && (!query || c.title.toLowerCase().includes(query)))
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedMs - a.updatedMs);
    const first = shown.slice(0, SHOWN);
    // The conversation on screen is always listed, even past the first few.
    const current = shown.find(c => c.current);
    if (current && !first.includes(current)) first.push(current);
    const busy = on.busy();
    const items = first.map(c => {
      const b = el("button", { class: `roster-thread${c.current ? " on" : ""}`, onclick: () => { if (!c.current) on.open(c.id); } },
        c.pinned ? icon("pin", 11, 2) : null,
        el("span", { class: "roster-thread-title", text: c.title || t("New conversation") }),
        recentStatus(c),
        el("time", { class: "roster-thread-time", text: when(c.updatedMs) }));
      if (c.current) b.setAttribute("aria-current", "true");
      if (busy && !c.current) b.setAttribute("aria-disabled", "true");
      b.title = [c.title, c.folder, c.label].filter(Boolean).join("\n");
      b.dataset.conversation = String(c.id);
      return b;
    });
    const total = rows.filter(c => !c.archived).length;
    const fresh = el("button", { class: "roster-link", onclick: () => { if (!on.busy()) on.fresh(); } }, icon("plus", 12, 2), el("span", { text: t("New") }));
    fresh.setAttribute("aria-label", t("New conversation"));
    const all = total > first.length || rows.some(c => c.archived)
      ? el("button", { class: "roster-link roster-all", onclick: on.all }, el("span", { text: t("All conversations ({count})", { count: String(total) }) }), icon("arrowRight", 12, 2))
      : null;
    return el("div", { class: "roster-threads" }, ...items, el("div", { class: "roster-thread-foot" }, fresh, all));
  };

  const item = (id: string, name: string, line: string, tone: string, figure: ReturnType<typeof face>, active: boolean, choose: () => void, query: string) => {
    const who = el("button", { class: "roster-who", onclick: () => { if (!active) choose(); } },
      el("span", { class: `roster-face-wrap ${tone}` }, figure.host),
      el("span", { class: "roster-text" },
        el("span", { class: "roster-name", text: name }),
        el("span", { class: `roster-line ${tone}`, text: line })));
    who.dataset.recipient = id;
    if (active) who.setAttribute("aria-current", "true");
    who.title = `${name}\n${line}`;
    return el("div", { class: `roster-item${active ? " on" : ""}` }, who, active ? threads(query) : null);
  };

  // What the last paint showed. The roster is asked to repaint on every chat change and hover;
  // rebuilding unchanged rows would swap the button under a pressed mouse and lose the click.
  let shown = "";
  /** Archived specialists stay out of the list until asked for (a search finds them too). */
  let showArchived = false;
  const paint = (force = false) => {
    const query = search.value.trim().toLowerCase();
    const activeId = on.active();
    const sessions = on.sessions();
    const zeca = on.zeca();
    const said = JSON.stringify([query, activeId, zeca.on, zeca.key, on.busy(), on.routines?.count() ?? 0, locale(),
      on.profiles().map(p => [p.id, p.title, p.about, p.species, p.look, !!p.state?.archived, specialistLiveState(p, sessions).statusLine, specialistLiveState(p, sessions).tone]),
      rows.map(c => [c.id, c.title, c.current, c.pinned, c.archived, c.updatedMs, c.running, c.waiting, c.failed])]);
    if (!force && said + showArchived === shown) return;
    shown = said + showArchived;
    const parts: HTMLElement[] = [];
    const matches = (name: string, active: boolean) => !query || name.toLowerCase().includes(query)
      || active && rows.some(c => c.title.toLowerCase().includes(query));
    if (zeca.on && matches("Zeca", activeId === null)) {
      const f = face("zeca", zeca.key, zeca.set, () => null);
      parts.push(item("zeca", "Zeca", t("Your companion"), "is-zeca", f, activeId === null, () => on.select(null), query));
    }
    const create = on.create ? el("button", { class: "roster-add", onclick: on.create }, icon("plus", 14, 2)) : null;
    create?.setAttribute("aria-label", t("New specialist"));
    if (create) create.title = t("New specialist");
    parts.push(el("div", { class: "roster-head" }, el("span", { text: t("Specialists") }), create));
    let any = false;
    const row = (p: AgentProfile, archived: boolean) => {
      const name = nameOf(p);
      if (!matches(name, p.id === activeId)) return;
      any = true;
      const live = specialistLiveState(p, sessions);
      const f = face(p.id, `${p.species}/${p.look}`, specialistSpriteSet(p.species, p.look).set,
        () => specialistLiveState(p, on.sessions()).column === "working" ? "think" : null);
      const line = archived ? t("Archived, read only") : live.column === "asleep" ? ((p.built_in ? t(p.about) : p.about) || live.statusLine) : live.statusLine;
      parts.push(item(p.id, name, line, archived ? "is-asleep is-archived" : live.tone, f, p.id === activeId, () => on.select(p), query));
    };
    const archived = on.profiles().filter(p => p.state?.archived);
    for (const p of on.profiles()) if (!p.state?.archived) row(p, false);
    if (archived.length) {
      const open = showArchived || !!query || archived.some(p => p.id === activeId);
      const toggle = el("button", { class: "roster-archived", onclick: () => { showArchived = !showArchived; paint(); list.querySelector<HTMLElement>(".roster-archived")?.focus(); } },
        icon(open ? "chevronDown" : "chevron", 12, 2), el("span", { text: t("Archived ({count})", { count: archived.length }) }));
      toggle.setAttribute("aria-expanded", String(open));
      if (!query) parts.push(toggle);
      if (open) for (const p of archived) row(p, true);
    }
    if (!any && query) parts.push(el("p", { class: "roster-empty", text: t("No specialist or conversation matches “{query}”.", { query: search.value.trim() }) }));
    list.replaceChildren(...parts);
    const count = on.routines?.count() ?? 0;
    foot.replaceChildren(...[
      on.routines ? el("button", { class: "roster-foot-btn", onclick: on.routines.open }, icon("clock", 13, 2), el("span", { text: t("Scheduled tasks") }),
        count ? el("span", { class: "roster-count", text: String(count) }) : null) : null,
      on.skills ? el("button", { class: "roster-foot-btn", onclick: on.skills }, icon("zap", 13, 2), el("span", { text: t("Skills") })) : null,
    ].filter((b): b is HTMLButtonElement => !!b));
    foot.hidden = !on.routines && !on.skills;
  };

  const refresh = () => {
    search.placeholder = t("Search specialists and conversations");
    search.setAttribute("aria-label", t("Search specialists and conversations"));
    element.setAttribute("aria-label", t("Specialists"));
    paint();
    const mine = ++asked;
    void on.conversations().then(next => { if (mine === asked) { rows = next; paint(); } }, () => { if (mine === asked) { rows = []; paint(); } });
  };
  search.addEventListener("input", () => paint());
  search.addEventListener("keydown", e => { if (e.key === "Escape" && search.value) { e.preventDefault(); e.stopPropagation(); search.value = ""; paint(); } });
  // Up and Down walk the birds and their conversations, as a list does.
  list.addEventListener("keydown", e => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const all = [...list.querySelectorAll<HTMLButtonElement>("button")];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
  });
  // A figure's sheet arrived after its face was drawn: draw every face again.
  const redraw = () => { faces.clear(); paint(true); };
  return { element, refresh, focus: () => search.focus(), redraw };
}

/**
 * The Nest's left column: the roster, and Recent in its place on *All conversations*, with a Back
 * to the birds. Recent keeps its search, projects and each row's menu; its own Back still closes
 * the column in a narrow window. `load` reads the birds again: silently on hover, and on coming
 * into the roster with an error the user can retry, as the recipient picker did.
 */
export function rosterColumn(recent: { element: HTMLElement; refresh: () => void }, on: Omit<RosterActions, "all">, load: (silent: boolean) => unknown): { roster: ReturnType<typeof createRoster>; showAll: (open: boolean, returnFocus?: boolean) => void } {
  const showAll = (open: boolean, returnFocus = false) => {
    if (recent.element.classList.contains("all") === open) return;
    recent.element.classList.toggle("all", open);
    if (open) { recent.refresh(); recent.element.querySelector<HTMLInputElement>(".nest-recent-search")?.focus(); }
    else { roster.refresh(); if (returnFocus) recent.element.querySelector<HTMLElement>(".roster-who[aria-current]")?.focus(); }
  };
  const roster = createRoster({ ...on, all: () => showAll(true) });
  const label = el("span");
  const back = el("button", { class: "roster-back", onclick: () => showAll(false, true) }, icon("arrowLeft", 13, 2), label);
  const actions = recent.element.querySelector(".nest-recent-actions");
  actions?.prepend(back);
  actions?.after(roster.element);
  const refresh = roster.refresh;
  roster.refresh = () => { label.textContent = t("Specialists"); refresh(); };
  recent.element.addEventListener("pointerenter", () => { void load(true); });
  roster.element.addEventListener("focusin", (e: FocusEvent) => { if (!roster.element.contains(e.relatedTarget as Node | null)) void load(false); });
  return { roster, showAll };
}
