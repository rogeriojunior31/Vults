// Usage on this computer (U6): what Claude Code, Codex, OpenCode and Antigravity used, read from
// their own logs and databases by the app's local scan (U4) and priced by kind (U5). Cost or
// tokens, over 24 hours (by hour) or 7, 30 or 90 days (by day): the total and where its figures
// come from, a stacked column chart per provider (the columns add up to the total, which layered
// lines hide), the providers' shares, tiles by kind and a table by model. The chart is HTML, so a
// column keeps its 2 px gaps and rounded end at any width; its scale is a real one, every column
// reads out on hover or with the arrow keys, and a table carries the same figures for a reader.
// An hour older than what Vults keeps is *not kept*, never zero.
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
/** What the backend answers: the hours, and from when this computer keeps them (epoch ms). */
export type LocalUsage = { hours: UsageHour[]; keptFromMs: number };
export type UsageBackend = (fromMs: number, toMs: number, scan: boolean) => Promise<LocalUsage>;

export type Range = "24h" | "7d" | "30d" | "90d";
export type Measure = "cost" | "tokens";
const DAYS: Record<Range, number> = { "24h": 1, "7d": 7, "30d": 30, "90d": 90 };
const KEY = "vults.usage-page";
const HOUR = 3_600_000;

/** Each provider's name and color token, in the fixed order the columns stack (bottom first): a
 *  color follows its provider, never its rank. The order keeps the hardest pair for color-blind
 *  readers apart; the marks, the legend and the readout name each one too. */
const PROVIDERS: [string, { name: string; color: string }][] = [
  ["claude", { name: "Claude Code", color: "var(--usage-claude)" }],
  ["codex", { name: "Codex", color: "var(--usage-codex)" }],
  ["antigravity", { name: "Antigravity", color: "var(--usage-antigravity)" }],
  ["opencode", { name: "OpenCode", color: "var(--usage-opencode)" }],
];
const ORDER = new Map(PROVIDERS.map(([id], i) => [id, i]));
const KNOWN = new Map(PROVIDERS);
const providerOf = (id: string) => KNOWN.get(id) ?? { name: id, color: "var(--fg-dim)" };
const byOrder = (a: string, b: string) => (ORDER.get(a) ?? 99) - (ORDER.get(b) ?? 99) || a.localeCompare(b);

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

/** Where a bucket ends: the next hour, or the next local day (a DST day is 23 or 25 hours). */
function bucketEnd(start: number, range: Range): number {
  if (range === "24h") return start + HOUR;
  const d = new Date(start);
  d.setDate(d.getDate() + 1);
  return d.getTime();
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
  return new Map([...out].sort(([a], [b]) => byOrder(a, b)));
}

/** Tokens with no price, per bucket: in Cost they are a gap in the figure, not a zero. */
function unpricedPer(hours: UsageHour[], starts: number[], range: Range): number[] {
  const row = starts.map(() => 0);
  for (const h of hours) {
    if (h.cost.source !== "unpriced") continue;
    const i = starts.indexOf(range === "24h" ? h.hour : dayStart(h.hour));
    if (i >= 0) row[i] += tokensOf(h);
  }
  return row;
}

/** A scale for a peak: 0 up to a round top in steps of 1, 2 or 5 times a power of ten, about
 *  `count` of them. Whole steps only for tokens. */
export function niceScale(peak: number, count = 4, whole = false): number[] {
  if (!(peak > 0) || !Number.isFinite(peak)) return [0, whole ? 1 : 0.01];
  const raw = peak / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  let step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  if (whole) step = Math.max(1, Math.round(step));
  const ticks: number[] = [];
  // Rounded so 0.1 + 0.2 stays 0.3 on the axis.
  for (let v = 0; v < peak + step * 0.999; v += step) ticks.push(Number(v.toPrecision(12)));
  if (ticks.length < 2) ticks.push(step);
  return ticks;
}

/** An axis tick: compact and round ($0.5, $12, $1.2K; 950, 1.2M), one style per axis. */
export function axisValue(v: number, measure: Measure): string {
  if (measure === "tokens") return tokens(v);
  if (v === 0) return "$0";
  if (v >= 1000) return `$${tokens(v)}`;
  return `$${Number(v.toFixed(v < 1 ? 2 : v < 10 ? 1 : 0))}`;
}

