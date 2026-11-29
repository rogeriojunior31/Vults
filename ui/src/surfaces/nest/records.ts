// The Nest's records: History (each finished turn, counts only), Usage (the plans'
// windows and what the agents cost), Traces (Zeca's own turns and tools) and Audit (who answered each
// card, and how). Each only reads what this computer keeps; nothing here changes the records.
import type {
  AuditRow,
  HistoryView,
  TraceRow,
  TurnRow,
  UsageView,
} from "../../bridge";
import { NAME_BY_ID } from "../../agents";
import { el } from "../../dom";
import { locale, t, tk } from "../../i18n";
import { duration } from "../settings/activity";
import { money, pace, paceLabel, tokens, usageLabel, usageLevel, usageWindowLabel } from "../../cost";
import { viewState } from "./view-state";
import { day } from "../../day";
import { icon } from "../../island/icons";

export interface RecordsBackend {
  history(): Promise<HistoryView>;
  usage(): Promise<UsageView>;
  traces(): Promise<TraceRow[]>;
  audit(): Promise<AuditRow[]>;
  query?: (tab: "history" | "audit", query?: string) => Promise<string>;
  /** Opens the rules and policies the log records (Settings > Approvals). */
  rules?: () => void;
}

const AGENT: Record<string, string> = { ...NAME_BY_ID, other: tk("Another tool"), zeca: tk("Zeca's chat") };

const agentName = (a: string) => (a in AGENT ? t(AGENT[a]) : a);

/** Who answered a card. */
const ACTOR: Record<string, string> = {
  human: tk("You"),
  phone: tk("Your phone"),
  rule: tk("An Always rule"),
  policy: tk("A policy"),
  "full-access": tk("Full access"),
  system: tk("Vults"),
};

/** What the answer did. */
const ACT: Record<string, string> = {
  allow: tk("Allowed"),
  deny: tk("Denied"),
  "always-allow": tk("Allowed, and saved as a rule"),
  "allow-accepting-edits": tk("Plan allowed, and its session accepts edits"),
  "revise-plan": tk("Plan sent back with what to change"),
  "allow-in-conversation": tk("Allowed for the conversation"),
  answer: tk("Answered"),
  release: tk("Sent to the terminal"),
  expire: tk("Nobody answered in time"),
  "config-install": tk("Hooks installed"),
  "config-remove": tk("Hooks removed"),
  "external-write": tk("External change attempted"),
  "audit-cleared": tk("The log was cleared"),
};

/** How a chat turn of Zeca's traces ended. */
const STATUS: Record<string, string> = {
  ok: tk("Done"),
  error: tk("Failed"),
  stopped: tk("Stopped"),
  denied: tk("Denied"),
};

/** How a tool card inside a turn was answered. */
const CARD: Record<string, string> = {
  ok: tk("Allowed"),
  denied: tk("Denied"),
  error: tk("Failed"),
  stopped: tk("Stopped"),
};

/** A span's length: milliseconds, seconds, then minutes. */
function took(ms: number): string {
  if (ms < 1000) return t("{ms} ms", { ms });
  if (ms < 60_000) return t("{s} s", { s: Math.round(ms / 1000) });
  return duration(Math.round(ms / 1000));
}

const when = (ms: number) =>
  new Date(ms).toLocaleString(locale(), {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });


function line(parts: (HTMLElement | null)[], cls = ""): HTMLElement {
  return el(
    "div",
    { class: `record ${cls}`.trim() },
    ...parts.filter((p): p is HTMLElement => p !== null),
  );
}

const span = (text: string, cls: string) => el("span", { class: cls, text });

function heading(title: string, about: string): HTMLElement {
  return el("header", { class: "activity-heading" }, el("div", {}, el("h2", { text: title }), el("p", { text: about })));
}

function summary(...values: [string, string][]): HTMLElement {
  return el("div", { class: "activity-summary" },
    span(t("Summary of loaded records"), "activity-summary-label"),
    ...values.map(([value, label]) =>
    el("div", { class: "activity-stat" }, el("strong", { text: value }), span(label, "")),
  ));
}

