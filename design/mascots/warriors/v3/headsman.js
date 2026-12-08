// Era II. The Gallows Headsman: the lappet-faced vulture, the most powerful vulture in Africa, its bare red
// head hung with folds of skin, as an executioner. His weapon is a headsman's axe; his gift is the
// chain and the blood-rust: chains burst from the ground where his axe falls, red mist hangs after it.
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
  const LL = (dx, dy) => ({ rows: [34, 47], cols: [7, 14], chars: "wWiIk", dx, dy });
  const RL = (dx, dy) => ({ rows: [34, 47], cols: [17, 24], chars: "wWiIk", dx, dy });
  const glove = (x, y) => pix(x, y, [".gg.", "gGGg", "gGGg", ".gg."], { g: "#3a2418", G: "#7e5636" });
  // The free hand out of the drawing, on a drawn arm from his left shoulder.
  const LF = (hx, hy) => ({ drop: [{ chars: "fFcCgG", rows: [20, 40], cols: [0, 6] }], draw: [["limb", 3, 21, hx, hy, 5, "cinere", "chain"]], vfx: glove(hx - 1, hy - 1) });
  // The axe in a drawn hand: the drawn arm and the axe leave the drawing, the arm comes from the shoulder.
  const SW = (hx, hy, ang) => ({ drop: [{ chars: "xmMqgG", cols: [29, 39] }, { chars: "fFcC", rows: [18, 27], cols: [26, 30] }], draw: armed(27, 19, hx, hy, ang, 4, "chain") });
  // The axe arm as wide as the drawn one, the axe at the grip, the fist over the haft.
  function armed(sx, sy, hx, hy, ang, w, lower) { return [["limb", sx, sy, hx, hy, w, "cinere", lower], ["weapon", hx, hy, ang], ["fist", hx + 0.5, hy + 0.5, "leather"]]; }
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["moves", "legs", "drop", "draw", "vfx", "fx"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  const SINK = (by) => ({ sink: { by, keep: "xmMqgG", carry: 0, above: 32 } });
  // His profile (war.side, facing right), for the clips that take him across the ground: the near leg,
  // the far leg, the near arm, the near arm drawn out to a hand, the axe in the far hand.
  const SNL = (dx, dy) => ({ rows: [39, 47], cols: [14, 22], chars: "iIk", dx, dy });
  const SFL = (dx, dy) => ({ rows: [39, 47], cols: [6, 13], chars: "iIk", dx, dy });
  const SNA = (dx, dy) => [{ rows: [21, 36], cols: [9, 16], chars: "fFcCgG", dx, dy }];
  const SLF = (hx, hy) => ({ side: 1, drop: [{ chars: "fFcCgG", rows: [21, 37], cols: [9, 16] }], draw: [["limb", 12, 22, hx, hy, 6, "cinere", "chain"]], vfx: glove(hx - 1, hy - 1) });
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

  WEAPONS[NAME] = { name: "headsman's axe", chars: "xmMqgG", cols: [29, 39], pivot: [33, 28.5], angle: -90 };

  ANIM[NAME] = {
    head: { chars: "OohHnEepP", rows: [0, 13] }, eyes: { chars: "E", to: "H" }, glow: RED, top: [15, -1],
    gear: { chars: "xmMqgG", rows: [0, 47], cols: [29, 39] },
    // Plants the axe a hand higher and drops it: the haft thuds, dust jumps.
    work: [{ ms: 240 }, { ...RH(0, -3), ms: 180 }, { dy: 1, vfx: [["puff", 33, 46, 2]], ms: 120 }, { ms: 300 }],
  };

  // Execution, in profile: a step in, the axe up behind his head, a chop down before him; the ground splits
  // red, the split runs away from him, and chains burst up out of it and fall back into a red mist.
  ACTIONS[NAME] = [
    { ...SSW(21, 12, -120), lean: -1, band: -1, moves: SNA(-1, 0), ms: 260 },
    { ...SSW(19, 9, -165), lean: -1, band: -1, legs: [SNL(1, -1)], moves: SNA(-2, 0), vfx: [["dots", CHAIN, 4, 14, 3, 16]], ms: 180 },
    { ...SSW(28, 16, -30), lean: 1, legs: [SNL(2, 0)], moves: SNA(1, 0), vfx: [["arc", 22, 13, 24, -165, -30, EDGE, 2]], ms: 70 },
    { ...SSW(31, 25, 55), lean: 1, dy: 1, ...SINK(2), legs: [SNL(2, 0)], moves: SNA(2, 1), vfx: [crack(42, 52, 1), ["dots", BLOODL, 44, 40, 48, 38, 51, 41, 46, 36]], ms: 120 },
    { ...SSW(31, 25, 55), lean: 1, ...SINK(1), legs: [SNL(2, 0)], moves: SNA(2, 1), vfx: [crack(42, 66, 2), mist(52, 42, 5, 1), ...chainUp(56, 7)], ms: 110 },
    { ...SSW(31, 25, 55), lean: 1, legs: [SNL(2, 0)], vfx: [crack(42, 78, 3), mist(60, 40, 6, 2), ...chainUp(56, 13), ...chainUp(64, 9), ...chainUp(72, 5)], ms: 120 },
    { ...S, legs: [SNL(1, 0)], vfx: [crack(42, 80, 4), mist(64, 36, 8, 3), ...chainUp(56, 15), ...chainUp(64, 14), ...chainUp(72, 11)], ms: 160 },
    { ...S, vfx: [crack(42, 80, 5), mist(64, 38, 9, 4), ...chainUp(64, 6), ...chainUp(72, 4)], ms: 200 },
    { ...S, vfx: [mist(64, 42, 7, 5)], ms: 240 },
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
    // Asking: his palm up, the axe tipped toward you, the head cocked under a red "?".
    question: { loop: true, frames: [
      { ...P(SW(33, 28, -80), LF(7, 27)), head: [1, 0], fx: [["ask", 15, -8, BLOODL]], vfx: [...glove(6, 26)], ms: 460 },
      { ...P(SW(33, 28, -80), LF(7, 26)), head: [1, 0], blink: 1, fx: [["ask", 15, -8, BLOOD]], vfx: [...glove(6, 25)], ms: 140 },
      { ...P(SW(33, 28, -95), LF(7, 27)), head: [-1, 0], lean: -1, fx: [["ask", 15, -8, BLOODL]], vfx: [...glove(6, 26)], ms: 460 },
    ] },
    // Listening: a hand cupped by the side of his hood, turned to a far bell; the sound comes in to him.
    listen: { loop: true, frames: [
      { ...LF(8, 8), head: [-1, 0], lean: -1, vfx: [...glove(7, 7), ["arc", 10, 6, 16, 145, 215, CHAIN, 1]], ms: 300 },
      { ...LF(8, 8), head: [-1, 0], lean: -1, vfx: [...glove(7, 7), ["arc", 10, 6, 12, 145, 215, CHAIN, 1]], ms: 260 },
      { ...LF(8, 8), head: [-1, 0], lean: -1, legs: [LL(0, -1)], vfx: [...glove(7, 7), ["arc", 10, 6, 8, 145, 215, BLOODL, 1]], ms: 260 },
      { ...LF(8, 8), head: [-1, 1], blink: 1, vfx: [...glove(7, 7)], ms: 140 }, { head: [-1, 0], ms: 320 },
    ] },
    // Speaking: a slow sentence; the axe haft knocks the ground to each word, the fist weighs them.
    speak: { loop: true, frames: [
      { ...RH(0, -2), moves: LA(0, -3), fx: [["talk", 22, -7, BLOODL]], vfx: [BEAK], ms: 180 },
      { dy: 1, ...SINK(1), head: [0, 1], fx: [["talk", 22, -7, BLOODL]], vfx: [["puff", 33, 46, 1]], ms: 160 },
      { moves: LA(0, -1), head: [1, 0], fx: [["talk", 22, -7, CHAIN]], vfx: [BEAK], ms: 200 },
      { blink: 1, ms: 110 }, { ms: 260 },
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
      { head: [0, -2], band: -1, vfx: [...meat(14, 6), BEAK], ms: 160 },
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
    // Sun: he leans back on the planted axe, face up, eyes shut; the warmth draws a glint along the blade.
    sun: { loop: true, frames: [
      { lean: 1, head: [1, -2], band: -1, moves: LS(0, -1), blink: 1, vfx: [...pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: "#d0a64a", S: "#f2d98a", W: "#ffffff" }), ["dots", EDGE, 38, 8]], ms: 1000 },
      { lean: 1, head: [1, -2], band: 0, blink: 1, vfx: [...pix(-1, -7, [".s.s.", "sSSSs", ".SWS.", "sSSSs", ".s.s."], { s: "#d0a64a", S: "#f2d98a", W: "#ffffff" }), ["dots", EDGE, 37, 13]], ms: 1000 },
    ] },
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
      { ...LF(2, -3), head: [0, -2], band: -1, lean: -1, blink: 1, vfx: [...glove(1, -4), BEAK, ["dots", "#2a0a0a", 15, 13, 16, 13]], ms: 520 },
      { ...LF(2, -3), head: [0, -2], band: -1, lean: -1, blink: 1, vfx: [...glove(1, -4), BEAK], ms: 360 },
      { moves: [...LS(0, -2), ...RS(0, -2)], ms: 120 }, { ...SINK(1), ms: 120 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Editing, in profile: he splits a log on the ground before him, the axe over his head and down; chips fly.
    edit: { loop: true, frames: [
      { ...SSW(21, 10, -115), lean: -1, band: -1, vfx: log(36, 43), ms: 240 },
      { ...SSW(30, 25, 60), lean: 1, ...SINK(2), legs: [SNL(1, 0)], vfx: [...log(36, 43, 1), ["dots", "#ab8456", 35, 39, 40, 38, 43, 41]], ms: 110 },
      { ...SSW(30, 25, 60), lean: 1, ...SINK(1), legs: [SNL(1, 0)], vfx: log(36, 43, 1), ms: 200 },
      { ...SSW(21, 10, -115), lean: -1, band: -1, vfx: log(36, 43, 1), ms: 220 },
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
}
