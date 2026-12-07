#!/usr/bin/env node
// The Vults Warriors: cleans their drawn sheet (source.json) into the sprites the app reads. The
// drawing stays as drawn; what is fixed is what made it read as a shrunk picture:
// - a lone pixel (no neighbour of its color) that is close to its neighbours takes theirs; one that
//   stands out (an eye, a glint, an ember) stays;
// - colors closer than the eye can tell apart become one;
// - standing still, a warrior holds one drawing and breathes (the chest up one row) instead of
//   cycling through poses drawn apart, which flickered.
// Run it after a change to source.json:
//
//     node design/mascots/warriors/warriors.mjs           # writes ui/src/character/warriors/warriors.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const OUT = path.join(ROOT, "ui/src/character/warriors/warriors.json");
const SOURCE = JSON.parse(fs.readFileSync(path.join(HERE, "source.json"), "utf8"));

const POSE = /^(f\d+|glide|fly_\w+)$/;
/** Neighbours this close (ΔE) to a lone pixel make it speckle; farther, it is an accent. */
const ACCENT = 28;
/** Colors this close (ΔE) are one. */
const SAME = 6;
/** The breath: rows above this share of the figure rise one row. */
const CHEST = 0.55;
/** An edge darker than this (luma) is lost on the Nest's panel (#141518)... */
const RIM_DARK = 0.17;
/** ...and climbs one step of its ramp: a color this much lighter. */
const RIM_STEP = [0.05, 0.26];
/** On the side away from the light only the near-black edge climbs. */
const RIM_FAR = 0.1;
/** The marks over the head keep their own colors. */
const EMOTE = new Set(["W", "K", "Y", "C", "G", "r", "D"]);

const lab = (h) => {
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16)));
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = [f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), f(r * 0.2126 + g * 0.7152 + b * 0.0722), f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883)];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const dE = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

const N8 = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];

function despeckle(grid, palette) {
  let g = grid.map((r) => [...r]);
  for (let pass = 0; pass < 2; pass++) {
    const at = (x, y) => g[y]?.[x] ?? ".";
    const next = g.map((r) => r.slice());
    let changed = 0;
    for (let y = 0; y < g.length; y++) for (let x = 0; x < g[y].length; x++) {
      const c = g[y][x];
      if (c === "." || !palette[c]) continue;
      const n = N8.map(([dx, dy]) => at(x + dx, y + dy));
      // Edge pixels draw the silhouette; only the inside is cleaned.
      if (n.slice(0, 4).some((v) => v === ".") || n.includes(c)) continue;
      const near = n.filter((v) => palette[v]);
      if (Math.min(...near.map((v) => dE(palette[v], palette[c]))) > ACCENT) continue;
      const count = new Map();
      for (const v of near) count.set(v, (count.get(v) ?? 0) + 1);
      next[y][x] = [...count.entries()].sort((a, b) => b[1] - a[1] || dE(palette[a[0]], palette[c]) - dE(palette[b[0]], palette[c]))[0][0];
      changed++;
    }
    g = next;
    if (!changed) break;
  }
  return g.map((r) => r.join(""));
}

const luma = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); return 0.299 * r + 0.587 * g + 0.114 * b; };

/**
 * The rim: on the edges that face the light (above, and behind: a warrior faces right), a pixel too
 * dark to part from a dark panel takes the next step up of its own ramp, a color already in the
 * palette, so a dark warrior keeps his outline on the Nest's grey as well as on the island's black.
 */
