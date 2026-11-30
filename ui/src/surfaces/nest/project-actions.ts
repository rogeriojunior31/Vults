// A project's actions (section 4, step 7): a name and a shell line the user keeps per folder,
// edited in the side panel's Project tab and offered in the Chat's workspace bar. Every run is a
// click on a confirmation that shows the line; the app then opens a terminal in the folder with
// it, so nothing runs hidden inside Vults.
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { icon, type IconName } from "../../island/icons";

export type ProjectAction = { name: string; command: string; icon?: string | null };

export type ProjectActionsBackend = {
  read: (folder: string) => Promise<ProjectAction[]>;
  write: (folder: string, actions: ProjectAction[]) => Promise<void>;
  /** Opens a terminal in `folder` running the action, if it still runs `command`. */
  run: (folder: string, name: string, command: string) => Promise<void>;
  /** What the repository's `.vults/actions.json` proposes; null with no file. Read only. */
  proposed?: (folder: string) => Promise<ProjectAction[] | null>;
};

/** What accepting a repository's proposal would change in the user's own actions: the ones it
 *  adds and the ones whose command it changes. The user's other actions stay as they are. */
export type ActionsDiff = { added: ProjectAction[]; changed: { was: ProjectAction; now: ProjectAction }[] };
export function actionsDiff(mine: ProjectAction[], theirs: ProjectAction[]): ActionsDiff {
  const diff: ActionsDiff = { added: [], changed: [] };
  for (const now of theirs) {
    const was = mine.find(a => a.name.toLowerCase() === now.name.toLowerCase());
    if (!was) diff.added.push(now);
    else if (was.command !== now.command) diff.changed.push({ was, now });
  }
  return diff;
}
/** The user's actions with a proposal accepted: changed ones in place, new ones after. */
export function acceptDiff(mine: ProjectAction[], diff: ActionsDiff): ProjectAction[] {
  const next = mine.map(a => {
    const c = diff.changed.find(x => x.was === a);
    return c ? { ...a, command: c.now.command, icon: c.now.icon ?? a.icon } : a;
  });
  return [...next, ...diff.added.map(a => ({ ...a, icon: actionIcon(a) }))];
}
/** Proposals the user dismissed, per folder: the same proposal stays quiet, a new one asks again. */
const DISMISSED = "vults.actions.dismissed";
const dismissed = (): Record<string, string> => {
  try { return JSON.parse(localStorage.getItem(DISMISSED) ?? "{}") as Record<string, string>; } catch { return {}; }
};
const print = (d: ActionsDiff) => JSON.stringify([d.added.map(a => [a.name, a.command]), d.changed.map(c => [c.now.name, c.now.command])]);

/** As the app keeps them, at most. */
export const ACTIONS_MAX = 12;
export const NAME_MAX = 40;
export const COMMAND_MAX = 1000;
// The app's own reasons (app/src/settings.rs, crates/platform/src/terminal.rs), known so they
// read in the user's language.
export const ACTIONS_SAID = [
  tk("Keep at most 12 actions."),
  tk("Keep each action's name under 40 characters."),
  tk("Keep each command under 1,000 characters."),
  tk("That icon is not known."),
  tk("That action is gone."),
  tk("The action changed since it was shown. Look at it again."),
  tk("Nothing to run."),
  tk("The project folder is not there."),
  tk("No terminal could be opened. Run the command in your own terminal."),
];

/** How many actions the bar shows as buttons before the rest go in a menu. */
const BAR_BUTTONS = 3;

/** The icons an action can carry, with the words a screen reader says for each. */
const ICONS: [IconName, () => string][] = [
  ["terminal", () => t("Terminal")],
  ["play", () => t("Start")],
  ["zap", () => t("Lightning")],
  ["flask", () => t("Test")],
  ["retry", () => t("Again")],
  ["search", () => t("Search")],
  ["file", () => t("File")],
  ["folder", () => t("Folder")],
  ["branch", () => t("Branch")],
  ["gear", () => t("Gear")],
];

