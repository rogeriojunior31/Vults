// The deep memory's items in the Nest's Memory (MEM-25): what a small model kept from the agents'
// sessions, by project, each with the agent that said it last. Evidence, not what Zeca remembers:
// the user reads where each came from, edits, pins, drops and restores them, and writes their own;
// nothing here reaches his memory files.
import { NAME_BY_ID } from "../../agents";
import { brandMark } from "../../brands";
import { day } from "../../day";
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import type { ItemSource, MemoryItem } from "../../memory-items-bridge";

type Kind = MemoryItem["kind"];

const KINDS: Record<Kind, string> = {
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

/** What the user is in the middle of, kept across repaints: edits, the new item, the sources read. */
export interface ItemsState {
  editing: Map<number, string>;
  adding: { place: string; kind: Kind; text: string };
  sources: Map<number, ItemSource | null | "loading" | "failed">;
}

export const itemsState = (): ItemsState => ({
  editing: new Map(),
  adding: { place: "", kind: "decision", text: "" },
  sources: new Map(),
});

export interface ItemsPart {
  /** A button bound to the Memory's shared busy state. */
  action: (id: string, text: string, run: () => void) => HTMLButtonElement;
  /** A disclosure whose open state survives a repaint. */
  keep: (key: string, details: HTMLDetailsElement, open?: boolean) => HTMLDetailsElement;
  set: (id: number, restore: boolean) => void;
  edit: (id: number, text: string) => void;
  pin: (id: number, pinned: boolean) => void;
  add: (machine: string | null, root: string | null, kind: Kind, text: string) => void;
  source: (id: number) => Promise<ItemSource | null>;
  state: ItemsState;
  /** Paints again from the state, synchronously. */
  repaint: () => void;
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

/** Focuses the control a repaint just drew, by its id. */
function focus(fid: string): void {
  document.querySelector<HTMLElement>(`[data-fid="${CSS.escape(fid)}"]`)?.focus();
}

/** The session an item came from, read when its disclosure first opens. */
function sourcePart(item: MemoryItem, part: ItemsPart): HTMLDetailsElement {
  const read = part.state.sources.get(item.id);
  const agent = NAME_BY_ID[item.agent] ?? item.agent;
  const summary = el("summary", { text: t("Where it came from") });
  summary.dataset.fid = `item-source:${item.id}`;
  const body = read === undefined || read === "loading" ? el("p", { class: "memory-item-note", text: t("Loading") })
    : read === "failed" ? el("p", { class: "memory-item-note", text: t("Could not read where it came from.") })
    : read === null ? el("p", { class: "memory-item-note", text: t("Its session's messages are no longer kept.") })
    : el("div", { class: "memory-item-lines" }, ...read.lines.map(line => el("p", { class: `memory-item-line${line.user ? " user" : ""}` },
      el("span", { class: "memory-item-who", text: line.user ? t("You") : NAME_BY_ID[read.agent] ?? read.agent }),
      el("span", { text: line.outside ? t("Hidden: said after the session took in outside content.") : line.text }))));
  const details = part.keep(`item-source:${item.id}`, el("details", { class: "memory-item-from" }, summary, body));
  details.title = t("From {agent}'s session", { agent });
  details.addEventListener("toggle", () => {
    if (!details.open || part.state.sources.has(item.id)) return;
    part.state.sources.set(item.id, "loading");
    part.repaint();
    void part.source(item.id).then(found => part.state.sources.set(item.id, found), () => part.state.sources.set(item.id, "failed"))
      .then(() => part.repaint());
  });
  return details;
}

/** The text, or its editor while the user edits it. */
function textPart(item: MemoryItem, part: ItemsPart): HTMLElement {
  const draft = part.state.editing.get(item.id);
  if (draft === undefined) return el("p", { class: "memory-item-text", text: item.text });
  const cancel = () => { part.state.editing.delete(item.id); part.repaint(); focus(`item-edit:${item.id}`); };
  const save = () => {
    const text = (part.state.editing.get(item.id) ?? "").trim();
    if (!text) return;
    part.state.editing.delete(item.id);
    part.edit(item.id, text);
  };
  const box = el("textarea", { class: "memory-item-editor" });
  box.value = draft;
  box.maxLength = 400;
  box.rows = 3;
  box.dataset.fid = `item-text:${item.id}`;
  box.setAttribute("aria-label", t("Item text"));
  box.addEventListener("input", () => part.state.editing.set(item.id, box.value));
  box.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); cancel(); }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
  });
  return el("div", { class: "memory-item-editing" }, box,
    el("div", { class: "memory-item-actions" },
      part.action(`item-save:${item.id}`, t("Save"), save),
      part.action(`item-cancel:${item.id}`, t("Cancel"), cancel)));
}

/** Its number, as Zeca's sleep names it on a proposal. */
function idPart(id: number): HTMLElement {
  const span = el("span", { class: "memory-item-id", text: `#${id}` });
  span.title = t("Deep memory item {id}", { id });
  return span;
}

