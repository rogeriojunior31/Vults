import { Bridge } from "../../../bridge";
import { el } from "../../../dom";
import { t, tk } from "../../../i18n";
import { icon } from "../../../island/icons";
import { DICTATION_SETTINGS, type DictationSetting } from "../../nest/dictation/navigation";
import { pageShown } from "../pages";
import { button, disclosure, row, saveSetting, toggle, withDefault } from "../pieces";
import type { SettingsPageContext } from "./context";
import { dropdown, keycaps } from "./controls";
import { voiceRows } from "./voice";

export const dictationTool = (ctx: SettingsPageContext) => ctx.state.dictationSection === "styles";

export function dictationSectionPage(ctx: SettingsPageContext, dictationSection: DictationSetting): HTMLElement[] {
  const { state, windowsShortcuts } = ctx;
  if (dictationSection === "conversation")
    return [
      el("h1", { text: t("Talk with Zeca") }),
      windowsShortcuts.supported() ? el("p", { class: "hint", text: t("Voice conversation is available on Linux only.") }) : ctx.realtimeSettings.element,
    ];
  if (dictationSection === "agents")
    return [
      el("h1", { text: t("Agents") }),
      ctx.questionAgents.element,
      // With agents in WSL on: where a distro's agents are, said instead of left to be found out.
      ...(pageShown("machines", state.labs)
        ? [el("p", { class: "note", text: t("An agent in a WSL distro asks through that distro's bridge, which checks which process is asking. Its agents are listed here while the distro is connected.") })]
        : []),
    ];
  if (dictationSection === "meetings") return [el("h1", { text: t("Meeting settings") }), ctx.meetingSettings.element, ctx.meetingAssets.element];
  if (dictationSection === "styles") return [el("h1", { text: t("Styles") }), ctx.cleanupSettings.element];
  const microphoneChoices: { value: string | null; label: string }[] = [
    { value: null, label: t("System default microphone") },
    ...(state.microphones ?? []).map((name) => ({ value: name, label: name })),
  ];
  if (state.dictationMicrophone !== null && !(state.microphones ?? []).includes(state.dictationMicrophone)) {
    microphoneChoices.push({
      value: state.dictationMicrophone,
      label: state.microphones === null ? state.dictationMicrophone : t("{name} (unavailable)", { name: state.dictationMicrophone }),
    });
  }
  const microphone = dropdown(microphoneChoices, withDefault("dictationMicrophone", state.dictationMicrophone), async (device) => {
    state.microphoneSaving = true;
    ctx.render();
    try {
      await Bridge.setDictationMicrophone(device);
      state.dictationMicrophone = device;
      state.dictationMicrophoneChanged = true;
    } finally {
      state.microphoneSaving = false;
      if (state.page === "dictation") ctx.render();
    }
  });
  (microphone as HTMLSelectElement).disabled = state.microphonesLoading;
  const refresh = button(t("Refresh microphones"), () => void ctx.refreshMicrophones());
  (refresh as HTMLButtonElement).disabled = state.microphonesLoading || state.microphoneSaving;
  refresh.dataset.setting = "Refresh microphones";
  const microphoneFeedback = el("p", {
    class: `note${state.microphonesFailed ? " error" : ""}`,
    text: state.microphonesLoading
      ? t("Loading microphones…")
      : state.microphonesFailed
        ? state.microphones === null
          ? t("Could not list microphones. Refresh to try again.")
          : t("Could not refresh microphones; the list may be outdated. Refresh to try again.")
        : t("No microphones found. Connect one and refresh."),
  });
  microphoneFeedback.setAttribute("role", state.microphonesFailed ? "alert" : "status");
  const requestErasure = button(t("Erase dictation history…"), () => {
    if (state.dictationErasing) return;
    state.dictationEraseConfirm = true;
    state.dictationEraseFailed = false;
    state.dictationErased = false;
    ctx.render();
    ctx.root.querySelector<HTMLElement>('[data-setting="Cancel dictation erasure"]')?.focus();
  });
  requestErasure.dataset.dictationEraseRequest = "";
  (requestErasure as HTMLButtonElement).disabled = state.dictationErasing;
  const cancelErasure = () => {
    if (state.dictationErasing) return;
    state.dictationEraseConfirm = false;
    state.dictationEraseFailed = false;
    ctx.render();
    ctx.root.querySelector<HTMLElement>("[data-dictation-erase-request]")?.focus({ preventScroll: true });
  };
  const erase = button(t("Erase"), () => {
    if (state.dictationErasing) return;
    state.dictationErasing = true;
    state.dictationEraseFailed = false;
    state.dictationErased = false;
    ctx.render();
    void Bridge.dictationClear()
      .then(
        () => {
          state.dictationEraseConfirm = false;
          state.dictationErased = true;
        },
        () => {
          state.dictationEraseFailed = true;
        },
      )
      .finally(() => {
        state.dictationErasing = false;
        const active = document.activeElement as HTMLElement | null;
        const restore =
          state.dictationSection === "privacy" &&
          (active === document.body || active?.dataset.setting === "Erase dictation confirmation" || active?.dataset.setting === "Cancel dictation erasure");
        if (state.page === "dictation") {
          ctx.render();
          if (restore) {
            ctx.root
              .querySelector<HTMLElement>(state.dictationEraseFailed ? '[data-setting="Cancel dictation erasure"]' : "[data-dictation-erase-request]")
              ?.focus({ preventScroll: true });
          }
        }
      });
  });
  erase.classList.add("dictation-danger");
  (erase as HTMLButtonElement).disabled = state.dictationErasing;
  erase.dataset.setting = "Erase dictation confirmation";
  const cancel = button(t("Cancel"), cancelErasure);
  (cancel as HTMLButtonElement).disabled = state.dictationErasing;
  cancel.dataset.setting = "Cancel dictation erasure";
  const confirmation = el(
    "div",
    { class: "note dictation-erasure-confirmation" },
    el("p", { text: t("Erase every retained dictation? Usage totals stay.") }),
    el("div", { class: "actions" }, cancel, erase),
  );
  confirmation.setAttribute("role", "group");
  confirmation.setAttribute("aria-label", t("Erase dictation history"));
  confirmation.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !state.dictationErasing) {
      event.preventDefault();
      event.stopPropagation();
      cancelErasure();
    }
  });
  const feedback = el("p", {
    class: `note${state.dictationEraseFailed ? " error" : ""}`,
    text: state.dictationErasing
      ? t("Erasing dictation history…")
      : state.dictationEraseFailed
        ? t("Could not erase dictation history. Try again.")
        : t("Dictation history erased. Usage totals stay."),
  });
  feedback.setAttribute("role", state.dictationEraseFailed ? "alert" : "status");
  return [
    el("h1", { text: t(DICTATION_SETTINGS.find((p) => p.id === dictationSection)!.label) }),
    ...(windowsShortcuts.supported()
      ? [
          el("p", {
            class: "hint windows-intro",
            text: t("Hold the shortcut to record with the local model, release to transcribe. Text is copied; optional insertion works in desktop text fields, not browsers or terminals."),
          }),
          el("p", {
            class: "hint windows-intro",
            text: t("Windows supports navigation, player and app volume, optional system audio commands and installed apps. Dictation can pause media."),
          }),
        ]
      : []),
    ...(dictationSection === "keys"
      ? [
          el(
            "section",
            { class: "card rows" },
            row(
              t("Cancel by voice"),
              t("Say “cancel” or “never mind” alone or at the end. The dictation is discarded, never copied, inserted or saved."),
              toggle(withDefault("dictationCancelByVoice", state.dictationCancelByVoice), async (on) => {
                await Bridge.setDictationProcessing("cancelByVoice", on);
                state.dictationCancelByVoice = on;
                state.dictationCancelByVoiceChanged = true;
              }),
              `${windowsShortcuts.supported() ? t("English, Portuguese and Spanish.") : t("English, Portuguese and Spanish; works on X11 and Wayland.")} ${t("Standalone dictation only, checked when recording stops. Turn off to dictate a sentence ending in a cancel phrase.")}`,
            ),
            // Windows holds and releases through its own hotkeys: no listener sees Space or Esc.
            el("p", {
              class: "hint",
              text: windowsShortcuts.supported()
                ? t("Applies to the next dictation. Cancel voice always works.")
                : t("Applies to the next dictation. Cancel voice always works; Space and Esc need X11."),
            }),
          ),
        ]
      : []),
    ...(dictationSection === "commands"
      ? [
          el(
            "section",
            { class: "card rows" },
            row(
              t("Enable voice commands"),
              t("Hold the command key, speak and release to control Vults. It all stays on this computer."),
              toggle(withDefault("dictationCommands", state.dictationCommands), async (on) => {
                await Bridge.setDictationCommands("enabled", on);
                state.dictationCommands = on;
                state.dictationCommandsChanged = true;
                if (state.page === "dictation") ctx.render();
              }),
            ),
            row(
              t("Media voice commands"),
              windowsShortcuts.supported()
                ? t("Pause, resume and skip on the selected player. Needs Now playing; for volume, pick its audio app below.")
                : t("Pause, resume, skip and volume for the selected player. Needs Media controls; project mute only silences its notifications."),
              toggle(withDefault("dictationCommandMedia", state.dictationCommandMedia), async (on) => {
                await Bridge.setDictationCommands("media", on);
                state.dictationCommandMedia = on;
                state.dictationCommandMediaChanged = true;
                if (state.page === "dictation") ctx.render();
              }),
            ),
            row(
              t("Application voice commands"),
              windowsShortcuts.supported()
                ? t("Open Start Menu and Microsoft Store apps by name. Names stay local; if several match, you choose. No command lines, URLs or files.")
                : t("Open installed apps by name. Names stay local; if a project and an app both match, you choose. No command lines, URLs or files are run."),
              toggle(withDefault("dictationCommandApps", state.dictationCommandApps), async (on) => {
                await Bridge.setDictationCommands("applications", on);
                state.dictationCommandApps = on;
                state.dictationCommandAppsChanged = true;
              }),
            ),
            row(
              t("System audio voice commands"),
              t("Mute or change the volume of the default output, up to 100%. Player controls stay separate."),
              toggle(withDefault("dictationCommandOutput", state.dictationCommandOutput), async (on) => {
                await Bridge.setDictationCommands("output", on);
                state.dictationCommandOutput = on;
                state.dictationCommandOutputChanged = true;
              }),
            ),
            ...(windowsShortcuts.supported() ? [ctx.playerAudio.render()] : []),
            row(t("Command key"), t("Hold to control Vults, then release. Nothing is typed into another app."), keycaps(ctx.boundKeys("talk-command"))),
            row(
              t("Names it understands"),
              t("Matches project and agent names and your Dictionary. Close spellings count; on a tie, Vults asks."),
              button(t("Dictionary"), () => void Bridge.openNest("dictation-dictionary")),
            ),
          ),
          el(
            "section",
            { class: "card rows" },
            el("p", {
              class: "dictation-command-routing",
              text: !state.dictationCommands
                ? t("Voice commands are off. Dictation keeps its own shortcut.")
                : state.dictationCommandChat
                  ? t("Unrecognized phrases may be sent to the current Chat.")
                  : t("Unrecognized phrases stay local."),
            }),
            row(
              t("When it is not a command"),
              t("Sending to Zeca uses the current Chat conversation and its model, access rules and budget."),
              (() => {
                const control = dropdown(
                  [
                    { value: false, label: t("Say so on the island") },
                    { value: true, label: t("Send it to Zeca as a message") },
                  ],
                  withDefault("dictationCommandChat", state.dictationCommandChat),
                  async (on) => {
                    await Bridge.setDictationCommands("chat", on);
                    state.dictationCommandChat = on;
                    state.dictationCommandChatChanged = true;
                  },
                );
                (control as HTMLSelectElement).disabled = !state.dictationCommands;
                return control;
              })(),
              t("Needs Zeca on and Chat idle, with nothing unsent. Refused or ambiguous commands stay local."),
            ),
          ),
        ]
      : []),
    ...(dictationSection === "words"
      ? [
          el(
            "section",
            { class: "card rows" },
            row(
              t("Help the model with these words"),
              t("Give Whisper your dictionary words as local context. Off by default; tested only with Turbo in English."),
              toggle(withDefault("dictationVocabulary", state.dictationVocabulary), async (on) => {
                await Bridge.setDictationProcessing("vocabulary", on);
                state.dictationVocabulary = on;
                state.dictationVocabularyChanged = true;
              }),
            ),
            row(
              t("Project vocabulary"),
              t("Also add package, file and branch names from the current session or window title. Local only, off by default, Turbo in English only."),
              toggle(withDefault("dictationProjectVocabulary", state.dictationProjectVocabulary), async (on) => {
                await Bridge.setDictationProcessing("projectVocabulary", on);
                state.dictationProjectVocabulary = on;
                state.dictationProjectVocabularyChanged = true;
              }),
            ),
            el("p", { class: "hint", text: t("Dictionary words go first, up to 224 tokens. Applies to the next recording; Chat is unchanged.") }),
          ),
        ]
      : []),
    ...(dictationSection === "voice"
      ? [
          el("p", { class: "lede", text: t("Speak in another app. Transcription stays on this computer.") }),
          el("h2", { text: t("Model and language") }),
          el("section", { class: "card rows" }, ...voiceRows(ctx)),
          el("h2", { text: t("Microphone") }),
          el(
            "section",
            { class: "card rows" },
            row(t("Dictation microphone"), t("Used for the next dictation; if it is missing, another input is used. Chat keeps the default microphone."), microphone),
            // The chosen one is saved but not connected: say what dictation does meanwhile.
            ...(state.dictationMicrophone !== null && state.microphones !== null && !state.microphones.includes(state.dictationMicrophone)
              ? [el("p", { class: "note warn with-icon" }, icon("warning", 14, 2), el("span", { text: t("{name} is not connected. Dictation uses another input until it is back.", { name: state.dictationMicrophone }) }))]
              : []),
            el("div", { class: "actions" }, refresh),
            ...(state.microphonesLoading || state.microphonesFailed || state.microphones?.length === 0 ? [microphoneFeedback] : []),
            ctx.voiceMicTest.element,
          ),
          el("h2", { text: t("Sound and feedback") }),
          el(
            "section",
            { class: "card rows" },
            row(
              t("Music while you speak"),
              windowsShortcuts.supported()
                ? t("Pause playing media while you dictate, and resume it if you did not change it. Leave it is the Windows default.")
                : t("Lower or pause playing media while you dictate, and restore it afterwards unless you changed it."),
              dropdown(
                [
                  ...(!windowsShortcuts.supported() ? [{ value: "lower" as const, label: t("Lower to 25%") }] : []),
                  { value: "pause" as const, label: t("Pause it") },
                  { value: "leave" as const, label: t("Leave it") },
                ],
                windowsShortcuts.supported() && state.dictationMusic === "lower" ? "leave" : state.dictationMusic,
                async (mode) => {
                  await Bridge.setDictationMusic(mode);
                  state.dictationMusic = mode;
                  state.dictationMusicChanged = true;
                },
              ),
            ),
            row(
              t("Dictation start sound"),
              t("Play a short cue when recording starts. Respects sound volume and Do Not Disturb."),
              toggle(withDefault("dictationSound", state.dictationSound), async (on) => {
                await Bridge.setDictationSound(on);
                state.dictationSound = ctx.dictation.startSound(on);
              }),
            ),
            row(
              t("Dictation captions"),
              t("Show captions of your words near the island. They take no clicks and vanish two seconds after you finish."),
              toggle(withDefault("dictationCaption", state.dictationCaption), async (on) => {
                await Bridge.setDictationCaption(on);
                state.dictationCaption = ctx.dictation.captions(on);
              }),
            ),
          ),
          disclosure(
            t("Advanced processing"),
            el(
              "section",
              { class: "card rows" },
              row(
                t("Remove repeated loops"),
                t("Collapse short phrases repeated six or more times."),
                toggle(withDefault("dictationCutRepeats", state.dictationCutRepeats), async (on) => {
                  await Bridge.setDictationProcessing("cutRepeats", on);
                  state.dictationCutRepeats = on;
                  state.dictationCutRepeatsChanged = true;
                }),
                t("Voice commands keep repeats in names. When off, sound tags and silence phrases are still removed."),
              ),
              row(
                t("Retry empty dictation with Base"),
                t("If the model returns no text, retry once with an installed Base model. Never downloads a model."),
                toggle(withDefault("dictationRetryBase", state.dictationRetryBase), async (on) => {
                  await Bridge.setDictationProcessing("retryBase", on);
                  state.dictationRetryBase = on;
                  state.dictationRetryBaseChanged = true;
                }),
              ),
              el("p", { class: "hint", text: t("Applies to the next dictation. Recordings in progress and Chat are unchanged.") }),
            ),
          ),
        ]
      : []),
    ...(dictationSection === "paste"
      ? [
          (() => {
            const keyboardReady = !state.dictationWayland || ["ready", "temporary"].includes(state.dictationPermission);
            const mode = !state.dictationInsert ? "clipboard" : !state.dictationInsertAvailable ? "unavailable" : !keyboardReady ? "waiting" : "insertion";
            const title =
              mode === "clipboard"
                ? t("Your words go to the clipboard. Paste them with Ctrl+V.")
                : mode === "unavailable"
                  ? t("Insertion is unavailable on this desktop, so your words go to the clipboard.")
                  : mode === "waiting"
                    ? t("Your words go to the clipboard until keyboard access is ready.")
                    : t("Your words are typed where the cursor is, in apps that allow it.");
            const overview = el(
              "section",
              { class: "card dictation-delivery-state" },
              icon(mode === "insertion" ? "sideRight" : "copy", 20),
              // A state, not a section: it is said, never announced as a heading.
              el("div", {}, el("p", { class: "delivery-state", text: title }), el("p", { class: "hint", text: t("Vults never presses Enter for you.") })),
            );
            overview.setAttribute("role", "status");
            overview.dataset.deliveryMode = mode;
            return overview;
          })(),
          el(
            "section",
            { class: "card rows" },
            ...(!windowsShortcuts.supported()
              ? [el("p", { class: "hint", text: t("App detection works on X11 and Plasma Wayland; GNOME and wlroots may miss it. If background copying is unsupported, dictation shows an error.") })]
              : []),
            row(
              windowsShortcuts.supported() ? t("Insert dictation in supported Windows text fields") : t("Insert dictation in supported editors and tmux panes"),
              windowsShortcuts.supported()
                ? t("Off by default. Types only into a recognized Windows text field; password fields, terminals and focus changes keep the text copied. Nothing is submitted; direct insertion leaves your clipboard untouched.")
                : t("Off by default. Pastes into KWrite, GNOME Text Editor, Mousepad, Leafpad or a flock tmux pane in XTerm or Kitty; otherwise the text stays copied. Plasma Wayland needs keyboard permission. Nothing is submitted."),
              (() => {
                const control = toggle(state.dictationInsert, async (on) => {
                  state.permissionFailure = await ctx.permissionWrite(() => Bridge.setDictationInsert(on));
                  state.dictationInsert = on;
                  state.dictationInsertChanged = true;
                  ctx.render();
                });
                if (!state.dictationInsertAvailable && !state.dictationInsert) control.setAttribute("disabled", "");
                return control;
              })(),
            ),
            ...(!windowsShortcuts.supported()
              ? [
                  el("p", {
                    class: "hint",
                    text: t("Insertion borrows the clipboard and restores only its previous text, up to 64 KiB; images and rich formats are lost. Clipboard history may keep it, depending on the desktop. Needs X11 or Plasma Wayland with ext-data-control."),
                  }),
                ]
              : []),
            ...(state.permissionFailure
              ? [
                  el("p", { class: "note error", text: ctx.permissionErrors.has(state.permissionFailure) ? t(state.permissionFailure) : state.permissionFailure }),
                  ...(!state.dictationInsert
                    ? [
                        (() => {
                          const control = button(t("Retry token removal"), () =>
                            saveSetting(
                              control,
                              async () => {
                                state.permissionFailure = await ctx.permissionWrite(() => Bridge.setDictationInsert(false));
                                ctx.render();
                              },
                              () => {},
                            ),
                          );
                          return control;
                        })(),
                      ]
                    : []),
                ]
              : []),
            ...(state.dictationInsert && state.dictationWayland
              ? [
                  row(
                    t("Wayland keyboard access"),
                    t(
                      {
                        off: tk("No keyboard access. On Wayland, request it here to enable insertion."),
                        requesting: tk("Waiting for the desktop's keyboard permission. Turn insertion off to cancel."),
                        ready: tk("Keyboard access is ready. The restore token is kept only in the OS keyring."),
                        temporary: tk("Keyboard access is ready until you restart; then request it again."),
                        unavailable: tk("Keyboard access is unavailable or was revoked. Dictation keeps copying; retry to ask the desktop again."),
                      }[state.dictationPermission],
                    ),
                    (() => {
                      const control = button(t("Request keyboard access"), () => saveSetting(control, () => ctx.permissionWrite(Bridge.retryDictationPermission), () => {}));
                      if (["requesting", "ready", "temporary"].includes(state.dictationPermission)) control.setAttribute("disabled", "");
                      return control;
                    })(),
                  ),
                ]
              : []),
          ),
          el("h2", { text: t("Terminals & sessions") }),
          el(
            "section",
            { class: "card rows" },
            row(
              t("Spoken code"),
              t("In terminals, join words around spoken dot, slash, underscore, dash and colon (English, Portuguese, Spanish)."),
              toggle(withDefault("dictationSpokenCode", state.dictationSpokenCode), async (on) => {
                await Bridge.setDictationProcessing("spokenCode", on);
                state.dictationSpokenCode = on;
                state.dictationSpokenCodeChanged = true;
              }),
              `${t("Other apps keep their text. Changes apply to the next dictation.")} ${t("Keeps case and punctuation; never adds a final period or submits.")}`,
            ),
          ),
        ]
      : []),
    ...(dictationSection === "privacy"
      ? [
          el(
            "section",
            { class: "card rows" },
            row(
              t("Keep dictation history"),
              t("Only text is kept on this computer, never audio or clipboard contents. A shorter retention erases older text at once."),
              dropdown(
                [
                  { value: "0", label: t("Do not keep") },
                  { value: "7", label: t("7 days") },
                  { value: "30", label: t("30 days") },
                  { value: "365", label: t("1 year") },
                  { value: "all", label: t("Always") },
                ],
                withDefault("dictationKeep", state.dictationKeep),
                async (value) => {
                  await Bridge.setDictationKeep(value);
                  state.dictationKeep = value;
                  state.dictationKeepChanged = true;
                },
                (next, saved) => {
                  const days = (v: string) => (v === "all" ? Infinity : Number(v));
                  if (days(next) >= days(saved)) return null;
                  return next === "0"
                    ? { effect: t("Every saved dictation is erased now, and none are kept from here on. This can't be undone."), confirm: t("Erase and stop keeping") }
                    : { effect: t("Dictations older than {n} days are erased now. This can't be undone.", { n: next }), confirm: t("Erase older text") };
                },
              ),
            ),
          ),
          el(
            "section",
            { class: "card rows dictation-privacy-erasure" },
            row(t("Erase dictation history"), t("Erases every saved dictation. Daily and per-app totals stay."), requestErasure),
            ...(state.dictationEraseConfirm ? [confirmation] : []),
            ...(state.dictationErasing || state.dictationEraseFailed || state.dictationErased ? [feedback] : []),
          ),
        ]
      : []),
  ];
}

