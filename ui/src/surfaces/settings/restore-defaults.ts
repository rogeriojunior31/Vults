// Settings "Restore defaults…" diff preview and confirmation flow.
import type { AppSettings, SettingsPatch } from "../../contracts";
import { el } from "../../dom";
import { CLI_ENGINES, isCliEngine } from "../../engines";
import { LANGUAGES, t, tk } from "../../i18n";
import { NAME_BY_ID } from "../../agents";
import { LOOK_GROUPS } from "../../character/looks";
import { SPECIES } from "../../character/flock/species";
import { ACCESS_OPTIONS } from "../../chat/plan-mode";
import { LABS } from "../../labs";
import { THEMES } from "../../theme";
import { OUTPUT_LANGUAGES, STYLES } from "../../dictation-styles";
import { FLOCKS } from "./flock-pools";
import { CASTS, FIGURES } from "../../character/casts";
import { button } from "./pieces";

export interface SettingDiffEntry {
  id: string;
  label: string;
  currentValue: string;
  defaultValue: string;
  patch: SettingsPatch;
}

type SimpleSpec = {
  prop: keyof AppSettings;
  label: string;
  patch: (value: never) => SettingsPatch;
};

const SIMPLE_SPECS: SimpleSpec[] = [
  { prop: "sounds", label: tk("Play sounds"), patch: (value: boolean) => ({ field: "sounds", value }) },
  { prop: "volume", label: tk("Volume"), patch: (value: number) => ({ field: "volume", value }) },
  { prop: "nowPlaying", label: tk("Now playing"), patch: (value: boolean) => ({ field: "nowPlaying", value }) },
  { prop: "notifications", label: tk("Desktop notifications"), patch: (value: boolean) => ({ field: "notifications", value }) },
  { prop: "quietWhenWatching", label: tk("Stay quiet when I am looking"), patch: (value: boolean) => ({ field: "quietWhenWatching", value }) },
  { prop: "keepAwake", label: tk("Keep the computer awake while agents work"), patch: (value: boolean) => ({ field: "keepAwake", value }) },
  { prop: "openLinks", label: tk("Open links in"), patch: (value: AppSettings["openLinks"]) => ({ field: "openLinks", value }) },
  { prop: "presence", label: tk("Presence"), patch: (value: AppSettings["presence"]) => ({ field: "presence", value }) },
  { prop: "foldAfter", label: tk("Fold the island"), patch: (value: number) => ({ field: "foldAfter", value }) },
  { prop: "openOnHover", label: tk("Open on hover"), patch: (value: boolean) => ({ field: "openOnHover", value }) },
  { prop: "widget", label: tk("Corner widget"), patch: (value: AppSettings["widget"]) => ({ field: "widget", value }) },
  { prop: "islandSpot", label: tk("Island position"), patch: (value: AppSettings["islandSpot"]) => ({ field: "islandSpot", value }) },
  { prop: "monitor", label: tk("Screen"), patch: (value: string | null) => ({ field: "monitor", value }) },
  { prop: "theme", label: tk("Theme"), patch: (value: AppSettings["theme"]) => ({ field: "theme", value }) },
  { prop: "language", label: tk("Language"), patch: (value: string | null) => ({ field: "language", value }) },
  { prop: "history", label: tk("Keep a history"), patch: (value: boolean) => ({ field: "history", value }) },
  { prop: "codexUsage", label: tk("Codex usage"), patch: (value: boolean) => ({ field: "codexUsage", value }) },
  { prop: "antigravityUsage", label: tk("Antigravity usage"), patch: (value: boolean) => ({ field: "antigravityUsage", value }) },
  { prop: "grokUsage", label: tk("Grok usage"), patch: (value: boolean) => ({ field: "grokUsage", value }) },
  { prop: "claudeUsage", label: tk("Claude usage"), patch: (value: boolean) => ({ field: "claudeUsage", value }) },
  { prop: "claudeResets", label: tk("Claude resets"), patch: (value: boolean) => ({ field: "claudeResets", value }) },
  { prop: "priceUpdates", label: tk("Automatic model prices"), patch: (value: boolean) => ({ field: "priceUpdates", value }) },
  { prop: "usageKeepDays", label: tk("Keep usage for"), patch: (value: number) => ({ field: "usageKeep", value }) },
  { prop: "nativeChat", label: tk("Your Claude Code and Codex setup"), patch: (value: boolean) => ({ field: "nativeChat", value }) },
  { prop: "chatEngine", label: tk("New conversations start with"), patch: (value: AppSettings["chatEngine"]) => ({ field: "chatEngine", value }) },
  { prop: "chatFallback", label: tk("When a plan is at its limit"), patch: (value: AppSettings["chatFallback"]) => ({ field: "chatFallback", value }) },
  { prop: "chatTitles", label: tk("Name conversations with a model"), patch: (value: boolean) => ({ field: "chatTitles", value }) },
  { prop: "chatSettleDays", label: tk("Settle idle conversations"), patch: (value: number | null) => ({ field: "chatSettleDays", value }) },
  { prop: "chatAccess", label: tk("Who answers Zeca's cards"), patch: (value: AppSettings["chatAccess"]) => ({ field: "chatAccess", value }) },
  { prop: "routines", label: tk("Scheduled runs"), patch: (value: boolean) => ({ field: "routines", value }) },
  { prop: "zeca", label: tk("Zeca on"), patch: (value: boolean) => ({ field: "zeca", value }) },
  { prop: "zecaSpecies", label: tk("Zeca's species"), patch: (value: string) => ({ field: "zecaSpecies", value }) },
  { prop: "zecaLook", label: tk("What he wears"), patch: (value: AppSettings["zecaLook"]) => ({ field: "zecaLook", value }) },
  { prop: "zecaSpeaks", label: tk("When Zeca speaks unasked"), patch: (value: AppSettings["zecaSpeaks"]) => ({ field: "zecaSpeaks", value }) },
  { prop: "flock", label: tk("The flock draws from"), patch: (value: AppSettings["flock"]) => ({ field: "flock", value }) },
  { prop: "cast", label: tk("Type"), patch: (value: AppSettings["cast"]) => ({ field: "cast", value }) },
  { prop: "visitors", label: tk("Rare visitors"), patch: (value: boolean) => ({ field: "visitors", value }) },
  { prop: "memory", label: tk("Zeca's memory"), patch: (value: boolean) => ({ field: "memory", value }) },
  { prop: "journalSummary", label: tk("A summary of each day"), patch: (value: boolean) => ({ field: "journalSummary", value }) },
  { prop: "memorySuggest", label: tk("Suggest what to remember"), patch: (value: boolean) => ({ field: "memorySuggest", value }) },
  { prop: "sleep", label: tk("Let Zeca sleep on it"), patch: (value: boolean) => ({ field: "sleep", value }) },
  { prop: "localEmbeddings", label: tk("Recall by meaning"), patch: (value: boolean) => ({ field: "localEmbeddings", value }) },
  { prop: "antigravityApprovals", label: tk("Antigravity approvals"), patch: (value: boolean) => ({ field: "antigravityApprovals", value }) },
  { prop: "dictationSound", label: tk("Dictation start sound"), patch: (value: boolean) => ({ field: "dictationSound", value }) },
  { prop: "dictationCaption", label: tk("Dictation captions"), patch: (value: boolean) => ({ field: "dictationCaption", value }) },
  { prop: "dictationKeep", label: tk("Keep dictation history"), patch: (value: string) => ({ field: "dictationKeep", value }) },
  { prop: "dictationMicrophone", label: tk("Dictation microphone"), patch: (value: string | null) => ({ field: "dictationMicrophone", value }) },
  { prop: "dictationMusic", label: tk("Music while you speak"), patch: (value: AppSettings["dictationMusic"]) => ({ field: "dictationMusic", value }) },
  { prop: "dictationCleanup", label: tk("Dictation cleanup"), patch: (value: boolean) => ({ field: "dictationCleanup", value }) },
  { prop: "meetingSummary", label: tk("Enable meeting summaries"), patch: (value: boolean) => ({ field: "meetingSummary", value }) },
];

