// The chat's Conversations menu: the saved conversations (pinned first, archived left to the Nest),
// rename in place, delete on a second click, copy as Markdown and continue in a new one. It only
// draws; the panel owns the list, the pending write and what each action does.
import type { ConversationView } from "../bridge";
import { el } from "../dom";
import { locale, t } from "../i18n";
import { icon } from "../island/icons";
import { conversationCopyButton } from "./export-markdown";
import { folderName } from "./folder-menu";
import { scheduledBadge } from "./scheduled-mark";

export interface HistoryMenuView {
  saved: ConversationView[];
  renaming: number | null;
  renameDraft: string | null;
  deleting: number | null;
  /** A rename or delete on its way: every row waits for it. */
  pending: boolean;
  error: string;
  /** The open conversation as Markdown, when something was said in it. */
  markdown: (() => string) | null;
  canContinue: boolean;
  /** The panel's roving-focus marker for a menu item. */
  choice: <T extends HTMLElement>(node: T, key: string, selected?: boolean) => T;
}

export interface HistoryMenuActions {
  open: (id: number) => void;
  startRename: (id: number) => void;
  draftRename: (text: string) => void;
  rename: (id: number, title: string) => void;
  cancelRename: () => void;
  startDelete: (id: number) => void;
  remove: (id: number) => void;
  continueNew: () => void;
}

export function renderHistoryMenu(v: HistoryMenuView, on: HistoryMenuActions): HTMLElement[] {
  const { choice } = v;
  const row = (c: ConversationView): HTMLElement => {
    const place = c.folder ? t("{engine} in {folder}", { engine: c.label, folder: folderName(c.folder) }) : c.label;
    // When it was last used tells two conversations of the same title apart.
    const when = c.updatedMs ? new Date(c.updatedMs).toLocaleDateString(locale(), { day: "numeric", month: "short" }) : "";
    const where = when ? `${place} · ${when}` : place;
    if (v.renaming === c.id) {
      const input = document.createElement("input");
      input.className = "rename";
      input.setAttribute("aria-label", t("Rename"));
      input.dataset.choice = `rename:${c.id}`;
      input.value = v.renameDraft ?? c.title;
      input.disabled = v.pending;
      input.addEventListener("input", () => on.draftRename(input.value));
      input.addEventListener("keydown", (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === "Enter") {
          e.preventDefault();
          on.draftRename(input.value);
          const title = input.value.trim();
          if (title) on.rename(c.id, title);
        } else if (e.key === "Escape") {
          // The island's own Escape closes the chat: this one only ends the renaming.
          e.stopPropagation();
          if (!v.pending) on.cancelRename();
        }
      });
      queueMicrotask(() => input.focus());
      return el("div", { class: "saved-row" }, input);
    }
    const edit = el("button", { class: "ghost icon", onclick: () => { if (!v.pending) on.startRename(c.id); } });
    edit.append(icon("pencil", 12, 2));
    edit.title = t("Rename");
    edit.setAttribute("aria-label", t("Rename {title}", { title: c.title }));
    const remove = v.deleting === c.id
      ? el("button", { class: "ghost danger", text: t("Delete"), onclick: () => on.remove(c.id) })
      : el("button", { class: "ghost icon", onclick: () => { if (!v.pending) on.startDelete(c.id); } });
    if (v.deleting !== c.id) {
      // A bin, not a cross: a cross reads as "close", and this one deletes (after a second click).
      remove.append(icon("trash", 12, 2));
      remove.title = t("Delete");
      remove.setAttribute("aria-label", t("Delete {title}", { title: c.title }));
    }
    edit.disabled = remove.disabled = v.pending;
    choice(edit, `rename-button:${c.id}`);
    choice(remove, `delete:${c.id}`);
    return el("div", { class: `saved-row${c.current ? " on" : ""}` },
      choice(el("button", { class: "saved-open", onclick: () => on.open(c.id) },
        el("span", { class: "saved-title" }, c.pinned ? icon("pin", 11, 2) : null, document.createTextNode(c.title), c.schedule ? scheduledBadge(c.schedule) : null),
        el("span", { class: "saved-where", text: where }),
      ), `conversation:${c.id}`),
      edit,
      remove,
    );
  };
  // Archived ones live in the Nest's Archived list; pinned ones come first. Quick keeps fifty.
  const listed = [...v.saved.filter(c => c.pinned && !c.archived), ...v.saved.filter(c => !c.pinned && !c.archived)].slice(0, 50);
  // Copy thread: the open conversation as Markdown, what was said, not how it is drawn.
  const copy = v.markdown ? conversationCopyButton(v.markdown) : null;
  // A long conversation goes on in a fresh one that starts from what was said.
  const goOn = v.canContinue
    ? el("button", { class: "saved-copy saved-continue", onclick: on.continueNew }, icon("branch", 12, 2), el("span", { text: t("Continue in a new conversation") }))
    : null;
  if (goOn) goOn.title = t("A new conversation in the same folder, with the same engine, starts from what was said here. This one stays as it is.");
  const error = v.error ? el("span", { class: "saved-empty", text: v.error }) : null;
  error?.setAttribute("role", "alert");
  return [
    el("span", { class: "menu-label", text: t("Conversations") }),
    ...(copy ? [copy] : []),
    ...(goOn ? [goOn] : []),
    ...(error ? [error] : []),
    ...(listed.length ? listed.map(row) : [el("span", { class: "saved-empty", text: t("No saved conversations yet.") })]),
  ];
}
