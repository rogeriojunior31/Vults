// Shared Plan mode + Accept-edits capability helpers and ProposedPlanCard builder for ChatPanel.
import { chatCaps } from "../capabilities.gen";
import type { ChatAccess, ChatAnswer, ChatProvider } from "../bridge";
import { renderProposedPlanCard } from "../cards/decision-card";
import { el } from "../dom";
import { t, tk } from "../i18n";
import { icon } from "../island/icons";
import type { Ask, ChatBackend, Message } from "./types";

export const ACCESS_OPTIONS: { id: ChatAccess; label: string; about: string }[] = [
  { id: "ask", label: tk("Asks first"), about: tk("A card before every command or edit.") },
  {
    id: "accept-edits",
    label: tk("Accept edits"),
    about: tk("Auto-allows safe file edits inside the project folder; commands and external calls still ask."),
  },
  { id: "policies", label: tk("Your policies"), about: tk("Your accepted policies answer what they cover; the rest asks.") },
  { id: "full", label: tk("Full access"), about: tk("Everything runs without a card. Only what a policy of yours denies is refused.") },
];

export interface CapabilityCheck {
  supported: boolean;
  reason: string;
}

/** Checks whether `provider` supports composer Plan mode (`chatCaps(provider).planMode`). */
export function planCapability(provider: ChatProvider | string, engineLabel?: string): CapabilityCheck {
  const caps = chatCaps(provider);
  if (caps.planMode) {
    return {
      supported: true,
      reason: t("Plan mode: read-only planning until you review and approve the proposed plan."),
    };
  }
  const name = engineLabel || provider;
  return {
    supported: false,
    reason: t("Plan mode is unavailable for {engine}.", { engine: name }),
  };
}

/** Checks whether `provider` supports the Accept-edits tier (`chatCaps(provider).acceptEdits`). */
export function acceptEditsCapability(provider: ChatProvider | string, engineLabel?: string): CapabilityCheck {
  const caps = chatCaps(provider);
  if (caps.acceptEdits) {
    return {
      supported: true,
      reason: t("Accept edits: safe edits in the project folder run without asking; commands still ask."),
    };
  }
  const name = engineLabel || provider;
  return {
    supported: false,
    reason: t("{engine} does not support Accept edits; edits ask first.", { engine: name }),
  };
}

/** Effective access displayed/used for `provider` after capability clamping. */
export function effectiveAccessForProvider(access: ChatAccess, provider: ChatProvider | string): {
  access: ChatAccess;
  clamped: boolean;
} {
  if (access === "accept-edits" && !chatCaps(provider).acceptEdits) {
    return { access: "ask", clamped: true };
  }
  return { access, clamped: false };
}

export function createPlanModeButton(onToggle: () => void): HTMLButtonElement {
  const btn = el(
    "button",
    { class: "plan-mode-btn", onclick: onToggle },
    icon("list", 13, 2),
    el("span", { text: t("Plan") }),
  ) as HTMLButtonElement;
  btn.type = "button";
  return btn;
}

/** The key that turns Plan mode on and off where one is bound (the Room's shortcuts); Quick has none. */
let planShortcut: () => string | null = () => null;

export function setPlanShortcut(read: () => string | null): void {
  planShortcut = read;
}

export function createPlanBanner(onExit: () => void): HTMLElement {
  const close = el("button", { class: "plan-banner-close", onclick: onExit }, icon("close", 11, 2.2)) as HTMLButtonElement;
  close.type = "button";
  const bar = el(
    "div",
    { class: "plan-mode-banner" },
    icon("list", 12, 2),
    el("span", { class: "plan-banner-text", text: t("Plan mode on") }),
    el("kbd", { class: "plan-banner-kbd" }),
    close,
  );
  bar.hidden = true;
  return bar;
}

export function paintPlanBanner(
  bar: HTMLElement,
  active: boolean,
  provider: ChatProvider | string,
  engineLabel?: string,
  busy = false,
): boolean {
  const cap = planCapability(provider, engineLabel);
  const on = provider !== "api" && cap.supported && active;
  bar.hidden = !on;
  const text = bar.querySelector(".plan-banner-text");
  if (text) text.textContent = t("Plan mode on");
  const kbd = bar.querySelector<HTMLElement>(".plan-banner-kbd");
  const keys = planShortcut();
  if (kbd) {
    kbd.textContent = keys ?? "";
    kbd.hidden = !keys;
    kbd.title = keys ? t("Turns Plan mode on or off") : "";
  }
  const close = bar.querySelector<HTMLButtonElement>(".plan-banner-close");
  if (close) {
    close.disabled = busy;
    // A disabled button still says why it waits.
    const why = busy ? t("Plan mode can be turned off once the reply ends.") : t("Turn Plan mode off");
    close.title = why;
    close.setAttribute("aria-label", why);
  }
  return on;
}

