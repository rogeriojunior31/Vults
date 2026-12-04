// Combined "Commit, push & PR" action bar and human-gated confirmation dialog
// with explicit disabled reasons, seen-diff mark safety, and default-branch push guard.
import type { CreatePr } from "../../contracts";
import { el } from "../../dom";
import { t } from "../../i18n";
import type { fromGit } from "./workspace";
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
};

export type GitShipBackend = {
  readDiff: (folder: string) => Promise<{ diff: Parameters<typeof fromGit>[0]; mark: string } | null>;
  commit: (folder: string, message: string, mark: string) => Promise<string>;
  isDefaultBranch: (folder: string, branch: string) => Promise<{ defaultBranch: string | null; isDefault: boolean }>;
  createBranch: (folder: string, branch: string) => Promise<string>;
  push: (folder: string, branch: string) => Promise<void>;
  proposePr?: (act: CreatePr) => Promise<{ id: number; login: string | null }>;
  confirmPr?: (id: number) => Promise<unknown>;
  cancelPr?: (id: number) => Promise<void>;
  openPr?: (repository: string, number: number) => Promise<void>;
  onCompleted?: () => void;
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

function slugBranch(seed: string): string {
  const clean = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  return clean ? `feat/${clean}` : "feat/changes";
}

type DialogStage =
  | { kind: "closed" }
  | {
      kind: "form";
      message: string;
      createPr: boolean;
      prTitle: string;
      prBase: string;
      draftPr: boolean;
      mark: string | null;
      isDefault: boolean;
      defaultBranch: string | null;
      busy: boolean;
      error: string | null;
    }
  | {
      kind: "guard";
      branch: string;
      defaultBranch: string;
      newBranch: string;
      message: string;
      createPr: boolean;
      prTitle: string;
      prBase: string;
      draftPr: boolean;
      mark: string | null;
      busy: boolean;
      error: string | null;
    }
  | {
      kind: "preview";
      targetBranch: string;
      message: string;
      createPr: boolean;
      prTitle: string;
      prBase: string;
      draftPr: boolean;
      mark: string | null;
      busy: boolean;
      error: string | null;
    }
  | {
      kind: "done";
      commitId: string | null;
      branch: string;
      prNumber: number | null;
      prError: string | null;
    };

export function createGitShip(backend: GitShipBackend): {
  element: HTMLElement;
  update: (next: GitShipState) => void;
  open: () => void;
  relabel: () => void;
} {
  const element = el("div", { class: "git-ship" });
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

  const openDialog = async () => {
    const why = gitShipDisabledReason(state);
    if (why || !state.folder || !state.branch) return;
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
      isDefault: false,
      defaultBranch: null,
      busy: true,
      error: null,
    };
    paint();
    try {
      const [diffRead, branchInfo] = await Promise.all([
        state.uncommittedCount > 0 ? backend.readDiff(folder) : Promise.resolve(null),
        backend.isDefaultBranch(folder, branch),
      ]);
      if (stage.kind !== "form") return;
      if (state.uncommittedCount > 0 && diffRead?.diff.cut) {
        stage = { kind: "closed" };
        paint();
        return;
      }
      stage = {
        ...stage,
        mark: diffRead?.mark ?? null,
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

  const advanceFromForm = () => {
    if (stage.kind !== "form" || stage.busy || !state.branch) return;
    if (state.uncommittedCount > 0 && !stage.message.trim()) {
      stage.error = t("Write a commit message first.");
      paint();
      return;
    }
    if (state.uncommittedCount > 0 && !stage.mark) {
      stage.error = t("The folder's changes are still being read.");
      paint();
      return;
    }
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
        message: stage.message,
        createPr: stage.createPr,
        prTitle: stage.prTitle,
        prBase: stage.prBase,
        draftPr: stage.draftPr,
        mark: stage.mark,
        busy: false,
        error: null,
      };
      paint();
      return;
    }
    stage = {
      kind: "preview",
      targetBranch: state.branch,
      message: stage.message,
      createPr: stage.createPr,
      prTitle: stage.prTitle,
      prBase: stage.prBase,
      draftPr: stage.draftPr,
      mark: stage.mark,
      busy: false,
      error: null,
    };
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
      stage = {
        kind: "preview",
        targetBranch: created,
        message: stage.message,
        createPr: stage.createPr,
        prTitle: stage.prTitle,
        prBase: stage.prBase,
        draftPr: stage.draftPr,
        mark: stage.mark,
        busy: false,
        error: null,
      };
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
    stage = {
      kind: "preview",
      targetBranch: stage.branch,
      message: stage.message,
      createPr: stage.createPr,
      prTitle: stage.prTitle,
      prBase: stage.prBase,
      draftPr: stage.draftPr,
      mark: stage.mark,
      busy: false,
      error: null,
    };
    paint();
  };

  const executePreview = async () => {
    if (stage.kind !== "preview" || stage.busy || !state.folder) return;
    const folder = state.folder;
    const s = stage;
    s.busy = true;
    s.error = null;
    paint();
    let commitId: string | null = null;
    try {
      if (state.uncommittedCount > 0) {
        if (!s.mark) throw new Error("stale");
        commitId = await backend.commit(folder, s.message.trim(), s.mark);
      }
      await backend.push(folder, s.targetBranch);
    } catch (error) {
      const why = String(error);
      s.busy = false;
      s.error = why === "stale"
        ? t("The files changed since you looked: reopen Commit, push & PR to review them.")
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

  function paint(): void {
    const why = gitShipDisabledReason(state);
    const trigger = el("button", {
      class: "btn secondary git-ship-trigger",
      text: t("Commit, push & PR…"),
      onclick: () => void openDialog(),
    }) as HTMLButtonElement;
    trigger.disabled = Boolean(why);
    if (why) trigger.title = why;
    const reason = why ? el("span", { class: "git-ship-why", text: why }) : null;
    const bar = el("div", { class: "git-ship-bar" }, trigger, reason);

    if (stage.kind === "closed") {
      element.replaceChildren(bar);
      return;
    }

    const dialog = el("div", { class: "git-ship-dialog" });
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-label", t("Commit, push & PR"));

    if (stage.kind === "form") {
      const s = stage;
      const prWhy = prStepDisabledReason(state);
      const msg = el("textarea", { class: "workspace-commit-message" }) as HTMLTextAreaElement;
      msg.rows = 2;
      msg.placeholder = t("Commit message");
      msg.value = s.message;
      msg.disabled = s.busy;
      msg.addEventListener("input", () => { s.message = msg.value; });

      const prCheck = document.createElement("input");
      prCheck.type = "checkbox";
      prCheck.checked = s.createPr && !prWhy;
      prCheck.disabled = s.busy || Boolean(prWhy) || !backend.proposePr;
      prCheck.addEventListener("change", () => { s.createPr = prCheck.checked; paint(); });

      const prTitle = el("input", { class: "field" }) as HTMLInputElement;
      prTitle.value = s.prTitle;
      prTitle.placeholder = t("Pull request title");
      prTitle.disabled = s.busy || !s.createPr || Boolean(prWhy);
      prTitle.addEventListener("input", () => { s.prTitle = prTitle.value; });

      const next = el("button", {
        class: "btn primary",
        text: s.busy ? t("Checking branch…") : t("Continue…"),
        onclick: advanceFromForm,
      }) as HTMLButtonElement;
      next.disabled = s.busy;
      const cancel = el("button", {
        class: "btn secondary",
        text: t("Cancel"),
        onclick: () => { stage = { kind: "closed" }; paint(); },
      });

      dialog.append(
        el("strong", { text: t("Commit, push & PR on {branch}", { branch: state.branch ?? "" }) }),
        state.uncommittedCount > 0
          ? el("div", {}, el("p", { class: "workspace-hint", text: t("{n} uncommitted files will be committed.", { n: state.uncommittedCount }) }), msg)
          : el("p", { class: "workspace-hint", text: t("Working tree is clean; {n} commit(s) ahead will be pushed.", { n: state.ahead }) }),
        el("label", { class: "forge-check" }, prCheck, el("span", { text: t("Also create a pull request") })),
        ...(prWhy ? [el("p", { class: "git-ship-why", text: prWhy })] : []),
        ...(s.createPr && !prWhy ? [prTitle] : []),
        ...(s.error ? [el("p", { class: "note error", text: s.error })] : []),
        el("div", { class: "git-ship-actions" }, next, cancel),
      );
    } else if (stage.kind === "guard") {
      const s = stage;
      const branchInput = el("input", { class: "field git-ship-branch-input" }) as HTMLInputElement;
      branchInput.value = s.newBranch;
      branchInput.placeholder = "feat/my-branch";
      branchInput.disabled = s.busy;
      branchInput.addEventListener("input", () => { s.newBranch = branchInput.value; });

      const createBtn = el("button", {
        class: "btn primary",
        text: s.busy ? t("Creating branch…") : t("Create a new branch…"),
        onclick: () => void createBranchAndPreview(),
      }) as HTMLButtonElement;
      createBtn.disabled = s.busy;

      const pushAnyway = el("button", {
        class: "btn danger",
        text: t("Push to {branch} anyway", { branch: s.branch }),
        onclick: pushDefaultAnyway,
      }) as HTMLButtonElement;
      pushAnyway.disabled = s.busy;

      const cancel = el("button", {
        class: "btn secondary",
        text: t("Cancel"),
        onclick: () => { stage = { kind: "closed" }; paint(); },
      });

      dialog.append(
        el(
          "div",
          { class: "git-ship-guard" },
          el("strong", { text: t("Default-branch push guard") }),
          el("p", {
            class: "workspace-hint",
            text: t("{branch} is the repository's default branch. Creating a new branch is recommended before pushing.", { branch: s.branch }),
          }),
          branchInput,
          s.error ? el("p", { class: "note error", text: s.error }) : null,
          el("div", { class: "git-ship-actions" }, createBtn, pushAnyway, cancel),
        ),
      );
    } else if (stage.kind === "preview") {
      const s = stage;
      const steps: string[] = [];
      if (state.uncommittedCount > 0) steps.push(t("Commit {n} files: {msg}", { n: state.uncommittedCount, msg: s.message.trim() }));
      steps.push(t("Push {branch} to origin", { branch: s.targetBranch }));
      if (s.createPr && state.githubRepo) {
        steps.push(t("Open pull request into {base}: {title}", { base: s.prBase, title: s.prTitle.trim() }));
      }
      const go = el("button", {
        class: "btn primary",
        text: s.busy ? t("Running…") : t("Confirm & run"),
        onclick: () => void executePreview(),
      }) as HTMLButtonElement;
      go.disabled = s.busy;
      const cancel = el("button", {
        class: "btn secondary",
        text: t("Cancel"),
        onclick: () => { stage = { kind: "closed" }; paint(); },
      }) as HTMLButtonElement;
      cancel.disabled = s.busy;
      dialog.append(
        el("strong", { text: t("Preview actions") }),
        el("ul", {}, ...steps.map((line) => el("li", { text: line }))),
        ...(s.error ? [el("p", { class: "note error", text: s.error })] : []),
        el("div", { class: "git-ship-actions" }, go, cancel),
      );
    } else {
      const s = stage;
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
      dialog.append(
        el("p", { class: "note ok", text: summary }),
        ...(s.prError ? [el("p", { class: "note error", text: t("Push succeeded, but PR creation failed: {error}", { error: s.prError }) })] : []),
        el("div", { class: "git-ship-actions" }, openBtn, buttonClose()),
      );
    }

    function buttonClose(): HTMLElement {
      return el("button", {
        class: "btn secondary",
        text: t("Done"),
        onclick: () => { stage = { kind: "closed" }; paint(); },
      });
    }

    element.replaceChildren(bar, dialog);
  }

  paint();
  return {
    element,
    update: (next) => {
      state = next;
      if (stage.kind !== "closed" && !next.folder) stage = { kind: "closed" };
      paint();
    },
    open: () => void openDialog(),
    relabel: paint,
  };
}
