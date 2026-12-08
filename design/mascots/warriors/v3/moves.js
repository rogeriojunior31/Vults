// run: a stride in place, each warrior carrying its gear its own way. done: one signature each.
const RUN = {
  "Carrion Knight": {
    back: { rows: [25, 35], cols: [6, 12], chars: "lnLf" }, front: { rows: [25, 35], cols: [15, 22], chars: "lnf" }, top: 25, dust: [6, 18],
    // Charges with the greatsword raised forward.
    extra: { hide: "sgqm", draw: KW(22, 17, -55) },
  },
  "Ash Pyromancer": { back: { rows: [35, 35], cols: [5, 10] }, front: { rows: [35, 35], cols: [12, 18] }, hem: [29, 34], top: 22, dust: [6, 14] },
  "Dusk Hunter": { back: { rows: [28, 34], cols: [6, 11], chars: "mF" }, front: { rows: [28, 34], cols: [12, 18], chars: "lf" }, top: 28, dust: [7, 14] },
  "Pale Sun Cleric": { back: { rows: [35, 35], cols: [6, 11] }, front: { rows: [35, 35], cols: [14, 19] }, hem: [29, 34], top: 22, dust: [7, 15] },
  "Ossuary Sentinel": {
    back: { rows: [26, 35], cols: [6, 12], chars: "mf" }, front: { rows: [32, 35], cols: [15, 21], chars: "lf" }, top: 32, dust: [7, 16],
    // The spear goes up at a slant so it never drags on the ground.
    extra: { hide: "xpn", draw: SP(8.5, 16, -70) },
  },
};

function runFrames(s) {
  if (s.k) return runFrames({ ...s, k: 0 }).map((f) => scaleFrame(f, s.k));
  const base = s.extra ?? {}, bob = { above: s.top, by: 1 }, up = s.hem ? 1 : 3;
  const speed = [["trail", -1, 14, 3, 14, "#55545f"], ["trail", 0, 22, 3, 22, "#55545f"]];
  // Passing frames lift one foot high and carry it; contact frames plant both feet a stride apart.
  const spread = [{ ...s.back, dx: -1 }, { ...s.front, dx: 1 }];
  return [
    { ...base, lean: 1, legs: [{ ...s.back, dx: -2, dy: -up }, { ...s.front, dx: 1 }], bob, hem: s.hem && { rows: s.hem, dx: -1 }, vfx: speed, ms: 110 },
    { ...base, lean: 1, legs: spread, vfx: [["puff", s.dust[0] - 2, 34, 2]], ms: 90 },
    { ...base, lean: 1, legs: [{ ...s.back, dx: -1 }, { ...s.front, dx: 2, dy: -up }], bob, hem: s.hem && { rows: s.hem, dx: 1 }, vfx: speed, ms: 110 },
    { ...base, lean: 1, legs: spread, vfx: [["puff", s.dust[1] + 2, 34, 2]], ms: 90 },
  ];
}

// The Pyromancer's other arm, raised from the hanging sleeve to beside the hood.
const LEFT_UP = { drop: { chars: "an", cols: [3, 7], rows: [14, 20] }, draw: [["arm", 6, 14, 3, 8, "rustD"], ["hand", 2, 7, "leather"]] };
const KNIGHT_UP = { hide: "sgqm", draw: KW(21, 10, -90) };
const CLERIC_UP = { drop: MACE, draw: CM(21.5, 6, -90) };
const SENT_UP = { hide: "xpn", gear: [0, -1], draw: SP(6.5, 10, -90) };
const SENT_DOWN = {}; // the spear back in its drawn place, butt on the ground

