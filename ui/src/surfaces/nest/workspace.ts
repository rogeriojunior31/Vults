// The Nest's side pane beside the Chat: Zeca's Memory, the files this conversation changed, and
// the conversation folder's files to reference, and the folder's Project. Nothing here answers a card;
// a commit or a project action runs only on a click after a confirmation.
import { el } from "../../dom";
import { locale, t } from "../../i18n";
import { distroFailure } from "../../machine-errors";
import { icon } from "../../island/icons";
import type { ChatPanel } from "../../island/chat";
import { createActionsEditor, type ProjectActionsBackend } from "./project-actions";
import { createDefaultsEditor, type ProjectDefaultsBackend } from "./project-defaults";

type Tab = "memory" | "changes" | "files" | "project";

const TABS: { id: Tab; label: () => string }[] = [
  { id: "memory", label: () => t("Memory") },
  { id: "changes", label: () => t("Changes") },
  { id: "files", label: () => t("Files") },
  { id: "project", label: () => t("Project") },
];

/** A project folder's instructions for Zeca: read and written by the app (section 4, step 2). */
export type ProjectNotes = {
  /** The text, and the folder it is kept under: a worktree's are its repository's main checkout's. */
  read: (folder: string) => Promise<{ text: string; root: string }>;
  write: (folder: string, text: string) => Promise<void>;
};
/** As the app keeps them, at most. */
const NOTES_MAX = 4000;
/** Why Commit all waits: a sentence said in two places. */
const CUT = () => t("Some changes are not shown here (binary, too large or too many), so they are not committed from here. Commit them from a terminal.");

export type DiffLine = { kind: "hunk" | "add" | "del" | "ctx"; text: string; line: number | null };

/** A diff's lines with the file's line number each one is at: the new side's, or the old side's
 *  for a removed line. A hunk header carries none. */
export function numberLines(diff: string): DiffLine[] {
  let old = 0, now = 0;
  return diff.split("\n").map((text): DiffLine => {
    const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(text);
    if (head) { old = Number(head[1]); now = Number(head[2]); return { kind: "hunk", text, line: null }; }
    if (text.startsWith("@@")) return { kind: "hunk", text, line: null };
    if (text.startsWith("+")) return { kind: "add", text, line: now++ };
    if (text.startsWith("-")) return { kind: "del", text, line: old++ };
    old++;
    return { kind: "ctx", text, line: now++ };
  });
}

/** Most lines of a diff *Ask about these lines* puts in the draft. */
const ASK_LINES = 60;

