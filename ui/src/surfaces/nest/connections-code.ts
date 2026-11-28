// A pull request's Code tab (C8): its changed files a page at a time, each patch with old and new
// line numbers and the review threads at their line, and *Viewed* per file (C10), kept on this
// computer for the commit it was viewed at. Read-only; the patch is the author's text, drawn as text.

import { el } from "../../dom";
import { t, tk } from "../../i18n";

export type PrFile = {
  path: string; previous: string | null; status: string; additions: number; deletions: number;
  patch: string | null; patchOmitted: boolean;
};
export type FilePage = { files: PrFile[]; next: number | null };
export type ReadFiles = (repository: string, number: number, page: number) => Promise<FilePage>;
/** A comment on a line of the diff, drafted here and sent with the review (C9). */
export type LineComment = { path: string; line: number; side: "LEFT" | "RIGHT"; body: string };
/** GitHub takes at most this many line comments with one review. */
export const MAX_LINE_COMMENTS = 10;
type Thread = { path: string; line: number | null; resolved: boolean; outdated: boolean; more: number;
  comments: { actor: string | null; at: string; body: { text: string; cut: boolean }; url: string }[] };

const STATUS: Record<string, string> = {
  added: tk("Added"), removed: tk("Removed"), renamed: tk("Renamed"), modified: tk("Changed"), copied: tk("Copied"), changed: tk("Changed"),
};
const VIEWED_KEY = "vults.connections.viewed";
/** Files shown open when the tab opens; the rest wait folded for a click. */
const OPEN_FIRST = 10;

/** Files marked viewed, by pull request and commit: a new push starts them unviewed again. */
function viewedSet(scope: string): Set<string> {
  try {
    const all = JSON.parse(localStorage.getItem(VIEWED_KEY) ?? "{}");
    return new Set(Array.isArray(all?.[scope]) ? all[scope].filter((x: unknown) => typeof x === "string") : []);
  } catch { return new Set(); }
}
function saveViewed(scope: string, set: Set<string>): void {
  try {
    const all = JSON.parse(localStorage.getItem(VIEWED_KEY) ?? "{}") ?? {};
    all[scope] = [...set];
    // Only the latest pull requests are kept: the store stays small.
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 50))) delete all[k];
    localStorage.setItem(VIEWED_KEY, JSON.stringify(all));
  } catch { /* this window only */ }
}

/** A patch's lines with their old and new numbers, from its hunk headers. */
export function numbered(patch: string): { kind: "hunk" | "add" | "del" | "ctx"; text: string; old: number | null; new: number | null }[] {
  let o = 0, n = 0;
  return patch.split("\n").map(line => {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (h) { o = Number(h[1]); n = Number(h[2]); return { kind: "hunk" as const, text: line, old: null, new: null }; }
    if (line.startsWith("+")) return { kind: "add" as const, text: line.slice(1), old: null, new: n++ };
    if (line.startsWith("-")) return { kind: "del" as const, text: line.slice(1), old: o++, new: null };
    if (line.startsWith("\\")) return { kind: "ctx" as const, text: line, old: null, new: null };
    return { kind: "ctx" as const, text: line.slice(1), old: o++, new: n++ };
  });
}