const clamp = (percent: number) => `${Math.max(0, Math.min(100, Math.round(percent)))}%`;

/** A bar filled to `percent`, with `cls` on its fill, and a tick at `mark` (the budget) if any. */
function bar(percent: number, cls = "", mark: number | null = null): HTMLElement {
  const fill = el("span", { class: `usage-fill ${cls}`.trim() });
  fill.style.width = clamp(percent);
  const tick = mark === null ? null : el("span", { class: "usage-mark" });
  if (tick && mark !== null) tick.style.left = clamp(mark);
  return el("span", { class: "usage-bar" }, fill, tick);
}

function turnLine(r: TurnRow): HTMLElement {
  const counts = [
    r.steps === 1 ? t("1 step") : t("{n} steps", { n: r.steps }),
    r.commands
      ? r.commands === 1
        ? t("1 command")
        : t("{n} commands", { n: r.commands })
      : null,
    r.files ? `+${r.added} −${r.removed}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return line([
    el("div", { class: "record-body" },
      // The group above names the project: the row leads with the agent and what its turn did.
      el("div", { class: "record-title" }, span(agentName(r.agent), "record-what"),
        span(r.failed ? t("Failed") : t("Done"), `record-status ${r.failed ? "failing" : "passing"}`)),
      counts ? el("div", { class: "record-context" }, span(counts, "record-meta")) : null,
    ),
    el("div", { class: "record-aside" }, span(duration(r.secs), "record-duration"), span(when(r.end * 1000), "record-when")),
  ]);
}

/** Three things the log keeps, each with its filter: an answer someone or something gave, a card
 *  nobody answered here (it went to the terminal), and a change to how the agents ask. */
type AuditKind = "answered" | "unanswered" | "setup";
const UNANSWERED = ["release", "expire"];
const SETUP = ["config-install", "config-remove", "external-write", "audit-cleared"];
const kindOf = (act: string): AuditKind => (UNANSWERED.includes(act) ? "unanswered" : SETUP.includes(act) ? "setup" : "answered");
const ALLOWS = ["allow", "always-allow", "allow-in-conversation"];
const markOf = (act: string) => (ALLOWS.includes(act) ? "allowed" : act === "deny" ? "denied" : "other");

/** The command as a person reads it. Some records keep it as JSON wrote it (doubled backslashes,
 *  escaped quotes), and a PowerShell launcher wraps the one-line command that was really asked.
 *  Display only: the row keeps the stored text too. */
export function readableTarget(stored: string): string {
  let text = stored;
  // Escaped only when every backslash is part of an escape: a real path keeps its single ones.
  if (/\\[\\"]/.test(text) && !text.replace(/\\[\\"]/g, "").includes("\\")) text = text.replace(/\\(["\\])/g, "$1");
  const launcher = text.match(/^((?:[^·\n]+ · )?)"?[^"\s]*(?:pwsh|powershell)(?:\.exe)?"?\s+(?:-\w+\s+)*?-Command\s+(['"])([^\n]*)\2\s*$/i);
  return launcher ? launcher[1] + launcher[3] : text;
}

/** Tools that ask rather than act, named as a person reads them. */
const READABLE_TOOL: Record<string, string> = {
  AskUserQuestion: tk("A question for you"),
  ExitPlanMode: tk("A plan to approve"),
};

function auditLine(r: AuditRow): HTMLElement {
  const act = r.act in ACT ? t(ACT[r.act]) : r.act;
  const kind = markOf(r.act);
  // The stored target already names its tool (as the card showed it); only a bare one gets it put in front.
  // A target that is the tool's own name (a question) is shown once, not as "Tool · Tool".
  const stored = r.tool && r.target !== r.tool && !r.target.startsWith(`${r.tool} · `) ? [r.tool, r.target].filter(Boolean).join(" · ") : r.target || r.tool;
  // An agent's own tool names read as what they did; the identifier stays in the tooltip.
  const shown = READABLE_TOOL[stored] ? t(READABLE_TOOL[stored]) : readableTarget(stored);
  // A record without a command still leads with a line, so the row never starts blank.
  // A tool named in words (a question) reads as words; only a command keeps the monospace.
  const command = shown.trim()
    ? el(shown !== stored && READABLE_TOOL[stored] ? "span" : "code", { class: "record-target", text: shown })
    : el("span", { class: "record-target empty", text: t("No command recorded") });
  command.title = stored;
  const mark = el("span", { class: `audit-mark ${kind}` }, kind === "allowed" ? icon("check", 13, 2.4) : kind === "denied" ? icon("close", 13, 2.4) : null);
  mark.setAttribute("aria-hidden", "true");
  return line([
    mark,
    el("div", { class: "record-body" },
      command,
      el("div", { class: "record-context" },
        span(act, `record-status ${kind === "allowed" ? "passing" : kind === "denied" ? "failing" : ""}`),
        // The day is the group's; who decided leads the row's own line.
        span([r.actor in ACTOR ? t(ACTOR[r.actor]) : r.actor, agentName(r.agent), r.project ? t("in {project}", { project: r.project }) : ""].filter(Boolean).join(" · "), "record-meta"),
        r.consent !== null ? span(t("Policy accepted as #{id}", { id: r.consent }), "record-meta") : null,
      ),
      shown !== stored
        ? el("details", { class: "audit-recorded" }, el("summary", { text: t("As recorded") }), el("code", { text: stored }))
        : null,
    ),
    span(new Date(r.at * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }), "record-when"),
  ], "audit-row");
}

function traceLine(r: TraceRow): HTMLElement {
  // A tool card was allowed or denied; a chat turn was done, failed or stopped.
  const words = r.kind === "execute_tool" ? CARD : STATUS;
  const used =
    r.input !== null || r.output !== null
      ? t("{input} in, {output} out", {
          input: tokens(r.input ?? 0),
          output: tokens(r.output ?? 0),
        })
      : null;
  return line(
    [
      el("div", { class: "record-body" },
        el("div", { class: "record-title" },
          el("code", { class: "record-what", text: r.name }),
          span(r.status in words ? t(words[r.status]) : r.status,
            `record-status ${r.status === "ok" ? "passing" : r.status === "error" || r.status === "denied" ? "failing" : ""}`),
        ),
        el("div", { class: "record-context" },
          span(r.kind === "execute_tool" ? t("Tool call") : t("Chat turn"), "record-meta"),
          used ? span(used, "record-meta") : null,
          r.costUsd !== null ? span(money(r.costUsd), "record-meta") : null,
        ),
      ),
      el("div", { class: "record-aside" }, span(took(r.ms), "record-duration"), span(when(r.startMs), "record-when")),
    ],
    r.child ? "child" : "",
  );
}

function usageBody(u: UsageView): HTMLElement[] {
  const plans = u.windows.length
    ? u.windows.map((w) =>
        line([
          span(agentName(w.agent), "record-who"),
          span(usageWindowLabel(w), "record-what"),
          bar(w.used_percent, usageLevel(w.used_percent)),
          span(`${w.used_percent}%`, "record-meta"),
          span(usageLabel(w.used_percent), `usage-status ${usageLevel(w.used_percent)}`),
          ...(pace(w) ? [span(paceLabel(pace(w)!), `usage-pace ${pace(w)}`)] : []),
        ]),
      )
    : [];
  const credits = (u.credits ?? []).map((c) =>
    line([
      span(agentName(c.agent), "record-who"),
      span(t("Limit resets"), "record-what"),
      span(c.next_expiry === null
        ? t("{n} left", { n: c.left })
        : t("{n} left, the next expires {when}", { n: c.left, when: new Date(c.next_expiry * 1000).toLocaleDateString(locale(), { month: "short", day: "numeric" }) }), "record-meta"),
    ]),
  );
  const planRows = [...plans, ...credits];
  const planList = planRows.length
    ? planRows
    : [
        viewState("empty", t("No plan usage yet"), t(
            "No plan has told its usage yet: Claude Code's comes with its status line, Codex's with its meter in Settings.",
          )),
      ];
  const top = Math.max(...u.days.map((d) => d.usd), u.budget ?? 0, 0.01);
  const days = u.days.length
    ? u.days.map((d) =>
        line([
          span(
            new Date(`${d.day}T12:00:00`).toLocaleDateString(locale(), {
              weekday: "short",
              month: "short",
              day: "numeric",
            }),
            "record-when",
          ),
          bar(
            (d.usd / top) * 100,
            u.budget !== null && d.usd >= u.budget ? "over" : "",
            u.budget !== null ? (u.budget / top) * 100 : null,
          ),
          span(money(d.usd), "record-meta"),
          d.tokens
            ? span(
                t("{tokens} tokens", { tokens: tokens(d.tokens) }),
                "record-meta",
              )
            : null,
        ]),
      )
    : [
        viewState("empty", t("No costs recorded in the last two weeks.")),
      ];
  const roosts = u.roosts.length
    ? u.roosts.map((r) =>
        line([
          span(r.name, "record-who"),
          span(
            t("Cost today {today}, {total} in all", {
              today: money(r.today),
              total: money(r.total),
            }),
            "record-meta",
          ),
        ]),
      )
    : [
        viewState("empty", t("No project costs recorded yet.")),
      ];
  return [
    summary(
      [money(u.days.reduce((n, day) => n + day.usd, 0)), t("Recorded cost · last two weeks")],
      [u.days.reduce((n, day) => n + day.tokens, 0) || !u.days.some((day) => day.usd > 0) ? tokens(u.days.reduce((n, day) => n + day.tokens, 0)) : t("Unknown"), t("Tokens · last two weeks")],
      [String(u.windows.length), t("Plan windows")],
    ),
    el("section", { class: "usage-section" },
      el("h4", { class: "records-head", text: t("Your plans") }),
      ...planList,
    ),
    el("section", { class: "usage-section" },
      el("h4", {
        class: "records-head",
        text:
          u.budget !== null
            ? t("The last two weeks, against your {budget} a day", { budget: money(u.budget) })
            : t("The last two weeks"),
      }),
      ...days,
      u.subscription
        ? el("p", {
            class: "board-empty",
            text: t("On a subscription this is at API prices: your plan does not charge it."),
          })
        : null,
    ),
    el("section", { class: "usage-section" },
      el("h4", { class: "records-head", text: t("By project") }),
      ...roosts,
    ),
  ];
}

/** One tab: what `load` brings, drawn by `draw`; asked again each time the tab opens. */
function tab<T>(
  cls: string,
  load: () => Promise<T>,
  draw: (v: T, query: string) => HTMLElement[],
  searchable = false,
  query?: RecordsBackend["query"],
): { element: HTMLElement; refresh: () => void; flush: () => Promise<void>; repaint: () => void } {
  const element = el("div", { class: `records ${cls}` });
  const content = el("div", { class: "records-content" });
  const status = el("div", { class: "records-state" });
  const search = document.createElement("input");
  search.type = "search";
  search.maxLength = 4096;
  search.className = "field";
  const searchLabel = () => cls === "audit" ? t("Search answers and commands") : t("Search turns");
  search.setAttribute("aria-label", searchLabel());
  search.placeholder = searchLabel();
  let loaded: T | undefined;
  let loading = false;
  let failed = false;
  let failure: string | null = null;
  const names: Record<string, string> = { history: tk("History"), usage: tk("Cost"), traces: tk("Traces"), audit: tk("Audit") };
  const retry = el("button", { onclick: () => { if (!loading) refresh(); } });
  element.tabIndex = -1;
  const paint = () => {
    element.setAttribute("aria-label", t(names[cls]));
    clear.disabled = !search.value;
    const returning = document.activeElement === retry;
    if (loaded !== undefined) content.replaceChildren(...draw(loaded, search.value.trim().toLocaleLowerCase(locale())));
    element.setAttribute("aria-busy", String(loading));
    status.replaceChildren();
    if (failed) {
      retry.textContent = loading ? t("Loading") : t("Try again");
      retry.setAttribute("aria-busy", String(loading));
      status.append(viewState("error", loaded !== undefined ? t("Could not update {name}.", { name: t(names[cls]) }) : t("Could not load {name}.", { name: t(names[cls]) }),
        loaded !== undefined ? t("The last loaded view is kept and may be out of date.") : t("Try again to read the data saved on this computer."), retry, failure));
    } else if (loading && loaded === undefined) status.append(viewState("loading", t("Loading {name}…", { name: t(names[cls]) })));
    if (returning) (failed ? retry : searchable ? search : element).focus({ preventScroll: true });
  };
  let edited = false;
  let saved: Promise<void> = Promise.resolve();
  const restored = query ? query(cls as "history" | "audit").then(value => {
    if (!edited) {
      search.value = value;
      paint();
    }
  }).catch(() => {}) : Promise.resolve();
  const change = () => {
    edited = true;
    paint();
    const value = search.value;
    if (query) saved = saved.catch(() => {}).then(() => query(cls as "history" | "audit", value)).then(() => {});
    void saved.catch(() => {});
  };
  search.addEventListener("input", change);
  const clearSearch = () => {
    if (!search.value) return;
    search.value = "";
    change();
    search.focus();
  };
  const clear = el("button", { class: "btn", text: t("Clear filters"), onclick: clearSearch });
  clear.disabled = true;
  search.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.isComposing || event.keyCode === 229 || !search.value) return;
    event.preventDefault();
    event.stopPropagation();
    clearSearch();
  });
  if (searchable) element.append(el("div", { class: "records-search" }, search, clear));
  element.append(status, content);
  let asked = 0;
  const refresh = () => {
    search.setAttribute("aria-label", searchLabel());
    search.placeholder = searchLabel();
    clear.textContent = t("Clear filters");
    const mine = ++asked;
    loading = true;
    paint();
    void load().then(
      (v) => {
        if (mine === asked) {
          loaded = v;
          failed = false;
          loading = false;
          paint();
        }
      },
      (e) => {
        if (mine === asked) {
          failed = true;
          loading = false;
          failure = String(e);
          paint();
        }
      },
    );
  };
  return { element, refresh, repaint: paint, flush: async () => {
    await restored;
    // Retry a failed save without requiring the user to change their search first.
    saved = saved.catch(async () => { if (query) await query(cls as "history" | "audit", search.value); });
    await saved;
  } };
}

function groupedRows<T extends { project: string }>(rows: T[], draw: (r: T) => HTMLElement, query: string, by: (r: T) => string = r => r.project || t("No project")): HTMLElement[] {
  const groups = new Map<string, HTMLElement[]>();
  for (const row of rows) {
    const node = draw(row);
    const project = by(row);
    // The project is shown once, on the group: a search for it still finds its rows.
    if (query && ![project, node.textContent ?? ""].some((text) => text.toLocaleLowerCase(locale()).includes(query))) continue;
    const entries = groups.get(project) ?? [];
    entries.push(node);
    groups.set(project, entries);
  }
  return groups.size
    ? [...groups].map(([project, entries]) => el("section", { class: "record-group" },
        el("h3", { class: "records-head" }, span(project, ""), span(entries.length === 1 ? t("1 record") : t("{n} records", { n: entries.length }), "record-count")), ...entries))
    : [viewState("empty", t("No results"), t("No records match. Clear filters to see all records."))];
}

export function createHistory(load: () => Promise<HistoryView>, query?: RecordsBackend["query"]) {
  return tab("history", load, (h, query) => {
    return [
      heading(t("History"), h.on
          ? t(
              "Each finished turn of your agents, counted on this computer. The week's recap and the year's grid are in Week.",
            )
          : t(
              "Settings, Activity keeps no history now: turn it on there to see your agents' turns here.",
            )),
      summary(
        [String(h.turns.length), t("Kept turns")],
        [String(h.turns.reduce((n, turn) => n + turn.commands, 0)), t("Recorded commands")],
        [String(h.turns.filter(turn => turn.failed).length), t("Failed turns")],
      ),
      ...(h.turns.length
        ? groupedRows(h.turns, turnLine, query)
        : [
            viewState("empty", h.on ? t("No finished turn is kept yet.") : t("History is off"), h.on ? t("Finished agent turns will appear here.") : undefined),
          ]),
    ];
  }, true, query);
}

export function createUsage(load: () => Promise<UsageView>) {
  return tab("usage", load, usageBody);
}

export function createTraces(load: () => Promise<TraceRow[]>) {
  return tab("traces", load, (rows) => [
    heading(t("Traces"), t(
        "Zeca's own work, kept 30 days: each chat turn with its model, tokens and cost, and under it each tool card, with how long it waited for an answer.",
      )),
    summary(
      [String(rows.filter(row => row.kind !== "execute_tool").length), t("Chat turns")],
      [String(rows.filter(row => row.kind === "execute_tool").length), t("Tool calls")],
      [String(rows.filter(row => row.status === "error" || row.status === "denied").length), t("Failed or denied")],
    ),
    ...(rows.length
      ? rows.map(traceLine)
      : [viewState("empty", t("No traces yet."), t("Chat turns and tool calls will appear here after Zeca works."))]),
  ]);
}

export function createAudit(load: () => Promise<AuditRow[]>, query?: RecordsBackend["query"], title = true) {
  let only: AuditKind | null = null;
  let view: ReturnType<typeof tab<AuditRow[]>> | null = null;
  // The figures add up to the total, and each one filters the list to its rows.
  const figure = (value: number, label: string, kind: AuditKind | null) => {
    const b = el("button", { class: "activity-stat", onclick: () => { only = only === kind ? null : kind; view?.repaint(); } },
      el("strong", { text: String(value) }), span(label, ""));
    b.setAttribute("aria-pressed", String(only === kind));
    return b;
  };
  view = tab("audit", load, (rows, query) => {
    const count = (kind: AuditKind) => rows.filter(row => kindOf(row.act) === kind).length;
    const shown = rows.filter(row => !only || kindOf(row.act) === only).sort((a, b) => b.at - a.at);
    return [
      title ? heading(t("Audit"), t(
          "Who answered each card, and how: you, your phone, an Always rule or a policy you accepted. Kept 90 days, never changed.",
        )) : null,
      rows.length ? Object.assign(el("div", { class: "activity-summary audit-filters" },
        span(t("Filter the log"), "activity-summary-label"),
        figure(rows.length, t("Audit entries"), null),
        figure(count("answered"), t("Answers"), "answered"),
        figure(count("unanswered"), t("Back to the terminal"), "unanswered"),
        figure(count("setup"), t("Setup changes"), "setup"),
      ), { role: "group" }) : null,
      ...(rows.length
        ? groupedRows(shown, auditLine, query, r => day(r.at * 1000))
        : [
            viewState("empty", t("No card was answered yet."), t("Permission answers will appear here. Opening this view answers nothing.")),
          ]),
    ].filter((n): n is HTMLElement => n !== null);
  }, true, query);
  return view;
}

/** Activity's Audit, now a pointer: the log lives in Settings > Approvals, beside the rules and
 *  policies whose answers it records. It still says how much the log holds, and the last answer. */
/** The last few answers, newest first, with the way to the whole log: what Settings › Approvals
 *  shows under its rules, so the page leads with what it configures. */
export function createRecentAnswers(load: () => Promise<AuditRow[]>, count: number, openAll: () => void) {
  return tab("audit", load, (rows) => {
    const latest = [...rows].sort((a, b) => b.at - a.at).slice(0, count);
    return [
      ...(latest.length
        // Grouped by day as the whole log is: a time alone can't tell today from yesterday.
        ? [el("section", { class: "recent-answers" }, ...groupedRows(latest, auditLine, "", r => day(r.at * 1000)))]
        : [viewState("empty", t("No answer yet."), t("Each card's answer shows here once one is given."))]),
      el("button", { class: "btn", text: rows.length > count ? t("See all {n} answers in Activity", { n: rows.length }) : t("Open the log in Activity"), onclick: openAll }),
    ];
  });
}

