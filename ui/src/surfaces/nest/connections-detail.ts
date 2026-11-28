// The detail pane's reading of one GitHub issue or pull request (C2): who opened it, its state,
// labels and assignees, the description, reactions, what it links, and its timeline with *Load
// older*. Read-only; every write stays a prepared, clicked, audited one. The item's text is the
// author's, untrusted: Markdown becomes DOM (`renderFull`), never HTML.

import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { ago } from "../../island/board";
import { renderFull } from "../../island/markdown";

type Text = { text: string; cut: boolean };
type Label = { name: string; color: string | null };
type Ref = { number: number; title: string; url: string; state: string | null; repository: string };
export type TimelineEvent = {
  kind: string; at: string; actor: string | null;
  body?: Text; state?: string | null; label?: Label; who?: string | null;
  from?: string; to?: string; source?: Ref; oid?: string; headline?: string;
};
export type ItemDetail = {
  kind: "issue" | "pr"; repository: string; number: number; title: string; url: string;
  state: string; draft: boolean; author: string | null; createdAt: string | null; updatedAt: string | null;
  body: Text; labels: Label[]; assignees: string[]; reactions: { content: string; count: number }[];
  linked: Ref[]; timeline: { total: number; events: TimelineEvent[]; older: string | null };
};
export type ReadItem = (repository: string, number: number, before: string | null) => Promise<ItemDetail>;

/** `pr:owner/repo#12` (the board's key) → the repository and number the read takes. */
export function itemRef(item: string): { repository: string; number: number } | null {
  // GitHub's names never start with a dash, so none can pass for a flag of `gh`.
  const m = /^(?:pr|issue):([A-Za-z0-9][\w.-]*\/[\w.-]+)#([1-9]\d{0,9})$/.exec(item);
  return m ? { repository: m[1], number: Number(m[2]) } : null;
}

const REACTIONS: Record<string, string> = {
  THUMBS_UP: "👍", THUMBS_DOWN: "👎", LAUGH: "😄", HOORAY: "🎉", CONFUSED: "😕", HEART: "❤️", ROCKET: "🚀", EYES: "👀",
};
const STATE: Record<string, string> = { open: tk("Open"), closed: tk("Closed"), merged: tk("Merged") };
const VERDICT: Record<string, string> = {
  approved: tk("{who} approved"), changes_requested: tk("{who} requested changes"),
  commented: tk("{who} reviewed"), dismissed: tk("{who}'s review was dismissed"),
};

const secs = (iso: string | null | undefined) => (iso ? Date.parse(iso) / 1000 : NaN);
const when = (iso: string | null | undefined) => {
  const s = secs(iso);
  return Number.isFinite(s) ? ago(s, Date.now() / 1000) : "";
};

function chip(label: Label): HTMLElement {
  const c = el("span", { class: "item-label", text: label.name });
  // GitHub's color, checked as six hex digits by the app: a tinted chip, readable on both themes.
  if (label.color) c.style.setProperty("--label", `#${label.color}`);
  return c;
}

function body(text: Text, empty: string): HTMLElement {
  const box = el("div", { class: "item-body markdown" });
  if (!text.text.trim()) box.append(el("p", { class: "muted", text: empty }));
  else box.append(renderFull(text.text));
  if (text.cut) box.append(el("p", { class: "note", text: t("Cut here: open it on GitHub to read the rest.") }));
  return box;
}

/** One line of the timeline, in a sentence; a comment or a review carries its text. */
function line(e: TimelineEvent): HTMLElement {
  const who = e.actor ?? t("Someone");
  const say: string =
    e.kind === "comment" ? t("{who} commented", { who })
    : e.kind === "review" ? t(VERDICT[e.state ?? ""] ?? VERDICT.commented, { who })
    : e.kind === "labeled" ? t("{who} added {label}", { who, label: e.label?.name ?? "" })
    : e.kind === "unlabeled" ? t("{who} removed {label}", { who, label: e.label?.name ?? "" })
    : e.kind === "closed" ? t("{who} closed it", { who })
    : e.kind === "reopened" ? t("{who} reopened it", { who })
    : e.kind === "merged" ? t("{who} merged it", { who })
    : e.kind === "ready" ? t("{who} marked it ready for review", { who })
    : e.kind === "draft" ? t("{who} turned it into a draft", { who })
    : e.kind === "force-pushed" ? t("{who} force-pushed the branch", { who })
    : e.kind === "assigned" ? t("{who} assigned {person}", { who, person: e.who ?? "" })
    : e.kind === "unassigned" ? t("{who} unassigned {person}", { who, person: e.who ?? "" })
    : e.kind === "review-requested" ? t("{who} asked {person} for a review", { who, person: e.who ?? "" })
    : e.kind === "renamed" ? t("{who} renamed it", { who })
    : e.kind === "referenced" ? t("{who} mentioned it in {ref}", { who, ref: e.source ? `${e.source.repository}#${e.source.number}` : "" })
    : e.kind === "commit" ? t("{who} pushed {sha}", { who, sha: (e.oid ?? "").slice(0, 7) })
    : e.kind;
  const head = el("div", { class: "item-event-head" }, el("span", { text: say }), el("time", { class: "muted", text: when(e.at) }));
  head.querySelector("time")!.setAttribute("datetime", e.at);
  const kids: (HTMLElement | null)[] = [head];
  if (e.kind === "labeled" && e.label) kids.push(chip(e.label));
  if (e.kind === "renamed" && e.to) kids.push(el("p", { class: "muted", text: `${e.from ?? ""} → ${e.to}` }));
  if (e.kind === "commit" && e.headline) kids.push(el("p", { class: "item-commit", text: e.headline }));
  if (e.kind === "referenced" && e.source) kids.push(el("p", { class: "muted", text: e.source.title }));
  if ((e.kind === "comment" || e.kind === "review") && e.body && e.body.text.trim()) kids.push(body(e.body, ""));
  return el("li", { class: `item-event ${e.kind}${e.kind === "comment" || e.kind === "review" ? " speech" : ""}` }, ...kids);
}

