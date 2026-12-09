// Pixel sprites made of parts: a frame stacks parts at integer offsets. The engine knows
// nothing about vultures; the data (zeca/zeca.json) does.
import type { Shot } from "./director";

export type Grid = string[];
export type Layer = [part: string, x: number, y: number];

export interface Frame {
  ms: number;
  /** Whole-bird offset: hops, leans, shakes. */
  dx: number;
  dy: number;
  layers: Layer[];
}

export interface Clip {
  loop: boolean;
  frames: Frame[];
}

export interface SpriteSet {
  palette: Record<string, string>;
  parts: Record<string, Grid>;
  clips: Record<string, Clip>;
  /** Marks drawn over the head (a thought bubble, a bang): clips of their own. */
  emotes?: Record<string, Clip>;
  /** Rows from the body's top-left down to the wire, when not Zeca's. */
  perch?: number;
  /** The real bird's wingspan in cm (the middle of its range): the wider, the rarer its wingbeats. */
  span?: number;
  /** A figure drawn finer than these cells (a Vults Warrior): each mapped frame is drawn from it
   *  instead, at `fineScale` pixels a cell, its feet on the same wire. Its cells stay for 1x. */
  fine?: Fine;
}

export interface Fine {
  set: SpriteSet;
  frames: WeakMap<Frame, Frame>;
  /** Rows from the fine drawing's top-left down to the wire. */
  perch: number;
  /** The drawing's middle column: it stays over the cells' middle whatever size it is drawn at. */
  pivot: number;
  /** Drawn cells per coarse cell (the coarse sheet is the drawing resampled by it). */
  per: number;
}

/** Rows over the wire the Nest's stage gives a figure: the most a figure's size is set by. More
 *  room (a portrait's headroom, Quick's zoom) only keeps a hop on the canvas; it never makes a
 *  character larger beside a bird than on the stage. */
export const SIZE_ROOM = 116 / 3;

/** Rows the tallest warrior (Era II) stands over the wire as drawn. */
const TALLEST = 48;
/** Rows kept free over the tallest: its take-off's hop and a raised arm stay on the canvas. */
const HEADROOM = 4;

/** Pixels a drawn cell, for a scene of `scale` pixels a cell with `room` rows over the wire. Every
 *  figure shrinks alike (the brutes stay a third taller) to what the room holds, never past the
 *  drawing as made nor under its cells (`fine.per` drawn cells each); under a pixel a drawn cell, 0:
 *  the cells are drawn. Without a room (a list, a preview) only from 3x up, at its cells' size. */
export function fineScale(fine: Fine, scale: number, room?: number): number {
  const least = 1 / fine.per;
  if (room) room = Math.min(room, SIZE_ROOM);
  const fs = room ? scale * Math.max(least, Math.min(1, (room - HEADROOM) / TALLEST)) : scale >= 3 ? Math.floor(scale * least) : 0;
  return fs >= 1 ? fs : 0;
}

/** Where a fine frame's ink sits, in the coarse cells of its set: rows from the frame's top-left
 *  to its top (negative over it), its left and its width; null where the coarse frame is drawn. */
export function fineBox(set: SpriteSet, frame: Frame, scale: number, room?: number): { top: number; left: number; w: number } | null {
  const ff = set.fine?.frames.get(frame);
  const fine = set.fine;
  if (!ff || !fine) return null;
  const fs = fineScale(fine, scale, room);
  if (!fs) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity;
  for (const [p, lx, ly] of ff.layers) {
    const g = fine.set.parts[p] ?? [];
    minX = Math.min(minX, lx); minY = Math.min(minY, ly);
    maxX = Math.max(maxX, lx + Math.max(0, ...g.map((r) => r.length)));
  }
  const k = fs / scale;
  return { top: (set.perch ?? 20) - (fine.perch - minY) * k, left: fine.pivot / fine.per + (minX - fine.pivot) * k, w: (maxX - minX) * k };
}

export function clipLength(clip: Clip): number {
  return clip.frames.reduce((sum, f) => sum + f.ms, 0);
}

/** The frame showing `t` ms after the clip started. A one-shot clip holds its last frame. */
export function frameAt(clip: Clip, t: number): Frame {
  const total = clipLength(clip);
  let left = clip.loop ? t % total : Math.min(t, total - 1);
  for (const f of clip.frames) {
    if (left < f.ms) return f;
    left -= f.ms;
  }
  return clip.frames[clip.frames.length - 1];
}

/** Width of the widest layer, for mirroring a frame around its own box. */
export function frameWidth(set: SpriteSet, frame: Frame): number {
  return Math.max(...frame.layers.map(([p, x]) => x + Math.max(...set.parts[p].map((r) => r.length))));
}

