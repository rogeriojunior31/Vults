import { Bridge, type MachineRow } from "../../../bridge";
import { el } from "../../../dom";
import { failure } from "../../../errors";
import { t, tk } from "../../../i18n";
import { createDoctor } from "../doctor";
import { button, disclosure } from "../pieces";
import { AGENTS, agentCards, newPanels, refresh } from "./agents";
import type { AgentScope, SettingsPageContext } from "./context";

/** Why a distro's agents cannot be listed at all, by the app's code (`machines/agents.rs`), and
 *  what failed on the way to one of them. */
const MACHINE_ERRORS: Record<string, string> = {
  "machine:lab_off": tk("Turn on Agents in WSL in Settings → Labs first."),
  "machine:not_connected": tk("This distro is not connected right now. Check its state above, then try again."),
  "machine:outdated": tk("The copy of Vults inside this distro is older than this app, so its agents cannot be set up from here yet. It must be updated: turn the distro off and on again to copy this app's version into it."),
  "machine:gone": tk("The distro stopped answering before it was done. Check its state above, then try again."),
  "machine:timed_out": tk("The distro took too long to answer. Try again."),
  "machine:busy": tk("The distro is busy with other requests. Try again in a moment."),
  "machine:failed": tk("The distro answered something Vults could not read."),
};
const machineCode = (e: unknown): string => (e instanceof Error ? e.message : String(e)).trim();

/** A failure the user reads: a distro's own reason as its sentence, anything else as `failure`. */
export function machineFailure(sentence: string, e: unknown): string {
  const known = MACHINE_ERRORS[machineCode(e)];
  return known ? t(known) : failure(sentence, e);
}

/** An apply the distro never answered: the file may or may not have been written. */
export function writeUnconfirmed(e: unknown): string | null {
  const code = machineCode(e);
  return code === "machine:timed_out" || code === "machine:gone"
    ? t("The distro did not say whether it wrote the file. Its state is read again below: check it before trying again.")
    : null;
}

/** What Settings knows of one distro's agents while its bridge is connected. */
interface DistroAgents {
  scope: AgentScope;
  /** Why they cannot be listed (the distro's copy of Vults is older, it went away); null when they can. */
  blocked: string | null;
  /** The login shell did not answer: only the usual folders were searched. */
  shellSilent: boolean;
  checking: boolean;
}
const distroAgents = new Map<string, DistroAgents>();

/** Reads which agent CLIs the distro has and how each one's setup stands. `fresh` asks the
 *  distro's login shell again (Check again). */
async function readDistroAgents(ctx: SettingsPageContext, machine: string, fresh: boolean): Promise<void> {
  const known = distroAgents.get(machine);
  if (!known || known.checking) return;
  known.checking = true;
  ctx.render();
  const mine = known;
  try {
    const found = await Bridge.machineAgents(machine, fresh);
    mine.scope.present = new Set(found.present);
    mine.scope.unavailable = new Set(found.unavailable ?? []);
    mine.shellSilent = !found.login;
    mine.blocked = null;
  } catch (e) {
    mine.blocked = machineFailure(t("Could not read this distro's agents."), e);
  }
  mine.checking = false;
  // Forgotten meanwhile (the distro disconnected): its answer is of a bridge that is gone.
  if (distroAgents.get(machine) !== mine) return;
  ctx.render();
  if (!mine.blocked) for (const a of AGENTS) if (!mine.scope.panels.get(a.kind)?.pending) void refresh(ctx, a.kind, mine.scope);
}

/** What each agent can do in a distro: the doctor's rows read there (the CLI's place and
 *  version, its hooks), kept per distro while its bridge is connected. */
