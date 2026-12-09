import "./rewind.css";
import type { OpenedConversation, RewindPreview, SkippedPath } from "../bridge";
import { diffCounts, renderDiffPreview } from "../cards/diff-preview";
import { el } from "../dom";
import { failure } from "../errors";
import { t, tk } from "../i18n";
import { icon } from "../island/icons";
import type { ChatBackend, Message } from "./types";

/** Every reason the app gives for rewinding the conversation only (app/src/chat/checkpoint_ops.rs, crates/workspace). */
const REWIND_SAID = new Set([
  tk("No file checkpoint was captured for this turn."),
  tk("This conversation has no project folder. Only conversation history can be rewound."),
  tk("This conversation's folder is no longer available. Only conversation history can be rewound."),
  tk("Another active conversation is working in this folder. Only conversation history can be rewound."),
  tk("A subagent is still running in this folder. Only conversation history can be rewound."),
  tk("This folder is not in a Git repository. Only conversation history can be rewound."),
  tk("Could not verify worktree isolation for this folder. Only conversation history can be rewound."),
  tk("File restore is only enabled inside an isolated linked Git worktree, not the main checkout."),
]);
const said = (reason: string) => (REWIND_SAID.has(reason) ? t(reason) : reason);

export interface RewindContext {
  host: HTMLElement;
  backend: ChatBackend;
  generation: () => number;
  isBusy: () => boolean;
  onRewound: (opened: OpenedConversation) => void;
  /** *Edit from here*: the same rewind, and the message's words come back in the composer. */
  edit?: boolean;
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
export function rewindToolButton(onClick: () => void, edit = false): HTMLElement {
  const button = el(
    "button",
    { class: `msg-tool msg-rewind${edit ? " msg-edit-from" : ""}`, onclick: onClick },
    icon(edit ? "pencil" : "retry", 12, 2),
    el("span", { text: edit ? t("Edit from here") : t("Rewind to here") }),
  );
  button.title = edit
    ? t("Go back to before this message, with its words in the composer to change and send again.")
    : t("Rewind conversation and files to this point.");
  return button;
}

/** Why a row has no diff body: the file is still restored. */
function skippedLabel(reason: SkippedPath["reason"]): string {
  switch (reason) {
    case "binary": return t("Binary file");
    case "tooLarge": return t("Too large to show");
    case "symlink": return t("Symbolic link");
    case "folder": return t("Folder");
    default: return t("Not shown");
  }
}

/** Opens the *Rewind to here* modal dialog for `keepTurns` turns. With `undo`, the same dialog
 *  puts back the files saved right before the last file rewind, and leaves the conversation. */
export function openRewindDialog(ctx: RewindContext, keepTurns: number, undo = false): { close: () => void } | null {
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
        undo,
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
      box.append(el("p", { class: "rewind-safety-reason", text: said(current.safety.reason) }));
      return box;
    }
    const diff = current.diff;
    const skipped = current.skipped ?? [];
    const cut = !!diff?.cut;
    if ((!diff || diff.files.length === 0) && skipped.length === 0) {
      // A cut preview never claims the files already match: what was cut may differ.
      box.append(el("p", { class: "rewind-status", text: cut
        ? t("Not every change could be listed here. Restoring still changes those files.")
        : t("Working tree matches this checkpoint already.") }));
      return box;
    }
    const files = diff?.files ?? [];
    const { added, removed } = diff ? diffCounts(diff) : { added: 0, removed: 0 };
    const summary = el(
      "div",
      { class: "rewind-diff-summary" },
      el("span", { text: t("{n} files", { n: files.length + skipped.length }) }),
      el("span", { class: "add", text: `+${added}` }),
      el("span", { class: "del", text: `−${removed}` }),
    );
    const rows = [
      ...files.map((file) => ({ path: file.path, note: `+${file.added} −${file.removed}` })),
      ...skipped.map((row) => ({ path: row.path, note: skippedLabel(row.reason) })),
    ].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const list = el(
      "ul",
      { class: "rewind-file-list" },
      ...rows.map((row) =>
        el(
          "li",
          { class: "rewind-file-row" },
          el("span", { class: "rewind-file-path", text: row.path }),
          el("span", { text: row.note }),
        ),
      ),
    );
    box.append(summary, list);
    if (skipped.length > 0) {
      box.append(el("p", { class: "rewind-status rewind-skipped-note", text: t("Files without a preview are restored too.") }));
    }
    if (cut) {
      box.append(el("p", { class: "rewind-status rewind-cut", text: t("Not every change could be listed here. Restoring still changes those files.") }));
    }
    if (!diff || files.length === 0) return box;
    const previewNode = renderDiffPreview(diff, { open: false });
    if (previewNode) box.append(previewNode);
    return box;
  };

  const paint = () => {
    const summaryText = undo
      ? t("Put back the files as they were right before the last rewind. The conversation stays as it is.")
      : keepTurns === 0
        ? t("Rewind to the start of this conversation.")
        : keepTurns === 1
          ? t("Keep the first {n} turn and discard anything after.", { n: 1 })
          : t("Keep the first {n} turns and discard anything after.", { n: keepTurns });

    const closeBtn = el("button", { class: "icon-btn", onclick: () => { if (!applying) close(); } }, icon("close", 12));
    closeBtn.title = t("Cancel");
    const title = undo ? t("Restore files from before the last rewind") : ctx.edit ? t("Edit from here") : t("Rewind to here");
    const head = el("div", { class: "rewind-head" }, el("h3", { class: "rewind-title", text: title }), closeBtn);
    const summary = el("p", { class: "rewind-summary", text: summaryText });

    const children: HTMLElement[] = [head, summary];
    if (ctx.edit && !undo) children.push(el("p", { class: "rewind-status", text: t("This message and everything after it leave the conversation; its words come back in the composer, to change and send again.") }));
    if (loadError) {
      children.push(el("p", { class: "rewind-error", text: loadError }));
      const cancelOnly = el("button", { class: "btn secondary", text: t("Cancel"), onclick: close }) as HTMLButtonElement;
      if (undo) {
        children.push(el("div", { class: "rewind-actions" }, cancelOnly));
        dialog.replaceChildren(...children);
        return;
      }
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

    if (preview.undoAvailable && !undo) {
      const undoBtn = el("button", {
        class: "btn secondary rewind-undo",
        text: t("Review them"),
        onclick: () => {
          if (applying) return;
          close();
          openRewindDialog(ctx, keepTurns, true);
        },
      }) as HTMLButtonElement;
      undoBtn.disabled = applying;
      children.push(el("div", { class: "rewind-undo-box" },
        el("p", { class: "rewind-status", text: t("The files from right before the last rewind are saved and can be put back.") }),
        undoBtn));
    }

    if (!preview.engineCanRollback && !undo) {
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
      text: applying ? t("Rewinding…") : undo ? t("Restore files") : t("Rewind conversation and files"),
      onclick: () => void runRewind(true),
    }) as HTMLButtonElement;
    const filesAllowed = preview.safety.kind === "conversationAndFiles";
    withFilesBtn.disabled = applying || !preview.engineCanRollback || !filesAllowed;
    if (!filesAllowed && preview.safety.kind === "conversationOnly") {
      withFilesBtn.title = said(preview.safety.reason);
    }

    // Without a preview to check against, files are never restored.
    if (!preview.mark) withFilesBtn.disabled = true;
    children.push(undo
      ? el("div", { class: "rewind-actions" }, cancelBtn, withFilesBtn)
      : el("div", { class: "rewind-actions" }, cancelBtn, convOnlyBtn, withFilesBtn));
    dialog.replaceChildren(...children);
  };

  paint();
  ctx.host.append(backdrop);

  void ctx.backend
    .rewindPreview(keepTurns, undo)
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
