#!/usr/bin/env node
// The Vults Warriors: the source of their sprites. Each warrior is drawn from parts on one rig
// (a species head, a torso, limbs, gear), shaded in whole ramp steps with light from above and
// behind, and outlined once around the union, so every pose is the same figure moved in whole
// pixels: nothing is redrawn between frames, nothing boils. Run it after any change:
//
//     node design/mascots/warriors/warriors.mjs           # writes ui/src/character/warriors/warriors.json
//     node design/mascots/warriors/warriors.mjs --sheet   # also design/mascots/warriors/sheet.html
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = path.join(ROOT, "ui/src/character/warriors/warriors.json");

// The canvas every pose is drawn on. Frame rows are the sprite's rows: the feet stand on row 33,
// one above the wire (`perch`).
const CW = 44, CH = 36, PERCH = 34, FEET = 33;
const HX = 18, HY = 24; // the hips, at rest

// ---------------------------------------------------------------- masks

const key = (x, y) => y * CW + x;
const inside = (x, y) => x >= 0 && y >= 0 && x < CW && y < CH;
const mask = () => new Set();
function ell(cx, cy, rx, ry) {
  const m = mask();
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++)
      if (inside(x, y) && ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0001) m.add(key(x, y));
  return m;
}
function poly(pts) {
  const m = mask();
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++)
    for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) {
      const px = x + 0.5, py = y + 0.5;
      let hit = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
      }
      if (hit && inside(x, y)) m.add(key(x, y));
    }
  return m;
}
const rect = (x, y, w, h) => { const m = mask(); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (inside(x + i, y + j)) m.add(key(x + i, y + j)); return m; };
/** A line in whole px; `w` 2 stamps a 2×2 brush (a limb), 1 a single px (a blade, a string). */
function seg(x0, y0, x1, y1, w = 1) {
  const m = mask();
  [x0, y0, x1, y1] = [x0, y0, x1, y1].map(Math.round);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, x = x0, y = y0;
  for (;;) {
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) if (inside(x + i, y + j)) m.add(key(x + i, y + j));
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return m;
}
const path2 = (pts, w) => pts.slice(1).reduce((m, p, i) => union(m, seg(...pts[i], ...p, w)), mask());
const union = (...ms) => { const m = mask(); for (const s of ms) for (const k of s) m.add(k); return m; };
const minus = (a, b) => { const m = mask(); for (const k of a) if (!b.has(k)) m.add(k); return m; };
const shift = (m, dx, dy) => { const o = mask(); for (const k of m) { const x = (k % CW) + dx, y = Math.floor(k / CW) + dy; if (inside(x, y)) o.add(key(x, y)); } return o; };
/** A direction snapped to 45° steps (props under 30 px stay on the pixel diagonals). */
const DIRS = { 0: [1, 0], 45: [1, -1], 90: [0, -1], 135: [-1, -1], 180: [-1, 0], 225: [-1, 1], 270: [0, 1], 315: [1, 1] };
const along = ([x, y], deg, n) => { const [dx, dy] = DIRS[((deg % 360) + 360) % 360]; return [x + dx * n, y + dy * n]; };

// ---------------------------------------------------------------- the picture

class Pic {
  constructor() { this.c = new Array(CW * CH).fill(null); this.ids = 0; }
  at(x, y) { return inside(x, y) ? this.c[key(x, y)] : null; }
  /**
   * Paints a mass in its material's ramp: the edge facing the light (up, and the back for a big
   * mass) one step up, the edge away from it and a core band one step down. A part laid over an
   * earlier part of the same material gets a dark seam where they meet, so an arm reads on a torso.
   */
  paint(m, mat, { dim = 0, rim = true, back = false, core = true, seam = true, tone = null } = {}) {
    const id = ++this.ids;
    const has = (x, y) => m.has(key(x, y));
    const run = (x, y, dx, dy) => { let n = 0; while (has(x + dx * (n + 1), y + dy * (n + 1))) n++; return n; };
    const top = mat.length - 1;
    const out = [];
    for (const k of m) {
      const x = k % CW, y = Math.floor(k / CW);
      let t;
      if (tone !== null) t = tone;
      else {
        const up = run(x, y, 0, -1), down = run(x, y, 0, 1), left = run(x, y, -1, 0), right = run(x, y, 1, 0);
        const thick = Math.min(up + down + 1, left + right + 1);
        if (rim && up === 0) t = top;
        else if (rim && back && left === 0 && thick > 2) t = top;
        else if (down === 0 || right === 0) t = 1;
        else if (core && thick > 4 && (right < 2 || down < 2)) t = 1;
        else t = 2;
      }
      t = Math.max(0, Math.min(top, t - dim));
      if (seam && tone === null) {
        const touches = [[0, -1], [-1, 0], [1, 0], [0, 1]].some(([dx, dy]) => {
          const c = this.at(x + dx, y + dy);
          return c && c.mat === mat && c.id !== id && !has(x + dx, y + dy);
        });
        if (touches) t = Math.max(0, Math.min(t, 1) - 1);
      }
      out.push([k, { mat, t, id }]);
    }
    for (const [k, v] of out) this.c[k] = v;
    return id;
  }
  /** Flat marks in one tone: trim, a belt, an eye. */
  mark(m, mat, t) { const id = ++this.ids; for (const k of m) this.c[k] = { mat, t, id }; }
  /** A small hand-drawn grid (a head): chars map to [material, tone]. */
  stamp(rows, x0, y0, map) {
    const id = ++this.ids;
    rows.forEach((r, y) => [...r].forEach((ch, x) => {
      if (ch === "." || !map[ch] || !inside(x0 + x, y0 + y)) return;
      const [mat, t] = map[ch];
      this.c[key(x0 + x, y0 + y)] = { mat, t, id };
    }));
  }
  /** One px of ink around the union; above a mass the line takes the mass's own darkest step. */
  outline(ink) {
    const add = [];
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      if (this.at(x, y)) continue;
      const n = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([dx, dy]) => this.at(x + dx, y + dy));
      if (!n.some(Boolean)) continue;
      const below = n[0];
      add.push([key(x, y), below && !below.mat.glow && !n[1] ? { mat: below.mat, t: 0, id: 0, line: true } : { mat: ink, t: 0, id: 0 }]);
    }
    for (const [k, v] of add) this.c[k] = v;
  }
  colorAt(x, y) { const c = this.at(x, y); return c ? c.mat[c.t] : null; }
}

