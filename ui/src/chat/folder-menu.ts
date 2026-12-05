// The chat's folder menu and the specialist notice above the composer. Both only draw: the panel
// decides where the chat works and what a specialist's conversation may reach.
import type { ChatProvider } from "../bridge";
import { el } from "../dom";
import { t } from "../i18n";
import { icon } from "../island/icons";
import type { ChatPanelOptions } from "./types";

export const folderName = (cwd: string) => cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd;

type Specialist = NonNullable<ChatPanelOptions["specialist"]>;

/** What a specialist's conversation must say before a message: why it is blocked, an older profile
 *  revision, and the connectors it reaches. Null when there is nothing to say. */
export function specialistNotice(profile: Specialist | undefined, blocked: string, provider: ChatProvider, apiLabel: string): string | null {
  const snapshots = Object.entries(profile?.snapshots ?? {}).filter(([p, grant]) => ["gitlab", "gitea"].includes(p) && grant.enabled);
  const stale = !!profile?.latestRevision && profile.revision !== profile.latestRevision;
  if (!blocked && !profile?.github?.enabled && !snapshots.length && !stale) return null;
  const local = !!profile?.providers?.find(p => p.label === apiLabel)?.local;
  const lines = [blocked || (stale ? t("This conversation uses profile revision {revision}. Start a new conversation to use revision {latest}.", { revision: profile!.revision, latest: profile!.latestRevision! }) : "")];
  const github = profile?.github;
  if (github?.enabled) lines.push(t("GitHub: {repository} · {account} on {host}. Writes require approval.", { repository: github.repository, account: github.account, host: github.host }));
  for (const [p, grant] of snapshots)
    lines.push(t("{provider}: {repository} · {account} on {host}. Cached read only.", { provider: p === "gitlab" ? "GitLab" : "Gitea", repository: grant.repository, account: grant.account, host: grant.host }));
  if (snapshots.length && (provider !== "api" || local)) lines.push(t("Cached connector tools require a supported API provider."));
  if (github?.enabled && provider === "api" && local) lines.push(t("This provider does not support GitHub tools."));
  return lines.filter(Boolean).join(" ");
}

export interface FolderMenuView {
  folder: string | null;
  started: boolean;
  /** Where the user's agents work now, then the recent folders. */
  live: string[];
  recent: string[];
  worktree: HTMLElement[];
  /** The typed-path input, when the backend can check a folder. */
  pathInput: HTMLElement | null;
  error: string;
  canPick: boolean;
  choice: <T extends HTMLElement>(node: T, key: string, selected?: boolean) => T;
}

export function renderFolderMenu(v: FolderMenuView, on: { place: (cwd: string | null) => void; pick: () => void }): HTMLElement[] {
  const folderButton = (cwd: string | null) => {
    const button = el("button", {
      class: `menu-item${cwd === v.folder ? " on" : ""}`,
      text: cwd ? folderName(cwd) : t("An empty folder"),
      onclick: () => on.place(cwd),
    });
    button.title = cwd ?? t("An empty folder");
    return v.choice(button, `folder:${cwd ?? "empty"}`, cwd === v.folder);
  };
  const choose = v.canPick
    ? el("button", { class: "menu-item place-choose", onclick: on.pick }, icon("folder", 13), el("span", { text: t("Choose a folder…") }))
    : null;
  return [
    ...(v.started ? [el("p", { class: "menu-hint", text: t("Another folder starts a new conversation there.") })] : []),
    ...v.worktree,
    ...(v.live.length ? [el("span", { class: "menu-label", text: t("Where your agents work now") }), ...v.live.map(folderButton)] : []),
    ...(v.recent.length ? [el("span", { class: "menu-label", text: t("Recent") }), ...v.recent.map(folderButton)] : []),
    ...(v.pathInput ? [v.pathInput] : []),
    ...(v.error ? [el("p", { class: "menu-hint place-error", text: t(v.error) })] : []),
    ...(choose ? [choose] : []),
    folderButton(null),
  ];
}
