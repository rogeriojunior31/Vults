// Editor for New / Edit scheduled task in Specialists -> Scheduled tasks (S10).
import type { NewRoutine, RoutineAccessPreview, RoutineSpecialist, RoutineTask } from "../../contracts";
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { refusal } from "../../chat/scheduled-mark";
import { SPECIES } from "../../character/flock";
import { LOOK_GROUPS } from "../../character/looks";
import { specialistSpriteSet } from "../../character/specialist";
import { CASTS, castOfLook, figureReady, isFigureLook, memberByLook, membersOf, switchCast, VULTS } from "../../character/casts";
import { FOCUS_SCENE, Scene } from "../../island/scene";

export interface EditorApi {
  add(task: NewRoutine): Promise<number>;
  update(id: number, task: NewRoutine): Promise<void>;
  fullAccessPreview(id: number, enable: boolean): Promise<RoutineAccessPreview>;
  fullAccessApply(id: number, enable: boolean, fingerprint: string): Promise<void>;
}

export interface EditorDraft {
  id: number | null;
  name: string;
  prompt: string;
  folder: string;
  kind: "once" | "daily" | "weekdays" | "weekly" | "every";
  date: string;
  time: string;
  days: string[];
  hours: string;
  profile: string;
  species: string;
  look: string;
  customBird: boolean;
  runMode: "new" | "continue";
  cardWaitMin: string;
  fullAccess: boolean;
}

const WEEKDAY_CHOICES: [string, string][] = [
  ["mon", tk("Mon")],
  ["tue", tk("Tue")],
  ["wed", tk("Wed")],
  ["thu", tk("Thu")],
  ["fri", tk("Fri")],
  ["sat", tk("Sat")],
  ["sun", tk("Sun")],
];

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function accessName(access: RoutineSpecialist["access"]): string {
  if (access === "ask") return t("Asks first");
  if (access === "accept-edits") return t("Accept edits");
  if (access === "policies") return t("Your policies");
  return t("Full access");
}

/** Pure UI mirror of `vults_core::routines::cap`. */
export function cappedAccess(specialist: RoutineSpecialist["access"], taskFullAccess: boolean): RoutineSpecialist["access"] {
  return specialist === "full" && !taskFullAccess ? "policies" : specialist;
}

export function initialDraft(task: RoutineTask | null, specialists: RoutineSpecialist[]): EditorDraft {
  const specialist = (task ? specialists.find((s) => s.id === task.profile) : undefined) ?? specialists[0];
  const baseSpecies = specialist?.species ?? "atratus";
  const baseLook = specialist?.look ?? "none";
  let kind: EditorDraft["kind"] = "daily";
  let date = todayIso();
  let time = "09:00";
  let days = ["mon"];
  let hours = "6";
  if (task) {
    const parts = task.schedule.trim().split(" ");
    if (parts[0] === "once") {
      kind = "once";
      date = parts[1] ?? date;
      time = parts[2] ?? time;
    } else if (parts[0] === "weekdays") {
      kind = "weekdays";
      time = parts[1] ?? time;
    } else if (parts[0] === "weekly") {
      kind = "weekly";
      days = (parts[1] ?? "mon").split(",").filter(Boolean);
      time = parts[2] ?? time;
    } else if (parts[0] === "every") {
      kind = "every";
      hours = (parts[1] ?? "6h").replace(/h$/, "") || "6";
    } else {
      kind = "daily";
      time = parts[1] ?? time;
    }
  }
  return {
    id: task?.id ?? null,
    name: task?.name ?? "",
    prompt: task?.prompt ?? "",
    folder: task?.folder ?? "",
    kind,
    date,
    time,
    days,
    hours,
    profile: task?.profile ?? specialist?.id ?? "",
    species: task?.species ?? baseSpecies,
    look: task?.look ?? baseLook,
    customBird: Boolean(task && (task.species !== null || task.look !== null)),
    runMode: task?.runMode ?? "new",
    cardWaitMin: String(task?.cardWaitMin ?? 15),
    fullAccess: task?.fullAccess ?? false,
  };
}

function labeled(text: string, control: HTMLElement): HTMLElement {
  return el("label", { class: "routine-field" }, el("span", { class: "routine-field-label", text }), control);
}

function selectControl(label: string, options: [string, string][], value: string, onChange: (val: string) => void): HTMLElement {
  const select = el("select", { class: "field dropdown" });
  select.setAttribute("aria-label", label);
  for (const [val, text] of options) {
    const opt = el("option", { text });
    opt.value = val;
    select.append(opt);
  }
  select.value = value;
  select.addEventListener("change", () => onChange(select.value));
  return labeled(label, select);
}

