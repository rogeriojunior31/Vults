// Pixel transforms that turn Zeca's rig into another species: recolors, patches, a longer neck, a
// taller body, a bigger wingspan. Every transform keeps the anchors in step (head socket, band,
// feet), so all of Zeca's clips keep working on the new bird.
import type { Clip, Frame, Grid, Layer, SpriteSet } from "../sprites";

/** A species' sprite set while it is built, with where its feet sit. */
export interface Rig extends SpriteSet {
  /** Rows from the body's top-left down to the wire. */
  perch: number;
  /** Extra rows of the tall body (big vultures), if it has one. */
  tall?: number;
}

export const FLIGHT = ["fly_fold", "fly_up", "glide", "fly_down"];
export const BODIES = ["body", "body_puff", "body_lean"];
/** The spread-wing pose and its settled twin (the approval clip breathes between them). */
export const SUNNING = ["sunning", "sunning_low"];

const partW = (g: Grid): number =>
  Math.max(0, ...g.map((r) => r.length));

export const recolor = (
  g: Grid,
  map: Record<string, string>,
  from = 0,
  to = Infinity,
): Grid =>
  g.map((r, i) =>
    i < from || i >= to ? r : [...r].map((c) => map[c] ?? c).join(""),
  );

export function patch(g: Grid, pts: [number, number][], ch: string): Grid {
  const a = g.map((r) => [...r]);
  for (const [x, y] of pts) {
    if (!a[y]) continue;
    while (a[y].length <= x) a[y].push(".");
    a[y][x] = ch;
  }
  return a.map((r) => r.join(""));
}

/** Lifts each wing column by its distance from the body, so a front-view glide reads as a V. */
function dihedral(
  g: Grid,
  slopeL: number,
  slopeR: number,
  core = 6,
): Grid {
  const h = g.length,
    w = partW(g),
    cx = Math.floor(w / 2);
  const out = Array.from({ length: h }, () => Array<string>(w).fill("."));
  for (let x = 0; x < w; x++) {
    const d = x - cx,
      far = Math.abs(d) - core;
    const k = far <= 0 ? 0 : Math.round(far * (d < 0 ? slopeL : slopeR));
    for (let y = 0; y < h; y++) {
      const c = g[y][x] ?? ".";
      if (c === ".") continue;
      const ny = y - k;
      if (ny >= 0 && ny < h) out[ny][x] = c;
    }
  }
  return out.map((r) => r.join(""));
}

export function vParts(set: Rig, slope: number, roll: number): void {
  set.parts.glide_v = dihedral(set.parts.glide, slope, slope);
  set.parts.glide_vl = dihedral(set.parts.glide, slope + roll, slope - roll);
  set.parts.glide_vr = dihedral(set.parts.glide, slope - roll, slope + roll);
}

// ---- frames ----
interface PerchOpts {
  dx?: number;
  dy?: number;
  body?: string;
  legs?: string;
  more?: Layer[];
}
/** A perched frame with the head at (x, y), in the body's cells (Zeca's head rests at 14, 1). */
export const perch = (
  head: string,
  x: number,
  y: number,
  ms: number,
  o: PerchOpts = {},
): Frame => ({
  dx: o.dx ?? 0,
  dy: o.dy ?? 0,
  ms,
  layers: [
    [o.body ?? "body", 0, 0],
    [o.legs ?? "legs", 9, 17],
    ["band", 13, 5],
    [head, x, y],
    ...(o.more ?? []),
  ],
});
export const fly = (part: string, ms: number, dy = 0): Frame => ({
  dx: 0,
  dy,
  ms,
  layers: [[part, 0, 0]],
});
/** A flight frame inside a perched clip: shifted so the wings centre over the body. */
export const air = (part: string, ms: number, dy: number, dx = -6): Frame => ({
  dx,
  dy,
  ms,
  layers: [[part, 0, 0]],
});
/** The spread-wing pose facing you, as in the approval clip (zeca.py's `sun`): the head at (x, y),
 *  at you (8, 0), to its right (10, 1) or back over its shoulder (3, 1). */
export const sun = (
  head: string,
  x: number,
  y: number,
  ms: number,
  dy = 0,
): Frame => ({
  dx: 0,
  dy,
  ms,
  layers: [
    ["sunning", -12, 3],
    ["band", 11, 6],
    [head, x, y],
    ["legs_front", 10, 18],
  ],
});
export const slow = (clip: Clip, k: number): Clip => ({
  ...clip,
  frames: clip.frames.map((f) => ({ ...f, ms: Math.round(f.ms * k) })),
});

/** Flaps, then one long glide: the bigger the bird, the fewer the beats. */
export const soar = (flaps: number, glide: number): Clip => ({
  loop: true,
  frames: [...Array(flaps)]
    .flatMap(() => [
      fly("fly_fold", 100),
      fly("fly_up", 110),
      fly("fly_down", 170, -1),
      fly("glide", 90),
    ])
    .concat([fly("glide", glide)]),
});
/** Cathartes: a beat or two, then a long V-winged glide rocking side to side. */
export function teeterFly(k: number): Clip {
  return {
    loop: true,
    frames: [
      fly("fly_fold", 85),
      fly("fly_up", 95),
      fly("fly_down", 160, -1),
      fly("glide_v", 420),
      fly("glide_vl", 300 * k),
      fly("glide_v", 180 * k),
      fly("glide_vr", 300 * k),
      fly("glide_v", 260 * k),
      fly("glide_vl", 280 * k),
      fly("glide_v", 180 * k),
      fly("glide_vr", 280 * k),
      fly("glide_v", 500 * k),
    ],
  };
}

