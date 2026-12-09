// The Nest's conversation title: renamed in place, and the step to the conversation above or below in Recent.
import type { ConversationView } from "../../bridge";
import { el } from "../../dom";
import { t } from "../../i18n";

interface TitledChat {
  conversations(): Promise<ConversationView[]>;
  renameConversation(id: number, title: string): Promise<boolean>;
  openConversation(id: number): void;
}

/** A double-click (or F2 with focus) on the title edits it in a field beside it: Enter or leaving
 *  saves, Escape keeps the old name. The field sits next to the title, so a refresh of the title's
 *  text never takes it away mid-typing. */
export function renameOnTitle(title: HTMLElement, chat: () => TitledChat, renamed: () => void): void {
  title.tabIndex = 0;
  title.title = t("Double-click to rename");
  let field: HTMLInputElement | null = null;
  const start = async (): Promise<void> => {
    if (field) return;
    const current = (await chat().conversations().catch(() => [])).find(c => c.current);
    if (!current || field) return;
    const input = el("input", { class: "chat-title-input" }) as HTMLInputElement;
    input.value = current.title;
    input.setAttribute("aria-label", t("Conversation name"));
    field = input;
    let closed = false;
    const close = (save: boolean): void => {
      if (closed) return;
      closed = true;
      const name = input.value.trim();
      input.remove(); title.hidden = false; field = null;
      if (save && name && name !== current.title) {
        title.textContent = name;
        void chat().renameConversation(current.id, name).then(renamed, renamed);
      } else title.focus();
    };
    input.addEventListener("keydown", e => {
      if (e.isComposing) return;
      if (e.key === "Enter") { e.preventDefault(); close(true); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(false); }
    });
    input.addEventListener("blur", () => close(true));
    title.hidden = true;
    title.after(input);
    input.focus();
    input.select();
  };
  title.addEventListener("dblclick", () => void start());
  title.addEventListener("keydown", e => { if (e.key === "F2") { e.preventDefault(); void start(); } });
}

/** Opens the conversation above (-1) or below (1) the current one, in Recent's order: pinned
 *  first, then newest first, archived left out. From a new conversation, down opens the newest. */
export async function stepConversation(chat: TitledChat, step: 1 | -1): Promise<void> {
  const list = (await chat.conversations()).filter(c => !c.archived)
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedMs - a.updatedMs || b.id - a.id);
  const at = list.findIndex(c => c.current);
  const next = at < 0 ? (step > 0 ? list[0] : undefined) : list[at + step];
  if (next) chat.openConversation(next.id);
}