function diffLines(diff: string): HTMLElement {
  const pre = el("pre", { class: "routine-diff" });
  for (const line of diff.split("\n")) {
    if (!line) continue;
    const cls = line.startsWith("+++") || line.startsWith("---") ? "meta"
      : line.startsWith("@@") ? "hunk"
        : line.startsWith("+") ? "add"
          : line.startsWith("-") ? "del"
            : "ctx";
    pre.append(el("span", { class: `routine-diff-line ${cls}`, text: line }));
  }
  return pre;
}

/** Live animated vulture sprite preview (falls back safely in headless environments without 2D canvas). */
function vulturePreview(): { element: HTMLElement; show: (species: string, look: string, active: boolean) => void; stop: () => void } {
  const box = el("div", { class: "routine-vulture-preview" });
  let scene: Scene | null = null;
  const probe = document.createElement("canvas");
  if (typeof probe.getContext === "function" && probe.getContext("2d")) {
    scene = new Scene({ ...FOCUS_SCENE, width: 144, height: 120, wire: null, zeca: { x: 24, wire: 100, scale: 3 }, emotes: false, headroom: 40 });
    scene.canvas.setAttribute("aria-hidden", "true");
    scene.setActive(false);
    box.append(scene.canvas);
  } else {
    box.append(el("span", { class: "routine-vulture-placeholder", text: t("Vulture preview") }));
  }
  return {
    element: box,
    show(species: string, look: string, active: boolean) {
      box.dataset.species = species;
      box.dataset.look = look;
      if (!scene) return;
      const { set } = specialistSpriteSet(species, look);
      // A drawn character stands as drawn: in the air it would be only its bird.
      scene.update([], null, { clip: set.clips.fly && !isFigureLook(look) ? "fly" : "idle", agent: "other", set });
      scene.setActive(active && !document.hidden);
      // Its sheet loads on first use: the bird stood in until it is there.
      void figureReady(species, look, false).then(() => {
        if (box.dataset.species === species && box.dataset.look === look && specialistSpriteSet(species, look).set !== set) this.show(species, look, active);
      });
    },
    stop() { scene?.setActive(false); },
  };
}

