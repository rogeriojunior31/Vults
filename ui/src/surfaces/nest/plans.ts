// Activity > Plans: each subscription a CLI reports, one card per provider. Its windows (five
// hours, a week, a model's own week, a monthly cap) with how much is used, the exact reset in the
// user's locale, the pace against an even spend and where it is heading; how fresh the figures
// are; and its banked resets, used on the provider's own page (docs/adr/0007-plan-resets.md). The
// island's meters stay where they are; Cost keeps the money. Unknown is said, never drawn as zero.
import type { PlanSource, UsageView, UsageWindow } from "../../bridge";
import { el } from "../../dom";
import { locale, t } from "../../i18n";
import { pace, paceLabel, projection, usageLabel, usageLevel, usageWindowLabel } from "../../cost";
import { duration } from "../../duration";
import { ago } from "../../island/board";
import { brandMark } from "../../brands";
import { icon } from "../../island/icons";
import { viewState } from "./view-state";

type Agent = "claude" | "codex";

export type PlansBackend = {
  load: () => Promise<UsageView>;
  /** A page of Settings (the switches live in General). */
  settings: (section: string) => void;
  openPage?: (agent: Agent) => Promise<void>;
  readNow?: () => Promise<void>;
};

const NAMES: Record<Agent, string> = { claude: "Claude Code", codex: "Codex" };
/** After this long without a good read, figures are said to be stale even with no failure. */
const STALE_AFTER = 30 * 60;

/** A reset time as the row says it: the hour today, the weekday this week, the date further out. */
export function resetWhen(at: number, nowSec: number): string {
  const d = new Date(at * 1000);
  const today = d.toDateString() === new Date(nowSec * 1000).toDateString();
  const far = at - nowSec > 6 * 86_400;
  return d.toLocaleString(locale(), far
    ? { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }
    : today ? { hour: "2-digit", minute: "2-digit" } : { weekday: "short", hour: "2-digit", minute: "2-digit" });
}

/** How long until then: hours and minutes, or days and hours past two days. */
export function until(secs: number): string {
  if (secs >= 2 * 86_400) {
    const d = Math.floor(secs / 86_400), h = Math.floor((secs % 86_400) / 3600);
    return h ? t("{d} d {h} h", { d, h }) : t("{d} d", { d });
  }
  return duration(Math.max(0, secs));
}

/** One window's row: the figure and level, the bar with its even-pace tick and projection, the
 *  reset, and what the pace means. `staleAge` (how long ago the last good read was) marks figures
 *  that may no longer be current: dimmed, and with no pace or projection, which an old read can't
 *  give. */