// ---------------------------------------------------------------- the heads

// Facing right, 12 × 9, the neck on the last rows at columns 3-5. Letters: S s k skin light to
// dark, E e the eye (pupil, iris or ring), B b h the bill (base, tip, hook), R r the crown's
// feathers, X x the species' mark (a comb, a mask, a beard, lappets).
const HEADS = {
  atratus: [
    "...ksk......",
    "..ksSSs.....",
    ".ksSSSSs....",
    ".sSSSeEsBBb.",
    ".ksSSssBBbbb",
    "..kssk...bbh",
    "...kss....h.",
    "...kss......",
    "...kss......",
  ],
  gypaetus: [
    "...sSSs.....",
    "..sSSSSs....",
    ".sSSSSSSs...",
    ".kxxxeExxBB.",
    ".sSSSsssBBbb",
    "..sSSs.xx.bh",
    "...sSs.x..h.",
    "...sSs......",
    "...sss......",
  ],
  aura: [
    "............",
    "...kss......",
    "..ksSSs.....",
    ".ksSSeEsbb..",
    ".ksSSsssbbbb",
    "..ksss...bbh",
    "...kk.....h.",
    "...ks.......",
    "...ks.......",
  ],
  papa: [
    "...xss......",
    "..xSSSs.....",
    ".xsSSSSsXX..",
    ".ksSSeEsXBb.",
    ".xsSSsssBBbb",
    "..ksss.x..bh",
    "...ks.....h.",
    "...ks.......",
    "...ks.......",
  ],
  vultur: [
    "...XXXX.....",
    "..XXxxXX....",
    ".kXssssXX...",
    ".ksSSeEsXBb.",
    ".ksSSsssBBbb",
    "..kssk...bbh",
    "...kss....h.",
    "...kss......",
    "...kss......",
  ],
  neophron: [
    ".RRRr.......",
    "RRRRRr......",
    ".rRSSSs.....",
    ".rRSSeESBB..",
    ".rrSSSSSbbbh",
    "..rRSs......",
    "..rRr.......",
    "...rR.......",
    "...rr.......",
  ],
  sarcogyps: [
    "...kss......",
    "..ksSSs.....",
    ".ksSSSSs....",
    ".sSSSeEsBBb.",
    ".ksSSssBBBbb",
    "..sSxxs..bbh",
    "...xxx....h.",
    "...xx.......",
    "...ks.......",
  ],
  gyps: [
    "...sSs......",
    "..sSSSs.....",
    ".sSSSSSs....",
    ".sSSSeEsBBb.",
    ".ksSSssBBbbb",
    "..ksss...bbh",
    "...kss....h.",
    "...kss......",
    "...kss......",
  ],
};
const blink = (rows) => rows.map((r) => r.replace("eE", "kk"));
const gape = (rows) => rows.map((r, i) => (i === 4 ? r.replace(/b(b+)$/, (_, t) => "." + t) : r));

// ---------------------------------------------------------------- the warriors

const ramp = (...c) => c; // dark → light
const glow = (...c) => Object.assign(c, { glow: true });

/** Shared steel, wood, leather and the eye: the same objects read as the same stuff on every warrior. */
const STEEL = ramp("#2b3040", "#4d5568", "#7d889c", "#c7d0de");
const WOOD = ramp("#2e1d14", "#55372a", "#7d5539", "#a77b52");
const LEATHER = ramp("#24170f", "#40291b", "#634029", "#8a5c3b");
const GOLD = ramp("#5a3a10", "#9a6a1c", "#d9a33a", "#f6d77a");
const BRONZE = ramp("#3e2412", "#7a4a1e", "#b27434", "#e0a860");

