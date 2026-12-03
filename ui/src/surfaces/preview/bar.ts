// The preview window's bar (B3): back, forward, reload, the address, *Open in browser* and
// *Screenshot into the chat*. It only asks the app; the page below is another webview, which
// has no IPC and never sees this bar.
import { el } from "../../dom";
import { icon, type IconName } from "../../island/icons";
import { t } from "../../i18n";
import { failure } from "../../errors";

export interface BarActions {
  /** What was typed; resolves to the address shown, or rejects with why not. */
  go(typed: string): Promise<string>;
  step(step: "back" | "forward" | "reload"): Promise<void> | void;
  external(): Promise<void>;
  /** Resolves to the chat the screenshot went to. */
  screenshot(): Promise<"island" | "nest">;
}

export interface Bar {
  element: HTMLElement;
  /** The page went somewhere (or is loading there). */
  page(url: string, loading: boolean): void;
  /** The page refused to go to `url`: not http or https, or one of Vults' own pages. */
  refused(url: string): void;
  /** Whether the page has history to go back or forward to, as its engine said. */
  history(back: boolean, forward: boolean): void;
}

export function createBar(actions: BarActions): Bar {
  const note = el("p", { class: "preview-note" });
  note.setAttribute("role", "status");
  note.hidden = true;
  const say = (text: string) => {
    note.textContent = text;
    note.hidden = !text;
  };
  const control = (name: IconName, label: string, run: () => void, extra = "") => {
    const b = el("button", { class: `preview-button${extra}`, onclick: run }, icon(name, 15, 1.8));
    b.type = "button";
    b.title = label;
    b.setAttribute("aria-label", label);
    return b;
  };
  let shown = "";
  const address = el("input", { class: "preview-address" });
  address.type = "text";
  address.spellcheck = false;
  address.setAttribute("aria-label", t("Address"));
  address.placeholder = t("Address, such as localhost:5173");
  address.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      address.value = shown;
      say("");
      return;
    }
    if (e.key !== "Enter") return;
    e.preventDefault?.();
    say("");
    void actions.go(address.value).then(
      url => { shown = url; address.value = url; },
      err => say(failure(t("That address did not open."), err)),
    );
  });
  const reload = control("refresh", t("Reload"), () => { say(""); void actions.step("reload"); });
  const shot = control("camera", t("Screenshot into the chat"), () => {
    shot.disabled = true;
    say("");
    void actions.screenshot().then(
      to => say(to === "nest" ? t("The screenshot is in the Nest's chat draft.") : t("The screenshot is in the island's chat draft.")),
      err => say(failure(t("The screenshot could not be taken."), err)),
    ).finally(() => { shot.disabled = false; });
  });
  const back = control("arrowLeft", t("Back"), () => { say(""); void actions.step("back"); });
  const forward = control("arrowRight", t("Forward"), () => { say(""); void actions.step("forward"); });
  // Greyed out until the page says it has history that way: a fresh page has none.
  const able = (b: HTMLButtonElement, on: boolean) => {
    b.disabled = !on;
    b.setAttribute("aria-disabled", String(!on));
  };
  able(back, false);
  able(forward, false);
  const element = el("header", { class: "preview-bar" },
    back,
    forward,
    reload,
    address,
    control("openOut", t("Open in browser"), () => {
      say("");
      void actions.external().catch(err => say(failure(t("It did not open in the browser."), err)));
    }),
    shot,
    note,
  );
  return {
    element,
    page(url, loading) {
      shown = url;
      // Never overwrite what the user is typing.
      if (document.activeElement !== address) address.value = url;
      reload.classList.toggle("loading", loading);
      reload.setAttribute("aria-busy", String(loading));
    },
    history(canBack, canForward) {
      able(back, canBack);
      able(forward, canForward);
    },
    refused(url) {
      say(t("The preview opens only http and https pages, never Vults' own: {url} did not open.", { url }));
    },
  };
}
