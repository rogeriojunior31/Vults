// Settings search, as t3code's: one field over every row's title, in English and the user's
// language, with the page it sits on. The index is generated from the rendered pages
// (`VULTS_REGEN=1 node scripts/check-settings-ui.mjs`), and the check fails when a row is missing.
import { el } from "../../dom";
import { t } from "../../i18n";
import { SETTINGS_INDEX } from "./search-index.gen";

export interface Found {
  /** A Settings page id, or `dictation<section>` for a Dictation section. */
  place: string;
  title: string;
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Rows whose title, or whose page's name, holds every word typed; titles first. At most 30. */
export function search(query: string, pageName: (place: string) => string): Found[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: [number, Found][] = [];
  for (const row of SETTINGS_INDEX) {
    const title = fold(`${t(row.title)} ${row.title}`);
    const page = fold(`${pageName(row.place)}`);
    if (!words.every(w => title.includes(w) || page.includes(w))) continue;
    scored.push([words.every(w => title.includes(w)) ? 0 : 1, row]);
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, 30).map(([, row]) => row);
}

/** The search field and, while it holds words, its results in place of the pages. */
export function createSettingsSearch(pageName: (place: string) => string, go: (row: Found) => void, changed: () => void) {
  const input = el("input", { class: "settings-search" }) as HTMLInputElement;
  input.type = "search";
  input.placeholder = t("Search settings");
  input.setAttribute("aria-label", t("Search settings"));
  input.addEventListener("input", changed);
  input.addEventListener("keydown", event => {
    if (event.key === "Escape" && input.value) {
      event.stopPropagation();
      input.value = "";
      changed();
    } else if (event.key === "Enter") {
      const first = search(input.value, pageName)[0];
      if (first) pick(first);
    }
  });
  const pick = (row: Found) => {
    input.value = "";
    go(row);
  };
  return {
    input,
    active: () => input.value.trim() !== "",
    relabel: () => {
      input.placeholder = t("Search settings");
      input.setAttribute("aria-label", t("Search settings"));
    },
    results: (): HTMLElement => {
      const found = search(input.value, pageName);
      const list = el("div", { class: "settings-results" });
      list.setAttribute("role", "list");
      if (!found.length) list.append(el("p", { class: "settings-results-empty", text: t("No setting matches.") }));
      for (const row of found) {
        const b = el("button", { class: "nav settings-result", onclick: () => pick(row) },
          el("span", { class: "settings-result-title", text: t(row.title) }),
          el("span", { class: "settings-result-page", text: pageName(row.place) }));
        b.setAttribute("role", "listitem");
        list.append(b);
      }
      return list;
    },
  };
}
