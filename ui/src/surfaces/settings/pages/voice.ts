import { Bridge } from "../../../bridge";
import { el } from "../../../dom";
import { failure } from "../../../errors";
import { t } from "../../../i18n";
import { VOICE_MODEL_LABELS } from "../../../voice-command-readiness";
import { button, confirmed, row } from "../pieces";
import type { SettingsPageContext } from "./context";
import { badge, dropdown } from "./controls";

/** Languages whisper knows well, in their own names. */
const LANGUAGES = [
  { value: "pt", label: "Português" }, // check-english:allow (each language in its own name)
  { value: "en", label: "English" },
  { value: "es", label: "Español" }, // check-english:allow
  { value: "fr", label: "Français" }, // check-english:allow
  { value: "de", label: "Deutsch" },
  { value: "it", label: "Italiano" },
];

function testButton(ctx: SettingsPageContext, id: string): HTMLElement {
  const { state } = ctx;
  const busy = !!state.voiceTest && (state.voiceTest.phase === "recording" || state.voiceTest.phase === "transcribing");
  const b = button(state.voiceTest?.id === id && busy ? t("Testing…") : t("Test"), () => testVoice(ctx, id));
  (b as HTMLButtonElement).disabled = busy;
  b.title = t("Records four seconds and shows what this model heard. Nothing is saved.");
  return b;
}

function testVoice(ctx: SettingsPageContext, id: string): void {
  const { state } = ctx;
  if (state.voiceTest && (state.voiceTest.phase === "recording" || state.voiceTest.phase === "transcribing")) return;
  const run = { id, phase: "recording" as "recording" | "transcribing" | "done" | "failed", text: "" };
  state.voiceTest = run;
  ctx.render();
  // The app records four seconds, then transcribes: the note follows the same clock.
  window.setTimeout(() => {
    if (state.voiceTest === run && run.phase === "recording") {
      run.phase = "transcribing";
      ctx.render();
    }
  }, 4000);
  Bridge.voiceTest(id).then(
    (text) => {
      if (state.voiceTest === run) {
        run.phase = "done";
        run.text = text.trim();
        ctx.render();
      }
    },
    (e) => {
      if (state.voiceTest === run) {
        run.phase = "failed";
        run.text = failure(t("Could not test the model."), e);
        ctx.render();
      }
    },
  );
}

function voiceTestNote(ctx: SettingsPageContext, id: string): HTMLElement | null {
  const { state } = ctx;
  if (state.voiceTest?.id !== id) return null;
  const { phase, text } = state.voiceTest;
  const say =
    phase === "recording"
      ? t("Speak now: recording four seconds…")
      : phase === "transcribing"
        ? t("Transcribing…")
        : phase === "failed"
          ? text
          : text
            ? t("It heard: “{text}”", { text })
            : t("It heard nothing. Check the microphone in Dictation.");
  const note = el("p", { class: `note${phase === "failed" ? " error" : ""} voice-test-note`, text: say });
  note.setAttribute("role", "status");
  return note;
}

/** Whether transcription can use a GPU here, read once from the diagnostics the first time the
 *  models are shown: About said "unavailable" while Dictation still suggested the GPU model. */
function askVoiceGpu(ctx: SettingsPageContext): void {
  const { state } = ctx;
  if (state.voiceGpuAsked) return;
  state.voiceGpuAsked = true;
  void Bridge.dictationDoctor().then(
    (r) => {
      state.voiceGpu = r.system.gpu;
      if (state.page === "dictation") ctx.render();
    },
    () => {},
  );
}