// ---- size: grow or shrink the rig along seams ----
// Seams cross the body where it is only fill, spread over a few rows so the feather streaks stay
// diagonal. Every layer past a seam moves with it.
function spread(n: number, k: number): number[] {
  const out = Array<number>(k).fill(Math.trunc(n / k));
  for (let i = 0; i < Math.abs(n % k); i++) out[i] += Math.sign(n);
  return out;
}
function grow<T>(
  a: T[],
  seams: number[],
  counts: number[],
  copyOf: (t: T) => T,
): T[] {
  const out = [...a];
  seams
    .map((s, i) => [s, counts[i]])
    .sort((p, q) => q[0] - p[0])
    .forEach(([s, n]) => {
      // The copies are plain fill: a copied streak would draw a stripe across the new space.
      const copy = copyOf(out[s]);
      if (n > 0) out.splice(s, 0, ...Array<T>(n).fill(copy));
      else if (n < 0) out.splice(s, -n);
    });
  return out;
}
const growRows = (g: Grid, seams: number[], counts: number[]): Grid =>
  grow(g, seams, counts, (r) => r.replace(/[sd]/g, "b"));
/** Grows (or shrinks) each [from, to) column range by n columns spread evenly across it, so a
 *  wing keeps its shape (wrist, curve, fingers) at any span; one copied column drew a flat bar. */
function stretchCols(g: Grid, ranges: [from: number, to: number, n: number][]): Grid {
  const w = partW(g);
  const at = new Map<number, number>();
  for (const [from, to, n] of ranges) {
    const len = to - from;
    for (let i = 0; i < Math.abs(n); i++) {
      const x = from + Math.floor(((i + 0.5) * len) / Math.abs(n));
      at.set(x, (at.get(x) ?? 0) + Math.sign(n));
    }
  }
  return g.map((r) => {
    const cells = [...r.padEnd(w, ".")];
    const out: string[] = [];
    cells.forEach((c, x) => {
      const k = at.get(x) ?? 0;
      if (k < 0) return;
      out.push(c);
      // Copies are plain fill: a copied streak would draw a stripe.
      for (let i = 0; i < k; i++) out.push(c === "s" || c === "d" ? "b" : c);
    });
    return out.join("");
  });
}
function growCols(g: Grid, seams: number[], counts: number[]): Grid {
  const w = partW(g);
  return g.map((r) =>
    grow([...r.padEnd(w, ".")], seams, counts, (c) =>
      c === "s" || c === "d" ? "b" : c,
    ).join(""),
  );
}
const shiftBy = (v: number, seams: number[], counts: number[]) =>
  seams.reduce((acc, s, i) => acc + (v > s ? counts[i] : 0), 0);
const ROWS = [7, 10, 13],
  COLS = [5, 8];

export interface Size {
  rows?: number;
  cols?: number;
  span?: number;
  sun?: number;
}

export function resize(
  set: Rig,
  { rows = 0, cols = 0, span = 0, sun = 0 }: Size = {},
): void {
  const rc = spread(rows, 3),
    cc = spread(cols, 2);
  for (const n of BODIES)
    set.parts[n] = growCols(growRows(set.parts[n], ROWS, rc), COLS, cc);
  const wr = Math.round(rows / 2),
    wc = Math.round(cols / 2);
  set.parts.wing_up = growCols(
    growRows(set.parts.wing_up, [6], [wr]),
    [6],
    [wc],
  );
  // The extra span spreads over the arm and hand, the finger tips left as drawn.
  for (const n of FLIGHT) {
    const w = partW(set.parts[n]);
    set.parts[n] = stretchCols(set.parts[n], [
      [2, 15, span],
      [w - 15, w - 2, span],
    ]);
  }
  for (const n of SUNNING) {
    const sw = partW(set.parts[n]);
    set.parts[n] = stretchCols(set.parts[n], [
      [1, 12, sun],
      [sw - 12, sw - 1, sun],
    ]);
  }
  for (const clip of Object.values(set.clips))
    for (const f of clip.frames) {
      const names = f.layers.map((l) => l[0]);
      if (names.some((p) => p.startsWith("sunning")))
        f.layers = f.layers.map(([p, x, y]): Layer => [
          p,
          p.startsWith("sunning") ? x : x + sun,
          y,
        ]);
      else if (names.some((p) => p.startsWith("body"))) {
        f.layers = f.layers.map(([p, x, y]): Layer =>
          p.startsWith("body")
            ? [p, x, y]
            : p === "wing_up"
              ? [p, x, y - wr]
              : [p, x + shiftBy(x, COLS, cc), y + shiftBy(y, ROWS, rc)],
        );
      }
    }
  set.perch = 20 + rows + (set.tall ?? 0);
}

/** Real measurements to rig deltas: the wingspan follows the real average (37 cells = 150 cm); big
 *  vultures are tall and slim, so length goes mostly into height. */
export function sizeFrom(len: [number, number], span: [number, number]): Size {
  const L = (len[0] + len[1]) / 2,
    S = (span[0] + span[1]) / 2;
  const sp = Math.round((Math.round((37 * S) / 150) - 37) / 2);
  return {
    rows: Math.round((L - 65) * 0.14),
    cols: Math.round((L - 65) * 0.04),
    span: sp,
    sun: Math.round(sp * 0.6),
  };
}

// ---- heads ----
const heads = (set: Rig) =>
  Object.keys(set.parts).filter((n) => n.startsWith("head"));