function row(item: MemoryItem, part: ItemsPart): HTMLElement {
  const agent = NAME_BY_ID[item.agent] ?? item.agent;
  const said = item.sources > 1 ? t("{agent}, {day}, said {n} times", { agent, day: day(item.sinceMs), n: item.sources })
    : t("{agent}, {day}", { agent, day: day(item.sinceMs) });
  const active = item.status === "active";
  const closed = item.status === "active" ? null : t(CLOSED[item.status]);
  const given = givenLine(item);
  const editing = part.state.editing.has(item.id);
  const buttons = active ? [
    editing ? null : part.action(`item-edit:${item.id}`, t("Edit"), () => {
      part.state.editing.set(item.id, item.text);
      part.repaint();
      focus(`item-text:${item.id}`);
    }),
    part.action(`item-pin:${item.id}`, item.pinned ? t("Unpin") : t("Pin"), () => part.pin(item.id, !item.pinned)),
    part.action(`item:${item.id}`, t("Drop"), () => part.set(item.id, false)),
  ] : [item.status === "superseded" ? null : part.action(`item:${item.id}`, t("Restore"), () => part.set(item.id, true))];
  const source = item.sources > 0
    ? el("span", { class: "memory-item-source" }, brandMark(item.agent, agent, 14), el("span", { text: said }))
    : el("span", { class: "memory-item-source", text: t("Written by you, {day}", { day: day(item.sinceMs) }) });
  return el("article", { class: `memory-item${active ? "" : " closed"}${item.pinned ? " pinned" : ""}` },
    el("header", { class: "memory-item-head" },
      el("span", { class: `memory-item-kind kind-${item.kind}`, text: t(KINDS[item.kind]) }),
      item.pinned ? el("span", { class: "memory-item-badge", text: t("Pinned") }) : null,
      item.origin === "user" ? el("span", { class: "memory-item-badge", text: t("By you") }) : null,
      closed ? el("span", { class: "memory-item-status", text: closed }) : null,
      idPart(item.id)),
    textPart(item, part),
    item.reason && !active ? el("p", { class: "memory-item-reason",
      text: item.reason === "dropped by you" ? t("Dropped by you.") : item.reason }) : null,
    given ? el("p", { class: "memory-item-given", text: given }) : null,
    el("footer", { class: "memory-item-foot" }, source, el("span", { class: "memory-item-actions" }, ...buttons)),
    item.outside ? el("p", { class: "memory-item-outside", text: t("Read after the session took in outside content: never recalled or shared.") }) : null,
    item.sources > 0 ? sourcePart(item, part) : null);
}

/** The places an item can be written for: about the user, and each project the list shows. */
function places(groups: Map<string, MemoryItem[]>): { value: string; label: string; machine: string | null; root: string | null }[] {
  const out = [{ value: "", label: t("About you"), machine: null as string | null, root: null as string | null }];
  for (const [root, list] of groups) {
    if (root) out.push({ value: root, label: project(root), machine: list[0]?.machine ?? null, root });
  }
  return out;
}

/** The form for an item of the user's own. */
function addPart(groups: Map<string, MemoryItem[]>, part: ItemsPart): HTMLDetailsElement {
  const draft = part.state.adding;
  const options = places(groups);
  if (!options.some(o => o.value === draft.place)) draft.place = "";
  const where = el("select", { class: "memory-add-where" }, ...options.map(o => {
    const option = el("option", { text: o.label });
    option.value = o.value;
    if (o.root) option.title = o.root;
    return option;
  }));
  where.value = draft.place;
  where.dataset.fid = "item-add-where";
  where.setAttribute("aria-label", t("Project"));
  where.addEventListener("change", () => { draft.place = where.value; });
  const kind = el("select", { class: "memory-add-kind" }, ...(Object.keys(KINDS) as Kind[]).map(k => {
    const option = el("option", { text: t(KINDS[k]) });
    option.value = k;
    return option;
  }));
  kind.value = draft.kind;
  kind.dataset.fid = "item-add-kind";
  kind.setAttribute("aria-label", t("Kind"));
  kind.addEventListener("change", () => { draft.kind = kind.value as Kind; });
  const text = el("textarea", { class: "memory-item-editor" });
  text.value = draft.text;
  text.maxLength = 400;
  text.rows = 2;
  text.placeholder = t("What your agents should know");
  text.dataset.fid = "item-add-text";
  text.setAttribute("aria-label", t("Item text"));
  text.addEventListener("input", () => { draft.text = text.value; });
  const submit = () => {
    const words = draft.text.trim();
    if (!words) { focus("item-add-text"); return; }
    const place = options.find(o => o.value === draft.place) ?? options[0];
    draft.text = "";
    // Its group opens, so the new item is seen where it lands; keep() reads the open state.
    const group = document.querySelector(`[data-fid="${CSS.escape(`items:${place.root ?? ""}`)}"]`)?.closest("details");
    if (group) group.open = true;
    part.add(place.machine, place.root, draft.kind, words);
  };
  text.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); }
  });
  const summary = el("summary", { text: t("Add an item") });
  summary.dataset.fid = "item-add";
  return part.keep("item-add", el("details", { class: "memory-item-add" }, summary,
    el("div", { class: "memory-item-add-body" },
      el("div", { class: "memory-item-add-row" }, where, kind), text,
      el("div", { class: "memory-item-actions" }, part.action("item-add-save", t("Add"), submit)))));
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
    el("p", { class: "memory-items-lede", text: t("What a small model kept from your agents' sessions, by project. Zeca's recall finds these; drop what is wrong, pin what matters, and add what they should know.") }),
    unused && active ? el("p", { class: "memory-items-unused", text: unused === 1 ? t("1 item was never given to an agent; after a month such items come after the rest.")
      : t("{n} items were never given to an agent; after a month such items come after the rest.", { n: unused }) }) : null,
    addPart(groups, part),
    ...(sections.length ? sections : [el("p", { class: "memory-empty", text: t("Nothing yet. Items come once a session has been quiet for half an hour, with Deep memory digest on in Labs.") })]));
}
