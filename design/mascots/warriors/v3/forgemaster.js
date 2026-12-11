// Era II. The Caldera Forgemaster's own clips, every one of them here. Who he is, in every clip: the Andean condor,
// the great vulture of the high Andes that rides the air over the volcanoes, as the smith of the
// crater: slow, warm, unhurried as cooling rock and as sudden as an eruption. His armour is obsidian
// split by magma seams that brighten with his mood; his weapon is a hammer whose head is an anvil, its
// striking face still red. His gift is the eruption: where the anvil falls the ground splits, lava
// runs in the crack and geysers of it burst up and rain back down as black rock. When he must not be
// seen he goes still and cools, and is only a black rock. His crew lives on the warm slope: a llama
// cria, a lava lizard that suns itself on the anvil, a chinchilla.
// Written straight in his 40 x 48 grid (no bigger()): every clip moves the body, each has its own reason.
{
  const h01 = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
  const NAME = "Caldera Forgemaster";
  const MAG = "#ff6a1a", MAGL = "#ffb03a", HOT = "#fff0a8", ROCK = "#2a2230", ROCKL = "#4a4058", SMOKE = "#4a4450", SMOKEL = "#6e6878", ASHL = "#c8c4cc", EMBER = "#ff8a2a";
  const WCH = "hSuUgGy";
  const ARM = "WwfFoXmx";
  const LA = (dx, dy) => [{ rows: [13, 31], cols: [0, 10], chars: ARM, dx, dy }];
  const LS = (dx, dy) => [{ rows: [2, 12], cols: [0, 11], chars: "oXmx", dx, dy }, ...LA(dx, dy)];
  const RA = (dx, dy) => [{ rows: [13, 31], cols: [29, 39], chars: ARM, dx, dy }];
  const RS = (dx, dy) => [{ rows: [2, 12], cols: [28, 39], chars: "oXmx", dx, dy }, ...RA(dx, dy)];
  // The hammer arm: the arm, and the hand with the hammer in it (the gear), drawn together.
  const RH = (dx, dy) => SW(35 + dx, 29 + dy, 90);
  const LL = (dx, dy) => ({ rows: [34, 47], cols: [8, 18], chars: "xmXfFiz", dx, dy });
  const RL = (dx, dy) => ({ rows: [34, 47], cols: [21, 29], chars: "xmXfFiz", dx, dy });
  // An obsidian gauntlet, a magma seam across the knuckles.
  const glove = (x, y) => pix(x, y, [".gg.", "gGGg", "gmmg", ".gg."], { g: "#251f2e", G: "#5c5070", m: MAG });
  // The free hand out of the drawing, on a drawn arm from his left shoulder.
  const LF = (hx, hy) => ({ drop: [{ chars: ARM, rows: [13, 31], cols: [0, 10] }], draw: [["limb", 6, 14, hx, hy, 6, "black", "obsid"]], vfx: glove(hx - 1, hy - 1) });
  // The hammer in a drawn hand: the drawn arm and the hammer leave the drawing, the arm comes from the shoulder.
  const SW = (hx, hy, ang) => ({ drop: [{ chars: WCH, cols: [26, 39] }, { chars: ARM, rows: [13, 31], cols: [29, 39] }], draw: armed(34, 14, hx, hy, ang, 6, "obsid") });
  function armed(sx, sy, hx, hy, ang, w, lower) { return [["limb", sx, sy, hx, hy, w, "black", lower], ["weapon", hx, hy, ang], ["fist", hx + 0.5, hy + 0.5, "obsid"]]; }
  const P = (...ps) => ps.reduce((a, p) => {
    const o = { ...a, ...p };
    for (const k of ["moves", "legs", "drop", "draw", "vfx", "fx"]) if (a[k] || p[k]) o[k] = [].concat(a[k] ?? [], p[k] ?? []);
    return o;
  }, {});
  // Sinks from the chest: the hand on the haft stays where it holds it.
  const SINK = (by) => ({ sink: { by, keep: WCH, carry: 0, above: 26 } });
  // His profile (war.side, facing right): the near leg, the far leg; the hammer is in the near hand, so
  // a drawn hammer takes the near arm with it and the breastplate closes over where it was.
  const SNL = (dx, dy) => ({ rows: [38, 47], cols: [16, 24], chars: "xmXiz", dx, dy });
  const SFL = (dx, dy) => ({ rows: [38, 47], cols: [7, 15], chars: "xmXiz", dx, dy });
  const SSW = (hx, hy, ang) => ({ side: 1, drop: [{ chars: WCH }, { chars: ARM, rows: [13, 30], cols: [10, 21], to: "X" }], draw: armed(15, 15, hx, hy, ang, 6, "obsid") });
  const S = { side: 1 };
  // The ground split open, lava glowing in its depth; cooled, the same crack in black rock.
  const crack = (x0, x1, seed, c = MAG) => ["dots", c, ...Array.from({ length: x1 - x0 + 1 }, (_, i) => [x0 + i, 47 - ((h01(i, seed) * 3) | 0)]).flat()];
  const cooled = (x0, x1, seed) => [crack(x0, x1, seed, ROCK), ["dots", MAG, ...Array.from({ length: x1 - x0 + 1 }, (_, i) => (h01(seed, i) > 0.8 ? [x0 + i, 47] : [])).flat()]];
  // A geyser of lava up out of the crack, `h` tall, spraying at its top.
  const geyser = (x, h, seed) => {
    const body = [], core = [], spray = [];
    for (let i = 0; i < h; i++) {
      const w = i > h - 4 ? 2 : 1, sx = Math.round((h01(i, seed) - 0.5) * 1.4);
      for (let d = -w; d <= w; d++) (d ? body : core).push(x + sx + d, 47 - i);
    }
    for (let k = 0; k < 7; k++) spray.push(x + Math.round((h01(k, seed + 3) * 2 - 1) * 5), 46 - h - Math.round(h01(seed + 5, k) * 4));
    return [["dots", MAG, ...body], ["dots", MAGL, ...core], ["dots", HOT, ...core.slice(0, 8)], ["dots", MAGL, ...spray]];
  };
  const rocks = (cx, cy, r, n, seed) => ["dots", ROCKL, ...Array.from({ length: n }, (_, k) => [cx + Math.round((h01(k, seed) * 2 - 1) * r), cy + Math.round((h01(seed, k) * 2 - 1) * r / 2)]).flat()];
  const smoke = (cx, cy, r, seed) => [["dots", SMOKE, ...Array.from({ length: 2 * r }, (_, k) => [cx + Math.round((h01(k, seed) * 2 - 1) * r), cy + Math.round((h01(seed, k) * 2 - 1) * r / 2)]).flat()],
    ["dots", SMOKEL, ...Array.from({ length: r }, (_, k) => [cx + Math.round((h01(k + 9, seed) * 2 - 1) * r), cy - 1 + Math.round((h01(seed, k + 9) * 2 - 1) * r / 3)]).flat()]];
  const embers = (cx, cy, r, seed) => ["dots", EMBER, ...Array.from({ length: 4 }, (_, k) => [cx + Math.round((h01(k, seed) * 2 - 1) * r), cy - Math.round(h01(seed, k) * r)]).flat()];
  const BEAK = ["dots", "#1a0808", 19, 9, 20, 9];
  // His mood in the seams: hot (they brighten, the eyes go white-gold), cooled (they go dull).
  const HOTC = { E: "#ffb03a", e: "#fff0a8", m: "#ffb03a", M: "#fff0a8" };
  const COOL = { m: "#5a2a1e", M: "#7a3a22", Y: "#9a5a32", e: "#7a4a2a", g: "#6a2a16", G: "#8a4220", y: "#a8683a" };
  const STONE = { ...COOL, m: "#2a2230", M: "#3b3249", Y: "#3b3249", e: "#120c0c", g: "#2a2230", G: "#3b3249", y: "#3b3249" };
  const tablet = (x, y, line) => pix(x, y, ["kKKKKKKk", ...[0, 1, 2].map((i) => (i === line ? "KyyyyyKK" : "KggKggKK")), "KKKKKKKK", "kKKKKKKk"], { k: "#141118", K: "#3b3249", g: "#c8501a", y: "#ffd06a" });
  const coal = (x, y) => pix(x, y, [".mm.", "mYYm", ".mm."], { m: MAG, Y: HOT });
  const bar = (x, y, hot) => pix(x, y, ["iiiiiii", hot ? "mMMYMMm" : "IIIIIII"], { i: "#5a5a66", I: "#3a3a46", m: MAG, M: MAGL, Y: HOT });
  const lizard = (x, y, f = 0) => pix(x, y, [f % 2 ? ".o....." : "o......", "LoLLLl.", ".l.l..l"], { L: "#e85a1e", l: "#2a1a14", o: "#ffb03a" });

  WEAPONS[NAME] = { name: "anvil hammer", chars: WCH, cols: [26, 39], pivot: [35, 29], angle: 90 };

  ANIM[NAME] = {
    head: { chars: "cCHnEepqP", rows: [0, 9] }, eyes: { chars: "Ee", to: "H" }, glow: HOTC, top: [19, -1],
    gear: { chars: WCH, rows: [0, 47], cols: [26, 39] },
    // Lifts the anvil a hand and lets it fall: the ground thuds, an ember jumps.
    work: [{ ms: 240 }, { ...RH(0, -3), ms: 180 }, { dy: 1, vfx: [["puff", 34, 46, 2], ["dots", MAGL, 30, 44]], ms: 120 }, { ms: 300 }],
  };

  // The eruption, in profile: a step in, the anvil up behind his head, slammed down before him; the
  // ground splits, lava runs out along the crack, and geysers of it burst up, rocks flying, then rain
  // back down as black rock under a hanging smoke.
  ACTIONS[NAME] = [
    { ...SSW(20, 14, -110), lean: -1, band: -1, ms: 260 },
    { ...SSW(18, 9, -160), lean: -1, band: -1, legs: [SNL(1, -1)], glow: 1, vfx: [embers(12, 6, 4, 1)], ms: 200 },
    { ...SSW(29, 17, -20), lean: 1, legs: [SNL(2, 0)], vfx: [["arc", 20, 14, 22, -160, -20, MAGL, 2]], ms: 70 },
    { ...SSW(31, 30, 60), lean: 1, dy: 1, ...SINK(2), legs: [SNL(2, 0)], glow: 1, vfx: [crack(38, 50, 1), ["burst", 41, 45, 5, MAGL], rocks(44, 38, 5, 6, 1)], ms: 120 },
    { ...SSW(31, 30, 60), lean: 1, ...SINK(1), legs: [SNL(2, 0)], glow: 1, vfx: [crack(38, 62, 2), ...geyser(54, 10, 1), rocks(52, 32, 7, 6, 2), ...smoke(46, 40, 4, 1)], ms: 110 },
    { ...SSW(31, 30, 60), lean: 1, legs: [SNL(2, 0)], vfx: [crack(38, 72, 3), ...geyser(54, 22, 2), ...geyser(63, 13, 3), rocks(58, 20, 9, 8, 3), ...smoke(48, 36, 6, 2)], ms: 140 },
    { ...S, legs: [SNL(1, 0)], vfx: [crack(38, 72, 4), ...geyser(54, 26, 4), ...geyser(63, 19, 5), ...geyser(70, 9, 6), ...smoke(58, 18, 8, 3)], ms: 180 },
    { ...S, vfx: [...cooled(38, 72, 5), ["dots", ROCKL, 52, 30, 57, 26, 61, 33, 66, 28, 55, 38, 64, 40], ["dots", MAG, 54, 42, 63, 44], ...smoke(60, 14, 9, 4)], ms: 220 },
    { ...S, vfx: [...cooled(38, 72, 6), ...smoke(60, 18, 7, 5)], ms: 260 },
    { ms: 380 },
  ];

  RUN[NAME] = { back: LL(0, 0), front: RL(0, 0), top: 32, dust: [10, 22] };

  // Done: the anvil up and down beside him, the seams flaring; a fist raised, a roar, embers off him.
  DONE[NAME] = [
    { ...SW(31, 12, -110), lean: -1, ms: 220 },
    { dy: 1, ...SINK(2), glow: 1, vfx: [crack(26, 40, 6), ["puff", 34, 46, 3], ["burst", 34, 46, 4, MAGL]], ms: 120 },
    { ...LF(5, 2), head: [0, -1], band: -1, vfx: [...glove(4, 1), BEAK], ms: 260 },
    { ...LF(6, 0), head: [0, -1], band: -1, vfx: [...glove(5, -1), BEAK, embers(6, -2, 5, 2)], glow: 1, ms: 220 },
    { ...LF(5, 2), head: [0, -1], vfx: [...glove(4, 1), embers(18, 6, 8, 3)], glow: 1, ms: 220 },
    { moves: [...LS(0, -1)], band: -1, vfx: [["dots", ASHL, 12, 9, 26, 8, 19, 6]], ms: 300 }, { ms: 500 },
  ];

  // Idle: the seams pulse with his breath; he lifts the anvil a little and sets it down; embers rise
  // off his shoulders and ash drifts off the ruff.
  IDLE[NAME] = idleOf([
    { glow: 1, ms: 240 }, { ms: 200 }, { glow: 1, ms: 240 },
    { ...RH(0, -2), ms: 160 }, { vfx: [["puff", 34, 46, 2], ["dots", MAGL, 30, 44, 38, 43]], ms: 140 },
    { head: [1, 1], vfx: [embers(5, 3, 3, 4), embers(34, 3, 3, 5)], ms: 260 },
    { head: [1, 1], blink: 1, ms: 120 },
    { head: [-1, 0], moves: LS(0, -1), lean: -1, legs: [RL(0, -1)], ms: 260 }, { head: [1, 0], lean: 1, legs: [LL(0, -1)], ms: 260 },
    { vfx: [["dots", ASHL, 12, 10, 27, 9], ["dots", "#9a96a2", 13, 12]], ms: 200 },
  ]);

  // Sleep: on his feet, leaning on the hammer, the seams going dull as he cools; a lava lizard climbs
  // up on the warm anvil, and goes off again at a snore.
  SLEEP[NAME] = [
    { lean: 1, ...SINK(1), head: [1, 3], moves: LA(0, 1), blink: 1, recolor: COOL, fx: [["zs", 22, -4, "#b8b8c4"]], ms: 1400 },
    { lean: 1, ...SINK(2), head: [1, 3], moves: LA(0, 2), blink: 1, recolor: COOL, vfx: lizard(30, 41), fx: [["zs", 22, -4, "#b8b8c4"], ["z", 25, -8, "#b8b8c4"]], ms: 1400 },
    { lean: 1, ...SINK(1), head: [1, 3], moves: LA(0, 1), blink: 1, recolor: COOL, vfx: lizard(31, 35, 1), fx: [["zs", 22, -4, "#b8b8c4"]], ms: 1200 },
    { lean: 1, ...SINK(2), head: [1, 2], moves: LA(0, 2), blink: 1, recolor: COOL, vfx: [...lizard(33, 35), ["puff", 21, 8, 2]], fx: [["z", 22, -6, "#b8b8c4"]], ms: 300 },
    { lean: 1, ...SINK(1), head: [1, 3], moves: LA(0, 1), blink: 1, recolor: COOL, vfx: lizard(37, 44, 1), ms: 1000 },
  ];

  // Approval: the hammer waits on you: he turns it slowly in his hand, the hot face catching the light,
  // tapping it on the ground between turns.
  const BH = ["bang", 19, -8];
  APPROVAL[NAME] = [
    { dy: -1, fx: [BH], ms: 110 },
    { ...SW(35, 29, 75), fx: [BH], vfx: [["dots", HOT, 30, 46]], ms: 220 },
    { ...SW(35, 29, 90), fx: [BH], glow: 1, ms: 200 },
    { ...SW(35, 29, 105), fx: [BH], vfx: [["dots", HOT, 38, 46]], glow: 1, ms: 220 },
    { ...RH(0, -3), fx: [BH], ms: 160 }, { dy: 1, fx: [BH], vfx: [["puff", 34, 46, 2]], ms: 120 },
    { head: [1, 1], blink: 1, fx: [BH], ms: 140 }, { head: [1, 1], fx: [BH], ms: 400 },
  ];

  // Search, in profile: he hunts by smell, as condors do on the thermals: the beak pushed out ahead, a
  // step after the warm air coming to him in threads, a look up, then it is found and the seams flare.
  const SCENT = (k) => ["dots", ASHL, ...[0, 1, 2].flatMap((i) => [37 + 3 * i + (4 - k), 7 + ((i + k) % 2)])];
  SEARCH[NAME] = [
    { ...S, head: [1, 1], lean: 1, legs: [SNL(2, -1)], vfx: [SCENT(0)], ms: 260 },
    { ...S, head: [2, 1], lean: 1, legs: [SNL(2, 0)], vfx: [SCENT(2)], ms: 220 },
    { ...S, head: [2, 2], lean: 1, legs: [SNL(2, 0)], blink: 1, vfx: [SCENT(4)], ms: 160 },
    { ...S, head: [-1, -1], lean: -1, legs: [SFL(-1, -1)], ms: 260 },
    { ...S, head: [1, 0], glow: 1, vfx: [SCENT(1)], ms: 240 },
    { ms: 300 },
  ];

  // Fail: he strides, his boot finds a lump of his own cooled lava, he goes down on his knees, smoke out
  // of the seams, dizzy; the hammer stands where he left it.
  // Down on his knees he lets go of the haft: the hand rests on the knee and the weapon stands alone.
  const KNEEL = { drop: [{ chars: ARM, rows: [13, 31], cols: [29, 39] }, { chars: WCH, cols: [26, 39] }], draw: [["weapon", 35, 29, 90], ["limb", 34, 19, 31, 36, 6, "black", "obsid"]], vfx: glove(30, 35) };
  FAIL[NAME] = [
    { legs: [RL(2, -2)], lean: 1, ms: 160 },
    { legs: [RL(2, 0), LL(-1, -1)], vfx: [["dots", ROCK, 20, 47, 21, 47, 22, 46], ["dots", MAG, 21, 46]], ms: 140 },
    { legs: [LL(1, -3)], lean: 2, dy: 1, head: [1, 2], fx: [["bang", 24, -6]], ms: 120 },
    P(KNEEL, { ...SINK(5), lean: 2, head: [1, 4], moves: LA(1, 4), vfx: [["puff", 10, 46, 2], ["puff", 24, 46, 2]], ms: 200 }),
    ...SHAKE(P(KNEEL, { ...SINK(5), head: [1, 4], moves: LA(1, 4), recolor: COOL, fx: [["dizzy", 18, 2, MAGL]], vfx: smoke(19, 4, 3, 6) }), 4, 90),
    ...DOWN(17, 3, P(KNEEL, { ...SINK(5), head: [0, 4], moves: LA(1, 4), recolor: COOL })),
  ];

  // Hello: the hammer raised upright before him in salute, the anvil over his head, his fist to his
  // chest, a bow.
  HELLO[NAME] = [
    { ...SW(33, 26, -90), ms: 180 },
    { ...P(SW(32, 24, -90), LF(17, 20)), vfx: [...glove(16, 19), ["dots", HOT, 31, 6]], ms: 300 },
    { ...P(SW(32, 24, -90), LF(17, 20)), head: [0, 2], ...SINK(1), vfx: [...glove(16, 19)], ms: 420 },
    { ...P(SW(32, 24, -90), LF(17, 20)), head: [0, 1], blink: 1, vfx: [...glove(16, 19)], ms: 140 }, { ms: 500 },
  ];

  UNIQUE[NAME] = {
    // Thinking: he scratches the back of his head and looks up at the sky; a smoke ring of a thought.
    think: { loop: true, frames: [
      { ...LF(13, 3), head: [1, -1], ms: 260 },
      { ...LF(12, 2), head: [1, -1], vfx: [...glove(11, 1), ["dots", SMOKEL, 26, -3]], ms: 220 },
      { ...LF(13, 3), head: [1, -1], vfx: [...glove(12, 2), ["dots", SMOKEL, 26, -3, 28, -5]], ms: 220 },
      { ...LF(12, 2), head: [1, -1], legs: [LL(0, -1)], vfx: [...glove(11, 1), ["ring", 30, -7, 2, 1, SMOKEL]], ms: 480 },
      { head: [1, 0], blink: 1, ms: 160 }, { head: [1, 0], ms: 300 },
    ] },
    // Reading: an obsidian tablet in his free hand, its runes glowing one line at a time; he nods.
    read: { loop: true, frames: [0, 1, 2].map((l) => ({ ...LF(14, 26), head: [-1, 1 + (l % 2)], vfx: [...tablet(8, 18, l), ...glove(13, 25)], ms: 520 }))
      .concat([{ ...LF(14, 26), head: [-1, 2], ...SINK(1), blink: 1, vfx: [...tablet(8, 18, -1), ...glove(13, 25)], ms: 260 }]) },
    // Asking: a bar off the anvil held up close to his eye, turned in the light; is it done? The head
    // cocked one way then the other under an orange "?", the bar cooling while he waits for the word.
    question: { loop: true, frames: [
      { ...LF(14, 13), head: [-1, 1], fx: [["ask", 19, -8, MAGL]], vfx: [...bar(8, 11, 1), ...glove(13, 12)], ms: 380 },
      { ...LF(14, 12), head: [-1, 1], blink: 1, fx: [["ask", 19, -8, MAGL]], vfx: [...bar(8, 10, 1), ...glove(13, 11)], ms: 140 },
      { ...LF(13, 13), head: [1, 0], fx: [["ask", 19, -8, MAG]], vfx: [...bar(7, 11, 1), ...glove(12, 12)], ms: 300 },
      { ...LF(13, 14), head: [2, 1], lean: 1, fx: [["ask", 19, -8, MAGL]], vfx: [...bar(7, 12), ...glove(12, 13)], ms: 420 },
      { ...LF(14, 13), head: [0, 1], fx: [["ask", 19, -8, MAGL]], vfx: [...bar(8, 11), ...glove(13, 12)], ms: 300 },
    ] },
    // Listening: a hand cupped by his head, turned to the mountain; its rumble comes in to him.
    listen: { loop: true, frames: [
      { ...LF(11, 6), head: [-1, 0], lean: -1, vfx: [...glove(10, 5), ["arc", 12, 5, 16, 145, 215, SMOKEL, 1]], ms: 300 },
      { ...LF(11, 6), head: [-1, 0], lean: -1, vfx: [...glove(10, 5), ["arc", 12, 5, 12, 145, 215, SMOKEL, 1]], ms: 260 },
      { ...LF(11, 6), head: [-1, 0], lean: -1, legs: [LL(0, -1)], vfx: [...glove(10, 5), ["arc", 12, 5, 8, 145, 215, MAGL, 1]], ms: 260 },
      { ...LF(11, 6), head: [-1, 1], blink: 1, vfx: [...glove(10, 5)], ms: 140 }, { head: [-1, 0], ms: 320 },
    ] },
    // Speaking: slow and warm; the anvil knocks the ground at each word, the free fist weighs them, the
    // seams brighten as he gets going, and a smoke breath hangs at the end.
    speak: { loop: true, frames: [
      { ...RH(0, -2), moves: LA(0, -3), fx: [["talk", 25, -7, MAGL]], vfx: [BEAK], ms: 180 },
      { dy: 1, ...SINK(1), head: [0, 1], fx: [["talk", 25, -7, MAGL]], vfx: [["puff", 34, 46, 1]], ms: 160 },
      { ...LF(12, 18), head: [1, 0], glow: 1, fx: [["talk", 25, -7, ASHL]], vfx: [BEAK, ...glove(11, 17)], ms: 200 },
      { ...LF(12, 21), head: [1, 1], fx: [["talk", 25, -7, MAGL]], vfx: [...glove(11, 20)], ms: 180 },
      { ...RH(0, -2), head: [0, 0], fx: [["talk", 25, -7, MAGL]], vfx: [BEAK], ms: 160 },
      { dy: 1, ...SINK(1), vfx: [["puff", 34, 46, 1], ...smoke(20, 11, 3, 7)], ms: 220 },
      { blink: 1, vfx: smoke(21, 9, 2, 8), ms: 140 }, { ms: 260 },
    ] },
    // Dancing: a heavy stomp, foot and foot, lava jumping out of the ground at each; then the hammer
    // spun once round in his hand.
    dance: { loop: true, frames: [
      { legs: [LL(0, -3)], lean: -1, moves: LA(0, -3), fx: [["note", 4, -6, MAGL]], ms: 200 },
      { ...SINK(1), dy: 1, vfx: [["puff", 12, 46, 1], ["dots", MAG, 10, 45, 15, 44]], ms: 140 },
      { legs: [RL(0, -3)], lean: 1, ...RH(0, -3), fx: [["note", 30, -6, MAGL]], ms: 200 },
      { ...SINK(1), dy: 1, vfx: [["puff", 25, 46, 1], ["dots", MAG, 23, 44, 27, 45]], ms: 140 },
      { ...SW(34, 26, 45), vfx: [["arc", 34, 26, 18, 90, 45, MAGL, 1]], ms: 120 },
      { ...SW(34, 26, 0), vfx: [["arc", 34, 26, 18, 45, 0, MAGL, 1]], ms: 120 },
      { ...SW(34, 26, -90), vfx: [["arc", 34, 26, 18, 0, -90, MAGL, 1]], ms: 120 },
      { ...SW(35, 29, 90), ms: 160 },
    ] },
    // Swallowing: a live coal tossed up, caught, the head back, gulped down; the seams flare after it.
    swallow: { loop: false, frames: [
      { ...LF(12, 18), vfx: [...glove(11, 17), ...coal(11, 14)], ms: 240 },
      { ...LF(12, 12), vfx: [...glove(11, 11), ...coal(17, 2)], ms: 160 },
      { head: [0, -1], vfx: [...coal(18, -3)], ms: 160 },
      { head: [0, -2], band: -1, vfx: [...coal(18, 6), BEAK], ms: 160 },
      { head: [0, -1], band: -1, glow: 1, vfx: [["dots", MAG, 19, 12, 20, 12]], ms: 200 },
      { blink: 1, glow: 1, moves: [...LS(0, -1), ...RS(0, -1)], gear: [0, -1], ms: 220 }, { ms: 400 },
    ] },
    // Preening: he shakes the ash out of his white ruff and rubs his comb; ash falls round him.
    preen: { loop: false, frames: [
      { ...LF(14, 9), head: [-1, 0], vfx: [["dots", ASHL, 14, 13, 20, 14]], ms: 240 },
      { ...LF(15, 10), head: [-1, 1], vfx: [...glove(14, 9), ["dots", ASHL, 13, 16, 21, 17, 25, 15]], ms: 200 },
      { ...LF(16, 1), head: [0, 1], vfx: [...glove(15, 0), ["dots", ASHL, 12, 20, 24, 21]], ms: 200 },
      { head: [-1, 0], dx: -1, vfx: [["dots", ASHL, 11, 24, 27, 23]], ms: 90 }, { head: [1, 0], dx: 1, ms: 90 }, { head: [-1, 0], dx: -1, ms: 90 },
      { blink: 1, ms: 140 }, { ms: 400 },
    ] },
    // Startled: he jumps, the seams flaring, the hammer snatched up across him; he lands wide, looking round.
    startle: { loop: false, frames: [
      { dy: -4, ...SW(30, 24, -45), legs: [LL(-1, 0), RL(1, 0)], fx: [["bang", 19, -8]], glow: 1, vfx: [embers(19, 8, 9, 9)], ms: 120 },
      { dy: -2, ...SW(30, 24, -45), fx: [["bang", 19, -8]], glow: 1, ms: 100 },
      { ...SINK(2), ...SW(30, 26, -45), legs: [LL(-1, 0), RL(1, 0)], fx: [["bang", 19, -8]], vfx: [["puff", 12, 46, 2], ["puff", 25, 46, 2]], ms: 260 },
      { ...SINK(2), ...SW(30, 26, -45), legs: [LL(-1, 0), RL(1, 0)], head: [-1, 0], ms: 220 },
      { ...SINK(1), ...SW(33, 27, -70), head: [1, 0], blink: 1, ms: 220 }, { ms: 400 },
    ] },
    // Sun: as condors ride the thermals, he stands over a vent in the ground with his arms out and his
    // eyes shut, the hot air rising round him in wavering threads, the seams glowing with it; the lava
    // lizard comes out to bask on the anvil.
    sun: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ ...LF(2, 12), lean: -1, head: [0, -2], band: k % 2 ? 0 : -1, blink: 1, glow: k % 2,
      vfx: [...glove(1, 11), crack(12, 26, 9), ...[0, 1, 2, 3, 4].map((i) => ["dots", i % 2 ? SMOKEL : MAGL, 13 + i * 3 + ((i + k) % 2), 40 - ((k * 7 + i * 5) % 30)]),
        ...(k ? lizard(30 + k, 36) : [])], ms: 700 })) },
    // Threat, in profile: the hammer held out before him, a crouch, the seams white-hot; lava drips off
    // the anvil and hisses on the ground.
    threat: { loop: true, frames: [
      { ...SSW(26, 24, -30), ...SINK(2), legs: [SNL(2, 0), SFL(-2, 0)], glow: 1, vfx: [["dots", MAG, 42, 16]], ms: 360 },
      { ...SSW(26, 23, -30), ...SINK(2), dx: 1, legs: [SNL(2, 0), SFL(-2, 0)], glow: 1, fx: [["vein", 24, -7, MAGL]], vfx: [["dots", MAG, 42, 21]], ms: 120 },
      { ...SSW(26, 24, -30), ...SINK(2), legs: [SNL(2, -2), SFL(-2, 0)], glow: 1, fx: [["vein", 24, -7, MAGL]], vfx: [["dots", MAG, 42, 28]], ms: 200 },
      { ...SSW(26, 24, -30), ...SINK(3), dy: 1, legs: [SNL(2, 0), SFL(-2, 0)], glow: 1, vfx: [["dots", MAG, 41, 46], ["puff", 41, 44, 2], ...smoke(41, 41, 2, 9)], ms: 220 },
    ] },
    // Gaping: a long yawn, the free arm stretched up, a puff of smoke out of the beak, then a shrug.
    gape: { loop: true, frames: [
      { head: [0, -1], band: -1, ms: 260 },
      { ...LF(3, -3), head: [0, -2], band: -1, lean: -1, blink: 1, vfx: [...glove(2, -4), BEAK, ...smoke(20, 4, 2, 10)], ms: 520 },
      { ...LF(3, -3), head: [0, -2], band: -1, lean: -1, blink: 1, vfx: [...glove(2, -4), BEAK], ms: 360 },
      { moves: [...LS(0, -2), ...RS(0, -2)], gear: [0, -2], ms: 120 }, { ...SINK(1), ms: 120 }, { blink: 1, ms: 120 }, { ms: 500 },
    ] },
    // Editing, in profile: he forges, the anvil over his head and down on a bar laid on the ground before
    // him; the bar goes red and sparks fly.
    edit: { loop: true, frames: [
      { ...SSW(20, 12, -115), lean: -1, band: -1, vfx: bar(34, 45), ms: 240 },
      { ...SSW(29, 28, 60), lean: 1, ...SINK(2), legs: [SNL(1, 0)], vfx: [...bar(34, 45, 1), ["dots", HOT, 35, 41, 40, 40, 43, 42], ["dots", MAGL, 33, 39, 44, 38]], ms: 110 },
      { ...SSW(29, 28, 60), lean: 1, ...SINK(1), legs: [SNL(1, 0)], vfx: bar(34, 45, 1), ms: 200 },
      { ...SSW(20, 12, -115), lean: -1, band: -1, vfx: bar(34, 45, 1), ms: 220 },
      { ...SSW(29, 28, 60), lean: 1, ...SINK(2), legs: [SNL(1, 0)], vfx: [...bar(34, 45, 1), ["dots", HOT, 34, 40, 39, 39, 44, 41, 37, 38]], ms: 110 },
      { ...S, head: [1, 1], blink: 1, vfx: bar(34, 45, 1), ms: 300 },
    ] },
    // Running, in profile: the hammer held low across before him, leaning into it, heavy steps that
    // leave glowing prints.
    run: { loop: true, frames: [
      { ...SSW(26, 26, -30), lean: 1, dy: -1, legs: [SNL(3, -3), SFL(-2, 0)], vfx: [["trail", -4, 18, 0, 18, SMOKEL], ["trail", -3, 30, 1, 30, SMOKEL]], ms: 110 },
      { ...SSW(26, 27, -30), lean: 1, legs: [SNL(1, -1)], vfx: [["puff", 12, 46, 1], ["dots", MAG, 11, 47, 13, 47]], ms: 90 },
      { ...SSW(26, 26, -30), lean: 1, dy: -1, legs: [SFL(4, -3), SNL(-2, 0)], vfx: [["trail", -4, 20, 0, 20, SMOKEL], ["trail", -3, 32, 1, 32, SMOKEL]], ms: 110 },
      { ...SSW(26, 27, -30), lean: 1, legs: [SFL(2, -1)], vfx: [["puff", 19, 46, 1], ["dots", MAG, 18, 47, 20, 47]], ms: 90 },
    ] },
    // Flying (the take-off, before he turns into his bird), in profile: a crouch, a heave that splits the
    // ground and throws lava up under him, then high with the knees tucked, carried on the heat. He lands
    // anvil first and the ground answers with a burst.
    fly: { loop: true, frames: [
      { ...S, ...SINK(2), legs: [SNL(1, 0), SFL(-1, 0)], ms: 240 },
      { ...S, ...SINK(3), head: [1, 1], legs: [SNL(1, 0), SFL(-1, 0)], vfx: [crack(2, 30, 7)], glow: 1, ms: 180 },
      { ...S, dy: -3, vfx: [crack(0, 34, 8), ...geyser(5, 8, 7), ...geyser(28, 8, 8)], glow: 1, ms: 100 },
      { ...S, dy: -6, legs: [SNL(-1, -2), SFL(1, -2)], vfx: [...smoke(18, 42, 7, 11), ...geyser(5, 4, 9), ...geyser(28, 4, 10)], ms: 110 },
      { ...S, dy: -8, legs: [SNL(-1, -4), SFL(1, -4)], glow: 1, vfx: [...smoke(18, 40, 8, 12), embers(18, 44, 8, 13)], ms: 220 },
    ], land: [
      { ...S, dy: -4, legs: [SNL(1, 0), SFL(-1, 0)], ms: 80 },
      { ...S, dy: 1, ...SINK(3), legs: [SNL(1, 0), SFL(-1, 0)], glow: 1, vfx: [crack(0, 40, 9), ["burst", 32, 46, 6, MAGL], ...geyser(3, 9, 11), ...geyser(38, 9, 12)], ms: 130 },
      { ...S, ...SINK(2), legs: [SNL(1, 0), SFL(-1, 0)], vfx: [...cooled(0, 40, 10), ...smoke(18, 42, 9, 13)], ms: 180 },
      { ...S, ...SINK(1), vfx: smoke(18, 44, 6, 14), ms: 220 }, { ms: 600 },
    ] },
  };

  // The clips the island gained last, his own as well.
  const AMBER = "#ffb347", SIREN = "#ff4a5a", COP = "#3a6aff", GREEN = "#7ad86a";
  // Black crust climbing him from the ground, `n` bands of it, each a little higher.
  const crust = (n) => Array.from({ length: n }, (_, i) => ["dots", i % 2 ? ROCK : ROCKL, ...Array.from({ length: 26 }, (_, k) => [7 + k, 46 - i * 5 - ((h01(k, i) * 3) | 0)]).flat()]);
  const glass = (x, y, k) => pix(x, y, ["wwwww", ".aaa.", "..a..", ".a.s.", "wwwww"].map((r, i) => (i === 1 && k > 1 ? ".a.a." : i === 3 && k > 1 ? ".aaa." : r)), { w: "#3b3249", a: MAGL, s: MAGL });
  // His crew on the warm slope: a llama cria, the lava lizard off his anvil, and a chinchilla.
  const cria = (x, f) => pix(x, 36, [f % 4 === 1 ? ".e.e..." : "e.e....", "wkw....", "www....", ".ww....", ".wwwwww", ".wwwwww", ".w.w.ww", ".w.w.w.", ".k.k.k."].map((r, i) => (i === 0 && f % 4 === 1 ? ".e.e..." : r)), { w: "#e8dcc8", e: "#c8a88a", k: "#3a2a22" });
  const chinchilla = (x, f) => pix(x + (f % 4 < 2 ? 0 : 1), 42, ["o.o..", "ooo..", "okoGG", ".GGGG", ".G.Gg"], { o: "#d8d0d8", G: "#9a96a2", k: "#1a1418", g: "#6e6878" });
  const crewClip = (n) => ({ loop: true, cw: Math.round(AW * 4 / 3), frames: Array.from({ length: 8 }, (_, f) => ({
    head: [1, f >= 5 ? 1 : 0], blink: f === 3 ? 1 : 0,
    vfx: [...cria(44 + (f % 4 === 2 ? 1 : 0), f), ...(f % 4 === 1 ? [["dots", "#c8a88a", 51, 46]] : []),
      ...(n >= 2 ? lizard(54 + [0, 1, 2, 1][f % 4], 45, f) : []),
      ...(n === 3 ? chinchilla(60, f) : [])],
    fx: n >= 2 && f === 6 ? [["note", 54, 38, MAGL]] : [], ms: 260 })) });

  Object.assign(UNIQUE[NAME], {
    // Context nearly full: black crust climbs him out of the ground, band over band, the seams going dark
    // under it, and he sinks under the weight; at the last only his eyes still glow.
    heavy: { loop: true, frames: [1, 2, 3, 4].map((n) => ({ ...SINK(n - 1), head: [0, n > 2 ? 1 : 0], vfx: [...crust(n), ...smoke(20, 46 - n * 5, 3, n)], recolor: n > 2 ? COOL : {}, ms: n === 4 ? 520 : 380 })) },
    // A tool failed and the job goes on: a lump of cooled lava under his boot, a lurch caught on the
    // haft, a glare at the lump; he kicks it away.
    stumble: { loop: false, frames: [
      { legs: [RL(2, -1)], vfx: [["dots", ROCK, 24, 47, 25, 47, 24, 46], ["dots", MAG, 25, 46]], ms: 140 },
      { lean: 2, dx: 1, head: [2, 1], legs: [RL(3, 0)], ...RH(0, 2), fx: [BH], ms: 140 },
      { lean: 1, head: [1, 2], ...RH(0, 1), ms: 220 },
      { head: [1, 2], glow: 1, vfx: [["dots", ROCK, 24, 47, 25, 47, 24, 46]], ms: 300 },
      { legs: [RL(-1, -3)], vfx: [["dots", ROCK, 32, 40, 33, 39], ["dots", MAG, 33, 40]], ms: 140 },
      { vfx: [["dots", ROCK, 40, 33]], ms: 200 }, { ms: 400 },
    ] },
    // Before he sleeps: a yawn that shows a glowing throat, a fist rubbing an eye; then he leans on the haft.
    yawn: { loop: false, frames: [
      { ...LF(16, 6), head: [-1, 0], blink: 1, ms: 300 },
      { ...LF(17, 5), head: [-1, 0], blink: 1, ms: 200 },
      { head: [0, -2], band: -1, blink: 1, moves: LS(0, -1), vfx: [BEAK, ["dots", MAG, 19, 10, 20, 10]], ms: 600 },
      { lean: 1, ...SINK(1), head: [1, 2], blink: 1, recolor: COOL, ms: 900 },
    ] },
    // The user stopped him: the anvil comes down on the bar and stops dead; his hand comes off the haft and
    // stays open, shown, and the seams go dull.
    stopped: { loop: false, frames: [
      { ...SW(32, 14, -110), lean: -1, ms: 200 },
      { ...SW(33, 30, 80), dy: 1, fx: [BH], vfx: [...bar(30, 45, 1), ["dots", HOT, 29, 42, 39, 41]], ms: 140 },
      { ...LF(7, 22), vfx: [...bar(30, 45), ...glove(6, 21)], head: [0, 1], recolor: COOL, ms: 700 },
      { ...LF(7, 22), vfx: [...bar(30, 45), ...glove(6, 21)], head: [0, 1], blink: 1, recolor: COOL, ms: 160 },
      { ...LF(7, 22), vfx: [...bar(30, 45), ...glove(6, 21)], head: [0, 1], recolor: COOL, ms: 700 },
    ] },
    // Out of turns until the plan resets: he waits for the forge to heat again. Both hands on the haft
    // of the hammer standing on its anvil, he lets his seams go dull and slowly glow back, a boot tapping;
    // the lava lizard climbs onto the warm anvil to wait with him.
    waiting: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ ...P(SW(33, 26, 90), LF(29, 25)), ...SINK(1), head: [0, 2], blink: k === 4 ? 1 : 0,
      legs: k % 2 ? [LL(0, -1)] : [], recolor: k < 3 ? COOL : {}, glow: k === 5 ? 1 : 0,
      vfx: [...glove(28, 24), ...(k > 1 ? lizard(31, 41 - Math.min(k, 3), k) : lizard(36 - k, 44, 1))], ms: 420 })) },
    // The checks passed: the hammer swung up over his head and down into the ground; lava leaps up round
    // him like a cheer, the embers flying.
    celebrate: { loop: false, frames: [
      { ...SW(30, 8, -120), head: [0, -1], ms: 180 },
      { ...SW(26, 2, -150), dy: -3, head: [0, -1], glow: 1, vfx: [BEAK], ms: 180 },
      { ...SW(35, 29, 90), dy: 1, glow: 1, vfx: [crack(4, 39, 11), ...geyser(3, 11, 14), ...geyser(10, 14, 15), ...geyser(28, 14, 16), ...geyser(37, 11, 17)], fx: [["note", 28, -8, MAGL]], ms: 200 },
      { glow: 1, vfx: [...geyser(3, 6, 18), ...geyser(37, 6, 19), ["burst", 20, -6, 5, MAGL], embers(20, 18, 14, 20)], fx: [["star", 20, -8, GREEN]], ms: 260 },
      { vfx: [...cooled(4, 39, 12), ...smoke(20, 42, 8, 15)], ms: 300 }, { ms: 400 },
    ] },
    // The checks failed: sirens. He goes still and lets himself cool right down, the seams black, the
    // eyes shut: no one here, only a black rock with a hammer leaning on it.
    cops: { loop: true, frames: [0, 1, 2, 3, 4, 5].map((k) => ({ ...SINK(1), recolor: STONE, blink: k === 3 ? 0 : 1,
      vfx: [...(k === 3 ? [["dots", MAGL, 15, 4, 24, 4]] : []), ["dots", k % 2 ? SIREN : COP, 0, 0, 1, 0, 0, 1, 1, 1], ["dots", k % 2 ? COP : SIREN, 38, -2, 39, -2, 38, -1, 39, -1]],
      fx: k ? [] : [["bang", 24, -8, SIREN]], ms: 200 })) },
    // An answer about to run out of time: an hourglass of lava in his free hand, running out, his boot
    // tapping faster, an eye on you.
    hurry: { loop: true, frames: [0, 1, 2, 3].map((k) => ({ ...LF(10, 18), head: [-1, k % 2], legs: k % 2 ? [LL(0, -2)] : [],
      vfx: [...glass(6, 11, k), ...glove(9, 17)], fx: [B(19, -8)], recolor: { E: AMBER, e: HOT }, ms: 180 })) },
    // His crew on the warm slope: the cria, then the lava lizard, then the chinchilla.
    crew1: crewClip(1), crew2: crewClip(2), crew3: crewClip(3),
  });
}

