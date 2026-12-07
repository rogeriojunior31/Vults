import { AGENTS as REGISTRY } from "../../../agents";
import { brandMark } from "../../../brands";
import { Bridge, type ChatProvider, type InstallAgent, type MachineRow } from "../../../bridge";
import { el } from "../../../dom";
import { isCliEngine } from "../../../engines";
import { t } from "../../../i18n";
import { icon } from "../../../island/icons";
import { LABS, labOn } from "../../../labs";
import { machinesOn } from "../machines";
import { pageShown } from "../pages";
import { button, diff, disclosure, row, toggle, withDefault } from "../pieces";
import { listPane, type PaneGroup } from "../../../pane";
import { openAddAgent, repaintAddAgent } from "../add-agent";
import { capabilityRows } from "../doctor";
import { hasUsage, usageRow } from "../usage-rows";
import { modelsTable } from "../models-table";
import { agentSummary, dot, shortVersion, type Dot } from "../provider-status";
import { apiDetail, apiGroups } from "./agents-api";
import { distroAgentsGroup, machineFailure, writeUnconfirmed } from "./agents-distro";
import { agentStanding } from "./agent-standing";
import type { AgentScope, Panel, SettingsPageContext } from "./context";
import { badge, dropdown, howItWorks, quiet } from "./controls";

/** The agents Settings installs, from the registry; a retired one shows only while its hooks are still there, to remove
 *  them. */
export const AGENTS: { kind: InstallAgent; name: string; plugin: boolean; retired: boolean }[] = REGISTRY.filter((a) => a.setup !== "none").map(
  (a) => ({ kind: a.id as InstallAgent, name: a.name, plugin: a.setup === "plugin", retired: a.setup === "remove-only" }),
);

/** What the installer writes for an agent: hooks in its config, or a plugin file of ours. */
export const setupWord = (kind: InstallAgent): string => (AGENTS.find((a) => a.kind === kind)?.plugin ? "plugin" : "hooks");

export const newPanels = () => new Map<InstallAgent, Panel>(AGENTS.map((a) => [a.kind, { status: null, message: null, pending: null }]));

export async function refresh(ctx: SettingsPageContext, kind: InstallAgent, scope: AgentScope = ctx.local): Promise<void> {
  const { state } = ctx;
  const panel = scope.panels.get(kind)!;
  try {
    panel.status = await Bridge.installStatus(kind, scope.machine);
  } catch (e) {
    panel.message = { text: machineFailure(t("Could not read this agent's setup."), e), error: true };
    // Unreadable: that is for the Agents page to say (this computer's only: a distro's is on Machines).
    if (!state.navigated && !scope.machine) {
      state.navigated = true;
      state.page = "agents";
    }
  }
  if (!scope.machine) chooseStart(ctx);
  ctx.render();
}

/** Opened with no page asked for: Agents when an agent's hooks are older than this version, or
 *  none is installed yet (nothing works without them); General otherwise. An agent the user does
 *  not use is simply not installed, which is fine. Decided once every agent was read. */
function chooseStart(ctx: SettingsPageContext): void {
  const { state } = ctx;
  if (state.navigated) return;
  const all = [...ctx.local.panels.values()].map((p) => p.status);
  if (all.some((s) => s === null)) return;
  state.navigated = true;
  const work = all.some((s) => s?.outdated) || all.every((s) => !s?.installed);
  if (work && state.page !== "agents") {
    state.page = "agents";
    location.hash = state.page;
  }
}

async function preview(ctx: SettingsPageContext, kind: InstallAgent, install: boolean, scope: AgentScope = ctx.local): Promise<void> {
  const panel = scope.panels.get(kind)!;
  panel.message = null;
  try {
    panel.pending = { install, preview: await Bridge.installPreview(kind, install, scope.machine) };
  } catch (e) {
    panel.message = { text: machineFailure(t("Could not prepare the review."), e), error: true };
  }
  await refresh(ctx, kind, scope);
}

