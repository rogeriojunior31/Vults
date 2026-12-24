// Poses over the drawn grid: a pose moves masses of cells (the head, the gear, the upper body)
// before shading, so every frame is lit as a whole drawing and never smears.
const M = 8, PADX = 2; // room above the head for the island's marks
let CW = W + 6, CH = H + M;
function useSize(war) { W = war.size?.[0] ?? 30; H = war.size?.[1] ?? 36; CW = W + 6; CH = H + M; }

// A brute's clips are written in the 30 x 36 grid and scaled to his own (k = his size over 30 x 36):
// places, offsets, regions and reaches; a stroke stays joined, a small picture keeps its pixels.
const sc = (v, k) => Math.round(v * k);
const scR = (r, k) => r && [Math.floor(r[0] * k), Math.ceil((r[1] + 1) * k) - 1];
function scDots(xy, k, pic) {
  if (pic) { const ox = sc(pic[0], k) - pic[0], oy = sc(pic[1], k) - pic[1]; return xy.map((v, i) => v + (i % 2 ? oy : ox)); }
  const out = [];
  for (let i = 0; i + 1 < xy.length; i += 2) {
    const x = sc(xy[i], k), y = sc(xy[i + 1], k);
    if (i >= 2 && Math.abs(xy[i] - xy[i - 2]) <= 1 && Math.abs(xy[i + 1] - xy[i - 1]) <= 1) { for (const p of lineOf(sc(xy[i - 2], k), sc(xy[i - 1], k), x, y).slice(1)) out.push(...p); continue; }
    out.push(x, y);
  }
  return out;
}
function scVfx(it, k) {
  const [kind, ...a] = it;
  if (kind === "dots") { const d = ["dots", a[0], ...scDots(a.slice(1), k, it.pic)]; if (it.pic) d.pic = it.pic.map((v) => sc(v, k)); return d; }
  const n = { arc: 3, ring: 4, pillar: 4, trail: 4, burst: 3, puff: 3 }[kind] ?? 0;
  return [kind, ...a.map((v, i) => (i < n ? sc(v, k) : v))];
}
function scDraw(it, k) {
  const [kind, ...a] = it;
  if (kind === "string") return [kind, ...a.map((v) => sc(v, k))];
  const n = { arm: 4, hand: 2, weapon: 2, ball: 3, bolt: 2, flame: 2 }[kind] ?? 0;
  return [kind, ...a.map((v, i) => (i < n ? sc(v, k) : v))];
}
const scBox = (b, k) => b && (typeof b === "string" ? b : { ...b, rows: scR(b.rows, k), cols: scR(b.cols, k), ...(b.dx != null ? { dx: sc(b.dx, k) } : {}), ...(b.dy != null ? { dy: sc(b.dy, k) } : {}) });
function scaleFrame(f, k) {
  const o = { ...f };
  for (const key of ["dx", "dy", "lean", "band"]) if (f[key] != null) o[key] = sc(f[key], k);
  for (const key of ["gear", "head", "loose"]) if (f[key]) o[key] = f[key].map((v) => sc(v, k));
  if (f.vfx) o.vfx = f.vfx.map((it) => scVfx(it, k));
  if (f.fx) o.fx = f.fx.map(([n, x, y, t]) => [n, sc(x, k), sc(y, k), t]);
  if (f.draw) o.draw = f.draw.map((it) => scDraw(it, k));
  if (f.legs) o.legs = f.legs.map((l) => scBox(l, k));
  if (f.drop) o.drop = Array.isArray(f.drop) ? f.drop.map((d) => scBox(d, k)) : scBox(f.drop, k);
  // Parts moved on their own and pictures under the body are places too (hide names cells, not places).
  if (f.moves) o.moves = f.moves.map((m) => scBox(m, k));
  if (f.under) o.under = f.under.map((it) => scVfx(it, k));
  if (f.lift) o.lift = scBox(f.lift, k);
  if (f.hem) o.hem = { rows: scR(f.hem.rows, k), dx: sc(f.hem.dx, k) };
  if (f.bob) o.bob = { above: sc(f.bob.above, k), by: f.bob.by };
  if (f.sink) o.sink = { ...f.sink, by: sc(f.sink.by, k), carry: f.sink.carry && sc(f.sink.carry, k), above: sc(f.sink.above ?? 26, k) };
  if (f.lamp) o.lamp = { ...f.lamp, x: sc(f.lamp.x, k), y: sc(f.lamp.y, k), r: sc(f.lamp.r, k) };
  return o;
}
// Called at the end of a brute's file: every clip, his head and gear, his run and his weapon, to his size.
function bigger(name) {
  const war = WARRIORS.find((w) => w.name === name), k = war.k, F = (fr) => fr.map((f) => scaleFrame(f, k));
  for (const T of [ACTIONS, DONE, IDLE, SLEEP, APPROVAL, SEARCH, FAIL, HELLO]) if (T[name]) T[name] = F(T[name]);
  for (const c of Object.values(UNIQUE[name] ?? {})) { c.frames = F(c.frames); if (c.cw) c.cw = sc(c.cw, k); }
  const a = ANIM[name];
  a.head = { ...a.head, rows: scR(a.head.rows, k) };
  a.gear = { ...a.gear, rows: scR(a.gear.rows, k), cols: scR(a.gear.cols, k) };
  a.top = a.top.map((v) => sc(v, k));
  if (a.work) a.work = F(a.work);
  if (RUN[name]) RUN[name] = { ...RUN[name], k };
  const w = WEAPONS[name];
  if (w) WEAPONS[name] = { ...w, cols: scR(w.cols, k), pivot: w.pivot.map((v) => v * k) };
}

