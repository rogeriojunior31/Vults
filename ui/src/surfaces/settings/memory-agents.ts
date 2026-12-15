import { el } from "../../dom";
import { t } from "../../i18n";
import { brandMark } from "../../brands";
import { AGENTS } from "../../agents.gen";
import type { InstallPreview } from "../../bridge";
import type { MemoryAgentStatus } from "../../memory-agents-bridge";
import { button, diff, row, summary, toggle } from "./pieces";

interface Backend {
  status(): Promise<MemoryAgentStatus[]>;
  preview(agent: string, install: boolean): Promise<InstallPreview>;
  apply(agent: string, install: boolean, fingerprint: string): Promise<string | null>;
  context(agent: string, on: boolean): Promise<void>;
}

/** Adds or removes `vults-memory` in each agent's config: a diff first, the file only on a click. */
export function createMemoryAgents(backend: Backend) {
  const element = el("section", { class: "card memory-agents" });
  let statuses: MemoryAgentStatus[] = [];
  let busy = false, failed = false, opFailed = false;
  let pending: { agent: string; install: boolean; preview: InstallPreview } | null = null;
  let backup: string | null | undefined;
  let epoch = 0;
  /** Lab `deep-memory-share`: the `vults-memory` setup shows only with it. */
  let share = false;
  const name = (agent: string) => AGENTS.find(a => a.id === agent)?.name ?? agent;
  async function refresh() {
    const asked = ++epoch;
    busy = true; failed = false; render();
    try { const read = await backend.status(); if (asked === epoch) statuses = read; }
    catch { if (asked === epoch) failed = true; }
    finally { if (asked === epoch) { busy = false; render(); } }
  }
  async function review(agent: string, install: boolean) {
    if (busy) return;
    busy = true; pending = null; opFailed = false; backup = undefined; render();
    try { pending = { agent, install, preview: await backend.preview(agent, install) }; }
    catch { opFailed = true; }
    finally { busy = false; render(); }
  }
  async function write() {
    if (!pending || busy) return;
    const plan = pending;
    busy = true; pending = null; opFailed = false; render();
    try { backup = await backend.apply(plan.agent, plan.install, plan.preview.fingerprint); }
    catch { opFailed = true; }
    busy = false;
    await refresh();
  }
  function note(text: string, error = false) {
    const p = el("p", { class: error ? "note error" : "note", text });
    p.setAttribute("role", error ? "alert" : "status");
    return p;
  }
  function render() {
    const active = document.activeElement as HTMLElement | null;
    const focus = active && element.contains(active) ? active.dataset.setting : null;
    element.replaceChildren(...(share ? [
      el("h2", { text: t("Add the deep memory to your agents") }),
      el("p", { class: "note", text: t("Vults shows the change to each agent's config and writes it only when you click, keeping a dated backup. Restart the agent after the change.") }),
    ] : [el("h2", { text: t("The deep memory for each agent") })]));
    if (busy) element.append(note(t("Working…")));
    if (failed) element.append(note(t("Could not read the agents' configs. Turn the Lab off and on to try again."), true));
    if (opFailed) element.append(note(t("Could not complete the change. Review the new diff."), true));
    if (backup !== undefined) element.append(note(backup ? t("Configuration saved. Backup: {path}", { path: backup }) : t("Configuration saved.")));
    for (const s of statuses) {
      const action = button(s.installed ? t("Review removal…") : t("Review setup…"), () => void review(s.agent, !s.installed));
      action.disabled = !!s.error || busy;
      action.dataset.setting = `memory-agent-${s.agent}`;
      const head = el("div", { class: "memory-agent-head" }, brandMark(s.agent, name(s.agent)), el("h3", { text: name(s.agent) }));
      const part = el("div", { class: "memory-agent" }, head, el("p", { class: "path", text: s.path }),
        el("p", { class: "note", text: s.error ? t("Could not read or safely edit this config. Check the file and try again.") : s.installed ? t("Installed") : t("Not installed") }));
      if (s.error) part.append(el("details", {}, summary(t("Technical details")), el("pre", { text: s.error })));
      if (share) part.append(el("div", { class: "actions" }, action));
      else part.replaceChildren(head);
      if (s.context !== null) {
        const control = toggle(s.context, async (on) => { await backend.context(s.agent, on); s.context = on; });
        // Only Claude Code's and Codex's hooks take context when a session starts.
        const said = s.agent !== "claude" && s.agent !== "codex"
          ? t("Given the items a prompt is about as it is sent.")
          : t("Given the project's items when a session starts, and the ones a prompt is about as it is sent.");
        part.append(row(t("Deep memory at each prompt"), said, control));
        // After row(), which keys the control by its title: each agent's switch saves on its own.
        control.dataset.setting = `memory-context-${s.agent}`;
      }
      if (pending?.agent === s.agent) {
        const cancel = button(t("Cancel"), () => { pending = null; render(); });
        cancel.dataset.setting = "memory-agent-cancel";
        const ok = button(t("Write the file"), () => void write(), true);
        ok.dataset.setting = "memory-agent-write";
        const patch = diff(pending.preview.diff);
        patch.tabIndex = 0; patch.setAttribute("role", "region"); patch.setAttribute("aria-label", t("Configuration diff"));
        part.append(el("div", { class: "review" },
          el("h3", { text: pending.install ? t("Review the install") : t("Review the removal") }),
          pending.preview.diff ? patch : el("p", { class: "note", text: t("Nothing to change.") }),
          el("div", { class: "actions" }, cancel, pending.preview.diff ? ok : null)));
      }
      element.append(part);
    }
    element.setAttribute("aria-busy", String(busy));
    if (focus) element.querySelector<HTMLElement>(`[data-setting="${focus}"]`)?.focus({ preventScroll: true });
  }
  return {
    element,
    /** Shown with the Lab on: the configs are read again when it appears, not on every render. */
    show(shared: boolean) {
      if (share !== shared) { share = shared; render(); }
      if (!element.isConnected) { pending = null; backup = undefined; opFailed = false; void refresh(); }
      return element;
    },
  };
}
