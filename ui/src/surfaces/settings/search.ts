// Settings search, as t3code's: one field over every row's title, in English and the user's
// language, with the page it sits on. The rows' index is generated from the rendered pages
// (`VULTS_REGEN=1 node scripts/check-settings-ui.mjs`), and the check fails when a row is missing.
// Each page is a result too, and each page has words it is also found by (t3code's searchTerms),
// translated as one list: "github" finds the connections, "full access" finds who answers cards.
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { SETTINGS_INDEX } from "./search-index.gen";

export interface Found {
  /** A Settings page id, or `dictation<section>` for a Dictation section. */
  place: string;
  title: string;
  /** The `data-setting` it lands on, when it is not the title (a list's item: `agent:codex`). */
  key?: string;
  /** Its own words, in English (a list item's, which ROW_TERMS can't hold). */
  terms?: string;
}

/** The Settings link to one row of the index, as the palette opens it (X3): its page, then its
 *  place in the index, which Settings reads back from the same generated list (`settingsRow`).
 *  app/src/lib.rs `settings_link` lets only this shape through. */
export const settingsRowLink = (index: number): string => `${SETTINGS_INDEX[index]!.place}-${index}`;

/** The row a link from `settingsRowLink` names, if it still names one. */
export function settingsRow(link: string): Found | null {
  const m = /^([a-z]+)-(\d+)$/.exec(link);
  const row = m ? SETTINGS_INDEX[Number(m[2])] : undefined;
  return row && m && row.place === m[1] ? row : null;
}

/** Items the pages list from data (agents, providers, species), named as they are shown. */
let listed: Found[] = [];
export function setListedRows(rows: Found[]): void { listed = rows; }

/** Rows only one platform draws, which the index (generated on the other) can't see: on Linux,
 *  the global keys are listed where Windows edits them. */
const PLATFORM_ROWS: Found[] = navigator.userAgent.includes("Windows") ? [] : [
  { place: "shortcuts", title: "Allow / Deny from anywhere" },
  { place: "shortcuts", title: "Next / previous session" },
  { place: "shortcuts", title: "Change size" },
];

/** What the pages draw outside a row, which the index can't see: the theme picker, the connection
 *  cards. Proper names stay as they are. */
const DRAWN_ROWS: Found[] = [
  { place: "appearance", title: "Theme" },
  { place: "connectors", title: "GitHub" },
  { place: "connectors", title: "GitLab" },
  { place: "connectors", title: "Gitea" },
  { place: "approvals", title: "Always allowed", key: "approvals-rules" },
  { place: "approvals", title: "Policies", key: "approvals-policies" },
];

/** Words a row is also found by (t3code's per-row searchTerms), where people search by intent. */
const ROW_TERMS: Record<string, string> = {
  "First-run setup": tk("setup, welcome, onboarding, start, first run"),
  "Who answers Zeca's cards": tk("full access, permissions, ask first, policies, approve"),
  "Voice model and language": tk("whisper, transcription, speech model, language"),
  "Base: fast, but weak outside English": tk("whisper, model, download"),
  "Small: good in Portuguese and other languages": tk("whisper, model, download"),
  "Large v3 Turbo: the most accurate; best with a GPU": tk("whisper, model, download, GPU"),
  "Theme": tk("dark, light, colors, night"),
  "Desktop notifications": tk("notification, alerts"),
  "Play sounds": tk("sound effects, beeps, chirps"),
  "Search key": tk("API key, Brave"),
  "Web for Zeca": tk("internet, browse, web search"),
  "Name conversations with a model": tk("titles, conversation names"),
  "Work log": tk("activity, tool calls, zen, errors, hide succeeded"),
  "Keep usage for": tk("retention, days"),
  "Your prices": tk("price override, alias, custom price"),
  "Always allowed": tk("rules, always, allow"),
  "Clear history": tk("erase, delete, activity, journal"),
  "Erase dictation history": tk("clear, delete"),
  "Policies": tk("policy, deny, allow, rules"),
  "Gitea": tk("token, password, self-hosted"),
  "GitHub": tk("token, login, gh"),
  "GitLab": tk("token, login, glab"),
};
const rowTerms = (row: Found) => {
  const terms = ROW_TERMS[row.title] ?? row.terms;
  return terms ? `${t(terms)} ${terms}` : "";
};

