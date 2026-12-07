// Specialists -> Scheduled tasks (S10): list of tasks, run history, and 6-step editor.
import type { NewRoutine, RoutineAccessPreview, RoutineList, RoutineRun, RoutineSpecialist, RoutineTask } from "../../contracts";
import { el } from "../../dom";
import { locale, t } from "../../i18n";
import { nextRunWords, outcomeWords, refusal, scheduleWords } from "../../chat/scheduled-mark";
import { specialistSpriteSet } from "../../character/specialist";
import { drawFrame, frameAt } from "../../character/sprites";
import { icon } from "../../island/icons";
import { initialDraft, renderRoutineEditor, type EditorDraft } from "./routines-editor";

export interface NestRoutinesApi {
  list(): Promise<RoutineList>;
  add(task: NewRoutine): Promise<number>;
  update(id: number, task: NewRoutine): Promise<void>;
  enable(id: number, on: boolean): Promise<void>;
  runNow(id: number): Promise<void>;
  remove(id: number): Promise<void>;
  runs(id: number): Promise<RoutineRun[]>;
  fullAccessPreview(id: number, enable: boolean): Promise<RoutineAccessPreview>;
  fullAccessApply(id: number, enable: boolean, fingerprint: string): Promise<void>;
  openConversation?: (profile: string, conversationId: number) => Promise<void>;
  openSettings?: () => void;
  /** Back to the Specialists page; none where the view is a page of its own (Settings), which
   *  then draws its own title. */
  back?: () => void;
  onCount?: (count: number) => void;
  /** Drawn above an empty list's words (Settings puts Zeca there). */
  emptyArt?: () => HTMLElement;
}

function birdIcon(species: string, look: string): HTMLElement {
  const wrap = el("span", { class: "routine-bird" });
  wrap.dataset.species = species;
  wrap.dataset.look = look;
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 48;
  canvas.setAttribute("aria-hidden", "true");
  const ctx = typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
  if (ctx) {
    const { set } = specialistSpriteSet(species, look);
    const frame = frameAt(set.clips.idle, 0);
    const left = Math.min(...frame.layers.map(([, x]) => x));
    const top = Math.min(...frame.layers.map(([, , y]) => y));
    const right = Math.max(...frame.layers.map(([part, x]) => x + Math.max(...set.parts[part].map((r) => r.length))));
    const bottom = Math.max(...frame.layers.map(([part, , y]) => y + set.parts[part].length));
    const scale = Math.max(1, Math.min(2, Math.floor(40 / Math.max(right - left, bottom - top))));
    drawFrame(ctx, set, frame, Math.floor((48 / scale - right + left) / 2) - left - frame.dx, Math.floor((48 / scale - bottom + top) / 2) - top - frame.dy, scale);
    wrap.append(canvas);
  } else {
    wrap.append(icon("bird", 18, 1.8));
  }
  return wrap;
}

