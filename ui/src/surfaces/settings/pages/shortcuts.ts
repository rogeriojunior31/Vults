import { Bridge } from "../../../bridge";
import { el } from "../../../dom";
import { t } from "../../../i18n";
import { button, disclosure, row, toggle, withDefault } from "../pieces";
import type { SettingsPageContext } from "./context";
import { dropdown, keycaps } from "./controls";

/** Dictation's keys, on the Keyboard shortcuts page once dictation is set up: the global
 *  shortcuts, how the talk key records, and X11's recording keys. */
function dictationShortcuts(ctx: SettingsPageContext): HTMLElement[] {
  const { state, windowsShortcuts, boundKeys } = ctx;
  const shortcutEditor = button(t("Change in KDE…"), () => {
    if (state.shortcutsOpening) return;
    state.shortcutsOpening = true;
    state.shortcutsOpenFailed = false;
    ctx.render();
    void Bridge.openShortcutSettings()
      .catch(() => {
        state.shortcutsOpenFailed = true;
      })
      .finally(() => {
        state.shortcutsOpening = false;
        if (state.page === "shortcuts") ctx.render();
      });
  });
  (shortcutEditor as HTMLButtonElement).disabled = state.shortcutsOpening;
  const shortcutFeedback = el("p", {
    class: `note${state.shortcutsOpenFailed ? " error" : ""}`,
    text: state.shortcutsOpenFailed
      ? t("Could not open KDE Shortcuts. Open your desktop's shortcut settings, or try again.")
      : t("Opening KDE Shortcuts…"),
  });
  shortcutFeedback.setAttribute("role", state.shortcutsOpenFailed ? "alert" : "status");
  return [
    el(
      "section",
      { class: "card rows" },
      // Where Windows edits these keys, the editor's own rows stand here instead of keycaps.
      ...(windowsShortcuts.supported()
        ? [windowsShortcuts.render("voice")]
        : [
            row(t("Dictation"), t("Hold to dictate into the current app. Needs a local model in Settings > Dictation > Voice input."), keycaps(boundKeys("talk"))),
            row(t("Voice command"), t("Hold to control Vults, then release. Nothing is typed into another app."), keycaps(boundKeys("talk-command"))),
            row(t("Copy last dictation"), t("Copy the last dictation again, to paste yourself."), keycaps(boundKeys("talk-again"))),
            row(t("Cancel voice"), t("Discard the current dictation or Chat recording."), keycaps(boundKeys("talk-cancel"))),
          ]),
      ...(windowsShortcuts.desktopEditor()
        ? [row(t("Desktop shortcut settings"), t("Opens KDE System Settings → Shortcuts. Other desktops use their own settings."), shortcutEditor)]
        : []),
      ...(state.shortcutsOpening || state.shortcutsOpenFailed ? [shortcutFeedback] : []),
    ),
    el("h3", { class: "shortcut-subtitle", text: t("Recording") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Recording mode"),
        t("Hold to dictate. Double-tap to go hands-free, then press again to finish."),
        dropdown(
          [
            { value: true, label: t("Hold + double tap") },
            { value: false, label: t("Hold only") },
          ],
          withDefault("dictationDoubleTap", state.dictationDoubleTap),
          async (on) => {
            await Bridge.setDictationGesture("doubleTap", on);
            state.dictationDoubleTap = on;
            state.dictationDoubleTapChanged = true;
          },
        ),
      ),
    ),
    ...(windowsShortcuts.supported()
      ? []
      : [
          (() => {
            const keys = disclosure(
              t("X11 recording keys"),
              row(
                t("Space locks recording"),
                t("X11 only. Space keeps recording after you release the shortcut; when off, Space can discard it."),
                (() => {
                  const control = toggle(withDefault("dictationSpaceLock", state.dictationSpaceLock), async (on) => {
                    await Bridge.setDictationGesture("spaceLock", on);
                    state.dictationSpaceLock = on;
                    state.dictationSpaceLockChanged = true;
                  });
                  if (state.dictationWayland) control.setAttribute("disabled", "");
                  return control;
                })(),
              ),
              row(
                t("Esc cancels dictation"),
                t("X11 only. Esc discards the recording or transcription."),
                (() => {
                  const control = toggle(withDefault("dictationEscapeCancel", state.dictationEscapeCancel), async (on) => {
                    await Bridge.setDictationGesture("escapeCancel", on);
                    state.dictationEscapeCancel = on;
                    state.dictationEscapeCancelChanged = true;
                  });
                  if (state.dictationWayland) control.setAttribute("disabled", "");
                  return control;
                })(),
              ),
            );
            keys.dataset.setting = "dictation-x11-keys";
            return keys;
          })(),
        ]),
  ];
}