export function dictationPage(ctx: SettingsPageContext): HTMLElement[] {
  if (dictationTool(ctx)) return dictationSectionPage(ctx, ctx.state.dictationSection);
  // The Windows notes are the page's, said once under its lede: kept from the first group only.
  const intro: HTMLElement[] = [];
  const body = (id: DictationSetting) =>
    dictationSectionPage(ctx, id)
      .filter((node) => {
        if (!node.classList.contains("windows-intro")) return true;
        if (id === "voice") intro.push(node);
        return false;
      })
      .filter((node) => node.tagName !== "H1" && !node.classList.contains("lede"))
      .map((node) => (node.tagName === "H2" ? el("h3", { class: "shortcut-subtitle", text: node.textContent ?? "" }) : node));
  const group = (id: string, title: string, children: HTMLElement[], folded = false) => {
    const node = folded ? disclosure(title, ...children) : el("section", { class: "dictation-preference-group" }, el("h2", { text: title }), ...children);
    node.dataset.dictationSection = id;
    node.dataset.setting = `dictation-group-${id}`;
    return node;
  };
  const voice = body("voice");
  const feedback = voice.findIndex((node) => node.tagName === "H3" && node.textContent === t("Sound and feedback"));
  const sound = feedback >= 0 ? voice.splice(feedback, 2) : [];
  const processing = voice.pop()!;
  return [
    el("h1", { text: t("Dictation") }),
    el("p", { class: "lede", text: t("Set up your voice, recording and text delivery.") }),
    // Two paragraphs before the first section were a wall: they open on request.
    ...(intro.length ? [disclosure(t("How dictation works on Windows"), ...intro)] : []),
    group("voice", t("Voice input"), voice),
    group("keys", t("Recording"), [...body("keys"), ...sound]),
    group("paste", t("Text delivery"), body("paste")),
    group("privacy", t("History and privacy"), body("privacy")),
    el("h2", { text: t("Additional features") }),
    group("words", t("Recognition and vocabulary"), [processing, ...body("words")], true),
    group("commands", t("Voice commands"), body("commands"), true),
    group("conversation", t("Talk with Zeca"), body("conversation"), true),
    group("meetings", t("Meetings"), body("meetings"), true),
    group("agents", t("Spoken answers for agents"), body("agents"), true),
  ];
}
