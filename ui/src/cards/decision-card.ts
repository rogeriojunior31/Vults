// One shared Decision Card owner across Quick Island, Nest Flock, and Chat:
// destructive posture, scope/risk lines, pre-approval diff preview, ExitPlanMode
// revision flow, question cards, and 1-9 option hotkeys.
import { agentClass } from "../agent-tint";
import type { Answer } from "../bridge";
import type { AgentKind, ApprovalView, SessionView } from "../view.gen";
import { NAME_BY_ID, NAME_BY_KIND } from "../agents";
import { el } from "../dom";
import { t } from "../i18n";
import { clickOnly } from "../island/allow-key";
import { icon } from "../island/icons";
import { machineLabel, machineSentence } from "../session-key";
import { renderDiffPreview } from "./diff-preview";
import { ARM_MS, armedAt, isArmed, markArmed, shownAt, type ArmSurface } from "./arming";

export const AGENT_NAME: Readonly<Record<AgentKind, string>> = { ...NAME_BY_KIND, other: "Agent" };

/** What a session's agent is called: another tool goes by its own name. */
export const agentName = (s: SessionView): string =>
  s.agent_name
    ? (Object.hasOwn(NAME_BY_ID, s.agent_name) ? NAME_BY_ID[s.agent_name] : s.agent_name)
    : s.agent === "other"
      ? t("Agent")
      : AGENT_NAME[s.agent];

/** What a session is called where a short name fits. */
export const sessionName = (s: SessionView): string =>
  (s.specialist ? (s.specialist.profile.startsWith("custom-") ? s.specialist.name : t(s.specialist.name)) : "")
  || s.named
  || s.roost?.split("/").pop()
  || s.project
  || agentName(s);

export { ARM_MS, shownAt, isArmed } from "./arming";

/** The folder the offered action uses, shared by island and Nest approvals. */
export const approvalFolder = (s: SessionView, ask: ApprovalView): string | null =>
  ask.cwd === undefined ? s.cwd : ask.cwd;

export const approvalRuleFolder = (s: SessionView, ask: ApprovalView): boolean => {
  const folder = approvalFolder(s, ask);
  return folder != null && (folder.startsWith("/") || /^[A-Za-z]:[\\/]/.test(folder));
};

/** A Claude Code plan's card, the only one that may also accept the session's edits. */
export const isPlan = (s: SessionView, ask: ApprovalView): boolean =>
  s.agent === "claude" && ask.tool === "ExitPlanMode";

/** A folder short enough to read beside a decision; the full path stays in the title. */
export function shortPath(path: string): string {
  const sep = path.includes("\\") ? "\\" : "/";
  const home = path.replace(/^(?:[A-Za-z]:[\\/]Users[\\/][^\\/]+|\/(?:home|Users)\/[^/]+)(?=[\\/]|$)/, "~");
  const parts = home.split(/[\\/]/).filter((part, i) => part || i === 0);
  return parts.length <= 4 ? home : [parts[0], "…", ...parts.slice(-2)].join(sep);
}

export interface DestructivePosture {
  destructive: boolean;
  denyKind: "primary" | "secondary";
  allowKind: "primary" | "secondary danger";
}

/** Destructive requests make Deny the primary action and strip Always/shortcut privilege. */
export function destructivePosture(ask: Pick<ApprovalView, "why">): DestructivePosture {
  const destructive = ask.why === "destructive";
  return {
    destructive,
    denyKind: destructive ? "primary" : "secondary",
    allowKind: destructive ? "secondary danger" : "primary",
  };
}

/** A card's risk line and out-of-project warning (K3), from the core's fixed rules. */
export function riskLines(ask: ApprovalView, tag: "div" | "p" = "div"): HTMLElement[] {
  const out: HTMLElement[] = [];
  if (ask.outside) {
    const warn = el(
      tag,
      { class: "ask-outside" },
      icon("warning", 13, 2),
      el("span", { text: t("Outside the project folder: {path}", { path: shortPath(ask.outside) }) }),
    );
    warn.title = ask.outside;
    out.push(warn);
  }
  if (ask.risk_line && ask.why !== "destructive") out.push(el(tag, { class: "ask-risk", text: ask.risk_line }));
  return out;
}

/** Who asked, when a subagent did rather than the main agent ("" is one with no name). */
export function subagentLine(ask: Pick<ApprovalView, "from_subagent">, tag: "div" | "p" = "div"): HTMLElement | null {
  const who = ask.from_subagent;
  if (who === null || who === undefined) return null;
  return el(tag, {
    class: "ask-subagent",
    text: who.trim() ? t("{subagent} needs approval", { subagent: who.trim() }) : t("A subagent needs approval"),
  });
}

