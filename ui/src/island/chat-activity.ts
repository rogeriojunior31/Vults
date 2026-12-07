import type { ChatActivity, ChatActivityEvent } from "../bridge";

export const emptyActivity = (): ChatActivity => ({ reasoning: "", tools: [], decisions: [], truncated: false });

/** Presentation only: this data never goes to decide(), send() or a tool runner. */
export function applyActivity(activity: ChatActivity, event: ChatActivityEvent): void {
  if (event.type === "reasoning") {
    const remaining = Math.max(0, 32768 - [...activity.reasoning].length);
    activity.reasoning += [...event.text].slice(0, remaining).join("");
    activity.truncated ||= [...event.text].length > remaining;
  } else if (event.type === "start") {
    if (activity.tools.some(t => t.id === event.id)) return;
    if (activity.tools.length >= 128) { activity.truncated = true; return; }
    activity.truncated ||= event.detail.length > 16384;
    activity.tools.push({ id: event.id, tool: event.tool, detail: event.detail.slice(0, 16384), ok: null });
  } else if (event.type === "end") {
    const tool = activity.tools.find(t => t.id === event.id);
    if (tool) tool.ok = event.ok;
  } else if (event.type === "output") {
    const tool = activity.tools.find(t => t.id === event.id);
    if (tool) tool.output = event.text.slice(-4096);
  } else if (event.type === "plan") {
    activity.plan = event.steps.slice(0, 64).map(s => ({ text: s.text.slice(0, 500), status: ["completed", "in_progress"].includes(s.status) ? s.status : "pending" }));
  } else if (event.type === "diff") {
    const tool = activity.tools.find(t => t.id === event.id);
    if (tool) tool.diff = event.diff.slice(0, 16384);
  } else {
    if (activity.decisions.length >= 128) { activity.truncated = true; return; }
    activity.decisions.push({ tool: event.tool, target: event.target.slice(0, 16384), answer: event.answer, by: event.by });
  }
}

export function readActivity(text: string): ChatActivity {
  const result = emptyActivity();
  try {
    const data = JSON.parse(text);
    if (typeof data.reasoning === "string") applyActivity(result, { type: "reasoning", text: data.reasoning });
    if (Array.isArray(data.tools)) for (const tool of data.tools.slice(0, 128)) {
      if (typeof tool.id !== "string" || typeof tool.tool !== "string" || typeof tool.detail !== "string") continue;
      applyActivity(result, { type: "start", id: tool.id, tool: tool.tool, detail: tool.detail });
      if (typeof tool.diff === "string") applyActivity(result, { type: "diff", id: tool.id, diff: tool.diff });
      if (typeof tool.output === "string") applyActivity(result, { type: "output", id: tool.id, text: tool.output });
      if (typeof tool.ok === "boolean") applyActivity(result, { type: "end", id: tool.id, ok: tool.ok });
    }
    if (Array.isArray(data.plan)) applyActivity(result, { type: "plan", steps: data.plan.filter((s: { text?: unknown; status?: unknown }) => typeof s?.text === "string" && typeof s?.status === "string") });
    if (Array.isArray(data.decisions)) for (const d of data.decisions.slice(0, 128)) {
      if ([d.tool, d.target, d.answer, d.by].every(value => typeof value === "string") && ["allow", "deny", "always"].includes(d.answer) && ["human", "policy", "accept-edits", "full-access", "conversation", "agent"].includes(d.by)) applyActivity(result, { type: "decision", tool: d.tool, target: d.target, answer: d.answer, by: d.by });
    }
    result.truncated ||= data.truncated === true;
  } catch { result.truncated = true; }
  return result;
}
