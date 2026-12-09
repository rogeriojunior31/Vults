// *Open in* (W3): the editors found on this computer, each with its mark, and the file manager.
// The last one used becomes the button's default. Opening runs the editor with the path as one
// argument (app/src/open.rs); nothing here builds a command.
import type { EditorFound } from "../../contracts";
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";
import { brandMark } from "../../brands";
import { distroFailure } from "../../machine-errors";
import { inFolder } from "./workspace";

export type { EditorFound };
export type OpenInBackend = {
  found: () => Promise<EditorFound[]>;
  open: (id: string, path: string, line: number | null) => Promise<void>;
};

const KEY = "vults.openIn";
/** The file manager: always there, named for this system. */
const FILES = "files";

const filesName = () => /Mac/i.test(navigator.platform) ? t("Finder")
  : /Win/i.test(navigator.platform) ? t("File Explorer") : t("Files");

export function createOpenIn(backend: OpenInBackend): {
  /** The split button for the bar: opens `folder()` in the default, the caret lists the rest. */
  button: (folder: () => string | null) => HTMLElement;
  /** A file at its line in the default editor (the file manager shows it in its folder). */
  openFile: (path: string, line: number | null) => Promise<void>;
  /** The default's name, for a button's label. */
  label: () => string;
  /** The language changed: the buttons say it again. */
  relabel: () => void;
} {
  const painters = new Set<() => void>();
  let found: EditorFound[] = [];
  let loaded: Promise<void> | null = null;
  const load = () => loaded ??= backend.found().then(list => { found = list; }, () => { found = []; loaded = null; });
  void load();

  const choices = (): EditorFound[] => [...found, { id: FILES, name: filesName() }];
  const preferred = (): EditorFound => {
    const kept = localStorage.getItem(KEY);
    return choices().find(c => c.id === kept) ?? choices()[0]!;
  };
  const mark = (c: EditorFound, size = 14) => c.id === FILES ? icon("folder", size, 1.8) : brandMark(c.id, c.name, size);

  const openWith = (c: EditorFound, path: string, line: number | null) => {
    localStorage.setItem(KEY, c.id);
    return backend.open(c.id, path, line);
  };

  const button = (folder: () => string | null): HTMLElement => {
    const wrap = el("div", { class: "open-in" });
    let open = false;
    const note = el("p", { class: "open-in-note" });
    note.setAttribute("role", "status");
    note.hidden = true;
    const run = (c: EditorFound) => {
      const f = folder();
      if (!f) return;
      note.hidden = true;
      void openWith(c, f, null).then(paint, error => {
        paint();
        // The app's reason is English for the logs; the person reads it in their language.
        console.warn("open in", c.id, error);
        note.textContent = distroFailure(error) ?? t("Could not open it in {app}.", { app: c.name });
        note.hidden = false;
      });
    };
    const close = (focus: boolean) => { if (!open) return; open = false; paint(); if (focus) caret.focus(); };
    const main = el("button", { class: "open-in-main", onclick: () => run(preferred()) });
    const caret = el("button", { class: "open-in-caret", onclick: () => { open = !open; if (open) void load()!.then(paint); paint(); } }, icon("chevronDown", 11, 2));
    caret.setAttribute("aria-label", t("Choose where to open"));
    const paint = () => {
      const c = preferred();
      main.replaceChildren(mark(c, 13), el("span", { text: t("Open in {app}", { app: c.name }) }));
      main.title = t("Open the conversation's folder in {app}", { app: c.name });
      caret.setAttribute("aria-expanded", String(open));
      const menu = open ? el("div", { class: "open-in-menu" }, ...choices().map(x => {
        const b = el("button", { class: `open-in-item${x.id === c.id ? " on" : ""}`, onclick: () => {
          close(false); run(x);
        } }, mark(x), el("span", { text: x.name }));
        return b;
      })) : null;
      wrap.replaceChildren(main, caret, ...(menu ? [menu] : []), note);
    };
    wrap.addEventListener("keydown", e => { if (e.key === "Escape" && open) { e.stopPropagation(); close(true); } });
    document.addEventListener("mousedown", e => { if (open && !wrap.contains(e.target as Node)) close(false); });
    painters.add(paint);
    void load()!.then(paint);
    paint();
    return wrap;
  };

  return {
    button,
    openFile: async (path, line) => { await load(); await openWith(preferred(), path, line); },
    label: () => preferred().name,
    relabel: () => { for (const p of painters) p(); },
  };
}

/** A reply's links and files (markdown.ts marks them, ChatPanel catches the click). */
export function replyOpeners(
  openLink: ((url: string) => Promise<void>) | undefined,
  openIn: () => ReturnType<typeof createOpenIn> | null,
  folder: () => string | null,
): { openLink?: (url: string) => void; openFile: (path: string, line: number | null) => void } {
  return {
    openLink: openLink ? url => void openLink(url).catch(error => console.warn("open link", error)) : undefined,
    // In the editor *Open in* defaults to; a relative path is the chat's folder's.
    openFile: (path, line) => {
      const editor = openIn(), at = folder();
      if (editor && at) editor.openFile(inFolder(at, path), line).catch(error => console.warn("open file", error));
    },
  };
}
