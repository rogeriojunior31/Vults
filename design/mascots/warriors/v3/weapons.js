// One weapon per warrior, taken from its drawn sprite: the cells of its own chars, shaded as in the
// resting pose. A pose never redraws it; it places that same sprite at a hand, turned to an angle
// (nearest-pixel at each output pixel's centre, so it keeps its length, width, guard and colours).
const WEAPONS = {
  "Carrion Knight": { name: "greatsword", chars: "sgq", pivot: [15, 19], angle: 90 },
  "Dusk Hunter": { name: "glaive", chars: "xXSZWij", pivot: [23.5, 20], angle: -90 },
  "Pale Sun Cleric": { name: "mace", chars: "xXjvY", pivot: [23.5, 19], angle: -90 },
  // The hand at rest covers the shaft: `fill` [x, y0, y1, ch] puts back the wood it hides.
  "Ossuary Sentinel": { name: "spear", chars: "xXzPp", pivot: [6.5, 18], angle: -90, fill: [6, 13, 18, "x"] },
};

const spriteCache = new Map();
function weaponSprite(war) {
  if (spriteCache.has(war.name)) return spriteCache.get(war.name);
  const w = WEAPONS[war.name], g = cells(war), px = shade(war, 0, g), cellsOf = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ch = g[y][x];
    if (w.chars.includes(ch) && (!w.cols || (x >= w.cols[0] && x <= w.cols[1]))) cellsOf.push([x, y, px[y * W + x]]);
  }
  const drawn = cellsOf.slice(); // as the resting pose shows it, the check's measure
  if (w.fill) {
    const [fx, y0, y1, ch] = w.fill, at = g.flatMap((r, y) => [...r].map((c, x) => (c === ch ? px[y * W + x] : null))).find(Boolean);
    for (let y = y0; y <= y1; y++) if (!cellsOf.some(([x, yy]) => x === fx && yy === y)) cellsOf.push([fx, y, at]);
  }
  const map = new Map(cellsOf.map(([x, y, c]) => [x + "," + y, c]));
  const s = { w, cells: cellsOf, drawn, map };
  spriteCache.set(war.name, s);
  return s;
}

// The weapon with its pivot (the grip, between pixels) at (hx, hy), its blade pointing at `ang` degrees.
function weaponAt(war, hx, hy, ang) {
  const s = weaponSprite(war), [px, py] = s.w.pivot, t = R2(ang - s.w.angle), cos = Math.cos(t), sin = Math.sin(t);
  let reach = 0;
  for (const [x, y] of s.cells) reach = Math.max(reach, Math.hypot(x + 0.5 - px, y + 0.5 - py));
  const out = [];
  for (let Y = Math.floor(hy - reach - 1); Y <= hy + reach + 1; Y++) for (let X = Math.floor(hx - reach - 1); X <= hx + reach + 1; X++) {
    const dx = X + 0.5 - hx, dy = Y + 0.5 - hy;
    const sx = Math.floor(px + dx * cos + dy * sin + 1e-6), sy = Math.floor(py - dx * sin + dy * cos + 1e-6);
    const c = s.map.get(sx + "," + sy);
    if (c) out.push([X, Y, c]);
  }
  return out;
}

// Pixels, length and colours of a set of weapon cells.
function weaponStats(pts) {
  let len = 0;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) len = Math.max(len, Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]));
  return { n: pts.length, len, colours: new Set(pts.map((p) => p[2]).filter(Boolean)) };
}

// Every frame of every clip: the weapon it shows is the drawn one, the same size and the same colours.
function weaponCheck(war, set) {
  const s = weaponSprite(war), base = weaponStats(s.drawn), a = ANIM[war.name], fails = [];
  let frames = 0;
  for (const [name, clip] of Object.entries(set)) clip.frames.forEach((f, i) => {
    // A view of his own ("bare", "front") slings the weapon on purpose: nothing of it to compare.
    if (f.side && !(f.draw ?? []).some((d) => d[0] === "weapon")) return;
    const drawn = (f.draw ?? []).find((d) => d[0] === "weapon");
    let st;
    if (drawn) st = weaponStats(weaponAt(war, drawn[1], drawn[2], drawn[3]));
    else {
      // Still in the drawing: its cells as this pose leaves them (moved whole, or covered by a hand).
      const g = pose(war, a, f), pts = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (s.w.chars.includes(g[y][x]) && (!s.w.cols || (x >= s.w.cols[0] - 2 && x <= s.w.cols[1]))) pts.push([x, y, null]);
      st = weaponStats(pts);
      if (!pts.length) { fails.push(`${name} ${i + 1}: no weapon`); frames++; return; }
    }
    frames++;
    const why = [];
    if (st.n < base.n * 0.85 || st.n > base.n * 1.2) why.push(`${st.n} px of ${base.n}`);
    if (Math.abs(st.len - base.len) > 1.5) why.push(`length ${st.len.toFixed(1)} of ${base.len.toFixed(1)}`);
    const foreign = [...st.colours].filter((c) => !base.colours.has(c));
    if (foreign.length) why.push(`${foreign.length} colours not its own`);
    if (why.length) fails.push(`${name} ${i + 1}: ${why.join(", ")}`);
  });
  return { weapon: s.w.name, base, frames, fails };
}
// The same weapon in every frame: a line per armed warrior, the frames that fail named.
function weaponLine(war, set) {
  if (!WEAPONS[war.name]) return "";
  const r = weaponCheck(war, set);
  return r.fails.length
    ? `Weapon: ${r.fails.length} of ${r.frames} frames change the ${r.weapon}: ${r.fails.join("; ")}`
    : `Weapon: the same ${r.weapon} (${r.base.n} px, ${r.base.colours.size} colours) in all ${r.frames} frames`;
}

// The Pyromancer's flame as drawn (rows 2-10 over the raised hand), so a second hand can hold the same fire.
let flameCache = null;
function flameCells(war) {
  if (flameCache) return flameCache;
  const g = cells(war), px = shade(war, 0, g);
  flameCache = [];
  for (let y = 0; y <= 10; y++) for (let x = 19; x < W; x++) if ("ROYW".includes(g[y][x])) flameCache.push([x, y, px[y * W + x]]);
  return flameCache;
}