export function paintPlanModeButton(
  btn: HTMLButtonElement,
  active: boolean,
  provider: ChatProvider | string,
  engineLabel?: string,
  busy = false,
): boolean {
  const cap = planCapability(provider, engineLabel);
  const effectiveOn = cap.supported && active;
  const hidden = provider === "api";
  btn.hidden = hidden;
  btn.disabled = busy || !cap.supported;
  btn.classList.toggle("on", effectiveOn);
  btn.setAttribute("aria-pressed", String(effectiveOn));
  const label = effectiveOn ? t("Plan mode on") : t("Plan");
  const span = btn.querySelector("span");
  if (span) span.textContent = label;
  btn.title = cap.reason;
  btn.setAttribute("aria-label", cap.supported ? label : cap.reason);
  return effectiveOn;
}

/** Extracts plan Markdown from an ExitPlanMode ask, falling back to full/target or prior assistant message. */
export function resolvePlanMarkdown(ask: Ask, messages: Message[]): string {
  if (ask.plan && ask.plan.trim()) return ask.plan;
  if (ask.full && ask.full.trim()) return ask.full;
  const idx = messages.indexOf(ask);
  const searchEnd = idx >= 0 ? idx : messages.length;
  for (let i = searchEnd - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.who === "zeca" && !m.error && m.text.trim()) return m.text;
  }
  return ask.target;
}

export interface ChatPlanCardContext {
  ask: Ask;
  messages: Message[];
  provider: ChatProvider;
  engineLabel: string;
  folder: string | null;
  headingLabel: string;
  backend: Pick<ChatBackend, "savePlan">;
  onAnswer: (answer: ChatAnswer) => void;
  onReply: (feedback: string) => void;
  onToggle: () => void;
}

export interface AccessPickerPaintContext {
  api: boolean;
  provider: ChatProvider;
  engineLabel: string;
  access: ChatAccess;
  accessSaving: boolean;
  accessOpen: boolean;
  accessConfirm: boolean;
  accessFailure: boolean;
  hasSetAccess: boolean;
  isSpecialist: boolean;
  planMode?: boolean;
  planBusy?: boolean;
  onTogglePlan?: () => void;
  button: HTMLButtonElement;
  menu: HTMLElement;
  onSelect: (id: ChatAccess) => void;
  onConfirmFull: () => void;
  onClose: () => void;
  choice: <T extends HTMLElement>(node: T, key: string, selected?: boolean) => T;
  confirmBlock: () => HTMLElement;
}

