// Usage on this computer (U6): what Claude Code, Codex, OpenCode and Antigravity used, read from
// their own logs and databases by the app's local scan (U4) and priced by kind (U5). Cost or
// tokens, over 24 hours (by hour) or 7, 30 or 90 days (by day): the total and where its figures
// come from, a chart per provider drawn as plain SVG, tiles by kind and a table by model.
import { el } from "../../dom";
import { locale, t } from "../../i18n";
import { money, tokens } from "../../cost";
import { brandMark } from "../../brands";
import { viewState } from "./view-state";

export type CostSource = "reported" | "priced" | "unpriced";
export type UsageHour = {
  hour: number; provider: string; model: string;
  input: number; cacheRead: number; cacheWrite5m: number; cacheWrite1h: number; output: number; reasoning: number;
  replies: number;
  cost: { input: number; cacheRead: number; cacheWrite: number; output: number; savings: number; source: CostSource };
};
export type UsageBackend = (fromMs: number, toMs: number, scan: boolean) => Promise<UsageHour[]>;

type Range = "24h" | "7d" | "30d" | "90d";
type Measure = "cost" | "tokens";
const DAYS: Record<Range, number> = { "24h": 1, "7d": 7, "30d": 30, "90d": 90 };
const KEY = "vults.usage-page";
const HOUR = 3_600_000;

const PROVIDERS: Record<string, { name: string; color: string }> = {
  claude: { name: "Claude Code", color: "#D97757" },
  codex: { name: "Codex", color: "var(--fg)" },
  opencode: { name: "OpenCode", color: "var(--agent-opencode)" },
  antigravity: { name: "Antigravity", color: "var(--agent-other)" },
};
const providerOf = (id: string) => PROVIDERS[id] ?? { name: id, color: "var(--fg-dim)" };

const costOf = (h: UsageHour) => h.cost.input + h.cost.cacheRead + h.cost.cacheWrite + h.cost.output;
const tokensOf = (h: UsageHour) => h.input + h.cacheRead + h.cacheWrite5m + h.cacheWrite1h + h.output;

/** The start of the local day `ms` falls in. */
function dayStart(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** The buckets a range is drawn in: each hour of the last 24, or each local day. */
export function buckets(range: Range, now: number): number[] {
  if (range === "24h") {
    const top = Math.floor(now / HOUR) * HOUR;
    return Array.from({ length: 24 }, (_, i) => top - (23 - i) * HOUR);
  }
  const out: number[] = [];
  const d = new Date(dayStart(now));
  for (let i = 0; i < DAYS[range]; i++) { out.unshift(d.getTime()); d.setDate(d.getDate() - 1); }
  return out;
}

/** Each provider's value per bucket. */
export function series(hours: UsageHour[], starts: number[], range: Range, measure: Measure): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const h of hours) {
    const at = range === "24h" ? h.hour : dayStart(h.hour);
    const i = starts.indexOf(at);
    if (i < 0) continue;
    const row = out.get(h.provider) ?? starts.map(() => 0);
    row[i] += measure === "cost" ? costOf(h) : tokensOf(h);
    out.set(h.provider, row);
  }
  return out;
}

const SVG = "http://www.w3.org/2000/svg";
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/** A line and a soft area per provider; each point says its bucket and value on hover. */
function chart(data: Map<string, number[]>, starts: number[], range: Range, measure: Measure): SVGSVGElement {
  const W = 720, H = 180, P = 8;
  const top = Math.max(...[...data.values()].flat(), measure === "cost" ? 0.01 : 1);
  const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, starts.length - 1);
  const y = (v: number) => H - P - (v / top) * (H - 2 * P);
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "usage-chart", role: "img", preserveAspectRatio: "none" });
  root.setAttribute("aria-label", t("Usage per provider over the period"));
  for (const f of [0.25, 0.5, 0.75]) root.append(svg("line", { x1: P, x2: W - P, y1: y(top * f), y2: y(top * f), class: "usage-grid" }));
  const label = (i: number) => range === "24h"
    ? new Date(starts[i]!).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })
    : new Date(starts[i]!).toLocaleDateString(locale(), { month: "short", day: "numeric" });
  for (const [provider, values] of data) {
    const color = providerOf(provider).color;
    const points = values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
    root.append(
      svg("polygon", { points: `${x(0)},${H - P} ${points} ${x(values.length - 1)},${H - P}`, fill: color, class: "usage-area" }),
      svg("polyline", { points, stroke: color, class: "usage-line" }),
    );
    values.forEach((v, i) => {
      if (!v) return;
      const dot = svg("circle", { cx: x(i), cy: y(v), r: 3, fill: color, class: "usage-dot" });
      const tip = svg("title", {});
      tip.textContent = `${providerOf(provider).name} · ${label(i)} · ${measure === "cost" ? money(v) : tokens(v)}`;
      dot.append(tip);
      root.append(dot);
    });
  }
  return root;
}

