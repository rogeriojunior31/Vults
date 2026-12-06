// A modal over the page (t3code's Dialog): a native <dialog>, so the page behind it is inert and Tab
// stays inside. Its owner repaints it whole; Escape and the close button both end it through `close`.
import { el } from "./dom";
import { t } from "./i18n";
import { icon } from "./island/icons";

export interface DialogParts {
  title: string;
  about?: string;
  /** Under the title, e.g. a wizard's step strip. */
  head?: HTMLElement | null;
  body: (HTMLElement | null)[];
  /** The footer's buttons, the primary one last. */
  actions: (HTMLElement | null)[];
  /** Takes the focus after the paint; else it stays where it was, or goes to the first control. */
  focus?: HTMLElement | null;
}

export interface Dialog {
  set(parts: DialogParts): void;
  close(): void;
}

export function openDialog(onClose: () => void, className = ""): Dialog {
  const root = el("dialog", { class: `modal${className ? ` ${className}` : ""}` }) as HTMLDialogElement;
  const title = el("h2", { class: "modal-title" });
  title.id = `modal-title-${Math.random().toString(36).slice(2, 8)}`;
  root.setAttribute("aria-labelledby", title.id);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    root.close();
    root.remove();
    onClose();
  };
  // Escape ends the dialog only: the page under it (Settings closes on Escape) never sees it.
  root.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  root.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    close();
  });
  const shut = el("button", { class: "modal-close", onclick: close }, icon("close", 14, 2));
  shut.setAttribute("aria-label", t("Close"));
  document.body.append(root);
  root.showModal();
  return {
    close,
    set(parts) {
      if (closed) return;
      const had = root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.focusKey : undefined;
      title.textContent = parts.title;
      root.replaceChildren(
        el("header", { class: "modal-head" }, el("div", {}, title, parts.about ? el("p", { class: "modal-about", text: parts.about }) : null), shut),
        ...(parts.head ? [parts.head] : []),
        el("div", { class: "modal-body" }, ...parts.body),
        el("footer", { class: "modal-actions" }, ...parts.actions),
      );
      const again = had ? root.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(had)}"]`) : null;
      (parts.focus ?? again ?? root.querySelector<HTMLElement>(".modal-body button:not(:disabled), .modal-body input, .modal-actions button:not(:disabled)"))?.focus();
    },
  };
}
