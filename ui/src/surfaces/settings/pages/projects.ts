import { Bridge, type ProjectPrefs } from "../../../bridge";
import { SPECIES } from "../../../character/flock";
import { el } from "../../../dom";
import { t } from "../../../i18n";
import { button, confirmed, toggle } from "../pieces";
import type { SettingsPageContext } from "./context";
import { dropdown, readState } from "./controls";
import { emptyState } from "../empty-perch";
import { createDefaultsEditor } from "../../nest/project-defaults";

/** Each project's conversation defaults, the Room's editor: kept across repaints so a half-typed
 *  model or an open fold is never lost. */
const defaultsEditors = new Map<string, ReturnType<typeof createDefaultsEditor>>();
const openDefaults = new Set<string>();
/** The chat's project roots (not archived), read once: a project you only talk in is listed too. */
let chatRoots: string[] | null = null;
let chatRootsAsked = false;

/** A folder chosen here: listed with its conversation defaults open, until it has a record. */
function addProjectButton(ctx: SettingsPageContext): HTMLElement {
  return button(t("Add a project folder"), () => {
    void Bridge.chatPickFolder(t("Choose a project folder")).then((folder) => {
      if (!folder) return;
      chatRoots = [...new Set([...(chatRoots ?? []), folder])];
      openDefaults.add(folder);
      ctx.render();
    }, () => {});
  });
}

/** How a new conversation in this folder starts (engine, model, effort, title), as the Room's
 *  Project tab edits it. A distro's folder keeps its own in its distro. */
function conversationDefaults(cwd: string): HTMLElement {
  let editor = defaultsEditors.get(cwd);
  if (!editor) {
    editor = createDefaultsEditor({ read: Bridge.chatProjectDefaults, write: Bridge.setChatProjectDefaults });
    editor.load(cwd);
    defaultsEditors.set(cwd, editor);
  }
  const fold = el("details", { class: "row-more project-defaults" }, el("summary", { text: t("Conversations in this project") }), editor.element);
  fold.open = openDefaults.has(cwd);
  fold.addEventListener("toggle", () => (fold.open ? openDefaults.add(cwd) : openDefaults.delete(cwd)));
  return fold;
}

/** Mute, pin and hide, per project folder: set from a session's quick actions on the island. */
export function projectsPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  const name = (cwd: string) => cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd;
  const known = state.projects ?? {};
  if (!chatRootsAsked) {
    chatRootsAsked = true;
    void Bridge.chatProjects().then(
      (list) => {
        chatRoots = Array.isArray(list) ? list.filter((r) => !r.archived).map((r) => r.root) : [];
        ctx.render();
      },
      () => (chatRoots = []),
    );
  }
  // The island's choices and the chat's projects, one row per folder.
  const folders = [...new Set([...Object.keys(known), ...(chatRoots ?? [])])].sort((a, b) => name(a).localeCompare(name(b)));
  // This computer's projects, then each other machine's, each row naming its machine.
  const entries: { machine: string | null; distro: string | null; cwd: string; prefs: ProjectPrefs }[] = [
    ...folders.map((cwd) => ({ machine: null, distro: null, cwd, prefs: known[cwd] ?? {} })),
    ...state.machineProjects.map((p) => ({ machine: p.machine, distro: p.name, cwd: p.cwd, prefs: p.prefs })),
  ];
  const set = (cwd: string, change: ProjectPrefs, machine: string | null, prefs: ProjectPrefs) => async (on: boolean) => {
    const next = { ...prefs, ...Object.fromEntries(Object.keys(change).map((k) => [k, on])) };
    await Bridge.projectSet(cwd, next, machine);
    await ctx.refreshProjects();
  };
  const choice = (label: string, on: boolean, change: (on: boolean) => Promise<void>) =>
    el("label", { class: "project-choice" }, toggle(on, change), el("span", { text: label }));
  return [
    el("h1", { text: t("Projects") }),
    el("p", {
      class: "lede",
      text: t("Everything a project folder has: how its sessions show on the island, and how a new conversation in it starts."),
    }),
    ...(entries.length ? [el("div", { class: "actions" }, addProjectButton(ctx))] : []),
    ...(entries.length
      ? [
          el(
            "details",
            { class: "row-more" },
            el("summary", { text: t("What each choice does") }),
            el("p", { text: t("Muted: no sounds or notifications, except on cards. Pinned: shown first. Hidden: off the island, except its cards. Bird: one species for all its sessions, or Automatic.") }),
          ),
        ]
      : []),
    ...(state.projectsFailed
      ? [readState(true, "", t("Could not show your project choices, but they still apply."), () => void ctx.refreshProjects())]
      : []),
    ...(state.projectsNote ? [el("p", { class: "note error", text: state.projectsNote })] : []),
    ...(!state.projects
      ? state.projectsFailed
        ? []
        : [readState(false, t("Reading your project choices…"), "", () => {})]
      : [
          entries.length
            ? el(
                "section",
                { class: "card rows" },
                ...entries.map(({ machine, distro, cwd, prefs: p }) =>
                  el(
                    "div",
                    { class: "row" },
                    el(
                      "div",
                      { class: "row-text" },
                      el("div", { class: "row-title", text: name(cwd) }),
                      el("div", { class: "row-about", text: cwd }),
                      // A folder of a distro's own: the same name on this computer is another project.
                      distro ? el("div", { class: "row-about", text: t("In the WSL distro {name}.", { name: distro }) }) : conversationDefaults(cwd),
                    ),
                    el(
                      "div",
                      { class: "project-choices" },
                      choice(t("Muted"), !!p.mute, set(cwd, { mute: true }, machine, p)),
                      choice(t("Pinned"), !!p.pin, set(cwd, { pin: true }, machine, p)),
                      choice(t("Hidden"), !!p.hide, set(cwd, { hide: true }, machine, p)),
                      dropdown(
                        [
                          { value: null as string | null, label: t("Automatic bird") },
                          // The king vulture is a role, never a project's breed.
                          ...SPECIES.filter((x) => x.id !== "papa").map((x) => ({ value: x.id as string | null, label: x.name })),
                        ],
                        p.species ?? null,
                        async (species) => {
                          await Bridge.projectSet(cwd, { ...p, species: species ?? undefined }, machine);
                          await ctx.refreshProjects();
                        },
                      ),
                      confirmed(t("Forget"), t("This project's choices are cleared."), t("Forget project"), () =>
                        Bridge.projectSet(cwd, {}, machine).then(
                          () => {
                            state.projectsNote = null;
                            return ctx.refreshProjects();
                          },
                          () => {
                            state.projectsNote = t("Could not forget the project. Its choices still apply.");
                            ctx.render();
                          },
                        ),
                      ),
                    ),
                  ),
                ),
              )
            : emptyState(
                "projects",
                t("No project yet."),
                t("Add a folder to choose how a new conversation in it starts, or set how its sessions show from a session's menu."),
                addProjectButton(ctx),
                // The choices are made where the sessions are: one click there, not a trip to find it.
                button(t("Open the session list"), () => void Bridge.openNest("flock")),
              ),
        ]),
  ];
}
