// Rebindable Nest keyboard shortcuts with `when` context evaluation and conflict detection.
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { row, type SettingsRowOptions } from "../settings/pieces";
import { keycaps } from "../settings/pages/controls";
import { setPlanShortcut } from "../../chat/plan-mode";

export interface ShortcutContext {
  composerFocus: boolean;
  turnRunning: boolean;
  modalOpen: boolean;
  inputFocus: boolean;
  cardPending: boolean;
  chatTab: boolean;
  flockTab: boolean;
  zecaOn: boolean;
  full: boolean;
  sidePanelOpen: boolean;
}

export interface NestShortcutDef {
  id: string;
  label: string;
  about: string;
  defaultBinding: string;
  when: string;
}

export const NEST_SHORTCUTS: NestShortcutDef[] = [
  {
    id: "palette",
    label: tk("Command palette"),
    about: tk("Find a session, open a tab or prepare a chat command in Quick or Room."),
    defaultBinding: "Ctrl+K",
    when: "!modalOpen",
  },
  {
    id: "new-chat",
    label: tk("New conversation"),
    about: tk("Starts a new chat conversation in the Room, as /new does."),
    defaultBinding: "Ctrl+N",
    when: "zecaOn && !modalOpen",
  },
  {
    id: "toggle-recent",
    label: tk("Conversations panel"),
    about: tk("Shows or folds the list of conversations beside the Room's Chat."),
    defaultBinding: "Ctrl+B",
    when: "chatTab && !modalOpen",
  },
  {
    id: "toggle-changes",
    label: tk("Changes panel"),
    about: tk("Opens or folds the side panel on Changes."),
    defaultBinding: "Ctrl+Shift+D",
    when: "chatTab && !modalOpen",
  },
  {
    id: "prev-chat",
    label: tk("Previous conversation"),
    about: tk("Opens the conversation above this one in the conversations list."),
    defaultBinding: "Alt+Up",
    when: "chatTab && !modalOpen",
  },
  {
    id: "next-chat",
    label: tk("Next conversation"),
    about: tk("Opens the conversation below this one in the conversations list."),
    defaultBinding: "Alt+Down",
    when: "chatTab && !modalOpen",
  },
  {
    id: "focus-composer",
    label: tk("Focus message box"),
    about: tk("Moves focus into the Chat composer."),
    defaultBinding: "Ctrl+L",
    when: "chatTab && !modalOpen",
  },
  {
    id: "send-steer",
    label: tk("Send message"),
    about: tk("Sends the draft when the composer is focused and no turn is running."),
    defaultBinding: "Ctrl+Enter",
    when: "composerFocus && !turnRunning && !modalOpen",
  },
  {
    id: "toggle-plan",
    label: tk("Plan mode"),
    about: tk("Turns Plan mode on or off for the next message in the Room's Chat."),
    defaultBinding: "Alt+P",
    when: "chatTab && !modalOpen && !turnRunning",
  },
  {
    id: "answer-allow",
    label: tk("Allow pending card"),
    about: tk("Approves the waiting permission card when not typing."),
    defaultBinding: "Alt+Y",
    when: "cardPending && !inputFocus && !modalOpen",
  },
  {
    id: "answer-deny",
    label: tk("Deny pending card"),
    about: tk("Denies the waiting permission card when not typing."),
    defaultBinding: "Alt+N",
    when: "cardPending && !inputFocus && !modalOpen",
  },
  {
    id: "exit-full",
    label: tk("Exit Full view"),
    about: tk("Returns from Full view to Room when no field or dialog is open."),
    defaultBinding: "Escape",
    when: "full && !modalOpen && !inputFocus",
  },
];

const STORAGE_KEY = "vults.nest.shortcuts.v1";

type Token =
  | { type: "id"; value: string }
  | { type: "not" }
  | { type: "and" }
  | { type: "or" }
  | { type: "lparen" }
  | { type: "rparen" };

function tokenizeWhen(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i]!;
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "!") { tokens.push({ type: "not" }); i++; continue; }
    if (ch === "(") { tokens.push({ type: "lparen" }); i++; continue; }
    if (ch === ")") { tokens.push({ type: "rparen" }); i++; continue; }
    if (expr.slice(i, i + 2) === "&&") { tokens.push({ type: "and" }); i += 2; continue; }
    if (expr.slice(i, i + 2) === "||") { tokens.push({ type: "or" }); i += 2; continue; }
    const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(expr.slice(i));
    if (m) {
      tokens.push({ type: "id", value: m[0] });
      i += m[0].length;
      continue;
    }
    throw new Error(`Invalid token in when expression at ${i}: ${expr}`);
  }
  return tokens;
}

