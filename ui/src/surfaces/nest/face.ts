// A figure's face for a small square tile: drawn as the island draws it, at a bird's zoom, then
// cropped to the head and what fits under it. A canvas the page shrinks or stretches is
// resampled and its pixels smear, so this one is drawn at the size it is shown.
import { el } from "../../dom";
import { FrameCache, frameAt, type Frame, type SpriteSet } from "../../character/sprites";
import { pixelRatio } from "../../pixel-ratio";
import { STAGE_ROOM } from "../../island/scene-layouts";

/** Cells across a tile at its zoom: a head with its shoulders. 40 and 48 px tiles both get 2x. */
const BIRD = 20;
/** Cells around the figure on the scratch canvas: a raised wing or a weapon stays on it. */
const ROOM = 24;

export function faceCanvas(figure: SpriteSet, size = 48, className = "agent-preview-face", clip = "idle"): HTMLCanvasElement {
  return faceRig(figure, size, className, clip).canvas;
}

/** The tile and a way to draw any frame into the crop its `clip`'s first frame set. */
function faceRig(figure: SpriteSet, size: number, className: string, clip: string): { canvas: HTMLCanvasElement; draw: (frame: Frame) => void } {
  const canvas = el("canvas", { class: className });
  canvas.setAttribute("aria-hidden", "true");
  // One canvas pixel per screen pixel, the CSS box pinned to `size`.
  const px = size * pixelRatio();
  canvas.width = canvas.height = px;
  canvas.style.width = canvas.style.height = `${size}px`;
  // One zoom for a bird and a character alike, so neither reads larger than the other: the
  // island's own drawing (a character from its fine sheet only where the island would use it).
  const scale = Math.max(1, Math.floor(px / BIRD));
  const frame = frameAt(figure.clips[clip] ?? figure.clips.idle, 0);
  const span = (figure.perch ?? 20) + ROOM * 2;
  const scratch = document.createElement("canvas");
  scratch.width = scratch.height = span * scale;
  const read = scratch.getContext("2d");
  const none = { canvas, draw: () => {} };
  if (!read) return none;
  const cache = new FrameCache(figure);
  cache.draw(read, frame, ROOM - frame.dx, ROOM - frame.dy, scale, false, undefined, STAGE_ROOM);
  // A canvas whose pixels cannot be read (a check's stand-in DOM) stays blank but sized.
  if (typeof read.getImageData !== "function") return none;
  const S = scratch.width;
  const ink = read.getImageData(0, 0, S, S).data;
  const at = (x: number, y: number) => ink[(y * S + x) * 4 + 3] !== 0;
  let left = S, top = S, right = -1, bottom = -1;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (!at(x, y)) continue;
    left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
  }
  if (right < 0) return none;
  // The head always shows whole, with a cell of air above it and in front; what does not fit is
  // cut from the body and the tail. A bird's head is the top of its front columns; a
  // character's, its upper rows, centred on their ink, where the head outweighs a thin shaft.
  const air = scale, w = right - left + 1, h = bottom - top + 1;
  const drawn = !!figure.fine;
  let headTop = S, headFront = -1, sum = 0, n = 0;
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
    if (!at(x, y) || (drawn ? y >= top + 9 * scale : x < right - 7 * scale || y > top + 12 * scale)) continue;
    headTop = Math.min(headTop, y); headFront = Math.max(headFront, x); sum += x; n++;
  }
  let sx = !n ? left + Math.floor((w - px) / 2) : drawn ? Math.round(sum / n - px / 2) : headFront + 1 + air - px;
  // A figure narrower than the tile is centred whole instead.
  if (w + 2 * air <= px) sx = left - Math.floor((px - w) / 2);
  // A figure that fits the tile whole stands in its middle.
  const sy = h + 2 * air <= px ? top - Math.floor((px - h) / 2) : (n ? headTop : top) - air;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(scratch, sx, sy, px, px, 0, 0, px, px);
  // Later frames keep this crop: the face stays put while the bird moves inside it.
  const draw = (next: Frame) => {
    read.clearRect(0, 0, S, S);
    cache.draw(read, next, ROOM - next.dx, ROOM - next.dy, scale, false, undefined, STAGE_ROOM);
    ctx.clearRect(0, 0, px, px);
    ctx.drawImage(scratch, sx, sy, px, px, 0, 0, px, px);
  };
  return { canvas, draw };
}

/** What a live face plays: a clip that loops, or none for its still first idle frame. */
export type FaceMotion = () => string | null;
interface LiveFace { canvas: HTMLCanvasElement; set: SpriteSet; draw: (f: Frame) => void; motion: FaceMotion; hoverAt: number | null; since: number; playing: string | null; shown?: Frame; born: number; placed?: boolean }
const faces = new Set<LiveFace>();
let faceTimer = 0;
const faceStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.body.classList.contains("still");

function faceTick(): void {
  if (document.hidden) return;
  const now = performance.now();
  for (const f of faces) {
    if (!f.canvas.isConnected) {
      // Built and never placed within a minute, or placed and gone: it stops.
      if (f.placed || now - f.born > 60_000) faces.delete(f);
      continue;
    }
    f.placed = true;
    const wanted = f.hoverAt !== null && f.set.clips.hello ? "hello" : f.motion();
    if (wanted !== f.playing) { f.playing = wanted; f.since = now; }
    const clip = wanted ? f.set.clips[wanted] : undefined;
    const frame = clip ? frameAt(clip, now - (wanted === "hello" ? f.hoverAt! : f.since)) : frameAt(f.set.clips.idle, 0);
    if (frame !== f.shown) { f.shown = frame; f.draw(frame); }
  }
  if (!faces.size) { window.clearInterval(faceTimer); faceTimer = 0; }
}

/**
 * A face that moves: it greets while `host` is hovered and plays what `motion` names (a thought
 * while its bird works). Cropped on the idle pose, so a clip never shifts the head. Still under
 * reduced motion.
 */
export function liveFace(figure: SpriteSet, size: number, className: string, motion: FaceMotion, host?: HTMLElement): HTMLCanvasElement {
  const rig = faceRig(figure, size, className, "idle");
  if (faceStill()) return rig.canvas;
  const face: LiveFace = { ...rig, set: figure, motion, hoverAt: null, since: performance.now(), playing: null, born: performance.now() };
  faces.add(face);
  if (!faceTimer) faceTimer = window.setInterval(faceTick, 60);
  host?.addEventListener("pointerenter", () => { face.hoverAt = performance.now(); });
  host?.addEventListener("pointerleave", () => { face.hoverAt = null; });
  return rig.canvas;
}
