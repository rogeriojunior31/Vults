import { sidePanel } from "./panels";
// The Nest's Connections tab (ADR 0006) in three panes: a rail of connections (each with its mark,
// account and sync ring; the chosen one's views and repositories, the flock perched on them), its
// rows, and the row picked in detail beside them. Below 900 px the rail becomes a strip and the
// detail its own view. With two or more on, All connections leads the rail: one Inbox across
// every board, each row with its connection's mark.
// Only connectors that exist are offered (ADR 0006), and only what each row holds is shown;
// turning one on stays in Settings.
import type { BoardView, ConnectorStatus, ConnectionsPlace } from "../../bridge";
import { CONNECTORS, connectorError, withCode } from "../../connectors";
import { el } from "../../dom";
import { createItemDetail, workDraft, type IssueActs, type ReadItem } from "./connections-detail";
import type { ReadFiles } from "./connections-code";
import { createRowReading, fixDraft, type RowReads } from "./connections-runs";
import { createIssues, type IssuePage, type IssueQuery } from "./connections-issues";
import { locale, t, tk } from "../../i18n";
import { copyTextButton } from "../../clipboard";
import { viewState } from "./view-state";
import { ago, CHECKS, GROUPS, question, staleNote, tag } from "../../island/board";
import { isSeen, markSeen, onSeen } from "../../island/seen";
import { icon } from "../../island/icons";
import { brandMark } from "../../brands";
import { AGENT_NAME } from "../../island/views";
import type { CheckState, RowView, Said, ViewModel } from "../../view.gen";

export interface ConnectionsActions {
  /** Settings → Repositories and issues, where what Zeca may do with each connection is chosen. */
  zecaSettings?: () => void;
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
  /** A conversation on `repository` with `draft` in its composer, nothing sent: in `folder` when
   *  given, else in a clone of it when one is known (*Work on this*, *Send to the session*). */
  work?: (repository: string, draft: string, folder: string | null) => void;
  /** The Issues tab's search (C3), and an issue's page. */
  issues?: (q: IssueQuery, after: string | null) => Promise<IssuePage>;
  openIssue?: (repository: string, number: number) => void;
  /** Issue actions from the detail (C4, C5): proposed, previewed, confirmed by a click. */
  issueActs?: IssueActs;
  /** What a failing branch broke and a release's notes, for their detail. */
  rowReads?: RowReads;
  /** A pull request's changed files for its Code tab (C8). */
  prFiles?: ReadFiles;
  /** How each merge went, from the app. */
  onMerged: (cb: (m: { connector: string; item: string; error: string | null; status?: string }) => void) => void;
}

/** What the tab adds for itself: the Chat with a question in its composer, only with Zeca on. */
export interface ConnectionsAsk {
  ask: ((text: string) => void) | null;
}

type Tab = "repos" | "inbox" | "prs" | "runs" | "rels" | "issues";
/** Each view's name, as the catalogs key it; GitLab names two of them its own way. */
const viewKey = (id: Tab, connector: string | null): string =>
  connector === "gitlab" && id === "prs" ? "Merge requests" : connector === "gitlab" && id === "runs" ? "Pipelines"
    : ({ repos: "Repositories", inbox: "Inbox", prs: "Pull requests", runs: "Actions", rels: "Releases", issues: "Issues" } as const)[id];
/** Each view's Lucide drawing, beside its name in the rail. */
const VIEW_ICON = { repos: "folder", inbox: "inbox", prs: "pull", runs: "zap", rels: "tag", issues: "circleDot" } as const;
/** What waits on the user: a review asked of them, their pull request failing, sent back or ready
 *  to merge, a default branch failing. */
const needs = (r: RowView) =>
  r.group === "to-review" || (r.group === "yours" && (r.checks === "failing" || r.review === "changes" || r.merge)) || (r.group === "branches" && r.checks === "failing");