export const actionIcon = (a: ProjectAction): IconName =>
  ICONS.find(([name]) => name === a.icon)?.[0] ?? "terminal";

const leaf = (path: string) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path;

/** What a draft lacks before it can be kept, or null. */
export function draftProblem(list: ProjectAction[], draft: ProjectAction, editing: number | null): string | null {
  const name = draft.name.trim(), command = draft.command.trim();
  if (!name || !command) return t("Each action needs a name and a command.");
  if (/[\u0000-\u001f\u007f]/.test(name + command)) return t("An action is one line, with no control characters.");
  if (list.some((a, i) => i !== editing && a.name.toLowerCase() === name.toLowerCase())) return t("Two actions have the same name.");
  return null;
}

/** The confirmation every run goes through: the line, the folder, then *Run in a terminal*. */
export function confirmRun(backend: ProjectActionsBackend, folder: string, action: ProjectAction, close: (said?: string) => void): HTMLElement {
  const say = el("p", { class: "action-run-note" });
  say.setAttribute("role", "status");
  const go = el("button", { class: "btn primary", text: t("Run in a terminal") }) as HTMLButtonElement;
  const cancel = el("button", { class: "btn secondary", text: t("Cancel"), onclick: () => close() }) as HTMLButtonElement;
  go.addEventListener("click", () => {
    go.disabled = true; cancel.disabled = true;
    say.textContent = "";
    backend.run(folder, action.name, action.command).then(
      () => close(t("{name} opened in a terminal.", { name: action.name })),
      error => { go.disabled = false; cancel.disabled = false; say.textContent = t("Could not run it: {error}", { error: t(String(error)) }); },
    );
  });
  const box = el("div", { class: "action-run" },
    el("p", { class: "action-run-head", text: t("Run {name} in a terminal in {folder}?", { name: action.name, folder: leaf(folder) }) }),
    el("pre", { class: "action-run-line", text: action.command }),
    el("div", { class: "action-run-row" }, go, cancel),
    say);
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", t("Run {name}", { name: action.name }));
  box.title = folder;
  return box;
}