/** The reading for one item: loaded once per item, kept while the Nest is open; *Refresh* reads it again. */
export function createItemDetail(read: ReadItem, redraw: () => void, fid: <E extends HTMLElement>(e: E, id: string) => E) {
  type Entry = { state: "loading" | "ready" | "failed"; item?: ItemDetail; error?: string; loadingOlder?: boolean };
  const cache = new Map<string, Entry>();
  const key = (repository: string, number: number) => `${repository}#${number}`;
  const load = (repository: string, number: number) => {
    const k = key(repository, number);
    cache.set(k, { state: "loading" });
    read(repository, number, null).then(
      item => { cache.set(k, { state: "ready", item }); redraw(); },
      e => { cache.set(k, { state: "failed", error: String(e) }); redraw(); },
    );
  };
  const older = (repository: string, number: number) => {
    const entry = cache.get(key(repository, number));
    const item = entry?.item;
    if (!entry || !item?.timeline.older || entry.loadingOlder) return;
    entry.loadingOlder = true;
    redraw();
    read(repository, number, item.timeline.older).then(
      page => {
        item.timeline = { ...page.timeline, events: [...page.timeline.events, ...item.timeline.events] };
        entry.loadingOlder = false;
        redraw();
      },
      () => { entry.loadingOlder = false; entry.error = t("Could not load older activity."); redraw(); },
    );
  };

  /** The pane's reading of `item` (a board key); null for a row that is not a GitHub issue or PR. */
  const view = (item: string): HTMLElement | null => {
    const ref = itemRef(item);
    if (!ref) return null;
    const k = key(ref.repository, ref.number);
    if (!cache.has(k)) load(ref.repository, ref.number);
    const entry = cache.get(k)!;
    if (entry.state === "loading") return el("p", { class: "item-loading muted", text: t("Reading it on GitHub…") });
    if (entry.state === "failed")
      return el("div", { class: "item-failed" },
        el("p", { class: "note error", text: t("Could not read it: {error}", { error: entry.error ?? "" }) }),
        fid(el("button", { class: "outline", text: t("Try again"), onclick: () => { load(ref.repository, ref.number); redraw(); } }), "act:item-retry"));
    const it = entry.item!;
    const state = it.draft && it.state === "open" ? "draft" : it.state;
    const pill = el("span", { class: `item-state ${state}`, text: state === "draft" ? t("Draft") : t(STATE[it.state] ?? it.state) });
    const opened = it.author
      ? t("{who} opened it {when}", { who: it.author, when: when(it.createdAt) })
      : t("Opened {when}", { when: when(it.createdAt) });
    const people = el("div", { class: "item-meta" }, pill, el("span", { class: "muted", text: opened }));
    const labels = it.labels.length ? el("div", { class: "item-labels" }, ...it.labels.map(chip)) : null;
    const assignees = it.assignees.length
      ? el("p", { class: "item-assignees muted", text: t("Assigned to {people}", { people: it.assignees.join(", ") }) })
      : null;
    const reactions = it.reactions.length
      ? el("div", { class: "item-reactions" }, ...it.reactions.map(r => {
          const s = el("span", { class: "item-reaction", text: `${REACTIONS[r.content] ?? r.content} ${r.count}` });
          s.setAttribute("aria-label", `${r.content.toLowerCase().replace(/_/g, " ")}: ${r.count}`);
          return s;
        }))
      : null;
    const linked = it.linked.length
      ? el("div", { class: "item-linked" },
          el("h4", { text: it.kind === "pr" ? t("Closes") : t("Pull requests that close it") }),
          el("ul", {}, ...it.linked.map(l => el("li", {},
            el("span", { class: `item-state small ${l.state ?? ""}`, text: t(STATE[l.state ?? ""] ?? l.state ?? "") }),
            el("span", { text: `${l.repository === it.repository ? "" : l.repository}#${l.number} ${l.title}` })))))
      : null;
    const events = it.timeline.events;
    const timeline = el("section", { class: "item-timeline" },
      el("h4", { text: t("Activity") }),
      it.timeline.older
        ? fid(el("button", { class: "outline item-older", text: entry.loadingOlder ? t("Loading…") : t("Load older activity"), onclick: () => older(ref.repository, ref.number) }), "act:item-older")
        : null,
      events.length ? el("ol", { class: "item-events" }, ...events.map(line)) : el("p", { class: "muted", text: t("No activity yet.") }));
    const refresh = fid(el("button", { class: "ghost item-refresh", text: t("Refresh"), onclick: () => { load(ref.repository, ref.number); redraw(); } }), "act:item-refresh");
    return el("div", { class: "item-detail" },
      people, labels, assignees,
      body(it.body, t("No description.")),
      reactions, linked, timeline, refresh);
  };
  return { view, forget: () => cache.clear() };
}
