// Nest -> Flock, the Overview's head: the numbers people look for first (time, cost, context,
// tokens) with what each means, the session over time, where its tokens went, the rest folded.
import type { SessionView } from "../../view.gen";
import { el } from "../../dom";
import { t, locale } from "../../i18n";
import { AGENTS } from "../../agents.gen";
import { agentName } from "../../island/views";
import { machineSentence } from "../../session-key";
import { tokens } from "../../cost";
import { minutes, sessionChart, type Measure } from "../../session-chart";
import { ageLabel, contextUsed, integrationLimits, isHermes, metricSource, metricsHealth, responseTime, runningTime, sessionCost } from "./flock-steps";

const NOT = () => t("Not reported");

/** How full the context is, by the usage levels: amber at 70%, red at 90%. */
export function contextMeter(s: SessionView): HTMLElement | null {
  const pct = s.context_percent;
  if (pct == null) return null;
  const meter = el("meter", { class: `session-context-meter${pct >= 90 ? " critical" : pct >= 70 ? " warn" : ""}` });
  meter.setAttribute("min", "0"); meter.setAttribute("max", "100"); meter.setAttribute("value", String(pct));
  meter.setAttribute("aria-label", t("Context used: {percent}%", { percent: Math.round(pct) }));
  return meter;
}

/** A long run in hours: 250 min reads as 4 h 10 min. */
const duration = (s: SessionView): string => {
  if (s.elapsed_ms == null || s.elapsed_ms < 3_600_000) return runningTime(s);
  const m = Math.floor(s.elapsed_ms / 60_000);
  return t("{h} h {m} min", { h: Math.floor(m / 60), m: m % 60 });
};

const money = (v: number) => `≈$${v < 10 ? v.toFixed(2) : v.toFixed(v < 1000 ? 1 : 0)}`;

let chartPick: "cost" | "tokens" | "context" = "cost";

/** The session's numbers, each with what it means, its line over time, and where its tokens went. */
export function overviewNumbers(s: SessionView): HTMLElement {
  const trace = s.trace ?? [];
  const info = s.metric_info;
  const input = info?.input_tokens, output = info?.output_tokens;
  const total = input != null || output != null ? (input ?? 0) + (output ?? 0) : null;
  const turns = info?.turns;
  const hours = (s.elapsed_ms ?? 0) / 3_600_000;
  const pct = s.context_percent;
  const fact = (label: string, value: string, sub: string[], extra: HTMLElement | null = null) =>
    el("div", { class: "session-fact" }, el("dt", { text: label }),
      el("dd", { class: value === NOT() || value === t("Price unavailable") ? "unknown" : "", text: value }),
      extra, sub.length ? el("p", { class: "session-fact-sub", text: sub.join(" · ") }) : null);
  const facts = el("dl", { class: "session-facts" },
    fact(responseTime(s) ? t("Model response time") : t("Running time"), duration(s),
      turns ? [turns === 1 ? t("1 turn") : t("{n} turns", { n: turns })] : []),
    fact(t("Cost so far"), sessionCost(s), s.cost_usd == null ? [] : [
      ...(hours >= 1 / 6 ? [t("{rate} an hour", { rate: money(s.cost_usd / hours) })] : []),
      ...(turns ? [t("{value} a turn", { value: money(s.cost_usd / turns) })] : []),
    ]),
    fact(t("Context used"), contextUsed(s), pct && s.context_tokens
      ? [t("{used} of {window}", { used: tokens(s.context_tokens), window: tokens(Math.round(s.context_tokens * 100 / pct / 1000) * 1000) })]
      : [], contextMeter(s)),
    fact(t("Tokens"), total == null ? NOT() : tokens(total),
      input && info?.cached_tokens != null ? [t("{percent}% from cache", { percent: Math.round((info.cached_tokens / input) * 100) })] : []));
  facts.title = isHermes(s)
    ? t("Hermes time counts completed API calls observed since its plugin loaded. Context is its latest report; cost comes from the local session database.")
    : s.agent === "codex"
    ? t("Codex time adds reported turn durations and the active turn. Cost is an estimate at current standard API prices, not a subscription charge.")
    : s.cost_estimated
    ? t("Cost is an estimate from reported tokens and current API prices. Missing model or provider prices remain unavailable.")
    : t("The CLI's last reported metrics. Cost is estimated at API prices; a subscription is not charged this.");
  if (s.price_checked_at != null) facts.title += ` ${t("Prices checked: {time}", { time: new Date(s.price_checked_at * 1000).toLocaleString(locale()) })}`;
  // Four "Not reported" facts say nothing the line under them does not: show only the line.
  const known = [runningTime(s), sessionCost(s), contextUsed(s)].some((v) => v !== NOT()) || total != null;
  return el("section", { class: "session-head" }, ...(known ? [facts, overTime(trace), tokenSplit(s)] : []),
    el("p", { class: "detail-footnote", text: metricsHealth(s) }));
}