export function createCode(read: ReadFiles, redraw: () => void, fid: <E extends HTMLElement>(e: E, id: string) => E) {
  type Entry = { files: PrFile[]; next: number | null; state: "loading" | "ready" | "failed"; error: string; more: boolean; open: Set<string> };
  const cache = new Map<string, Entry>();
  /** Line comments drafted per pull request, and the line whose draft box is open. */
  const drafts = new Map<string, LineComment[]>();
  const writing = new Map<string, { path: string; line: number; side: "LEFT" | "RIGHT"; text: string }>();

  const load = (repository: string, number: number, k: string) => {
    const e: Entry = { files: [], next: null, state: "loading", error: "", more: false, open: new Set() };
    cache.set(k, e);
    read(repository, number, 1).then(
      page => { e.files = page.files; e.next = page.next; e.state = "ready"; redraw(); },
      err => { e.state = "failed"; e.error = String(err); redraw(); },
    );
  };

  const fileView = (f: PrFile, threads: Thread[], viewed: Set<string>, scope: string, e: Entry, index: number, k: string, canComment: boolean): HTMLElement => {
    const box = el("input") as HTMLInputElement;
    box.type = "checkbox";
    box.checked = viewed.has(f.path);
    box.setAttribute("aria-label", t("Viewed {path}", { path: f.path }));
    box.addEventListener("click", ev => ev.stopPropagation());
    box.addEventListener("change", () => {
      if (box.checked) { viewed.add(f.path); e.open.delete(f.path); } else viewed.delete(f.path);
      saveViewed(scope, viewed);
      redraw();
    });
    const summary = el("summary", { class: "code-file-head" },
      el("span", { class: `code-status ${f.status}`, text: t(STATUS[f.status] ?? f.status) }),
      el("span", { class: "code-path", text: f.previous && f.previous !== f.path ? `${f.previous} → ${f.path}` : f.path }),
      el("span", { class: "code-counts" }, el("span", { class: "add", text: `+${f.additions}` }), el("span", { class: "del", text: `−${f.deletions}` })),
      el("label", { class: "code-viewed" }, box, el("span", { text: t("Viewed") })));
    const details = el("details", { class: `code-file${viewed.has(f.path) ? " viewed" : ""}` }, summary) as HTMLDetailsElement;
    // The first files open unless viewed (a big pull request would draw thousands of lines at
    // once); a file the person opened or closed stays as they left it.
    details.open = e.open.has(f.path) || (index < OPEN_FIRST && !viewed.has(f.path) && !e.open.has(`closed:${f.path}`));
    details.addEventListener("toggle", () => {
      e.open.delete(f.path); e.open.delete(`closed:${f.path}`);
      e.open.add(details.open ? f.path : `closed:${f.path}`);
    });
    if (!details.open) return details;
    if (!f.patch) {
      details.append(el("p", { class: "muted code-omitted", text: t("GitHub does not show this file's change here (binary or too large). Open the pull request on GitHub to see it.") }));
      return details;
    }
    const here = threads.filter(th => th.path === f.path);
    const rows = el("div", { class: "code-lines" });
    rows.setAttribute("role", "table");
    rows.setAttribute("aria-label", t("Changes in {path}", { path: f.path }));
    const mine = drafts.get(k) ?? [];
    const open = writing.get(k);
    for (const l of numbered(f.patch)) {
      // A removed line is commented on its old number (LEFT); any other on its new one (RIGHT).
      const side: "LEFT" | "RIGHT" = l.kind === "del" ? "LEFT" : "RIGHT";
      const at = side === "LEFT" ? l.old : l.new;
      const number = (n: number | null, own: boolean) => {
        if (n === null || !own || !canComment || l.kind === "hunk" || at === null) return el("span", { class: "code-n", text: n === null ? "" : String(n) });
        const b = fid(el("button", { class: "code-n code-n-act", text: String(n), onclick: () => {
          writing.set(k, { path: f.path, line: at, side, text: "" }); redraw();
        } }), `act:line:${f.path}:${side}:${at}`);
        b.setAttribute("aria-label", t("Comment on line {line} of {path}", { line: at, path: f.path }));
        return b;
      };
      rows.append(el("div", { class: `code-line ${l.kind}` },
        number(l.old, side === "LEFT"),
        number(l.new, side === "RIGHT"),
        el("span", { class: "code-mark", text: l.kind === "add" ? "+" : l.kind === "del" ? "−" : "" }),
        el("span", { class: "code-text", text: l.kind === "hunk" ? l.text.replace(/^@@[^@]*@@\s?/, "") : l.text || " " })));
      // Drafted comments on this line, then an open draft box.
      for (const [i, c] of mine.entries()) {
        if (c.path !== f.path || c.line !== at || c.side !== side || l.kind === "hunk") continue;
        rows.append(el("div", { class: "code-thread draft" },
          el("strong", { text: t("Your comment, sent with the review") }), el("p", { text: c.body }),
          fid(el("button", { class: "ghost", text: t("Remove"), onclick: () => { mine.splice(i, 1); drafts.set(k, mine); redraw(); } }), `act:draft-remove:${i}`)));
      }
      if (open && open.path === f.path && open.line === at && open.side === side && l.kind !== "hunk") {
        const box = fid(el("textarea", { class: "field issue-comment" }), "act:line-draft") as HTMLTextAreaElement;
        box.value = open.text;
        box.rows = 3;
        box.setAttribute("aria-label", t("Comment on line {line} of {path}", { line: at!, path: f.path }));
        box.addEventListener("input", () => { open.text = box.value; });
        const add = fid(el("button", { class: "outline", text: t("Add to review"), onclick: () => {
          const body = open.text.trim();
          if (!body) return;
          if (mine.length >= MAX_LINE_COMMENTS) return;
          drafts.set(k, [...mine, { path: open.path, line: open.line, side: open.side, body }]);
          writing.delete(k); redraw();
        } }), "act:line-add");
        add.disabled = mine.length >= MAX_LINE_COMMENTS;
        rows.append(el("div", { class: "code-thread draft" }, box,
          mine.length >= MAX_LINE_COMMENTS ? el("p", { class: "note", text: t("A review takes at most {n} line comments.", { n: MAX_LINE_COMMENTS }) }) : null,
          el("div", { class: "conn-acts" }, add,
            fid(el("button", { class: "ghost", text: t("Cancel"), onclick: () => { writing.delete(k); redraw(); } }), "act:line-cancel"))));
      }
      // A thread on this new-side line sits right under it.
      for (const th of here.filter(th => th.line !== null && th.line === l.new && l.kind !== "del")) {
        rows.append(el("div", { class: `code-thread${th.resolved ? " resolved" : ""}` },
          ...th.comments.map(c => el("div", { class: "code-thread-comment" },
            el("strong", { text: c.actor ?? t("Someone") }), el("p", { text: c.body.text }))),
          th.more ? el("p", { class: "muted", text: t("{n} more in this thread on GitHub", { n: th.more }) }) : null));
      }
    }
    details.append(rows);
    return details;
  };

  /** The Code tab for `repository#number` at `head`, with the review threads it shows in place. */
  /** `canComment`: the pull request is open, so a line's number opens a comment for the review. */
  const view = (repository: string, number: number, head: string | null, threads: Thread[], canComment = false): HTMLElement => {
    const k = `${repository}#${number}`;
    if (!cache.has(k)) load(repository, number, k);
    const e = cache.get(k)!;
    if (e.state === "loading") return el("p", { class: "muted", text: t("Reading the changed files…") });
    if (e.state === "failed")
      return el("div", {}, el("p", { class: "note error", text: t("Could not read the files: {error}", { error: e.error }) }),
        fid(el("button", { class: "outline", text: t("Try again"), onclick: () => { load(repository, number, k); redraw(); } }), "act:code-retry"));
    const scope = `${k}@${head ?? ""}`;
    const viewed = viewedSet(scope);
    const done = e.files.filter(f => viewed.has(f.path)).length;
    const more = e.next !== null
      ? fid(el("button", { class: "outline", text: e.more ? t("Loading…") : t("Load more files"), onclick: () => {
          if (e.more || e.next === null) return;
          e.more = true; redraw();
          read(repository, number, e.next).then(page => { e.files = [...e.files, ...page.files]; e.next = page.next; e.more = false; redraw(); },
            () => { e.more = false; e.error = t("Could not load more files."); redraw(); });
        } }), "act:code-more")
      : null;
    return el("section", { class: "item-code" },
      el("p", { class: "code-progress muted", text: t("{done} of {n} files viewed", { done, n: e.files.length }) }),
      (drafts.get(k)?.length ?? 0) ? el("p", { class: "code-progress", text: t("{n} line comments go with your review (Summary tab).", { n: drafts.get(k)!.length }) }) : null,
      ...e.files.map((f, i) => fileView(f, threads, viewed, scope, e, i, k, canComment)),
      more);
  };
  return {
    view,
    /** The line comments drafted for `repository#number`, for the review to send. */
    drafts: (repository: string, number: number) => drafts.get(`${repository}#${number}`) ?? [],
    clear: (repository: string, number: number) => { drafts.delete(`${repository}#${number}`); writing.delete(`${repository}#${number}`); },
  };
}