const NESTED_DICTATION: {
  prop: keyof AppSettings;
  label: string;
  patch: (value: boolean) => SettingsPatch;
}[] = [
  { prop: "dictationCommands", label: tk("Enable voice commands"), patch: (on) => ({ field: "dictationCommands", value: { key: "enabled", on } }) },
  { prop: "dictationCommandChat", label: tk("When it is not a command"), patch: (on) => ({ field: "dictationCommands", value: { key: "chat", on } }) },
  { prop: "dictationCommandMedia", label: tk("Media voice commands"), patch: (on) => ({ field: "dictationCommands", value: { key: "media", on } }) },
  { prop: "dictationCommandApps", label: tk("Application voice commands"), patch: (on) => ({ field: "dictationCommands", value: { key: "applications", on } }) },
  { prop: "dictationCommandOutput", label: tk("System audio voice commands"), patch: (on) => ({ field: "dictationCommands", value: { key: "output", on } }) },
  { prop: "dictationCutRepeats", label: tk("Remove repeated loops"), patch: (on) => ({ field: "dictationProcessing", value: { key: "cutRepeats", on } }) },
  { prop: "dictationRetryBase", label: tk("Retry empty dictation with Base"), patch: (on) => ({ field: "dictationProcessing", value: { key: "retryBase", on } }) },
  { prop: "dictationSpokenCode", label: tk("Spoken code"), patch: (on) => ({ field: "dictationProcessing", value: { key: "spokenCode", on } }) },
  { prop: "dictationCancelByVoice", label: tk("Cancel by voice"), patch: (on) => ({ field: "dictationProcessing", value: { key: "cancelByVoice", on } }) },
  { prop: "dictationVocabulary", label: tk("Help the model with these words"), patch: (on) => ({ field: "dictationProcessing", value: { key: "vocabulary", on } }) },
  { prop: "dictationProjectVocabulary", label: tk("Project vocabulary"), patch: (on) => ({ field: "dictationProcessing", value: { key: "projectVocabulary", on } }) },
  { prop: "dictationDoubleTap", label: tk("Recording mode"), patch: (on) => ({ field: "dictationGesture", value: { key: "doubleTap", on } }) },
  { prop: "dictationSpaceLock", label: tk("Space locks recording"), patch: (on) => ({ field: "dictationGesture", value: { key: "spaceLock", on } }) },
  { prop: "dictationEscapeCancel", label: tk("Esc cancels dictation"), patch: (on) => ({ field: "dictationGesture", value: { key: "escapeCancel", on } }) },
];