async function apply(ctx: SettingsPageContext, kind: InstallAgent, scope: AgentScope = ctx.local): Promise<void> {
  const panel = scope.panels.get(kind)!;
  if (!panel.pending) return;
  const { install, preview: pendingPreview } = panel.pending;
  panel.pending = null;
  try {
    const backup = await Bridge.installApply(kind, install, pendingPreview.fingerprint, scope.machine);
    const plugin = setupWord(kind) === "plugin";
    const done = plugin ? (install ? t("Plugin installed.") : t("Plugin removed.")) : install ? t("Hooks installed.") : t("Hooks removed.");
    panel.message = { text: backup ? t("{done} Backup: {path}", { done, path: backup }) : done, error: false };
  } catch (e) {
    // A distro that never said whether it wrote: the state below is read again, and says.
    panel.message = { text: writeUnconfirmed(e) ?? machineFailure(t("Could not write the file."), e), error: true };
  }
  await refresh(ctx, kind, scope);
}

const tone = (d: Dot) => (d === "ok" ? "ok" : d === "warn" ? "warn" : "off");

/** How to use it once set up, one sentence per agent (none for most), kept as data beside the registry. */
export const HOW: Partial<Record<InstallAgent, () => string>> = {
  opencode: () => t("OpenCode loads a plugin, not hooks: restart it after installing. Answer permissions on the island or in OpenCode; in OpenCode 2, questions only in its terminal."),
  hermes: () => t("After installing, run hermes plugins enable vults and open a new Hermes session. Sessions, tools and changes show in Flock; permissions and questions stay in Hermes."),
  qwen: () => t("Restart Qwen Code after installing. Permissions show on the island, then in Qwen's terminal if unanswered. Questions stay in its terminal."),
  copilot: () => t("Vults adds its own file to ~/.copilot/hooks/. Restart Copilot after installing. Permissions show on the island, then in Copilot's terminal if unanswered."),
  cursor: () => t("One hooks file for the editor and cursor-agent; other hooks in it stay. Cursor asks permissions itself. Restart Cursor after installing."),
  droid: () => t("Hooks run in Droid's CLI; Droid asks permissions in its own prompt. Restart Droid after installing."),
  kimi: () => t("Hooks go in Kimi's config.toml, beside your settings; Kimi asks permissions itself. Restart Kimi after installing."),
  grok: () => t("Vults adds its own file to ~/.grok/hooks/; Grok asks permissions itself. Restart Grok after installing."),
};

/** The card's title: the agent's mark and name, as in the list. */
const cardTitle = (kind: InstallAgent, name: string) => el("div", { class: "card-title brand-title" }, brandMark(kind, name, 20), el("span", { text: name }));