/** Cathartes: a smaller bare head (the crown row drops), a longer tail, silver along the trailing
 *  edge of the wing. The greater yellow-headed keeps its inner primaries dark. */
export function cathartes(
  set: Rig,
  { tail = 1, darkInner = false } = {},
): void {
  for (const n of heads(set)) {
    const g = [...set.parts[n]],
      i = g.findIndex((r) => /[^.]/.test(r));
    if (i < 0 || !/^[.h]+$/.test(g[i])) continue;
    g[i] = ".".repeat(g[i].length);
    if (g[i + 1]) g[i + 1] = g[i + 1].replace(/H/g, "h");
    set.parts[n] = g;
  }
  const tails = tail >= 2 ? [".KBK", "KK"] : tail === 1 ? [".KK"] : [];
  for (const n of BODIES) set.parts[n] = [...set.parts[n], ...tails];
  for (const n of FLIGHT) {
    const g = set.parts[n],
      cx = Math.floor(partW(g) / 2);
    set.parts[n] = g.map((r) =>
      [...r]
        .map((c, x) =>
          c === "s" && (!darkInner || Math.abs(x - cx) > 9) ? "v" : c,
        )
        .join(""),
    );
  }
}

/** The pixel above each eye (Zeca's brow, or skin) becomes forehead ('f'), blinking or not. */
export function forehead(set: Rig): void {
  for (const n of heads(set)) {
    if (n.includes(":")) continue;
    const g = set.parts[n],
      pts: [number, number][] = [];
    g.forEach((r, y) =>
      [...r].forEach((c, x) => {
        if ((c === "E" || c === "e") && y > 0 && "hHy".includes(g[y - 1][x]))
          pts.push([x, y - 1]);
      }),
    );
    set.parts[n] = patch(g, pts, "f");
    if (set.parts[n + ":blink"])
      set.parts[n + ":blink"] = patch(set.parts[n + ":blink"], pts, "f");
  }
}

/** King vulture: the orange caruncle ('o') on top of the bill, where the bill starts. */
export function caruncle(name: string, g: Grid): Grid {
  if (name.startsWith("head_up"))
    return patch(
      g,
      [
        [6, 1],
        [6, 2],
      ],
      "o",
    );
  if (name.startsWith("head_front"))
    return patch(
      g,
      [
        [3, 3],
        [4, 3],
      ],
      "o",
    );
  const by = g.findIndex((r) => r.includes("P"));
  if (by < 0) return g;
  const bx = g[by].indexOf("P");
  return patch(
    g,
    [
      [bx, by],
      [bx, by - 1],
    ],
    "o",
  );
}

/** Condor: a fleshy comb ('c') over the crown. Heads gain a row on top, so head layers move up one. */
export function comb(set: Rig): void {
  for (const n of heads(set)) {
    const g = set.parts[n],
      w = partW(g),
      crown = g.findIndex((r) => r.includes("h"));
    const out = [".".repeat(w), ...g.map((r) => r.padEnd(w, "."))];
    const hs = [...g[crown]].flatMap((c, x) => (c === "h" ? [x] : []));
    const mid = Math.floor(hs.length / 2);
    out[crown] = patch(
      [out[crown]],
      hs
        .slice(Math.max(0, mid - 1), mid + 1)
        .map((x): [number, number] => [x, 0]),
      "c",
    )[0];
    set.parts[n] = out;
  }
  for (const clip of Object.values(set.clips))
    for (const f of clip.frames)
      f.layers = f.layers.map(([p, x, y]): Layer => [
        p,
        x,
        p.startsWith("head") ? y - 1 : y,
      ]);
}

/** A longer bill: each row ending in a bill tip grows one pixel forward. */
export function longBill(set: Rig, ch: string): void {
  for (const n of heads(set)) {
    if (n.startsWith("head_back") || n.startsWith("head_front")) continue;
    set.parts[n] = set.parts[n].map((r) => {
      const i = r.search(/[^.][.]*$/);
      return i >= 6 && r[i] === "p"
        ? r.slice(0, i) + ch + "p" + r.slice(i + 2)
        : r;
    });
  }
}

/** Something hanging under the bill base: a beard of bristles, or fleshy lappets. */
export function under(set: Rig, ch: string, n = 2): void {
  for (const name of heads(set)) {
    const g = set.parts[name].map((r) => [...r]);
    let low = -1;
    g.forEach((r, y) => {
      if (r.includes("P")) low = y;
    });
    if (low < 0) continue;
    let xs = g[low].flatMap((c, x) => (c === "P" ? [x] : []));
    // Looking down, the bill base is one cell over the gape: the gape takes the strand.
    if (xs.length < n && g[low][xs[0] - 1] === "R") xs = [xs[0] - 1, ...xs];
    xs = xs.slice(0, n);
    for (const [k, x] of xs.entries())
      for (let d = 1; d <= (k === 0 ? 2 : 1); d++) {
        while (g.length <= low + d) g.push([]);
        const row = g[low + d];
        while (row.length <= x) row.push(".");
        if (row[x] === ".") row[x] = ch;
      }
    set.parts[name] = g.map((r) => r.join(""));
  }
}

/** Copies of every head with the bare skin flushed red ('Q'): dominance, courtship, agitation. */
export function redHeads(set: Rig, color: string): void {
  set.palette.Q = color;
  for (const n of heads(set)) {
    const [base, blink] = n.split(":");
    set.parts[`${base}R${blink ? ":" + blink : ""}`] = recolor(set.parts[n], {
      H: "Q",
    });
  }
}

