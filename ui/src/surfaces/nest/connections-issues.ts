// Connections' Issues tab (C3): the GitHub issues the person takes part in, searched on GitHub when
// the tab opens or a filter changes (never on a timer), grouped by repository, a page at a time.
// Its detail is the same reading as a pull request's (connections-detail.ts). Read-only.

import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { ago } from "../../island/board";
import { icon } from "../../island/icons";
import type { createItemDetail } from "./connections-detail";
import { sidePanel } from "./panels";

export type IssueQuery = {
  involvement: "owned" | "involves" | "assigned" | "author" | "mentions";
  state: "open" | "closed" | "all";
  sort: "updated" | "created";
  words: string;
};
export type IssueRow = {
  repository: string; number: number; title: string; url: string; state: string;
  author: string | null; createdAt: string | null; updatedAt: string | null;
  labels: { name: string; color: string | null }[]; comments: number;
};
export type IssuePage = { total: number; items: IssueRow[]; next: string | null };

const INVOLVEMENT: [IssueQuery["involvement"], string][] = [
  // Issues others open in your repositories involve you only once you take part: owned comes first.
  ["owned", tk("In my repositories")],
  ["involves", tk("Involving me")], ["assigned", tk("Assigned to me")], ["author", tk("Opened by me")], ["mentions", tk("Mentioning me")],
];
const STATES: [IssueQuery["state"], string][] = [["open", tk("Open issues")], ["closed", tk("Closed issues")], ["all", tk("All issues")]];
const SORTS: [IssueQuery["sort"], string][] = [["updated", tk("Recently updated")], ["created", tk("Newest")]];
// v2: the default became "In my repositories"; an older saved "Involving me" was never a choice.
const KEY = "vults.connections.issues.v2";

const fresh = (): IssueQuery => ({ involvement: "owned", state: "open", sort: "updated", words: "" });
function saved(): IssueQuery {
  try {
    const q = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const pick = <T extends string>(v: unknown, all: [T, string][], d: T): T => all.some(([k]) => k === v) ? v as T : d;
    if (!q || typeof q !== "object") return fresh();
    return {
      involvement: pick(q.involvement, INVOLVEMENT, "owned"),
      state: pick(q.state, STATES, "open"),
      sort: pick(q.sort, SORTS, "updated"),
      words: typeof q.words === "string" ? q.words.slice(0, 160) : "",
    };
  } catch { return fresh(); }
}

type Deps = {
  read: (q: IssueQuery, after: string | null) => Promise<IssuePage>;
  reading: ReturnType<typeof createItemDetail> | null;
  open: (repository: string, number: number) => void;
  /** Zeca's chat with a question in its composer; null while Zeca is off. */
  ask: () => ((text: string) => void) | null;
  fid: <E extends HTMLElement>(e: E, id: string) => E;
  redraw: () => void;
};

