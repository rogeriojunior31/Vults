// What the open island shows of the flock: the focus card (Zeca on his piece of wire, with a glow
// in the color of the state, and the session's card beside him); the habitat over it is render.ts's. Each state has its own wash, wording and actions; working sessions show the step
// ticker.
import { agentClass } from "../agent-tint";
import type { ApprovalView, Hush, ProjectPref, Diff, SessionView, UsageWindow } from "../bridge";
import { isLocal, machineSentence, sessionKey } from "../session-key";
import { NAME_BY_ID, NAME_BY_KIND } from "../agents";
import { CLI_ENGINES, isCliEngine } from "../engines";
import { brandMark } from "../brands";
import { el } from "../dom";
import { locale, t, tk } from "../i18n";
import { icon, type IconName } from "./icons";
import { presenceNow } from "./fsm";
import { usageLabel } from "../cost";
import { zecaShown } from "./flock";
import { type Ticker, tickerSteps } from "./ticker";
import { hunkRows } from "../cards/diff-preview";
import {
  AGENT_NAME,
  agentName,
  sessionName,
  approvalFolder,
  approvalRuleFolder,
  isPlan,
  shortPath,
  riskLines,
  sessionWho as who,
  laterButton,
  questionBody,
  renderIslandApprovalBody,
  type CardActions,
} from "../cards/decision-card";

export {
  AGENT_NAME,
  agentName,
  sessionName,
  approvalFolder,
  approvalRuleFolder,
  isPlan,
  shortPath,
  riskLines,
  laterButton,
  questionBody,
  type CardActions,
};

/** A status in a few words, for the pill's label and the habitat's names. */
const STATUS_TEXT: Record<SessionView["status"], string> = {
  idle: tk("Waiting for work"),
  thinking: tk("Thinking…"),
  working: tk("Working"),
  approval: tk("Needs you"),
  question: tk("Has a question"),
  finished: tk("Done"),
  failed: tk("Failed"),
  ratelimited: tk("Rate limited"),
};

/** A status in a few words, by its name (the Nest's roosts list sessions by it). */
export const statusWords = (status: SessionView["status"]): string => t(STATUS_TEXT[status]);

/** Working shows what it is doing; any other state shows the state itself. */
export function statusText(s: SessionView): string {
  // Its request went back unanswered: the agent asks in its terminal, whatever its status says.
  if (s.returned) return t("Asking in its terminal");
  // A quiet bird says so in place of its step, which is not news any more.
  if (s.status === "working" && s.silent) return s.silent === "loud" ? t("No news for 15 min") : t("No news for 5 min");
  // A command is not a status: the chip says what kind of work it is; the steps keep the command itself.
  if (s.status === "working" && s.step && s.activity === "run") return t("Running a command");
  return s.status === "working" && s.step ? s.step : t(STATUS_TEXT[s.status]);
}

/** The class that colors a status line: a loud quiet bird reads amber. */
/** A session that wants you now: its state asks for you, or a card of its waits. One test for the
 *  island's badges and counts and the Nest's *Needs you*. */
export const needsYou = (s: SessionView): boolean => s.attention === "needs-you" || s.status === "approval" || s.status === "question" || s.waiting === true;
export const statusClass = (s: SessionView): string => s.returned ? "approval" : s.status === "working" && s.silent === "loud" ? "silent-loud" : s.status;

/** Statuses that need a look, worn as a badge on the wire. */
export const BADGE: Partial<Record<SessionView["status"], string>> = {
  approval: "approval",
  question: "question",
  finished: "finished",
  failed: "failed",
  // At its plan's limit: asleep in pose, like a bird at night, so the mark says why.
  ratelimited: "ratelimited",
};

/** A bird's badge: a request gone back to its terminal, its state's, or a quiet bird's flag (grey, then amber when loud). */
export function badgeOf(s: SessionView | undefined): string | undefined {
  if (!s) return undefined;
  if (s.returned) return "returned";
  if ((s.status === "idle" || s.status === "finished") && s.rested !== undefined) return s.rested === false ? "finished" : undefined;
  return BADGE[s.status] ?? (s.silent ? `silent ${s.silent}` : undefined);
}

const DEFAULT_KEYS: Record<string, string> = { allow: "Ctrl+Alt+Y", deny: "Ctrl+Alt+N" };