const GLYPHS = {
  bang: { c: "#ffb347", g: ["X", "X", "X", ".", "X"] },
  ask: { c: "#7cc4ff", g: ["XXX", "..X", ".X.", "...", ".X."] },
  z: { c: "#b8b8c4", g: ["XXXX", "...X", "..X.", ".X..", "XXXX"] },
  zs: { c: "#8a8a96", g: ["XXX", "..X", ".X.", "XXX"] },
  heart: { c: "#ff5a6a", g: ["XX.XX", "XXXXX", ".XXX.", "..X.."] },
  note: { c: "#7cc4ff", g: [".XX", ".X.", ".X.", "XX."] },
  talk: { c: "#d8d8de", g: ["XXXXX", "X.X.X", "XXXXX", "X...."] },
  dizzy: { c: "#ffd25a", g: ["X.X", ".X.", "X.X"] },
  vein: { c: "#ff5a4a", g: ["XX.XX", "X...X", ".....", "X...X", "XX.XX"] },
  dot: { c: "#d8d8de", g: ["X"] },
  star: { c: "#fff1a8", g: [".X.", "XXX", ".X."] },
  spark: { c: "#ffd25a", g: ["X.X", ".X.", "X.X"] },
  drop: { c: "#7cc4ff", g: [".X", "XX", "XX"] },
  streak: { c: "#eef3f7", g: ["XXXX"] },
};

