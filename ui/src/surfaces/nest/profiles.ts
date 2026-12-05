import type { AgentProfile, AgentProfileState, ChatAccess } from "../../bridge";
import type { SessionView } from "../../view.gen";
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";
import { createAgentWorkspace, type AgentWorkspaceBackend, type ZecaLead } from "./agent-workspace";
import { createNestRoutines, type NestRoutinesApi } from "./routines";
import { viewState } from "./view-state";

export interface ProfilesRoutinesBackend extends Omit<NestRoutinesApi, "back" | "onCount"> {
  labOn: () => boolean;
}

export function createProfiles(
  load: () => Promise<AgentProfile[]>, back: () => void,
  save?: AgentWorkspaceBackend["save"], setAccess?: AgentWorkspaceBackend["access"],
  openChat?: (profile: AgentProfile) => void | Promise<void>, changed?: (profile: AgentProfile) => void,
  setState?: AgentWorkspaceBackend["state"],
  setGithub?: AgentWorkspaceBackend["github"],
  setSnapshot?: AgentWorkspaceBackend["snapshot"],
  routinesBackend?: ProfilesRoutinesBackend,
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
        back: () => {
          routinesOpen = false;
          routinesView?.visible(false);
          draw();
          refreshCount();
          routinesBtn.focus({ preventScroll: true });
        },
        onCount: updateCount,
      })
    : null;

  const refreshCount = () => {
    if (!routinesBackend?.labOn()) return;
    void routinesBackend.list().then((list) => updateCount(list.tasks.length), () => {});
  };

  const openRoutines = (editTaskId?: number) => {
    if (!routinesView || !routinesBackend?.labOn()) return;
    routinesOpen = true;
    workspace?.visible(false);
    routinesView.visible(active);
    routinesView.open(editTaskId);
    draw();
  };

  const unavailable = () => Promise.reject("unavailable");
  const backend: AgentWorkspaceBackend = {
    save: save ?? unavailable, state: setState ?? unavailable, access: setAccess ?? unavailable, github: setGithub, snapshot: setSnapshot,
    open: async profile => { await openChat?.(profile); }, reload: refresh, changed: profile => changed?.(profile),
    routinesButton: () => (routinesBackend?.labOn() ? routinesBtn : null),
    showSession: session => showSession?.(session),
  };
  const draw = () => {
    if (routinesOpen && routinesView && routinesBackend?.labOn()) {
      workspace?.visible(false);
      routinesView.visible(active);
      element.replaceChildren(routinesView.element);
      return;
    }
    routinesOpen = false;
    routinesView?.visible(false);
    if (workspace) {
      element.replaceChildren(workspace.element); workspace.visible(active);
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
      const first = workspace === null;
      if (workspace) workspace.update(rows);
      else { workspace = createAgentWorkspace(rows, back, backend); workspace.updateSessions(lastSessions); if (zeca) workspace.setZeca(zeca); }
      if (selected) { workspace.select(selected); selected = null; }
      rows.forEach(profile => changed?.(profile)); draw();
      refreshCount();
      if (first && import.meta.env.DEV && import.meta.env.VITE_AGENTS_PREVIEW === "1" && import.meta.env.VITE_AGENTS_PREVIEW_START === "github")
        queueMicrotask(() => element.querySelector<HTMLInputElement>('[aria-label="' + t("GitHub repository") + '"]')?.scrollIntoView({ block: "center" }));
      if (first && import.meta.env.DEV && import.meta.env.VITE_AGENTS_PREVIEW === "1" && ["chat", "setup"].includes(import.meta.env.VITE_AGENTS_PREVIEW_START) && rows[0])
        void backend.open(rows[0]).then(() => { if (import.meta.env.VITE_AGENTS_PREVIEW_START === "setup") document.querySelector<HTMLButtonElement>(".chat-controls .model")?.click(); }).catch(error => element.append(viewState("error", t("Could not load {name}.", { name: t("Chat") }), String(error))));
    }, () => { if (mine === request) { pending = false; failed = true; draw(); } });
  }
  draw();
  return {
    element,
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
    closeRoutines() { routinesOpen = false; routinesView?.visible(false); draw(); },
    routinesChanged() {
      refreshCount();
      if (routinesOpen && routinesView && active) routinesView.reload();
    },
    labsChanged() {
      if (!routinesBackend?.labOn()) routinesOpen = false;
      else refreshCount();
      workspace?.relabel();
      draw();
    },
    visible(on: boolean) {
      const entering = on && !active; active = on;
      workspace?.visible(on && !routinesOpen);
      routinesView?.visible(on && routinesOpen);
      if (!on) { request++; pending = false; }
      else if (entering && !failed) {
        if (routinesOpen) routinesView?.reload();
        else refresh();
        refreshCount();
      }
    },
  };
}
