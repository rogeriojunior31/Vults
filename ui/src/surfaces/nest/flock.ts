// Flock keeps core's selected session and permission owner across its wire, list and details.
import { tintOf } from "../../agent-tint";
import type { Answer, Diff, FlockPlace, Hush, ProjectPref, UsageWindow } from "../../bridge";
import type { AgentKind, ApprovalView, SessionView, TouchedView, ViewModel } from "../../view.gen";
import { el } from "../../dom";
import { askKey, askedBy, machineLabel, machineSentence, sameSession, sessionKey } from "../../session-key";
import { distroFailure } from "../../machine-errors";
import { copyTextButton } from "../../clipboard";
import { t, locale } from "../../i18n";
import { AGENTS } from "../../agents.gen";
import { assignSpecies } from "../../island/flock";
import { BIRD_W, NEST_HABITAT_SCENE, NEST_HABITAT_WIRE, Scene } from "../../island/scene";
import { birdTouch } from "../../island/bird-touch";
import { tickerSteps } from "../../island/ticker";
import { approvalFolder, approvalRuleFolder, isPlan, riskLines, shortPath, agentName, sessionName, badgeOf, lastDiff, needsYou, questionBody, laterButton, statusText } from "../../island/views";
import { allowsByKey, clickOnly, refuseAllowKey } from "../../island/allow-key";
import { icon } from "../../island/icons";
import { usageLabel, usageLevel } from "../../cost";
import { DEADLINE_SOON_S, DEADLINE_URGENT_S, REQUEST_MS, paintClock, secondsLeft } from "../../deadline";

/** As on the island: the pointer resting on a bird this long pets it. */
const PET_AFTER_MS = 1900;

export interface FlockActions {
  loadPlace?: () => Promise<FlockPlace | null>;
  savePlace?: (place: FlockPlace) => Promise<void>;
  /** Puts the session in front of the flock (core's focus); null gives the choice back. */
  focus: (s: SessionView | null) => void;
  /** A specialist's run: its bird opens that profile's chat instead (S8). */
  openSpecialist?: (s: SessionView) => void;
  /** Its terminal, where `raise` says it can be brought forward. */
  jump: (s: SessionView) => void;
  /** The Flock, on the card this session waits on. */
  review: (s: SessionView) => void;
  /** Allow or Deny on a permission card: only a click (or its key) calls these (ADR 0002). */
  decide: (request: string, decision: "allow" | "deny") => void;
  /** Allow, and every identical request in this project from now on. */
  decideAlways: (request: string) => void;
  /** A Claude Code plan allowed, its session accepting edits (ADR 0002). */
  decidePlan: (request: string) => void;
  /** The replies to a question card, one per question. */
  answer: (request: string, answers: Answer[]) => void;
  /** "Reply in the terminal": the card goes, the agent's terminal asks. */
  release: (request: string) => void;
  skip: (request: string) => void;
  /** A finished step's diff; null once the session no longer keeps it. */
  diff: (s: SessionView, step: number) => Promise<Diff | null>;
  /** Read-only working tree against HEAD; includes changes made by shell commands. */
  workspaceDiff?: (s: SessionView) => Promise<Diff>;
  /** The plans' usage windows, for Full's strip. */
  usage: () => Promise<UsageWindow[]>;
  /** The answer to a quiet bird's flag: none of them reaches the agent. */
  hush: (s: SessionView, hush: Hush) => void;
  /** The session's folder, in the editor or the file manager. */
  openFolder: (s: SessionView) => void;
  /** Opens a local server its output named (B2), in the system browser. Gives the sentence to
   *  show when it did not open (a server inside a WSL distro that Windows cannot reach). */
  openServer?: (url: string, s: SessionView) => Promise<string | null> | void;
  /** Mute, pin or hide the session's project, or undo it (kept by folder). */
  projectPref: (s: SessionView, pref: ProjectPref, on: boolean) => void;
  /** The user's own name for a session; empty gives the name back to the agent. */
  rename?: (s: SessionView, name: string) => void;
  /** Settings, at the agents' hooks: the empty flock's next step. */
  setup?: () => void;
}

/** What the tab adds for itself: the Chat, with a question about a session (only with Zeca on). */
export interface FlockAsk {
  ask: (s: SessionView) => void;
}

type Detail = FlockPlace["detail"];

const key = sessionKey;
const waits = (s: SessionView) => s.status === "approval" || s.status === "question" || s.waiting === true;
/** What *Needs you* keeps: the island's own test. */
export { needsYou };

/** What the search reads: the project, its roost and branch, the agent and what it is doing now. */
/** What a session is called where there is room: what it is about, else its folder, else its agent. */
const named = (s: SessionView): string => s.named || s.title || sessionName(s);
const said = (s: SessionView) => [s.project, s.title, s.roost, s.branch, agentName(s), statusText(s), s.step].filter(Boolean).join(" ").toLowerCase();

const AGENT_COLOR: Record<AgentKind, string> = {
  claude: "var(--agent-claude)",
  codex: "var(--agent-codex)",
  opencode: "var(--agent-opencode)",
  qwen: "var(--agent-qwen)",
  copilot: "var(--agent-copilot)",
  other: "var(--agent-other)",
};
const colorOf = (agent: AgentKind) => AGENT_COLOR[agent] ?? AGENT_COLOR.other;
/** A session's color: its agent, or the other tool it is by name, as its bird's band. */
const sessionColor = (s: SessionView) => `var(--agent-${tintOf(s)}, var(--agent-other))`;
/** The plans whose usage windows the app reads. */
const PLAN_NAME: Partial<Record<AgentKind, string>> = { claude: "Claude", codex: "Codex" };

/** What the session has cost at API prices, once it is a cent or more (the island's chip). */
/** A session's local servers, each a button that opens it in the browser. One that does not
 *  open says why under the buttons: a server inside a WSL distro is reached from Windows only
 *  while WSL forwards its port, and the click finds that out before the browser would. */