/** The keys the desktop bound, by shortcut id, as a button shows them ("Ctrl+Alt+Y"). */
export function shownKeys(bound: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(bound).map(([k, v]) => [k, v.trim() ? v.replace(/Control/gi, "Ctrl").replace(/\s+/g, "") : (DEFAULT_KEYS[k] ?? "")]),
  );
}

type Wash = "amber" | "green" | "red" | "cyan" | null;

const WASH: Partial<Record<SessionView["status"], Wash>> = {
  approval: "amber",
  ratelimited: "amber",
  question: "cyan",
  finished: "green",
  failed: "red",
};

/** Why a distro session has no *Open terminal*: its terminal is a window of Windows that Vults
 *  has no sure way to tell from another (docs/dev/wsl.md, B16), and none is guessed. */
export const notInDistro = (): string => t("Vults cannot bring the terminal of a session in a WSL distro forward: find its window yourself. Its folder opens from here.");

/** The jump button names the editor when the session runs in one: that is the window it raises. */
const OPEN_IN: Record<string, string> = {
  "VS Code": tk("Open in VS Code"), Cursor: tk("Open in Cursor"), "Claude Desktop": tk("Open in Claude Desktop"),
};
/** The jump button's words, in the user's language. */
export const openIn = (s: SessionView): string => (s.editor && OPEN_IN[s.editor] ? t(OPEN_IN[s.editor]) : t("Open terminal"));

function button(
  text: string,
  kind: "primary" | "secondary" | "secondary danger",
  onclick: () => void,
  glyph: Node | null = null,
) {
  return el(
    "button",
    { class: `btn ${kind}`, onclick },
    el("span", { text }),
    glyph,
  );
}

function jumpButton(
  s: SessionView,
  actions: CardActions,
  kind: "primary" | "secondary" = "secondary",
): HTMLElement {
  // Nothing here can raise the window of a distro's terminal, so no button pretends to: the
  // card says so in a sentence, where the button would be.
  if (!isLocal(s.machine)) return el("p", { class: "hint", text: notInDistro() });
  return button(
    openIn(s),
    kind,
    () => actions.jump(s.agent, s.id, s.machine),
    icon("openOut", 12),
  );
}

/**
 * The card for the session in front, or for an empty wire. `perch` (Zeca's canvas and glow) moves
 * into it; `jumpFailed` adds a line when the last Open terminal found nothing to bring forward.
 */
export function focusCard(
  s: SessionView | null,
  approval: ApprovalView | null,
  ticker: Ticker,
  perch: HTMLElement,
  actions: CardActions,
  jumpFailed: boolean,
): HTMLElement {
  const state = s ? s.status : "empty";
  perch.className = `perch ${state}${s ? ` ${agentClass(s)}` : ""}`;
  // A loud quiet bird is worth a look: the amber of something waiting on you.
  const wash = s ? (WASH[s.status] ?? (s.silent === "loud" ? "amber" : null)) : null;
  const body = el(
    "div",
    { class: "focus-body" },
    ...(s ? sessionBody(s, approval, ticker, actions) : emptyBody(actions)),
  );
  if (s && jumpFailed)
    body.append(
      el("div", {
        class: "hint",
        text: t("Couldn't find this session's terminal."),
      }),
    );
  return el(
    "section",
    { class: `card focus${wash ? ` wash ${wash}` : ""}` },
    perch,
    body,
  );
}

/**
 * A finished edit's diff, in place of the session's card: Zeca stays on his perch. `diff` is
 * undefined while it loads and null once the step is gone.
 */
