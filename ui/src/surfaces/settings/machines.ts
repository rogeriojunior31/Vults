// Settings → Machines: this computer, and each WSL distro whose agents Vults may show. A distro is
// turned on by a click that says first what is copied into it; it stays off until then.
import { Bridge, type MachineRow, type MachineStep, type MachinesView } from "../../bridge";
import { failure } from "../../errors";
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { button, confirmed, disclosure, row, toggle } from "./pieces";

let view: MachinesView | null = null;
/** The last read failed: the page says so, with a retry, instead of looking empty. */
let readFailed = false;
/** Distros with a command on its way: their buttons wait. */
const busy = new Set<string>();
/** What the last command on a distro said when it failed, shown in that distro's card. */
const errors = new Map<string, string>();
let rerender: () => void = () => {};

/** Reads the machines; `refresh` asks WSL for its distros again (on opening the page, on Refresh). */
export async function refreshMachines(render: () => void, refresh = true): Promise<void> {
  rerender = render;
  try {
    view = await Bridge.machinesList(refresh);
    readFailed = false;
  } catch {
    view = null;
    readFailed = true;
  }
  rerender();
}

/** The distros turned on, as last read: where a policy may hold, and whose agents Settings →
 *  Agents lists under this computer's. Empty until the machines were read. */
export const machinesOn = (): MachineRow[] => (view?.wsl === "ready" ? view.distros.filter(m => m.enabled && m.state.kind !== "missing" && m.state.kind !== "wsl1") : []);

/** A state changed in the app: the page follows it live. */
export function machinesEvent(next: MachinesView): void {
  view = next;
  rerender();
}

/** The step a connection stopped at, in words. */
const STEP: Record<MachineStep, string> = {
  start: tk("The distro could not be started."),
  hello: tk("Vults started in the distro but did not answer."),
  socket: tk("Vults could not open the socket that agents reach it through."),
  version: tk("The distro still speaks another version, even after being replaced."),
  copy: tk("The two programs could not be copied into the distro."),
  ended: tk("The connection kept ending."),
};

/** A distro's state as a whole sentence. */
function stateWords(m: MachineRow): string {
  const s = m.state;
  switch (s.kind) {
    case "off": return m.running ? t("Off. The distro is running.") : t("Off. The distro is stopped.");
    case "wsl1": return t("This is a WSL 1 distro. Only WSL 2 distros can be turned on: convert it with wsl --set-version {name} 2.", { name: m.name });
    case "missing": return t("This distro no longer exists. Its saved rules are kept until you forget this machine.");
    case "not_installed": return s.failed ? t(STEP.copy) : t("On, but the two programs are not in the distro yet.");
    case "installing": return t("Copying the two programs into the distro…");
    case "starting": return t("Starting, attempt {n}. It may take a while when the distro has to start first.", { n: s.attempt });
    case "connected": return t("Connected as {user}. Build {build}, bridge protocol {bridge}, hook protocol {hook}.", { user: s.user, build: s.build, bridge: s.bridge, hook: s.hook });
    case "updating": return s.relaying
      ? t("Another version ({build}) was found in the distro and is being replaced. Its sessions still arrive meanwhile.", { build: s.build })
      : t("Another version ({build}) was found in the distro and is being replaced. Its sessions arrive once that is done.", { build: s.build });
    case "reconnecting": return t("Reconnecting, attempt {n}. {why}", { n: s.attempt, why: t(STEP[s.step]) });
    case "failed": return t(STEP[s.step]);
  }
}

/** Runs one command on a distro: its buttons wait, and a failure is said in its card. */
function run(machine: string, call: () => Promise<MachinesView>, failed: string): Promise<void> {
  if (busy.has(machine)) return Promise.resolve();
  busy.add(machine);
  errors.delete(machine);
  rerender();
  return call().then(next => { view = next; }, e => { errors.set(machine, failure(failed, e)); }).finally(() => {
    busy.delete(machine);
    rerender();
  });
}

/** Each distro's Forget, kept across repaints: a state that changes on its own (a reconnection)
 *  must not take the question away while the user reads it. Built again when its words change. */
