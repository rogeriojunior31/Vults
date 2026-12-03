// What the open island shows of the flock: the focus card (Zeca on his piece of wire, with a glow
// in the color of the state, and the session's card beside him); the habitat over it is render.ts's. Each state has its own wash, wording and actions; working sessions show the step
// ticker.
import type { Answer, ApprovalView, Hush, ProjectPref, Diff, Hunk, SessionView, UsageWindow } from "../bridge";
import type { AgentKind } from "../view.gen";
import { askedBy, isLocal, machineLabel, machineSentence, sessionKey } from "../session-key";
import { NAME_BY_KIND, NAME_BY_ID } from "../agents";
import { brandMark } from "../brands";
import { el } from "../dom";
import { locale, t, tk } from "../i18n";
import { icon, type IconName } from "./icons";
import { presenceNow } from "./fsm";
import { usageLabel } from "../cost";
import { zecaShown } from "./flock";
import { type Ticker, tickerSteps } from "./ticker";
import { clickOnly } from "./allow-key";

export const AGENT_NAME: Readonly<Record<AgentKind, string>> = { ...NAME_BY_KIND, other: "Agent" };
/** What a session's agent is called: another tool goes by its own name. */
export const agentName = (s: SessionView): string => s.agent_name
  ? (Object.hasOwn(NAME_BY_ID, s.agent_name) ? NAME_BY_ID[s.agent_name] : s.agent_name)
  : s.agent === "other" ? t("Agent") : AGENT_NAME[s.agent];

/**
 * What a session is called where a short name fits: the user's own name for it, else its
 * repository's name (so a worktree's folder never names it), else its folder, else its agent.
 */
export const sessionName = (s: SessionView): string =>
  // A specialist's run is its profile (a preset's title is translated, as the Nest lists it).
  (s.specialist ? (s.specialist.profile.startsWith("custom-") ? s.specialist.name : t(s.specialist.name)) : "")
  // A GitHub roost is `owner/repo`: the repository's own name is what fits under a bird.
  || s.named || s.roost?.split("/").pop() || s.project || agentName(s);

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

/** The folder the offered action uses, shared by island and Room approvals. */
export const approvalFolder = (s: SessionView, ask: ApprovalView): string | null => ask.cwd === undefined ? s.cwd : ask.cwd;

/** A folder short enough to read beside a decision: the home folder as ~ and the middle folded,
 *  keeping the last two folders that name the project. The full path stays in the title. */
export function shortPath(path: string): string {
  const sep = path.includes("\\") ? "\\" : "/";
  const home = path.replace(/^(?:[A-Za-z]:[\\/]Users[\\/][^\\/]+|\/(?:home|Users)\/[^/]+)(?=[\\/]|$)/, "~");
  const parts = home.split(/[\\/]/).filter((part, i) => part || i === 0);
  return parts.length <= 4 ? home : [parts[0], "…", ...parts.slice(-2)].join(sep);
}
/** A card's risk line and its out-of-project warning (K3), from the core's fixed rules. The risk
 *  line yields to the destructive one, which already says the worst; the warning shows only where
 *  both folders were known. They inform: nothing here answers. */
