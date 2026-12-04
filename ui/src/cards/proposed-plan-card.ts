// Proposed plan approval card (`ExitPlanMode` in Chat): collapsible Markdown preview, Copy,
// Save to project… with overwrite confirmation, Allow and accept edits, Allow (ask on edits),
// and Change plan… revision instructions.
import { el } from "../dom";
import { t } from "../i18n";
import { icon } from "../island/icons";
import { renderFull } from "../island/markdown";

export interface ProposedPlanCardModel {
  planMarkdown: string;
  projectFolder?: string | null;
  canAcceptEdits: boolean;
  acceptEditsReason?: string;
  headingLabel: string;
  contextLabel: string;
  contextValue: string;
  defaultFilename?: string;
  answer?: "allow" | "deny" | "always" | "accept-edits" | null;
  cancelled?: boolean;
  replied?: string | null;
}

export interface ProposedPlanCardActions {
  onAcceptAndEdit?(): void;
  onAcceptAsk(): void;
  onRevisePlan(feedback: string): void;
  onCopy?(markdown: string): Promise<void> | void;
  onSavePlan?(relativePath: string, content: string, overwrite: boolean): Promise<{ relativePath: string }>;
  onToggle?(): void;
}

/** Suggests a clean project-relative plan filename under `docs/plans/` from the first heading. */
export function suggestPlanFilename(markdown: string): string {
  const firstHeading = markdown
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => /^#{1,6}\s+/.test(l))
    ?.replace(/^#{1,6}\s+/, "")
    .replace(/[`*_~[\]()#]/g, "")
    .trim()
    .toLowerCase();
  const slug = (firstHeading ?? "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `docs/plans/${slug || "plan"}.md`;
}

function isOverwriteError(error: unknown): boolean {
  const msg = String(error ?? "").toLowerCase();
  return msg.includes("already exists") || msg.includes("exists in this project");
}

function createCopyAction(markdown: string, onCopy?: (md: string) => Promise<void> | void): HTMLButtonElement {
  const label = el("span", { text: t("Copy") });
  label.setAttribute("role", "status");
  const button = el("button", { class: "proposed-plan-tool plan-copy-btn" }, icon("copy", 12, 2), label) as HTMLButtonElement;
  button.type = "button";
  button.title = t("Copy plan");
  button.setAttribute("aria-label", t("Copy plan"));
  let timer: number | undefined;
  let busy = false;
  button.addEventListener("click", () => {
    if (busy) return;
    busy = true;
    window.clearTimeout(timer);
    void Promise.resolve()
      .then(() => {
        if (onCopy) return onCopy(markdown);
        if (!navigator?.clipboard) throw new Error("Clipboard unavailable");
        return navigator.clipboard.writeText(markdown);
      })
      .then(
        () => {
          label.textContent = t("Copied");
          button.title = t("Copied");
        },
        () => {
          label.textContent = t("Copy failed. Try again.");
          button.title = t("Copy failed. Try again.");
        },
      )
      .finally(() => {
        busy = false;
        timer = window.setTimeout(() => {
          label.textContent = t("Copy");
          button.title = t("Copy plan");
        }, 2500);
      });
  });
  return button;
}

/** Renders the proposed implementation plan card for Chat. */
export function renderProposedPlanCard(
  model: ProposedPlanCardModel,
  actions: ProposedPlanCardActions,
): HTMLElement {
  const markdown = model.planMarkdown.trim();
  const needsCollapse = markdown.split(/\r?\n/).length > 14 || markdown.length > 700;
  let expanded = false;
  let saveOpen = false;
  let revising = false;
  let overwriteArmed = false;
  let saveFilename = model.defaultFilename || suggestPlanFilename(markdown);
  let saveWarning: string | null = null;
  let saveError: string | null = null;
  let savedPath: string | null = null;

  const body = el("div", {
    class: `plan-body md${needsCollapse ? " is-collapsed" : ""}`,
  });
  body.append(renderFull(markdown || t("No plan details provided.")));

  const expandBtn = needsCollapse
    ? (el("button", {
        class: "plan-expand-btn",
        text: t("Show full plan"),
        onclick: () => {
          expanded = !expanded;
          body.classList.toggle("is-collapsed", !expanded);
          body.classList.toggle("is-expanded", expanded);
          expandBtn!.textContent = expanded ? t("Collapse") : t("Show full plan");
          expandBtn!.setAttribute("aria-expanded", String(expanded));
          actions.onToggle?.();
        },
      }) as HTMLButtonElement)
    : null;
  if (expandBtn) {
    expandBtn.type = "button";
    expandBtn.setAttribute("aria-expanded", "false");
  }

  const previewWrap = el("div", { class: "plan-preview-wrap" }, body, expandBtn);

  const saveStatusSlot = el("div", { class: "plan-save-slot" });
  const savePanelSlot = el("div", { class: "plan-save-panel-slot" });
  const actionsSlot = el("div", { class: "plan-actions-slot" });

  const canSave = !!model.projectFolder && !!actions.onSavePlan;
  const saveTrigger = el(
    "button",
    {
      class: "proposed-plan-tool plan-save-trigger",
      onclick: () => {
        if (!canSave) return;
        saveOpen = !saveOpen;
        saveWarning = null;
        saveError = null;
        overwriteArmed = false;
        renderSavePanel();
        actions.onToggle?.();
      },
    },
    icon("file", 12, 2),
    el("span", { text: t("Save to project…") }),
  ) as HTMLButtonElement;
  saveTrigger.type = "button";
  saveTrigger.disabled = !canSave;
  saveTrigger.title = canSave
    ? t("Save this plan as a Markdown file inside the project folder.")
    : t("Choose a project folder first to save this plan.");

  const copyTrigger = createCopyAction(markdown, actions.onCopy);

  function renderSaveStatus() {
    saveStatusSlot.replaceChildren(
      ...(savedPath
        ? [
            el(
              "div",
              { class: "plan-save-status" },
              icon("check", 12, 2.4),
              el("span", { text: t("Saved to {path}", { path: savedPath }) }),
            ),
          ]
        : []),
    );
  }

  function renderSavePanel() {
    if (!saveOpen || !actions.onSavePlan) {
      savePanelSlot.replaceChildren();
      return;
    }
    const input = el("input", { class: "plan-save-input" }) as HTMLInputElement;
    input.type = "text";
    input.value = saveFilename;
    input.setAttribute("aria-label", t("Plan file name"));
    input.oninput = () => {
      saveFilename = input.value;
      saveWarning = null;
      saveError = null;
      overwriteArmed = false;
    };

    const submit = async () => {
      const target = input.value.trim();
      saveFilename = target;
      saveError = null;
      if (!target) {
        saveError = t("Enter a file name for the plan.");
        renderSavePanel();
        return;
      }
      saveBtn.disabled = true;
      try {
        const result = await actions.onSavePlan!(target, markdown, overwriteArmed);
        savedPath = result.relativePath;
        saveOpen = false;
        overwriteArmed = false;
        saveWarning = null;
        renderSaveStatus();
        renderSavePanel();
        actions.onToggle?.();
      } catch (err) {
        saveBtn.disabled = false;
        if (!overwriteArmed && isOverwriteError(err)) {
          overwriteArmed = true;
          saveWarning = t("That file already exists in this project. Confirm to overwrite it.");
          renderSavePanel();
          actions.onToggle?.();
          return;
        }
        saveError = err instanceof Error ? err.message : String(err);
        renderSavePanel();
        actions.onToggle?.();
      }
    };

    const saveBtn = el("button", {
      class: `btn ${overwriteArmed ? "primary" : "secondary"} plan-save-confirm`,
      text: overwriteArmed ? t("Confirm overwrite") : t("Save"),
      onclick: () => void submit(),
    }) as HTMLButtonElement;
    saveBtn.type = "button";

    const cancelBtn = el("button", {
      class: "btn ghost-btn plan-save-cancel",
      text: t("Cancel"),
      onclick: () => {
        saveOpen = false;
        overwriteArmed = false;
        saveWarning = null;
        saveError = null;
        renderSavePanel();
        actions.onToggle?.();
      },
    }) as HTMLButtonElement;
    cancelBtn.type = "button";

    input.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        void submit();
      } else if (e.key === "Escape") {
        e.stopPropagation();
        cancelBtn.click();
      }
    };

    const panel = el(
      "div",
      { class: "plan-save-panel" },
      el("span", {
        class: "plan-save-folder",
        text: t("Save inside {folder}", { folder: model.projectFolder ?? "" }),
      }),
      el("div", { class: "plan-save-row" }, input, saveBtn, cancelBtn),
      saveWarning
        ? el("div", { class: "plan-save-warning" }, icon("warning", 12, 2), el("span", { text: saveWarning }))
        : null,
      saveError ? el("div", { class: "plan-save-error", text: saveError }) : null,
    );
    savePanelSlot.replaceChildren(panel);
  }

  const settledLabels: Record<"allow" | "deny" | "always" | "accept-edits", string> = {
    "accept-edits": t("Allowed and accepting edits"),
    allow: t("Allowed (asking on edits)"),
    always: t("Allowed for this conversation"),
    deny: t("Plan changes requested"),
  };

  function renderActions() {
    if (model.answer) {
      const labelText = model.cancelled
        ? t("Cancelled")
        : model.replied
          ? t("Plan changes sent: {text}", { text: model.replied })
          : settledLabels[model.answer];
      actionsSlot.replaceChildren(
        el(
          "div",
          { class: `settled-label ${model.answer === "deny" ? "deny" : "allow"}` },
          icon(model.answer === "deny" ? "close" : "check", 12, 2.6),
          el("span", { text: labelText }),
        ),
      );
      return;
    }

    if (revising) {
      const input = el("textarea", { class: "other-input plan-revise" }) as HTMLTextAreaElement;
      input.placeholder = t("What should change in this plan?");
      input.maxLength = 2000;
      const send = () => {
        const text = input.value.trim();
        if (!text) return;
        revising = false;
        actions.onRevisePlan(text);
      };
      const backBtn = el("button", {
        class: "btn secondary plan-revise-back",
        text: t("Back"),
        onclick: () => {
          revising = false;
          renderActions();
          actions.onToggle?.();
        },
      }) as HTMLButtonElement;
      backBtn.type = "button";
      const sendBtn = el("button", {
        class: "btn primary plan-revise-send",
        text: t("Send changes"),
        onclick: send,
      }) as HTMLButtonElement;
      sendBtn.type = "button";
      input.onkeydown = (e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send();
        if (e.key === "Escape") {
          e.stopPropagation();
          backBtn.click();
        }
      };
      actionsSlot.replaceChildren(
        el("div", { class: "plan-revise-panel" }, input, el("div", { class: "actions" }, backBtn, sendBtn)),
      );
      queueMicrotask(() => input.focus?.());
      return;
    }

    const acceptEditBtn = model.canAcceptEdits && actions.onAcceptAndEdit
      ? Object.assign(
          el("button", {
            class: "btn primary plan-allow-accept-edits",
            text: t("Allow and accept edits"),
            onclick: () => actions.onAcceptAndEdit?.(),
          }),
          {
            type: "button",
            title: t("Approve this plan and auto-allow safe in-project file edits for the rest of the session."),
          },
        )
      : null;

    const acceptAskBtn = Object.assign(
      el("button", {
        class: `btn ${acceptEditBtn ? "secondary" : "primary"} plan-allow-ask`,
        text: t("Allow (ask on edits)"),
        onclick: () => actions.onAcceptAsk(),
      }),
      {
        type: "button",
        title: t("Approve this plan and continue asking before editing files."),
      },
    );

    const changeBtn = Object.assign(
      el("button", {
        class: "btn ghost-btn plan-change-btn",
        text: t("Change plan…"),
        onclick: () => {
          revising = true;
          renderActions();
          actions.onToggle?.();
        },
      }),
      { type: "button" },
    );

    const capNote = !model.canAcceptEdits && model.acceptEditsReason
      ? el("p", { class: "plan-capability-note", text: model.acceptEditsReason })
      : null;

    actionsSlot.replaceChildren(
      ...(capNote ? [capNote] : []),
      el("div", { class: "actions" }, acceptEditBtn, acceptAskBtn, changeBtn),
    );
  }

  renderSaveStatus();
  renderSavePanel();
  renderActions();

  const card = el(
    "div",
    { class: `ask proposed-plan-card${model.answer ? ` ${model.answer === "deny" ? "deny" : "allow"}` : ""}` },
    el(
      "div",
      { class: "proposed-plan-head" },
      el(
        "span",
        { class: "ask-heading" },
        el("span", {
          class: "ask-state",
          text: model.answer ? t("Plan answered") : t("Proposed plan"),
        }),
        el("span", { class: "label", text: model.headingLabel }),
      ),
      el("div", { class: "proposed-plan-tools" }, copyTrigger, saveTrigger),
    ),
    el("div", { class: "ask-context" }, el("span", { text: model.contextLabel }), el("code", { text: model.contextValue })),
    previewWrap,
    saveStatusSlot,
    savePanelSlot,
    actionsSlot,
  );

  if (model.answer) {
    const summaryLabel = model.cancelled ? t("Cancelled") : settledLabels[model.answer];
    const receipt = el(
      "details",
      { class: "approval-receipt" },
      el("summary", { text: `${summaryLabel} · ${t("Proposed plan")}` }),
      card,
    );
    if (actions.onToggle) receipt.addEventListener("toggle", () => actions.onToggle?.());
    return receipt;
  }
  return card;
}
