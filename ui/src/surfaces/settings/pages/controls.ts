import { Bridge } from "../../../bridge";
import { el } from "../../../dom";
import { t } from "../../../i18n";
import { icon } from "../../../island/icons";
import { button, disclosure, saveSetting, takeDefault } from "../pieces";
import type { SettingsPageContext } from "./context";

/** A list that is being read, or could not be: the page says so instead of showing it empty. */
export function readState(failed: boolean, reading: string, failure: string, retry: () => void): HTMLElement {
  const card = el(
    "section",
    { class: "card read-state" },
    el("p", { class: failed ? "note error" : "note", text: failed ? failure : reading }),
    failed ? button(t("Try again"), retry) : null,
  );
  card.setAttribute("role", failed ? "alert" : "status");
  return card;
}

/** Full access, asked: what it stops asking, Cancel (focused) and the grant. */
export function fullAccessConfirm(ctx: SettingsPageContext, warning: string): HTMLElement {
  const about = el("p", { class: "note warn with-icon" }, icon("warning", 14, 2), el("span", { text: warning }));
  about.id = "full-access-effect";
  const stop = () => {
    ctx.state.askingFull = false;
    ctx.render();
  };
  const grant = el("button", { class: "btn danger", text: t("Turn on full access") });
  grant.setAttribute("aria-describedby", about.id);
  grant.onclick = () => {
    grant.disabled = true;
    Bridge.setChatAccess("full").then(
      () => {
        ctx.state.chatAccess = "full";
        ctx.state.askingFull = false;
        ctx.render();
      },
      () => {
        ctx.state.askingFull = false;
        ctx.state.accessNote = t("Could not turn on full access. Zeca's cards still ask.");
        ctx.render();
      },
    );
  };
  const box = el("div", { class: "row access-confirm" }, el("div", { class: "row-text" }, about), el("div", { class: "actions" }, button(t("Cancel"), stop), grant));
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    stop();
  });
  return box;
}

export function segmented<T>(
  choices: { value: T; label: string; icon?: Parameters<typeof icon>[0] }[],
  current: T,
  change: (v: T) => Promise<void>,
  gate?: (v: T) => boolean,
): HTMLElement {
  const box = el("div", { class: "segmented" });
  const buttons = choices.map((c) => {
    const b = el("button", {
      ...(c.icon ? {} : { text: c.label }),
      onclick: () => {
        if (b.getAttribute("aria-pressed") === "true" || box.getAttribute("aria-busy") === "true") return;
        if (gate && !gate(c.value)) return;
        const before = choices[buttons.findIndex((item) => item.getAttribute("aria-pressed") === "true")]?.value ?? current;
        paint(c.value);
        saveSetting(box, () => change(c.value), () => paint(before));
      },
    });
    // An icon sits beside its words, never alone (DESIGN.md).
    if (c.icon) b.append(icon(c.icon, 13, 2), el("span", { text: c.label }));
    return b;
  });
  box.append(...buttons);
  // One Tab stop for the group: arrows move between its choices, Enter or Space picks one.
  box.addEventListener("keydown", (event) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    const at = buttons.indexOf(event.target as HTMLButtonElement);
    const end = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : -1;
    if ((!step && end < 0) || at < 0) return;
    event.preventDefault();
    buttons[end >= 0 ? end : (at + step + buttons.length) % buttons.length].focus();
  });
  // Four choices with icons are too wide beside a row's words: the row puts them underneath.
  if (choices.length >= 4 && choices.every((c) => c.icon)) box.classList.add("wide");
  const paint = (value: T) => {
    buttons.forEach((b, i) => {
      b.classList.toggle("on", choices[i].value === value);
      b.setAttribute("aria-pressed", String(choices[i].value === value));
      b.tabIndex = choices[i].value === value ? 0 : -1;
    });
  };
  paint(current);
  return box;
}