/** Settings → Keyboard shortcuts. */
export function shortcutsPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state, windowsShortcuts, boundKeys } = ctx;
  // Dictation's keys join once it has a voice model: before, they would do nothing.
  const dictation = state.voice?.ready
    ? dictationShortcuts(ctx)
    : [
        el(
          "section",
          { class: "card rows" },
          row(t("Dictation is not set up"), t("Its keys show here once dictation has a voice model."), button(t("Set up dictation"), () => ctx.chooseDictation("voice"))),
        ),
      ];
  return [
    el("h1", { text: t("Keyboard shortcuts") }),
    el("p", { class: "lede", text: t("Keys that reach Vults from any app, and inside its windows.") }),
    el("h2", { class: "settings-group-title", text: t("Island and flock") }),
    el(
      "section",
      { class: "card rows" },
      windowsShortcuts.render("island"),
      // Where the keys are edited above (Windows), the same keys are not listed again as keycaps.
      ...(windowsShortcuts.supported()
        ? []
        : [
            row(t("Allow / Deny from anywhere"), t("Answer the visible permission card. Change global keys in System Settings → Shortcuts."), keycaps(boundKeys("allow", "deny"))),
            row(t("Next / previous session"), t("Move through the flock. A waiting permission keeps its session in front."), keycaps(boundKeys("next", "previous"))),
            row(t("Open the island"), t("Open the island with keyboard control: ↑ ↓ sessions, Enter terminal, M actions, Y / N answer, C chat, Esc return."), keycaps(boundKeys("open"))),
            row(t("Change size"), t("Switch to Mini, Quick or Room from anywhere."), keycaps(boundKeys("mini", "quick", "room"))),
          ]),
    ),
    el("h2", { class: "settings-group-title", text: t("Inside Vults' windows") }),
    el(
      "section",
      { class: "card rows" },
      ...(windowsShortcuts.supported()
        ? [row(t("The island's keys"), t("With the island open by its shortcut: ↑ ↓ sessions, Enter terminal, M actions, Y / N answer, C chat, Esc return."), keycaps("↑ ↓ Enter Esc"))]
        : []),
      row(t("Command palette"), t("Find a session, open a tab or prepare a chat command in Quick or Room."), keycaps("Ctrl+K")),
      row(t("New conversation"), t("Starts a new chat conversation in the Room, as /new does."), keycaps("Ctrl+N")),
      row(t("The Nest's tabs"), t("Choose Flock, Chat, Dictation, Connections or Activity. Esc leaves Full."), keycaps("Alt+1–5")),
      row(t("Conversations panel"), t("Shows or folds the list of conversations beside the Room's Chat."), keycaps("Ctrl+B")),
      row(t("Find in the conversation"), t("Searches what was said in the open conversation."), keycaps("Ctrl+F")),
      row(t("Earlier messages"), t("In an empty message box, brings back what you sent before."), keycaps("↑ ↓")),
    ),
    el("h2", { class: "settings-group-title", text: t("Dictation") }),
    ...dictation,
    // One Apply for every key edited on this page (Windows registers them together).
    ...(windowsShortcuts.supported() ? [windowsShortcuts.actions()] : []),
  ];
}