export function diffCard(s: SessionView, step: string, diff: Diff | null | undefined, perch: HTMLElement, close: () => void): HTMLElement {
  perch.className = `perch ${s.status} ${agentClass(s)}`;
  const back = el("button", { class: "icon-btn", onclick: close }, icon("close", 12));
  back.title = t("Back (Esc)");
  const totals = diff
    ? el(
        "span",
        { class: "diff" },
        el("span", { class: "add", text: `+${diff.files.reduce((n, f) => n + f.added, 0)}` }),
        el("span", { class: "del", text: `−${diff.files.reduce((n, f) => n + f.removed, 0)}` }),
      )
    : null;
  // The file says it shorter than the step ("Editing ticker.ts"), and leaves room for the project.
  const files = diff?.files ?? [];
  const label = files.length > 1 ? t("{n} files", { n: files.length }) : files.length ? files[0].path.split(/[\\/]/).pop()! : step;
  const body: HTMLElement[] = [el("div", { class: "card-head" }, who(s, label, totals), back)];
  if (diff === undefined) body.push(el("div", { class: "sub", text: t("Loading the changes…") }));
  else if (diff === null) body.push(el("div", { class: "sub", text: t("This change is no longer kept: the session has moved on.") }));
  else {
    const many = diff.files.length > 1;
    const lines = el(
      "div",
      { class: "diff-lines" },
      ...diff.files.flatMap((f) => [
        ...(many ? [el("div", { class: "diff-file", text: f.path })] : []),
        ...(f.hunks.length ? f.hunks.flatMap((h, i) => hunkRows(h, i > 0)) : [el("div", { class: "diff-gap", text: t("No lines to show") })]),
      ]),
    );
    body.push(lines);
    const where = many ? null : diff.files[0]?.path;
    if (where) body.push(el("div", { class: "hint path", text: where }));
    if (diff.cut) body.push(el("div", { class: "hint", text: t("Only the start of this change: the rest was too long to keep.") }));
  }
  return el("section", { class: "card focus diff-view" }, perch, el("div", { class: "focus-body" }, ...body));
}

/** The hello when the app starts: Zeca lands on his wire and introduces himself. */
export function greetingCard(perch: HTMLElement, name: string | null): HTMLElement {
  perch.className = "perch greeting";
  return el(
    "section",
    { class: "card focus" },
    perch,
    el(
      "div",
      { class: "focus-body" },
      el("div", { class: "title big", text: name ? t("Hi {name}, I'm Zeca.", { name }) : t("Hi, I'm Zeca.") }),
      el("div", { class: "sub", text: t("I'll keep an eye on your coding agents from up here. Click the island whenever you want me.") }),
    ),
  );
}

function emptyBody(actions: CardActions): HTMLElement[] {
  if (presenceNow() === "paused")
    return [
      el("div", { class: "title", text: t("Paused.") }),
      el("div", {
        class: "sub",
        text: t("Your agents ask in their terminals and connectors rest. Pick another presence in the tray's menu or in Settings to bring the flock back."),
      }),
    ];
  return [
    el("div", { class: "title", text: t("Nothing running right now.") }),
    ...(zecaShown() ? askZeca(actions) : [el("div", { class: "sub", text: t("Start Claude Code, Codex or another agent in a terminal and it lands on the wire.") })]),
  ];
}

function askZeca(actions: CardActions): HTMLElement[] {
  return [
    el("div", {
      class: "sub",
      text: t("Start Claude Code, Codex or another agent in a terminal and it lands on the wire. Or ask Zeca."),
    }),
    el(
      "div",
      { class: "actions start" },
      button(t("Ask Zeca"), "primary", () => actions.openChat(), icon("chat", 12)),
    ),
  ];
}

export function skipButton(request: string, skip: (request: string) => void, label = t("Skip for now")): HTMLElement {
  const b = el("button", { class: "card-skip", onclick: () => skip(request) }, icon("close", 14));
  b.title = label;
  b.setAttribute("aria-label", label);
  return b;
}

