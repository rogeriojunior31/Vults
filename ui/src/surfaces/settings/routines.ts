// Scheduled tasks in Settings (Lab `scheduled-tasks`, section 5): the minimal list before the
// Specialists editor (S10). Each task: its specialist, when, the next run, the last result, a
// switch, Run now and Delete; a short form adds one. Its states: loading, error with Try again,
// empty, the list; a failed add keeps what was typed.
import { el } from "../../dom";
import { locale, t, tk } from "../../i18n";
import { button, confirmed } from "./pieces";

export interface RoutineTask {
  id: number;
  name: string;
  profile: string;
  prompt: string;
  folder: string | null;
  schedule: string;
  enabled: boolean;
  fullAccess: boolean;
  cardWaitMin: number;
  nextMs: number | null;
  lastMs: number | null;
  lastOutcome: string | null;
  lastDetail: string | null;
  running: boolean;
}

export interface RoutineList {
  tasks: RoutineTask[];
  specialists: { id: string; title: string }[];
  switch: boolean;
}

export interface NewRoutine {
  name: string;
  profile: string;
  prompt: string;
  folder: string | null;
  schedule: string;
}

export interface RoutinesApi {
  list(): Promise<RoutineList>;
  add(task: NewRoutine): Promise<number>;
  enable(id: number, on: boolean): Promise<void>;
  runNow(id: number): Promise<void>;
  remove(id: number): Promise<void>;
}

/** When a task runs, in words, from the store's form (`daily 18:00`, `weekdays 09:30`, `every 6h`). */
export function scheduleWords(schedule: string): string {
  const [kind, rest = ""] = schedule.split(" ");
  if (kind === "daily") return t("Every day at {time}", { time: rest });
  if (kind === "weekdays") return t("Weekdays at {time}", { time: rest });
  const hours = Number(rest.replace(/h$/, ""));
  return hours === 1 ? t("Every hour") : t("Every {n} hours", { n: hours });
}

/** The last run's result, in one line. */
export function outcomeWords(outcome: string | null): string {
  switch (outcome) {
    case null: return t("Not run yet.");
    case "running": return t("Running now.");
    case "done": return t("Last run finished.");
    case "timed-out": return t("Last run stopped: nobody answered its card in time.");
    case "missed": return t("Last run was missed: the computer was asleep or off.");
    case "refused": return t("Last run did not start: Scheduled runs is off or its daily budget is spent.");
    default: return t("Last run failed.");
  }
}

/** What the app answers when a change is refused: shown in the user's language. */
export const REFUSALS = [
  tk("Scheduled tasks are off (Settings → Labs)."),
  tk("Choose when the task runs."),
  tk("That specialist is unavailable."),
  tk("That task is gone."),
  tk("Its specialist is busy. Try again when it is done."),
  tk("A task needs a name of at most 80 characters."),
  tk("A task needs a prompt of at most 8000 characters."),
  tk("A task needs a specialist."),
  tk("That folder path is too long."),
];

function refusal(e: unknown, fallback: string): string {
  return typeof e === "string" && REFUSALS.includes(e) ? t(e) : fallback;
}

function when(ms: number): string {
  return new Date(ms).toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" });
}

function field(label: string, control: HTMLElement): HTMLElement {
  const name = el("span", { class: "row-title", text: label });
  return el("label", { class: "routine-field" }, name, control);
}