/** Cost, tokens or context over the session, one at a time: one scale per chart. */
function overTime(trace: SessionView["trace"]): HTMLElement | null {
  const measures: Record<typeof chartPick, Measure> = {
    cost: { name: t("Cost"), value: (p) => p.cost_usd, max: null, say: money },
    tokens: { name: t("Tokens"), value: (p) => p.tokens, max: null, say: tokens },
    context: { name: t("Context"), value: (p) => p.context_percent, max: 100, say: (v) => `${Math.round(v)}%` },
  };
  const has = (Object.keys(measures) as (typeof chartPick)[]).filter((k) => trace.some((p) => measures[k].value(p) != null));
  if (!has.length) return null;
  if (!has.includes(chartPick)) chartPick = has[0];
  const box = el("section", { class: "session-chart" });
  const picks = el("div", { class: "session-chart-picks" });
  picks.setAttribute("role", "radiogroup");
  picks.setAttribute("aria-label", t("Over the session"));
  const paint = () => {
    for (const b of picks.children) b.setAttribute("aria-checked", String((b as HTMLElement).dataset.pick === chartPick));
    box.querySelector(".session-chart-body, .session-chart-empty")?.replaceWith(sessionChart(trace, measures[chartPick]));
  };
  for (const k of has) {
    const b = el("button", { class: "nest-sub", text: measures[k].name, onclick: () => { chartPick = k; paint(); } });
    b.type = "button"; b.dataset.pick = k; b.setAttribute("role", "radio");
    picks.append(b);
  }
  const span = trace.length > 1 ? trace[trace.length - 1].secs : 0; // the axis ends there too
  box.append(el("div", { class: "session-chart-head" },
    el("div", {}, el("h4", { text: t("Over the session") }),
      span ? el("p", { class: "session-chart-note", text: t("{time} since its first reply, pauses included", { time: minutes(span) }) }) : null),
    has.length > 1 ? picks : null), el("span"));
  box.lastElementChild!.replaceWith(sessionChart(trace, measures[chartPick]));
  paint();
  return box;
}

/** Where the session's tokens went: new input, cache read and written, and output, in one bar. */
function tokenSplit(s: SessionView): HTMLElement | null {
  const info = s.metric_info;
  if (info?.input_tokens == null) return null;
  const read = info.cached_tokens ?? 0, wrote = info.cache_write_tokens ?? 0, out = info.output_tokens ?? 0;
  const parts: [string, number][] = [[t("New input"), Math.max(0, info.input_tokens - read - wrote)], [t("Cache read"), read], [t("Cache write"), wrote], [t("Output"), out]];
  const sum = parts.reduce((a, [, n]) => a + n, 0);
  if (!sum) return null;
  const share = (n: number) => (n / sum) * 100;
  const label = (n: number) => { const v = share(n); return v > 0 && v < 1 ? "<1%" : `${Math.round(v)}%`; };
  const bar = el("div", { class: "session-split-bar" }, ...parts.map(([, n], i) => {
    const seg = el("span", { class: `session-split-seg seg-${i}` });
    seg.style.flexGrow = String(n);
    return n ? seg : null;
  }));
  bar.setAttribute("aria-hidden", "true");
  return el("section", { class: "session-split" }, el("h4", { text: t("Where the tokens went") }), bar,
    el("dl", { class: "session-split-legend" }, ...parts.map(([name, n], i) => el("div", {},
      el("dt", {}, el("span", { class: `session-split-swatch seg-${i}` }), document.createTextNode(name)),
      el("dd", { text: `${tokens(n)} · ${label(n)}` })))));
}

