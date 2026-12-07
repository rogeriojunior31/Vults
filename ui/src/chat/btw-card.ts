import "./btw.css";
import type { OpenedConversation } from "../bridge";
import { el } from "../dom";
import { failure } from "../errors";
import { t } from "../i18n";
import { icon } from "../island/icons";
import type { ChatBackend } from "./types";

type BtwState = "hidden" | "loading" | "answered" | "error";

export interface BtwCardHost {
  backend: Pick<ChatBackend, "btw" | "btwFork">;
  render: (text: string) => DocumentFragment;
  folder: () => string | null;
  generation: () => number | undefined;
  isBusy: () => boolean;
  isNavigating: () => boolean;
  flushDraft: () => Promise<void>;
  onForked: (opened: OpenedConversation) => void;
  onDismissed?: () => void;
  onInputCleared?: () => void;
}

/** Parses `/btw <question>` commands before they enter the main conversation or queue. */
export function parseBtwInput(text: string): { isBtw: true; question: string } | { isBtw: false } {
  const trimmed = text.trim();
  if (!/^\/btw(?:\s|$)/.test(trimmed)) return { isBtw: false };
  return { isBtw: true, question: trimmed.slice(4).trim() };
}

/** Anchored, dismissible card above the composer for ephemeral `/btw` side questions. */
export class BtwCardController {
  readonly element = el("section", { class: "btw-card" });
  private state: BtwState = "hidden";
  private question = "";
  private answer = "";
  private engineLabel = "";
  private error = "";
  private forkError = "";
  private forking = false;
  private requestSeq = 0;

  constructor(private readonly host: BtwCardHost) {
    this.element.hidden = true;
    this.element.setAttribute("role", "region");
    this.element.setAttribute("aria-label", t("Side question"));
    this.element.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      this.dismiss(true);
    });
  }

  isOpen(): boolean {
    return this.state !== "hidden";
  }

  relabel(): void {
    this.element.setAttribute("aria-label", t("Side question"));
    if (this.state !== "hidden") this.paint();
  }

  dismiss(focusInput = false): void {
    this.requestSeq++;
    const wasOpen = this.state !== "hidden";
    this.state = "hidden";
    this.question = "";
    this.answer = "";
    this.engineLabel = "";
    this.error = "";
    this.forkError = "";
    this.forking = false;
    this.element.hidden = true;
    this.element.replaceChildren();
    if (wasOpen && focusInput) this.host.onDismissed?.();
  }

  async submit(rawText: string): Promise<boolean> {
    const parsed = parseBtwInput(rawText);
    if (!parsed.isBtw) return false;
    this.host.onInputCleared?.();
    const seq = ++this.requestSeq;
    this.question = parsed.question;
    this.answer = "";
    this.engineLabel = "";
    this.forkError = "";
    this.forking = false;

    if (!parsed.question) {
      this.state = "error";
      this.error = t("Ask a question after /btw.");
      this.paint();
      return true;
    }

    if (!this.host.backend.btw) {
      this.state = "error";
      this.error = t("Side questions are unavailable right now.");
      this.paint();
      return true;
    }

    this.state = "loading";
    this.error = "";
    this.paint();

    try {
      const reply = await this.host.backend.btw(
        parsed.question,
        this.host.folder(),
        this.host.generation(),
      );
      if (seq !== this.requestSeq) return true;
      this.state = "answered";
      this.question = reply.question;
      this.answer = reply.answer;
      this.engineLabel = reply.engineLabel;
      this.paint();
    } catch (err) {
      if (seq !== this.requestSeq) return true;
      this.state = "error";
      this.error = failure(t("Could not answer the side question."), err);
      this.paint();
    }
    return true;
  }

  private async fork(): Promise<void> {
    if (this.state !== "answered" || this.forking || !this.host.backend.btwFork) return;
    if (this.host.isBusy() || this.host.isNavigating()) {
      this.forkError = t("Wait for the current reply to finish before forking.");
      this.paint();
      return;
    }
    const seq = this.requestSeq;
    this.forking = true;
    this.forkError = "";
    this.paint();
    try {
      await this.host.flushDraft();
      const opened = await this.host.backend.btwFork(
        this.question,
        this.answer,
        this.host.folder(),
        this.host.generation(),
      );
      if (seq !== this.requestSeq) return;
      this.dismiss(false);
      this.host.onForked(opened);
    } catch (err) {
      if (seq !== this.requestSeq) return;
      this.forking = false;
      this.forkError = failure(t("Could not fork the side question."), err);
      this.paint();
    }
  }

  private paint(): void {
    if (this.state === "hidden") {
      this.element.hidden = true;
      this.element.replaceChildren();
      return;
    }
    this.element.hidden = false;

    const closeBtn = el("button", {
      class: "btw-close",
      onclick: () => this.dismiss(true),
    }, icon("close", 12, 2)) as HTMLButtonElement;
    closeBtn.type = "button";
    closeBtn.title = t("Dismiss");
    closeBtn.setAttribute("aria-label", t("Dismiss"));

    const head = el(
      "div",
      { class: "btw-head" },
      el("span", { class: "btw-title" }, icon("chat", 13, 2), el("span", { text: t("Side question") })),
      el("span", { class: "btw-tag", text: "/btw" }),
      this.engineLabel ? el("span", { class: "btw-engine", text: this.engineLabel }) : null,
      closeBtn,
    );

    const nodes: HTMLElement[] = [head];
    if (this.question) {
      nodes.push(el("p", { class: "btw-question", text: this.question }));
    }

    if (this.state === "loading") {
      const loading = el(
        "div",
        { class: "btw-loading" },
        el("span", { class: "btw-dots" }, el("span"), el("span"), el("span")),
        el("span", { text: t("Thinking without tools…") }),
      );
      loading.setAttribute("role", "status");
      nodes.push(loading);
    } else if (this.state === "error") {
      const errNode = el("p", { class: "btw-error", text: this.error });
      errNode.setAttribute("role", "alert");
      nodes.push(errNode);
    } else if (this.state === "answered") {
      const body = el("div", { class: "btw-answer" }, this.host.render(this.answer));
      nodes.push(body);
    }

    if (this.forkError) {
      const forkErr = el("p", { class: "btw-error", text: this.forkError });
      forkErr.setAttribute("role", "alert");
      nodes.push(forkErr);
    }

    const actions = el("div", { class: "btw-actions" });
    if (this.state === "answered" && this.host.backend.btwFork) {
      const forkBtn = el(
        "button",
        { class: "btw-btn primary", onclick: () => void this.fork() },
        icon("branch", 12, 2),
        el("span", { text: this.forking ? t("Forking…") : t("Fork into conversation") }),
      ) as HTMLButtonElement;
      forkBtn.type = "button";
      forkBtn.disabled = this.forking;
      forkBtn.setAttribute("aria-busy", String(this.forking));
      actions.append(forkBtn);
    }
    const dismissBtn = el(
      "button",
      { class: "btw-btn", onclick: () => this.dismiss(true) },
      el("span", { text: t("Dismiss") }),
    ) as HTMLButtonElement;
    dismissBtn.type = "button";
    actions.append(dismissBtn);
    nodes.push(actions);

    this.element.replaceChildren(...nodes);
  }
}
