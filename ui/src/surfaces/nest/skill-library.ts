// The user's own skills (SPEC-7b): write one, or import a SKILL.md, in a dialog over the editor.
// A specialist that pinned one follows it: saving a new version reaches it in its next turn.
import type { AgentSkill, LibrarySkill, SkillLibrary } from "../../bridge";
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { icon } from "../../island/icons";
import { openModalShell } from "./specialist-modals";

export interface SkillLibraryBackend {
  save(skill: LibrarySkill): Promise<SkillLibrary>;
  remove(id: number): Promise<SkillLibrary>;
  installPack(id: string): Promise<SkillLibrary>;
  /** Downloads an update and returns what it changes, without applying it. */
  previewPack(id: string): Promise<SkillLibrary>;
  removePack(id: string): Promise<SkillLibrary>;
}

const MAX_TEXT = 8192;
const bytes = (text: string) => new TextEncoder().encode(text).length;

/** A name the model and a folder can both use: lowercase letters, digits and single dashes. */
export function skillName(text: string): string {
  return text.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64).replace(/-+$/, "");
}

const unquote = (value: string) => {
  const v = value.trim();
  if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
    if (v.startsWith('"')) { try { return JSON.parse(v) as string; } catch { /* plain text below */ } }
    return v.slice(1, -1);
  }
  return v;
};

/** A SKILL.md as skill packs write it: frontmatter with `name` and `description`, then the text. Only
 * the text is kept: scripts and files beside it never come in. */
export function parseSkillMd(source: string, fileName = ""): Pick<LibrarySkill, "name" | "title" | "about" | "content"> {
  const text = source.replace(/\r\n?/g, "\n").replace(/^﻿/, "");
  const fields: Record<string, string> = {};
  let body = text;
  if (text.startsWith("---\n")) {
    const end = text.indexOf("\n---", 4);
    if (end > 0) {
      const lines = text.slice(4, end).split("\n");
      body = text.slice(end + 4).replace(/^[^\n]*\n/, "");
      for (let i = 0; i < lines.length; i++) {
        const m = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(lines[i]);
        if (!m) continue;
        let value = m[2];
        // A folded or literal block (`>` or `|`): the indented lines below it.
        if (/^[>|][+-]?$/.test(value.trim())) {
          const block: string[] = [];
          while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === "")) block.push(lines[++i].trim());
          value = block.join(value.trim().startsWith(">") ? " " : "\n").trim();
        }
        fields[m[1].toLowerCase()] = unquote(value);
      }
    }
  }
  const content = body.trim();
  const heading = /^#\s+(.+)$/m.exec(content)?.[1]?.trim();
  const fromFile = fileName.replace(/\.md$/i, "").replace(/^skill$/i, "");
  const name = skillName(fields.name || fromFile || heading || "");
  const title = (heading || fields.name || fromFile || "").replace(/\s+/g, " ").slice(0, 120).trim();
  return { name, title, about: (fields.description ?? "").replace(/\s+/g, " ").trim(), content };
}

const ERRORS: Record<string, string> = {
  taken: tk("That name is already used by another skill. Choose another."),
  conflict: tk("This skill changed elsewhere. Close it and open it again."),
  full: tk("The skill library is full (200 skills). Delete one first."),
  gone: tk("This skill no longer exists."),
  invalid: tk("Check the name, title, when to use it and its text."),
};

export interface SkillEditorOptions {
  backend: SkillLibraryBackend;
  /** The skill to edit, or the fields to start a new one with (from an import). */
  skill?: AgentSkill & { library?: number | null };
  draft?: Partial<LibrarySkill>;
  imported?: boolean;
  onSaved: (library: SkillLibrary, name: string, created: boolean) => void;
  onDeleted?: (library: SkillLibrary, name: string) => void;
}

/** Reads a SKILL.md the user picks, then opens the editor with it; nothing is saved until they save. */
export function importSkillFile(open: (draft: Partial<LibrarySkill>) => void, failed: (message: string) => void): void {
  const input = el("input"); input.type = "file"; input.accept = ".md,text/markdown,text/plain";
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 64 * 1024) { failed(t("That file is too large for a skill.")); return; }
    void file.text().then(text => open(parseSkillMd(text, file.name)), () => failed(t("Could not read that file.")));
  });
  input.click();
}

