import { AGENTS as REGISTRY } from "../../../agents";
import { brandMark } from "../../../brands";
import { Bridge, type ApiProvider, type ChatProvider, type InstallAgent, type InstallStatus } from "../../../bridge";
import { el } from "../../../dom";
import { failure } from "../../../errors";
import { t } from "../../../i18n";
import { icon } from "../../../island/icons";
import { LABS, labOn } from "../../../labs";
import { readHiddenModels, setModelHidden } from "../../../model-prefs";
import { machinesOn } from "../machines";
import { pageShown } from "../pages";
import { button, confirmed, diff, disclosure, row, saveSetting, toggle, withDefault } from "../pieces";
import { acpSummary, apiSummary, dot, engineSummary } from "../provider-status";
import { distroAgentsGroup, machineFailure, writeUnconfirmed } from "./agents-distro";
import type { AgentScope, Panel, SettingsPageContext } from "./context";
import { badge, howItWorks, quiet } from "./controls";

/** The agents Settings installs, from the registry; a retired one shows only while its hooks are still there, to remove
 *  them. */
export const AGENTS: { kind: InstallAgent; name: string; plugin: boolean; retired: boolean }[] = REGISTRY.filter((a) => a.setup !== "none").map(
  (a) => ({ kind: a.id as InstallAgent, name: a.name, plugin: a.setup === "plugin", retired: a.setup === "remove-only" }),
);

/** What the installer writes for an agent: hooks in its config, or a plugin file of ours. */
const setupWord = (kind: InstallAgent): string => (AGENTS.find((a) => a.kind === kind)?.plugin ? "plugin" : "hooks");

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

function agentStatus(s: InstallStatus): HTMLElement {
  if (s.error) return badge(t("Can't read"), "error");
  if (!s.installed) return badge(t("Not installed"), "off");
  if (s.codex?.error) return badge(t("Codex's config unreadable"), "error");
  if (s.codex?.hooksDisabled) return badge(t("Hooks off in Codex"), "error");
  if (s.codex && s.codex.untrusted > 0) return badge(t("{n} to trust", { n: s.codex.untrusted }), "warn");
  if (s.outdated) return badge(t("Update available"), "warn");
  return badge(t("Installed"), "ok");
}