let detailsOpen = false;

/** Everything else about the session, folded: where it runs, what read its numbers, and when. */
export function sessionDetails(s: SessionView, status: string): HTMLElement {
  const entry = AGENTS.find(a => a.id === (s.agent === "other" ? s.agent_name : s.agent));
  const n = (v: number | null | undefined) => v == null ? null : v.toLocaleString(locale());
  const info = s.metric_info;
  const rows: [string, string | null | undefined, boolean?][] = [
    [t("Project"), s.project, true], [t("Repository"), s.roost, true], [t("Branch"), s.branch, true], [t("Folder"), s.cwd, true],
    [t("Agent"), agentName(s)], [t("Model"), info?.model, true], [t("Provider"), info?.provider], [t("Pricing provider"), info?.price_provider],
    [t("Editor"), s.editor === agentName(s) ? null : s.editor], [t("Machine"), machineSentence(s)], [t("Status"), status],
    [t("Cost source"), info?.cost_source === "catalog" ? t("API price estimate") : info?.cost_source === "agent-estimate" ? t("Estimated by agent") : info?.cost_source === "agent" ? t("Reported by agent") : null],
    [t("Price catalog"), s.cost_estimated ? "models.dev" : null],
    [t("Prices checked"), s.price_checked_at == null ? null : new Date(s.price_checked_at * 1000).toLocaleString(locale())],
    [t("Context tokens"), n(s.context_tokens)],
    [t("Session input tokens"), n(info?.input_tokens)], [t("Session output tokens"), n(info?.output_tokens)],
    [t("Session cached tokens"), n(info?.cached_tokens)], [t("Session cache write tokens"), n(info?.cache_write_tokens)],
    [t("Premium requests"), n(info?.premium_requests)], [t("Service credits"), n(info?.service_credits)],
    [t("Cost last read"), ageLabel(s.cost_age_secs)], [t("Time last read"), ageLabel(s.elapsed_age_secs)], [t("Context last read"), ageLabel(s.context_age_secs)],
    [t("Integration status"), metricsHealth(s)], [t("Last agent event"), ageLabel(s.event_age_secs)],
    [t("Last metrics read"), ageLabel(s.metrics_age_secs)], [t("Last metrics check"), ageLabel(s.metrics_checked_age_secs)],
    [t("Metrics source"), metricSource(s)],
    [t("Watch sessions"), entry ? (entry.watch ? t("Yes") : t("Not supported here")) : t("External integration")],
    [t("Answer permissions"), entry?.answer ? t("A card on the island") : t("Its own terminal")],
    [t("Start from Vults"), entry?.drive === "available" ? t("Yes") : entry?.drive === "planned" ? t("Planned; not enabled here") : t("Not supported here")],
  ];
  const box = el("details", { class: "session-details" }, el("summary", { text: t("Session details") }),
    // Names and paths in mono, prose in sans.
    el("dl", { class: "context-dl" }, ...rows.flatMap(([k, v, code]) => (v ? [el("dt", { text: k }), el("dd", { class: code ? "ctx-code" : "", text: v })] : []))),
    ...integrationLimits(s).map(text => el("p", { class: "detail-footnote", text })));
  (box as HTMLDetailsElement).open = detailsOpen;
  box.addEventListener("toggle", () => { detailsOpen = (box as HTMLDetailsElement).open; });
  return box;
}