export function riskLines(ask: ApprovalView, tag: "div" | "p" = "div"): HTMLElement[] {
  const out: HTMLElement[] = [];
  if (ask.outside) {
    const warn = el(tag, { class: "ask-outside" }, icon("warning", 13, 2),
      el("span", { text: t("Outside the project folder: {path}", { path: shortPath(ask.outside) }) }));
    warn.title = ask.outside;
    out.push(warn);
  }
  if (ask.risk_line && ask.why !== "destructive") out.push(el(tag, { class: "ask-risk", text: ask.risk_line }));
  return out;
}
export const approvalRuleFolder = (s: SessionView, ask: ApprovalView): boolean => {
  const folder = approvalFolder(s, ask);
  return folder != null && (folder.startsWith("/") || /^[A-Za-z]:[\\/]/.test(folder));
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

/** Keys the desktop bound without saying which: the ones we asked for. */
/** A card opens under a pointer that may be busy with another window: a click in its first moments
 * was meant for something else, never for Allow (rule 2). Keys are deliberate and stay instant. */
const ARM_MS = 600;
const firstShown = new Map<string, number>();
function shownAt(request: string): number {
  let at = firstShown.get(request);
  if (at === undefined) {
    at = performance.now();
    firstShown.set(request, at);
    // Bounded: only the latest requests are remembered.
    if (firstShown.size > 64) firstShown.delete(firstShown.keys().next().value as string);
  }
  return at;
}

/** A Claude Code plan's card, the only one that may also accept the session's edits. */
export const isPlan = (s: SessionView, ask: ApprovalView): boolean => s.agent === "claude" && ask.tool === "ExitPlanMode";

const DEFAULT_KEYS: Record<string, string> = { allow: "Ctrl+Alt+Y", deny: "Ctrl+Alt+N" };

/** The keys the desktop bound, by shortcut id, as a button shows them ("Ctrl+Alt+Y"). */
export function shownKeys(bound: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(bound).map(([k, v]) => [k, v.trim() ? v.replace(/Control/gi, "Ctrl").replace(/\s+/g, "") : (DEFAULT_KEYS[k] ?? "")]),
  );
}

export interface CardActions {
  /** Keys bound for "allow" and "deny", shown on the buttons. */
  keys: Record<string, string>;
  decide(request: string, decision: "allow" | "deny"): void;
  /** Allow, and every identical request in this project from now on. */
  decideAlways(request: string): void;
  /** A Claude Code plan allowed, and its session accepts edits without asking (ADR 0002). */
  decidePlan(request: string): void;
  /** A Claude Code plan sent back with what to change: a no with the user's words (ADR 0002). */
  revisePlan(request: string, feedback: string): void;
  /** The replies to a question card, one per question. */
  answer(request: string, answers: Answer[]): void;
  /** "Reply in the terminal": the card goes, the agent's terminal asks. */
  release(request: string): void;
  skip(request: string): void;
  review(s: SessionView): void;
  /** The "Other" field wants the keyboard (the island never takes it otherwise). */
  keyboard(on: boolean): void;
  /** The card changed size on its own: measure the island again. */
  relayout(): void;
  jump(agent: SessionView["agent"], id: string, machine: string): void;
  /** OK on a finished or failed card: seen; recent successful rest keeps its deadline. */
  dismiss(s: SessionView): void;
  /** The answer to a quiet bird: snooze its flag, keep going, or dismiss it for the run. */
  hush(s: SessionView, hush: Hush): void;
  openChat(): void;
}

type Wash = "amber" | "green" | "red" | "cyan" | null;

const WASH: Partial<Record<SessionView["status"], Wash>> = {
  approval: "amber",
  ratelimited: "amber",
  question: "cyan",
  finished: "green",
  failed: "red",
};

/** Where the session runs, when it is not this computer: its distro's name, the sentence on hover. */
function machineChip(s: SessionView): HTMLElement | null {
  const name = machineLabel(s);
  if (name === null) return null;
  const chip = el("span", { class: "editor machine", text: name });
  chip.title = machineSentence(s)!;
  return chip;
}

/** Why bringing a terminal forward is off for a distro's session: its terminal is a window this
 *  computer cannot tell from another yet. Its folder and files do open. */
/** Why a distro session has no *Open terminal*: its terminal is a window of Windows that Vults
 *  has no sure way to tell from another (docs/dev/wsl.md, B16), and none is guessed. */
export const notInDistro = (): string => t("Vults cannot bring the terminal of a session in a WSL distro forward: find its window yourself. Its folder opens from here.");