/** The big vultures (a perch of 26 rows or more) whose head grows a size, see `bigHead`. */
const headGrows = (set: Rig): boolean => set.perch >= 26;

// A grown head copies a row and a column of skin: a copied eye, brow, nostril, forehead or comb
// pixel would draw a bar across it.
const plainSkin = (c: string): string =>
  "Eeyw".includes(c) ? "H" : c === "N" ? "P" : c === "c" || c === "f" ? "h" : c;

function insertRow(g: Grid, at: number): Grid {
  const w = partW(g),
    a = g.map((r) => r.padEnd(w, "."));
  return [...a.slice(0, at + 1), [...a[at]].map(plainSkin).join(""), ...a.slice(at + 1)];
}

function insertCol(g: Grid, at: number): Grid {
  const w = partW(g);
  return g.map((r) => {
    const p = r.padEnd(w, ".");
    return p.slice(0, at + 1) + plainSkin(p[at]) + p.slice(at + 1);
  });
}

/** The eye: the first pupil or iris in reading order. */
const eyeAt = (g: Grid): [number, number] | undefined => {
  for (let y = 0; y < g.length; y++) {
    const x = g[y].search(/[Ee]/);
    if (x >= 0) return [x, y];
  }
  return undefined;
};

/**
 * The brow ridge ('y'): the skin over the eye a shade darker, on every head that shows the eye
 * from the side. It goes on after the species has drawn its skin, so only bare skin (h, H) takes
 * it; a forehead, a crest or a red head keeps its own color. Zeca's heads draw it; the species'
 * heads lose it in speciesSet() and get it back here.
 */
export function brow(set: Rig): void {
  for (const n of heads(set)) {
    if (n.includes(":") || n.startsWith("head_front") || n.startsWith("head_back")) continue;
    const g = set.parts[n],
      pts: [number, number][] = [];
    g.forEach((r, y) =>
      [...r].forEach((c, x) => {
        if ((c === "E" || c === "e") && y > 0 && "hH".includes(g[y - 1][x])) pts.push([x, y - 1]);
      }),
    );
    for (const k of [n, n + ":blink"]) if (set.parts[k]) set.parts[k] = patch(set.parts[k], pts, "y");
  }
}

/**
 * The face toward you, after the species has drawn its skin: one eye at each edge on a row of
 * plain skin, under a brow ridge, or under the forehead's feathers on a species that has them.
 */
export function frontFace(set: Rig): void {
  for (const n of heads(set)) {
    if (!n.startsWith("head_front") || n.includes(":")) continue;
    const at = eyeAt(set.parts[n]);
    if (!at) continue;
    const ey = at[1];
    const fix = (g: Grid, shut: boolean): Grid => {
      const w = partW(g),
        a = g.map((r) => [...r.padEnd(w, ".")]);
      const L = 1,
        R = a[ey].length - 2;
      for (let x = L; x <= R; x++) a[ey][x] = "H";
      a[ey][L] = a[ey][R] = shut ? "w" : "E";
      const brow = a[ey - 1],
        feathered = brow.includes("f");
      for (let x = L; x <= R; x++) if (brow[x] === "f") brow[x] = "h";
      brow[L] = brow[R] = feathered ? "f" : "y";
      return a.map((r) => r.join(""));
    };
    set.parts[n] = fix(set.parts[n], false);
    if (set.parts[`${n}:blink`]) set.parts[`${n}:blink`] = fix(set.parts[`${n}:blink`], true);
  }
}

/**
 * A bigger bird has a bigger head: Zeca's head on a condor's body read as a small bird's. The
 * skull gains a row under the eye (a deeper bill and cheek) and a column behind the eye in
 * profile, or a cheek column on each side facing you; it grows up and back, so the bill tip and
 * the neck stay where they were.
 */
export function bigHead(set: Rig): void {
  if (!headGrows(set)) return;
  const orig = Object.fromEntries(heads(set).map((n) => [n, set.parts[n]]));
  for (const n of heads(set)) {
    // A blink grows where its open-eyed pose does.
    const ref = orig[n.split(":")[0]] ?? orig[n];
    const [ex, ey] = eyeAt(ref) ?? [Math.floor(partW(ref) / 2), 2];
    let g = insertRow(orig[n], Math.min(ey + 1, ref.length - 2));
    if (n.startsWith("head_front")) g = insertCol(insertCol(g, partW(g) - 3), 1);
    else g = insertCol(g, Math.max(1, ex - 2));
    set.parts[n] = g;
  }
  // Every head grew a row on top and a column on its left: its layer moves up and left one.
  for (const clip of Object.values(set.clips))
    for (const f of clip.frames)
      f.layers = f.layers.map(([p, x, y]): Layer => (p in orig ? [p, x - 1, y - 1] : [p, x, y]));
}

export const recolorHeads = (
  set: Rig,
  prefix: string,
  map: Record<string, string>,
): void => {
  for (const n of Object.keys(set.parts))
    if (n.startsWith(prefix)) set.parts[n] = recolor(set.parts[n], map);
};

// ---- bodies ----
/** Where a collar of feathers sits on the body, around the neck socket. */
export const RUFF: [number, number][] = [
  [11, 3],
  [12, 3],
  [12, 4],
  [13, 4],
  [13, 5],
  [12, 5],
  [14, 5],
  [13, 6],
  [14, 6],
  [15, 6],
  [14, 7],
  [15, 7],
];

/** The front of the bird (breast, thighs): the last n fill pixels of each row in [from, to]. */
/** A slimmer back: `cols` cells taken out of the back, just inside the outline and the lit ring,
 *  in every body row above `below`; the neck, the chest and the tail stay where they are. */
