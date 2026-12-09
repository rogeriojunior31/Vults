// Pure, deterministic-clock Zeca reactions controller (gaze lag, natural/double blinks, hover hearts, click annoyed/dizzy).
import type { Clip, Grid, SpriteSet } from "./sprites";

export type GazeDirection = "left" | "center" | "right";
export type BirdLook = "left" | "right" | "front" | null;
export type ReactionKind = "annoyed" | "dizzy";
export type ReactionPose = ReactionKind | "preen";
export type ReactionEmote = "heart" | "dizzy";

export const GAZE_LAG_MS = 140;
export const BLINK_DURATION_MS = 95;
export const DOUBLE_BLINK_OPEN_MS = 90;
export const DOUBLE_BLINK_CHANCE = 0.22;
export const HOVER_HEART_MS = 1_900;
export const HEART_DURATION_MS = 1_600;
export const HEART_COOLDOWN_MS = 6_000;
export const CLICK_WINDOW_MS = 1_700;
export const ANNOYED_MS = 900;
export const DIZZY_MS = 1_800;

const BLINK_MIN_MS = 2_400;
const BLINK_SPAN_MS = 2_600;

export interface ZecaReactionsOptions {
  now?: () => number;
  random?: () => number;
  reducedMotion?: () => boolean;
  blinkMinMs?: number;
  blinkSpanMs?: number;
}

export interface ZecaReactionState {
  gaze: GazeDirection | null;
  birdLook: BirdLook;
  eyeOffset: -1 | 0 | 1;
  blinking: boolean;
  emote: ReactionEmote | null;
  pose: ReactionPose | null;
  reaction: ReactionKind | null;
  triggeredPose: ReactionPose | null;
}

export interface ZecaSceneLike {
  canvas: HTMLElement;
  zecaPerched(): boolean;
  zecaBox(): { x: number; y: number; w: number; h: number } | null;
  setZecaPointer(dir: GazeDirection | null, hovering?: boolean): void;
  clickZeca(): ReactionKind | null;
}

/** Pixel-art reaction parts using zeca.json's palette keys (r: coral-red, 9: pink, 7: gold, *: bright yellow). */
export const REACTION_PARTS: Record<string, Grid> = {
  "emote_heart_0": [
    ".rr.rr.",
    "r9rrrrr",
    "rrrrrrr",
    ".rrrrr.",
    "..rrr..",
    "...r...",
  ],
  "emote_heart_1": [
    ".9r.rr.",
    "9rrrrrr",
    "rrrrrrr",
    ".rrrrr.",
    "..rrr..",
    "...r...",
  ],
  "emote_dizzy_0": [
    ".7...*.",
    "..7.*..",
    "*..7..*",
    "..*..7.",
  ],
  "emote_dizzy_1": [
    "..*..7.",
    ".*...7.",
    ".7.*..*",
    "*....7.",
  ],
};

export const REACTION_EMOTES: Record<ReactionEmote, Clip> = {
  heart: {
    loop: true,
    frames: [
      { ms: 380, dx: 0, dy: 0, layers: [["emote_heart_0", 0, 0]] },
      { ms: 320, dx: 0, dy: -1, layers: [["emote_heart_1", 0, 0]] },
    ],
  },
  dizzy: {
    loop: true,
    frames: [
      { ms: 180, dx: 0, dy: 0, layers: [["emote_dizzy_0", 0, 0]] },
      { ms: 180, dx: 0, dy: 0, layers: [["emote_dizzy_1", 0, 0]] },
    ],
  },
};

/** Ensures reaction pixel parts are registered on `set` and returns the clip for `name`. */
export function reactionEmoteClip(set: SpriteSet, name: string): Clip | undefined {
  if (name !== "heart" && name !== "dizzy") return undefined;
  for (const [part, grid] of Object.entries(REACTION_PARTS)) {
    if (!set.parts[part]) set.parts[part] = grid;
  }
  return REACTION_EMOTES[name];
}

const CALM_STATE: ZecaReactionState = {
  gaze: null,
  birdLook: null,
  eyeOffset: 0,
  blinking: false,
  emote: null,
  pose: null,
  reaction: null,
  triggeredPose: null,
};

export class ZecaReactions {
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly reducedMotion: () => boolean;
  private readonly blinkMinMs: number;
  private readonly blinkSpanMs: number;

  private activeGaze: GazeDirection | null = null;
  private pendingGaze: GazeDirection | null = null;
  private gazeApplyAt: number | null = null;

  private nextBlinkAt: number | null = null;
  private blinkWindows: Array<[start: number, end: number]> = [];

