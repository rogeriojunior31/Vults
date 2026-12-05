// A chat's plan windows: the ring on the model button, when an engine is spent, and the offer to
// resume a reply the limit stopped. Pure drawing and reading; the panel owns its timer and requests.
import type { ChatProvider, UsageWindow } from "../bridge";
import { pace, paceLabel, usageLabel, usageLevel, usageWindowLabel } from "../cost";
import { el } from "../dom";
import { isCliEngine } from "../engines";
import { locale, t } from "../i18n";
import type { ResumeView } from "./types";

/** When `provider`'s plan is spent until a reset still ahead (a model's or spend row aside). */
export function limitedUntil(usage: readonly UsageWindow[], provider: ChatProvider, now = Date.now() / 1000): number | null {
  const spent = usage.filter(w => w.agent === provider && !w.scope && w.used_percent >= 100 && w.resets_at !== null && w.resets_at > now);
  return spent.length ? Math.max(...spent.map(w => w.resets_at!)) : null;
}

export interface FallbackCase {
  provider: ChatProvider;
  to: ChatProvider | null;
  usage: readonly UsageWindow[];
  /** Whether `to` can run here now (signed in, or the API set up). */
  ready: (to: ChatProvider) => boolean;
  engineName: (p: ChatProvider) => string;
}

/** The fallback: an empty conversation whose CLI is at its limit starts with the engine chosen in
 *  Settings, and says so. Null when it stays: no fallback, not spent, or the fallback is spent too. */
export function fallbackNote(c: FallbackCase): { to: ChatProvider; note: string } | null {
  const { to, provider } = c;
  if (!to || to === provider || !isCliEngine(provider)) return null;
  const until = limitedUntil(c.usage, provider);
  if (until === null || limitedUntil(c.usage, to) !== null || !c.ready(to)) return null;
  return { to, note: t("{engine} is at its limit until {time}, so this conversation starts with {fallback}.", {
    engine: c.engineName(provider),
    time: new Date(until * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }),
    fallback: c.engineName(to),
  }) };
}

export interface PlanUsageView {
  usage: readonly UsageWindow[];
  provider: ChatProvider;
  engineName: string;
  /** What the model button already says: engine, model and effort. */
  selection: string;
  compact: boolean;
  started: boolean;
  button: HTMLElement;
  badge: HTMLElement;
}

/** Paints the fullest plan window on the model button; returns when the next window resets, so
 *  the panel can paint again then, or null. */
export function paintPlanUsage(v: PlanUsageView): number | null {
  const now = Date.now() / 1000;
  // API chat borrows Claude's bird, never its subscription.
  const live = v.usage.filter(w => v.provider !== "api" && w.agent === v.provider
    && Number.isFinite(w.used_percent) && w.used_percent >= 0 && w.used_percent <= 100
    && (w.resets_at === null || w.resets_at > now));
  const fullest = live.filter(w => w.scope !== "spend").reduce<UsageWindow | null>((a, w) => !a || w.used_percent > a.used_percent ? w : a, null);
  v.badge.hidden = !fullest;
  const hint = v.compact ? "" : v.started
    ? t("A conversation keeps its model; New starts another.")
    : t("The model and effort for new conversations in this folder.");
  v.button.setAttribute("aria-label", v.selection);
  v.button.title = hint;
  if (!fullest) return null;
  const percent = Math.round(fullest.used_percent);
  const summary = t("{engine} plan: {percent}% used · {status}", { engine: v.engineName, percent, status: usageLabel(percent) });
  const ring = el("span", { class: "usage-ring" });
  ring.style.setProperty("--used", `${percent}%`);
  v.badge.className = `model-usage ${usageLevel(percent)}`;
  // The pace word beside the figure, as the Nest's plans show it: 60% means little alone.
  const p = pace(fullest, now);
  v.badge.replaceChildren(ring, el("span", { text: `${percent}%` }),
    ...(p ? [el("span", { class: `usage-pace ${p}`, text: paceLabel(p) })] : []));
  v.button.setAttribute("aria-label", t("{selection}. {usage}", { selection: v.selection, usage: p ? `${summary}. ${paceLabel(p)}` : summary }));
  const windows = live.map(w => {
    const vars = { window: usageWindowLabel(w), percent: w.used_percent };
    return w.resets_at === null
      ? t("{window}: {percent}% used", vars)
      : t("{window}: {percent}% used. Resets {when}.", { ...vars, when: new Date(w.resets_at * 1000).toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" }) });
  });
  v.button.title = [hint, summary, ...windows, p ? paceLabel(p) : ""].filter(Boolean).join("\n");
  const next = Math.min(...live.flatMap(w => w.resets_at === null ? [] : [w.resets_at]));
  return Number.isFinite(next) ? next : null;
}

/** Under the stopped reply: when it resets and *Resume when it resets*, the wait with *Cancel*, or
 *  why nothing resumes by itself. */
export function resumeOfferNode(r: ResumeView, said: string, on: { wait: () => void; cancel: () => void }): HTMLElement {
  const when = r.at === null ? "" : new Date(r.at * 1000).toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" });
  const say = (text: string) => el("p", { text });
  let node: HTMLElement;
  if (r.at === null) {
    node = el("div", { class: "msg note note-act resume-offer" },
      say(t("The usage limit stopped this reply, and the engine did not say when it resets, so nothing resumes by itself.")));
  } else if (r.waiting) {
    const cancel = el("button", { class: "btn secondary", text: t("Cancel"), onclick: on.cancel });
    cancel.setAttribute("aria-label", t("Cancel the resume"));
    node = el("div", { class: "msg note note-act resume-offer" },
      say(t("Vults sends continue here when the limit resets, {when}. Stop, quitting or restarting Vults cancels it.", { when })), cancel);
  } else {
    node = el("div", { class: "msg note note-act resume-offer" },
      say(t("The usage limit stopped this reply. It resets {when}.", { when })),
      el("button", { class: "btn secondary", text: t("Resume when it resets"), onclick: on.wait }));
  }
  if (said) node.append(el("p", { class: "resume-said", text: said }));
  node.setAttribute("role", "status");
  return node;
}