const forgets = new Map<string, { key: string; node: HTMLElement }>();
function forgetOf(m: MachineRow): HTMLElement {
  const label = t("Forget this machine");
  const key = `${m.rules}|${m.projects}|${m.policies}|${label}`;
  const kept = forgets.get(m.machine);
  if (kept?.key === key) return kept.node;
  const node = disclosure(t("Saved rules and choices"),
    el("p", { class: "note", text: t("Saved for this machine: Always rules, {rules}; policies, {policies}; project choices, {projects}.", { rules: m.rules, policies: m.policies, projects: m.projects }) }),
    confirmed(
      t("Forget this machine…"),
      t("This removes what Vults saved for this machine: its Always rules ({rules}), its policies ({policies}) and its project choices ({projects}). Connections go back to this computer's GitHub CLI if they used this distro's. The distro itself is not touched. A distro created again under the same name is the same machine, and its rules would answer there again: forgetting is how you clear them.", { rules: m.rules, policies: m.policies, projects: m.projects }),
      label,
      () => run(m.machine, () => Bridge.machineForget(m.machine), t("Could not forget this machine.")),
    ));
  // Each distro's own disclosure: one opened must not open the others on the next repaint.
  node.dataset.setting = `machine-saved:${m.machine}`;
  forgets.set(m.machine, { key, node });
  return node;
}

function distroCard(m: MachineRow): HTMLElement {
  const waiting = busy.has(m.machine);
  const kind = m.state.kind;
  const copyFailed = m.state.kind === "not_installed" && m.state.failed;
  const controls: HTMLElement[] = [];
  if (m.default) controls.push(el("span", { class: "badge off", text: t("Default distro") }));
  if (kind === "wsl1") controls.push(el("span", { class: "badge off", text: "WSL 1" }));
  // A copy that failed is tried again by the same consent: the user already gave it.
  if (kind === "failed" || copyFailed) {
    const retry = button(t("Retry"), () => void run(m.machine, () => copyFailed ? Bridge.machineEnable(m.machine) : Bridge.machineRetry(m.machine), t("Could not retry this distro.")));
    retry.setAttribute("aria-label", t("Retry {name}", { name: m.name }));
    retry.disabled = waiting;
    controls.push(retry);
  }
  // Only a WSL 2 distro that still exists can be turned on; one that is on can always be turned off.
  if (m.enabled) {
    const off = button(t("Turn off"), () => void run(m.machine, () => Bridge.machineDisable(m.machine), t("Could not turn off this distro.")));
    off.setAttribute("aria-label", t("Turn off {name}", { name: m.name }));
    off.disabled = waiting;
    controls.push(off);
  } else if (kind !== "wsl1" && kind !== "missing") {
    const on = button(t("Turn on"), () => void run(m.machine, () => Bridge.machineEnable(m.machine), t("Could not turn on this distro.")), true);
    on.setAttribute("aria-label", t("Turn on {name}", { name: m.name }));
    on.disabled = waiting;
    controls.push(on);
  }
  const main = row(m.name, stateWords(m), el("div", { class: "inline" }, ...controls));
  // The state changes on its own: a screen reader hears it without the focus moving.
  const state = main.querySelector<HTMLElement>(".row-about");
  state?.setAttribute("role", "status");
  state?.setAttribute("aria-live", "polite");
  const error = errors.get(m.machine);
  const alert = error ? el("p", { class: "note error", text: error }) : null;
  alert?.setAttribute("role", "alert");
  const forget = forgetOf(m);
  // Which `gh` Connections use is the user's choice per machine: this distro's, with its own
  // login, or this computer's. One machine at a time; it holds while the distro is on.
  const gh = m.enabled && kind !== "wsl1" && kind !== "missing"
    ? row(t("GitHub CLI for Connections"),
        m.gh
          ? t("Connections use the GitHub CLI (gh) installed in this distro, with its own login, while the distro is connected. Turn this off to use this computer's.")
          : t("Connections use this computer's GitHub CLI (gh). Turn this on to use the one installed in this distro instead, with its own login."),
        toggle(m.gh, on => Bridge.machineGh(m.machine, on).then(next => { view = next; rerender(); })))
    : null;
  gh?.querySelector("input")?.setAttribute("aria-label", t("Use the GitHub CLI of {name} for Connections", { name: m.name }));
  // GitLab's `glab` the same way, chosen apart: its login may be in another place than gh's.
  const glab = m.enabled && kind !== "wsl1" && kind !== "missing"
    ? row(t("GitLab CLI for Connections"),
        m.glab
          ? t("Connections use the GitLab CLI (glab) installed in this distro, with its own login, while the distro is connected. Turn this off to use this computer's.")
          : t("Connections use this computer's GitLab CLI (glab). Turn this on to use the one installed in this distro instead, with its own login."),
        toggle(m.glab, on => Bridge.machineGlab(m.machine, on).then(next => { view = next; rerender(); })))
    : null;
  glab?.querySelector("input")?.setAttribute("aria-label", t("Use the GitLab CLI of {name} for Connections", { name: m.name }));
  const card = el("section", { class: "card rows" },
    main,
    gh,
    glab,
    // Said before the first click: what the click copies, and where (the consent it gives).
    !m.enabled && kind !== "wsl1" && kind !== "missing"
      ? el("div", { class: "row" }, el("p", { class: "note", text: t("Turning this on copies two programs, vults-wsl and vults-hook, to ~/.vults/bin inside the distro. Nothing else in the distro is changed, and no agent's configuration is touched. Later updates of those two programs happen without a new click.") }))
      : null,
    alert ? el("div", { class: "row" }, alert) : null,
    el("div", { class: "row" }, forget));
  card.dataset.machine = m.machine;
  return card;
}

