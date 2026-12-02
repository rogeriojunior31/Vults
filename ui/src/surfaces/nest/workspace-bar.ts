// The chat's workspace bar (W1, W2): the repository the conversation's folder is in, its branch, and
// whether that folder is a worktree; the branch chip lists the repository's worktrees with their
// changes and *Chat here*. It reads only; *New worktree…* hands over to the chat, which says where
// one would go and makes it on a click (section 4, step 8). The folder's project actions sit at its
// end, each run only after its confirmation (step 7).
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";
import { brandMark } from "../../brands";
import { distroFailure } from "../../machine-errors";

/** `ahead`: commits on the branch its upstream lacks; null with no upstream. */
export type Workspace = { name: string; github: string | null; branch: string | null; worktree: boolean; root: string; ahead?: number | null; /** The WSL distro the folder is in; none on this computer. */ distro?: string | null };
export type WorktreeRow = { path: string; branch: string | null; current: boolean; changes: number | null };

export type WorkspaceBarBackend = {
  read: (folder: string | null) => Promise<Workspace | null>;
  worktrees: (folder: string | null) => Promise<WorktreeRow[]>;
};

/** How long a read stays fresh: the agent may switch branches while it works. */
const FRESH_MS = 5000;

/** The last folder of a path, as the list names a worktree beside its branch. */
const leaf = (path: string) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path;