function agentCard(ctx: SettingsPageContext, kind: InstallAgent, name: string, found = true, scope: AgentScope = ctx.local): HTMLElement {
  const { state } = ctx;
  const { status: s, message, pending } = scope.panels.get(kind)!;
  // An agent with no Linux build has nothing to install in a distro: said, with no button.
  if (scope.unavailable?.has(kind)) {
    return el(
      "section",
      { class: "card" },
      cardTitle(kind, name),
      el("p", { class: "note", text: t("{name} is not available on Linux, so it cannot run in a WSL distro. Nothing is installed for it here.", { name }) }),
    );
  }
  const notice = message ? el("p", { class: message.error ? "note error" : "note ok", text: message.text }) : null;
  // Not read yet, or it could not be: a failure says so with Try again, else the card waits.
  if (!s)
    return el(
      "section",
      { class: "card" },
      cardTitle(kind, name),
      notice ?? el("p", { class: "note", text: t("Checking…") }),
      message?.error ? el("div", { class: "actions" }, button(t("Try again"), () => void refresh(ctx, kind, scope))) : null,
    );

  const summary = agentSummary(s, snapshotOf(ctx, kind, scope));
  const codexHelp = s.codex?.error
    ? el("p", { class: "note error", text: t("Vults can't read Codex's config.toml, so it can't see Codex's hooks: {error}", { error: s.codex.error }) })
    : s.codex && s.installed && !s.codex.hooksDisabled && s.codex.untrusted > 0
      ? el("p", {
          class: "note warn",
          text: t("Codex runs only hooks you trust and turn on: open Codex, type /hooks and trust or turn on the {n} Vults hooks.", { n: s.codex.untrusted }),
        })
      : null;
  // Installing would be refused (`install_blocked` in installer.rs): say why instead of offering it.
  const updateHelp =
    kind === "gemini"
      ? null
      : s.installBlocked
        ? el("p", { class: "note warn", text: s.installBlocked })
        : s.installed && s.outdated
          ? el("p", {
              class: "note warn",
              text: s.otherHookPath
                ? t("These hooks report to another copy of Vults, at {path}. Update them to use this app.", { path: s.otherHookPath })
                : kind === "claude"
                  ? t("These hooks are outdated. Update them to answer Claude Code from the island.")
                  : kind === "opencode"
                    ? t("This plugin is outdated. Update it, then restart OpenCode.")
                    : t("These hooks are outdated. Update them to get every island feature."),
            })
          : null;
  // The plan's usage reaches the island only through a statusLine of ours.
  const usageHelp =
    s.installed && s.statusLine === "none"
      ? howItWorks(t("Reinstall the hooks to see your plan's usage on the island. It adds a hidden status line to Claude Code."))
      : s.statusLine === "theirs"
        ? el("p", {
            class: "note",
            text: s.installed
              ? t("Reinstall the hooks to see your plan's usage on the island too. Your status line stays; removing the hooks restores it.")
              : t("Installing the hooks also shows your plan's usage on the island. Your status line stays; removing the hooks restores it."),
          })
        : null;
  const review = pending
    ? el(
        "div",
        { class: "review" },
        el("div", { class: "review-title", text: pending.install ? t("Review the install") : t("Review the removal") }),
        pending.preview.diff ? diff(pending.preview.diff) : howItWorks(t("Nothing to change.")),
        el(
          "div",
          { class: "actions" },
          button(t("Cancel"), () => {
            scope.panels.get(kind)!.pending = null;
            ctx.render();
          }),
          pending.preview.diff ? button(t("Write the file"), () => void apply(ctx, kind, scope), true) : null,
        ),
      )
    : null;

  return el(
    "section",
    { class: "card" },
    el("div", { class: "card-head" }, cardTitle(kind, name), badge(summary.headline, s.error || s.codex?.error || s.codex?.hooksDisabled ? "error" : tone(summary.dot))),
    el("div", { class: "path", text: s.configPath }),
    s.hookReady ? null : el("p", { class: "note error", text: t("The hook relay is missing at {path}.", { path: s.hookPath }) }),
    s.error ? el("p", { class: "note error", text: s.error }) : null,
    codexHelp,
    updateHelp,
    usageHelp,
    kind === "gemini"
      ? el("p", {
          class: "note warn",
          text: t("Gemini CLI is no longer supported; Antigravity replaced it. Remove its hooks from Gemini's settings."),
        })
      : kind === "antigravity"
        ? el(
            "div",
            {},
            howItWorks(t("Hooks watch Antigravity's CLI, desktop and IDE sessions. Cost and context come only from the CLI's status line, which keeps your old command.")),
            // The switch is this computer's Antigravity's: a distro's rules are not read yet.
            s.installed && !scope.machine
              ? row(
                  t("Approve commands from the island"),
                  t("Shell commands no Antigravity rule covers wait on a card: Allow runs, Deny stops, no answer falls back to Antigravity's prompt. Older hooks need Update hooks… first."),
                  toggle(withDefault("antigravityApprovals", state.antigravityApprovals), async (on) => {
                    await Bridge.setAntigravityApprovals(on);
                    state.antigravityApprovals = on;
                  }),
                )
              : null,
          )
        : HOW[kind]
          ? howItWorks(HOW[kind]!())
          : null,
    notice,
    s.error || pending
      ? null
      : el(
          "div",
          { class: "actions" },
          s.installBlocked
            ? null
            : button(
                setupWord(kind) === "plugin"
                  ? s.outdated
                    ? t("Update plugin…")
                    : s.installed
                      ? t("Reinstall plugin…")
                      : t("Install plugin…")
                  : s.outdated
                    ? t("Update hooks…")
                    : s.installed
                      ? t("Reinstall hooks…")
                      : t("Install hooks…"),
                () => void preview(ctx, kind, true, scope),
                // An agent that is not on this computer has nothing due: its install stays a plain button.
                (found && !s.installed) || s.outdated || usageHelp !== null,
              ),
          s.installed ? quiet(button(setupWord(kind) === "plugin" ? t("Remove plugin…") : t("Remove hooks…"), () => void preview(ctx, kind, false, scope))) : null,
        ),
    review,
  );
}