/** The draft text for lines `from`..`to` (indexes) of a diff: where they are, then the lines. */
export function askLines(path: string, lines: DiffLine[], from: number, to: number): string {
  const picked = lines.slice(Math.min(from, to), Math.max(from, to) + 1).filter(l => l.kind !== "hunk");
  // Numbers on the file as it is now; only a pick of removed lines alone names the old ones.
  const kept = picked.filter(l => l.kind !== "del");
  const numbers = (kept.length ? kept : picked).map(l => l.line).filter((n): n is number => n !== null);
  const first = Math.min(...numbers), last = Math.max(...numbers);
  const where = first === last
    ? t("About {path}, line {line}:", { path, line: first })
    : t("About {path}, lines {from}-{to}:", { path, from: first, to: last });
  // A fence inside the lines would close the block early.
  const shown = picked.slice(0, ASK_LINES).map(l => l.text.replace(/`{3,}/g, "``"));
  if (picked.length > ASK_LINES) shown.push("…");
  return [where, "```diff", ...shown, "```", ""].join("\n");
}

/** The first new-side line a change's diff touches, to open the file there. */
export function firstLine(diffs: string[]): number | null {
  for (const d of diffs) {
    const m = /^@@ -\d+(?:,\d+)? \+(\d+)/m.exec(d);
    if (m) return Math.max(1, Number(m[1]));
  }
  return null;
}

/** A path the agent named, made absolute in the conversation's folder. */
const inFolder = (folder: string, path: string) =>
  /^([a-zA-Z]:[\\/]|[\\/])/.test(path) ? path : `${folder.replace(/[\\/]+$/, "")}${folder.includes("\\") ? "\\" : "/"}${path}`;

type Change = { path: string; added: number; removed: number; diffs: string[] };
/** Where Changes reads from: what the agent reported in this conversation, or git itself. */
type Source = "conversation" | "uncommitted" | "branch";

/** git's own diff, as Changes lists it: each hunk with its header, as an agent's diff reads. */
export function fromGit(diff: { files: { path: string; added: number; removed: number; hunks: { old_start: number | null; new_start: number | null; lines: string[] }[] }[]; cut?: boolean }): Change[] {
  return diff.files.map(f => ({
    path: f.path,
    added: f.added,
    removed: f.removed,
    diffs: f.hunks.map(h => [`@@ -${h.old_start ?? 0} +${h.new_start ?? 0} @@`, ...h.lines].join("\n")),
  }));
}

/** The folder's work through git: read with the mark a commit must carry, and that commit. */
export type GitWork = {
  read: (folder: string) => Promise<{ diff: Parameters<typeof fromGit>[0]; mark: string } | null>;
  /** Commits everything, if the folder still reads as `mark`: the new commit's short id. */
  commit?: (folder: string, message: string, mark: string) => Promise<string>;
  /** The folder's repository is on GitHub: a commit's note says where to push it. */
  onGitHub?: () => boolean;
  /** A commit was made: what reads the branch (its commits ahead) reads it again. */
  committed?: () => void;
  /** What the folder's branch committed since its base: the base, commits ahead, the diff. */
  branch?: (folder: string) => Promise<{ base: string; ahead: number; diff: Parameters<typeof fromGit>[0] } | null>;
};

export function createWorkspace(memory: HTMLElement, chat: () => ChatPanel, openIn: ReturnType<typeof import("./open-in").createOpenIn> | null = null, gitWork: GitWork | null = null, notes: ProjectNotes | null = null, actions: { backend: ProjectActionsBackend; saved: (folder: string) => void } | null = null, defaults: ProjectDefaultsBackend | null = null): {
  element: HTMLElement;
  show: (tab: Tab) => void;
  /** The conversation changed: the Changes tab reads it again while it shows. */
  changed: () => void;
  relabel: () => void;
} {
  let tab: Tab = "memory";
  const tabs = el("div", { class: "workspace-tabs" });
  tabs.setAttribute("role", "tablist");
  const changeList = el("div", { class: "workspace-change-list" });
  const sources = el("div", { class: "segmented workspace-sources" });
  sources.setAttribute("role", "group");
  // Commit from Changes (section 4): a message, then a confirmation over the files just read.
  const message = el("textarea", { class: "workspace-commit-message" }) as HTMLTextAreaElement;
  message.rows = 2;
  const commitRow = el("div", { class: "workspace-commit-row" });
  const commitNote = el("p", { class: "workspace-commit-note" });
  commitNote.setAttribute("role", "status");
  const commitBox = el("div", { class: "workspace-commit" }, message, commitRow, commitNote);
  commitBox.hidden = true;
  let committing: "idle" | "confirm" | "busy" = "idle";
  const changes = el("div", { class: "workspace-changes" }, sources, changeList, commitBox);
  let source: Source = "conversation";
  /** git's answer for the folder, while Uncommitted shows: null until read, or outside a repository. */
  // `cut`: the diff left files out (binary, too large, too many); the app refuses to commit them unseen.
  let git: { folder: string; list: Change[] | null; failed: boolean; why?: string | null; mark?: string; cut?: boolean } | null = null;
  let gitAsked = 0;
  const search = el("input", { class: "workspace-search" }) as HTMLInputElement;
  const found = el("div", { class: "workspace-found" });
  const files = el("div", { class: "workspace-files" }, search, found);
  // Project: what Zeca is told in every conversation in this folder, written by the user.
  const project = el("div", { class: "workspace-project" });
  const notesBox = el("textarea", { class: "workspace-notes" }) as HTMLTextAreaElement;
  notesBox.rows = 8;
  notesBox.maxLength = NOTES_MAX;
  const notesSay = el("p", { class: "workspace-notes-note" });
  notesSay.setAttribute("role", "status");
  /** The folder the box was read for, and what it held then: a draft survives repaints. */
  let notesFor: string | null = null;
  let notesSaved = "";
  let notesBusy = false;
  /** Until the folder's text is read, nothing is saved: an empty box would erase it. */
  let notesState: "reading" | "read" | "failed" = "reading";
  let notesRoot = "";
  const notesHead = el("p", { class: "workspace-notes-head" });
  const notesHint = el("p", { class: "workspace-hint" });
  const notesShared = el("p", { class: "workspace-hint" });
  const notesRetry = el("button", { class: "btn secondary", onclick: () => { const f = notesFor; notesFor = null; if (f) readNotes(); } }) as HTMLButtonElement;
  const notesCount = el("span", { class: "workspace-notes-count" });
  const saveNotes = el("button", { class: "btn primary", onclick: () => void writeNotes() }) as HTMLButtonElement;
  // Under the instructions: the folder's actions, each run on a click in a terminal (step 7).
  const actionsEditor = actions ? createActionsEditor(actions.backend, actions.saved) : null;
  // Above them: its title, and what a new conversation there starts with.
  const defaultsEditor = defaults ? createDefaultsEditor(defaults) : null;
  const views: Record<Tab, HTMLElement> = { memory, changes, files, project };
  const body = el("div", { class: "workspace-body" }, memory, changes, files, project);
  const element = el("div", { class: "workspace" }, tabs, body);
  const open = new Set<string>();
  let shown = "";
  /** Lines picked in one diff of Changes (X5): a click picks one, Shift+click extends to it. */
  let picked: { path: string; diff: number; from: number; to: number } | null = null;

  const diffView = (change: { path: string }, diff: string, d: number): HTMLElement => {
    const lines = numberLines(diff);
    const inRange = (i: number) => picked?.path === change.path && picked.diff === d && i >= Math.min(picked.from, picked.to) && i <= Math.max(picked.from, picked.to);
    const box = el("div", { class: "diff-lines" }, ...lines.map((l, i) => {
      const span = el("span", { class: `d-line d-${l.kind}${inRange(i) ? " picked" : ""}`, text: l.kind === "hunk" ? l.text.replace(/^@@\s?/, "") : l.text || " " });
      if (l.kind !== "hunk") span.addEventListener("click", e => {
        picked = e.shiftKey && picked?.path === change.path && picked.diff === d ? { ...picked, to: i } : { path: change.path, diff: d, from: i, to: i };
        shown = ""; paintChanges();
      });
      return span;
    }));
    if (picked?.path !== change.path || picked.diff !== d) return box;
    const p = picked;
    const ask = el("button", { class: "btn primary", text: t("Ask about these lines"), onclick: () => {
      chat().draft(askLines(change.path, lines, p.from, p.to));
      picked = null; shown = ""; paintChanges();
    } });
    const clear = el("button", { class: "btn secondary", text: t("Clear"), onclick: () => { picked = null; shown = ""; paintChanges(); } });
    return el("div", {}, box, el("div", { class: "workspace-ask" }, ask, clear, el("span", { class: "workspace-hint", text: t("Shift+click another line to pick a range.") })));
  };

  const paintTabs = () => {
    tabs.replaceChildren(...TABS.map(({ id, label }) => {
      const b = el("button", { class: `workspace-tab${tab === id ? " on" : ""}`, text: label(), onclick: () => show(id) });
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(tab === id));
      return b;
    }));
    for (const id of Object.keys(views) as Tab[]) views[id].hidden = id !== tab;
  };

  const openButton = (change: { path: string; diffs: string[] }) => {
    const note = el("span", { class: "workspace-open-note" });
    const b = el("button", { class: "btn secondary", text: t("Open in {app}", { app: openIn!.label() }), onclick: () => {
      const folder = chat().workFolder();
      if (!folder) return;
      note.textContent = "";
      openIn!.openFile(inFolder(folder, change.path), firstLine(change.diffs)).catch(error => {
        console.warn("open in", error);
        note.textContent = distroFailure(error) ?? t("Could not open it in {app}.", { app: openIn!.label() });
      });
    } });
    return el("span", { class: "workspace-open" }, b, note);
  };

  const readUncommitted = () => {
    const folder = chat().workFolder();
    if (!gitWork || !folder) { git = null; return; }
    const n = ++gitAsked;
    // Until read again nothing can be committed: the confirmation waits for the fresh list.
    git = { folder, list: git?.folder === folder ? git.list : null, failed: false };
    gitWork.read(folder).then(work => {
      if (n !== gitAsked) return;
      git = { folder, list: work ? fromGit(work.diff) : [], failed: false, mark: work?.mark, cut: !!work?.diff.cut };
      shown = ""; paintChanges();
    }, (error) => {
      if (n !== gitAsked) return;
      git = { folder, list: null, failed: true, why: distroFailure(error) };
      shown = ""; paintChanges();
    });
  };

  /** The branch against its base (section 4, step 6): read when Branch shows, like Uncommitted. */
  let branchWork: { folder: string; base: string; ahead: number; list: Change[] | null; failed: boolean; why?: string | null; none: boolean; cut: boolean } | null = null;
  let branchAsked = 0;
  const readBranch = () => {
    const folder = chat().workFolder();
    if (!gitWork?.branch || !folder) { branchWork = null; return; }
    const n = ++branchAsked;
    branchWork = { folder, base: branchWork?.base ?? "", ahead: branchWork?.ahead ?? 0, list: branchWork?.folder === folder ? branchWork.list : null, failed: false, none: false, cut: false };
    gitWork.branch(folder).then(b => {
      if (n !== branchAsked) return;
      branchWork = b
        ? { folder, base: b.base, ahead: b.ahead, list: fromGit(b.diff), failed: false, none: false, cut: !!b.diff.cut }
        : { folder, base: "", ahead: 0, list: [], failed: false, none: true, cut: false };
      shown = ""; paintChanges();
    }, (error) => {
      if (n !== branchAsked) return;
      branchWork = { folder, base: "", ahead: 0, list: null, failed: true, why: distroFailure(error), none: false, cut: false };
      shown = ""; paintChanges();
    });
  };

  const paintSources = () => {
    sources.hidden = !gitWork || !chat().workFolder();
    sources.setAttribute("aria-label", t("Changes from"));
    const choices: [Source, string][] = [["conversation", t("This conversation")], ["uncommitted", t("Uncommitted")], ...(gitWork?.branch ? [["branch", t("Branch")] as [Source, string]] : [])];
    sources.replaceChildren(...choices.map(([id, label]) => {
      const b = el("button", { class: source === id ? "on" : "", text: label, onclick: () => {
        if (source === id) return;
        source = id;
        if (id === "uncommitted") readUncommitted();
        if (id === "branch") readBranch();
        shown = ""; paintChanges();
      } });
      b.setAttribute("aria-pressed", String(source === id));
      return b;
    }));
  };

  const doCommit = async () => {
    const folder = chat().workFolder();
    const mark = git?.mark;
    if (!gitWork?.commit || !folder || !mark || committing !== "confirm") return;
    committing = "busy";
    paintCommit(git?.list?.length ?? 0);
    try {
      const id = await gitWork.commit(folder, message.value, mark);
      commitNote.textContent = gitWork.onGitHub?.()
        ? t("Committed {id}. Push it from the GitHub button.", { id })
        : t("Committed {id}.", { id });
      message.value = "";
      gitWork.committed?.();
    } catch (error) {
      const why = String(error);
      // A distro that could not be asked is its own whole sentence; git's own words follow ours.
      commitNote.textContent = why === "stale"
        ? t("The files changed since you looked: check them again, then commit.")
        : why === "cut" ? CUT() : distroFailure(error) ?? t("The commit failed: {reason}", { reason: why });
    }
    committing = "idle";
    readUncommitted();
    shown = ""; paintChanges();
  };

  function paintCommit(n: number): void {
    commitBox.hidden = !gitWork?.commit || source !== "uncommitted" || (!n && !commitNote.textContent);
    if (commitBox.hidden) { committing = "idle"; return; }
    message.placeholder = t("Commit message");
    message.setAttribute("aria-label", message.placeholder);
    const replying = !chat().canLeave();
    const reading = git?.list === null || !git?.mark;
    if (committing === "confirm" && (!n || replying)) committing = "idle";
    if (committing === "idle") {
      const go = el("button", { class: "btn primary", text: t("Commit all ({n})", { n }), onclick: () => {
        commitNote.textContent = "";
        committing = "confirm";
        readUncommitted();
        shown = ""; paintChanges();
      } });
      // What the list leaves out would go with `git add -A` unseen: that is for a terminal.
      const cut = !!git?.cut;
      go.disabled = !n || !message.value.trim() || replying || cut;
      go.title = replying ? t("Wait for the reply to end before committing.") : "";
      commitRow.replaceChildren(go, ...(cut ? [el("span", { class: "workspace-hint", text: CUT() })] : []));
    } else {
      const ok = el("button", { class: "btn primary", text: committing === "busy" ? t("Committing…") : t("Commit"), onclick: () => void doCommit() });
      ok.disabled = committing === "busy" || reading;
      const cancel = el("button", { class: "btn secondary", text: t("Cancel"), onclick: () => { committing = "idle"; shown = ""; paintChanges(); } });
      cancel.disabled = committing === "busy";
      commitRow.replaceChildren(
        el("span", { class: "workspace-hint", text: reading ? t("Reading the folder's changes…") : t("Commit the {n} files above? The repository's own hooks run.", { n }) }),
        ok, cancel);
    }
  }
  message.addEventListener("input", () => { if (committing === "idle") paintCommit(git?.list?.length ?? 0); });

  const paintChanges = () => {
    if (!chat().workFolder() || !gitWork) source = "conversation";
    if (source === "branch") return paintBranch();
    const fromGitNow = source === "uncommitted";
    const list = fromGitNow ? git?.list ?? [] : chat().changes();
    paintCommit(fromGitNow ? list.length : 0);
    const key = JSON.stringify([source, list, [...open], git?.failed, git?.list === null, locale()]);
    if (key === shown) return;
    shown = key;
    paintSources();
    if (fromGitNow && git?.failed) {
      changeList.replaceChildren(el("p", { class: "workspace-empty", text: git?.why ?? t("The folder's changes could not be read.") }));
      return;
    }
    if (fromGitNow && git?.list === null) {
      changeList.replaceChildren(el("p", { class: "workspace-empty", text: t("Reading the folder's changes…") }));
      return;
    }
    if (!list.length) {
      changeList.replaceChildren(el("p", { class: "workspace-empty", text: fromGitNow
        ? t("Nothing uncommitted in this folder, or it is not a git repository.")
        : t("Files the agent changes in this conversation show here, with their diffs.") }));
      return;
    }
    changeList.replaceChildren(...list.map(change => {
      const row = el("details", { class: "workspace-change" },
        el("summary", {},
          el("span", { class: "workspace-path", text: change.path }),
          el("span", { class: "tool-counts" }, el("span", { class: "d-add", text: `+${change.added}` }), el("span", { class: "d-del", text: `−${change.removed}` }))),
        el("div", { class: "activity-diff" }, ...change.diffs.map((d, i) => diffView(change, d, i))),
        el("div", { class: "workspace-actions" },
          el("button", { class: "btn secondary", text: t("Reference in the draft"), onclick: () => chat().reference(change.path) }),
          openIn && chat().workFolder() ? openButton(change) : null));
      row.open = open.has(change.path);
      row.addEventListener("toggle", () => { if (row.open) open.add(change.path); else open.delete(change.path); });
      return row;
    }));
  };

  let asked = 0;
  let timer: number | undefined;
  const findFiles = () => {
    const query = search.value.trim();
    const n = ++asked;
    if (!query) {
      found.replaceChildren(el("p", { class: "workspace-empty", text: chat().workFolder() ? t("Type to find a file or folder in the conversation's folder.") : t("Choose the conversation's folder first.") }));
      return;
    }
    void chat().findPaths(query).then(hits => {
      if (n !== asked) return;
      found.replaceChildren(...(hits.length ? hits.map(hit => {
        const b = el("button", { class: "workspace-file", onclick: () => chat().reference(hit.path) },
          icon(hit.dir ? "folder" : "file", 13), el("span", { text: hit.path }));
        b.title = t("Reference in the draft");
        return b;
      }) : [el("p", { class: "workspace-empty", text: t("No matches") })]));
    }, () => { if (n === asked) found.replaceChildren(el("p", { class: "workspace-empty", text: t("The folder could not be read.") })); });
  };
  search.addEventListener("input", () => { window.clearTimeout(timer); timer = window.setTimeout(findFiles, 150); });

  const paintNotes = () => {
    notesCount.textContent = `${notesBox.value.length} / ${NOTES_MAX}`;
    saveNotes.textContent = notesBusy ? t("Saving…") : t("Save");
    saveNotes.disabled = notesBusy || notesState !== "read" || notesBox.value.trim() === notesSaved.trim();
    notesBox.disabled = notesState !== "read";
    notesRetry.hidden = notesState !== "failed";
    notesRetry.textContent = t("Try again");
    if (notesState === "reading") notesSay.textContent = t("Reading…");
    if (notesState === "failed") notesSay.textContent = t("The instructions could not be read.");
    const root = notesRoot || notesFor || "";
    const name = root.split(/[\\/]/).filter(Boolean).at(-1) ?? root;
    notesHead.replaceChildren(el("strong", { text: t("Instructions for {project}", { project: name }) }));
    notesHead.title = root;
    notesHint.textContent = t("Zeca reads them in every conversation in this folder, as your own words. They apply from the next conversation here.");
    const shared = !!notesRoot && !!notesFor && notesRoot.replace(/[\\/]+$/, "") !== notesFor.replace(/[\\/]+$/, "");
    notesShared.hidden = !shared;
    notesShared.textContent = shared ? t("Every worktree of this repository shares them, kept for {root}.", { root: notesRoot }) : "";
  };
  const readNotes = () => {
    const folder = chat().workFolder();
    if (!notes || !folder) {
      notesFor = null;
      project.replaceChildren(el("p", { class: "workspace-empty", text: t("Choose the conversation's folder first.") }));
      actionsEditor?.load(null);
      defaultsEditor?.load(null);
      return;
    }
    if (folder === notesFor) return;
    notesFor = folder;
    notesBox.value = "";
    notesSaved = "";
    notesRoot = "";
    notesState = "reading";
    project.replaceChildren(...(defaultsEditor ? [defaultsEditor.element] : []), notesHead, notesHint, notesShared,
      notesBox,
      el("div", { class: "workspace-notes-row" }, notesCount, saveNotes),
      notesSay,
      notesRetry,
      ...(actionsEditor ? [actionsEditor.element] : []));
    actionsEditor?.load(folder);
    defaultsEditor?.load(folder);
    paintNotes();
    notes.read(folder).then(({ text, root }) => {
      if (notesFor !== folder) return;
      notesSaved = text;
      notesRoot = root;
      notesBox.value = text;
      notesState = "read";
      notesSay.textContent = "";
      paintNotes();
    }, () => { if (notesFor === folder) { notesState = "failed"; paintNotes(); } });
  };
  const writeNotes = async () => {
    const folder = notesFor;
    if (!notes || !folder || notesBusy || notesState !== "read") return;
    notesBusy = true;
    paintNotes();
    try {
      await notes.write(folder, notesBox.value);
      notesSaved = notesBox.value;
      notesSay.textContent = notesBox.value.trim() ? t("Saved. They apply from the next conversation in this folder.") : t("Removed.");
    } catch (error) {
      notesSay.textContent = t("Could not save: {error}", { error: String(error) });
    }
    notesBusy = false;
    paintNotes();
  };
  notesBox.addEventListener("input", paintNotes);

  /** Branch: a line saying against what and how far ahead, then the same file rows as the others. */
  function paintBranch(): void {
    paintCommit(0);
    const b = branchWork;
    const key = JSON.stringify(["branch", b, [...open], locale()]);
    if (key === shown) return;
    shown = key;
    paintSources();
    if (!b || b.list === null) {
      changeList.replaceChildren(el("p", { class: "workspace-empty", text: b?.failed ? b.why ?? t("The branch could not be read.") : t("Reading the branch…") }));
      return;
    }
    if (b.none) {
      changeList.replaceChildren(el("p", { class: "workspace-empty", text: t("No base to compare with: this folder is not in a git repository, or it has no main branch.") }));
      return;
    }
    const head = el("p", { class: "workspace-hint workspace-branch-head", text: b.ahead === 0
      ? t("Nothing committed on this branch since {base}.", { base: b.base })
      : b.ahead === 1 ? t("1 commit since {base}, in these files:", { base: b.base }) : t("{n} commits since {base}, in these files:", { n: b.ahead, base: b.base }) });
    const cut = b.cut ? el("p", { class: "workspace-hint", text: t("Some files are not shown: binary or too large.") }) : null;
    changeList.replaceChildren(head, ...b.list.map(change => {
      const row = el("details", { class: "workspace-change" },
        el("summary", {},
          el("span", { class: "workspace-path", text: change.path }),
          el("span", { class: "tool-counts" }, el("span", { class: "d-add", text: `+${change.added}` }), el("span", { class: "d-del", text: `−${change.removed}` }))),
        el("div", { class: "activity-diff" }, ...change.diffs.map((d, i) => diffView(change, d, i))),
        el("div", { class: "workspace-actions" },
          el("button", { class: "btn secondary", text: t("Reference in the draft"), onclick: () => chat().reference(change.path) }),
          openIn && chat().workFolder() ? openButton(change) : null));
      row.open = open.has(change.path);
      row.addEventListener("toggle", () => { if (row.open) open.add(change.path); else open.delete(change.path); });
      return row;
    }), ...(cut ? [cut] : []));
  }

  function show(next: Tab): void {
    tab = next;
    paintTabs();
    if (tab === "project") readNotes();
    if (tab === "changes") { if (source === "uncommitted") readUncommitted(); if (source === "branch") readBranch(); shown = ""; paintChanges(); }
    if (tab === "files") { findFiles(); search.focus(); }
  }

  const relabel = () => {
    search.placeholder = t("Find a file or folder");
    search.setAttribute("aria-label", search.placeholder);
    tabs.setAttribute("aria-label", t("Side panel"));
    shown = "";
    paintTabs();
    if (tab === "changes") paintChanges();
    if (tab === "files") findFiles();
    notesBox.placeholder = t("For example: use pnpm, never touch the migrations folder, answer in Portuguese.");
    notesBox.setAttribute("aria-label", t("Project instructions"));
    // Labels only: the folder, its draft and the actions being edited stay as they are.
    if (tab === "project" && notesFor) { paintNotes(); actionsEditor?.relabel(); defaultsEditor?.relabel(); } else if (tab === "project") readNotes();
  };
  relabel();
  // The conversation changed (a turn ended, another opened): git is read again too.
  return { element, show, changed: () => {
    // Another conversation may be in another folder: its own instructions show.
    if (tab === "project") { readNotes(); return; }
    if (tab !== "changes") return; if (source === "uncommitted") readUncommitted(); if (source === "branch") readBranch(); paintChanges();
  }, relabel };
}