export function windowRow(w: Pick<UsageWindow, "minutes" | "used_percent" | "resets_at" | "scope">, nowSec: number, staleAge: string | null = null): HTMLElement {
  const label = usageWindowLabel(w);
  const past = w.resets_at !== null && nowSec >= w.resets_at;
  const level = usageLevel(w.used_percent);
  const p = past ? null : projection(w, nowSec);
  const way = past || staleAge !== null ? null : pace(w, nowSec);
  // Past its reset the old figure is not the new one: unknown until the next read.
  const figure = el("strong", { class: "plan-figure", text: past ? "—" : `${w.used_percent}%` });
  const head = el("div", { class: "plan-window-head" },
    el("span", { class: "plan-window-label", text: label }),
    figure,
    !past && level !== "normal" ? el("span", { class: `usage-status ${level}` }, icon("warning", 12, 2), el("span", { text: usageLabel(w.used_percent) })) : null);
  const fill = el("span", { class: `plan-fill ${past ? "unknown" : level}` });
  fill.style.width = `${past ? 0 : Math.min(100, w.used_percent)}%`;
  const ghost = staleAge === null && p?.atReset != null && p.atReset > w.used_percent ? el("span", { class: "plan-ghost" }) : null;
  if (ghost && p?.atReset != null) {
    ghost.style.left = `${Math.min(100, w.used_percent)}%`;
    ghost.style.width = `${Math.max(0, p.atReset - w.used_percent)}%`;
  }
  const tick = p ? el("span", { class: "plan-tick" }) : null;
  if (tick && p) tick.style.left = `${p.elapsed * 100}%`;
  const meter = el("div", { class: `plan-bar${past ? " unknown" : ""}` }, fill, ghost, tick);
  meter.setAttribute("role", "meter");
  meter.setAttribute("aria-valuemin", "0");
  meter.setAttribute("aria-valuemax", "100");
  if (!past) meter.setAttribute("aria-valuenow", String(w.used_percent));
  meter.setAttribute("aria-label", label);
  meter.setAttribute("aria-valuetext", past ? t("Unknown until the next read") : staleAge !== null
    ? t("Stale · last read {age}: {used}% used", { age: staleAge, used: w.used_percent })
    : p
    ? t("{used}% used; an even pace would be {even}% by now", { used: w.used_percent, even: Math.round(p.elapsed * 100) })
    : t("{used}% used", { used: w.used_percent }));
  const reset = w.resets_at === null
    ? t("Reset time not reported")
    : past
      ? t("Reset at {when}; reading again", { when: resetWhen(w.resets_at, nowSec) })
      : t("Resets {when} · in {time}", { when: resetWhen(w.resets_at, nowSec), time: until(w.resets_at - nowSec) });
  const notes: HTMLElement[] = [];
  if (way && p) {
    notes.push(el("span", { class: `usage-pace ${way}`, text: paceLabel(way) }),
      el("span", { class: "plan-note", text: t("An even pace would be {even}% by now", { even: Math.round(p.elapsed * 100) }) }));
  }
  if (staleAge === null && p?.runsOutAt != null) {
    notes.push(el("span", { class: "plan-note runs-out" }, icon("warning", 12, 2),
      el("span", { text: t("At this pace it runs out around {when}, before it resets.", { when: resetWhen(p.runsOutAt, nowSec) }) })));
  }
  const row = el("div", { class: `plan-window${staleAge !== null && !past ? " stale" : ""}` }, head, meter,
    el("div", { class: "plan-window-foot" },
      el("span", { class: "plan-reset" }, icon("retry", 12, 2), el("span", { text: reset })),
      ...notes));
  row.dataset.window = w.scope ?? String(w.minutes);
  return row;
}

/** How long ago a plan's last good read was, when its figures may no longer be current: a failed
 *  read since, or none for half an hour. */
function staleAge(source: PlanSource | undefined, nowSec: number): string | null {
  if (!source?.read_at) return null;
  const stale = (source.failed_at ?? 0) > source.read_at || nowSec - source.read_at > STALE_AFTER;
  return stale ? ago(source.read_at, nowSec) : null;
}

/** What a card says of its figures' age: read when, through what, or that they are stale. */
function freshness(source: PlanSource | undefined, nowSec: number): HTMLElement | null {
  if (!source?.read_at) return null;
  const age = ago(source.read_at, nowSec);
  if (staleAge(source, nowSec) !== null) return el("span", { class: "plan-chip stale" }, icon("warning", 12, 2), el("span", { text: t("Stale · last read {age}", { age }) }));
  return el("span", { class: "plan-chip", text: source.via === "statusline" ? t("From the status line · {age}", { age }) : t("Read {age}", { age }) });
}

