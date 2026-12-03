import { el } from "../dom";
import { t } from "../i18n";
import { icon } from "../island/icons";
import type { ActivityMessage } from "./types";

/** Inbox copies are named `<millis>-<original name>`. */
export const shortName = (path: string): string =>
  (path.split(/[\\/]/).pop() ?? path).replace(/^\d+-/, "");

export type ToolNode = {
  node: HTMLDetailsElement;
  status: HTMLElement;
  detail: HTMLElement;
  output: HTMLElement;
  diff: HTMLElement;
  counts: HTMLElement;
  target: HTMLElement;
  kids: HTMLElement;
  shown: string | undefined;
};

export type ActivityNodeEntry = {
  node: HTMLDetailsElement;
  summary: HTMLElement;
  reasoning: HTMLElement;
  tools: HTMLElement;
  decisions: HTMLElement;
  warning: HTMLElement;
  plan: HTMLElement;
  toolNodes: Map<string, ToolNode>;
};

/** A tool's argument as one short line, for its row and the status line. */
export function brief(detail: string, max = 72): string {
  const line = detail.trim().split("\n")[0] ?? "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/** A duration as the chat says it: seconds, then minutes and seconds. */
export function duration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60
    ? t("{seconds} s", { seconds: s })
    : t("{minutes} min {seconds} s", { minutes: Math.floor(s / 60), seconds: s % 60 });
}

/** What a running tool is doing, as the status line says it. */
export function doing(tool: string, detail: string): string {
  const what = brief(detail, 56);
  const name = tool.replace(/^mcp__[^_]+__/, "");
  if (!what) return t("Using {tool}…", { tool: name });
  if (/^(Agent|Task|spawn_agent|delegate_task)$/i.test(tool)) return t("Delegating: {what}…", { what });
  if (tool === "Background") return t("In the background: {what}…", { what });
  if (/^(Bash|shell|exec|execute|run_shell_command|commandExecution)$/i.test(tool)) return t("Running {what}…", { what });
  if (/^(Edit|MultiEdit|Write|NotebookEdit|apply_patch|edit|write_file|replace)$/i.test(tool)) return t("Editing {what}…", { what: shortName(what) });
  if (/^(Read|read_file|view|cat)$/i.test(tool)) return t("Reading {what}…", { what: shortName(what) });
  if (/^(Grep|Glob|search|grep|glob|web_search|WebSearch|find)$/i.test(tool)) return t("Searching for {what}…", { what });
  return t("Using {tool}…", { tool: name });
}

/** A diff's lines, colored: added, removed, a file or hunk header, context. */
export function diffNode(diff: string): { node: HTMLElement; added: number; removed: number } {
  let added = 0;
  let removed = 0;
  const lines = diff.split("\n").map(line => {
    const kind = line.startsWith("@@") ? "hunk" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "ctx";
    if (kind === "add") added++;
    if (kind === "del") removed++;
    return el("span", { class: `d-line d-${kind}`, text: kind === "hunk" ? line.replace(/^@@\s?/, "") : line || " " });
  });
  return { node: el("div", { class: "diff-lines" }, ...lines), added, removed };
}