/** An engine's models: what a new conversation starts with, then the table of favorites and of the
 *  ones the chat's picker leaves out (kept on this computer). */
function engineModelRows(ctx: SettingsPageContext, engine: ChatProvider): HTMLElement[] {
  const { state } = ctx;
  const known = state.engineModels.get(engine);
  const load = () => {
    state.engineModels.set(engine, { models: null, failed: false, filter: "", def: null });
    ctx.render();
    void Promise.all([Bridge.chatModels(engine), Bridge.chatPick(null).catch(() => ({}) as Record<string, { model?: string | null }>)]).then(
      ([models, picks]) => {
        const key = engine.startsWith("acp:") ? engine.slice(4) : engine;
        // None picked: the model its CLI runs by default, named like any other.
        state.engineModels.set(engine, { models, failed: false, filter: "", def: picks[key]?.model ?? models.find((m) => m.default)?.id ?? null });
        ctx.render();
      },
      () => {
        state.engineModels.set(engine, { models: [], failed: true, filter: "", def: null });
        ctx.render();
      },
    );
  };
  if (!known) return [row(t("Models"), t("What this engine offers in the chat, and which ones its picker shows."), button(t("Show models"), load))];
  if (!known.models) return [row(t("Models"), t("Reading the models…"), el("span"))];
  if (known.failed || !known.models.length)
    return [row(t("Models"), known.failed ? t("This engine did not list its models.") : t("This engine lists no models."), button(t("Read again"), load))];
  const models = known.models;
  const def = known.def ? models.find((m) => m.id === known.def)?.label ?? known.def : t("Default model");
  return [
    row(t("Models"), t("New conversations start with {model}.", { model: def }), button(t("Read again"), load)),
    // Only Claude Code and Codex take any id they are given; an ACP agent runs what it lists.
    modelsTable({ engine, def: known.def, custom: isCliEngine(engine), models: models.map((m) => ({ id: m.id, label: m.label, efforts: m.efforts.length })) }),
  ];
}

function agentEngine(ctx: SettingsPageContext, kind: string): HTMLElement | null {
  const { state } = ctx;
  const id = isCliEngine(kind) ? kind : `acp:${kind}`;
  const lab = LABS.find((l) => l.id === `acp-${kind}`);
  if (!state.engines && !state.enginesLoading && !state.enginesNote) ctx.checkEngines();
  const listed = isCliEngine(id) || (state.engines?.acp ?? []).some((a) => a.id === id);
  const head = el("h3", { class: "shortcut-subtitle", text: t("In Zeca's chat") });
  if (lab && !labOn(state.labs, lab.id))
    return el(
      "div",
      { class: "agent-engine" },
      head,
      el("div", { class: "row" }, el("div", { class: "row-text" }, el("div", { class: "row-about", text: t("It joins the chat once you turn it on in Labs.") })), button(t("Labs"), () => ctx.choosePage("labs"))),
    );
  if (!listed || !state.engines) return state.engines || lab ? null : el("div", { class: "agent-engine" }, head, el("p", { class: "note", text: t("Checking the engines…") }));
  // Where it stands, its sign-in and Check again are in the status row above.
  return el("div", { class: "agent-engine" }, head, ...engineModelRows(ctx, id as ChatProvider));
}