/** Why the card asks, when destructive or triggered by user policy. */
export function askWhyLine(ask: Pick<ApprovalView, "why">, tag: "div" | "p" = "div"): HTMLElement | null {
  if (!ask.why) return null;
  return el(
    tag,
    { class: `ask-why ${ask.why}` },
    ask.why === "destructive" ? icon("warning", 13, 2) : null,
    el("span", {
      text: ask.why === "destructive"
        ? t("Destructive: no policy ever allows it")
        : t("Your policy asks first for this"),
    }),
  );
}

/** Working folder and remote machine scope lines shared across surfaces. */
export function scopeLines(
  s: SessionView,
  ask: ApprovalView,
  tag: "div" | "p" = "div",
): HTMLElement[] {
  const folder = approvalFolder(s, ask);
  const baseClass = tag === "p" ? "rule-scope" : "ask-what ask-scope";
  const folderNode = Object.assign(
    el(tag, {
      class: baseClass,
      text: t("Working folder: {path}", { path: folder ? shortPath(folder) : t("Not reported") }),
    }),
    { title: folder ?? "" },
  );
  const machine = machineSentence(ask);
  return machine
    ? [folderNode, el(tag, { class: `${baseClass} ask-machine`, text: machine })]
    : [folderNode];
}

function machineChip(s: SessionView): HTMLElement | null {
  const name = machineLabel(s);
  if (name === null) return null;
  const chip = el("span", { class: "editor machine", text: name });
  chip.title = machineSentence(s)!;
  return chip;
}

/** Session header strip shared by Island cards and questionBody. */
export function sessionWho(s: SessionView, label: string | null, ...extra: (Node | null)[]): HTMLElement {
  return el(
    "div",
    { class: "who" },
    el("span", { class: `dot ${agentClass(s)}` }),
    el("span", { class: "name", text: sessionName(s) }),
    s.title ? Object.assign(el("span", { class: "title", text: s.title }), { title: s.title }) : null,
    el("span", { class: `agent ${agentClass(s)}`, text: agentName(s) }),
    s.editor && s.editor !== agentName(s) ? el("span", { class: "editor", text: s.editor }) : null, // Claude Desktop is its name already
    machineChip(s),
    label ? el("span", { class: "label", text: label }) : null,
    ...extra,
  );
}

/** Skip on a card, in words: an icon alone read as Deny or dismiss. The request keeps waiting. */
export function laterButton(request: string, skip: (request: string) => void): HTMLElement {
  const b = el("button", { class: "card-skip later", text: t("Later"), onclick: () => skip(request) });
  b.title = t("Skip for now. The request keeps waiting.");
  return b;
}

function kbd(keys: string | undefined): Node | null {
  return keys ? el("span", { class: "kbd", text: keys }) : null;
}

function islandButton(
  text: string,
  kind: "primary" | "secondary" | "secondary danger",
  onclick: () => void,
  glyph: Node | null = null,
) {
  return el("button", { class: `btn ${kind}`, onclick }, el("span", { text }), glyph);
}

function armButton<E extends HTMLElement>(btn: E, shown: number): E {
  btn.classList.add("armable");
  const remaining = Math.max(0, ARM_MS - (performance.now() - shown));
  if (remaining <= 0) {
    delete btn.dataset.arming;
    btn.classList.remove("is-arming");
    btn.classList.add("is-armed");
    return btn;
  }
  btn.dataset.arming = "true";
  btn.style.setProperty("--arm-remaining", `${Math.ceil(remaining)}ms`);
  btn.classList.add("is-arming");
  if (typeof window !== "undefined" && typeof window.setTimeout === "function") {
    window.setTimeout(() => {
      delete btn.dataset.arming;
      btn.classList.remove("is-arming");
      btn.classList.add("is-armed");
    }, Math.ceil(remaining));
  }
  return btn;
}

const revising = new Map<string, string>();

export function isRevisingPlan(request: string): boolean {
  return revising.has(request);
}

export function clearPlanRevision(request: string): void {
  revising.delete(request);
}

export interface PlanRevisionOptions {
  request: string;
  surface: "island" | "nest";
  at?: string;
  armMs?: number;
  shown?: number;
  isSent: () => boolean;
  markSent: () => void;
  onBack: () => void;
  onSend: (feedback: string) => void;
  keyboard?: (on: boolean) => void;
}