// Per warrior: what the head is, how the eyes close or glow, the gear its work moves, where marks sit.
const ANIM = {
  "Carrion Knight": {
    head: { chars: "hvyk", rows: [0, 10] }, eyes: { chars: "y", to: "k" }, glow: { y: "#ffe7a0" }, top: [14, -7],
    gear: { chars: "sgqm", rows: [16, 35] },
    // Lifts the greatsword two pixels and plants it again: sparks where the point bites.
    work: [
      { ms: 260 }, { gear: [0, -1], ms: 120 }, { gear: [0, -2], ms: 240 },
      { fx: [["spark", 13, 33]], ms: 100 }, { fx: [["star", 13, 33]], glow: 1, ms: 160 }, { ms: 420 },
    ],
  },
  "Ash Pyromancer": {
    head: { chars: "uwkeBd", rows: [0, 11] }, eyes: { chars: "e", to: "k" }, top: [12, -7],
    gear: { chars: "ROYWn", rows: [0, 12], cols: [20, 29] },
    // The flame swells in the raised hand and throws sparks.
    work: [
      { ms: 200 },
      { gear: [0, -1], recolor: { O: "#f59a2a", Y: "#ffd25a" }, ms: 140 },
      { gear: [0, -1], recolor: { R: "#ec6a1e", O: "#fbb43a", Y: "#fff1a8" }, fx: [["spark", 23, -2]], ms: 160 },
      { gear: [0, -1], recolor: { O: "#fbb43a", Y: "#fff1a8" }, fx: [["star", 25, -4], ["dot", 22, -1]], ms: 150 },
      { fx: [["dot", 26, -5]], ms: 240 },
    ],
  },
  "Dusk Hunter": {
    head: { chars: "bcdefgyYnvJRrstkwBpq", rows: [0, 13] }, eyes: { chars: "wk", to: "r" }, glow: { y: "#ffe08a", Y: "#ffffff" }, top: [12, -7],
    gear: { chars: "xXSZWijCDF", rows: [0, 35], cols: [20, 29] },
    // Lifts the glaive and sets its butt down again; the crescent catches the light at the top. One
    // row at most: its tip is the grid's top row, and a higher lift cuts it off.
    work: [
      { ms: 300 }, { gear: [0, -1], ms: 140 }, { gear: [0, -1], recolor: { S: "#bcc6d2", Z: "#eef3f7" }, fx: [["star", 21, -2]], ms: 220 },
      { gear: [0, -1], ms: 100 }, { fx: [["dot", 23, 35]], ms: 140 }, { ms: 420 },
    ],
  },
  "Pale Sun Cleric": {
    head: { chars: "OoKJHRrtycqewkPp", rows: [0, 12] }, eyes: { chars: "wk", to: "J" }, glow: { O: "#fff1a8", o: "#ffffff" }, top: [12, -7],
    gear: { chars: "xXjvYCDF", rows: [0, 36], cols: [20, 29] },
    // Raises the mace in prayer: the sun on its head and the halo flare.
    work: [
      { ms: 240 }, { gear: [0, -1], ms: 120 },
      { gear: [0, -2], recolor: { O: "#fff1a8", v: "#fff1a8", Y: "#ffffff", s: "#ffffff" }, fx: [["star", 23, 0]], ms: 260 },
      { gear: [0, -2], recolor: { O: "#fff6c8", Y: "#ffffff" }, ms: 220 },
      { gear: [0, -1], ms: 120 }, { ms: 320 },
    ],
  },

  "Ossuary Sentinel": {
    head: { chars: "kKhHjeDBbw", rows: [0, 8] }, eyes: { chars: "ew", to: "h" }, glow: { e: "#ff8a6a" }, top: [13, -6],
    gear: { chars: "tTqsSQn", rows: [11, 33], cols: [14, 26] },
    // Draws the tower shield back and drives it forward; the skull on it flares.
    work: [
      { ms: 240 }, { gear: [-1, 0], ms: 140 },
      { gear: [1, 0], recolor: { n: "#9fe8d0" }, vfx: [["burst", 27, 22, 2, "#d4ccb2"]], ms: 200 },
      { gear: [1, 0], recolor: { n: "#9fe8d0" }, ms: 220 }, { ms: 360 },
    ],
  },

};

