// What a chat event does to the message list alone: which activity a tool's later events belong to,
// the card a permission becomes, and how a turn's end closes what it left open. No DOM, no timers:
// the panel keeps the order of repaints, sound, the queue and steering.
import type { ChatActivityEvent, ChatDelta } from "../bridge";
import type { ActivityMessage, Ask, Message } from "./types";

/** A tool's end, output or change belongs to the stretch it started in, even after words. Undefined
 *  for a start (it goes to the turn's current stretch); null for a late event with no owner. */
export function activityOwner(messages: readonly Message[], event: ChatActivityEvent): ActivityMessage | null | undefined {
  if (event.type !== "end" && event.type !== "output" && event.type !== "diff") return undefined;
  return [...messages].reverse().find((m): m is ActivityMessage => m.who === "activity" && m.data.tools.some(tool => tool.id === event.id)) ?? null;
}

export function askFrom(d: Extract<ChatDelta, { kind: "permission" }>): Ask {
  const { id, tool, target, description, full, added, removed, always, outside } = d;
  return {
    who: "ask", id, tool, target, description, full, added, removed, always, outside,
    plan: d.plan ?? null,
    diff: d.diff ?? null,
    fetches: d.fetches ?? false,
    questions: d.questions?.length ? d.questions : undefined,
  };
}

/** A turn's end: how long it ran goes on its activity, every activity ends, and any card still
 *  waiting is a no now, since it can't be answered any more. Returns the cards it cancelled. */
export function closeTurn(messages: Message[], took: number | null): Ask[] {
  if (took !== null) {
    let start = messages.length - 1;
    while (start >= 0 && messages[start].who !== "you") start--;
    const activity = messages.slice(start + 1).reverse().find((m): m is ActivityMessage => m.who === "activity");
    if (activity && activity.took === undefined) activity.took = took;
  }
  const cancelled: Ask[] = [];
  for (const m of messages) {
    if (m.who === "activity") m.ended = true;
    else if (m.who === "ask" && !m.answer) { m.answer = "deny"; m.cancelled = true; cancelled.push(m); }
  }
  return cancelled;
}