export function createWorkspaceBar(backend: WorkspaceBarBackend, opts: {
  folder: () => string | null;
  chatHere: (path: string) => void;
  /** *New worktree…*: the chat shows where it would go, and makes it on a click. */
  newWorktree?: () => void;
  /** *Open in* (W3), after the branch chip. */
  openIn?: HTMLElement;
  /** The folder's project actions as quick buttons (section 4, step 7); they show even outside a repository. */
  actions?: ReturnType<typeof import("./project-actions").createActionBar>;
  /** GitHub for this branch (W4, W5), told each read. */
  forge?: { element: HTMLElement; update: (w: Workspace | null) => void };
}): { element: HTMLElement; refresh: (force?: boolean) => void; relabel: () => void; github: () => boolean } {
  const element = el("div", { class: "workspace-bar" });
  element.hidden = true;
  let folder: string | null = null;
  let at = 0;
  let asked = 0;
  let shown: Workspace | null = null;
  let open = false;
  let rows: WorktreeRow[] | null = null;
  let failed = false;
  let listAsked = 0;
  /** Why a folder inside a WSL distro could not be read (the distro is off, older, silent). */
  let unreachable: string | null = null;

  const close = (focus: boolean) => {
    if (!open) return;
    open = false;
    paint();
    if (focus) element.querySelector<HTMLButtonElement>(".workspace-branch")?.focus();
  };
  const outside = (e: MouseEvent) => { if (open && !element.contains(e.target as Node)) close(false); };
  document.addEventListener("mousedown", outside);
  element.addEventListener("keydown", e => { if (e.key === "Escape" && open) { e.stopPropagation(); close(true); } });

  const loadList = () => {
    const mine = ++listAsked;
    rows = null; failed = false;
    paint();
    backend.worktrees(folder).then(list => {
      if (mine !== listAsked) return;
      rows = list; paint();
    }, () => { if (mine === listAsked) { failed = true; paint(); } });
  };

  const changesText = (r: WorktreeRow) =>
    r.changes === null ? "" : r.changes === 0 ? t("No changes")
      : r.changes === 1 ? t("1 change") : t("{n} changes", { n: r.changes });

  const list = (): HTMLElement => {
    const pop = el("div", { class: "workspace-pop" });
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", t("Worktrees"));
    const head = el("p", { class: "workspace-pop-head", text: t("Worktrees of {repo}", { repo: shown?.name ?? "" }) });
    if (failed) {
      pop.append(head, el("p", { class: "workspace-empty", text: t("The worktrees could not be read.") }),
        el("button", { class: "btn", text: t("Try again"), onclick: loadList }));
      return pop;
    }
    if (!rows) { pop.append(head, el("p", { class: "workspace-empty", text: t("Reading the worktrees…") })); return pop; }
    pop.append(head, ...rows.map(r => {
      const here = r.current
        ? el("span", { class: "workspace-here", text: t("This conversation") })
        : el("button", { class: "btn secondary", text: t("Chat here"), onclick: () => { close(false); opts.chatHere(r.path); } });
      if (!r.current) here.setAttribute("aria-label", t("Chat in {folder}", { folder: r.path }));
      return el("div", { class: `workspace-tree${r.current ? " on" : ""}` },
        icon("branch", 13, 1.8),
        el("div", { class: "workspace-tree-text" },
          el("strong", { text: r.branch ?? t("Detached HEAD") }),
          el("span", { text: [leaf(r.path), changesText(r)].filter(Boolean).join(" · ") })),
        here);
    }));
    if (opts.newWorktree) {
      const make = el("button", { class: "btn secondary workspace-new", text: t("New worktree…"), onclick: () => { close(false); opts.newWorktree!(); } });
      make.title = t("Start a conversation in a new worktree of this repository, on a branch of its own.");
      pop.append(make);
    }
    return pop;
  };

  function paint(): void {
    if (!shown) {
      const actions = opts.actions?.has() ? opts.actions.element : null;
      // A distro's folder that could not be read says why, where its repository would show.
      const why = unreachable ? el("span", { class: "workspace-note", text: unreachable }) : null;
      if (why) why.setAttribute("role", "status");
      element.hidden = !actions && !why;
      element.replaceChildren(...(why ? [why] : []), ...(actions ? [actions] : []));
      return;
    }
    element.hidden = false;
    const repo = el("span", { class: "workspace-repo" },
      shown.github ? brandMark("github", "GitHub", 13) : icon("folder", 13, 1.8),
      el("span", { text: shown.name }));
    repo.title = shown.root;
    // Where its git runs: the distro's name, as a session's card shows it.
    const distro = shown.distro ? el("span", { class: "machine workspace-distro", text: shown.distro }) : null;
    if (distro) distro.title = t("This folder is in the WSL distro {name}: its git and the chat's agents run there.", { name: shown.distro! });
    const chip = el("button", { class: `workspace-branch${open ? " on" : ""}`, onclick: () => {
      open = !open;
      if (open) loadList(); else paint();
    } },
      icon("branch", 13, 1.8),
      el("span", { class: "workspace-branch-name", text: shown.branch ?? t("Detached HEAD") }),
      shown.worktree ? el("span", { class: "workspace-wt", text: t("worktree") }) : null,
      icon("chevronDown", 11, 2));
    // A narrow bar shows the chip as its icon: the branch stays its name.
    chip.setAttribute("aria-label", shown.worktree
      ? t("Branch {branch}, in a worktree", { branch: shown.branch ?? t("Detached HEAD") })
      : t("Branch {branch}", { branch: shown.branch ?? t("Detached HEAD") }));
    chip.setAttribute("aria-expanded", String(open));
    chip.setAttribute("aria-haspopup", "dialog");
    chip.title = shown.worktree ? t("This folder is a worktree. Show the repository's worktrees.") : t("Show the repository's worktrees.");
    element.replaceChildren(repo, ...(distro ? [distro] : []), el("span", { class: "workspace-sep", text: "·" }), chip, ...(open ? [list()] : []), ...(opts.openIn ? [opts.openIn] : []), ...(opts.forge ? [opts.forge.element] : []), ...(opts.actions ? [opts.actions.element] : []));
  }

  /** Reads the folder's repository again when the folder changed or the last read is old. */
  const refresh = (force = false) => {
    const now = opts.folder();
    if (!force && now === folder && Date.now() - at < FRESH_MS) return;
    if (now !== folder) { open = false; rows = null; }
    folder = now;
    at = Date.now();
    opts.actions?.refresh(now, force);
    const mine = ++asked;
    if (!now) { shown = null; unreachable = null; opts.forge?.update(null); paint(); return; }
    backend.read(now).then(w => {
      if (mine !== asked) return;
      shown = w; unreachable = null; opts.forge?.update(w); paint();
    }, (error) => { if (mine === asked) { shown = null; unreachable = distroFailure(error); opts.forge?.update(null); paint(); } });
  };

  opts.actions?.listen(paint);
  return { element, refresh, relabel: paint, github: () => !!shown?.github };
}