// The clips the island plays (a missing one falls back to idle), built from each warrior's poses.
function clips(a) {
  const [tx, ty] = a.top;
  const bang = ["bang", tx + 1, ty], ask = ["ask", tx, ty];
  return {
    idle: { loop: true, frames: [{ ms: 1700 }, { band: 1, ms: 700 }, { ms: 1100 }, { blink: 1, ms: 120 }, { ms: 800 }, { band: 1, ms: 700 }] },
    think: { loop: true, frames: [
      { head: [0, 1], ms: 700 }, { head: [0, 1], fx: [["dot", tx + 5, ty + 4]], ms: 420 },
      { head: [0, 1], fx: [["dot", tx + 5, ty + 4], ["dot", tx + 7, ty + 3]], ms: 420 },
      { head: [0, 1], fx: [["dot", tx + 5, ty + 4], ["dot", tx + 7, ty + 3], ["dot", tx + 9, ty + 2]], ms: 700 },
      { head: [0, 1], blink: 1, ms: 120 },
    ] },
    search: { loop: true, frames: [{ head: [-1, 0], ms: 620 }, { ms: 240 }, { head: [1, 0], ms: 620 }, { head: [1, 0], blink: 1, ms: 120 }, { ms: 240 }] },
    edit: { loop: true, frames: a.work },
    run: { loop: true, frames: a.work.map((f) => ({ ...f, ms: Math.round(f.ms * 0.55) })) },
    approval: { loop: true, frames: [
      { dy: -1, fx: [bang], ms: 110 }, { fx: [bang], glow: 1, ms: 900 }, { band: 1, fx: [bang], glow: 1, ms: 600 }, { glow: 1, ms: 260 },
    ] },
    question: { loop: true, frames: [
      { head: [1, 0], fx: [ask], ms: 900 }, { head: [1, 0], blink: 1, fx: [ask], ms: 120 }, { head: [1, 0], fx: [ask], ms: 700 }, { head: [1, 0], ms: 400 },
    ] },
    done: { loop: false, frames: [
      { band: 1, ms: 110 }, { dy: -2, ms: 100 }, { dy: -3, fx: [["star", tx - 6, ty + 4], ["star", tx + 8, ty + 3]], glow: 1, ms: 160 },
      { dy: -1, fx: [["spark", tx - 6, ty + 4], ["spark", tx + 8, ty + 3]], ms: 100 }, { band: 1, ms: 110 },
      { fx: [["star", tx + 1, ty + 1]], ms: 300 }, { ms: 900 },
    ] },
    fail: { loop: true, frames: [
      { head: [0, 1], band: 1, fx: [["drop", tx + 7, ty + 6]], ms: 1100 }, { head: [0, 1], band: 1, blink: 1, fx: [["drop", tx + 7, ty + 7]], ms: 140 },
      { head: [0, 1], band: 1, ms: 900 },
    ] },
    sleep: { loop: true, frames: [
      { head: [0, 1], band: 1, blink: 1, fx: [["zs", tx + 6, ty + 4]], ms: 1500 },
      { head: [0, 1], blink: 1, fx: [["zs", tx + 6, ty + 4], ["z", tx + 9, ty - 1]], ms: 1500 },
    ] },
    gape: { loop: true, frames: [{ head: [0, -1], lean: -1, ms: 500 }, { head: [0, -1], lean: -1, ms: 400 }, { head: [0, -1], lean: -1, blink: 1, ms: 120 }, { lean: -1, ms: 500 }] },
    // The rest of the island's clips, plain for now: one shared pose each, to be made their own later.
    read: { loop: true, frames: [
      { head: [-1, 1], ms: 600 }, { head: [0, 1], ms: 500 }, { head: [1, 1], ms: 500 }, { head: [1, 1], blink: 1, ms: 110 },
      { head: [-1, 1], ms: 160 },
    ] },
    listen: { loop: true, frames: [
      { head: [1, 0], vfx: [["arc", tx + 13, ty + 11, 2, -60, 60, "#7cc4ff", 1]], ms: 360 },
      { head: [1, 0], vfx: [["arc", tx + 13, ty + 11, 4, -60, 60, "#7cc4ff", 1]], ms: 360 },
      { head: [1, 0], ms: 500 }, { head: [1, 0], blink: 1, ms: 110 },
    ] },
    dance: { loop: true, frames: [
      { dx: -1, band: 1, fx: [["note", tx - 4, ty + 3]], ms: 220 }, { dy: -1, fx: [["note", tx - 4, ty + 2]], ms: 220 },
      { dx: 1, band: 1, fx: [["note", tx + 10, ty + 3]], ms: 220 }, { dy: -1, fx: [["note", tx + 10, ty + 2]], ms: 220 },
    ] },
    swallow: { loop: false, frames: [
      { head: [0, -1], ms: 240 }, { head: [0, -1], band: 1, ms: 160 }, { head: [0, -1], ms: 160 }, { band: 1, ms: 200 },
      { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    preen: { loop: false, frames: [
      { head: [-1, 1], ms: 300 }, { head: [-1, 2], dx: -1, ms: 140 }, { head: [-1, 2], dx: 1, ms: 140 },
      { head: [-1, 2], dx: -1, ms: 140 }, { head: [-1, 1], fx: [["dot", tx - 3, ty + 14]], ms: 300 }, { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    startle: { loop: false, frames: [
      { dy: -3, fx: [bang], glow: 1, ms: 120 }, { dy: -1, fx: [bang], glow: 1, ms: 120 }, { fx: [bang], glow: 1, ms: 400 },
      { blink: 1, ms: 110 }, { ms: 500 },
    ] },
    sun: { loop: true, frames: [
      { head: [0, -1], lean: -1, blink: 1, fx: [["star", tx - 6, ty - 2]], ms: 900 },
      { head: [0, -1], lean: -1, blink: 1, band: 1, fx: [["spark", tx - 6, ty - 2]], ms: 900 },
    ] },
    threat: { loop: true, frames: [
      { lean: 1, gear: [0, -1], glow: 1, fx: [["vein", tx + 8, ty + 1]], ms: 500 },
      { lean: 1, gear: [0, -1], band: 1, glow: 1, dx: 1, fx: [["vein", tx + 8, ty + 1]], ms: 160 },
      { lean: 1, gear: [0, -1], glow: 1, fx: [["vein", tx + 8, ty + 1]], ms: 400 },
    ] },
    hello: { loop: false, frames: [
      { head: [0, 1], ms: 220 }, { ms: 140 }, { gear: [0, -1], fx: [["heart", tx + 9, ty + 2]], ms: 220 }, { ms: 160 },
      { gear: [0, -1], fx: [["heart", tx + 9, ty + 1]], ms: 220 }, { blink: 1, ms: 110 }, { ms: 500 },
    ] },
    // They do not fly: they leap and land.
    fly: { loop: true, frames: [
      { band: 1, ms: 200 }, { dy: -3, ms: 120 }, { dy: -6, ms: 160 }, { dy: -7, ms: 200 }, { dy: -5, ms: 120 }, { dy: -2, ms: 90 },
      { band: 1, fx: [["dot", tx - 6, ty + 42], ["dot", tx + 12, ty + 42]], ms: 160 }, { ms: 500 },
    ] },
    speak: { loop: true, frames: [
      { fx: [["talk", tx + 9, ty + 3]], ms: 180 }, { band: 1, fx: [["talk", tx + 9, ty + 3]], ms: 140 },
      { fx: [["talk", tx + 9, ty + 3]], ms: 180 }, { blink: 1, ms: 110 }, { ms: 260 },
    ] },
  };
}

// Moves the cells a mask picks by (dx, dy); a cell left behind takes its neighbour's mass
// (below for a head, beside for gear) so nothing opens a hole in the body.
function move(g, mask, dx, dy, fill) {
  const taken = [], hole = new Set();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] !== "." && mask(x, y, g[y][x])) { taken.push([x, y, g[y][x]]); hole.add(y * W + x); }
  const src = g.map((r) => r.slice());
  const free = (x, y) => x >= 0 && x < W && y >= 0 && y < H && !hole.has(y * W + x) && src[y][x] !== ".";
  for (const i of hole) {
    const x = i % W, y = Math.floor(i / W);
    const order = fill === "below" ? [[0, 1], [-1, 0], [1, 0]] : [[-1, 0], [1, 0], [0, 1]];
    // A one-char fill is the body under the part: in profile a limb lies over the torso.
    const n = fill === "none" || fill.length === 1 ? null : order.find(([ox, oy]) => free(x + ox, y + oy));
    g[y][x] = n ? src[y + n[1]][x + n[0]] : fill.length === 1 ? fill : ".";
  }
  for (const [x, y, ch] of taken) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && nx < W && ny >= 0 && ny < H) g[ny][nx] = ch;
  }
}

function pose(war, a, f) {
  const g = cells(war, f.side).map((r) => r.split(""));
  const inRows = (y, r) => !r || (y >= r[0] && y <= r[1]);
  const inCols = (x, c) => !c || (x >= c[0] && x <= c[1]);
  // A stride: each leg (a box of cells) lifts on its own, the hem swings, the body rides a pixel up.
  for (const l of f.legs ?? []) move(g, (x, y, ch) => inRows(y, l.rows) && inCols(x, l.cols) && (!l.chars || l.chars.includes(ch)), l.dx ?? 0, l.dy ?? 0, "none");
  // Parts moved on their own (an arm, a shoulder, a leg): a box of cells, moved whole, nothing filled in.
  for (const m of f.moves ?? []) move(g, (x, y, ch) => inRows(y, m.rows) && inCols(x, m.cols) && (!m.chars || m.chars.includes(ch)), m.dx ?? 0, m.dy ?? 0, m.to ?? "none");
  if (f.hem) move(g, (x, y) => inRows(y, f.hem.rows), f.hem.dx, 0, "side");
  if (f.lift) move(g, (x, y, ch) => f.lift.chars.includes(ch) && inRows(y, f.lift.rows), f.lift.dx ?? 0, f.lift.dy ?? 0, "below");
  if (f.bob) move(g, (x, y) => y < f.bob.above, 0, -f.bob.by, "below");
  if (f.head) move(g, (x, y, ch) => a.head.chars.includes(ch) && inRows(y, a.head.rows) && inCols(x, a.head.cols), f.head[0], f.head[1], "below");
  if (f.gear) move(g, (x, y, ch) => a.gear.chars.includes(ch) && inRows(y, a.gear.rows) && inCols(x, a.gear.cols), f.gear[0], f.gear[1], "side");
  // Sinks to the knees or the ground: the body above a row drops onto the legs. The weapon is kept
  // whole (moved by carry, drawn last) so it never loses pixels under the body.
  if (f.sink) {
    const k = f.sink.keep ?? "";
    move(g, (x, y, ch) => y < (f.sink.above ?? 26) && !k.includes(ch), 0, f.sink.by, "none");
    if (k) move(g, (x, y, ch) => k.includes(ch), 0, f.sink.carry ?? 0, "none");
  }
  if (f.band || f.lean) move(g, (x, y) => y < war.waist, f.lean ?? 0, f.band ?? 0, "below");
  if (f.blink) for (const r of g) for (let x = 0; x < W; x++) if (a.eyes.chars.includes(r[x])) r[x] = a.eyes.to;
  // hide: the weapon leaves, and the body it covered closes over the gap; drop: it just leaves.
  if (f.hide) move(g, (x, y, ch) => f.hide.includes(ch), 0, -999, "side");
  for (const d0 of f.drop ? [].concat(f.drop) : []) { const d = typeof d0 === "string" ? { chars: d0 } : d0; g.forEach((r, y) => { if (inRows(y, d.rows)) for (let x = 0; x < W; x++) if (d.chars.includes(r[x]) && inCols(x, d.cols)) r[x] = d.to ?? "."; }); }
  // loose: the gear off his main drawing, laid over a view without it, so what it covered stays whole
  // (a gun thrown down). His hands are the view's own.
  if (f.loose) cells(war).forEach((r, y) => { for (let x = 0; x < W; x++) {
    const nx = x + f.loose[0], ny = y + f.loose[1];
    if (a.gear.chars.includes(r[x]) && !(a.gear.hands ?? "").includes(r[x]) && inRows(y, a.gear.rows) && inCols(x, a.gear.cols) && nx >= 0 && nx < W && ny >= 0 && ny < H) g[ny][nx] = r[x];
  } });
  return g.map((r) => r.join(""));
}

const cache = new Map();
function render(war, f, flick, cw) {
  useSize(war);
  cw ??= W + 6;
  const key = war.name + JSON.stringify(f) + flick + cw;
  if (cache.has(key)) return cache.get(key);
  const CW = cw;
  const a = ANIM[war.name];
  const recolor = { ...(f.glow ? a.glow : {}), ...(f.recolor ?? {}) };
  const regions = { ...war.regions };
  for (const [ch, c] of Object.entries(recolor)) regions[ch] = flat(c);
  const lamp = "lamp" in f ? f.lamp : war.lamp;
  // The floor holds the feet: a body dropped past the tile's bottom (a dip, a stomp) presses down onto
  // its feet, the legs a step shorter, instead of losing its lowest rows.
  // Measured on the shaded body: its outline is a row below the feet.
  let g = pose(war, a, f), bodyDy = f.dy ?? 0;
  let px = shade({ ...war, regions, lamp }, flick, g).slice();
  let low = -1;
  for (let i = px.length - 1; i >= 0; i--) if (px[i]) { low = Math.floor(i / W); break; }
  const over = Math.min(bodyDy, low + bodyDy - (H - 1));
  if (over > 0) {
    // The feet's lowest rows stay; everything above them comes down.
    const p = g.map((r) => r.split("")), feet = g.reduce((b, r, y) => (/[^.]/.test(r) ? y : b), -1);
    for (let y = feet - over; y >= 0; y--) for (let x = 0; x < W; x++) if (g[y][x] !== ".") { p[y + over][x] = g[y][x]; if (y < over || g[y - over][x] === ".") p[y][x] = "."; }
    g = p.map((r) => r.join("")); bodyDy -= over;
    px = shade({ ...war, regions, lamp }, flick, g).slice();
  }
  // dissolve [k, edge]: the cells under k burn away, the next ones glow in the edge colour (fly's transformation).
  if (f.dissolve) { const [k, edge] = f.dissolve; for (let i = 0; i < px.length; i++) if (px[i]) { const h = hash01(i % W, Math.floor(i / W)); if (h < k) px[i] = null; else if (edge && h < k + 0.12) px[i] = edge; } }
  const out = new Array(CW * CH).fill(null);
  // under: pictures beneath the body, such as wings spread behind it; they move with the body.
  if (f.under) drawVfx(out, CW, f.under.map((v) => (v[0] === "dots" ? [v[0], v[1], ...v.slice(2).map((n, i) => n + (i % 2 ? (f.dy ?? 0) : (f.dx ?? 0)))] : v)), flick);
  // behind: the drawn gear goes under the body, a weapon carried by the far hand in profile.
  if (f.behind) drawGear(out, CW, f.draw ?? [], (f.dx ?? 0), (f.dy ?? 0), war);
  for (let i = 0; i < px.length; i++) {
    if (!px[i]) continue;
    const x = (i % W) + PADX + (f.dx ?? 0), y = Math.floor(i / W) + M + bodyDy;
    if (x >= 0 && x < CW && y >= 0 && y < CH) out[y * CW + x] = px[i];
  }
  // Weapons and limbs drawn in a pose, outlined like the body; then light and magic, unoutlined.
  if (!f.behind) drawGear(out, CW, f.draw ?? [], (f.dx ?? 0), (f.dy ?? 0), war);
  drawVfx(out, CW, f.vfx ?? [], flick);
  // The island draws its own marks over a head; here they show where they would sit.
  const ink = [];
  for (const [name, gx, gy, tint] of f.fx ?? []) {
    const G = GLYPHS[name];
    G.g.forEach((row, yy) => [...row].forEach((c, xx) => {
      const x = gx + xx + PADX, y = gy + yy + M;
      if (c === "X" && x >= 0 && x < CW && y >= 0 && y < CH) { out[y * CW + x] = tint ?? G.c; ink.push([x, y]); } // a tint gives a mark the warrior's own colour
    }));
  }
  for (const [x, y] of ink) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && nx < CW && ny >= 0 && ny < CH && !out[ny * CW + nx]) out[ny * CW + nx] = K;
  }
  cache.set(key, out);
  return out;
}