function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

export function formatSettingValue(value: unknown): string {
  if (value === true) return t("On");
  if (value === false) return t("Off");
  if (value === null || value === undefined) return t("Default");
  if (typeof value === "object") return t("Custom");
  return String(value);
}

/** A choice as the Settings page names it; an id it does not know shows as itself. */
const named = (pairs: readonly (readonly [unknown, string])[], translate = true) => (value: unknown): string => {
  const hit = pairs.find(([id]) => id === value);
  return hit ? (translate ? t(hit[1]) : hit[1]) : String(value);
};

const engineName = (none: string) => (value: unknown): string => {
  if (value === null) return t(none);
  if (typeof value === "string" && isCliEngine(value)) return CLI_ENGINES[value].name;
  if (value === "api") return t("API provider");
  const id = String(value).replace(/^acp:/, "");
  return NAME_BY_ID[id] ?? id;
};

const LOOK_LABELS = [...LOOK_GROUPS.flatMap((g) => g.looks.map((l) => [l.value, l.label] as const)), ...FIGURES.map((m) => [m.lookId, m.label] as const)];

/** Each setting's value in the words and units its Settings page uses. */
const FORMAT: Partial<Record<string, (value: never) => string>> = {
  volume: (n: number) => `${n}%`,
  foldAfter: (n: number) => `${n} s`,
  usageKeepDays: (n: number) => t("{n} days", { n }),
  chatSettleDays: (n: number | null) => (n === null ? t("Never") : n === 1 ? t("After 1 day") : t("After {n} days", { n })),
  dictationKeep: named([["0", tk("Do not keep")], ["7", tk("7 days")], ["30", tk("30 days")], ["365", tk("1 year")], ["all", tk("Always")]]),
  presence: named([["island", tk("Island")], ["panel", tk("Panel")], ["quiet", tk("Quiet")], ["paused", tk("Paused")]]),
  openLinks: named([["system", tk("System browser")], ["preview", tk("Preview window")]]),
  widget: named([[null, tk("Off")], ["top-left", tk("Top left")], ["top-right", tk("Top right")], ["bottom-left", tk("Bottom left")], ["bottom-right", tk("Bottom right")]]),
  islandSpot: named([["top", tk("Top of the screen")], ["taskbar-center", tk("Taskbar, in the middle")], ["taskbar-status", tk("Taskbar, beside the status icons")]]),
  // Windows names a screen \\.\DISPLAY2; people know it as Screen 2.
  monitor: (name: string | null) => {
    const n = name?.match(/^\\\\\.\\DISPLAY(\d+)$/i)?.[1];
    return name == null ? t("Automatic") : n ? t("Screen {n}", { n }) : name;
  },
  theme: named(THEMES),
  language: (code: string | null) => (code === null ? t("System") : LANGUAGES.find((l) => l.code === code)?.name ?? code),
  chatEngine: engineName(tk("The last one used")),
  chatFallback: engineName(tk("Keep the chosen engine")),
  chatAccess: named(ACCESS_OPTIONS.map((a) => [a.id, a.label] as const)),
  zecaSpeaks: named([["now", tk("Now")], ["debrief", tk("On your return")], ["never", tk("Never")]]),
  flock: named(FLOCKS.map((f) => [f.value, f.label] as const)),
  cast: named(CASTS.map((c) => [c.id, c.label] as const)),
  // A combined look ("hat+glasses") reads as both of its names.
  zecaLook: (look: string) => look.split("+").map(named(LOOK_LABELS)).join(" + "),
  zecaSpecies: (id: string) => { const s = SPECIES.find((x) => x.id === id); return s ? t(s.name) : id; },
  dictationMusic: named([["lower", tk("Lower to 25%")], ["pause", tk("Pause it")], ["leave", tk("Leave it")]]),
  dictationMicrophone: (name: string | null) => name ?? t("System default microphone"),
};

