// Activity > Plans: each subscription a CLI reports, one card per provider. Its windows (five
// hours, a week, a model's own week, a monthly cap) with how much is used, the exact reset in the
// user's locale, the pace against an even spend and where it is heading; how fresh the figures
// are; and its banked resets, used from the card after a confirm or on the provider's own page
// (docs/adr/0007-plan-resets.md). The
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

type ResetAgent = "claude" | "codex";
type Agent = ResetAgent | "antigravity" | "grok";

export type PlansBackend = {
  load: () => Promise<UsageView>;
  /** A page of Settings (the switches live in General). */
  settings: (section: string) => void;
  openPage?: (agent: ResetAgent) => Promise<void>;
  readNow?: () => Promise<void>;
  /** Spends one banked reset (after the card's confirm); answers the outcome's name. `machine`
   *  names the WSL distro whose account the card is of; none for this computer's. */
  useReset?: (agent: ResetAgent, kind?: string, machine?: string) => Promise<string>;
};

/** Whose accounts a card shows when they are not this computer's: a connected WSL distro. */
type Where = { machine: string; name: string };

const NAMES: Record<Agent, string> = { claude: "Claude Code", codex: "Codex", antigravity: "Antigravity", grok: "Grok Build" };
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
  row.dataset.window = w.scope ? `${w.scope}:${w.minutes}` : String(w.minutes);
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

/** One reset a card offers: Codex's, or one kind of Claude's (`full`, `weekly`, `session`, `fable`). */
type Choice = { agent: ResetAgent; kind?: string; machine?: string; /** The distro's name, for the confirm. */ place?: string };
/** An account's own name in the flow's state: the provider, and the distro when it lives in one. */
const accountId = (agent: Agent, machine?: string) => (machine ? `${agent}@${machine}` : agent);
const choiceId = (c: Choice) => (c.kind ? `${accountId(c.agent, c.machine)}:${c.kind}` : accountId(c.agent, c.machine));

/** The *Use a reset* flow's state, kept across the card's repaints; keyed by [`choiceId`]. */
type ResetControl = {
  confirming: string | null;
  using: string | null;
  /** What the last attempt on each account came to, by [`accountId`]. */
  said: Partial<Record<string, { text: string; tone: "ok" | "warning" }>>;
  ask: (c: Choice) => void;
  cancel: () => void;
  use: (c: Choice) => void;
};

/** Each kind of Claude's banked resets, named and explained as Claude Code does. */
function kindWords(kind: string, n: number): { use: string; what: string } {
  switch (kind) {
    case "weekly": return { use: t("Use a weekly reset ({n})", { n }), what: t("It refills your weekly limit.") };
    case "session": return { use: t("Use a 5-hour reset ({n})", { n }), what: t("It refills your 5-hour limit.") };
    case "fable": return { use: t("Use a Fable reset ({n})", { n }), what: t("It refills your Fable allowance and gives back what Fable used of your weekly limit. It doesn't reset your whole week.") };
    default: return { use: t("Use a full reset ({n})", { n }), what: t("It refills your 5-hour and weekly limits.") };
  }
}

/** One plain sentence for each way an attempt ends (`app/src/resets.rs`'s outcome names). */
export function resetSaid(outcome: string, name: string): { text: string; tone: "ok" | "warning" } {
  switch (outcome) {
    case "reset": return { tone: "ok", text: t("A reset was used: {name}'s limits are cleared. Reading the plan again.", { name }) };
    case "nothing-to-reset": return { tone: "warning", text: t("Nothing to reset: no limit is reached right now, so no reset was spent.") };
    case "no-credit": return { tone: "warning", text: t("No banked reset is left to use; nothing was spent.") };
    case "already-redeemed": return { tone: "ok", text: t("That reset had already been used; no second one was spent.") };
    case "signed-out": return { tone: "warning", text: t("Claude Code's sign-in was refused or could not be read. Sign in to Claude Code again, then try again.") };
    case "rate-limited": return { tone: "warning", text: t("Too many attempts for now; nothing was spent. Try again in a few minutes.") };
    case "cooling-down": return { tone: "warning", text: t("Resets are cooling down; nothing was spent. Try again later.") };
    case "unconfirmed": return { tone: "warning", text: t("{name} did not confirm the reset. If you are still limited in a moment, try again: the same attempt is retried, never a second reset.", { name }) };
    case "off": return { tone: "warning", text: t("This plan's switch is off in Settings → Agents; nothing was sent.") };
    case "limit": return { tone: "warning", text: t("Today's limit of reset attempts is reached; nothing was sent.") };
    default: return { tone: "warning", text: t("{name} did not answer. Try again: the same attempt is retried, never a second reset.", { name }) };
  }
}

/** What the last attempt came to, read out as it lands. */
function said(line: { text: string; tone: "ok" | "warning" } | undefined): HTMLElement | null {
  if (!line) return null;
  const p = el("p", { class: `plan-said ${line.tone}`, text: line.text });
  p.setAttribute("role", "status");
  return p;
}