/** Whether a place is offered now (a page behind a Lab is not, while it is off): its rows and the
 *  page itself stay out of the results, so none leads to a page that is not there. */
let placeShown: (place: string) => boolean = () => true;
export function setPlaceShown(shown: (place: string) => boolean): void { placeShown = shown; }

/** Every place a page result opens, with the name it shows under (the page's own). */
const PAGE_PLACES = ["zeca", "memory", "web", "chat", "agents", "general", "appearance", "island", "sound", "shortcuts", "dictationvoice",
  "flock", "approvals", "projects", "activity", "connectors", "phone", "machines", "labs", "about"];

/** Words a page is also found by, as people search for it. Proper names stay as they are. */
const PAGE_TERMS: Record<string, string> = {
  zeca: tk("companion, vulture, look, outfit, species"),
  memory: tk("memory, journal, recall, remember, summary, sleep"),
  web: tk("web, search, Brave, Tavily, SearXNG, internet"),
  chat: tk("chat, conversations, voice, full access, permissions, model, engine"),
  agents: tk("agents, providers, hooks, API key, Claude Code, Codex, OpenCode, Grok Build, plan usage, models"),
  general: tk("startup, updates, usage, prices, plan, keep awake"),
  appearance: tk("theme, dark, light, colors, language, width"),
  island: tk("island, dock, Mini, Quick, fold, hover"),
  sound: tk("sound, sounds, notification, notifications, alerts, volume, do not disturb"),
  shortcuts: tk("shortcuts, keys, keyboard, hotkeys"),
  dictationvoice: tk("dictation, microphone, transcription, speech, voice"),
  flock: tk("flock, birds, sessions, vultures"),
  approvals: tk("approvals, permissions, permission, always, rules, policy, policies, deny, full access, audit"),
  projects: tk("projects, folders, repositories"),
  activity: tk("activity, history, budget, cost, spending, clear history, erase, delete, usage"),
  connectors: tk("connections, connectors, integrations, GitHub, GitLab, Gitea"),
  phone: tk("phone, mobile, pair, relay"),
  machines: tk("machines, WSL, distro, Linux, Ubuntu"),
  labs: tk("labs, experiments, beta"),
  about: tk("about, version, diagnostics, logs, help, docs"),
};

/** A page's words in the user's language and in English: either finds it. */
const pageTerms = (place: string) => {
  const terms = PAGE_TERMS[place];
  return terms ? `${t(terms)} ${terms}` : "";
};

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const words = (s: string) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Every typed word starts a word of `text`: "tema" finds Theme in Portuguese, never "sistema". */
const starts = (typed: string[], text: string) => {
  const own = words(text);
  return typed.every(w => own.some(o => o.startsWith(w)));
};

/** Rows and pages matching every word typed, best first (t3code's tiers): the whole title, the
 *  title's start, words starting the title's words, the page's own words, then its name. At most
 *  30. Words match only where a word starts. */
export function search(query: string, pageName: (place: string) => string): Found[] {
  const typed = words(query);
  if (!typed.length) return [];
  const whole = typed.join(" ");
  const scored: [number, number, Found][] = [];
  const rank = (row: Found, terms: string, order: number) => {
    const title = `${t(row.title)} ${row.title}`;
    const shown = fold(t(row.title));
    const score = shown === whole || fold(row.title) === whole ? 5
      : shown.startsWith(whole) ? 4
      : starts(typed, title) ? 3
      : starts(typed, `${title} ${terms}`) ? 2
      : starts(typed, `${title} ${terms} ${pageName(row.place)}`) ? 1
      : 0;
    if (score) scored.push([score, order, row]);
  };
  [...SETTINGS_INDEX, ...[...PLATFORM_ROWS, ...DRAWN_ROWS, ...listed].filter(r => !SETTINGS_INDEX.some(x => x.title === r.title))]
    .forEach((row, i) => { if (placeShown(row.place)) rank(row, rowTerms(row), i); });
  // A page is its own result, found by its name and its words; it comes after its rows.
  PAGE_PLACES.filter(placeShown).forEach((place, i) => rank({ place, title: pageName(place) }, pageTerms(place), SETTINGS_INDEX.length + i));
  return scored.sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, 30).map(([, , row]) => row);
}