function formatSetting(prop: string, value: unknown): string {
  const format = FORMAT[prop];
  return format && typeof value !== "boolean" ? (format as (v: unknown) => string)(value) : formatSettingValue(value);
}

const dictationStyleText = (s: AppSettings): string => {
  const style = STYLES.find((x) => x.id === s.dictationStyle);
  const language = OUTPUT_LANGUAGES.find((l) => l.id === s.dictationWriteIn);
  return [
    style ? t(style.name) : String(s.dictationStyle),
    language ? t(language.name) : t("The spoken language"),
    ...(s.dictationSessionsEnglish ? [t("Agent sessions in English")] : []),
  ].join(" · ");
};

/** Computes every patchable setting in `current` that differs from `defaults`. */
export function diffSettings(current: AppSettings, defaults: AppSettings): SettingDiffEntry[] {
  const entries: SettingDiffEntry[] = [];
  for (const spec of SIMPLE_SPECS) {
    if (!(spec.prop in current) || !(spec.prop in defaults)) continue;
    const cur = current[spec.prop];
    const def = defaults[spec.prop];
    if (!same(cur, def)) {
      entries.push({
        id: String(spec.prop),
        label: t(spec.label),
        currentValue: formatSetting(String(spec.prop), cur),
        defaultValue: formatSetting(String(spec.prop), def),
        patch: spec.patch(def as never),
      });
    }
  }
  for (const spec of NESTED_DICTATION) {
    if (!(spec.prop in current) || !(spec.prop in defaults)) continue;
    const cur = current[spec.prop];
    const def = defaults[spec.prop];
    if (typeof cur === "boolean" && typeof def === "boolean" && cur !== def) {
      entries.push({
        id: String(spec.prop),
        label: t(spec.label),
        currentValue: formatSettingValue(cur),
        defaultValue: formatSettingValue(def),
        patch: spec.patch(def),
      });
    }
  }
  if (
    "dictationStyle" in current &&
    "dictationStyle" in defaults &&
    (current.dictationStyle !== defaults.dictationStyle ||
      current.dictationWriteIn !== defaults.dictationWriteIn ||
      current.dictationSessionsEnglish !== defaults.dictationSessionsEnglish)
  ) {
    entries.push({
      id: "dictationStyleOptions",
      label: t("Dictation style options"),
      currentValue: dictationStyleText(current),
      defaultValue: dictationStyleText(defaults),
      patch: {
        field: "dictationStyleOptions",
        value: {
          style: defaults.dictationStyle,
          writeIn: defaults.dictationWriteIn,
          sessionsEnglish: defaults.dictationSessionsEnglish,
        },
      },
    });
  }
  const curLabs = current.labs ?? {};
  const defLabs = defaults.labs ?? {};
  for (const id of new Set([...Object.keys(curLabs), ...Object.keys(defLabs)])) {
    const lab = LABS.find((l) => l.id === id);
    // A graduated Lab's key stays in an old settings file, unread: there is nothing to restore.
    if (!lab) continue;
    const cur = Boolean(curLabs[id]);
    const def = Boolean(defLabs[id]);
    if (cur !== def) {
      entries.push({
        id: `lab:${id}`,
        label: t("Lab: {name}", { name: t(lab.name) }),
        currentValue: formatSettingValue(cur),
        defaultValue: formatSettingValue(def),
        patch: { field: "lab", value: { id, on: def } },
      });
    }
  }
  return entries;
}