  private hovering = false;
  private hoverSince: number | null = null;
  private lastHeartAt = -Infinity;
  private heartUntil = -Infinity;

  private clicks: number[] = [];
  private activeReaction: ReactionKind | null = null;
  private reactionUntil = -Infinity;
  private pendingPose: ReactionPose | null = null;

  constructor(options: ZecaReactionsOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.random = options.random ?? Math.random;
    this.reducedMotion = options.reducedMotion ?? (() => false);
    this.blinkMinMs = options.blinkMinMs ?? BLINK_MIN_MS;
    this.blinkSpanMs = options.blinkSpanMs ?? BLINK_SPAN_MS;
  }

  private nextBlinkDelay(): number {
    return this.blinkMinMs + Math.round(this.random() * this.blinkSpanMs);
  }

  setPointer(dir: GazeDirection | null, now = this.now()): void {
    if (this.reducedMotion()) {
      this.reset();
      return;
    }
    if (dir === this.pendingGaze) return;
    this.pendingGaze = dir;
    this.gazeApplyAt = now + GAZE_LAG_MS;
  }

  setHovering(hovering: boolean, now = this.now()): void {
    if (this.reducedMotion()) {
      this.hovering = false;
      this.hoverSince = null;
      return;
    }
    if (hovering && !this.hovering) {
      this.hovering = true;
      this.hoverSince = now;
    } else if (!hovering && this.hovering) {
      this.hovering = false;
      this.hoverSince = null;
    }
  }

  onClick(now = this.now()): ReactionKind | null {
    if (this.reducedMotion()) {
      this.reset();
      return null;
    }
    this.clicks = this.clicks.filter((t) => now - t < CLICK_WINDOW_MS);
    this.clicks.push(now);
    this.heartUntil = -Infinity;
    this.lastHeartAt = now;
    if (this.hovering) this.hoverSince = now;
    if (this.clicks.length >= 3) {
      this.clicks = [];
      this.activeReaction = "dizzy";
      this.reactionUntil = now + DIZZY_MS;
      this.pendingPose = "dizzy";
      return "dizzy";
    }
    this.activeReaction = "annoyed";
    this.reactionUntil = now + ANNOYED_MS;
    this.pendingPose = "annoyed";
    return "annoyed";
  }

  step(now = this.now()): ZecaReactionState {
    if (this.reducedMotion()) {
      this.reset();
      return CALM_STATE;
    }

    if (this.gazeApplyAt !== null && now >= this.gazeApplyAt) {
      this.activeGaze = this.pendingGaze;
      this.gazeApplyAt = null;
    }

    let blinkAt = this.nextBlinkAt ?? now + this.nextBlinkDelay();
    while (now >= blinkAt) {
      // Snap stale idle schedule forward when returning from an inactive surface.
      const start = now - blinkAt > 1_000 ? now : blinkAt;
      const firstEnd = start + BLINK_DURATION_MS;
      const windows: Array<[number, number]> = [[start, firstEnd]];
      if (this.random() < DOUBLE_BLINK_CHANCE) {
        const secondStart = firstEnd + DOUBLE_BLINK_OPEN_MS;
        const secondEnd = secondStart + BLINK_DURATION_MS;
        windows.push([secondStart, secondEnd]);
        blinkAt = secondEnd + this.nextBlinkDelay();
      } else {
        blinkAt = firstEnd + this.nextBlinkDelay();
      }
      this.blinkWindows = windows;
    }
    this.nextBlinkAt = blinkAt;
    this.blinkWindows = this.blinkWindows.filter(([, end]) => end > now);
    const blinking = this.blinkWindows.some(([start, end]) => now >= start && now < end);

    if (this.activeReaction && now >= this.reactionUntil) {
      this.activeReaction = null;
      this.reactionUntil = -Infinity;
    }

    if (
      this.hovering &&
      this.hoverSince !== null &&
      !this.activeReaction &&
      now - this.hoverSince >= HOVER_HEART_MS &&
      now - this.lastHeartAt >= HEART_COOLDOWN_MS
    ) {
      this.lastHeartAt = now;
      this.heartUntil = now + HEART_DURATION_MS;
      this.hoverSince = now;
      this.pendingPose = "preen";
    }

    const heartActive = now < this.heartUntil && !this.activeReaction;
    const triggeredPose = this.pendingPose;
    this.pendingPose = null;

    const emote: ReactionEmote | null =
      this.activeReaction === "dizzy" ? "dizzy" : heartActive ? "heart" : null;
    const pose: ReactionPose | null = this.activeReaction ?? (heartActive ? "preen" : null);
    const birdLook: BirdLook = this.activeGaze === "center" ? "front" : this.activeGaze;
    const eyeOffset: -1 | 0 | 1 =
      this.activeGaze === "left" ? -1 : this.activeGaze === "right" ? 1 : 0;

    return {
      gaze: this.activeGaze,
      birdLook,
      eyeOffset,
      blinking,
      emote,
      pose,
      reaction: this.activeReaction,
      triggeredPose,
    };
  }