function agentCard(ctx: SettingsPageContext, kind: InstallAgent, name: string, found = true, scope: AgentScope = ctx.local): HTMLElement {
  const { state } = ctx;
  const { status: s, message, pending } = scope.panels.get(kind)!;
  // An agent with no Linux build has nothing to install in a distro: said, with no button.
  if (scope.unavailable?.has(kind)) {
    return el(
      "section",
      { class: "card" },
      el("div", { class: "card-title", text: name }),
      el("p", { class: "note", text: t("{name} is not available on Linux, so it cannot run in a WSL distro. Nothing is installed for it here.", { name }) }),
    );
  }
  const notice = message ? el("p", { class: message.error ? "note error" : "note ok", text: message.text }) : null;
  if (!s) return el("section", { class: "card" }, el("div", { class: "card-title", text: name }), notice);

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
    el("div", { class: "card-head" }, el("div", { class: "card-title brand-title" }, brandMark(kind, name, 20), el("span", { text: name })), agentStatus(s)),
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
        : kind === "opencode"
          ? howItWorks(t("OpenCode loads a plugin, not hooks: restart it after installing. Answer permissions on the island or in OpenCode; in OpenCode 2, questions only in its terminal."))
          : kind === "hermes"
            ? howItWorks(t("After installing, run hermes plugins enable vults and open a new Hermes session. Sessions, tools and changes show in Flock; permissions and questions stay in Hermes."))
            : kind === "qwen"
              ? howItWorks(t("Restart Qwen Code after installing. Permissions show on the island, then in Qwen's terminal if unanswered. Questions stay in its terminal."))
              : kind === "copilot"
                ? howItWorks(t("Vults adds its own file to ~/.copilot/hooks/. Restart Copilot after installing. Permissions show on the island, then in Copilot's terminal if unanswered."))
                : kind === "cursor"
                  ? howItWorks(t("One hooks file for the editor and cursor-agent; other hooks in it stay. Cursor asks permissions itself. Restart Cursor after installing."))
                  : kind === "droid"
                    ? howItWorks(t("Hooks run in Droid's CLI; Droid asks permissions in its own prompt. Restart Droid after installing."))
                    : kind === "kimi"
                      ? howItWorks(t("Hooks go in Kimi's config.toml, beside your settings; Kimi asks permissions itself. Restart Kimi after installing."))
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

/** An engine's models: how many, what a new conversation starts with, a filter, and which ones the
 *  chat's picker leaves out (kept on this computer, beside the favorites). */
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
  const hidden = readHiddenModels();
  const shown = models.filter((m) => !hidden.has(`${engine}:${m.id}`)).length;
  const def = known.def ? models.find((m) => m.id === known.def)?.label ?? known.def : t("Default model");
  const filter = known.filter.trim().toLowerCase();
  const list = el("div", { class: "engine-models" });
  list.setAttribute("role", "group");
  list.setAttribute("aria-label", t("Models"));
  const paint = () => {
    const now = readHiddenModels();
    list.replaceChildren(
      ...models
        .filter((m) => !filter || `${m.label} ${m.id}`.toLowerCase().includes(filter))
        .map((m) => {
          const box = el("input") as HTMLInputElement;
          box.type = "checkbox";
          box.checked = !now.has(`${engine}:${m.id}`);
          box.addEventListener("change", () => {
            setModelHidden(engine, m.id, !box.checked);
            ctx.render();
          });
          return el(
            "label",
            { class: "engine-model" },
            box,
            el("span", { class: "engine-model-name", text: m.label }),
            ...(m.id === known.def ? [el("span", { class: "badge", text: t("New conversations") })] : []),
          );
        }),
    );
  };
  paint();
  const search = el("input", { class: "field engine-models-filter" }) as HTMLInputElement;
  search.type = "search";
  search.placeholder = t("Filter models");
  search.value = known.filter;
  search.setAttribute("aria-label", t("Filter models"));
  search.addEventListener("input", () => {
    known.filter = search.value;
    ctx.render();
    queueMicrotask(() => {
      const again = document.querySelector<HTMLInputElement>(".engine-models-filter");
      again?.focus();
      again?.setSelectionRange(search.value.length, search.value.length);
    });
  });
  return [
    row(
      t("Models"),
      t("{shown} of {total} in the picker. New conversations start with {model}.", { shown, total: models.length, model: def }),
      button(t("Read again"), load),
    ),
    el(
      "div",
      { class: "engine-models-box" },
      ...(models.length > 6 ? [search] : []),
      list,
      el("p", { class: "note", text: t("A model you clear stays out of the chat's picker on this computer. The one a conversation uses always shows.") }),
    ),
  ];
}

function agentEngine(ctx: SettingsPageContext, kind: string): HTMLElement | null {
  const { state } = ctx;
  const id = kind === "claude" || kind === "codex" ? kind : `acp:${kind}`;
  const lab = LABS.find((l) => l.id === `acp-${kind}`);
  if (!state.engines && !state.enginesLoading && !state.enginesNote) ctx.checkEngines();
  const listed = id === "claude" || id === "codex" || (state.engines?.acp ?? []).some((a) => a.id === id);
  const head = el("h3", { class: "shortcut-subtitle", text: t("In Zeca's chat") });
  if (lab && !labOn(state.labs, lab.id))
    return el(
      "div",
      { class: "agent-engine" },
      head,
      el("div", { class: "row" }, el("div", { class: "row-text" }, el("div", { class: "row-about", text: t("It joins the chat once you turn it on in Labs.") })), button(t("Labs"), () => ctx.choosePage("labs"))),
    );
  if (!listed || !state.engines) return state.engines || lab ? null : el("div", { class: "agent-engine" }, head, el("p", { class: "note", text: t("Checking the engines…") }));
  const summary = id === "claude" || id === "codex" ? engineSummary(state.engines[id]) : acpSummary();
  const SIGN_IN = ["claude", "codex", "acp:antigravity", "acp:opencode"];
  const canSignIn = SIGN_IN.includes(id) && (id.startsWith("acp:") || state.engines[id as "claude" | "codex"] === "installed");
  const signIn = canSignIn
    ? button(t("Sign in"), () => {
        Bridge.chatSignIn(id as ChatProvider).then(
          () => {
            state.enginesNote = t("Finish signing in in the terminal that opened, then check again.");
            ctx.render();
          },
          (e) => {
            state.enginesNote = failure(t("Could not open a terminal."), e);
            ctx.render();
          },
        );
      })
    : null;
  return el(
    "div",
    { class: "agent-engine" },
    head,
    el(
      "div",
      { class: "row engine-row" },
      el("div", { class: "row-about engine-state" }, dot(summary.dot), el("span", { text: summary.headline })),
      el("div", { class: "engine-actions" }, ...(signIn ? [signIn] : []), button(state.enginesLoading ? t("Checking…") : t("Check again"), () => ctx.checkEngines())),
    ),
    state.enginesNote ? el("p", { class: "note", text: state.enginesNote }) : null,
    ...engineModelRows(ctx, id as ChatProvider),
  );
}

