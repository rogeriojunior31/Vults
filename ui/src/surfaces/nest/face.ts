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
  // A bird's zoom for every face, a bird or a character alike. The head always shows whole, with a
  // cell of air above it and in front: what does not fit is cut from the body and the tail, never
  // the head. A bird's head is the top of its front columns; a character's, its upper rows.
  const scale = Math.max(1, Math.floor(px / BIRD));
  const sw = Math.min(w + 2, Math.floor(px / scale)), sh = Math.min(h + 2, Math.floor(px / scale));
  const ctx = canvas.getContext("2d")!; ctx.imageSmoothingEnabled = false;
  const at = (x: number, y: number) => ink[(y * SCRATCH + x) * 4 + 3] !== 0;
  const drawn = set !== figure;
  let hx0 = SCRATCH, hx1 = -1, hy0 = SCRATCH, sum = 0, n = 0;
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
    if (!at(x, y) || (drawn ? y >= top + 10 : x < right - 7 || y > top + 12)) continue;
    hx0 = Math.min(hx0, x); hx1 = Math.max(hx1, x); hy0 = Math.min(hy0, y); sum += x; n++;
  }
  let sx: number;
  if (!n) sx = left + Math.floor((w - sw) / 2);
  else if (drawn) sx = Math.round(sum / n - sw / 2); // the head's mass, a shaft beside it weighs little
  else sx = hx1 + 2 - sw; // the beak a cell from the edge, the tail cut first
  // The figure as a whole, when it is narrower than the tile, is centred instead.
  if (w + 2 <= sw) sx = left - 1 - Math.floor((sw - w - 2) / 2);
  const sy = (n ? hy0 : top) - 1;
  ctx.drawImage(scratch, sx, sy, sw, sh, Math.floor((px - sw * scale) / 2), 0, sw * scale, sh * scale);
  return canvas;
}