function frameAt(clip, t) {
  const total = clip.frames.reduce((s, f) => s + f.ms, 0);
  // A one-shot clip holds its last frame; the preview replays it after a rest.
  let left = clip.loop ? t % total : t % (total + 1200);
  for (let i = 0; i < clip.frames.length; i++) {
    if (left < clip.frames[i].ms) return [clip.frames[i], i];
    left -= clip.frames[i].ms;
  }
  return [clip.frames[clip.frames.length - 1], clip.frames.length - 1];
}

// Every clip of a warrior, in one place for the page, act.html and the exporter (they drifted when
// each assembled its own; the exporter's put the generic run and done over his own): the generic
// poses, then his own over them, his attack in its wide tile.
function clipSetOf(war) {
  const n = war.name;
  return {
    ...clips(ANIM[n]), signature: { loop: true, cw: Math.round(AW * (war.k ?? 1)), frames: ACTIONS[n] }, run: { loop: true, frames: runFrames(RUN[n]) },
    done: { loop: false, frames: DONE[n] }, idle: { loop: true, frames: IDLE[n] }, sleep: { loop: true, frames: SLEEP[n] },
    approval: { loop: true, frames: APPROVAL[n] }, search: { loop: true, frames: SEARCH[n] }, fail: { loop: true, frames: FAIL[n] },
    hello: { loop: true, frames: HELLO[n] }, ...(UNIQUE[n] ?? {}),
  };
}