function runWhen(ms: number): string {
  return new Date(ms).toLocaleString(locale(), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function runLabel(outcome: string): string {
  switch (outcome) {
    case "running": return t("Running now.");
    case "done": return t("Finished");
    case "timed-out": return t("Timed out");
    case "missed": return t("Missed");
    case "refused": return t("Refused");
    default: return t("Failed");
  }
}

export function createNestRoutines(api: NestRoutinesApi): {
  element: HTMLElement;
  open: (editTaskId?: number) => void;
  reload: () => void;
  visible: (on: boolean) => void;
  relabel: () => void;
  /** A task is open in the editor: closing the window would drop it. */
  editing: () => boolean;
} {
  const host = el("section", { class: "nest-routines" });
  host.setAttribute("aria-live", "polite");
  // Esc closes an untouched editor first, wherever the focus is; a changed one lets Esc reach the
  // window, which asks before dropping it.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || !host.isConnected || !editing || openedAs.get(editing) !== JSON.stringify(editing)) return;
    event.preventDefault();
    event.stopPropagation();
    closeEditor();
  });
  // Back on the list, focus lands where the editor was opened from, not on the page's top.
  const closeEditor = () => {
    editing = null;
    paint();
    returnFocus();
  };
  const returnFocus = () => {
    const from = openedFrom === null ? null : host.querySelector<HTMLElement>(`[data-edit-task="${openedFrom}"]`);
    (from ?? host.querySelector<HTMLElement>(".btn.primary"))?.focus();
  };

  let active = false;
  let state: { kind: "loading" } | { kind: "error" } | { kind: "ready"; data: RoutineList } = { kind: "loading" };
  let note = "";
  let editing: EditorDraft | null = null;
  // The task whose Edit opened the editor (null for a new one), and whether a reload owes it focus.
  let openedFrom: number | null = null;
  let refocus = false;
  const openedAs = new WeakMap<EditorDraft, string>();
  let pendingEditId: number | null = null;
  let confirmingDelete: number | null = null;
  const expanded = new Set<number>();
  const runCache = new Map<number, { loading: boolean; error: boolean; rows: RoutineRun[] }>();
  let editorHandle: { element: HTMLElement; stop: () => void } | null = null;

  const loadRuns = (taskId: number) => {
    runCache.set(taskId, { loading: true, error: false, rows: runCache.get(taskId)?.rows ?? [] });
    paint();
    void api.runs(taskId).then(
      (rows) => { runCache.set(taskId, { loading: false, error: false, rows }); paint(); },
      () => { runCache.set(taskId, { loading: false, error: true, rows: [] }); paint(); },
    );
  };

  const reload = () => {
    if (state.kind !== "ready") {
      state = { kind: "loading" };
      paint();
    }
    void api.list().then(
      (data) => {
        api.onCount?.(data.tasks.length);
        state = { kind: "ready", data };
        if (pendingEditId !== null) {
          const found = data.tasks.find((task) => task.id === pendingEditId);
          pendingEditId = null;
          if (found) editing = initialDraft(found, data.specialists);
        }
        for (const id of expanded) loadRuns(id);
        paint();
        if (refocus) {
          refocus = false;
          returnFocus();
        }
      },
      () => {
        state = { kind: "error" };
        paint();
      },
    );
  };

  const act = (work: () => Promise<void>) => {
    note = "";
    void work().then(reload, (err: unknown) => {
      note = refusal(err, t("That did not work. Try again."));
      reload();
    });
  };

  const renderRuns = (task: RoutineTask): HTMLElement => {
    const entry = runCache.get(task.id);
    if (!entry || entry.loading) return el("div", { class: "routine-runs" }, el("p", { class: "note", text: t("Loading recent runs…") }));
    if (entry.error) {
      const retry = el("button", { class: "btn secondary", text: t("Try again"), onclick: () => loadRuns(task.id) });
      retry.type = "button";
      return el("div", { class: "routine-runs" }, el("p", { class: "note error", text: t("Could not load recent runs.") }), retry);
    }
    if (!entry.rows.length) return el("div", { class: "routine-runs" }, el("p", { class: "note", text: t("No runs yet.") }));
    return el("div", { class: "routine-runs" },
      ...entry.rows.map((run) => {
        const openBtn = run.conversation !== null && api.openConversation
          ? el("button", { class: "btn secondary routine-open-chat", text: t("Open conversation"), onclick: () => void api.openConversation!(run.profile, run.conversation!) })
          : null;
        if (openBtn instanceof HTMLButtonElement) openBtn.type = "button";
        return el("div", { class: "routine-run-row" },
          el("span", { class: `routine-dot ${run.outcome}` }),
          el("span", { class: "routine-run-status", text: runLabel(run.outcome) }),
          el("span", { class: "routine-run-when", text: runWhen(run.startedMs) }),
          run.detail ? el("span", { class: "routine-run-detail", text: run.detail }) : null,
          openBtn,
        );
      }),
    );
  };

  const renderTask = (task: RoutineTask, specialists: RoutineSpecialist[]): HTMLElement => {
    const spec = specialists.find((s) => s.id === task.profile);
    const who = spec?.title ?? task.profile;
    const species = task.species ?? spec?.species ?? "atratus";
    const look = task.look ?? spec?.look ?? "none";
    const next = nextRunWords(task.nextMs, task.enabled);
    const status = task.running ? "running" : task.lastOutcome;
    const lastLine = outcomeWords(status);

    const toggle = el("input", { class: "toggle" });
    toggle.type = "checkbox";
    toggle.checked = task.enabled;
    toggle.setAttribute("aria-label", t("Run {name} on its schedule", { name: task.name }));
    toggle.addEventListener("change", () => act(() => api.enable(task.id, toggle.checked)));

    const runNow = el("button", { class: "btn secondary", text: t("Run now"), onclick: () => act(() => api.runNow(task.id)) });
    runNow.type = "button";
    runNow.disabled = task.running;
    runNow.setAttribute("aria-label", t("Run {name} now", { name: task.name }));

    const editBtn = el("button", { class: "btn secondary", text: t("Edit"), onclick: () => {
      note = "";
      confirmingDelete = null;
      openedFrom = task.id;
      editing = initialDraft(task, specialists);
      paint();
    } });
    editBtn.dataset.editTask = String(task.id);
    editBtn.type = "button";

    const isExpanded = expanded.has(task.id);
    const runsBtn = el("button", { class: "btn secondary", text: t("Last runs"), onclick: () => {
      if (expanded.has(task.id)) expanded.delete(task.id);
      else { expanded.add(task.id); loadRuns(task.id); }
      paint();
    } });
    runsBtn.type = "button";
    runsBtn.setAttribute("aria-expanded", String(isExpanded));

    let deleteArea: HTMLElement;
    if (confirmingDelete === task.id) {
      const yes = el("button", { class: "btn danger", text: t("Delete task"), onclick: () => {
        confirmingDelete = null;
        act(() => api.remove(task.id));
      } });
      yes.type = "button";
      const no = el("button", { class: "btn secondary", text: t("Cancel"), onclick: () => { confirmingDelete = null; paint(); } });
      no.type = "button";
      deleteArea = el("div", { class: "routine-delete-confirm" },
        el("span", { class: "note", text: t("Deletes this task and its past runs. Its conversations stay.") }),
        yes, no,
      );
    } else {
      const del = el("button", { class: "btn secondary", text: t("Delete"), onclick: () => { confirmingDelete = task.id; paint(); } });
      del.type = "button";
      deleteArea = del;
    }

    const badges = el("div", { class: "routine-badges" },
      task.fullAccess ? el("span", { class: "routine-tag warn", text: t("Full access") }) : null,
      task.runMode === "continue" ? el("span", { class: "routine-tag", text: t("Continues last conversation") }) : null,
    );

    return el("article", { class: "routine-card" },
      el("div", { class: "routine-card-main" },
        birdIcon(species, look),
        el("div", { class: "routine-card-info" },
          el("div", { class: "routine-card-title-row" }, el("strong", { text: task.name }), badges),
          el("div", { class: "routine-card-meta", text: `${who} · ${scheduleWords(task.schedule)} · ${next}` }),
          el("div", { class: "routine-card-result" },
            el("span", { class: `routine-dot ${status ?? "none"}` }),
            el("span", { text: lastLine }),
            task.lastDetail ? el("span", { class: "routine-card-detail", text: task.lastDetail }) : null,
          ),
        ),
        el("div", { class: "routine-card-controls" }, toggle, runNow, editBtn, runsBtn, deleteArea),
      ),
      isExpanded ? renderRuns(task) : null,
    );
  };

  const paint = () => {
    editorHandle?.stop();
    editorHandle = null;

    const canCreate = state.kind === "ready" && state.data.specialists.length > 0 && editing === null;
    const createBtn = canCreate
      ? el("button", { class: "btn primary", text: t("New scheduled task"), onclick: () => {
          if (state.kind !== "ready") return;
          note = "";
          openedFrom = null;
          editing = initialDraft(null, state.data.specialists);
          paint();
        } })
      : null;
    if (createBtn instanceof HTMLButtonElement) createBtn.type = "button";

    // Only where there is a page to go back to; in Settings the editor's own Cancel leads back.
    const backBtn = api.back ? el("button", {
      class: "btn secondary",
      text: editing ? t("Back to scheduled tasks") : t("Back to specialists"),
      onclick: () => {
        if (editing) { editing = null; paint(); }
        else api.back?.();
      },
    }) : null;
    if (backBtn instanceof HTMLButtonElement) backBtn.type = "button";

    const header = el("header", { class: `agent-preview-heading${api.back ? "" : " routines-embedded"}` },
      api.back ? el("div", {},
        el("h1", { text: t("Scheduled tasks") }),
        el("p", { class: "note", text: t("Prompts Zeca or your specialists run on a schedule, with no window open.") }),
      ) : el("span"),
      createBtn,
      backBtn,
    );

    const body: HTMLElement[] = [header];
    if (state.kind === "loading") {
      body.push(el("p", { class: "note", text: t("Loading scheduled tasks…") }));
    } else if (state.kind === "error") {
      const retry = el("button", { class: "btn secondary", text: t("Try again"), onclick: reload });
      retry.type = "button";
      body.push(el("p", { class: "note error", text: t("Could not load the scheduled tasks.") }), retry);
    } else {
      const { tasks, specialists, switch: sw } = state.data;
      if (!sw) {
        const settingsBtn = api.openSettings
          ? el("button", { class: "btn secondary", text: t("Settings"), onclick: () => api.openSettings!() })
          : null;
        if (settingsBtn instanceof HTMLButtonElement) settingsBtn.type = "button";
        body.push(el("div", { class: "routine-switch-warn" },
          el("p", { class: "note warn", text: t("Scheduled runs is off: tasks run only with Run now.") }),
          settingsBtn,
        ));
      }
      if (note) {
        const err = el("p", { class: "note error", text: note });
        err.setAttribute("role", "alert");
        body.push(err);
      }
      if (editing && specialists.length) {
        if (!openedAs.has(editing)) openedAs.set(editing, JSON.stringify(editing));
        editorHandle = renderRoutineEditor({
          draft: editing,
          specialists,
          api: {
            add: api.add,
            update: api.update,
            fullAccessPreview: api.fullAccessPreview,
            fullAccessApply: (id, enable, fp) => api.fullAccessApply(id, enable, fp),
          },
          active: () => active,
          onSaved: () => { editing = null; refocus = true; reload(); },
          onCancel: closeEditor,
          onTaskUpdated: reload,
        });
        body.push(editorHandle.element);
      } else if (!specialists.length) {
        body.push(el("p", { class: "note", text: t("Turn Zeca on or create a specialist first: a scheduled task runs as one of them.") }));
      } else if (!tasks.length) {
        const templates = [
          {
            name: t("Morning PR brief"),
            prompt: t("Summarize open pull requests, failing checks, and anything waiting for my review."),
            when: t("Weekdays at 09:00"),
            time: "09:00",
          },
          {
            name: t("Midday test check"),
            prompt: t("Review recent commits in the workspace and flag any broken tests or risky changes."),
            when: t("Weekdays at 13:00"),
            time: "13:00",
          },
          {
            name: t("End-of-day wrap-up"),
            prompt: t("List what shipped today, open TODOs, and suggested next steps for tomorrow."),
            when: t("Weekdays at 18:00"),
            time: "18:00",
          },
        ];
        body.push(el("div", { class: "routine-empty-state" },
          api.emptyArt?.() ?? null,
          el("div", { class: "routine-empty-head" },
            el("strong", { text: t("No scheduled tasks yet.") }),
            el("p", { class: "note", text: t("Pick a starting template or create your own schedule.") }),
          ),
          el("div", { class: "routine-templates" }, ...templates.map((tpl) => {
            const btn = el("button", {
              class: "routine-template",
              onclick: () => {
                note = "";
                confirmingDelete = null;
                editing = {
                  ...initialDraft(null, specialists),
                  name: tpl.name,
                  prompt: tpl.prompt,
                  kind: "weekdays",
                  time: tpl.time,
                  days: ["mon", "tue", "wed", "thu", "fri"],
                };
                paint();
              },
            },
              el("strong", { text: tpl.name }),
              el("span", { text: tpl.prompt }),
              el("small", { text: tpl.when }),
            );
            btn.type = "button";
            return btn;
          })),
        ));
      } else {
        body.push(el("div", { class: "routine-list" }, ...tasks.map((task) => renderTask(task, specialists))));
      }
    }

    host.replaceChildren(...body);
  };

  paint();
  return {
    element: host,
    editing: () => editing !== null && openedAs.get(editing) !== JSON.stringify(editing),
    open(editTaskId?: number) {
      active = true;
      note = "";
      confirmingDelete = null;
      if (editTaskId !== undefined && state.kind === "ready") {
        const found = state.data.tasks.find((task) => task.id === editTaskId);
        editing = found ? initialDraft(found, state.data.specialists) : null;
        if (!found) pendingEditId = editTaskId;
        paint();
      } else {
        pendingEditId = editTaskId ?? null;
        editing = null;
      }
      reload();
    },
    reload,
    visible(on: boolean) {
      active = on;
      if (!on) editorHandle?.stop();
    },
    relabel: paint,
  };
}
