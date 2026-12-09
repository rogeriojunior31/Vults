import { drawFrame, type SpriteSet } from "../character/sprites";
import { ZECA } from "../character/zeca";
import { fullSet } from "../character/casts";

/** The drop zone's border: a dashed rounded rectangle that marches. */
export function dashes(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "drop-dashes");
  svg.setAttribute("aria-hidden", "true");
  const rect = document.createElementNS(ns, "rect");
  for (const [k, v] of Object.entries({ x: "1", y: "1", rx: "16" })) rect.setAttribute(k, v);
  svg.append(rect);
  return svg;
}

/** A figure's flight frames side by side (wings up, gliding, down), drawn once per figure, for the carrying bird. */
const strips = new WeakMap<SpriteSet, string>();
export function flightStrip(figure: SpriteSet = ZECA): string {
  const cached = strips.get(figure);
  if (cached) return cached;
  const parts = ["fly_up", "glide", "fly_down"];
  const w = 37;
  const h = 17;
  const canvas = document.createElement("canvas");
  canvas.width = w * parts.length;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  parts.forEach((part, i) => drawFrame(ctx, figure, { ms: 0, dx: 0, dy: 0, layers: [[part, 0, 0]] }, i * w, 0, 1));
  const url = canvas.toDataURL();
  strips.set(figure, url);
  return url;
}

const faces = new WeakMap<SpriteSet, string>();

/** Cache the complete resting sprite, including accessories above or beside its body. */
export function faceImage(figure: SpriteSet): string {
  // A warrior's from its drawing as made, not the island's small cells.
  const set = fullSet(figure);
  const cached = faces.get(set);
  if (cached) return cached;
  const frame = set.clips.idle?.frames[0] ?? Object.values(set.clips)[0].frames[0];
  const minX = Math.min(...frame.layers.map(([, x]) => x));
  const minY = Math.min(...frame.layers.map(([, , y]) => y));
  const maxX = Math.max(...frame.layers.map(([part, x]) => x + Math.max(...set.parts[part].map((row) => row.length))));
  const maxY = Math.max(...frame.layers.map(([part, , y]) => y + set.parts[part].length));
  const canvas = document.createElement("canvas");
  canvas.width = maxX - minX;
  canvas.height = maxY - minY;
  drawFrame(canvas.getContext("2d")!, set, { ...frame, dx: 0, dy: 0 }, -minX, -minY, 1);
  const image = canvas.toDataURL();
  faces.set(set, image);
  return image;
}