function card(agent: Agent, view: UsageView, nowSec: number, b: PlansBackend): HTMLElement {
  const name = NAMES[agent];
  const source = view.plans?.find(p => p.agent === agent);
  const windows = view.windows.filter(w => w.agent === agent);
  const mark = brandMark(agent, name, 16);
  const head = el("header", { class: "plan-head" },
    el("div", { class: "plan-title" }, mark, el("h3", { text: name })),
    el("span", { class: `plan-chip plan-name${source?.plan ? "" : " unknown"}`, text: source?.plan ?? t("Plan not reported") }),
    freshness(source, nowSec));
  const body: HTMLElement[] = [];
  const settings = () => b.settings("general");
  if (windows.length) {
    const stale = staleAge(source, nowSec);
    body.push(...windows.map(w => windowRow(w, nowSec, stale)));
  } else if (source && !source.on && agent === "codex") {
    body.push(viewState("empty", t("Codex usage is off"), t("Turn on Codex usage in Settings → General: Vults then asks codex for this plan every 5 minutes."),
      el("button", { class: "btn", text: t("Open Settings"), onclick: settings })));
  } else if (source && !source.on) {
    body.push(viewState("empty", t("Claude usage is off"), t("Turn on Claude usage in Settings → General, or keep a Claude Code session open: its status line reports this plan too."),
      el("button", { class: "btn", text: t("Open Settings"), onclick: settings })));
  } else if (source?.unsupported) {
    body.push(viewState("empty", t("This sign-in has no plan limits"), t("{name} is signed in with an API key, billed per token: there are no windows to show. Its cost is in Activity → Cost.", { name })));
  } else if (source?.failed_at) {
    body.push(viewState("error", t("Could not read this plan"), t("Is {name} installed and signed in? Vults tries again on its own.", { name })));
  } else {
    body.push(viewState("loading", t("Reading the plan…")));
  }
  const credits = view.credits?.find(c => c.agent === agent);
  const banked = agent === "codex"
    ? credits
      ? credits.next_expiry === null
        ? (credits.left === 1 ? t("1 reset banked") : t("{n} resets banked", { n: credits.left }))
        : (credits.left === 1
          ? t("1 reset banked · it expires {when}", { when: resetWhen(credits.next_expiry, nowSec) })
          : t("{n} resets banked · the next expires {when}", { n: credits.left, when: resetWhen(credits.next_expiry, nowSec) }))
      : t("Banked resets: not reported")
    : t("Banked resets: not reported by Claude Code");
  // Resets are used on the provider's own page; using one from Vults waits on docs/adr/0007, so
  // no control here stands for it.
  const how = agent === "claude"
    ? t("Opens claude.ai's usage page in your browser, where resets are used. Vults sends nothing itself.")
    : t("Opens ChatGPT's usage page in your browser, where resets are used. Vults sends nothing itself.");
  const open = el("button", { class: "btn plan-open", onclick: () => { void b.openPage?.(agent); } },
    icon("openOut", 14, 1.8), el("span", { text: t("Open usage page") }));
  open.disabled = !b.openPage;
  open.title = how;
  open.setAttribute("aria-description", how);
  const resets = el("section", { class: "plan-resets" },
    el("div", { class: "plan-banked" }, icon("tag", 13, 2), el("span", { text: banked })),
    open);
  const section = el("article", { class: "plan-card" }, head, el("div", { class: "plan-windows" }, ...body), resets);
  section.dataset.agent = agent;
  return section;
}

/** The window closest to its limit, among those still running with current figures, when it is
 *  near the limit or runs out before its reset: at normal levels the cards already say it all. */
function tightest(view: UsageView, nowSec: number): HTMLElement | null {
  const live = view.windows.filter(w => (w.resets_at === null || w.resets_at > nowSec)
    && staleAge(view.plans?.find(p => p.agent === w.agent), nowSec) === null);
  if (!live.length) return null;
  const top = live.reduce((a, b) => (b.used_percent > a.used_percent ? b : a));
  const level = usageLevel(top.used_percent);
  const p = projection(top, nowSec);
  if (level === "normal" && p?.runsOutAt == null) return null;
  const name = NAMES[top.agent as Agent] ?? top.agent;
  const vars = { level: usageLabel(top.used_percent), name, window: usageWindowLabel(top), n: top.used_percent };
  const when = p?.runsOutAt != null ? resetWhen(p.runsOutAt, nowSec) : null;
  const text = when === null
    ? t("{level}: {name}, {window} at {n}%.", vars)
    : level === "normal"
      ? t("{name}, {window} at {n}%: at this pace it runs out around {when}, before it resets.", { ...vars, when })
      : t("{level}: {name}, {window} at {n}%. At this pace it runs out around {when}.", { ...vars, when });
  // Running out at a normal level still warns: it is on its way to the limit.
  const tone = level === "normal" ? "warning" : level;
  return el("p", { class: `plan-callout ${tone}` },
    el("span", { class: `usage-status ${tone}` }, icon("warning", 14, 1.8)), el("span", { text }));
}

