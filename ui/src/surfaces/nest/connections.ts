import { sidePanel } from "./panels";
// The Nest's Connections tab (ADR 0006), as the Living Flock prototype draws it: a chip for each
// connector that is on, then the chosen one's head (when it last synced, a repository filter,
// Refresh), its tabs (Inbox, Pull requests, Actions, Releases), its rows, and the row picked in
// detail beside them: its facts, each check, a command to copy. Only connectors that exist are
// offered (ADR 0006), and only what each row holds is shown; turning one on stays in Settings.
import type { BoardView, ConnectorStatus, ConnectionsPlace, ConnectorZecaTools } from "../../bridge";
import { CONNECTORS, connectorError, withCode } from "../../connectors";
import { el } from "../../dom";
import { createItemDetail, type IssueActs, type ReadItem } from "./connections-detail";
import type { ReadFiles } from "./connections-code";
import { createIssues, type IssuePage, type IssueQuery } from "./connections-issues";
import { locale, t, tk } from "../../i18n";
import { copyTextButton } from "../../clipboard";
import { viewState } from "./view-state";
import { ago, CHECKS, GROUPS, question, staleNote, tag } from "../../island/board";
import { isSeen, markSeen, onSeen } from "../../island/seen";
import { icon } from "../../island/icons";
import type { CheckState, RowView, Said, ViewModel } from "../../view.gen";

export interface ConnectionsActions {
  zecaTools?: () => Promise<ConnectorZecaTools>;
  setSnapshot?: (on: boolean) => Promise<void>;
  setCachedSnapshot?: (provider: string, on: boolean) => Promise<void>;
  setWorkItem?: (on: boolean) => Promise<void>;
  traces?: () => void;
  loadPlace?: () => Promise<ConnectionsPlace | null>;
  savePlace?: (place: ConnectionsPlace) => Promise<void>;
  open: (connector: string, item: string) => void;
  status: () => Promise<ConnectorStatus[]>;
  /** Polls every connector now. */
  refresh: () => Promise<void>;
  /** Settings → Connectors. */
  settings: () => void;
  /** *Squash and merge*, confirmed: the core merges only a row it offered it for. Rejects when the
   *  app did not take it. */
  merge: (connector: string, item: string) => Promise<void>;
  /** The detail pane's full reading of a GitHub issue or pull request (C1), a timeline page at a time. */
  itemDetail?: ReadItem;
  /** *Work on this* (X6): a conversation in the repository's folder, the item quoted in its draft. */
  workOn?: (it: import("./connections-detail").ItemDetail) => void;
  /** The Issues tab's search (C3), and an issue's page. */
  issues?: (q: IssueQuery, after: string | null) => Promise<IssuePage>;
  openIssue?: (repository: string, number: number) => void;
  /** Issue actions from the detail (C4, C5): proposed, previewed, confirmed by a click. */
  issueActs?: IssueActs;
  /** A pull request's changed files for its Code tab (C8). */
  prFiles?: ReadFiles;
  /** How each merge went, from the app. */
  onMerged: (cb: (m: { connector: string; item: string; error: string | null; status?: string }) => void) => void;
}

/** What the tab adds for itself: the Chat with a question in its composer, only with Zeca on. */
export interface ConnectionsAsk {
  ask: ((text: string) => void) | null;
}

type Tab = "inbox" | "prs" | "runs" | "rels" | "issues";
/** What waits on the user: a review asked of them, their pull request failing, sent back or ready
 *  to merge, a default branch failing. */
const needs = (r: RowView) =>
  r.group === "to-review" || (r.group === "yours" && (r.checks === "failing" || r.review === "changes" || r.merge)) || (r.group === "branches" && r.checks === "failing");
const TABS: Record<Tab, (r: RowView) => boolean> = {
  inbox: needs,
  prs: (r) => r.group === "yours" || r.group === "to-review",
  runs: (r) => r.group === "branches",
  rels: (r) => r.group === "releases",
  // Issues are searched on GitHub, not the board's rows.
  issues: () => false,
};
/** The Inbox's sections, in the prototype's order. */
const INBOX: { label: string; has: (r: RowView) => boolean }[] = [
  { label: tk("Review requests"), has: (r) => r.group === "to-review" },
  { label: tk("Your pull requests"), has: (r) => r.group === "yours" },
  { label: tk("Failing"), has: (r) => r.group === "branches" },
];
const RUN: Record<CheckState, string> = { passed: tk("passed"), failed: tk("failed"), running: tk("running"), waiting: tk("waiting"), skipped: tk("skipped") };
const RELEASE = { latest: tk("Latest release"), prerelease: tk("Pre-release"), draft: tk("Draft") } as const;
const iconOf = (r: RowView) => (r.group === "branches" ? "branch" : r.group === "releases" ? "tag" : "pull");

