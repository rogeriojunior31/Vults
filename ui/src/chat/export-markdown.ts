import { copyTextButton } from "../clipboard";
import { el } from "../dom";
import { t } from "../i18n";
import { icon } from "../island/icons";
import { QUICK_TABLE_ROWS, type Message } from "./types";

/** The open conversation as Markdown: its title, then each turn under who said it. Notes,
 *  tools and questions stay out; a reply is copied as written. */
export function conversationMarkdown(
  title: string | undefined,
  messages: readonly Message[],
  recipientName: string,
): string {
  const parts = title ? [`# ${title}`] : [];
  for (const m of messages) {
    if ((m.who !== "you" && m.who !== "zeca") || !m.text.trim()) continue;
    parts.push(`**${m.who === "you" ? t("You") : recipientName}**`, m.text.trim());
  }
  return parts.join("\n\n") + "\n";
}

/** Quick is for short answers: a table past QUICK_TABLE_ROWS rows shows its first ones and offers
 *  the whole of it in the Room, where there is room to read it. */
export function capTables(body: DocumentFragment | HTMLElement, openNest?: () => void): void {
  for (const table of body.querySelectorAll<HTMLTableElement>("table")) {
    const rows = [...table.querySelectorAll<HTMLElement>("tr")].filter(row => row.parentElement?.tagName === "TBODY");
    if (rows.length <= QUICK_TABLE_ROWS) continue;
    for (const row of rows.slice(QUICK_TABLE_ROWS)) row.hidden = true;
    const more = el(
      "button",
      { class: "ghost table-more", onclick: () => openNest?.() },
      el("span", { text: t("See all {n} rows in the Nest", { n: rows.length }) }),
      icon("openOut", 12, 2),
    );
    if (!openNest) more.hidden = true;
    // The table sits in its scrolling region (`.table`), optionally inside `.rich-table-wrap`.
    const region = table.parentElement?.classList.contains("table") ? table.parentElement : table;
    const anchor = region.parentElement?.classList.contains("rich-table-wrap") ? region.parentElement : region;
    anchor.after(more);
  }
}

/** Copies a whole reply, as Markdown: what was written, not how it is drawn. */
export function replyCopyButton(text: string): HTMLElement {
  const button = copyTextButton(text, "msg-tool", t("Copy reply"));
  button.prepend(icon("copy", 12, 2));
  return button;
}

/** Copies the whole open conversation as Markdown. */
export function conversationCopyButton(readMarkdown: () => string): HTMLElement {
  const button = copyTextButton(readMarkdown, "saved-copy", t("Copy this conversation as Markdown"), t("Copy as Markdown"));
  button.prepend(icon("copy", 12, 2));
  return button;
}