export function slim(set: Rig, cols = 1, below = 16): void {
  for (const p of BODIES)
    set.parts[p] = set.parts[p].map((r, y) => {
      if (y >= below) return r;
      const a = r.search(/[^.]/);
      if (a < 0 || r.length - a < 8) return r;
      return ".".repeat(cols) + r.slice(0, a + 2) + r.slice(a + 2 + cols);
    });
}

export function chest(
  set: Rig,
  from: number,
  to: number,
  n: number,
  ch: string,
): void {
  for (const p of BODIES)
    set.parts[p] = set.parts[p].map((r, y) => {
      if (y < from || y > to) return r;
      const a = [...r];
      for (let x = a.length - 1, k = n; x >= 0 && k > 0; x--)
        if (a[x] === "b" || a[x] === "s") {
          a[x] = ch;
          k--;
        }
      return a.join("");
    });
}

export function rect(
  set: Rig,
  parts: string[],
  [x0, x1, y0, y1]: [number, number, number, number],
  map: Record<string, string>,
): void {
  for (const p of parts)
    set.parts[p] = set.parts[p].map((r, y) =>
      y < y0 || y > y1
        ? r
        : [...r].map((c, x) => (x < x0 || x > x1 ? c : (map[c] ?? c))).join(""),
    );
}

/** A scaly mantle: fill pixels on a diagonal lattice become pale feather edges. */
export function scales(set: Rig): void {
  for (const p of BODIES)
    set.parts[p] = set.parts[p].map((r, y) =>
      [...r]
        .map((c, x) => (c === "b" && (x + 2 * y) % 4 === 0 ? "s" : c))
        .join(""),
    );
}

export function tailRows(set: Rig, rows: Grid): void {
  for (const p of BODIES) set.parts[p] = [...set.parts[p], ...rows];
}

/** Recolors the flight frames between `from` and `to` columns away from the body. */
export function flightInner(
  set: Rig,
  from: number,
  to: number,
  map: Record<string, string>,
): void {
  for (const n of FLIGHT) {
    const g = set.parts[n],
      cx = Math.floor(partW(g) / 2);
    set.parts[n] = g.map((r) =>
      [...r]
        .map((c, x) => {
          const d = Math.abs(x - cx);
          return d >= from && d <= to ? (map[c] ?? c) : c;
        })
        .join(""),
    );
  }
}

// ---- flight plumage ----
/** Each wing column of a flight part, with its distance from the middle; the body's columns are
 *  left out. */
function wingCols(
  g: Grid,
  fn: (a: string[][], x: number, d: number) => void,
): Grid {
  const w = partW(g),
    c0 = Math.floor((w - 6) / 2),
    cx = Math.floor(w / 2);
  const a = g.map((r) => [...r.padEnd(w, ".")]);
  for (let x = 0; x < w; x++) if (x < c0 || x >= c0 + 6) fn(a, x, Math.abs(x - cx));
  return a.map((r) => r.join(""));
}
const FEATHER = "bBsdiWvuxq";

/** The flight feathers along the wing's back edge: the lowest feather cells of each wing column
 *  between `from` and `to` columns from the middle become `ch`. A `depth` under 1 is a share of
 *  the column, so the band keeps its proportion whatever the wing's depth. */
export function trailingEdge(
  set: Rig,
  depth: number,
  ch: string,
  from = 0,
  to = Infinity,
): void {
  for (const n of FLIGHT)
    set.parts[n] = wingCols(set.parts[n], (a, x, d) => {
      if (d < from || d > to) return;
      const ys = a.flatMap((r, y) => (FEATHER.includes(r[x]) ? [y] : []));
      const k = depth < 1 ? Math.max(1, Math.round(ys.length * depth)) : depth;
      for (const y of ys.slice(-k)) a[y][x] = ch;
    });
}

/** The flight body in one color, below the neck (the bearded vulture's orange underparts). */
export function flightBody(set: Rig, ch: string): void {
  for (const n of FLIGHT) {
    const g = set.parts[n],
      c0 = Math.floor((partW(g) - 7) / 2),
      neckRow = g.findIndex((r) => r.includes("w"));
    if (neckRow < 0) continue;
    set.parts[n] = g.map((r, y) =>
      y <= neckRow
        ? r
        : [...r]
            .map((c, x) => (x >= c0 && x < c0 + 7 && "bBsi".includes(c) ? ch : c))
            .join(""),
    );
  }
}

/** A tail seen from below, centred under the flight body: its first row over the body's last. */
export function flightTail(set: Rig, rows: Grid): void {
  for (const n of FLIGHT) {
    const g = [...set.parts[n]],
      w = partW(g),
      x0 = Math.floor(w / 2) - Math.floor(partW(rows) / 2);
    let y0 = g.length - 1;
    while (y0 > 0 && !/[^.]/.test(g[y0])) y0--;
    rows.forEach((r, i) => {
      const y = y0 + i;
      while (g.length <= y) g.push(".".repeat(w));
      const a = [...g[y].padEnd(w, ".")];
      [...r].forEach((c, j) => {
        if (c !== ".") a[x0 + j] = c;
      });
      g[y] = a.join("");
    });
    set.parts[n] = g;
  }
}

/** The white rump: on a perched bird it only shows at the back's edge, under the folded wing, as
 *  a strip one cell wide on the rows `from` to `to`. */
export function rump(set: Rig, ch: string, from: number, to: number): void {
  for (const p of BODIES)
    set.parts[p] = set.parts[p].map((r, y) => {
      if (y < from || y > to) return r;
      const x = [...r].findIndex((c) => c !== "." && c !== "K");
      return x < 0 ? r : r.slice(0, x) + ch + r.slice(x + 1);
    });
}