/** More items in the same list, with their own detail: this computer's API providers. */
export interface ExtraItems {
  groups: PaneGroup[];
  detail: (id: string) => HTMLElement[];
}

export function agentCards(ctx: SettingsPageContext, scope: AgentScope = ctx.local, extra?: ExtraItems): HTMLElement[] {
  const { panels } = scope;
  // A distro's words say "this distro" where this computer's say "this computer".
  const distro = scope.machine !== null;
  const listed = AGENTS.filter((a) => !a.retired || panels.get(a.kind)?.status?.installed || panels.get(a.kind)?.message);
  const known = scope.present;
  const here = (a: (typeof AGENTS)[number]) => {
    const p = panels.get(a.kind);
    return !known || known.has(a.kind) || !!p?.status?.installed || !!p?.status?.error || !!p?.message || !!p?.pending;
  };
  // No Linux build: its own group in a distro, never among what could be installed there.
  const noBuild = listed.filter((a) => scope.unavailable?.has(a.kind));
  const found = listed.filter((a) => here(a) && !noBuild.includes(a));
  const others = listed.filter((a) => !here(a) && !noBuild.includes(a));
  const due = listed.filter((a) => panels.get(a.kind)?.status?.outdated).length;
  // As t3code lists its providers: what is connected first, then what is here to set up, then the rest.
  const connected = found.filter((a) => !a.retired && panels.get(a.kind)?.status?.installed);
  const toSetUp = found.filter((a) => !a.retired && !panels.get(a.kind)?.status?.installed);
  const retired = found.filter((a) => a.retired);
  const groups: [string, typeof found][] = [
    [t("Connected to Vults"), connected],
    [known ? (distro ? t("In this distro, not connected yet") : t("On this computer, not connected yet")) : distro ? t("Checking this distro…") : t("Checking this computer…"), toSetUp],
    [t("No longer supported"), retired],
    [distro ? t("Not found in this distro") : t("Not found on this computer"), others],
    [t("Not available on Linux"), noBuild],
  ];
  const all = groups.flatMap(([, list]) => list);
  const extraIds = extra?.groups.flatMap((g) => g.items.map((i) => i.id)) ?? [];
  if (!all.some((a) => a.kind === scope.selected) && !extraIds.includes(scope.selected ?? "")) scope.selected = all[0]?.kind ?? extraIds[0] ?? null;
  const stateOf = (a: (typeof AGENTS)[number]): [string, Dot] => {
    const s = panels.get(a.kind)?.status;
    if (noBuild.includes(a)) return [t("Not available on Linux"), "off"];
    if (a.retired) return [t("No longer supported"), "warn"];
    // Until the scan says what is here, an agent is not called "not connected": it may not be installed.
    if (!s?.installed && !s?.error && !known) return [t("Checking…"), "unknown"];
    if (!s?.installed && !s?.error && others.includes(a)) return [distro ? t("Not in this distro") : t("Not on this computer"), "off"];
    const summary = agentSummary(s, snapshotOf(ctx, a.kind, scope));
    return [summary.headline, summary.dot];
  };
  // Nothing read yet: muted rows until the first answer.
  const loading = !known && listed.every((a) => !panels.get(a.kind)?.status && !panels.get(a.kind)?.message);
  const chosen = loading ? undefined : all.find((a) => a.kind === scope.selected);
  const pane = listPane({
    label: distro ? t("Agents in this distro") : t("Agents"),
    listClass: "agent-list",
    activation: "follow",
    selected: scope.selected,
    loading,
    groups: [
      ...(loading ? [] : groups).map(([label, agents]) => ({
      label,
      items: agents.map((a) => {
        const [line, kind] = stateOf(a);
        return {
          id: a.kind,
          mark: brandMark(a.kind, a.name, 18),
          name: a.name,
          line,
          version: panels.get(a.kind)?.status?.installed ? shortVersion(snapshotOf(ctx, a.kind, scope)?.version) : undefined,
          dot: dot(kind),
          setting: distro ? `machine-agent:${scope.machine}:${a.kind}` : `agent:${a.kind}`,
        };
      }),
      })),
      ...(extra?.groups ?? []),
    ],
    choose: (id) => {
      scope.selected = id;
      ctx.render();
    },
    detailClass: chosen ? "agent-detail" : undefined,
    // This computer's list ends in the way to add one, as the header's button does.
    footer: distro ? null : el("button", { class: "provider-add", onclick: () => openAddAgent(ctx) }, icon("plus", 14, 2), el("span", { text: t("Add agent") })),
    detail:
      extra && extraIds.includes(scope.selected ?? "")
        ? extra.detail(scope.selected!)
        : !chosen
          ? [el("p", { class: "note", text: loading ? t("Checking this computer…") : t("No supported agent found. Install one, then reopen this page.") })]
          : // An agent with no build here cannot run: nothing stands to check, so only its card says so.
            noBuild.includes(chosen)
            ? [agentCard(ctx, chosen.kind, chosen.name, false, scope)]
            : [
                agentCard(ctx, chosen.kind, chosen.name, !others.includes(chosen), scope),
                el("h3", { class: "detail-section", text: t("Status") }),
                agentStanding(ctx, chosen.kind, scope.machine?.replace(/^wsl:/, "") ?? null),
                // Its plan usage is turned on where the agent is (also in General).
                !distro && hasUsage(chosen.kind) ? el("div", { class: "rows agent-usage-row" }, usageRow(ctx, chosen.kind)) : null,
                distro ? null : capabilities(ctx, chosen.kind),
                distro ? null : agentEngine(ctx, chosen.kind),
              ],
  });
  pane.dataset.agentsOf = scope.machine ?? "local";
  return [
    ...(due
      ? [el("p", { class: "note warn with-icon" }, icon("warning", 14, 2), el("span", { text: due === 1 ? t("1 agent needs an update.") : t("{n} agents need an update.", { n: due }) }))]
      : connected.length
        ? [el("p", { class: "note ok with-icon" }, icon("check", 14, 2), el("span", { text: t("All connected agents are up to date.") }))]
        : []),
    el("section", { class: "card provider-card" }, pane),
  ];
}