/** The confirm before a reset is spent: says what it costs, and starts on Cancel. */
function confirmUse(c: Choice, reset: ResetControl): HTMLElement {
  const name = NAMES[c.agent];
  const yes = el("button", { class: "btn primary", text: t("Use a reset"), onclick: () => reset.use(c) });
  const no = el("button", { class: "btn secondary", text: t("Cancel"), onclick: () => reset.cancel() });
  no.dataset.planFocus = `cancel:${choiceId(c)}`;
  const box = el("div", { class: "plan-confirm" },
    // Which account pays is said before the question: the one signed in inside that distro.
    c.place ? el("p", { text: t("This spends a reset of the account signed in inside the WSL distro {name}.", { name: c.place }) }) : null,
    el("p", { text: c.kind
      ? `${t("Use one of {name}'s banked resets now? It spends one reset and cannot be undone.", { name })} ${kindWords(c.kind, 0).what}`
      : t("Use one of {name}'s banked resets now? It clears the plan's current limits and spends one reset. This cannot be undone.", { name }) }),
    el("div", { class: "plan-acts" }, yes, no));
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", t("Use a reset"));
  box.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); reset.cancel(); } });
  // The safe answer is the default: Enter never spends a reset by accident.
  queueMicrotask(() => { if (!box.contains(document.activeElement)) no.focus(); });
  return box;
}