const distroDoctors = new Map<string, ReturnType<typeof createDoctor>>();
function distroDoctor(m: MachineRow): HTMLElement {
  let doctor = distroDoctors.get(m.machine);
  if (!doctor) {
    doctor = createDoctor((fresh) => Bridge.machineDoctor(m.machine, fresh));
    distroDoctors.set(m.machine, doctor);
    doctor.refresh();
  }
  const fold = disclosure(
    t("What each agent can do in {name}", { name: m.name }),
    el("p", { class: "note", text: t("What each agent in this distro can do with Vults: its CLI and version there, and its hooks. Asking runs each CLI found with --version, inside the distro.") }),
    doctor.element,
  );
  // Each distro's own fold: one opened must not open the others on the next repaint.
  fold.dataset.setting = `machine-doctor:${m.machine}`;
  return fold;
}

/** A distro's agents under its card, while it is connected: the same list, card and review as
 *  Settings → Agents, with the installer running inside the distro. */
export function distroAgentsSection(ctx: SettingsPageContext, m: MachineRow): HTMLElement[] {
  if (m.state.kind !== "connected") {
    // A new connection is a new bridge: what was read is of the old one.
    distroAgents.delete(m.machine);
    distroDoctors.delete(m.machine);
    return [];
  }
  let known = distroAgents.get(m.machine);
  if (!known) {
    known = { scope: { machine: m.machine, panels: newPanels(), present: null, selected: null }, blocked: null, shellSilent: false, checking: false };
    distroAgents.set(m.machine, known);
    // After this paint: reading repaints, and a paint must not start inside another.
    queueMicrotask(() => void readDistroAgents(ctx, m.machine, false));
  }
  const title = el("h3", { class: "shortcut-subtitle", text: t("Agents in {name}", { name: m.name }) });
  // What the search finds this part of the page by.
  title.dataset.setting = tk("Agents in this distro");
  if (known.blocked) {
    const alert = el("p", { class: "note error", text: known.blocked });
    alert.setAttribute("role", "alert");
    const again = button(t("Check again"), () => void readDistroAgents(ctx, m.machine, true));
    again.setAttribute("aria-label", t("Check {name} again", { name: m.name }));
    return [title, el("section", { class: "card read-state" }, alert, again)];
  }
  if (known.scope.present === null) {
    const wait = el("section", { class: "card read-state" }, el("p", { class: "note", text: t("Looking for agents in this distro…") }));
    wait.setAttribute("role", "status");
    return [title, wait];
  }
  const again = button(known.checking ? t("Checking…") : t("Check again"), () => void readDistroAgents(ctx, m.machine, true));
  again.setAttribute("aria-label", t("Check {name} again", { name: m.name }));
  again.disabled = known.checking;
  const section = el(
    "div",
    { class: "machine-agents" },
    title,
    el("p", { class: "note", text: t("Each install writes the agent's own configuration inside the distro, after you review the change. A dated backup is kept beside the file.") }),
    known.shellSilent ? el("p", { class: "note warn", text: t("This distro's login shell did not answer, so only the usual folders were searched. An agent installed elsewhere shows as not found.") }) : null,
    ...agentCards(ctx, known.scope),
    el("div", { class: "actions" }, again),
    distroDoctor(m),
  );
  section.dataset.machineAgents = m.machine;
  return [section];
}

/** One distro's group on Settings → Agents: its name, then its agents as on Machines, or why
 *  they cannot be listed now. */
export function distroAgentsGroup(ctx: SettingsPageContext, m: MachineRow): HTMLElement[] {
  // Connected: the list names its distro itself, as on Machines.
  if (m.state.kind === "connected") return distroAgentsSection(ctx, m);
  const title = el("h3", { class: "shortcut-subtitle", text: t("Agents in {name}", { name: m.name }) });
  // Not connected: nothing of its agents is known. Said, with the way to the page that fixes it.
  distroAgentsSection(ctx, m);
  const card = el(
    "section",
    { class: "card read-state" },
    el("p", { class: "note", text: t("This distro is not connected right now, so its agents cannot be listed. Check its state in Settings → Machines.") }),
    button(t("Machines"), () => ctx.choosePage("machines")),
  );
  card.setAttribute("role", "status");
  return [title, card];
}
