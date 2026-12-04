// Shared Chat decision card renderer ready for Chat's `askNode` wiring.
import { el } from "../dom";
import { t } from "../i18n";
import { clickOnly } from "../island/allow-key";
import { icon } from "../island/icons";
import type { Diff } from "../view.gen";
import { renderDiffPreview } from "./diff-preview";
import { isArmed, markArmed } from "./arming";

export interface ChatAskQuestion {
  question: string;
  options: string[];
}

export interface ChatAskCardModel {
  tool: string;
  target: string;
  full?: string | null;
  description?: string | null;
  added?: number;
  removed?: number;
  diff?: Diff | null;
  always?: boolean;
  outside?: string | null;
  fetches?: boolean;
  questions?: ChatAskQuestion[];
  picks?: Record<number, string> | string[];
  answer?: "allow" | "deny" | "always" | "accept-edits" | null;
  cancelled?: boolean;
  replied?: string | null;
  contextLabel: string;
  contextValue: string;
  headingLabel: string;
  /** The request's id: answers in the card's first moments are ignored (rule 2). */
  armKey?: string;
}

export interface ChatAskCardActions {
  keys: Record<string, string>;
  onAnswer(answer: "allow" | "deny" | "always"): void;
  onPickOption(questionIndex: number, option: string): void;
  onToggle?(): void;
}

/** Renders a Chat permission or question card, including pre-approval diff hunks when present. */
export function renderChatAskCard(model: ChatAskCardModel, actions: ChatAskCardActions): HTMLElement {
  const diff = model.added || model.removed
    ? el("span", { class: "diff" }, el("span", { class: "add", text: `+${model.added ?? 0}` }), el("span", { class: "del", text: `−${model.removed ?? 0}` }))
    : null;
  const armed = () => !model.armKey || isArmed(model.armKey, "chat");
  const kbd = (k: string | undefined) => (k ? el("span", { class: "kbd", text: k }) : null);
  const btn = (text: string, kind: string, answer: "allow" | "deny" | "always", keys: string | undefined) =>
    el("button", { class: `btn ${kind}`, onclick: () => { if (armed()) actions.onAnswer(answer); } }, el("span", { text }), kbd(keys));
  const always = btn(t("Always in this chat"), "secondary", "always", undefined);
  always.title = t("Allows this exact command again, without asking, until this conversation ends. A different command still asks.");
  const settled: Record<"allow" | "deny" | "always" | "accept-edits", string> = {
    allow: t("Allowed"),
    deny: t("Denied"),
    always: t("Allowed for this conversation"),
    "accept-edits": t("Allowed and accepting edits"),
  };
  const asking = !!model.questions?.length;
  const questions = asking
    ? el(
        "div",
        { class: "ask-questions" },
        ...model.questions!.map((q, i) => {
          const node = el(
            "div",
            { class: "ask-question" },
            el("p", { class: "ask-question-text", text: q.question }),
            el(
              "div",
              { class: "ask-options" },
              ...q.options.map((option, optionIndex) => {
                const picked = model.picks?.[i] === option;
                const b = el("button", { class: `btn ${picked ? "primary" : "secondary"}`, text: option, onclick: () => { if (armed()) actions.onPickOption(i, option); } });
                b.disabled = !!model.answer;
                const keycap = optionIndex < 9 ? el("kbd", { class: "ask-keycap", text: String(optionIndex + 1) }) : null;
                return el("span", { class: "ask-option-row" }, b, keycap);
              }),
            ),
          );
          if (model.picks?.[i]) node.dataset.picked = "true";
          return node;
        }),
        model.answer ? null : el("p", { class: "ask-hint", text: t("Or type your own answer below and press Enter.") }),
      )
    : null;

  const operation = el("pre", { class: "code", text: model.full ? `${model.tool} · ${model.full}` : model.target });
  operation.tabIndex = 0;
  operation.setAttribute("role", "region");
  operation.setAttribute("aria-label", t("Code"));

  const resolvedClass = model.answer === "always" || model.answer === "accept-edits" ? "allow" : model.answer;
  const card = el(
    "div",
    { class: `ask${resolvedClass ? ` ${resolvedClass}` : ""}` },
    el(
      "div",
      { class: "who" },
      el(
        "span",
        { class: "ask-heading" },
        el("span", {
          class: "ask-state",
          text: asking ? (model.answer ? t("Question answered") : t("Question")) : model.answer ? t("Permission answered") : t("Permission required"),
        }),
        el("span", { class: "label", text: model.headingLabel }),
      ),
      diff,
    ),
    el("div", { class: "ask-context" }, el("span", { text: model.contextLabel }), el("code", { text: model.contextValue })),
    ...(model.outside
      ? [el("div", { class: "ask-outside", text: t("This conversation read content from outside ({tool}). It may be steering this request: check it carefully.", { tool: model.outside === "attachments" ? t("Attachments") : model.outside }) })]
      : []),
    ...(model.fetches
      ? [el("div", { class: "ask-outside ask-fetches", text: t("{tool} reads content from outside this computer. What it reads may try to steer this conversation: check the requests that follow carefully.", { tool: model.tool }) })]
      : []),
    ...(model.description && !asking ? [el("div", { class: "ask-what", text: model.description })] : []),
    asking ? questions : operation,
    asking ? null : renderDiffPreview(model.diff, { onToggle: actions.onToggle }),
    model.answer
      ? el(
          "div",
          { class: `settled-label ${resolvedClass}` },
          icon(model.answer === "deny" ? "close" : "check", 12, 2.6),
          el("span", { text: model.cancelled ? t("Cancelled") : model.replied ? t("Answered: {text}", { text: model.replied }) : settled[model.answer] }),
        )
      : el(
          "div",
          { class: "actions" },
          asking ? null : btn(t("Deny"), !model.always || model.outside ? "primary" : "secondary", "deny", actions.keys.deny),
          asking
            ? btn(t("Skip the question"), "secondary", "deny", undefined)
            : !model.always || model.outside
              ? (() => { const b = btn(t("Allow"), "secondary allow-by-click", "allow", undefined); b.append(clickOnly()); return b; })()
              : btn(t("Allow"), "primary", "allow", actions.keys.allow),
          model.always ? el("details", { class: "ask-more" }, el("summary", { class: "btn secondary", text: t("More choices") }), always) : null,
        ),
  );

  if (!model.answer && model.armKey) markArmed(card, model.armKey, "chat");
  if (model.answer) {
    const receipt = el("details", { class: "approval-receipt" }, el("summary", { text: `${model.cancelled ? t("Cancelled") : settled[model.answer]} · ${model.tool}` }), card);
    if (actions.onToggle) receipt.addEventListener("toggle", () => actions.onToggle?.());
    return receipt;
  }
  return card;
}
