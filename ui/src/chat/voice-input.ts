// The composer's voice: the mic button, the waveform that takes the draft's place while recording,
// and the start / stop / cancel order. Only the final transcription reaches the draft, through
// `onText`; a run counter drops whatever arrives for a recording already cancelled.
import { el } from "../dom";
import { t } from "../i18n";
import { icon } from "../island/icons";
import type { VoiceBackend } from "./types";

export type Voice = "off" | "listening" | "transcribing";
/** Bars in the waveform: the last levels, newest on the right. */
const WAVE_BARS = 32;
/** Bars beside the words heard so far. */
const WAVE_BARS_HEARD = 10;

export interface VoiceInputDeps {
  backend: () => VoiceBackend | undefined;
  /** A voice model is chosen and downloaded: the mic shows. */
  ready: () => boolean;
  /** The draft, hidden while the wave shows. */
  input: HTMLElement;
  /** Opens the conversation before the mic does, so the recording belongs to it. */
  restore: () => Promise<unknown>;
  generation: () => number | undefined;
  onText: (text: string) => void;
  onError: (message: string) => void;
  /** The input shows again: measure it, repaint Send, focus it. */
  onDone: () => void;
  /** After each paint (Zeca's empty-state perch follows the wave). */
  painted: () => void;
  changed: () => void;
}

export class VoiceInput {
  state: Voice = "off";
  private run = 0;
  /** The mic opening, for a stop that comes before it is open. */
  private starting: Promise<void> | null = null;
  private levels: number[] = Array(WAVE_BARS).fill(0);
  /** What the user has said so far, decoded while they speak (only with a GPU); dimmed, and never
   *  the input's text: only the final transcription goes there. */
  private partial = "";
  readonly mic = el("button", { class: "mic", onclick: () => void this.toggle() });
  /** Takes the draft's place only while recording; hidden from the start. */
  readonly wave = Object.assign(el("div", { class: "wave" }), { hidden: true });

  constructor(private readonly deps: VoiceInputDeps) {}

  level(level: number): void {
    if (this.state !== "listening") return;
    this.levels = [...this.levels.slice(1), Math.max(0, Math.min(1, level))];
    this.paint();
  }

  /** The text heard so far, while listening. Late ones (the final is on its way) are dropped. */
  heard(text: string): void {
    if (this.state !== "listening" || text === this.partial) return;
    this.partial = text;
    this.paint();
  }

  /** Lab only: shows a voice state without a backend round trip. */
  show(state: Voice, levels?: number[]): void {
    this.state = state;
    if (state === "off") this.partial = "";
    if (levels) this.levels = levels.slice(-WAVE_BARS);
    this.paint();
    this.deps.changed();
  }

  /** Tap-to-talk heard the user finish: stop as the click would. Held recordings never get it. */
  silence(): void {
    if (this.state === "listening") void this.stop();
  }

  cancel(): boolean {
    if (this.state === "off") return false;
    this.run++;
    this.deps.backend()?.cancel();
    this.show("off");
    return true;
  }

  private async toggle(): Promise<void> {
    if (this.state === "off") await this.start(true);
    else if (this.state === "listening") await this.stop();
  }

  private async start(tap: boolean): Promise<void> {
    const voice = this.deps.backend();
    if (!voice) return;
    const run = ++this.run;
    this.levels = Array(WAVE_BARS).fill(0);
    this.partial = "";
    this.show("listening");
    this.starting = this.deps.restore().then(() => {
      if (run !== this.run) return;
      return voice.start(tap, this.deps.generation());
    }).catch((e) => {
      if (run !== this.run) return;
      this.show("off");
      this.deps.onError(String(e));
    });
    await this.starting;
  }

  private async stop(): Promise<void> {
    const voice = this.deps.backend();
    if (!voice) return;
    const run = this.run;
    // A key let go before the mic opened: stop once it has, or the stop finds nothing.
    await this.starting;
    if (run !== this.run || this.state !== "listening") return;
    this.show("transcribing");
    try {
      const text = (await voice.stop()).trim();
      if (run !== this.run) return;
      if (text) this.deps.onText(text);
    } catch (e) {
      if (run !== this.run) return;
      this.deps.onError(String(e));
    }
    if (run !== this.run) return;
    this.show("off");
    // Measured once the input shows again: hidden while transcribing, it would measure 0.
    this.deps.onDone();
  }

  paint(): void {
    const { mic, wave, state } = this;
    const on = state !== "off";
    mic.hidden = !this.deps.backend() || !this.deps.ready();
    mic.classList.toggle("on", state === "listening");
    // Only when the state changes: this runs on every mic level (each 50 ms), and a button whose
    // icon is replaced between press and release never gets the click.
    const glyph = state === "listening" ? "stop" : "mic";
    if (mic.dataset.glyph !== glyph) {
      mic.dataset.glyph = glyph;
      mic.replaceChildren(glyph === "stop" ? icon("stop", 12, 2.4) : icon("mic", 16, 2));
    }
    mic.title = state === "listening" ? t("Stop and transcribe") : t("Speak");
    mic.setAttribute("aria-label", mic.title);
    mic.toggleAttribute("disabled", state === "transcribing");
    this.deps.input.hidden = on;
    wave.hidden = !on;
    wave.classList.toggle("busy", state === "transcribing");
    wave.classList.toggle("heard", !!this.partial);
    // With words to show, a short waveform leaves them the room.
    const levels = this.partial ? this.levels.slice(-WAVE_BARS_HEARD) : this.levels;
    wave.replaceChildren(
      ...levels.map((l) => {
        const bar = el("span");
        bar.style.height = `${Math.round(8 + l * 92)}%`;
        return bar;
      }),
      // The partial stays, dimmed, until the final text replaces it; its end shows, where the
      // words are coming in.
      this.partial
        ? el("em", { class: "partial" }, el("span", { text: this.partial }))
        : el("em", { text: state === "transcribing" ? t("Transcribing…") : t("Listening…") }),
    );
    this.deps.painted();
  }
}