function serversOf(s: SessionView, open: NonNullable<FlockActions["openServer"]>): HTMLElement {
  const why = el("p", { class: "note card-servers-note" });
  why.setAttribute("role", "status");
  why.hidden = true;
  const distro = machineLabel(s);
  return el("div", { class: "card-servers" },
    el("span", { class: "card-servers-label", text: s.servers.length === 1 ? t("Local server") : t("Local servers") }),
    ...s.servers.map((url, i) => {
      const b = fid(el("button", { class: "outline card-server", onclick: () => {
        why.hidden = true;
        void Promise.resolve(open(url, s)).then((said) => {
          why.textContent = said ?? "";
          why.hidden = !said;
        });
      } },
        el("span", { class: "card-server-url", text: url.replace(/^https?:\/\//, "") }), icon("openOut", 13, 2)), `act:server:${i}`);
      b.title = distro
        ? t("Open {url} in the browser. It runs in the WSL distro {name}: it opens when Windows can reach it at localhost.", { url, name: distro })
        : t("Open {url} in the browser", { url });
      b.setAttribute("aria-label", b.title);
      return b;
    }),
    why);
}

function costChip(s: SessionView): HTMLElement | null {
  if (s.cost_usd == null || s.cost_usd < 0.01) return null;
  const span = el("span", { class: "card-verb cost", text: `≈$${s.cost_usd < 100 ? s.cost_usd.toFixed(2) : Math.round(s.cost_usd)}` });
  span.title = t("What this session's tokens would cost at API prices. A subscription is not charged this.");
  return span;
}

const isHermes = (s: SessionView): boolean => s.agent === "other" && s.agent_name === "hermes";
const responseTime = (s: SessionView): boolean => s.metric_info?.time_kind === "model-response" || ["opencode","qwen","copilot"].includes(s.agent) || isHermes(s);

function runningTime(s: SessionView): string {
  if (s.elapsed_ms == null) return t("Not reported");
  const seconds = Math.floor(s.elapsed_ms / 1000);
  return seconds < 60 ? t("{n} s", { n: seconds }) : t("{n} min", { n: Math.floor(seconds / 60) });
}

function contextUsed(s: SessionView): string {
  if (s.context_percent != null) return `${Math.round(s.context_percent)}%`;
  return s.context_tokens == null ? t("Not reported") : t("{n} tokens", { n: s.context_tokens });
}

function sessionCost(s: SessionView): string {
  if (s.cost_usd == null) return s.cost_estimated ? t("Price unavailable") : t("Not reported");
  const value = s.cost_usd;
  return `≈$${value > 0 && value < 0.01 ? value < 0.0001 ? "<0.0001" : value.toFixed(4) : value.toFixed(2)}`;
}

function ageLabel(seconds: number | null | undefined): string {
  if (seconds == null) return t("Not received yet");
  return seconds < 60 ? t("{n} s ago", { n: Math.floor(seconds) }) : t("{n} min ago", { n: Math.floor(seconds / 60) });
}

function metricsHealth(s: SessionView): string {
  if (!isHermes(s) && !["claude", "codex", "opencode", "qwen", "copilot"].includes(s.agent) && !["kimi","droid","cursor","antigravity"].includes(s.agent_name ?? "")) return t("Metrics are not available for this agent yet.");
  if (s.cost_failed) return t("The local cost could not be read. Context and time retain their last reports.");
  if (s.metrics_failed) return t("Local session metrics could not be read. Check Settings → Agents.");
  // Asking in its terminal, it reports nothing new: that is no fault of its status line.
  const busy = !s.returned && (s.status === "working" || s.status === "thinking");
  if (s.agent === "claude" && busy && (s.metrics_checked_age_secs ?? s.event_age_secs ?? 0) > 30)
    return t("No recent metrics. Check the Claude status line in Settings → Agents.");
  if (!["hermes","cursor","antigravity"].includes(s.agent_name ?? "") && s.agent !== "claude" && (s.metrics_checked_age_secs ?? 0) > 15)
    return t("Metrics checks are delayed. The last readings are shown.");
  if (s.metrics_age_secs == null) return t("Waiting for the first metrics report.");
  return t("Metrics read {age}.", { age: ageLabel(s.metrics_age_secs) });
}

function metricSource(s: SessionView): string {
  if (isHermes(s)) return t("Hermes plugin and local cost database");
  if (s.agent_name === "kimi") return t("Local Kimi usage records");
  if (s.agent_name === "droid") return t("Local Droid session summary");
  if (s.agent_name === "cursor") return t("Cursor context before compaction");
  if (s.agent_name === "antigravity") return t("Antigravity CLI status line");
  switch (s.agent) {
    case "copilot": return t("Local Copilot shutdown ledger");
    case "claude": return t("Claude status line");
    case "codex": return t("Local Codex session log");
    case "opencode": return t("Local OpenCode database");
    case "qwen": return t("Local Qwen chat log");
    default: return t("Not reported");
  }
}

function integrationLimits(s: SessionView): string[] {
  const limits: string[] = [];
  if (s.agent === "opencode") limits.push(t("In OpenCode 2, answer questions in its terminal."));
  else if (s.agent !== "claude") limits.push(t("Answer questions in the agent's terminal."));
  limits.push(s.agent === "claude" || s.agent === "codex"
    ? t("Only turns started by Vults can be interrupted here.")
    : t("Stopping this agent from Flock is not supported yet."));
  if (s.agent === "qwen") limits.push(t("Qwen response time comes from its local usage ledger. API cost requires an unambiguous model price."));
  if (s.agent === "opencode") limits.push(t("Response time counts completed model responses, excluding gaps and tool execution."));
  if (s.agent === "copilot") limits.push(t("Copilot persists these totals at session shutdown. Premium requests are credits, not US dollars."));
  if (s.agent_name === "droid") limits.push(t("Droid reports cumulative tokens. Its summary does not report current context or execution time."));
  if (s.agent_name === "kimi") limits.push(t("Kimi usage covers the main agent wire records. Missing API duration stays unknown."));
  if (s.agent_name === "cursor") limits.push(t("Cursor reports context before compaction. These hooks do not provide session cost or execution time."));
  if (s.agent_name === "antigravity") limits.push(t("Antigravity metrics require its CLI status line. Desktop and IDE hooks alone do not report these numbers."));
  return limits;
}

const inStatus = (s: SessionView, status: FlockPlace["status"]) =>
  status === "failed" ? s.status === "failed" || s.attention === "failed"
    : status === "working" ? (s.status === "working" || s.status === "thinking") && !s.silent && !s.returned
    : status === "quiet" ? !!s.silent || ["idle", "finished", "ratelimited"].includes(s.status) : true;

const calmNow = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.body.classList.contains("still");

/** The card's tone, as the prototype tints it: waiting on you, asking, done, failed. */
function tone(s: SessionView): string {
  if (s.status === "failed") return "tone-fail";
  if (s.status === "question") return "tone-ask";
  if (waits(s) || s.attention === "needs-you") return "tone-warn";
  if (s.status === "finished") return "tone-ok";
  return "";
}

/** Narrowest column a 3x bird and its card fit in. */
const COLUMN_MIN = 96;
const BIRD_PX = BIRD_W * NEST_HABITAT_SCENE.vults.scale;

/** Marks a control so the keyboard focus comes back to it when the tab is drawn again. */
function fid<E extends HTMLElement>(e: E, id: string): E {
  e.dataset.fid = id;
  return e;
}

/** A diff's lines with their numbers in the new file (the old one for a removed line). */
function diffRows(d: Diff): HTMLElement[] {
  const row = (kind: string, n: number | null, text: string) =>
    el("div", { class: `diff-row ${kind}` }, el("span", { class: "ln", text: n === null ? "" : String(n) }), el("span", { text }));
  return d.files.flatMap((f) => [
    ...(d.files.length > 1 ? [row("hunk", null, f.path)] : []),
    ...f.hunks.flatMap((h) => {
      let oldLine = h.old_start;
      let newLine = h.new_start;
      return [
        row("hunk", null, `@@ −${h.old_start ?? "?"} +${h.new_start ?? "?"} @@`),
        ...h.lines.filter((line) => !line.startsWith("\\")).map((line) => {
          const mark = line[0];
          const kind = mark === "+" ? "plus" : mark === "-" ? "minus" : "";
          const n = kind === "minus" ? oldLine : newLine;
          if (kind !== "plus" && oldLine !== null) oldLine++;
          if (kind !== "minus" && newLine !== null) newLine++;
          return row(kind, n, line);
        }),
      ];
    }),
  ]);
}

/** `14:21`: a step's time of day, on the user's clock. */
function clock(unix: number): string {
  const d = new Date(unix * 1000);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function createFlock(on: FlockActions & FlockAsk): {
  element: HTMLElement;
  flush: () => Promise<void>;
  update: (v: ViewModel) => void;
  setZeca: (shown: boolean) => void;
  setActive: (shown: boolean) => void;
  /** Full shows the plans' usage under the details. */
  setFull: (full: boolean) => void;
  /** The plans' usage changed: Full's strip reads it again. */
  usageChanged: () => void;
  /** The keys the desktop bound for Allow and Deny, for the card's buttons. */
  setKeys: (keys: Record<string, string>) => void;
  /** Allow or Deny's key: answers the permission card on screen, if one is. */
  shortcut: (allow: boolean) => boolean;
} {
  const scene = new Scene(NEST_HABITAT_SCENE);
  // Opening the Nest finds the flock already perched; only a session that starts later flies in.
  scene.settle();
  // Here the flock stays on the wire all day: each bird reacts to the pointer and the keyboard as
  // its temper says, and a pointer resting on it pets it, as on the island.
  const touch = birdTouch(scene, PET_AFTER_MS);
  const badges = el("div", { class: "badges" });
  const sky = el("div", { class: "habitat-sky" }, scene.canvas, badges);
  const heading = el("strong");
  const roosts = el("div", { class: "roost-cards" });
  // The count by the heading: how many sessions, and how many work.
  const summary = el("span", { class: "habitat-summary" });
  const habitat = el(
    "section",
    { class: "flock-stage" },
    el("header", { class: "habitat-header" }, el("div", { class: "habitat-heading" }, el("span", { class: "legend-dot" }), heading), summary),
    sky,
  );
  const title = el("h2");
  const search = el("input", { class: "nest-search" });
  search.type = "search";
  search.maxLength = 4096;
  const needs = el("button", { class: "attention-filter" });
  const needsCount = el("span", { class: "attention-count" });
  needsCount.setAttribute("aria-hidden", "true");
  const clear = el("button", { class: "outline", onclick: () => {
    search.value = "";
    onlyNeeds = false;
    status = null;
    remember();
    relabel();
    draw();
    search.focus();
  } });
  clear.hidden = true;
  const filters = el("div", { class: "flock-filters" });
  const toolbar = el("div", { class: "flock-toolbar" }, title, el("div", { class: "app-search" }, search), filters, clear);
  // The line of waiting permissions (drawLane): answered requests leave it before the next view.
  const lane = el("section", { class: "waiting-lane" });
  lane.hidden = true;
  const laneTicked = new Set<string>(), laneSent = new Set<string>();
  // The request the line answers in its row in front (two or more waiting), and the line's order for J and K.
  let laneDecides: string | null = null, laneOrder: SessionView[] = [];
  let laneBatch = false;
  // The deadline (the core's expires_at, the same moment the island counts to) shows in the last
  // half minute; one timer moves every clock on the tab, without a redraw.
  const tick = () => {
    if (ticking !== null) return;
    ticking = setInterval(tickDeadlines, 1000);
    // A test run (Node) must not be held open by the clock.
    (ticking as unknown as { unref?: () => void }).unref?.();
  };
  const deadline = (expiresAt: number | null | undefined): HTMLElement | null => {
    if (typeof expiresAt !== "number") return null;
    const node = el("span", { class: "deadline" });
    node.dataset.expires = String(expiresAt);
    paintDeadline(node);
    tick();
    return node;
  };
  /** The same clock drawn on the bird's perch: a lit stretch of wire that shortens to nothing,
   *  amber then red as the island's words turn. Decoration: the words say it to a screen reader. */
  const perchClock = (expiresAt: number, destructive: boolean): HTMLElement => {
    const node = el("span", { class: `perch-clock${destructive ? " destructive" : ""}` }, el("i"));
    node.setAttribute("aria-hidden", "true");
    node.dataset.expires = String(expiresAt);
    paintPerch(node);
    tick();
    return node;
  };
  const paintPerch = (node: HTMLElement) => {
    const left = secondsLeft(Number(node.dataset.expires));
    (node.children[0] as HTMLElement).style.width = `${Math.min(100, (left * 1000 / REQUEST_MS) * 100).toFixed(1)}%`;
    node.classList.toggle("soon", left <= DEADLINE_SOON_S);
    node.classList.toggle("urgent", left <= DEADLINE_URGENT_S);
  };
  // Always there, quiet; amber in the last half minute, red in the last ten seconds.
  const paintDeadline = (node: HTMLElement) => paintClock(node, secondsLeft(Number(node.dataset.expires)));
  // Runs only while a clock is on the tab, and stops with the last one.
  let ticking: ReturnType<typeof setInterval> | null = null;
  const tickDeadlines = () => {
    const nodes = [...element.querySelectorAll<HTMLElement>(".deadline")], perches = [...element.querySelectorAll<HTMLElement>(".perch-clock")];
    for (const node of nodes) paintDeadline(node);
    for (const node of perches) paintPerch(node);
    if (!nodes.length && !perches.length && ticking !== null) { clearInterval(ticking); ticking = null; }
  };
  // A request nobody answered in time is the core's to remember (`SessionView.returned`) until the
  // session moves on, so a tab opened later says the same. A note dismissed here stays dismissed.
  const dismissed = new Set<string>();
  const returnedKey = (s: SessionView) => s.returned ? `${key(s)}:${s.returned.tool}:${s.returned.target}` : "";
  const stateText = (s: SessionView): string => statusText(s);
  const expiredBox = el("section", { class: "expired-notes" });
  expiredBox.hidden = true;
  const list = el("section", { class: "flock-list" }, toolbar, expiredBox, lane, roosts);
  const focusBlock = el("section", { class: "focus-block" });
  const detailTabs = el("nav", { class: "detail-tabs" });
  detailTabs.setAttribute("role", "tablist");
  const detailBody = el("div", { class: "detail-content" });
  detailBody.id = "nest-detail-panel";
  detailBody.setAttribute("role", "tabpanel");
  const details = el("section", { class: "details-pane" }, detailTabs, detailBody);
  const body = el("div", { class: "app-body" }, focusBlock, details);
  const usage = el("div", { class: "usage-card" });
  usage.hidden = true;
  const back = el("button", { class: "outline flock-back", text: t("Back to sessions"), onclick: () => {
    choosing = true; element.classList.add("choosing-session"); search.focus();
  } });
  // No session at all: say what brings a bird here and where to set it up, instead of an empty pane.
  const welcomeTitle = el("h3");
  const welcomeText = el("p");
  const welcomeSetup = on.setup ? el("button", { class: "primary", onclick: () => on.setup?.() }) : null;
  // The Nest lends Zeca's portrait to this perch while the flock is empty (render.ts, paintPortrait).
  const welcomePerch = el("span", { class: "perch flock-welcome-perch" });
  welcomePerch.setAttribute("aria-hidden", "true");
  const welcome = el("section", { class: "flock-welcome" }, welcomePerch, el("div", { class: "flock-welcome-text" }, welcomeTitle, welcomeText, welcomeSetup));
  welcome.hidden = true;
  const selected = el("section", { class: "flock-selected" }, back, body, welcome);
  const workspace = el("div", { class: "flock-workspace" }, list, selected);
  const element = el("div", { class: "nest-flock-tab" }, habitat, workspace, usage);

  // A right click on a bird or its card: the island's quick actions that work from here (ADR
  // 0006). None answers a card: the card itself does.
  const menu = el("div", { class: "nest-menu" });
  menu.setAttribute("role", "menu");
  menu.hidden = true;
  element.append(menu);
  /** Closes the menu; `back` returns the focus to the bird or card it came from (drawn anew since,
   *  so found again by its id). */
  const closeMenu = (back = true) => {
    if (menu.hidden) return;
    renaming = false;
    const wasIn = menu.contains(document.activeElement);
    menu.hidden = true;
    menu.replaceChildren();
    if (back && wasIn && opener) element.querySelector<HTMLElement>(`[data-fid="${CSS.escape(opener)}"]`)?.focus();
  };
  let opener: string | null = null;
  /** The menu holds a name being typed: a new view must not close it under the user. */
  let renaming = false;
  /** The menu becomes a field for the session's name: Enter saves, Escape leaves it as it was. */
  const renameIn = (s: SessionView) => {
    renaming = true;
    const field = document.createElement("input");
    field.type = "text";
    field.className = "menu-rename";
    field.maxLength = 60;
    field.value = s.named ?? "";
    field.placeholder = s.title || sessionName({ ...s, named: null });
    field.setAttribute("aria-label", t("Name this session"));
    const save = () => {
      const name = field.value;
      closeMenu();
      on.rename?.(s, name);
    };
    field.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); save(); }
      // The arrows move in the text here, not between items.
      else if (e.key !== "Escape") e.stopPropagation();
    });
    const done = el("button", { class: "menu-item", text: t("Save"), onclick: save });
    menu.replaceChildren(
      el("div", { class: "nest-menu-head", text: t("Name this session") }),
      field,
      el("p", { class: "menu-hint", text: t("Leave it empty to use the agent's name.") }),
      done,
    );
    field.focus();
    field.select();
  };
  const openMenu = (s: SessionView, at: HTMLElement, x: number, y: number) => {
    opener = at.dataset.fid ?? null;
    const item = (text: string, go: () => void) => {
      const b = el("button", {
        class: "menu-item",
        text,
        onclick: () => {
          closeMenu();
          go();
        },
      });
      b.setAttribute("role", "menuitem");
      return b;
    };
    const edit = lastDiff(s);
    const inFront = sameSession(view?.focus, s);
    // A card that waits keeps its session in front: only that one's Activity and diff can show.
    const waiting = view?.approval ?? null;
    const canFront = !waiting || askedBy(waiting, s);
    menu.replaceChildren(
      el("div", { class: "nest-menu-head", text: sessionName(s) }),
      ...[
        on.rename ? Object.assign(el("button", { class: "menu-item", text: t("Rename"), onclick: () => renameIn(s) }), { role: "menuitem" }) : null,
        s.raise === true ? item(t("Open terminal"), () => on.jump(s)) : null,
        // A distro's folder opens too: its bridge says how this computer names it.
        s.cwd ? item(t("Open folder"), () => on.openFolder(s)) : null,
        s.steps.length && canFront
          ? item(t("Activity"), () => {
              on.focus(s);
              detail = "activity";
              remember();
              draw();
            })
          : null,
        edit && canFront
          ? item(t("View the last diff"), () => {
              on.focus(s);
              showChange(s, edit.step);
            })
          : null,
        inFront ? item(t("Let the flock choose"), () => on.focus(null)) : item(t("Keep in front"), () => on.focus(s)),
        s.cwd ? (s.muted ? item(t("Unmute this project"), () => on.projectPref(s, "mute", false)) : item(t("Mute this project"), () => on.projectPref(s, "mute", true))) : null,
        s.cwd ? (s.pinned ? item(t("Unpin this project"), () => on.projectPref(s, "pin", false)) : item(t("Pin this project"), () => on.projectPref(s, "pin", true))) : null,
        s.cwd ? item(t("Hide this project"), () => on.projectPref(s, "hide", true)) : null,
      ].filter((b): b is HTMLButtonElement => b !== null),
    );
    menu.hidden = false;
    // Inside the tab, where the pointer was.
    const box = element.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x - box.left, box.width - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y - box.top, box.height - menu.offsetHeight - 8))}px`;
    menu.querySelector<HTMLElement>(".menu-item")?.focus();
  };
  const menuOn = (b: HTMLElement, s: SessionView) => {
    b.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openMenu(s, b, e.clientX, e.clientY);
    });
    // The keyboard's way to the same menu.
    b.addEventListener("keydown", (e) => {
      if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
      e.preventDefault();
      const r = b.getBoundingClientRect();
      openMenu(s, b, r.left + 8, r.bottom);
    });
  };
  document.addEventListener("pointerdown", (e) => {
    if (!menu.hidden && !menu.contains(e.target as Node)) closeMenu();
  });
  // Tabbing out of it closes it, as a click elsewhere does.
  menu.addEventListener("focusout", (e) => {
    // Rename replaces the menu's buttons with its field, and a removed button loses the focus:
    // that is not the user leaving. A click outside still closes it (pointerdown).
    if (renaming) return;
    if (!menu.contains(e.relatedTarget as Node | null)) closeMenu(false);
  });
  menu.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll<HTMLElement>(".menu-item")];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") closeMenu();
    else if (e.key === "ArrowDown") items[(at + 1) % items.length]?.focus();
    else if (e.key === "ArrowUp") items[(at - 1 + items.length) % items.length]?.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  let view: ViewModel | null = null;
  let keys: Record<string, string> = {};
  /** The permission whose buttons are on screen: the only one a key may answer. */
  let onScreen: string | null = null;
  /** A card answered once: a second click or key on it sends nothing. */
  let sent: string | null = null;
  /** Keep policy disclosure state on the request, independently of lane/card redraws. */
  let policyRequest: string | null = null;
  const policyOpen = new Set<string>();
  /** Reuse feedback nodes while session updates redraw the decision around them. */
  const copyButtons = new Map<string, { text: string; action: string; name: string; button: HTMLButtonElement }>();
  const copyButton = (text: string, className: string, name: string, id: string, action = t("Copy")) => {
    const kept = copyButtons.get(id);
    if (kept?.text === text && kept.action === action && kept.name === name) return kept.button;
    const button = fid(copyTextButton(text, className, name, action), id);
    copyButtons.set(id, { text, action, name, button });
    return button;
  };
  let onlyNeeds = false;
  let status: FlockPlace["status"] = null;
  let choosing = false;
  let zeca = true;
  let full = false;
  let detail: Detail = "session";
  let edited = false;
  let saved: Promise<void> = Promise.resolve();
  const remember = () => {
    edited = true;
    const front = view && frontOf(view);
    const change = shownDiff && front && shownDiff.owner === key(front)
      ? { owner: shownDiff.owner, step: shownDiff.step, focused: focusDiff }
      : restoredChange ?? null;
    const place = { query: search.value, onlyNeeds, status, detail, change };
    saved = saved.catch(() => {}).then(() => on.savePlace?.(place));
    void saved.catch(() => {});
  };
  /** The diff shown: whose step, and what came back (undefined while it loads). */
  let shownDiff: { owner: string; step: number; diff: Diff | null | undefined } | null = null;
  let focusDiff = false;
  let restoredChange: FlockPlace["change"] = null;
  let workspaceRead: { owner: string; cwd: string | null; data: Diff | null; loaded: boolean; pending: boolean; failed: boolean; why: string | null; file: string | null } | null = null;
  let workspaceTimer: number | undefined;
  let workspaceAbout = false;

  function armWorkspace(): void {
    if (!on.workspaceDiff || !active || document.hidden || detail !== "diff" || !view || !frontOf(view)) {
      window.clearTimeout(workspaceTimer); workspaceTimer = undefined; return;
    }
    if (workspaceTimer !== undefined) return;
    workspaceTimer = window.setTimeout(() => {
      workspaceTimer = undefined;
      const s = view && frontOf(view);
      if (s && active && !document.hidden && detail === "diff") { readWorkspace(s); draw(); }
    }, 4000);
  }

  function readWorkspace(s: SessionView): void {
    // Read where the folder is: a distro's by its own git, through its bridge.
    if (!on.workspaceDiff) return;
    if (!workspaceRead || workspaceRead.owner !== key(s) || workspaceRead.cwd !== s.cwd)
      workspaceRead = { owner: key(s), cwd: s.cwd, data: null, loaded: false, pending: false, failed: false, why: null, file: null };
    const reading = workspaceRead;
    if (reading.pending) return;
    reading.pending = true; reading.loaded = true;
    void Promise.resolve().then(() => on.workspaceDiff!(s)).then(data => {
      if (workspaceRead !== reading) return;
      reading.data = data; reading.failed = false; reading.why = null;
      if (!data.files.some(f => f.path === reading.file)) reading.file = data.files[0]?.path ?? null;
    }, (error) => { if (workspaceRead === reading) { reading.failed = true; reading.why = distroFailure(error); } }).finally(() => {
      if (workspaceRead !== reading) return;
      reading.pending = false;
      if (active) draw();
      armWorkspace();
    });
  }

  function workspaceChanges(s: SessionView): HTMLElement[] {
    if (!on.workspaceDiff || !active || document.hidden) return [];
    if (!workspaceRead || workspaceRead.owner !== key(s) || workspaceRead.cwd !== s.cwd || !workspaceRead.loaded) readWorkspace(s);
    const current = workspaceRead!;
    const refresh = fid(el("button", { class: "outline", text: current.pending ? t("Loading the changes…") : t("Refresh changes"), onclick: () => { readWorkspace(s); draw(); } }), "act:workspace-refresh");
    refresh.disabled = current.pending;
    const focus = fid(el("button", { class: "outline", text: focusDiff ? t("Back to the card") : t("Focus diff"), onclick: () => {
      if (!view || key(frontOf(view) ?? s) !== key(s) || waits(s) || view.approval || !current.data?.files.length) return;
      focusDiff = !focusDiff; draw();
    } }), "act:workspace-focus");
    focus.disabled = waits(s) || !!view?.approval || !current.data?.files.length;
    focus.setAttribute("aria-pressed", String(focusDiff));
    const about = el("details", {}, el("summary", { text: t("About these changes") }),
      el("p", { class: "detail-footnote", text: t("Current local files compared with HEAD, including command edits and pre-existing changes. This is not an attribution to one agent. Refreshes while this tab is open.") }));
    about.open = workspaceAbout;
    about.addEventListener("toggle", () => { workspaceAbout = about.open; });
    const out = [el("header", { class: "session-section-head workspace-head" }, el("h3", { text: t("Repository changes") }), refresh, focus),
      el("p", { class: "detail-footnote", text: t("Local changes against HEAD, including command edits.") }), about];
    // A distro that could not be asked says so itself; anything else is the folder's.
    if (current.failed) out.push(el("p", { class: "detail-footnote", text: current.why ?? t("Could not read repository changes. Check the session folder and try again.") }));
    const data = current.data;
    if (!data) return out;
    if (!data.files.length) out.push(el("p", { class: "detail-footnote", text: t("No local text changes found.") }));
    else {
      const pick = fid(el("select", { class: "form-select" }), "act:workspace-file");
      pick.setAttribute("aria-label", t("Changed file"));
      for (const file of data.files) {
        const option = el("option", { text: `${file.path} · +${file.added} −${file.removed}` });
        option.value = file.path; option.selected = file.path === current.file; pick.append(option);
      }
      pick.addEventListener("change", () => { current.file = pick.value; draw(); });
      const file = data.files.find(f => f.path === current.file) ?? data.files[0];
      out.push(pick, el("div", { class: "diff-caption", text: file.path }),
        el("div", { class: "diff-block" }, ...diffRows({ files: [file], cut: data.cut })));
    }
    if (data.cut) out.push(el("p", { class: "detail-footnote", text: t("This preview skips binary or large files and may be truncated.") }));
    return out;
  }

  /** Whose card is shown: Focus diff ends when another session comes in front. */
  let shownFront: string | null = null;
  /** The front session keeps edits to show: without them there is no diff to focus on. */
  let hasEdits = false;
  let columns = 0;
  let width = 0;

  /** Who is in front, as core says it for every surface: a waiting card's session, then the focus. */
  const frontOf = (v: ViewModel): SessionView | null => {
    const at = (r: ViewModel["front"]) => (r ? v.sessions.find((s) => sameSession(s, r)) : undefined);
    return at(v.front) ?? at(v.focus) ?? v.sessions[0] ?? null;
  };
  const visible = (v: ViewModel): SessionView[] => {
    const q = search.value.trim().toLowerCase();
    return v.sessions.filter((s) => (!onlyNeeds || needsYou(s)) && inStatus(s, status) && (!q || said(s).includes(q)));
  };

  /** Over each vult a button (its name and state on hover and for a screen reader; a click puts it
   *  in front) and its badge when its state asks for one. */
  const drawSky = () => {
    if (!view) return;
    const v = view;
    assignSpecies(v.sessions);
    scene.update(v.sessions, null);
    const front = frontOf(v);
    const byKey = new Map(v.sessions.map((s) => [key(s), s]));
    // Each badge sits by its bird's head, wherever the bird's species puts it.
    const heads = new Map(scene.anchors().map((a) => [a.key, a.y]));
    badges.replaceChildren(
      ...[...scene.slots()].sort((a, b) => a.x - b.x).flatMap((slot) => {
        const s = byKey.get(slot.key);
        if (!s) return [];
        // A destructive request and one that went back to its terminal each have their own mark.
        const ask = (v.waiting ?? []).find(w => askedBy(w, s)) ?? (v.approval && askedBy(v.approval, s) ? v.approval : null);
        const destructive = ask?.why === "destructive" && !ask.questions.length;
        const returned = !!s.returned;
        const label = [sessionName(s), agentName(s), machineLabel(s), stateText(s), destructive ? t("Destructive: no policy ever allows it") : null].filter(Boolean).join(" · ");
        const b = fid(el("button", { class: `habitat-bird${front && key(front) === slot.key ? " front" : ""}`, onclick: () => s.specialist && on.openSpecialist ? on.openSpecialist(s) : on.focus(s) }), `bird:${slot.key}`);
        menuOn(b, s);
        touch.wire(b, slot.key);
        b.style.left = `${slot.x - 4}px`;
        b.style.width = `${slot.width + 8}px`;
        b.title = label;
        b.append(el("span", { class: "bird-name", text: sessionName(s) }));
        b.setAttribute("aria-label", label);
        b.setAttribute("aria-pressed", String(!!front && key(front) === slot.key));
        const kind = badgeOf(s);
        const badge = kind ? el("span", { class: `badge ${kind}${destructive ? " destructive" : ""}` }, returned ? icon("terminal", 10, 2.4) : null) : null;
        if (badge) {
          badge.style.left = `${slot.x + slot.width - 8}px`;
          badge.style.top = `${Math.max(4, (heads.get(slot.key) ?? 40) - 36)}px`;
        }
        const perch = ask && typeof ask.expires_at === "number" ? perchClock(ask.expires_at, destructive) : null;
        if (perch) {
          perch.style.left = `${slot.x - 6}px`;
          perch.style.width = `${slot.width + 12}px`;
          perch.style.top = `${NEST_HABITAT_WIRE - 1}px`;
        }
        return [b, ...(badge ? [badge] : []), ...(perch ? [perch] : [])];
      }),
      ...(columns > 0 && v.sessions.length > columns
        ? [el("span", { class: `habitat-more${v.sessions.slice(columns).some(needsYou) ? " needs" : ""}`, text: `+${v.sessions.length - columns}` })]
        : []),
    );
  };

  /** One column per bird the pane has room for, up to the habitat's eight; a bird over each card. */
  const layout = () => {
    const w = Math.round(sky.clientWidth);
    if (!w || !view) return;
    const cols = Math.max(1, Math.min(view.sessions.length || 1, 8, Math.floor(w / COLUMN_MIN)));
    if (w === width && cols === columns) return;
    width = w;
    columns = cols;
    const col = w / cols;
    scene.resize(w, cols, (slot) => ({ x: Math.max(0, Math.round(col * slot + (col - BIRD_PX) / 2)), wire: NEST_HABITAT_WIRE }));
    drawSky();
  };
  new ResizeObserver(() => layout()).observe(sky);

  /** The prototype's "!" by a name: seen, not read twice (the state under it says it). */
  const marker = (needs: boolean) => {
    const m = el("span", { class: "marker", text: needs ? "!" : "" });
    m.setAttribute("aria-hidden", "true");
    return m;
  };
  /** Where the session runs, when it is not this computer: the distro's name, its sentence on hover. */
  const machineChip = (s: SessionView): HTMLElement | null => {
    const name = machineLabel(s);
    if (name === null) return null;
    const chip = el("span", { class: "ed-chip machine", text: name });
    chip.title = machineSentence(s)!;
    return chip;
  };
  const roost = (s: SessionView, front: boolean) => {
    const b = fid(el("button", { class: "roost-card", onclick: () => {
      choosing = false; element.classList.remove("choosing-session"); back.focus(); on.focus(s);
    } }), `roost:${key(s)}`);
    menuOn(b, s);
    b.style.setProperty("--bird-color", sessionColor(s));
    b.setAttribute("aria-pressed", String(front));
    b.title = [sessionName(s), s.title, s.branch, agentName(s), machineSentence(s), stateText(s)].filter(Boolean).join(" · ");
    // Two lines: the name and its state, then what it has done. What the agent did not report is
    // left out, not printed as "Not reported".
    const done = s.step_count === 0 && s.elapsed_ms == null && s.context_percent == null && s.context_tokens == null
      ? t("{agent} · no metrics yet", { agent: agentName(s) })
      : [s.elapsed_ms == null
          ? t("{agent} · Step {step}", { agent: agentName(s), step: s.step_count })
          : t("{agent} · Step {step} · {time}", { agent: agentName(s), step: s.step_count, time: runningTime(s) }),
        s.context_percent == null && s.context_tokens == null ? null
          : s.context_percent == null ? contextUsed(s) : t("Context used: {percent}%", { percent: Math.round(s.context_percent) })]
        .filter(Boolean).join(" · ");
    b.append(
      el("div", { class: "roost-label" }, el("strong", { text: named(s) }), machineChip(s), el("span", { class: `roost-sub ${tone(s)}`, text: stateText(s) }), marker(needsYou(s))),
      el("div", { class: "roost-agent", text: (s.named || s.title) && s.project ? `${s.project} · ${done}` : done }),
    );
    const meter = contextMeter(s);
    if (meter) b.append(meter);
    return b;
  };

  /** A finished step's +N −M: the Changes tab, on that step. */
  const showChange = (s: SessionView, step: number) => {
    detail = "diff";
    load(s, step);
    remember();
    draw();
  };

  /** The prototype's ticker: the step just done (a check), the one under way (a chevron), with its
   *  +N −M when it is a finished edit. */
  const tickerOf = (s: SessionView): HTMLElement | null => {
    const steps = tickerSteps(s);
    if (!steps.length || s.status !== "working") return null;
    const row = (step: (typeof steps)[number], now: boolean) => {
      const p = el("p", { class: `card-tick${now ? " now" : ""}` }, icon(now ? "chevron" : "check", 12, 2), el("span", { text: step.text }));
      const d = step.diff;
      if (d) p.append(fid(el("button", { class: "diffbtn", text: `+${d.added} −${d.removed}`, onclick: () => showChange(s, d.step) }), `act:tick-diff:${d.step}`));
      return p;
    };
    const last = steps[steps.length - 1];
    const before = steps.length > 1 ? steps[steps.length - 2] : null;
    return el("div", { class: "card-ticker" }, before ? row(before, false) : null, row(last, true));
  };

  /** A quiet bird: how long, and the user's three answers (as on the island). */
  const silenceOf = (s: SessionView): HTMLElement | null => {
    if (s.status !== "working" || !s.silent) return null;
    const small = (text: string, hush: Hush, title: string) => {
      const b = fid(el("button", { class: "hush", text, onclick: () => on.hush(s, hush) }), `act:${hush}`);
      b.title = title;
      return b;
    };
    return el(
      "div",
      { class: `silence ${s.silent}` },
      el("span", { class: "silence-text", text: s.silent === "loud" ? t("No news for 15 minutes.") : t("No news for 5 minutes.") }),
      small(t("Snooze"), "snooze", t("Hide this flag for 15 minutes")),
      small(t("Keep going"), "keep-going", t("It is fine: no flag for the next 30 minutes")),
      small(t("Dismiss"), "dismiss", t("No flag again until its next prompt")),
    );
  };

  /** Under a card that does not wait: every file the session changed, summed. */
  const changedOf = (s: SessionView): HTMLElement | null => {
    const files = s.touched ?? [];
    if (!files.length) return null;
    const added = files.reduce((n, f) => n + f.added, 0), removed = files.reduce((n, f) => n + f.removed, 0);
    const last = s.changes?.at(-1);
    return fid(
      el(
        "button",
        {
          class: "compact-detail",
          onclick: () => {
            if (last) return showChange(s, last.step);
            detail = "diff";
            remember();
            draw();
          },
        },
        el("span", {}, el("span", { class: "added", text: `+${added}` }), document.createTextNode(" "), el("span", { class: "removed", text: `−${removed}` })),
        el("span", { text: files.length === 1 ? t("1 file") : t("{n} files", { n: files.length }) }),
      ),
      "act:changes",
    );
  };

  /** Every file the session changed, the latest first; one whose diff is still kept opens it. */
  const touchedList = (s: SessionView, files: TouchedView[], limit = files.length, titled = true): HTMLElement => {
    const rows = [...files].reverse().slice(0, limit).map((f) => {
      // A file only the folder's look saw has no lines to count: a command wrote it.
      const counts = f.outside
        ? el("span", { class: "touched-counts outside", text: t("by a command") })
        : el(
            "span",
            { class: "touched-counts" },
            el("span", { class: "added", text: `+${f.added}` }),
            document.createTextNode(" "),
            el("span", { class: "removed", text: `−${f.removed}` }),
          );
      const path = el("span", { class: "touched-path", text: f.path });
      const step = f.step;
      const row = step == null
        ? el("div", { class: "touched-row" }, path, counts)
        : fid(el("button", { class: "touched-row", onclick: () => showChange(s, step) }, path, counts), `act:touched:${f.path}`);
      row.title = f.outside
        ? t("Changed in its folder during a turn, not in an edit the agent reported")
        : f.edits === 1 ? t("1 edit") : t("{n} edits", { n: f.edits });
      if (step != null && shownDiff?.owner === key(s) && shownDiff.step === step) row.setAttribute("aria-current", "true");
      return row;
    });
    return el(
      "section",
      { class: "touched" },
      titled ? el("h3", { class: "touched-head", text: t("Files changed in this session ({n})", { n: files.length }) }) : null,
      ...rows,
    );
  };

  /** The question card's answers; the Nest has no keyboard to hold and nothing to measure. */
  function skipCard(request: string): void {
    onScreen = null;
    sent = request;
    asked = null;
    on.skip(request);
  }

  const questionActions = {
    skip: skipCard,
    review: (s: SessionView) => on.focus(s),
    keys: {},
    decide: () => {},
    decideAlways: () => {},
    decidePlan: () => {},
    revisePlan: () => {},
    answer: (request: string, answers: Answer[]) => on.answer(request, answers),
    release: (request: string) => on.release(request),
    keyboard: () => {},
    relayout: () => {},
    jump: () => {},
    dismiss: () => {},
    hush: () => {},
    openChat: () => {},
  };

  /** The question on screen, kept across views: drawn anew, its *Other…* field would lose what is
   *  being typed and take the keyboard back on every view. */
  let asked: { request: string; node: HTMLElement } | null = null;
  const questionNode = (s: SessionView, question: NonNullable<ViewModel["approval"]>): HTMLElement => {
    if (asked?.request !== question.request)
      asked = { request: question.request, node: el("div", { class: "nest-question" }, ...questionBody(s, question, questionActions)) };
    const skip = asked.node.querySelector<HTMLElement>(".card-skip");
    if (skip) skip.dataset.fid = "act:skip";
    return asked.node;
  };

  /** Deny, Allow and Always on the permission in front, as the island draws them (ADR 0002:
   *  destructive makes Deny the bright one and offers no Always). */
  const permissionActions = (s: SessionView, ask: NonNullable<ViewModel["approval"]>, at = "act"): HTMLElement => {
    onScreen = ask.request;
    const answer = (d: "allow" | "deny" | "always" | "plan") => () => {
      if (sent === ask.request) return;
      sent = ask.request;
      if (d === "plan") on.decidePlan(ask.request);
      else if (d === "always") on.decideAlways(ask.request);
      else on.decide(ask.request, d);
    };
    const kbd = (k: string | undefined) => (k ? el("span", { class: "kbd", text: k }) : null);
    const destructive = ask.why === "destructive";
    if (policyRequest !== ask.request) { policyRequest = ask.request; policyOpen.clear(); }
    let always: HTMLDetailsElement | null = null;
    if (approvalRuleFolder(s, ask) && !ask.cut && !destructive) {
      const summary = fid(el("summary", { text: t("Always allow…") }), `${at}:always-options`);
      always = el("details", { class: "decision-policy" }, summary,
        el("div", { class: "decision-policy-body" },
          el("p", { text: t("Allow this exact {tool} call in {project} from now on, without asking", { tool: ask.tool, project: approvalFolder(s, ask) || t("this folder") }) }),
          fid(el("button", { class: "outline", text: t("Always allow"), onclick: answer("always") }), `${at}:always`)));
      always.open = policyOpen.has(at);
      always.addEventListener("toggle", () => {
        if (always?.isConnected && policyRequest === ask.request) {
          if (always.open) policyOpen.add(at); else policyOpen.delete(at);
        }
      });
    }
    // In a short window the reason and folder ride in the fixed bar, so the scope is in view with Deny and
    // Allow; elsewhere these copies are display:none and the card's own lines are the ones read.
    const folder = approvalFolder(s, ask);
    const scope = folder ? Object.assign(el("span", { class: "decision-scope", text: t("Working folder: {path}", { path: shortPath(folder) }) }), { title: folder }) : null;
    const why = destructive ? el("span", { class: "decision-why" }, icon("warning", 13, 2), el("span", { text: t("Destructive: no policy ever allows it") })) : null;
    return el(
      "div",
      { class: "app-card-actions decision-actions" },
      why,
      scope,
      fid(el("button", { class: destructive ? "primary" : "outline", onclick: answer("deny") }, el("span", { text: t("Deny") }), kbd(keys.deny)), `${at}:deny`),
      fid(el("button", { class: destructive ? "outline danger allow-by-click" : "primary", onclick: answer("allow") }, el("span", { text: t("Allow") }), destructive ? clickOnly() : kbd(keys.allow)), `${at}:allow`),
      isPlan(s, ask)
        ? fid(Object.assign(el("button", { class: "outline", onclick: answer("plan") }, el("span", { text: t("Allow and accept edits") })), { title: t("Allow the plan, and this session edits files without asking until it ends, as Claude Code's own terminal offers. Its commands still come as cards.") }), `${at}:plan`)
        : null,
      always,
    );
  };

  /** What a permission asks and its answers, the same in the card and in the line's row in front
   *  (DESIGN.md: the command, folder and scope before the answer). */
  const decision = (s: SessionView, permission: ApprovalView, at: string): (HTMLElement | null)[] => {
    const command = permission.full ? `${permission.tool} · ${permission.full}` : permission.target;
    const folder = approvalFolder(s, permission);
    return [
      el("div", { class: "command" },
        el("code", { text: command }),
        copyButton(command, "outline", t("Copy command"), `${at}:copy`)),
      permission.why
        ? el("p", { class: `ask-why ${permission.why}` },
            permission.why === "destructive" ? icon("warning", 13, 2) : null,
            el("span", { text: permission.why === "destructive" ? t("Destructive: no policy ever allows it") : t("Your policy asks first for this") }))
        : null,
      Object.assign(el("p", { class: "rule-scope", text: t("Working folder: {path}", { path: folder ? shortPath(folder) : t("Not reported") }) }), { title: folder ?? "" }),
      // Where the command will run, when it is not this computer.
      machineSentence(permission) ? el("p", { class: "rule-scope ask-machine", text: machineSentence(permission)! }) : null,
      ...riskLines(permission, "p"),
      permissionActions(s, permission, at),
    ];
  };

  /** A request nobody answered in time stays on its session's card until the next step: what the
   *  terminal now asks, and where that terminal is when Vults cannot bring it up. */
  const returnedRequest = (s: SessionView): HTMLElement | null => {
    const ask = s.returned;
    if (!ask) return null;
    const command = ask.full ? `${ask.tool} · ${ask.full}` : ask.target;
    const folder = ask.cwd ?? s.cwd;
    return el(
      "section",
      { class: "returned-request" },
      el("h4", { text: ask.question ? t("Question that went back to the terminal") : t("Request that went back to the terminal") }),
      ask.question ? null : el("div", { class: "command" },
        el("code", { text: command }),
        copyButton(command, "outline", t("Copy command"), "act:returned-copy")),
      el("p", { class: "rule-scope" },
        el("span", { text: s.raise === true
          ? t("Answer it in its terminal.")
          : t("Answer it in the terminal where {agent} runs, in {path}.", { agent: agentName(s), path: folder || t("its folder") }) }),
        s.raise !== true && folder
          ? copyButton(folder, "ghost returned-folder", t("Copy folder"), "act:returned-folder", t("Copy folder"))
          : null),
    );
  };

  /** The session in front: its state, what it is doing or asks, and what can be done from here. */
  const card = (v: ViewModel, s: SessionView) => {
    const ask = v.approval && askedBy(v.approval, s) ? v.approval : null;
    // A finished or failed turn says how it ended (its last reply, its error), as the island does.
    const ended = s.status === "finished" || s.status === "failed";
    const ticker = ask || detail === "session" ? null : tickerOf(s);
    const words = s.skipped || (detail === "session" && !ask && !ended) ? null : ask?.description ?? (ended ? s.note : null) ?? (ticker ? null : (s.step ?? statusText(s)));
    const question = ask && ask.questions.length ? ask : null;
    const permission = ask && !question ? ask : null;
    // With two or more waiting, the line answers the one in front; on a narrow window, where the
    // line is out of sight beside the card, the card keeps it (CSS shows one of the two).
    const laneOwns = !!permission && laneDecides === permission.request;
    const tag = el("span", { class: "agent-tag" }, el("span", { class: "agent-dot" }), el("span", { text: agentName(s) }));
    tag.style.color = sessionColor(s);
    tag.title = agentName(s);
    return el(
      "div",
      { class: `app-card ${tone(s)}` },
      el("h3", { class: "card-name", text: named(s) }),
      el(
        "div",
        { class: "app-card-head" },
        tag,
        s.editor ? el("span", { class: "ed-chip", text: s.editor }) : null,
        machineChip(s),
        el("span", { class: "card-verb card-state", text: stateText(s) }),
        // Working: its subagents, steps so far and cost at API prices, as the prototype's head says.
        s.status === "working" && s.subagents > 0
          ? (() => {
              const chip = el("span", { class: "card-verb", text: s.subagents === 1 ? t("+1 subagent") : t("+{n} subagents", { n: s.subagents }) });
              // What each one does now, on hover and for screen readers.
              const doing = s.delegates ?? [];
              if (doing.length) {
                chip.title = doing.join(" · ");
                chip.setAttribute("aria-label", `${chip.textContent}: ${doing.join(", ")}`);
              }
              return chip;
            })()
          : null,
        s.status === "working" && s.step_count > 0
          ? el("span", { class: "card-verb", text: s.step_count === 1 ? t("1 step") : t("{n} steps", { n: s.step_count }) })
          : null,
        detail === "session" ? null : costChip(s),
        // How many wait is the queue's to say (it shows from two on), not each card's.
        ask ? el("div", { class: `card-side${laneOwns ? " lane-owned" : ""}` },
          question ? null : deadline(ask.expires_at),
          question ? null : fid(laterButton(ask.request, skipCard), "act:skip")) : null,
      ),
      question ? null : words ? el("p", { class: "card-words", text: words }) : null,
      ticker,
      // Local servers its output named: each opens in the browser, the latest first.
      s.servers?.length && on.openServer ? serversOf(s, on.openServer) : null,
      silenceOf(s),
      laneOwns ? el("p", { class: "rule-scope lane-pointer", text: t("Answer it in Waiting for you, beside this card.") }) : null,
      permission ? el("div", { class: `decision-block${laneOwns ? " lane-owned" : ""}` }, ...decision(s, permission, "act")) : null,
      question ? questionNode(s, question) : null,
      ask ? null : returnedRequest(s),
      el(
        "div",
        { class: "app-card-actions" },
        s.raise === true ? fid(el("button", { class: "outline", text: t("Open terminal"), onclick: () => on.jump(s) }), "act:jump") : null,
        // While a decision waits the card offers only its answers; asking Zeca stays in the Zeca tab.
        zeca && !permission && !question ? fid(el("button", { class: "outline", text: t("Ask Zeca"), onclick: () => on.ask(s) }), "act:ask") : null,
      ),
      // No card for it: it asks in its terminal (its card expired or went there, or it has none).
      s.skipped && s.waiting ? el("div", { class: "skipped-card" },
        el("p", { class: "rule-scope", text: t("Skipped for now. The request still waits for your answer.") }),
        fid(el("button", { class: "outline", text: t("Show the card"), onclick: () => on.focus(s) }), "act:unskip"))
        : waits(s) && !ask ? el("p", { class: "rule-scope", text: t("Needs you: it asks in its terminal.") }) : null,
      waits(s) || detail === "session" ? null : changedOf(s),
    );
  };

  /** Loads one step's diff; the tab draws again when it comes, if it is still the one shown. */
  const load = (s: SessionView, step: number) => {
    const asked: { owner: string; step: number; diff: Diff | null | undefined } = { owner: key(s), step, diff: undefined };
    shownDiff = asked;
    const done = (d: Diff | null) => {
      asked.diff = d;
      if (shownDiff === asked) {
        if (!d) focusDiff = false;
        draw();
      }
    };
    void on.diff(s, step).then(done, () => done(null));
  };

  /** Changes: the session's kept edits, one at a time, over every file it changed. */
  const changes = (s: SessionView): HTMLElement[] => {
    const local = workspaceChanges(s);
    const edits = (s.changes ?? []).map((c) => ({ text: c.text, diff: c }));
    const files = s.touched ?? [];
    const localEdits = workspaceRead?.owner === key(s) && !!workspaceRead.data?.files.length;
    hasEdits = edits.length > 0 || localEdits;
    if (!edits.length) {
      shownDiff = null;
      restoredChange = null;
      if (!localEdits) focusDiff = false;
      return [
        ...local,
        !on.workspaceDiff ? el("p", { class: "detail-footnote", text: t("No changes kept for this session yet.") }) : null,
        files.length ? touchedList(s, files) : null,
      ].filter((e): e is HTMLElement => e !== null);
    }
    if (restoredChange) {
      const change = restoredChange;
      restoredChange = null;
      if (change.owner === key(s) && edits.some(e => e.diff.step === change.step)) {
        focusDiff = change.focused && !waits(s) && !view?.approval;
        load(s, change.step);
      }
    }
    if (!shownDiff || shownDiff.owner !== key(s) || !edits.some((e) => e.diff.step === shownDiff!.step)) {
      focusDiff = false;
      load(s, edits[edits.length - 1].diff.step);
    }
    const now = shownDiff!;
    const pick = fid(el("select", { class: "form-select" }), "act:diff-pick");
    pick.setAttribute("aria-label", t("The change shown"));
    for (const e of edits) {
      const o = el("option", { text: `${e.text} · +${e.diff.added} −${e.diff.removed}` });
      o.value = String(e.diff.step);
      o.selected = e.diff.step === now.step;
      pick.append(o);
    }
    pick.addEventListener("change", () => {
      load(s, Number(pick.value));
      remember();
      draw();
    });
    const focusButton = fid(
      el("button", {
        class: "outline",
        text: focusDiff ? t("Back to the card") : t("Focus diff"),
        onclick: () => {
          const front = view && frontOf(view);
          if (!front || key(front) !== key(s) || waits(front) || view?.approval || shownDiff?.diff === null) return;
          focusDiff = !focusDiff;
          remember();
          draw();
        },
      }),
      "act:focus-diff",
    );
    focusButton.setAttribute("aria-pressed", String(focusDiff));
    focusButton.disabled = waits(s) || !!view?.approval || now.diff === null;
    const sum = edits.find((e) => e.diff.step === now.step)!.diff;
    const d = now.diff;
    const where = d && d.files.length === 1 ? d.files[0].path : t("{n} files", { n: sum.files });
    const out: HTMLElement[] = [
      ...local,
      ...(on.workspaceDiff ? [el("h3", { text: t("Agent-reported edits") })] : []),
      el("div", { class: "diff-toolbar" }, pick, focusButton),
      el("div", { class: "diff-caption" }, el("span", { text: t("Modified · +{added} −{removed}", { added: sum.added, removed: sum.removed }) }), el("span", { text: where })),
      d === undefined
        ? el("p", { class: "detail-footnote", text: t("Loading the changes…") })
        : d === null
          ? el("p", { class: "detail-footnote", text: t("This change is no longer kept: the session has moved on.") })
          : el("div", { class: "diff-block" }, ...diffRows(d)),
    ];
    if (d?.cut) out.push(el("p", { class: "detail-footnote", text: t("Only the start of this change: the rest was too long to keep.") }));
    if (files.length) out.push(touchedList(s, files));
    return out;
  };

  const activity = (s: SessionView): HTMLElement[] => {
    const steps = tickerSteps(s);
    if (!steps.length) return [el("p", { class: "detail-footnote", text: t("No steps yet.") })];
    const first = s.step_count - s.steps.length + 1;
    const latest = steps.at(-1)?.n;
    return steps
      .slice(-8)
      .reverse()
      .map((step) => {
        // The wall-clock time it started, as the prototype writes it (14:21); its number before
        // the app said the time.
        const at = s.step_at?.[step.n - first] ?? null;
        const time = el("time", { text: at === null ? `#${step.n}` : clock(at) });
        if (at !== null) {
          time.dateTime = new Date(at * 1000).toISOString();
          time.title = `#${step.n}`;
        }
        // Its mark: what it changed, else the latest while the session is still at it (working, or
        // waiting on a card), else done.
        const busy = s.status === "working" || s.status === "approval" || s.status === "question";
        // Its change, else whether it still runs or is done, as an icon with words for a reader.
        const mark = step.diff ? el("span", { text: `+${step.diff.added}` })
          : (() => { const running = step.n === latest && busy; const m = icon(running ? "chevron" : "check", 13, 2); m.setAttribute("role", "img"); m.setAttribute("aria-label", running ? t("Running") : t("Done")); return m; })();
        return el("div", { class: "activity-row" }, time, el("div", {}, el("strong", { text: step.text })), mark);
      });
  };

  const context = (s: SessionView): HTMLElement[] => {
    const entry = AGENTS.find(a => a.id === (s.agent === "other" ? s.agent_name : s.agent));
    const rows: [string, string | null | undefined][] = [
      [t("Project"), s.project],
      [t("Repository"), s.roost],
      [t("Branch"), s.branch],
      [t("Folder"), s.cwd],
      [t("Agent"), agentName(s)],
      [t("Model"), s.metric_info?.model],
      [t("Provider"), s.metric_info?.provider],
      [t("Pricing provider"), s.metric_info?.price_provider],
      [t("Editor"), s.editor],
      [t("Machine"), machineSentence(s)],
      [t("Status"), stateText(s)],
      [t("Cost so far"), sessionCost(s)],
      [responseTime(s) ? t("Model response time") : t("Running time"), runningTime(s)],
      [t("Cost source"), s.metric_info?.cost_source === "catalog" ? t("API price estimate") : s.metric_info?.cost_source === "agent-estimate" ? t("Estimated by agent") : s.metric_info?.cost_source === "agent" ? t("Reported by agent") : null],
      [t("Price catalog"), s.cost_estimated ? "models.dev" : null],
      [t("Prices checked"), s.price_checked_at == null ? null : new Date(s.price_checked_at * 1000).toLocaleString(locale())],
      [t("Context used"), contextUsed(s)],
      [t("Context tokens"), s.context_tokens == null ? null : String(s.context_tokens)],
      [t("Session input tokens"), s.metric_info?.input_tokens == null ? null : s.metric_info.input_tokens.toLocaleString(locale())],
      [t("Session output tokens"), s.metric_info?.output_tokens == null ? null : s.metric_info.output_tokens.toLocaleString(locale())],
      [t("Session cached tokens"), s.metric_info?.cached_tokens == null ? null : s.metric_info.cached_tokens.toLocaleString(locale())],
      [t("Session cache write tokens"), s.metric_info?.cache_write_tokens == null ? null : s.metric_info.cache_write_tokens.toLocaleString(locale())],
      [t("Premium requests"), s.metric_info?.premium_requests == null ? null : s.metric_info.premium_requests.toLocaleString(locale())],
      [t("Service credits"), s.metric_info?.service_credits == null ? null : s.metric_info.service_credits.toLocaleString(locale())],
      [t("Cost last read"), ageLabel(s.cost_age_secs)],
      [t("Time last read"), ageLabel(s.elapsed_age_secs)],
      [t("Context last read"), ageLabel(s.context_age_secs)],
      [t("Integration status"), metricsHealth(s)],
      [t("Last agent event"), ageLabel(s.event_age_secs)],
      [t("Last metrics read"), ageLabel(s.metrics_age_secs)],
      [t("Last metrics check"), ageLabel(s.metrics_checked_age_secs)],
      [t("Metrics source"), metricSource(s)],
      [t("Watch sessions"), entry ? (entry.watch ? t("Yes") : t("Not supported here")) : t("External integration")],
      [t("Answer permissions"), entry?.answer ? t("A card on the island") : t("Its own terminal")],
      [t("Start from Vults"), entry?.drive === "available" ? t("Yes") : entry?.drive === "planned" ? t("Planned; not enabled here") : t("Not supported here")],
    ];
    return [el("dl", { class: "context-dl" }, ...rows.flatMap(([k, v]) => (v ? [el("dt", { text: k }), el("dd", { text: v })] : []))),
      ...integrationLimits(s).map(text => el("p", { class: "detail-footnote", text }))];
  };

  function contextMeter(s: SessionView): HTMLElement | null {
    if (s.context_percent == null) return null;
    const meter = el("meter", { class: "session-context-meter" });
    meter.setAttribute("min", "0"); meter.setAttribute("max", "100");
    meter.setAttribute("value", String(s.context_percent));
    meter.setAttribute("aria-label", t("Context used: {percent}%", { percent: Math.round(s.context_percent) }));
    return meter;
  }

  const overview = (s: SessionView): HTMLElement[] => {
    const go = (id: Detail) => { detail = id; remember(); draw(); };
    const metric = (label: string, value: string, extra: HTMLElement | null = null) =>
      el("div", { class: "session-metric" }, el("dt", { text: label }), el("dd", { class: value === t("Not reported") || value === t("Price unavailable") ? "unknown" : "", text: value }), extra);
    const metrics = el("dl", { class: "session-metrics" },
      metric(responseTime(s) ? t("Model response time") : t("Running time"), runningTime(s)),
      metric(t("Cost so far"), sessionCost(s)),
      metric(t("Context used"), contextUsed(s), contextMeter(s)));
    metrics.title = isHermes(s)
      ? t("Hermes time counts completed API calls observed since its plugin loaded. Context is its latest report; cost comes from the local session database.")
      : s.agent === "codex"
      ? t("Codex time adds reported turn durations and the active turn. Cost is an estimate at current standard API prices, not a subscription charge.")
      : s.cost_estimated
      ? t("Cost is an estimate from reported tokens and current API prices. Missing model or provider prices remain unavailable.")
      : t("The CLI's last reported metrics. Cost is estimated at API prices; a subscription is not charged this.");
    if (s.price_checked_at != null) metrics.title += ` ${t("Prices checked: {time}", { time: new Date(s.price_checked_at * 1000).toLocaleString(locale()) })}`;
    const allSteps = fid(el("button", { class: "outline", text: t("All steps"), onclick: () => go("activity") }), "act:all-steps");
    const recent = el("section", { class: "session-recent" },
      el("header", { class: "session-section-head" }, el("h3", { text: t("Recent steps") }), allSteps), ...activity(s).slice(0, 4));
    const files = s.touched ?? [];
    const changes = el("section", { class: "session-files" },
      // One title for the section: it carries the count the list would repeat under it.
      el("header", { class: "session-section-head" }, el("h3", { text: files.length ? t("Files changed in this session ({n})", { n: files.length }) : t("Changed files") }),
        fid(el("button", { class: "outline", text: t("See the changes"), onclick: () => go("diff") }), "act:overview-changes")),
      files.length ? touchedList(s, files, 4, false) : el("p", { class: "detail-footnote", text: t("No changes kept for this session yet.") }));
    const health = el("p", { class: "detail-footnote", text: metricsHealth(s) });
    const consumption: HTMLElement[] = [];
    const info = s.metric_info;
    if (info && [info.input_tokens, info.output_tokens, info.cached_tokens].some(n => n != null)) {
      const amount = (n: number | null | undefined) => n == null ? t("Not reported") : n.toLocaleString(locale());
      const totals = el("dl", { class: "session-metrics session-consumption" },
        metric(t("Session input tokens"), amount(info.input_tokens)),
        metric(t("Session output tokens"), amount(info.output_tokens)),
        metric(t("Session cached tokens"), amount(info.cached_tokens)));
      if (info.premium_requests != null) totals.append(metric(t("Premium requests"), amount(info.premium_requests)));
      if (info.service_credits != null) totals.append(metric(t("Service credits"), amount(info.service_credits)));
      totals.title = t("Session input includes cached tokens; this is cumulative consumption, separate from current context.");
      consumption.push(el("section", {}, el("header", { class: "session-section-head" }, el("h3", { text: t("Session consumption") })), totals));
    }
    // Three "Not reported" cells say nothing the line under them does not: show only the line.
    const known = [runningTime(s), sessionCost(s), contextUsed(s)].some(value => value !== t("Not reported"));
    // Nothing done yet: one line instead of two empty sections.
    const blank = !tickerSteps(s).length && !files.length
      ? el("p", { class: "detail-footnote", text: t("No steps or changes yet.") })
      : null;
    return [...(known ? [metrics] : []), health, ...consumption, ...(blank ? [blank] : [recent, changes])];
  };

  const zecaPane = (s: SessionView): HTMLElement[] => [
    el("p", { class: "detail-footnote", text: t("Zeca reads this session's steps and changes, and answers in the Chat. He never answers a card.") }),
    fid(el("button", { class: "primary", text: t("Ask Zeca about this session"), onclick: () => on.ask(s) }), "act:ask-pane"),
  ];

  const draw = () => {
    if (!view) return;
    const v = view;
    armWorkspace();
    // A view redraws the tab: the control that had the keyboard gets it back after.
    const listScroll = roosts.scrollTop, detailScroll = detailBody.scrollTop;
    let selectedScroll = selected.scrollTop;
    const had = (document.activeElement as HTMLElement | null)?.dataset?.fid ?? null;
    onScreen = null;
    layout();
    drawSky();
    const front = frontOf(v);
    const shown = visible(v);
    const attention = v.sessions.filter(needsYou).length;
    needsCount.textContent = String(attention);
    needs.setAttribute("aria-label", attention === 1 ? t("1 session needs you") : t("{n} sessions need you", { n: attention }));
    clear.hidden = !search.value && !onlyNeeds && !status;
    drawFilters(v.sessions);
    const queued = drawLane(v);
    drawExpired(v);
    element.classList.toggle("choosing-session", choosing || !front);
    back.hidden = !front;

    // The queue above already lists the sessions it holds: the list below does not repeat them
    // (unless you asked for "Needs you", which is that list on purpose).
    const listed = onlyNeeds ? shown : shown.filter(s => !queued.has(key(s)));
    roosts.replaceChildren(
      ...(listed.length
        ? listed.map((s) => roost(s, !!front && key(front) === key(s)))
        : shown.length
        ? [el("div", { class: "filtered-note" }, el("p", { text: t("Every session here waits for you: they are in the queue above.") }))]
        : [
            el(
              "div",
              { class: "filtered-note" },
              el("p", { text: v.sessions.length ? t("No session matches. The flock stays in sight above.") : t("No sessions right now. Start an agent and its bird lands here.") }),
            ),
          ]),
    );
    roosts.classList.toggle("empty", !shown.length);
    // The scene shows who flies; the count says it plainly.
    // One asking in its terminal is waiting on you, not working.
    const working = v.sessions.filter((s) => s.status === "working" && !s.returned).length;
    summary.textContent = !v.sessions.length ? "" : v.sessions.length === 1
      ? t("1 session · {working} working", { working })
      : t("{n} sessions · {working} working", { n: v.sessions.length, working });
    body.hidden = !front;
    const none = v.sessions.length === 0;
    welcome.hidden = !none;
    element.classList.toggle("no-sessions", none);
    // Expanded changes cannot hide a permission or a question arriving for this session.
    if (!front || waits(front) || v.approval) {
      focusDiff = false;
      if (restoredChange) restoredChange = { ...restoredChange, focused: false };
    }
    if (front && key(front) !== shownFront) {
      shownFront = key(front);
      selectedScroll = 0;
      focusDiff = false;
    }
    if (front) {
      focusBlock.replaceChildren(card(v, front));
      if (detail === "zeca" && !zeca) detail = "session";
      const tabs: [Detail, string][] = [
        ["session", t("Session")],
        ["diff", t("Changes")],
        ["activity", t("Activity")],
        ["context", t("Context")],
      ];
      if (zeca) tabs.push(["zeca", t("Zeca")]);
      // The tab sums every file the session changed, as its card does, not just the ticker's edits.
      const counts = workspaceRead?.owner === key(front) && workspaceRead.data ? workspaceRead.data.files : (front.touched ?? []);
      const sums = counts.reduce((n, f) => ({ added: n.added + f.added, removed: n.removed + f.removed }), { added: 0, removed: 0 });
      detailTabs.replaceChildren(
        ...tabs.map(([id, word]) => {
          const b = fid(
            el("button", {
              class: "detail-tab",
              text: word,
              onclick: () => {
                detail = id;
                if (!calmNow()) detailBody.classList.add("detail-enter");
                remember();
                draw();
              },
            }),
            `detail:${id}`,
          );
          if (id === "diff" && (sums.added || sums.removed)) b.append(el("span", { class: "detail-count", text: `+${sums.added} −${sums.removed}` }));
          b.id = `nest-detail-${id}`;
          b.setAttribute("role", "tab");
          b.setAttribute("aria-selected", String(id === detail));
          b.setAttribute("aria-controls", "nest-detail-panel");
          // One stop in the Tab order; Left and Right move between them.
          b.tabIndex = id === detail ? 0 : -1;
          return b;
        }),
      );
      detailBody.replaceChildren(...(detail === "session" ? overview(front) : detail === "diff" ? changes(front) : detail === "activity" ? activity(front) : detail === "context" ? context(front) : zecaPane(front)));
      detailBody.setAttribute("aria-labelledby", `nest-detail-${detail}`);
    }
    body.classList.toggle("details-focus", focusDiff && detail === "diff" && hasEdits);
    roosts.scrollTop = listScroll; detailBody.scrollTop = detailScroll; selected.scrollTop = selectedScroll;
    if (had) (element.querySelector<HTMLElement>(`[data-fid="${CSS.escape(had)}"]`)
      ?? (had === "act:skip" ? element.querySelector<HTMLElement>('[data-fid="act:unskip"]') : null))?.focus({ preventScroll: true });
  };

  /** Full's strip: each plan's windows, amber from 70% and red from 90%, as on the island. */
  const drawUsage = () => {
    if (!full) return;
    void on.usage().then(
      (windows) => {
        const byAgent = new Map<AgentKind, UsageWindow[]>();
        for (const w of windows) byAgent.set(w.agent, [...(byAgent.get(w.agent) ?? []), w]);
        const span = (m: number) => (m >= 10080 ? t("7d") : t("5h"));
        usage.replaceChildren(
          ...[...byAgent].map(([agent, ws]) => {
            const dot = el("span", { class: "agent-dot" });
            dot.style.color = colorOf(agent);
            return el(
              "div",
              { class: "plan" },
              dot,
              el("span", { text: PLAN_NAME[agent] ?? agent }),
              ...ws.map((w) => {
                const level = usageLevel(w.used_percent);
                const tone = level === "critical" ? " red" : level === "warning" ? " amber" : "";
                return el("span", {
                  class: `meter${tone}`,
                  text: `${span(w.minutes)} ${Math.round(w.used_percent)}% · ${usageLabel(w.used_percent)}`,
                });
              }),
            );
          }),
          el("span", { class: "usage-caption", text: t("Amber at 70% · red at 90%") }),
        );
        usage.hidden = !full || !windows.length;
      },
      () => {
        usage.hidden = true;
      },
    );
  };

  /** The line of waiting permissions, when more than one waits: a queue. Each row shows the request
   *  (project, command, folder or why it is destructive, its clock) and opens it in the card, the one
   *  place a single request is answered. "Answer several" is an explicit mode: tick plain requests and
   *  one click allows them, never a destructive or cut one, and the rest keep waiting (ADR 0002,
   *  DESIGN.md's batch rule). */
  function drawLane(v: ViewModel): Set<string> {
    // A sent answer hides its row until the view drops it; one that left the line is forgotten.
    for (const request of [...laneSent]) if (!(v.waiting ?? []).some(w => w.request === request)) laneSent.delete(request);
    const rows = (v.waiting ?? []).filter(w => !laneSent.has(w.request));
    for (const request of [...laneTicked]) if (!rows.some(w => w.request === request)) laneTicked.delete(request);
    lane.hidden = rows.length < 2;
    laneDecides = null; laneOrder = [];
    if (lane.hidden) { lane.replaceChildren(); laneBatch = false; return new Set(); }
    const batchable = (w: ApprovalView) => w.why !== "destructive" && !w.cut;
    const canBatch = rows.filter(batchable).length >= 2;
    if (!canBatch) laneBatch = false;
    const row = (w: ApprovalView) => {
      const session = v.sessions.find(s => askedBy(w, s)) ?? null;
      const who = session ? agentName(session) : AGENTS.find(a => a.kind === w.agent)?.name ?? w.agent;
      const destructive = w.why === "destructive";
      const current = v.approval?.request === w.request;
      // The row in front is where it is answered: its command whole, its folder or why, its answers.
      const decides = current && !laneBatch && !!session && !v.approval?.questions.length;
      if (decides) laneDecides = w.request;
      const what = w.full ? `${w.tool} · ${w.full}` : w.target;
      const folder = w.cwd === undefined ? session?.cwd ?? null : w.cwd;
      const tick = laneBatch && batchable(w) ? fid(el("input", { class: "lane-tick" }), `lane:tick:${w.request}`) as HTMLInputElement : null;
      if (tick) {
        tick.type = "checkbox";
        tick.checked = laneTicked.has(w.request);
        tick.setAttribute("aria-label", t("Select {project} for Allow selected", { project: w.project || who }));
        tick.addEventListener("change", () => { if (tick.checked) laneTicked.add(w.request); else laneTicked.delete(w.request); draw(); });
      }
      // The whole row opens the request in the card, where it is answered with its command in full.
      const open = fid(el("button", { class: "lane-open", onclick: () => session && on.focus(session) },
        el("span", { class: "lane-who" }, destructive ? icon("warning", 13, 2) : null, el("strong", { text: w.project || who }), el("span", { text: [who, machineLabel(w)].filter(Boolean).join(" · ") }), deadline(w.expires_at)),
        Object.assign(el("code", { class: "lane-command", text: what }), { title: what }),
        el("span", { class: "lane-scope", text: destructive ? t("Destructive: no policy ever allows it") : w.cut ? t("Only the full command can be allowed: open it") : t("Working folder: {path}", { path: folder ? shortPath(folder) : t("Not reported") }) })), `lane:open:${w.request}`);
      open.title = current ? t("Answering this one") : t("Answer this one");
      if (current) open.setAttribute("aria-current", "true");
      const body = decides && session && v.approval
        ? el("div", { class: "lane-decide" }, ...decision(session, v.approval, "lane-act"),
            fid(laterButton(w.request, skipCard), "lane-act:skip"))
        : null;
      return el("li", { class: `lane-row${destructive ? " destructive" : ""}${current ? " current" : ""}${decides ? " deciding" : ""}${laneBatch ? " batch" : ""}` },
        laneBatch ? tick ?? el("span", { class: "lane-tick-none" }) : null, open, body);
    };
    const ticked = rows.filter(w => laneTicked.has(w.request) && batchable(w)).map(w => w.request);
    const allowTicked = () => {
      for (const request of ticked) { laneSent.add(request); laneTicked.delete(request); on.decide(request, "allow"); }
      laneBatch = false;
      draw();
    };
    // Obvious reads (K3: the rules say it only reads, inside the project) start ticked; still one
    // click on Allow selected, with every row in view, answers them.
    const obviousRead = (w: ApprovalView) => batchable(w) && w.risk === "reads" && !w.outside;
    const toggle = canBatch ? fid(el("button", { class: "ghost lane-mode", text: laneBatch ? t("Cancel") : t("Answer several"), onclick: () => {
      laneBatch = !laneBatch;
      laneTicked.clear();
      if (laneBatch) for (const w of rows.filter(obviousRead)) laneTicked.add(w.request);
      draw();
    } }), "lane:mode") : null;
    const foot = laneBatch
      ? el("footer", { class: "lane-foot" },
          Object.assign(fid(el("button", { class: "primary", text: ticked.length ? t("Allow selected ({n})", { n: ticked.length }) : t("Allow selected"), onclick: () => { if (ticked.length) allowTicked(); } }), "lane:allow-selected"), { disabled: !ticked.length }),
          el("span", { class: "lane-note", text: t("Unselected requests keep waiting. Destructive ones are answered on their own.") }))
      : null;
    lane.replaceChildren(
      el("header", { class: "lane-head" }, el("h3", { text: t("Waiting for you") }), el("span", { class: "attention-count", text: String(rows.length) }),
        el("span", { class: "lane-keys", text: t("J and K move through the line") }), el("span", { class: "lane-spacer" }), toggle),
      el("ul", { class: "lane-rows" }, ...rows.map(row)),
      ...(foot ? [foot] : []),
    );
    laneOrder = rows.flatMap(w => v.sessions.find(s => askedBy(w, s)) ?? []);
    return new Set(rows.map(askKey));
  }

  function drawExpired(v: ViewModel): void {
    const asking = v.sessions.filter(s => s.returned);
    const live = new Set(asking.map(returnedKey));
    for (const k of [...dismissed]) if (!live.has(k)) dismissed.delete(k);
    const notes = asking.filter(s => !dismissed.has(returnedKey(s))).slice(0, 3);
    expiredBox.hidden = !notes.length;
    expiredBox.replaceChildren(...notes.map(session => {
      const k = returnedKey(session);
      return el("div", { class: "expired-note" },
        icon("warning", 13, 2),
        el("span", { text: t("No answer in time: {project} asks in its terminal now.", { project: sessionName(session) }) }),
        session.raise === true ? fid(el("button", { class: "outline", text: t("Open terminal"), onclick: () => on.jump(session) }), `expired:open:${key(session)}`) : null,
        fid(el("button", { class: "ghost expired-dismiss", onclick: () => { dismissed.add(k); draw(); } }, icon("close", 12, 2)), `expired:close:${key(session)}`));
    }));
    expiredBox.setAttribute("role", "status");
    for (const b of expiredBox.querySelectorAll<HTMLElement>(".expired-dismiss")) b.setAttribute("aria-label", t("Dismiss"));
  }

  function drawFilters(sessions: SessionView[]): void {
    const pick = (word: string, value: FlockPlace["status"], count: number) => {
      const b = fid(el("button", { class: "session-filter", onclick: () => {
        onlyNeeds = false; status = value; remember(); relabel(); draw();
      } }, el("span", { text: word }), el("span", { class: "attention-count", text: String(count) })), `filter:${value ?? "all"}`);
      b.setAttribute("aria-pressed", String(!onlyNeeds && status === value));
      return b;
    };
    filters.replaceChildren(pick(t("All sessions"), null, sessions.length), needs,
      pick(t("Working"), "working", sessions.filter(s => inStatus(s, "working")).length),
      pick(t("Failed"), "failed", sessions.filter(s => inStatus(s, "failed")).length),
      pick(t("Quiet sessions"), "quiet", sessions.filter(s => inStatus(s, "quiet")).length));
  }

  const relabel = () => {
    heading.textContent = t("The flock, together");
    title.textContent = t("Sessions");
    back.textContent = t("Back to sessions");
    welcomeTitle.textContent = t("No agent session yet");
    welcomeText.textContent = t("Start Claude Code, Codex or another agent in a terminal and its bird lands on the wire. When it needs a permission, the card appears here.");
    if (welcomeSetup) welcomeSetup.textContent = t("Set up agents");
    search.placeholder = t("Find a session…");
    search.setAttribute("aria-label", t("Find a session…"));
    needs.replaceChildren(el("span", { text: t("Needs you") }), needsCount);
    clear.textContent = t("Clear filters");
    needs.setAttribute("aria-pressed", String(onlyNeeds));
    detailTabs.setAttribute("aria-label", t("Session details"));
  };
  detailBody.addEventListener("animationend", () => detailBody.classList.remove("detail-enter"));
  detailBody.addEventListener("animationcancel", () => detailBody.classList.remove("detail-enter"));
  detailTabs.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const ids = [...detailTabs.querySelectorAll<HTMLElement>(".detail-tab")].map((b) => b.id.replace("nest-detail-", "") as Detail);
    const at = ids.indexOf(detail);
    detail = e.key === "Home" ? ids[0] : e.key === "End" ? ids[ids.length - 1] : ids[(at + (e.key === "ArrowRight" ? 1 : -1) + ids.length) % ids.length];
    if (!calmNow()) detailBody.classList.add("detail-enter");
    remember();
    e.preventDefault();
    draw();
    detailTabs.querySelector<HTMLElement>(`#nest-detail-${detail}`)?.focus();
  });
  search.addEventListener("input", () => { remember(); draw(); });
  needs.addEventListener("click", () => {
    onlyNeeds = !onlyNeeds;
    status = null;
    remember();
    relabel();
    draw();
  });
  // Up and down walk the sessions shown, from the one in front, as on the island. On the window: a
  // redraw takes the focused control away, and the keys must still arrive.
  let active = true;
  document.addEventListener("visibilitychange", armWorkspace);
  window.addEventListener("keydown", (e) => {
    if (!active || !view || (e.target as Element | null)?.closest?.("input, textarea, select, [contenteditable], .detail-tabs")) return;
    // J and K walk the line of waiting requests: the one in front is the one its answers and the
    // global keys reach.
    if ((e.key === "j" || e.key === "k") && !e.ctrlKey && !e.altKey && !e.metaKey && laneOrder.length > 1 && !lane.hidden) {
      const front = frontOf(view);
      const at = front ? laneOrder.findIndex((s) => key(s) === key(front)) : -1;
      const next = laneOrder[at < 0 ? 0 : (at + (e.key === "j" ? 1 : -1) + laneOrder.length) % laneOrder.length];
      e.preventDefault();
      on.focus(next);
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const rows = visible(view);
    if (!rows.length) return;
    const front = frontOf(view);
    const at = front ? rows.findIndex((s) => key(s) === key(front)) : -1;
    const step = e.key === "ArrowDown" ? 1 : -1;
    const next = rows[at < 0 ? 0 : (at + step + rows.length) % rows.length];
    e.preventDefault();
    on.focus(next);
  });
  relabel();
  const restored = on.loadPlace?.().then(place => {
    if (place && !edited) {
      search.value = place.query;
      onlyNeeds = place.onlyNeeds;
      status = place.status ?? null;
      detail = place.detail === "zeca" && !zeca ? "session" : place.detail;
      shownDiff = null;
      restoredChange = place.change ?? null;
      focusDiff = false;
      relabel();
      draw();
    }
  }).catch(() => {});
  return {
    element,
    flush: async () => { await restored; remember(); await saved; },
    setKeys: (k) => {
      keys = k;
      draw();
    },
    shortcut: (allow) => {
      const ask = view?.approval;
      if (!active || !element.isConnected || element.offsetParent === null || focusBlock.offsetParent === null || !ask || ask.request !== onScreen || ask.questions.length) return false;
      if (sent === ask.request) return true;
      if (allow && !allowsByKey(ask)) { refuseAllowKey(element); return true; }
      sent = ask.request;
      on.decide(ask.request, allow ? "allow" : "deny");
      return true;
    },
    update: (v) => {
      // What the menu offers was read from the view before: a new one closes it, but never
      // under a name being typed.
      if (!renaming) closeMenu();
      if (view?.approval?.request !== v.approval?.request) {
        sent = null;
        if (v.approval) { choosing = false; selected.scrollTop = 0; }
      }
      view = v;
      relabel();
      draw();
    },
    setZeca: (shown) => {
      zeca = shown;
      draw();
    },
    setActive: (shown) => {
      if (!shown) closeMenu(false);
      active = shown;
      armWorkspace();
      scene.setActive(shown);
      if (shown) { layout(); if (on.workspaceDiff && detail === "diff") draw(); }
    },
    setFull: (f) => {
      if (f === full) return;
      full = f;
      usage.hidden = !f;
      drawUsage();
    },
    usageChanged: drawUsage,
  };
}
