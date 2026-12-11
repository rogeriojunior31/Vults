// Era II. The Totem Warchief's own clips, every one of them here. Who he is, in every clip: the king
// vulture, the painted vulture of the American forests (orange, purple and red on a bare head, a white
// body), as the carved guardian of the jungle: patient as a tree, proud, a little vain of his colours,
// and quick to laugh with his crew. His weapon is a war club of wood, jade and bone; his gift is the
// forest: where the club falls the ground splits and roots burst out of it and bind, leaves whirl, and
// the jade in his armour lights up green. When he must not be seen he stands stock still and is only a
// carved totem pole. His crew lives in his branches: a capuchin monkey, a tree frog, a toucan.
// Written straight in his 40 x 48 grid (no bigger()): every clip moves the body, each has its own reason.
{
  const h01 = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
  const NAME = "Totem Warchief";
  const ROOT = "#5a3a22", ROOTL = "#8a5a36", ROOTD = "#3a2416", VINE = "#467e32", VINEL = "#6aa648", LEAF = "#8ad060", JADEL = "#7ad8a8", JADE = "#3ea67a", SPORE = "#e8f0a8", DUST = "#7a6a52";
  const WCH = "xKLNZsU";
  const ARM = "FgJwVbBD";
  const LA = (dx, dy) => [{ rows: [13, 32], cols: [0, 10], chars: ARM, dx, dy }];
  const LS = (dx, dy) => [{ rows: [1, 12], cols: [0, 11], chars: "vVwJDBr", dx, dy }, ...LA(dx, dy)];
  const RA = (dx, dy) => [{ rows: [13, 29], cols: [29, 39], chars: ARM, dx, dy }];
  const RS = (dx, dy) => [{ rows: [1, 12], cols: [28, 39], chars: "vVwJDBr", dx, dy }, ...RA(dx, dy)];
  // The club arm: the arm, and the hand with the club in it (the gear), drawn together.
  const RH = (dx, dy) => SW(35 + dx, 28 + dy, 90);
  const LL = (dx, dy) => ({ rows: [35, 47], cols: [9, 18], chars: "gVwz", dx, dy });
  const RL = (dx, dy) => ({ rows: [35, 47], cols: [22, 31], chars: "gVwz", dx, dy });
  // A leather-wrapped fist, a jade bead at the wrist.
  const glove = (x, y) => pix(x, y, [".bb.", "bBBb", "bJBb", ".bb."], { b: "#5a3a22", B: "#8a5a36", J: JADE });
  // The free hand out of the drawing, on a drawn arm from his left shoulder.
  const LF = (hx, hy) => ({ drop: [{ chars: ARM, rows: [13, 32], cols: [0, 10] }], draw: [["limb", 6, 14, hx, hy, 6, "black", "legsG"]], vfx: glove(hx - 1, hy - 1) });
  // The club in a drawn hand: the drawn arm and the club leave the drawing, the arm comes from the shoulder.
  const SW = (hx, hy, ang) => ({ drop: [{ chars: WCH, cols: [30, 39] }, { chars: ARM, rows: [13, 29], cols: [29, 39] }], draw: armed(34, 14, hx, hy, ang, 6, "legsG") });
  function armed(sx, sy, hx, hy, ang, w, lower) { return [["limb", sx, sy, hx, hy, w, "black", lower], ["weapon", hx, hy, ang], ["fist", hx + 0.5, hy + 0.5, "leather"]]; }
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["moves", "legs", "drop", "draw", "vfx", "fx"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  // Sinks from the chest: the hand on the haft stays where it holds it.
  const SINK = (by) => ({ sink: { by, keep: WCH, carry: 0, above: 26 } });
  // His profile (war.side, facing right): the near leg, the far leg; the club is in the near hand, so a
  // drawn club takes the near arm with it and the carved chest closes over where it was.
  const SNL = (dx, dy) => ({ rows: [35, 47], cols: [14, 25], chars: "gVwz", dx, dy });
  const SFL = (dx, dy) => ({ rows: [35, 47], cols: [6, 13], chars: "gVwz", dx, dy });
  const SSW = (hx, hy, ang) => ({ side: 1, drop: [{ chars: WCH }, { chars: "FgGJbB", rows: [13, 29], cols: [9, 16], to: "w" }], draw: armed(12, 15, hx, hy, ang, 6, "legsG") });
  const S = { side: 1 };
  // The ground split open, dark in its depth; a root bursting out of it, `h` tall, curling at its top.
  const crack = (x0, x1, seed) => ["dots", ROOTD, ...Array.from({ length: x1 - x0 + 1 }, (_, i) => [x0 + i, 47 - ((h01(i, seed) * 3) | 0)]).flat()];
  const root = (x, h, seed, dir = 1) => {
    const body = [], lit = [], vine = [];
    let cx = x;
    for (let i = 0; i < h; i++) {
      cx += h01(i, seed) > 0.7 ? dir : h01(i, seed) < 0.15 ? -dir : 0;
      const w = i < h / 3 ? 2 : 1;
      for (let d = 0; d < w; d++) body.push(cx + d, 47 - i);
      lit.push(cx - 1, 47 - i);
      if (i % 4 === 2) vine.push(cx + w, 47 - i);
    }
    // The curl at its top, toward `dir`.
    const ty = 47 - h;
    const curl = [cx, ty, cx + dir, ty - 1, cx + 2 * dir, ty - 1, cx + 3 * dir, ty, cx + 3 * dir, ty + 1];
    return [["dots", ROOT, ...body, ...curl], ["dots", ROOTL, ...lit], ["dots", VINEL, ...vine]];
  };
  const leaves = (cx, cy, r, n, seed) => [["dots", VINE, ...Array.from({ length: n }, (_, k) => [cx + Math.round((h01(k, seed) * 2 - 1) * r), cy + Math.round((h01(seed, k) * 2 - 1) * r / 2)]).flat()],
    ["dots", LEAF, ...Array.from({ length: n >> 1 }, (_, k) => [cx + Math.round((h01(k + 5, seed) * 2 - 1) * r), cy + Math.round((h01(seed, k + 5) * 2 - 1) * r / 2)]).flat()]];
  const spores = (cx, cy, r, seed) => ["dots", JADEL, ...Array.from({ length: 4 }, (_, k) => [cx + Math.round((h01(k, seed) * 2 - 1) * r), cy - Math.round(h01(seed, k) * r)]).flat()];
  const BEAK = ["dots", "#1e1a1e", 19, 9, 20, 9];
  // His mood in the jade: lit up green (the eyes too), or a carved pole when he hides.
  const JADEGLOW = { J: JADEL, j: "#c8ffe8", e: JADEL, N: JADEL };
  const POLE = { T: "#8a5a36", Q: "#6a4428", P: "#5a3a22", O: "#ab8456", R: "#7a4a2a", u: "#4a2e1a", k: "#3a2416", E: "#ab8456", e: "#3a2416", Y: "#9a6a3e",
    g: "#7a4e2c", G: "#5a3a22", J: "#6a4428", j: "#8a5a36", r: "#5a3a22", B: "#ab8456", V: "#5a3a22", v: "#7a4e2c", f: "#ab8456", F: "#5a3a22", b: "#6a4428", z: "#4a2e1a" };
  const tablet = (x, y, line) => pix(x, y, ["lLLLLLLl", ...[0, 1, 2].map((i) => (i === line ? "LjjjjjLL" : "LwwLwwLL")), "LLLLLLLL", "lLLLLLLl"], { l: "#3a2416", L: "#8a5a36", w: "#5a3a22", j: JADEL });
  const fruit = (x, y) => pix(x, y, [".v.", "mMm", "mMm", ".m."], { v: VINE, m: "#e8a02a", M: "#ffd06a" });
  const drum = (x, y, hit) => pix(x, y, [hit ? "SSSSS" : "sssss", "wZwZw", "wwZww", "wZwZw", ".www."], { s: "#d8c49a", S: "#fff0c8", w: "#8a5a36", Z: "#c8463a" });
  const frog = (x, y, f = 0) => pix(x, y, [f % 2 ? "e.e" : "e.e", "GGG", f % 2 ? "G.G" : ".G."], { e: "#d0302a", G: "#4ac04a" });

  // His crew, drawn here so the clips before the crew's own can borrow them.
  const monkey = (x, y, f) => pix(x + (f % 4 < 2 ? 0 : 1), y, [".bbb....", "bfffb...", "bfkfb...", ".bbb..b.", "bbbbb.b.", "b.bbbb..", ".bbbb...", ".b..b..."], { b: "#4a3020", f: "#e8d8b8", k: "#1a1418" });
  const toucan = (x, y, f) => pix(x, y, [f % 4 === 1 ? "..kk...." : ".kk.....", f % 4 === 1 ? ".kekYYy." : "kekYYy..", ".kwkk...", ".kwkk...", "..kkk...", "...k.k.."], { k: "#1e1a1e", e: "#7ad8ff", Y: "#ffb020", y: "#e85a1e", w: "#f2c04a" });
  // A leaf falling, turning as it goes.
  const leaf = (x, y, k) => ["dots", k % 2 ? LEAF : VINEL, x, y, x + (k % 2 ? 1 : -1), y + (k % 2 ? 0 : 1)];
  // The beak open: the red of the throat.
  const CALL = ["dots", "#c8463a", 19, 10, 20, 10, 21, 9];
  // The jade beads at his wrist, rattling.
  const beads = (x, y, k) => ["dots", JADEL, x + (k % 2), y, x + 2 - (k % 2), y + 1, x + 1, y + 2];
  // The club planted before him, upright on its carved head, both hands on its grip.
  const LEAN = (hx, hy) => ({ drop: [{ chars: WCH, cols: [30, 39] }, { chars: ARM, rows: [13, 29], cols: [29, 39] }, { chars: ARM, rows: [13, 32], cols: [0, 10] }],
    draw: [["weapon", hx, hy, 90], ["limb", 34, 14, hx + 1, hy, 6, "black", "legsG"], ["limb", 6, 14, hx - 2, hy, 6, "black", "legsG"], ["fist", hx + 1.5, hy + 0.5, "leather"]], vfx: glove(hx - 3, hy - 1) });

  WEAPONS[NAME] = { name: "war club", chars: WCH, cols: [30, 39], pivot: [35, 28], angle: 90 };

  ANIM[NAME] = {
    head: { chars: "TQPORkEeYu", rows: [0, 8] }, eyes: { chars: "Ee", to: "Q" }, glow: JADEGLOW, top: [19, -1],
    gear: { chars: WCH, rows: [0, 47], cols: [30, 39] },
    // Working: the club's foot knocked twice on the ground, keeping time, the beads at his wrist answering.
    work: [{ ms: 260 }, { gear: [0, -2], ms: 120 }, { vfx: [["puff", 35, 46, 1], beads(31, 30, 0)], ms: 110 }, { gear: [0, -2], ms: 120 }, { vfx: [["puff", 35, 46, 1], beads(31, 30, 1)], ms: 110 }, { ms: 360 }],
  };

  // The forest's answer, in profile: a step in, the club up behind his head, a blow down before him; the
  // ground splits, roots burst up out of it and lash, vines whip round, leaves fly, and the roots sink back.
  ACTIONS[NAME] = [
    { ...SSW(17, 14, -110), lean: -1, band: -1, ms: 260 },
    { ...SSW(15, 9, -160), lean: -1, band: -1, legs: [SNL(1, -1)], glow: 1, vfx: [spores(10, 6, 4, 1)], ms: 200 },
    { ...SSW(27, 17, -20), lean: 1, legs: [SNL(2, 0)], vfx: [["arc", 18, 14, 22, -160, -20, LEAF, 2]], ms: 70 },
    { ...SSW(30, 29, 60), lean: 1, dy: 1, ...SINK(2), legs: [SNL(2, 0)], glow: 1, vfx: [crack(37, 50, 1), ["burst", 40, 45, 5, LEAF], ...leaves(44, 40, 5, 6, 1)], ms: 120 },
    { ...SSW(30, 29, 60), lean: 1, ...SINK(1), legs: [SNL(2, 0)], glow: 1, vfx: [crack(37, 62, 2), ...root(50, 8, 1), ...root(57, 5, 2, -1), ...leaves(52, 34, 7, 8, 2)], ms: 110 },
    { ...SSW(30, 29, 60), lean: 1, legs: [SNL(2, 0)], vfx: [crack(37, 72, 3), ...root(50, 18, 3), ...root(57, 12, 4, -1), ...root(64, 9, 5), ...leaves(58, 22, 10, 10, 3)], ms: 140 },
    { ...S, legs: [SNL(1, 0)], vfx: [crack(37, 72, 4), ...root(50, 22, 6), ...root(57, 17, 7, -1), ...root(64, 14, 8), ...root(70, 7, 9, -1), ...leaves(60, 16, 12, 12, 4), spores(58, 20, 10, 2)], ms: 180 },
    { ...S, vfx: [crack(37, 72, 5), ...root(50, 12, 10), ...root(57, 9, 11, -1), ...root(64, 6, 12), ...leaves(62, 30, 10, 8, 5)], ms: 220 },
    { ...S, vfx: [crack(37, 72, 6), ...leaves(62, 42, 9, 6, 6)], ms: 260 },
    { ms: 380 },
  ];

  RUN[NAME] = { back: LL(0, 0), front: RL(0, 0), top: 32, dust: [10, 22] };

  // Done: a war cry. Two blows of the free fist on the carved chest, then the beak wide open at the sky
  // and the club held up high; the jade lights and leaves shake down out of the canopy.
  DONE[NAME] = [
    { ...LF(17, 19), head: [0, 1], ms: 160 },
    { ...LF(19, 20), dy: 1, glow: 1, vfx: [["dots", JADEL, 21, 18, 22, 20]], ms: 110 },
    { ...LF(16, 19), head: [0, 1], ms: 130 },
    { ...LF(19, 20), dy: 1, glow: 1, vfx: [["dots", JADEL, 21, 18, 22, 20]], ms: 110 },
    { ...P(SW(33, 12, -85), LF(5, 6)), head: [0, -2], band: -1, glow: 1, vfx: [CALL, ...leaves(20, -2, 16, 6, 7)], ms: 420 },
    { ...P(SW(33, 12, -85), LF(5, 6)), head: [0, -1], band: -1, vfx: [CALL, ...leaves(20, 8, 17, 8, 8)], ms: 300 },
    { vfx: leaves(20, 22, 17, 6, 9), ms: 320 }, { ms: 500 },
  ];

  // Idle: vain of his colours, he turns the painted head one way and the other to show them off, gives the
  // wattle a shake, rolls his shoulders under the carved pauldrons; a leaf drifts past.
  IDLE[NAME] = idleOf([
    { head: [-1, 0], ms: 300 }, { head: [-1, -1], blink: 1, ms: 120 }, { head: [1, -1], ms: 300 },
    { head: [1, 0], dx: 1, ms: 70 }, { head: [-1, 0], dx: -1, ms: 70 }, { head: [1, 0], dx: 1, ms: 70 }, { ms: 160 },
    { moves: [...LS(0, -1), ...RS(0, -1)], gear: [0, -1], ms: 200 }, { ms: 160 },
    { glow: 1, vfx: [["dots", JADEL, 18, 15, 21, 17]], ms: 220 },
    { vfx: [leaf(3, 18, 0)], ms: 200 }, { vfx: [leaf(5, 26, 1)], ms: 200 }, { vfx: [leaf(4, 34, 0)], ms: 200 },
  ]);

  // Sleep: on his feet, his chin down on his hands on the planted club, a tree asleep; vines creep up his
  // legs, the tree frog sits on his crown and hops off at a snore.
  const VINES = (n) => ["dots", VINE, ...[[12, 46], [12, 45], [13, 44], [12, 43], [13, 42], [25, 46], [25, 45], [24, 44], [25, 43]].slice(0, n).flat()];
  SLEEP[NAME] = [
    { ...LEAN(24, 24), ...SINK(1), head: [1, 3], blink: 1, fx: [["zs", 22, -4, "#b8b8c4"]], vfx: [...glove(21, 23), VINES(3)], ms: 1400 },
    { ...LEAN(24, 24), ...SINK(2), head: [1, 3], blink: 1, vfx: [...glove(21, 23), ...frog(17, -1), VINES(6)], fx: [["zs", 22, -4, "#b8b8c4"], ["z", 25, -8, "#b8b8c4"]], ms: 1400 },
    { ...LEAN(24, 24), ...SINK(1), head: [1, 3], blink: 1, vfx: [...glove(21, 23), ...frog(18, -1, 1), VINES(8)], fx: [["zs", 22, -4, "#b8b8c4"]], ms: 1200 },
    { ...LEAN(24, 24), ...SINK(2), head: [1, 2], blink: 1, vfx: [...glove(21, 23), ...frog(21, -6, 1), VINES(9)], fx: [["z", 22, -6, "#b8b8c4"]], ms: 300 },
    { ...LEAN(24, 24), ...SINK(1), head: [1, 3], blink: 1, vfx: [...glove(21, 23), ...frog(27, -9), VINES(9)], ms: 1000 },
  ];

  // Approval: he plants the club before him, both hands on it, and leans on it to look at you, the jade
  // blinking while a finger taps the grip; the head tilts one way, the other, and back.
  const BH = ["bang", 19, -8];
  APPROVAL[NAME] = [
    { dy: -1, fx: [BH], ms: 110 },
    { ...LEAN(24, 26), fx: [BH], vfx: [...glove(21, 25)], ms: 260 },
    { ...LEAN(24, 26), ...SINK(1), head: [1, 1], fx: [BH], glow: 1, vfx: [...glove(21, 24)], ms: 220 },
    { ...LEAN(24, 26), ...SINK(1), head: [1, 1], fx: [BH], vfx: [...glove(21, 25)], ms: 220 },
    { ...LEAN(24, 26), ...SINK(1), head: [-1, 1], fx: [BH], glow: 1, vfx: [...glove(21, 24)], ms: 220 },
    { ...LEAN(24, 26), ...SINK(1), head: [-1, 1], blink: 1, fx: [BH], vfx: [...glove(21, 25)], ms: 140 },
    { ...LEAN(24, 26), head: [0, 1], fx: [BH], vfx: [...glove(21, 25)], ms: 400 },
  ];

  // Search: he shades his eyes with his free hand and looks out over the canopy, one way, the other; then
  // pushes a hanging curtain of vines aside with the club and peers in, and what he was after is there.
  const CURTAIN = (open) => ["dots", VINE, ...Array.from({ length: 7 }, (_, i) => [open ? 43 : 38, 2 + i * 4, open ? 44 : 40, 4 + i * 4]).flat()];
  const CURTAINL = (open) => ["dots", LEAF, ...Array.from({ length: 6 }, (_, i) => [open ? 42 : 39, 3 + i * 5]).flat()];
  SEARCH[NAME] = [
    { ...LF(15, 7), head: [-2, 0], vfx: [CURTAIN(0), CURTAINL(0)], ms: 320 },
    { ...LF(15, 7), head: [-2, 1], blink: 1, vfx: [CURTAIN(0), CURTAINL(0)], ms: 120 },
    { ...LF(16, 7), head: [2, 0], vfx: [CURTAIN(0), CURTAINL(0)], ms: 320 },
    { ...SW(36, 16, -70), head: [2, 0], lean: 1, vfx: [CURTAIN(1), CURTAINL(1)], ms: 260 },
    { ...SW(36, 15, -70), head: [3, 1], lean: 1, legs: [RL(1, -1)], vfx: [CURTAIN(1), CURTAINL(1)], ms: 260 },
    { ...SW(36, 15, -70), head: [3, 1], lean: 1, glow: 1, vfx: [CURTAIN(1), CURTAINL(1), ["dots", JADEL, 41, 22]], ms: 300 },
    { ms: 260 },
  ];

  // Fail: the club swung down sticks fast in the ground and the roots close round its head; he hauls on
  // it, it will not come, the grip slips and he sits down hard, dizzy, leaves coming down on him.
  const BOUND = (n) => ["dots", ROOT, ...[[31, 46], [32, 45], [33, 44], [37, 46], [38, 45], [36, 44], [34, 43], [35, 45]].slice(0, n).flat()];
  const ALONE = { drop: [{ chars: WCH, cols: [30, 39] }], draw: [["weapon", 34, 30, 80]] };
  FAIL[NAME] = [
    { ...SW(30, 10, -120), lean: -1, band: -1, ms: 200 },
    { ...SW(34, 30, 80), lean: 1, dy: 1, ...SINK(1), vfx: [crack(28, 42, 3), ["puff", 35, 46, 2]], ms: 120 },
    { ...SW(34, 30, 80), lean: 1, vfx: [crack(28, 42, 3), BOUND(4)], ms: 200 },
    { ...SW(33, 28, 82), lean: -2, head: [-1, 0], legs: [LL(-1, -1)], fx: [["vein", 23, -7, LEAF]], vfx: [crack(28, 42, 3), BOUND(8)], ms: 220 },
    { ...SW(33, 27, 82), lean: -2, head: [-1, -1], legs: [LL(-2, -1)], fx: [["vein", 23, -7, LEAF]], vfx: [crack(28, 42, 3), BOUND(8)], ms: 220 },
    P(ALONE, { ...SINK(6), lean: -1, dx: -2, head: [-1, 3], fx: [["bang", 24, -6]], vfx: [crack(28, 42, 3), BOUND(8), ["puff", 10, 46, 2], ["puff", 24, 46, 2]], ms: 160 }),
    ...SHAKE(P(ALONE, { ...SINK(6), dx: -2, head: [-1, 3], fx: [["dizzy", 16, 3, LEAF]], vfx: [BOUND(8), ...leaves(18, 4, 8, 4, 9)] }), 4, 90),
    ...DOWN(15, 4, P(ALONE, { ...SINK(6), dx: -2, head: [-1, 4], vfx: [BOUND(8)] })),
  ];

  // Hello: the club thrown up high in one hand, the free hand waving over his head, the painted head
  // cocked with a grin; two waves and a nod.
  HELLO[NAME] = [
    { ...P(SW(34, 12, -75), LF(5, 2)), head: [1, 0], ms: 160 },
    { ...P(SW(34, 12, -75), LF(2, 0)), head: [1, -1], ms: 180 },
    { ...P(SW(34, 12, -75), LF(6, -1)), head: [1, -1], ms: 180 },
    { ...P(SW(34, 12, -75), LF(2, 0)), head: [1, -1], ms: 180 },
    { ...P(SW(34, 12, -75), LF(6, -1)), head: [1, 1], blink: 1, ms: 160 },
    { head: [0, 1], ms: 200 }, { ms: 500 },
  ];

  UNIQUE[NAME] = {
    // Thinking: the club laid back over his shoulder, he looks up into the canopy; a leaf comes down,
    // turning, settles on his crown, and he blinks at it.
    think: { loop: true, frames: [
      { ...SW(31, 18, -70), head: [1, -1], vfx: [leaf(24, -8, 0)], ms: 300 },
      { ...SW(31, 18, -70), head: [1, -1], vfx: [leaf(22, -5, 1)], ms: 260 },
      { ...SW(31, 18, -70), head: [1, -1], legs: [LL(0, -1)], vfx: [leaf(23, -3, 0)], ms: 260 },
      { ...SW(31, 18, -70), head: [1, -1], vfx: [leaf(20, -2, 1)], ms: 420 },
      { ...SW(31, 18, -70), head: [1, -1], blink: 1, vfx: [leaf(20, -2, 1)], ms: 140 },
      { ...SW(31, 18, -70), head: [0, 0], vfx: [leaf(20, -1, 1)], ms: 380 },
    ] },
    // Reading: the carvings on his own club, held across his chest; a glyph lights in jade, the next, the
    // next, as his eye runs along them.
    read: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ ...SW(22, 26, 0), head: [1, 2], blink: k === 3 ? 1 : 0,
      vfx: [["dots", JADEL, 26 + 4 * Math.min(k, 2), 25, 27 + 4 * Math.min(k, 2), 25]], ms: k === 3 ? 200 : 520 })) },
    // Asking: a shrug with both arms out, the club in one hand and the free palm up, the painted head
    // cocked hard one way then the other under a green "?".
    question: { loop: true, frames: [
      { ...P(SW(37, 22, 82), LF(2, 22)), head: [2, 1], dy: -1, fx: [["ask", 19, -8, LEAF]], ms: 380 },
      { ...P(SW(37, 22, 82), LF(2, 22)), head: [2, 1], blink: 1, fx: [["ask", 19, -8, LEAF]], ms: 140 },
      { ...P(SW(37, 23, 86), LF(3, 23)), head: [0, 0], fx: [["ask", 19, -8, VINEL]], ms: 200 },
      { ...P(SW(37, 22, 82), LF(2, 22)), head: [-2, 1], dy: -1, fx: [["ask", 19, -8, LEAF]], ms: 420 },
      { ...P(SW(37, 23, 86), LF(3, 23)), head: [-1, 0], fx: [["ask", 19, -8, LEAF]], ms: 300 },
    ] },
    // Listening: down on one knee, the free palm flat on the ground; the forest talks to him through the
    // roots, a green pulse coming in along them to his hand.
    listen: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ ...LF(7, 41), ...SINK(4), head: [-1, 2], lean: -1, blink: k === 3 ? 1 : 0,
      vfx: [...glove(6, 40), ["dots", ROOT, 0, 46, 1, 47, 2, 46, 3, 47, 4, 46], ...(k < 3 ? [["dots", JADEL, 4 - k * 2, 46 + (k % 2)]] : [["dots", JADEL, 7, 39, 8, 38]])],
      ms: k === 3 ? 240 : 320 })) },
    // Speaking: an orator under the trees: the club raised to the sky, then swept out over his people, the
    // free hand open on each point, the painted head held high.
    speak: { loop: true, frames: [
      { ...SW(33, 12, -88), head: [0, -1], fx: [["talk", 25, -7, LEAF]], vfx: [CALL], ms: 220 },
      { ...SW(33, 12, -88), head: [0, -1], glow: 1, fx: [["talk", 25, -7, JADEL]], ms: 180 },
      { ...P(SW(37, 16, -70), LF(3, 18)), head: [1, 0], fx: [["talk", 25, -7, LEAF]], vfx: [CALL], ms: 240 },
      { ...P(SW(37, 17, -68), LF(4, 20)), head: [1, 0], fx: [["talk", 25, -7, LEAF]], ms: 200 },
      { ...LF(12, 16), head: [-1, -1], fx: [["talk", 25, -7, LEAF]], vfx: [CALL], ms: 220 },
      { blink: 1, ms: 140 }, { ms: 300 },
    ] },
    // Dancing: a war dance, foot and foot, the club beating a drum on the ground; then spun once round.
    dance: { loop: true, frames: [
      { legs: [LL(0, -3)], lean: -1, moves: LA(0, -3), vfx: drum(40, 42), ms: 200 },
      { ...SINK(1), dy: 1, vfx: [["puff", 12, 46, 1], ...drum(40, 42)], ms: 140 },
      { legs: [RL(0, -3)], lean: 1, ...SW(36, 24, 60), vfx: drum(40, 42), ms: 200 },
      { ...SINK(1), dy: 1, ...SW(36, 27, 40), vfx: [["puff", 25, 46, 1], ...drum(40, 42, 1), ["dots", "#fff0c8", 42, 39, 45, 38]], ms: 140 },
      { ...SW(34, 26, 45), vfx: [["arc", 34, 26, 18, 90, 45, LEAF, 1], ...drum(40, 42)], ms: 120 },
      { ...SW(34, 26, 0), vfx: [["arc", 34, 26, 18, 45, 0, LEAF, 1], ...drum(40, 42)], ms: 120 },
      { ...SW(34, 26, -90), vfx: [["arc", 34, 26, 18, 0, -90, LEAF, 1], ...drum(40, 42)], ms: 120 },
      { ...SW(35, 28, 90), vfx: drum(40, 42), ms: 160 },
    ] },
    // Swallowing: he reaches up into the branches, picks a ripe fruit off its stem, tosses it and catches
    // it in his beak, and it goes down with a gulp.
    swallow: { loop: false, frames: [
      { ...LF(8, -3), head: [-1, -1], vfx: [["dots", VINE, 8, -8, 8, -7, 9, -6], ...fruit(7, -6)], ms: 260 },
      { ...LF(8, -3), head: [-1, -1], vfx: [["dots", VINE, 8, -8, 8, -7], ...glove(7, -4), ...fruit(7, -5)], ms: 200 },
      { ...LF(12, 14), vfx: [...glove(11, 13), ...fruit(11, 9)], ms: 200 },
      { ...LF(13, 12), head: [0, -2], band: -1, vfx: [...fruit(18, -6)], ms: 160 },
      { head: [0, -2], band: -1, vfx: [CALL, ...fruit(18, 4)], ms: 160 },
      { head: [0, -1], dy: 1, vfx: [["dots", "#e8a02a", 19, 12, 20, 12]], ms: 200 },
      { blink: 1, moves: [...LS(0, -1), ...RS(0, -1)], gear: [0, -1], ms: 220 }, { ms: 400 },
    ] },
    // Preening: the jade face of his club held up as a mirror; he admires one side of his painted head,
    // turns to show himself the other, smooths his crown, and the colours shine.
    preen: { loop: false, frames: [
      { ...SW(31, 14, -90), head: [1, 0], ms: 260 },
      { ...SW(31, 14, -90), head: [2, 0], glow: 1, ms: 300 },
      { ...SW(31, 14, -90), head: [-1, 0], ms: 300 },
      { ...P(SW(31, 14, -90), LF(17, -1)), head: [0, 1], ms: 200 },
      { ...P(SW(31, 14, -90), LF(21, -1)), head: [0, 1], ms: 200 },
      { ...SW(31, 14, -90), head: [1, -1], blink: 1, vfx: [["dots", "#fff0c8", 15, 1, 23, 0]], ms: 220 },
      { ms: 400 },
    ] },
    // Startled: a shower of leaves from above; he ducks, the club thrown up across over his head as a
    // guard, eyes up at the canopy; nothing, and he straightens.
    startle: { loop: false, frames: [
      { ...SINK(3), ...SW(36, 4, 180), head: [0, 1], fx: [["bang", 19, -8]], glow: 1, vfx: leaves(20, -6, 14, 8, 10), ms: 120 },
      { ...SINK(3), ...SW(36, 4, 180), head: [0, 1], fx: [["bang", 19, -8]], vfx: leaves(20, -2, 15, 8, 11), ms: 200 },
      { ...SINK(3), ...SW(36, 4, 180), head: [-1, 0], vfx: leaves(20, 4, 16, 6, 12), ms: 240 },
      { ...SINK(2), ...SW(36, 5, 180), head: [1, 0], vfx: leaves(20, 12, 17, 6, 13), ms: 240 },
      { ...SINK(1), ...SW(34, 20, 100), blink: 1, vfx: leaves(20, 30, 18, 6, 14), ms: 220 }, { vfx: leaves(20, 44, 18, 4, 15), ms: 400 },
    ] },
    // Sun: a shaft of light comes down through the canopy and he opens both arms wide into it, the painted
    // head turned up, eyes shut; the toucan comes down to sit on the club's head.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ ...P(SW(36, 13, -62), LF(1, 12)), head: [0, -2], band: k % 2 ? 0 : -1, blink: 1,
      vfx: [["dots", "#f2d98a", 14, -8, 16, -6, 18, -4, 22, -8, 24, -6], ["dots", "#fff0c8", 17 + (k % 2), -7, 21 + (k % 2), -5],
        ...(k ? toucan(41, -6, k) : [])], ms: 900 })) },
        // Threat: the club cocked back over his shoulder and the free fist out, the crest up and the jade
    // blazing; he stamps, and roots twitch up at his feet with each stamp.
    threat: { loop: true, frames: [
      { ...P(SW(33, 13, -130), LF(9, 19)), ...SINK(2), legs: [LL(-1, 0), RL(1, 0)], glow: 1, ms: 360 },
      { ...P(SW(33, 12, -132), LF(8, 18)), ...SINK(2), legs: [LL(-1, -2), RL(1, 0)], glow: 1, fx: [["vein", 24, -7, LEAF]], ms: 140 },
      { ...P(SW(33, 13, -130), LF(9, 19)), ...SINK(3), dy: 1, legs: [LL(-1, 0), RL(1, 0)], glow: 1, vfx: [...root(10, 4, 15), ["puff", 12, 46, 2]], ms: 220 },
      { ...P(SW(33, 12, -132), LF(8, 18)), ...SINK(2), legs: [LL(-1, 0), RL(1, -2)], glow: 1, fx: [["vein", 24, -7, LEAF]], ms: 140 },
      { ...P(SW(33, 13, -130), LF(9, 19)), ...SINK(3), dy: 1, legs: [LL(-1, 0), RL(1, 0)], glow: 1, vfx: [...root(28, 4, 16, -1), ["puff", 26, 46, 2]], ms: 220 },
    ] },
    // Gaping: the king vulture's call: the head thrown back and the beak wide on its red throat, the
    // wattle shaking with it; then a shake of the whole head.
    gape: { loop: true, frames: [
      { head: [0, -1], band: -1, ms: 240 },
      { head: [0, -2], band: -1, lean: -1, vfx: [CALL], ms: 420 },
      { head: [1, -2], band: -1, lean: -1, vfx: [CALL], ms: 80 }, { head: [-1, -2], band: -1, lean: -1, vfx: [CALL], ms: 80 }, { head: [1, -2], band: -1, lean: -1, vfx: [CALL], ms: 80 },
      { head: [0, -1], ms: 160 }, { head: [-1, 0], dx: -1, ms: 70 }, { head: [1, 0], dx: 1, ms: 70 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Editing, in profile: he carves, chopping a log on the ground before him into shape; chips fly.
    edit: { loop: true, frames: [
      { ...SSW(17, 12, -115), lean: -1, band: -1, vfx: pix(34, 43, [".wwww.", "wWWWWw", "wWwwWw", "wwwwww"], { w: "#5a3a22", W: "#ab8456" }), ms: 240 },
      { ...SSW(28, 27, 60), lean: 1, ...SINK(2), legs: [SNL(1, 0)], vfx: [...pix(34, 43, ["..ww..", ".wWWw.", "wWwwWw", "wwwwww"], { w: "#5a3a22", W: "#ab8456" }), ["dots", "#ab8456", 33, 39, 38, 38, 41, 41]], ms: 110 },
      { ...SSW(28, 27, 60), lean: 1, ...SINK(1), legs: [SNL(1, 0)], vfx: pix(34, 43, ["..ww..", ".wWWw.", "wWwwWw", "wwwwww"], { w: "#5a3a22", W: "#ab8456" }), ms: 200 },
      { ...SSW(17, 12, -115), lean: -1, band: -1, vfx: pix(34, 43, ["..ww..", ".wWWw.", "wWwwWw", "wwwwww"], { w: "#5a3a22", W: "#ab8456" }), ms: 220 },
      { ...SSW(28, 27, 60), lean: 1, ...SINK(2), legs: [SNL(1, 0)], vfx: [...pix(34, 43, ["..j...", ".wWWw.", "wWwwWw", "wwwwww"], { w: "#5a3a22", W: "#ab8456", j: JADEL }), ["dots", "#ab8456", 32, 38, 37, 37, 42, 40, 35, 36]], ms: 110 },
      { ...S, head: [1, 1], blink: 1, vfx: pix(34, 43, ["..j...", ".wWWw.", "wWwwWw", "wwwwww"], { w: "#5a3a22", W: "#ab8456", j: JADEL }), ms: 300 },
    ] },
    // Running, in profile: the club carried back over his shoulder, long bounding strides through the
    // undergrowth, leaves kicked up behind.
    run: { loop: true, frames: [
      { ...SSW(13, 16, -120), lean: 1, dy: -2, legs: [SNL(3, -3), SFL(-3, 0)], vfx: [["dots", LEAF, 2, 44, 4, 42]], ms: 120 },
      { ...SSW(13, 17, -120), lean: 1, legs: [SNL(2, 0), SFL(-1, -1)], vfx: [["puff", 18, 46, 1]], ms: 90 },
      { ...SSW(13, 16, -120), lean: 1, dy: -2, legs: [SFL(4, -3), SNL(-3, 0)], vfx: [["dots", LEAF, 8, 44, 10, 43]], ms: 120 },
      { ...SSW(13, 17, -120), lean: 1, legs: [SFL(2, 0), SNL(-1, -1)], vfx: [["puff", 12, 46, 1]], ms: 90 },
    ] },
    // Flying (the take-off, before he turns into his bird), in profile: a crouch, roots heave up under
    // him and throw him clear, leaves whirling, then high with the knees tucked. He lands club first and
    // the roots catch him.
    fly: { loop: true, frames: [
      { ...S, ...SINK(2), legs: [SNL(1, 0), SFL(-1, 0)], ms: 240 },
      { ...S, ...SINK(3), head: [1, 1], legs: [SNL(1, 0), SFL(-1, 0)], glow: 1, vfx: [crack(2, 28, 7)], ms: 180 },
      { ...S, dy: -3, glow: 1, vfx: [crack(0, 32, 8), ...root(5, 8, 20), ...root(27, 8, 21, -1)], ms: 100 },
      { ...S, dy: -6, legs: [SNL(-1, -2), SFL(1, -2)], vfx: [...leaves(16, 42, 10, 10, 11), ...root(5, 4, 22), ...root(27, 4, 23, -1)], ms: 110 },
      { ...S, dy: -8, legs: [SNL(-1, -4), SFL(1, -4)], glow: 1, vfx: [...leaves(16, 40, 12, 10, 12), spores(16, 44, 8, 3)], ms: 220 },
    ], land: [
      { ...S, dy: -4, legs: [SNL(1, 0), SFL(-1, 0)], ms: 80 },
      { ...S, dy: 1, ...SINK(3), legs: [SNL(1, 0), SFL(-1, 0)], glow: 1, vfx: [crack(0, 40, 9), ["burst", 31, 46, 6, LEAF], ...root(3, 9, 24), ...root(36, 9, 25, -1)], ms: 130 },
      { ...S, ...SINK(2), legs: [SNL(1, 0), SFL(-1, 0)], vfx: [crack(0, 40, 10), ...leaves(18, 40, 12, 10, 13)], ms: 180 },
      { ...S, ...SINK(1), vfx: leaves(18, 44, 10, 6, 14), ms: 220 }, { ms: 600 },
    ] },
  };

  // The clips the island gained last, his own as well.
  const AMBER = "#ffb347", SIREN = "#ff4a5a", COP = "#3a6aff";
  // Vines climbing him from the ground, `n` bands of them, each a little higher.
  const vines = (n) => Array.from({ length: n }, (_, i) => ["dots", i % 2 ? VINE : VINEL, ...Array.from({ length: 26 }, (_, k) => (k % 2 ? [] : [7 + k, 46 - i * 5 - ((h01(k, i) * 3) | 0)])).flat(),
    ...Array.from({ length: 6 }, (_, k) => [8 + k * 5, 45 - i * 5 - 2]).flat()]);
  // His crew in the branches: the capuchin, then the tree frog hopping, then the toucan flying in.
  const crewClip = (n) => ({ loop: true, cw: Math.round(AW * 4 / 3), frames: Array.from({ length: 8 }, (_, f) => ({
    head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0,
    vfx: [...monkey(43, 38 - (f % 4 === 2 ? 1 : 0), f), ...(f % 4 === 1 ? [["dots", "#e8a02a", 51, 40]] : []),
      ...(n >= 2 ? frog(53 + [0, 1, 2, 1][f % 4], 44 - (f % 4 === 2 ? 2 : 0), f) : []),
      ...(n === 3 ? toucan(57, f < 4 ? 26 + f : 30, f) : [])],
    fx: n >= 2 && f === 6 ? [["talk", 52, 34, LEAF]] : [], ms: 260 })) });

  // The way to go, drawn in the dirt with the club's foot: a winding track, its stops lit in jade.
  const TRACK = [[30, 46], [32, 45], [34, 45], [36, 46], [38, 46], [40, 45], [42, 44], [44, 44], [46, 45]];
  const DRUM = "#d8c49a", TOUC = "#1e1a1e", TOUC2 = "#ffb020";
  Object.assign(UNIQUE[NAME], {
    plan: { loop: true, frames: [2, 4, 6, 9, 9].map((n, k) => ({ ...SSW(22 + Math.min(n, 8), 30, 60), lean: 1, head: [1, 2],
      vfx: [["dots", ROOT, ...TRACK.slice(0, n).flat()], ["dots", JADEL, ...[0, 4, 8].filter((i) => i < n).flatMap((i) => TRACK[i])]],
      glow: k === 4 ? 1 : 0, ms: k === 3 ? 420 : 260 })) },
    // A helper: he whistles up into the trees, the toucan comes down onto the head of his raised club,
    // takes the word, and flies off with it.
    subagent: { loop: true, frames: [
      { head: [1, -1], fx: [["talk", 25, -7, "#8ad060"]], ms: 220 },
      { head: [1, -1], vfx: flap(38, -6, true, TOUC, TOUC2), ms: 160 },
      { ...SW(35, 22, -90), vfx: flap(33, -2, false, TOUC, TOUC2), ms: 160 },
      { ...SW(35, 22, -90), head: [1, 0], vfx: toucan(32, -3, 0), ms: 420 },
      { ...SW(35, 22, -90), head: [1, 1], blink: 1, vfx: toucan(32, -3, 0), ms: 160 },
      { vfx: flap(37, -6, true, TOUC, TOUC2), ms: 140 },
      { vfx: flap(41, -9, false, TOUC, TOUC2), ms: 140 },
      { ms: 300 },
    ] },
    // The web: he beats a message on a drum with the club and listens; a far drum answers through the trees.
    web: { loop: true, frames: [
      { gear: [0, -1], ms: 220 },
      { dy: 1, vfx: [["arc", 35, 44, 6, -150, -30, DRUM, 1]], ms: 120 },
      { gear: [0, -1], ms: 140 },
      { dy: 1, vfx: [["arc", 35, 44, 9, -150, -30, DRUM, 1]], ms: 120 },
      { head: [1, -1], ms: 300 },
      { head: [1, -1], vfx: [["arc", 52, 10, 6, 150, 210, DRUM, 1]], ms: 200 },
      { head: [1, -1], glow: 1, ms: 300 },
      { ms: 200 },
    ] },
    // Context nearly full: vines climb him out of the ground, band over band, heavier each time, and he
    // sinks under them; at the last the jade blazes with the strain.
    heavy: { loop: true, frames: [1, 2, 3, 4].map((n) => ({ ...SINK(n - 1), head: [0, n > 2 ? 1 : 0], vfx: [...vines(n), ...leaves(20, 46 - n * 5, 6, 4, n)], glow: n === 4 ? 1 : 0, ms: n === 4 ? 520 : 380 })) },
    // A tool failed and the job goes on: a vine snags his foot; he hops on the other, shaking it, and
    // kicks it off into the bushes with a glare.
    stumble: { loop: false, frames: [
      { legs: [RL(1, -1)], vfx: [["dots", VINE, 23, 47, 24, 46, 25, 47, 26, 46]], ms: 140 },
      { lean: 1, head: [1, 1], legs: [RL(1, -3)], fx: [BH], vfx: [["dots", VINE, 23, 44, 24, 43, 25, 44, 26, 45]], ms: 140 },
      { dy: -2, lean: -1, legs: [RL(2, -4)], vfx: [["dots", VINE, 24, 43, 25, 42, 26, 44]], ms: 120 },
      { ...SINK(1), legs: [RL(1, -3)], vfx: [["dots", VINE, 23, 44, 24, 45, 25, 44], ["puff", 13, 46, 1]], ms: 120 },
      { dy: -2, lean: 1, legs: [RL(3, -4)], vfx: [["dots", VINE, 27, 42, 28, 43]], ms: 120 },
      { legs: [RL(3, -2)], head: [1, 1], glow: 1, vfx: [["dots", VINE, 35, 38, 36, 37], ["dots", LEAF, 37, 36]], ms: 200 },
      { head: [1, 1], vfx: [["dots", VINE, 41, 34]], ms: 260 }, { ms: 400 },
    ] },
    // Before he sleeps: a stretch with both arms up, the club and the free fist over his head, the red
    // throat in a great yawn; then down onto the planted club.
    yawn: { loop: false, frames: [
      { ...P(SW(31, 12, -100), LF(8, 2)), head: [0, -1], band: -1, blink: 1, ms: 300 },
      { ...P(SW(31, 11, -100), LF(8, 0)), head: [0, -2], band: -1, dy: -1, blink: 1, vfx: [CALL], ms: 600 },
      { ...P(SW(32, 12, -95), LF(9, 10)), head: [0, -1], blink: 1, ms: 240 },
      { ...LEAN(24, 24), ...SINK(1), head: [1, 3], blink: 1, vfx: glove(21, 23), ms: 900 },
    ] },
    // The user stopped him: caught at the top of a swing, the club stays there; he lowers it slowly, sets
    // it down, and shows his open hand, the jade going quiet.
    stopped: { loop: false, frames: [
      { ...SW(30, 10, -120), lean: -1, band: -1, fx: [BH], ms: 500 },
      { ...SW(32, 14, -100), ms: 220 },
      { ...SW(34, 20, -60), ms: 220 },
      { ...P(SW(35, 28, 90), LF(5, 20)), head: [0, 1], ms: 700 },
      { ...P(SW(35, 28, 90), LF(5, 20)), head: [0, 1], blink: 1, ms: 160 },
      { ...P(SW(35, 28, 90), LF(5, 20)), head: [0, 1], ms: 700 },
    ] },
    // Out of turns until the plan resets: his chin on his hands on the planted club, a finger tapping;
    // the tree frog climbs the club and sits on top to wait with him.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ ...LEAN(24, 18), ...SINK(1), head: [0, 3], blink: k === 4 ? 1 : 0,
      vfx: [...glove(21, 17 - (k % 2)), ...(k > 2 ? frog(26, 13, k) : frog(28 + k, 44 - k * 9, k))], ms: 420 })) },
    // The checks passed: a whoop and a leap with both arms up, the club thrown high; roots leap up round
    // him as he lands and flowers open on them.
    celebrate: { loop: false, frames: [
      { ...SINK(2), head: [0, 1], ms: 140 },
      { ...P(SW(33, 11, -85), LF(6, 0)), dy: -4, head: [0, -2], glow: 1, vfx: [CALL], legs: [LL(0, -2), RL(0, -2)], ms: 220 },
      { ...P(SW(33, 12, -85), LF(6, 1)), dy: -2, head: [0, -1], glow: 1, vfx: [CALL], ms: 140 },
      { ...SW(35, 28, 90), ...SINK(1), dy: 1, glow: 1, vfx: [crack(4, 39, 11), ...root(2, 11, 26), ...root(9, 14, 27, -1), ...root(29, 14, 28), ...root(37, 11, 29, -1)], ms: 200 },
      { glow: 1, vfx: [...root(2, 6, 30), ...root(37, 6, 31, -1), ["dots", "#ff5aa0", 3, 33, 36, 35, 10, 32], ["dots", "#ffd25a", 6, 18, 34, 14, 12, 8]], ms: 300 },
      { vfx: leaves(20, 40, 16, 12, 15), ms: 300 }, { ms: 400 },
    ] },
    // The checks failed: sirens. He stands stock still and is only a carved totem pole: the colours gone
    // to wood, the eyes carved shut.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ recolor: POLE, blink: k === 3 ? 0 : 1,
      vfx: [...(k === 3 ? [["dots", JADEL, 15, 4, 24, 4]] : []), ["dots", k % 2 ? SIREN : COP, 0, 0, 1, 0, 0, 1, 1, 1], ["dots", k % 2 ? COP : SIREN, 38, -2, 39, -2, 38, -1, 39, -1]],
      fx: k ? [] : [["bang", 24, -8, SIREN]], ms: 200 })) },
    // An answer about to run out of time: the club knocked on the ground faster and faster, his foot
    // stamping with it, the jade beads at his wrist rattling, an amber eye on you.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ ...RH(0, k % 2 ? -3 : 0), head: [1, k % 2], legs: k % 2 ? [LL(0, -2)] : [],
      vfx: [beads(32, 26 + (k % 2 ? -3 : 0), k), ...(k % 2 ? [] : [["puff", 12, 46, 1], ["puff", 35, 46, 1]])], fx: [B(19, -8)], recolor: { E: AMBER }, ms: 160 })) },
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  });
}
