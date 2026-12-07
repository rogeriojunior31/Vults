// Saved conversations share the chat's existing selection and draft owners.
import type { ConversationView } from "../../bridge";
import { el } from "../../dom";
import { locale, t } from "../../i18n";
import { viewState } from "./view-state";
import { day } from "../../day";
import { icon } from "../../island/icons";
import { failure } from "../../errors";
import { scheduledBadge } from "../../chat/scheduled-mark";

export interface RecentActions {
  list: () => Promise<ConversationView[]>;
  open: (id: number) => void;
  fresh: () => void;
  /** A new conversation in a project's folder (section 4): its group's own button. */
  freshIn?: (folder: string) => void;
  /** A turn runs: opening or starting one waits for it to end. */
  busy: () => boolean;
  close?: () => void;
  /** Each row's menu (T2): rename, delete after a confirmation, pin, archive. */
  rename?: (id: number, title: string) => Promise<boolean>;
  remove?: (id: number) => Promise<boolean>;
  /** Removes a worktree Vults made for a conversation (section 4, step 8), offered when it goes. */
  removeWorktree?: (path: string) => Promise<void>;
  mark?: (id: number, change: { pinned?: boolean; archived?: boolean }) => Promise<void>;
  /** Projects pinned or archived in *By project* (section 4, steps 1 and 3), by root folder. */
  projects?: {
    read: () => Promise<{ root: string; pinned: boolean; archived: boolean; title?: string }[]>;
    mark: (root: string, change: { pinned?: boolean; archived?: boolean }) => Promise<void>;
  };
  /** *Name again* (T3): a model names it; the new title, or why not. */
  retitle?: (id: number) => Promise<string>;
  /** *Continue in a new conversation* (section 4, step 5), on the current conversation's menu. */
  continueNew?: { can: () => boolean; run: () => void };
  /** What was said in every conversation (T5): ids with a line around the match. */
  searchText?: (query: string) => Promise<{ id: number; excerpt: string }[]>;
}

/** The engines a title by a model is asked of (app/src/titles.rs): the one each talks to. */
const NAMED_BY_A_MODEL = new Set(["claude", "codex", "api"]);

/** Keep the initial list short; filtering searches every loaded conversation. */
const SHOWN = 30;
/** Per project, the conversations shown before *Show more*. */
const PER_PROJECT = 5;
const QUERY = "vults.recent-query";
/** By day or by project, as the user last chose. */
const GROUPING = "vults.recent-grouping";

let shown: [unknown, number | undefined] | null = null;
/** Another conversation is shown (or another recipient's): Recent and the title follow at once.
 *  Otherwise they wait a moment, so a reply streaming in does not repaint the list on every word. */
export function shownMoved(panel: unknown, generation: number | undefined): boolean {
  const moved = !shown || shown[0] !== panel || shown[1] !== generation;
  shown = [panel, generation];
  return moved;
}

