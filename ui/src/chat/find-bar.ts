import { el } from "../dom";
import { t } from "../i18n";
import { icon } from "../island/icons";
import type { Message } from "./types";

/** Text searched for a conversation find query on one message entry. */
export function findMessageText(m: Message): string {
  if (m.who === "you" || m.who === "zeca" || m.who === "note") return m.text;
  if (m.who === "ask") return `${m.target}\n${m.description ?? ""}\n${m.replied ?? ""}`;
  return m.data.tools.map(tool => `${tool.tool} ${tool.detail}`).join("\n");
}

/** Ctrl+F / Cmd+F in-conversation search bar and CSS Highlight controller. */
export class ChatFindBar {
  openState = false;
  at = 0;
  readonly input = el("input", { class: "find-input" }) as HTMLInputElement;
  readonly count = el("span", { class: "find-count" });
  readonly element = el("div", { class: "chat-find" });

  constructor(private readonly onPaint: (go: boolean) => void, private readonly onRefocusInput: () => void) {
    const step = (dir: 1 | -1) => () => {
      this.at += dir;
      this.onPaint(true);
    };
    const findButton = (label: string, glyph: "chevronUp" | "chevronDown" | "close", onclick: () => void) => {
      const b = el("button", { class: "ghost find-step", onclick }, icon(glyph, 14, 2));
      b.setAttribute("aria-label", label);
      b.title = label;
      return b;
    };
    this.count.setAttribute("aria-live", "polite");
    this.element.append(
      this.input,
      this.count,
      findButton(t("Previous match"), "chevronUp", step(-1)),
      findButton(t("Next match"), "chevronDown", step(1)),
      findButton(t("Close search"), "close", () => this.close()),
    );
    this.input.addEventListener("input", () => {
      this.at = 0;
      this.onPaint(true);
    });
    this.input.addEventListener("keydown", event => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Enter") {
        event.preventDefault();
        step(event.shiftKey ? -1 : 1)();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.close();
      }
    });
  }

  applyLocale(): void {
    this.input.placeholder = t("Find in conversation");
    this.input.setAttribute("aria-label", this.input.placeholder);
  }

  open(): void {
    this.openState = true;
    this.onPaint(true);
    this.input.focus();
    this.input.select?.();
  }

  close(refocus = true): void {
    this.openState = false;
    this.input.value = "";
    this.onPaint(false);
    if (refocus) this.onRefocusInput();
  }

  /** Marks the messages that match; `go` brings the current one into view. */
  paint(
    messages: readonly Message[],
    nodes: readonly HTMLElement[],
    go: boolean,
    onJumpToHit: () => void,
  ): void {
    this.element.classList.toggle("on", this.openState);
    const query = this.openState ? this.input.value.trim().toLowerCase() : "";
    const hits = query
      ? messages.flatMap((m, i) => (findMessageText(m).toLowerCase().includes(query) ? [i] : []))
      : [];
    if (hits.length) this.at = ((this.at % hits.length) + hits.length) % hits.length;
    nodes.forEach((node, i) => {
      node.classList.toggle("found", hits.includes(i));
      node.classList.toggle("found-current", hits[this.at] === i);
    });
    this.count.textContent = !query
      ? ""
      : hits.length
        ? t("{n} of {total}", { n: this.at + 1, total: hits.length })
        : t("No matches");
    // The words themselves, marked where the webview can (CSS highlights); the message is marked anyway.
    const highlights = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
    const Highlight = (globalThis as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
    if (highlights && Highlight) {
      const ranges: Range[] = [];
      for (const i of hits) {
        const walker = document.createTreeWalker(nodes[i], NodeFilter.SHOW_TEXT);
        for (let text = walker.nextNode(); text; text = walker.nextNode()) {
          const raw = text.textContent ?? "";
          const value = raw.toLowerCase();
          // Lowercasing that changes the length (İ) would put the ranges off: such text is marked by its message only.
          if (value.length !== raw.length) continue;
          for (let at = value.indexOf(query); at >= 0; at = value.indexOf(query, at + query.length)) {
            const range = document.createRange();
            range.setStart(text, at);
            range.setEnd(text, at + query.length);
            ranges.push(range);
          }
        }
      }
      if (ranges.length) highlights.set("chat-find", new Highlight(...ranges));
      else highlights.delete("chat-find" as never);
    }
    if (go && hits.length) {
      onJumpToHit();
      nodes[hits[this.at]]?.scrollIntoView?.({ block: "center" });
    }
  }
}