/** Evaluates a boolean `when` expression against a partial `ShortcutContext`. */
export function evaluateWhen(expr: string, ctx: Partial<Record<string, boolean>>): boolean {
  const trimmed = expr.trim();
  if (!trimmed) return true;
  const tokens = tokenizeWhen(trimmed);
  let pos = 0;

  const parseOr = (): boolean => {
    let val = parseAnd();
    while (tokens[pos]?.type === "or") {
      pos++;
      const rhs = parseAnd();
      val = val || rhs;
    }
    return val;
  };
  const parseAnd = (): boolean => {
    let val = parseUnary();
    while (tokens[pos]?.type === "and") {
      pos++;
      const rhs = parseUnary();
      val = val && rhs;
    }
    return val;
  };
  const parseUnary = (): boolean => {
    if (tokens[pos]?.type === "not") {
      pos++;
      return !parseUnary();
    }
    return parsePrimary();
  };
  const parsePrimary = (): boolean => {
    const tok = tokens[pos];
    if (!tok) throw new Error(`Unexpected end of when expression: ${expr}`);
    if (tok.type === "lparen") {
      pos++;
      const inner = parseOr();
      if (tokens[pos]?.type !== "rparen") throw new Error(`Missing ')' in when expression: ${expr}`);
      pos++;
      return inner;
    }
    if (tok.type === "id") {
      pos++;
      if (tok.value === "true") return true;
      if (tok.value === "false") return false;
      return Boolean(ctx[tok.value]);
    }
    throw new Error(`Unexpected token in when expression: ${expr}`);
  };

  const result = parseOr();
  if (pos !== tokens.length) throw new Error(`Trailing tokens in when expression: ${expr}`);
  return result;
}

export function extractWhenVars(expr: string): string[] {
  if (!expr.trim()) return [];
  const vars = new Set<string>();
  for (const tok of tokenizeWhen(expr)) {
    if (tok.type === "id" && tok.value !== "true" && tok.value !== "false") vars.add(tok.value);
  }
  return [...vars];
}

/** Exact satisfiability check: true if any context assignment satisfies both expressions. */
export function contextsCanOverlap(exprA: string, exprB: string): boolean {
  const vars = [...new Set([...extractWhenVars(exprA), ...extractWhenVars(exprB)])];
  if (vars.length > 12) return true;
  const total = 1 << vars.length;
  for (let mask = 0; mask < total; mask++) {
    const env: Record<string, boolean> = {};
    for (let bit = 0; bit < vars.length; bit++) {
      env[vars[bit]!] = Boolean((mask >> bit) & 1);
    }
    if (evaluateWhen(exprA, env) && evaluateWhen(exprB, env)) return true;
  }
  return false;
}

const KEY_ALIAS: Record<string, string> = {
  " ": "Space",
  spacebar: "Space",
  space: "Space",
  esc: "Escape",
  escape: "Escape",
  return: "Enter",
  enter: "Enter",
  arrowup: "Up",
  up: "Up",
  arrowdown: "Down",
  down: "Down",
  arrowleft: "Left",
  left: "Left",
  arrowright: "Right",
  right: "Right",
  del: "Delete",
  delete: "Delete",
  backspace: "Backspace",
  tab: "Tab",
};

/** Canonicalizes a key combination (e.g. `"ctrl + shift + d"` -> `"Ctrl+Shift+D"`). */
export function normalizeCombo(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const parts = trimmed.split("+").map((p) => p.trim()).filter(Boolean);
  let ctrl = false;
  let alt = false;
  let shift = false;
  let key = "";
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === "ctrl" || lower === "control" || lower === "cmd" || lower === "meta" || lower === "mod") {
      ctrl = true;
    } else if (lower === "alt" || lower === "option") {
      alt = true;
    } else if (lower === "shift") {
      shift = true;
    } else {
      key = KEY_ALIAS[lower] ?? (part.length === 1 ? part.toUpperCase() : /^f\d+$/i.test(part) ? part.toUpperCase() : part);
    }
  }
  if (!key) return "";
  return [...(ctrl ? ["Ctrl"] : []), ...(alt ? ["Alt"] : []), ...(shift ? ["Shift"] : []), key].join("+");
}

export function comboFromEvent(e: KeyboardEvent): string | null {
  if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return null;
  const parts = [
    ...(e.ctrlKey || e.metaKey ? ["Ctrl"] : []),
    ...(e.altKey ? ["Alt"] : []),
    ...(e.shiftKey ? ["Shift"] : []),
    e.key,
  ];
  return normalizeCombo(parts.join("+")) || null;
}

