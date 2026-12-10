// Interactive Recent steps & Activity list for Nest -> Flock, with expandable detail and diff disclosure.
import type { Diff, SessionView } from "../../bridge";
import { el } from "../../dom";
import { t, locale } from "../../i18n";
import { icon } from "../../island/icons";
import type { TickerStep } from "../../island/ticker";
import { sessionKey } from "../../session-key";

export const isHermes = (s: SessionView): boolean => s.agent === "other" && s.agent_name === "hermes";
export const responseTime = (s: SessionView): boolean => s.metric_info?.time_kind === "model-response" || ["opencode","qwen","copilot"].includes(s.agent) || isHermes(s);

export function runningTime(s: SessionView): string {
  if (s.elapsed_ms == null) return t("Not reported");
  const seconds = Math.floor(s.elapsed_ms / 1000);
  return seconds < 60 ? t("{n} s", { n: seconds }) : t("{n} min", { n: Math.floor(seconds / 60) });
}

export function contextUsed(s: SessionView): string {
  if (s.context_percent != null) return `${Math.round(s.context_percent)}%`;
  return s.context_tokens == null ? t("Not reported") : t("{n} tokens", { n: s.context_tokens.toLocaleString(locale()) });
}

export function sessionCost(s: SessionView): string {
  if (s.cost_usd == null) return s.cost_estimated ? t("Price unavailable") : t("Not reported");
  const value = s.cost_usd;
  return `≈$${value > 0 && value < 0.01 ? value < 0.0001 ? "<0.0001" : value.toFixed(4) : value.toFixed(2)}`;
}

export function ageLabel(seconds: number | null | undefined): string {
  if (seconds == null) return t("Not received yet");
  // In steps of 15 s: a count of every second redrew the session's details every second.
  if (seconds < 15) return t("just now");
  return seconds < 60 ? t("{n} s ago", { n: Math.floor(seconds / 15) * 15 }) : t("{n} min ago", { n: Math.floor(seconds / 60) });
}

export function metricsHealth(s: SessionView): string {
  if (!isHermes(s) && !["claude", "codex", "opencode", "qwen", "copilot"].includes(s.agent) && !["kimi","droid","cursor","antigravity"].includes(s.agent_name ?? "")) return t("Metrics are not available for this agent yet.");
  if (s.cost_failed) return t("The local cost could not be read. Context and time retain their last reports.");
  if (s.metrics_failed) return t("Local session metrics could not be read. Check Settings → Agents.");
  const busy = !s.returned && (s.status === "working" || s.status === "thinking");
  // The transcript is read locally every few seconds: only the status line's own cost says it still reports.
  if (s.agent === "claude" && s.agent_name !== "claude-desktop" && busy && (s.cost_age_secs ?? s.event_age_secs ?? 0) > 30)
    return t("No recent metrics. Check the Claude status line in Settings → Agents.");
  if (!["hermes","cursor","antigravity"].includes(s.agent_name ?? "") && s.agent !== "claude" && (s.metrics_checked_age_secs ?? 0) > 15)
    return t("Metrics checks are delayed. The last readings are shown.");
  if (s.metrics_age_secs == null) return t("Waiting for the first metrics report.");
  return t("Metrics read {age}.", { age: ageLabel(s.metrics_age_secs) });
}

export function metricSource(s: SessionView): string {
  if (isHermes(s)) return t("Hermes plugin and local cost database");
  if (s.agent_name === "kimi") return t("Local Kimi usage records");
  if (s.agent_name === "droid") return t("Local Droid session summary");
  if (s.agent_name === "cursor") return t("Cursor context before compaction");
  if (s.agent_name === "antigravity") return t("Antigravity CLI status line");
  if (s.agent_name === "claude-desktop") return t("Local Claude Desktop transcript");
  switch (s.agent) {
    case "copilot": return t("Local Copilot shutdown ledger");
    case "claude": return t("Claude status line");
    case "codex": return t("Local Codex session log");
    case "opencode": return t("Local OpenCode database");
    case "qwen": return t("Local Qwen chat log");
    default: return t("Not reported");
  }
}

export function integrationLimits(s: SessionView): string[] {
  const limits: string[] = [];
  if (s.agent === "opencode") limits.push(t("In OpenCode 2, answer questions in its terminal."));
  else if (s.agent !== "claude") limits.push(t("Answer questions in the agent's terminal."));
  limits.push(s.agent === "claude" || s.agent === "codex"
    ? t("Only turns started by Vults can be interrupted here.")
    : t("Stopping this agent from Flock is not supported yet."));
  if (s.agent === "qwen") limits.push(t("Qwen response time comes from its local usage ledger. API cost requires an unambiguous model price."));
  if (s.agent === "opencode") limits.push(t("Response time counts completed model responses, excluding gaps and tool execution."));
  if (s.agent === "copilot") limits.push(t("Copilot persists these totals at session shutdown. Premium requests are credits, not US dollars."));
  if (s.agent_name === "droid") limits.push(t("Droid reports cumulative tokens. Its summary does not report current context or execution time."));
  if (s.agent_name === "kimi") limits.push(t("Kimi usage covers the main agent wire records. Missing API duration stays unknown."));
  if (s.agent_name === "cursor") limits.push(t("Cursor reports context before compaction. These hooks do not provide session cost or execution time."));
  if (s.agent_name === "antigravity") limits.push(t("Antigravity metrics require its CLI status line. Desktop and IDE hooks alone do not report these numbers."));
  return limits;
}