/** Shared *Change plan…* revision textarea + Back / Send to Claude actions. */
export function renderPlanRevision(opts: PlanRevisionOptions): HTMLElement {
  const input = el("textarea", { class: "other-input plan-revise" }) as HTMLTextAreaElement;
  input.placeholder = t("What should Claude change?");
  input.value = revising.get(opts.request) ?? "";
  input.maxLength = 2000;
  if (opts.at) input.dataset.fid = `${opts.at}:revise-input`;

  const back = () => {
    revising.delete(opts.request);
    opts.keyboard?.(false);
    opts.onBack();
  };
  const send = () => {
    const text = input.value.trim();
    const armed = !opts.armMs || performance.now() - (opts.shown ?? 0) >= opts.armMs;
    if (!text || opts.isSent() || !armed) return;
    opts.markSent();
    revising.delete(opts.request);
    opts.keyboard?.(false);
    opts.onSend(text);
  };

  input.oninput = () => {
    revising.set(opts.request, input.value);
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send();
    if (e.key === "Escape") {
      e.stopPropagation();
      back();
    }
  };
  queueMicrotask(() => {
    if (typeof document === "undefined" || document.activeElement !== input) input.focus();
  });

  const backBtn = opts.surface === "island"
    ? islandButton(t("Back"), "secondary", back)
    : el("button", { class: "outline", text: t("Back"), onclick: back });
  const sendBtn = opts.surface === "island"
    ? islandButton(t("Send to Claude"), "primary", send)
    : el("button", { class: "primary", text: t("Send to Claude"), onclick: send });
  if (opts.at) {
    backBtn.dataset.fid = `${opts.at}:revise-back`;
    sendBtn.dataset.fid = `${opts.at}:revise-send`;
  }
  return el("div", { class: "other-reply" }, input, el("div", { class: "actions" }, backBtn, sendBtn));
}

export interface CardActions {
  keys: Record<string, string>;
  decide(request: string, decision: "allow" | "deny"): void;
  decideAlways(request: string): void;
  decidePlan(request: string): void;
  revisePlan(request: string, feedback: string): void;
  answer(request: string, answers: Answer[]): void;
  release(request: string): void;
  skip(request: string): void;
  review(s: SessionView): void;
  keyboard(on: boolean): void;
  relayout(): void;
  jump(agent: SessionView["agent"], id: string, machine: string): void;
  dismiss(s: SessionView): void;
  hush(s: SessionView, hush: import("../bridge").Hush): void;
  openChat(): void;
}