/**
 * Draws a frame with its top-left at grid cell (x, y), each cell `scale` device pixels.
 * `flip` mirrors it (facing left); `colors` overrides palette entries (the agent's accent).
 */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  set: SpriteSet,
  frame: Frame,
  x: number,
  y: number,
  scale: number,
  flip = false,
  colors?: Record<string, string>,
): void {
  const palette = colors ? { ...set.palette, ...colors } : set.palette;
  const width = flip ? frameWidth(set, frame) : 0;
  for (const [part, lx, ly] of frame.layers) {
    const grid = set.parts[part];
    if (!grid) continue;
    for (let row = 0; row < grid.length; row++) {
      const line = grid[row];
      for (let col = 0; col < line.length; col++) {
        const color = palette[line[col]];
        if (!color || line[col] === ".") continue;
        const gx = flip ? width - 1 - (lx + col) : lx + col;
        ctx.fillStyle = color;
        ctx.fillRect((x + frame.dx + gx) * scale, (y + frame.dy + ly + row) * scale, scale, scale);
      }
    }
  }
}

/**
 * Draws a frame from a cache of ready-made bitmaps: one per frame, scale, flip and accent, so a
 * redraw is a single drawImage instead of hundreds of fillRect calls. Frames are reused objects
 * from the sprite data, which makes them good cache keys.
 */
export class FrameCache {
  private readonly cache = new WeakMap<Frame, Map<string, { canvas: HTMLCanvasElement; ox: number; oy: number }>>();

  constructor(private readonly set: SpriteSet) {}

  drawShot(ctx: CanvasRenderingContext2D, shot: Shot, scale: number, colors?: Record<string, string>, room?: number): void {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = shot.alpha ?? 1;
    // A banking bird is drawn, not rotated: whole cells, the same size as when it flies level.
    const step = Math.max(-2, Math.min(2, Math.round((shot.bank ?? 0) / 0.05)));
    const frame = step ? this.banked(shot.frame, shot.flip ? -step : step) : shot.frame;
    this.draw(ctx, frame, shot.x, shot.y, scale, shot.flip, colors, room);
    ctx.restore();
  }

  private readonly banks = new WeakMap<Frame, Map<number, Frame>>();
  private static bankId = 0;
  /** The frame banked `step` steps (clockwise when positive): composed into one part and rolled. */
  private banked(frame: Frame, step: number): Frame {
    let byStep = this.banks.get(frame);
    if (!byStep) this.banks.set(frame, (byStep = new Map()));
    let out = byStep.get(step);
    if (!out) {
      const { grid, x, y } = compose(this.set, frame);
      const r = roll(grid, step);
      const name = `~bank${FrameCache.bankId++}`;
      this.set.parts[name] = r.grid;
      out = { ...frame, layers: [[name, x + r.dx, y + r.dy]] };
      byStep.set(step, out);
    }
    return out;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    frame: Frame,
    x: number,
    y: number,
    scale: number,
    flip = false,
    colors?: Record<string, string>,
    room?: number,
  ): void {
    // A check's stand-in canvas draws rects only: the cells, one by one.
    if (typeof ctx.drawImage !== "function") return drawFrame(ctx, this.set, frame, x, y, scale, flip, colors);
    const fine = this.set.fine;
    const ff = fine?.frames.get(frame);
    const fs = fine ? fineScale(fine, scale, room) : 0;
    if (fine && ff && fs) {
      // The drawing, drawn once a pixel a cell and stretched by whole pixels (nearest, no blur):
      // its middle over the cells' middle, its feet on the same wire.
      const cache = (this.fineCache ??= new FrameCache(fine.set));
      const e = cache.entry(ff, 1, flip, colors);
      const pivot = flip ? frameWidth(fine.set, ff) - fine.pivot : fine.pivot;
      const middle = flip ? frameWidth(this.set, frame) - fine.pivot / fine.per : fine.pivot / fine.per;
      const wire = (y + frame.dy + (this.set.perch ?? 20)) * scale;
      const smooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(e.canvas, Math.round((x + frame.dx + middle) * scale + (e.ox - pivot) * fs), Math.round(wire + (e.oy - fine.perch) * fs),
        Math.round(e.canvas.width * fs), Math.round(e.canvas.height * fs));
      ctx.imageSmoothingEnabled = smooth;
      return;
    }
    const entry = this.entry(frame, scale, flip, colors);
    ctx.drawImage(entry.canvas, (x + frame.dx + entry.ox) * scale, (y + frame.dy + entry.oy) * scale);
  }

  private fineCache: FrameCache | null = null;