function sessionBody(
  s: SessionView,
  approval: ApprovalView | null,
  ticker: Ticker,
  actions: CardActions,
): HTMLElement[] {
  if (s.skipped && s.waiting) return [
    who(s, t("Needs you")),
    el("p", { class: "sub", text: t("Skipped for now. The request still waits for your answer.") }),
    el("div", { class: "actions" }, button(t("Show the card"), "secondary", () => actions.review(s))),
  ];
  const last = s.step ?? "";
  const dismiss = () => actions.dismiss(s);
  switch (s.status) {
    case "approval": {
      if (!approval) break;
      let parts: HTMLElement[] = [];
      const repaint = () => {
        const body = parts[0]?.parentElement;
        if (body) body.replaceChildren(...sessionBody(s, approval, ticker, actions));
        actions.relayout();
      };
      parts = renderIslandApprovalBody(s, approval, actions, repaint);
      return parts;
    }
    case "question":
      if (approval && approval.agent === s.agent && approval.session === s.id && (approval.machine ?? "local") === (s.machine ?? "local") && approval.questions.length)
        return questionBody(s, approval, actions);
      return [
        who(s, t("has a question")),
        el("div", {
          class: "title clamp",
          text: s.note ?? t("Waiting for your answer."),
        }),
        el("div", { class: "actions" }, jumpButton(s, actions, "primary")),
      ];
    case "finished":
      return [
        who(s, t("Done")),
        el("div", {
          class: "title clamp",
          text: s.note ?? (last || t("Turn finished.")),
        }),
        el(
          "div",
          { class: "actions" },
          jumpButton(s, actions, "primary"),
          button(t("OK"), "secondary", dismiss),
        ),
      ];
    case "failed":
      return [
        who(s, t("stopped on an error")),
        el("div", {
          class: "detail clamp",
          text: s.note ?? (last || t("No detail available.")),
        }),
        el(
          "div",
          { class: "actions" },
          jumpButton(s, actions, "primary"),
          button(t("OK"), "secondary", dismiss),
        ),
      ];
    case "ratelimited":
      return [
        who(s, t("hit a usage limit")),
        el("div", { class: "title", text: t("Paused until the limit resets.") }),
        el("div", { class: "actions" }, jumpButton(s, actions)),
      ];
    default:
      break;
  }
  const { count, helpers, cost } = counted(s);
  const head = (): HTMLElement => el("div", { class: "card-head" }, who(s, null, helpers, count, cost));
  // The way to the session, across the card as the prototype draws it.
  const go = (): HTMLElement => el("div", { class: "actions" }, jumpButton(s, actions));
  // Idle: nothing is happening, so no ticker pretending it is; the last step, dimmed.
  if (s.status === "idle") {
    return [
      head(),
      el("div", {
        class: "sub",
        text: s.steps.length
          ? t("Waiting for the next prompt.")
          : t("Waiting for a prompt."),
      }),
      ...(last
        ? [el("div", { class: "hint", text: t("Last step: {step}", { step: last }) })]
        : []),
      go(),
    ];
  }
  ticker.sync(sessionKey(s), tickerSteps(s));
  // What each live subagent does now, one line each ("Explore · Reading main.rs"), while the
  // session delegates. Older views (a restored island) carry none.
  const doing = childLines(s);
  const delegates = doing.length
    ? [el("ul", { class: "delegates" }, ...doing.map(step => el("li", { text: step })))]
    : [];
  if (delegates.length) delegates[0]!.setAttribute("aria-label", t("Its subagents"));
  return [
    head(),
    s.steps.length
      ? ticker.element
      : el("div", { class: "sub", text: t("Thinking…") }),
    ...delegates,
    ...(s.silent ? [silenceLine(s, actions)] : []),
    go(),
  ];
}

/** Each live subagent as one line: its kind (or label) and what it does, or that it waits. */
export function childLines(s: SessionView): string[] {
  return (s.children ?? [])
    .filter(c => c.state === "spawning" || c.state === "running" || c.state === "waiting")
    .map(c => [c.kind ?? c.label, c.state === "waiting" ? t("Waiting for you") : c.doing].filter(Boolean).join(" · "))
    .filter(line => line.length > 0);
}

/** A quiet bird: how long, and the user's three answers. None of them reaches the agent. */
function silenceLine(s: SessionView, actions: CardActions): HTMLElement {
  const small = (text: string, hush: Hush, title: string) => {
    const b = el("button", { class: "btn small secondary", onclick: () => actions.hush(s, hush) }, el("span", { text }));
    b.title = title;
    return b;
  };
  return el(
    "div",
    { class: `silence ${s.silent}` },
    el("span", { class: "silence-text", text: s.silent === "loud" ? t("No news for 15 minutes.") : t("No news for 5 minutes.") }),
    el(
      "span",
      { class: "silence-actions" },
      small(t("Snooze"), "snooze", t("Hide this flag for 15 minutes")),
      small(t("Keep going"), "keep-going", t("It is fine: no flag for the next 30 minutes")),
      small(t("Dismiss"), "dismiss", t("No flag again until its next prompt")),
    ),
  );
}

/** The working card's head: steps so far, subagents, its cost at API prices, and Open terminal. */
function counted(s: SessionView): {
  count: HTMLElement | null;
  helpers: HTMLElement | null;
  cost: HTMLElement | null;
} {
  const count =
    s.step_count > 0
      ? el("span", {
          class: "count",
          text: s.step_count === 1 ? t("1 step") : t("{n} steps", { n: s.step_count }),
        })
      : null;
  const helpers =
    s.subagents > 0
      ? el("span", {
          class: "helpers",
          text: s.subagents === 1 ? t("+1 subagent") : t("+{n} subagents", { n: s.subagents }),
        })
      : null;
  return { count, helpers, cost: costOf(s) };
}

