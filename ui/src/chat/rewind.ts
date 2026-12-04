import "./rewind.css";
import type { OpenedConversation, RewindPreview } from "../bridge";
import { diffCounts, renderDiffPreview } from "../cards/diff-preview";
import { el } from "../dom";
import { failure } from "../errors";
import { t } from "../i18n";
import { icon } from "../island/icons";
import type { ChatBackend, Message } from "./types";

export interface RewindContext {
  host: HTMLElement;
  backend: ChatBackend;
  generation: () => number;
  isBusy: () => boolean;
  onRewound: (opened: OpenedConversation) => void;
}

/** Counts how many user turns precede `target` in `messages` (also the number of turns kept when
 *  rewinding before a `you` message, or after a `zeca` reply within that turn). */
export function turnCountUpTo(messages: Message[], target: Message): number {
  const index = messages.indexOf(target);
  if (index <= 0) return 0;
  let turns = 0;
  for (let i = 0; i < index; i++) {
    if (messages[i].who === "you") turns++;
  }
  return turns;
}

/** Toolbar button placed on user and assistant turns when the backend supports checkpoints/rewind. */
export function rewindToolButton(onClick: () => void): HTMLElement {
  const button = el(
    "button",
    { class: "msg-tool msg-rewind", onclick: onClick },
    icon("retry", 12, 2),
    el("span", { text: t("Rewind to here") }),
  );
  button.title = t("Rewind conversation and files to this point.");
  return button;
}