/** The Project tab's list of actions, with add, edit, remove and run. */
export function createActionsEditor(backend: ProjectActionsBackend, saved: (folder: string) => void): {
  element: HTMLElement;
  load: (folder: string | null) => void;
  /** The language changed: labels only, drafts kept. */
  relabel: () => void;
} {
  const element = el("div", { class: "project-actions" });
  let folder: string | null = null;
  let list: ProjectAction[] | null = null;
  let failed = false;
  let asked = 0;
  /** The row being edited (`list.length` for a new one), with its draft; it survives repaints. */
  let editing: { index: number; draft: ProjectAction; problem: string | null } | null = null;
  let running: number | null = null;
  let busy = false;
  let said = "";
  /** The repository's own actions file: what it proposes, or that it could not be read. */
  let theirs: ProjectAction[] | "invalid" | null = null;

  /** The repository's proposal as a diff: nothing of it is kept or run before Accept. */
  const proposal = (): HTMLElement | null => {
    if (!folder || !list || theirs === null) return null;
    if (theirs === "invalid") {
      return el("p", { class: "workspace-hint action-proposal-bad", text: t("This repository's actions file (.vults/actions.json) is not valid, so nothing is proposed from it.") });
    }
    const diff = actionsDiff(list, theirs);
    if (!diff.added.length && !diff.changed.length) return null;
    const at = folder, mark = print(diff);
    if (dismissed()[at] === mark) return null;
    const items = [
      ...diff.added.map(a => el("li", { class: "action-diff add" },
        el("strong", { text: t("New: {name}", { name: a.name }) }), el("code", { class: "d-add", text: a.command }))),
      ...diff.changed.map(c => el("li", { class: "action-diff change" },
        el("strong", { text: t("Changes: {name}", { name: c.now.name }) }),
        el("code", { class: "d-del", text: c.was.command }), el("code", { class: "d-add", text: c.now.command }))),
    ];
    const accept = el("button", { class: "btn primary", text: t("Accept"), onclick: () => {
      void write(acceptDiff(list ?? [], diff), t("Accepted the repository's actions."));
    } }) as HTMLButtonElement;
    accept.disabled = busy || editing !== null;
    const later = el("button", { class: "btn secondary", text: t("Not now"), onclick: () => {
      try { localStorage.setItem(DISMISSED, JSON.stringify({ ...dismissed(), [at]: mark })); } catch { /* Asked again next time. */ }
      paint();
    } });
    const box = el("section", { class: "action-proposal" },
      el("p", { class: "workspace-notes-head" }, el("strong", { text: t("This repository proposes actions") })),
      el("p", { class: "workspace-hint", text: t("From .vults/actions.json. Nothing is saved or run until you accept, and each action still runs only when you click it.") }),
      el("ul", { class: "action-diffs" }, ...items),
      el("div", { class: "action-form-row" }, accept, later));
    box.setAttribute("aria-label", t("This repository proposes actions"));
    return box;
  };

  const write = async (next: ProjectAction[], done: string) => {
    if (!folder || busy) return false;
    const at = folder;
    busy = true; said = ""; paint();
    try {
      await backend.write(at, next);
      if (folder === at) { list = next; said = done; }
      saved(at);
      return true;
    } catch (error) {
      if (folder === at) said = t("Could not save: {error}", { error: t(String(error)) });
      return false;
    } finally {
      busy = false; paint();
    }
  };

  const form = (): HTMLElement => {
    const e = editing!;
    const name = el("input", { class: "action-name" }) as HTMLInputElement;
    name.value = e.draft.name; name.maxLength = NAME_MAX;
    name.placeholder = t("Name, such as Test");
    name.setAttribute("aria-label", t("Action name"));
    name.addEventListener("input", () => { e.draft.name = name.value; });
    const command = el("input", { class: "action-command" }) as HTMLInputElement;
    command.value = e.draft.command; command.maxLength = COMMAND_MAX;
    command.placeholder = t("Command, such as npm test");
    command.setAttribute("aria-label", t("Command"));
    command.addEventListener("input", () => { e.draft.command = command.value; });
    const icons = el("div", { class: "action-icons" }, ...ICONS.map(([id, label]) => {
      const on = actionIcon(e.draft) === id;
      const b = el("button", { class: `chat-ico${on ? " on" : ""}`, onclick: () => { e.draft.icon = id; paint(); } }, icon(id, 14, 1.8));
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", label());
      b.title = label();
      return b;
    }));
    icons.setAttribute("role", "group");
    icons.setAttribute("aria-label", t("Icon"));
    const keep = el("button", { class: "btn primary", text: busy ? t("Saving…") : t("Save"), onclick: () => {
      const current = list ?? [];
      const problem = draftProblem(current, e.draft, e.index < current.length ? e.index : null);
      if (problem) { e.problem = problem; paint(); return; }
      const action: ProjectAction = { name: e.draft.name.trim(), command: e.draft.command.trim(), icon: actionIcon(e.draft) };
      const next = current.slice();
      next.splice(e.index, e.index < current.length ? 1 : 0, action);
      void write(next, t("Saved.")).then(ok => { if (ok) { editing = null; paint(); } });
    } }) as HTMLButtonElement;
    keep.disabled = busy;
    const cancel = el("button", { class: "btn secondary", text: t("Cancel"), onclick: () => { editing = null; paint(); } });
    const problem = el("p", { class: "action-problem", text: e.problem ?? "" });
    problem.setAttribute("role", "alert");
    return el("div", { class: "action-form" }, name, command, icons, el("div", { class: "action-form-row" }, keep, cancel), problem);
  };

  const row = (a: ProjectAction, i: number): HTMLElement => {
    if (editing?.index === i) return form();
    const run = el("button", { class: "btn secondary", text: t("Run…"), onclick: () => { running = running === i ? null : i; said = ""; paint(); } });
    run.setAttribute("aria-label", t("Run {name}", { name: a.name }));
    const edit = el("button", { class: "chat-ico", onclick: () => { editing = { index: i, draft: { ...a }, problem: null }; running = null; paint(); } }, icon("pencil", 13, 1.8));
    edit.setAttribute("aria-label", t("Edit {name}", { name: a.name }));
    edit.title = t("Edit");
    const remove = el("button", { class: "chat-ico", onclick: () => {
      running = null;
      void write((list ?? []).filter((_, n) => n !== i), t("Removed {name}.", { name: a.name }));
    } }, icon("trash", 13, 1.8)) as HTMLButtonElement;
    remove.setAttribute("aria-label", t("Remove {name}", { name: a.name }));
    remove.title = t("Remove");
    remove.disabled = busy;
    const head = el("div", { class: "action-row" },
      icon(actionIcon(a), 14, 1.8),
      el("div", { class: "action-text" }, el("strong", { text: a.name }), el("code", { text: a.command })),
      run, edit, remove);
    if (running !== i || !folder) return head;
    return el("div", { class: "action-item" }, head, confirmRun(backend, folder, a, note => { running = null; said = note ?? ""; paint(); }));
  };

  function paint(): void {
    if (!folder) { element.replaceChildren(); return; }
    const head = el("p", { class: "workspace-notes-head" }, el("strong", { text: t("Project actions") }));
    const hint = el("p", { class: "workspace-hint", text: t("Each one runs only when you click it, in a terminal opened in this folder, after you see its command.") });
    const note = el("p", { class: "workspace-notes-note", text: said });
    note.setAttribute("role", "status");
    if (failed) {
      element.replaceChildren(head, el("p", { class: "workspace-empty", text: t("The actions could not be read.") }),
        el("button", { class: "btn", text: t("Try again"), onclick: () => { const f = folder; folder = null; load(f); } }));
      return;
    }
    if (!list) { element.replaceChildren(head, el("p", { class: "workspace-empty", text: t("Reading…") })); return; }
    const rows = list.map(row);
    if (editing && editing.index >= list.length) rows.push(form());
    const add = el("button", { class: "btn secondary", text: t("Add an action"), onclick: () => {
      editing = { index: list!.length, draft: { name: "", command: "", icon: "terminal" }, problem: null };
      running = null; said = ""; paint();
    } }) as HTMLButtonElement;
    add.disabled = busy || list.length >= ACTIONS_MAX || editing !== null;
    if (list.length >= ACTIONS_MAX) add.title = t("A project keeps at most {n} actions.", { n: ACTIONS_MAX });
    const proposed = proposal();
    element.replaceChildren(head, hint, ...(proposed ? [proposed] : []),
      ...(rows.length ? rows : [el("p", { class: "workspace-empty", text: t("No actions yet. Add one for what you run often here, such as the tests or the dev server.") })]),
      add, note);
  }

  function load(next: string | null): void {
    if (next === folder) return;
    folder = next; list = null; failed = false; editing = null; running = null; said = ""; theirs = null;
    const mine = ++asked;
    paint();
    if (!next) return;
    backend.proposed?.(next).then(
      got => { if (mine === asked) { theirs = got; paint(); } },
      () => { if (mine === asked) { theirs = "invalid"; paint(); } },
    );
    backend.read(next).then(
      got => { if (mine === asked) { list = got; paint(); } },
      () => { if (mine === asked) { failed = true; paint(); } },
    );
  }

  return { element, load, relabel: paint };
}

