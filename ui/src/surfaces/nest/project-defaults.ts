// A project's defaults (section 4): its title, and the engine, model and effort a new conversation
// in its folders starts with. Edited in the side panel's Project tab; kept in the app's project
// record. A conversation already started keeps what it began with.
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import type { ProjectDefaults } from "../../bridge";

export type ProjectDefaultsBackend = {
  read: (folder: string) => Promise<ProjectDefaults & { root: string }>;
  write: (folder: string, defaults: ProjectDefaults) => Promise<void>;
};

// The app's own reasons (app/src/projects.rs), known so they read in the user's language.
export const DEFAULTS_SAID = [
  tk("Keep the title to one line under 80 characters."),
  tk("Unknown engine."),
  tk("Unknown model."),
  tk("Unknown effort."),
  tk("Choose the engine the model is for."),
  tk("Choose the conversation's folder first."),
];

const ENGINES: [string, () => string][] = [
  ["", () => t("The chat's own choice")],
  ["claude", () => "Claude Code"],
  ["codex", () => "Codex"],
];
const EFFORTS: [string, () => string][] = [
  ["", () => t("The engine's default")],
  ["low", () => t("Low")],
  ["medium", () => t("Medium")],
  ["high", () => t("High")],
  ["xhigh", () => t("Extra high")],
  ["max", () => t("Max")],
];

const field = (label: HTMLElement, control: HTMLElement) => el("label", { class: "workspace-default" }, label, control);
const option = (value: string, text: string) => { const o = el("option", { text }) as HTMLOptionElement; o.value = value; return o; };

export function createDefaultsEditor(backend: ProjectDefaultsBackend): {
  element: HTMLElement;
  load: (folder: string | null) => void;
  relabel: () => void;
} {
  const title = el("input", { class: "workspace-default-input" }) as HTMLInputElement;
  title.maxLength = 80;
  const engine = el("select", { class: "workspace-default-input" }) as HTMLSelectElement;
  const model = el("input", { class: "workspace-default-input" }) as HTMLInputElement;
  model.maxLength = 100;
  const effort = el("select", { class: "workspace-default-input" }) as HTMLSelectElement;
  const labels = { title: el("span"), engine: el("span"), model: el("span"), effort: el("span") };
  const head = el("p", { class: "workspace-notes-head" });
  const hint = el("p", { class: "workspace-hint" });
  const say = el("p", { class: "workspace-notes-note" });
  say.setAttribute("role", "status");
  const save = el("button", { class: "btn secondary", onclick: () => void write() }) as HTMLButtonElement;
  const element = el("div", { class: "workspace-defaults" }, head, hint,
    field(labels.title, title), field(labels.engine, engine), field(labels.model, model), field(labels.effort, effort),
    el("div", { class: "workspace-notes-row" }, el("span"), save), say);
  let folder: string | null = null;
  /** Nothing is saved until the folder's record is read: empty fields would erase it. */
  let state: "reading" | "read" | "failed" = "reading";
  let busy = false;

  const value = (v: string) => v.trim() || null;
  const current = (): ProjectDefaults => ({
    title: value(title.value),
    engine: (value(engine.value) as ProjectDefaults["engine"]),
    model: value(model.value),
    effort: value(effort.value),
  });
  const paint = () => {
    // The model and effort belong to an engine: without one they wait.
    model.disabled = effort.disabled = !engine.value;
    save.disabled = busy || state !== "read";
    save.textContent = busy ? t("Saving…") : t("Save defaults");
  };
  const fill = (d: ProjectDefaults) => {
    title.value = d.title ?? "";
    engine.value = d.engine ?? "";
    model.value = d.model ?? "";
    effort.value = d.effort ?? "";
  };
  const load = (next: string | null) => {
    if (next === folder) return;
    folder = next;
    state = "reading";
    fill({ title: null, engine: null, model: null, effort: null });
    say.textContent = "";
    element.hidden = !next;
    paint();
    if (!next) return;
    backend.read(next).then(d => {
      if (folder !== next) return;
      fill(d);
      state = "read";
      paint();
    }, () => { if (folder === next) { state = "failed"; say.textContent = t("The project's defaults could not be read."); paint(); } });
  };
  const write = async () => {
    const at = folder;
    if (!at || busy || state !== "read") return;
    busy = true;
    paint();
    try {
      const d = current();
      if (!d.engine) { d.model = null; d.effort = null; }
      await backend.write(at, d);
      say.textContent = t("Saved. A new conversation here starts with them.");
    } catch (error) {
      const why = String(error);
      say.textContent = t("Could not save: {error}", { error: DEFAULTS_SAID.includes(why) ? t(why) : why });
    }
    busy = false;
    paint();
  };
  engine.addEventListener("change", paint);
  const relabel = () => {
    head.replaceChildren(el("strong", { text: t("Defaults") }));
    hint.textContent = t("A new conversation in this project starts with these. One already started keeps its own.");
    labels.title.textContent = t("Title");
    labels.engine.textContent = t("Engine");
    labels.model.textContent = t("Model");
    labels.effort.textContent = t("Effort");
    title.placeholder = t("The folder's name");
    model.placeholder = t("The engine's default");
    const keep = [engine.value, effort.value];
    engine.replaceChildren(...ENGINES.map(([v, text]) => option(v, text())));
    effort.replaceChildren(...EFFORTS.map(([v, text]) => option(v, text())));
    [engine.value, effort.value] = keep;
    paint();
  };
  relabel();
  return { element, load, relabel };
}