export function eventMatchesCombo(e: KeyboardEvent, combo: string): boolean {
  const expected = normalizeCombo(combo);
  if (!expected) return false;
  const actual = comboFromEvent(e);
  return actual === expected;
}

export interface ShortcutConflict {
  a: string;
  b: string;
  combo: string;
}

/** Detects conflicting shortcuts with identical normalized key combos and overlapping `when` contexts. */
export function findShortcutConflicts(
  bindings: Record<string, string>,
  defs: NestShortcutDef[] = NEST_SHORTCUTS,
): ShortcutConflict[] {
  const conflicts: ShortcutConflict[] = [];
  for (let i = 0; i < defs.length; i++) {
    const da = defs[i]!;
    const ca = normalizeCombo(bindings[da.id] ?? da.defaultBinding);
    if (!ca) continue;
    for (let j = i + 1; j < defs.length; j++) {
      const db = defs[j]!;
      const cb = normalizeCombo(bindings[db.id] ?? db.defaultBinding);
      if (ca === cb && contextsCanOverlap(da.when, db.when)) {
        conflicts.push({ a: da.id, b: db.id, combo: ca });
      }
    }
  }
  return conflicts;
}

/** A key that types (a letter, a digit, Space, Enter, Tab) needs Ctrl or Alt: alone, or with
 *  Shift only, it would fire while the user writes. */
export function needsModifier(combo: string): boolean {
  const parts = normalizeCombo(combo).split("+");
  const key = parts.at(-1) ?? "";
  if (parts.includes("Ctrl") || parts.includes("Alt")) return false;
  return key.length === 1 || key === "Space" || key === "Enter" || key === "Tab";
}

/** Combos a text field owns: while typing, a binding on one of them never fires. */
const TEXT_EDITING = new Set(["Ctrl+A", "Ctrl+C", "Ctrl+V", "Ctrl+X", "Ctrl+Z", "Ctrl+Y", "Ctrl+Shift+Z", "Ctrl+Left", "Ctrl+Right",
  "Ctrl+Shift+Left", "Ctrl+Shift+Right", "Ctrl+Backspace", "Ctrl+Delete", "Ctrl+Home", "Ctrl+End", "Ctrl+Shift+Home", "Ctrl+Shift+End"]);

/** Whether a binding may fire while focus is in a field: only one that names typing in its
 *  `when`, or one on Ctrl/Alt that the field does not use itself. */
function firesWhileTyping(def: NestShortcutDef, combo: string): boolean {
  const vars = extractWhenVars(def.when);
  if (vars.includes("composerFocus") || vars.includes("inputFocus")) return true;
  const c = normalizeCombo(combo);
  return (c.startsWith("Ctrl+") || c.startsWith("Alt+")) && !TEXT_EDITING.has(c);
}

export function defaultNestBindings(): Record<string, string> {
  return Object.fromEntries(NEST_SHORTCUTS.map((d) => [d.id, d.defaultBinding]));
}

/** Parsed once, not on every key: a save here or in another window (storage event) renews it. */
let cached: Record<string, string> | null = null;
globalThis.addEventListener?.("storage", (e: StorageEvent) => { if (e.key === STORAGE_KEY || e.key === null) cached = null; });
setPlanShortcut(() => loadNestShortcuts()["toggle-plan"] || null);

export function loadNestShortcuts(): Record<string, string> {
  if (!cached) cached = readNestShortcuts();
  return { ...cached };
}

function readNestShortcuts(): Record<string, string> {
  const base = defaultNestBindings();
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const def of NEST_SHORTCUTS) {
      const v = parsed[def.id];
      // A stored key that would fire while typing (older builds allowed it) falls back to the default.
      if (typeof v === "string" && !(v && needsModifier(v))) {
        base[def.id] = v ? normalizeCombo(v) : "";
      }
    }
  } catch {
    // Ignore malformed localStorage and keep defaults.
  }
  return base;
}

export function saveNestShortcuts(next: Record<string, string>): { ok: true; bindings: Record<string, string> } | { ok: false; conflicts: ShortcutConflict[] } {
  const normalized: Record<string, string> = {};
  for (const def of NEST_SHORTCUTS) {
    const raw = next[def.id] ?? def.defaultBinding;
    normalized[def.id] = raw ? normalizeCombo(raw) : "";
  }
  const conflicts = findShortcutConflicts(normalized);
  if (conflicts.length > 0) return { ok: false, conflicts };
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage write errors in constrained environments.
  }
  cached = normalized;
  return { ok: true, bindings: { ...normalized } };
}