/** A step's diff could not be read (the app or a distro did not answer): it may still be kept. */
export const STEP_DIFF_FAILED = "failed";
/** undefined: loading; null: no longer kept; failed: the read failed and can be retried. */
export type StepDiffCache = Map<string, Diff | null | undefined | typeof STEP_DIFF_FAILED>;

/** Reads one step's diff into the cache; a failure is cached as such, never as gone. */
export function fetchStepDiff(cache: StepDiffCache, key: string, read: () => Promise<Diff | null>, redraw: () => void): void {
  cache.set(key, undefined);
  redraw();
  void read().then((d) => { cache.set(key, d); redraw(); }, () => { cache.set(key, STEP_DIFF_FAILED); redraw(); });
}

export interface ActivityStepsOptions {
  steps: TickerStep[];
  expanded: Set<string>;
  diffCache: StepDiffCache;
  diffRows: (d: Diff) => HTMLElement[];
  clock: (unix: number) => string;
  onToggle: (step: TickerStep, expand: boolean, detailNode: HTMLElement | null) => void;
  onOpenDiff: (step: number) => void;
  onRetryDiff?: (step: number) => void;
}

export function renderActivitySteps(s: SessionView, opts: ActivityStepsOptions): HTMLElement[] {
  const { steps, expanded, diffCache, diffRows, clock, onToggle, onOpenDiff, onRetryDiff } = opts;
  if (!steps.length) return [el("p", { class: "detail-footnote", text: t("No steps yet.") })];
  const owner = sessionKey(s);
  const first = s.step_count - s.steps.length + 1;
  const latest = steps.at(-1)?.n;
  const busy = s.status === "working" || s.status === "approval" || s.status === "question";

  return steps
    .slice(-8)
    .reverse()
    .map((step) => {
      const stepKey = `${owner}:${step.n}`;
      const isOpen = expanded.has(stepKey);
      const at = s.step_at?.[step.n - first] ?? null;
      const time = el("time", { text: at === null ? `#${step.n}` : clock(at) });
      if (at !== null) {
        time.dateTime = new Date(at * 1000).toISOString();
        time.title = `#${step.n}`;
      }

      const running = step.n === latest && busy;
      const failed = step.n === latest && s.status === "failed";
      const statusLabel = running ? t("Running") : failed ? t("Failed") : t("Done");
      const statusIcon = icon(running ? "chevron" : failed ? "warning" : "check", 13, 2);
      statusIcon.setAttribute("role", "img");
      statusIcon.setAttribute("aria-label", statusLabel);
      statusIcon.classList.add("step-status", running ? "running" : failed ? "failed" : "done");

      const d = step.diff;
      const diffBadge = d
        ? el(
            "span",
            { class: "activity-step-diff" },
            el("span", { class: "added", text: `+${d.added}` }),
            document.createTextNode(" "),
            el("span", { class: "removed", text: `−${d.removed}` }),
          )
        : null;
      const chevron = icon(isOpen ? "chevronUp" : "chevronDown", 12, 2);
      chevron.classList.add("step-chevron");

      let detailNode: HTMLElement | null = null;
      if (isOpen) {
        const metaParts = [t("Step #{n}", { n: step.n }), at === null ? null : clock(at), statusLabel].filter(Boolean);
        const children: (HTMLElement | null)[] = [
          el("div", { class: "activity-step-meta", text: metaParts.join(" · ") }),
          el("p", { class: "activity-step-full", text: step.text }),
        ];
        if (d) {
          const cached = diffCache.get(stepKey);
          if (cached === undefined) {
            children.push(el("p", { class: "detail-footnote", text: t("Loading the changes…") }));
          } else if (cached === STEP_DIFF_FAILED) {
            const retry = el("button", { class: "outline activity-step-retry", text: t("Try again"), onclick: () => onRetryDiff?.(step.n) });
            retry.type = "button";
            retry.dataset.fid = `act:step-retry:${step.n}`;
            const note = el("div", { class: "activity-step-failed" }, el("p", { class: "detail-footnote", text: t("The changes could not be read.") }), onRetryDiff ? retry : null);
            note.setAttribute("role", "status");
            children.push(note);
          } else if (cached === null) {
            children.push(el("p", { class: "detail-footnote", text: t("This change is no longer kept: the session has moved on.") }));
          } else {
            children.push(
              el("div", { class: "diff-block activity-step-diff-preview" }, ...diffRows(cached).slice(0, 12)),
            );
          }
          const openBtn = el("button", {
            class: "outline activity-step-open-diff",
            text: t("Open in Changes"),
            onclick: () => onOpenDiff(step.n),
          });
          openBtn.type = "button";
          openBtn.dataset.fid = `act:step-diff:${step.n}`;
          children.push(openBtn);
        }
        detailNode = el("div", { class: "activity-step-detail" }, ...children);
      }

      const row = el(
        "button",
        {
          class: `activity-row activity-step${d ? " has-diff" : ""}`,
          onclick: () => onToggle(step, !isOpen, detailNode),
        },
        time,
        el("div", { class: "activity-step-title" }, el("strong", { text: step.text })),
        el("span", { class: "activity-row-end" }, diffBadge, statusIcon, chevron),
      );
      row.type = "button";
      row.dataset.fid = `act:step:${step.n}`;
      row.setAttribute("aria-expanded", String(isOpen));

      return el("div", { class: `activity-item${isOpen ? " open" : ""}` }, row, detailNode);
    });
}