/** The Chat bar's quick buttons for the conversation folder's actions, the rest in a menu. */
export function createActionBar(backend: ProjectActionsBackend): {
  element: HTMLElement;
  /** Reads the folder's actions when it changed, or always when forced (after an edit). */
  refresh: (folder: string | null, force?: boolean) => void;
  has: () => boolean;
  /** Told when the buttons appear or go, so the bar shows even outside a repository. */
  listen: (fn: () => void) => void;
} {
  const element = el("span", { class: "workspace-actions-bar" });
  element.setAttribute("role", "group");
  let folder: string | null = null;
  let list: ProjectAction[] = [];
  let asked = 0;
  /** The open popover: the menu of the rest, or one action's confirmation. */
  let open: { kind: "menu" } | { kind: "run"; index: number } | null = null;
  let said = "";
  let changed = () => {};

  const close = (focus: boolean) => {
    if (!open) return;
    open = null; paint();
    if (focus) element.querySelector<HTMLButtonElement>(".workspace-action")?.focus();
  };
  document.addEventListener("mousedown", e => { if (open && !element.contains(e.target as Node)) close(false); });
  element.addEventListener("keydown", e => { if (e.key === "Escape" && open) { e.stopPropagation(); close(true); } });

  const button = (a: ProjectAction, i: number) => {
    const on = open?.kind === "run" && open.index === i;
    const b = el("button", { class: `workspace-action${on ? " on" : ""}`, onclick: () => {
      said = ""; open = on ? null : { kind: "run", index: i }; paint();
    } }, icon(actionIcon(a), 13, 1.8), el("span", { text: a.name }));
    // A narrow bar hides the label: the name stays the button's, the command its tooltip.
    b.setAttribute("aria-label", a.name);
    b.title = `${a.name}: ${a.command}`;
    b.setAttribute("aria-haspopup", "dialog");
    b.setAttribute("aria-expanded", String(on));
    return b;
  };

  function paint(): void {
    element.setAttribute("aria-label", t("Project actions"));
    // One or two keep their names on a narrow bar; more show icons only.
    element.classList.toggle("few", list.length <= 2);
    const shown = list.length > BAR_BUTTONS ? list.slice(0, BAR_BUTTONS) : list;
    const rest = list.slice(shown.length);
    const parts: HTMLElement[] = shown.map(button);
    if (rest.length) {
      const more = el("button", { class: `workspace-action workspace-action-more${open?.kind === "menu" ? " on" : ""}`, onclick: () => {
        said = ""; open = open?.kind === "menu" ? null : { kind: "menu" }; paint();
      } }, el("span", { text: t("+{n} more", { n: rest.length }) }), icon("chevronDown", 11, 2));
      more.setAttribute("aria-haspopup", "menu");
      more.setAttribute("aria-expanded", String(open?.kind === "menu"));
      parts.push(more);
    }
    if (open?.kind === "menu") {
      const pop = el("div", { class: "workspace-pop" }, ...rest.map((a, n) => {
        const item = el("button", { class: "workspace-file", onclick: () => { open = { kind: "run", index: shown.length + n }; paint(); } },
          icon(actionIcon(a), 13, 1.8), el("span", { text: a.name }));
        item.setAttribute("role", "menuitem");
        item.title = a.command;
        return item;
      }));
      pop.setAttribute("role", "menu");
      pop.setAttribute("aria-label", t("More actions"));
      parts.push(pop);
    }
    if (open?.kind === "run" && folder && list[open.index]) {
      const pop = el("div", { class: "workspace-pop" }, confirmRun(backend, folder, list[open.index], note => { open = null; said = note ?? ""; paint(); }));
      pop.setAttribute("role", "dialog");
      pop.setAttribute("aria-label", t("Run {name}", { name: list[open.index].name }));
      parts.push(pop);
    }
    if (said) {
      const note = el("span", { class: "workspace-action-said", text: said });
      note.setAttribute("role", "status");
      parts.push(note);
    }
    element.hidden = !list.length;
    element.replaceChildren(...parts);
  }

  const refresh = (next: string | null, force = false) => {
    if (!force && next === folder) return;
    if (next !== folder) { open = null; said = ""; }
    folder = next;
    const mine = ++asked;
    const before = list.length > 0;
    const set = (got: ProjectAction[]) => {
      if (mine !== asked) return;
      list = got;
      if (open?.kind === "run" && !list[open.index]) open = null;
      paint();
      if (before !== list.length > 0) changed();
    };
    if (!next) { set([]); return; }
    // A folder whose actions cannot be read shows none: the Project tab says why.
    backend.read(next).then(set, () => set([]));
  };

  paint();
  return { element, refresh, has: () => list.length > 0, listen: fn => { changed = fn; } };
}