export function paintAccessPicker(ctx: AccessPickerPaintContext): boolean {
  const caps = chatCaps(ctx.provider);
  const acceptCap = acceptEditsCapability(ctx.provider, ctx.engineLabel);
  const planCap = planCapability(ctx.provider, ctx.engineLabel);
  const planOn = !ctx.api && !!ctx.planMode && planCap.supported;
  const { access: shown, clamped } = effectiveAccessForProvider(ctx.access, ctx.provider);
  const now = ACCESS_OPTIONS.find((a) => a.id === shown) ?? ACCESS_OPTIONS[0];
  ctx.button.hidden = ctx.api;
  ctx.button.disabled = ctx.accessSaving;
  ctx.button.classList.toggle("full", shown === "full");
  ctx.button.classList.toggle("accept-edits", shown === "accept-edits");
  ctx.button.classList.toggle("plan-on", planOn);
  const full = shown === "full";
  ctx.button.replaceChildren(
    ...(planOn ? [icon("list", 12, 2)] : full ? [icon("warning", 12, 2)] : []),
    el("span", { text: planOn ? `${t("Plan")} · ${t(now.label)}` : t(now.label) }),
    icon("chevronDown", 11, 2.2),
  );
  ctx.button.title = planOn
    ? planCap.reason
    : clamped
      ? acceptCap.reason
      : full
        ? t("Full access: commands and edits run without a card. Only what a policy of yours denies is refused.")
        : ctx.isSpecialist
          ? t("Access for this profile")
          : t("Who answers Zeca's cards in this chat.");
  ctx.menu.classList.toggle("on", ctx.accessOpen && !ctx.api);
  if (!ctx.accessOpen) return false;
  const accessIcon = (id: ChatAccess) => {
    if (id === "ask") return icon("circleDot", 14, 1.9);
    if (id === "accept-edits") return icon("pencil", 14, 1.9);
    if (id === "policies") return icon("check", 14, 1.9);
    return icon("warning", 14, 1.9);
  };
  const planItem = ctx.onTogglePlan
    ? (() => {
        const item = el(
          "button",
          {
            class: `menu-item access-item access-row plan-mode-btn${planOn ? " on" : ""}${!planCap.supported ? " disabled" : ""}`,
            onclick: () => {
              if (ctx.planBusy || !planCap.supported) return;
              ctx.onTogglePlan!();
              ctx.onClose();
            },
          },
          el("span", { class: "access-row-ico" }, icon("list", 14, 1.9)),
          el(
            "span",
            { class: "access-text" },
            el("span", { class: "access-name", text: planOn ? t("Plan mode on") : t("Plan") }),
            el("span", { class: "access-about", text: ctx.planBusy && planCap.supported ? t("Plan mode can change once the reply ends.") : planCap.reason }),
          ),
          planOn
            ? el("span", { class: "access-row-check" }, icon("check", 13, 2.2))
            : planShortcut() ? el("kbd", { class: "access-row-kbd", text: planShortcut()! }) : null,
        ) as HTMLButtonElement;
        item.type = "button";
        item.disabled = !!ctx.planBusy || !planCap.supported;
        item.setAttribute("aria-pressed", String(planOn));
        item.title = planCap.reason;
        return ctx.choice(item, "access:plan", planOn);
      })()
    : null;
  ctx.menu.replaceChildren(
    // Why the button shows another choice than the one saved, in words, not only on hover.
    ...(clamped ? [el("p", { class: "access-clamp", text: acceptCap.reason })] : []),
    ...(planItem
      ? [
          planItem,
          el("div", { class: "menu-sep" }),
        ]
      : []),
    ...ACCESS_OPTIONS.map((a) => {
      const unsupported = a.id === "accept-edits" && !caps.acceptEdits;
      const selected = a.id === shown;
      const item = el(
        "button",
        {
          class: `menu-item access-item access-row${a.id === "full" ? " full-opt" : ""}${selected ? " on" : ""}${unsupported ? " disabled" : ""}`,
          onclick: () => {
            if (ctx.accessSaving || !ctx.hasSetAccess || unsupported) return;
            if (a.id === ctx.access) return ctx.onClose();
            if (a.id === "full") return ctx.onConfirmFull();
            ctx.onSelect(a.id);
          },
        },
        el("span", { class: "access-row-ico" }, accessIcon(a.id)),
        el(
          "span",
          { class: "access-text" },
          el("span", { class: "access-name", text: t(a.label) }),
          el("span", { class: "access-about", text: unsupported ? acceptCap.reason : t(a.about) }),
        ),
        selected ? el("span", { class: "access-row-check" }, icon("check", 13, 2.2)) : null,
      );
      item.title = unsupported ? acceptCap.reason : t(a.about);
      item.disabled = ctx.accessSaving || !ctx.hasSetAccess || unsupported;
      return ctx.choice(item, `access:${a.id}`, selected);
    }),
    ...(ctx.accessConfirm ? [ctx.confirmBlock()] : []),
    ...(ctx.accessFailure
      ? [el("p", { class: "access-save-error", text: t("Could not save access. Your previous choice is still active.") })]
      : []),
  );
  ctx.menu.querySelector(".access-save-error")?.setAttribute("role", "alert");
  return ctx.accessConfirm;
}

export function buildChatPlanCard(ctx: ChatPlanCardContext): HTMLElement {
  const acceptCap = acceptEditsCapability(ctx.provider, ctx.engineLabel);
  const planMarkdown = resolvePlanMarkdown(ctx.ask, ctx.messages);
  return renderProposedPlanCard(
    {
      planMarkdown,
      projectFolder: ctx.folder,
      canAcceptEdits: acceptCap.supported,
      acceptEditsReason: acceptCap.supported ? undefined : acceptCap.reason,
      headingLabel: ctx.headingLabel,
      contextLabel: t("Folder"),
      contextValue: ctx.folder ?? t("An empty folder"),
      answer: ctx.ask.answer ?? null,
      cancelled: ctx.ask.cancelled,
      replied: ctx.ask.replied ?? null,
    },
    {
      onAcceptAndEdit: acceptCap.supported ? () => ctx.onAnswer("accept-edits") : undefined,
      onAcceptAsk: () => ctx.onAnswer("allow"),
      onRevisePlan: (feedback) => ctx.onReply(feedback),
      onSavePlan: ctx.folder && ctx.backend.savePlan
        ? (relativePath, content, overwrite) => ctx.backend.savePlan!(ctx.folder!, relativePath, content, overwrite)
        : undefined,
      onToggle: ctx.onToggle,
    },
  );
}