/** What the session has cost at API prices (Claude Code's statusLine), once it is a cent or more:
 * the value of its tokens, which a subscription does not charge. */
function costOf(s: SessionView): HTMLElement | null {
  if (s.cost_usd == null || s.cost_usd < 0.01) return null;
  const usd = `$${s.cost_usd < 100 ? s.cost_usd.toFixed(2) : Math.round(s.cost_usd)}`;
  const span = el("span", { class: "count cost", text: `≈${usd}` });
  span.title = t("What this session's tokens would cost at API prices. A subscription is not charged this.");
  return span;
}

/** What happened to a permission that was on screen, shown for a moment before what comes next. */
export type Settled = "allow" | "deny" | "answered" | "released" | "terminal" | "expired";

const SETTLED: Record<Settled, { label: string; wash: Wash; perch: string }> = {
  allow: { label: tk("Allowed"), wash: "green", perch: "finished" },
  answered: { label: tk("Answered"), wash: "green", perch: "finished" },
  deny: { label: tk("Denied"), wash: "red", perch: "failed" },
  released: { label: tk("Over to the terminal"), wash: null, perch: "idle" },
  terminal: { label: tk("Answered in the terminal"), wash: null, perch: "idle" },
  expired: { label: tk("Nobody answered: the terminal asks now"), wash: "amber", perch: "approval" },
};

export function settledCard(s: SessionView, how: Settled, target: string, perch: HTMLElement): HTMLElement {
  const look = SETTLED[how];
  perch.className = `perch ${look.perch}`;
  return el(
    "section",
    { class: `card focus settled${look.wash ? ` wash ${look.wash}` : ""}` },
    perch,
    el(
      "div",
      { class: "focus-body" },
      el(
        "div",
        { class: `settled-label ${how}` },
        how === "allow" || how === "answered" ? icon("check", 13, 2.6) : how === "deny" ? icon("close", 13, 2.6) : null,
        el("span", { text: t(look.label) }),
      ),
      el("div", { class: "who" }, el("span", { class: `dot ${agentClass(s)}` }), el("span", { class: "name", text: sessionName(s) })),
      el("pre", { class: "code dim", text: target }),
    ),
  );
}

/** A window's length the way people say it: "5h", "7d". */
function span(minutes: number): string {
  return minutes % 1440 === 0 ? t("{n}d", { n: minutes / 1440 }) : t("{n}h", { n: Math.round(minutes / 60) });
}

/**
 * How much of each subscription window is used, in the header: the agent's dot and "7d 12%".
 * A window past its reset is gone: the next read brings the new one.
 */
export function usageMeters(windows: UsageWindow[], nowSecs: number, low = 0): HTMLElement | null {
  const live = windows.filter((w) => (w.resets_at === null || w.resets_at > nowSecs) && w.used_percent >= low);
  if (live.length === 0) return null;
  const agents = [...new Set(live.map((w) => w.agent))];
  return el(
    "div",
    { class: "usage" },
    ...agents.map((agent) =>
      (() => {
        // Each plan says whose it is by its maker's mark (Anthropic, OpenAI), its name for screen
        // readers and on hover: "[mark] 5h 19%", not a bare figure.
        const name = NAME_BY_ID[agent] ?? NAME_BY_KIND[agent as keyof typeof NAME_BY_KIND] ?? agent;
        const row = el("span", { class: "agent-usage" },
          brandMark(isCliEngine(agent) ? CLI_ENGINES[agent].maker : agent, name, 13),
          el("span", { class: "usage-agent", text: name }),
          ...live.filter((w) => w.agent === agent).map((w) => meter(w)));
        row.title = name;
        return row;
      })(),
    ),
  );
}

