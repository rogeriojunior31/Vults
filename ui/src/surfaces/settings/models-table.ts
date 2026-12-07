// An engine's or API provider's models on Settings → Agents (t3code's models section): starred first,
// then the rest, then the ones hidden from the chat's picker. It repaints only itself, so the filter
// keeps the focus and a click never redraws the page.
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";
import { readCustomModels, readFavorites, readHiddenModels, setCustomModel, setModelFavorite, setModelsHidden, validModelId } from "../../model-prefs";
import { failure } from "../../errors";
import { button } from "./pieces";

export interface TableModel {
  id: string;
  label: string;
  /** How many effort levels it takes; none for a model without a choice. */
  efforts?: number;
  /** Added by id here, not listed by the engine: it can be removed. */
  custom?: boolean;
}

export interface ModelsTableOptions {
  /** The picker's name for the engine (`claude`, `acp:opencode`): the prefs' key. */
  engine: string;
  models: TableModel[];
  /** The model a new conversation starts with, marked. */
  def: string | null;
  /** An API provider: one model is chosen with a radio, and there is no star or picker switch. */
  choose?: { selected: string | null; set: (id: string) => Promise<void> };
  /** The engine runs any id it is given, so one can be added by hand. */
  custom?: boolean;
}

/** The filter typed in each table, kept across the page's repaints. */
const filters = new Map<string, string>();

/** Above this, the table has a filter. */
const FILTER_FROM = 8;

