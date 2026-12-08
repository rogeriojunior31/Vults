// Era V. The Gear Engineer's own clips: a working man. Everything goes through the big spanner, the hard
// hat with its lamp, the welding goggles and the tester on his belt; and lunch is sacred.
{
  const NAME = "Gear Engineer";
  const { CY, CY2, CYD, MAG, RED, GREEN, WHITE, INK, AMBER, SPARK, P, hand, bang, smoke } = TK;
  const IRON = "#8a8a96", BLUE = "#2e4a7a", BLUEL = "#9ab4e0", BREAD = "#e0b070", LEAF = "#5aa040", STEAM = "#c8ccd4";

  // His free left hand: the hanging glove goes, a new arm is drawn out of the coverall.
  const LH = (x, y) => hand(7, 10, x, y, "coverall", "leather", { chars: "H", rows: [18, 19], cols: [6, 7] });
  const DOWN = { moves: [{ chars: "Gg", rows: [3, 3], cols: [12, 18], dy: 2, to: "Y" }] };
  const HAT = (dy, dx = 0) => ({ moves: [{ chars: "YylGg", rows: [1, 4], cols: [6, 21], dx, dy }] });
  const LAMP = (c) => ({ recolor: { l: c } });
  const TESTER = (c) => ({ recolor: { e: c } });
  const bolt = (x, y) => ["dots", IRON, x, y, x + 1, y, x, y + 1, x + 1, y + 1];

  // Attack: the spanner goes up over his shoulder and comes down on the ground; sparks, and a bolt
  // flies off and pings somewhere far away.
  ACTIONS[NAME] = [
    { gear: [0, -2], ms: 160 },
    { gear: [0, -4], head: [0, -1], ms: 140 },
    { gear: [1, 2], dy: 1, vfx: [["burst", 24, 33, 4, SPARK], bolt(27, 30)], lamp: { x: 24, y: 33, r: 8, c: "#ffd25a" }, ms: 90 },
    { gear: [1, 2], vfx: [["dots", SPARK, 28, 31, 20, 32, 30, 33, 19, 30], bolt(34, 24)], ms: 90 },
    { gear: [1, 1], vfx: [bolt(42, 20), ["dots", "#ff9a3a", 29, 33, 18, 33]], ms: 90 },
    { gear: [0, 1], vfx: [bolt(50, 21)], ms: 90 },
    { vfx: [bolt(56, 27)], ms: 90 },
    { vfx: [bolt(60, 33), ["dots", WHITE, 59, 31, 62, 31]], fx: [["spark", 60, 30, SPARK]], ms: 140 },
    { head: [1, 0], vfx: [bolt(61, 34)], ms: 300 },
    { blink: 1, ms: 140 }, { ms: 200 },
  ];

  // Running: one hand holding the hard hat on.
  RUN[NAME] = { back: { rows: [27, 35], cols: [6, 12] }, front: { rows: [27, 35], cols: [13, 20] }, top: 22, dust: [7, 17], extra: LH(12, 1) };

  // Done: three clicks of the ratchet, the tester goes green, thumbs up.
  DONE[NAME] = [
    { gear: [0, -1], fx: [["spark", 25, 8, SPARK]], ms: 140 },
    { gear: [0, 0], ms: 120 },
    { gear: [0, -1], fx: [["spark", 25, 8, SPARK]], ms: 140 },
    { gear: [0, 0], ...TESTER(GREEN), ms: 160 },
    P(LH(5, 7), { ...TESTER(GREEN), vfx: [["dots", "#a87a50", 5, 6, 5, 5]], fx: [["star", 9, 0, GREEN]], ms: 400 }),
    P(LH(5, 7), { ...TESTER(GREEN), vfx: [["dots", "#a87a50", 5, 6, 5, 5]], blink: 1, ms: 160 }),
    { ms: 300 },
  ];

  // Sleep: the hat tipped down over his eyes, the lamp off.
  SLEEP[NAME] = [
    { ...HAT(1), ...LAMP("#5a5040"), band: 1, fx: [["zs", 23, -3]], ms: 1400 },
    { ...HAT(1), ...LAMP("#5a5040"), band: 1, fx: [["zs", 23, -3], ["z", 26, -8]], ms: 1400 },
    { ...HAT(1), ...LAMP("#5a5040"), ms: 700 },
  ];

  // Approval: the headlamp turns into a hazard light, amber on and off.
  APPROVAL[NAME] = [
    { ...LAMP(AMBER), vfx: [bang(24, -7, AMBER)], lamp: { x: 19, y: 3, r: 9, c: "#ffa030" }, ms: 220 },
    { ...LAMP("#6a4a20"), vfx: [bang(24, -7, "#a06a20")], ms: 220 },
    { ...LAMP(AMBER), vfx: [bang(24, -7, AMBER)], lamp: { x: 19, y: 3, r: 9, c: "#ffa030" }, ms: 220 },
    { ...LAMP("#6a4a20"), blink: 1, vfx: [bang(24, -7, "#a06a20")], ms: 160 },
  ];

  // Search: the headlamp beam sweeps across the dark in front of him.
  const ray = (y) => [["trail", 20, 3, 34, y, "#fff0c0"], ["trail", 21, 3, 34, y + 2, "#c8b890"]];
  SEARCH[NAME] = [
    { ...LAMP("#ffffff"), head: [1, -1], vfx: ray(-4), lamp: { x: 30, y: -2, r: 8, c: "#fff0c0" }, ms: 220 },
    { ...LAMP("#ffffff"), head: [1, 0], vfx: ray(4), lamp: { x: 30, y: 5, r: 8, c: "#fff0c0" }, ms: 220 },
    { ...LAMP("#ffffff"), head: [1, 1], vfx: ray(14), lamp: { x: 30, y: 13, r: 8, c: "#fff0c0" }, ms: 220 },
    { ...LAMP("#ffffff"), head: [1, 2], vfx: ray(24), lamp: { x: 30, y: 23, r: 8, c: "#fff0c0" }, ms: 220 },
    { ...LAMP("#ffffff"), head: [1, 1], vfx: [...ray(14), bolt(31, 15)], fx: [["bang", 18, -6, AMBER]], ms: 380 },
  ];

  // Fail: the spanner slips out of his grip and clangs against his hat. Stars.
  FAIL[NAME] = [
    { gear: [0, -2], ms: 120 },
    { gear: [-2, -5], ms: 100 },
    { gear: [-3, -6], ...HAT(1, 1), fx: [["bang", 6, -6, SPARK]], vfx: [["dots", SPARK, 12, 0, 16, -1]], ms: 120 },
    { gear: [0, 3], ...HAT(0, 1), fx: [["dizzy", 12, -4]], ms: 300 },
    P(LH(10, 1), { gear: [0, 3], ...HAT(0, 1), band: 1, fx: [["dizzy", 15, -5]], ms: 600 }),
    P(LH(10, 1), { gear: [0, 3], ...HAT(0, 1), band: 1, blink: 1, ms: 500 }),
  ];

  // Hello: a wave with the free hand, the spanner lifted like a hat.
  HELLO[NAME] = [
    P(LH(5, 6), { head: [1, 0], ms: 160 }),
    P(LH(3, 4), { head: [1, 0], gear: [0, -2], ms: 200 }),
    P(LH(5, 5), { head: [1, 0], gear: [0, -2], ...LAMP("#ffffff"), ms: 200 }),
    P(LH(3, 4), { head: [1, 0], ms: 200 }),
    { blink: 1, ms: 140 }, { ms: 400 },
  ];

  const cog = (k) => pix(11, -7, k ? [".c.c.", "ccccc", ".c.c.", "ccccc", ".c.c."] : ["c.c.c", ".ccc.", "cc.cc", ".ccc.", "c.c.c"], { c: "#b0b8c4" });
  const print = pix(9, 11, ["bbbbbbb", "bwwwbbb", "bwbwwwb", "bwbbbwb", "bbbbbbb"], { b: BLUE, w: BLUEL });
  const radio = (on) => [["dots", INK, 18, 6, 19, 6, 18, 7, 19, 7, 18, 8, 19, 8], ["dots", IRON, 18, 3, 18, 4, 18, 5], ["dots", on ? GREEN : "#2a5a3a", 19, 7]];
  const mug = (x, y) => [["dots", "#c84a3a", x, y, x + 1, y, x, y + 1, x + 1, y + 1], ["dots", "#e86a5a", x + 2, y]];
  const steam = (x, y, k) => ["dots", STEAM, x + (k % 2), y, x + 1 - (k % 2), y - 2];
  const sandwich = (bit) => pix(18, 7, bit ? ["bbb.", "lll.", "bbb."] : ["bbbb", "llll", "bbbb"], { b: BREAD, l: LEAF });
  const SEAM = [[23, 31], [24, 31], [25, 31], [26, 31], [27, 31], [28, 31], [29, 31], [30, 31]];
  const steel = pix(22, 32, ["ssssssssss", "ssssssssss"], { s: "#5a6472" });
  const sheet = pix(21, 27, ["bbbbbbbbbbbb", "bbbbbbbbbbbb", "bbbbbbbbbbbb", "bbbbbbbbbbbb", "bbbbbbbbbbbb"], { b: BLUE });
  const LINES = [[22, 28, 25, 28], [25, 28, 25, 30], [25, 30, 30, 30], [30, 30, 30, 28]];
  const toy = (x, k) => pix(x, 31, [".ccc", ".cec", "cccc", k ? "c..c" : ".cc."], { c: "#b0b8c4", e: CY });
  const mast = pix(31, 8, [".i.", ".i.", "iii", ".i.", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", ".i.", "i.i", "i.i", "iii", "i.i", "iii"], { i: IRON });

  UNIQUE[NAME] = {
    // Thinking: scratching under the hat, a cog turning over his head.
    think: { loop: true, frames: [0, 1, 0, 1].map((k, i) => P(LH(9, 4 + (i % 2)), { vfx: cog(k), ms: 240 })) },
    // Reading: a blueprint held against the vest.
    read: { loop: true, frames: [
      P(LH(12, 15), { head: [0, 1], vfx: print, ms: 600 }),
      P(LH(12, 15), { head: [0, 1], vfx: [...print, ["dots", WHITE, 13, 13]], ms: 400 }),
      P(LH(12, 15), { head: [0, 1], blink: 1, vfx: print, ms: 140 }),
    ] },
    // Asking: he taps the tester; it flickers magenta and won't make up its mind.
    question: { loop: true, frames: [
      P(LH(14, 19), { ...TESTER(MAG), head: [0, 1], ms: 200 }),
      P(LH(14, 19), { ...TESTER(CY), head: [0, 1], ms: 200 }),
      P(LH(14, 19), { ...TESTER(MAG), head: [1, 0], fx: [["ask", 22, -6, AMBER]], ms: 300 }),
      { ...TESTER(MAG), head: [1, -1], fx: [["ask", 22, -6, AMBER]], ms: 500 },
    ] },
    // Listening: he taps the spanner and listens to it ring, head bent to the sound.
    listen: { loop: true, frames: [
      P(LH(20, 10), { head: [1, 1], ms: 200 }),
      P(LH(19, 11), { head: [1, 1], vfx: [["arc", 24, 10, 3, -60, 60, STEAM, 1]], ms: 200 }),
      P(LH(19, 11), { head: [1, 1], vfx: [["arc", 24, 10, 5, -60, 60, IRON, 1]], ms: 260 }),
      P(LH(19, 11), { head: [1, 1], blink: 1, ms: 300 }),
    ] },
    // Speaking: into a walkie-talkie, with a crackle after every line.
    speak: { loop: true, frames: [
      P(LH(17, 9), { vfx: radio(1), fx: [["talk", 22, -6, WHITE]], ms: 180 }),
      P(LH(17, 9), { vfx: radio(0), ms: 130 }),
      P(LH(17, 9), { vfx: [...radio(1), ["dots", STEAM, 16, 2, 20, 3]], fx: [["talk", 22, -6, WHITE]], ms: 180 }),
      P(LH(17, 9), { vfx: radio(0), blink: 1, ms: 300 }),
    ] },
    // Dancing: a shuffle, the spanner swinging like a cane, the hat bobbing.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => ({
      gear: [[1, -1], [0, 0], [-1, -1], [0, 0]][k], ...HAT(k % 2 ? -1 : 0), dx: [0, 1, 0, -1][k],
      legs: [{ rows: [27, 35], cols: k % 2 ? [6, 12] : [13, 20], dy: -1 }], fx: k === 1 ? [["note", 24, -6, AMBER]] : [], ms: 200,
    })) },
    // Swallowing: hot coffee out of a mug, blown on first.
    swallow: { loop: false, frames: [
      P(LH(18, 10), { vfx: [...mug(19, 9), steam(20, 7, 0)], ms: 260 }),
      P(LH(19, 8), { vfx: [...mug(20, 7), steam(21, 5, 1)], fx: [["dot", 23, 5]], ms: 260 }),
      P(LH(20, 6), { head: [0, -1], vfx: mug(21, 5), ms: 400 }),
      P(LH(18, 10), { vfx: [...mug(19, 9), steam(20, 7, 1)], ms: 200 }),
      { band: 1, blink: 1, ms: 300 }, { ms: 300 },
    ] },
    // Preening: he wipes the goggles clean with a rag until they shine.
    preen: { loop: false, frames: [
      P(LH(11, 2), { vfx: [["dots", WHITE, 12, 2, 13, 2]], ms: 160 }),
      P(LH(14, 2), { vfx: [["dots", WHITE, 15, 2, 16, 2]], ms: 160 }),
      P(LH(11, 2), { vfx: [["dots", WHITE, 12, 2, 13, 2]], ms: 160 }),
      P(LH(14, 2), { vfx: [["dots", WHITE, 15, 2, 16, 2]], ms: 160 }),
      { recolor: { g: CY2 }, fx: [["star", 15, -1, WHITE]], ms: 300 },
      { ms: 400 },
    ] },
    // Startled: he jumps, the hat jumps higher, and the goggles drop onto his eyes.
    startle: { loop: false, frames: [
      { ...HAT(-1), dy: -2, fx: [["bang", 22, -8, AMBER]], ms: 120 },
      { ...HAT(-1), dy: -1, fx: [["bang", 22, -8, AMBER]], ms: 120 },
      { ...DOWN, dy: -1, ms: 120 },
      { ...DOWN, ms: 300 },
      { ms: 400 },
    ] },
    // Basking: lunch break in the sun, a sandwich, eyes half shut.
    sun: { loop: true, frames: [
      P(LH(17, 10), { head: [0, -1], vfx: sandwich(0), lamp: { x: 14, y: -4, r: 12, c: "#ffe08a" }, ms: 500 }),
      P(LH(18, 9), { head: [0, -1], vfx: sandwich(0), lamp: { x: 14, y: -4, r: 12, c: "#ffe08a" }, ms: 200 }),
      P(LH(17, 10), { head: [0, -1], band: 1, vfx: [...sandwich(1), ["dots", BREAD, 20, 14, 22, 18]], lamp: { x: 14, y: -4, r: 12, c: "#ffe08a" }, ms: 600 }),
      P(LH(17, 10), { head: [0, -1], blink: 1, vfx: sandwich(1), lamp: { x: 14, y: -4, r: 12, c: "#ffe08a" }, ms: 500 }),
    ] },
    // Threatening: the spanner slapped into his open palm, again and again.
    threat: { loop: true, frames: [
      P(LH(19, 14), { gear: [0, -2], ms: 220 }),
      P(LH(19, 14), { gear: [-1, 0], fx: [["vein", 22, -7, RED]], vfx: [["dots", WHITE, 18, 12]], ms: 120 }),
      P(LH(19, 14), { gear: [0, -2], ...LAMP(AMBER), ms: 220 }),
      P(LH(19, 14), { gear: [-1, 0], vfx: [["dots", WHITE, 18, 12]], ms: 200 }),
    ] },
    // Gaping: a big yawn under the hat.
    gape: { loop: true, frames: [
      { head: [0, -1], blink: 1, ms: 300 },
      { head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [17, 22], dy: 1 }], vfx: [["dots", INK, 17, 6, 18, 6, 19, 6, 20, 6]], ms: 500 },
      { blink: 1, ms: 160 }, { ms: 500 },
    ] },
    // Taking off: a pair of boot thrusters he built himself.
    fly: { loop: true, frames: TK.rise([9, 16]).map((f) => P(LH(12, 1), f)) },
    // Editing: goggles down, he welds a seam along a steel plate, the bead glowing behind the torch.
    edit: { loop: true, frames: [2, 4, 6, 8].map((n) => P(DOWN, LH(SEAM[n - 1][0], 28), {
      head: [1, 2], vfx: [...steel, ["dots", "#ff9a3a", ...SEAM.slice(0, n - 1).flat()], ["dots", WHITE, ...SEAM[n - 1]], ["dots", CY2, SEAM[n - 1][0] + 1, 30]],
      lamp: { x: SEAM[n - 1][0], y: 31, r: 7, c: CY }, ms: 200,
    })) },
    // Planning: a blueprint on the floor, the plan ruled out on it line by line.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => P(LH(LINES[n - 1][2], 26), {
      head: [1, 2], blink: k === 4 ? 1 : 0, vfx: [...sheet, ...LINES.slice(0, n).map(([a, b, c, d]) => ["trail", a, b, c, d, BLUEL]), ["dots", BLUEL, ...LINES.slice(0, n).flatMap(([a, b, c, d]) => [a, b, c, d])]], ms: k === 3 ? 420 : 260,
    })) },
    // A helper: he winds up a little tin robot and it marches off.
    subagent: { loop: true, frames: [
      P(LH(19, 30), { head: [1, 2], vfx: [...toy(20, 0), ["dots", IRON, 19, 32]], ms: 200 }),
      P(LH(19, 30), { head: [1, 2], vfx: [...toy(20, 1), ["dots", IRON, 19, 33]], ms: 200 }),
      { head: [1, 1], vfx: toy(23, 0), ms: 160 },
      { head: [1, 1], vfx: toy(26, 1), ms: 160 },
      { head: [1, 0], vfx: toy(29, 0), ms: 160 },
      { head: [1, 0], vfx: toy(31, 1), ms: 300 },
    ] },
    // The web: the tester clipped onto a radio mast; the signal goes out, and it comes back green.
    web: { loop: true, frames: [
      P(LH(29, 20), { head: [1, 0], vfx: mast, ...TESTER(CY), ms: 200 }),
      P(LH(29, 20), { head: [1, 0], vfx: [...mast, ["arc", 32, 8, 3, 200, 340, CY, 1]], ms: 160 }),
      P(LH(29, 20), { head: [1, 0], vfx: [...mast, ["arc", 32, 8, 5, 200, 340, CYD, 1]], ms: 160 }),
      P(LH(29, 20), { head: [1, -1], vfx: [...mast, ["dots", GREEN, 32, 6]], ...TESTER(GREEN), ms: 300 }),
      { ...TESTER(GREEN), blink: 1, ms: 200 },
    ] },
  };

  BIRDS[NAME] = TK.bird("gyps-bengalensis");
  HEADS[NAME] = { rows: [
    "..YYYY...", ".YGgGYl..", "yyyyyyyy.", ".ffkEfbb.", ".fffffbbB", "...RHR...",
  ], pal: { Y: "#f8d040", G: "#2b2a33", g: CY, l: "#fff6d0", y: "#e0aa20", f: "#2b2a33", k: INK, E: AMBER, b: "#e0d8c8", B: "#a89878", R: "#e6e6ec", H: "#e6e6ec" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
