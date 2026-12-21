import type { AgentProfile, AgentProfileState, ChatAccess } from "../../bridge";
import type { SessionView } from "../../view.gen";
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";
import { createAgentWorkspace, type AgentWorkspaceBackend, type ZecaLead } from "./agent-workspace";
import { createNestRoutines, type NestRoutinesApi } from "./routines";
import { viewState } from "./view-state";
import { openModalShell } from "./specialist-modals";

export type ProfilesRoutinesBackend = Omit<NestRoutinesApi, "back" | "onCount">;

export function createProfiles(
  load: () => Promise<AgentProfile[]>,
  save?: AgentWorkspaceBackend["save"], setAccess?: AgentWorkspaceBackend["access"],
  openChat?: (profile: AgentProfile, draft?: string) => void | Promise<void>, changed?: (profile: AgentProfile) => void,
  setState?: AgentWorkspaceBackend["state"],
  setGithub?: AgentWorkspaceBackend["github"],
  setSnapshot?: AgentWorkspaceBackend["snapshot"],
  routinesBackend?: ProfilesRoutinesBackend,
  setCheck?: AgentWorkspaceBackend["check"],
  library?: AgentWorkspaceBackend["library"],
  remove?: AgentWorkspaceBackend["remove"],
) {
  const element = el("section", { class: "agent-profiles" });
  let workspace: ReturnType<typeof createAgentWorkspace> | null = null;
  let lastSessions: SessionView[] = [];
  let active = false;
  let failed = false;
  let pending = false;
  let request = 0;
  let selected: string | null = null;
  let routinesOpen = false;
  let taskCount = 0;
  let zeca: ZecaLead | null = null;
  let showSession: ((session: SessionView) => void) | undefined;
  let labs: Record<string, boolean> = {};
  /** The editor's dialog over the Chat, while it holds the workspace. */
  let dialog: HTMLElement | null = null;

  const routinesLabel = el("span", { text: t("Scheduled tasks") });
  const routinesCount = el("span", { class: "agent-routines-count", text: "0" });
  const routinesBtn = el("button", { class: "btn agent-routines-open", onclick: () => openRoutines() },
    icon("clock", 14, 2), routinesLabel, routinesCount);
  routinesBtn.type = "button";

  const updateCount = (n: number) => {
    taskCount = n;
    routinesCount.textContent = String(taskCount);
  };

  const routinesView = routinesBackend
    ? createNestRoutines({
        ...routinesBackend,
        back: () => closeRoutines(),
        onCount: updateCount,
      })
    : null;

  const refreshCount = () => {
    if (!routinesBackend) return;
    void routinesBackend.list().then((list) => updateCount(list.tasks.length), () => {});
  };

  // Scheduled tasks open in a dialog over whatever is in front (the Chat, mostly), wherever they are asked from.
  let routinesDialog: HTMLElement | null = null;
  let routinesOpener: HTMLElement | null = null;
  const onRoutinesKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented || document.querySelector(".specialist-modal-overlay:not(.routines-overlay)")) return;
    e.preventDefault(); e.stopPropagation();
    // As its own button: from a task back to the list, from the list closed.
    routinesDialog?.querySelector<HTMLButtonElement>(".routines-back")?.click();
  };
  const closeRoutines = () => {
    if (!routinesDialog) return;
    document.removeEventListener("keydown", onRoutinesKey, true);
    routinesDialog.remove(); routinesDialog = null; routinesOpen = false;
    routinesView?.visible(false); refreshCount();
    if (routinesOpener?.isConnected) routinesOpener.focus({ preventScroll: true });
  };
  const openRoutines = (editTaskId?: number) => {
    if (!routinesView || !routinesBackend) return;
    if (!routinesDialog) {
      routinesOpener = document.activeElement as HTMLElement | null;
      const box = el("div", { class: "specialist-modal-dialog routines-dialog" }, routinesView.element);
      box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", t("Scheduled tasks"));
      routinesDialog = el("div", { class: "specialist-modal-overlay routines-overlay" }, box);
      document.addEventListener("keydown", onRoutinesKey, true);
      document.body.append(routinesDialog);
    }
    routinesOpen = true;
    routinesView.visible(true);
    routinesView.open(editTaskId);
  };

  const unavailable = () => Promise.reject("unavailable");
  const backend: AgentWorkspaceBackend = {
    save: save ?? unavailable, state: setState ?? unavailable, access: setAccess ?? unavailable, github: setGithub, snapshot: setSnapshot, check: setCheck, library, remove,
    open: async (profile, draft) => { await openChat?.(profile, draft); }, reload: refresh, changed: profile => changed?.(profile),
    routinesButton: () => (routinesBackend ? routinesBtn : null),
    showSession: session => showSession?.(session),
  };
  const draw = () => {
    if (workspace && !dialog) {
      // Re-appending the same workspace detaches it for a moment, which drops the focus inside it.
      if (element.firstChild !== workspace.element) element.replaceChildren(workspace.element);
      else while (workspace.element.nextSibling) workspace.element.nextSibling.remove();
      workspace.visible(active);
      if (failed) element.append(viewState("error", t("Could not load {name}.", { name: t("Specialists") }), undefined,
        el("button", { class: "btn", text: t("Try again"), onclick: refresh })));
    }
    else element.replaceChildren(viewState(failed ? "error" : "loading",
      failed ? t("Could not load {name}.", { name: t("Specialists") }) : t("Loading {name}…", { name: t("Specialists") }),
      undefined, ...(failed ? [el("button", { class: "btn", text: t("Try again"), onclick: refresh })] : [])));
  };
  function refresh() {
    if (!active || pending) return;
    pending = true; failed = false; const mine = ++request; draw();
    void load().then(rows => {
      if (mine !== request) return;
      pending = false;
      if (workspace) workspace.update(rows);
      else { workspace = createAgentWorkspace(rows, backend); workspace.updateSessions(lastSessions); workspace.setLabs(labs); if (zeca) workspace.setZeca(zeca); }
      if (selected) { workspace.select(selected); selected = null; }
      rows.forEach(profile => changed?.(profile)); draw();
      refreshCount();
    }, () => { if (mine === request) { pending = false; failed = true; draw(); } });
  }
  /** The specialist editor over the Chat: a new one (id null) or one to edit. The Specialists page lends
   *  it its workspace and gets it back on close; `done` gets the saved id, or null. */
  async function edit(id: string | null, done: (saved: string | null) => void, copy = false) {
    if (dialog) return;
    if (!workspace) {
      const rows = await load().catch(() => null);
      if (!rows) { done(null); return; }
      workspace ??= createAgentWorkspace(rows, backend); workspace.updateSessions(lastSessions); workspace.setLabs(labs); if (zeca) workspace.setZeca(zeca);
    }
    const ws = workspace, opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); ws.closeEditor(); } };
    const box = el("div", { class: "specialist-modal-dialog specialist-editor-dialog" }, ws.element);
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", id ? t("Edit specialist") : t("New specialist"));
    // A click on the backdrop never drops a draft: only Close, Cancel or Escape leave, asking first.
    dialog = el("div", { class: "specialist-modal-overlay specialist-editor-overlay" }, box);
    document.addEventListener("keydown", onKey, true);
    document.body.append(dialog); ws.visible(true);
    ws.openEditor(id, saved => {
      document.removeEventListener("keydown", onKey, true);
      dialog?.remove(); dialog = null; draw(); if (!active) ws.visible(false);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
      done(saved);
    }, copy);
  }
  /** What the Chat's side panel changes on a specialist, saved here and told back through `changed`. */
  const manage = {
    archive: (p: AgentProfile, archived: boolean) => (setState ?? unavailable)(p.id, p.state?.version ?? 0, { action: "archive", archived })
      .then(state => { changed?.({ ...p, state }); }),
    connect: setGithub || setSnapshot ? (p: AgentProfile, provider: "github" | "gitlab" | "gitea", enabled: boolean, repository: string) => provider === "github"
      ? (setGithub ?? unavailable)(p.id, p.github?.version ?? 0, enabled, repository).then(github => { changed?.({ ...p, github }); })
      : (setSnapshot ?? unavailable)(p.id, provider, p.connector_snapshots?.[provider]?.version ?? 0, enabled, repository)
        .then(grant => { changed?.({ ...p, connector_snapshots: { ...p.connector_snapshots, [provider]: grant } }); }) : undefined,
    /** Asks first (Keep is the default), then deletes; true once it is gone. */
    remove: remove ? (p: AgentProfile, name: string) => new Promise<boolean>(settle => {
      const said = el("p", { class: "agent-feedback" }); said.setAttribute("role", "alert"); said.hidden = true;
      let close = (): void => {};
      const keep = el("button", { class: "btn secondary", text: t("Keep"), onclick: () => { close(); settle(false); } });
      const yes = el("button", { class: "btn danger" }, icon("trash", 13, 2), el("span", { text: t("Delete specialist") }));
      yes.addEventListener("click", () => {
        yes.disabled = keep.disabled = true; said.hidden = true;
        void remove(p.id, p.state?.version ?? 0).then(() => { close(); refresh(); settle(true); },
          () => { yes.disabled = keep.disabled = false; said.textContent = t("Could not delete this specialist."); said.hidden = false; });
      });
      close = openModalShell(t("Delete specialist"), "trash", [
        el("p", { text: t("Delete {name}? Its conversations and scheduled tasks are deleted too. This cannot be undone.", { name }) }),
        el("p", { class: "note", text: t("Archive it instead to hide it and keep what it did.") }), said,
      ], [keep, yes]);
      keep.focus();
    }) : undefined,
  };
  draw();
  return {
    element,
    edit,
    manage,
    /** Reads every profile again and tells the Chat, as opening the page did: a newer revision, access or state. */
    async sync() { const rows = await load().catch(() => null); if (!rows) return; workspace?.update(rows); rows.forEach(profile => changed?.(profile)); },
    relabel() {
      routinesLabel.textContent = t("Scheduled tasks");
      workspace?.relabel();
      routinesView?.relabel();
      draw();
    },
    beforeLeave(proceed: () => void) { if (workspace && active) workspace.beforeLeave(proceed); else proceed(); },
    select(id: string) { if (workspace) workspace.select(id); else selected = id; },
    /** Zeca as the roster's first row, and the way to the Flock for a running specialist. */
    link(lead: ZecaLead, show: (session: SessionView) => void) { zeca = lead; showSession = show; workspace?.setZeca(lead); },
    updateState(id: string, state: AgentProfileState) { workspace?.updateState(id, state); },
    updateAccess(id: string, access: ChatAccess) { workspace?.updateAccess(id, access); },
    updateSessions(sessions: SessionView[]) { lastSessions = sessions; workspace?.updateSessions(sessions); },
    openRoutines,
    /** Scheduled tasks counted at the last read, for the Chat's roster. */
    routineCount: () => taskCount,
    closeRoutines,
    routinesChanged() {
      refreshCount();
      if (routinesOpen && routinesView) routinesView.reload();
    },
    labsChanged(on: Record<string, boolean>) {
      labs = on;
      refreshCount();
      workspace?.setLabs(on);
      draw();
    },
    visible(on: boolean) {
      const entering = on && !active; active = on;
      // The tasks' dialog lives over every tab: only the page itself follows the tab.
      if (!dialog) workspace?.visible(on);
      if (!on) { request++; pending = false; }
      else if (entering && !failed) { refresh(); refreshCount(); }
    },
  };
}