export function createUsagePage(load: UsageBackend): { element: HTMLElement; refresh: () => void } {
  let saved: { range?: Range; measure?: Measure } = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { /* defaults */ }
  let range: Range = saved.range && saved.range in DAYS ? saved.range : "7d";
  let measure: Measure = saved.measure === "tokens" ? "tokens" : "cost";
  let hours: UsageHour[] | null = null;
  let failed: unknown = null;
  let asked = 0;
  const element = el("section", { class: "usage-page" });

  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ range, measure })); } catch { /* still works */ } };
  const choice = <V extends string>(options: [V, string][], value: V, pick: (v: V) => void, label: string) => {
    const group = el("div", { class: "usage-seg" });
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", label);
    for (const [v, text] of options) {
      const b = el("button", { class: `usage-seg-item${v === value ? " on" : ""}`, text, onclick: () => pick(v) });
      b.setAttribute("aria-pressed", String(v === value));
      group.append(b);
    }
    return group;
  };

  const paint = () => {
    const head = el("header", { class: "activity-heading" },
      el("div", {},
        el("h2", { text: t("Usage on this computer") }),
        el("p", { text: t("What Claude Code, Codex, OpenCode and Antigravity used here, read from their own logs and databases; sessions Vults never watched count too. Nothing leaves this computer.") })),
      el("div", { class: "usage-controls" },
        choice<Measure>([["cost", t("Cost")], ["tokens", t("Tokens")]], measure, v => { measure = v; keep(); paint(); }, t("Show cost or tokens")),
        choice<Range>([["24h", t("24 hours")], ["7d", t("7 days")], ["30d", t("30 days")], ["90d", t("90 days")]], range, v => { range = v; keep(); refresh(); }, t("Period"))));
    if (failed !== null && !hours) {
      element.replaceChildren(head, viewState("error", t("Could not read the usage."), undefined, el("button", { class: "btn", text: t("Try again"), onclick: () => refresh() }), String(failed)));
      return;
    }
    if (!hours) { element.replaceChildren(head, viewState("loading", t("Reading the agents' logs…"))); return; }
    const now = Date.now();
    const starts = buckets(range, now);
    const shown = hours.filter(h => h.hour >= starts[0]!);
    if (!shown.length) {
      element.replaceChildren(head, viewState("empty", t("No usage in this period."), t("Replies from Claude Code, Codex, OpenCode and Antigravity show here once they work on this computer.")));
      return;
    }
    const cost = shown.reduce((s, h) => s + costOf(h), 0);
    const total = shown.reduce((s, h) => s + tokensOf(h), 0);
    const unpricedTokens = shown.filter(h => h.cost.source === "unpriced").reduce((s, h) => s + tokensOf(h), 0);
    const reported = shown.some(h => h.cost.source === "reported");
    // Nothing priced: a cost chart would be a flat zero, so the figures show tokens, with the note.
    const view: Measure = measure === "cost" && unpricedTokens === total ? "tokens" : measure;
    const sum = (f: (h: UsageHour) => number) => shown.reduce((s, h) => s + f(h), 0);
    const note = unpricedTokens === total
      ? t("No prices for these models yet: turn on Automatic model prices in Settings → General, or add your own, to see the cost.")
      : unpricedTokens
        ? t("API prices for the same tokens; {share} of the tokens have no price and are not counted.", { share: `${Math.round((unpricedTokens / total) * 100)}%` })
        : reported ? t("API prices for the same tokens, or the cost an agent reported.") : t("API prices for the same tokens; a subscription is billed by its plan, not by this.");
    const byProvider = [...new Set(shown.map(h => h.provider))].map(p => {
      const rows = shown.filter(h => h.provider === p);
      const value = view === "cost" ? rows.reduce((s, h) => s + costOf(h), 0) : rows.reduce((s, h) => s + tokensOf(h), 0);
      return el("span", { class: "usage-provider" }, brandMark(p, providerOf(p).name, 13), el("span", { text: providerOf(p).name }),
        el("strong", { text: view === "cost" ? money(value) : tokens(value) }));
    });
    const tile = (label: string, value: string, hint?: string) => {
      const tl = el("div", { class: "usage-tile" }, el("span", { text: label }), el("strong", { text: value }));
      if (hint) tl.title = hint;
      return tl;
    };
    const models = new Map<string, UsageHour[]>();
    for (const h of shown) models.set(`${h.provider}\u0000${h.model}`, [...(models.get(`${h.provider}\u0000${h.model}`) ?? []), h]);
    const sourceWord = (s: CostSource) => s === "reported" ? t("reported") : s === "priced" ? t("priced") : t("unpriced");
    const rows = [...models.entries()].map(([k, list]) => {
      const [provider, model] = k.split("\u0000") as [string, string];
      const sources = new Set(list.map(h => h.cost.source));
      const src: CostSource = sources.has("unpriced") ? "unpriced" : sources.has("reported") ? "reported" : "priced";
      return { provider, model, tokens: list.reduce((s, h) => s + tokensOf(h), 0), cost: list.reduce((s, h) => s + costOf(h), 0), replies: list.reduce((s, h) => s + h.replies, 0), src };
    }).sort((a, b) => (view === "cost" ? b.cost - a.cost : b.tokens - a.tokens));
    const table = el("table", { class: "usage-table" },
      el("thead", {}, el("tr", {}, ...[t("Model"), t("Replies"), t("Tokens"), t("Cost"), t("Source")].map(h => el("th", { text: h })))),
      el("tbody", {}, ...rows.map(r => el("tr", {},
        el("td", {}, brandMark(r.provider, providerOf(r.provider).name, 12), el("span", { text: r.model })),
        el("td", { text: r.replies.toLocaleString(locale()) }),
        el("td", { text: tokens(r.tokens) }),
        el("td", { text: r.src === "unpriced" ? "—" : money(r.cost) }),
        el("td", { class: `usage-source ${r.src}`, text: sourceWord(r.src) })))));
    element.replaceChildren(head,
      el("div", { class: "usage-total" },
        el("strong", { text: view === "cost" ? money(cost) : tokens(total) }),
        el("p", { class: "muted", text: measure === "cost" ? note : t("{n} replies", { n: sum(h => h.replies).toLocaleString(locale()) }) }),
        el("div", { class: "usage-providers" }, ...byProvider)),
      chart(series(shown, starts, range, view), starts, range, view),
      el("div", { class: "usage-tiles" },
        tile(t("Tokens processed"), tokens(total)),
        tile(t("Cached input"), tokens(sum(h => h.cacheRead))),
        tile(t("Fresh input"), tokens(sum(h => h.input + h.cacheWrite5m + h.cacheWrite1h)), t("Input not read from the cache, including what was written to it.")),
        tile(t("Output"), tokens(sum(h => h.output))),
        tile(t("Cache savings"), unpricedTokens === total ? "—" : money(sum(h => h.cost.savings)), t("What the cached input would have cost as fresh input, at API prices."))),
      table);
  };

  const refresh = () => {
    const mine = ++asked;
    const now = Date.now();
    const from = buckets(range, now)[0]!;
    failed = null;
    paint();
    load(from, now + HOUR, true).then(h => { if (mine === asked) { hours = h; paint(); } },
      e => { if (mine === asked) { failed = e; paint(); } });
  };
  paint();
  return { element, refresh };
}
