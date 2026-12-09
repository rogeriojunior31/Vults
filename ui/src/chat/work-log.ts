import type { ChatActivity, ChatWorkLog } from "../bridge";
import { el } from "../dom";
import { t } from "../i18n";
import { icon } from "../island/icons";
import type { ActivityMessage, Message } from "./types";

/** Inbox copies are named `<millis>-<original name>`. */
export const shortName = (path: string): string =>
  (path.split(/[\\/]/).pop() ?? path).replace(/^\d+-/, "");

export type ToolKind = "read" | "search" | "edit" | "run" | "delegate" | "background" | "fetch" | "other";
export type ToolItem = ChatActivity["tools"][number];

export type WorkLogRow = {
  key: string;
  kind: ToolKind;
  label: string;
  target: string;
  ok: boolean | null;
  items: ToolItem[];
  children: WorkLogRow[];
};

export type ToolNode = {
  node: HTMLDetailsElement;
  name: HTMLElement;
  status: HTMLElement;
  detail: HTMLElement;
  output: HTMLElement;
  diff: HTMLElement;
  counts: HTMLElement;
  target: HTMLElement;
  groupItems: HTMLElement;
  kids: HTMLElement;
  shown: string | undefined;
};

export type ActivityNodeEntry = {
  node: HTMLDetailsElement;
  summary: HTMLElement;
  reasoningHeading: HTMLElement;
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

export function classifyTool(tool: string): ToolKind {
  if (/^(Agent|Task|spawn_agent|delegate_task)$/i.test(tool)) return "delegate";
  if (tool === "Background") return "background";
  if (/^(Bash|shell|exec|execute|run_shell_command|commandExecution)$/i.test(tool)) return "run";
  if (/^(Edit|MultiEdit|Write|NotebookEdit|apply_patch|edit|write_file|replace)$/i.test(tool)) return "edit";
  if (/^(Read|read_file|view|cat)$/i.test(tool)) return "read";
  if (/^(Grep|Glob|search|grep|glob|web_search|WebSearch|find)$/i.test(tool)) return "search";
  if (/^(WebFetch|web_fetch|fetch)$/i.test(tool)) return "fetch";
  return "other";
}

/** What a running tool is doing, as the status line says it. */
export function doing(tool: string, detail: string): string {
  const what = brief(detail, 56);
  const name = tool.replace(/^mcp__[^_]+__/, "");
  const kind = classifyTool(tool);
  if (!what) return t("Using {tool}…", { tool: name });
  if (kind === "delegate") return t("Delegating: {what}…", { what });
  if (kind === "background") return t("In the background: {what}…", { what });
  if (kind === "run") return t("Running {what}…", { what });
  if (kind === "edit") return t("Editing {what}…", { what: shortName(what) });
  if (kind === "read") return t("Reading {what}…", { what: shortName(what) });
  if (kind === "search") return t("Searching for {what}…", { what });
  return t("Using {tool}…", { tool: name });
}

/** Semantic human label for one completed or running tool row. */
export function describeTool(tool: ToolItem, ended: boolean): { kind: ToolKind; label: string; target: string } {
  const kind = classifyTool(tool.tool);
  const what = brief(tool.detail, 56);
  const name = tool.tool.replace(/^mcp__[^_]+__/, "");
  if (!ended && tool.ok === null) {
    const full = brief(tool.detail);
    const short = shortName(what);
    return {
      kind,
      label: doing(tool.tool, tool.detail),
      target: (kind === "read" || kind === "edit") && full && full !== short ? full : "",
    };
  }
  if (kind === "run") return { kind, label: what ? t("Ran {what}", { what }) : t("Ran a command"), target: "" };
  if (kind === "edit") {
    const short = shortName(what);
    const full = brief(tool.detail);
    return { kind, label: what ? t("Edited {what}", { what: short }) : t("Edited a file"), target: full && full !== short ? full : "" };
  }
  if (kind === "read") {
    const short = shortName(what);
    const full = brief(tool.detail);
    return { kind, label: what ? t("Read {what}", { what: short }) : t("Read a file"), target: full && full !== short ? full : "" };
  }
  if (kind === "search") return { kind, label: what ? t("Searched {what}", { what }) : t("Searched"), target: "" };
  if (kind === "delegate") return { kind, label: what ? t("Delegated: {what}", { what }) : t("Delegated"), target: "" };
  if (kind === "background") return { kind, label: what ? t("Background: {what}", { what }) : t("Background"), target: "" };
  if (kind === "fetch") return { kind, label: what ? t("Fetched {what}", { what }) : t("Fetched a page"), target: "" };
  return { kind, label: what ? t("Used {tool}: {what}", { tool: name, what }) : t("Used {tool}", { tool: name }), target: "" };
}

function parentIdOf(id: string, ids: Set<string>): string | undefined {
  const call = /^sub:(.+?):/.exec(id)?.[1];
  if (!call) return undefined;
  return ids.has(`task:${call}`) ? `task:${call}` : ids.has(call) ? call : undefined;
}

function includeTool(ok: boolean | null, childCount: number, workLog: ChatWorkLog): boolean {
  if (workLog === "zen") return false;
  if (workLog === "errors") return ok === false || childCount > 0;
  if (workLog === "hide-succeeded") return ok !== true || childCount > 0;
  return true;
}

function canGroup(row: WorkLogRow, ended: boolean): boolean {
  if (row.children.length > 0) return false;
  if (row.kind !== "read" && row.kind !== "search") return false;
  return row.ok === true || (ended && row.ok === null);
}

function groupRows(rows: WorkLogRow[], ended: boolean): WorkLogRow[] {
  const out: WorkLogRow[] = [];
  let i = 0;
  while (i < rows.length) {
    const first = rows[i];
    if (!canGroup(first, ended)) {
      out.push(first);
      i++;
      continue;
    }
    let j = i + 1;
    while (j < rows.length && canGroup(rows[j], ended) && rows[j].kind === first.kind && rows[j].ok === first.ok) {
      j++;
    }
    if (j - i === 1) {
      out.push(first);
      i = j;
      continue;
    }
    const items = rows.slice(i, j).flatMap((r) => r.items);
    const firstRaw = brief(items[0].detail, 40);
    const firstShort = first.kind === "read" ? shortName(firstRaw) : firstRaw;
    out.push({
      key: items[0].id,
      kind: first.kind,
      label: first.kind === "read"
        ? t("Read {n} files", { n: items.length })
        : t("Searched {n} queries", { n: items.length }),
      target: firstShort ? t("{first} +{more} more", { first: firstShort, more: items.length - 1 }) : "",
      ok: first.ok,
      items,
      children: [],
    });
    i = j;
  }
  return out;
}

/** Filters tools by visibility mode and groups consecutive homogeneous read/search calls. */
export function buildWorkLogRows(
  tools: readonly ToolItem[],
  ended: boolean,
  workLog: ChatWorkLog = "all",
): WorkLogRow[] {
  if (workLog === "zen" || !tools.length) return [];
  const ids = new Set(tools.map((tool) => tool.id));
  const childrenByParent = new Map<string, ToolItem[]>();
  const roots: ToolItem[] = [];
  for (const tool of tools) {
    const parent = parentIdOf(tool.id, ids);
    if (parent) {
      const list = childrenByParent.get(parent) ?? [];
      list.push(tool);
      childrenByParent.set(parent, list);
    } else {
      roots.push(tool);
    }
  }
  const buildLevel = (items: readonly ToolItem[]): WorkLogRow[] => {
    const rows: WorkLogRow[] = [];
    for (const item of items) {
      const children = buildLevel(childrenByParent.get(item.id) ?? []);
      if (!includeTool(item.ok, children.length, workLog)) continue;
      const desc = describeTool(item, ended);
      rows.push({
        key: item.id,
        kind: desc.kind,
        label: desc.label,
        target: desc.target,
        ok: item.ok,
        items: [item],
        children,
      });
    }
    return groupRows(rows, ended);
  };
  return buildLevel(roots);
}

export function filterDecisions(
  decisions: ChatActivity["decisions"],
  workLog: ChatWorkLog = "all",
): ChatActivity["decisions"] {
  if (workLog === "zen") return [];
  if (workLog === "errors") return decisions.filter((d) => d.answer === "deny");
  return decisions;
}

/** Whether a single chat message should be visible under the current work-log visibility mode. */
export function shouldShowMessage(m: Message, workLog: ChatWorkLog = "all"): boolean {
  if (workLog !== "zen") return true;
  if (m.who === "activity") return false;
  if (m.who === "ask") return !m.answer;
  return true;
}

/** A diff's lines, colored: added, removed, a file or hunk header, context. */
export function diffNode(diff: string): { node: HTMLElement; added: number; removed: number } {
  let added = 0;
  let removed = 0;
  const lines = diff.split("\n").map((line) => {
    const kind = line.startsWith("@@") ? "hunk" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "ctx";
    if (kind === "add") added++;
    if (kind === "del") removed++;
    return el("span", { class: `d-line d-${kind}`, text: kind === "hunk" ? line.replace(/^@@\s?/, "") : line || " " });
  });
  return { node: el("div", { class: "diff-lines" }, ...lines), added, removed };
}

function activityHeadline(m: ActivityMessage, topCount: number): string {
  if (m.superseded) return t("Superseded attempt");
  if (!m.ended) {
    const held = m.data.tools.filter((tool) => tool.id.startsWith("task:") && tool.ok === null);
    const agents = held.filter((tool) => tool.tool === "Agent").length;
    if (agents === 1 && held.length === 1) return t("Waiting on a subagent…");
    if (agents === held.length && agents > 1) return t("Waiting on {n} subagents…", { n: agents });
    if (held.length) return t("Waiting on background work…");
    return t("Working…");
  }
  if (m.took !== undefined) return t("Worked for {time}", { time: duration(m.took) });
  if (topCount > 0) return topCount === 1 ? t("Completed 1 step") : t("Completed {n} steps", { n: topCount });
  return t("Activity");
}

function renderRowNode(
  kept: ActivityNodeEntry,
  row: WorkLogRow,
  ended: boolean,
  onToggle: () => void,
): HTMLElement {
  const primary = row.items[0];
  const isGroup = row.items.length > 1;
  const status = row.ok === true ? t("Completed") : row.ok === false ? t("Failed") : ended ? t("No result reported") : t("Running");
  let entry = kept.toolNodes.get(row.key);
  if (!entry) {
    const name = el("span", { class: "tool-name", text: row.label });
    const target = el("span", { class: "tool-target", text: row.target });
    const counts = el("span", { class: "tool-counts" });
    const label = el("span", { class: "tool-status" });
    const diff = el("div", { class: "activity-diff" });
    diff.tabIndex = 0;
    diff.setAttribute("role", "region");
    diff.setAttribute("aria-label", t("Changes"));
    const detail = el("pre", { text: primary.detail || t("No arguments reported.") });
    detail.tabIndex = 0;
    detail.setAttribute("role", "region");
    detail.setAttribute("aria-label", primary.tool);
    const output = el("pre", { class: "activity-output" });
    output.tabIndex = 0;
    output.setAttribute("role", "region");
    output.setAttribute("aria-label", t("Output"));
    const groupItems = el("div", { class: "activity-group-items" });
    const kids = el("div", { class: "activity-children" });
    kids.setAttribute("role", "group");
    kids.setAttribute("aria-label", t("Its steps"));
    kids.hidden = true;
    const node = el(
      "details",
      { class: "activity-tool" },
      el("summary", {}, name, target, counts, label),
      detail,
      groupItems,
      diff,
      output,
      kids,
    );
    node.addEventListener("toggle", onToggle);
    entry = { node, name, status: label, detail, output, diff, counts, target, groupItems, kids, shown: undefined };
    kept.toolNodes.set(row.key, entry);
  }
  entry.node.classList.toggle("activity-group", isGroup);
  if (entry.name.textContent !== row.label) entry.name.textContent = row.label;
  if (entry.target.textContent !== row.target) entry.target.textContent = row.target;
  entry.target.hidden = !row.target;
  entry.status.textContent = status;
  entry.status.classList.toggle("failed", row.ok === false);
  entry.detail.hidden = isGroup;
  entry.groupItems.hidden = !isGroup;
  if (isGroup) {
    entry.groupItems.replaceChildren(
      ...row.items.map((item) => {
        const line = brief(item.detail, 120) || item.tool;
        return el("pre", { text: item.output ? `${line}\n${item.output}` : line });
      }),
    );
    entry.diff.hidden = true;
    entry.output.hidden = true;
    entry.counts.replaceChildren();
  } else {
    const detailText = primary.detail || t("No arguments reported.");
    if (entry.detail.textContent !== detailText) entry.detail.textContent = detailText;
    entry.output.hidden = !primary.output;
    entry.diff.hidden = !primary.diff;
    if (primary.diff !== entry.shown) {
      entry.shown = primary.diff;
      const drawn = primary.diff ? diffNode(primary.diff) : null;
      entry.diff.replaceChildren(...(drawn ? [drawn.node] : []));
      entry.counts.replaceChildren(...(drawn ? [el("span", { class: "d-add", text: `+${drawn.added}` }), el("span", { class: "d-del", text: `−${drawn.removed}` })] : []));
      if (drawn) entry.counts.setAttribute("aria-label", t("{added} lines added, {removed} removed", { added: drawn.added, removed: drawn.removed }));
    }
    if (primary.output && entry.output.textContent !== primary.output) entry.output.textContent = primary.output;
  }
  const childNodes = row.children.map((child) => renderRowNode(kept, child, ended, onToggle));
  entry.kids.hidden = !childNodes.length;
  if (childNodes.length !== entry.kids.children.length || childNodes.some((n, i) => entry.kids.children[i] !== n)) {
    entry.kids.replaceChildren(...childNodes);
  }
  return entry.node;
}

/** Renders or incrementally updates a turn's activity details disclosure node. */
export function renderActivityNode(
  cache: WeakMap<ActivityMessage, ActivityNodeEntry>,
  m: ActivityMessage,
  onToggle: () => void,
  workLog: ChatWorkLog = "all",
): HTMLElement {
  let kept = cache.get(m);
  if (!kept) {
    const summary = el("summary");
    const reasoningHeading = el("h4", { text: t("Thinking details") });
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
      el("div", { class: "activity-body" }, plan, reasoningHeading, reasoning, tools, decisions, warning),
    );
    node.addEventListener("toggle", onToggle);
    kept = { node, summary, reasoningHeading, reasoning, tools, decisions, warning, plan, toolNodes: new Map() };
    cache.set(m, kept);
  }
  // Built before the language was known on a reopened conversation: the labels follow it.
  kept.reasoningHeading.textContent = t("Thinking details");
  kept.reasoning.setAttribute("aria-label", t("Thinking details"));
  kept.plan.setAttribute("aria-label", t("Plan"));
  const { data } = m;
  const rows = buildWorkLogRows(data.tools, m.ended, workLog);
  const visibleDecisions = filterDecisions(data.decisions, workLog);
  const ids = new Set(data.tools.map((tool) => tool.id));
  const topAll = data.tools.filter((tool) => !parentIdOf(tool.id, ids)).length;
  const showReasoning = workLog !== "errors" && workLog !== "zen" && (workLog === "all" || !!data.reasoning.trim());
  const steps = workLog !== "errors" && workLog !== "zen" ? (data.plan ?? []) : [];
  const hasVisibleBody = rows.length > 0 || visibleDecisions.length > 0 || !!data.reasoning.trim() || steps.length > 0;
  kept.node.hidden = workLog === "zen"
    || (workLog === "errors" && rows.length === 0 && visibleDecisions.length === 0)
    || (workLog === "hide-succeeded" && rows.length === 0 && visibleDecisions.length === 0 && !data.reasoning.trim() && !steps.length && (m.ended || data.tools.length > 0))
    || (workLog === "all" && m.ended && !hasVisibleBody);
  kept.node.classList.toggle("superseded", !!m.superseded);

  const visibleCount = workLog === "all" ? topAll : rows.reduce((sum, r) => sum + (r.items.length || 1), 0);
  const count = visibleCount === 1 ? t("1 tool") : visibleCount ? t("{n} tools", { n: visibleCount }) : "";
  const running = !m.ended && workLog !== "errors" && workLog !== "zen"
    ? [...data.tools].reverse().find((tool) => tool.ok === null)
    : undefined;
  const headline = activityHeadline(m, topAll);
  kept.summary.replaceChildren(
    icon("chevron", 12, 2),
    el("span", { class: "activity-headline", text: headline }),
    ...(count ? [el("span", { class: "activity-took", text: count })] : []),
    ...(running ? [el("span", { class: "activity-now", text: doing(running.tool, running.detail) })] : []),
    ...(steps.length ? [el("span", { class: "activity-took", text: t("Plan {done} of {total}", { done: steps.filter((s) => s.status === "completed").length, total: steps.length }) })] : []),
  );

  kept.plan.hidden = !steps.length;
  const planKey = JSON.stringify(steps);
  if (kept.plan.dataset.key !== planKey) {
    kept.plan.dataset.key = planKey;
    kept.plan.replaceChildren(
      ...steps.map((s) => el(
        "li",
        { class: `plan-step ${s.status}` },
        el("span", { class: "plan-mark" }, ...(s.status === "completed" ? [icon("check", 10, 3)] : [])),
        el("span", { text: s.text }),
      )),
    );
  }
  kept.reasoningHeading.hidden = !showReasoning;
  kept.reasoning.hidden = !showReasoning;
  const reasoning = data.reasoning.trim() ? data.reasoning : t("This engine has not provided thinking details.");
  if (kept.reasoning.textContent !== reasoning) kept.reasoning.textContent = reasoning;

  const topNodes = rows.map((row) => renderRowNode(kept!, row, m.ended, onToggle));
  if (kept.tools.children.length !== topNodes.length || topNodes.some((n, i) => kept!.tools.children[i] !== n)) {
    kept.tools.replaceChildren(...topNodes);
  }

  kept.decisions.replaceChildren(
    ...visibleDecisions.map((d) => {
      const text = d.by === "full-access" ? t("Ran with full access: {target}", { target: d.target })
        : d.by === "agent" ? t("Ran by the agent's own settings, without asking: {target}", { target: d.target })
        : d.by === "policy" ? (d.answer === "deny" ? t("Denied by your policy: {target}", { target: d.target }) : t("Allowed by your policy: {target}", { target: d.target }))
        : d.by === "conversation" || d.answer === "always" ? t("Allowed for this conversation: {target}", { target: d.target })
        : d.answer === "deny" ? t("You denied: {target}", { target: d.target }) : t("You allowed: {target}", { target: d.target });
      return el("p", { text });
    }),
  );
  kept.warning.textContent = workLog !== "errors" && workLog !== "zen" && data.truncated
    ? t("Activity details were shortened to keep this conversation responsive.")
    : "";
  return kept.node;
}

