// One mic state for every chat panel: a specialist's, opened after Settings said so, included.
interface VoicePanel { applyVoice(on: boolean): void }

const panels = new Set<VoicePanel>();
let ready = false;

/** A panel joins at birth and starts with the state every other panel has. */
export function joinVoice(panel: VoicePanel): boolean {
  panels.add(panel);
  return ready;
}

/** Settings' voice model came or went: every panel shows or hides its mic. */
export function setVoiceAll(on: boolean): void {
  ready = on;
  for (const panel of panels) panel.applyVoice(on);
}
