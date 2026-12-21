// The specialist editor's live preview, in the Chat's dialog: the bird as it is being made, what it
// runs on, and the editor's sections, ticked once they hold what they need. It reads the draft and
// the editor's own sections; nothing here edits the specialist.
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";
import { brandMark } from "../../brands";
import "./editor-aside.css";

export interface EditorAsideSection { node: HTMLElement; title: string; done: () => boolean }
export interface EditorAsideFacts { name: string; engine: { brand: string; text: string }; access: string; skills: number }

export function editorAside(form: HTMLElement, hero: HTMLElement, facts: () => EditorAsideFacts, sections: EditorAsideSection[]): HTMLElement {
  const info = el("div", { class: "editor-aside-info" });
  const nav = el("nav", { class: "editor-aside-nav" });
  nav.setAttribute("aria-label", t("Sections"));
  const aside = el("aside", { class: "editor-aside" }, el("div", { class: "editor-aside-art" }, hero), info, nav);
  aside.setAttribute("aria-label", t("Preview"));
  const reduced = () => document.body.classList.contains("still") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  let current = 0;
  // A section chosen here is the current one while the scroll settles (the last ones end at the bottom).
  let chosenAt = 0;
  const items = sections.map((s, i) => {
    const item = el("button", { class: "editor-aside-item", onclick: () => {
      if (s.node.tagName === "DETAILS") (s.node as HTMLDetailsElement).open = true;
      current = i; chosenAt = Date.now(); paint();
      s.node.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
    } },
      el("span", { class: "editor-aside-mark" }), el("span", { text: s.title }));
    item.type = "button";
    return item;
  });
  nav.append(...items);
  const paint = () => {
    const f = facts();
    info.replaceChildren(
      el("strong", { class: "editor-aside-name", text: f.name.trim() || t("Untitled specialist") }),
      el("span", { class: "editor-aside-fact" }, brandMark(f.engine.brand, f.engine.text, 13), el("span", { text: f.engine.text })),
      el("span", { class: "editor-aside-fact" }, icon("lock", 12, 2), el("span", { text: f.access })),
      el("span", { class: "editor-aside-fact" }, icon("zap", 12, 2), el("span", { text: f.skills ? t("Pinned skills: {count}", { count: f.skills }) : t("No skills yet") })));
    // Updated in place: a field's change fires as the mouse presses a section, and a rebuilt
    // button would lose that click.
    items.forEach((item, i) => {
      const done = sections[i].done();
      item.classList.toggle("done", done);
      item.firstElementChild!.replaceChildren(...(done ? [icon("check", 11, 2.4)] : []));
      if (i === current) item.setAttribute("aria-current", "true"); else item.removeAttribute("aria-current");
    });
  };
  // The section in view is marked: the last one whose top has reached the top of the scroll.
  const scroller = () => form.closest<HTMLElement>(".agent-preview");
  const spy = () => {
    const box = scroller(); if (!box || Date.now() - chosenAt < 900) return;
    const top = box.getBoundingClientRect().top + 96;
    let at = 0;
    sections.forEach((s, i) => { if (s.node.getBoundingClientRect().top <= top) at = i; });
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 4) at = sections.length - 1;
    if (at !== current) { current = at; paint(); }
  };
  queueMicrotask(() => scroller()?.addEventListener("scroll", spy, { passive: true }));
  for (const kind of ["input", "change"]) form.addEventListener(kind, paint);
  form.addEventListener("click", () => queueMicrotask(paint));
  paint();
  return aside;
}