function meter(w: UsageWindow): HTMLElement {
  const level = w.used_percent >= 90 ? " high" : w.used_percent >= 70 ? " warn" : "";
  // 70% and above says its level in words too, not only by color.
  // A model's own weekly row and the spend cap say what they count: "Opus 7d 0%", "Spend 12%".
  const what = w.scope === "spend" ? t("Spend") : w.scope === "credits" ? t("Credits") : w.scope ? `${w.scope === "Claude & GPT" ? "Claude/GPT" : w.scope.split(" ")[0]} ${span(w.minutes)}` : span(w.minutes);
  const m = el("span", { class: `meter${level}`, text: level ? t("{span} {pct}% · {level}", { span: what, pct: w.used_percent, level: usageLabel(w.used_percent) }) : `${what} ${w.used_percent}%` });
  m.setAttribute("role", "meter");
  m.setAttribute("aria-valuemin", "0");
  m.setAttribute("aria-valuemax", "100");
  m.setAttribute("aria-valuenow", String(w.used_percent));
  const resets = w.resets_at
    ? new Date(w.resets_at * 1000).toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" })
    : null;
  const agentName = AGENT_NAME[w.agent as keyof typeof AGENT_NAME] ?? NAME_BY_ID[w.agent] ?? w.agent;
  m.title = resets
    ? t("{agent}: {pct}% of the {span} limit used. Resets {when}.", { agent: agentName, pct: w.used_percent, span: span(w.minutes), when: resets })
    : t("{agent}: {pct}% of the {span} limit used.", { agent: agentName, pct: w.used_percent, span: span(w.minutes) });
  m.setAttribute("aria-label", m.title);
  return m;
}

/** What the quick actions can do; each takes the session the menu is for. */
export interface MenuActions {
  jump(s: SessionView): void;
  openFolder(s: SessionView): void;
  openFile(s: SessionView, step: number): void;
  activity(s: SessionView): void;
  diff(s: SessionView, step: number): void;
  /** In front, or (null) back to the flock's own choice. */
  focus(s: SessionView | null): void;
  /** Mute, pin or hide the session's project, or undo it. */
  projectPref(s: SessionView, pref: ProjectPref, on: boolean): void;
  /** The project's bird, picked from every species. */
  bird(s: SessionView): void;
  /** The user's own name for the session; empty gives the name back to the agent. */
  rename?(s: SessionView, name: string): void;
  /** A name is being typed: the card must not be rebuilt under it. */
  renaming?(on: boolean): void;
  close(): void;
}

/** The session's latest finished edit, if one is kept. */
export function lastDiff(s: SessionView): { step: number; text: string; files: number } | null {
  const kept = s.changes?.at(-1);
  if (kept) return { step: kept.step, text: kept.text, files: kept.files };
  const steps = tickerSteps(s);
  for (let i = steps.length - 1; i >= 0; i--) {
    const d = steps[i].diff;
    if (d) return { step: d.step, text: steps[i].text, files: d.files };
  }
  return null;
}

/**
 * A session's quick actions (ADR 0006): only what works here. Open terminal is offered where its
 * window can be raised; elsewhere the menu says so and opens the folder instead. Nothing here
 * answers a card: a waiting one can only be brought up.
 */