/** Where its CLI stood at the last check, on this computer or in the scope's distro. */
const snapshotOf = (ctx: SettingsPageContext, kind: string, scope: AgentScope) =>
  ctx.state.providers?.find((x) => x.id === kind && (x.distro ?? null) === (scope.machine?.replace(/^wsl:/, "") ?? null));

/** What this agent can do with Vults (the doctor's facts), folded under its detail. */
function capabilities(ctx: SettingsPageContext, kind: string): HTMLElement | null {
  const facts = ctx.state.doctorRows?.find((r) => r.id === kind);
  if (!facts) return null;
  const fold = disclosure(t("What it can do"), el("div", { class: "rows" }, ...capabilityRows(facts)));
  fold.classList.add("agent-capabilities");
  return fold;
}

const sinceText = (ms: number) => {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 60 ? t("Checked just now") : s < 3600 ? t("Checked {n} min ago", { n: Math.round(s / 60) }) : t("Checked {n} h ago", { n: Math.round(s / 3600) });
};

/** The one Check again on the page: every agent here, their sign-in and what they can do. */
function checkedBar(ctx: SettingsPageContext, local: boolean): HTMLElement {
  const { state } = ctx;
  const latest = Math.max(0, ...(state.providers ?? []).map((p) => p.checkedMs));
  const busy = state.enginesLoading;
  const again = el("button", { class: "btn quiet with-icon checked-again" }, icon("refresh", 14, 2), el("span", { text: busy ? t("Checking…") : latest ? sinceText(latest) : t("Check again") }));
  again.setAttribute("aria-label", t("Check every agent again"));
  again.setAttribute("aria-busy", String(busy));
  again.disabled = busy;
  again.addEventListener("click", () => {
    ctx.checkEngines(true);
    ctx.doctor.refresh(true);
    for (const a of AGENTS) void refresh(ctx, a.kind);
  });
  // Adding is for this computer: a distro's agents are installed from its own list.
  const add = local ? el("button", { class: "btn quiet with-icon add-agent-open", onclick: () => openAddAgent(ctx) }, icon("plus", 14, 2), el("span", { text: t("Add agent") })) : null;
  // A distro's list brings its own title; this computer's is here.
  return el("div", { class: "agents-bar" }, local ? el("h2", { class: "settings-group-title", text: t("Agents on this computer") }) : el("span"), el("div", { class: "agents-bar-actions" }, add, again));
}

