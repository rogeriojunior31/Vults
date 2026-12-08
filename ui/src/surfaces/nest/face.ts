// A bird's idle frame, cropped to its own pixels (the layers' boxes carry empty margins) and blown
// up by a whole number into a square canvas drawn at the size it is shown: a canvas the page shrinks
// or stretches is resampled, and its pixels smear. Every roster face, Zeca's too, fills its box the same.
import { el } from "../../dom";
import { drawFrame, frameAt, type SpriteSet } from "../../character/sprites";
import { pixelRatio } from "../../pixel-ratio";
import { fullSet } from "../../character/casts";

const SCRATCH = 160;
/** Zeca's resting width, in cells: the size every face is zoomed for. */
const BIRD = 22;

export function faceCanvas(figure: SpriteSet, size = 48, className = "agent-preview-face"): HTMLCanvasElement {
  // A warrior's face is cut from its drawing as made, not the island's small cells.
  const set = fullSet(figure);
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
  // One canvas pixel per screen pixel, the CSS box pinned to `size`.
  const px = size * pixelRatio();
  canvas.width = canvas.height = px;
  canvas.style.width = canvas.style.height = `${size}px`;
  canvas.setAttribute("aria-hidden", "true");
  if (right < 0) return canvas;
  const w = right - left + 1, h = bottom - top + 1;
  // A bird's zoom for every face: a taller figure is never shrunk to fit, it shows its
  // head and shoulders, the way a portrait crops; a wider one its front, where the head faces.
  const scale = Math.max(1, Math.floor(px / BIRD));
  const sw = Math.min(w, Math.floor(px / scale)), sh = Math.min(h, Math.floor(px / scale));
  const ctx = canvas.getContext("2d")!; ctx.imageSmoothingEnabled = false;
  // A bird's head is at its front; a warrior's is over its body, a weapon often beside it: the
  // crop centres on the mass of ink in its upper rows, where the head outweighs a thin shaft.
  let sx = left + w - sw;
  if (set !== figure) {
    let sum = 0, n = 0;
    for (let y = top; y < Math.min(bottom + 1, top + 12); y++) for (let x = left; x <= right; x++)
      if (ink[(y * SCRATCH + x) * 4 + 3]) { sum += x; n++; }
    if (n) sx = Math.max(left, Math.min(left + w - sw, Math.round(sum / n - sw / 2)));
  }
  ctx.drawImage(scratch, sx, top, sw, sh, Math.floor((px - sw * scale) / 2), Math.floor((px - sh * scale) / 2), sw * scale, sh * scale);
  return canvas;
}