const W = {
  knight: {
    name: "Knight", species: "atratus", speciesName: "Black vulture", defaultRole: "Developer",
    ink: "#2c3448", // a dark warrior's line is lifted off the island's black, as darkRim does for a dark bird
    skin: ramp("#24232b", "#3d3c46", "#5c5a66", "#8b8996"), bill: ramp("#3a3836", "#6b675f", "#d6ceb9", "#efe9d8"), eye: ramp("#090706", "#6b3f2a"),
    body: ramp("#1d2130", "#343c52", "#58647e", "#93a2bc"), // plate
    cloth: ramp("#0f1424", "#1f2a46", "#33456e", "#5670a6"), // the tabard and cape
    trim: STEEL, legs: ramp("#1d2130", "#343c52", "#58647e", "#93a2bc"), boot: ramp("#15171f", "#272b38", "#41475a", "#6a7288"),
    cape: true, tabard: true, helm: "knight", weapon: "sword", off: "kite",
  },
  pyromancer: {
    name: "Pyromancer", species: "gypaetus", speciesName: "Bearded vulture", defaultRole: "Reviewer",
    ink: "#120c0a",
    skin: ramp("#8a6c4a", "#c9ab7c", "#efe2c4", "#fbf3df"), bill: ramp("#2a2420", "#4a423c", "#7a706a", "#a39a90"), eye: ramp("#1a0a06", "#d43a2e"),
    mark: ramp("#16130f", "#2b241c"),
    body: ramp("#3a120a", "#6e2412", "#a8401c", "#d9702e"), // robe
    cloth: ramp("#1c1411", "#33241c", "#4e382a", "#6e5240"), // the hood and mantle
    trim: GOLD, legs: ramp("#3a120a", "#6e2412", "#a8401c", "#d9702e"), boot: LEATHER,
    robe: true, hood: true, weapon: "flame-staff",
  },
  hunter: {
    name: "Hunter", species: "aura", speciesName: "Turkey vulture", defaultRole: "Researcher",
    ink: "#2a2a1c",
    skin: ramp("#5e1a14", "#9a2c22", "#cf4a36", "#ec7c60"), bill: ramp("#8a7a62", "#c8baa0", "#e9dfcc", "#fbf6ea"), eye: ramp("#1a0d08", "#6a5444"),
    body: LEATHER,
    cloth: ramp("#16200f", "#27381a", "#3f5628", "#5e7a3a"), // the hood and cloak
    trim: ramp("#3a2a18", "#6e5232", "#a07a4a", "#c9a06a"), legs: ramp("#221a12", "#3a2c20", "#56442f", "#76603f"), boot: LEATHER,
    cape: true, hood: true, weapon: "bow", quiver: true,
  },
  cleric: {
    name: "Cleric", species: "papa", speciesName: "King vulture", defaultRole: "Architect",
    ink: "#0e0a12",
    skin: ramp("#6f2a1a", "#b4462a", "#e8762f", "#f6a04a"), bill: ramp("#5a1a14", "#a83a24", "#e8582f", "#f6894e"), eye: ramp("#f6f1e6", "#d2302f"),
    mark: ramp("#6f4b91", "#f2c94c"),
    body: ramp("#26173a", "#3e2560", "#5c3a8a", "#8462b4"), // violet robe
    cloth: ramp("#8a7a60", "#b8a888", "#e2d6bc", "#f8f1e0"), // the cream stole
    trim: GOLD, legs: ramp("#26173a", "#3e2560", "#5c3a8a", "#8462b4"), boot: ramp("#3a2a18", "#6e5232", "#a07a4a", "#c9a06a"),
    robe: true, stole: true, mitre: true, weapon: "mace", lantern: true,
  },
  barbarian: {
    name: "Barbarian", species: "vultur", speciesName: "Andean condor", defaultRole: "Refactor",
    ink: "#3a2e2c",
    skin: ramp("#3a1c1c", "#6a3430", "#94504a", "#b87068"), bill: ramp("#3a3430", "#8a8478", "#d6d0c0", "#f2efe6"), eye: ramp("#1a0f0d", "#7a3a36"),
    mark: ramp("#1a0c0c", "#2e1616"),
    ruff: ramp("#8a887e", "#c9c7c0", "#e8e6de", "#ffffff"),
    body: ramp("#2a1c18", "#45302a", "#6a4a3e", "#8e6a58"), // hide and skin
    cloth: ramp("#141416", "#24242a", "#36363e", "#4e4e58"), // the black plumage kilt
    trim: LEATHER, legs: ramp("#141416", "#24242a", "#36363e", "#4e4e58"), boot: ramp("#2a1c14", "#48301f", "#6c4a30", "#8e6a46"),
    fur: true, weapon: "axe",
  },
  sorcerer: {
    name: "Sorcerer", species: "neophron", speciesName: "Egyptian vulture", defaultRole: "Analyst",
    ink: "#0a0f12",
    skin: ramp("#a8741a", "#d9a12a", "#f2c230", "#fae07a"), bill: ramp("#1e1a18", "#3a3430", "#8a8478", "#c8c0b0"), eye: ramp("#3a1a0a", "#e3a52a"),
    ruff: ramp("#9a9284", "#cfc7b6", "#efe8da", "#fffaf0"),
    body: ramp("#0e2a30", "#164a52", "#227078", "#3aa0a4"), // teal robe
    cloth: ramp("#9a9284", "#cfc7b6", "#efe8da", "#fffaf0"), // the white mantle
    trim: GOLD, legs: ramp("#0e2a30", "#164a52", "#227078", "#3aa0a4"), boot: ramp("#2a2418", "#4a3f2a", "#6e5e40", "#94805a"),
    robe: true, mantle: true, hat: true, weapon: "orb-staff",
  },
  assassin: {
    name: "Assassin", species: "sarcogyps", speciesName: "Red-headed vulture", defaultRole: "Security",
    ink: "#3a3044",
    skin: ramp("#6e1010", "#a01e1e", "#d8322e", "#f0644e"), bill: ramp("#0e0c0c", "#2a2222", "#4a3a3a", "#6e5a5a"), eye: ramp("#efe8d8", "#1a1010"),
    mark: ramp("#7a1414", "#c4282a"),
    body: ramp("#141218", "#22202a", "#34303e", "#4c4658"), // leathers
    cloth: ramp("#120f16", "#221d2a", "#383044", "#5c5270"), // the hood and cloak
    trim: ramp("#4a0e10", "#7a1418", "#b4232a", "#e04a4a"), legs: ramp("#141218", "#22202a", "#34303e", "#4c4658"), boot: ramp("#0e0c10", "#1a181e", "#2a2630", "#3e3846"),
    cape: true, hood: true, sash: true, weapon: "dagger", off: "dagger",
  },
  vanguard: {
    name: "Vanguard", species: "gyps", speciesName: "Griffon vulture", defaultRole: "DevOps",
    ink: "#120c08",
    skin: ramp("#8a8070", "#c8bfb0", "#e8e2d6", "#f8f5ee"), bill: ramp("#3a3020", "#7a6a50", "#c8b48a", "#e6d6b0"), eye: ramp("#3a2410", "#d9b060"),
    body: BRONZE, // the cuirass
    cloth: ramp("#3e0c0c", "#6e1414", "#a02020", "#d24030"), // the red cape and skirt
    trim: BRONZE, legs: ramp("#5a4630", "#8a6a48", "#b8935e", "#d3b583"), boot: LEATHER,
    cape: true, skirt: true, helm: "crest", weapon: "spear", off: "round",
  },
};