export function agentCards(ctx: SettingsPageContext, scope: AgentScope = ctx.local): HTMLElement[] {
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
  if (!all.some((a) => a.kind === scope.selected)) scope.selected = all[0]?.kind ?? null;
  const stateOf = (a: (typeof AGENTS)[number]): [string, "ok" | "warn" | "off"] => {
    const s = panels.get(a.kind)?.status;
    if (noBuild.includes(a)) return [t("Not available on Linux"), "off"];
    if (a.retired) return [t("No longer supported"), "warn"];
    if (s?.error) return [t("Can't read"), "warn"];
    if (s?.installed) return s.outdated ? [t("Update available"), "warn"] : [t("Connected"), "ok"];
    // Until the scan says what is here, an agent is not called "not connected": it may not be installed.
    if (!known) return [t("Checking…"), "off"];
    return others.includes(a) ? [distro ? t("Not in this distro") : t("Not on this computer"), "off"] : [t("Not connected yet"), "off"];
  };
  const list = el("div", { class: "provider-list agent-list" });
  list.setAttribute("role", "radiogroup");
  list.setAttribute("aria-label", distro ? t("Agents in this distro") : t("Agents"));
  const of = scope.machine ?? "local";
  for (const [title, agents] of groups) {
    if (!agents.length) continue;
    list.append(el("span", { class: "provider-group", text: title }));
    for (const a of agents) {
      const [line, kind] = stateOf(a);
      const on = a.kind === scope.selected;
      const item = el(
        "button",
        { class: `provider-item${on ? " on" : ""}` },
        brandMark(a.kind, a.name, 18),
        el("span", { class: "provider-text" }, el("span", { class: "provider-name", text: a.name }), el("span", { class: "provider-state", text: line })),
        dot(kind),
      );
      item.addEventListener("click", (event) => {
        scope.selected = a.kind;
        ctx.render();
        if (event.detail > 0 && window.matchMedia?.("(max-width: 700px)").matches) {
          // This list's own detail: Machines may show one list per distro.
          const pane = [...ctx.root.querySelectorAll<HTMLElement>(".provider-pane")].find((n) => n.dataset.agentsOf === of);
          pane?.querySelector<HTMLElement>(".agent-detail")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
        }
      });
      item.setAttribute("role", "radio");
      item.setAttribute("aria-checked", String(on));
      item.tabIndex = on ? 0 : -1;
      item.dataset.setting = distro ? `machine-agent:${scope.machine}:${a.kind}` : `agent:${a.kind}`;
      list.append(item);
    }
  }
  list.addEventListener("keydown", (event) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = [...list.querySelectorAll<HTMLButtonElement>(".provider-item")];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    event.preventDefault();
    const target = items[next];
    if (!target) return;
    target.focus();
    target.click();
  });
  const chosen = all.find((a) => a.kind === scope.selected);
  const detail = chosen
    ? el("div", { class: "provider-detail agent-detail" }, agentCard(ctx, chosen.kind, chosen.name, !others.includes(chosen), scope), distro ? null : agentEngine(ctx, chosen.kind))
    : el("div", { class: "provider-detail" }, el("p", { class: "note", text: t("No supported agent found. Install one, then reopen this page.") }));
  const pane = el("div", { class: "provider-pane" }, list, detail);
  pane.dataset.agentsOf = of;
  return [
    ...(due
      ? [el("p", { class: "note warn with-icon" }, icon("warning", 14, 2), el("span", { text: due === 1 ? t("1 agent needs an update.") : t("{n} agents need an update.", { n: due }) }))]
      : connected.length
        ? [el("p", { class: "note ok with-icon" }, icon("check", 14, 2), el("span", { text: t("All connected agents are up to date.") }))]
        : []),
    el("section", { class: "card provider-card" }, pane),
  ];
}

