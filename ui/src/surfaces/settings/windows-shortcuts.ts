import type { WindowsShortcuts } from "../../bridge";
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { button, row } from "./pieces";

/** WebView2 says so in its user agent; WebKitGTK never does. */
const onWindows = () => navigator.userAgent.includes("Windows");

const ACTIONS = [
  ["open", tk("Open the island")], ["next", tk("Next session")], ["previous", tk("Previous session")],
  ["mini", tk("Mini")], ["quick", tk("Quick")], ["room", tk("Room")],
  ["allow", tk("Allow")], ["deny", tk("Deny")], ["talk-cancel", tk("Cancel voice")],
  ["talk", tk("Dictation")], ["talk-command", tk("Voice command")], ["talk-again", tk("Copy last dictation")],
] as const;
const MODIFIERS = ["Ctrl+Alt", "Ctrl+Shift", "Alt+Shift", "Ctrl+Alt+Shift"];
const KEYS = ["Space", "Left", "Right", "Up", "Down", "Home", "End", "PageUp", "PageDown", "Insert",
  ...Array.from({ length: 24 }, (_, i) => `F${i + 1}`).filter(key => key !== "F12")];
/** Keys whose name a keyboard prints in the user's language; the rest (Home, F5) read the same. */
type Group = "island" | "voice";
/** Where each key is edited: dictation's keys sit with Dictation, the rest with the island. */
const groupOf = (id: string): Group => id.startsWith("talk") ? "voice" : "island";
const KEY_NAMES: Record<string, string> = { Space: tk("Space"), Left: tk("Left arrow"), Right: tk("Right arrow"), Up: tk("Up arrow"), Down: tk("Down arrow") };
type Port = { read(): Promise<WindowsShortcuts | null>; save(bindings: Record<string, string>): Promise<WindowsShortcuts> };

export function createWindowsShortcuts(port: Port, onReady: () => void = () => {}) {
  const root = el("div", { class: "windows-shortcuts" });
  let state: WindowsShortcuts | null | undefined;
  let draft: Record<string, string> = {};
  let busy = false, loading = false, readFailed = false, message = "", failed = false;
  const dirty = () => !!state && (state.conflicts.length > 0 || ACTIONS.some(([id]) => draft[id] !== state?.requested[id]));

  async function refresh() {
    if (loading || busy) return;
    loading = true; readFailed = false; redraw();
    try { state = await port.read(); draft = { ...state?.requested }; }
    catch { readFailed = true; }
    finally { loading = false; redraw(); onReady(); }
  }
  async function save() {
    if (busy || !state || !dirty()) return;
    busy = true; message = ""; failed = false; redraw();
    try { state = await port.save({ ...draft }); draft = { ...state.requested }; message = t("Shortcuts applied."); }
    catch (error) {
      failed = true;
      const reason = String(error);
      message = reason.includes("shortcut-conflict")
        ? t("A shortcut is already used or reserved. Your previous shortcuts are unchanged.")
        : reason.includes("shortcut-duplicate") ? t("Choose a different combination for each action.")
        : t("Could not apply shortcuts; the previous ones are kept. Try again.");
    } finally { busy = false; redraw(); }
  }
  /** Each group's rows are drawn in its own section of the page; one Apply serves them all. */
  const groups: Record<Group, HTMLElement> = { island: root, voice: el("div", { class: "windows-shortcuts" }) };
  const footer = el("div", { class: "windows-shortcuts-footer" });
  const updateButtons = () => {
    const apply = footer.querySelector<HTMLButtonElement>("[data-shortcuts-apply]");
    if (apply) apply.disabled = busy || !dirty();
  };
  /** A combination as the user's keyboard names it, in their language. */
  const shown = (combo: string) => combo.split("+").map(part => KEY_NAMES[part] ? t(KEY_NAMES[part]) : part).join("+");
  /** The rows of one group (`island`: the island and flock; `voice`: dictation's keys). The island's
   *  group also says how Windows checks them, and shows the read's state. */
  function render(group: Group = "island"): HTMLElement {
    const box = groups[group];
    box.hidden = state === null;
    if (state === null) return box;
    box.replaceChildren();
    if (!state) {
      if (group === "island") {
        box.append(el("p", { class: readFailed ? "note error" : "note", text: readFailed
          ? t("Could not load shortcut settings. Try again.") : t("Loading shortcuts…") }));
        if (readFailed) box.append(button(t("Try again"), () => { void refresh(); }));
      }
      return box;
    }
    if (group === "island") box.append(el("p", { class: "hint", text: t("Windows checks conflicts with other global shortcuts, not with shortcuts inside apps. The Windows key and typing keys are not allowed.") }));
    for (const [id, label] of ACTIONS.filter(([id]) => groupOf(id) === group)) {
      const value = draft[id] || "", parts = value.split("+");
      const key = parts.pop() ?? "";
      const modifiers = el("select");
      modifiers.setAttribute("aria-label", t("Modifiers for {action}", { action: t(label) }));
      for (const value of MODIFIERS) { const option = el("option", { text: value }); option.value = value; modifiers.append(option); }
      modifiers.value = parts.join("+") || "Ctrl+Alt";
      modifiers.disabled = busy || !value;
      const keys = el("select");
      keys.setAttribute("aria-label", t("Key for {action}", { action: t(label) }));
      const disabled = el("option", { text: t("Disabled") }); disabled.value = ""; keys.append(disabled);
      for (const key of KEYS) { const option = el("option", { text: KEY_NAMES[key] ? t(KEY_NAMES[key]) : key }); option.value = key; keys.append(option); }
      keys.value = key; keys.disabled = busy;
      const changed = () => { draft[id] = keys.value ? `${modifiers.value}+${keys.value}` : ""; modifiers.disabled = busy || !keys.value; message = ""; footer.querySelector(".shortcut-feedback")?.remove(); updateButtons(); };
      modifiers.addEventListener("change", changed); keys.addEventListener("change", changed);
      const active = state.active[id];
      const status = active ? t("Active: {key}", { key: shown(active) }) : state.requested[id]
        ? t("Already used or unavailable") : t("Disabled");
      box.append(row(t(label), status, el("div", { class: "shortcut-controls" }, modifiers, keys)));
    }
    return box;
  }
  /** Apply and Restore defaults, once for every group, with what the last apply said. */
  function actions(): HTMLElement {
    footer.replaceChildren();
    if (!state) return footer;
    const apply = button(busy ? t("Applying shortcuts…") : t("Apply shortcuts"), () => { void save(); }, true);
    apply.dataset.shortcutsApply = ""; apply.disabled = busy || !dirty();
    const restore = button(t("Restore defaults"), () => { if (!busy && state) { draft = { ...state.defaults }; message = ""; redraw(); } });
    restore.disabled = busy;
    footer.append(el("div", { class: "shortcut-actions" }, apply, restore));
    if (message) { const note = el("p", { class: failed ? "note error shortcut-feedback" : "note shortcut-feedback", text: message }); note.setAttribute("role", failed ? "alert" : "status"); footer.append(note); }
    return footer;
  }
  const redraw = () => { render("island"); render("voice"); actions(); };
  // The platform, known at once: a failed or pending read must not show Linux rows on Windows.
  return { render, actions, refresh, supported: onWindows, desktopEditor: () => state === null, initialize: () => { void refresh(); } };
}