// ---------------------------------------------------------------- the poses

// Legs from the hips: [hip dx, knee, ankle] for the far leg and the near one; ankles on row 9 stand.
const LEGS = {
  stand: [[-1, [-2, 5], [-3, 9]], [1, [2, 5], [2, 9]]],
  wide: [[-1, [-3, 5], [-4, 9]], [1, [3, 5], [3, 9]]],
  runA: [[-1, [-3, 4], [-6, 7]], [1, [4, 3], [3, 8]]],
  runB: [[-1, [-1, 5], [-2, 9]], [1, [2, 4], [0, 7]]],
  runC: [[-1, [2, 3], [1, 8]], [1, [-2, 4], [-5, 7]]],
  runD: [[-1, [0, 4], [-2, 7]], [1, [1, 5], [1, 9]]],
  lunge: [[-1, [-4, 4], [-6, 9]], [1, [4, 3], [5, 9]]],
  crouch: [[-1, [-3, 3], [-3, 7]], [1, [3, 3], [2, 7]]],
  sit: [[-1, [3, -1], [5, 2]], [1, [4, -1], [6, 2]]],
  tuck: [[-1, [1, 3], [-1, 5]], [1, [3, 3], [1, 6]]],
  spread: [[-1, [-3, 4], [-5, 8]], [1, [3, 4], [4, 8]]],
};
// Arms from the shoulders: elbow and hand.
const A = (ex, ey, hx, hy) => ({ e: [ex, ey], h: [hx, hy] });
const P = (o) => ({ bob: 0, lean: 0, head: { dx: 0, dy: 0, eyes: "open", beak: "shut" }, legs: "stand", cape: 0, aim: "rest", offAim: "rest", ...o, head: { dx: 0, dy: 0, eyes: "open", beak: "shut", ...o.head } });
const POSES = {
  f0: P({ back: A(-1, 4, 0, 8), front: A(1, 4, 3, 7) }),
  f1: P({ bob: -1, back: A(-1, 4, 0, 8), front: A(1, 4, 3, 7) }),
  f2: P({ head: { eyes: "shut" }, back: A(-1, 4, 0, 8), front: A(1, 4, 3, 7) }),
  f3: P({ head: { beak: "open" }, cape: 1, back: A(-1, 4, 0, 8), front: A(1, 4, 3, 6) }),
  f4: P({ bob: 1, lean: 1, legs: "runA", cape: 2, back: A(-3, 3, -4, 6), front: A(2, 3, 5, 5), aim: "thrust" }),
  f5: P({ bob: 0, lean: 1, legs: "runB", cape: 1, back: A(-2, 4, -2, 7), front: A(2, 4, 4, 6), aim: "thrust" }),
  f6: P({ bob: 1, lean: 1, legs: "runC", cape: 2, back: A(1, 3, 3, 6), front: A(-1, 4, -2, 7), aim: "rest" }),
  f7: P({ bob: 0, lean: 1, legs: "runD", cape: 1, back: A(-1, 4, 0, 7), front: A(1, 4, 2, 7), aim: "rest" }),
  f8: P({ legs: "wide", cape: 1, head: { dy: -1 }, back: A(-2, 3, -3, 6), front: A(0, -3, -1, -6), aim: "high" }),
  f9: P({ bob: 2, lean: 2, legs: "lunge", cape: 2, head: { beak: "open" }, back: A(-3, 2, -5, 4), front: A(3, 1, 6, 1), aim: "thrust" }),
  f10: P({ bob: 2, lean: 2, legs: "lunge", cape: 1, back: A(-3, 3, -4, 6), front: A(3, 3, 5, 6), aim: "low" }),
  f11: P({ bob: 1, lean: 1, legs: "wide", back: A(-1, 4, 1, 6), front: A(2, 3, 4, 4), aim: "rest" }),
  f12: P({ bob: -1, head: { dy: -1, beak: "open" }, cape: 1, back: A(-2, -3, -3, -6), front: A(1, -3, 1, -7), aim: "up", offAim: "up" }),
  f13: P({ bob: 1, head: { dx: 1, dy: 1 }, back: A(-1, 4, 0, 8), front: A(3, 4, 5, 1), aim: "rest" }),
  f14: P({ lean: -2, head: { dx: -1, eyes: "wide", beak: "open" }, legs: "wide", cape: 2, back: A(-4, 1, -6, -1), front: A(3, 1, 5, -2), aim: "up" }),
  f15: P({ bob: 7, lean: 1, head: { dx: 1, dy: 3, eyes: "shut" }, legs: "sit", cape: 0, back: A(0, 4, 2, 6), front: A(2, 4, 4, 5), aim: "plant", offAim: "rest" }),
  glide: P({ bob: -1, legs: "spread", cape: 2, back: A(-4, 0, -7, 0), front: A(3, 0, 6, 0), aim: "thrust" }),
  fly_up: P({ bob: -1, legs: "tuck", cape: 2, back: A(-3, -3, -5, -6), front: A(2, -3, 4, -6), aim: "up", offAim: "up" }),
  fly_down: P({ bob: 0, legs: "spread", cape: 1, back: A(-3, 3, -6, 5), front: A(3, 3, 6, 5), aim: "low" }),
  fly_fold: P({ bob: 0, legs: "tuck", cape: 1, back: A(-1, 4, 0, 7), front: A(1, 4, 3, 6), aim: "rest" }),
};

// ---------------------------------------------------------------- drawing one pose

const AIM = { rest: 45, thrust: 0, high: 135, low: 315, up: 90, plant: 270 };