/** What is set once for every agent here, folded at the page's end: today, settling idle
 *  conversations (with its Lab, T7: off, nothing is released). Empty, it is not drawn. */
function advanced(ctx: SettingsPageContext): HTMLElement | null {
  const { state } = ctx;
  const rows: HTMLElement[] = [];
  if (labOn(state.labs, "resume-after-limit")) {
    const days = (n: number) => (n === 1 ? t("After 1 day") : t("After {n} days", { n }));
    rows.push(
      row(
        t("Settle idle conversations"),
        t("A conversation left this long releases its engine's process. Nothing is deleted: your next message there resumes it."),
        dropdown<number | null>(
          [{ value: null, label: t("Never") }, ...[1, 3, 7, 14, 30].map((n) => ({ value: n, label: days(n) }))],
          state.chatSettleDays,
          async (v) => {
            await Bridge.setChatSettleDays(v);
            state.chatSettleDays = v;
          },
        ),
      ),
    );
  }
  if (!rows.length) return null;
  const fold = disclosure(t("Advanced"), el("div", { class: "rows" }, ...rows));
  fold.classList.add("agents-advanced");
  return fold;
}

/** This computer and each distro turned on, as tabs over the one list. */
function machineTabs(ctx: SettingsPageContext, distros: MachineRow[]): HTMLElement {
  const { state } = ctx;
  const tabs = el("div", { class: "segmented machine-tabs" });
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", t("Machine"));
  const tab = (label: string, machine: string | null) => {
    const on = state.agentsMachine === machine;
    const b = el("button", { class: on ? "on" : "", text: label });
    b.setAttribute("aria-pressed", String(on));
    b.addEventListener("click", () => {
      state.agentsMachine = machine;
      ctx.render();
    });
    return b;
  };
  tabs.append(tab(t("This computer"), null), ...distros.map((m) => tab(m.name, m.machine)));
  // The page stretches its children: the row does, the tabs keep their own width.
  return el("div", { class: "machine-tabs-row" }, tabs);
}

export function agentsPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  if (!state.doctorAsked) {
    state.doctorAsked = true;
    ctx.doctor.refresh();
  }
  const distros = pageShown("machines", state.labs) ? machinesOn() : [];
  if (!distros.some((m) => m.machine === state.agentsMachine)) state.agentsMachine = null;
  const shown = distros.find((m) => m.machine === state.agentsMachine);
  repaintAddAgent();
  return [
    el("h1", { text: t("Agents") }),
    el("p", {
      class: "lede",
      text: t("Every agent and provider in one place: what Vults watches in your flock, and what runs Zeca's chat."),
    }),
    checkedBar(ctx, !shown),
    ...(distros.length ? [machineTabs(ctx, distros)] : []),
    ...(shown ? distroAgentsGroup(ctx, shown) : agentCards(ctx, ctx.local, { groups: apiGroups(ctx), detail: (id) => apiDetail(ctx, id) })),
    shown ? null : advanced(ctx),
  ].filter((x): x is HTMLElement => x !== null);
}