export function createRecent(on: RecentActions): { element: HTMLElement; refresh: () => void; clear: () => void } {
  const back = on.close ? el("button", { class: "nest-recent-back", onclick: on.close }) : null;
  const fresh = el("button", { class: "outline nest-new-chat", onclick: () => { if (!on.busy()) on.fresh(); } });
  const busyNotice = el("p", { class: "nest-recent-busy" });
  busyNotice.setAttribute("role", "status");
  busyNotice.hidden = true;
  const search = el("input", { class: "nest-recent-search" });
  search.type = "search";
  try { search.value = localStorage.getItem(QUERY) ?? ""; } catch { /* Search still works without local storage. */ }
  const rememberQuery = () => { try { localStorage.setItem(QUERY, search.value); } catch { /* Keep the current view usable. */ } };
  const head = el("div", { class: "nest-recent-head" });
  let byProject = false;
  try { byProject = localStorage.getItem(GROUPING) === "project"; } catch { /* By day without local storage. */ }
  /** Projects whose list is open past PER_PROJECT. */
  const opened = new Set<string>();
  const grouping = el("div", { class: "segmented nest-recent-grouping" });
  grouping.setAttribute("role", "group");
  const status = el("div", { class: "nest-recent-status" });
  status.setAttribute("role", "status");
  const list = el("div", { class: "nest-recent-list" });
  list.addEventListener("scroll", () => placeMenu(), { passive: true });
  const element = el("aside", { class: "nest-recent" }, el("div", { class: "nest-recent-actions" }, back, fresh), busyNotice, search, grouping, head, status, list);
  let asked = 0;
  let rows: ConversationView[] | null = null;
  // The open row menu floats over the list, beside its button: opening it never moves the rows
  // or the scroll, and by the last row it opens upwards.
  let floating: [HTMLElement, HTMLElement] | null = null;
  const placeMenu = () => {
    if (!floating?.[0].isConnected) return;
    const [menu, anchor] = floating;
    const a = anchor.getBoundingClientRect();
    const h = menu.offsetHeight, w = menu.offsetWidth;
    const below = a.bottom + 4;
    const top = below + h <= window.innerHeight - 8 ? below : Math.max(8, a.top - h - 4);
    menu.style.top = `${Math.round(top)}px`;
    menu.style.left = `${Math.round(Math.max(8, Math.min(a.right - w, window.innerWidth - w - 8)))}px`;
  };
  window.addEventListener("resize", placeMenu);
  document.addEventListener("click", e => {
    if (!floating?.[0].isConnected || acting || floating.some(n => n.contains(e.target as Node))) return;
    menuFor = null; confirming = null; paint(false);
  }, true);
  // The last row clicked while another conversation was still opening: it opens once that one
  // has, so clicking down the list never loses a click. A click older than 3 s is let go.
  let wanted: { id: number; at: number } | null = null;
  const chase = () => {
    if (!wanted) return;
    if (Date.now() - wanted.at > 3000) { wanted = null; refresh(); return; }
    if (on.busy()) { window.setTimeout(chase, 40); return; }
    const id = wanted.id;
    wanted = null;
    on.open(id);
  };
  let failed = false;
  let expanded = false;
  let loading = false;
  let statusKey = "";
  let returning: string | null = null;
  /** Conversations whose words hold the query, read from the store (T5), and when they were asked. */
  let textHits: { query: string; hits: Map<number, string> } | null = null;
  let textAsked = 0;
  let textTimer: number | undefined;
  const askText = () => {
    window.clearTimeout(textTimer);
    const query = search.value.trim();
    if (!on.searchText || query.length < 2) { textHits = null; return; }
    textTimer = window.setTimeout(() => {
      const mine = ++textAsked;
      on.searchText!(query).then(found => {
        if (mine !== textAsked) return;
        textHits = { query, hits: new Map(found.map(h => [h.id, h.excerpt])) };
        paint();
      }, () => { /* The titles still filter; the words are a bonus. */ });
    }, 250);
  };
  /** The row whose menu is open, being renamed, or asking before it deletes. */
  let menuFor: number | null = null;
  let renaming: { id: number; text: string } | null = null;
  let confirming: number | null = null;
  /** The confirmation also removes the conversation's worktree: unticked until the user says so. */
  let withWorktree = false;
  /** What became of a worktree removed with its conversation. */
  let worktreeSaid = "";
  /** Each project's marks by root folder, and whether the archived ones are shown. */
  let marks = new Map<string, { pinned: boolean; archived: boolean; title?: string }>();
  let showArchivedProjects = false;
  const readMarks = () => {
    if (!on.projects) return;
    void on.projects.read().then(list => {
      marks = new Map(list.map(p => [p.root.replace(/[\/]+$/, ""), { pinned: p.pinned, archived: p.archived, title: p.title }]));
      paint();
    }, () => { /* Without them the list is as it was: nothing pinned, nothing archived. */ });
  };
  let showArchived = false;
  let actError = "";
  let acting = false;

  const act = async (work: () => Promise<unknown>, focus: string | null) => {
    if (acting) return;
    acting = true; actError = ""; paint(false);
    try {
      const ok = await work();
      if (ok === false) actError = t("Could not save this change. Wait for the conversation to finish, then try again.");
      else { menuFor = null; renaming = null; confirming = null; withWorktree = false; }
    } catch (error) {
      actError = String(error).includes("off")
        ? t("Turn on Name conversations with a model in Settings → Chat.")
        : t("Could not save this change. Try again.");
    } finally {
      acting = false;
      returning = focus;
      refresh();
    }
  };

  const paint = (restoreFocus = true) => {
    const active = document.activeElement as HTMLElement | null;
    if (!restoreFocus) returning = null;
    else if (active && (list.contains(active) || status.contains(active))) {
      // A menu action already said where focus goes next; otherwise it stays on the same control.
      if (returning === null) returning = active.dataset.recentFocus ?? null;
    } else if (active && active !== document.body) returning = null;
    const scroll = list.scrollTop;
    list.setAttribute("aria-busy", String(loading));
    const busy = on.busy();
    const busyMessage = busy ? t("Wait for the current action to finish before opening or starting another conversation.") : "";
    // Keep one live node and avoid announcing the same explanation on every refresh.
    if (busyNotice.textContent !== busyMessage) busyNotice.textContent = busyMessage;
    busyNotice.hidden = !busy;
    const query = search.value.trim().toLocaleLowerCase(locale());
    const said = textHits?.query === search.value.trim() ? textHits.hits : null;
    const found = (rows ?? []).filter(c => !query || said?.has(c.id) || [c.title, c.folder, c.label].filter(Boolean).join(" ").toLocaleLowerCase(locale()).includes(query))
      .sort((a, b) => b.updatedMs - a.updatedMs || b.id - a.id);
    const archived = found.filter(c => c.archived);
    const pinned = found.filter(c => c.pinned && !c.archived);
    const matches = found.filter(c => !c.pinned && !c.archived);
    const shown = expanded ? matches : matches.slice(0, SHOWN);
    fresh.textContent = t("+ New conversation");
    fresh.disabled = busy;
    fresh.title = busyMessage;
    search.placeholder = t("Search conversations");
    search.setAttribute("aria-label", t("Search conversations"));
    element.setAttribute("aria-label", t("Recent"));
    if (back) back.textContent = t("Back to Chat");
    head.textContent = t("Recent");
    grouping.setAttribute("aria-label", t("Group conversations"));
    grouping.replaceChildren(...([[false, t("By day")], [true, t("By project")]] as [boolean, string][]).map(([project, label]) => {
      const b = el("button", { class: byProject === project ? "on" : "", text: label, onclick: () => {
        if (byProject === project) return;
        byProject = project;
        try { localStorage.setItem(GROUPING, project ? "project" : "day"); } catch { /* Kept for this window. */ }
        returning = `grouping:${project}`;
        paint();
      } });
      b.setAttribute("aria-pressed", String(byProject === project));
      b.dataset.recentFocus = `grouping:${project}`;
      return b;
    }));
    const nextStatusKey = JSON.stringify([failed, loading, rows === null, locale()]);
    if (nextStatusKey !== statusKey) {
      statusKey = nextStatusKey;
      status.replaceChildren();
      status.hidden = !failed && (rows !== null || !loading);
      if (failed) {
        const retry = el("button", { class: "outline", text: loading ? t("Loading") : t("Try again"), onclick: () => { if (!loading) refresh(); } });
        retry.disabled = loading;
        retry.dataset.recentFocus = "retry";
        status.append(viewState("error", rows ? t("Conversations could not update. The last loaded list may be out of date.") : t("Conversations could not load. Try again."), undefined, retry));
      } else if (loading && rows === null) status.append(viewState("loading", t("Loading")));
    }
    const parts: HTMLElement[] = [];
    if (actError) {
      const p = el("p", { class: "nest-recent-error", text: actError });
      p.setAttribute("role", "alert");
      parts.push(p);
    }
    if (worktreeSaid) {
      const p = el("p", { class: "nest-recent-note", text: worktreeSaid });
      p.setAttribute("role", "status");
      parts.push(p);
    }
    if (pinned.length) {
      parts.push(el("h3", { class: "nest-recent-day", text: t("Pinned conversations") }));
      for (const c of pinned) parts.push(item(c, busy));
    }
    if (byProject) {
      // Each folder its group, the one used last first; the chat's own folder is its own group.
      const groups = new Map<string, ConversationView[]>();
      for (const c of matches) {
        // A worktree Vults made goes under its repository; its own folder shows on the row.
        const key = c.project ?? c.folder ?? "";
        groups.set(key, [...(groups.get(key) ?? []), c]);
      }
      // Pinned projects lead; archived ones wait under their own heading, closed until asked for
      // (a search still finds their conversations, shown in place).
      const markOf = (folder: string) => marks.get(folder.replace(/[\\/]+$/, ""));
      const ordered = [...groups].sort(([a], [b]) => Number(!!markOf(b)?.pinned) - Number(!!markOf(a)?.pinned));
      const live = ordered.filter(([folder]) => !markOf(folder)?.archived || query);
      const archivedGroups = query ? [] : ordered.filter(([folder]) => markOf(folder)?.archived);
      const projectAct = (folder: string, name: string, kind: "pin" | "archive", on_: boolean) => {
        const label = kind === "pin"
          ? (on_ ? t("Unpin {project}", { project: name }) : t("Pin {project}", { project: name }))
          : (on_ ? t("Bring {project} back", { project: name }) : t("Archive {project}", { project: name }));
        const b = el("button", { class: `nest-recent-project-new nest-recent-project-act${on_ ? " on" : ""}`, onclick: () => {
          returning = `project-${kind}:${folder}`;
          void on.projects!.mark(folder, kind === "pin" ? { pinned: !on_ } : { archived: !on_ }).then(readMarks, () => {
            worktreeSaid = t("Could not save that project's place in the list.");
            paint();
          });
        } }, icon(kind, 12, 2));
        b.setAttribute("aria-label", label);
        b.setAttribute("aria-pressed", String(on_));
        b.title = label;
        b.dataset.recentFocus = `project-${kind}:${folder}`;
        return b;
      };
      const group = ([folder, list]: [string, ConversationView[]], archived: boolean) => {
        // The title the user gave the project in its Project tab, else its folder's name.
        const name = folder ? markOf(folder)?.title ?? folder.split(/[\\/]/).filter(Boolean).at(-1) ?? folder : t("Zeca's own folder");
        const start = folder && on.freshIn
          ? el("button", { class: "nest-recent-project-new", onclick: () => { if (!on.busy()) on.freshIn!(folder); } }, icon("plus", 12, 2))
          : null;
        if (start) {
          start.setAttribute("aria-label", t("New conversation in {project}", { project: name }));
          start.title = start.getAttribute("aria-label")!;
          start.disabled = busy;
          start.dataset.recentFocus = `project-new:${folder}`;
        }
        const mark = markOf(folder);
        const acts = folder && on.projects
          ? archived
            ? [projectAct(folder, name, "archive", true)]
            : [projectAct(folder, name, "pin", !!mark?.pinned), projectAct(folder, name, "archive", false)]
          : [];
        const header = el("h3", { class: `nest-recent-day nest-recent-project${mark?.pinned ? " pinned" : ""}` },
          el("span", { text: name }), ...acts, archived ? null : start);
        if (folder) header.title = folder;
        parts.push(header);
        if (archived) return;
        const all = opened.has(folder) || query;
        for (const c of all ? list : list.slice(0, PER_PROJECT)) parts.push(item(c, busy));
        if (!all && list.length > PER_PROJECT) {
          const more = el("button", { class: "nest-recent-project-more", text: t("{n} more", { n: list.length - PER_PROJECT }), onclick: () => { opened.add(folder); returning = null; paint(); } });
          parts.push(more);
        }
      };
      for (const g of live) group(g, false);
      if (archivedGroups.length) {
        const toggle = el("button", { class: "nest-recent-project-more nest-recent-archived-projects", onclick: () => { showArchivedProjects = !showArchivedProjects; returning = "archived-projects"; paint(); } },
          el("span", { text: archivedGroups.length === 1 ? t("1 archived project") : t("{n} archived projects", { n: archivedGroups.length }) }));
        toggle.setAttribute("aria-expanded", String(showArchivedProjects));
        toggle.dataset.recentFocus = "archived-projects";
        parts.push(toggle);
        if (showArchivedProjects) for (const g of archivedGroups) group(g, true);
      }
    } else {
      let previousDay = "";
      for (const c of shown) {
        const group = day(c.updatedMs);
        if (group !== previousDay) parts.push(el("h3", { class: "nest-recent-day", text: group }));
        previousDay = group;
        parts.push(item(c, busy));
      }
    }
    if (rows !== null && !matches.length && !pinned.length) {
      parts.push(viewState("empty", query ? t("No conversations match your search.") : t("No conversations yet.")));
      if (query) {
        const clear = el("button", { class: "outline", text: t("Clear filters"), onclick: () => { search.value = ""; rememberQuery(); expanded = false; paint(false); search.focus(); } });
        clear.dataset.recentFocus = "clear-filters";
        parts.push(clear);
      }
    }
    if (!byProject && !expanded && matches.length > SHOWN) {
      const more = el("button", { class: "outline", text: t("Show more"), onclick: () => { expanded = true; paint(false); list.querySelectorAll<HTMLElement>(".nest-recent-row")[SHOWN]?.focus(); } });
      more.dataset.recentFocus = "show-more";
      parts.push(more);
    }
    if (archived.length) {
      const toggle = el("button", { class: "nest-recent-archived-toggle", onclick: () => { showArchived = !showArchived; returning = "archived-toggle"; paint(); } },
        icon(showArchived ? "chevronDown" : "chevron", 12, 2), el("span", { text: t("Archived ({n})", { n: archived.length }) }));
      toggle.setAttribute("aria-expanded", String(showArchived));
      toggle.dataset.recentFocus = "archived-toggle";
      parts.push(toggle);
      if (showArchived) for (const c of archived) parts.push(item(c, busy));
    }
    list.replaceChildren(...parts);
    list.scrollTop = scroll;
    if (returning) {
      const next = element.querySelector<HTMLButtonElement>(`[data-recent-focus="${CSS.escape(returning)}"]`);
      if (next && !next.disabled) {
        next.focus({ preventScroll: true });
        returning = null;
      } else if (!loading) {
        search.focus({ preventScroll: true });
        returning = null;
      }
    }
  };

  /** One conversation: the row that opens it, and its menu (T2). */
  const item = (c: ConversationView, busy: boolean): HTMLElement => {
    const name = c.title || t("Untitled");
    if (renaming?.id === c.id) {
      const r = renaming;
      const input = el("input", { class: "nest-recent-rename" });
      input.value = r.text;
      input.setAttribute("aria-label", t("Rename {title}", { title: name }));
      input.dataset.recentFocus = `rename:${c.id}`;
      input.disabled = acting;
      input.addEventListener("input", () => { r.text = input.value; });
      input.addEventListener("keydown", e => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === "Enter") {
          e.preventDefault();
          const title = r.text.trim();
          if (title && on.rename) void act(() => on.rename!(c.id, title), `menu:${c.id}`);
        } else if (e.key === "Escape") {
          e.preventDefault(); e.stopPropagation();
          renaming = null; returning = `menu:${c.id}`; paint();
        }
      });
      queueMicrotask(() => { if (document.activeElement !== input) input.focus(); });
      return el("div", { class: "nest-recent-item editing" }, input);
    }
    let asking: HTMLElement | null = null;
    if (confirming === c.id) {
      // Its worktree only when Vults made it and no other conversation works there.
      const tree = c.worktree && c.folder && on.removeWorktree && !(rows ?? []).some(r => r.id !== c.id && r.folder === c.folder) ? c.folder : null;
      const yes = el("button", { class: "btn danger", text: t("Delete"), onclick: () => {
        if (!on.remove) return;
        const removeTree = withWorktree ? tree : null;
        void act(async () => {
          worktreeSaid = "";
          const ok = await on.remove!(c.id);
          if (ok === false || !removeTree) return ok;
          try {
            await on.removeWorktree!(removeTree);
            worktreeSaid = t("The worktree {folder} was removed; its branch stays.", { folder: removeTree });
          } catch (error) {
            worktreeSaid = failure(t("The worktree {folder} stays.", { folder: removeTree }), error);
          }
          return ok;
        }, null);
      } });
      yes.dataset.recentFocus = `confirm:${c.id}`;
      yes.disabled = acting;
      const no = el("button", { class: "btn secondary", text: t("Keep"), onclick: () => { confirming = null; returning = `menu:${c.id}`; paint(); } });
      let treeChoice: HTMLElement | null = null;
      if (tree) {
        const box = el("input", { class: "nest-recent-worktree-box" });
        box.type = "checkbox";
        box.checked = withWorktree;
        box.disabled = acting;
        box.dataset.recentFocus = `worktree:${c.id}`;
        box.addEventListener("change", () => { withWorktree = box.checked; });
        treeChoice = el("label", { class: "nest-recent-worktree" }, box,
          el("span", { text: t("Also remove its worktree, {folder}, if nothing in it is uncommitted. Its branch stays.", { folder: tree }) }));
      }
      const box = el("div", { class: "nest-recent-confirm" },
        el("p", { text: t("Delete “{title}” and what was said in it? This cannot be undone.", { title: name }) }),
        treeChoice,
        el("div", { class: "nest-recent-confirm-acts" }, yes, no));
      box.setAttribute("role", "group");
      box.setAttribute("aria-label", t("Delete conversation"));
      box.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); confirming = null; returning = `menu:${c.id}`; paint(); } });
      // The safe answer is the default: Enter on a confirmation never deletes by accident.
      queueMicrotask(() => { if (!box.contains(document.activeElement)) no.focus(); });
      asking = box;
    }
    const project = c.folder?.split(/[\\/]/).filter(Boolean).at(-1);
    const button = el("button", { class: `nest-recent-row${c.current ? " current" : ""}`, onclick: () => {
      if (c.current && !wanted) return;
      // Marked at once: the list follows what was clicked, not the reply that confirms it.
      if (rows) { rows = rows.map(r => ({ ...r, current: r.id === c.id })); paint(); }
      const first = !wanted;
      wanted = { id: c.id, at: Date.now() };
      if (first) chase();
    } },
      el("span", { class: "nest-recent-title" }, c.pinned && !c.archived ? icon("pin", 11, 2) : null, document.createTextNode(name),
        c.schedule ? scheduledBadge(c.schedule) : null,
        // Still replying behind the one shown (R7): opening it shows the reply as it goes, and a
        // card it waits on, answerable there (a card behind is never answered for the user).
        c.waiting ? el("span", { class: "nest-recent-running waiting", text: t("Waiting for you") })
          : c.running ? el("span", { class: "nest-recent-running", text: t("Replying…") }) : null),
      el("span", { class: "nest-recent-meta", text: [project, c.label].filter(Boolean).join(" · ") }),
      el("time", { class: "nest-recent-time", text: new Date(c.updatedMs).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) }),
      // Markdown marks read as noise in a one-line excerpt.
      textHits?.query === search.value.trim() && textHits.hits.has(c.id) ? el("span", { class: "nest-recent-excerpt", text: textHits.hits.get(c.id)!.replace(/\*\*|__|`+/g, "") }) : null,
    );
    button.dataset.conversation = String(c.id);
    button.dataset.recentFocus = `conversation:${c.id}`;
    if (c.current) button.setAttribute("aria-current", "true");
    // Never disabled: a click while another conversation opens waits its turn (`wanted`).
    if (busy && !c.current) button.setAttribute("aria-disabled", "true");
    button.title = [name, c.folder, c.label].filter(Boolean).join("\n");
    if (!on.mark && !on.rename && !on.remove) return button;
    const open = menuFor === c.id;
    const more = el("button", { class: `nest-recent-more${open ? " on" : ""}`, onclick: () => { menuFor = open ? null : c.id; returning = `menu:${c.id}`; paint(); } }, el("span", { text: "⋯" }));
    more.setAttribute("aria-label", t("Actions for {title}", { title: name }));
    more.setAttribute("aria-expanded", String(open));
    more.dataset.recentFocus = `menu:${c.id}`;
    const entry = (label: string, glyph: Parameters<typeof icon>[0], run: () => void, key: string, danger = false) => {
      const b = el("button", { class: `nest-recent-menu-item${danger ? " danger" : ""}`, onclick: run }, icon(glyph, 13, 2), el("span", { text: label }));
      b.dataset.recentFocus = `${key}:${c.id}`;
      b.disabled = acting;
      return b;
    };
    const menu = open ? el("div", { class: "nest-recent-menu" },
      on.mark && !c.archived ? entry(c.pinned ? t("Unpin") : t("Pin"), "pin", () => void act(() => on.mark!(c.id, { pinned: !c.pinned }), `menu:${c.id}`), "pin") : null,
      on.continueNew && c.current && !c.archived && on.continueNew.can()
        ? (() => {
          const b = entry(t("Continue in a new conversation"), "branch", () => { menuFor = null; paint(); on.continueNew!.run(); }, "continue");
          b.title = t("A new conversation in the same folder, with the same engine, starts from what was said here. This one stays as it is.");
          return b;
        })()
        : null,
      on.rename ? entry(t("Rename"), "pencil", () => { renaming = { id: c.id, text: c.title }; menuFor = null; paint(); }, "rename-start") : null,
      on.retitle && NAMED_BY_A_MODEL.has(c.provider) && !c.archived ? entry(t("Name again"), "retry", () => void act(() => on.retitle!(c.id).then(() => true, (error: unknown) => {
        // The app says why in English for the logs; here, what to do about it.
        throw new Error(/off/i.test(String(error)) ? "off" : "failed");
      }), `menu:${c.id}`), "retitle") : null,
      on.mark ? entry(c.archived ? t("Unarchive") : t("Archive"), "fold", () => void act(() => on.mark!(c.id, { archived: !c.archived }), c.archived ? `menu:${c.id}` : "archived-toggle"), "archive") : null,
      on.remove ? entry(t("Delete…"), "trash", () => { confirming = c.id; withWorktree = false; menuFor = null; paint(); }, "delete", true) : null,
    ) : null;
    menu?.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); menuFor = null; returning = `menu:${c.id}`; paint(); } });
    const pop = menu ?? asking;
    if (pop) { floating = [pop, more]; queueMicrotask(placeMenu); }
    return el("div", { class: `nest-recent-item${c.archived ? " archived" : ""}${pop ? " open" : ""}` }, button, more, pop);
  };
  search.addEventListener("input", () => { rememberQuery(); expanded = false; paint(); list.scrollTop = 0; askText(); });
  search.addEventListener("keydown", e => {
    if (e.key !== "Escape" || e.isComposing || e.keyCode === 229 || !search.value) return;
    e.preventDefault();
    e.stopPropagation();
    search.value = "";
    rememberQuery();
    expanded = false;
    paint();
  });
  const refresh = () => {
    // A query kept from last time searches the words too.
    if (textHits?.query !== search.value.trim()) askText();
    const mine = ++asked;
    loading = true;
    paint();
    readMarks();
    void on.list().then(
      next => { if (mine === asked) { rows = wanted ? next.map(r => ({ ...r, current: r.id === wanted!.id })) : next; failed = false; } },
      () => { if (mine === asked) failed = true; },
    ).finally(() => { if (mine === asked) { loading = false; paint(); } });
  };
  return { element, refresh, clear: () => { asked++; rows = null; failed = false; loading = false; expanded = false; paint(); } };
}
