// Exports the Vults Warriors into the app's sprite format (ui/src/character/sprites.ts): every clip
// the island plays, each frame rendered here exactly as the design page shows it (lit, posed, with
// its effects), cropped to its ink and kept once however many frames repeat it. The island draws
// its own marks over a head, so the page's marks (fx) are left out.
//   node design/mascots/warriors/v3/export.mjs   -> ui/src/character/casts/warriors/<id>.json (cast.json, beside them, lists the members)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "../../../../ui/src/character/casts/warriors");
const FILES = ["core", "anim", "weapons", "actions", "moves", "idles", "cleric", "knight", "pyro", "hunter", "sentinel",
  "astromancer", "colossus", "juggernaut", "headsman", "warden", "flock", "transform"];
// The page's top level is `const`/`function`: one script, and its names read back from inside it.
const src = FILES.map((f) => readFileSync(join(HERE, `${f}.js`), "utf8")).join("\n");
const ctx = vm.createContext({ Math, JSON, console, performance: { now: () => 0 } });
vm.runInContext(`${src}\nglobalThis.__v = { WARRIORS, ACTIONS, RUN, DONE, IDLE, SLEEP, APPROVAL, SEARCH, FAIL, HELLO, UNIQUE, ANIM, BIRDS, FLOCK, bird, FLY_DX, clips, runFrames, render, useSize, get CH() { return CH; }, get M() { return M; }, PADX };`, ctx);
const V = ctx.__v;

// Each warrior's id (the look id is `warrior-<id>`) and the flock species it is drawn from.
const IDS = {
  "Carrion Knight": ["knight", "atratus"],
  "Ash Pyromancer": ["pyromancer", "gypaetus"],
  "Dusk Hunter": ["hunter", "aura"],
  "Pale Sun Cleric": ["cleric", "papa"],
  "Ossuary Sentinel": ["sentinel", "vultur"],
  "Vesper Astromancer": ["astromancer", "aegypius"],
  "Thunderfist Colossus": ["colossus", "gymnogyps"],
  "Avalanche Juggernaut": ["juggernaut", "gyps-himalayensis"],
  "Gallows Headsman": ["headsman", "torgos"],
  "Gravebell Warden": ["warden", "gyps-fulvus"],
};
// The island's clips, and which of the page's clips plays each. `signature` is the warrior's attack.
const CLIPS = ["idle", "think", "read", "search", "edit", "run", "approval", "question", "done", "fail", "listen", "speak",
  "dance", "sleep", "swallow", "preen", "startle", "sun", "threat", "hello", "gape", "signature"];
const LOOP = new Set(["idle", "think", "read", "search", "edit", "run", "approval", "question", "listen", "speak", "dance", "sleep", "sun", "threat"]);
// Cells for the palette ('.' is empty): ASCII, then Greek and Cyrillic letters for the effects' many tints.
// No A, K or z: the island paints A in the agent's band colour and K, z as the line (character/edge.ts).
const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCharCode(a + i)).filter((c) => c !== "΢");
const KEYS = [..."BCDEFGHIJLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxy0123456789!#$%&()*+,-/:;<=>?@[]^_{|}~", ...span(0x391, 0x3a9), ...span(0x3b1, 0x3c9), ...span(0x410, 0x44f)];

const luma = (hex) => [1, 3, 5].reduce((s, i, j) => s + parseInt(hex.slice(i, i + 2), 16) * [0.2126, 0.7152, 0.0722][j], 0);

/** Rows every warrior stands over the wire in its small cells: the island's pill holds 33. */
const SMALL = 32;

/** The warrior on the island's cells, where a scene has little room: Era I and Era II alike stand
 *  SMALL cells over the wire, well over a 20-cell bird (with room, the scenes draw the drawing as made,
 *  the brutes a third taller: `fineScale` in ui/src/character/sprites.ts). Each new cell covers K x K
 *  cells of the drawing, counted from the wire so the feet stay on it: it is inked when ink covers a
 *  third of it (a one-cell line always does), in the colour covering most of it, the darker on a tie
 *  so the line holds. */
