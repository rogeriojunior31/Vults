// Small controls shared by the settings pages.
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";

let rowNumber = 0;
const standaloneFeedback = new WeakMap<HTMLElement, HTMLElement>();

export interface ProjectOverrideOption {
  count?: number;
  projects?: string[];
  onJump?: () => void;
}

export interface SettingsRowResetOption {
  /** Key in `settingsDefaults()`, used when `isDefault` is not supplied. */
  field?: string;
  /** Current value compared against `settingsDefaults()[field]`. */
  current?: unknown;
  /** Custom predicate returning true when the row already matches its default. */
  isDefault?: () => boolean;
  /** Default value label shown in the reset button tooltip. */
  defaultLabel?: string;
  /** Applies the reset (for example via `Bridge.applySettingsPatch`). */
  apply: () => void | Promise<void>;
}

export interface SettingsRowOptions {
  more?: string;
  lockedReason?: string;
  /** The title of the row whose switch lifts the lock: the note becomes a button to it. */
  unlockedBy?: string;
  projectOverride?: boolean | ProjectOverrideOption;
  reset?: SettingsRowResetOption;
}

export interface SettingsRow extends SettingsRowOptions {
  title: string;
  about: string;
  control: HTMLElement;
}

type SettingField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement;
const fields = (control: HTMLElement): SettingField[] => control.matches("input, select, textarea, button")
  ? [control as SettingField] : [...control.querySelectorAll<SettingField>("input, select, textarea, button")];
type SettingView = { control: HTMLElement; feedback: HTMLElement; disabled: boolean[] };
const operations = new Map<string, { pending: boolean; error: boolean; message: string; views: SettingView[]; sync: (control: HTMLElement) => void }>();

function showOperation(view: SettingView, state: NonNullable<ReturnType<typeof operations.get>>): void {
  if (state.pending || state.views.includes(view)) state.sync(view.control);
  view.control.setAttribute("aria-busy", String(state.pending));
  fields(view.control).forEach((field, i) => {
    field.disabled = state.pending || view.disabled[i] || field.dataset.locked === "true";
  });
  view.feedback.textContent = state.message;
  view.feedback.className = `setting-feedback${state.error ? " error" : ""}`;
}