/** The search field and, while it holds words, its results in place of the pages: a listbox the
 *  arrow keys move through, Enter opening the one marked. */
export function createSettingsSearch(pageName: (place: string) => string, go: (row: Found) => void, changed: () => void) {
  const input = el("input", { class: "settings-search" }) as HTMLInputElement;
  input.type = "search";
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false");
  let active = 0;
  let found: Found[] = [];
  /** The listbox drawn last, and its options in order. */
  let options: HTMLElement[] = [];
  const collapse = () => {
    found = [];
    options = [];
    active = 0;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    input.removeAttribute("aria-controls");
  };
  const mark = () => {
    options.forEach((o, i) => o.setAttribute("aria-selected", String(i === active)));
    const current = options[active];
    if (current) {
      input.setAttribute("aria-activedescendant", current.id);
      current.scrollIntoView?.({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
    const open = input.value.trim() !== "";
    input.setAttribute("aria-expanded", String(open && options.length > 0));
    if (open) input.setAttribute("aria-controls", "settings-results");
    else input.removeAttribute("aria-controls");
  };
  input.addEventListener("input", () => {
    active = 0;
    if (!input.value.trim()) collapse();
    changed();
  });
  input.addEventListener("keydown", event => {
    if (event.key === "Escape" && input.value) {
      event.stopPropagation();
      input.value = "";
      collapse();
      changed();
    } else if (event.key === "Enter") {
      const row = found[active] ?? found[0];
      if (row) pick(row);
    } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) && found.length) {
      // Home and End keep their caret meaning while nothing is listed.
      event.preventDefault();
      active = event.key === "ArrowDown" ? Math.min(found.length - 1, active + 1)
        : event.key === "ArrowUp" ? Math.max(0, active - 1)
        : event.key === "Home" ? 0 : found.length - 1;
      mark();
    }
  });
  const pick = (row: Found) => {
    input.value = "";
    collapse();
    go(row);
  };
  const relabel = () => {
    // The keys that reach it from anywhere in the window, said where people look for search; short
    // enough that the sidebar's width shows them whole.
    input.placeholder = `${t("Search")}   Ctrl+F`;
    input.setAttribute("aria-keyshortcuts", "Control+F /");
    input.setAttribute("aria-label", t("Search settings"));
  };
  relabel();
  // The sidebar's pages: Up and Down move between them, Home and End go to the ends; Enter or Space
  // opens one, as any button. Installed once, with the one search this window makes.
  document.addEventListener("keydown", (event) => {
    const at = (event.target as Element | null)?.closest?.(".sidebar .nav[data-page]");
    if (!at || event.altKey || event.ctrlKey || event.metaKey) return;
    const all = [...document.querySelectorAll<HTMLElement>(".sidebar .nav[data-page]")];
    const i = all.indexOf(at as HTMLElement);
    const next = event.key === "ArrowDown" ? all[i + 1] : event.key === "ArrowUp" ? all[i - 1] : event.key === "Home" ? all[0] : event.key === "End" ? all[all.length - 1] : undefined;
    if (!next) return;
    event.preventDefault();
    next.focus();
  });
  return {
    input,
    active: () => input.value.trim() !== "",
    relabel,
    results: (): HTMLElement => {
      found = search(input.value, pageName);
      active = Math.min(active, Math.max(0, found.length - 1));
      const list = el("div", { class: "settings-results" });
      list.id = "settings-results";
      list.setAttribute("role", "listbox");
      list.setAttribute("aria-label", t("Search settings"));
      options = [];
      if (!found.length) {
        const empty = el("p", { class: "settings-results-empty", text: t("No setting matches.") });
        empty.setAttribute("role", "status");
        list.append(empty);
      }
      found.forEach((row, i) => {
        const isPage = row.title === pageName(row.place);
        const b = el("div", { class: `nav settings-result${isPage ? " is-page" : ""}`, onclick: () => pick(row) },
          el("span", { class: "settings-result-title", text: isPage ? row.title : t(row.title) }),
          el("span", { class: "settings-result-page", text: isPage ? t("Page") : pageName(row.place) }));
        b.id = `settings-result-${i}`;
        b.setAttribute("role", "option");
        b.setAttribute("aria-selected", String(i === active));
        // The pointer marks what it is over, so Enter and a click agree.
        b.addEventListener("mousemove", () => { if (active !== i) { active = i; mark(); } });
        options.push(b);
        list.append(b);
      });
      queueMicrotask(mark);
      return list;
    },
  };
}

/**
 * Opens any enclosing disclosures, scrolls a Settings search target into view,
 * triggers the 1.2s highlight pulse, and focuses its control without scrolling again.
 */
export function revealSearchTarget(main: HTMLElement, targetRow: Found): boolean {
  const { title: targetTitle, key } = targetRow;
  const shownTitle = t(targetTitle);
  const keyed = [...main.querySelectorAll<HTMLElement>("[data-setting]")].filter((node) =>
    key ? node.dataset.setting === key : node.dataset.setting === shownTitle || node.dataset.setting === targetTitle,
  );
  const control = keyed.find((node) => node.tagName !== "DETAILS") ?? keyed[0] ?? null;
  let rowNode: HTMLElement | null =
    control?.closest<HTMLElement>(".row") ?? control?.closest<HTMLElement>(".card") ?? control;
  if (!rowNode) {
    rowNode =
      [...main.querySelectorAll<HTMLElement>(".row")].find((r) => {
        const title = r.querySelector(".row-title")?.textContent?.trim();
        return title === shownTitle || title === targetTitle;
      }) ??
      [...main.querySelectorAll<HTMLElement>(".card")].find((c) => {
        const title = c.querySelector(".card-title")?.textContent?.trim();
        return title === shownTitle || title === targetTitle;
      }) ??
      null;
  }
  if (!rowNode) return false;

  for (let node: HTMLElement | null = control ?? rowNode; node && node !== main; node = node.parentElement) {
    if (node.tagName === "DETAILS") (node as HTMLDetailsElement).open = true;
  }
  if (control?.tagName === "DETAILS") (control as HTMLDetailsElement).open = true;
  if (rowNode.tagName === "DETAILS") (rowNode as HTMLDetailsElement).open = true;

  const reduced =
    (typeof document !== "undefined" && document.body?.classList?.contains("still")) ||
    (typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  rowNode.scrollIntoView?.({ block: "center", behavior: reduced ? "instant" : "smooth" });

  rowNode.classList.add("found");
  rowNode.classList.remove("row-search-pulse");
  void rowNode.offsetWidth;
  rowNode.classList.add("row-search-pulse");
  // With motion off there is no animation to end: the outline clears on a timer instead.
  if (reduced) window.setTimeout(() => rowNode.classList.remove("row-search-pulse"), 1600);
  else rowNode.addEventListener("animationend", () => rowNode.classList.remove("row-search-pulse"), { once: true });
  rowNode.addEventListener("focusout", (event) => {
    if (!rowNode!.contains(event.relatedTarget as Node | null)) rowNode!.classList.remove("found");
  });

  const focusTarget =
    control && !control.matches("input, select, textarea, button, summary")
      ? control.querySelector<HTMLElement>('[aria-pressed="true"], [aria-checked="true"], input:checked') ??
        control.querySelector<HTMLElement>("input, select, textarea, button") ??
        control
      : control?.tagName === "DETAILS"
        ? control.querySelector<HTMLElement>("summary") ?? control
        : control ?? rowNode.querySelector<HTMLElement>("input, select, textarea, button, summary");
  (focusTarget ?? rowNode).focus({ preventScroll: true });
  return true;
}
