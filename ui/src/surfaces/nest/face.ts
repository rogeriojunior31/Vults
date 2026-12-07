// A bird's idle frame, cropped to its own pixels (the layers' boxes carry empty margins) and blown
// up by a whole number into a square canvas: every roster face, Zeca's too, fills its box the same.
import { el } from "../../dom";
import { drawFrame, frameAt, type SpriteSet } from "../../character/sprites";

const SCRATCH = 160;
/** Zeca's resting width, in cells: the size every face is zoomed for. */
const BIRD = 22;

export function faceCanvas(set: SpriteSet, size = 48, className = "agent-preview-face"): HTMLCanvasElement {
  const scratch = document.createElement("canvas"); scratch.width = scratch.height = SCRATCH;
  const frame = frameAt(set.clips.idle, 0);
  drawFrame(scratch.getContext("2d")!, set, frame, SCRATCH / 4 - frame.dx, SCRATCH / 4 - frame.dy, 1);
  const read = scratch.getContext("2d");
  const canvas = el("canvas", { class: className });
  // A canvas whose pixels cannot be read (a check's stand-in DOM) stays blank but sized.
  if (typeof read?.getImageData !== "function") { canvas.width = canvas.height = size * 2; canvas.setAttribute("aria-hidden", "true"); return canvas; }
  const ink = read.getImageData(0, 0, SCRATCH, SCRATCH).data;
  let left = SCRATCH, top = SCRATCH, right = -1, bottom = -1;
  for (let y = 0; y < SCRATCH; y++) for (let x = 0; x < SCRATCH; x++) {
    if (!ink[(y * SCRATCH + x) * 4 + 3]) continue;
    left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
  }
  // Twice the box it is shown in: room for a whole-number scale of 2 on a 30-pixel bird.
  const px = size * 2;
  canvas.width = canvas.height = px;
  canvas.setAttribute("aria-hidden", "true");
  if (right < 0) return canvas;
  const w = right - left + 1, h = bottom - top + 1;
  // A bird's zoom for every face: a taller figure (a Warrior) stands taller, it is not shrunk to the
  // bird's box; only one that would not fit at all is.
  const scale = Math.max(1, Math.min(Math.floor((px * 0.84) / BIRD), Math.floor(px / Math.max(w, h))));
  const ctx = canvas.getContext("2d")!; ctx.imageSmoothingEnabled = false;
  ctx.drawImage(scratch, left, top, w, h, Math.floor((px - w * scale) / 2), Math.floor((px - h * scale) / 2), w * scale, h * scale);
  return canvas;
}