export function createPlans(b: PlansBackend): { element: HTMLElement; refresh: () => void } {
  const element = el("section", { class: "plans" });
  let view: UsageView | null = null;
  let failed: unknown = null;
  let asked = 0;
  let reading = false;
  const readAgain = () => {
    if (!b.readNow || reading) return;
    reading = true; paint();
    // The reads take a few seconds; look again twice, then settle.
    void b.readNow().catch(() => {}).finally(() => {
      window.setTimeout(refresh, 4000);
      window.setTimeout(() => { reading = false; refresh(); }, 12_000);
    });
  };
  const paint = () => {
    const again = el("button", { class: "btn", onclick: readAgain }, icon("retry", 14, 1.8), el("span", { text: reading ? t("Reading…") : t("Read again") }));
    again.disabled = reading || !b.readNow;
    const head = el("header", { class: "activity-heading" },
      el("div", {}, el("h2", { text: t("Plans") }),
        el("p", { text: t("Each plan's windows as its CLI reports them: how much is used, when it resets, and how that compares with an even pace. Vults asks Claude Code and Codex for them and never reads your sign-in.") })),
      again);
    if (!view) {
      element.replaceChildren(head, failed !== null
        ? viewState("error", t("Could not load {name}.", { name: t("Plans") }), undefined, el("button", { class: "btn", text: t("Try again"), onclick: refresh }), String(failed))
        : viewState("loading", t("Loading {name}…", { name: t("Plans") })));
      return;
    }
    const nowSec = Date.now() / 1000;
    element.replaceChildren(head,
      ...(failed !== null ? [viewState("error", t("Could not load {name}.", { name: t("Plans") }), t("The last loaded view is kept and may be out of date."),
        el("button", { class: "btn", text: t("Try again"), onclick: refresh }), String(failed))] : []),
      ...[tightest(view, nowSec)].filter((x): x is HTMLElement => x !== null),
      el("div", { class: "plan-cards" }, card("claude", view, nowSec, b), card("codex", view, nowSec, b)),
      el("p", { class: "plan-others", text: t("OpenCode, Antigravity and the other agents do not report plan windows to Vults; their tokens and cost are in Activity → Cost.") }));
  };
  // Times, the pace and a reset passing move without a new read: a repaint each minute while the
  // part is shown, none while the window is hidden; reopening the part refreshes and starts it again.
  let ticking = 0;
  const shown = () => element.isConnected !== false && (element.getClientRects?.().length ?? 1) > 0;
  const tick = () => {
    if (!shown()) { window.clearInterval(ticking); ticking = 0; return; }
    if (document.hidden || !view) return;
    // Keep a keyboard user's place across the repaint.
    const active = document.activeElement;
    const path: number[] = [];
    for (let n: Element | null = active; n && n !== element; n = n.parentElement) {
      const parent: Element | null = n.parentElement;
      if (!parent) { path.length = 0; break; }
      path.unshift(Array.prototype.indexOf.call(parent.children, n));
    }
    const label = active?.textContent;
    paint();
    if (!path.length) return;
    let back: Element | undefined = element;
    for (const i of path) back = back?.children[i];
    if (back && back.textContent === label) (back as HTMLElement).focus?.();
  };
  const refresh = () => {
    const mine = ++asked;
    if (!ticking) ticking = window.setInterval(tick, 60_000);
    paint();
    void b.load().then(v => { if (mine === asked) { view = v; failed = null; paint(); } },
      e => { if (mine === asked) { failed = e; paint(); } });
  };
  paint();
  return { element, refresh };
}