// The newer clips planned in his full grid: plan, subagent and web.
{
  const NAME = "Caldera Forgemaster";
  const MAG = "#ff6a1a", MAGL = "#ffb03a", SMOKE = "#4a4450", SMOKEL = "#8a8494", CONDOR = "#2a282e", CONDOR2 = "#e8e2d6";
  // The day's work in glowing marks scored on the ground with the hammer's edge, three and the one across.
  const TALLY = [[40, 40, 40, 46], [42, 40, 42, 46], [44, 40, 44, 46], [39, 45, 45, 41]];
  Object.assign(UNIQUE[NAME], {
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => ({
      head: [1, 2], vfx: TALLY.slice(0, n).map(([a, b, c, d]) => ["trail", a, b, c, d, MAG]).concat([["dots", MAGL, ...TALLY.slice(0, n).flatMap(([a, b, c, d]) => [a, b, c, d])]]),
      glow: k === 4 ? 1 : 0, ms: k === 3 ? 420 : 240,
    })) },
    // A helper: a young condor comes down out of the smoke to his shoulder, listens, and goes off with the word.
    subagent: { loop: true, frames: [
      { vfx: flap(32, -6, true, CONDOR, CONDOR2), ms: 160 },
      { vfx: flap(29, 2, false, CONDOR, CONDOR2), ms: 160 },
      { head: [1, 0], vfx: flap(28, 6, false, CONDOR, CONDOR2), ms: 400 },
      { head: [1, 0], vfx: flap(31, 1, true, CONDOR, CONDOR2), ms: 140 },
      { vfx: flap(35, -4, false, CONDOR, CONDOR2), ms: 140 },
      { vfx: flap(39, -8, true, CONDOR, CONDOR2), ms: 140 },
      { ms: 300 },
    ] },
    // The web: smoke signals: he waves the hot anvil through the air and puffs of smoke go up to someone
    // far off; a far plume answers.
    web: { loop: true, frames: [
      { gear: [0, -1], ms: 220 },
      { gear: [0, -1], glow: 1, vfx: [["dots", SMOKE, 33, 34, 34, 33, 35, 34], ["dots", SMOKEL, 34, 32]], ms: 160 },
      { gear: [0, -1], vfx: [["dots", SMOKE, 34, 24, 35, 23, 33, 23], ["dots", SMOKEL, 34, 22, 35, 21]], ms: 160 },
      { head: [1, -1], vfx: [["dots", SMOKE, 36, 12, 37, 11, 35, 11], ["dots", SMOKEL, 36, 10]], ms: 300 },
      { head: [1, -1], vfx: [["dots", SMOKE, 46, -2, 47, -3, 45, -3], ["dots", SMOKEL, 46, -4, 47, -5]], ms: 200 },
      { head: [1, -1], glow: 1, ms: 300 },
      { ms: 200 },
    ] },
  });
}