/** Which buckets get a date under the axis: every 6 hours, each day of a week, else about five. */
export function xTicks(range: Range, starts: number[]): number[] {
  if (range === "24h") return starts.map((s, i) => (new Date(s).getHours() % 6 === 0 ? i : -1)).filter(i => i >= 0);
  if (range === "7d") return starts.map((_, i) => i);
  const every = range === "30d" ? 7 : 15;
  const out: number[] = [];
  for (let i = starts.length - 1; i >= 0; i -= every) out.unshift(i);
  return out;
}

function tickLabel(start: number, range: Range): string {
  const d = new Date(start);
  if (range === "24h") return d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  if (range === "7d") return d.toLocaleDateString(locale(), { weekday: "short" });
  return d.toLocaleDateString(locale(), { month: "short", day: "numeric" });
}

/** A bucket named in full, for the readout and the table. */
export function bucketName(start: number, range: Range): string {
  const d = new Date(start);
  if (range === "24h") {
    const fmt: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
    return t("{day}, {from} to {to}", {
      day: d.toLocaleDateString(locale(), { weekday: "short", month: "short", day: "numeric" }),
      from: d.toLocaleTimeString(locale(), fmt),
      to: new Date(start + HOUR).toLocaleTimeString(locale(), fmt),
    });
  }
  return d.toLocaleDateString(locale(), { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

type Chart = {
  data: Map<string, number[]>;
  starts: number[];
  range: Range;
  measure: Measure;
  /** Per bucket: none kept (older than the days Vults keeps), so unknown. */
  unknown: boolean[];
  /** Per bucket, tokens with no price (Cost only). */
  unpriced: number[];
  now: number;
};

const fmt = (v: number, measure: Measure) => (measure === "cost" ? money(v) : tokens(v));

const SVG = "http://www.w3.org/2000/svg";
const svg = (tag: string, attrs: Record<string, string> = {}): SVGElement => {
  const node = document.createElementNS(SVG, tag) as SVGElement;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};
let gradients = 0;

/** A monotone cubic through the points (Fritsch-Carlson): the curve never overshoots a value, so a
 *  smooth area still reads exactly at each bucket. The segments only; the caller places the pen. */
export function monotone(pts: [number, number][]): string {
  const n = pts.length;
  if (n < 2) return "";
  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1]![0] - pts[i]![0]);
    m.push(dx[i]! ? (pts[i + 1]![1] - pts[i]![1]) / dx[i]! : 0);
  }
  const tg = pts.map((_, i) => i === 0 ? m[0]! : i === n - 1 ? m[n - 2]! : m[i - 1]! * m[i]! <= 0 ? 0 : (m[i - 1]! + m[i]!) / 2);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { tg[i] = 0; tg[i + 1] = 0; continue; }
    const a = tg[i]! / m[i]!, b = tg[i + 1]! / m[i]!, s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); tg[i] = k * a * m[i]!; tg[i + 1] = k * b * m[i]!; }
  }
  let d = "";
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i]!, [x1, y1] = pts[i + 1]!, h = dx[i]! / 3;
    d += ` C${(x0 + h).toFixed(2)},${(y0 + tg[i]! * h).toFixed(2)} ${(x1 - h).toFixed(2)},${(y1 - tg[i + 1]! * h).toFixed(2)} ${x1.toFixed(2)},${y1.toFixed(2)}`;
  }
  return d;
}

/** Tokens' form: each provider a smooth band stacked on the ones below, filled with its color
 *  fading down, its top edge drawn. The columns stay on top, empty, for the hover and the keys. */