function drawWarrior(w, pose) {
  const pic = new Pic();
  const bx = HX + pose.lean, by = HY + pose.bob; // the torso's hips
  const legs = LEGS[pose.legs];
  const sitting = pose.legs === "sit";
  const shoulderY = by - 9;
  const backS = [bx - 3, shoulderY + 1], frontS = [bx + 1, shoulderY + 1];
  const neck = [bx + 1 + pose.head.dx, by - 10];
  const hand = (s, a) => [s[0] + a.h[0], s[1] + a.h[1]];
  const elbow = (s, a) => [s[0] + a.e[0], s[1] + a.e[1]];
  const backHand = hand(backS, pose.back), frontHand = hand(frontS, pose.front);

  // The cape hangs from the shoulders behind everything, swinging back as the body moves.
  if (w.cape) {
    const sw = pose.cape, low = sitting ? by + 1 : Math.min(FEET - 1, by + 8);
    pic.paint(poly([[bx - 4, shoulderY], [bx + 1, shoulderY], [bx - 1, by - 2], [bx - 2 - sw, low], [bx - 6 - sw * 2, low - sw], [bx - 6 - sw, by - 3]]), w.cloth, { dim: 1, back: true });
  }
  if (w.quiver) pic.paint(union(rect(bx - 5, shoulderY - 2, 2, 7), seg(bx - 5, shoulderY - 3, bx - 6, shoulderY - 5, 1)), LEATHER, { dim: 0 });

  // The far arm and what it holds, a step darker: it is in the body's shadow.
  const farArm = () => {
    if (w.off === "kite") gear.kite(pic, w, backHand, pose, 1);
    pic.paint(path2([backS, elbow(backS, pose.back), backHand], 2), w.body, { dim: 1 });
    if (w.weapon === "spear") gear.spear(pic, w, backHand, pose);
    if (w.off === "dagger") gear.dagger(pic, w, backHand, pose.offAim === "up" ? 90 : 315, 1);
    if (w.lantern) gear.lantern(pic, w, backHand);
    pic.paint(rect(backHand[0], backHand[1], 2, 2), w.boot, { dim: 1, seam: false });
  };
  farArm();

  // Legs: the far one a step darker; boots point forward.
  legs.forEach(([hdx, knee, ankle], i) => {
    const hip = [bx + hdx, by], k = [bx + knee[0], by + knee[1]], a = [bx + ankle[0], by + ankle[1]];
    const dim = i === 0 ? 1 : 0;
    if (!w.robe || sitting) pic.paint(path2([hip, k, a], 2), w.legs, { dim });
    pic.paint(union(rect(a[0] - 1, a[1] - 1, 3, 2), rect(a[0] + 2, a[1], 1, 1)), w.boot, { dim });
  });

  // The torso: a chest forward, a waist, and below it a robe, a skirt or the hips.
  const lean = pose.lean;
  const torso = poly([[bx - 4, shoulderY], [bx + 3, shoulderY], [bx + 5, shoulderY + 3], [bx + 4, by], [bx - 3, by], [bx - 4, shoulderY + 4]]);
  pic.paint(torso, w.body, { back: true });
  if (w.robe && !sitting) {
    const hemL = Math.min(...legs.map((l) => l[2][0])) - 1, hemR = Math.max(...legs.map((l) => l[2][0])) + 2;
    pic.paint(poly([[bx - 4, by - 1], [bx + 4, by - 1], [bx + hemR + 1, FEET - 1], [bx + hemL - 1, FEET - 1]]), w.body, { back: true, seam: false });
    pic.mark(seg(bx + hemL, FEET - 2, bx + hemR, FEET - 2, 1), w.trim, 2);
  } else if (w.robe && sitting) {
    pic.paint(poly([[bx - 4, by - 1], [bx + 4, by - 1], [bx + 8, by + 2], [bx - 4, by + 2]]), w.body, { back: true, seam: false });
  }
  if (w.skirt || w.tabard || w.fur) {
    const len = sitting ? 2 : 4;
    pic.paint(poly([[bx - 4, by - 1], [bx + 4, by - 1], [bx + 5, by + len], [bx - 4, by + len]]), w.cloth, { back: true });
  }
  if (w.tabard) pic.paint(poly([[bx - 1, shoulderY + 1], [bx + 3, shoulderY + 1], [bx + 4, by + 2], [bx - 1, by + 2]]), w.cloth, { seam: false });
  if (w.stole) pic.paint(union(seg(bx + 2, shoulderY, bx + 2, by + 4, 2)), w.cloth, { seam: false });
  if (w.mantle) pic.paint(poly([[bx - 5, shoulderY - 1], [bx + 4, shoulderY - 1], [bx + 5, shoulderY + 3], [bx - 5, shoulderY + 4]]), w.cloth, { back: true });
  // The belt.
  pic.mark(rect(bx - 3, by - 2, 8, 1), w.sash ? w.trim : LEATHER, w.sash ? 2 : 1);
  if (w.sash) pic.mark(seg(bx - 3, by - 1, bx - 5, by + 3, 1), w.trim, 1);
  if (w.trim === GOLD || w.trim === BRONZE) pic.mark(rect(bx, by - 2, 2, 1), w.trim, 3);

  // The ruff, the head and what covers it.
  const ruff = w.ruff ?? (w.fur ? w.ruff : null);
  const head = w.species in HEADS ? HEADS[w.species] : HEADS.gyps;
  let rows = pose.head.eyes === "shut" ? blink(head) : head;
  if (pose.head.beak === "open") rows = gape(rows);
  const hx = neck[0] - 4, hy = neck[1] - 8 + pose.head.dy;
  const map = { S: [w.skin, 2], s: [w.skin, 1], k: [w.skin, 0], E: [w.eye, 0], e: [w.eye, 1], B: [w.bill, 1], b: [w.bill, 2], h: [w.bill, 0],
    R: [w.ruff ?? w.cloth, 3], r: [w.ruff ?? w.cloth, 1], q: [w.ruff ?? w.cloth, 0], X: [w.mark ?? w.skin, 1], x: [w.mark ?? w.skin, 0] };
  pic.stamp(rows, hx, hy, map);
  if (pose.head.eyes === "wide") pic.mark(rect(hx + 5, hy + 2, 2, 1), w.skin, 3);
  if (ruff) pic.paint(ell(neck[0] - 1, neck[1] + 1, 4, 1.6), ruff, {});
  else pic.paint(ell(neck[0] - 1, neck[1] + 1, 3.5, 1.4), w.cloth, {});
  headgear(pic, w, hx, hy);

  // The near arm and its weapon, over everything.
  const weaponFirst = pose.aim === "high" || pose.aim === "up";
  const nearWeapon = () => {
    if (w.weapon === "sword") gear.sword(pic, w, frontHand, AIM[pose.aim]);
    if (w.weapon === "flame-staff") gear.staff(pic, w, frontHand, pose, "flame");
    if (w.weapon === "orb-staff") gear.staff(pic, w, frontHand, pose, "orb");
    if (w.weapon === "bow") gear.bow(pic, w, frontHand, pose);
    if (w.weapon === "mace") gear.mace(pic, w, frontHand, AIM[pose.aim]);
    if (w.weapon === "axe") gear.axe(pic, w, frontHand, AIM[pose.aim]);
    if (w.weapon === "dagger") gear.dagger(pic, w, frontHand, AIM[pose.aim], 0);
  };
  if (weaponFirst) nearWeapon();
  pic.paint(path2([frontS, elbow(frontS, pose.front), frontHand], 2), w.mantle ? w.cloth : w.body, {});
  if (!weaponFirst) nearWeapon();
  pic.paint(rect(frontHand[0], frontHand[1], 2, 2), w.boot, { seam: false });
  if (w.off === "round") gear.round(pic, w, [bx + 4, shoulderY + 5], pose);

  pic.outline([w.ink]);
  return pic;
}