export function renderRoutineEditor(opts: {
  draft: EditorDraft;
  specialists: RoutineSpecialist[];
  api: EditorApi;
  active: () => boolean;
  onSaved: () => void;
  onCancel: () => void;
  onTaskUpdated: () => void;
}): { element: HTMLElement; stop: () => void } {
  const { draft, specialists, api, active, onSaved, onCancel, onTaskUpdated } = opts;
  const form = el("form", { class: "routine-editor" });
  const preview = vulturePreview();
  let busy = false;
  let error = "";
  // The field the error is about: it is marked, the error sits under it, and it takes the focus.
  let invalid: "name" | "prompt" | "profile" | "wait" | "date" | "time" | "hours" | "days" | null = null;
  let accessPreview: { enable: boolean; data: RoutineAccessPreview } | null = null;
  let accessBusy = false;

  const paint = () => {
    preview.stop();
    const spec = specialists.find((s) => s.id === draft.profile) ?? specialists[0];
    if (spec && !draft.customBird) {
      draft.species = spec.species;
      draft.look = spec.look;
    }

    const name = el("input", { class: "field" });
    name.value = draft.name;
    name.maxLength = 80;
    // Required, said to a reader and drawn as a mark; not the native attribute, whose bubble would
    // replace the error under the field.
    name.setAttribute("aria-required", "true");
    name.placeholder = t("Daily review");
    name.addEventListener("input", () => { draft.name = name.value; });

    const prompt = el("textarea", { class: "field" });
    prompt.value = draft.prompt;
    prompt.maxLength = 8000;
    prompt.setAttribute("aria-required", "true");
    prompt.rows = 4;
    prompt.placeholder = t("Check today's commits and list anything that needs attention.");
    prompt.addEventListener("input", () => { draft.prompt = prompt.value; });

    const folder = el("input", { class: "field" });
    folder.value = draft.folder;
    folder.placeholder = t("The specialist's own project");
    folder.addEventListener("input", () => { draft.folder = folder.value; });

    const what = el("section", { class: "routine-section" },
      el("h3", { text: t("What") }),
      labeled(t("Title"), name),
      labeled(t("Prompt"), prompt),
      labeled(t("Folder"), folder),
    );

    const kindSelect = selectControl(t("Schedule"), [
      ["once", t("Once")],
      ["daily", t("Every day")],
      ["weekdays", t("Weekdays")],
      ["weekly", t("Every week on…")],
      ["every", t("Every N hours")],
    ], draft.kind, (val) => {
      draft.kind = val as EditorDraft["kind"];
      paint();
    });

    const dateInput = el("input", { class: "field" });
    dateInput.type = "date";
    dateInput.value = draft.date;
    dateInput.addEventListener("input", () => { draft.date = dateInput.value; });
    const dateField = labeled(t("Date"), dateInput);
    dateField.hidden = draft.kind !== "once";

    const timeInput = el("input", { class: "field" });
    timeInput.type = "time";
    timeInput.value = draft.time;
    timeInput.addEventListener("input", () => { draft.time = timeInput.value; });
    const timeField = labeled(t("At"), timeInput);
    timeField.hidden = draft.kind === "every";

    const hoursInput = el("input", { class: "field" });
    hoursInput.type = "number";
    hoursInput.min = "1";
    hoursInput.max = "24";
    hoursInput.value = draft.hours;
    hoursInput.addEventListener("input", () => { draft.hours = hoursInput.value; });
    const hoursField = labeled(t("Hours between runs"), hoursInput);
    hoursField.hidden = draft.kind !== "every";

    const daysGroup = el("div", { class: "routine-days" });
    daysGroup.hidden = draft.kind !== "weekly";
    for (const [id, label] of WEEKDAY_CHOICES) {
      const box = el("input");
      box.type = "checkbox";
      box.checked = draft.days.includes(id);
      box.addEventListener("change", () => {
        draft.days = box.checked
          ? [...new Set([...draft.days, id])]
          : draft.days.filter((d) => d !== id);
      });
      daysGroup.append(el("label", { class: "routine-day" }, box, el("span", { text: t(label) })));
    }

    const when = el("section", { class: "routine-section" },
      el("h3", { text: t("When") }),
      kindSelect,
      daysGroup,
      el("div", { class: "routine-when-row" }, dateField, timeField, hoursField),
      el("p", { class: "note", text: t("Times use your computer's local clock.") }),
    );

    const whoSelect = selectControl(t("Who runs it"), specialists.map((s) => [s.id, `${s.title} · ${s.engine}`]), draft.profile, (val) => {
      draft.profile = val;
      accessPreview = null;
      if (!draft.customBird) {
        const nextSpec = specialists.find((s) => s.id === val);
        if (nextSpec) { draft.species = nextSpec.species; draft.look = nextSpec.look; }
      }
      paint();
    });
    const whoInfo = spec
      ? el("p", { class: "note", text: t("Engine: {engine} · Access: {access}", { engine: spec.engine, access: accessName(spec.access) }) })
      : null;
    const who = el("section", { class: "routine-section" }, el("h3", { text: t("Who does it") }), whoSelect, whoInfo);

    const pick = (species: string, look: string) => {
      draft.species = species;
      draft.look = look;
      draft.customBird = species !== (spec?.species ?? "") || look !== (spec?.look ?? "none");
      preview.show(draft.species, draft.look, active());
      paint();
    };
    // A vulture (species and accessory) or one of a cast, as the specialist's editor offers them.
    const kind = castOfLook(draft.look);
    const birdKind = selectControl(t("Type"), CASTS.map((c): [string, string] => [c.id, t(c.label)]), kind, (val) => {
      if (val === castOfLook(draft.look)) return;
      const next = switchCast(val, draft.species);
      pick(next.species, next.look);
    });
    const birdSelects = kind !== VULTS ? [
      birdKind,
      selectControl(t("Character"), membersOf(kind).map((m): [string, string] => [m.lookId, t(m.label)]), draft.look, (val) => {
        const m = memberByLook(val);
        if (m) pick(m.species, m.lookId);
      }),
    ] : [
      birdKind,
      selectControl(t("Species"), SPECIES.map((x) => [x.id, t(x.name)]), draft.species, (val) => pick(val, draft.look)),
      selectControl(t("Accessory"), LOOK_GROUPS.flatMap((g) => g.looks).filter((l) => l.value !== "auto").map((l): [string, string] => [l.value, t(l.label)]), draft.look, (val) => pick(draft.species, val)),
    ];
    const overridden = Boolean(spec && (draft.species !== spec.species || draft.look !== spec.look));
    const resetBird = overridden && spec
      ? el("button", { class: "btn secondary", text: t("Use specialist's bird"), onclick: () => {
          draft.species = spec.species;
          draft.look = spec.look;
          draft.customBird = false;
          paint();
        } })
      : null;
    if (resetBird instanceof HTMLButtonElement) resetBird.type = "button";
    preview.show(draft.species, draft.look, active());
    // Zeca keeps his own bird: a task's vulture is a specialist's only (the run ignores it).
    // Zeca's line sits under Who does it: a step with nothing to choose is not a step.
    if (draft.profile === "zeca") who.append(el("p", { class: "note", text: t("Zeca keeps his own bird on every run.") }));
    const vulture = draft.profile === "zeca" ? null : el("section", { class: "routine-section" },
      el("h3", { text: t("The vulture") }),
      el("div", { class: "routine-vulture-row" },
        preview.element,
        el("div", { class: "routine-vulture-fields" },
          ...birdSelects,
          el("p", { class: "note", text: overridden ? t("Custom bird for this task only.") : t("Follows the specialist's bird.") }),
          resetBird,
        ),
      ),
    );

    const runModeSelect = selectControl(t("Conversation"), [
      ["new", t("A new conversation")],
      ["continue", t("Continue the last one")],
    ], draft.runMode, (val) => { draft.runMode = val === "continue" ? "continue" : "new"; });
    const eachRun = el("section", { class: "routine-section" }, el("h3", { text: t("Each run") }), runModeSelect);

    const waitInput = el("input", { class: "field" });
    waitInput.type = "number";
    waitInput.min = "1";
    waitInput.max = "1440";
    waitInput.value = draft.cardWaitMin;
    waitInput.addEventListener("input", () => { draft.cardWaitMin = waitInput.value; });

    const effective = spec ? cappedAccess(spec.access, draft.fullAccess) : "ask";
    const capNote = spec?.access === "full" && !draft.fullAccess
      ? t("Who runs it has Full access, but this task runs with Your policies until you allow full access for it.")
      : effective === "full"
        ? t("Runs with Full access (destructive calls and agent questions still wait for you).")
        : effective === "policies"
          ? t("Runs with Your policies (never higher than who runs it).")
          : t("Runs with Asks first (never higher than who runs it).");

    const fullAccessBlock = el("div", { class: "routine-full-access" });
    if (spec?.access === "full") {
      if (draft.id === null) {
        fullAccessBlock.append(el("p", { class: "note", text: t("Save this task first to review and allow full access on a diff.") }));
      } else if (!accessPreview) {
        const trigger = el("button", {
          class: "btn secondary",
          text: draft.fullAccess ? t("Revoke full access for this task") : t("Allow full access for this task"),
          onclick: () => {
            if (accessBusy || draft.id === null) return;
            accessBusy = true;
            error = "";
            paint();
            const enable = !draft.fullAccess;
            void api.fullAccessPreview(draft.id, enable).then((data) => {
              accessBusy = false;
              accessPreview = { enable, data };
              paint();
            }, (e: unknown) => {
              accessBusy = false;
              error = refusal(e, t("Could not preview that change. Try again."));
              paint();
            });
          },
        });
        trigger.type = "button";
        trigger.disabled = accessBusy || busy;
        fullAccessBlock.append(trigger);
      } else {
        const currentPreview = accessPreview;
        const confirm = el("button", {
          class: "btn primary",
          text: currentPreview.enable ? t("Confirm full access") : t("Confirm change"),
          onclick: () => {
            if (accessBusy || draft.id === null) return;
            accessBusy = true;
            error = "";
            paint();
            void api.fullAccessApply(draft.id, currentPreview.enable, currentPreview.data.fingerprint).then(() => {
              accessBusy = false;
              draft.fullAccess = currentPreview.enable;
              accessPreview = null;
              onTaskUpdated();
              paint();
            }, (e: unknown) => {
              accessBusy = false;
              accessPreview = null;
              error = refusal(e, t("Could not save that change. Try again."));
              paint();
            });
          },
        });
        confirm.type = "button";
        confirm.disabled = accessBusy || busy;
        const cancelPreview = el("button", {
          class: "btn secondary",
          text: t("Cancel"),
          onclick: () => { accessPreview = null; paint(); },
        });
        cancelPreview.type = "button";
        cancelPreview.disabled = accessBusy || busy;
        fullAccessBlock.append(
          diffLines(currentPreview.data.diff),
          el("div", { class: "routine-actions-row" }, confirm, cancelPreview),
        );
      }
    }

    const needsYou = el("section", { class: "routine-section" },
      el("h3", { text: t("If it needs you") }),
      el("p", { class: "note", text: capNote }),
      labeled(t("Card wait deadline (minutes)"), waitInput),
      fullAccessBlock,
    );

    const errNode = el("p", { class: "note error", text: error });
    errNode.setAttribute("role", "alert");
    errNode.hidden = !error;

    const save = el("button", { class: "btn primary", text: draft.id === null ? t("Create task") : t("Save changes") });
    save.type = "submit";
    save.disabled = busy || accessBusy;

    const cancel = el("button", { class: "btn secondary", text: t("Cancel"), onclick: () => { if (!busy) { preview.stop(); onCancel(); } } });
    cancel.type = "button";
    cancel.disabled = busy || accessBusy;

    const fields = { name, prompt, profile: whoSelect.querySelector("select") ?? whoSelect, wait: waitInput, date: dateInput, time: timeInput, hours: hoursInput, days: daysGroup } as const;
    const bad = invalid ? fields[invalid] : null;
    if (bad && error) {
      const said = el("p", { class: "note error routine-field-error", text: error });
      said.id = "routine-field-error";
      said.setAttribute("role", "alert");
      bad.setAttribute("aria-invalid", "true");
      bad.setAttribute("aria-describedby", said.id);
      (bad.closest(".routine-field") ?? bad).after(said);
      errNode.hidden = true;
      queueMicrotask(() => (bad.matches("input, textarea, select") ? bad : bad.querySelector<HTMLElement>("input"))?.focus());
    }
    form.replaceChildren(
      el("h2", { text: draft.id === null ? t("New scheduled task") : t("Edit scheduled task") }),
      what,
      when,
      who,
      ...(vulture ? [vulture] : []),
      eachRun,
      needsYou,
      errNode,
      el("footer", { class: "routine-actions-row" }, save, cancel),
    );
  };

  form.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (busy) return;
    invalid = null;
    // One message for the one field that needs it, in the order they are on the form.
    if (!draft.name.trim() || !draft.prompt.trim()) {
      invalid = !draft.name.trim() ? "name" : "prompt";
      error = invalid === "name" ? t("Give the task a title.") : t("Write the prompt it runs.");
      paint();
      return;
    }
    let schedule = "";
    // Every kind but every-N-hours shows At: a cleared time would store a schedule with no hour.
    if (draft.kind !== "every" && !/^\d{2}:\d{2}$/.test(draft.time)) {
      error = t("Choose when the task runs.");
      invalid = "time";
      paint();
      return;
    }
    if (draft.kind === "once") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) {
        error = t("Choose when the task runs.");
        invalid = "date";
        paint();
        return;
      }
      schedule = `once ${draft.date} ${draft.time}`;
    } else if (draft.kind === "every") {
      const n = Number(draft.hours);
      if (!Number.isInteger(n) || n < 1 || n > 24) {
        error = t("Choose from 1 to 24 hours.");
        invalid = "hours";
        paint();
        return;
      }
      schedule = `every ${n}h`;
    } else if (draft.kind === "weekly") {
      const picked = WEEKDAY_CHOICES.map(([id]) => id).filter((id) => draft.days.includes(id));
      if (!picked.length) {
        error = t("Choose at least one day of the week.");
        invalid = "days";
        paint();
        return;
      }
      schedule = `weekly ${picked.join(",")} ${draft.time}`;
    } else {
      schedule = `${draft.kind} ${draft.time}`;
    }

    if (!draft.profile) {
      invalid = "profile";
      error = t("Choose who runs it.");
      paint();
      return;
    }
    const wait = Number(draft.cardWaitMin);
    if (!Number.isInteger(wait) || wait < 1 || wait > 1440) {
      error = t("A card waits from 1 minute to a day.");
      invalid = "wait";
      paint();
      return;
    }
    const spec = specialists.find((s) => s.id === draft.profile);
    const payload: NewRoutine = {
      name: draft.name.trim(),
      profile: draft.profile,
      prompt: draft.prompt.trim(),
      folder: draft.folder.trim() || null,
      schedule,
      cardWaitMin: wait,
      species: spec && draft.species === spec.species ? null : draft.species,
      look: spec && draft.look === spec.look ? null : draft.look,
      runMode: draft.runMode,
    };
    busy = true;
    error = "";
    paint();
    const work = draft.id === null ? api.add(payload).then(() => {}) : api.update(draft.id, payload);
    void work.then(() => {
      busy = false;
      preview.stop();
      onSaved();
    }, (err: unknown) => {
      busy = false;
      error = refusal(err, t("Could not save the task. Try again."));
      paint();
    });
  });

  paint();
  return { element: form, stop: () => preview.stop() };
}