const TABS: Record<Tab, (r: RowView) => boolean> = {
  // The overview draws repositories, not rows.
  repos: () => false,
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
    : r.checks === "failing" ? { text: failedText(r), kind: "failing" }
    : r.review === "changes" ? tag(r)
    : r.checks === "running" ? { text: t(CHECKS.running), kind: "running" }
    : tag(r) ?? (r.checks ? { text: t(CHECKS[r.checks]), kind: r.checks } : r.group === "to-review" ? { text: t("Review requested"), kind: "requested" } : null);

/** What failed, by name when the connector said: "secrets failed", "secrets and 2 more failed". */
function failedText(r: RowView): string {
  const failed = r.facts.runs.filter(c => c.state === "failed").map(c => c.name);
  if (!failed.length) return t(CHECKS.failing);
  return failed.length === 1 ? t("{check} failed", { check: failed[0] }) : t("{check} and {n} more failed", { check: failed[0], n: failed.length - 1 });
}

/** `chosen` for the Inbox of every connection at once; a saved place from before it holds an id. */
const ALL = "*";

const perchSig = (v: ViewModel) => JSON.stringify((v.sessions ?? []).map((s) => [s.agent, s.agent_name, s.project, s.cwd]));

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
  const workIn = actions.work;
  const reading = actions.itemDetail
    ? createItemDetail(actions.itemDetail, () => draw(), fid, actions.issueActs ?? null, actions.prFiles ?? null, workIn ? (it) => workIn(it.repository, workDraft(it), null) : null)
    : null;
  const rowReading = actions.rowReads ? createRowReading(actions.rowReads, () => draw(), fid) : null;
  const issueTab = actions.issues
    ? createIssues({ read: actions.issues, reading, open: (repo, n) => actions.openIssue?.(repo, n), ask: () => actions.zeca(), fid, redraw: () => draw() })
    : null;
  const search = fid(el("input", { class: "conn-search" }), "act:search");
  search.type = "search";
  const searchKey = "vults.connections-query";
  try { search.value = localStorage.getItem(searchKey) ?? ""; } catch { /* Filtering remains local without storage. */ }
  /** The Inbox's seen rows, folded under their own heading until opened. */
  let showSeen = false;
  /** The rail's layout, kept on this computer: folded to its marks, and the chosen connection's
   *  views and repositories open or closed. */
  const RAIL_KEY = "vults.connections.rail";
  const railState = { folded: false, views: true, repos: true };
  try { Object.assign(railState, JSON.parse(localStorage.getItem(RAIL_KEY) ?? "{}")); } catch { /* Open by default. */ }
  const keepRail = () => { try { localStorage.setItem(RAIL_KEY, JSON.stringify(railState)); } catch { /* Kept for this window. */ } };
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
    const place = { chosen, picked, repo, tab, detailOpen };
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
  /** The flock's sessions working in `owner/repo`: their project is named after its folder. */
  const perched = (x: string) => (view?.sessions ?? []).filter((s) => s.project.toLowerCase() === (x.split("/")[1] ?? x).toLowerCase());
  const name = (id: string) => CONNECTORS.find((c) => c.id === id)?.name ?? id;
  /** A rail entry's count of new rows: the figure shown, its words read; nothing at zero. */
  const newCount = (n: number) => {
    if (!n) return null;
    const figure = el("span", { text: String(n) });
    figure.setAttribute("aria-hidden", "true");
    return el("span", { class: "conn-rail-count" }, figure, el("span", { class: "conn-sr", text: t("{n} new", { n }) }));
  };
  /** What `picked` holds for a row: its item, or under All connections its connector too, since two
   *  connectors may name items alike. */
  const keyOf = (b: BoardView, r: RowView) => (chosen === ALL ? `${b.connector}\n${r.item}` : r.item);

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

  /** A row's second line: its name, then its branch; when it last changed sits at the row's end. */
  const sub = (r: RowView) => (r.group !== "branches" && r.facts.branch ? `${r.name} · ${r.facts.branch}` : r.name);

  const row = (b: BoardView, r: RowView) => {
    const end = label(r);
    const when = r.facts.updated !== null ? el("time", { class: "conn-row-time", text: ago(r.facts.updated, Date.now() / 1000) }) : null;
    // The connection's mark only under All connections, where it tells the sources apart; under
    // one connection the rail already shows it.
    const marked = chosen === ALL;
    const line = fid(
      el(
        "button",
        {
          // Seen rows stay here, dimmed: they left Quick, not the panel.
          class: `conn-row ${stateOf(r)}${marked ? " marked" : ""}${keyOf(b, r) === picked ? " on" : ""}${isSeen(b.connector, r) ? " seen" : ""}`,
          onclick: () => {
            picked = keyOf(b, r);
            if (window.innerWidth < 900) detailOpen = true;
            remember();
            draw();
            if (detailOpen) element.querySelector<HTMLElement>(".conn-back")?.focus();
          },
        },
        marked ? el("span", { class: "conn-repo-mark" }, brandMark(b.connector, name(b.connector), 20)) : null,
        icon(iconOf(r), 15, 1.6),
        el("span", { class: "conn-row-words" }, el("strong", { text: r.title }),
          el("span", { class: "conn-row-meta" }, el("small", { text: sub(r) }), isSeen(b.connector, r) ? el("span", { class: "conn-seen" }, icon("check", 12, 2), el("span", { text: t("Seen") })) : null)),
        when || end || r.facts.runs.length ? el("span", { class: "conn-row-side" }, when,
          end ? el("span", { class: `conn-tag ${end.kind}`, text: end.text }) : null, checksBar(r.facts.runs)) : null,
      ),
      `row:${keyOf(b, r)}`,
    );
    if (keyOf(b, r) === picked) line.setAttribute("aria-current", "true");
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
    // *Send to the session*: the failure in a conversation's draft, in the folder of the flock's
    // session working on this repository when there is one; the user sends it.
    if (ask && workIn && f.repo && r.checks === "failing" && r.group !== "releases") {
      const repository = f.repo;
      const here = perched(repository).find((s) => s.cwd);
      const send = fid(el("button", { class: "outline", text: t("Send to the session"), onclick: () => {
        // Read at the click: What broke or the pull request may have arrived since the draw.
        const draft = fixDraft({
          kind: r.group === "branches" ? "branch" : "pr", repository, ref, title: r.title, branch: f.branch,
          commit: reading?.peek(r.item)?.pr?.headOid ?? null,
          failed: f.runs.filter((c) => c.state === "failed").map((c) => c.name),
        }, rowReading?.failed(r) ?? null);
        workIn(repository, draft, here?.cwd ?? null);
      } }), "act:send-session");
      send.title = here
        ? t("{agent} is working in this repository: the Chat opens in its folder, {folder}, with the failure in the draft. Nothing is sent.", { agent: here.agent_name ?? AGENT_NAME[here.agent], folder: here.cwd! })
        : t("The Chat opens with the failure in the draft, in a clone of this repository when one is known. Nothing is sent.");
      acts.push(send);
    }
    if (r.link) acts.push(fid(el("button", { class: acts.length ? "outline" : "primary", onclick: () => actions.open(b.connector, r.item) }, el("span", { text: t("Open in {name}", { name: name(b.connector) }) }), icon("openOut", 13, 2)), "act:open"));
    // A release never reaches Quick: nothing for ✓ to clear.
    if (r.group !== "releases" && !isSeen(b.connector, r)) {
      const done = fid(el("button", { class: "outline", onclick: () => (markSeen(b, [r]), draw()) }, icon("check", 14, 2), el("span", { text: t("Seen") })), "act:seen");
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
    const context = r.group === "releases" ? [] : [r.group === "branches" ? null : f.branch, f.author ? `@${f.author}` : null, diffLine(r)].filter((x): x is string => !!x);
    const heading = fid(el("h3", { text: r.title }), "detail:title");
    heading.tabIndex = -1;
    const panel = el(
      "section",
      { class: `conn-detail ${stateOf(r)}` },
      narrow
        ? fid(
            el("button", {
              class: "outline conn-back",
              text: t("Connections"),
              onclick: () => {
                detailOpen = false;
                remember();
                draw();
                element.querySelector<HTMLElement>(`[data-fid="row:${CSS.escape(keyOf(b, r))}"]`)?.focus();
              },
            }),
            "act:back-detail",
          )
        : null,
      // As the sketch: where it lives, its title, then its state word leading the facts under it.
      el("div", { class: "conn-detail-head" }, brandMark(b.connector, name(b.connector), 16), (() => {
        const where = el("span", { class: "conn-detail-ref", text: ref });
        where.title = ref;
        return where;
      })()),
      heading,
      end || context.length ? el("div", { class: "conn-context" }, end ? el("span", { class: `conn-tag ${end.kind}`, text: end.text }) : null, ...context.map(text => el("span", { text }))) : null,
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
      // What broke leads; every check follows it.
      b.connector === "github" ? rowReading?.view(r) ?? null : null,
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
    // Add a connection: only connectors that exist (ADR 0006) and are off. One that is on has its
    // card; turning one on stays in Settings, the only window that may (ADR 0006).
    // A card that exists means on, whatever an older status said.
    const hasCard = (id: string) => all.some((b) => b.connector === id);
    const isOn = (id: string) => hasCard(id) || status.get(id)?.enabled === true;
    // All connections is offered only with two or more on: with one it would repeat that one's
    // Inbox and hide its views. A second that is on but has not polled yet keeps a restored All.
    // An empty first view may precede the connector's poll; keep the restored choice until
    // there are boards to reconcile it against.
    const offerAll = all.length > 1 || (all.length === 1 && CONNECTORS.filter((c) => isOn(c.id)).length > 1) || (!known && chosen === ALL);
    if (all.length && (!chosen || (chosen === ALL ? !offerAll : !all.some((b) => b.connector === chosen)))) {
      chosen = all[0].connector;
      picked = null;
      repo = null;
      detailOpen = false;
      asking = null;
    }
    const merged = chosen === ALL;
    const board = merged ? null : (all.find((b) => b.connector === chosen) ?? null);
    /** The boards the list draws from: the chosen one, or every one under All connections. */
    const boards = merged ? all : board ? [board] : [];
    const off = known ? CONNECTORS.filter((c) => !isOn(c.id)) : [];
    // On, but its first poll has not brought a card yet.
    const pending = CONNECTORS.filter((c) => !hasCard(c.id) && status.get(c.id)?.enabled === true);
    // None on: one way to Settings, not a list of every connector there could be.
    const add = known && off.length === CONNECTORS.length
      ? viewState("empty", t("No connection is on."), t("Turn one on in Settings or in the first-run setup; it shows here once it answers."),
          fid(el("button", { class: "outline", text: t("Add a connection"), onclick: actions.settings }), "act:add-connection"))
      : null;
    const rail = (views: HTMLElement | null, repoList: HTMLElement | null): HTMLElement => {
      const now = Date.now() / 1000;
      const wide = window.innerWidth >= 900;
      const folded = wide && railState.folded;
      const blocks = CONNECTORS.filter((c) => isOn(c.id)).flatMap((c) => {
        const b = all.find((x) => x.connector === c.id);
        const st = status.get(c.id);
        const on = isOn(c.id);
        const health = !on ? "off" : st?.error ? "bad" : st?.overBudget ? "limit" : st && staleNote(st, now) ? "stale" : st?.lastOk ? "ok" : "pending";
        const account = st?.account ? (st.host ? `@${st.account} · ${st.host}` : `@${st.account}`) : b ? t("Connected") : null;
        const said = { ok: t("Synced"), bad: t("Its last check failed"), limit: t("Request limit reached"), stale: t("Out of date"), off: t("Off"), pending: t("Waiting for the first check") }[health];
        // The ring's color has words too: named to a screen reader, and written beside the account
        // whenever it is not simply synced.
        const ring = el("span", { class: `conn-ring ${health}` }, brandMark(c.id, c.name, 20));
        ring.title = said;
        ring.setAttribute("role", "img");
        ring.setAttribute("aria-label", said);
        const second = el("small", {},
          account ? el("span", { class: "conn-rail-account", text: account }) : null,
          health !== "ok" ? el("span", { class: "conn-rail-state", text: said }) : null);
        second.title = [account, health !== "ok" ? said : null].filter(Boolean).join(" · ");
        const words = el("span", { class: "conn-rail-words" }, el("strong", { text: c.name }), second);
        const isChosen = !!b && b.connector === chosen;
        const fresh = b ? b.rows.filter((r) => needs(r) && !isSeen(b.connector, r)).length : 0;
        // The chosen one's head opens and closes its views and repositories (wide only: narrow,
        // the views row is the only way between them).
        const open = !wide || railState.views;
        const head = b
          ? fid(el("button", { class: `conn-rail-head${isChosen ? " on" : ""}`, onclick: () => {
              if (isChosen) {
                if (!wide || folded) return;
                railState.views = !railState.views; keepRail(); draw();
                return;
              }
              chosen = b.connector; picked = null; detailOpen = false; repo = null; tab = null; remember(); draw(true);
            } }, ring, words, isChosen ? null : newCount(fresh),
            isChosen && wide && !folded ? el("span", { class: "conn-rail-chevron" }, icon(open ? "chevronDown" : "chevron", 12, 2)) : null), `chip:${b.connector}`)
          : el("div", { class: "conn-rail-head off" }, ring, words);
        head.title = folded ? `${c.name} · ${said}` : "";
        if (b) head.setAttribute("aria-current", String(isChosen));
        if (b && isChosen && wide && !folded) head.setAttribute("aria-expanded", String(open));
        return isChosen && open && !folded ? [head, ...(views ? [views] : []), ...(repoList ? [repoList] : [])] : [head];
      });
      const everyone = (() => {
        if (!offerAll) return [];
        const fresh = all.reduce((n, b) => n + b.rows.filter((r) => needs(r) && !isSeen(b.connector, r)).length, 0);
        // The connections that are on, not the boards: one may be on before its first card. One alone
        // shows only while a restored All waits for the status.
        const onCount = Math.max(all.length, CONNECTORS.filter((c) => isOn(c.id)).length);
        const marks = el("span", { class: "conn-ring conn-ring-all" }, ...all.slice(0, 4).map((b) => brandMark(b.connector, name(b.connector), 12)));
        const head = fid(el("button", { class: `conn-rail-head conn-rail-all${merged ? " on" : ""}`, onclick: () => {
          if (merged) return;
          chosen = ALL; picked = null; detailOpen = false; repo = null; tab = null; remember(); draw(true);
        } }, marks,
        el("span", { class: "conn-rail-words" }, el("strong", { text: t("All connections") }), el("small", { text: onCount === 1 ? t("Inbox of 1 connection") : t("Inbox of {n} connections", { n: onCount }) })),
        newCount(fresh)), `chip:${ALL}`);
        head.setAttribute("aria-current", String(merged));
        return merged ? [head, el("p", { class: "conn-rail-note", text: t("Choose a connection for its views and repositories.") })] : [head];
      })();
      const foldButton = wide ? fid(el("button", { class: "conn-rail-fold", onclick: () => { railState.folded = !railState.folded; keepRail(); draw(); } },
        icon(folded ? "sideRight" : "sideLeft", 15)), "act:rail-fold") : null;
      if (foldButton) {
        const name = folded ? t("Show the connections") : t("Fold the connections");
        foldButton.title = name;
        foldButton.setAttribute("aria-label", name);
        foldButton.setAttribute("aria-expanded", String(!folded));
      }
      // Turning one on is Settings' job: one quiet line, however many connectors there are.
      const addLink = fid(el("button", { class: "conn-rail-add", onclick: actions.settings }, icon("plus", 13, 2), el("span", { text: t("Add a connection") })), "act:rail-add");
      if (folded) { addLink.title = t("Add a connection"); addLink.setAttribute("aria-label", t("Add a connection")); }
      const r = el("nav", { class: `conn-rail${folded ? " folded" : ""}` }, ...(foldButton ? [foldButton] : []), ...everyone, ...blocks, addLink);
      r.setAttribute("aria-label", t("Connections"));
      return r;
    };
    /** A connection that is on with no card yet: a first check that failed says so, with the fix at
     *  hand (never "is on" beside a red error), as does one out of budget. */
    const waitingCard = (c: (typeof CONNECTORS)[number]) => {
      const error = status.get(c.id)?.error ?? null;
      const fix = error && error.includes("gh auth login") ? "gh auth login" : error && error.includes("glab auth login") ? "glab auth login --hostname gitlab.com" : null;
      const copy = fix ? fid(copyTextButton(fix, "outline", t("Copy {command}", { command: fix })), `copy-fix:${c.id}`) : null;
      copy?.prepend(el("code", { class: "conn-fix", text: fix! }));
      return el("section", { class: "conn-waiting" },
        el("h3", {}, brandMark(c.id, c.name, 16), el("span", { text: c.name })),
        el("p", { text: error ? t("{name} is on, but its first check failed.", { name: c.name }) : t("{name} is on; its card shows after its first check.", { name: c.name }) }),
        error ? (() => { const p = el("p", { class: "conn-refused" }, ...withCode(connectorError(error))); p.setAttribute("role", "status"); return p; })()
          : status.get(c.id)?.overBudget ? el("p", { class: "conn-status stale", text: t("Daily request limit reached. Checks resume when the budget resets.") }) : null,
        el("div", { class: "conn-actions" },
          copy,
          fid(el("button", { class: "outline", onclick: poll }, icon("retry", 14, 2), el("span", { text: refreshing ? t("Checking…") : error ? t("Check again") : t("Refresh") })), `refresh:${c.id}`)));
    };
    let body: HTMLElement[] = [];
    /** The page's title row, always first: a warning sits under it, never above it. */
    let head: HTMLElement | null = null;
    if (!boards.length) {
      // No card yet: the page keeps its title, and Manage connections while one is on and waiting;
      // turning one on is each Add a connection row's own action.
      head = el("header", { class: "activity-heading conn-head" },
        el("div", { class: "conn-head-main" }, el("h2", { text: t("Connections") })),
        pending.length ? el("div", { class: "conn-actions" }, fid(el("button", { class: "outline", text: t("Manage connections"), onclick: actions.settings }), "act:manage")) : null);
    }
    if (boards.length) {
      // Under All connections each row keeps its board: its mark, its seen marks, its detail.
      const from = new Map<RowView, BoardView>(boards.flatMap((b) => b.rows.map((r): [RowView, BoardView] => [r, b])));
      const boardOf = (r: RowView) => from.get(r)!;
      const now = Date.now() / 1000;
      // The head speaks for the stalest of its connections: a synced one never hides a stuck one.
      const sts = boards.map((b) => status.get(b.connector));
      const st = sts.find((x) => x?.error || x?.overBudget || (x && staleNote(x, now)))
        ?? (sts.some((x) => !x?.lastOk) ? sts.find((x) => !x?.lastOk) : sts.reduce((a, x) => ((x?.lastOk ?? 0) < (a?.lastOk ?? 0) ? x : a)));
      const stale = st ? staleNote(st, now) : null;
      const line = stale ?? (st?.overBudget ? t("Daily request limit reached. Checks resume when the budget resets.")
        : st?.lastOk ? t("Synced {age}", { age: ago(st.lastOk, now) }) : t("Waiting for the first check"));
      // The repositories it has rows for, in the order GitHub gave them; none to filter under All.
      const repos = board ? [...new Set(board.rows.flatMap((r) => (r.facts.repo ? [r.facts.repo] : [])))] : [];
      if (repo && !repos.includes(repo)) repo = null;
      const mine = boards.flatMap((b) => b.rows).filter((r) => !repo || r.facts.repo === repo);
      const count = (id: Tab) => mine.filter(TABS[id]).length;
      // Under All connections only the Inbox applies: the other views are one connection's.
      // Until one is picked: what needs you, else the pull requests, else every repository at a glance.
      const shown: Tab = merged ? "inbox" : tab ?? (count("inbox") ? "inbox" : count("prs") || !repos.length ? "prs" : "repos");
      const fresh = mine.filter((r) => needs(r) && !isSeen(boardOf(r).connector, r)).length;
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
            el("span", { class: "conn-view-word" }, icon(VIEW_ICON[id], 14, 1.8), el("span", { text: word })),
            badge ? el("b", { class: hot ? "hot" : "", text: badge }) : null,
          ),
          `tab:${id}`,
        );
        b.setAttribute("role", "tab");
        b.id = `conn-tab-${id}`;
        b.setAttribute("aria-controls", "conn-view");
        b.setAttribute("aria-selected", String(id === shown));
        b.tabIndex = id === shown ? 0 : -1;
        return b;
      };
      const inTab = mine.filter(TABS[shown]);
      // Under All connections a connection's name finds its rows too.
      const rows = inTab.filter(r => !query || [r.title, r.name, r.facts.repo, r.facts.branch, r.facts.author ? `@${r.facts.author}` : null, merged ? name(boardOf(r).connector) : null].filter(Boolean)
        .join(" ").toLocaleLowerCase(locale()).includes(query));
      // Actions: what is failing first, then what runs.
      if (shown === "runs") {
        const rank = (r: RowView) => (r.checks === "failing" ? 0 : r.checks === "running" ? 1 : 2);
        rows.sort((a, b) => rank(a) - rank(b));
      }
      // The Inbox keeps what you saw apart, folded: what is new leads.
      const seenNow = (r: RowView) => shown === "inbox" && isSeen(boardOf(r).connector, r);
      // GitLab says merge request; a merged Inbox with GitLab among others says both.
      const yours = boards.every((b) => b.connector === "gitlab") ? t("Your merge requests")
        : boards.some((b) => b.connector === "gitlab") ? t("Your pull and merge requests") : t("Your pull requests");
      const heads =
        shown === "inbox"
          ? INBOX.map((g) => ({ label: g.label === "Your pull requests" ? yours : t(g.label), has: g.has }))
          : shown === "prs"
            ? GROUPS.filter((g) => g.id !== "branches").map((g) => ({ label: g.id === "yours" ? yours : t(g.label), has: (r: RowView) => r.group === g.id }))
            : [{ label: "", has: () => true }];
      // The first row shown is picked, in the sections' order.
      const seenRows = heads.flatMap((g) => rows.filter(g.has)).filter(seenNow);
      const key = (r: RowView) => keyOf(boardOf(r), r);
      if (!picked || !rows.some((r) => key(r) === picked)) {
        const first = heads.flatMap((g) => rows.filter(g.has).filter((r) => !seenNow(r)))[0];
        picked = first ? key(first) : null;
        detailOpen = false;
        asking = null;
      }
      const groups = heads.flatMap((g) => {
        const these = rows.filter(g.has).filter((r) => !seenNow(r));
        return these.length ? [...(g.label ? [el("div", { class: "records-head" }, el("span", { text: g.label }), el("span", { class: "conn-count", text: String(these.length) }))] : []), ...these.map((r) => row(boardOf(r), r))] : [];
      });
      const empty = query ? t("No items match your search.") : shown === "inbox" ? t("All caught up.") : repo ? t("Nothing here for this repository.") : shown === "prs" ? t("No pull requests waiting on you.") : shown === "rels" ? t("No releases yet.") : t("Nothing open right now.");
      const why = query ? empty
        : shown === "inbox" ? t("Review requests, your pull requests that need something and failing branches show here as they come.")
        : shown === "prs" ? t("Pull requests you opened, and those whose review is asked of you, show here.")
        : repo ? undefined
        : shown === "runs" ? t("Each watched repository's default branch shows here with its latest checks.")
        : shown === "rels" ? t("Releases of the repositories you watch show here once published.")
        : undefined;
      const emptyRow = () =>
        viewState("empty", query ? t("No results") : empty,
          why,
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
      if (seenRows.some((r) => key(r) === picked)) showSeen = true;
      if (seenRows.length) {
        const fold = fid(el("button", { class: "conn-seen-fold", onclick: () => { showSeen = !showSeen; draw(); } },
          icon(showSeen ? "chevronDown" : "chevron", 12, 2), el("span", { text: t("Seen ({n})", { n: seenRows.length }) })), "act:seen-fold");
        fold.setAttribute("aria-expanded", String(showSeen));
        groups.push(fold, ...(showSeen ? seenRows.map((r) => row(boardOf(r), r)) : []));
      }
      const unseen = shown === "inbox" ? rows.filter((r) => !seenNow(r) && r.group !== "releases") : [];
      if (unseen.length > 1) {
        const all = fid(el("button", { class: "ghost conn-seen-all", text: t("Mark all as seen"), onclick: () => {
          for (const b of boards) markSeen(b, unseen.filter((r) => boardOf(r) === b));
          draw();
        } }), "act:seen-all");
        all.title = t("Seen: leaves Quick until it changes, stays in Room");
        groups.push(all);
      }
      const pick = rows.find((r) => key(r) === picked);
      // Asks the connectors again; the answer comes as new rows and a new status, read after. The
      // button stays enabled (and keeps the keyboard): a second click while asking is ignored.
      const refresh = fid(
        el("button", { class: "outline", onclick: poll },
          icon("retry", 14, 2), el("span", { text: refreshing ? t("Checking…") : t("Refresh") })),
        "act:refresh",
      );
      refresh.setAttribute("aria-busy", String(refreshing));
      const failure = refreshError ? viewState("error", t("Connections could not update. Try again."), t("The last loaded view is kept and may be out of date.")) : null;
      const views = board && el(
          "nav",
          { class: "conn-tabs conn-views" },
          repos.length ? tabButton("repos", t("Repositories"), String(repos.length)) : null,
          tabButton("inbox", t("Inbox"), fresh ? t("{n} new", { n: fresh }) : null, fresh > 0),
          tabButton("prs", board.connector === "gitlab" ? t("Merge requests") : t("Pull requests"), count("prs") ? String(count("prs")) : null),
          tabButton("runs", board.connector === "gitlab" ? t("Pipelines") : t("Actions"), failing ? t("{n} failing", { n: failing }) : count("runs") ? String(count("runs")) : null, failing > 0),
          tabButton("rels", t("Releases"), count("rels") ? String(count("rels")) : null),
          issueTab && board.connector === "github" ? tabButton("issues", t("Issues"), issueTab.count() ? String(issueTab.count()) : null) : null,
        );
      // Its repositories: a CI dot each, the flock's sessions working there perched under it; a
      // click shows that repository only (again, all of them).
      const branchOf = (x: string) => board?.rows.find((r) => r.group === "branches" && r.facts.repo === x);
      const reposHead = fid(el("button", { class: "conn-rail-sub", onclick: () => { railState.repos = !railState.repos; keepRail(); draw(); } },
        icon(railState.repos ? "chevronDown" : "chevron", 11, 2), el("span", { text: t("Filter by repository") }), el("span", { class: "conn-rail-sub-count", text: String(repos.length) })), "act:repos-fold");
      reposHead.setAttribute("aria-expanded", String(railState.repos));
      // The way back to every repository is said, not hidden in a second click on the same one.
      const everyRepo = fid(el("button", { class: `conn-repo-pick all${repo === null ? " on" : ""}`, onclick: () => {
        if (repo === null) return;
        repo = null; picked = null; detailOpen = false; remember(); draw(true);
      } }, el("span", { class: "conn-ci all" }), el("span", { class: "conn-repo-name", text: t("All repositories") })), "repo:*");
      everyRepo.setAttribute("aria-pressed", String(repo === null));
      const repoList = repos.length ? el("div", { class: "conn-repos" },
        reposHead,
        ...(railState.repos ? [everyRepo] : []),
        ...(!railState.repos ? [] : repos).map((x) => {
          const ci = branchOf(x)?.checks;
          const pick = fid(el("button", { class: `conn-repo-pick${repo === x ? " on" : ""}`, onclick: () => {
            repo = repo === x ? null : x; picked = null; detailOpen = false; remember(); draw(true);
          } }, el("span", { class: `conn-ci ${ci ?? "none"}` }), el("span", { class: "conn-repo-name", text: x.split("/")[1] ?? x })), `repo:${x}`);
          pick.setAttribute("aria-pressed", String(repo === x));
          // The dot's color in words, and the full name the ellipsis may cut.
          pick.title = ci ? t("{name}: {state}", { name: x, state: t(CHECKS[ci]) }) : x;
          pick.setAttribute("aria-label", pick.title);
          const birds = perched(x);
          return el("div", { class: "conn-repo-item" }, pick,
            ...birds.slice(0, 2).map((b) => el("span", { class: "conn-perch" }, icon("flock", 13, 1.6),
              el("span", { text: t("{agent} working here", { agent: b.agent_name ?? AGENT_NAME[b.agent] }) }))),
            birds.length > 2 ? el("span", { class: "conn-perch more", text: t("{n} more", { n: birds.length - 2 }) }) : null);
        })) : null;
      const header = el(
          "header",
          { class: "activity-heading conn-head" },
          el("div", { class: "conn-head-main" }, el("h2", { text: t("Connections") }),
            el("div", { class: "conn-source" },
              el("div", { class: "conn-sync" }, el("p", { class: `conn-status${stale || st?.overBudget ? " stale" : st?.lastOk ? "" : " pending"}`, text: line }), refresh))),
          el("div", { class: "conn-actions" },
            actions.zecaSettings ? fid(el("button", { class: "ghost", text: t("What Zeca can do"), onclick: actions.zecaSettings }), "act:zeca-settings") : null,
            fid(el("button", { class: "outline", text: t("Manage connections"), onclick: actions.settings }), "act:manage")),
        );
      const narrow = window.innerWidth < 900;
      const showDetail = shown !== "issues" && !!pick && (!narrow || detailOpen);
      const repoChip = (): HTMLElement | null => {
        if (!repo || shown === "repos") return null;
        const chip = fid(el("button", { class: "conn-filter-chip", onclick: () => { repo = null; picked = null; detailOpen = false; remember(); draw(true); search.focus(); } },
          el("span", { text: repo.split("/")[1] ?? repo }), icon("close", 11, 2.2)), "act:clear-repo");
        chip.title = t("Show every repository");
        chip.setAttribute("aria-label", t("Showing {repository} only: show every repository", { repository: repo }));
        return chip;
      };
      const overview = (): HTMLElement => {
        if (!board) return el("div");
        const now = Date.now() / 1000;
        const rank = (x: string) => {
          const rs = board.rows.filter((r) => r.facts.repo === x);
          const ci = rs.find((r) => r.group === "branches")?.checks;
          const waiting = rs.filter((r) => needs(r) && !isSeen(board.connector, r)).length;
          const updated = Math.max(0, ...rs.map((r) => r.facts.updated ?? 0));
          return { rs, ci, waiting, updated };
        };
        const shownRepos = repos
          .filter((x) => !query || x.toLocaleLowerCase(locale()).includes(query))
          .map((x) => ({ x, ...rank(x) }))
          .sort((a, b) => Number(b.ci === "failing") - Number(a.ci === "failing") || b.waiting - a.waiting || b.updated - a.updated);
        if (!shownRepos.length)
          return viewState("empty", query ? t("No results") : t("No repositories yet."), query ? t("No repositories match your search.") : undefined);
        const cards = shownRepos.map(({ x, rs, ci, waiting, updated }) => {
          const [owner, short] = x.includes("/") ? [x.slice(0, x.indexOf("/") + 1), x.slice(x.indexOf("/") + 1)] : ["", x];
          const branch = rs.find((r) => r.group === "branches");
          const prs = rs.filter((r) => r.group === "yours" || r.group === "to-review");
          const release = rs.find((r) => r.group === "releases");
          const tag = release ? release.name.split(" ").at(-1) ?? release.name : null;
          const birds = perched(x);
          const ciWords = ci === "failing" && branch ? failedText(branch) : ci ? t(CHECKS[ci]) : t("No checks");
          const card = fid(el("button", { class: `conn-repo-card ${ci ?? "none"}${repo === x ? " on" : ""}`, onclick: () => {
            // Its items: what failed when its branch fails, else its pull requests, else its branch.
            repo = x; tab = ci === "failing" ? "runs" : prs.length ? "prs" : "runs"; picked = null; detailOpen = false; remember(); draw(true);
          } },
            el("span", { class: "conn-repo-card-head" }, brandMark(board.connector, name(board.connector), 16),
              el("span", { class: "conn-repo-card-name" }, owner ? el("span", { class: "conn-repo-owner", text: owner }) : null, el("strong", { text: short })),
              waiting ? el("span", { class: "conn-rail-count", text: String(waiting) }) : null),
            el("span", { class: `conn-repo-card-ci ${ci ?? "none"}` }, el("span", { class: `conn-ci ${ci ?? "none"}` }), el("span", { class: "conn-repo-card-ci-words", text: ciWords }),
              branch ? checksBar(branch.facts.runs) : null),
            branch ? el("span", { class: "conn-repo-card-commit", text: branch.title }) : null,
            el("span", { class: "conn-repo-card-facts" },
              el("span", { class: "conn-repo-fact" }, icon("pull", 13, 1.6), el("span", { text: prs.length === 1 ? t("1 open") : t("{n} open", { n: prs.length }) })),
              tag ? el("span", { class: "conn-repo-fact" }, icon("tag", 13, 1.6), el("span", { text: tag })) : null,
              updated ? el("span", { class: "conn-repo-fact muted", text: ago(updated, now) }) : null),
            ...birds.slice(0, 2).map((b) => el("span", { class: "conn-perch" }, icon("flock", 13, 1.6),
              el("span", { text: t("{agent} working here", { agent: b.agent_name ?? AGENT_NAME[b.agent] }) }))),
          ), `repo-card:${x}`);
          card.setAttribute("aria-label", [x, ciWords, prs.length === 1 ? t("1 open pull request") : t("{n} open pull requests", { n: prs.length }), tag, waiting ? t("{n} new", { n: waiting }) : null].filter(Boolean).join(", "));
          return card;
        });
        const grid = el("div", { class: "conn-repo-grid" }, ...cards);
        grid.setAttribute("role", "list");
        for (const c of cards) c.setAttribute("role", "listitem");
        return grid;
      };
      const work = el("div", { class: "conn-main" },
        // A connection on whose first check failed or ran out of budget says so here, with its fix;
        // one only waiting says it in the rail.
        ...pending.filter((c) => status.get(c.id)?.error || status.get(c.id)?.overBudget).map(waitingCard),
        shown === "issues" && issueTab ? (() => { const bar = issueTab.toolbar(); const chip = repoChip(); if (chip) bar.append(chip); return bar; })() : el("div", { class: "conn-toolbar" }, el("div", { class: "conn-search-box" }, icon("search", 15, 1.8), search), pickRepo, repoChip(),
          query || repo ? el("span", { class: "conn-results", text: t("Results: {shown} of {total}", { shown: rows.length, total: inTab.length }) }) : null),
        shown === "repos" ? overview() : shown === "issues" && issueTab ? (issueTab.scope(repo), issueTab.body(narrow, () => draw())) : (() => {
          return el(
            "div",
            { class: `conn-body${showDetail && narrow ? " detail-open" : ""}` },
            narrow && showDetail ? null : (() => {
              const caughtUp = shown === "inbox" && !query && !rows.some((r) => !seenNow(r));
              const list = el("div", { class: "conn-list" }, ...(caughtUp || !groups.length ? [emptyRow(), ...groups] : groups));
              fid(list, "act:list");
              list.tabIndex = 0;
              list.setAttribute("aria-label", t("Items"));
              list.setAttribute("role", "region");
              // The list's title names its view, with how many rows it holds when there are any.
              sidePanel(list, "connections", viewKey(shown, board?.connector ?? null), 380, "left", 240, 560);
              const tools = list.querySelector<HTMLElement>(".panel-tools");
              if (tools && rows.length) tools.insertBefore(el("span", { class: "conn-count", text: String(rows.length) }), tools.lastElementChild);
              return list;
            })(),
            showDetail ? detail(boardOf(pick!), pick!, narrow) : null,
          );
        })());
      if (views) {
        work.id = "conn-view";
        work.setAttribute("role", "tabpanel");
        work.setAttribute("aria-labelledby", `conn-tab-${shown}`);
      }
      head = header;
      body = [
        ...(failure ? [failure] : []),
        // Narrow, a row's detail is its own view: the strip and the search step aside until Back.
        el("div", { class: `conn-shell${narrow && showDetail ? " detail-open" : ""}${!narrow && railState.folded ? " rail-folded" : ""}` }, rail(views, repoList), work),
      ];
    }
    const tabList = body.map((node) => node.querySelector<HTMLElement>(".conn-tabs")).find(Boolean);
    tabList?.setAttribute("role", "tablist");
    tabList?.setAttribute("aria-label", t("Views"));
    // Vertical in the rail, a sideways strip below 900 px.
    tabList?.setAttribute("aria-orientation", window.innerWidth < 900 ? "horizontal" : "vertical");
    const viewsLeft = element.querySelector<HTMLElement>(".conn-views")?.scrollLeft ?? 0;
    const statusWarning = statusFailed ? viewState("error", t("Connection status could not load. Try again."), undefined,
      fid(el("button", { class: "outline", text: t("Try again"), onclick: readStatus }), "act:status-retry")) : null;
    statusWarning?.setAttribute("role", "alert");
    element.replaceChildren(
      ...(head ? [head] : []),
      ...(statusWarning ? [statusWarning] : []),
      ...(!boards.length && refreshError ? [viewState("error", t("Connections could not update. Try again."), undefined,
        fid(el("button", { class: "outline", text: refreshing ? t("Checking…") : t("Try again"), onclick: poll }), "act:retry"))] : []),
      ...body,
      ...(boards.length ? [] : pending.map(waitingCard)),
      ...(!boards.length && add ? [add] : []),
      ...(!boards.length && !add && !pending.length && !statusFailed ? [viewState("loading", t("Checking connections…"))] : []),
    );
    element.setAttribute("aria-busy", String(refreshing));
    // The views strip keeps where it was scrolled, and the chosen view stays in sight.
    const strip = element.querySelector<HTMLElement>(".conn-views");
    if (strip) {
      strip.scrollLeft = viewsLeft;
      const on = strip.querySelector<HTMLElement>('[aria-selected="true"]');
      if (on) {
        const a = strip.getBoundingClientRect(), b = on.getBoundingClientRect();
        if (b.left < a.left) strip.scrollLeft -= a.left - b.left;
        else if (b.right > a.right) strip.scrollLeft += b.right - a.right;
      }
    }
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
    const at = e.target as HTMLElement;
    const along = (all: HTMLElement[], key: string) => {
      const i = all.indexOf(at);
      if (i < 0) return null;
      return key === "Home" ? all[0] : key === "End" ? all.at(-1)! : all[(i + (key === "ArrowRight" || key === "ArrowDown" ? 1 : -1) + all.length) % all.length];
    };
    if (at.getAttribute("role") === "tab" && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
      const next = along([...element.querySelectorAll<HTMLElement>('[role="tab"]')], e.key);
      if (next) { e.preventDefault(); next.focus(); next.click(); }
      return;
    }
    // The rail's connections, All connections first: arrows move between them, Enter chooses.
    if (at.matches(".conn-rail-head[data-fid]") && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
      const next = along([...element.querySelectorAll<HTMLElement>(".conn-rail-head[data-fid]")], e.key);
      if (next) { e.preventDefault(); next.focus(); }
      return;
    }
    if (at.classList.contains("conn-row") && ["ArrowUp", "ArrowDown"].includes(e.key)) {
      const next = along([...(at.closest(".conn-list")?.querySelectorAll<HTMLElement>(".conn-row") ?? [])], e.key);
      if (next) { e.preventDefault(); next.focus(); next.click(); }
      return;
    }
    if (e.key !== "Escape" || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
    if (asking) { asking = null; draw(); element.querySelector<HTMLElement>('[data-fid="act:merge"]')?.focus(); }
    else if (detailOpen && window.innerWidth < 900) {
      detailOpen = false; remember(); draw();
      element.querySelector<HTMLElement>(`[data-fid="row:${CSS.escape(picked ?? "")}"]`)?.focus();
    } else if (e.target === search && search.value) { search.value = ""; rememberQuery(); draw(true); search.focus(); }
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  // CSS and the list/detail DOM must switch at the same breakpoint.
  matchMedia("(min-width: 900px)").addEventListener("change", () => draw());
  void actions.loadPlace?.().then((place) => {
    if (!restored && place) ({ chosen, picked, repo, tab, detailOpen } = place);
  }, () => {}).then(() => {
    restored = true;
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
    reading?.forget();
    rowReading?.forget();
    if (tab === "issues") issueTab?.reload();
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
      chosen = connector; picked = item; repo = null; tab = "inbox";
      search.value = ""; detailOpen = true; focusDetail = true; asking = null;
      rememberQuery();
      remember(); draw();
    },
    update: (v) => {
      if (view && JSON.stringify(v.boards ?? []) === JSON.stringify(view.boards ?? [])) {
        // Only who is where matters here (the rail's perches, Send to the session), not each step.
        const moved = perchSig(v) !== perchSig(view);
        view = v;
        if (moved) draw();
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
      draw();
      readStatus();
    },
  };
}
