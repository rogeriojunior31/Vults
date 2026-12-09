// The card waiting on the user sits by the composer, as in any chat; its receipt stays in the log.
// And a reply's links and files, drawn as DOM only (island/markdown.ts), open here on a click.
import { el } from "../dom";
import "./approval-dock.css";
import { locale, t } from "../i18n";
import { icon } from "../island/icons";

export class ApprovalDock {
  readonly element = el("div", { class: "approval-dock" });
  private holders = new WeakMap<object, HTMLElement>();

  /** Where a waiting card sits in the log: the same empty node each paint, so the log is not rebuilt. */
  holder(ask: object): HTMLElement {
    let holder = this.holders.get(ask);
    if (!holder) this.holders.set(ask, holder = el("span", { class: "chat-hidden" }));
    return holder;
  }

  readonly queue = el("div", { class: "approval-queue" });
  private queueKey = "";
  /** Other conversations a card waits in: a line each over the composer that opens it. */
  readonly elsewhere = el("div", { class: "approval-elsewhere" });
  private elsewhereKey = "";
  private card: HTMLElement | null = null;

  /** Takes the conversation list as read, and passes it on unchanged. */
  noteElsewhere<C extends { id: number; title: string; current: boolean; waiting?: boolean }>(list: C[], open: (id: number) => void): C[] {
    const waiting = list.filter(c => c.waiting && !c.current).slice(0, 3);
    const key = JSON.stringify([locale(), waiting.map(c => [c.id, c.title])]);
    if (key !== this.elsewhereKey) {
      this.elsewhereKey = key;
      this.elsewhere.replaceChildren(...waiting.map(c => el("div", { class: "approval-elsewhere-row" }, icon("lock", 13),
        el("strong", { class: "approval-elsewhere-label", text: t("Waiting for you") }),
        el("span", { class: "approval-elsewhere-text", text: c.title || t("Untitled") }),
        el("button", { class: "approval-elsewhere-open", text: t("Open conversation"), onclick: () => open(c.id) }))));
      this.place();
    }
    return list;
  }

  /** Which of the waiting cards shows, its arrows, and Permissions; selecting answers nothing. */
  paintQueue(ids: string[], index: number, act: { select: (step: number) => void; review: () => void; openSettings?: () => void }): void {
    const key = JSON.stringify([locale(), index, ids]);
    if (key === this.queueKey) return;
    this.queueKey = key;
    this.queue.classList.toggle("on", ids.length > 0);
    if (!ids.length) { this.queue.replaceChildren(); return; }
    const review = el("button", { class: "approval-review", text: t("Review approval {index} of {total}", { index: index + 1, total: ids.length }), onclick: act.review });
    const previous = el("button", { text: "‹", onclick: () => act.select(-1) });
    previous.setAttribute("aria-label", t("Previous approval"));
    const next = el("button", { text: "›", onclick: () => act.select(1) });
    next.setAttribute("aria-label", t("Next approval"));
    const settings = act.openSettings ? el("button", { class: "approval-settings", text: t("Permissions"), onclick: () => act.openSettings?.() }) : null;
    if (settings) settings.title = t("To reduce repeated requests, choose your policies in Settings. Destructive actions still ask.");
    // One card sits right below: a counter and arrows only when there are more.
    this.queue.replaceChildren(...(ids.length > 1 ? [review, previous, next] : []), ...(settings ? [settings] : []));
  }

  /** The queue bar and the waiting card, if one waits; the composer says what typing does now. */
  paint(card: HTMLElement | null, input: HTMLTextAreaElement, placeholder: string): void {
    this.card = card;
    this.place();
    if (input.placeholder !== placeholder) { input.placeholder = placeholder; input.setAttribute("aria-label", placeholder); }
  }

  private place(): void {
    const others = this.elsewhere.children.length > 0;
    this.element.classList.toggle("on", !!this.card || others);
    const children = [...(others ? [this.elsewhere] : []), this.queue, ...(this.card ? [this.card] : [])];
    const current = Array.from(this.element.childNodes);
    if (children.length !== current.length || children.some((node, i) => node !== current[i])) this.element.replaceChildren(...children);
  }
}

/** A click on a reply's link or file opens it, where the chat can; elsewhere it is text. Returns the
 *  same for a key (Enter), for the chat's own keydown: whether it opened one. */
export function followReplyLinks(element: HTMLElement, open: { openLink?: (url: string) => void; openFile?: (path: string, line: number | null) => void }): (event: Event) => boolean {
  element.classList.toggle("opens-links", !!open.openLink);
  element.classList.toggle("opens-files", !!open.openFile);
  const follow = (event: Event) => {
    const target = event.target as HTMLElement | null;
    const link = target?.closest?.<HTMLElement>(".chat-link[data-href]");
    const file = target?.closest?.<HTMLElement>(".file-ref[data-path]");
    if (link && open.openLink) open.openLink(link.dataset.href!);
    else if (file && open.openFile) open.openFile(file.dataset.path!, file.dataset.line ? Number(file.dataset.line) : null);
    else return false;
    event.preventDefault();
    return true;
  };
  element.addEventListener("click", follow);
  return follow;
}