function card(agent: Agent, view: Pick<UsageView, "windows" | "credits" | "plans">, nowSec: number, b: PlansBackend, reset: ResetControl, where?: Where): HTMLElement {
  const name = NAMES[agent];
  const machine = where?.machine;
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
    body.push(viewState("empty", t("Codex usage is off"), t("Turn on Codex usage in Settings → Agents → Codex: Vults then asks codex for this plan every 5 minutes."),
      el("button", { class: "btn", text: t("Open Settings"), onclick: settings })));
  } else if (source && !source.on && agent === "claude") {
    body.push(viewState("empty", t("Claude usage is off"), t("Turn on Claude usage in Settings → Agents → Claude Code, or keep a Claude Code session open: its status line reports this plan too."),
      el("button", { class: "btn", text: t("Open Settings"), onclick: settings })));
  } else if (source && !source.on && agent === "grok") {
    body.push(viewState("empty", t("Grok usage is off"), t("Turn on Grok usage in Settings → Agents → Grok Build: Vults then asks grok for this plan every few minutes."),
      el("button", { class: "btn", text: t("Open Settings"), onclick: () => b.settings("agents") })));
  } else if (source?.unsupported) {
    body.push(viewState("empty", t("This sign-in has no plan limits"), t("{name} is signed in with an API key, billed per token: there are no windows to show. Its cost is in Activity → Cost.", { name })));
  } else if (source?.failed_at || (source && !source.on)) {
    body.push(viewState("error", t("Could not read this plan"), t("Is {name} installed and signed in? Vults tries again on its own.", { name })));
  } else {
    body.push(viewState("loading", t("Reading the plan…")));
  }
  let resets: HTMLElement | null = null;
  if (agent === "claude" || agent === "codex") {
    const credits = view.credits?.find(c => c.agent === agent);
    const banked = credits
      ? credits.next_expiry === null
        ? (credits.left === 1 ? t("1 reset banked") : t("{n} resets banked", { n: credits.left }))
        : (credits.left === 1
          ? t("1 reset banked · it expires {when}", { when: resetWhen(credits.next_expiry, nowSec) })
          : t("{n} resets banked · the next expires {when}", { n: credits.left, when: resetWhen(credits.next_expiry, nowSec) }))
      : agent === "claude" && !source?.resets
        ? t("Banked resets: turn on Claude usage in Settings → Agents → Claude Code to see them")
        : t("Banked resets: not reported");
    const how = agent === "claude"
      ? t("Opens claude.ai's usage page in your browser, where resets are used. Vults sends nothing itself.")
      : t("Opens ChatGPT's usage page in your browser, where resets are used. Vults sends nothing itself.");
    const open = el("button", { class: "btn plan-open", onclick: () => { void b.openPage?.(agent); } },
      icon("openOut", 14, 1.8), el("span", { text: t("Open usage page") }));
    open.disabled = !b.openPage;
    open.title = how;
    open.setAttribute("aria-description", how);
    // Using a reset spends account value (docs/adr/0007-plan-resets.md): offered only while one is
    // banked and the plan's switch allows it, and always through a confirm whose default is Cancel.
    const usable = !!b.useReset && !!source?.resets && (credits?.left ?? 0) > 0;
    // Claude banks several kinds (a full reset is not a Fable one): a button each, as Claude Code
    // offers them. Codex has one kind.
    const choices: { c: Choice; label: string }[] = !usable ? []
      : credits?.options?.length
        ? credits.options.map(o => ({ c: { agent, kind: o.kind, machine, place: where?.name }, label: kindWords(o.kind, o.left).use }))
        : [{ c: { agent, machine, place: where?.name }, label: t("Use a reset") }];
    const acts: HTMLElement[] = [];
    const asking = choices.find(x => choiceId(x.c) === reset.confirming);
    for (const { c, label } of choices) {
      if (asking) break;
      const use = el("button", { class: "btn plan-use", onclick: () => reset.ask(c) },
        icon("retry", 14, 1.8), el("span", { text: reset.using === choiceId(c) ? t("Using a reset…") : label }));
      use.disabled = reset.using !== null;
      use.dataset.planFocus = `use:${choiceId(c)}`;
      acts.push(use);
    }
    acts.push(open);
    resets = el("section", { class: "plan-resets" },
      el("div", { class: "plan-banked" }, icon("tag", 13, 2), el("span", { text: banked })),
      el("div", { class: "plan-acts" }, ...acts),
      asking ? confirmUse(asking.c, reset) : null,
      said(reset.said[accountId(agent, machine)]));
  }
  const section = el("article", { class: "plan-card" }, head, el("div", { class: "plan-windows" }, ...body), resets);
  // Its bars take the agent's color (usage.css), as the charts in Cost do.
  section.dataset.agent = agent;
  section.dataset.agent = agent;
  if (machine) section.dataset.machine = machine;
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
  const reset: ResetControl = {
    confirming: null,
    using: null,
    said: {},
    ask: c => { reset.confirming = choiceId(c); reset.said[accountId(c.agent, c.machine)] = undefined; paint(); },
    cancel: () => {
      const id = reset.confirming;
      reset.confirming = null;
      paint();
      // Compared as text, not put in a selector: a distro's name may hold any character.
      if (id) [...element.querySelectorAll<HTMLElement>("[data-plan-focus]")].find(e => e.dataset.planFocus === `use:${id}`)?.focus();
    },
    use: c => {
      const agent = c.agent;
      const account = accountId(agent, c.machine);
      if (!b.useReset || reset.using) return;
      reset.confirming = null;
      reset.using = choiceId(c);
      paint();
      // The reset spent is of the account the card shows: its machine goes with the click.
      void b.useReset(agent, c.kind, c.machine).then(
        outcome => { reset.said[account] = resetSaid(outcome, NAMES[agent]); },
        error => { reset.said[account] = { tone: "warning", text: t("Could not use a reset: {error}", { error: t(String(error)) }) }; },
      ).finally(() => {
        reset.using = null;
        // The app reads the plan again; look twice as it lands, as *Read again* does.
        refresh();
        window.setTimeout(refresh, 4000);
        window.setTimeout(refresh, 12_000);
      });
    },
  };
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
        el("p", { text: t("Each plan's windows as its CLI reports them: how much is used, when it resets, and how that compares with an even pace. Vults asks Claude Code and Codex for them, and reads Claude Code's sign-in only with Claude's banked resets on.") })),
      again);
    if (!view) {
      element.replaceChildren(head, failed !== null
        ? viewState("error", t("Could not load {name}.", { name: t("Plans") }), undefined, el("button", { class: "btn", text: t("Try again"), onclick: refresh }), String(failed))
        : viewState("loading", t("Loading {name}…", { name: t("Plans") })));
      return;
    }
    const nowSec = Date.now() / 1000;
    const hasAntigravity = Boolean(view.plans?.some(p => p.agent === "antigravity") || view.windows.some(w => w.agent === "antigravity"));
    const hasGrok = Boolean(view.plans?.some(p => p.agent === "grok") || view.windows.some(w => w.agent === "grok"));
    const cards = [
      card("claude", view, nowSec, b, reset),
      card("codex", view, nowSec, b, reset),
      ...(hasAntigravity ? [card("antigravity", view, nowSec, b, reset)] : []),
      ...(hasGrok ? [card("grok", view, nowSec, b, reset)] : []),
    ];
    element.replaceChildren(head,
      ...(failed !== null ? [viewState("error", t("Could not load {name}.", { name: t("Plans") }), t("The last loaded view is kept and may be out of date."),
        el("button", { class: "btn", text: t("Try again"), onclick: refresh }), String(failed))] : []),
      ...[tightest(view, nowSec)].filter((x): x is HTMLElement => x !== null),
      el("div", { class: "plan-cards" }, ...cards),
      // A plan is its account's: the accounts signed in inside a connected WSL distro have their
      // own cards under its name, read there, never mixed with this computer's.
      ...(view.machines ?? []).map(m => {
        const where = { machine: m.machine, name: m.name };
        const group = el("section", { class: "plan-machine" },
          el("h3", { text: t("Plans in the WSL distro {name}", { name: m.name }) }),
          el("p", { class: "plan-others", text: t("The accounts signed in inside this distro, asked of the CLIs installed there. With Claude usage on, Vults reads the sign-in of this distro's Claude Code for its banked resets, sent only to Anthropic. Each machine has its own daily limit of reads.") }),
          el("div", { class: "plan-cards" }, card("claude", m, nowSec, b, reset, where), card("codex", m, nowSec, b, reset, where)));
        group.dataset.machine = m.machine;
        return group;
      }),
      el("p", { class: "plan-others", text: t("OpenCode and the other agents do not report plan windows to Vults; their tokens and cost are in Activity → Cost.") }));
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