  nextChange(now = this.now()): number {
    if (this.reducedMotion()) return Infinity;
    let next = Infinity;
    if (this.gazeApplyAt !== null) next = Math.min(next, Math.max(0, this.gazeApplyAt - now));
    if (this.nextBlinkAt !== null) next = Math.min(next, Math.max(0, this.nextBlinkAt - now));
    for (const [start, end] of this.blinkWindows) {
      if (start > now) next = Math.min(next, start - now);
      if (end > now) next = Math.min(next, end - now);
    }
    if (this.hovering && this.hoverSince !== null && !this.activeReaction) {
      const readyAt = Math.max(this.hoverSince + HOVER_HEART_MS, this.lastHeartAt + HEART_COOLDOWN_MS);
      next = Math.min(next, Math.max(0, readyAt - now));
    }
    if (this.heartUntil > now) next = Math.min(next, this.heartUntil - now);
    if (this.reactionUntil > now) next = Math.min(next, this.reactionUntil - now);
    return next;
  }

  reset(): void {
    this.activeGaze = null;
    this.pendingGaze = null;
    this.gazeApplyAt = null;
    this.nextBlinkAt = null;
    this.blinkWindows = [];
    this.hovering = false;
    this.hoverSince = null;
    this.heartUntil = -Infinity;
    this.clicks = [];
    this.activeReaction = null;
    this.reactionUntil = -Infinity;
    this.pendingPose = null;
  }
}

/** Computes Zeca's pointer direction (`left` / `center` / `right`) and hit state relative to `zecaBox()`. */
export function zecaPointerAt(
  scene: Pick<ZecaSceneLike, "canvas" | "zecaBox">,
  clientX: number,
  clientY: number,
): { dir: GazeDirection; side: "left" | "right"; over: boolean } | null {
  const box = scene.zecaBox();
  if (!box || !scene.canvas.isConnected) return null;
  const rect = scene.canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return { dir: "center", side: "right", over: true };
  const scale = rect.width / (scene.canvas.offsetWidth || rect.width);
  const x = (clientX - rect.left) / scale;
  const y = (clientY - rect.top) / scale;
  const over = x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
  const side: "left" | "right" = x < box.x + box.w * 0.4 ? "left" : "right";
  return { dir: over ? "center" : side, side, over };
}

/** Wires non-blocking pointer tracking and click reactions onto a Zeca portrait surface. */
export function wireZecaPortrait(
  scene: ZecaSceneLike,
  canvasTarget: HTMLElement,
  buttonTarget?: HTMLElement,
  onReaction?: (kind: ReactionKind) => void,
): void {
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === "touch" || !scene.zecaPerched()) return;
    const hit = zecaPointerAt(scene, e.clientX, e.clientY);
    if (hit) scene.setZecaPointer(hit.dir, hit.over);
  };
  const onLeave = () => scene.setZecaPointer(null, false);

  canvasTarget.addEventListener("pointermove", onMove);
  canvasTarget.addEventListener("pointerleave", onLeave);
  if (buttonTarget && buttonTarget !== canvasTarget) {
    buttonTarget.addEventListener("pointermove", onMove);
    buttonTarget.addEventListener("pointerleave", onLeave);
  }
  const onClick = (e: MouseEvent) => {
    const node = e.target as Element | null;
    // The portrait's own button holds the canvas: a click there still reaches Zeca; another
    // control's click never does.
    const control = node?.closest?.("button, input, textarea, select, [contenteditable]");
    if ((control && control !== buttonTarget) || !scene.zecaPerched()) return;
    // Beside him the click stays the button's (its own greeting); on him it is his reaction.
    const hit = zecaPointerAt(scene, e.clientX, e.clientY);
    if (hit && !hit.over) return;
    const kind = scene.clickZeca();
    if (!kind) return;
    onReaction?.(kind);
    if (control) e.stopPropagation();
  };
  canvasTarget.addEventListener("click", onClick);
  // A canvas with headroom lets clicks through: the button holding it gets them.
  if (buttonTarget && canvasTarget.style?.pointerEvents === "none") buttonTarget.addEventListener("click", onClick);
}
