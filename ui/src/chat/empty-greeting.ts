// Room's empty-state Zeca perch and interactive suggested prompt rendering.
import { drawFrame, frameAt, type Frame, type SpriteSet } from "../character/sprites";
import { ZECA, perchOf } from "../character/zeca";
import { Clock } from "../clock";
import { el } from "../dom";
import { t } from "../i18n";
import { zecaSet } from "../island/flock";
import { icon } from "../island/icons";

const SCALE = 2;
const CANVAS_CELLS_W = 44;
const WIRE_CELL_Y = 36;
const CANVAS_CELLS_H = WIRE_CELL_Y + 6;
const TICK_MS = 120;
const CLICK_REACT_MS = 1400;
const HOVER_REACT_MS = 850;

export interface EmptyPerchState {
  visible: boolean;
  active: boolean;
  name: string;
  set: SpriteSet;
  clip: string;
}

export interface RoomEmptyPerch {
  element: HTMLButtonElement;
  update: (next: EmptyPerchState) => void;
  destroy: () => void;
}

function isReducedMotion(): boolean {
  if (typeof document !== "undefined" && document.body?.classList?.contains("still")) return true;
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  return false;
}

function readWireColor(): string {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") return "#3a3a40";
  const styles = getComputedStyle(document.documentElement) as CSSStyleDeclaration & { getPropertyValue?: (prop: string) => string };
  const value = typeof styles?.getPropertyValue === "function" ? styles.getPropertyValue("--wire").trim() : "";
  return value || "#3a3a40";
}

/**
 * Animated pixel-art Zeca (or active specialist) perch for Room's empty chat state.
 * Animates an inner wrapper for hover/click reactions so the button hit-box never shifts.
 */