export function createIssues(d: Deps) {
  let query = saved();
  let items: IssueRow[] = [];
  let total = 0;
  let next: string | null = null;
  let state: "idle" | "loading" | "ready" | "failed" = "idle";
  let error = "";
  let more = false;
  let label: string | null = null;
  let picked: string | null = null;
  /** At narrow widths the picked issue is its own view, only once the user opened it. */
  let opened = false;
  let asked = 0;
  /** The less used filters are folded; open stays open across redraws. */
  let filtersOpen = false;
  const key = (r: IssueRow) => `issue:${r.repository}#${r.number}`;
  const remember = () => { try { localStorage.setItem(KEY, JSON.stringify(query)); } catch { /* kept for this window */ } };

  /** The repository the rail picked: GitHub is searched in it alone, as every other view is. */
  let scope: string | null = null;
  const scoped = (q: IssueQuery): IssueQuery => scope && /^[\w.-]+\/[\w.-]+$/.test(scope)
    ? { ...q, words: `${q.words} repo:${scope}`.trim() }
    : q;
  const load = () => {
    const mine = ++asked;
    state = "loading";
    d.redraw();
    d.read(scoped(query), null).then(
      page => {
        if (mine !== asked) return;
        items = page.items; total = page.total; next = page.next; state = "ready";
        if (!items.some(r => key(r) === picked)) picked = items[0] ? key(items[0]) : null;
        d.redraw();
      },
      e => { if (mine === asked) { state = "failed"; error = String(e); d.redraw(); } },
    );
  };
  const loadMore = () => {
    if (!next || more) return;
    const mine = asked;
    more = true;
    d.redraw();
    d.read(scoped(query), next).then(
      page => { if (mine === asked) { items = [...items, ...page.items]; next = page.next; } more = false; d.redraw(); },
      () => { more = false; error = t("Could not load more issues."); d.redraw(); },
    );
  };
  const change = (patch: Partial<IssueQuery>) => { query = { ...query, ...patch }; remember(); label = null; load(); };

  const select = <T extends string>(id: string, name: string, all: [T, string][], value: T, set: (v: T) => void) => {
    const s = d.fid(el("select", { class: "conn-repo" }), id) as HTMLSelectElement;
    for (const [v, text] of all) { const o = el("option", { text: t(text) }) as HTMLOptionElement; o.value = v; s.append(o); }
    s.value = value;
    s.setAttribute("aria-label", name);
    s.addEventListener("change", () => set(s.value as T));
    return s;
  };

  /** The tab's toolbar: state and the search; involvement, sort and label folded under Filters.
   *  Refresh is the page's own, in its header. */
  const toolbar = (): HTMLElement => {
    const states = el("div", { class: "conn-issue-states" }, ...STATES.map(([v, text]) => {
      const b = d.fid(el("button", { class: `nest-sub${query.state === v ? " on" : ""}`, text: t(text), onclick: () => change({ state: v }) }), `issues:state:${v}`);
      b.setAttribute("aria-pressed", String(query.state === v));
      return b;
    }));
    states.setAttribute("role", "group");
    states.setAttribute("aria-label", t("Issue state"));
    const words = d.fid(el("input", { class: "conn-search" }), "issues:words") as HTMLInputElement;
    words.type = "search";
    words.value = query.words;
    words.placeholder = t("Search issues on GitHub");
    words.setAttribute("aria-label", t("Search issues on GitHub"));
    // GitHub is asked on Enter, not on each key: every search is a request.
    words.addEventListener("keydown", (e: KeyboardEvent) => { if (e.key === "Enter") change({ words: words.value.slice(0, 160) }); });
    words.addEventListener("search", () => { if (!words.value && query.words) change({ words: "" }); });
    const labels = [...new Set(items.flatMap(r => r.labels.map(l => l.name)))].sort();
    const pickLabel = labels.length
      ? select("issues:label", t("Label"), [["", t("All labels")], ...labels.map(l => [l, l] as [string, string])], label ?? "", v => { label = v || null; d.redraw(); })
      : null;
    // How many filters differ from the default, so a folded one still says it filters.
    const set = Number(query.involvement !== "owned") + Number(query.sort !== "updated") + Number(!!label);
    const filters = el("details", { class: "conn-filters" },
      d.fid(el("summary", { text: set ? t("Filters ({n})", { n: set }) : t("Filters") }), "issues:filters"),
      el("div", { class: "conn-filter-body" },
        select("issues:involvement", t("Involvement"), INVOLVEMENT, query.involvement, v => change({ involvement: v })),
        select("issues:sort", t("Sort"), SORTS, query.sort, v => change({ sort: v })),
        pickLabel)) as HTMLDetailsElement;
    filters.open = filtersOpen;
    filters.addEventListener("toggle", () => { filtersOpen = filters.open; });
    return el("div", { class: "conn-toolbar conn-issue-toolbar" },
      el("div", { class: "conn-search-box" }, icon("search", 15, 1.8), words),
      states,
      filters);
  };

  const detail = (r: IssueRow): HTMLElement => {
    const ask = d.ask();
    // As on the other tabs: Zeca's question first when he is on, the way to GitHub after it.
    const acts = [
      ...(ask ? [d.fid(el("button", { class: "primary", text: t("Ask Zeca about it"), onclick: () => ask(t("About {repository}#{number}, “{title}”: what is it asking, and what would you do first?", { repository: r.repository, number: r.number, title: r.title })) }), "issues:ask")] : []),
      d.fid(el("button", { class: ask ? "outline" : "primary", onclick: () => d.open(r.repository, r.number) }, el("span", { text: t("Open in {name}", { name: "GitHub" }) }), icon("openOut", 13, 2)), "issues:open"),
    ];
    const head = el("h3", { text: r.title });
    head.tabIndex = -1;
    return el("section", { class: "conn-detail issue" },
      el("div", { class: "conn-detail-head" }, icon("circleDot", 14, 1.6), el("span", { text: `${r.repository}#${r.number}` })),
      head,
      el("div", { class: "conn-acts" }, ...acts),
      d.reading?.view(key(r)) ?? null);
  };

  /** The list beside the detail, grouped by repository, with *Load more*. */
  const body = (narrow: boolean, back: () => void): HTMLElement => {
    if (state === "idle") load();
    if (state === "loading" && !items.length) return el("p", { class: "conn-empty muted", text: t("Searching GitHub…") });
    if (state === "failed")
      return el("div", { class: "conn-empty" },
        el("p", { class: "note error", text: t("Could not search GitHub: {error}", { error }) }),
        d.fid(el("button", { class: "outline", text: t("Try again"), onclick: load }), "issues:retry"));
    const shown = items.filter(r => !label || r.labels.some(l => l.name === label));
    if (!shown.length) return el("p", { class: "conn-empty muted", text: t("No issues match.") });
    const groups = new Map<string, IssueRow[]>();
    for (const r of shown) groups.set(r.repository, [...(groups.get(r.repository) ?? []), r]);
    const now = Date.now() / 1000;
    const pick = shown.find(r => key(r) === picked) ?? null;
    const row = (r: IssueRow) => {
      const b = d.fid(el("button", {
        class: `conn-row issue ${r.state}${r.state === "open" ? " good" : ""}${key(r) === picked ? " on" : ""}`,
        onclick: () => { picked = key(r); opened = true; d.redraw(); },
      },
      icon("circleDot", 15, 1.6),
      el("span", { class: "conn-row-words" },
        el("strong", { text: r.title }),
        el("span", { class: "conn-row-meta" }, el("small", { text: [`#${r.number}`, r.author ? `@${r.author}` : null, r.updatedAt ? ago(Date.parse(r.updatedAt) / 1000, now) : null, r.comments === 1 ? t("1 comment") : r.comments ? t("{n} comments", { n: r.comments }) : null].filter(Boolean).join(" · ") })),
        r.labels.length ? el("span", { class: "item-labels" }, ...r.labels.slice(0, 4).map(l => {
          const c = el("span", { class: "item-label", text: l.name });
          if (l.color) c.style.setProperty("--label", `#${l.color}`);
          return c;
        })) : null),
      r.state === "closed" ? el("span", { class: "conn-row-side" }, el("span", { class: "conn-tag muted", text: t("Closed") })) : null), `issue:${key(r)}`);
      if (key(r) === picked) b.setAttribute("aria-current", "true");
      return b;
    };
    const list = d.fid(el("div", { class: "conn-list" },
      ...[...groups].flatMap(([repo, rows]) => [
        el("div", { class: "records-head" }, el("span", { text: repo }), el("span", { class: "conn-count", text: String(rows.length) })),
        ...rows.map(row)]),
      next ? d.fid(el("button", { class: "outline conn-more", text: more ? t("Loading…") : t("Load more"), onclick: loadMore }), "issues:more") : null,
      el("p", { class: "conn-results muted", text: t("Results: {shown} of {total}", { shown: shown.length, total }) })), "issues:list");
    list.tabIndex = 0;
    list.setAttribute("role", "region");
    list.setAttribute("aria-label", t("Issues"));
    // The same list width as the other tabs, resized together.
    sidePanel(list, "connections", "Items", 380, "left", 240, 560);
    const showDetail = !!pick && (!narrow || opened);
    return el("div", { class: `conn-body${narrow && showDetail ? " detail-open" : ""}` },
      narrow && showDetail ? d.fid(el("button", { class: "outline conn-back", onclick: () => { opened = false; back(); } }, icon("arrowLeft", 14, 2), el("span", { text: t("Issues") })), "issues:back") : list,
      showDetail ? detail(pick) : null);
  };

  return {
    toolbar, body,
    /** GitHub searched again: the header's Refresh. */
    reload: () => load(),
    /** The rail's repository (or none): a change searches again. */
    scope: (repo: string | null) => {
      if (repo === scope) return;
      scope = repo;
      if (state !== "idle") load();
    },
    /** The tab's count, once read. */
    count: () => (state === "ready" ? total : null),
  };
}