/** Renders or incrementally updates a turn's activity details disclosure node. */
export function renderActivityNode(
  cache: WeakMap<ActivityMessage, ActivityNodeEntry>,
  m: ActivityMessage,
  onToggle: () => void,
): HTMLElement {
  let kept = cache.get(m);
  if (!kept) {
    const summary = el("summary");
    const reasoning = el("pre", { class: "activity-reasoning" });
    reasoning.tabIndex = 0;
    reasoning.setAttribute("role", "region");
    reasoning.setAttribute("aria-label", t("Thinking details"));
    const tools = el("div", { class: "activity-tools" });
    const decisions = el("div", { class: "activity-decisions" });
    const warning = el("p", { class: "activity-warning" });
    const plan = el("ol", { class: "activity-plan" });
    plan.setAttribute("aria-label", t("Plan"));
    const node = el(
      "details",
      { class: "chat-activity" },
      summary,
      el("div", { class: "activity-body" }, plan, el("h4", { text: t("Thinking details") }), reasoning, tools, decisions, warning),
    );
    node.addEventListener("toggle", onToggle);
    kept = { node, summary, reasoning, tools, decisions, warning, plan, toolNodes: new Map() };
    cache.set(m, kept);
  }
  const { data } = m;
  kept.node.hidden = m.ended && !data.reasoning.trim() && !data.tools.length && !data.decisions.length && !data.plan?.length;
  const ids = new Set(data.tools.map(tool => tool.id));
  const parentOf = (id: string): string | undefined => {
    const call = /^sub:(.+?):/.exec(id)?.[1];
    if (!call) return undefined;
    return ids.has(`task:${call}`) ? `task:${call}` : ids.has(call) ? call : undefined;
  };
  const top = data.tools.filter(tool => !parentOf(tool.id)).length;
  const count = top === 1 ? t("1 tool") : top ? t("{n} tools", { n: top }) : "";
  const running = !m.ended ? [...data.tools].reverse().find(tool => tool.ok === null) : undefined;
  const held = !m.ended ? data.tools.filter(tool => tool.id.startsWith("task:") && tool.ok === null) : [];
  const agents = held.filter(tool => tool.tool === "Agent").length;
  const headline = !m.ended
    ? agents === 1 && held.length === 1 ? t("Waiting on a subagent…")
      : agents === held.length && agents > 1 ? t("Waiting on {n} subagents…", { n: agents })
      : held.length ? t("Waiting on background work…")
      : t("Working…")
    : m.took !== undefined ? t("Worked for {time}", { time: duration(m.took) }) : t("Activity");
  kept.summary.replaceChildren(
    icon("chevron", 12, 2),
    el("span", { class: "activity-headline", text: headline }),
    ...(count ? [el("span", { class: "activity-took", text: count })] : []),
    ...(running ? [el("span", { class: "activity-now", text: `${running.tool} ${brief(running.detail)}`.trim() })] : []),
    ...(data.plan?.length ? [el("span", { class: "activity-took", text: t("Plan {done} of {total}", { done: data.plan.filter(s => s.status === "completed").length, total: data.plan.length }) })] : []),
  );
  const steps = data.plan ?? [];
  kept.plan.hidden = !steps.length;
  const planKey = JSON.stringify(steps);
  if (kept.plan.dataset.key !== planKey) {
    kept.plan.dataset.key = planKey;
    kept.plan.replaceChildren(
      ...steps.map(s => el(
        "li",
        { class: `plan-step ${s.status}` },
        el("span", { class: "plan-mark" }, ...(s.status === "completed" ? [icon("check", 10, 3)] : [])),
        el("span", { text: s.text }),
      )),
    );
  }
  const reasoning = data.reasoning.trim() ? data.reasoning : t("This engine has not provided thinking details.");
  if (kept.reasoning.textContent !== reasoning) kept.reasoning.textContent = reasoning;
  const toolNodes = data.tools.map(tool => {
    const status = tool.ok === true ? t("Completed") : tool.ok === false ? t("Failed") : m.ended ? t("No result reported") : t("Running");
    let entry = kept!.toolNodes.get(tool.id);
    if (!entry) {
      const label = el("span", { class: "tool-status" });
      const target = el("span", { class: "tool-target", text: brief(tool.detail) });
      const counts = el("span", { class: "tool-counts" });
      const diff = el("div", { class: "activity-diff" });
      diff.tabIndex = 0;
      diff.setAttribute("role", "region");
      diff.setAttribute("aria-label", t("Changes"));
      const detail = el("pre", { text: tool.detail || t("No arguments reported.") });
      detail.tabIndex = 0;
      detail.setAttribute("role", "region");
      detail.setAttribute("aria-label", tool.tool);
      const output = el("pre", { class: "activity-output" });
      output.tabIndex = 0;
      output.setAttribute("role", "region");
      output.setAttribute("aria-label", t("Output"));
      const kids = el("div", { class: "activity-children" });
      kids.setAttribute("role", "group");
      kids.setAttribute("aria-label", t("Its steps"));
      kids.hidden = true;
      const node = el("details", { class: "activity-tool" }, el("summary", {}, el("span", { class: "tool-name", text: tool.tool }), target, counts, label), detail, diff, output, kids);
      node.addEventListener("toggle", onToggle);
      entry = { node, status: label, detail, output, diff, counts, target, kids, shown: undefined };
      kept!.toolNodes.set(tool.id, entry);
    }
    entry.status.textContent = status;
    entry.status.classList.toggle("failed", tool.ok === false);
    entry.output.hidden = !tool.output;
    entry.diff.hidden = !tool.diff;
    if (tool.diff !== entry.shown) {
      entry.shown = tool.diff;
      const drawn = tool.diff ? diffNode(tool.diff) : null;
      entry.diff.replaceChildren(...(drawn ? [drawn.node] : []));
      entry.counts.replaceChildren(...(drawn ? [el("span", { class: "d-add", text: `+${drawn.added}` }), el("span", { class: "d-del", text: `−${drawn.removed}` })] : []));
      if (drawn) entry.counts.setAttribute("aria-label", t("{added} lines added, {removed} removed", { added: drawn.added, removed: drawn.removed }));
    }
    if (tool.output && entry.output.textContent !== tool.output) entry.output.textContent = tool.output;
    return { id: tool.id, node: entry.node };
  });
  const children = new Map<string, HTMLElement[]>();
  for (const { id, node } of toolNodes) {
    const parent = parentOf(id);
    if (parent) children.set(parent, [...(children.get(parent) ?? []), node]);
  }
  for (const [id, entry] of kept.toolNodes) {
    const mine = children.get(id) ?? [];
    entry.kids.hidden = !mine.length;
    if (entry.kids.children.length !== mine.length) entry.kids.replaceChildren(...mine);
  }
  const topNodes = toolNodes.filter(({ id }) => !parentOf(id)).map(({ node }) => node);
  if (kept.tools.children.length !== topNodes.length) kept.tools.replaceChildren(...topNodes);
  kept.decisions.replaceChildren(
    ...data.decisions.map(d => {
      const text = d.by === "full-access" ? t("Ran with full access: {target}", { target: d.target })
        : d.by === "agent" ? t("Ran by the agent's own settings, without asking: {target}", { target: d.target })
        : d.by === "policy" ? (d.answer === "deny" ? t("Denied by your policy: {target}", { target: d.target }) : t("Allowed by your policy: {target}", { target: d.target }))
        : d.by === "conversation" || d.answer === "always" ? t("Allowed for this conversation: {target}", { target: d.target })
        : d.answer === "deny" ? t("You denied: {target}", { target: d.target }) : t("You allowed: {target}", { target: d.target });
      return el("p", { text });
    }),
  );
  kept.warning.textContent = data.truncated ? t("Activity details were shortened to keep this conversation responsive.") : "";
  return kept.node;
}