function small(sheet) {
  const H = sheet.perch, K = H / SMALL, parts = {}, partOf = new Map(), clips = {};
  // The drawing's cells a new cell spans along one axis, with how much of each.
  const span = (o) => {
    const a = o * K, b = a + K, out = [];
    for (let i = Math.floor(a); i < b; i++) out.push([i, Math.min(b, i + 1) - Math.max(a, i)]);
    return out;
  };
  for (const [name, clip] of Object.entries(sheet.clips)) {
    const frames = clip.frames.map((f) => {
      const ink = new Map();
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [p, lx, ly] of f.layers)
        sheet.parts[p].forEach((row, r) => [...row].forEach((c, col) => {
          if (c === ".") return;
          const x = lx + col, y = ly + r - H;
          ink.set(`${x},${y}`, c);
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }));
      const cells = new Map();
      for (let oy = Math.floor(y0 / K); oy <= Math.floor(y1 / K); oy++)
        for (let ox = Math.floor(x0 / K); ox <= Math.floor(x1 / K); ox++) {
          const w = new Map();
          let inked = 0;
          for (const [y, wy] of span(oy)) for (const [x, wx] of span(ox)) {
            const c = ink.get(`${x},${y}`);
            if (!c) continue;
            w.set(c, (w.get(c) ?? 0) + wx * wy);
            inked += wx * wy;
          }
          if (inked < (K * K) / 3) continue;
          const [c] = [...w].sort((a, z) => z[1] - a[1] || luma(sheet.palette[a[0]]) - luma(sheet.palette[z[0]]))[0];
          cells.set(`${ox},${oy}`, c);
        }
      const xy = [...cells.keys()].map((k) => k.split(",").map(Number));
      const left = Math.min(...xy.map(([x]) => x)), top = Math.min(...xy.map(([, y]) => y));
      const right = Math.max(...xy.map(([x]) => x)), bottom = Math.max(...xy.map(([, y]) => y));
      const grid = [];
      for (let y = top; y <= bottom; y++) {
        let row = "";
        for (let x = left; x <= right; x++) row += cells.get(`${x},${y}`) ?? ".";
        grid.push(row.replace(/\.+$/, ""));
      }
      const sig = grid.join("\n");
      let part = partOf.get(sig);
      if (!part) { part = `f${partOf.size}`; partOf.set(sig, part); parts[part] = grid; }
      return { ...f, layers: [[part, left, top + H / K]] };
    });
    clips[name] = { ...clip, frames };
  }
  return { perch: H / K, parts, clips };
}

/** The page's fly, cut where the app takes over: the take-off up to the bird fully formed, and the
 *  warrior forming back out of it after the home glide. The app flies the bird between them. A
 *  frame of the flight itself is the only one with no hold (`dy`) and the body burnt away. */
function flyEnds(fly) {
  const flight = (f) => !("dy" in f) && f.dissolve?.[0] === 1;
  const first = fly.frames.findIndex(flight);
  const last = fly.frames.length - 1 - [...fly.frames].reverse().findIndex(flight);
  // The page's leap is the take-off; on the island the flight climbs on its own, and a full leap
  // would leave a strip's top: a hop of HOP rows, the burning and the bird with it.
  const HOP = 3;
  const down = (it, d) => it[0] === "dots" ? it.map((v, i) => (i >= 2 && i % 2 ? v + d : v)) : it.map((v, i) => (i === 2 ? v + d : v));
  const hop = (f) => {
    const d = -HOP - (f.dy ?? 0);
    return d > 0 ? { ...f, dy: -HOP, vfx: f.vfx?.map((it) => down(it, d)) } : f;
  };
  return { takeoff: { cw: fly.cw, frames: fly.frames.slice(0, first).map(hop) }, land: { cw: fly.cw, frames: fly.frames.slice(last + 1).map(hop) } };
}

/** The warrior's own bird as the page draws it (the flock's bird with his head, his marks, his
 *  edge and his aura), one grid per flight part, padded alike on every side so its body sits where
 *  the flock's does: a part's middle is the bird's middle. */