  private entry(frame: Frame, scale: number, flip: boolean, colors?: Record<string, string>) {
    const key = `${scale}|${flip ? 1 : 0}|${colors ? Object.values(colors).join(",") : ""}`;
    let byKey = this.cache.get(frame);
    if (!byKey) {
      byKey = new Map();
      this.cache.set(frame, byKey);
    }
    let entry = byKey.get(key);
    if (!entry) {
      entry = this.render(frame, scale, flip, colors);
      byKey.set(key, entry);
    }
    return entry;
  }

  /** The frame into its own canvas, trimmed to the cells it covers (offsets may be negative). */
  private render(frame: Frame, scale: number, flip: boolean, colors?: Record<string, string>) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [part, lx, ly] of frame.layers) {
      const grid = this.set.parts[part] ?? [];
      minX = Math.min(minX, lx);
      minY = Math.min(minY, ly);
      maxX = Math.max(maxX, lx + Math.max(0, ...grid.map((r) => r.length)));
      maxY = Math.max(maxY, ly + grid.length);
    }
    const w = flip ? frameWidth(this.set, frame) : maxX;
    const ox = flip ? Math.min(0, w - maxX) : minX;
    const width = (flip ? Math.max(w, w - minX) : maxX) - ox;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, width * scale);
    canvas.height = Math.max(1, (maxY - minY) * scale);
    const c = canvas.getContext("2d")!;
    drawFrame(c, this.set, { ...frame, dx: 0, dy: 0 }, -ox, -minY, scale, flip, colors);
    return { canvas, ox, oy: minY };
  }
}

/** A frame's layers flattened into one grid, the later ones over the earlier, with its top-left. */
function compose(set: SpriteSet, frame: Frame): { grid: Grid; x: number; y: number } {
  const cells = new Map<string, string>();
  // The box spans the layers' full widths, empty edge columns too, so the frame's width (and with
  // it a mirrored frame's position) stays what it was.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [part, lx, ly] of frame.layers) {
    const g = set.parts[part] ?? [];
    if (!g.length) continue;
    minX = Math.min(minX, lx);
    minY = Math.min(minY, ly);
    maxX = Math.max(maxX, lx + Math.max(...g.map((r) => r.length)) - 1);
    maxY = Math.max(maxY, ly + g.length - 1);
    g.forEach((r, j) =>
      [...r].forEach((c, i) => {
        if (c !== ".") cells.set(`${lx + i},${ly + j}`, c);
      }),
    );
  }
  if (!cells.size) return { grid: [], x: 0, y: 0 };
  const grid = Array.from({ length: maxY - minY + 1 }, (_, j) =>
    Array.from({ length: maxX - minX + 1 }, (_, i) => cells.get(`${minX + i},${minY + j}`) ?? ".").join(""),
  );
  return { grid, x: minX, y: minY };
}

/**
 * A flight grid banked `step` steps (-2 to 2; clockwise when positive): the wing on the high side
 * lifts and the low one drops, each column by its distance from the body, and the low wing, turned
 * away, loses a few columns. `dx`, `dy` keep the body where it was.
 */
export function roll(g: Grid, step: number): { grid: Grid; dx: number; dy: number } {
  const w = Math.max(0, ...g.map((r) => r.length)),
    cx = Math.floor(w / 2),
    core = 6;
  // Nothing outside the body to bank.
  if (cx <= core) return { grid: g, dx: 0, dy: 0 };
  const slope = 0.09 * Math.abs(step),
    lift = Math.round((cx - core) * slope);
  // Clockwise: the left wing goes up, the right one down and away.
  const lowLeft = step < 0;
  const drop = Math.round(Math.abs(step) * (cx - core) * 0.07);
  const lowCols = new Set<number>();
  for (let k = 1; k <= drop; k++) {
    const d = core + Math.round(((cx - core) * k) / (drop + 1));
    lowCols.add(lowLeft ? cx - d : cx + d);
  }
  const h = g.length + 2 * lift;
  const out = Array.from({ length: h }, () => [] as string[]);
  for (let x = 0; x < w; x++) {
    if (lowCols.has(x)) continue;
    const d = x - cx,
      far = Math.max(0, Math.abs(d) - core),
      up = (d < 0) !== lowLeft;
    const k = Math.round(far * slope) * (up ? -1 : 1);
    const col = Array<string>(h).fill(".");
    for (let y = 0; y < g.length; y++) {
      const c = g[y][x] ?? ".";
      if (c !== ".") col[y + lift + k] = c;
    }
    col.forEach((c, y) => out[y].push(c));
  }
  // The box keeps its width, so a mirrored frame keeps the body where it was.
  const pad = lowLeft ? "" : ".".repeat(drop);
  return { grid: out.map((r) => r.join("") + pad), dx: lowLeft ? drop : 0, dy: -lift };
}