/** The API providers as one list: each with its dot and how it stands, the chosen one marked. */
function providerList(ctx: SettingsPageContext): HTMLElement {
  const { state } = ctx;
  const list = el("div", { class: "provider-list" });
  list.setAttribute("role", "radiogroup");
  list.setAttribute("aria-label", t("Provider"));
  const firstId = state.apiProviders[0]?.id ?? null;
  const hasSelected = state.apiProviders.some((x) => x.id === state.apiSelected);
  const item = (x: ApiProvider) => {
    const s = apiSummary(x);
    const on = x.id === state.apiSelected;
    const b = el(
      "button",
      { class: `provider-item${on ? " on" : ""}` },
      brandMark(x.id, x.label, 18),
      el("span", { class: "provider-text" }, el("span", { class: "provider-name", text: x.label }), el("span", { class: "provider-state", text: s.headline })),
      dot(s.dot),
    );
    b.addEventListener("click", (event) => {
      const clicked = event.detail > 0;
      if (x.id !== state.apiSelected) {
        state.apiSelected = x.id;
        state.apiMessage = null;
        ctx.render();
        void Bridge.apiProviderSet(x.id).then(() => ctx.refreshApi());
      }
      if (clicked && window.matchMedia?.("(max-width: 700px)").matches) {
        ctx.root.querySelector<HTMLElement>(".provider-detail:not(.agent-detail)")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      }
    });
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on || (!hasSelected && x.id === firstId) ? 0 : -1;
    b.dataset.setting = `provider:${x.id}`;
    return b;
  };
  const group = (label: string, localOnly: boolean) => {
    const items = state.apiProviders.filter((x) => x.local === localOnly).map(item);
    return items.length ? [el("span", { class: "provider-group", text: label }), ...items] : [];
  };
  list.append(...group(t("Cloud, with your key"), false), ...group(t("On this machine"), true));
  // Arrows move through the list and select, as a radio group does.
  list.addEventListener("keydown", (event) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = [...list.querySelectorAll<HTMLButtonElement>(".provider-item")];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    event.preventDefault();
    const target = items[next];
    if (!target) return;
    target.focus();
    target.click();
  });
  return list;
}

/** The key: saved (Remove), missing (a field), or not needed for a local server. */
function keyRow(p: ApiProvider, done: (text: string, error?: boolean) => void): [string, string, HTMLElement] {
  if (p.local) {
    return [t("Key"), t("None needed: it runs on this machine and nothing leaves it."), badge(t("Local"), "ok")];
  }
  if (p.hasKey) {
    return [
      t("{provider} API key", { provider: p.label }),
      t("Saved in the system keyring."),
      confirmed(t("Remove"), t("Removes the key from the keyring. This provider stops until you save a new one."), t("Remove key"), () =>
        Bridge.apiKeyClear(p.id)
          .then(() => done(t("Key removed from the keyring.")))
          .catch((e) => done(failure(t("Could not remove the key."), e), true)),
      ),
    ];
  }
  const input = document.createElement("input");
  input.type = "password";
  input.className = "field";
  input.placeholder = p.keyHint ? `${p.keyHint}…` : t("Paste the key");
  input.autocomplete = "off";
  input.spellcheck = false;
  let saving = false;
  const saveBtn = button(t("Save"), () => save(), true);
  const syncBtn = () => {
    saveBtn.disabled = saving || !input.value.trim();
  };
  syncBtn();
  input.addEventListener("input", syncBtn);
  const save = () => {
    if (saving || !input.value.trim()) return;
    saving = true;
    syncBtn();
    Bridge.apiKeySet(p.id, input.value.trim())
      .then(() => done(t("Saved. Choose the API in the chat to use it.")))
      .catch((e) => done(failure(t("Could not save the key."), e), true))
      .finally(() => {
        saving = false;
        syncBtn();
      });
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") save();
  });
  return [
    t("{provider} API key", { provider: p.label }),
    t("Kept in the system keyring, never in a file. Usage is billed to your account there."),
    el("div", { class: "inline" }, input, saveBtn),
  ];
}