/** Opens the *Rewind to here* modal dialog for `keepTurns` turns. */
export function openRewindDialog(ctx: RewindContext, keepTurns: number): { close: () => void } | null {
  if (ctx.isBusy() || !ctx.backend.rewindPreview || !ctx.backend.rewind) return null;

  let closed = false;
  let applying = false;
  let preview: RewindPreview | null = null;
  let loadError = "";
  let applyError = "";

  const backdrop = el("div", { class: "rewind-backdrop" });
  const dialog = el("div", { class: "rewind-dialog" });
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-label", t("Rewind to here"));
  backdrop.append(dialog);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !applying) {
      event.preventDefault();
      close();
    }
  };

  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKeyDown);
    backdrop.remove();
  };

  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop && !applying) close();
  });
  document.addEventListener("keydown", onKeyDown);

  const runRewind = async (restoreFiles: boolean) => {
    if (applying || !ctx.backend.rewind) return;
    applying = true;
    applyError = "";
    paint();
    try {
      const opened = await ctx.backend.rewind(
        keepTurns,
        restoreFiles,
        restoreFiles ? (preview?.mark ?? null) : null,
        ctx.generation(),
      );
      if (closed) return;
      close();
      ctx.onRewound(opened);
    } catch (error) {
      if (closed) return;
      applying = false;
      applyError = failure(t("Could not rewind this conversation."), error);
      paint();
    }
  };

  const renderFilesSection = (current: RewindPreview): HTMLElement => {
    const box = el("div", { class: "rewind-files-box" });
    if (current.safety.kind === "conversationOnly") {
      box.append(el("p", { class: "rewind-safety-reason", text: current.safety.reason }));
      return box;
    }
    const diff = current.diff;
    if (!diff || diff.files.length === 0) {
      box.append(el("p", { class: "rewind-status", text: t("Working tree matches this checkpoint already.") }));
      if (diff?.cut) {
        box.append(el("p", { class: "rewind-status", text: t("Only the start of this change: the rest was too long to keep.") }));
      }
      return box;
    }
    const { added, removed } = diffCounts(diff);
    const summary = el(
      "div",
      { class: "rewind-diff-summary" },
      el("span", { text: t("{n} files", { n: diff.files.length }) }),
      el("span", { class: "add", text: `+${added}` }),
      el("span", { class: "del", text: `−${removed}` }),
    );
    const list = el(
      "ul",
      { class: "rewind-file-list" },
      ...diff.files.map((file) =>
        el(
          "li",
          { class: "rewind-file-row" },
          el("span", { class: "rewind-file-path", text: file.path }),
          el("span", { text: `+${file.added} −${file.removed}` }),
        ),
      ),
    );
    box.append(summary, list);
    const previewNode = renderDiffPreview(diff, { open: false });
    if (previewNode) box.append(previewNode);
    return box;
  };

  const paint = () => {
    const summaryText =
      keepTurns === 0
        ? t("Rewind to the start of this conversation.")
        : keepTurns === 1
          ? t("Keep the first {n} turn and discard anything after.", { n: 1 })
          : t("Keep the first {n} turns and discard anything after.", { n: keepTurns });

    const closeBtn = el("button", { class: "icon-btn", onclick: () => { if (!applying) close(); } }, icon("close", 12));
    closeBtn.title = t("Cancel");
    const head = el("div", { class: "rewind-head" }, el("h3", { class: "rewind-title", text: t("Rewind to here") }), closeBtn);
    const summary = el("p", { class: "rewind-summary", text: summaryText });

    const children: HTMLElement[] = [head, summary];
    if (loadError) {
      children.push(el("p", { class: "rewind-error", text: loadError }));
      const convOnly = el("button", {
        class: "btn secondary rewind-conv-only",
        text: applying ? t("Rewinding…") : t("Rewind conversation only"),
        onclick: () => void runRewind(false),
      }) as HTMLButtonElement;
      convOnly.disabled = applying;
      const cancelBtn = el("button", { class: "btn secondary", text: t("Cancel"), onclick: close }) as HTMLButtonElement;
      cancelBtn.disabled = applying;
      children.push(el("div", { class: "rewind-actions" }, cancelBtn, convOnly));
      dialog.replaceChildren(...children);
      return;
    }

    if (!preview) {
      children.push(el("p", { class: "rewind-status", text: t("Checking rewind safety…") }));
      const cancelBtn = el("button", { class: "btn secondary", text: t("Cancel"), onclick: close });
      children.push(el("div", { class: "rewind-actions" }, cancelBtn));
      dialog.replaceChildren(...children);
      return;
    }

    children.push(renderFilesSection(preview));

    if (!preview.engineCanRollback) {
      children.push(
        el("p", {
          class: "rewind-error",
          text: t("This engine session cannot roll back right now. Finish or stop any active turn first."),
        }),
      );
    }
    if (applyError) {
      children.push(el("p", { class: "rewind-error", text: applyError }));
    }

    const cancelBtn = el("button", { class: "btn secondary", text: t("Cancel"), onclick: close }) as HTMLButtonElement;
    cancelBtn.disabled = applying;

    const convOnlyBtn = el("button", {
      class: "btn secondary rewind-conv-only",
      text: applying ? t("Rewinding…") : t("Rewind conversation only"),
      onclick: () => void runRewind(false),
    }) as HTMLButtonElement;
    convOnlyBtn.disabled = applying || !preview.engineCanRollback;

    const withFilesBtn = el("button", {
      class: "btn primary rewind-with-files",
      text: applying ? t("Rewinding…") : t("Rewind conversation and files"),
      onclick: () => void runRewind(true),
    }) as HTMLButtonElement;
    const filesAllowed = preview.safety.kind === "conversationAndFiles";
    withFilesBtn.disabled = applying || !preview.engineCanRollback || !filesAllowed;
    if (!filesAllowed && preview.safety.kind === "conversationOnly") {
      withFilesBtn.title = preview.safety.reason;
    }

    children.push(el("div", { class: "rewind-actions" }, cancelBtn, convOnlyBtn, withFilesBtn));
    dialog.replaceChildren(...children);
  };

  paint();
  ctx.host.append(backdrop);

  void ctx.backend
    .rewindPreview(keepTurns)
    .then((result) => {
      if (closed) return;
      preview = result;
      paint();
    })
    .catch((error) => {
      if (closed) return;
      loadError = failure(t("Could not load rewind preview."), error);
      paint();
    });

  return { close };
}