function rim(grid, palette) {
  const steps = new Map();
  const up = (c) => {
    if (steps.has(c)) return steps.get(c);
    const l = luma(palette[c]), [, a, b] = lab(palette[c]);
    let best = null, score = Infinity;
    for (const [k, v] of Object.entries(palette)) {
      if (!/^#[0-9a-f]{6}$/i.test(v) || EMOTE.has(k)) continue;
      const dl = luma(v) - l;
      // A step that lands on the panel's own value would only move the problem.
      if (dl < RIM_STEP[0] || dl > RIM_STEP[1] || luma(v) < RIM_DARK - 0.01) continue;
      const [, ka, kb] = lab(v), s = Math.hypot(ka - a, kb - b) + dl * 40;
      if (s < score) { score = s; best = k; }
    }
    steps.set(c, best);
    return best;
  };
  const at = (x, y) => grid[y]?.[x] ?? ".";
  return grid.map((row, y) => [...row].map((c, x) => {
    if (c === "." || !palette[c] || luma(palette[c]) >= RIM_DARK) return c;
    const lit = at(x, y - 1) === "." || at(x - 1, y) === ".";
    // The far side only where it is near black: a full rim there would flatten the form.
    const away = at(x + 1, y) === "." || at(x, y + 1) === ".";
    if (!lit && !(away && luma(palette[c]) < RIM_FAR)) return c;
    return up(c) ?? c;
  }).join(""));
}

function clean(raw) {
  const palette = raw.palette;
  const parts = { ...raw.parts };
  for (const name of Object.keys(parts)) if (POSE.test(name)) parts[name] = despeckle(parts[name], palette);

  // One color for each group the eye cannot split: the most used of them stays.
  const count = new Map();
  for (const [name, g] of Object.entries(parts)) if (POSE.test(name)) for (const r of g) for (const c of r) if (c !== ".") count.set(c, (count.get(c) ?? 0) + 1);
  const byUse = [...count.keys()].filter((c) => palette[c]).sort((a, b) => count.get(b) - count.get(a));
  const into = new Map();
  for (const c of byUse) into.set(c, byUse.find((k) => into.get(k) === k && dE(palette[c], palette[k]) < SAME) ?? c);
  for (const name of Object.keys(parts)) if (POSE.test(name)) parts[name] = parts[name].map((r) => [...r].map((c) => into.get(c) ?? c).join(""));
  for (const name of Object.keys(parts)) if (POSE.test(name)) parts[name] = rim(parts[name], palette);
  const used = new Set(Object.values(parts).flatMap((g) => g.join("").split("")));
  const pal = Object.fromEntries(Object.entries(palette).filter(([c]) => used.has(c)));

  // The breath: the resting drawing with its chest one row up (a row under the chest is doubled).
  // Named like a pose (fN): the scene finds the head over a pose part to place the marks above it.
  const rest = parts.f0, chest = Math.round(rest.length * CHEST);
  parts.f16 = [...rest.slice(0, chest), ...rest.slice(chest - 1)];
  const [, x0, y0] = raw.clips.idle.frames[0].layers[0];
  const F = (part, ms, y = y0) => ({ ms, dx: 0, dy: 0, layers: [[part, x0, y]] });
  // A drawn pose where some clip places it: the same offsets wherever it is reused.
  const placed = (part) => Object.values(raw.clips).flatMap((c) => c.frames).flatMap((f) => f.layers).find(([p]) => p === part);
  const P = (part, ms, dy = 0) => { const [, x, y] = placed(part); return { ms, dx: 0, dy, layers: [[part, x, y]] }; };
  const clips = {
    ...raw.clips,
    // A file dragged over the chat: on guard and up on its toes, waiting for it to drop (Zeca's
    // gape has the same beats). Without it the warrior stood idle while a bird gaped.
    gape: { loop: true, frames: [P("f13", 500, -1), P("f13", 400), P("f1", 160), P("f13", 500, -1)] },
    // Searching is looking around where it stands: the drawn search swapped two running strides in
    // between, and the warrior hopped up to 20 px on the spot.
    search: { loop: true, frames: [P("f1", 420), P("f13", 380), P("f3", 300), P("f13", 380)] },
    // The masks have no eye to blink: the life beat is a shift of weight onto the drawn f3, once
    // a cycle and held, so it reads as a gesture and never as the old flicker.
    idle: { loop: true, frames: [F("f0", 1400), F("f16", 900, y0 - 1), F("f0", 1600), P("f3", 700), F("f0", 900), F("f16", 800, y0 - 1), F("f0", 1200), F("f16", 1000, y0 - 1)] },
  };
  // Clips played on the spot keep the feet planted: each pose is shifted to sit on the rest pose's
  // legs, so a pose drawn a few px aside does not slide the warrior along the perch.
  for (const name of SPOT) if (clips[name]) clips[name] = { ...clips[name], frames: clips[name].frames.map((f) => ({ ...f, layers: f.layers.map(([p, x, y]) => [p, x + plant(parts, p, x, y, parts.f0, x0, y0), y]) })) };
  return { ...raw, palette: pal, parts, clips };
}

/** Clips a warrior plays standing where it is (the rest leave it: run, dance, fly, the hops). */
const SPOT = ["idle", "read", "think", "edit", "listen", "speak", "question", "approval", "search", "wake", "doze", "swallow", "threat", "gape", "preen", "hello", "court", "sun", "sleep"];
const LEGS = 0.4;
const legs = (g, x, y) => { const s = new Set(), from = Math.floor(g.length * (1 - LEGS)); for (let r = from; r < g.length; r++) [...g[r]].forEach((c, i) => c !== "." && s.add(`${x + i},${y + r}`)); return s; };
const iou = (a, b) => { let n = 0; for (const k of a) if (b.has(k)) n++; return n / (a.size + b.size - n || 1); };
/** The x shift (within ±6) that best sets a pose's legs on the rest pose's; 0 unless it is clearly better. */
function plant(parts, p, x, y, rest, x0, y0) {
  // Only standing poses: the stagger (f14) and the seated sleep (f15) stand on other legs.
  if (!POSE.test(p) || ["f0", "f16", "f14", "f15"].includes(p)) return 0;
  const ref = legs(rest, x0, y0), at = (d) => iou(ref, legs(parts[p], x + d, y));
  let best = 0, score = at(0);
  for (let d = -6; d <= 6; d++) if (at(d) > score + 0.05) [best, score] = [d, at(d)];
  return best;
}

const warriors = Object.fromEntries(Object.entries(SOURCE.warriors).map(([id, raw]) => [id, clean(raw)]));
fs.writeFileSync(OUT, JSON.stringify({ version: SOURCE.version + 1, warriors }) + "\n");
console.log(`wrote ${path.relative(ROOT, OUT)}: ${Object.keys(warriors).length} warriors`);