/** Shared Quick Island approval card body (with pre-approval diff preview and Change plan…). */
export function renderIslandApprovalBody(
  s: SessionView,
  approval: ApprovalView,
  actions: CardActions,
  repaint: () => void,
): HTMLElement[] {
  let sent = false;
  const shown = shownAt(approval.request);
  const answer = (d: "allow" | "deny" | "always" | "plan") => () => {
    if (sent || !isArmed(approval.request)) return;
    sent = true;
    if (d === "plan") actions.decidePlan(approval.request);
    else if (d === "always") actions.decideAlways(approval.request);
    else actions.decide(approval.request, d);
  };

  const operationFolder = approvalFolder(s, approval);
  const always = el("button", { class: "btn ghost-btn", onclick: answer("always") }, el("span", { text: t("Always allow") }));
  always.title = t("Allow this exact {tool} call in {project} from now on, without asking", {
    tool: approval.tool,
    project: operationFolder || t("this folder"),
  });

  const plan = isPlan(s, approval);
  const revise = plan && revising.has(approval.request)
    ? renderPlanRevision({
        request: approval.request,
        surface: "island",
        armMs: ARM_MS,
        shown,
        isSent: () => sent,
        markSent: () => { sent = true; },
        onBack: repaint,
        onSend: (text) => actions.revisePlan(approval.request, text),
        keyboard: (on) => actions.keyboard(on),
      })
    : null;

  const diff = approval.added || approval.removed
    ? el("span", { class: "diff" }, el("span", { class: "add", text: `+${approval.added}` }), el("span", { class: "del", text: `−${approval.removed}` }))
    : null;
  const { destructive, denyKind, allowKind } = destructivePosture(approval);
  const ruleFolder = approvalRuleFolder(s, approval);
  const queue = approval.queue > 1 ? el("span", { class: "queue", text: t("{n} requests waiting", { n: approval.queue }) }) : null;
  const what = approval.full ? `${approval.tool} · ${approval.full}` : approval.target;

  const allowBtn = armButton(
    destructive
      ? (() => {
          const b = islandButton(t("Allow"), allowKind, answer("allow"), clickOnly());
          b.classList.add("allow-by-click");
          return b;
        })()
      : islandButton(t("Allow"), allowKind, answer("allow"), kbd(actions.keys.allow)),
    shown,
  );

  const parts: (HTMLElement | null)[] = [
    el("div", { class: "card-head" }, sessionWho(s, t("needs your permission"), diff), queue, laterButton(approval.request, (request) => {
      if (!sent) { sent = true; actions.skip(request); }
    })),
    subagentLine(approval, "div"),
    approval.description ? el("div", { class: "ask-what", text: approval.description }) : null,
    el("pre", { class: "code", text: what }),
    renderDiffPreview(approval.diff, { onToggle: () => actions.relayout() }),
    ...scopeLines(s, approval, "div"),
    ...riskLines(approval),
    askWhyLine(approval, "div"),
    revise ?? el(
      "div",
      { class: "actions" },
      armButton(islandButton(t("Deny"), denyKind, answer("deny"), kbd(actions.keys.deny)), shown),
      allowBtn,
      ruleFolder && !approval.cut && !destructive ? armButton(always, shown) : null,
      plan
        ? armButton(
            Object.assign(el("button", { class: "btn ghost-btn", onclick: answer("plan") }, el("span", { text: t("Allow and accept edits") })), {
              title: t("Allow the plan, and this session edits files without asking until it ends, as Claude Code's own terminal offers. Its commands still come as cards."),
            }),
            shown,
          )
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

export interface NestDecisionOptions {
  s: SessionView;
  permission: ApprovalView;
  at: string;
  keys: Record<string, string>;
  policyOpen: Set<string>;
  diffOpen: Set<string>;
  getPolicyRequest: () => string | null;
  setPolicyRequest: (request: string) => void;
  isSent: (request: string) => boolean;
  markSent: (request: string) => void;
  copyCommand: (command: string, fidId: string) => HTMLElement;
  onDecide: (request: string, decision: "allow" | "deny") => void;
  onDecideAlways: (request: string) => void;
  onDecidePlan: (request: string) => void;
  onRevisePlan?: (request: string, feedback: string) => void;
  onRepaint: () => void;
}

function fid<E extends HTMLElement>(e: E, id: string): E {
  e.dataset.fid = id;
  return e;
}

/** Shared Nest Flock decision body (card + waiting lane): command, pre-approval diff, scope, risk, actions, and Change plan…. */
export function renderNestDecision(opts: NestDecisionOptions): (HTMLElement | null)[] {
  const { s, permission, at, keys } = opts;
  const command = permission.full ? `${permission.tool} · ${permission.full}` : permission.target;
  const folder = approvalFolder(s, permission);
  const { destructive } = destructivePosture(permission);

  if (opts.getPolicyRequest() !== permission.request) {
    opts.setPolicyRequest(permission.request);
    opts.policyOpen.clear();
    opts.diffOpen.clear();
  }

  const shown = shownAt(permission.request, "nest");
  const answer = (d: "allow" | "deny" | "always" | "plan") => () => {
    if (opts.isSent(permission.request) || !isArmed(permission.request, "nest")) return;
    opts.markSent(permission.request);
    if (d === "plan") opts.onDecidePlan(permission.request);
    else if (d === "always") opts.onDecideAlways(permission.request);
    else opts.onDecide(permission.request, d);
  };

  let always: HTMLDetailsElement | null = null;
  if (approvalRuleFolder(s, permission) && !permission.cut && !destructive) {
    const summary = fid(el("summary", { text: t("Always allow…") }), `${at}:always-options`);
    always = el(
      "details",
      { class: "decision-policy" },
      summary,
      el(
        "div",
        { class: "decision-policy-body" },
        el("p", {
          text: t("Allow this exact {tool} call in {project} from now on, without asking", {
            tool: permission.tool,
            project: folder || t("this folder"),
          }),
        }),
        fid(armButton(el("button", { class: "outline", text: t("Always allow"), onclick: answer("always") }), shown), `${at}:always`),
      ),
    ) as HTMLDetailsElement;
    always.open = opts.policyOpen.has(at);
    always.addEventListener("toggle", () => {
      if (always?.isConnected && opts.getPolicyRequest() === permission.request) {
        if (always.open) opts.policyOpen.add(at);
        else opts.policyOpen.delete(at);
      }
    });
  }

  const plan = isPlan(s, permission);
  const revise = plan && revising.has(permission.request)
    ? renderPlanRevision({
        request: permission.request,
        surface: "nest",
        at,
        armMs: ARM_MS,
        shown,
        isSent: () => opts.isSent(permission.request),
        markSent: () => opts.markSent(permission.request),
        onBack: opts.onRepaint,
        onSend: (text) => opts.onRevisePlan?.(permission.request, text),
      })
    : null;

  const scope = folder
    ? Object.assign(el("span", { class: "decision-scope", text: t("Working folder: {path}", { path: shortPath(folder) }) }), { title: folder })
    : null;
  const whyCompact = destructive
    ? el("span", { class: "decision-why" }, icon("warning", 13, 2), el("span", { text: t("Destructive: no policy ever allows it") }))
    : null;

  const actions = revise
    ? el("div", { class: "app-card-actions decision-actions" }, whyCompact, scope, revise)
    : el(
        "div",
        { class: "app-card-actions decision-actions" },
        whyCompact,
        scope,
        fid(armButton(el("button", { class: destructive ? "primary" : "outline", onclick: answer("deny") }, el("span", { text: t("Deny") }), kbd(keys.deny)), shown), `${at}:deny`),
        fid(armButton(el("button", { class: destructive ? "outline danger allow-by-click" : "primary", onclick: answer("allow") }, el("span", { text: t("Allow") }), destructive ? clickOnly() : kbd(keys.allow)), shown), `${at}:allow`),
        plan
          ? fid(armButton(Object.assign(el("button", { class: "outline", onclick: answer("plan") }, el("span", { text: t("Allow and accept edits") })), {
              title: t("Allow the plan, and this session edits files without asking until it ends, as Claude Code's own terminal offers. Its commands still come as cards."),
            }), shown), `${at}:plan`)
          : null,
        plan
          ? fid(Object.assign(el("button", { class: "outline", onclick: () => {
              if (opts.isSent(permission.request)) return;
              revising.set(permission.request, "");
              opts.onRepaint();
            } }, el("span", { text: t("Change plan…") })), {
              title: t("Tell Claude what to change: the plan is not allowed, and Claude plans again from your words."),
            }), `${at}:revise`)
          : null,
        always,
      );

  const diffPreview = renderDiffPreview(permission.diff, {
    open: opts.diffOpen.has(at),
    fid: `${at}:diff`,
    onToggle: (open) => {
      if (opts.getPolicyRequest() === permission.request) {
        if (open) opts.diffOpen.add(at);
        else opts.diffOpen.delete(at);
      }
    },
  });

  return [
    subagentLine(permission, "p"),
    el("div", { class: "command" }, el("code", { text: command }), opts.copyCommand(command, `${at}:copy`)),
    diffPreview,
    askWhyLine(permission, "p"),
    ...scopeLines(s, permission, "p"),
    ...riskLines(permission, "p"),
    actions,
  ];
}

interface Progress {
  index: number;
  picks: string[][];
  other: string | null;
}
const progress = new Map<string, Progress>();

/** A question card's body, shared by Quick Island and Nest Flock. */
export function questionBody(s: SessionView, approval: ApprovalView, actions: CardActions, surface: ArmSurface = "island"): HTMLElement[] {
  const questions = approval.questions;
  const p = progress.get(approval.request) ?? { index: 0, picks: questions.map(() => []), other: null };
  progress.set(approval.request, p);
  const q = questions[Math.min(p.index, questions.length - 1)];
  const last = p.index >= questions.length - 1;
  const repaint = () => {
    const body = card.parentElement;
    if (body) body.replaceChildren(...questionBody(s, approval, actions, surface));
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
    ...q.options.map((o, idx) => {
      const on = picked.includes(o.label);
      const b = el(
        "button",
        {
          class: `choice${on ? " on" : ""}`,
          onclick: () => {
            if (sent || !isArmed(approval.request, surface)) return;
            if (!q.multi) return finish(o.label);
            p.picks[p.index] = on ? picked.filter((l) => l !== o.label) : [...picked, o.label];
            repaint();
          },
        },
        idx < 9 ? el("kbd", { class: "ask-keycap", text: String(idx + 1) }) : null,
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
    other = islandButton(t("Other…"), "secondary", () => {
      p.other = "";
      actions.keyboard(true);
      repaint();
    });
  } else {
    const input = el("input", { class: "other-input" }) as HTMLInputElement;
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
        e.stopPropagation();
        p.other = null;
        actions.keyboard(false);
        repaint();
      }
    };
    queueMicrotask(() => input.focus());
    other = el("div", { class: "other-reply" }, input, islandButton(last ? "Send" : "Next", "primary", send));
  }

  const back = el(
    "button",
    {
      class: "btn ghost-btn",
      onclick: () => {
        if (sent) return;
        sent = true;
        progress.delete(approval.request);
        if (p.other !== null) actions.keyboard(false);
        actions.release(approval.request);
      },
    },
    el("span", { text: t("Reply in the terminal") }),
  );
  const count = questions.length > 1 ? el("span", { class: "queue cyan", text: `${p.index + 1} of ${questions.length}` }) : null;
  const card = el(
    "div",
    { class: "question-card" },
    el(
      "div",
      { class: "card-head" },
      sessionWho(s, t("asks you"), q.header ? el("span", { class: "chip", text: q.header }) : null),
      count,
      laterButton(approval.request, (request) => {
        if (sent) return;
        sent = true;
        if (p.other !== null) actions.keyboard(false);
        actions.skip(request);
      }),
    ),
    el("div", { class: "ask-what", text: q.question }),
    choices,
    el(
      "div",
      { class: "actions" },
      q.multi && p.other === null
        ? islandButton(last ? "Send" : "Next", "primary", () => picked.length && finish(picked))
        : null,
      other,
      back,
    ),
    el("div", { class: "expiry" }, el("span", { class: "expiry-text" }), el("span", { class: "expiry-bar" })),
  );
  markArmed(card, approval.request, surface);
  if (q.multi && !picked.length) card.querySelector<HTMLButtonElement>(".actions .btn.primary")?.setAttribute("disabled", "");
  return [card];
}

function isEditableNode(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const target = node as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  const tag = target.tagName?.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  if (typeof target.getAttribute === "function") {
    const attr = target.getAttribute("contenteditable");
    if (attr !== null && attr !== "false") return true;
  }
  return typeof target.closest === "function" && !!target.closest("input, textarea, select, [contenteditable]");
}

/** Handles `1–9` numeric option hotkeys inside a decision/question surface; ignores editable targets. */
export function handleOptionHotkey(e: KeyboardEvent, root: ParentNode): boolean {
  if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing || e.defaultPrevented) return false;
  if (!/^[1-9]$/.test(e.key)) return false;
  if (isEditableNode(e.target)) return false;
  if (typeof document !== "undefined" && isEditableNode(document.activeElement)) return false;

  // A chat card asks several questions, one shown at a time: digits pick in the focused one, else
  // the one shown, else the first still unanswered, never across them.
  const questions = [...root.querySelectorAll<HTMLElement>(".ask-questions .ask-question")];
  const active = typeof document !== "undefined" ? document.activeElement : null;
  const focused = active && typeof active.closest === "function" ? active.closest<HTMLElement>(".ask-question") : null;
  const scope: ParentNode = questions.length
    ? (focused && questions.includes(focused) ? focused : questions.find((q) => !q.hidden) ?? questions.find((q) => !q.dataset.picked) ?? questions[0])
    : root;
  const buttons = [
    ...scope.querySelectorAll<HTMLButtonElement>(".question-card .choice, .ask-options button"),
  ].filter((b) => {
    if (b.disabled || b.hidden) return false;
    if (typeof b.closest === "function" && b.closest("[hidden]")) return false;
    return (b as unknown as { offsetParent?: unknown }).offsetParent !== null;
  });

  const target = buttons[Number(e.key) - 1];
  if (!target) return false;
  e.preventDefault?.();
  // In the card's first moments a key is swallowed, never an answer (rule 2).
  if (!armedAt(target)) return true;
  const cap = target.querySelector?.(".ask-keycap") ?? target.parentElement?.querySelector?.(".ask-keycap");
  if (cap) {
    cap.classList.add("is-pressed");
    window.setTimeout?.(() => cap.classList.remove("is-pressed"), 140);
  }
  target.click();
  return true;
}

export { renderChatAskCard, type ChatAskCardActions, type ChatAskCardModel, type ChatAskQuestion } from "./chat-ask-card";
export {
  renderProposedPlanCard,
  suggestPlanFilename,
  type ProposedPlanCardActions,
  type ProposedPlanCardModel,
} from "./proposed-plan-card";