function headgear(pic, w, hx, hy) {
  if (w.helm) {
    // An open helm: the crown and the nape covered, the eye and the bill free.
    pic.paint(poly([[hx + 1, hy + 6], [hx + 1, hy + 1], [hx + 3, hy - 1], [hx + 7, hy - 1], [hx + 9, hy + 1], [hx + 9, hy + 3], [hx + 4, hy + 3], [hx + 4, hy + 6]]), w.trim, { back: true });
    pic.mark(rect(hx + 5, hy + 2, 4, 1), w.trim, 0);
    if (w.helm === "knight") pic.paint(poly([[hx + 2, hy - 1], [hx + 4, hy - 3], [hx + 6, hy - 3], [hx + 7, hy - 1]]), w.cloth, {});
    else pic.paint(poly([[hx - 2, hy + 2], [hx, hy - 3], [hx + 7, hy - 3], [hx + 8, hy - 1], [hx + 2, hy - 1]]), w.cloth, {});
  }
  if (w.hood) pic.paint(poly([[hx, hy + 9], [hx, hy + 2], [hx + 2, hy - 1], [hx + 6, hy - 1], [hx + 8, hy + 1], [hx + 8, hy + 2], [hx + 5, hy + 2], [hx + 4, hy + 3], [hx + 4, hy + 9]]), w.cloth, { back: true });
  if (w.mitre) {
    pic.paint(poly([[hx + 2, hy + 1], [hx + 3, hy - 4], [hx + 5, hy - 5], [hx + 7, hy - 4], [hx + 7, hy + 1]]), w.cloth, {});
    pic.mark(union(rect(hx + 2, hy, 5, 1), seg(hx + 5, hy - 4, hx + 5, hy - 1, 1)), GOLD, 2);
  }
  if (w.hat) {
    pic.paint(union(poly([[hx + 2, hy + 1], [hx + 3, hy - 4], [hx + 1, hy - 7], [hx + 6, hy - 3], [hx + 7, hy + 1]]), rect(hx, hy + 1, 10, 1)), w.body, {});
    pic.mark(rect(hx + 2, hy, 5, 1), GOLD, 2);
  }
}

// ---------------------------------------------------------------- gear