/** The scheduled tasks' list and form; it loads itself and reloads after each change. */
export function routinesSection(api: RoutinesApi): HTMLElement & { reload: () => void } {
  const host = Object.assign(el("div", { class: "routines" }), { reload: () => {} });
  host.setAttribute("aria-live", "polite");
  const draft = { name: "", profile: "", prompt: "", folder: "", kind: "daily", time: "09:00", hours: "6" };
  let note = "";

  const load = () => {
    host.replaceChildren(el("p", { class: "note", text: t("Loading scheduled tasks…") }));
    api.list().then(show, () => {
      host.replaceChildren(
        el("p", { class: "note error", text: t("Could not load the scheduled tasks.") }),
        button(t("Try again"), load),
      );
    });
  };
  host.reload = load;

  const act = (work: () => Promise<void>) => {
    note = "";
    work().then(load, (e: unknown) => {
      note = refusal(e, t("That did not work. Try again."));
      load();
    });
  };

  const taskRow = (task: RoutineTask, specialists: RoutineList["specialists"]): HTMLElement => {
    const who = specialists.find(s => s.id === task.profile)?.title ?? task.profile;
    const next = task.enabled && task.nextMs !== null ? t("Next run: {when}", { when: when(task.nextMs) }) : t("Off.");
    const toggle = el("input", { class: "toggle" });
    toggle.type = "checkbox";
    toggle.checked = task.enabled;
    toggle.setAttribute("aria-label", t("Run {name} on its schedule", { name: task.name }));
    toggle.addEventListener("change", () => act(() => api.enable(task.id, toggle.checked)));
    const run = button(t("Run now"), () => act(() => api.runNow(task.id)));
    run.disabled = task.running;
    run.setAttribute("aria-label", t("Run {name} now", { name: task.name }));
    const remove = confirmed(t("Delete"), t("Deletes this task and its past runs. Its conversations stay."), t("Delete task"), () => act(() => api.remove(task.id)));
    return el("div", { class: "row routine" },
      el("div", { class: "row-text" },
        el("div", { class: "row-title", text: task.name }),
        el("div", { class: "row-about", text: `${who} · ${scheduleWords(task.schedule)} · ${next}` }),
        el("div", { class: `row-about routine-last ${task.lastOutcome ?? "none"}`, text: task.running ? outcomeWords("running") : outcomeWords(task.lastOutcome) }),
      ),
      el("div", { class: "row-end" }, toggle, run, remove),
    );
  };

  const form = (specialists: RoutineList["specialists"]): HTMLElement => {
    const name = el("input", { class: "field" });
    name.value = draft.name;
    name.maxLength = 80;
    name.addEventListener("input", () => { draft.name = name.value; });
    const who = el("select", { class: "field dropdown" });
    for (const s of specialists) {
      const option = el("option", { text: s.title });
      option.value = s.id;
      who.append(option);
    }
    if (!draft.profile || !specialists.some(s => s.id === draft.profile)) draft.profile = specialists[0]?.id ?? "";
    who.value = draft.profile;
    who.addEventListener("change", () => { draft.profile = who.value; });
    const prompt = el("textarea", { class: "field" });
    prompt.value = draft.prompt;
    prompt.maxLength = 8000;
    prompt.addEventListener("input", () => { draft.prompt = prompt.value; });
    const folder = el("input", { class: "field" });
    folder.value = draft.folder;
    folder.placeholder = t("The specialist's own project");
    folder.addEventListener("input", () => { draft.folder = folder.value; });
    const kind = el("select", { class: "field dropdown" });
    for (const [value, label] of [["daily", t("Every day")], ["weekdays", t("Weekdays")], ["every", t("Every N hours")]] as const) {
      const option = el("option", { text: label });
      option.value = value;
      kind.append(option);
    }
    kind.value = draft.kind;
    const time = el("input", { class: "field" });
    time.type = "time";
    time.value = draft.time;
    time.addEventListener("input", () => { draft.time = time.value; });
    const hours = el("input", { class: "field" });
    hours.type = "number";
    hours.min = "1";
    hours.max = "24";
    hours.value = draft.hours;
    hours.addEventListener("input", () => { draft.hours = hours.value; });
    const timeField = field(t("At"), time);
    const hoursField = field(t("Hours between runs"), hours);
    const shape = () => {
      timeField.hidden = draft.kind === "every";
      hoursField.hidden = draft.kind !== "every";
    };
    kind.addEventListener("change", () => { draft.kind = kind.value; shape(); });
    shape();
    const add = button(t("Add task"), () => {
      const n = Number(draft.hours);
      const schedule = draft.kind === "every" ? `every ${n}h` : `${draft.kind} ${draft.time}`;
      if (!draft.name.trim() || !draft.prompt.trim() || !draft.profile) {
        note = t("Give the task a name, a specialist and a prompt.");
        load();
        return;
      }
      if (draft.kind === "every" && !(Number.isInteger(n) && n >= 1 && n <= 24)) {
        note = t("Choose from 1 to 24 hours.");
        load();
        return;
      }
      add.disabled = true;
      note = "";
      api.add({ name: draft.name.trim(), profile: draft.profile, prompt: draft.prompt.trim(), folder: draft.folder.trim() || null, schedule })
        .then(() => {
          Object.assign(draft, { name: "", prompt: "", folder: "" });
          load();
        }, (e: unknown) => {
          // What was typed stays: the draft is kept and shown again.
          note = refusal(e, t("Could not add the task. Try again."));
          load();
        });
    }, true);
    return el("div", { class: "routine-form" },
      el("h3", { text: t("New scheduled task") }),
      field(t("Name"), name),
      field(t("Specialist"), who),
      field(t("Prompt"), prompt),
      field(t("Folder"), folder),
      field(t("When"), kind),
      timeField,
      hoursField,
      el("p", { class: "note", text: t("A run answers only what your policies cover. Anything else waits for you as a card; after 15 minutes the run stops and fails.") }),
      add,
    );
  };

  const show = (list: RoutineList) => {
    const parts: HTMLElement[] = [];
    if (!list.switch) parts.push(el("p", { class: "note warn", text: t("Scheduled runs is off: tasks run only with Run now.") }));
    if (note) parts.push(el("p", { class: "note error", text: note }));
    if (list.tasks.length === 0) parts.push(el("p", { class: "note", text: t("No scheduled tasks yet.") }));
    for (const task of list.tasks) parts.push(taskRow(task, list.specialists));
    if (list.specialists.length) parts.push(form(list.specialists));
    else parts.push(el("p", { class: "note", text: t("Create a specialist first: a scheduled task runs as one.") }));
    host.replaceChildren(...parts);
  };

  load();
  return host;
}