/** What the page shows while the Lab is off: where to turn it on, and nothing else. */
export function machinesOff(openLabs: () => void): HTMLElement[] {
  return [
    el("h1", { text: t("Machines") }),
    el("section", { class: "card rows" },
      el("div", { class: "row" },
        el("div", { class: "row-text" }, el("div", { class: "row-about", text: t("Machines opens once you turn on Agents in WSL in Settings → Labs.") })),
        button(t("Labs"), openLabs))),
  ];
}

/** `agentsOf` draws a distro's agents under its card (Settings' own agents list, in `main.ts`). */
export function machinesPage(agentsOf: (m: MachineRow) => HTMLElement[] = () => []): HTMLElement[] {
  const head = [
    el("h1", { text: t("Machines") }),
    el("p", { class: "lede", text: t("Where your agents run: this computer, and the WSL distros you turn on here.") }),
    el("section", { class: "card rows" },
      row(t("This computer"), t("This Windows PC, where Vults runs. Its agents are always shown."), el("span", { class: "badge ok", text: t("Always on") }))),
    el("h2", { class: "settings-group-title", text: t("WSL distros") }),
  ];
  const state = (text: string, failed: boolean, retry?: () => void): HTMLElement => {
    const card = el("section", { class: "card read-state" },
      el("p", { class: failed ? "note error" : "note", text }),
      retry ? button(t("Try again"), retry) : null);
    card.setAttribute("role", failed ? "alert" : "status");
    return card;
  };
  const again = () => void refreshMachines(rerender);
  if (!view) return [...head, readFailed ? state(t("Could not read the machines."), true, again) : state(t("Looking for WSL distros…"), false)];
  if (view.wsl === "not_installed") return [...head, state(t("WSL is not installed on this computer."), false)];
  if (view.wsl === "unsupported") return [...head, state(t("WSL distros exist only on Windows."), false)];
  if (view.wsl === "failed") return [...head, state(t("Could not list the WSL distros."), true, again)];
  const refresh = el("div", { class: "actions" }, button(t("Refresh"), again));
  if (!view.distros.length) return [...head, state(t("No WSL distro was found on this computer."), false), refresh];
  return [
    ...head,
    // Once for the section: what a distro that is on costs, and how to stop paying it.
    el("p", { class: "note", text: t("A distro you turn on is started with Vults and kept running, and uses memory, while Vults runs. Turning it off here stops Vults' bridge, so WSL can stop the distro.") }),
    ...view.distros.flatMap(m => [distroCard(m), ...agentsOf(m)]),
    refresh,
  ];
}