export function createRoomEmptyPerch(onFocusComposer?: () => void): RoomEmptyPerch {
  const canvas = document.createElement("canvas");
  canvas.className = "empty-greeting-canvas";
  canvas.width = CANVAS_CELLS_W * SCALE;
  canvas.height = CANVAS_CELLS_H * SCALE;
  canvas.style.width = `${canvas.width}px`;
  canvas.style.height = `${canvas.height}px`;
  canvas.setAttribute("aria-hidden", "true");

  const inner = el("span", { class: "empty-greeting-perch-inner" }, canvas);
  const button = el("button", { class: "empty-greeting-perch" }, inner) as HTMLButtonElement;
  button.type = "button";
  button.hidden = true;

  let state: EmptyPerchState = {
    visible: false,
    active: false,
    name: "Zeca",
    set: ZECA,
    clip: "idle",
  };
  let wireColor = readWireColor();
  let lastFrame: Frame | null = null;
  let lastSet: SpriteSet | null = null;
  let lastWire = "";
  let timer: number | undefined;
  let reactionUntil = 0;
  let reactionClip: "hello" | "preen" | null = null;
  let hopTimer: number | undefined;
  let clipStart = Clock.now();
  let activeClipName = "idle";

  const currentClipName = (now: number): string => {
    if (!isReducedMotion() && reactionClip && now < reactionUntil) return reactionClip;
    return state.clip || "idle";
  };

  const paint = (force = false): void => {
    if (!state.visible) return;
    if (typeof document !== "undefined" && document.hidden) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const now = Clock.now();
    const calm = isReducedMotion();
    const nextClipName = currentClipName(now);
    if (nextClipName !== activeClipName) {
      activeClipName = nextClipName;
      clipStart = now;
    }

    const set = state.set;
    const clip = set.clips[activeClipName] ?? set.clips.idle ?? Object.values(set.clips)[0];
    if (!clip || !clip.frames.length) return;
    const frame = calm ? clip.frames[0]! : frameAt(clip, Math.max(0, now - clipStart));

    if (!force && lastFrame === frame && lastSet === set && lastWire === wireColor) return;
    lastFrame = frame;
    lastSet = set;
    lastWire = wireColor;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = wireColor;
    ctx.fillRect(4 * SCALE, WIRE_CELL_Y * SCALE, (CANVAS_CELLS_W - 8) * SCALE, SCALE);
    const birdX = Math.round((CANVAS_CELLS_W - 24) / 2);
    const birdY = WIRE_CELL_Y - perchOf(set);
    drawFrame(ctx, set, frame, birdX, birdY, SCALE);
  };

  /** Laid out at all: CSS hides the perch (display: none) where the composer's Zeca stands in. */
  let rendered = true;
  const measure = (): void => {
    rendered = typeof button.getClientRects !== "function" || button.getClientRects().length > 0;
  };
  const syncTimer = (): void => {
    const shouldRun = state.visible && state.active && rendered && !isReducedMotion() && (typeof document === "undefined" || !document.hidden);
    if (shouldRun && timer === undefined) {
      timer = window.setInterval(() => {
        // Hidden by CSS since the last frame: stop painting a canvas nobody sees.
        measure();
        if (rendered) paint(false);
        else syncTimer();
      }, TICK_MS);
    } else if (!shouldRun && timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };

  const triggerReaction = (kind: "hello" | "preen", duration: number, hop: boolean): void => {
    if (!state.visible || isReducedMotion()) return;
    const now = Clock.now();
    reactionClip = kind;
    reactionUntil = now + duration;
    clipStart = now;
    activeClipName = kind;
    if (hop) {
      inner.classList.remove("hopping");
      void inner.offsetWidth;
      inner.classList.add("hopping");
      window.clearTimeout(hopTimer);
      hopTimer = window.setTimeout(() => inner.classList.remove("hopping"), 320);
    }
    paint(true);
  };

  button.addEventListener("pointerenter", () => {
    if (state.clip === "idle" && !(reactionClip === "hello" && Clock.now() < reactionUntil)) {
      triggerReaction("preen", HOVER_REACT_MS, false);
    }
  });

  button.addEventListener("click", () => {
    triggerReaction("hello", CLICK_REACT_MS, true);
    onFocusComposer?.();
  });

  const onThemeChange = () => {
    wireColor = readWireColor();
    paint(true);
  };
  const onVisibilityChange = () => {
    syncTimer();
    if (typeof document !== "undefined" && !document.hidden) paint(false);
  };
  const motionQuery = typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  const onMotionChange = () => {
    syncTimer();
    paint(true);
  };

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("themechange", onThemeChange);
    document.addEventListener("visibilitychange", onVisibilityChange);
  }
  motionQuery?.addEventListener?.("change", onMotionChange);
  // Shown or hidden by a media query, its box appears or goes to zero: the timer follows.
  const layout = typeof ResizeObserver === "function"
    ? new ResizeObserver(() => {
        const was = rendered;
        measure();
        syncTimer();
        if (rendered && !was) paint(true);
      })
    : null;
  layout?.observe(button);

  const update = (next: EmptyPerchState): void => {
    const setChanged = next.set !== state.set;
    const becameVisible = next.visible && !state.visible;
    const clipChanged = next.clip !== state.clip;
    state = next;
    button.hidden = !next.visible;
    const label = t("Greet {name}", { name: next.name });
    button.setAttribute("aria-label", label);
    button.title = label;
    if (clipChanged && next.clip !== "idle") {
      reactionClip = null;
      reactionUntil = 0;
    }
    if (next.visible) measure();
    syncTimer();
    if (next.visible && (becameVisible || setChanged || clipChanged)) paint(true);
  };

  const destroy = (): void => {
    window.clearInterval(timer);
    timer = undefined;
    window.clearTimeout(hopTimer);
    hopTimer = undefined;
    if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
      document.removeEventListener("themechange", onThemeChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    }
    motionQuery?.removeEventListener?.("change", onMotionChange);
    layout?.disconnect();
  };

  return { element: button, update, destroy };
}

/** Resolves the sprite set for Room's empty greeting: active specialist or companion Zeca. */
export function resolveGreetingSet(specialist: SpriteSet | null): SpriteSet {
  return specialist ?? zecaSet();
}

/** Populates a Room suggested-prompt pill with its text label and trailing arrow icon. */
export function renderSuggestionContent(button: HTMLButtonElement, text: string, withArrow: boolean): void {
  if (!withArrow) {
    button.textContent = text;
    return;
  }
  const existingLabel = button.querySelector<HTMLElement>(".suggestion-label");
  if (existingLabel && button.children.length === 2 && button.lastElementChild?.tagName?.toLowerCase() === "svg") {
    if (existingLabel.textContent !== text) existingLabel.textContent = text;
    return;
  }
  button.replaceChildren(el("span", { class: "suggestion-label", text }), icon("arrowRight", 13, 2));
}
