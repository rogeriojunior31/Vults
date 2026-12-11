// Era II. The Gallows Headsman's own clips, every one of them here. Who he is, in every clip: the
// lappet-faced vulture, the most powerful vulture in Africa, its bare red head hung with folds of skin,
// as an executioner: grim, exact, a stickler for the warrant and the hour, and a crow's best friend. His
// weapon is a headsman's axe; his gift is the chain and the blood-rust: chains burst from the ground
// where his axe falls, red mist hangs after it, and when the strain is too much his eyes go red. When he
// must not be seen he pulls the hood down and is only a hood. His crew lives at the gallows' foot: the
// crow off his pauldron, a rat for the crumbs, a death's-head moth at the lantern on his post.
// Written straight in his 40 x 48 grid (no bigger()): every clip moves the body, each has its own reason.
{
  const h01 = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
  const NAME = "Gallows Headsman";
  const BLOOD = "#9a1e1e", BLOODL = "#c8463a", MIST = "#6a2a2a", CHAIN = "#bcc6d2", IRON = "#4a505e", RUSTC = "#904228", DUST = "#7a6a5e", EDGE = "#eef3f7";
  const LA = (dx, dy) => [{ rows: [20, 31], cols: [0, 5], chars: "fFcC", dx, dy }, { rows: [32, 37], cols: [0, 6], chars: "gG", dx, dy }];
  const LS = (dx, dy) => [{ rows: [5, 19], cols: [0, 10], chars: "RraSCc", dx, dy }, ...LA(dx, dy)];
  const RA = (dx, dy) => [{ rows: [18, 27], cols: [26, 30], chars: "fFcC", dx, dy }];
  const RS = (dx, dy) => [{ rows: [12, 17], cols: [22, 27], chars: "uG", dx, dy }, ...RA(dx, dy)];
  // The axe arm: the arm, and the hand with the axe in it (the gear), moved together.
  // Drawn, not moved: the axe already reaches the grid's top row, so a moved one would lose its head.
  const RH = (dx, dy) => SW(33 + dx, 28.5 + dy, -90);
  const LL = (dx, dy) => ({ rows: [34, 47], cols: [7, 14], chars: "wWiIky", dx, dy });
  const RL = (dx, dy) => ({ rows: [34, 47], cols: [17, 24], chars: "wWiIky", dx, dy });
  const glove = (x, y) => pix(x, y, [".gg.", "gGGg", "gGGg", ".gg."], { g: "#4a505e", G: "#767e90" });
  // The free hand out of the drawing, on a drawn arm from his left shoulder.
  const LF = (hx, hy) => ({ drop: [{ chars: "fFcCgG", rows: [20, 40], cols: [0, 6] }], draw: [["limb", 3, 21, hx, hy, 5, "iron", "steel"]], vfx: glove(hx - 1, hy - 1) });
  // The axe in a drawn hand: the drawn arm and the axe leave the drawing, the arm comes from the shoulder.
  const SW = (hx, hy, ang) => ({ drop: [{ chars: "xmMqgG", cols: [29, 39] }, { chars: "fFcC", rows: [18, 27], cols: [26, 30] }], draw: armed(27, 19, hx, hy, ang, 4, "chain") });
  // The axe arm as wide as the drawn one, the axe at the grip, the fist over the haft.
  function armed(sx, sy, hx, hy, ang, w, lower) { return [["limb", sx, sy, hx, hy, w, "iron", "steel"], ["weapon", hx, hy, ang], ["fist", hx + 0.5, hy + 0.5, "iron"]]; }
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["moves", "legs", "drop", "draw", "vfx", "fx"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  const SINK = (by) => ({ sink: { by, keep: "xmMqgG", carry: 0, above: 32 } });
  // His profile (war.side, facing right), for the clips that take him across the ground: the near leg,
  // the far leg, the near arm, the near arm drawn out to a hand, the axe in the far hand.
  const SNL = (dx, dy) => ({ rows: [39, 47], cols: [14, 22], chars: "iIky", dx, dy });
  const SFL = (dx, dy) => ({ rows: [39, 47], cols: [6, 13], chars: "iIky", dx, dy });
  const SNA = (dx, dy) => [{ rows: [21, 36], cols: [9, 16], chars: "fFcCgG", dx, dy }];
  const SLF = (hx, hy) => ({ side: 1, drop: [{ chars: "fFcCgG", rows: [21, 37], cols: [9, 16] }], draw: [["limb", 12, 22, hx, hy, 6, "iron", "steel"]], vfx: glove(hx - 1, hy - 1) });
  const SSW = (hx, hy, ang) => ({ side: 1, drop: [{ chars: "xmMqgG", cols: [29, 39] }, { chars: "F", rows: [17, 30], cols: [22, 31] }], draw: armed(24, 18, hx, hy, ang, 4, "chain") });
  const S = { side: 1 };
  // A crack in the ground, jagged, dark red in its depth.
  const crack = (x0, x1, seed) => ["dots", BLOOD, ...Array.from({ length: x1 - x0 + 1 }, (_, i) => [x0 + i, 47 - ((h01(i, seed) * 3) | 0)]).flat()];
  // A chain bursting up out of the ground, links alternating, `h` tall.
  const chainUp = (x, h) => [["dots", CHAIN, ...Array.from({ length: h }, (_, i) => (i % 2 ? [] : [x, 47 - i])).flat()], ["dots", IRON, ...Array.from({ length: h }, (_, i) => (i % 2 ? [x + (i % 4 === 1 ? 1 : -1), 47 - i] : [])).flat()]];
  const mist = (cx, cy, r, seed) => ["dots", MIST, ...Array.from({ length: 2 * r }, (_, k) => [cx + Math.round((h01(k, seed) * 2 - 1) * r), cy + Math.round((h01(seed, k) * 2 - 1) * r / 2)]).flat()];
  const BEAK = ["dots", "#2a0a0a", 15, 12, 16, 12];
  const RED = { E: "#ff4a3a" };
  const crow = (x, y) => pix(x, y, [".kk.", "kkkb", ".k.."], { k: "#1e1d24", b: "#c4b08a" });
  const warrant = (x, y, line) => pix(x, y, ["rPPPPPPr", ...[0, 1, 2].map((i) => (i === line ? "PdddddPP" : "PddPddPP")), "PPPPPsPP", "rPPPPPPr"], { r: "#a39a80", P: "#f2ecdc", d: "#8a7a60", s: BLOOD });
  const meat = (x, y) => pix(x, y, [".rr.", "rRRr", ".rr."], { r: BLOOD, R: BLOODL });
  const log = (x, y, cut) => pix(x, y, cut ? ["..ww..", ".wWWw.", "wWwwWw", "wwwwww"] : [".wwww.", "wWWWWw", "wWwwWw", "wwwwww"], { w: "#5e4024", W: "#ab8456" });

  WEAPONS[NAME] = { name: "executioner's sword", chars: "xmMqgG", cols: [29, 39], pivot: [33, 28.5], angle: -90 };

  ANIM[NAME] = {
    head: { chars: "OohHnEepPd", rows: [0, 14] }, eyes: { chars: "E", to: "H" }, glow: RED, top: [15, -1],
    gear: { chars: "xmMqgG", rows: [0, 47], cols: [29, 39] },
    // Plants the axe a hand higher and drops it: the haft thuds, dust jumps.
    work: [{ ms: 240 }, { ...RH(0, -3), ms: 180 }, { dy: 1, vfx: [["puff", 33, 46, 2]], ms: 120 }, { ms: 300 }],
  };

  // Execution, in profile: a step in, the axe up behind his head, a chop down before him; the ground splits
  // red, the split runs away from him, and chains burst up out of it and fall back into a red mist.
  const GUIL = (x, by, dim) => [
    ...pix(x, 4, ["kkkkkkkkkkkkkkkkk", "kWWWWWWWWWWWWWWWk", ...Array.from({ length: 40 }, () => "Wk.............kW")], dim ? { W: "#3a1016", k: "#1e0a0c" } : { W: "#862a30", k: "#3a1016" }),
    ...pix(x + 2, by, ["KKKKKKKKKKKKK", "KkkkkkkkkkkkK", "SSSSSSSSSSSSS", "SSSSSSSSSSSse", "SSSSSSSSSse..", "SSSSSSSse....", "SSSSSse......", "SSSse........", "Sse.........."], { K: "#22242c", k: "#4a505e", S: "#bcc6d2", e: EDGE }),
  ];
  ACTIONS[NAME] = [
    { ...SSW(16, 15, -160), lean: -1, band: -1, moves: SNA(-1, 0), ms: 280 },
    { ...SSW(14, 14, 175), lean: -1, band: -1, legs: [SNL(1, -1)], moves: SNA(-2, 0), vfx: [["dots", EDGE, 6, 13, 5, 15]], ms: 160 },
    { ...SSW(30, 19, 0), lean: 1, legs: [SNL(2, 0)], moves: SNA(1, 0), vfx: [["trail", 8, 18, 46, 19, EDGE], ["trail", 12, 21, 42, 21, "#bcc6d2"]], ms: 80 },
    { ...SSW(31, 19, 0), lean: 1, legs: [SNL(2, 0)], moves: SNA(1, 0), vfx: [...GUIL(46, 6, true), mist(54, 44, 6, 1)], lamp: { x: 54, y: 30, r: 14, c: "#ff3a3a" }, ms: 260 },
    { ...SSW(31, 19, 0), lean: 1, legs: [SNL(2, 0)], vfx: [...GUIL(46, 6), ["dots", EDGE, 50, 2, 54, 1, 58, 2]], lamp: { x: 54, y: 30, r: 14, c: "#ff3a3a" }, ms: 220 },
    { ...SSW(31, 19, 0), lean: 1, legs: [SNL(2, 0)], vfx: [...GUIL(46, 22), ["trail", 49, 8, 49, 20, EDGE], ["trail", 59, 8, 59, 20, EDGE]], ms: 60 },
    { ...SSW(31, 21, 20), lean: 1, dy: 1, legs: [SNL(2, 0)], vfx: [...GUIL(46, 37), crack(40, 70, 1), ["puff", 54, 46, 4], ["dots", BLOODL, 47, 40, 62, 39, 51, 36, 58, 37]], recolor: RED, glow: 1, ms: 160 },
    { ...S, legs: [SNL(1, 0)], vfx: [...GUIL(46, 37, true), crack(40, 76, 2), mist(56, 40, 8, 3)], recolor: RED, glow: 1, ms: 220 },
    { ...S, vfx: [crack(40, 76, 3), mist(58, 40, 9, 4)], ms: 240 },
    { ...S, vfx: [mist(60, 42, 6, 5)], ms: 220 },
    { ms: 380 },
  ];


  RUN[NAME] = { back: LL(0, 0), front: RL(0, 0), top: 32, dust: [10, 22] };

  // Done: the axe up and down into the ground beside him, a fist raised; the sentence is carried out, and
  // he roars it; red sparks of rust fly off the chain.
  DONE[NAME] = [
    { ...SW(28, 12, -110), lean: -1, ms: 220 },
    { dy: 1, ...SINK(2), vfx: [crack(26, 40, 6), ["puff", 33, 46, 3]], ms: 120 },
    { ...LF(4, 2), head: [0, -1], band: -1, vfx: [...glove(3, 1), BEAK], ms: 260 },
    { ...LF(5, 0), head: [0, -1], band: -1, vfx: [...glove(4, -1), BEAK, ["dots", RUSTC, 2, -4, 8, -3, 5, -6]], recolor: RED, glow: 1, ms: 220 },
    { ...LF(4, 2), head: [0, -1], vfx: [...glove(3, 1), ["dots", BLOODL, 1, -2, 9, -1]], recolor: RED, glow: 1, ms: 220 },
    { moves: [...LS(0, -1)], band: -1, vfx: [["dots", RUSTC, 1, 8, 9, 6, 4, 4]], ms: 300 }, { ms: 500 },
  ];

  // Idle: he whets the blade's edge with a stone, sparks off it, tests it with a thumb; the hood rolls on
  // his neck; the chain sways on his shoulder.
  IDLE[NAME] = idleOf([
    { ...LF(35, 14), head: [1, 0], ms: 160 },
    { ...LF(36, 10), head: [1, 0], vfx: [...glove(35, 9), ["dots", "#ffd25a", 39, 9, 40, 8]], ms: 110 },
    { ...LF(35, 14), head: [1, 0], vfx: [...glove(34, 13), ["dots", "#ffd25a", 39, 14]], ms: 110 },
    { ...LF(36, 10), head: [1, 0], vfx: [...glove(35, 9), ["dots", "#ffd25a", 40, 10, 39, 11]], ms: 110 },
    { ...LF(37, 12), head: [1, 1], blink: 1, ms: 300 },
    { head: [-1, 0], moves: LS(0, -1), lean: -1, legs: [RL(0, -1)], ms: 260 }, { head: [1, 0], lean: 1, legs: [LL(0, -1)], ms: 260 },
    { vfx: [["dots", CHAIN, 0, 15, 1, 15]], ms: 200 },
  ]);

  // Sleep: on his feet, leaning on the axe, the hood drooping; a crow comes down on his pauldron spike and
  // goes off again at a snore.
  SLEEP[NAME] = [
    { lean: 1, ...SINK(1), head: [1, 3], moves: LA(0, 1), blink: 1, fx: [["zs", 20, -4, "#b8b8c4"]], ms: 1400 },
    { lean: 1, ...SINK(2), head: [1, 3], moves: LA(0, 2), blink: 1, vfx: crow(3, 1), fx: [["zs", 20, -4, "#b8b8c4"], ["z", 23, -8, "#b8b8c4"]], ms: 1400 },
    { lean: 1, ...SINK(1), head: [1, 3], moves: LA(0, 1), blink: 1, vfx: crow(4, 1), fx: [["zs", 20, -4, "#b8b8c4"]], ms: 1200 },
    { lean: 1, ...SINK(2), head: [1, 2], moves: LA(0, 2), blink: 1, vfx: [...crow(6, -4), ["dots", "#1e1d24", 4, 0, 9, -2]], fx: [["z", 20, -6, "#b8b8c4"]], ms: 300 },
    { lean: 1, ...SINK(1), head: [1, 3], moves: LA(0, 1), blink: 1, vfx: crow(14, -8), ms: 1000 },
  ];

  // Approval: the verdict waits on you: he turns the axe slowly in his hand, the edge catching the light,
  // tapping its haft on the ground between turns.
  const BH = ["bang", 15, -8];
  APPROVAL[NAME] = [
    { dy: -1, fx: [BH], ms: 110 },
    { ...SW(33, 28, -75), fx: [BH], vfx: [["dots", EDGE, 40, 12]], ms: 220 },
    { ...SW(33, 28, -90), fx: [BH], glow: 1, ms: 200 },
    { ...SW(33, 28, -105), fx: [BH], vfx: [["dots", EDGE, 27, 12]], glow: 1, ms: 220 },
    { ...RH(0, -3), fx: [BH], ms: 160 }, { dy: 1, fx: [BH], vfx: [["puff", 33, 46, 2]], ms: 120 },
    { head: [1, 1], blink: 1, fx: [BH], ms: 140 }, { head: [1, 1], fx: [BH], ms: 400 },
  ];

  // Search, in profile: he hunts by smell, as vultures do: the beak pushed out ahead, a step after the scent
  // coming to him in red threads, a look up, then it is found.
  const SCENT = (k) => ["dots", BLOODL, ...[0, 1, 2].flatMap((i) => [29 + 4 * i + (4 - k), 9 + ((i + k) % 2)])];
  SEARCH[NAME] = [
    { ...S, head: [1, 1], lean: 1, legs: [SNL(2, -1)], vfx: [SCENT(0)], ms: 260 },
    { ...S, head: [2, 1], lean: 1, legs: [SNL(2, 0)], vfx: [SCENT(2)], ms: 220 },
    { ...S, head: [2, 2], lean: 1, legs: [SNL(2, 0)], blink: 1, vfx: [SCENT(4)], ms: 160 },
    { ...S, head: [-1, -1], lean: -1, legs: [SFL(-1, -1)], moves: SNA(-1, 0), ms: 260 },
    { ...S, head: [1, 0], recolor: RED, glow: 1, vfx: [SCENT(1)], ms: 240 },
    { ms: 300 },
  ];

  // Fail: he strides, his foot finds his own chain, he trips and goes down on his knees, the hood over his
  // eyes, dizzy; the axe stands where he left it.
  FAIL[NAME] = [
    { legs: [RL(2, -2)], lean: 1, ms: 160 },
    { legs: [RL(2, 0), LL(-1, -1)], vfx: [["dots", CHAIN, 18, 47, 20, 47, 22, 47, 24, 47], ["dots", IRON, 19, 47, 21, 47, 23, 47]], ms: 140 },
    { legs: [LL(1, -3)], lean: 2, dy: 1, head: [1, 2], fx: [["bang", 22, -6]], ms: 120 },
    { ...SINK(5), lean: 2, head: [1, 4], moves: LA(1, 4), vfx: [["puff", 8, 46, 2], ["puff", 22, 46, 2]], ms: 200 },
    ...SHAKE({ ...SINK(5), head: [1, 4], moves: LA(1, 4), fx: [["dizzy", 13, 2, BLOODL]] }, 4, 90),
    ...DOWN(13, 3, { ...SINK(5), head: [0, 4], moves: LA(1, 4) }),
  ];

  // Hello: the axe raised upright before his face in salute, his fist to his chest, a bow.
  HELLO[NAME] = [
    { ...SW(31, 24, -90), ms: 180 },
    { ...P(SW(30, 22, -90), LF(14, 20)), vfx: [...glove(13, 19), ["dots", EDGE, 34, 4]], ms: 300 },
    { ...P(SW(30, 22, -90), LF(14, 20)), head: [0, 2], ...SINK(1), vfx: [...glove(13, 19)], ms: 420 },
    { ...P(SW(30, 22, -90), LF(14, 20)), head: [0, 1], blink: 1, vfx: [...glove(13, 19)], ms: 140 }, { ms: 500 },
  ];

  UNIQUE[NAME] = {
    // Thinking: he scratches the back of his hood and looks up the haft at the blade; a red thought drips.
    think: { loop: true, frames: [
      { ...LF(9, 3), head: [1, -1], ms: 260 },
      { ...LF(8, 2), head: [1, -1], vfx: [...glove(7, 1), ["dots", BLOOD, 22, -3]], ms: 220 },
      { ...LF(9, 3), head: [1, -1], vfx: [...glove(8, 2), ["dots", BLOOD, 22, -3, 24, -5]], ms: 220 },
      { ...LF(8, 2), head: [1, -1], legs: [LL(0, -1)], vfx: [...glove(7, 1), ["dots", BLOOD, 22, -3, 24, -5], ["dots", BLOODL, 26, -7, 27, -7]], ms: 480 },
      { head: [1, 0], blink: 1, ms: 160 }, { head: [1, 0], ms: 300 },
    ] },
    // Reading: a death warrant in his free hand, red-sealed; he goes down it line by line and nods.
    read: { loop: true, frames: [0, 1, 2].map((l) => ({ ...LF(12, 26), head: [-1, 1 + (l % 2)], vfx: [...warrant(6, 18, l), ...glove(11, 25)], ms: 520 }))
      .concat([{ ...LF(12, 26), head: [-1, 2], ...SINK(1), blink: 1, vfx: [...warrant(6, 18, -1), ...glove(11, 25)], ms: 260 }]) },
    // Asking: the warrant held up to you, his gloved finger on the line in doubt; the head cocked one way
    // then the other under a red "?", and the axe tipped toward you while he waits for the word.
    question: { loop: true, frames: [
      { ...P(SW(33, 28, -85), LF(10, 20)), head: [1, 0], fx: [["ask", 15, -8, BLOODL]], vfx: [...warrant(4, 15, 0), ...glove(9, 19)], ms: 380 },
      { ...P(SW(33, 28, -85), LF(10, 22)), head: [1, 1], fx: [["ask", 15, -8, BLOODL]], vfx: [...warrant(4, 15, 1), ...glove(9, 21)], ms: 300 },
      { ...P(SW(33, 28, -85), LF(10, 22)), head: [1, 1], blink: 1, fx: [["ask", 15, -8, BLOOD]], vfx: [...warrant(4, 15, 1), ...glove(9, 21)], ms: 140 },
      { ...P(SW(34, 28, -70), LF(10, 20)), head: [-1, 0], lean: -1, legs: [RL(0, -1)], fx: [["ask", 15, -8, BLOODL]], vfx: [...warrant(4, 15, 2), ...glove(9, 19), ["dots", EDGE, 40, 10]], ms: 420 },
      { ...P(SW(34, 28, -70), LF(10, 20)), head: [0, 0], fx: [["ask", 15, -8, BLOODL]], vfx: [...warrant(4, 15, -1), ...glove(9, 19)], ms: 300 },
    ] },
    // Listening: a hand cupped by the side of his hood, turned to a far bell; the sound comes in to him.
    listen: { loop: true, frames: [
      { ...LF(8, 8), head: [-1, 0], lean: -1, vfx: [...glove(7, 7), ["arc", 10, 6, 16, 145, 215, CHAIN, 1]], ms: 300 },
      { ...LF(8, 8), head: [-1, 0], lean: -1, vfx: [...glove(7, 7), ["arc", 10, 6, 12, 145, 215, CHAIN, 1]], ms: 260 },
      { ...LF(8, 8), head: [-1, 0], lean: -1, legs: [LL(0, -1)], vfx: [...glove(7, 7), ["arc", 10, 6, 8, 145, 215, BLOODL, 1]], ms: 260 },
      { ...LF(8, 8), head: [-1, 1], blink: 1, vfx: [...glove(7, 7)], ms: 140 }, { head: [-1, 0], ms: 320 },
    ] },
    // Speaking: the sentence read out, slow; the haft knocks the ground at each word, the free fist weighs
    // them, a link of the chain rattles on his shoulder, and at the end a red breath hangs in the air.
    speak: { loop: true, frames: [
      { ...RH(0, -2), moves: LA(0, -3), fx: [["talk", 22, -7, BLOODL]], vfx: [BEAK], ms: 180 },
      { dy: 1, ...SINK(1), head: [0, 1], fx: [["talk", 22, -7, BLOODL]], vfx: [["puff", 33, 46, 1], ["dots", CHAIN, 0, 15, 1, 16]], ms: 160 },
      { ...LF(10, 18), head: [1, 0], fx: [["talk", 22, -7, CHAIN]], vfx: [BEAK, ...glove(9, 17)], ms: 200 },
      { ...LF(10, 21), head: [1, 1], fx: [["talk", 22, -7, BLOODL]], vfx: [...glove(9, 20)], ms: 180 },
      { ...RH(0, -2), head: [0, 0], fx: [["talk", 22, -7, BLOODL]], vfx: [BEAK], ms: 160 },
      { dy: 1, ...SINK(1), vfx: [["puff", 33, 46, 1], mist(17, 10, 3, 4)], ms: 220 },
      { blink: 1, vfx: [mist(18, 8, 2, 5)], ms: 140 }, { ms: 260 },
    ] },
    // Dancing: a gallows jig, heel and heel, the chain swinging, then the axe spun once round in his hand.
    dance: { loop: true, frames: [
      { legs: [LL(0, -3)], lean: -1, moves: LA(0, -3), fx: [["note", 4, -6, BLOODL]], vfx: [["dots", CHAIN, 0, 17, 0, 19]], ms: 200 },
      { ...SINK(1), dy: 1, vfx: [["puff", 10, 46, 1]], ms: 140 },
      { legs: [RL(0, -3)], lean: 1, ...RH(0, -3), fx: [["note", 25, -6, BLOODL]], vfx: [["dots", CHAIN, 0, 21, 1, 23]], ms: 200 },
      { ...SINK(1), dy: 1, vfx: [["puff", 21, 46, 1]], ms: 140 },
      { ...SW(32, 24, -45), vfx: [["arc", 32, 24, 18, -90, -45, EDGE, 1]], ms: 120 },
      { ...SW(32, 24, 0), vfx: [["arc", 32, 24, 18, -45, 0, EDGE, 1]], ms: 120 },
      { ...SW(32, 24, -135), vfx: [["arc", 32, 24, 18, -180, -135, EDGE, 1]], ms: 120 },
      { ...SW(32, 24, -90), ms: 160 },
    ] },
    // Swallowing: a scrap of meat tossed up, caught, the head back, gulped down.
    swallow: { loop: false, frames: [
      { ...LF(10, 18), vfx: [...glove(9, 17), ...meat(9, 14)], ms: 240 },
      { ...LF(10, 12), vfx: [...glove(9, 11), ...meat(13, 2)], ms: 160 },
      { head: [0, -1], vfx: [...meat(14, -3)], ms: 160 },
      { head: [0, -1], band: -1, vfx: [...meat(14, 6), BEAK], ms: 160 },
      { head: [0, -1], band: -1, vfx: [["dots", "#5a1a18", 15, 15, 16, 15]], ms: 200 },
      { blink: 1, moves: [...LS(0, -1), ...RS(0, -1)], ms: 220 }, { ms: 400 },
    ] },
    // Preening: he tugs the hood straight, rubs the lappets of his face, gives his head a shake.
    preen: { loop: false, frames: [
      { ...LF(11, 5), head: [-1, 0], ms: 240 },
      { ...LF(12, 9), head: [-1, 1], vfx: [...glove(11, 8)], ms: 200 },
      { ...LF(11, 11), head: [0, 1], vfx: [...glove(10, 10)], ms: 200 },
      { head: [-1, 0], dx: -1, ms: 90 }, { head: [1, 0], dx: 1, ms: 90 }, { head: [-1, 0], dx: -1, ms: 90 },
      { blink: 1, ms: 140 }, { ms: 400 },
    ] },
    // Startled: he jumps, the chain flying, the axe snatched up across him; he lands wide, looking round.
    startle: { loop: false, frames: [
      { dy: -4, ...SW(28, 24, -45), legs: [LL(-1, 0), RL(1, 0)], fx: [["bang", 15, -8]], vfx: [["dots", CHAIN, 0, 10, 1, 8, 2, 6]], recolor: RED, glow: 1, ms: 120 },
      { dy: -2, ...SW(28, 24, -45), fx: [["bang", 15, -8]], vfx: [["dots", CHAIN, 0, 12, 1, 11]], ms: 100 },
      { ...SINK(2), ...SW(28, 26, -45), legs: [LL(-1, 0), RL(1, 0)], fx: [["bang", 15, -8]], vfx: [["puff", 10, 46, 2], ["puff", 22, 46, 2]], ms: 260 },
      { ...SINK(2), ...SW(28, 26, -45), legs: [LL(-1, 0), RL(1, 0)], head: [-1, 0], ms: 220 },
      { ...SINK(1), ...SW(30, 26, -70), head: [1, 0], blink: 1, ms: 220 }, { ms: 400 },
    ] },
    // Sun: he leans back on the planted axe, the hood pushed off his red face, eyes shut; the warmth draws
    // a glint up along the blade and the crow comes down to sun itself on its head.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ lean: 1, head: [1, -1], band: k % 2 ? 0 : -1, moves: LS(0, -1), blink: 1,
      vfx: [...pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: "#d0a64a", S: "#f2d98a", W: "#ffffff" }), ["dots", EDGE, 38, 16 - k * 3, 39, 15 - k * 3],
        ...(k ? crow(31 + (k === 1 ? 4 : 0), k === 1 ? -6 : -3) : []), ["dots", "#f2d98a", 3, k, 6, 1 + k, 9, 2 + k]], ms: 900 })) },
    // Threat, in profile: the axe held out before him in both hands, a crouch, eyes red; blood runs off the edge.
    threat: { loop: true, frames: [
      { ...P(SSW(24, 26, -40), SLF(29, 22)), ...SINK(2), legs: [SNL(2, 0), SFL(-2, 0)], recolor: RED, glow: 1, vfx: [["dots", BLOOD, 42, 12]], ms: 360 },
      { ...P(SSW(24, 25, -40), SLF(29, 21)), ...SINK(2), dx: 1, legs: [SNL(2, 0), SFL(-2, 0)], recolor: RED, glow: 1, fx: [["vein", 20, -7, BLOODL]], vfx: [["dots", BLOOD, 42, 15]], ms: 120 },
      { ...P(SSW(24, 26, -40), SLF(29, 22)), ...SINK(2), legs: [SNL(2, -2), SFL(-2, 0)], recolor: RED, glow: 1, fx: [["vein", 20, -7, BLOODL]], vfx: [["dots", BLOOD, 42, 19]], ms: 200 },
      { ...P(SSW(24, 26, -40), SLF(29, 22)), ...SINK(3), dy: 1, legs: [SNL(2, 0), SFL(-2, 0)], recolor: RED, vfx: [["dots", BLOOD, 41, 46], ["puff", 20, 46, 2]], ms: 220 },
    ] },
    // Gaping: a long yawn, the hood thrown back, the free arm stretched up, then a shrug of the shoulders.
    gape: { loop: true, frames: [
      { head: [0, -1], band: -1, ms: 260 },
      { ...LF(2, -3), head: [0, -1], band: -1, lean: -1, blink: 1, vfx: [...glove(1, -4), BEAK, ["dots", "#2a0a0a", 15, 13, 16, 13]], ms: 520 },
      { ...LF(2, -3), head: [0, -1], band: -1, lean: -1, blink: 1, vfx: [...glove(1, -4), BEAK], ms: 360 },
      { moves: [...LS(0, -2), ...RS(0, -2)], ms: 120 }, { ...SINK(1), ms: 120 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Editing, in profile: he splits a log on the ground before him, the axe over his head and down; chips fly.
    edit: { loop: true, frames: [
      { ...SSW(9, 13, -120), lean: -1, band: -1, vfx: log(36, 43), ms: 240 },
      { ...SSW(30, 25, 60), lean: 1, ...SINK(2), legs: [SNL(1, 0)], vfx: [...log(36, 43, 1), ["dots", "#ab8456", 35, 39, 40, 38, 43, 41]], ms: 110 },
      { ...SSW(30, 25, 60), lean: 1, ...SINK(1), legs: [SNL(1, 0)], vfx: log(36, 43, 1), ms: 200 },
      { ...SSW(9, 13, -120), lean: -1, band: -1, vfx: log(36, 43, 1), ms: 220 },
      { ...SSW(30, 25, 60), lean: 1, ...SINK(2), legs: [SNL(1, 0)], vfx: [...log(36, 43), ["dots", "#ab8456", 34, 38, 39, 37, 44, 40, 37, 36]], ms: 110 },
      { ...S, head: [1, 1], blink: 1, vfx: log(36, 43), ms: 300 },
    ] },
    // Running, in profile: the axe held low before him, the near fist pumping, leaning into it.
    run: { loop: true, frames: [
      { ...SSW(26, 25, -40), lean: 1, dy: -1, legs: [SNL(3, -3), SFL(-2, 0)], moves: SNA(-2, 1), vfx: [["trail", -4, 18, 0, 18, "#55545f"], ["trail", -3, 30, 1, 30, "#55545f"]], ms: 110 },
      { ...SSW(26, 26, -40), lean: 1, legs: [SNL(1, -1)], moves: SNA(0, 0), vfx: [["puff", 10, 46, 1]], ms: 90 },
      { ...SSW(26, 25, -40), lean: 1, dy: -1, legs: [SFL(4, -3), SNL(-2, 0)], moves: SNA(2, -2), vfx: [["trail", -4, 20, 0, 20, "#55545f"], ["trail", -3, 32, 1, 32, "#55545f"]], ms: 110 },
      { ...SSW(26, 26, -40), lean: 1, legs: [SFL(2, -1)], vfx: [["puff", 17, 46, 1]], ms: 90 },
    ] },
    // Flying (the take-off, before he turns into his bird), in profile: a crouch, a heave that splits the
    // ground and throws the chains up, the axe raised, then high with the knees tucked. He lands axe first.
    fly: { loop: true, frames: [
      { ...S, ...SINK(2), legs: [SNL(1, 0), SFL(-1, 0)], moves: SNA(0, 1), ms: 240 },
      { ...S, ...SINK(3), head: [1, 1], legs: [SNL(1, 0), SFL(-1, 0)], moves: SNA(0, 2), vfx: [crack(2, 26, 7)], ms: 180 },
      { ...S, dy: -3, moves: SNA(0, -3), vfx: [crack(0, 30, 8), ...chainUp(4, 8), ...chainUp(26, 8)], ms: 100 },
      { ...S, dy: -6, moves: SNA(0, -3), legs: [SNL(-1, -2), SFL(1, -2)], vfx: [mist(16, 42, 7, 6), ...chainUp(4, 4), ...chainUp(26, 4)], ms: 110 },
      { ...S, dy: -8, moves: SNA(0, -3), legs: [SNL(-1, -4), SFL(1, -4)], recolor: RED, vfx: [mist(16, 40, 8, 7)], glow: 1, ms: 220 },
    ], land: [
      { ...S, dy: -4, moves: SNA(0, -2), legs: [SNL(1, 0), SFL(-1, 0)], ms: 80 },
      { ...S, dy: 1, ...SINK(3), legs: [SNL(1, 0), SFL(-1, 0)], moves: SNA(0, 2), vfx: [crack(0, 40, 9), ["burst", 33, 46, 6, BLOODL], ...chainUp(2, 9), ...chainUp(30, 9)], recolor: RED, glow: 1, ms: 130 },
      { ...S, ...SINK(2), legs: [SNL(1, 0), SFL(-1, 0)], vfx: [crack(0, 40, 10), mist(16, 42, 9, 8)], ms: 180 },
      { ...S, ...SINK(1), vfx: [mist(16, 44, 6, 9)], ms: 220 }, { ms: 600 },
    ] },
  };
  // The clips the island gained last, his own as well.
  const AMBER = "#ffb347", SIREN = "#ff4a5a", COP = "#3a6aff", GREEN = "#7ad86a";
  // A chain across him from shoulder to hip, `n` of them, each a little lower.
  const wrap = (n) => [0, 1, 2, 3].slice(0, n).flatMap((i) => [["dots", CHAIN, ...Array.from({ length: 12 }, (_, k) => (k % 2 ? [] : [6 + 2 * k, 14 + i * 5 + (k >> 1)])).flat()],
    ["dots", IRON, ...Array.from({ length: 12 }, (_, k) => (k % 2 ? [6 + 2 * k, 14 + i * 5 + (k >> 1)] : [])).flat()]]);
  const glass = (x, y, k) => pix(x, y, ["wwwww", ".aaa.", "..a..", ".a.s.", "wwwww"].map((r, i) => (i === 1 && k > 1 ? ".a.a." : i === 3 && k > 1 ? ".aaa." : r)), { w: "#5e4024", a: AMBER, s: AMBER });
  const HOOD = { h: "#4a3322", H: "#74533a", n: "#4a3322", p: "#74533a", P: "#4a3322", d: "#24180f", O: "#4a3322", o: "#74533a" };
  // His crew at the gallows' foot: the crow from his pauldron, a rat that carries off the crumbs, and a
  // death's-head moth drawn to the lantern on his post.
  const RAT = { r: "#6a6070", R: "#8a8090", k: "#1a1418", p: "#d89aa0" };
  const rat = (x, f) => pix(x + (f % 4 < 2 ? 0 : 1), 43, [".rr.....", "krRrrr..", ".rRRrrrp", "..p.p..p"], RAT);
  const post = (x) => [...pix(x, 22, ["wwwwwwww", ".....ww.", ".....ww.", ".....ww.", "....lww.", "...LLww.", "....lww.", ".....ww."], { w: "#5e4024", l: "#3a2a1a", L: "#ffd25a" }),
    ["dots", "#5e4024", ...Array.from({ length: 18 }, (_, i) => [x + 5, 30 + i, x + 6, 30 + i]).flat()]];
  const moth = (x, y, f) => pix(x, y, f % 2 ? ["m.m", ".s.", "m.m"] : [".m.", "msm", ".m."], { m: "#b8a47a", s: "#fff0c8" });
  const raven = (x, y, f) => pix(x, y, [f % 4 === 1 ? "..kk...." : ".kk.....", f % 4 === 1 ? ".kek...." : "kekb....", f % 4 === 1 ? ".kkkb..." : ".kkk....", ".kKKkk..", "..kKKKkk", "..kkkk.k", "...b.b.."], { k: "#4a4a5e", K: "#7a7a92", e: "#ff6a5a", b: "#d8c49a" });
  const crewClip = (n) => ({ loop: true, cw: Math.round(AW * 4 / 3), frames: Array.from({ length: 8 }, (_, f) => ({
    head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0,
    vfx: [...(n === 3 ? post(58) : []), ...raven(43 + (f % 4 === 2 ? 1 : 0), 40, f), ...(f % 4 === 1 ? [["dots", "#c4b08a", 43, 47]] : []),
      ...(n >= 2 ? rat(51, f) : []),
      ...(n === 3 ? moth(54 + [0, 2, 3, 1][f % 4], 25 + [0, 1, 0, -1][f % 4], f) : [])],
    fx: n >= 2 && f === 6 ? [["note", 52, 36, BLOODL]] : [], ms: 260 })) });

  Object.assign(UNIQUE[NAME], {
    // Context nearly full: chain after chain wraps round him out of the ground, each one heavier, and he
    // sinks under them, the eyes gone red with the strain.
    heavy: { loop: true, frames: [1, 2, 3, 4].map((n) => ({ ...SINK(n - 1), head: [0, n > 2 ? 1 : 0], vfx: [...wrap(n), ...chainUp(2 + n * 6, 4)], recolor: n === 4 ? RED : {}, ms: n === 4 ? 520 : 380 })) },
    // A tool failed and the job goes on: a link of his own chain under his boot, a lurch caught on the
    // haft, a glare at the link; he kicks it away.
    stumble: { loop: false, frames: [
      { legs: [RL(2, -1)], vfx: [["dots", CHAIN, 22, 47, 24, 47], ["dots", IRON, 23, 47]], ms: 140 },
      { lean: 2, dx: 1, head: [2, 1], legs: [RL(3, 0)], ...RH(0, 2), fx: [BH], ms: 140 },
      { lean: 1, head: [1, 2], ...RH(0, 1), ms: 220 },
      { head: [1, 2], recolor: RED, vfx: [["dots", CHAIN, 22, 47, 24, 47]], ms: 300 },
      { legs: [RL(3, -3)], vfx: [["dots", CHAIN, 30, 40, 32, 38], ["dots", IRON, 31, 39]], ms: 140 },
      { vfx: [["dots", CHAIN, 40, 33]], ms: 200 }, { ms: 400 },
    ] },
    // Before he sleeps: a yawn that shows the whole red throat, the fist rubbing an eye under the hood;
    // then he leans on the haft.
    yawn: { loop: false, frames: [
      { ...LF(15, 12), head: [-1, 0], blink: 1, ms: 300 },
      { ...LF(16, 11), head: [-1, 0], blink: 1, ms: 200 },
      { head: [0, -1], band: -1, blink: 1, moves: LS(0, -1), vfx: [BEAK, ["dots", BLOODL, 15, 11, 16, 11]], ms: 600 },
      { lean: 1, ...SINK(1), head: [1, 2], blink: 1, ms: 900 },
    ] },
    // The user stopped him: the axe comes down and its blade bites the block; his hand comes off the haft
    // and stays open, shown: the sentence is stayed.
    stopped: { loop: false, frames: [
      { ...SW(30, 16, -110), lean: -1, ms: 200 },
      { ...SW(31, 30, -15), dy: 1, fx: [BH], vfx: [...log(33, 43, 1), ["dots", "#ab8456", 32, 42, 40, 41]], ms: 140 },
      { ...LF(6, 22), vfx: [...log(33, 43, 1), ...glove(5, 21)], head: [0, 1], ms: 700 },
      { ...LF(6, 22), vfx: [...log(33, 43, 1), ...glove(5, 21)], head: [0, 1], blink: 1, ms: 160 },
      { ...LF(6, 22), vfx: [...log(33, 43, 1), ...glove(5, 21)], head: [0, 1], ms: 700 },
    ] },
    // Out of turns until the plan resets: he reads the warrant again, waiting for the hour; a crow lands
    // on the axe's head to wait with him; he taps a boot.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ ...LF(12, 24),
      legs: k % 2 ? [LL(0, -1)] : [], head: [0, 2], blink: k === 4 ? 1 : 0,
      vfx: [...glove(11, 23), ...warrant(4, 22, k % 3), ...(k > 1 ? raven(30, -6, k) : k === 1 ? raven(36, -12, 1) : [])], ms: 420 })) },
    // The checks passed: the axe swung up over his head in both fists and down into the ground; the chains
    // leap up round him like a cheer, the rust sparks flying.
    celebrate: { loop: false, frames: [
      { ...SW(28, 8, -120), head: [0, -1], ms: 180 },
      { ...SW(24, 2, -150), dy: -3, head: [0, -1], vfx: [BEAK, ["dots", EDGE, 22, -10]], glow: 1, ms: 180 },
      { ...SW(33, 28, -90), dy: 1, vfx: [crack(10, 36, 11), ...chainUp(2, 11), ...chainUp(10, 14), ...chainUp(28, 14), ...chainUp(37, 11)], fx: [["note", 26, -8, BLOODL]], ms: 200 },
      { vfx: [...chainUp(2, 6), ...chainUp(37, 6), ["burst", 20, -6, 5, BLOODL], ["dots", "#ffd25a", 6, 18, 34, 14, 12, 8]], fx: [["star", 20, -8, GREEN]], recolor: RED, glow: 1, ms: 260 },
      { vfx: [mist(20, 44, 8, 12)], ms: 300 }, { ms: 400 },
    ] },
    // The checks failed: sirens. He folds his wings round his head and stands stock still, as an
    // executioner does on the scaffold: no one here, only feathers.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ ...LF(14, 6), recolor: HOOD, blink: k === 3 ? 0 : 1,
      vfx: [...glove(13, 5), ...(k === 3 ? [["dots", "#ff4a3a", 13, 8, 18, 8]] : []), ["dots", k % 2 ? SIREN : COP, 0, 0, 1, 0, 0, 1, 1, 1], ["dots", k % 2 ? COP : SIREN, 38, -2, 39, -2, 38, -1, 39, -1]],
      fx: k ? [] : [["bang", 22, -8, SIREN]], ms: 200 })) },
    // An answer about to run out of time: an hourglass in his free hand, the sand running out, his boot
    // tapping faster, an eye on you.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ ...LF(8, 18), head: [-1, k % 2], legs: k % 2 ? [LL(0, -2)] : [],
      vfx: [...glass(4, 11, k), ...glove(7, 17)], fx: [B(15, -8)], recolor: { E: AMBER }, ms: 180 })) },
    // His crew at the gallows' foot: the crow, then the rat, then the moth at the lantern.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  });
}