/** Summer molt: one flight feather missing on each wing, seen from below as a notch in the back
 *  edge. Copies of the flight parts named `<part>:molt`. */
export function moltParts(set: Rig): void {
  for (const n of Object.keys(set.parts).filter(
    (n) => (FLIGHT.includes(n) || n.startsWith("glide_v")) && !n.includes(":"),
  )) {
    const g = set.parts[n],
      half = Math.floor(partW(g) / 2),
      gap = Math.max(1, Math.round(half / 22));
    // An inner and an outer primary, in proportion to the wing.
    const at = [Math.round(half * 0.45), Math.round(half * 0.65)];
    set.parts[`${n}:molt`] = wingCols(g, (a, x, d) => {
      const k = at.findIndex((c) => d >= c && d < c + gap);
      if (k < 0) return;
      const ys = a.flatMap((r, y) => (r[x] !== "." ? [y] : []));
      for (const y of ys.slice(k ? -3 : -2)) a[y][x] = ".";
    });
  }
}

// A body of its own for the big vultures: tall and vertical, the shoulders (the folded wrists)
// rising behind the neck, a narrow chest, the wing tips and tail hanging low behind the legs. Same
// anchors as Zeca's body, with the legs TALL rows lower.
const TALL_ROWS: [number, number][] = [
  [7, 12],
  [5, 14],
  [4, 15],
  [3, 16],
  [3, 16],
  [2, 16],
  [2, 17],
  [2, 17],
  [2, 17],
  [2, 17],
  [3, 17],
  [3, 17],
  [3, 16],
  [3, 16],
  [3, 16],
  [4, 15],
  [4, 15],
  [4, 14],
  [4, 14],
  [4, 13],
  [3, 12],
  [2, 12],
];
const TALL_LOW: [number, number][][] = [
  [
    [2, 6],
    [8, 13],
  ],
  [
    [1, 5],
    [9, 13],
  ],
  [[1, 5]],
  [[1, 4]],
  [[1, 3]],
];
export const TALL = 7;
/** The wing fold's diagonal (x + y) on the tall body. */
const FOLD = 17;

function tallGrid(puff: boolean, lean = false): Grid {
  const spans = [
    ...TALL_ROWS.map(([a, b], y): [number, number][] => {
      const shift = lean && y < 14 ? 1 : 0;
      return [puff && y > 0 && y < 21 ? [Math.max(0, a - 1), b + 1] : [a + shift, b + shift]];
    }),
    ...TALL_LOW,
  ];
  const inside = (x: number, y: number) =>
    y >= 0 && y < spans.length && spans[y].some(([a, b]) => x >= a && x <= b);
  return spans.map((_, y) =>
    Array.from({ length: 24 }, (_, x) => {
      if (!inside(x, y)) return ".";
      if (
        !inside(x - 1, y) ||
        !inside(x + 1, y) ||
        !inside(x, y - 1) ||
        !inside(x, y + 1)
      )
        return "K";
      if (!inside(x - 2, y) || !inside(x + 2, y) || !inside(x, y - 2))
        // Light from above-left: the ring is lit along the back (the shoulders' top and the left
        // side), never toward the neck or the chest.
        return x <= 11 && y < 14 && inside(x + 2, y) ? "i" : "B";
      // The folded wing's trailing edge, a shadowed diagonal from the neck toward the tail; it
      // stays above row 16, where gyps() recolors the flight feathers cell by cell.
      const fold = FOLD + (lean && y < 14 ? 1 : 0);
      if (x + y === fold && y >= 4 && y <= 14 && x < 14 + (lean ? 1 : 0)) return "d";
      // Feather rows inside the wing panel (above the fold), diagonal like Zeca's; the belly is plain.
      return x < 14 && y > 2 && y < 19 && x + y < fold && (x - y + 40) % 5 === 0
        ? "s"
        : "b";
    }).join(""),
  );
}
export function tallBody(set: Rig): void {
  // Drawn in zeca.py (`tall_body`), with the computed body as the fallback for a set without it.
  set.parts.body = set.parts.tall_body ?? tallGrid(false);
  set.parts.body_puff = set.parts.tall_body_puff ?? tallGrid(true);
  set.parts.body_lean = set.parts.tall_body_lean ?? tallGrid(false, true);
  set.tall = TALL;
}
export function tallLegs(set: Rig): void {
  for (const clip of Object.values(set.clips))
    for (const f of clip.frames)
      if (f.layers.some(([p]) => p.startsWith("body")))
        f.layers = f.layers.map(([p, x, y]): Layer => [
          p,
          x,
          p.startsWith("legs") ? y + TALL : y,
        ]);
}

/**
 * Long necks: the head rises k rows and a neck column fills the gap, in bare skin or down, with a
 * collar where it leaves the body. Lowered heads (feeding, preening) keep their place.
 */