async function loadModels(ctx: SettingsPageContext, id: string): Promise<void> {
  const { state } = ctx;
  if (state.apiLoading.has(id)) return;
  state.apiLoading.add(id);
  try {
    state.apiModels.set(id, { models: await Bridge.apiModels(id) });
  } catch (e) {
    state.apiModels.set(id, { error: String(e) });
  }
  state.apiLoading.delete(id);
  if (state.page === "chat" || state.page === "agents") ctx.render();
}

/** The model, from the provider's live list once it can be asked. */
function modelRow(ctx: SettingsPageContext, p: ApiProvider): [string, string, HTMLElement] {
  const { state } = ctx;
  const list = state.apiModels.get(p.id);
  if (!p.local && !p.hasKey) return [t("Model"), t("Listed live from the provider once a key is saved."), badge(t("No key"), "off")];
  if (list === undefined) {
    void loadModels(ctx, p.id);
    return [t("Model"), t("Asking {provider} for its models…", { provider: p.label }), badge(t("Loading"), "warn")];
  }
  if ("error" in list) {
    return [t("Model"), list.error, button(t("Try again"), () => void loadModels(ctx, p.id))];
  }
  const select = document.createElement("select");
  select.className = "field select";
  const choices = p.model && !list.models.includes(p.model) ? [p.model, ...list.models] : list.models;
  if (!p.model) select.append(new Option(t("Choose a model"), "", true, true));
  for (const m of choices) select.append(new Option(m, m, false, m === p.model));
  select.addEventListener("change", () => {
    const next = select.value;
    const prev = p.model ?? "";
    saveSetting(
      select,
      async () => {
        await Bridge.apiModelSet(p.id, next);
        await ctx.refreshApi();
      },
      () => {
        select.value = prev;
      },
    );
  });
  const listed = t("Listed live from {provider}: {n} models.", { provider: p.label, n: list.models.length });
  const missing = p.model && !list.models.includes(p.model) ? ` ${t("{model} is no longer listed.", { model: p.model })}` : "";
  return [t("Model"), `${listed}${missing}`, select];
}

/** The API providers: the list beside the chosen one's key and model (t3code's providers). */
function apiSection(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  const p = state.apiProviders.find((x) => x.id === state.apiSelected);
  const message = state.apiMessage ? el("p", { class: `note${state.apiMessage.error ? " error" : " ok"}`, text: state.apiMessage.text }) : null;
  const done = (text: string, error = false) => {
    state.apiMessage = { text, error };
    void ctx.refreshApi();
  };

  // As t3code shows its providers: the list beside the chosen one's detail (stacked when narrow).
  const summary = p ? apiSummary(p) : null;
  const detail = p
    ? el(
        "div",
        { class: "provider-detail" },
        el("div", { class: "provider-detail-head" }, el("div", { class: "provider-detail-name" }, brandMark(p.id, p.label, 22), el("span", { text: p.label }), dot(summary!.dot))),
        el("div", { class: "rows" }, row(...keyRow(p, done)), row(...modelRow(ctx, p))),
        message,
      )
    : el("div", { class: "provider-detail" }, el("p", { class: "note", text: t("Choose a provider on the left.") }));
  const rows: (HTMLElement | null)[] = [el("div", { class: "provider-pane" }, providerList(ctx), detail)];
  const apiNote = t("The API chat can't run commands or edit files. It reads files you drop and, when needed, what the island shows, and sends it to the provider. Keys stay in the system keyring and go only to their provider.");

  return [
    el("h2", { class: "settings-group-title", text: t("API providers") }),
    el("section", { class: "card provider-card" }, ...rows),
    el("p", { class: "note", text: apiNote }),
  ];
}

export function agentsPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  if (!state.doctorAsked) {
    state.doctorAsked = true;
    ctx.doctor.refresh();
  }
  return [
    el("h1", { text: t("Agents") }),
    el("p", {
      class: "lede",
      text: t("Every agent and provider in one place: what Vults watches in your flock, and what runs Zeca's chat."),
    }),
    el("h2", { class: "settings-group-title", text: t("Agents on this computer") }),
    ...agentCards(ctx),
    // Grouped by machine: each WSL distro turned on, with its own agents and their state.
    ...(pageShown("machines", state.labs) ? machinesOn().flatMap((m) => distroAgentsGroup(ctx, m)) : []),
    ...apiSection(ctx),
    disclosure(
      t("What each agent can do"),
      el("p", { class: "note", text: t("What each agent on this computer can do with Vults, used by the router and your policies.") }),
      ctx.doctor.element,
    ),
  ];
}