const gear = {
  sword(pic, w, [x, y], deg) {
    const tip = along([x, y], deg, 8);
    pic.paint(seg(...along([x, y], deg, 2), ...tip, 1), STEEL, { tone: 3 });
    const g = along([x, y], deg, 1), perp = (deg + 90) % 360;
    pic.paint(seg(...along(g, perp, 1), ...along(g, perp + 180, 1), 1), GOLD, { tone: 2 });
  },
  dagger(pic, w, [x, y], deg, dim) {
    pic.paint(seg(...along([x, y], deg, 1), ...along([x, y], deg, 4), 1), STEEL, { tone: 3 - dim });
  },
  mace(pic, w, [x, y], deg) {
    const end = along([x, y], deg, 5);
    pic.paint(seg(...along([x, y], deg + 180, 1), ...end, 1), WOOD, { tone: 2 });
    pic.paint(ell(...along(end, deg, 1), 1.5, 1.5), GOLD, {});
  },
  axe(pic, w, [x, y], deg) {
    const end = along([x, y], deg, 7);
    pic.paint(seg(...along([x, y], deg + 180, 3), ...end, 1), WOOD, { tone: 2 });
    const perp = deg + 90;
    const a = along(end, perp, 1), b = along(along(end, perp + 180, 3), deg + 180, 2), c = along(end, perp + 180, 3);
    pic.paint(poly([[...a].map((v) => v + 0.5), [...along(end, deg + 180, 2)].map((v) => v + 0.5), [...b].map((v) => v + 0.5), [...c].map((v) => v + 0.5)]), STEEL, {});
    pic.paint(seg(...end, ...along(end, perp + 180, 3), 1), STEEL, {});
  },
  staff(pic, w, [x0, y], pose, top) {
    const x = x0 + 2;
    // Held upright beside the body; it tilts with the arm but stays a vertical pole.
    // Upright it rises over the head; pointed, it is held shorter. Its top never leaves the frame.
    const lean = pose.aim === "thrust" ? 45 : 90;
    const reach = Math.min(lean === 90 ? 15 : 9, y - 4);
    const head = along([x, y], lean, reach), foot = along([x, y], lean + 180, pose.legs === "sit" ? 3 : lean === 90 ? 8 : 4);
    pic.paint(seg(...foot, ...head, 1), WOOD, { tone: 2 });
    const [hx, hy] = along(head, lean, 1);
    if (top === "orb") {
      pic.paint(ell(hx + 0.5, hy - 0.5, 1.6, 1.6), glow("#0e6a7a", "#22b6cc", "#7ef0ff", "#e6ffff"), {});
    } else {
      const fire = glow("#8a1e08", "#e0541a", "#ff9a2e", "#ffe08a");
      pic.paint(union(ell(hx + 0.5, hy, 1.5, 1.8), rect(hx, hy - 3, 2, 2), rect(hx + 1, hy - 4, 1, 1)), fire, {});
      pic.mark(rect(hx, hy - 1, 2, 2), fire, 3);
    }
  },
  bow(pic, w, [x, y], pose) {
    // The bow stands upright in the near hand; drawn, the string comes back to the far hand.
    // The belly bows 3 px clear of the string, so the ink between them reads as the gap.
    const cx = x, top = y - 7, bot = y + 7;
    const limb = path2([[cx, top], [cx + 2, top + 2], [cx + 3, y - 2], [cx + 3, y + 2], [cx + 2, bot - 2], [cx, bot]], 1);
    pic.paint(limb, WOOD, { tone: 3 });
    const pull = pose.aim === "thrust" ? -4 : 0;
    pic.mark(union(seg(cx, top, cx + pull, y, 1), seg(cx + pull, y, cx, bot, 1)), ramp("#cfc8b8"), 0);
  },
  kite(pic, w, [x, y], pose, dim) {
    const s = poly([[x - 4, y - 5], [x + 1, y - 5], [x + 1, y + 1], [x - 1.5, y + 4], [x - 4, y + 1]]);
    pic.paint(s, w.cloth, { dim: 0, back: true });
    pic.mark(minus(s, shift(poly([[x - 4, y - 5], [x + 1, y - 5], [x + 1, y + 1], [x - 1.5, y + 4], [x - 4, y + 1]]), 0, 0)), STEEL, 2);
    pic.mark(union(seg(x - 2, y - 4, x - 2, y + 1, 1), seg(x - 3, y - 2, x - 1, y - 2, 1)), STEEL, 2);
  },
  round(pic, w, [x, y], pose) {
    if (pose.legs === "sit") return;
    pic.paint(ell(x + 0.5, y, 3.5, 4), BRONZE, {});
    pic.mark(union(rect(x, y - 1, 2, 2)), BRONZE, 3);
  },
  spear(pic, w, [x, y], pose) {
    const deg = pose.aim === "up" ? 90 : pose.aim === "plant" ? 90 : 45;
    const tip = along([x, y], deg, 9), butt = along([x, y], deg + 180, 4);
    pic.paint(seg(...butt, ...tip, 1), WOOD, { tone: 2 });
    pic.paint(union(seg(...tip, ...along(tip, deg, 2), 1)), STEEL, { tone: 3 });
  },
  lantern(pic, w, [x, y]) {
    pic.paint(seg(x, y + 2, x, y + 3, 1), GOLD, { tone: 1 });
    pic.paint(rect(x - 1, y + 4, 3, 3), glow("#8a6a1a", "#e8b84a", "#fff0a0", "#fffbe0"), {});
  },
};

// ---------------------------------------------------------------- frames, palette, clips

// Every clip as [loops, [pose, ms, dx, dy]…]: the same beats the birds play (docs/contributing/
// animations.md). Idle is a held stance that breathes and blinks: no pose that is not the same body.
const CLIPS = {
  idle: [true, [["f0", 900], ["f1", 700], ["f0", 800], ["f2", 140], ["f0", 1100], ["f1", 700], ["f0", 600], ["f2", 120], ["f0", 160], ["f2", 120]]],
  signature: [false, [["f0", 140], ["f8", 170], ["f9", 160], ["f10", 180], ["f12", 420, 0, -1], ["f13", 280], ["f0", 420]]],
  run: [true, [["f4", 120], ["f5", 115], ["f6", 120], ["f7", 115]]],
  edit: [true, [["f8", 160], ["f9", 150], ["f10", 170], ["f11", 220]]],
  read: [true, [["f0", 520], ["f13", 620], ["f2", 160], ["f1", 480]]],
  search: [true, [["f4", 220], ["f13", 380], ["f6", 220], ["f1", 360]]],
  think: [true, [["f13", 640], ["f1", 520], ["f2", 180], ["f13", 580]]],
  fly: [true, [["fly_fold", 110], ["fly_up", 110, 0, -1], ["fly_down", 110], ["glide", 420, 0, -1]]],
  approval: [true, [["f13", 620], ["f13", 240, 0, -1], ["f13", 560]]],
  question: [true, [["f1", 560], ["f13", 560], ["f2", 160]]],
  done: [false, [["f0", 100, 0, 1], ["f12", 220, 0, -2], ["f12", 260, 0, -1], ["f12", 700]]],
  fail: [true, [["f14", 150, -1, 0], ["f14", 150, 1, 0], ["f14", 340], ["f15", 900]]],
  listen: [true, [["f13", 620], ["f0", 480], ["f2", 160]]],
  speak: [true, [["f0", 160], ["f1", 140], ["f13", 180], ["f3", 150], ["f12", 180], ["f0", 220]]],
  sleep: [true, [["f15", 1400], ["f15", 1400, 0, 1]]],
  doze: [false, [["f2", 320], ["f14", 280], ["f15", 420]]],
  wake: [false, [["f15", 220], ["f13", 200], ["f0", 320]]],
  hello: [false, [["f0", 100], ["f8", 130], ["f12", 320, 0, -1], ["f13", 220], ["f0", 320]]],
  startle: [false, [["f14", 140, -1, -1], ["f13", 220], ["f0", 300]]],
  preen: [false, [["f8", 180], ["f13", 240], ["f11", 220], ["f0", 300]]],
  dance: [true, [["f12", 268, -1, 0], ["f4", 268, 0, -1], ["f12", 268, 1, 0], ["f6", 268, 0, -1]]],
  court: [true, [["f12", 300], ["f13", 300], ["f12", 300, 0, -1], ["f0", 300]]],
  swallow: [false, [["f1", 160], ["f12", 220], ["f0", 260]]],
  sun: [true, [["f12", 1200], ["f13", 1000]]],
  threat: [false, [["f8", 130], ["f9", 170], ["f10", 200], ["f13", 260], ["f0", 240]]],
};