export function neck(
  set: Rig,
  k: number,
  edge: string,
  fill: string,
  ruff?: string,
): void {
  if (ruff)
    set.parts.ruff = [
      `.${ruff}${ruff}${ruff}.`,
      ruff.repeat(5),
      `.${ruff}${ruff}${ruff}.`,
    ];
  const at: Record<string, [number, number] | null> = {};
  for (const n of heads(set)) {
    let pos: [number, number] | null = null;
    set.parts[n].forEach((r, y) => {
      const x = [...r].findIndex((c) => c === "w" || c === "H");
      if (x >= 0) pos = [x, y];
    });
    at[n] = pos;
  }
  // Where the neck meets the body: a raised head always reaches down to it, so a stretch never
  // leaves a gap.
  const rest = set.clips.idle.frames[0].layers.find(([p]) => p === "head")!;
  const J = rest[2] + at.head![1];
  // At rest a long-necked vulture sinks its neck into the ruff; it stretches only when alert.
  for (const [name, clip] of Object.entries(set.clips))
    for (const f of clip.frames) {
      const onBody = f.layers.some(([p]) => p.startsWith("body"));
      if (!onBody && !f.layers.some(([p]) => p.startsWith("sunning"))) continue;
      const kk = ["idle", "sleep", "read", "edit", "run", "preen", "threat"].includes(
        name,
      )
        ? Math.min(1, k)
        : k;
      let raised = false;
      f.layers = f.layers.flatMap(([p, x, y]): Layer[] => {
        const pos = at[p];
        if (!p.startsWith("head") || p.startsWith("head_down") || !pos)
          return [[p, x, y]];
        const [nx, ny] = pos,
          top = y - kk + ny,
          bottom = onBody ? Math.max(top + kk, J) : top + kk,
          part = `neck_${bottom - top + 1}`;
        set.parts[part] ??= Array(bottom - top + 1).fill(edge + fill + fill);
        raised = true;
        return [
          [part, x + nx, top],
          ...(ruff ? [["ruff", x + nx - 1, bottom - 1] as Layer] : []),
          [p, x, y - kk],
        ];
      });
      // The agent's band stays on top of the collar.
      if (raised)
        f.layers = [
          ...f.layers.filter(([p]) => p !== "band"),
          ...f.layers.filter(([p]) => p === "band"),
        ];
    }
}

// ---- the spread-wing pose, at the species' size ----
// zeca.py's SUN_HALF: the body's half width per row, out from the middle line (spread_pose there
// is this pose at Zeca's size: change both together).
const SUN_HALF = [0, 0, 2, 3, 4, 5, 6, 6, 6, 6, 6, 6, 5, 5, 4, 3, 2, 0];
// Zeca's pose on the wire (zeca.py's SUN_Y, SUN_TOP, SUN_HEAD_Y and the band's row): a species'
// frames are laid out again from these.
const SUN0 = { y: 3, top: 2, headY: 1, band: 6 };

/** Where `k` copies go, evenly over [from, to): index -> copies after it. */
function evenly(k: number, from: number, to: number): Map<number, number> {
  const at = new Map<number, number>();
  for (let i = 0; i < k; i++) {
    const v = from + Math.floor(((i + 0.5) * (to - from)) / k);
    at.set(v, (at.get(v) ?? 0) + 1);
  }
  return at;
}
// Copies are plain fill: a copied streak or shadow would draw a bar.
const plainFill = (c: string): string => (c === "s" || c === "d" ? "b" : c);
const addRows = (g: Grid, k: number, from: number, to: number): Grid => {
  const at = evenly(k, from, to);
  return g.flatMap((r, y) => [r, ...Array<string>(at.get(y) ?? 0).fill([...r].map(plainFill).join(""))]);
};
const addCols = (g: Grid, k: number, from: number, to: number): Grid => {
  const at = evenly(k, from, to);
  return g.map((r) => [...r].flatMap((c, x) => [c, ...Array<string>(at.get(x) ?? 0).fill(plainFill(c))]).join(""));
};

/** The pose at scale f (1 is Zeca's): the wing grows rows and columns inside it, the body's outline
 *  is resampled, so a big bird is bigger all over, never a longer torso. */
function spreadGrid(wing: Grid, f: number): { grid: Grid; mid: number; top: number; bottom: number } {
  const w = addCols(addRows(wing, Math.round((f - 1) * 14), 3, 11), Math.round((f - 1) * 18), 2, 18);
  const W = partW(w);
  const half = w.map((_, y) => {
    const h = SUN_HALF[Math.min(SUN_HALF.length - 1, Math.round(y / f))];
    return h === 0 ? 0 : Math.max(2, Math.round(h * f));
  });
  const top = half.findIndex((h) => h > 0),
    bottom = half.length - 1 - [...half].reverse().findIndex((h) => h > 0);
  const rows = w.map((r, y) => {
    const a = [...r.padEnd(W, ".")],
      hw = half[y];
    for (let k = 0; k < hw; k++) {
      const edge = k === hw - 1 || (half[y - 1] ?? 0) <= k || (half[y + 1] ?? 0) <= k;
      const t = (y - top) / (bottom - top);
      a[W - 1 - k] = edge
        ? "K"
        : k >= hw - 2
          ? "B"
          : t > 0.78
            ? k < 1 ? "B" : "b"
            : t < 0.16
              ? (k + y) % 2 ? "i" : "b"
              : (k + 2 * y) % 5 === 0 ? "s" : "b";
    }
    return a.join("");
  });
  return { grid: rows.map((r) => r + [...r].reverse().join("")), mid: W, top, bottom };
}

/** The wings let down a little: each column sinks by its distance from the body (zeca.py's _droop). */
function droop(rows: Grid, mid: number, drop = 2): Grid {
  const w = partW(rows),
    g = [...rows.map((r) => r.padEnd(w, ".")), ...Array<string>(drop).fill(".".repeat(w))];
  const out = g.map(() => Array<string>(w).fill("."));
  const core = [mid - 6, mid + 6],
    reach = Math.max(core[0], w - core[1]);
  for (let x = 0; x < w; x++) {
    const d = x < core[0] ? core[0] - x : x >= core[1] ? x - core[1] + 1 : 0;
    const k = Math.round(drop * (Math.max(0, d) / reach) ** 1.5);
    for (let y = 0; y < g.length; y++) if (g[y][x] !== "." && y + k < g.length) out[y + k][x] = g[y][x];
  }
  return out.map((r) => r.join(""));
}