/** Finds the first matching shortcut whose binding and `when` context hold for `e`. */
export function matchNestShortcut(
  e: KeyboardEvent,
  ctx: Partial<ShortcutContext>,
  bindings: Record<string, string> = loadNestShortcuts(),
  defs: NestShortcutDef[] = NEST_SHORTCUTS,
): NestShortcutDef | null {
  for (const def of defs) {
    const combo = bindings[def.id] ?? def.defaultBinding;
    if (!combo) continue;
    if (!eventMatchesCombo(e, combo)) continue;
    if (ctx.inputFocus && !firesWhileTyping(def, combo)) continue;
    if (evaluateWhen(def.when, ctx)) return def;
  }
  return null;
}

/** Renders the rebindable Nest shortcuts section for Settings → Keyboard shortcuts. */
export function createNestShortcutsSection(onChanged: () => void): {
  element: HTMLElement;
  rows: () => HTMLElement[];
} {
  let recordingId: string | null = null;
  let errorText: string | null = null;

  const stopRecording = () => {
    if (!recordingId) return;
    recordingId = null;
    onChanged();
  };

  const rows = (): HTMLElement[] => {
    const bindings = loadNestShortcuts();
    const conflicts = findShortcutConflicts(bindings);
    const items = NEST_SHORTCUTS.map((def) => {
      const current = bindings[def.id] ?? def.defaultBinding;
      const isRecording = recordingId === def.id;
      const conflict = conflicts.find((c) => c.a === def.id || c.b === def.id);
      const otherId = conflict ? (conflict.a === def.id ? conflict.b : conflict.a) : null;
      const otherDef = otherId ? NEST_SHORTCUTS.find((d) => d.id === otherId) : null;

      const recordBtn = el("button", {
        class: `btn${isRecording ? " primary" : ""}`,
        text: isRecording ? t("Press keys…") : t("Rebind"),
        onclick: () => {
          errorText = null;
          recordingId = isRecording ? null : def.id;
          onChanged();
        },
      }) as HTMLButtonElement;
      if (isRecording) {
        recordBtn.addEventListener("keydown", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.key === "Escape") {
            stopRecording();
            return;
          }
          const combo = comboFromEvent(e);
          if (!combo) return;
          if (needsModifier(combo)) {
            errorText = t("{combo} needs Ctrl or Alt: alone, it would fire while you type.", { combo });
            recordingId = null;
            onChanged();
            return;
          }
          const res = saveNestShortcuts({ ...bindings, [def.id]: combo });
          if (!res.ok) {
            const clash = res.conflicts[0]!;
            const clashWith = NEST_SHORTCUTS.find((d) => d.id === (clash.a === def.id ? clash.b : clash.a));
            errorText = t("{combo} conflicts with {action} in an overlapping context.", {
              combo: clash.combo,
              action: clashWith ? t(clashWith.label) : clash.b,
            });
            recordingId = null;
            onChanged();
            return;
          }
          errorText = null;
          recordingId = null;
          onChanged();
        });
      }

      const controls = el(
        "div",
        { class: "shortcut-controls" },
        keycaps(current || t("Not bound")),
        recordBtn,
      );

      const resetOpt: SettingsRowOptions["reset"] = {
        isDefault: () => normalizeCombo(current) === normalizeCombo(def.defaultBinding),
        defaultLabel: def.defaultBinding,
        apply: () => {
          const next = { ...bindings, [def.id]: def.defaultBinding };
          const res = saveNestShortcuts(next);
          if (res.ok) errorText = null;
          else {
            // The default is taken by another action now: say which, instead of doing nothing.
            const clash = res.conflicts.find((c) => c.a === def.id || c.b === def.id) ?? res.conflicts[0]!;
            const clashWith = NEST_SHORTCUTS.find((d) => d.id === (clash.a === def.id ? clash.b : clash.a));
            errorText = t("Could not restore {combo}: {action} uses it now. Rebind that one first.", {
              combo: clash.combo,
              action: clashWith ? t(clashWith.label) : clash.b,
            });
          }
          onChanged();
        },
      };

      const line = row(t(def.label), t(def.about), controls, { reset: resetOpt });
      if (otherDef) {
        line.classList.add("shortcut-clash");
        line.querySelector(".row-text")?.append(
          el("p", {
            class: "note error",
            text: t("Conflicts with {action}.", { action: t(otherDef.label) }),
          }),
        );
      }
      return line;
    });

    if (errorText) {
      const note = el("p", { class: "note error", text: errorText });
      note.setAttribute("role", "alert");
      items.unshift(el("div", { class: "row" }, note));
    }
    return items;
  };

  const element = el("section", { class: "card rows" });
  return {
    element,
    rows,
  };
}