export function modelsTable(o: ModelsTableOptions): HTMLElement {
  const box = el("div", { class: "models-table" });
  const toolbar = el("div", { class: "models-toolbar" });
  const count = el("span", { class: "models-count" });
  count.setAttribute("aria-live", "polite");
  const body = el("div", { class: "models-body" });
  const note = el("p", { class: "note" });
  const prefs = !o.choose;
  // Effort levels said only where models differ: the same count on every row says nothing.
  const sameEfforts = new Set(o.models.map((m) => m.efforts ?? 0)).size <= 1;
  let search: HTMLInputElement | null = null;

  let adding = false;
  const all = (): TableModel[] => {
    if (!o.custom) return o.models;
    const listed = new Set(o.models.map((m) => m.id));
    return [...o.models, ...readCustomModels(o.engine).filter((id) => !listed.has(id)).map((id) => ({ id, label: id, custom: true }))];
  };

  const matches = (m: TableModel) => {
    const q = (filters.get(o.engine) ?? "").trim().toLowerCase();
    return !q || `${m.label} ${m.id}`.toLowerCase().includes(q);
  };

  const paint = () => {
    const hidden = readHiddenModels();
    const starred = readFavorites();
    const isHidden = (m: TableModel) => prefs && hidden.has(`${o.engine}:${m.id}`) && m.id !== o.def;
    const isStarred = (m: TableModel) => prefs && starred.has(`${o.engine}:${m.id}`);
    const shown = all().filter(matches);
    const groups: [string, TableModel[]][] = prefs
      ? [
          [t("Favorites"), shown.filter((m) => isStarred(m) && !isHidden(m))],
          [t("All models"), shown.filter((m) => !isStarred(m) && !isHidden(m))],
          [t("Hidden from the picker"), shown.filter(isHidden)],
        ]
      : // The provider's model on top, so a long list never hides which one is used.
        [
          [t("Selected model"), shown.filter((m) => m.id === o.choose!.selected)],
          [t("All models"), shown.filter((m) => m.id !== o.choose!.selected)],
        ];
    const models = all();
    const hiddenCount = models.filter(isHidden).length;
    const starCount = models.filter((m) => isStarred(m) && !isHidden(m)).length;
    count.textContent = prefs
      ? t("{n} models · {favorites} favorites · {hidden} hidden", { n: models.length, favorites: starCount, hidden: hiddenCount })
      : t("{n} models", { n: models.length });
    body.replaceChildren(
      ...(adding ? [addRow()] : []),
      ...groups.flatMap(([label, list]) => (list.length ? [el("div", { class: "models-group", text: label }), ...list.map((m) => modelRow(m, isStarred(m), isHidden(m)))] : [])),
      ...(shown.length ? [] : [el("p", { class: "note", text: t("No model matches the filter.") })]),
    );
    if (prefs) {
      const visible = models.filter((m) => m.id !== o.def);
      const allHidden = visible.length > 0 && visible.every(isHidden);
      bulk.textContent = allHidden ? t("Show all") : t("Hide all");
      bulk.onclick = () => {
        setModelsHidden(o.engine, visible.map((m) => m.id), !allHidden);
        paint();
      };
    }
  };

  // The row moves to another group: the focus goes with it, the list stays where it was scrolled.
  const repaintKeeping = (id: string, control: string) => {
    const top = body.scrollTop;
    paint();
    body.scrollTop = top;
    body.querySelector<HTMLElement>(`[data-model="${CSS.escape(id)}"] ${control}`)?.focus({ preventScroll: true });
  };

  const modelRow = (m: TableModel, star: boolean, hidden: boolean): HTMLElement => {
    const line = el("div", { class: `models-row${hidden ? " hidden" : ""}` });
    if (prefs) {
      const b = el("button", { class: `models-star${star ? " on" : ""}` }, icon("star", 14, 2));
      b.setAttribute("aria-pressed", String(star));
      b.setAttribute("aria-label", star ? t("Remove {model} from favorites", { model: m.label }) : t("Add {model} to favorites", { model: m.label }));
      b.addEventListener("click", () => {
        setModelFavorite(o.engine, m.id, !star);
        repaintKeeping(m.id, ".models-star");
      });
      line.append(b);
    } else {
      const radio = el("input") as HTMLInputElement;
      radio.type = "radio";
      radio.name = `model-${o.engine}`;
      radio.checked = m.id === o.choose!.selected;
      radio.setAttribute("aria-label", t("Use {model}", { model: m.label }));
      radio.addEventListener("change", () => {
        const before = o.choose!.selected;
        o.choose!.selected = m.id;
        note.textContent = "";
        paint();
        o.choose!.set(m.id).catch((e) => {
          o.choose!.selected = before;
          note.textContent = failure(t("Could not change the model."), e);
          paint();
        });
      });
      line.append(radio);
    }
    line.dataset.model = m.id;
    line.append(
      el(
        "span",
        { class: "models-name" },
        el("span", { class: "models-label", text: m.label }),
        m.id !== m.label ? el("span", { class: "models-id", text: m.id }) : null,
        m.id === o.def ? el("span", { class: "badge", text: t("New conversations") }) : null,
        m.custom ? el("span", { class: "badge", text: t("Custom") }) : null,
      ),
      el("span", { class: "models-caps", text: !sameEfforts && m.efforts ? t("{n} effort levels", { n: m.efforts }) : "" }),
    );
    if (prefs) {
      // The model a new conversation starts with always shows in the picker.
      const show = el("input") as HTMLInputElement;
      show.type = "checkbox";
      show.className = "toggle small";
      show.checked = !hidden;
      show.disabled = m.id === o.def;
      show.setAttribute("aria-label", t("Show {model} in the picker", { model: m.label }));
      show.addEventListener("change", () => {
        setModelsHidden(o.engine, [m.id], !show.checked);
        repaintKeeping(m.id, ".toggle");
      });
      line.append(show);
    }
    if (m.custom) {
      const remove = el("button", { class: "models-remove" }, icon("trash", 13, 2));
      remove.setAttribute("aria-label", t("Remove {model}", { model: m.label }));
      remove.title = remove.getAttribute("aria-label")!;
      remove.addEventListener("click", () => {
        setCustomModel(o.engine, m.id, false);
        setModelFavorite(o.engine, m.id, false);
        paint();
        addButton?.focus();
      });
      line.append(remove);
    } else if (o.custom) line.append(el("span"));
    return line;
  };

  const addRow = (): HTMLElement => {
    const field = el("input", { class: "field models-add-field" }) as HTMLInputElement;
    field.placeholder = t("Model id, as its CLI takes it");
    field.setAttribute("aria-label", t("New model id"));
    field.spellcheck = false;
    const error = el("p", { class: "note error models-add-error" });
    error.setAttribute("role", "alert");
    const close = () => {
      adding = false;
      paint();
      addButton?.focus();
    };
    const add = () => {
      const id = field.value.trim();
      const known = all().some((m) => m.id === id);
      const problem = !id ? t("Enter a model id.") : known ? t("That model is already listed.") : !validModelId(id) ? t("A model id is letters, digits and . _ : / [ ] @ - only.") : "";
      if (problem) {
        error.textContent = problem;
        field.setAttribute("aria-invalid", "true");
        return;
      }
      setCustomModel(o.engine, id, true);
      close();
    };
    field.addEventListener("keydown", (e) => {
      if (e.key === "Enter") add();
      else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      } else return;
      e.preventDefault();
    });
    queueMicrotask(() => field.focus());
    return el("div", { class: "models-add" }, el("div", { class: "inline" }, field, button(t("Add"), add, true), button(t("Cancel"), close)), error);
  };

  const addButton = o.custom
    ? el("button", { class: "btn quiet models-bulk with-icon", onclick: () => { adding = true; paint(); } }, icon("plus", 13, 2), el("span", { text: t("Add custom model") }))
    : null;
  const bulk = el("button", { class: "btn quiet models-bulk" });
  if (all().length > FILTER_FROM) {
    search = el("input", { class: "field models-filter" }) as HTMLInputElement;
    search.type = "search";
    search.placeholder = t("Filter models");
    search.setAttribute("aria-label", t("Filter models"));
    search.value = filters.get(o.engine) ?? "";
    search.addEventListener("input", () => {
      filters.set(o.engine, search!.value);
      paint();
    });
    search.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !search!.value) return;
      e.preventDefault();
      e.stopPropagation();
      search!.value = "";
      filters.set(o.engine, "");
      paint();
    });
  }
  toolbar.append(...(search ? [search] : []), count, ...(prefs ? [bulk] : []), ...(addButton ? [addButton] : []));
  paint();
  box.append(toolbar, body, note);
  return box;
}