const FLIGHT = ["fly_fold", "fly_up", "fly_down", "glide", "glide_v"];
function ownBird(name, keyOf) {
  const flock = V.FLOCK[V.BIRDS[name].id];
  const inked = {};
  let pad = 0;
  for (const part of FLIGHT) {
    const g = flock.parts[part];
    if (!g) continue;
    const w = Math.max(...g.map((r) => r.length)), h = g.length;
    const cells = new Map();
    for (const [, colour, ...xy] of V.bird(name, part, w / 2, h / 2, 1, null, 0))
      for (let i = 0; i < xy.length; i += 2) cells.set(`${xy[i]},${xy[i + 1]}`, colour);
    for (const k of cells.keys()) {
      const [x, y] = k.split(",").map(Number);
      pad = Math.max(pad, -x, -y, x - (w - 1), y - (h - 1));
    }
    inked[part] = { cells, w, h };
  }
  const parts = {};
  for (const [part, { cells, w, h }] of Object.entries(inked)) {
    const grid = [];
    for (let y = -pad; y < h + pad; y++) {
      let row = "";
      for (let x = -pad; x < w + pad; x++) { const c = cells.get(`${x},${y}`); row += c ? keyOf(c) : "."; }
      grid.push(row.replace(/\.+$/, ""));
    }
    parts[part] = grid;
  }
  return { species: V.BIRDS[name].id, pad, parts };
}

mkdirSync(OUT, { recursive: true });
const index = [];
for (const war of V.WARRIORS) {
  const [id, species] = IDS[war.name];
  const n = war.name;
  const set = {
    signature: { frames: V.ACTIONS[n] }, run: { frames: V.runFrames(V.RUN[n]) }, done: { frames: V.DONE[n] },
    ...V.clips(V.ANIM[n]), idle: { frames: V.IDLE[n] }, sleep: { frames: V.SLEEP[n] }, approval: { frames: V.APPROVAL[n] },
    search: { frames: V.SEARCH[n] }, fail: { frames: V.FAIL[n] }, hello: { frames: V.HELLO[n] }, ...(V.UNIQUE[n] ?? {}),
  };
  Object.assign(set, flyEnds(set.fly));
  V.useSize(war);
  const W = war.size?.[0] ?? 30, H = war.size?.[1] ?? 36;
  const palette = {}, colorKey = new Map(), parts = {}, partOf = new Map(), clipsOut = {};
  const keyOf = (c) => {
    let k = colorKey.get(c);
    if (!k) {
      k = KEYS[colorKey.size];
      if (!k) throw new Error(`${n}: more than ${KEYS.length} colours`);
      colorKey.set(c, k); palette[k] = c;
    }
    return k;
  };
  for (const name of [...CLIPS, "takeoff", "land"]) {
    const clip = set[name];
    if (!clip?.frames.length) throw new Error(`${n}: no ${name}`);
    // The fly's frames stand in the middle of a wide tile: back to the warrior's own columns.
    const shift = name === "takeoff" || name === "land" ? V.FLY_DX : 0;
    const frames = [];
    for (const [i, f0] of clip.frames.entries()) {
      // Whole-warrior offsets stay in the cells: the island moves only the frame it is given.
      const f = { ...f0, fx: [] };
      const cw = clip.cw ?? W + 6;
      const px = V.render(war, f, i % 2, cw);
      const CH = px.length / cw;
      let left = cw, top = CH, right = -1, bottom = -1;
      for (let p = 0; p < px.length; p++) if (px[p]) {
        const x = p % cw, y = Math.floor(p / cw);
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
      const grid = [];
      for (let y = top; y <= bottom; y++) {
        let row = "";
        for (let x = left; x <= right; x++) { const c = px[y * cw + x]; row += c ? keyOf(c) : "."; }
        grid.push(row.replace(/\.+$/, ""));
      }
      const sig = grid.join("\n");
      let part = partOf.get(sig);
      if (!part) { part = `f${partOf.size}`; partOf.set(sig, part); parts[part] = grid; }
      // Cells measured from the page's frame origin, the warrior's feet on row PADX-free H + M - 1.
      frames.push({ ms: f0.ms, dx: 0, dy: 0, layers: [[part, left - V.PADX - shift, top - V.M]] });
    }
    clipsOut[name] = { loop: LOOP.has(name), frames };
  }
  // The palette is shared: the bird keys its colours after the clips.
  const own = ownBird(n, keyOf);
  // `perch`: rows from the top-left of the drawing down to the wire under the feet.
  const full = { id, name: n, species: war.species, flockSpecies: species, era: war.era ?? 1, size: [W, H], perch: H, palette, parts, clips: clipsOut };
  // The drawing as made, `small` where a scene has little room, and the bird it flies as.
  const out = { ...full, small: small(full), bird: own };
  const json = JSON.stringify(out);
  writeFileSync(join(OUT, `${id}.json`), json + "\n");
  index.push({ id, name: n, species, frames: partOf.size, kb: Math.round(json.length / 1024) });
}
console.table(index);