/** Where its reviewers stand, one sentence each, an answer before a wait. */
function reviewLine(r: RowView): string | null {
  const who = (s: Said) => r.facts.reviewers.filter((x) => x.said === s).map((x) => `@${x.login}`).join(", ");
  const parts = [
    who("changes") && t("{who} asked for changes", { who: who("changes") }),
    who("approved") && t("Approved by {who}", { who: who("approved") }),
    who("commented") && t("{who} commented", { who: who("commented") }),
    who("waiting") && t("Waiting on {who}", { who: who("waiting") }),
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/** `+120 −40 · 6 files`. */
function diffLine(r: RowView): string | null {
  const d = r.facts.diff;
  if (!d) return null;
  return d.files === 1 ? t("+{added} −{removed} · 1 file", { added: d.added, removed: d.removed }) : t("+{added} −{removed} · {files} files", { added: d.added, removed: d.removed, files: d.files });
}

/** A row's state as the prototype colors its icon: what needs doing first. */
const stateOf = (r: RowView): string => (r.checks === "failing" || r.review === "changes" ? "bad" : r.review === "approved" || r.checks === "passing" ? "good" : r.checks === "running" ? "running" : "plain");

/** Every row carries a word at its end, as in the prototype: the card's own, else its checks, else
 *  that a review waits. */
const label = (r: RowView): { text: string; kind: string } | null =>
  r.facts.release ? { text: t(RELEASE[r.facts.release]), kind: r.facts.release }
    : r.checks === "failing" ? { text: t(CHECKS.failing), kind: "failing" }
    : r.review === "changes" ? tag(r)
    : r.checks === "running" ? { text: t(CHECKS.running), kind: "running" }
    : tag(r) ?? (r.checks ? { text: t(CHECKS[r.checks]), kind: r.checks } : r.group === "to-review" ? { text: t("Review requested"), kind: "requested" } : null);

/** Marks a control so the keyboard focus comes back to it when the tab is drawn again. */
function fid<E extends HTMLElement>(e: E, id: string): E {
  e.dataset.fid = id;
  return e;
}

/** Keep failing checks visible even when a repository has a long CI matrix. */
function checksBar(runs: RowView["facts"]["runs"]): HTMLElement | null {
  if (!runs.length) return null;
  const urgency: Record<CheckState, number> = { failed: 0, running: 1, waiting: 2, passed: 3, skipped: 4 };
  const ordered = [...runs].sort((a, b) => urgency[a.state] - urgency[b.state]);
  const describe = (run: typeof runs[number]) => t("{name}: {state}", { name: run.name, state: t(RUN[run.state]) });
  const bar = el("span", { class: "conn-check-bar" }, ...ordered.slice(0, 12).map(run => {
    const segment = el("i", { class: run.state });
    segment.title = describe(run);
    return segment;
  }));
  if (runs.length > 12) bar.append(el("small", { text: `+${runs.length - 12}` }));
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", ordered.map(describe).join("; "));
  bar.title = ordered.map(describe).join("\n");
  return bar;
}

export function createConnections(actions: ConnectionsActions & { zeca: () => ConnectionsAsk["ask"] }): {
  element: HTMLElement;
  update: (v: ViewModel) => void;
  refresh: () => void;
  /** Draws again with what it has: the language changed. */
  redraw: () => void;
  flush: () => Promise<void>;
  select(connector: string, item: string): void;
} {
  const element = el("div", { class: "nest-connections" });
  // The detail pane's reading of a GitHub item, loaded when its row is opened.
  const reading = actions.itemDetail ? createItemDetail(actions.itemDetail, () => draw(), fid, actions.issueActs ?? null, actions.prFiles ?? null, actions.workOn ?? null) : null;
  const issueTab = actions.issues
    ? createIssues({ read: actions.issues, reading, open: (repo, n) => actions.openIssue?.(repo, n), ask: () => actions.zeca(), fid, redraw: () => draw() })
    : null;
  const search = fid(el("input", { class: "conn-search" }), "act:search");
  search.type = "search";
  const searchKey = "vults.connections-query";
  try { search.value = localStorage.getItem(searchKey) ?? ""; } catch { /* Filtering remains local without storage. */ }
  let zecaFace = false;
  let tools: ConnectorZecaTools | null = null;
  let toolsReading = false;
  let toolsFailed = false;
  let snapshotSaving = false;
  const cachedPending = new Map<string, boolean>();
  const cachedFailed = new Set<string>();
  let snapshotChoice: boolean | null = null;
  let snapshotFailed = false;
  let workItemSaving = false;
  let workItemChoice: boolean | null = null;
  let workItemFailed = false;
  let toolsAsked = 0;
  let view: ViewModel | null = null;
  let status = new Map<string, ConnectorStatus>();
  /** The status answered once: until then nothing is offered, so an enabled connector that has
   * not polled yet is never shown as one to add. */
  let known = false;
  /** The tab shown, none picked yet: the Inbox when something waits, else the pull requests. */
  let tab: Tab | null = null;
  /** One repository's rows only (`owner/repo`), or all of them. */
  let repo: string | null = null;
  /** The connector shown, and the row picked in it. */
  let chosen: string | null = null;
  let picked: string | null = null;
  /** At narrow widths a selected row becomes its own view. */
  let detailOpen = false;
  let focusDetail = false;
  let listTop = 0;
  let restored = !actions.loadPlace;
  let saved: Promise<void> = Promise.resolve();
  const remember = () => {
    const place = { chosen, picked, repo, tab, detailOpen, ...(zecaFace ? { zeca: true } : {}) };
    saved = saved.catch(() => {}).then(() => actions.savePlace?.(place));
    void saved.catch(() => {});
  };
  let refreshing = false;
  let refreshError = false;
  let statusFailed = false;
  let statusAsked = 0;
  const disclosures = new Map<string, HTMLDetailsElement>();
  const checkDisclosures = new Map<string, HTMLDetailsElement>();
  /** The row whose merge is being confirmed, and how each merge asked for here went. */
  let asking: string | null = null;
  const merges = new Map<string, { state: "running" | "merged" | "queued" | "pending" } | { state: "refused"; error: string }>();
  actions.onMerged((m) => {
    merges.set(`${m.connector}\n${m.item}`, m.error ? { state: "refused", error: m.error } : { state: m.status === "queued" ? "queued" : m.status === "accepted_pending_verification" ? "pending" : "merged" });
    draw();
  });
  const busy = (m: ReturnType<typeof merges.get>) => m?.state === "running" || m?.state === "merged" || m?.state === "queued" || m?.state === "pending";
  // A row marked seen on the island dims here too.
  onSeen(() => draw());
  const name = (id: string) => CONNECTORS.find((c) => c.id === id)?.name ?? id;

  const bar = (part: number) => {
    const b = el("b");
    b.style.width = `${Math.round(part * 100)}%`;
    const line = el("div", { class: "conn-prog" }, b);
    line.setAttribute("role", "progressbar");
    line.setAttribute("aria-valuemin", "0");
    line.setAttribute("aria-valuemax", "100");
    line.setAttribute("aria-valuenow", String(Math.round(part * 100)));
    line.setAttribute("aria-label", t("Checks done"));
    return line;
  };

  /** A row's second line: its name, then its branch, or when it last changed. */
  const sub = (r: RowView) => {
    const f = r.facts;
    const more = r.group !== "branches" && f.branch ? f.branch : f.updated !== null ? ago(f.updated, Date.now() / 1000) : null;
    return more ? `${r.name} · ${more}` : r.name;
  };

  const row = (b: BoardView, r: RowView) => {
    const end = label(r);
    const line = fid(
      el(
        "button",
        {
          // Seen rows stay here, dimmed: they left Quick, not the panel.
          class: `conn-row ${stateOf(r)}${r.item === picked ? " on" : ""}${isSeen(b.connector, r) ? " seen" : ""}`,
          onclick: () => {
            picked = r.item;
            if (window.innerWidth < 900) detailOpen = true;
            remember();
            draw();
            if (detailOpen) element.querySelector<HTMLElement>(".conn-back")?.focus();
          },
        },
        el("span", { class: "conn-repo-mark", text: (r.facts.repo?.split("/").at(-1) ?? r.name).slice(0, 2).toUpperCase() }),
        icon(iconOf(r), 15, 1.6),
        el("span", { class: "conn-row-words" }, el("strong", { text: r.title }),
          el("span", { class: "conn-row-meta" }, el("small", { text: sub(r) }), isSeen(b.connector, r) ? el("span", { class: "conn-seen", text: t("✓ Seen") }) : null)),
        end || r.facts.runs.length ? el("span", { class: "conn-row-side" },
          end ? el("span", { class: `conn-tag ${end.kind}`, text: end.text }) : null, checksBar(r.facts.runs)) : null,
      ),
      `row:${r.item}`,
    );
    line.setAttribute("aria-pressed", String(r.item === picked));
    line.title = r.title;
    return line;
  };

  /** The row picked, with what the connector said of it and the way to it. */
  const detail = (b: BoardView, r: RowView, narrow: boolean) => {
    const end = label(r);
    const f = r.facts;
    const when = f.updated !== null ? ago(f.updated, Date.now() / 1000) : null;
    const passed = f.runs.filter((c) => c.state === "passed").length;
    // Each check is listed below; without them the word for all of them stands here.
    const checks = f.runs.length ? t("{passed} of {n} passed", { passed, n: f.runs.length }) : r.checks ? t(CHECKS[r.checks]) : null;
    const facts: [string, string | null][] =
      r.group === "releases"
        ? [
            [t("State"), f.release ? t(RELEASE[f.release]) : null],
            [f.release === "draft" ? t("Created") : t("Published"), when],
          ]
        : [[t("Updated"), when]];
    // While checks run, how many are done.
    const done = f.runs.filter((c) => c.state !== "running" && c.state !== "waiting").length;
    const progress = r.checks === "running" && f.runs.length ? done / f.runs.length : null;
    const command = f.command;
    const ref = f.repo ? r.name.replace(/^[^# ]+/, f.repo) : r.name;
    const k = `${b.connector}\n${r.item}`;
    const merging = merges.get(k);
    const ask = actions.zeca();
    const q = ask ? question(r) : null;
    // The prototype's actions: the row's own (merge, a question for Zeca), the way to it, and ✓.
    const acts: HTMLElement[] = [];
    if (r.merge || merging?.state === "queued" || merging?.state === "pending") {
      const label = merging?.state === "running" ? t("Merging…") : merging?.state === "merged" ? t("Merged") : merging?.state === "queued" ? t("In merge queue") : merging?.state === "pending" ? t("Merge pending") : t("Squash and merge");
      const go = fid(el("button", { class: asking === k ? "outline" : "primary", text: label, onclick: () => ((asking = k), draw()) }), "act:merge");
      go.disabled = busy(merging);
      acts.push(go);
    }
    if (q && ask) {
      const button = fid(el("button", { class: r.merge ? "outline" : "primary", text: q.label, onclick: () => ask(q.text) }), "act:zeca");
      button.setAttribute("aria-label", q.name);
      acts.push(button);
    }
    if (r.link) acts.push(fid(el("button", { class: acts.length ? "outline" : "primary", text: t("Open in {name} ↗", { name: name(b.connector) }), onclick: () => actions.open(b.connector, r.item) }), "act:open"));
    // A release never reaches Quick: nothing for ✓ to clear.
    if (r.group !== "releases" && !isSeen(b.connector, r)) {
      const done = fid(el("button", { class: "outline", text: t("✓ Seen"), onclick: () => (markSeen(b, [r]), draw()) }), "act:seen");
      done.title = t("Seen: leaves Quick until it changes, stays in Room");
      acts.push(done);
    }
    // Two clicks: the first only asks what the second will do on GitHub.
    const confirm =
      r.merge && asking === k && !busy(merging)
        ? el(
            "div",
            { class: "conn-confirm" },
            el("span", { text: t("Squash {name} into its base branch or its required merge queue? This action does not request branch deletion.", { name: r.name }) }),
            fid(el("button", { class: "outline", text: t("Cancel"), onclick: () => ((asking = null), draw()) }), "act:merge-cancel"),
            fid(
              el("button", {
                class: "primary",
                text: t("Merge"),
                onclick: () => {
                  if (asking !== k || busy(merges.get(k))) return;
                  asking = null;
                  merges.set(k, { state: "running" });
                  actions.merge(b.connector, r.item).catch(() => {
                    merges.set(k, { state: "refused", error: t("The app did not take it.") });
                    draw();
                  });
                  draw();
                },
              }),
              "act:merge-yes",
            ),
          )
        : null;
    const technical = el("details", { class: "conn-technical" },
      fid(el("summary", { text: t("Technical details") }), "act:technical"),
      el("dl", { class: "context-dl" }, ...facts.flatMap(([k, v]) => (v ? [el("dt", { text: k }), el("dd", { text: v })] : []))),
    );
    const commandView = command
      ? el(
          "div",
          { class: "conn-cmd" },
          el("code", { text: command }),
          fid(copyTextButton(command, "outline conn-copy", t("Copy command")), "act:copy"),
        )
      : null;
    if (commandView) technical.append(commandView);
    technical.open = disclosures.get(k)?.open ?? false;
    disclosures.set(k, technical);
    const checkList = f.runs.length ? el("details", { class: "conn-check-list" },
      fid(el("summary", {}, el("span", { text: r.checks ? t(CHECKS[r.checks]) : t("Checks") }), el("span", { class: "conn-check-summary", text: checks! })), "act:checks"),
      progress !== null ? bar(progress) : null,
      el("div", { class: "conn-checks" },
        ...[...f.runs].sort((a, b) => Number(b.state === "failed") - Number(a.state === "failed"))
          .map(c => el("div", { class: `conn-check ${c.state}` }, el("i"), el("span", { text: c.name }), el("span", { text: t(RUN[c.state]) })))),
    ) : null;
    if (checkList) {
      const before = checkDisclosures.get(k);
      const state = r.checks ?? "unknown";
      checkList.open = before?.dataset.state === state ? before.open : true;
      checkList.dataset.state = state;
      checkDisclosures.set(k, checkList);
    }
    const context = r.group === "releases" ? [] : [f.branch, f.author ? `@${f.author}` : null, diffLine(r)].filter((x): x is string => !!x);
    const heading = fid(el("h3", { text: r.title }), "detail:title");
    heading.tabIndex = -1;
    const panel = el(
      "section",
      { class: `conn-detail ${stateOf(r)}` },
      narrow
        ? fid(
            el("button", {
              class: "outline conn-back",
              text: `← ${t("Connections")}`,
              onclick: () => {
                detailOpen = false;
                remember();
                draw();
                element.querySelector<HTMLElement>(`[data-fid="row:${CSS.escape(r.item)}"]`)?.focus();
              },
            }),
            "act:back-detail",
          )
        : null,
      el("div", { class: "conn-detail-head" }, icon(iconOf(r), 14, 1.6), el("span", { text: ref }), end ? el("span", { class: `conn-tag ${end.kind}`, text: end.text }) : null),
      heading,
      context.length ? el("div", { class: "conn-context" }, ...context.map(text => el("span", { text }))) : null,
      f.diff ? (() => {
        const added = el("i", { class: "diff-added" });
        added.style.width = `${f.diff.added / Math.max(1, f.diff.added + f.diff.removed) * 100}%`;
        const removed = el("i", { class: "diff-removed" });
        removed.style.width = `${f.diff.removed / Math.max(1, f.diff.added + f.diff.removed) * 100}%`;
        const bar = el("div", { class: "conn-diff-bar" }, added, removed);
        bar.setAttribute("role", "img"); bar.setAttribute("aria-label", diffLine(r)!);
        return bar;
      })() : null,
      reviewLine(r) ? el("p", { class: "conn-review", text: reviewLine(r)! }) : null,
      acts.length ? el("div", { class: "conn-acts" }, ...acts) : null,
      confirm,
      merging?.state === "refused" ? el("p", { class: "conn-refused", text: t("GitHub did not merge it: {error}", { error: merging.error }) }) : null,
      checkList ?? (checks ? el("p", { class: "conn-check-summary", text: checks }) : null),
      b.connector === "github" ? reading?.view(r.item) ?? null : null,
      command || facts.some(([, value]) => !!value) ? technical : null,
    );
    fid(panel, "act:detail");
    panel.dataset.item = r.item;
    panel.tabIndex = 0;
    panel.setAttribute("aria-label", r.title);
    panel.setAttribute("role", "region");
    return panel;
  };

  const readTools = () => {
    if (!actions.zecaTools || toolsReading || snapshotSaving || workItemSaving || cachedPending.size) return;
    const mine = ++toolsAsked;
    toolsReading = true;
    void actions.zecaTools().then(next => {
      if (mine === toolsAsked) { tools = next; toolsFailed = false; }
    }, () => { if (mine === toolsAsked) toolsFailed = true; }).finally(() => {
      if (mine === toolsAsked) toolsReading = false;
      draw();
    });
    draw();
  };
  const toolView = (enabled: boolean): HTMLElement[] => {
    const retry = () => fid(el("button", { class: "outline", text: t("Try again"), onclick: readTools }), "act:tools-retry");
    const failure = toolsFailed ? viewState("error", t("Could not load Zeca's connector tools."), tools ? t("The last loaded view is kept and may be out of date.") : undefined, retry()) : null;
    if (!tools) return [failure ?? viewState("loading", t("Reading connector tool settings…"))];
    const control = fid(el("input", { class: "toggle" }), "act:snapshot");
    control.type = "checkbox"; control.checked = snapshotChoice ?? tools.snapshot;
    control.disabled = snapshotSaving || !actions.setSnapshot;
    control.setAttribute("aria-label", t("Let Zeca read the GitHub snapshot"));
    control.setAttribute("aria-busy", String(snapshotSaving));
    control.addEventListener("change", () => {
      if (snapshotSaving || !actions.setSnapshot || !tools) { control.checked = snapshotChoice ?? tools?.snapshot ?? false; return; }
      const next = control.checked;
      snapshotChoice = next;
      ++toolsAsked; toolsReading = false; snapshotSaving = true; snapshotFailed = false;
      void actions.setSnapshot(next).then(() => { if (tools) tools.snapshot = next; }, () => { snapshotFailed = true; }).finally(() => { snapshotSaving = false; snapshotChoice = null; draw(); });
      draw();
    });
    const feedback = el("p", { class: `conn-tool-feedback${snapshotFailed ? " error" : ""}`, text: snapshotSaving ? t("Saving…") : snapshotFailed ? t("Could not save. Your previous choice is restored. Try again.") : "" });
    feedback.setAttribute("role", snapshotFailed ? "alert" : "status");
    const row = (name: string, about: string, state: string, action?: HTMLElement, stats?: string) => el("article", { class: "conn-zeca-tool" },
      el("div", { class: "conn-tool-copy" }, el("div", { class: "conn-tool-title" }, el("code", { text: name }), el("span", { class: "conn-tag", text: state })),
        el("p", { text: about }), stats ? el("small", { text: stats }) : null),
      action ? el("div", { class: "conn-tool-actions" }, action) : null);
    const last = tools.lastUsed == null ? t("Never recorded") : ago(tools.lastUsed / 1000, Date.now() / 1000);
    const snapshot = row("github_snapshot", t("Reads pull requests, checks and review requests from the last sync. No new GitHub request."), t("Reads"), control,
      t("Recorded calls in the last 24 hours: {n}. Last recorded use: {when}.", { n: tools.calls, when: last }));
    snapshot.append(feedback);
    const workItemControl = fid(el("input", { class: "toggle" }), "act:work-item");
    workItemControl.type = "checkbox";
    workItemControl.checked = workItemChoice ?? tools.workItem;
    workItemControl.disabled = workItemSaving || !actions.setWorkItem;
    workItemControl.setAttribute("aria-label", t("Let Zeca use GitHub tools with approval for changes"));
    workItemControl.setAttribute("aria-busy", String(workItemSaving));
    workItemControl.addEventListener("change", () => {
      if (workItemSaving || !actions.setWorkItem || !tools) { workItemControl.checked = workItemChoice ?? tools?.workItem ?? false; return; }
      const next = workItemControl.checked;
      workItemChoice = next;
      ++toolsAsked; toolsReading = false; workItemSaving = true; workItemFailed = false;
      void actions.setWorkItem(next).then(() => { if (tools) tools.workItem = next; }, () => { workItemFailed = true; }).finally(() => { workItemSaving = false; workItemChoice = null; draw(); });
      draw();
    });
    const workItemFeedback = el("p", { class: `conn-tool-feedback${workItemFailed ? " error" : ""}`, text: workItemSaving ? t("Saving…") : workItemFailed ? t("Could not save. Your previous choice is restored. Try again.") : "" });
    workItemFeedback.setAttribute("role", workItemFailed ? "alert" : "status");
    const workItemLast = tools.liveReadLastUsed == null ? t("Never recorded") : ago(tools.liveReadLastUsed / 1000, Date.now() / 1000);
    const workItem = row("github_work_item", t("Read repositories, issues, pull requests, checks and Actions through your GitHub connection. Issue, pull request and Actions changes always show an approval card and are checked again before they run."), t("Reads and approved changes"), workItemControl,
      t("Recorded calls in the last 24 hours: {n}. Last recorded use: {when}.", { n: tools.liveReadCalls, when: workItemLast }));
    workItem.append(workItemFeedback);
    const cached = (["gitlab", "gitea"] as const).map(provider => {
      const control = fid(el("input", { class: "toggle" }), `act:snapshot:${provider}`);
      control.type = "checkbox";
      control.checked = cachedPending.get(provider) ?? tools?.cachedSnapshots?.[provider] === true;
      control.disabled = !actions.setCachedSnapshot || cachedPending.has(provider);
      control.setAttribute("aria-busy", String(cachedPending.has(provider)));
      control.setAttribute("aria-label", provider === "gitlab" ? t("Let Zeca read the GitLab snapshot") : t("Let Zeca read the Gitea snapshot"));
      const feedback = el("p", { class: `conn-tool-feedback${cachedFailed.has(provider) ? " error" : ""}`, text: cachedPending.has(provider) ? t("Saving…") : cachedFailed.has(provider) ? t("Could not save. Your previous choice is restored. Try again.") : "" });
      feedback.setAttribute("role", cachedFailed.has(provider) ? "alert" : "status");
      control.addEventListener("change", () => {
        if (!actions.setCachedSnapshot || cachedPending.has(provider)) return;
        const next = control.checked;
        cachedPending.set(provider, next); cachedFailed.delete(provider); ++toolsAsked; toolsReading = false;
        void actions.setCachedSnapshot(provider, next).then(() => {
          if (tools) (tools.cachedSnapshots ??= {})[provider] = next;
        }, () => {
          cachedFailed.add(provider);
        }).finally(() => { cachedPending.delete(provider); draw(); });
        draw();
      });
      const usage = tools?.cachedSnapshotUsage?.[provider];
      const last = usage?.lastUsed == null ? t("Never recorded") : ago(usage.lastUsed / 1000, Date.now() / 1000);
      const entry = row(`${provider}_snapshot`, provider === "gitlab"
        ? t("Reads the cached GitLab board in API chat and realtime voice. No new network request. Freshness is unknown; live actions and specialist access are not enabled.")
        : t("Reads the cached Gitea board in API chat and realtime voice. No new network request. Freshness is unknown; live actions and specialist access are not enabled."), t("Reads"), control,
        t("Recorded calls in the last 24 hours: {n}. Last recorded use: {when}.", { n: usage?.calls ?? 0, when: last }));
      entry.append(feedback);
      return entry;
    });
    return [
      ...(failure ? [failure] : []),
      el("p", { class: "conn-tool-intro", text: t("Control Zeca's connector tools in supported API chats. Cached snapshots also work in realtime voice and require Zeca and their connector to be on. CLI command access is managed separately in Chat.") }),
      ...(!enabled ? [el("p", { class: "conn-status", text: t("GitHub is off. Turn on the connector in Settings to receive snapshots.") })] : []),
      ...(!actions.zeca() ? [el("p", { class: "conn-status", text: t("Zeca is off. Your tool choice is kept for when he is turned on.") })] : []),
      snapshot,
      workItem,
      ...cached,
      row("github_pull_request_merge", t("Proposes a merge of the exact commit after checking reviews, checks and branch rules. Every merge needs its own approval. Branch deletion is separate."), t("Reads and approved changes")),
      el("div", { class: "conn-tool-footer" }, el("p", { text: t("Cached reads use no network budget. Live GitHub tools and connector polling share a limit of {n} per 24 hours.", { n: tools.budget }) }),
        fid(el("button", { class: "outline", text: t("Open traces"), onclick: () => actions.traces?.() }), "act:tool-traces")),
    ];
  };

  const draw = (resetList = false) => {
    if (!restored || !view) return;
    const active = document.activeElement as HTMLElement | null;
    const had = active && element.contains(active) ? active.dataset.fid : null;
    const scroll = element.parentElement?.scrollTop;
    listTop = resetList ? 0 : element.querySelector<HTMLElement>(".conn-list")?.scrollTop ?? listTop;
    const oldDetail = element.querySelector<HTMLElement>(".conn-detail");
    const detailScroll = oldDetail?.scrollTop ?? 0;
    const query = search.value.trim().toLocaleLowerCase(locale());
    search.placeholder = t("Search title, repository or branch");
    search.setAttribute("aria-label", t("Search connections"));
    // A merge whose row left the card is done with; one the core no longer offers (its checks ran
    // again, a push moved its head) got no answer, so it may be asked again once it is green.
    for (const [k, m] of [...merges]) {
      const [connector, item] = k.split("\n");
      const r = view?.boards?.find((b) => b.connector === connector)?.rows.find((x) => x.item === item);
      if (!r || (m.state === "running" && !r.merge)) merges.delete(k);
    }
    const all = view?.boards ?? [];
    // An empty first view may precede the connector's poll; keep the restored choice until
    // there are boards to reconcile it against.
    if (all.length && (!chosen || !all.some((b) => b.connector === chosen))) {
      chosen = all[0].connector;
      picked = null;
      repo = null;
      detailOpen = false;
      asking = null;
    }
    const board = all.find((b) => b.connector === chosen) ?? null;
    // Add a connection: only connectors that exist (ADR 0006) and are off. One that is on has its
    // card; turning one on stays in Settings, the only window that may (ADR 0006).
    // A card that exists means on, whatever an older status said.
    const hasCard = (id: string) => all.some((b) => b.connector === id);
    const isOn = (id: string) => hasCard(id) || status.get(id)?.enabled === true;
    const off = known ? CONNECTORS.filter((c) => !isOn(c.id)) : [];
    // On, but its first poll has not brought a card yet.
    const pending = CONNECTORS.filter((c) => !hasCard(c.id) && status.get(c.id)?.enabled === true);
    const add = off.length
      ? el(
          "section",
          { class: "nest-add" },
          el("h3", { text: t("Add a connection") }),
          ...off.map((c) =>
            el(
              "div",
              { class: "nest-add-row" },
              el("p", {}, el("strong", { text: c.name }), el("span", { text: t(c.about) })),
              fid(el("button", { class: "outline", text: t("Turn on in Settings…"), onclick: actions.settings }), `add:${c.id}`),
            ),
          ),
        )
      : null;
    const chips = all.length > 1
      ? el(
          "div",
          { class: "conn-chips" },
          ...all.map((b) => {
            const c = fid(
              el(
                "button",
                {
                  class: `conn-chip${b.connector === chosen ? " on" : ""}`,
                  onclick: () => {
                    chosen = b.connector;
                    picked = null;
                    detailOpen = false;
                    repo = null;
                    tab = null;
                    remember();
                    draw(true);
                  },
                },
                icon("pull", 13, 1.6),
                el("span", { text: name(b.connector) }),
                // What is open there; a release is not.
                el("span", { class: "conn-count", text: String(b.rows.filter((r) => r.group !== "releases").length) }),
              ),
              `chip:${b.connector}`,
            );
            c.setAttribute("aria-pressed", String(b.connector === chosen));
            return c;
          }),
        )
      : null;
    let body: HTMLElement[] = [];
    if (board) {
      const st = status.get(board.connector);
      const now = Date.now() / 1000;
      const stale = st ? staleNote(st, now) : null;
      const line = stale ?? (st?.overBudget ? t("Daily request limit reached. Checks resume when the budget resets.")
        : st?.lastOk ? t("Synced {age}", { age: ago(st.lastOk, now) }) : t("Waiting for the first check"));
      // The repositories it has rows for, in the order GitHub gave them.
      const repos = [...new Set(board.rows.flatMap((r) => (r.facts.repo ? [r.facts.repo] : [])))];
      if (repo && !repos.includes(repo)) repo = null;
      const mine = board.rows.filter((r) => !repo || r.facts.repo === repo);
      const count = (id: Tab) => mine.filter(TABS[id]).length;
      const shown: Tab = tab ?? (count("inbox") ? "inbox" : "prs");
      const fresh = mine.filter((r) => needs(r) && !isSeen(board.connector, r)).length;
      const failing = mine.filter((r) => r.group === "branches" && r.checks === "failing").length;
      const tabButton = (id: Tab, word: string, badge: string | null, hot = false) => {
        const b = fid(
          el(
            "button",
            {
              class: `nest-sub nest-filter${id === shown ? " on" : ""}`,
              onclick: () => {
                tab = id;
                picked = null;
                detailOpen = false;
                remember();
                draw(true);
              },
            },
            el("span", { text: word }),
            badge ? el("b", { class: hot ? "hot" : "", text: badge }) : null,
          ),
          `tab:${id}`,
        );
        b.setAttribute("aria-pressed", String(id === shown));
        return b;
      };
      const inTab = mine.filter(TABS[shown]);
      const rows = inTab.filter(r => !query || [r.title, r.name, r.facts.repo, r.facts.branch, r.facts.author ? `@${r.facts.author}` : null].filter(Boolean)
        .join(" ").toLocaleLowerCase(locale()).includes(query));
      const heads =
        shown === "inbox"
          ? INBOX.map((g) => ({ label: board.connector === "gitlab" && g.label === "Your pull requests" ? t("Your merge requests") : t(g.label), has: g.has }))
          : shown === "prs"
            ? GROUPS.filter((g) => g.id !== "branches").map((g) => ({ label: board.connector === "gitlab" && g.id === "yours" ? t("Your merge requests") : t(g.label), has: (r: RowView) => r.group === g.id }))
            : [{ label: "", has: () => true }];
      // The first row shown is picked, in the sections' order.
      if (!picked || !rows.some((r) => r.item === picked)) {
        picked = heads.flatMap((g) => rows.filter(g.has))[0]?.item ?? null;
        detailOpen = false;
        asking = null;
      }
      const groups = heads.flatMap((g) => {
        const these = rows.filter(g.has);
        return these.length ? [...(g.label ? [el("div", { class: "records-head" }, el("span", { text: g.label }), el("span", { class: "conn-count", text: String(these.length) }))] : []), ...these.map((r) => row(board, r))] : [];
      });
      const empty = query ? t("No items match your search.") : shown === "inbox" ? t("Nothing needs you right now.") : repo ? t("Nothing here for this repository.") : t("Nothing open right now.");
      const emptyRow = () =>
        viewState("empty", query ? t("No results") : empty,
          query ? empty : undefined,
          repo || query
            ? el("button", {
                class: "outline",
                text: t("Clear filters"),
                onclick: () => {
                  repo = null;
                  search.value = "";
                  rememberQuery();
                  picked = null;
                  detailOpen = false;
                  remember();
                  draw(true);
                  search.focus();
                },
              })
            : null,
        );
      const option = (value: string, text: string) => {
        const o = el("option", { text });
        o.value = value;
        return o;
      };
      const pickRepo = repos.length > 1 ? fid(el("select", { class: "conn-repo" }, option("", t("All repos")), ...repos.map((x) => option(x, x))), "act:repo") : null;
      if (pickRepo) {
        pickRepo.value = repo ?? "";
        pickRepo.setAttribute("aria-label", t("Repository"));
        pickRepo.addEventListener("change", () => {
          repo = pickRepo.value || null;
          picked = null;
          detailOpen = false;
          remember();
          draw(true);
        });
      }
      const pick = rows.find((r) => r.item === picked);
      // Asks the connectors again; the answer comes as new rows and a new status, read after. The
      // button stays enabled (and keeps the keyboard): a second click while asking is ignored.
      const refresh = fid(
        el("button", {
          class: "outline",
          text: refreshing ? t("Checking…") : t("↻ Refresh"),
          onclick: poll,
        }),
        "act:refresh",
      );
      refresh.setAttribute("aria-busy", String(refreshing));
      const failure = refreshError ? viewState("error", t("Connections could not update. Try again."), t("The last loaded view is kept and may be out of date.")) : null;
      body = [
        ...(failure ? [failure] : []),
        el(
          "header",
          { class: "activity-heading conn-head" },
          el("div", { class: "conn-head-main" }, el("h2", { text: t("Connections") }),
            el("div", { class: "conn-source" },
              !chips ? el("span", { class: "conn-chip on", text: name(board.connector) }) : null,
              el("div", { class: "conn-sync" }, el("p", { class: `conn-status${stale || st?.overBudget ? " stale" : st?.lastOk ? "" : " pending"}`, text: line }), refresh))),
          el("div", { class: "conn-actions" }, fid(el("button", { class: "outline", text: t("Manage connections"), onclick: actions.settings }), "act:manage")),
        ),
        el(
          "nav",
          { class: "nest-subs conn-tabs" },
          tabButton("inbox", t("Inbox"), fresh ? t("{n} new", { n: fresh }) : null),
          tabButton("prs", board.connector === "gitlab" ? t("Merge requests") : t("Pull requests"), String(count("prs"))),
          tabButton("runs", board.connector === "gitlab" ? t("Pipelines") : t("Actions"), failing ? t("{n} failing", { n: failing }) : String(count("runs")), failing > 0),
          tabButton("rels", t("Releases"), String(count("rels"))),
          issueTab && board.connector === "github" ? tabButton("issues", t("Issues"), issueTab.count()?.toString() ?? null) : null,
        ),
        shown === "issues" && issueTab ? issueTab.toolbar() : el("div", { class: "conn-toolbar" }, el("div", { class: "conn-search-box" }, icon("search", 15, 1.8), search), pickRepo,
          el("span", { class: "conn-results", text: t("Results: {shown} of {total}", { shown: rows.length, total: inTab.length }) })),
        shown === "issues" && issueTab ? issueTab.body(window.innerWidth < 900, () => draw()) : (() => {
          const narrow = window.innerWidth < 900;
          const showDetail = !!pick && (!narrow || detailOpen);
          return el(
            "div",
            { class: `conn-body${showDetail && narrow ? " detail-open" : ""}` },
            narrow && showDetail ? null : (() => {
              const list = el("div", { class: "conn-list" }, ...(groups.length ? groups : [emptyRow()]));
              fid(list, "act:list");
              list.tabIndex = 0;
              list.setAttribute("aria-label", t("Connections"));
              list.setAttribute("role", "region");
              sidePanel(list, "connections", "Connections", 380, "left", 240, 560);
              return list;
            })(),
            showDetail ? detail(board, pick!, narrow) : null,
          );
        })(),
      ];
    }
    const faces = el("div", { class: "nest-subs conn-faces" }, ...[false, true].map(zeca => {
      const button = fid(el("button", { class: `nest-sub${zecaFace === zeca ? " on" : ""}`, text: zeca ? t("For Zeca") : t("For you"), onclick: () => {
        zecaFace = zeca; asking = null; remember();
        if (zeca) readTools();
        draw();
      } }), zeca ? "face:zeca" : "face:you");
      button.setAttribute("aria-pressed", String(zecaFace === zeca));
      return button;
    }));
    faces.setAttribute("role", "group");
    faces.setAttribute("aria-label", t("Connection audience"));
    if (actions.zecaTools) {
      const split = body.findIndex(node => node.classList.contains("conn-tabs"));
      if (split >= 0) {
        // The audience sits in the header row, beside Manage connections.
        body.find(node => node.classList.contains("conn-head"))?.querySelector(".conn-actions")?.prepend(faces);
        if (zecaFace) body.splice(split, body.length, ...toolView(isOn("github")));
      } else if (known) {
        body = [el("header", { class: "activity-heading conn-head" }, el("h2", { text: t("Connections") }), fid(el("button", { class: "outline", text: t("Manage connections"), onclick: actions.settings }), "act:manage")), faces, ...(zecaFace ? toolView(isOn("github")) : [])];
      }
    }
    const statusWarning = statusFailed ? viewState("error", t("Connection status could not load. Try again."), undefined,
      fid(el("button", { class: "outline", text: t("Try again"), onclick: readStatus }), "act:status-retry")) : null;
    statusWarning?.setAttribute("role", "alert");
    element.replaceChildren(
      ...(statusWarning ? [statusWarning] : []),
      ...(!board && refreshError ? [viewState("error", t("Connections could not update. Try again."))] : []),
      ...(chips ? [chips] : []),
      ...body,
      ...(zecaFace ? [] : pending).map(c => {
        // A first check that failed says so, with the fix at hand: never "is on" beside a red error.
        const error = status.get(c.id)?.error ?? null;
        const fix = error && error.includes("gh auth login") ? "gh auth login" : error && error.includes("glab auth login") ? "glab auth login --hostname gitlab.com" : null;
        const copy = fix ? fid(copyTextButton(fix, "outline", t("Copy {command}", { command: fix })), `copy-fix:${c.id}`) : null;
        copy?.prepend(el("code", { class: "conn-fix", text: fix! }));
        return el("section", { class: "conn-waiting" },
          el("h3", { text: c.name }),
          el("p", { text: error ? t("{name} is on, but its first check failed.", { name: c.name }) : t("{name} is on; its card shows after its first check.", { name: c.name }) }),
          error ? (() => { const p = el("p", { class: "conn-refused" }, ...withCode(connectorError(error))); p.setAttribute("role", "status"); return p; })()
            : status.get(c.id)?.overBudget ? el("p", { class: "conn-status stale", text: t("Daily request limit reached. Checks resume when the budget resets.") }) : null,
          el("div", { class: "conn-actions" },
            copy,
            fid(el("button", { class: "outline", text: refreshing ? t("Checking…") : error ? t("Check again") : t("↻ Refresh"), onclick: poll }), `refresh:${c.id}`)));
      }),
      ...(!zecaFace && !board && add ? [add] : []),
      ...(!board && !add && !pending.length && !statusFailed ? [viewState("loading", t("Checking connections…"))] : []),
    );
    element.setAttribute("aria-busy", String(refreshing));
    const list = element.querySelector<HTMLElement>(".conn-list");
    if (list) list.scrollTop = listTop;
    const nextDetail = element.querySelector<HTMLElement>(".conn-detail");
    if (nextDetail && nextDetail.dataset.item === oldDetail?.dataset.item) nextDetail.scrollTop = detailScroll;
    if (scroll !== undefined && element.parentElement) element.parentElement.scrollTop = scroll;
    if (had) {
      // A button gone or disabled by its own click (Cancel, Merge, ✓) hands the focus to the
      // detail's next action, not to the page.
      const at = (id: string) => element.querySelector<HTMLButtonElement>(`[data-fid="${CSS.escape(id)}"]:not(:disabled)`);
      (at(had) ?? (had.startsWith("act:") ? (at("act:merge") ?? at("act:zeca") ?? at("act:open")) : null))?.focus({ preventScroll: true });
    }
    if (focusDetail && nextDetail) {
      focusDetail = false;
      nextDetail.querySelector<HTMLElement>('[data-fid="detail:title"]')?.focus({ preventScroll: true });
    }
  };
  const rememberQuery = () => { try { localStorage.setItem(searchKey, search.value); } catch { /* Keep the current search usable. */ } };
  search.addEventListener("input", () => { asking = null; rememberQuery(); draw(true); });
  element.addEventListener("keydown", e => {
    if (e.key !== "Escape" || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
    if (asking) { asking = null; draw(); element.querySelector<HTMLElement>('[data-fid="act:merge"]')?.focus(); }
    else if (!zecaFace && detailOpen && window.innerWidth < 900) {
      detailOpen = false; remember(); draw();
      element.querySelector<HTMLElement>(`[data-fid="row:${CSS.escape(picked ?? "")}"]`)?.focus();
    } else if (e.target === search && search.value) { search.value = ""; rememberQuery(); draw(true); search.focus(); }
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  // CSS and the list/detail DOM must switch at the same breakpoint.
  matchMedia("(min-width: 900px)").addEventListener("change", () => draw());
  void actions.loadPlace?.().then((place) => {
    if (!restored && place) { ({ chosen, picked, repo, tab, detailOpen } = place); zecaFace = place.zeca ?? false; }
  }, () => {}).then(() => {
    restored = true;
    if (zecaFace) readTools();
    draw();
    if (detailOpen && element.offsetParent !== null) {
      (element.querySelector<HTMLElement>(".conn-back") ?? element.querySelector<HTMLElement>(".conn-row.on"))?.focus();
    }
  });
  /** Reads when each connector last synced (and why a poll failed): the head says it as a fact. */
  const readStatus = () => {
    const mine = ++statusAsked;
    void actions.status().then(
      (all) => {
        if (mine !== statusAsked) return;
        status = new Map(all.map((c) => [c.id, c]));
        known = true;
        statusFailed = false;
        draw();
      },
      () => {
        if (mine !== statusAsked) return;
        statusFailed = true;
        draw();
      },
    );
  };
  const poll = () => {
    if (refreshing) return;
    refreshing = true;
    void actions.refresh().then(() => { refreshError = false; }, () => { refreshError = true; }).finally(() => {
      refreshing = false;
      readStatus();
      draw();
    });
    draw();
  };
  // "Synced 2 min ago" ages while the tab is open; a failed poll changes no row. Asked again each
  // minute, only while the tab is in sight.
  window.setInterval(() => {
    if (element.isConnected && element.offsetParent !== null && !document.hidden) readStatus();
  }, 60_000);
  return {
    element,
    select: (connector, item) => {
      restored = true;
      zecaFace = false;
      chosen = connector; picked = item; repo = null; tab = "inbox";
      search.value = ""; detailOpen = true; focusDetail = true; asking = null;
      rememberQuery();
      remember(); draw();
    },
    update: (v) => {
      if (view && JSON.stringify(v.boards ?? []) === JSON.stringify(view.boards ?? [])) {
        view = v;
        return;
      }
      view = v;
      // New rows came from a poll: its status is new too.
      readStatus();
    },
    redraw: () => draw(),
    flush: () => {
      if (restored && view) remember();
      return saved;
    },
    refresh: () => {
      if (zecaFace) readTools();
      draw();
      readStatus();
    },
  };
}