/** A choice that erases something asks first: what it erases, Cancel (focused) and the choice. */
export type Guard<T> = (next: T, saved: T) => { effect: string; confirm: string } | null;

export function dropdown<T>(
  choices: { value: T; label: string; title?: string }[],
  current: T,
  change: (v: T) => Promise<void>,
  guard?: Guard<T>,
): HTMLElement {
  const fallback = takeDefault();
  const box = el("select", { class: "field dropdown" });
  for (const [i, c] of choices.entries()) {
    const option = el("option", { text: c.label });
    option.value = String(i);
    if (c.title) option.title = c.title;
    option.selected = c.value === current;
    box.append(option);
  }
  box.dataset.savedValue = String(choices.findIndex((c) => c.value === current));
  const defaultIndex = fallback ? choices.findIndex((c) => c.value === fallback.value) : -1;
  if (defaultIndex >= 0) box.dataset.defaultIndex = String(defaultIndex);
  const ask = el("div", { class: "inline-confirm" });
  ask.hidden = true;
  // A guarded choice's row is keyed on the wrapper, so its pending save survives a repaint.
  const wrapper = guard ? el("div", { class: "guarded-choice" }, box, ask) : box;
  const save = (index: string, before: string) => {
    box.value = index;
    saveSetting(wrapper, () => change(choices[Number(index)]!.value), () => {
      box.value = before;
    });
  };
  box.addEventListener("change", () => {
    if (box.getAttribute("aria-busy") === "true") return;
    const index = box.value;
    const before = box.dataset.savedValue!;
    // Restore default and a pick both arrive here, so neither erases without the same question.
    const asked = guard?.(choices[Number(index)]!.value, choices[Number(before)]!.value);
    if (!asked) {
      ask.hidden = true;
      save(index, before);
      return;
    }
    box.value = before;
    const cancel = button(t("Cancel"), () => {
      ask.hidden = true;
      box.focus();
    });
    const go = Object.assign(
      button(asked.confirm, () => {
        ask.hidden = true;
        save(index, before);
        box.focus();
      }),
      { className: "btn danger" },
    );
    const effect = el("p", { class: "note warn", text: asked.effect });
    effect.setAttribute("role", "alert");
    ask.replaceChildren(effect, el("div", { class: "actions" }, cancel, go));
    ask.hidden = false;
    cancel.focus();
  });
  return wrapper;
}

export function badge(text: string, kind: "ok" | "warn" | "error" | "off"): HTMLElement {
  return el("span", { class: `badge ${kind}`, text });
}

export function ago(secs: number): string {
  const s = Math.max(0, Math.round(Date.now() / 1000 - secs));
  return s < 60 ? t("just now") : s < 3600 ? t("{n} min ago", { n: Math.round(s / 60) }) : t("{n} h ago", { n: Math.round(s / 3600) });
}

/** How an agent works with Vults: read on request, so its card shows its state first. */
export function howItWorks(text: string): HTMLElement {
  return disclosure(t("How it works"), el("p", { class: "note", text }));
}

/** A step that undoes (Remove): present, never the eye's first stop. */
export function quiet(b: HTMLButtonElement): HTMLButtonElement {
  b.classList.add("quiet");
  return b;
}

/** A shortcut as keycaps: each key a cap, alternatives apart; one not bound reads as words. */
export function keycaps(text: string): HTMLElement {
  const box = el("span", { class: "keycaps" });
  box.setAttribute("aria-label", text);
  text.split(" · ").forEach((combo, i) => {
    if (i) box.append(el("span", { class: "keycaps-or", text: "/" }));
    const trimmed = combo.trim();
    if (!trimmed || trimmed === t("Not bound")) {
      box.append(el("span", { class: "keycaps-none", text: trimmed || t("Not bound") }));
      return;
    }
    for (const key of trimmed.split(/\+(?!$)/)) box.append(el("kbd", { text: key }));
  });
  return box;
}
