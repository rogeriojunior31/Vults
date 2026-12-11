// Fly: each warrior takes off the way he already did, then burns away into the flock's own vulture of
// his species (flock.js: the island's sprites and wingbeats, never redrawn), marked with what makes him
// him: the Knight's steel helm, the Pyromancer's fire, the Hunter's wolf hood, the Cleric's halo, the
// Sentinel's skull. The bird flies out of the tile and back in, and the warrior forms again.

// A stable 0..1 per cell: the order in which a body burns away and a bird burns in.
const hash01 = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };

// The fly tile is wide enough for the condor's wings; the warrior stands in its middle.
const FLY_W = 96, FLY_DX = 33;

// Per warrior: his species in the flock, colours over its wings (by flick), marks drawn from the neck
// (nx, ny) in the part, his power round the bird in flight (aura: neck and tail in the tile), the
// essence he burns into, and his trail. The head is always his own (headOf).
const scatter = (cx, cy, rx, ry, n, seed) => Array.from({ length: n }, (_, k) => [
  Math.round(cx + rx * 0.25 - hash01(k, seed) * rx * 1.25), // behind him: he flies to the right
  Math.round(cy + (hash01(seed, k + 7) * 2 - 1) * ry),
]).flat();
const BIRDS = {
  "Carrion Knight": {
    id: "atratus", edge: ["#5e1c24"], essence: ["#3b3a46", "#a33a3c"], trail: ["#55545f", "#80292f"],
    colours: () => ({ j: "#bcc6d2", z: "#7d8796" }), // the pale wingtips turn to steel
    marks: (P, nx, ny, bottom, f) => {
      for (let k = 0; k < 5; k++) { // his red rag, two tattered strands streaming back and fluttering
        const sway = (k + f) % 3 === 0 ? 1 : 0;
        P(nx - Math.floor(k / 2) - sway, bottom + 1 + k, k > 2 ? "#5e1c24" : "#a33a3c");
        if (k < 3) P(nx + 1 - k - sway, bottom + 1 + k, "#80292f");
      }
    },
    // A shadow of carrion crows' embers: dark red sparks drift off him.
    aura: (nx, ny, w, f) => [["dots", "#a33a3c", ...scatter(nx, ny + 3, w / 2, 7, 5, f % 4)], ["dots", "#5e1c24", ...scatter(nx, ny + 4, w / 2 + 2, 8, 6, 9 + (f % 4))]],
  },
  "Ash Pyromancer": {
    id: "gypaetus", edge: ["#a8261a", "#5e1c10"], essence: ["#fbb43a", "#ec6a1e"], trail: ["#fbb43a", "#ec6a1e", "#a8261a"],
    // The bearded vulture on fire: the wing edges burn, the tips flicker.
    colours: (f) => ({ i: "#fbb43a", s: "#ec6a1e", j: f % 2 ? "#fff1a8" : "#fbb43a", z: f % 2 ? "#ec6a1e" : "#a8261a", b: "#4a2016" }),
    marks: () => {},
    flames: true,
    // Heat and sparks rising off the whole bird.
    aura: (nx, ny, w, f) => [["dots", "#fbb43a", ...scatter(nx, ny - 2, w / 2, 5, 7, f % 5)], ["dots", "#a8261a", ...scatter(nx, ny - 4, w / 2 - 2, 4, 5, 20 + (f % 5))]],
  },
  "Dusk Hunter": {
    id: "aura", edge: ["#22263a"], essence: ["#3c4662", "#ff9a2a"], trail: ["#3c4662", "#701e28"],
    colours: () => ({ v: "#3c4662" }), // the flight feathers turn to the black wolf's fur
    marks: () => {},
    // The dusk goes with him: dark fur drifting off the wings and a few embers.
    aura: (nx, ny, w, f) => [["dots", "#22263a", ...scatter(nx, ny + 3, w / 2 + 3, 9, 6, f % 4)], ["dots", "#ff9a2a", ...scatter(nx, ny + 1, w / 2, 6, 3, 11 + (f % 4))]],
  },
  "Pale Sun Cleric": {
    id: "papa", edge: ["#d0a64a", "#8a6a2a"], essence: ["#fff1a8", "#f2d98a"], trail: ["#fff1a8", "#f2d98a", "#d0a64a"],
    // The king vulture blessed: white turns to sunlit gold, the black fingers to gilded ones.
    colours: (f) => ({ b: "#fff1c8", i: f % 2 ? "#fff6dc" : "#fff1c8", j: "#f2d98a", z: "#d0a64a", B: "#4a3a1e" }),
    marks: () => {},
    // He radiates: the halo glints, and motes of light shed off the wings.
    aura: (nx, ny, w, f) => [
      ["dots", f % 2 ? "#fff6c8" : "#d0a64a", nx - 2, ny - 6, nx + 2, ny - 6, ...(f % 2 ? [nx, ny - 8] : [nx - 3, ny - 7, nx + 3, ny - 7])],
      ["dots", "#fff6c8", ...scatter(nx, ny + 4, w / 2 + 1, 9, 6, f % 3)],
    ],
  },
  "Ossuary Sentinel": {
    id: "vultur", edge: ["#3a6a5c", "#24443a"], essence: ["#d4ccb2", "#e8463c"], trail: ["#d4ccb2", "#a39a80"],
    // The condor's wings with bones in them: the white band and the fingers are bone.
    colours: () => ({ s: "#d4ccb2", j: "#f2ecdc", z: "#a39a80" }),
    marks: () => {},
    // The souls he keeps fly round him.
    aura: (nx, ny, w, f) => [["dots", "#9fe8d0", ...scatter(nx, ny + 3, w / 2 + 2, 9, 5, f % 4)], ["dots", "#5aa890", ...scatter(nx, ny + 3, w / 2 + 4, 10, 6, 11 + (f % 4))]],
  },
  "Vesper Astromancer": {
    id: "aegypius", edge: ["#2b3a7c", "#1c2554"], essence: ["#7cc4ff", "#cfe4ff"], trail: ["#cfe4ff", "#7cc4ff", "#3a6ad0"],
    // The monk vulture as the night sky: the coverts turn deep blue, the fingers starlit.
    colours: (f) => ({ s: "#2b3a7c", j: f % 2 ? "#cfe4ff" : "#7cc4ff", z: "#3a6ad0" }),
    // Stars sewn on the wings, as on his robe: they twinkle in turn.
    marks: (P, nx, ny, bottom, f) => {
      for (const [dx, dy, k] of [[-12, 4, 0], [-7, 5, 1], [9, 4, 1], [14, 5, 0], [-18, 3, 1], [19, 3, 0]]) P(nx + dx, ny + dy, (k + f) % 2 ? "#ffffff" : "#7cc4ff");
    },
    // A constellation travels with him: stars round the bird, two of them joined.
    aura: (nx, ny, w, f) => [["dots", "#cfe4ff", ...scatter(nx, ny + 2, w / 2 + 2, 8, 5, f % 4)], ["dots", "#3a6ad0", ...scatter(nx, ny + 3, w / 2 + 3, 9, 6, 13 + (f % 4))]],
  },
  "Thunderfist Colossus": {
    id: "gymnogyps", edge: ["#b8862a", "#5a4014"], essence: ["#fff1a8", "#ffd25a"], trail: ["#ffd25a", "#7c7b86", "#fff1a8"],
    // The thunder's bird: the wingtips crackle, the white coverts stay the condor's own.
    colours: (f) => ({ j: f % 2 ? "#fff1a8" : "#ffd25a", z: "#b8862a" }),
    // Sparks jump along the wings' leading edge.
    marks: (P, nx, ny, bottom, f) => {
      for (const [dx, dy] of [[-14, 3], [-8, 3], [8, 3], [14, 3], [-20, 2], [20, 2]].filter((_, i) => (i + f) % 2)) P(nx + dx, ny + dy, "#fff1a8");
    },
    // He flies in his own weather: a dark cloud's grey and lightning-yellow motes round him.
    aura: (nx, ny, w, f) => [["dots", "#ffd25a", ...scatter(nx, ny + 2, w / 2 + 2, 8, 5, f % 4)], ["dots", "#55545f", ...scatter(nx, ny - 3, w / 2, 4, 7, 17 + (f % 4))]],
  },
  "Avalanche Juggernaut": {
    id: "gyps-himalayensis", edge: ["#a8c8e8", "#5a7090"], essence: ["#f4f6fa", "#a8e0ff"], trail: ["#f4f6fa", "#c8d0dc", "#a8e0ff"],
    // The pale Gyps frosted over: the dark fingers rimed with ice.
    colours: (f) => ({ j: f % 2 ? "#f4f6fa" : "#e0f0ff", z: "#a8c8e8" }),
    // Snow lying along the top of the wings.
    marks: (P, nx, ny, bottom, f) => {
      for (const [dx, dy] of [[-16, 3], [-11, 3], [-6, 3], [6, 3], [11, 3], [16, 3]]) P(nx + dx, ny + dy, (dx + f) % 3 ? "#f4f6fa" : "#c8d0dc");
    },
    // A snowfall goes with him.
    aura: (nx, ny, w, f) => [["dots", "#f4f6fa", ...scatter(nx, ny + 2, w / 2 + 2, 9, 7, f % 4)], ["dots", "#a8c8e8", ...scatter(nx, ny + 4, w / 2 + 3, 9, 5, 21 + (f % 4))]],
  },
  "Gallows Headsman": {
    id: "torgos", edge: ["#9a1e1e", "#4a0e0e"], essence: ["#c8463a", "#9a1e1e"], trail: ["#9a1e1e", "#6a2a2a", "#bcc6d2"],
    // The lappet-faced vulture's dark wings, the fingers rusted red.
    colours: (f) => ({ j: f % 2 ? "#904228" : "#9a1e1e", z: "#4a0e0e" }),
    // Chain links hanging off the wings' leading edge, swinging in turn.
    marks: (P, nx, ny, bottom, f) => {
      for (const [dx, dy] of [[-13, 3], [-7, 4], [7, 4], [13, 3]]) { P(nx + dx, ny + dy + 1, "#bcc6d2"); P(nx + dx + (f % 2 ? 1 : -1), ny + dy + 2, "#4a505e"); }
    },
    // A red mist hangs round him.
    aura: (nx, ny, w, f) => [["dots", "#6a2a2a", ...scatter(nx, ny + 3, w / 2 + 2, 9, 8, f % 4)], ["dots", "#c8463a", ...scatter(nx, ny + 4, w / 2 + 3, 8, 4, 25 + (f % 4))]],
  },
  "Gravebell Warden": {
    id: "gyps-fulvus", edge: ["#8ef0e0", "#2a6a5c"], essence: ["#8ef0e0", "#c8a65a"], trail: ["#8ef0e0", "#4a8a74", "#c8a65a"],
    // The griffon's wings with the fingers lit by grave-light.
    colours: (f) => ({ j: f % 2 ? "#8ef0e0" : "#4a8a74", z: "#2a6a5c" }),
    // Small souls riding along the wings, flickering in turn.
    marks: (P, nx, ny, bottom, f) => {
      for (const [dx, dy, k] of [[-15, 3, 0], [-9, 4, 1], [9, 4, 0], [15, 3, 1]]) P(nx + dx, ny + dy, (k + f) % 2 ? "#e8fffa" : "#8ef0e0");
    },
    // His flock follows him: pale wisps and the lantern's motes.
    aura: (nx, ny, w, f) => [["dots", "#8ef0e0", ...scatter(nx, ny + 2, w / 2 + 2, 9, 6, f % 4)], ["dots", "#e8fffa", ...scatter(nx, ny + 4, w / 2 + 3, 9, 4, 29 + (f % 4))]],
  },
  "Caldera Forgemaster": {
    id: "vultur", edge: ["#ff6a1a", "#8a2a10"], essence: ["#ffb03a", "#ff6a1a"], trail: ["#ffb03a", "#ff6a1a", "#4a4450"],
    // The Andean condor out of the crater: the white band is ash, the fingers glow like cooling lava.
    colours: (f) => ({ s: "#c8c4cc", j: f % 2 ? "#ffb03a" : "#ff6a1a", z: "#8a2a10" }),
    // Embers falling off the wings' leading edge, in turn.
    marks: (P, nx, ny, bottom, f) => {
      for (const [dx, dy] of [[-14, 3], [-8, 4], [8, 4], [14, 3]]) P(nx + dx + (f % 2 ? 1 : 0), ny + dy + 1 + ((dx + f) % 2 ? 1 : 0), (dx + f) % 3 ? "#ff6a1a" : "#ffb03a");
    },
    // Smoke and sparks go up off him.
    aura: (nx, ny, w, f) => [["dots", "#4a4450", ...scatter(nx, ny + 3, w / 2 + 2, 9, 8, f % 4)], ["dots", "#ff8a2a", ...scatter(nx, ny + 2, w / 2, 7, 4, 31 + (f % 4))]],
  },
  "Totem Warchief": {
    id: "papa", edge: ["#3ea67a", "#1a4a3a"], essence: ["#7ad8a8", "#8ad060"], trail: ["#8ad060", "#467e32", "#7ad8a8"],
    // The king vulture of the forest: the black fingers turn to leaf green.
    colours: (f) => ({ j: f % 2 ? "#467e32" : "#6aa648", z: "#1e3a1c" }),
    // Leaves caught along the wings, fluttering in turn.
    marks: (P, nx, ny, bottom, f) => {
      for (const [dx, dy] of [[-13, 3], [-7, 4], [7, 4], [13, 3]]) { P(nx + dx, ny + dy + 1, "#8ad060"); P(nx + dx + (f % 2 ? 1 : -1), ny + dy + 2, "#467e32"); }
    },
    // Leaves and jade motes whirl round him.
    aura: (nx, ny, w, f) => [["dots", "#467e32", ...scatter(nx, ny + 3, w / 2 + 2, 9, 7, f % 4)], ["dots", "#7ad8a8", ...scatter(nx, ny + 2, w / 2, 7, 4, 41 + (f % 4))]],
  },
};