// The newer clips planned in his full grid: plan, subagent and web.
{
  const NAME = "Gallows Headsman";
  const CHALK = "#d8d0c0", CROW = "#7a7690", CROW2 = "#3a3846", MOON = "#e8f0ff";
  const TALLY = [[40, 40, 40, 46], [42, 40, 42, 46], [44, 40, 44, 46], [39, 45, 45, 41]];
  Object.assign(UNIQUE[NAME], {
    // Planning: he counts the day's work in chalk on the ground, three strokes and the one across.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => ({
      head: [1, 2], vfx: TALLY.slice(0, n).map(([a, b, c, d]) => ["trail", a, b, c, d, CHALK]).concat([["dots", CHALK, ...TALLY.slice(0, n).flatMap(([a, b, c, d]) => [a, b, c, d])]]),
      recolor: k === 4 ? { E: "#ff4a3a" } : {}, glow: k === 4 ? 1 : 0, ms: k === 3 ? 420 : 240,
    })) },
    // A helper: a crow comes down to his shoulder, listens, and flies off with the word.
    subagent: { loop: true, frames: [
      { vfx: flap(30, -6, true, CROW, CROW2), ms: 160 },
      { vfx: flap(26, 2, false, CROW, CROW2), ms: 160 },
      { head: [1, 0], vfx: flap(23, 8, false, CROW, CROW2), ms: 400 },
      { head: [1, 0], vfx: flap(28, 2, true, CROW, CROW2), ms: 140 },
      { vfx: flap(34, -4, false, CROW, CROW2), ms: 140 },
      { vfx: flap(38, -8, true, CROW, CROW2), ms: 140 },
      { ms: 300 },
    ] },
    // The web: the axe goes up and its blade flashes the moon at someone far off; a flash answers.
    web: { loop: true, frames: [
      { gear: [0, -1], ms: 220 },
      { gear: [0, -1], fx: [["star", 37, 4, MOON]], lamp: { x: 37, y: 6, r: 8, c: "#c8d8ff" }, ms: 160 },
      { gear: [0, -1], vfx: [["trail", 38, 5, 45, -2, MOON]], ms: 140 },
      { head: [1, -1], ms: 300 },
      { head: [1, -1], fx: [["star", 42, -6, MOON]], ms: 200 },
      { head: [1, -1], recolor: { E: "#ff4a3a" }, glow: 1, ms: 300 },
      { ms: 200 },
    ] },
  });
}