export function voiceRows(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  if (!state.voice) return [];
  const status = state.voice;
  const intro = row(
    t("Voice model and language"),
    t("Shared by Dictation and Chat, even with Zeca off. Audio stays on this computer and is never saved."),
    status.ready
      ? button(t("Turn off voice input"), async () => {
          await Bridge.voiceOff();
          await ctx.refreshVoice();
        })
      : badge(t("Off"), "off"),
  );
  const named = (code: string) => LANGUAGES.find((l) => l.value === code)?.label ?? code;
  const language = row(
    t("Language you speak"),
    t("Setting your language makes short phrases far more reliable than auto-detect."),
    dropdown<string | null>(
      [
        { value: null, label: status.system ? t("System ({name})", { name: named(status.system) }) : t("System") },
        { value: "auto", label: t("Detect it each time") },
        ...LANGUAGES,
      ],
      status.language,
      async (code) => {
        await Bridge.voiceLanguageSet(code);
        await ctx.refreshVoice();
      },
    ),
  );
  askVoiceGpu(ctx);
  const models = status.models.map((m) => {
    const mb = t("{n} MB", { n: Math.round(m.size / 1_000_000) });
    let control: HTMLElement;
    const progress = state.downloading.get(m.id);
    // At 100% the file is whole and being checked against its hash before use.
    if (progress !== undefined) control = el("span", { class: "muted", text: progress >= 100 ? t("Verifying…") : t("Downloading… {pct}%", { pct: progress }) });
    else if (m.installed && status.selected === m.id && status.ready) control = el("div", { class: "actions" }, badge(t("In use"), "ok"), testButton(ctx, m.id));
    else if (m.installed)
      control = el(
        "div",
        { class: "actions" },
        testButton(ctx, m.id),
        button(t("Use"), async () => {
          await Bridge.voiceSelect(m.id);
          await ctx.refreshVoice();
        }),
        confirmed(t("Remove"), t("Frees {size}. Downloading it again is one click.", { size: mb }), t("Remove"), async () => {
          state.voiceError = null;
          try {
            await Bridge.voiceRemove(m.id);
          } catch (e) {
            state.voiceError = failure(t("Could not remove the model."), e);
          }
          await ctx.refreshVoice();
        }),
      );
    else
      control = button(
        t("Download {size}", { size: mb }),
        async () => {
          state.downloading.set(m.id, 0);
          state.voiceError = null;
          ctx.render();
          try {
            await Bridge.voiceDownload(m.id);
          } catch (e) {
            state.voiceError = failure(t("Could not download the model."), e);
          }
          state.downloading.delete(m.id);
          await ctx.refreshVoice();
        },
        // The model that suits the spoken language: Base is weak outside English.
        !status.models.some((x) => x.installed) && m.id === (/^(en|auto)/.test(status.language ?? status.system ?? "en") ? "base" : "small"),
      );
    // What sets each model apart, at a glance (t3code's model cards): speed or accuracy, the GPU,
    // and the one that suits the language spoken.
    const recommended = m.id === (/^(en|auto)/.test(status.language ?? status.system ?? "en") ? "base" : "small");
    const tags = [
      recommended ? [t("Recommended"), "ok"] : null,
      m.id === "base" ? [t("Fastest"), "off"] : m.id === "small" ? [t("Balanced"), "off"] : m.id === "turbo" ? [t("Most accurate"), "off"] : null,
      m.id === "turbo" ? (state.voiceGpu === false ? [t("No GPU found: slow here"), "warn"] : [t("Best with a GPU"), "off"]) : null,
    ].filter((x): x is string[] => x !== null);
    const modelRow = row(t(VOICE_MODEL_LABELS[m.id] ?? m.label), m.installed ? t("{size}, on this computer", { size: mb }) : t("{size} whisper.cpp model from Hugging Face, checked before use", { size: mb }), control);
    modelRow.classList.add("model-row");
    modelRow.querySelector(".row-title")?.after(el("div", { class: "model-tags" }, ...tags.map(([text, kind]) => badge(text, kind as "ok" | "off"))));
    const heard = voiceTestNote(ctx, m.id);
    if (heard) modelRow.querySelector(".row-text")?.append(heard);
    return modelRow;
  });
  return [intro, language, ...models, ...(state.voiceError ? [el("p", { class: "note error", text: state.voiceError })] : [])];
}