// Each warrior's head at the bird's scale, on the flock's own head (hhh / hHHHh / HHHEePp / wHHHRPp,
// over the neck's wHw), with what makes it his: the Knight's helm and crest, the Pyromancer's hood and
// flames, the Hunter's wolf hood, the Cleric's halo, the Sentinel's comb and white ruff. Column 4 of the last
// row is the middle of the neck.
const HEADS = {
  "Carrion Knight": { rows: [
    "...rr....", "...sSs...", "..sSSSs..", "..SkkySPp", "..wsSSsPp", "...wHw...",
  ], pal: { r: "#a33a3c", S: "#bcc6d2", s: "#7d8796", k: "#15141a", y: "#ffb347", P: "#5f5c58", p: "#d6ceb9", w: "#3d3d45", H: "#52525b" } },
  "Ash Pyromancer": { rows: [
    "...F.f...", "...dhh...", "..ddhHh..", "..dHkEePp", "..dHHHbPp", "...wHw...",
  ], pal: { f: "#ec6a1e", F: "#fbb43a", d: "#6a3a24", h: "#f6ecd6", H: "#efe2c4", k: "#17181b", E: "#d43a2e", e: "#f3e7c0", P: "#5b5a5c", p: "#3a393b", b: "#2a282e", w: "#16130f" } },
  "Dusk Hunter": { rows: [
    "...f.f...", "..dffddd.", "..dyddddn", ".dHHHeEPp", ".dwHHHRPp", "..dwHw...",
  ], pal: { f: "#3c4662", d: "#22263a", y: "#ff9a2a", n: "#08080c", H: "#a82c28", e: "#f2e8d0", E: "#120e10", P: "#bcae8c", p: "#ece2c6", R: "#6a1a1c", w: "#6a1a1c" } },
  "Pale Sun Cleric": { rows: [
    "...ggg...", ".........", "...hhh...", "..hHHHhc.", "..HHeEqqp", "..rRHHq.p", "...tyt...",
  ], pal: { g: "#f2d98a", h: "#4e3a68", H: "#7a5a98", e: "#d2302f", E: "#f6f1e6", c: "#f7a12b", q: "#3a3240", p: "#e8582f", r: "#d9452f", R: "#f0952e", t: "#f0952e", y: "#f7c84a" } },
  "Ossuary Sentinel": { rows: [
    "...kk....", "...kkh...", "..hHHHh..", "..HHHEeBB", "..wHHHDBb", ".rrwHwrr.",
  ], pal: { k: "#b03440", h: "#4a3238", H: "#7a5a60", E: "#ff5a3c", e: "#f2f2f6", B: "#e8dcc0", b: "#b0a488", D: "#6a5a60", w: "#3a2a30", r: "#f2f2f6" } },
  // The monk vulture's dark head in a pointed cowl rimmed with silver, its tip falling back with a star on it.
  "Vesper Astromancer": { rows: [
    "S........", ".QC......", "..QCcc...", "..QTTTTd.", "..TGhhfPk", "..TgefKkk", "..cTggcc.",
  ], pal: { S: "#cfe4ff", Q: "#4a62b4", C: "#2a3a80", c: "#1a2456", d: "#0c1030", T: "#c4cede", G: "#4a3e36", g: "#2e2620", h: "#6e6480", f: "#4e4458", e: "#7cc4ff", P: "#a8b0e0", K: "#4a4248", k: "#1e1a1c" } },
  // The condor's bare orange head over its black ruff, a spark in the eye.
  "Thunderfist Colossus": { rows: [
    "...hhh...", "..hHHHh..", "..HHHeHpp", "..nHHHHp.", ".RRwHwRR.",
  ], pal: { h: "#efa27a", H: "#e8894a", e: "#ffd25a", p: "#e9d6b0", n: "#c65a3c", w: "#c65a3c", R: "#1d1d22" } },
  // The Himalayan vulture's pale down and blue face, snow on its crown.
  "Avalanche Juggernaut": { rows: [
    "..SSS....", "..hhhh...", ".hHwwEPpp", "..HwwwPp.", "..uuHuu..", "...uHu...",
  ], pal: { S: "#f4f6fa", h: "#faf8f2", H: "#efe6c8", w: "#a8c0e0", E: "#2a1a10", P: "#8a7a60", p: "#cfc2a2", u: "#cdb58e" } },
  // The lappet-faced vulture's bare red head and its folds, the great pale beak hooked dark, the brown ruff.
  "Gallows Headsman": { rows: [
    "...hhh...", "..hHHHh..", ".nHHHEPpp", ".nhHHHPPd", ".nnhnn...", "..OoOoO..",
  ], pal: { h: "#ea7a60", H: "#c8463a", n: "#9a2a28", E: "#1a0a08", P: "#c4b08a", p: "#e2d0aa", d: "#3a2e26", O: "#5a4a40", o: "#7a6a5e" } },
  // The griffon's pale face in a grey wool hood, the eye lit cyan, the hooked beak, the fleece collar.
  "Gravebell Warden": { rows: [
    "...zzz...", "..zYzzz..", ".zzhehpp.", ".zzhhhPpK", ".zzWWWz..", ".JWWWWWJ.",
  ], pal: { z: "#434a5a", Y: "#636b7e", h: "#d8d0ba", e: "#8ef0e0", p: "#a8966e", P: "#7a6c52", K: "#1a1714", W: "#dcd4be", J: "#2a2e3a" } },
  // The condor's dark head and comb, the eye lit like an ember, the white ash ruff under it.
  "Caldera Forgemaster": { rows: [
    "..cc.....", ".cCcc....", ".HHHHH...", ".HHHEePpp", ".HHHHHPp.", ".WwWHWw..",
  ], pal: { c: "#3a282c", C: "#56383e", H: "#7a5a5a", E: "#120c0c", e: "#ffb03a", P: "#e8d8c0", p: "#c4a89a", W: "#ecebef", w: "#c8c4cc" } },
  // The king vulture's painted head: orange crown, purple and red, the orange wattle on the beak.
  "Totem Warchief": { rows: [
    "..TTT....", ".TTTTTO..", ".QQEeQOO.", ".QQQQRRRu", ".PPPPRu..", "..YwHwY..",
  ], pal: { T: "#e2572a", O: "#f0902e", Q: "#9a5aa8", E: "#f4f0ea", e: "#d0302a", R: "#c8463a", u: "#5a4a52", P: "#6a3a7a", Y: "#f2c04a", w: "#f2c04a", H: "#f4f0ea" } },
};
function headOf(name) {
  const { rows, pal } = HEADS[name], cells = [];
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch]) cells.push([x - 4, y - rows.length + 1, pal[ch]]); }));
  return { cells };
}
// One flock part as dots, centred on (cx, cy), seen up to `reveal` (0..1) with the cells about to
// appear in the edge colour. The flock's body and wings stay as drawn; the head is the warrior's own.
function bird(name, part, cx, cy, reveal = 1, edge = null, flick = 0) {
  const b = BIRDS[name], f = FLOCK[b.id], g = f.parts[part], pal = { ...f.palette, ...b.colours(flick) };
  const w = Math.max(...g.map((r) => r.length)), x0 = Math.round(cx - w / 2), y0 = Math.round(cy - g.length / 2);
  const cells = new Map(), P = (x, y, c) => cells.set(`${x},${y}`, c);
  g.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== "." && pal[ch]) P(x, y, pal[ch]); }));
  const hy = g.findIndex((r) => r.includes("hhh")), hx = g[hy].indexOf("hhh") + 1;
  const ny = g.findIndex((r) => r.includes("wHw")), nx = g[ny].indexOf("wHw") + 1;
  const bottom = g.reduce((last, r, y) => (r.replace(/\./g, "") ? y : last), 0);
  if (b.flames) for (let x = 0; x < w; x++) { // flames licking up off the top of the wings
    const top = g.findIndex((r) => r[x] && r[x] !== ".");
    if (top >= 0 && Math.abs(x - nx) > 6 && (x * 7 + flick * 3) % 4 === 0) {
      P(x, top - 1, (x + flick) % 3 ? "#ec6a1e" : "#fbb43a");
      if ((x + flick) % 2) P(x, top - 2, "#fff1a8");
    }
  }
  // The flock's small head leaves; his own sits on the bird's neck, outlined like the bird.
  for (let y = hy; y <= ny; y++) for (let x = nx - 4; x <= nx + 6; x++) if ("hHEePpRwo".includes(g[y]?.[x] ?? ".")) cells.delete(`${x},${y}`);
  const head = headOf(name).cells.map(([x, y, c]) => [nx + x, ny + y, c]);
  for (const [x, y, c] of head) P(x, y, c);
  for (const [x, y] of head) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!cells.has(`${x + dx},${y + dy}`)) P(x + dx, y + dy, f.palette.K);
  b.marks(P, nx, ny, bottom, flick);
  const by = {};
  for (const [k, c] of cells) {
    const [x, y] = k.split(",").map(Number), gx = x0 + x, gy = y0 + y, h = hash01(gx, gy);
    if (h > reveal) continue;
    const col = edge && h > reveal - 0.14 ? edge : c;
    (by[col] ??= []).push(gx, gy);
  }
  // His aura hugs the bird's outline: a line of his colour, and for the strong ones a dithered second.
  const glow = [];
  if (reveal >= 1 && b.edge) b.edge.forEach((c, ring) => {
    const out = [];
    for (const k of cells.keys()) {
      const [x, y] = k.split(",").map(Number);
      for (let dy = -ring - 1; dy <= ring + 1; dy++) for (let dx = -ring - 1; dx <= ring + 1; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring + 1 || cells.has(`${x + dx},${y + dy}`)) continue;
        if (ring && (x + dx + y + dy + flick) % 2) continue;
        out.push(x0 + x + dx, y0 + y + dy);
      }
    }
    glow.push(["dots", c, ...out]);
  });
  // His power round the whole bird, behind it.
  const aura = reveal >= 1 && b.aura ? b.aura(x0 + nx, y0 + ny, w, flick, x0, y0 + bottom) : [];
  return [...glow.reverse(), ...aura, ...Object.entries(by).map(([c, xy]) => ["dots", c, ...xy])];
}

