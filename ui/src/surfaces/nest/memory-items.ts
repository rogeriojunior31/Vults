// The deep memory's items in the Nest's Memory (MEM-25): what a small model kept from the agents'
// sessions, by project, each with the agent that said it last. Evidence, not what Zeca remembers:
// the user drops what is wrong and restores what was dropped; nothing here reaches his memory files.
import { NAME_BY_ID } from "../../agents";
import { brandMark } from "../../brands";
import { day } from "../../day";
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import type { MemoryItem } from "../../memory-items-bridge";

const KINDS: Record<MemoryItem["kind"], string> = {
  decision: tk("Decision"),
  fact: tk("Fact"),
  lesson: tk("Lesson"),
  pitfall: tk("Pitfall"),
  task: tk("Open task"),
  preference: tk("Preference"),
};

const CLOSED: Record<Exclude<MemoryItem["status"], "active">, string> = {
  done: tk("Done"),
  superseded: tk("Replaced"),
  dropped: tk("Dropped"),
};

export interface ItemsPart {
  /** A button bound to the Memory's shared busy state. */
  action: (id: string, text: string, run: () => void) => HTMLButtonElement;
  /** A disclosure whose open state survives a repaint. */
  keep: (key: string, details: HTMLDetailsElement, open?: boolean) => HTMLDetailsElement;
  set: (id: number, restore: boolean) => void;
}

/** A project as its last folder name; its path in the title. */
function project(root: string | null): string {
  if (!root) return t("About you");
  const parts = root.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? root;
}

/** Who was last given it: an agent by name, or Zeca's chat. */
function givenLine(item: MemoryItem): string | null {
  if (!item.uses || item.usedMs === null || !item.usedBy) return null;
  const when = day(item.usedMs);
  if (item.usedBy === "zeca") {
    return item.uses === 1 ? t("Given once, to Zeca's chat, {day}.", { day: when })
      : t("Given {n} times, last to Zeca's chat, {day}.", { n: item.uses, day: when });
  }
  const agent = NAME_BY_ID[item.usedBy] ?? item.usedBy;
  return item.uses === 1 ? t("Given once, to {agent}, {day}.", { agent, day: when })
    : t("Given {n} times, last to {agent}, {day}.", { n: item.uses, agent, day: when });
}

function row(item: MemoryItem, part: ItemsPart): HTMLElement {
  const agent = NAME_BY_ID[item.agent] ?? item.agent;
  const said = item.sources > 1 ? t("{agent}, {day}, said {n} times", { agent, day: day(item.sinceMs), n: item.sources })
    : t("{agent}, {day}", { agent, day: day(item.sinceMs) });
  const closed = item.status === "active" ? null : t(CLOSED[item.status]);
  const given = givenLine(item);
  const button = item.status === "active" ? part.action(`item:${item.id}`, t("Drop"), () => part.set(item.id, false))
    : item.status === "superseded" ? null : part.action(`item:${item.id}`, t("Restore"), () => part.set(item.id, true));
  return el("article", { class: `memory-item${item.status === "active" ? "" : " closed"}` },
    el("header", { class: "memory-item-head" },
      el("span", { class: `memory-item-kind kind-${item.kind}`, text: t(KINDS[item.kind]) }),
      closed ? el("span", { class: "memory-item-status", text: closed }) : null),
    el("p", { class: "memory-item-text", text: item.text }),
    item.reason && item.status !== "active" ? el("p", { class: "memory-item-reason",
      text: item.reason === "dropped by you" ? t("Dropped by you.") : item.reason }) : null,
    given ? el("p", { class: "memory-item-given", text: given }) : null,
    el("footer", { class: "memory-item-foot" },
      el("span", { class: "memory-item-source" }, brandMark(item.agent, agent, 14), el("span", { text: said })),
      button),
    item.outside ? el("p", { class: "memory-item-outside", text: t("Read after the session took in outside content: never recalled or shared.") }) : null);
}

/** The section, or null when the deep memory is off. */
export function itemsPart(items: MemoryItem[] | null, part: ItemsPart): HTMLElement | null {
  if (!items) return null;
  const active = items.filter(i => i.status === "active").length;
  const unused = items.filter(i => i.status === "active" && !i.outside && !i.uses).length;
  const groups = new Map<string, MemoryItem[]>();
  for (const item of items) {
    const key = item.root ?? "";
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const sections = [...groups.entries()].map(([root, list]) => {
    const open = list.filter(i => i.status === "active").length;
    const summary = el("summary", { class: "memory-file-head" }, el("span", { text: project(root || null) }),
      el("span", { class: "memory-count", text: String(open) }));
    if (root) summary.title = root;
    summary.dataset.fid = `items:${root}`;
    return part.keep(`items:${root}`, el("details", { class: "memory-file memory-items-group" }, summary,
      el("div", { class: "memory-file-body" }, ...list.map(i => row(i, part)))), groups.size === 1);
  });
  return el("section", { class: "memory-part memory-items" },
    el("h4", {}, el("span", { text: t("From your agents' sessions") }), el("span", { class: "memory-count", text: String(active) })),
    el("p", { class: "memory-items-lede", text: t("What a small model kept from your agents' sessions, by project. Zeca's recall finds these; drop what is wrong.") }),
    unused && active ? el("p", { class: "memory-items-unused", text: unused === 1 ? t("1 item was never given to an agent; after a month such items come after the rest.")
      : t("{n} items were never given to an agent; after a month such items come after the rest.", { n: unused }) }) : null,
    ...(sections.length ? sections : [el("p", { class: "memory-empty", text: t("Nothing yet. Items come once a session has been quiet for half an hour, with Deep memory digest on in Labs.") })]));
}