function areas(data: Map<string, number[]>, n: number, top: number): SVGElement {
  const W = 1000, H = 100;
  const x = (i: number) => ((i + 0.5) / n) * W;
  const y = (v: number) => H - Math.max(0, Math.min(1, v / top)) * H;
  const root = svg("svg", { class: "uc-areas", viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none" });
  root.setAttribute("aria-hidden", "true");
  const defs = svg("defs");
  root.append(defs);
  const below = new Array(n).fill(0) as number[];
  for (const [provider, row] of data) {
    const lower = below.slice();
    const upper = below.map((b, i) => b + (row[i] ?? 0));
    upper.forEach((v, i) => { below[i] = v; });
    const id = `uc-fill-${++gradients}`;
    const color = providerOf(provider).color;
    const grad = svg("linearGradient", { id, x1: "0", y1: "0", x2: "0", y2: "1" });
    const stop = (offset: string, opacity: string) => {
      const s = svg("stop", { offset });
      s.setAttribute("style", `stop-color: ${color}; stop-opacity: ${opacity}`);
      return s;
    };
    grad.append(stop("0", ".55"), stop("1", ".08"));
    defs.append(grad);
    const up: [number, number][] = upper.map((v, i) => [x(i), y(v)]);
    const down: [number, number][] = lower.map((v, i) => [x(i), y(v)] as [number, number]).reverse();
    const edge = `M${up[0]![0].toFixed(2)},${up[0]![1].toFixed(2)}${monotone(up)}`;
    const fill = `${edge} L${down[0]![0].toFixed(2)},${down[0]![1].toFixed(2)}${monotone(down)} Z`;
    const g = svg("g", { class: "uc-area" });
    g.dataset.provider = provider;
    g.append(svg("path", { d: fill, fill: `url(#${id})` }));
    const line = svg("path", { d: edge, class: "uc-line" });
    line.setAttribute("style", `stroke: ${color}`);
    g.append(line);
    root.append(g);
  }
  return root;
}

/** The columns, their scale, the hover and keyboard readout, and the same figures as a table. */
export function usageChart(c: Chart): { element: HTMLElement; show: (i: number | null) => void } {
  const n = c.starts.length;
  const totals = c.starts.map((_, i) => [...c.data.values()].reduce((s, row) => s + (row[i] ?? 0), 0));
  const ticks = niceScale(Math.max(0, ...totals), 4, c.measure === "tokens");
  const top = ticks[ticks.length - 1]!;
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / top) * 100))}%`;
  const hourly = c.range === "24h";
  const caption = c.measure === "cost"
    ? (hourly ? t("Cost per hour by provider") : t("Cost per day by provider"))
    : (hourly ? t("Tokens per hour by provider") : t("Tokens per day by provider"));

  const yAxis = el("div", { class: "uc-y" });
  yAxis.setAttribute("aria-hidden", "true");
  const grid = el("div", { class: "uc-grid" });
  for (const v of ticks) {
    const label = el("span", { text: axisValue(v, c.measure) });
    label.style.bottom = pct(v);
    yAxis.append(label);
    const line = el("span", { class: v === 0 ? "base" : "" });
    line.style.bottom = pct(v);
    grid.append(line);
  }
  const area = c.measure === "tokens";
  const cols = el("div", { class: `uc-cols${n > 40 ? " dense" : ""}${area ? " area" : ""}` });
  const columns: HTMLElement[] = [];
  c.starts.forEach((_, i) => {
    const col = el("div", { class: "uc-col" });
    col.dataset.i = String(i);
    if (c.unknown[i]) {
      col.classList.add("unknown");
    } else if (!area) {
      const stack = el("div", { class: "uc-stack" });
      // The columns rise one after another when the chart is drawn (reduced motion: no rise).
      stack.style.animationDelay = `${Math.min(i * 14, 420)}ms`;
      stack.style.height = pct(totals[i]!);
      for (const [provider, row] of c.data) {
        const v = row[i] ?? 0;
        if (!v) continue;
        const seg = el("span", { class: "uc-seg" });
        seg.dataset.provider = provider;
        seg.style.flexGrow = String(v);
        seg.style.background = providerOf(provider).color;
        stack.append(seg);
      }
      col.append(stack);
      // Tokens with no price would read as nothing in Cost: a hatched stub says they are there.
      if (c.measure === "cost" && c.unpriced[i]! > 0) col.append(el("span", { class: "uc-unpriced" }));
    }
    columns.push(col);
    cols.append(col);
  });
  // The readout is for the eyes; a reader hears a column only when the keyboard picks it, never a
  // stream of them as the mouse crosses the chart.
  const readout = el("div", { class: "uc-readout" });
  readout.hidden = true;
  readout.setAttribute("aria-hidden", "true");
  const spoken = el("p", { class: "sr-only" });
  spoken.setAttribute("role", "status");
  spoken.setAttribute("aria-live", "polite");
  const plot = el("div", { class: "uc-plot" }, grid, ...(area ? [areas(c.data, n, top)] : []), cols, readout);
  plot.tabIndex = 0;
  plot.setAttribute("role", "group");
  plot.setAttribute("aria-label", `${caption}. ${t("Use the arrow keys to read each column.")}`);
  const xAxis = el("div", { class: "uc-x" });
  xAxis.setAttribute("aria-hidden", "true");
  for (const i of xTicks(c.range, c.starts)) {
    const label = el("span", { text: tickLabel(c.starts[i]!, c.range) });
    label.style.left = `${((i + 0.5) / n) * 100}%`;
    if (i === 0) label.classList.add("first");
    if (i === n - 1) label.classList.add("last");
    xAxis.append(label);
  }

  let shown: number | null = null;
  const show = (i: number | null, speak = false) => {
    if (shown !== null) columns[shown]?.classList.remove("on");
    shown = i;
    if (i === null) { readout.hidden = true; if (speak) spoken.textContent = ""; return; }
    columns[i]?.classList.add("on");
    const isLast = i === n - 1 && c.starts[i]! <= c.now && c.now < bucketEnd(c.starts[i]!, c.range);
    const title = isLast ? t("{when} (so far)", { when: bucketName(c.starts[i]!, c.range) }) : bucketName(c.starts[i]!, c.range);
    const rows: HTMLElement[] = [];
    const lines = [title];
    const note = (text: string) => { rows.push(el("p", { class: "uc-note", text })); lines.push(text); };
    if (c.unknown[i]) {
      note(t("Not kept: older than the usage Vults keeps (Settings → General)."));
    } else {
      // Only the providers with something in this column: the readout has to fit a narrow plot.
      const present = [...c.data].filter(([, row]) => (row[i] ?? 0) > 0);
      for (const [provider, row] of present) {
        const key = el("span", { class: "uc-key" });
        key.style.background = providerOf(provider).color;
        const value = fmt(row[i] ?? 0, c.measure);
        rows.push(el("div", { class: "uc-row" }, key, brandMark(provider, providerOf(provider).name, 12),
          el("strong", { text: value }), el("span", { text: providerOf(provider).name })));
        lines.push(`${providerOf(provider).name} ${value}`);
      }
      if (present.length > 1) {
        rows.push(el("div", { class: "uc-row total" }, el("strong", { text: fmt(totals[i]!, c.measure) }), el("span", { text: t("Total") })));
        lines.push(`${t("Total")} ${fmt(totals[i]!, c.measure)}`);
      }
      if (!present.length && !(c.measure === "cost" && c.unpriced[i]! > 0)) note(t("No usage in this hour or day."));
      if (c.measure === "cost" && c.unpriced[i]! > 0) {
        note(t("{tokens} tokens have no price and are not in this figure.", { tokens: tokens(c.unpriced[i]!) }));
      }
    }
    readout.replaceChildren(el("p", { class: "uc-when", text: title }), ...rows);
    readout.hidden = false;
    if (speak) spoken.textContent = lines.join(". ");
    // Beside the column, on the side it fits, and never past the plot's edges.
    const width = plot.clientWidth, box = readout.offsetWidth;
    if (!width || !box) {
      readout.style.left = `${((i + 0.5) / n) * 100}%`;
      return;
    }
    const center = ((i + 0.5) / n) * width;
    const left = center + 12 + box <= width ? center + 12 : center - 12 - box;
    readout.style.left = `${Math.max(0, Math.min(width - box, left))}px`;
  };
  const at = (e: PointerEvent) => {
    const box = cols.getBoundingClientRect();
    if (!box.width) return null;
    return Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - box.left) / box.width) * n)));
  };
  plot.addEventListener("pointermove", (e: PointerEvent) => show(at(e)));
  plot.addEventListener("pointerleave", () => { if (document.activeElement !== plot) show(null); });
  plot.addEventListener("focus", () => show(shown ?? n - 1, true));
  plot.addEventListener("blur", () => show(null));
  plot.addEventListener("keydown", (e: KeyboardEvent) => {
    const next = e.key === "ArrowLeft" ? (shown ?? n) - 1 : e.key === "ArrowRight" ? (shown ?? -1) + 1
      : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : e.key === "Escape" ? null : undefined;
    if (next === undefined) return;
    e.preventDefault();
    show(next === null ? null : Math.max(0, Math.min(n - 1, next)), true);
  });

  // The same figures, for a screen reader or anyone who wants them all at once.
  const providers = [...c.data.keys()];
  const table = el("table", { class: "uc-table sr-only" },
    el("caption", { text: caption }),
    el("thead", {}, el("tr", {}, el("th", { text: t("When") }), ...providers.map(p => el("th", { text: providerOf(p).name })), el("th", { text: t("Total") }))),
    el("tbody", {}, ...c.starts.map((s, i) => el("tr", {},
      el("th", { text: bucketName(s, c.range) }),
      ...(c.unknown[i]
        ? [el("td", { text: t("Not kept") })]
        : [...providers.map(p => el("td", { text: fmt(c.data.get(p)![i] ?? 0, c.measure) })), el("td", { text: fmt(totals[i]!, c.measure) })])))));
  const element = el("figure", { class: "uc" },
    el("div", { class: "uc-frame" }, yAxis, plot), xAxis, spoken, table);
  return { element, show };
}

/** The providers' shares of the period: one segmented bar, and a legend that carries every figure
 *  (the bar itself is hidden from a reader). Hovering a name lights its columns in the chart. */
function shares(totals: [string, number][], measure: Measure, chart: HTMLElement): HTMLElement {
  const sum = totals.reduce((s, [, v]) => s + v, 0);
  const bar = el("div", { class: "uc-share" });
  bar.setAttribute("aria-hidden", "true");
  const light = (provider: string | null) => {
    for (const sel of [".uc-seg", ".uc-area"]) {
      for (const seg of chart.querySelectorAll<HTMLElement | SVGElement>(sel)) seg.classList.toggle("dim", provider !== null && seg.dataset.provider !== provider);
    }
  };
  const legend = el("ul", { class: "uc-legend" });
  legend.setAttribute("aria-label", t("Providers"));
  for (const [provider, value] of totals) {
    const part = el("span");
    part.style.flexGrow = String(value);
    part.style.background = providerOf(provider).color;
    if (value > 0) bar.append(part);
    const swatch = el("span", { class: "uc-swatch" });
    swatch.style.background = providerOf(provider).color;
    const item = el("li", { class: "uc-legend-item" }, swatch, brandMark(provider, providerOf(provider).name, 13),
      el("span", { class: "uc-legend-name", text: providerOf(provider).name }),
      el("strong", { text: fmt(value, measure) }),
      el("span", { class: "uc-legend-share", text: sum ? `${Math.round((value / sum) * 100)}%` : "—" }));
    item.dataset.provider = provider;
    item.addEventListener("pointerenter", () => light(provider));
    item.addEventListener("pointerleave", () => light(null));
    legend.append(item);
  }
  return el("div", { class: "uc-shares" }, bar, legend);
}

export function createUsagePage(load: UsageBackend): { element: HTMLElement; refresh: () => void } {
  let saved: { range?: Range; measure?: Measure } = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { /* defaults */ }
  let range: Range = saved.range && saved.range in DAYS ? saved.range : "7d";
  let measure: Measure = saved.measure === "tokens" ? "tokens" : "cost";
  let got: { usage: LocalUsage; range: Range } | null = null;
  let failed: unknown = null;
  let loading = false;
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
    element.classList.toggle("loading", loading && !!got);
    element.setAttribute("aria-busy", String(loading));
    if (failed !== null && !got) {
      element.replaceChildren(head, viewState("error", t("Could not read the usage."), undefined, el("button", { class: "btn", text: t("Try again"), onclick: () => refresh() }), String(failed)));
      return;
    }
    if (!got) { element.replaceChildren(head, viewState("loading", t("Reading the agents' logs…"))); return; }
    // While a new period loads, the last one stays on screen, dimmed, under its own dates.
    const shownRange = got.range;
    const now = Date.now();
    const starts = buckets(shownRange, now);
    const keptFrom = got.usage.keptFromMs;
    const unknown = starts.map(s => bucketEnd(s, shownRange) <= keptFrom);
    const shown = got.usage.hours.filter(h => h.hour >= starts[0]!);
    const failNote = failed !== null
      ? [viewState("error", t("Could not read the usage."), t("The last loaded view is kept and may be out of date."), el("button", { class: "btn", text: t("Try again"), onclick: () => refresh() }), String(failed))]
      : [];
    if (!shown.length) {
      element.replaceChildren(head, ...failNote, unknown.every(Boolean)
        ? viewState("empty", t("This period is older than the usage Vults keeps."), t("Keep usage longer in Settings → General to see it next time."))
        : viewState("empty", t("No usage in this period."), t("Replies from Claude Code, Codex, OpenCode and Antigravity show here once they work on this computer.")));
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
    const partial = unknown.some(Boolean)
      ? el("p", { class: "usage-partial", text: t("The hatched days are older than the usage Vults keeps: unknown, not zero.") })
      : null;
    const chart = usageChart({ data: series(shown, starts, shownRange, view), starts, range: shownRange, measure: view,
      unknown, unpriced: view === "cost" ? unpricedPer(shown, starts, shownRange) : starts.map(() => 0), now });
    const providerTotals = [...new Set(shown.map(h => h.provider))].sort(byOrder).map(p => {
      const rows = shown.filter(h => h.provider === p);
      return [p, view === "cost" ? rows.reduce((s, h) => s + costOf(h), 0) : rows.reduce((s, h) => s + tokensOf(h), 0)] as [string, number];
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
    const peak = Math.max(...rows.map(r => (view === "cost" ? r.cost : r.tokens)), 0);
    const table = el("table", { class: "usage-table" },
      el("thead", {}, el("tr", {}, ...[t("Model"), t("Replies"), t("Tokens"), t("Cost"), t("Source")].map(h => el("th", { text: h })))),
      el("tbody", {}, ...rows.map(r => {
        const value = view === "cost" ? r.cost : r.tokens;
        const fill = el("span", { class: "usage-model-bar" });
        fill.style.width = peak ? `${(value / peak) * 100}%` : "0";
        fill.style.background = providerOf(r.provider).color;
        fill.setAttribute("aria-hidden", "true");
        return el("tr", {},
          el("td", {}, el("div", { class: "usage-model" }, brandMark(r.provider, providerOf(r.provider).name, 12), el("span", { text: r.model })), fill),
          el("td", { text: r.replies.toLocaleString(locale()) }),
          el("td", { text: tokens(r.tokens) }),
          el("td", { text: r.src === "unpriced" ? "—" : money(r.cost) }),
          el("td", { class: `usage-source ${r.src}`, text: sourceWord(r.src) }));
      })));
    element.replaceChildren(head, ...failNote,
      el("div", { class: "usage-total" },
        el("strong", { text: view === "cost" ? money(cost) : tokens(total) }),
        el("p", { class: "muted", text: measure === "cost" ? note : t("{n} replies", { n: sum(h => h.replies).toLocaleString(locale()) }) })),
      chart.element,
      ...(partial ? [partial] : []),
      shares(providerTotals, view, chart.element),
      el("div", { class: "usage-tiles" },
        tile(t("Tokens processed"), tokens(total)),
        tile(t("Cached input"), tokens(sum(h => h.cacheRead))),
        tile(t("Fresh input"), tokens(sum(h => h.input + h.cacheWrite5m + h.cacheWrite1h)), t("Input not read from the cache, including what was written to it.")),
        tile(t("Output"), tokens(sum(h => h.output))),
        tile(t("Cache savings"), unpricedTokens === total ? "—" : money(sum(h => h.cost.savings)), t("What the cached input would have cost as fresh input, at API prices."))),
      el("div", { class: "usage-table-wrap" }, table));
  };

  const refresh = () => {
    const mine = ++asked;
    const now = Date.now();
    const asking = range;
    const from = buckets(asking, now)[0]!;
    loading = true;
    paint();
    load(from, now + HOUR, true).then(usage => { if (mine === asked) { got = { usage, range: asking }; failed = null; loading = false; paint(); } },
      e => { if (mine === asked) { failed = e; loading = false; paint(); } });
  };
  paint();
  return { element, refresh };
}
