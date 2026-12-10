// Nest -> Flock, the Overview's head: the numbers people look for first (time, cost, context,
// tokens), each with its own line over the session, and every other fact folded under it.
import type { SessionView } from "../../view.gen";
import { el } from "../../dom";
import { t, locale } from "../../i18n";
import { AGENTS } from "../../agents.gen";
import { agentName } from "../../island/views";
import { machineSentence } from "../../session-key";
import { tokens } from "../../cost";
import { spark } from "../../spark";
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

/** The four numbers, each with its line once the session has two points of it. */
export function overviewNumbers(s: SessionView): HTMLElement {
  const trace = s.trace ?? [];
  const info = s.metric_info;
  const total = info && (info.input_tokens != null || info.output_tokens != null) ? (info.input_tokens ?? 0) + (info.output_tokens ?? 0) : null;
  const money = (v: number) => `≈$${v.toFixed(2)}`;
  const tile = (label: string, value: string, chart: Element | null, extra: HTMLElement | null = null) =>
    el("div", { class: "session-metric" }, el("dt", { text: label }),
      el("dd", { class: value === NOT() || value === t("Price unavailable") ? "unknown" : "", text: value }), extra, ...(chart ? [chart as HTMLElement] : []));
  const meter = contextMeter(s);
  const numbers = el("dl", { class: "session-metrics session-numbers" },
    tile(responseTime(s) ? t("Model response time") : t("Running time"), runningTime(s), s.elapsed_ms == null ? null : spark(trace, (p) => p.steps, null, (v) => t("{n} steps", { n: v }))),
    tile(t("Cost so far"), sessionCost(s), spark(trace, (p) => p.cost_usd, null, money)),
    tile(t("Context used"), contextUsed(s), spark(trace, (p) => p.context_percent, 100, (v) => `${Math.round(v)}%`), meter),
    tile(t("Tokens"), total == null ? NOT() : tokens(total), spark(trace, (p) => p.tokens, null, tokens)));
  numbers.title = isHermes(s)
    ? t("Hermes time counts completed API calls observed since its plugin loaded. Context is its latest report; cost comes from the local session database.")
    : s.agent === "codex"
    ? t("Codex time adds reported turn durations and the active turn. Cost is an estimate at current standard API prices, not a subscription charge.")
    : s.cost_estimated
    ? t("Cost is an estimate from reported tokens and current API prices. Missing model or provider prices remain unavailable.")
    : t("The CLI's last reported metrics. Cost is estimated at API prices; a subscription is not charged this.");
  if (s.price_checked_at != null) numbers.title += ` ${t("Prices checked: {time}", { time: new Date(s.price_checked_at * 1000).toLocaleString(locale()) })}`;
  // Four "Not reported" tiles say nothing the line under them does not: show only the line.
  const known = [runningTime(s), sessionCost(s), contextUsed(s)].some((v) => v !== NOT()) || total != null;
  return el("section", { class: "session-head" }, ...(known ? [numbers] : []), el("p", { class: "detail-footnote", text: metricsHealth(s) }));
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
    [t("Editor"), s.editor], [t("Machine"), machineSentence(s)], [t("Status"), status],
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