type YouMessage = Extract<Message, { who: "you" }>;

const samePrompt = (a: YouMessage, b: YouMessage): boolean =>
  a.text.trim() === b.text.trim()
  && a.files.length === b.files.length
  && a.files.every((f, i) => f === b.files[i]);

const attemptFailed = (body: readonly Message[], stoppedText: string): boolean =>
  body.some((m) =>
    (m.who === "zeca" && !!m.error)
    || (m.who === "note" && m.text === stoppedText)
    || (m.who === "activity" && !!m.superseded),
  );

/**
 * Arranges message nodes into the visible transcript log:
 * - Applies `workLog` visibility rules (including hiding work logs in `"zen"` while keeping
 *   active decision cards visible).
 * - Folds failed/retried attempts preceding a retry of the same prompt under *Superseded attempt*.
 */
export function arrangeLogChildren(
  messages: readonly Message[],
  nodes: readonly HTMLElement[],
  workLog: ChatWorkLog,
  supersededCache: WeakMap<Message, HTMLDetailsElement>,
  onToggle: () => void,
): HTMLElement[] {
  const out: HTMLElement[] = [];
  const stoppedText = t("Stopped.");
  let i = 0;
  let suppressedUserEcho = false;

  while (i < messages.length) {
    const msg = messages[i];
    if (msg.who === "you") {
      let nextYou = i + 1;
      while (nextYou < messages.length && messages[nextYou].who !== "you") nextYou++;
      const body = messages.slice(i + 1, nextYou);
      const nextMsg = messages[nextYou];
      if (
        nextMsg?.who === "you"
        && samePrompt(msg, nextMsg)
        && attemptFailed(body, stoppedText)
      ) {
        if (!suppressedUserEcho) out.push(nodes[i]);
        suppressedUserEcho = true;
        if (workLog !== "zen") {
          const visibleBody = body
            .map((m, offset) => ({ m, node: nodes[i + 1 + offset] }))
            .filter(({ m, node }) => shouldShowMessage(m, workLog) && !(m.who === "activity" && node.hidden));
          if (visibleBody.length) {
            const keyMsg = visibleBody[0].m;
            let fold = supersededCache.get(keyMsg);
            if (!fold) {
              fold = el(
                "details",
                { class: "chat-activity work-log-superseded" },
                el("summary", {}, icon("chevron", 12, 2), el("span", { class: "activity-headline", text: t("Superseded attempt") })),
                el("div", { class: "activity-body" }),
              ) as HTMLDetailsElement;
              fold.addEventListener("toggle", onToggle);
              supersededCache.set(keyMsg, fold);
            }
            const container = fold.children[1] as HTMLElement;
            const kids = visibleBody.map(({ node }) => node);
            if (container.children.length !== kids.length || kids.some((n, idx) => container.children[idx] !== n)) {
              container.replaceChildren(...kids);
            }
            out.push(fold);
          }
        }
        i = nextYou;
        continue;
      }
      if (!suppressedUserEcho) out.push(nodes[i]);
      suppressedUserEcho = false;
      i++;
      continue;
    }
    suppressedUserEcho = false;
    if (shouldShowMessage(msg, workLog)) out.push(nodes[i]);
    i++;
  }
  return out;
}

/** Derives the live working status phrase for the active turn in Chat, plus whether it is specific. */
export function liveTurnStatus(messages: readonly Message[], searching: boolean): { text: string; hold: boolean } {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.who === "you") break;
    if (m.who !== "activity") continue;
    const running = [...m.data.tools].reverse().find((tool) => tool.ok === null);
    if (running) return { text: doing(running.tool, running.detail), hold: true };
  }
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.who === "you") break;
    if (m.who === "activity" && m.data.plan?.length) {
      const step = m.data.plan.find((s) => s.status === "in_progress");
      if (step) return { text: `${brief(step.text, 72)}…`, hold: true };
    }
  }
  return { text: searching ? t("Using tools…") : t("Working…"), hold: false };
}
