// A skill in full, in a dialog to read and check before pinning it: its text formatted or as the
// model reads it, and the reference documents a pack's skill brings beside it.
import type { AgentSkill } from "../../bridge";
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";
import { renderFull } from "../../island/markdown";
import { openModalShell } from "./specialist-modals";

export interface SkillReaderOptions {
  skill: AgentSkill;
  /** Its title and when to use it, translated where they are the app's own. */
  title: string;
  about: string;
  /** Where it comes from: built in, yours, a pack's name, a kept copy. */
  tag: string;
  /** The pack's logo beside the tag, for a pack's skill. */
  mark?: HTMLElement;
}

const kb = (text: string) => t("{n} KB", { n: (new TextEncoder().encode(text).length / 1024).toFixed(1) });

export function openSkillReader(o: SkillReaderOptions): void {
  const opener = document.activeElement as HTMLElement | null;
  const docs = [{ name: "SKILL.md", content: o.skill.content }, ...(o.skill.files ?? [])];
  let current = 0;
  let plain = false;

  const view = el("div", { class: "skill-reader-view" });
  view.tabIndex = 0;
  view.setAttribute("role", "tabpanel");
  const paint = () => {
    const text = docs[current].content;
    view.replaceChildren(plain ? el("pre", { class: "skill-reader-plain", text }) : el("div", { class: "skill-reader-body" }, renderFull(text, 3)));
    view.scrollTop = 0;
    for (const [i, b] of tabs.entries()) b.setAttribute("aria-selected", String(i === current));
    formatted.setAttribute("aria-pressed", String(!plain));
    source.setAttribute("aria-pressed", String(plain));
    size.textContent = kb(text);
  };

  const tabs = docs.map((doc, i) => {
    const b = el("button", { class: "skill-reader-tab", text: doc.name }) as HTMLButtonElement;
    b.type = "button"; b.setAttribute("role", "tab");
    b.addEventListener("click", () => { current = i; paint(); });
    return b;
  });
  const toggle = (label: string, value: boolean) => {
    const b = el("button", { class: "skill-reader-mode", text: label }) as HTMLButtonElement;
    b.type = "button"; b.addEventListener("click", () => { plain = value; paint(); });
    return b;
  };
  const formatted = toggle(t("Formatted"), false);
  const source = toggle(t("Plain text"), true);
  const size = el("span", { class: "skill-reader-size" });

  const tabList = el("div", { class: "skill-reader-tabs" }, ...tabs);
  tabList.setAttribute("role", "tablist");
  tabList.setAttribute("aria-label", t("Documents"));
  const head = el("div", { class: "skill-reader-head" },
    el("div", { class: "skill-reader-meta" }, el("span", { class: "skill-reader-tag" }, ...(o.mark ? [o.mark] : []), el("span", { text: o.tag })),
      el("span", { text: t("Revision {revision}", { revision: o.skill.revision }) })),
    ...(o.about ? [el("p", { class: "skill-reader-about" }, el("strong", { text: t("When to use it") }), el("span", { text: o.about }))] : []));
  const bar = el("div", { class: "skill-reader-bar" }, docs.length > 1 ? tabList : el("span"),
    el("div", { class: "skill-reader-modes" }, size, formatted, source));
  const body: HTMLElement[] = [head, bar, view];
  if (docs.length > 1) body.push(el("p", { class: "note", text: t("The specialist opens a reference document only when the skill points to it.") }));

  const copy = el("button", { class: "btn secondary" }, icon("copy", 13, 2), el("span", { text: t("Copy") })) as HTMLButtonElement;
  copy.type = "button";
  copy.addEventListener("click", () => {
    void globalThis.navigator?.clipboard?.writeText?.(docs[current].content)?.then(() => {
      const label = copy.querySelector("span");
      if (label) { label.textContent = t("Copied"); setTimeout(() => { label.textContent = t("Copy"); }, 1400); }
    });
  });
  const done = el("button", { class: "btn primary", text: t("Done") }) as HTMLButtonElement;
  done.type = "button";
  const shut = openModalShell(o.title, "zap", body, [copy, el("span", { class: "specialist-modal-spacer" }), done]);
  view.closest(".specialist-modal-dialog")?.classList.add("is-reader");
  const close = () => { shut(); opener?.focus?.({ preventScroll: true }); };
  done.addEventListener("click", close);
  paint();
  view.focus();
}