/** The Andean condor's white panel: the arm's lowest feathers, pale-edged. */
function whiteArm(g: Grid, mid: number): Grid {
  const a = g.map((r) => [...r]);
  for (let x = 0; x < a[0].length; x++) {
    const d = x < mid ? mid - 1 - x : x - mid;
    if (d < 7 || d > mid - 8) continue;
    const ys = a.flatMap((r, y) => ("bBs".includes(r[x]) ? [y] : []));
    ys.slice(-3).forEach((y, i) => (a[y][x] = i === 0 ? "v" : "W"));
  }
  return a.map((r) => r.join(""));
}

/**
 * The spread-wing pose at the species' size (`perch` its rows to the wire before the tall legs),
 * and every frame that wears it laid out again from Zeca's: the body's middle stays at x = 12, the
 * feet two rows over the wire, the band in the middle of the breast, the head over the shoulders.
 * Runs before the tall legs, the neck and resize(), which treat it like Zeca's.
 */
export function spreadPose(set: Rig, perch: number, { panel = false } = {}): void {
  const p = spreadGrid(set.parts.sunning_wing, perch / 20);
  const grid = panel ? whiteArm(p.grid, p.mid) : p.grid;
  set.parts.sunning = grid;
  set.parts.sunning_low = droop(grid, p.mid);
  const sx = 12 - p.mid,
    sy = perch - 1 - p.bottom,
    headDy = sy + p.top - 4 - SUN0.headY,
    bandX = Math.round(sx + (partW(grid) - 1) / 2 - 0.5);
  for (const clip of Object.values(set.clips))
    for (const f of clip.frames) {
      if (!f.layers.some(([n]) => n.startsWith("sunning"))) continue;
      f.layers = f.layers.map(([n, x, y]): Layer =>
        n.startsWith("sunning")
          ? [n, sx, sy + y - SUN0.y]
          : n === "band"
            ? [n, bandX, sy + p.top + 1 + y - SUN0.band]
            : n.startsWith("legs")
              ? // A bow (the frame's dy) lowers the body; the feet keep the wire.
                [n, 10, perch - 2 - f.dy]
              : n.startsWith("head")
                ? [n, x, y + headDy]
                : [n, x, y],
      );
    }
}

/**
 * The raised wing at the bird's size: resize() grows it half a row per row of body, which left the
 * big vultures with a black vulture's wing; this grows it with the bird, from the shoulder.
 */
export function wingSize(set: Rig): void {
  const g = set.parts.wing_up,
    k = set.perch - 20;
  if (!g || k <= 0) return;
  const dr = Math.round(k * 0.55),
    dc = Math.round(k * 0.7);
  set.parts.wing_up = addCols(addRows(g, dr, 2, g.length - 2), dc, 2, partW(g) - 3);
  moveLayers(set, "wing_up", -dc, -dr);
}

/** The stretch's wing at the bird's size; it hangs from the shoulder (its top right), so it grows
 *  down and back. */
export function stretchSize(set: Rig): void {
  const g = set.parts.stretch_wing,
    f = set.perch / 20;
  if (!g || f <= 1) return;
  const dr = Math.round((f - 1) * g.length),
    dc = Math.round((f - 1) * partW(g));
  set.parts.stretch_wing = addCols(addRows(g, dr, 2, g.length - 2), dc, 2, partW(g) - 2);
  moveLayers(set, "stretch_wing", -dc, 0);
}

function moveLayers(set: Rig, part: string, dx: number, dy: number): void {
  for (const clip of Object.values(set.clips))
    for (const f of clip.frames)
      f.layers = f.layers.map(([p, x, y]): Layer => (p === part ? [p, x + dx, y + dy] : [p, x, y]));
}

/**
 * Asleep with the head turned back onto the back (zeca.py's `tucked`), on any body: the sleeping
 * head sits on the body's top row, before the body, so only the crown shows; the band moves onto
 * the fluffed breast, two cells inside its outline, where a chain hangs inside the ball. A long
 * neck has nothing to show: the neck and ruff layers go.
 */
export function tuckSleep(set: Rig): void {
  set.parts.sleep_head = set.parts["head_back:blink"];
  for (const f of set.clips.sleep?.frames ?? []) {
    const body = f.layers.find(([p]) => p.startsWith("body"));
    if (!body) continue;
    const g = set.parts[body[0]],
      r0 = g.findIndex((r) => /[^.]/.test(r)),
      a = g[r0].search(/[^.]/);
    const rest = f.layers.filter(([p]) => !p.startsWith("head") && !p.startsWith("neck_") && p !== "ruff" && p !== "sleep_head");
    const band = rest.find(([p]) => p === "band");
    if (band) {
      // zeca.py laid Zeca's band a cell back from the folded body's (13, 6) to fit his breast; a
      // wider breast takes it back to there.
      const edge = Math.min(
        ...[1, 2, 3, 4, 5, 6].map((k) => body[1] + (g[band[2] - body[2] + k] ?? "").replace(/\.+$/, "").length - 1),
      );
      band[1] = Math.min(band[1] + 1, edge - 3);
    }
    f.layers = [["sleep_head", body[1] + a - 2, body[2] + r0 - 3], ...rest];
  }
}