function who(
  s: SessionView,
  label: string | null,
  ...extra: (Node | null)[]
): HTMLElement {
  return el(
    "div",
    { class: "who" },
    el("span", { class: `dot ${s.agent}` }),
    el("span", { class: "name", text: sessionName(s) }),
    // The agent's own name for the session tells two in one folder apart; it gives way first.
    s.title ? Object.assign(el("span", { class: "title", text: s.title }), { title: s.title }) : null,
    // Quick's session view names the agent under the project; the other cards keep the dot.
    el("span", { class: `agent ${s.agent}`, text: agentName(s) }),
    s.editor ? el("span", { class: "editor", text: s.editor }) : null,
    machineChip(s),
    label ? el("span", { class: "label", text: label }) : null,
    ...extra,
  );
}

/** The jump button names the editor when the session runs in one: that is the window it raises. */
const OPEN_IN: Record<string, string> = { "VS Code": tk("Open in VS Code"), Cursor: tk("Open in Cursor") };
/** The jump button's words, in the user's language. */
const openIn = (s: SessionView): string => (s.editor && OPEN_IN[s.editor] ? t(OPEN_IN[s.editor]) : t("Open terminal"));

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

function kbd(keys: string | undefined): Node | null {
  return keys ? el("span", { class: "kbd", text: keys }) : null;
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
  perch.className = `perch ${state}${s ? ` ${s.agent}` : ""}`;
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
  perch.className = `perch ${s.status} ${s.agent}`;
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

/** A hunk's lines with their numbers in the new file (the old one for a removed line), when known. */
function hunkRows(h: Hunk, gap: boolean): HTMLElement[] {
  let oldLine = h.old_start;
  let newLine = h.new_start;
  const rows = h.lines.map((line) => {
    const mark = line[0];
    const kind = mark === "+" ? "add" : mark === "-" ? "del" : "ctx";
    const n = kind === "del" ? oldLine : newLine;
    if (kind !== "add" && oldLine !== null) oldLine++;
    if (kind !== "del" && newLine !== null) newLine++;
    return el(
      "div",
      { class: `diff-line ${kind}` },
      el("span", { class: "ln", text: n === null ? "" : String(n) }),
      el("span", { class: "mark", text: mark === " " ? "" : mark === "-" ? "−" : mark }),
      el("span", { class: "text", text: line.slice(1) }),
    );
  });
  return gap ? [el("div", { class: "diff-gap", text: "⋯" }), ...rows] : rows;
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

/** Skip on a card, in words: an icon alone read as Deny or dismiss. The request keeps waiting. */
export function laterButton(request: string, skip: (request: string) => void): HTMLElement {
  const b = el("button", { class: "card-skip later", text: t("Later"), onclick: () => skip(request) });
  b.title = t("Skip for now. The request keeps waiting.");
  return b;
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
      let sent = false;
      const shown = shownAt(approval.request);
      const answer = (d: "allow" | "deny" | "always" | "plan") => () => {
        if (sent || performance.now() - shown < ARM_MS) return;
        sent = true;
        if (d === "plan") actions.decidePlan(approval.request);
        else if (d === "always") actions.decideAlways(approval.request);
        else actions.decide(approval.request, d);
      };
      const always = el("button", { class: "btn ghost-btn", onclick: answer("always") }, el("span", { text: t("Always allow") }));
      const plan = isPlan(s, approval);
      const repaint = () => {
        const body = parts[0]?.parentElement;
        if (body) body.replaceChildren(...sessionBody(s, approval, ticker, actions));
        actions.relayout();
      };
      // "Change plan…": Claude reads the words and plans again, as its own terminal offers.
      let revise: HTMLElement | null = null;
      if (plan && revising.has(approval.request)) {
        const input = el("textarea", { class: "other-input plan-revise" }) as HTMLTextAreaElement;
        input.placeholder = t("What should Claude change?");
        input.value = revising.get(approval.request) ?? "";
        input.maxLength = 2000;
        const back = () => {
          revising.delete(approval.request);
          actions.keyboard(false);
          repaint();
        };
        const send = () => {
          const text = input.value.trim();
          if (!text || sent || performance.now() - shown < ARM_MS) return;
          sent = true;
          revising.delete(approval.request);
          actions.keyboard(false);
          actions.revisePlan(approval.request, text);
        };
        input.oninput = () => revising.set(approval.request, input.value);
        input.onkeydown = (e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send();
          if (e.key === "Escape") {
            e.stopPropagation();
            back();
          }
        };
        queueMicrotask(() => input.focus());
        revise = el("div", { class: "other-reply" }, input,
          el("div", { class: "actions" }, button(t("Back"), "secondary", back), button(t("Send to Claude"), "primary", send)));
      }

      const diff =
        approval.added || approval.removed
          ? el("span", { class: "diff" }, el("span", { class: "add", text: `+${approval.added}` }), el("span", { class: "del", text: `−${approval.removed}` }))
          : null;
      const destructive = approval.why === "destructive";
      const operationFolder = approvalFolder(s, approval);
      always.title = t("Allow this exact {tool} call in {project} from now on, without asking", { tool: approval.tool, project: operationFolder || t("this folder") });
      const ruleFolder = approvalRuleFolder(s, approval);
      const queue = approval.queue > 1 ? el("span", { class: "queue", text: t("{n} requests waiting", { n: approval.queue }) }) : null;
      // The whole command when the target had to cut it; the tool stays in front of it.
      const what = approval.full ? `${approval.tool} · ${approval.full}` : approval.target;
      const parts: (HTMLElement | null)[] = [
        el("div", { class: "card-head" }, who(s, t("needs your permission"), diff), queue, laterButton(approval.request, request => { if (!sent) { sent = true; actions.skip(request); } })),
        approval.description ? el("div", { class: "ask-what", text: approval.description }) : null,
        el("pre", { class: "code", text: what }),
        Object.assign(el("div", { class: "ask-what ask-scope", text: t("Working folder: {path}", { path: operationFolder ? shortPath(operationFolder) : t("Not reported") }) }), { title: operationFolder ?? "" }),
        // Where the command will run, when it is not this computer.
        machineSentence(approval) ? el("div", { class: "ask-what ask-scope ask-machine", text: machineSentence(approval)! }) : null,
        ...riskLines(approval),
        // One line on why it asks, when there is more to say (ADR 0006); the buttons stay put.
        approval.why
          ? el("div", { class: `ask-why ${approval.why}` },
              approval.why === "destructive" ? icon("warning", 13, 2) : null,
              el("span", { text: approval.why === "destructive" ? t("Destructive: no policy ever allows it") : t("Your policy asks first for this") }))
          : null,
        revise ?? el(
          "div",
          { class: "actions" },
          // Destructive: Deny is the bright one, so a reflex click is the safe one; the buttons
          // keep their places. It offers no Always: no rule ever answers it (ADR 0002).
          button(t("Deny"), destructive ? "primary" : "secondary", answer("deny"), kbd(actions.keys.deny)),
          destructive
            ? (() => { const b = button(t("Allow"), "secondary danger", answer("allow"), clickOnly()); b.classList.add("allow-by-click"); return b; })()
            : button(t("Allow"), "primary", answer("allow"), kbd(actions.keys.allow)),
          ruleFolder && !approval.cut && !destructive ? always : null,
          // Claude Code's own plan choice: one click, said on the button (ADR 0002).
          isPlan(s, approval)
            ? Object.assign(el("button", { class: "btn ghost-btn", onclick: answer("plan") }, el("span", { text: t("Allow and accept edits") })), {
                title: t("Allow the plan, and this session edits files without asking until it ends, as Claude Code's own terminal offers. Its commands still come as cards."),
              })
            : null,
          plan
            ? Object.assign(el("button", { class: "btn ghost-btn", onclick: () => {
                if (sent) return;
                revising.set(approval.request, "");
                actions.keyboard(true);
                repaint();
              } }, el("span", { text: t("Change plan…") })), {
                title: t("Tell Claude what to change: the plan is not allowed, and Claude plans again from your words."),
              })
            : null,
        ),
        el("div", { class: "expiry" }, el("span", { class: "expiry-text" }), el("span", { class: "expiry-bar" })),
      ];
      return parts.filter((n): n is HTMLElement => n !== null);
    }
    case "question":
      if (approval && askedBy(approval, s) && approval.questions.length)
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
  // What each subagent does now, one line each, while the session delegates.
  // Older views (a restored island) carry none.
  const doing = s.delegates ?? [];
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

/** A plan's "what to change", as typed so far: kept outside the card, so a repaint keeps it. */
const revising = new Map<string, string>();

/** Where the user is in a question card: the question on screen and what they picked so far. Kept
 *  outside the card, so a repaint in the middle (a step from a subagent) loses nothing. */
interface Progress {
  index: number;
  picks: string[][];
  /** The "Other" field is open, with what was typed. */
  other: string | null;
}
const progress = new Map<string, Progress>();

/** One question at a time: a click on a choice answers it; several choices take a Next. */
/** A question card's body, on the island or the Nest's Flock: it draws itself again inside its
 *  parent as the user picks. */
export function questionBody(s: SessionView, approval: ApprovalView, actions: CardActions): HTMLElement[] {
  const questions = approval.questions;
  const p = progress.get(approval.request) ?? { index: 0, picks: questions.map(() => []), other: null };
  progress.set(approval.request, p);
  const q = questions[Math.min(p.index, questions.length - 1)];
  const last = p.index >= questions.length - 1;
  const repaint = () => {
    const body = card.parentElement;
    if (body) body.replaceChildren(...questionBody(s, approval, actions));
    actions.relayout();
  };
  let sent = false;
  const finish = (reply: Answer) => {
    if (sent) return;
    const answers: Answer[] = questions.map((qq, i) => (i === p.index ? reply : qq.multi ? p.picks[i] : (p.picks[i][0] ?? "")));
    if (!last) {
      p.picks[p.index] = Array.isArray(reply) ? reply : [reply];
      p.index += 1;
      p.other = null;
      repaint();
      return;
    }
    sent = true;
    progress.delete(approval.request);
    if (p.other !== null) actions.keyboard(false);
    actions.answer(approval.request, answers);
  };
  const picked = p.picks[p.index];

  const choices = el(
    "div",
    { class: "choices" },
    ...q.options.map((o) => {
      const on = picked.includes(o.label);
      const b = el(
        "button",
        {
          class: `choice${on ? " on" : ""}`,
          onclick: () => {
            if (!q.multi) return finish(o.label);
            p.picks[p.index] = on ? picked.filter((l) => l !== o.label) : [...picked, o.label];
            repaint();
          },
        },
        q.multi ? el("span", { class: "choice-box" }, on ? icon("check", 10, 3) : null) : null,
        el("span", { class: "choice-label", text: o.label }),
        o.description ? el("span", { class: "choice-desc", text: o.description }) : null,
      );
      if (o.description) b.title = o.description;
      return b;
    }),
  );

  let other: HTMLElement;
  if (p.other === null) {
    other = button(t("Other…"), "secondary", () => {
      p.other = "";
      actions.keyboard(true);
      repaint();
    });
  } else {
    const input = el("input", { class: "other-input" });
    input.placeholder = t("Your answer");
    input.value = p.other;
    input.maxLength = 2000;
    const send = () => {
      const text = input.value.trim();
      if (text) finish(q.multi ? [...picked, text] : text);
    };
    input.oninput = () => (p.other = input.value);
    input.onkeydown = (e) => {
      if (e.key === "Enter") send();
      if (e.key === "Escape") {
        // Back to the choices; the island stays open.
        e.stopPropagation();
        p.other = null;
        actions.keyboard(false);
        repaint();
      }
    };
    queueMicrotask(() => input.focus());
    other = el("div", { class: "other-reply" }, input, button(last ? "Send" : "Next", "primary", send));
  }

  const back = el("button", {
    class: "btn ghost-btn",
    onclick: () => {
      if (sent) return;
      sent = true;
      progress.delete(approval.request);
      if (p.other !== null) actions.keyboard(false);
      actions.release(approval.request);
    },
  }, el("span", { text: t("Reply in the terminal") }));
  const count = questions.length > 1 ? el("span", { class: "queue cyan", text: `${p.index + 1} of ${questions.length}` }) : null;
  const card = el(
    "div",
    { class: "question-card" },
    el("div", { class: "card-head" }, who(s, t("asks you"), q.header ? el("span", { class: "chip", text: q.header }) : null), count,
      laterButton(approval.request, request => {
        if (sent) return;
        sent = true;
        if (p.other !== null) actions.keyboard(false);
        actions.skip(request);
      })),
    el("div", { class: "ask-what", text: q.question }),
    choices,
    el(
      "div",
      { class: "actions" },
      q.multi && p.other === null
        ? button(last ? "Send" : "Next", "primary", () => picked.length && finish(picked))
        : null,
      other,
      back,
    ),
    el("div", { class: "expiry" }, el("span", { class: "expiry-text" }), el("span", { class: "expiry-bar" })),
  );
  if (q.multi && !picked.length) card.querySelector<HTMLButtonElement>(".actions .btn.primary")?.setAttribute("disabled", "");
  return [card];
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
      el("div", { class: "who" }, el("span", { class: `dot ${s.agent}` }), el("span", { class: "name", text: sessionName(s) })),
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
export function usageMeters(windows: UsageWindow[], nowSecs: number): HTMLElement | null {
  const live = windows.filter((w) => w.resets_at === null || w.resets_at > nowSecs);
  if (live.length === 0) return null;
  const agents = [...new Set(live.map((w) => w.agent))];
  return el(
    "div",
    { class: "usage" },
    ...agents.map((agent) =>
      (() => {
        // Each plan says whose it is by its maker's mark (Anthropic, OpenAI), its name for screen
        // readers and on hover: "[mark] 5h 19%", not a bare figure.
        const name = NAME_BY_KIND[agent as keyof typeof NAME_BY_KIND] ?? agent;
        const row = el("span", { class: "agent-usage" },
          brandMark(agent === "claude" ? "anthropic" : agent === "codex" ? "openai" : agent, name, 13),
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
  const what = w.scope === "spend" ? t("Spend") : w.scope === "credits" ? t("Credits") : w.scope ? `${w.scope.split(" ")[0]} ${span(w.minutes)}` : span(w.minutes);
  const m = el("span", { class: `meter${level}`, text: level ? t("{span} {pct}% · {level}", { span: what, pct: w.used_percent, level: usageLabel(w.used_percent) }) : `${what} ${w.used_percent}%` });
  m.setAttribute("role", "meter");
  m.setAttribute("aria-valuemin", "0");
  m.setAttribute("aria-valuemax", "100");
  m.setAttribute("aria-valuenow", String(w.used_percent));
  const resets = w.resets_at
    ? new Date(w.resets_at * 1000).toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" })
    : null;
  m.title = resets
    ? t("{agent}: {pct}% of the {span} limit used. Resets {when}.", { agent: AGENT_NAME[w.agent], pct: w.used_percent, span: span(w.minutes), when: resets })
    : t("{agent}: {pct}% of the {span} limit used.", { agent: AGENT_NAME[w.agent], pct: w.used_percent, span: span(w.minutes) });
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
  perch.className = `perch ${s.status} ${s.agent}`;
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
  perch.className = `perch ${s.status} ${s.agent}`;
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