export function menuCard(
  s: SessionView,
  perch: HTMLElement,
  opts: { editor: boolean; focused: boolean },
  actions: MenuActions,
): HTMLElement {
  perch.className = `perch ${s.status} ${agentClass(s)}`;
  const item = (glyph: IconName, text: string, go: (() => void) | null, why?: string) => {
    const b = el("button", { class: "menu-item", onclick: go ?? undefined }, icon(glyph, 13), el("span", { text }));
    if (!go) b.setAttribute("disabled", "");
    if (why) b.title = why;
    return b;
  };
  const items: HTMLElement[] = [];
  // A distro's terminal is out of reach: it stays in the menu, off. Its folder and files open
  // through the distro's bridge.
  const local = isLocal(s.machine);
  if (local) items.push(
    s.raise
      ? item("openOut", openIn(s), () => actions.jump(s))
      : item("openOut", t("Open terminal"), null, "This desktop does not let the app bring a terminal's window forward"),
  );
  if (s.cwd) items.push(item("folder", opts.editor ? t("Open folder in VS Code") : t("Open folder"), () => actions.openFolder(s)));
  if (s.steps.length) items.push(item("list", t("Activity"), () => actions.activity(s)));
  const edit = lastDiff(s);
  if (edit) {
    items.push(item("file", t("View the last diff"), () => actions.diff(s, edit.step)));
    // A patch over several files opens its first one, and says so.
    const many = edit.files > 1;
    const words = opts.editor
      ? many ? t("Open its first file in VS Code") : t("Open its file in VS Code")
      : many ? t("Show its first file in the folder") : t("Show its file in the folder");
    items.push(item("file", words, () => actions.openFile(s, edit.step)));
  }
  items.push(opts.focused ? item("flock", t("Let the flock choose"), () => actions.focus(null)) : item("flock", t("Keep in front"), () => actions.focus(s)));
  // The project's choices, kept by folder: sessions come and go, a project stays (ADR 0006).
  if (s.cwd) {
    items.push(
      s.muted ? item("sound", t("Unmute this project"), () => actions.projectPref(s, "mute", false)) : item("mute", t("Mute this project"), () => actions.projectPref(s, "mute", true)),
      s.pinned ? item("pin", t("Unpin this project"), () => actions.projectPref(s, "pin", false)) : item("pin", t("Pin this project"), () => actions.projectPref(s, "pin", true)),
      item("hide", t("Hide this project"), () => actions.projectPref(s, "hide", true), "Its sessions leave the island until you show them again in Settings → Projects; a card of theirs still shows"),
      item("flock", t("This project's bird…"), () => actions.bird(s), "Every session of the project is this species, now and later"),
    );
  }
  const close = el("button", { class: "icon-btn", onclick: () => actions.close() }, icon("close", 12));
  close.title = t("Close (Esc)");
  const list = el("div", { class: "menu-items" }, ...items);
  // Rename turns the menu into a field for the name, in place: Enter saves, Escape closes.
  if (actions.rename) {
    const rename = actions.rename;
    const start = () => {
      actions.renaming?.(true);
      const field = document.createElement("input");
      field.type = "text";
      field.className = "menu-rename";
      field.maxLength = 60;
      field.value = s.named ?? "";
      field.placeholder = s.title || sessionName({ ...s, named: null });
      field.setAttribute("aria-label", t("Name this session"));
      const save = () => { actions.renaming?.(false); rename(s, field.value); };
      field.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); save(); }
      });
      list.replaceWith(el("div", { class: "menu-rename-box" },
        field,
        el("div", { class: "hint", text: t("Leave it empty to use the agent's name.") }),
        el("button", { class: "menu-item", onclick: save }, icon("check", 13), el("span", { text: t("Save") }))));
      field.focus();
      field.select();
      // The island is given the keys a moment later (`renaming` asks for them): the field takes
      // them back when the window does.
      window.addEventListener("focus", () => { if (field.isConnected) field.focus(); }, { once: true });
    };
    items.unshift(item("pencil", t("Rename"), start));
    list.replaceChildren(...items);
  }
  const body: HTMLElement[] = [el("div", { class: "card-head" }, who(s, null), close), list];
  if (!local) body.push(el("div", { class: "hint", text: `${machineSentence(s)!} ${notInDistro()}` }));
  else if (!s.raise)
    body.push(el("div", { class: "hint", text: s.cwd ? t("This desktop can't bring a terminal forward: open its folder instead.") : t("This desktop can't bring a terminal forward.") }));
  return el("section", { class: "card focus menu-view" }, perch, el("div", { class: "focus-body" }, ...body));
}

/** Every step the session keeps, oldest first; a finished edit's +N −M opens its diff. */
export function activityCard(s: SessionView, perch: HTMLElement, openDiff: (step: number) => void, close: () => void): HTMLElement {
  perch.className = `perch ${s.status} ${agentClass(s)}`;
  const back = el("button", { class: "icon-btn", onclick: close }, icon("close", 12));
  back.title = t("Back (Esc)");
  const count = el("span", { class: "count", text: s.step_count === 1 ? t("1 step") : t("{n} steps", { n: s.step_count }) });
  const rows = tickerSteps(s).map((t) =>
    el(
      "div",
      { class: "activity-row" },
      el("span", { class: "ln", text: String(t.n) }),
      el("span", { class: "text", text: t.text }),
      t.diff
        ? el(
            "button",
            { class: "tick-diff", onclick: () => openDiff(t.n) },
            el("span", { class: "diff" }, el("span", { class: "add", text: `+${t.diff.added}` }), el("span", { class: "del", text: `−${t.diff.removed}` })),
          )
        : null,
    ),
  );
  const older = s.step_count > s.steps.length ? [el("div", { class: "hint", text: t("Only the last {n} steps are kept.", { n: s.steps.length }) })] : [];
  return el(
    "section",
    { class: "card focus activity-view" },
    perch,
    el("div", { class: "focus-body" }, el("div", { class: "card-head" }, who(s, t("activity"), count), back), el("div", { class: "activity-list" }, ...rows), ...older),
  );
}