export interface RestoreDefaultsPort {
  current: () => Promise<AppSettings>;
  defaults: () => Promise<AppSettings>;
  apply: (patch: SettingsPatch) => Promise<void>;
  onRestored?: () => void;
}

export function createRestoreDefaults(port: RestoreDefaultsPort): {
  element: HTMLElement;
  reset: () => void;
  /** Redraw its words in the current language; an open preview is left as it is. */
  relabel: () => void;
} {
  const root = el("div", { class: "restore-defaults" });
  let stage:
    | { kind: "idle"; status?: string; error?: boolean; undo?: SettingDiffEntry[] }
    | { kind: "loading" }
    | { kind: "preview"; entries: SettingDiffEntry[]; busy: boolean; error: string | null } = { kind: "idle" };
  // The rows left out of this restore, by label: all are in until the person unticks one.
  let skipped = new Set<string>();
  // What the preview was read from: a restore can be undone with the values it replaced.
  let readFrom: { cur: AppSettings; def: AppSettings } | null = null;
  let focusPanel = false;

  const openPreview = async () => {
    if (stage.kind === "loading") return;
    stage = { kind: "loading" };
    paint();
    try {
      const [cur, def] = await Promise.all([port.current(), port.defaults()]);
      stage = { kind: "preview", entries: diffSettings(cur, def), busy: false, error: null };
      // Nothing is picked until the person picks it: a restore is opt in, row by row or all at once.
      skipped = new Set(stage.entries.map((entry) => entry.label));
      readFrom = { cur, def };
      focusPanel = true;
    } catch {
      stage = { kind: "idle", status: t("Could not read defaults right now. Try again."), error: true };
    }
    paint();
  };

  const applyAll = async () => {
    if (stage.kind !== "preview" || stage.busy || stage.entries.length === 0) return;
    const entries = stage.entries;
    const chosen = entries.filter((entry) => !skipped.has(entry.label));
    if (!chosen.length) return;
    stage = { kind: "preview", entries, busy: true, error: null };
    paint();
    let applied = 0;
    try {
      for (const entry of chosen) {
        await port.apply(entry.patch);
        applied++;
      }
      const restored = new Set(chosen.map((entry) => entry.label));
      const undo = readFrom ? diffSettings(readFrom.def, readFrom.cur).filter((entry) => restored.has(entry.label)) : [];
      stage = { kind: "idle", status: t("Restored {n} settings to defaults.", { n: applied }), error: false, undo };
      port.onRestored?.();
    } catch {
      // What is restored stays restored; the preview keeps the rest, naming the one that failed.
      const done = new Set(chosen.slice(0, applied).map((entry) => entry.label));
      stage = {
        kind: "preview",
        entries: entries.filter((entry) => !done.has(entry.label)),
        busy: false,
        error: t("Could not restore {name}. The settings before it were restored; try again for the rest.", { name: chosen[applied]?.label ?? "" }),
      };
    }
    paint();
  };

  // Put back what the last restore changed, until the window closes.
  const undoRestore = async (entries: SettingDiffEntry[]) => {
    let done = 0;
    try {
      for (const entry of entries) {
        await port.apply(entry.patch);
        done++;
      }
      stage = { kind: "idle", status: t("Put back {n} settings.", { n: done }), error: false };
    } catch {
      stage = { kind: "idle", status: t("Could not put every setting back."), error: true, undo: entries.slice(done) };
    }
    port.onRestored?.();
    paint();
  };

  function paint(): void {
    const start = button(stage.kind === "loading" ? t("Checking defaults…") : t("Restore defaults…"), () => {
      void openPreview();
    });
    start.disabled = stage.kind === "loading" || (stage.kind === "preview" && stage.busy);
    start.dataset.restoreDefaultsTrigger = "true";

    if (stage.kind === "idle") {
      const note = stage.status
        ? el("p", { class: `note${stage.error ? " error" : " ok"}`, text: stage.status })
        : null;
      if (note) note.setAttribute("role", stage.error ? "alert" : "status");
      const undo = stage.undo?.length ? button(t("Undo"), () => void undoRestore(stage.kind === "idle" ? stage.undo ?? [] : [])) : null;
      root.replaceChildren(start, ...(note ? [note] : []), ...(undo ? [undo] : []));
      return;
    }

    if (stage.kind === "loading") {
      root.replaceChildren(start);
      return;
    }

    const panel = el("div", { class: "restore-defaults-panel" });
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", t("Restore defaults preview"));
    const close = () => {
      stage = { kind: "idle" };
      paint();
      root.querySelector<HTMLElement>("[data-restore-defaults-trigger]")?.focus();
    };
    // Esc closes this preview, not the whole window.
    panel.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || stage.kind !== "preview" || stage.busy) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    });
    if (stage.entries.length === 0) {
      panel.append(
        el("p", { class: "note", text: t("Everything already matches the defaults.") }),
        el("div", { class: "actions" }, button(t("Close"), () => {
          stage = { kind: "idle" };
          paint();
        })),
      );
      root.replaceChildren(start, panel);
      return;
    }

    const table = el(
      "table",
      { class: "restore-defaults-table" },
      el(
        "thead",
        {},
        el(
          "tr",
          {},
          el("th", {}),
          el("th", { text: t("Setting") }),
          el("th", { text: t("Current") }),
          el("th", { text: t("Default") }),
        ),
      ),
      el(
        "tbody",
        {},
        ...stage.entries.map((entry) => {
          const pick = el("input") as HTMLInputElement;
          pick.type = "checkbox";
          pick.checked = !skipped.has(entry.label);
          pick.disabled = stage.kind === "preview" && stage.busy;
          pick.setAttribute("aria-label", t("Restore {name}", { name: entry.label }));
          pick.dataset.restorePick = entry.label;
          pick.addEventListener("change", () => {
            if (pick.checked) skipped.delete(entry.label);
            else skipped.add(entry.label);
            paint();
            [...root.querySelectorAll<HTMLInputElement>("[data-restore-pick]")].find((box) => box.dataset.restorePick === entry.label)?.focus();
          });
          return el(
            "tr",
            { class: pick.checked ? "" : "skipped" },
            el("td", { class: "restore-defaults-pick" }, pick),
            el("td", { text: entry.label }),
            el("td", { class: "restore-defaults-old", text: entry.currentValue }),
            el("td", { class: "restore-defaults-new", text: entry.defaultValue }),
          );
        }),
      ),
    );
    const count = stage.entries.filter((entry) => !skipped.has(entry.label)).length;
    const confirm = el("button", {
      class: "btn danger",
      text: stage.busy ? t("Restoring…") : count === stage.entries.length ? t("Restore defaults") : t("Restore {n} settings", { n: count }),
      onclick: () => void applyAll(),
    }) as HTMLButtonElement;
    confirm.disabled = stage.busy || count === 0;
    const cancel = button(t("Cancel"), close);
    cancel.disabled = stage.busy;
    const lead = el("p", { class: "note", text: t("These settings differ from a fresh install. Tick the ones to restore:") });
    const allPicked = stage.entries.every((entry) => !skipped.has(entry.label));
    const pickAll = button(allPicked ? t("Select none") : t("Select all"), () => {
      skipped = allPicked && stage.kind === "preview" ? new Set(stage.entries.map((entry) => entry.label)) : new Set();
      paint();
      root.querySelector<HTMLElement>("[data-restore-pick-all]")?.focus();
    });
    pickAll.dataset.restorePickAll = "true";
    pickAll.disabled = stage.busy;
    lead.tabIndex = -1;
    panel.append(
      el("div", { class: "restore-defaults-lead" }, lead, pickAll),
      table,
      ...(stage.error ? [el("p", { class: "note error", text: stage.error })] : []),
      el("div", { class: "actions" }, cancel, confirm),
    );
    // While the preview is open its own buttons act: the trigger would only open it again.
    root.replaceChildren(panel);
    if (focusPanel) {
      focusPanel = false;
      lead.focus();
    }
  }

  paint();
  return {
    element: root,
    reset: () => {
      stage = { kind: "idle" };
      paint();
    },
    relabel: () => {
      if (stage.kind === "idle") paint();
    },
  };
}