export function openSkillEditor(opts: SkillEditorOptions): void {
  const existing = opts.skill?.library != null && (opts.skill.source ?? "own") === "own" ? opts.skill : undefined;
  const start = existing ? { name: existing.id, title: existing.title, about: existing.about ?? "", content: existing.content } : {
    name: opts.draft?.name ?? "", title: opts.draft?.title ?? "", about: opts.draft?.about ?? "", content: opts.draft?.content ?? "" };
  const opener = document.activeElement as HTMLElement | null;
  let nameTouched = !!start.name;

  const input = (label: string, value: string, hint?: string, area = 0) => {
    const control = area ? el("textarea") as HTMLTextAreaElement : el("input") as HTMLInputElement;
    if (control instanceof HTMLTextAreaElement) control.rows = area;
    control.value = value;
    const problem = el("p", { class: "specialist-field-error" }); problem.hidden = true;
    const wrap = el("label", { class: "agent-preview-field specialist-skill-field" }, el("span", { text: label }), control,
      ...(hint ? [el("small", { class: "note", text: hint })] : []), problem);
    return { control, wrap, problem };
  };
  const title = input(t("Title"), start.title);
  const name = input(t("Name"), start.name, t("How the specialist calls it: lowercase letters, digits and dashes. It cannot change after saving."));
  const about = input(t("When to use it"), start.about, t("The specialist reads this to decide when to open the skill."), 2);
  const text = input(t("Text"), start.content, undefined, 14);
  text.control.classList.add("specialist-skill-text-area");
  const size = el("small", { class: "note specialist-skill-size" });
  text.wrap.insertBefore(size, text.problem);
  const paintSize = () => { size.textContent = t("{used} of {total}", { used: t("{n} KB", { n: (bytes(text.control.value) / 1024).toFixed(1) }), total: "8 KB" }); };
  paintSize();
  if (existing) (name.control as HTMLInputElement).readOnly = true;
  name.control.addEventListener("input", () => { nameTouched = true; });
  title.control.addEventListener("input", () => { if (!nameTouched && !existing) name.control.value = skillName(title.control.value); });
  text.control.addEventListener("input", paintSize);

  const error = el("p", { class: "agent-preview-error" }); error.setAttribute("role", "alert");
  const body: HTMLElement[] = [];
  if (opts.imported) body.push(el("p", { class: "note specialist-skill-imported" }, icon("file", 13, 2),
    el("span", { text: t("Imported from a file. Only its text is kept: scripts and other files that came with it are not.") })));
  body.push(title.wrap, name.wrap, about.wrap, text.wrap, error);

  let busy = false;
  const save = el("button", { class: "btn primary" }, icon("check", 14, 2), el("span", { text: t("Save skill") }));
  const cancel = el("button", { class: "btn secondary", text: t("Cancel") });
  const remove = existing ? el("button", { class: "btn secondary specialist-skill-delete" }, icon("trash", 13, 2), el("span", { text: t("Delete skill") })) : null;
  for (const b of [save, cancel, remove]) if (b) b.setAttribute("type", "button");
  const footer: HTMLElement[] = [...(remove ? [remove] : []), el("span", { class: "specialist-modal-spacer" }), cancel, save];
  const shut = openModalShell(existing ? t("Edit skill") : t("New skill"), "zap", body, footer);
  const close = () => { shut(); opener?.focus?.({ preventScroll: true }); };
  cancel.addEventListener("click", close);
  (existing ? title.control : start.title ? about.control : title.control).focus();

  const check = (): boolean => {
    const problems: Array<[typeof title, string]> = [];
    if (!title.control.value.trim()) problems.push([title, t("Give the skill a title.")]);
    else if (title.control.value.length > 120) problems.push([title, t("Use at most 120 characters.")]);
    const n = name.control.value;
    if (!n || n !== skillName(n)) problems.push([name, t("Use lowercase letters, digits and single dashes.")]);
    if (!about.control.value.trim()) problems.push([about, t("Say when the specialist should use it.")]);
    if (!text.control.value.trim()) problems.push([text, t("Write what the specialist should do.")]);
    else if (bytes(text.control.value) > MAX_TEXT) problems.push([text, t("The text is longer than 8 KB. Shorten it.")]);
    for (const f of [title, name, about, text]) { f.problem.hidden = true; f.control.removeAttribute("aria-invalid"); }
    for (const [f, message] of problems) { f.problem.textContent = message; f.problem.hidden = false; f.control.setAttribute("aria-invalid", "true"); }
    problems[0]?.[0].control.focus();
    return !problems.length;
  };
  const fail = (e: unknown) => { busy = false; save.removeAttribute("disabled"); error.textContent = t(ERRORS[String(e)] ?? tk("Could not save the skill.")); };
  save.addEventListener("click", () => {
    if (busy || !check()) return;
    busy = true; save.setAttribute("disabled", "true"); error.textContent = "";
    const skill: LibrarySkill = { id: existing?.library ?? 0, name: name.control.value, revision: existing?.revision ?? 0,
      title: title.control.value.trim(), about: about.control.value.trim(), content: text.control.value.trim() };
    void opts.backend.save(skill).then(library => { close(); opts.onSaved(library, skill.name, !existing); }, fail);
  });
  // Deleting asks once more in the same place: a second click is the confirmation.
  let armed = false;
  remove?.addEventListener("click", () => {
    if (busy || !existing) return;
    if (!armed) { armed = true; remove.replaceChildren(icon("trash", 13, 2), el("span", { text: t("Click again to delete") })); remove.classList.add("is-armed"); return; }
    busy = true; remove.setAttribute("disabled", "true");
    void opts.backend.remove(existing.library!).then(library => { close(); opts.onDeleted?.(library, existing.id); }, fail);
  });
}
