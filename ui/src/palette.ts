// The command palette (ADR 0006): Ctrl+K in the island and the Nest. It jumps to a
// session, puts `/continue` or `/remember` in the chat to finish, and opens a
// tab. It never answers a card (D1): a session that waits only leads to its card.
import { el } from "./dom";
import { t } from "./i18n";
import type { SessionView } from "./view.gen";
import { sessionName } from "./island/views";
import { PAGES, pageShown } from "./surfaces/settings/pages";
import { SETTINGS_INDEX } from "./surfaces/settings/search-index.gen";
import { settingsRowLink } from "./surfaces/settings/search";
import { THEMES } from "./theme";
import type { Theme } from "./bridge";

export interface PaletteItem {
  label: string;
  hint: string;
  run: () => void;
  /** More words it is found by (a setting's English title, under the user's language). */
  terms?: string;
  /** Listed only once something is typed: a hundred Settings rows would bury the rest. */
  searchOnly?: boolean;
}

/** A Settings place's page, for the row's hint: a Dictation section reads as Dictation. */
const placePage = (place: string) => PAGES.find(p => p.id === place) ?? (place.startsWith("dictation") ? PAGES.find(p => p.id === "dictation") : undefined);

/** What the palette can do where it opens. */
export interface PaletteContext {
  sessions: SessionView[];
  /** Puts a session in front. */
  focus: (s: SessionView) => void;
  /** Brings up the card this session waits on (the island's, or the Nest's Flock). */
  review: (s: SessionView) => void;
  /** The chat, with a command started for the user to finish; only with Zeca on. */
  command: ((text: string) => void) | null;
  /** Opens a tab of the Nest by its id. */
  tab: (id: string) => void;
  /** The saved conversations, to open one; only where the chat lives. */
  conversations?: { id: number; title: string; label: string }[];
  open?: (id: number) => void;
  /** A new conversation in the chat. */
  fresh?: () => void;
  /** Opens a Settings page by its id. */
  settings?: (page: string) => void;
  /** The Labs that are on: a Settings page behind one is offered only then. */
  labs?: Record<string, boolean>;
  /** Switches the theme, and the one in use (not offered again). */
  theme?: { set: (theme: Theme) => void; current: Theme };
}

/** Each palette's list gets its own id, for its input's `aria-controls`. */
let palettes = 0;

const waits = (s: SessionView) => s.status === "approval" || s.status === "question" || s.waiting === true;

/** Everything the palette offers, sessions first. */
export function paletteItems(c: PaletteContext): PaletteItem[] {
  const sessions = c.sessions.map((s) => ({
    label: sessionName(s),
    hint: waits(s) ? t("Review its card") : [s.branch, s.step].filter(Boolean).join(" · ") || t("Put this session in front"),
    run: () => (waits(s) ? c.review(s) : c.focus(s)),
  }));
  const run = c.command;
  const commands = run
    ? [
        { label: "/continue", hint: t("Hand off to a session that stopped"), run: () => run("/continue ") },
        { label: "/remember", hint: t("Keep a fact for Zeca"), run: () => run("/remember ") },
      ]
    : [];
  const tabs: [string, string][] = [
    ["flock", t("Open the Flock")],
    ["specialists", t("Open Specialists")],
    ...(run ? ([["chat", t("Open the Chat")]] as [string, string][]) : []),
    ["dictation", t("Open Dictation")],
    ["connections", t("Open Connections")],
    ["activity", t("Open Activity")],
  ];
  const fresh = c.fresh;
  const create = run && fresh ? [{ label: t("New conversation"), hint: t("In the Chat"), run: fresh }] : [];
  const open = c.open;
  const saved = run && open ? (c.conversations ?? []).slice(0, 50).map((conv) => ({ label: conv.title, hint: t("Conversation · {engine}", { engine: conv.label }), run: () => open(conv.id) })) : [];
  const settings = c.settings;
  const pages = settings ? PAGES.filter((p) => pageShown(p.id, c.labs ?? {})).map((p) => ({ label: t(p.label), hint: t("Settings"), run: () => settings(p.id) })) : [];
  // Every row Settings' own search finds, by the same generated index: it opens at that row.
  const rows: PaletteItem[] = settings
    ? SETTINGS_INDEX.flatMap((row, i) => {
        const page = placePage(row.place);
        if (!page || !pageShown(page.id, c.labs ?? {})) return [];
        return [{ label: t(row.title), hint: t("Settings · {page}", { page: t(page.label) }), terms: row.title, searchOnly: true, run: () => settings(settingsRowLink(i)) }];
      })
    : [];
  const theme = c.theme;
  const themes: PaletteItem[] = theme
    ? THEMES.filter(([id]) => id !== theme.current).map(([id, name]) => ({ label: t("Theme: {name}", { name: t(name) }), hint: t("Switch theme"), run: () => theme.set(id) }))
    : [];
  return [...sessions, ...commands, ...create, ...tabs.map(([id, label]) => ({ label, hint: t("In the Nest"), run: () => c.tab(id) })), ...saved, ...pages, ...themes, ...rows];
}

/** `close` runs on a choice or Esc; `resized` after the list is drawn again (the island measures). */
export function createPalette(close: () => void, resized: () => void = () => {}): {
  element: HTMLElement;
  open: (items: PaletteItem[]) => void;
  update: (items: PaletteItem[]) => void;
} {
  const input = el("input", { class: "palette-input" });
  input.type = "text";
  input.autocomplete = "off";
  input.spellcheck = false;
  const list = el("ul", { class: "palette-list" });
  list.setAttribute("role", "listbox");
  list.id = `palette-list-${++palettes}`;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "true");
  input.setAttribute("aria-controls", list.id);
  const foot = el("p", { class: "palette-foot" });
  const element = el("div", { class: "palette" }, input, list, foot);
  element.setAttribute("role", "dialog");
  let items: PaletteItem[] = [];
  let shown: PaletteItem[] = [];
  let at = 0;
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    shown = items.filter((i) => (q ? `${i.label} ${i.hint} ${i.terms ?? ""}`.toLowerCase().includes(q) : !i.searchOnly));
    at = Math.min(at, Math.max(0, shown.length - 1));
    list.replaceChildren(
      ...shown.map((item, i) => {
        const li = el("li", { class: `palette-item${i === at ? " on" : ""}` }, el("span", { class: "palette-label", text: item.label }), el("span", { class: "palette-hint", text: item.hint }));
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(i === at));
        li.id = `${list.id}-${i}`;
        li.addEventListener("click", () => choose(item));
        return li;
      }),
      ...(shown.length ? [] : [el("li", { class: "palette-none", text: t("Nothing matches.") })]),
    );
    if (shown.length) input.setAttribute("aria-activedescendant", `${list.id}-${at}`);
    else input.removeAttribute("aria-activedescendant");
    resized();
  };
  const choose = (item: PaletteItem) => {
    close();
    item.run();
  };
  input.addEventListener("input", () => {
    at = 0;
    draw();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = Math.max(1, shown.length);
      at = (at + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      draw();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const item = shown[at];
      if (item) choose(item);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  });
  return {
    element,
    /** New items for the open palette, keeping what was typed (a list that came later). */
    update: (next: PaletteItem[]) => {
      items = next;
      draw();
    },
    open: (next) => {
      items = next;
      at = 0;
      input.value = "";
      input.placeholder = t("Jump to a session, or type /");
      input.setAttribute("aria-label", t("Search sessions and commands"));
      foot.textContent = t("Cards are answered on the card itself or on the phone, never from here.");
      draw();
      input.focus();
    },
  };
}
