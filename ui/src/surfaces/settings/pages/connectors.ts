import { brandMark } from "../../../brands";
import { Bridge } from "../../../bridge";
import { CONNECTORS, connectorError } from "../../../connectors";
import { el } from "../../../dom";
import { t } from "../../../i18n";
import { machinesOn } from "../machines";
import { pageShown } from "../pages";
import { button, row, toggle } from "../pieces";
import type { SettingsPageContext } from "./context";
import { ago, badge, readState } from "./controls";

/** One connection's part of *What Zeca can do*: each tool in plain words, its use in the last day,
 *  its technical name under More. */
function zecaToolRows(ctx: SettingsPageContext, id: string): HTMLElement | null {
  const z = ctx.state.zecaTools;
  if (!z || !["github", "gitlab", "gitea"].includes(id)) return null;
  const used = (calls: number, last: number | null) =>
    last == null ? t("Not used yet.") : t("Used {n} times in the last 24 hours, last {when}.", { n: calls, when: ago(last / 1000) });
  const tool = (title: string, about: string, on: boolean, name: string, use: string, save: (on: boolean) => Promise<void>) =>
    row(
      title,
      `${about} ${use}`,
      toggle(on, async (next) => {
        await save(next);
        ctx.state.zecaTools = await Bridge.connectorZecaTools().catch(() => ctx.state.zecaTools);
      }),
      t("Technical name: {name}.", { name }),
    );
  const rows =
    id === "github"
      ? [
          tool(
            t("Read the latest board"),
            t("Zeca reads pull requests, checks and review requests from the last sync. No new request to GitHub."),
            z.snapshot,
            "github_snapshot",
            used(z.calls, z.lastUsed),
            Bridge.setConnectorZecaSnapshot,
          ),
          tool(
            t("Read GitHub and propose changes"),
            t("Zeca reads repositories, issues, pull requests and Actions live. Every change he proposes shows an approval card first; merges too."),
            z.workItem,
            "github_work_item",
            used(z.liveReadCalls, z.liveReadLastUsed),
            Bridge.setConnectorZecaWorkItem,
          ),
        ]
      : [
          tool(
            t("Read the latest board"),
            id === "gitlab"
              ? t("Zeca reads the GitLab board from the last sync, in API chats and realtime voice. No new request.")
              : t("Zeca reads the Gitea board from the last sync, in API chats and realtime voice. No new request."),
            z.cachedSnapshots?.[id] === true,
            `${id}_snapshot`,
            used(z.cachedSnapshotUsage?.[id]?.calls ?? 0, z.cachedSnapshotUsage?.[id]?.lastUsed ?? null),
            (on) => Bridge.setConnectorSnapshot(id, on),
          ),
        ];
  return el("div", { class: "connector-zeca" }, el("p", { class: "connector-zeca-head", text: t("What Zeca can do") }), ...rows);
}

/** Whose GitHub CLI Connections use, when the user chose a WSL distro's on Settings →
 *  Machines: said on the connection itself, with the way to change it. */
function githubMachineNote(ctx: SettingsPageContext): HTMLElement | null {
  const distro = pageShown("machines", ctx.state.labs) ? machinesOn().find((m) => m.gh) : undefined;
  if (!distro) return null;
  return el(
    "div",
    { class: "row" },
    el("p", { class: "note", text: t("Uses the GitHub CLI (gh) of the WSL distro {name}, with its own login, while that distro is connected. Change it in Settings → Machines.", { name: distro.name }) }),
    button(t("Machines"), () => ctx.choosePage("machines")),
  );
}

/** The same for GitLab's CLI, chosen apart (docs/dev/wsl.md, G2). */
function gitlabMachineNote(ctx: SettingsPageContext): HTMLElement | null {
  const distro = pageShown("machines", ctx.state.labs) ? machinesOn().find((m) => m.glab) : undefined;
  if (!distro) return null;
  return el(
    "div",
    { class: "row" },
    el("p", { class: "note", text: t("Uses the GitLab CLI (glab) of the WSL distro {name}, with its own login, while that distro is connected. Change it in Settings → Machines.", { name: distro.name }) }),
    button(t("Machines"), () => ctx.choosePage("machines")),
  );
}

export function connectorsPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  return [
    el("h1", { text: t("Repositories and issues") }),
    el("p", { class: "lede", text: t("News from outside services on the island, each off until you switch it on.") }),
    ...(state.presence === "paused"
      ? [el("div", { class: "inline" }, el("p", { class: "note", text: t("Paused: connectors do not check anything until you pick another presence in Island.") }), button(t("Island"), () => ctx.choosePage("island")))]
      : []),
    ...(state.connectorsFailed
      ? [readState(true, "", t("Could not read which connections are on. Their switches stay as they are."), () => void ctx.refreshConnectors())]
      : !state.connectorsRead
        ? [readState(false, t("Reading your connections…"), "", () => {})]
        : []),
    ...CONNECTORS.map((c) => {
      const st = state.connectorStatus.get(c.id);
      const control = toggle(st?.enabled ?? false, async (on) => {
        await Bridge.connectorEnable(c.id, on);
        await ctx.refreshConnectors();
      });
      if (!state.connectorsRead) control.disabled = true;
      control.setAttribute("aria-label", c.name);
      const badgeEl = !st?.enabled
        ? badge(t("Off"), "off")
        : st.overBudget
          ? badge(t("Budget spent"), "warn")
          : st.error
            ? badge(t("Error"), "error")
            : st.lastOk
              ? badge(t("Watching {what}", { what: st.watching }), "ok")
              : badge(t("Checking…"), "warn");
      return el(
        "section",
        { class: "card" },
        el(
          "div",
          { class: "card-head" },
          el("div", { class: "card-title brand-title" }, brandMark(c.id, c.name, 20), el("span", { text: c.name })),
          el("div", { class: "head-right" }, st?.enabled ? badgeEl : null, control),
        ),
        el("p", { class: "row-about", text: t(c.about) }),
        c.id === "gitea" ? ctx.gitea.element : null,
        c.id === "github" ? ctx.githubCheck.element : null,
        c.id === "github" ? githubMachineNote(ctx) : null,
        c.id === "gitlab" ? gitlabMachineNote(ctx) : null,
        zecaToolRows(ctx, c.id),
        c.id === "gitea" && st?.account && st.host ? el("p", { class: "note", text: t("Last successful Gitea account: {account} on {host}.", { account: st.account, host: st.host }) }) : null,
        c.id === "github" && st?.account && st.host ? el("p", { class: "note", text: t("Last successful GitHub CLI account: {account} on {host}.", { account: st.account, host: st.host }) }) : null,
        c.id === "gitlab" && st?.account && st.host ? el("p", { class: "note", text: t("Last successful GitLab CLI account: {account} on {host}.", { account: st.account, host: st.host }) }) : null,
        st?.enabled && st.lastOk && !st.error ? el("p", { class: "note", text: t("Last checked {when}.", { when: ago(st.lastOk) }) }) : null,
        st?.enabled && st.error ? el("p", { class: "note error", text: connectorError(st.error) }) : null,
        st?.enabled && st.overBudget
          ? el("p", { class: "note warn", text: t("Today's check limit is reached. It checks again once it has room.") })
          : null,
      );
    }),
    ...(state.zecaToolsFailed ? [el("p", { class: "note error", text: t("Could not load Zeca's connector tools.") })] : []),
    ...(state.zecaTools ? [el("p", { class: "note", text: t("Cached reads use no network budget. Live GitHub tools and connector polling share a limit of {n} per 24 hours.", { n: state.zecaTools.budget }) })] : []),
  ];
}
