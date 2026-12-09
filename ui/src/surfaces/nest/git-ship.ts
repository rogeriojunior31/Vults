// Combined "Commit, push & PR" action bar and human-gated confirmation dialog
// with explicit disabled reasons, seen-diff mark safety, and default-branch push guard.
// It commits only against the mark of the diff the user last saw in Changes, never a fresh
// read nobody looked at (an Ignore-whitespace read withholds its mark on purpose).
import type { CreatePr } from "../../contracts";
import { el } from "../../dom";
import { t } from "../../i18n";
import { titleFromBranch } from "./workspace-forge";

export type GitShipState = {
  folder: string | null;
  isRepo: boolean;
  branch: string | null;
  githubRepo: string | null;
  ahead: number;
  uncommittedCount: number;
  cut: boolean;
  replying: boolean;
  githubSignedIn: boolean | null;
  githubStatusText?: string | null;
  openPrNumber?: number | null;
  suggestedTitle?: string;
  changedFiles?: string[];
  /** The mark of the uncommitted diff last shown in Changes, and its files; null when none was. */
  seenMark?: string | null;
  seenFiles?: string[];
  /** Why there is no seen mark (whitespace hidden, still reading, not reviewed). */
  seenWhy?: string | null;
};

export type GitShipBackend = {
  commit: (folder: string, message: string, mark: string) => Promise<string>;
  isDefaultBranch: (folder: string, branch: string) => Promise<{ defaultBranch: string | null; isDefault: boolean }>;
  createBranch: (folder: string, branch: string) => Promise<string>;
  push: (folder: string, branch: string) => Promise<void>;
  proposePr?: (act: CreatePr) => Promise<{ id: number; login: string | null }>;
  confirmPr?: (id: number) => Promise<unknown>;
  cancelPr?: (id: number) => Promise<void>;
  openPr?: (repository: string, number: number) => Promise<void>;
  onCompleted?: () => void;
  /** Shows the uncommitted changes in Changes, every one of them, read afresh. */
  review?: () => void;
};

/** Returns an explicit human-readable reason when "Commit, push & PR" is unavailable. */
export function gitShipDisabledReason(state: GitShipState): string | null {
  if (!state.folder) return t("Choose a project folder first.");
  if (!state.isRepo) return t("This folder is not a git repository.");
  if (!state.branch) return t("Detached HEAD: check out a branch before pushing.");
  if (state.replying) return t("Wait for the reply to end before committing.");
  if (state.cut) {
    return t("Some changes are not shown here (binary, too large or too many), so they are not committed from here. Commit them from a terminal.");
  }
  if (state.uncommittedCount === 0 && state.ahead === 0) {
    return t("Nothing uncommitted or ahead to push.");
  }
  return null;
}

/** Returns why the PR step is disabled inside the dialog (while Commit & push can still run). */
export function prStepDisabledReason(state: GitShipState): string | null {
  if (!state.githubRepo) return t("This repository has no GitHub origin remote.");
  if (state.openPrNumber) {
    return t("Pull request #{n} is already open for this branch.", { n: state.openPrNumber });
  }
  if (state.githubSignedIn === false) {
    return state.githubStatusText || t("gh is not signed in. Run gh auth login or connect GitHub in Connections.");
  }
  return null;
}

/** What the button does now, as the dialog will: commit only when something is uncommitted, and
 *  a pull request only when one can be opened (the same test that ticks it in the dialog). */
export function gitShipLabel(state: GitShipState, canPr: boolean): string {
  const pr = canPr && !prStepDisabledReason(state);
  if (state.uncommittedCount > 0) return pr ? t("Commit, push & PR…") : t("Commit & push…");
  if (state.ahead > 0) return pr ? t("Push & create PR…") : t("Push…");
  return t("Commit, push & PR…");
}

function slugBranch(seed: string): string {
  const clean = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  return clean ? `feat/${clean}` : "feat/changes";
}

/** What every step carries forward: the words typed and the reviewed diff it commits against. */
type Draft = {
  message: string;
  createPr: boolean;
  prTitle: string;
  prBase: string;
  draftPr: boolean;
  /** The seen diff's mark and files, taken when the dialog opened or the user reviewed again. */
  mark: string | null;
  files: string[];
  busy: boolean;
  error: string | null;
};

type DialogStage =
  | { kind: "closed" }
  | ({ kind: "form"; isDefault: boolean; defaultBranch: string | null } & Draft)
  | ({ kind: "guard"; branch: string; defaultBranch: string; newBranch: string } & Draft)
  | ({ kind: "preview"; targetBranch: string } & Draft)
  | {
      kind: "done";
      commitId: string | null;
      branch: string;
      prNumber: number | null;
      prError: string | null;
    };