const DONE = {
  // Raises the greatsword to the sky: light runs up the blade and flares at the point.
  "Carrion Knight": [
    { ...KNIGHT_UP, ms: 200 },
    { ...KNIGHT_UP, glow: 1, vfx: [["burst", 21, 4, 2, "#eef3f7"]], ms: 110 },
    { ...KNIGHT_UP, glow: 1, vfx: [["burst", 21, -2, 3, "#eef3f7"]], ms: 130 },
    { ...KNIGHT_UP, glow: 1, vfx: [["burst", 21, -3, 4, "#fff1a8"], ["ring", 21, -3, 5, 5, "#bcc6d2", true]], ms: 220 },
    { ...KNIGHT_UP, glow: 1, ms: 500 },
    { ms: 500 },
  ],
  // Sets both hands on fire: the other hand goes up, catches the same flame, and both blaze together.
  "Ash Pyromancer": [
    { recolor: { O: "#fbb43a", Y: "#fff1a8" }, gear: [0, -1], ms: 160 },
    { ...LEFT_UP, draw: [...LEFT_UP.draw], fx: [["spark", 3, 5]], ms: 110 },
    { ...LEFT_UP, draw: [...LEFT_UP.draw, ["flame", 3, 6, 3]], lamp: { x: 3, y: 4, r: 8, c: "#ffa040" }, ms: 110 },
    { ...LEFT_UP, draw: [...LEFT_UP.draw, ["flame", 3, 6, 6]], lamp: { x: 3, y: 2, r: 11, c: "#ffa040" }, ms: 110 },
    { ...LEFT_UP, draw: [...LEFT_UP.draw, ["flame", 3, 6]], recolor: { O: "#fbb43a", Y: "#fff1a8", W: "#ffffff" },
      vfx: [["burst", 3, -2, 4, "#ec6a1e"], ["burst", 24, -2, 4, "#ec6a1e"]], lamp: { x: 14, y: 2, r: 18, c: "#ffb050" }, glow: 1, ms: 140 },
    { ...LEFT_UP, draw: [...LEFT_UP.draw, ["flame", 3, 6]], recolor: { O: "#fbb43a", Y: "#fff1a8" },
      vfx: [["ring", 3, 1, 5, 5, "#fbb43a", true], ["ring", 24, 1, 5, 5, "#fbb43a", true], ["dots", "#fff1a8", 1, -5, 5, -6, 22, -5, 26, -6]], lamp: { x: 14, y: 2, r: 18, c: "#ffb050" }, glow: 1, ms: 200 },
    { ...LEFT_UP, draw: [...LEFT_UP.draw, ["flame", 3, 6]], vfx: [["dots", "#fbb43a", 0, -8, 6, -9, 21, -8, 27, -9], ["dots", "#ec6a1e", 3, -11, 24, -11]], lamp: { x: 14, y: 2, r: 16, c: "#ffa040" }, glow: 1, ms: 220 },
    { ...LEFT_UP, draw: [...LEFT_UP.draw, ["flame", 3, 6]], vfx: [["dots", "#a8261a", 2, -13, 25, -13]], lamp: { x: 14, y: 2, r: 16, c: "#ffa040" }, glow: 1, ms: 500 },
    { ...LEFT_UP, draw: [...LEFT_UP.draw, ["flame", 3, 6]], lamp: { x: 14, y: 2, r: 15, c: "#ffa040" }, ms: 500 },
  ],
  // Tips the hat, then fires a red flare that bursts overhead.
  "Dusk Hunter": [
    { lift: { chars: "Hbq", rows: [0, 6], dx: 1, dy: -1 }, ms: 220 },
    { lift: { chars: "Hbq", rows: [0, 6], dx: 1, dy: -2 }, fx: [["star", 25, -3]], ms: 260 },
    { lift: { chars: "Hbq", rows: [0, 6], dx: 0, dy: -1 }, ms: 120 },
    { gear: [0, -2], drop: "T", vfx: [["trail", 26, 15, 29, 4, "#d04a3c"]], draw: [["ball", 29, 2, 1]], ms: 100 },
    { drop: "T", vfx: [["burst", 29, -2, 5, "#d04a3c"], ["ring", 29, -2, 3, 3, "#ea7a60", true]], ms: 160 },
    { drop: "T", vfx: [["dots", "#ea7a60", 24, -1, 34, 0, 27, 2, 31, 3], ["dots", "#9a2a28", 23, 3, 35, 4]], ms: 220 },
    { ms: 400 },
  ],
  // A blessing: the mace raised, the halo opens in rings of light, motes fall.
  "Pale Sun Cleric": [
    { ...CLERIC_UP, glow: 1, ms: 200 },
    { ...CLERIC_UP, glow: 1, recolor: { S: "#ffffff" }, vfx: [["ring", 13, 5, 9, 9, "#fff1a8", true]], ms: 160 },
    { ...CLERIC_UP, glow: 1, recolor: { S: "#ffffff" }, vfx: [["ring", 13, 5, 12, 12, "#f2d98a", true], ["dots", "#fff6c8", 4, 8, 24, 6, 8, 2, 20, 1]], ms: 160 },
    { ...CLERIC_UP, glow: 1, vfx: [["ring", 13, 5, 15, 15, "#d0a64a", true], ["dots", "#fff6c8", 4, 13, 24, 11, 8, 7, 20, 6], ["dots", "#f2d98a", 2, 18, 26, 17]], ms: 170 },
    { ...CLERIC_UP, glow: 1, vfx: [["dots", "#f2d98a", 4, 19, 24, 16, 8, 12, 20, 11], ["dots", "#d0a64a", 2, 24, 26, 23]], ms: 220 },
    { ms: 400 },
  ],
  // Raises the spear, drives the butt into the ground: a shockwave, and the skull on the shield lights.
  "Ossuary Sentinel": [
    { ...SENT_UP, ms: 220 },
    { ...SENT_DOWN, vfx: [["ring", 7, 35, 5, 1, "#d4ccb2", false], ["puff", 4, 34, 1]], ms: 100 },
    { ...SENT_DOWN, vfx: [["ring", 7, 35, 10, 2, "#a39a80", true], ["burst", 7, 34, 3, "#d4ccb2"]], glow: 1, recolor: { E: "#fff1a8" }, ms: 150 },
    { ...SENT_DOWN, vfx: [["ring", 7, 35, 14, 2, "#6b6250", true]], glow: 1, recolor: { E: "#fff1a8" }, ms: 260 },
    { ...SENT_DOWN, glow: 1, recolor: { E: "#f2ecdc" }, ms: 300 },
    { ms: 400 },
  ],
};