// What the bird leaves behind it: ash, embers, leaves, motes or bone dust.
const trail = (name, cx, cy, half, flick) => {
  const t = BIRDS[name].trail, x = cx - half - 2;
  return [["dots", t[flick % t.length], x, cy, x - 3, cy + 2], ["dots", t[(flick + 1) % t.length], x - 2, cy - 2, x - 6, cy + 1]];
};

// A frame of the warrior's own take-off, moved into the middle of the wide tile (his effects with him).
function centred(f) {
  const sx = (it) => {
    const [kind, ...a] = it;
    if (kind === "dots") return [kind, a[0], ...a.slice(1).map((v, i) => (i % 2 ? v : v + FLY_DX))];
    if (kind === "trail") return [kind, a[0] + FLY_DX, a[1], a[2] + FLY_DX, ...a.slice(3)];
    if (kind === "pillar") return [kind, a[0] + FLY_DX, a[1] + FLY_DX, ...a.slice(2)];
    return [kind, a[0] + FLY_DX, ...a.slice(1)];
  };
  return { ...f, dx: (f.dx ?? 0) + FLY_DX, vfx: f.vfx?.map(sx), fx: f.fx?.map(([n, x, y, t]) => [n, x + FLY_DX, y, t]) };
}

function transformFly(war, rise, land) {
  const name = war.name, b = BIRDS[name], [e1, e2] = b.essence, f = FLOCK[b.id];
  const rest = f.parts.glide ? "glide" : "glide_v"; // the turkey vulture glides only in its V
  // Take-off: the warrior's own flight, up to the top of it.
  const top = Math.min(...rise.map((fr) => fr.dy ?? 0)), at = rise.findIndex((fr) => (fr.dy ?? 0) === top);
  const up = rise.slice(0, at + 1).map(centred), dy = top;
  const k = war.k ?? 1, cx = Math.round(14 * k) + FLY_DX, cy = Math.round(14 * k) + dy; // where the bird forms: over his chest at the top of the leap
  const last = up[up.length - 1];
  // A brute keeps his whole top pose (arms up, legs tucked) while he burns into the bird.
  const hold = { dx: FLY_DX, dy, head: last.head, lean: last.lean, ...(war.era === 2 ? { moves: last.moves, legs: last.legs, band: last.band, gear: last.gear, side: last.side } : {}) };
  const flat = Object.fromEntries(Object.keys(war.regions).map((ch) => [ch, e1]));
  const form = (k, ms, extra = [], fl = 0) => ({ ...hold, dissolve: [k, e2], vfx: [...bird(name, rest, cx, cy, k, e2, fl), ...extra], ms });

  // The flight: the flock's own clip, beat for beat, carried out of the tile to the right and back in
  // from the left to where it started. Long glides are cut into steps so the bird keeps moving.
  const w = Math.max(...f.parts[rest].map((r) => r.length)), travel = FLY_W + w, speed = 0.04;
  const flight = [];
  let dist = 0, i = 0, n = 0;
  while (dist < travel) {
    const [part, ms, fdy] = f.fly[i % f.fly.length];
    for (let left = ms; left > 0 && dist < travel; n++) {
      const step = Math.min(left, 120);
      left -= step; dist = Math.min(travel, dist + step * speed);
      let x = cx + dist;
      if (x > FLY_W + w / 2) x -= travel; // gone off the right; coming back in from the left
      flight.push({ dissolve: [1], dx: FLY_DX, vfx: [...trail(name, x, cy + fdy, w / 2, n), ...bird(name, part, x, cy + fdy, 1, null, n)], ms: step });
    }
    i++;
  }
  return { loop: true, cw: FLY_W, frames: [
    ...up,
    // The change: he glows his own colour, then burns away from the edges while the bird burns in.
    { ...hold, recolor: flat, glow: 1, vfx: [["ring", cx, cy, 9, 9, e2, false]], ms: 140 },
    form(0.2, 110, [["burst", cx, cy, 6, e1]]),
    form(0.4, 110),
    form(0.6, 110, [["dots", e1, cx - 9, cy - 6, cx + 10, cy - 4, cx - 7, cy + 7, cx + 8, cy + 9]]),
    form(0.8, 110),
    { ...hold, dissolve: [1], vfx: [...bird(name, rest, cx, cy, 1, e2), ["ring", cx, cy, 13, 9, e1, false]], glow: 1, ms: 140 },
    ...flight,
    // Home: it glides in over the spot, and the warrior forms back out of it.
    { ...hold, dissolve: [1], vfx: bird(name, rest, cx, cy, 1, null, 1), ms: 200 },
    form(0.8, 110, [["burst", cx, cy, 5, e1]], 1),
    form(0.55, 110, [], 1),
    form(0.3, 110, [], 1),
    form(0.08, 110, [], 1),
    { ...hold, recolor: flat, glow: 1, vfx: [["ring", cx, cy, 10, 10, e2, false]], ms: 120 },
    ...(land ? land.map(centred) : [{ dx: FLY_DX, dy: Math.round(dy / 2), ms: 110 },
    { dx: FLY_DX, band: 1, vfx: [["puff", Math.round(6 * k) + FLY_DX, Math.round(34 * k), 1], ["puff", Math.round(20 * k) + FLY_DX, Math.round(34 * k), 1]], ms: 200 },
    { dx: FLY_DX, ms: 600 }]),
  ] };
}

// What a warrior does to his flight once it is the bird and back (finish.js runs it), such as wings
// that beat until the change's first frame: before the transformation there is no change to find.
const AFTER_FLY = {};