const filesLine = (n: number): string =>
  n === 1 ? t("1 uncommitted file will be committed.") : t("{n} uncommitted files will be committed.", { n });

const aheadLine = (n: number): string =>
  n === 1
    ? t("Working tree is clean; 1 commit ahead will be pushed.")
    : t("Working tree is clean; {n} commits ahead will be pushed.", { n });

const FOCUSABLE = "button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex='-1'])";

export function createGitShip(backend: GitShipBackend): {
  element: HTMLElement;
  update: (next: GitShipState) => void;
  open: () => void;
  relabel: () => void;
} {
  const element = el("div", { class: "git-ship" });
  const trigger = el("button", { class: "btn secondary git-ship-trigger", onclick: () => openDialog() }) as HTMLButtonElement;
  const reason = el("span", { class: "git-ship-why" });
  const bar = el("div", { class: "git-ship-bar" }, trigger, reason);
  const dialog = el("div", { class: "git-ship-dialog" });
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.hidden = true;
  element.append(bar, dialog);
  let state: GitShipState = {
    folder: null,
    isRepo: false,
    branch: null,
    githubRepo: null,
    ahead: 0,
    uncommittedCount: 0,
    cut: false,
    replying: false,
    githubSignedIn: null,
  };
  let stage: DialogStage = { kind: "closed" };
  /** The dialog as last drawn: an update that changes nothing in it leaves its inputs alone. */
  let drawn = "";

  const needsCommit = () => state.uncommittedCount > 0;
  /** Why the commit cannot run against what this dialog shows; null when it can. */
  const commitBlock = (d: Draft): string | null => {
    if (!needsCommit()) return null;
    if (!d.mark) return state.seenWhy || t("Review the uncommitted changes in Changes first: only what you saw there is committed.");
    if (state.seenMark && state.seenMark !== d.mark) return t("The files changed since you opened this. Review them again before committing.");
    return null;
  };
  /** Takes the diff Changes shows now, which the dialog's list then shows too. */
  const adopt = (d: Draft) => {
    d.mark = state.seenMark ?? null;
    d.files = state.seenFiles ?? [];
  };
  const close = () => {
    const was = stage.kind !== "closed";
    stage = { kind: "closed" };
    paint();
    if (was) trigger.focus();
  };

  const openDialog = async () => {
    const why = gitShipDisabledReason(state);
    if (why || !state.folder || !state.branch || stage.kind !== "closed") return;
    const folder = state.folder;
    const branch = state.branch;
    const prReason = prStepDisabledReason(state);
    const defaultTitle = state.suggestedTitle?.trim() || titleFromBranch(branch);
    stage = {
      kind: "form",
      message: "",
      createPr: !prReason && Boolean(backend.proposePr && backend.confirmPr),
      prTitle: defaultTitle,
      prBase: "main",
      draftPr: true,
      mark: null,
      files: [],
      isDefault: false,
      defaultBranch: null,
      busy: true,
      error: null,
    };
    adopt(stage);
    paint();
    try {
      const branchInfo = await backend.isDefaultBranch(folder, branch);
      if (stage.kind !== "form") return;
      stage = {
        ...stage,
        isDefault: branchInfo.isDefault,
        defaultBranch: branchInfo.defaultBranch,
        prBase: branchInfo.defaultBranch ?? "main",
        busy: false,
      };
    } catch (error) {
      if (stage.kind !== "form") return;
      stage = { ...stage, busy: false, error: String(error) };
    }
    paint();
  };

  const draftOf = (d: Draft): Draft => ({
    message: d.message,
    createPr: d.createPr,
    prTitle: d.prTitle,
    prBase: d.prBase,
    draftPr: d.draftPr,
    mark: d.mark,
    files: d.files,
    busy: false,
    error: null,
  });

  const advanceFromForm = () => {
    if (stage.kind !== "form" || stage.busy || !state.branch) return;
    if (needsCommit() && !stage.message.trim()) {
      stage.error = t("Write a commit message first.");
      paint();
      return;
    }
    if (commitBlock(stage)) return;
    if (stage.createPr && (!stage.prTitle.trim() || !stage.prBase.trim())) {
      stage.error = t("A pull request needs a title and a base branch.");
      paint();
      return;
    }
    if (stage.isDefault) {
      stage = {
        kind: "guard",
        branch: state.branch,
        defaultBranch: stage.defaultBranch ?? state.branch,
        newBranch: slugBranch(stage.message || stage.prTitle),
        ...draftOf(stage),
      };
      paint();
      return;
    }
    stage = { kind: "preview", targetBranch: state.branch, ...draftOf(stage) };
    paint();
  };

  const createBranchAndPreview = async () => {
    if (stage.kind !== "guard" || stage.busy || !state.folder) return;
    const name = stage.newBranch.trim();
    if (!name) {
      stage.error = t("Enter a name for the new branch.");
      paint();
      return;
    }
    stage.busy = true;
    stage.error = null;
    paint();
    try {
      const created = await backend.createBranch(state.folder, name);
      if (stage.kind !== "guard") return;
      state = { ...state, branch: created };
      stage = { kind: "preview", targetBranch: created, ...draftOf(stage) };
      backend.onCompleted?.();
    } catch (error) {
      if (stage.kind !== "guard") return;
      stage.busy = false;
      stage.error = String(error);
    }
    paint();
  };

  const pushDefaultAnyway = () => {
    if (stage.kind !== "guard" || stage.busy) return;
    stage = { kind: "preview", targetBranch: stage.branch, ...draftOf(stage) };
    paint();
  };

  const executePreview = async () => {
    if (stage.kind !== "preview" || stage.busy || !state.folder || commitBlock(stage)) return;
    const folder = state.folder;
    const s = stage;
    s.busy = true;
    s.error = null;
    paint();
    let commitId: string | null = null;
    try {
      if (needsCommit()) {
        if (!s.mark) throw new Error("stale");
        commitId = await backend.commit(folder, s.message.trim(), s.mark);
      }
      await backend.push(folder, s.targetBranch);
    } catch (error) {
      const why = String(error).replace(/^Error: /, "");
      s.busy = false;
      s.error = why === "stale"
        ? t("The files changed since you looked: review them in Changes, then commit.")
        : why === "cut"
          ? t("Some changes are not shown here (binary, too large or too many), so they are not committed from here.")
          : why;
      paint();
      return;
    }

    let prNumber: number | null = null;
    let prError: string | null = null;
    if (s.createPr && state.githubRepo && backend.proposePr && backend.confirmPr) {
      try {
        const files = state.changedFiles ?? [];
        const body = files.length
          ? `${t("Files changed in this conversation:")}\n${files.slice(0, 20).map((f) => `- \`${f.replace(/`/g, "")}\``).join("\n")}`
          : "";
        const proposed = await backend.proposePr({
          operation: "create",
          repository: state.githubRepo,
          base: s.prBase.trim(),
          head: s.targetBranch,
          title: s.prTitle.trim(),
          body,
          draft: s.draftPr,
        });
        const confirmed = await backend.confirmPr(proposed.id) as { pullRequest?: { number?: number } } | null;
        prNumber = confirmed?.pullRequest?.number ?? null;
      } catch (error) {
        prError = String(error);
      }
    }

    stage = { kind: "done", commitId, branch: s.targetBranch, prNumber, prError };
    backend.onCompleted?.();
    paint();
  };

  /** The files the commit takes, as the user saw them, and what blocks it with a way out. */
  const commitPart = (d: Draft): HTMLElement[] => {
    if (!needsCommit()) return [el("p", { class: "workspace-hint", text: aheadLine(state.ahead) })];
    const block = commitBlock(d);
    const out: HTMLElement[] = [];
    if (d.mark) {
      out.push(el("p", { class: "workspace-hint", text: filesLine(d.files.length) }));
      out.push(el("ul", { class: "git-ship-files" }, ...d.files.map((path) => el("li", { text: path }))));
    }
    if (block) {
      const again = el("button", {
        class: "btn secondary",
        text: t("Review the changes"),
        onclick: () => {
          // The newest read Changes shows replaces the list here; the user sees both.
          adopt(d);
          backend.review?.();
          paint();
        },
      });
      again.dataset.ship = "review";
      const box = el("div", { class: "git-ship-block" }, el("p", { class: "git-ship-why", text: block }), backend.review ? again : null);
      box.setAttribute("role", "status");
      out.push(box);
    }
    return out;
  };

  const field = <E extends HTMLElement>(node: E, role: string): E => {
    node.dataset.ship = role;
    return node;
  };

  function drawDialog(): void {
    const heading = el("strong", { class: "git-ship-title" });
    heading.id = "git-ship-title";
    dialog.setAttribute("aria-labelledby", heading.id);
    const cancel = (disabled = false) => {
      const b = field(el("button", { class: "btn secondary", text: t("Cancel"), onclick: close }) as HTMLButtonElement, "cancel");
      b.disabled = disabled;
      return b;
    };
    const errorLine = (d: { error: string | null }) => (d.error ? [el("p", { class: "note error", text: d.error })] : []);

    if (stage.kind === "form") {
      const s = stage;
      heading.textContent = t("Commit, push & PR on {branch}", { branch: state.branch ?? "" });
      const prWhy = prStepDisabledReason(state);
      const msg = field(el("textarea", { class: "workspace-commit-message" }) as HTMLTextAreaElement, "message");
      msg.rows = 2;
      msg.placeholder = t("Commit message");
      msg.setAttribute("aria-label", msg.placeholder);
      msg.value = s.message;
      msg.disabled = s.busy;
      msg.addEventListener("input", () => { s.message = msg.value; });

      const prCheck = field(document.createElement("input"), "create-pr");
      prCheck.type = "checkbox";
      prCheck.checked = s.createPr && !prWhy;
      prCheck.disabled = s.busy || Boolean(prWhy) || !backend.proposePr;
      prCheck.addEventListener("change", () => { s.createPr = prCheck.checked; paint(); });

      const prTitle = field(el("input", { class: "field" }) as HTMLInputElement, "pr-title");
      prTitle.value = s.prTitle;
      prTitle.placeholder = t("Pull request title");
      prTitle.setAttribute("aria-label", prTitle.placeholder);
      prTitle.disabled = s.busy || !s.createPr || Boolean(prWhy);
      prTitle.addEventListener("input", () => { s.prTitle = prTitle.value; });

      const next = field(el("button", {
        class: "btn primary",
        text: s.busy ? t("Checking branch…") : t("Continue…"),
        onclick: advanceFromForm,
      }) as HTMLButtonElement, "next");
      next.disabled = s.busy || Boolean(commitBlock(s));

      dialog.replaceChildren(
        heading,
        ...commitPart(s),
        ...(needsCommit() && s.mark ? [msg] : []),
        el("label", { class: "forge-check" }, prCheck, el("span", { text: t("Also create a pull request") })),
        ...(prWhy ? [el("p", { class: "git-ship-why", text: prWhy })] : []),
        ...(s.createPr && !prWhy ? [prTitle] : []),
        ...errorLine(s),
        el("div", { class: "git-ship-actions" }, next, cancel()),
      );
    } else if (stage.kind === "guard") {
      const s = stage;
      heading.textContent = t("Default-branch push guard");
      const branchInput = field(el("input", { class: "field git-ship-branch-input" }) as HTMLInputElement, "branch");
      branchInput.value = s.newBranch;
      branchInput.placeholder = "feat/my-branch";
      branchInput.setAttribute("aria-label", t("Enter a name for the new branch."));
      branchInput.disabled = s.busy;
      branchInput.addEventListener("input", () => { s.newBranch = branchInput.value; });

      const createBtn = field(el("button", {
        class: "btn primary",
        text: s.busy ? t("Creating branch…") : t("Create a new branch…"),
        onclick: () => void createBranchAndPreview(),
      }) as HTMLButtonElement, "create-branch");
      createBtn.disabled = s.busy;

      const pushAnyway = field(el("button", {
        class: "btn danger",
        text: t("Push to {branch} anyway", { branch: s.branch }),
        onclick: pushDefaultAnyway,
      }) as HTMLButtonElement, "push-anyway");
      pushAnyway.disabled = s.busy;

      dialog.replaceChildren(
        el(
          "div",
          { class: "git-ship-guard" },
          heading,
          el("p", {
            class: "workspace-hint",
            text: t("{branch} is the repository's default branch. Creating a new branch is recommended before pushing.", { branch: s.branch }),
          }),
          branchInput,
          ...errorLine(s),
          el("div", { class: "git-ship-actions" }, createBtn, pushAnyway, cancel()),
        ),
      );
    } else if (stage.kind === "preview") {
      const s = stage;
      heading.textContent = t("Preview actions");
      const steps: string[] = [];
      if (needsCommit()) {
        steps.push(s.files.length === 1
          ? t("Commit 1 file: {msg}", { msg: s.message.trim() })
          : t("Commit {n} files: {msg}", { n: s.files.length, msg: s.message.trim() }));
      }
      steps.push(t("Push {branch} to origin", { branch: s.targetBranch }));
      if (s.createPr && state.githubRepo) {
        steps.push(t("Open pull request into {base}: {title}", { base: s.prBase, title: s.prTitle.trim() }));
      }
      const go = field(el("button", {
        class: "btn primary",
        text: s.busy ? t("Running…") : t("Confirm & run"),
        onclick: () => void executePreview(),
      }) as HTMLButtonElement, "run");
      go.disabled = s.busy || Boolean(commitBlock(s));
      dialog.replaceChildren(
        heading,
        el("ul", {}, ...steps.map((line) => el("li", { text: line }))),
        ...commitPart(s).slice(needsCommit() && s.mark ? 1 : 0),
        ...errorLine(s),
        el("div", { class: "git-ship-actions" }, go, cancel(s.busy)),
      );
    } else if (stage.kind === "done") {
      const s = stage;
      heading.textContent = t("Commit, push & PR");
      const summary = [
        s.commitId ? t("Committed {id}.", { id: s.commitId }) : null,
        t("Pushed {branch}.", { branch: s.branch }),
        s.prNumber ? t("Pull request #{n} created.", { n: s.prNumber }) : null,
      ].filter(Boolean).join(" ");
      const openBtn = s.prNumber && state.githubRepo && backend.openPr
        ? el("button", {
            class: "btn secondary",
            text: t("Open pull request #{n}", { n: s.prNumber }),
            onclick: () => { void backend.openPr!(state.githubRepo!, s.prNumber!).catch(() => {}); },
          })
        : null;
      dialog.replaceChildren(
        heading,
        el("p", { class: "note ok", text: summary }),
        ...(s.prError ? [el("p", { class: "note error", text: t("Push succeeded, but PR creation failed: {error}", { error: s.prError }) })] : []),
        el("div", { class: "git-ship-actions" }, openBtn, field(el("button", { class: "btn secondary", text: t("Done"), onclick: close }), "done")),
      );
    }
  }

  /** What the dialog shows, without the words being typed: those live in their own inputs. */
  const dialogKey = (): string => {
    if (stage.kind === "closed") return "";
    const { message: _m, prTitle: _p, newBranch: _b, ...rest } = stage as Record<string, unknown>;
    const d = stage.kind === "done" ? null : (stage as Draft);
    return JSON.stringify([rest, d && commitBlock(d), prStepDisabledReason(state), state.branch, state.ahead, needsCommit(), state.githubRepo]);
  };

  function paint(force = false): void {
    const why = gitShipDisabledReason(state);
    trigger.textContent = gitShipLabel(state, Boolean(backend.proposePr && backend.confirmPr));
    trigger.disabled = Boolean(why);
    trigger.title = why ?? "";
    trigger.setAttribute("aria-haspopup", "dialog");
    reason.textContent = why ?? "";
    reason.hidden = !why;

    if (stage.kind === "closed") {
      dialog.hidden = true;
      dialog.replaceChildren();
      drawn = "";
      return;
    }
    const key = dialogKey();
    if (!force && key === drawn) return;
    const opening = drawn === "";
    drawn = key;
    // Redrawn, the dialog keeps the field the user was in and where the caret was.
    const active = typeof document !== "undefined" ? document.activeElement as HTMLElement | null : null;
    const role = active && dialog.contains(active) ? active.dataset?.ship : undefined;
    const caret = active && "selectionStart" in active ? [(active as HTMLInputElement).selectionStart, (active as HTMLInputElement).selectionEnd] : null;
    drawDialog();
    dialog.hidden = false;
    const back = role ? dialog.querySelector<HTMLElement>(`[data-ship="${role}"]`) : null;
    if (back && !(back as HTMLButtonElement).disabled) {
      back.focus();
      if (caret && caret[0] !== null && "setSelectionRange" in back) (back as HTMLInputElement).setSelectionRange(caret[0], caret[1]);
    } else if (opening || role) {
      dialog.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    }
  }

  // A modal: Escape closes it (unless it is running), Tab stays inside it.
  dialog.addEventListener("keydown", (event) => {
    const e = event as KeyboardEvent;
    if (e.key === "Escape") {
      if (stage.kind !== "closed" && !("busy" in stage && stage.busy)) {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
      return;
    }
    if (e.key !== "Tab") return;
    const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => !n.hidden);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !dialog.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  });

  paint();
  return {
    element,
    update: (next) => {
      state = next;
      if (stage.kind !== "closed" && !next.folder) stage = { kind: "closed" };
      // Opened before Changes had shown the diff: the first one it shows is what the list here shows.
      if (stage.kind !== "closed" && stage.kind !== "done" && !(stage as Draft).mark && next.seenMark) adopt(stage as Draft);
      paint();
    },
    open: () => void openDialog(),
    relabel: () => paint(true),
  };
}