/** Native controls share one pending operation even if a settings event repaints their row. */
export function saveSetting(control: HTMLElement, write: () => Promise<void>, rollback: () => void): void {
  const key = control.dataset.setting;
  if (control.getAttribute("aria-busy") === "true" || key && operations.get(key)?.pending) return;
  const focused = fields(control).indexOf(document.activeElement as SettingField);
  const capture = () => {
    const values = fields(control).map(field => ({ value: field.value, checked: (field as HTMLInputElement).checked, pressed: field.getAttribute("aria-pressed") }));
    return (next: HTMLElement) => fields(next).forEach((field, i) => {
      const value = values[i];
      if (!value) return;
      if (field.matches("input")) (field as HTMLInputElement).checked = value.checked;
      if (field.matches("select")) {
        field.value = value.value;
        field.dataset.savedValue = value.value;
      }
      if (value.pressed !== null) {
        field.setAttribute("aria-pressed", value.pressed);
        field.classList.toggle("on", value.pressed === "true");
      }
    });
  };
  const feedback = control.closest(".row")?.querySelector<HTMLElement>(".setting-feedback")
    ?? standaloneFeedback.get(control) ?? el("span", { class: "setting-feedback" });
  standaloneFeedback.set(control, feedback);
  feedback.setAttribute("role", "status");
  if (!feedback.parentElement) control.parentElement?.append(feedback);
  const state = { pending: true, error: false, message: t("Saving…"), views: [{ control, feedback, disabled: fields(control).map(field => field.disabled) }], sync: capture() };
  if (key) operations.set(key, state);
  state.views.forEach(view => showOperation(view, state));
  void Promise.resolve().then(write).then(() => { state.message = t("Saved."); }, () => {
    rollback();
    state.sync = capture();
    state.error = true;
    state.message = t("Could not save. Your previous choice is restored. Try again.");
  }).finally(() => {
    state.pending = false;
    state.views.forEach(view => showOperation(view, state));
    if (focused >= 0 && document.activeElement === document.body) {
      const latest = state.views.filter(view => view.control.isConnected).at(-1);
      if (latest) fields(latest.control)[focused]?.focus({ preventScroll: true });
    }
    state.views = [];
    if (key && operations.get(key) === state) operations.delete(key);
  });
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** *Restore default* for a row whose control was marked with its default (`withDefault`): shown
 *  only while the value differs, and it sets the control as a person would, so the control's own
 *  save, feedback and rollback run. */
function resetDefault(control: HTMLElement, title: string, locked: boolean): HTMLElement | null {
  const target = control.matches("input, select") ? control as HTMLInputElement | HTMLSelectElement
    : control.querySelector<HTMLInputElement | HTMLSelectElement>("[data-default], [data-default-index]");
  if (!target || (target.dataset.default === undefined && target.dataset.defaultIndex === undefined)) return null;
  const checkbox = (target as HTMLInputElement).type === "checkbox";
  const isDefault = () => checkbox
    ? String((target as HTMLInputElement).checked) === target.dataset.default
    : target.value === target.dataset.defaultIndex;
  const b = el("button", { class: "icon-button reset-default", onclick: () => {
    if (locked) return;
    if (checkbox) (target as HTMLInputElement).checked = target.dataset.default === "true";
    else target.value = target.dataset.defaultIndex!;
    target.dispatchEvent(new Event("change"));
    b.hidden = isDefault();
    target.focus();
  } }) as HTMLButtonElement;
  b.append(icon("retry", 13, 2));
  b.setAttribute("aria-label", t("Restore the default of {title}", { title }));
  const value = checkbox ? (target.dataset.default === "true" ? t("On") : t("Off"))
    : (target as HTMLSelectElement).options?.[Number(target.dataset.defaultIndex)]?.text ?? "";
  b.title = value ? t("Restore default: {value}", { value }) : t("Restore default");
  b.hidden = isDefault();
  b.disabled = locked;
  target.addEventListener("change", () => { b.hidden = isDefault(); });
  return b;
}

function customResetButton(opt: SettingsRowResetOption, title: string, locked: boolean): HTMLElement | null {
  const isDefault = (): boolean => {
    if (opt.isDefault) return opt.isDefault();
    if (opt.field && opt.field in defaults) return sameValue(opt.current, defaults[opt.field]);
    return true;
  };
  const b = el("button", { class: "icon-button reset-default", onclick: () => {
    if (locked) return;
    void Promise.resolve(opt.apply()).then(() => { b.hidden = isDefault(); });
  } }) as HTMLButtonElement;
  b.append(icon("retry", 13, 2));
  b.setAttribute("aria-label", t("Restore the default of {title}", { title }));
  const fallbackLabel = opt.defaultLabel ?? (opt.field && opt.field in defaults ? String(defaults[opt.field] ?? "") : "");
  b.title = fallbackLabel ? t("Restore default: {value}", { value: fallbackLabel }) : t("Restore default");
  b.hidden = isDefault();
  b.disabled = locked;
  return b;
}

export function overrideBadge(option: boolean | ProjectOverrideOption | undefined): HTMLElement | null {
  if (!option) return null;
  const info: ProjectOverrideOption = option === true ? { count: 1 } : option;
  const count = info.count ?? info.projects?.length ?? 0;
  if (option !== true && count <= 0) return null;
  const label = count > 1 ? t("Overridden in {n} projects", { n: count }) : t("Overridden in project");
  const badge = el("button", {
    class: "badge project-override",
    text: label,
    onclick: () => info.onJump?.(),
  }) as HTMLButtonElement;
  badge.type = "button";
  badge.dataset.projectOverride = "true";
  badge.title = info.projects?.length
    ? t("Overridden in: {projects}. Open Projects settings.", { projects: info.projects.join(", ") })
    : t("Overridden per project. Open Projects settings.");
  return badge;
}

/** A fresh install's settings, as the app reports them (`settings_defaults`). */
let defaults: Record<string, unknown> = {};
let pendingDefault: { value: unknown } | null = null;
export function setDefaults(next: Record<string, unknown>): void { defaults = next; }
export function getDefaults(): Record<string, unknown> { return defaults; }
/** `value`, marking the control built next with `key`'s default, so its row can offer *Restore
 *  default*. Used as the control's first argument: `toggle(withDefault("sounds", sounds), …)`. */
export function withDefault<T>(key: string, value: T): T {
  pendingDefault = key in defaults ? { value: defaults[key] } : null;
  return value;
}
/** The default the control being built was marked with, once. */
export function takeDefault(): { value: unknown } | null {
  const taken = pendingDefault;
  pendingDefault = null;
  return taken;
}

export function toggle(on: boolean, change: (on: boolean) => Promise<void>): HTMLInputElement {
  const fallback = takeDefault();
  const input = document.createElement("input");
  input.type = "checkbox";
  input.className = "toggle";
  input.checked = on;
  if (typeof fallback?.value === "boolean") input.dataset.default = String(fallback.value);
  input.addEventListener("change", () => {
    if (input.getAttribute("aria-busy") === "true") return;
    const next = input.checked;
    saveSetting(input, () => change(next), () => { input.checked = !next; });
  });
  return input;
}

/** A long description: its first sentence to read at a glance, the rest for More. Each part is
 *  whole sentences of the translated text, so no fragment is ever shown. */
export function briefly(about: string): [string, string] {
  if (about.length <= 140) return [about, ""];
  const cut = /[.!?](?=\s+\S)|[。！？](?=\S)/g;
  for (let m = cut.exec(about); m; m = cut.exec(about)) {
    const end = m.index + 1;
    // A first sentence too short to say what the row does keeps the next one with it.
    if (end < 40) continue;
    const rest = about.slice(end).trim();
    return rest ? [about.slice(0, end), rest] : [about, ""];
  }
  return [about, ""];
}

export function row(
  title: string,
  about: string,
  control: HTMLElement,
  moreOrOptions?: string | SettingsRowOptions,
  extra?: SettingsRowOptions,
): HTMLElement {
  const opts: SettingsRowOptions = typeof moreOrOptions === "object" && moreOrOptions !== null
    ? { ...moreOrOptions, ...extra }
    : { more: moreOrOptions, ...extra };
  const [shown, rest] = briefly(about);
  about = shown;
  const more = [rest, opts.more].filter(Boolean).join(" ") || undefined;
  const titleId = `settings-row-title-${++rowNumber}`;
  const titleElement = el("div", { class: "row-title", text: title });
  titleElement.id = titleId;
  const badge = overrideBadge(opts.projectOverride);
  const head = badge ? el("div", { class: "row-head" }, titleElement, badge) : titleElement;
  const description = el("div", { class: "row-about", text: about });
  description.id = `${titleId}-about`;
  const locked = Boolean(opts.lockedReason);
  const isControl = control.matches("input, select, textarea, button");
  const isStatic = control.matches("code, .badge, .keycaps");
  if (!isControl && !isStatic && !control.hasAttribute("role")) control.setAttribute("role", "group");
  if (!control.hasAttribute("aria-label") && !control.hasAttribute("aria-labelledby")) control.setAttribute("aria-labelledby", titleId);
  if (!isStatic) control.setAttribute("aria-describedby", description.id);
  control.dataset.setting = title;
  if (locked && opts.lockedReason) {
    control.title = opts.lockedReason;
    control.setAttribute("aria-disabled", "true");
  }
  fields(control).forEach((field, i) => {
    if (field !== control) field.dataset.setting = `${title}:${i}`;
    if (!field.matches("button") && !field.hasAttribute("aria-label")) field.setAttribute("aria-labelledby", titleId);
    field.setAttribute("aria-describedby", description.id);
    if (locked && opts.lockedReason) {
      field.disabled = true;
      field.setAttribute("disabled", "");
      field.dataset.locked = "true";
      field.setAttribute("aria-disabled", "true");
      if (!field.title) field.title = opts.lockedReason;
    }
  });
  const feedback = el("span", { class: "setting-feedback" });
  feedback.setAttribute("role", "status");
  const state = operations.get(title);
  if (state) {
    const view = { control, feedback, disabled: fields(control).map(field => field.disabled) };
    if (state.pending) state.views.push(view);
    showOperation(view, state);
  }
  const summary = el("summary", { class: "row-more-toggle" }, icon("info", 14, 2), el("span", { class: "sr-only", text: t("More") }));
  // Thirty "More" read alike to a screen reader: each names its row.
  summary.setAttribute("aria-label", t("More about {title}", { title }));
  summary.title = t("More about {title}", { title });
  const details = more ? el("details", { class: "row-more" }, summary, el("p", { text: more })) : null;
  const lockNote = locked && opts.lockedReason
    ? (() => {
        const by = opts.unlockedBy;
        if (by) {
          const go = el("button", { class: "row-lock row-lock-go" }, icon("lock", 12, 2), el("span", { text: opts.lockedReason }), icon("arrowRight", 12, 2)) as HTMLButtonElement;
          go.addEventListener("click", () => {
            const owner = [...document.querySelectorAll<HTMLElement>(".row")].find((r) => r.querySelector(".row-title")?.textContent === by);
            const target = owner?.querySelector<HTMLElement>("input, button:not(.row-lock-go), select");
            const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
            owner?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
            target?.focus({ preventScroll: true });
            // The search's landing pulse: the eye finds the switch, not only the focus.
            if (owner) {
              owner.classList.remove("row-search-pulse");
              void owner.offsetWidth;
              owner.classList.add("row-search-pulse");
              window.setTimeout(() => owner.classList.remove("row-search-pulse"), 1600);
            }
          });
          return go;
        }
        const note = el("div", { class: "row-lock" }, icon("lock", 12, 2), el("span", { text: opts.lockedReason }));
        note.title = opts.lockedReason;
        note.setAttribute("role", "note");
        return note;
      })()
    : null;
  const reset = resetDefault(control, title, locked) ?? (opts.reset ? customResetButton(opts.reset, title, locked) : null);
  if (details) details.dataset.setting = title;
  const wide = control.matches?.(".segmented.wide") ?? false;
  const rowEl = el(
    "div",
    { class: `row${locked ? " row-locked" : ""}` },
    el(
      "div",
      { class: "row-text" },
      head,
      description,
      lockNote,
      wide ? null : details,
      feedback,
    ),
    reset ? el("div", { class: "row-end" }, reset, control) : control,
    // Under a wide choice, More follows the choice rather than splitting it from its words.
    wide ? details : null,
  );
  if (locked && opts.lockedReason) rowEl.dataset.lockedReason = opts.lockedReason;
  return rowEl;
}

export function settingsRow(spec: SettingsRow): HTMLElement {
  return row(spec.title, spec.about, spec.control, spec);
}

/** A fold's summary: the Lucide chevron, turned a quarter when open (as the Room's folds), then its words. */
export function summary(text: string): HTMLElement {
  return el("summary", {}, icon("chevron", 13, 2), el("span", { text }));
}

export function disclosure(title: string, ...content: HTMLElement[]): HTMLDetailsElement {
  const details = el("details", { class: "settings-disclosure" }, summary(title), el("div", { class: "disclosure-body" }, ...content));
  details.dataset.setting = title;
  return details;
}

/** A removal that asks first, in place: its effect, Cancel (focused) and the removal itself. The
 *  first click runs nothing, and a held Enter lands on Cancel, never on the removal. */
export function confirmed(label: string, effect: string, confirm: string, run: () => void | Promise<void>): HTMLElement {
  const wrap = el("div", { class: "confirm" });
  const idle = (): HTMLButtonElement => {
    const start = button(label, arm);
    wrap.classList.remove("armed");
    wrap.replaceChildren(start);
    return start;
  };
  const arm = () => {
    const about = el("p", { class: "confirm-effect", text: effect });
    about.id = `confirm-${++confirms}`;
    const cancel = button(t("Cancel"), () => idle().focus());
    const go: HTMLButtonElement = el("button", {
      class: "btn danger",
      text: confirm,
      onclick: () => {
        if (go.disabled) return;
        go.disabled = cancel.disabled = true;
        void Promise.resolve()
          .then(run)
          .finally(() => {
            if (wrap.isConnected) idle();
          });
      },
    });
    go.setAttribute("aria-describedby", about.id);
    wrap.classList.add("armed");
    wrap.replaceChildren(about, el("div", { class: "actions" }, cancel, go));
    cancel.focus();
  };
  wrap.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !wrap.classList.contains("armed")) return;
    e.stopPropagation();
    idle().focus();
  });
  idle();
  return wrap;
}
let confirms = 0;

export function button(text: string, onclick: () => void, primary = false): HTMLButtonElement {
  return el("button", { class: primary ? "btn primary" : "btn", text, onclick });
}

/** A unified diff with its added and removed lines colored. */
export function diff(text: string): HTMLElement {
  const pre = el("pre", { class: "diff" });
  for (const line of text.split("\n")) {
    const kind = line.startsWith("+++") || line.startsWith("---") ? "meta" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : line.startsWith("@@") ? "hunk" : "";
    pre.append(el("span", { class: `dl ${kind}`, text: `${line}\n` }));
  }
  // The diff is what the user approves: it takes the focus so the keyboard can scroll all of it.
  pre.tabIndex = 0;
  pre.setAttribute("role", "region");
  pre.setAttribute("aria-label", t("Configuration diff"));
  return pre;
}