const CHARS = "0123456789ABEHIJLMNOPQRSTUVXZabcdefghijklmnopqstuvwxyz!#$%&*+-=?@^_~:;<>";
const ZECA = JSON.parse(fs.readFileSync(path.join(ROOT, "ui/src/character/zeca/zeca.json"), "utf8"));
// The marks over the head are Zeca's own, in his colors, so a warrior's badge reads like his.
const EMOTE_PARTS = ["bubble", "dot", "bang", "ask", "spark", "spark_small", "spark_out", "curse", "drop", "zee", "note"];
const EMOTE_CHARS = [...new Set(EMOTE_PARTS.flatMap((p) => ZECA.parts[p].join("").replaceAll(".", "").split("")))];

const lab = (h) => {
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16)));
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = [f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), f(r * 0.2126 + g * 0.7152 + b * 0.0722), f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883)];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const dE = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

function build(id, w) {
  const pics = Object.entries(POSES).map(([name, pose]) => [name, drawWarrior(w, pose)]);
  // Two steps closer than the eye can tell apart are one color: the more used one stays.
  const count = new Map();
  for (const [, pic] of pics) for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { const c = pic.colorAt(x, y); if (c) count.set(c, (count.get(c) ?? 0) + 1); }
  const byUse = [...count.keys()].sort((a, b) => count.get(b) - count.get(a));
  const into = new Map();
  for (const c of byUse) into.set(c, byUse.find((k) => into.get(k) === k && dE(c, k) < 7) ?? c);
  const palette = Object.fromEntries(EMOTE_CHARS.map((c) => [c, ZECA.palette[c]]));
  const byHex = new Map();
  let next = 0;
  const charOf = (hex) => {
    hex = into.get(hex);
    if (!byHex.has(hex)) {
      while (palette[CHARS[next]]) next++;
      palette[CHARS[next]] = hex; byHex.set(hex, CHARS[next++]);
    }
    return byHex.get(hex);
  };
  const parts = {}, at = {};
  for (const [name, pic] of pics) {
    let x0 = CW, y0 = CH, x1 = -1, y1 = -1;
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) if (pic.at(x, y)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const rows = [];
    for (let y = y0; y <= y1; y++) { let r = ""; for (let x = x0; x <= x1; x++) { const c = pic.colorAt(x, y); r += c ? charOf(c) : "."; } rows.push(r); }
    parts[name] = rows; at[name] = [x0, y0];
  }
  for (const p of EMOTE_PARTS) parts[p] = ZECA.parts[p];
  const clips = Object.fromEntries(Object.entries(CLIPS).map(([name, [loop, frames]]) =>
    [name, { loop, frames: frames.map(([pose, ms, dx = 0, dy = 0]) => ({ ms, dx, dy, layers: [[pose, ...at[pose]]] })) }]));
  return { id, name: w.name, species: w.species, speciesName: w.speciesName, defaultRole: w.defaultRole, perch: PERCH, palette, parts, clips, emotes: ZECA.emotes };
}

const warriors = Object.fromEntries(Object.entries(W).map(([id, w]) => [id, build(id, w)]));
fs.writeFileSync(OUT, JSON.stringify({ version: 6, warriors }) + "\n");
console.log(`wrote ${path.relative(ROOT, OUT)}: ${Object.keys(warriors).length} warriors, ${Object.keys(POSES).length} poses each`);

if (process.argv.includes("--sheet")) {
  const sheet = path.join(path.dirname(fileURLToPath(import.meta.url)), "sheet.html");
  fs.writeFileSync(sheet, `<!doctype html><meta charset=utf-8><title>Warriors</title><body style="margin:0;background:#1a1a1e;font:11px sans-serif;color:#aaa">
<div id=g></div><script>const D=${JSON.stringify(warriors)};const S=+(new URLSearchParams(location.search).get("s")||3);
for(const w of Object.values(D)){const row=document.createElement("div");row.style.cssText="display:flex;gap:4px;padding:4px;align-items:end";
for(const [n,g] of Object.entries(w.parts)){if(!/^(f\\d+|glide|fly_)/.test(n))continue;const c=document.createElement("canvas");c.width=44*S;c.height=36*S;const x=c.getContext("2d");x.fillStyle="#000";x.fillRect(0,0,c.width,c.height);
const at=Object.values(w.clips).flatMap(k=>k.frames).flatMap(f=>f.layers).find(l=>l[0]===n);g.forEach((r,y)=>[...r].forEach((ch,i)=>{if(ch!=="."){x.fillStyle=w.palette[ch];x.fillRect((at[1]+i)*S,(at[2]+y)*S,S,S)}}));
const f=document.createElement("figure");f.style.margin=0;f.append(c,document.createTextNode(w.id+" "+n));row.append(f)}g.append(row)}</script>`);
  console.log(`wrote ${path.relative(ROOT, sheet)}`);
}
