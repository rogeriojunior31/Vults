// Era V. The Chrome Cyborg's own clips: everything runs through the optic, the reactor in his chest and
// the arm cannon. He is precise and a little stiff, and his feelings show as power.
{
  const NAME = "Chrome Cyborg";
  const { CY, CY2, CYD, DEEP, MAG, RED, GREEN, WHITE, INK, SPARK, P, hand, bang, smoke, bits, check, battery, ask } = TK;
  const STEEL = "#b0bacb", STEEL2 = "#e4ecf6", SMOKE = "#7a8496";

  // His free hand: the carbon arm and slate hand drop, a new one is drawn from the shoulder.
  const LH = (x, y) => hand(6, 12, x, y, "carbon", "slate", { chars: "aJXh", rows: [12, 21], cols: [5, 6] });
  const OPTIC = (c) => ({ recolor: { E: c } });
  const CORE = (o, w = o) => ({ recolor: { O: o, W: w } });
  const VENTS = (n) => ({ recolor: { e: [CYD, CY, CY2, "#ffffff"][n] } });
  // A solid beam: two dotted trails a px apart fill each other in.
  const beam = (x0, x1, y, c = CY2) => [["trail", x0, y, x1, y, c], ["trail", x0 + 1, y, x1, y, c], ["trail", x0, y - 1, x1, y - 1, CYD], ["trail", x0 + 1, y + 1, x1, y + 1, CYD]];

  // Attack: the vents charge one by one, the cannon fires a beam clean across, and the arm vents steam.
  ACTIONS[NAME] = [
    { gear: [0, -1], ...VENTS(0), ...OPTIC(RED), ms: 140 },
    { gear: [0, -1], ...VENTS(1), ...OPTIC(RED), vfx: [["ring", 29, 15, 1, 1, CY, false]], ms: 120 },
    { gear: [0, -1], ...VENTS(2), ...OPTIC(RED), vfx: [["ring", 29, 15, 2, 2, CY2, false]], lamp: { x: 29, y: 15, r: 6, c: CY }, ms: 120 },
    { gear: [-1, 0], ...VENTS(3), vfx: beam(30, 46, 15), lamp: { x: 34, y: 15, r: 12, c: CY }, ms: 70 },
    { gear: [-1, 0], ...VENTS(3), vfx: beam(30, 62, 15), lamp: { x: 46, y: 15, r: 14, c: CY }, ms: 90 },
    { gear: [-1, 0], ...VENTS(2), vfx: [...beam(38, 62, 15), ["burst", 60, 15, 4, CY]], ms: 90 },
    { ...VENTS(1), vfx: [["trail", 46, 15, 62, 15, CYD], ["dots", CY2, 58, 12, 61, 18, 56, 17]], ms: 100 },
    { ...VENTS(0), vfx: [["dots", SMOKE, 22, 13, 24, 12, 23, 11, 28, 13]], ms: 200 },
    { vfx: [["dots", SMOKE, 23, 10, 25, 9, 29, 11, 24, 8]], ms: 220 },
    { blink: 1, ms: 160 }, { ms: 260 },
  ];

  // Running: the free fist pumps forward, the reactor bright.
  RUN[NAME] = { back: { rows: [27, 35], cols: [6, 12] }, front: { rows: [27, 35], cols: [13, 20] }, top: 22, dust: [8, 17], extra: P(LH(11, 17), CORE(CY2, "#ffffff")) };

  // Done: the reactor flares, a ring goes out of his chest and a green check lights over his head.
  DONE[NAME] = [
    { ...CORE(CY2, "#ffffff"), ms: 120 },
    { ...CORE("#ffffff"), vfx: [["ring", 12, 13, 4, 4, CY, false]], lamp: { x: 12, y: 13, r: 9, c: CY }, ms: 140 },
    { vfx: [["ring", 12, 13, 7, 7, CYD, true]], ms: 140 },
    P(LH(5, 7), { vfx: [check(14, -2)], ...OPTIC(GREEN), ms: 300 }),
    P(LH(5, 7), { vfx: [check(14, -2, "#b8ffd8")], ms: 300 }),
    { ms: 300 },
  ];

  // Sleep: powered down. The optic goes dark, the reactor pulses slow and a low battery shows above him.
  SLEEP[NAME] = [
    { head: [0, 1], recolor: { E: DEEP, O: CYD, W: CYD, e: DEEP }, vfx: battery(20, -5, 1), fx: [["zs", 25, -4, CYD]], ms: 1400 },
    { head: [0, 1], recolor: { E: DEEP, O: CY, W: CY2, e: DEEP }, vfx: battery(20, -5, 1), fx: [["zs", 25, -4, CYD], ["z", 28, -9, CY]], ms: 1400 },
    { head: [0, 1], recolor: { E: DEEP, O: CYD, W: CYD, e: DEEP }, ms: 700 },
  ];

  // Approval: the optic flashes red and cyan in turn, and an alert ring goes out from it.
  APPROVAL[NAME] = [
    { ...OPTIC(RED), vfx: [bang(25, -7, RED)], ms: 200 },
    { ...OPTIC(CY2), vfx: [bang(25, -7, CY), ["ring", 20, 4, 3, 3, RED, true]], lamp: { x: 20, y: 4, r: 6, c: "#ff6070" }, ms: 200 },
    { ...OPTIC(RED), vfx: [bang(25, -7, RED), ["ring", 20, 4, 5, 5, RED, true]], ms: 200 },
    { ...OPTIC(CY2), vfx: [bang(25, -7, CY)], ms: 200 },
  ];

  // Search: a targeting reticle drifts across, the optic tracking it, until it locks.
  const reticle = (x, y, c = CY) => ["dots", c, x, y, x + 1, y, x, y + 1, x + 4, y, x + 3, y, x + 4, y + 1, x, y + 4, x, y + 3, x + 1, y + 4, x + 4, y + 4, x + 3, y + 4, x + 4, y + 3];
  SEARCH[NAME] = [
    { head: [1, 0], ...OPTIC(CY2), vfx: [reticle(26, 8)], ms: 200 },
    { head: [1, -1], ...OPTIC(CY2), vfx: [reticle(28, 2)], ms: 200 },
    { head: [1, 0], ...OPTIC(CY2), vfx: [reticle(29, 12)], ms: 200 },
    { head: [1, 1], ...OPTIC(CY2), vfx: [reticle(27, 22)], ms: 200 },
    { head: [1, 0], ...OPTIC(RED), vfx: [reticle(28, 9, RED), ["dots", RED, 30, 11]], fx: [["bang", 18, -6, RED]], ms: 380 },
  ];

  // Fail: a short circuit. Sparks out of the neck, the reactor stutters, the optic shows an X, smoke.
  const X = ["dots", RED, 19, 3, 21, 3, 20, 4, 19, 5, 21, 5];
  FAIL[NAME] = [
    { ...CORE(RED), fx: [["spark", 15, 8, SPARK]], ms: 90 },
    { ...CORE(CYD), head: [-1, 0], fx: [["spark", 12, 7, SPARK]], ms: 90 },
    { ...CORE(RED), head: [1, 1], fx: [["spark", 16, 9, SPARK]], ms: 90 },
    { ...CORE(DEEP), head: [0, 2], recolor: { O: DEEP, W: DEEP, E: DEEP }, vfx: [["dots", SMOKE, 13, 6, 14, 4, 15, 2]], ms: 400 },
    { head: [0, 2], band: 1, recolor: { O: DEEP, W: DEEP, E: DEEP }, vfx: [["dots", SMOKE, 14, 3, 13, 1, 15, -1]], ms: 600 },
    { head: [0, 2], band: 1, recolor: { O: CYD, W: CYD }, ms: 400 },
  ];

  // Hello: a stiff wave, the hand moving in hard steps, a beep at each.
  HELLO[NAME] = [
    P(LH(4, 8), { head: [1, 0], ms: 160 }),
    P(LH(3, 4), { head: [1, 0], fx: [["note", 0, -4, CY]], ms: 200 }),
    P(LH(6, 4), { head: [1, 0], ms: 200 }),
    P(LH(3, 4), { head: [1, 0], fx: [["note", 0, -4, CY]], ms: 200 }),
    { blink: 1, ms: 120 }, { ms: 400 },
  ];

  // A loading ring: 8 dots round (x, y), one bright and turning.
  const RING8 = [[0, -3], [2, -2], [3, 0], [2, 2], [0, 3], [-2, 2], [-3, 0], [-2, -2]];
  const loading = (x, y, k) => [["dots", CYD, ...RING8.flatMap(([a, b]) => [x + a, y + b])], ["dots", CY2, x + RING8[k % 8][0], y + RING8[k % 8][1], x + RING8[(k + 7) % 8][0], y + RING8[(k + 7) % 8][1]]];
  const page = (k) => pix(25, 0, ["ccccccc", k ? "cwwwc.c" : "cww.wwc", "ccccccc", k ? "cww.wwc" : "cwwww.c", "ccccccc", k ? "cwwww.c" : "cw.wwwc", "ccccccc"], { c: CYD, w: CY2, ".": DEEP });
  const bars = (h) => h.map((n, i) => ["dots", i % 2 ? CY : CY2, ...Array.from({ length: n }, (_, j) => [27 + i * 2, 6 - j]).flat()]);
  const cell = (x, y) => [["dots", "#9aa4b0", x, y, x + 1, y, x, y + 1, x + 1, y + 1, x, y + 2, x + 1, y + 2], ["dots", GREEN, x, y - 1]];
  const plate = pix(22, 26, ["pppppppppp", "pppppppppp", "pppppppppp", "pppppppppp"], { p: "#4a5262" });
  const CUT = [[23, 27], [24, 28], [25, 27], [26, 28], [27, 27], [28, 28], [29, 27], [30, 28]];
  const grid = (n) => [["dots", CYD, ...[0, 1, 2, 3].flatMap((i) => [0, 1, 2, 3].flatMap((j) => [22 + i * 3, 20 + j * 3]))],
    ["dots", CY2, ...[[22, 29], [25, 26], [25, 23], [28, 20], [31, 20]].slice(0, n).flat()], ...(n > 4 ? [["dots", RED, 31, 19, 30, 20, 32, 20, 31, 21]] : [])];
  const bot = (x) => [...pix(x, 33, [".ccc.", "cCcCc", "c.c.c"], { c: "#7a8496", C: CY })];

  UNIQUE[NAME] = {
    // Thinking: a loading ring turns above his head while the optic dims and brightens.
    think: { loop: true, frames: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ head: [0, -1], ...OPTIC(k % 2 ? CY : CY2), vfx: loading(14, -5, k), ms: 110 })) },
    // Reading: the optic projects a page in the air in front of him and he scrolls it.
    read: { loop: true, frames: [
      { head: [1, 0], vfx: [...page(0), ["trail", 21, 4, 25, 3, CYD]], ms: 500 },
      { head: [1, 0], vfx: [...page(1), ["trail", 21, 4, 25, 3, CYD]], ms: 500 },
      { head: [1, 0], blink: 1, vfx: page(1), ms: 140 },
    ] },
    // Asking: a "?" printed out in dots, one at a time, and a tilt of the head.
    question: { loop: true, frames: [3, 5, 8, 8].map((n, k) => ({ head: k > 1 ? [1, -1] : [1, 0], vfx: [["dots", CY, ...ask(26, -8).slice(2, 2 + n * 2)]], ...(k === 3 ? { blink: 1 } : {}), ms: k === 3 ? 500 : 180 })) },
    // Listening: the antenna on his head pulses as it picks up the signal.
    listen: { loop: true, frames: [
      { head: [-1, 0], vfx: [["arc", 9, 0, 3, 200, 340, CY, 1]], recolor: { e: CY2 }, ms: 220 },
      { head: [-1, 0], vfx: [["arc", 9, 0, 5, 200, 340, CYD, 1]], ms: 220 },
      { head: [-1, 1], recolor: { e: CY2 }, ms: 300 },
      { head: [-1, 1], blink: 1, ms: 140 },
    ] },
    // Speaking: his voice as a waveform in front of the beak.
    speak: { loop: true, frames: [[2, 4, 3], [4, 2, 5], [1, 5, 2], [3, 3, 4], [0, 0, 0]].map((h, k) => ({ ...OPTIC(k % 2 ? CY2 : CY), vfx: bars(h), ms: k === 4 ? 260 : 130 })) },
    // Dancing: the robot. Stiff steps, the head and the cannon ticking up and down.
    dance: { loop: true, frames: [0, 1, 2, 3].map((k) => ({
      head: [[1, 0], [0, -1], [-1, 0], [0, 1]][k], gear: [0, k % 2 ? -2 : 0], dx: [0, 1, 0, -1][k],
      ...CORE(k % 2 ? CY2 : CY), fx: k === 1 ? [["note", 25, -6, CY]] : [], ms: 200,
    })) },
    // Swallowing: he plugs a power cell into the reactor and it charges up.
    swallow: { loop: false, frames: [
      P(LH(10, 17), { vfx: cell(11, 15), ms: 260 }),
      P(LH(11, 15), { vfx: cell(12, 13), ...CORE(CY2), ms: 200 }),
      P(LH(11, 15), { ...CORE("#ffffff"), vfx: [["ring", 12, 13, 3, 3, CY, false]], lamp: { x: 12, y: 13, r: 8, c: CY }, ms: 260 }),
      { ...CORE("#ffffff"), vfx: battery(20, -5, 3), ms: 300 },
      { ...CORE(CY2), vfx: battery(20, -5, 3), ...OPTIC(CY2), ms: 400 },
    ] },
    // Preening: he polishes the chrome half of his skull until it gleams.
    preen: { loop: false, frames: [
      P(LH(10, 2), { head: [0, 1], ms: 160 }),
      P(LH(13, 1), { head: [0, 1], ms: 140 }),
      P(LH(10, 2), { head: [0, 1], ms: 140 }),
      P(LH(13, 1), { head: [0, 1], ms: 140 }),
      { fx: [["star", 11, 0, WHITE], ["star", 15, -2, STEEL2]], ms: 300 },
      { ms: 400 },
    ] },
    // Startled: the optic flares white, he jumps, the antenna sparks and the screen glitches magenta.
    startle: { loop: false, frames: [
      { dy: -2, ...OPTIC("#ffffff"), fx: [["spark", 9, -2, SPARK]], vfx: [bang(24, -8, MAG)], ms: 110 },
      { dy: -1, ...OPTIC(MAG), vfx: [bang(25, -8, MAG), ["dots", MAG, 22, 6, 26, 2]], ms: 120 },
      { ...OPTIC(CY2), vfx: [bang(24, -8, CY)], ms: 160 },
      { blink: 1, ms: 120 }, { ms: 400 },
    ] },
    // Basking: solar charging. Light falls on the chrome, the battery fills, his eyes shut.
    sun: { loop: true, frames: [1, 2, 3, 3].map((n, k) => ({
      head: [0, -1], blink: 1, fx: k % 2 ? [["star", 11, 0, WHITE]] : [], vfx: [...battery(20, -5, n), ["dots", SPARK, 6, -6, 9, -4, 12, -6]],
      lamp: { x: 12, y: -2, r: 12, c: "#ffe08a" }, ms: 500,
    })) },
    // Threatening: the cannon up and charged, vents white, the optic red and steady.
    threat: { loop: true, frames: [
      { gear: [0, -1], ...VENTS(3), ...OPTIC(RED), ms: 300 },
      { gear: [0, -1], ...VENTS(2), ...OPTIC(RED), vfx: [["ring", 29, 14, 2, 2, CY, true]], fx: [["vein", 22, -7, RED]], ms: 160 },
      { gear: [0, -1], ...VENTS(3), ...OPTIC(RED), vfx: [["ring", 29, 14, 3, 3, CYD, true]], lamp: { x: 29, y: 14, r: 6, c: CY }, ms: 160 },
      { gear: [0, -1], ...VENTS(2), ...OPTIC("#ff9aa4"), ms: 300 },
    ] },
    // Gaping: the jaw piston opens on a cyan glow inside.
    gape: { loop: true, frames: [
      { head: [0, -1], blink: 1, ms: 300 },
      { head: [0, -1], blink: 1, moves: [{ chars: "bB", rows: [6, 7], cols: [20, 26], dy: 1 }], vfx: [["dots", CYD, 21, 6, 22, 6, 23, 6], ["dots", CY, 24, 6]], ms: 500 },
      { blink: 1, ms: 160 }, { ms: 500 },
    ] },
    // Taking off: thrusters in the pistons.
    fly: { loop: true, frames: TK.rise([10, 16]).map((f) => P(CORE(CY2, "#ffffff"), f)) },
    // Editing: a fine beam from a fingertip engraves a line on a steel plate.
    edit: { loop: true, frames: [2, 4, 6, 8].map((n) => P(LH(CUT[n - 1][0] - 1, 24), {
      head: [1, 1], vfx: [...plate, ["dots", CY2, ...CUT.slice(0, n).flat()], ["dots", "#ffffff", CUT[n - 1][0], CUT[n - 1][1]]],
      lamp: { x: CUT[n - 1][0], y: 27, r: 5, c: CY }, ms: 200,
    })) },
    // Planning: a holo grid, the route plotted across it point by point, the target last.
    plan: { loop: true, frames: [1, 2, 3, 4, 5, 5].map((n, k) => ({ head: [1, 1], blink: k === 5 ? 1 : 0, vfx: grid(n), ms: k === 4 ? 420 : 260 })) },
    // A helper: a hatch opens on his chest and a little spider-bot drops out and scuttles off.
    subagent: { loop: true, frames: [
      { ...CORE("#ffffff"), ms: 200 },
      { ...CORE(CYD), vfx: bot(10), ms: 140 },
      { vfx: bot(16), ms: 140 },
      { vfx: bot(22), ms: 140 },
      { vfx: bot(28), ms: 140 },
      { head: [1, 0], ms: 300 },
    ] },
    // The web: an uplink. The antenna beams up to a satellite and packets of data come back down.
    web: { loop: true, frames: [
      { recolor: { e: CY2 }, vfx: [...pix(26, -8, ["c.c", "ccc", "c.c"], { c: "#9aa4b0" })], ms: 200 },
      { recolor: { e: CY2 }, vfx: [...pix(26, -8, ["c.c", "ccc", "c.c"], { c: "#9aa4b0" }), ...bits(10, -1, 26, -6)], ms: 160 },
      { vfx: [...pix(26, -8, ["c.c", "cCc", "c.c"], { c: "#9aa4b0", C: CY2 }), ...bits(10, -1, 26, -6, 1)], ms: 160 },
      { recolor: { e: CY2 }, vfx: [...pix(26, -8, ["c.c", "cCc", "c.c"], { c: "#9aa4b0", C: CY2 }), ["dots", GREEN, 24, -3, 20, -1, 16, 1]], ms: 160 },
      { ...OPTIC(CY2), vfx: [["dots", GREEN, 13, 2, 11, 0]], fx: [["star", 28, -4, CY2]], ms: 300 },
      { blink: 1, ms: 200 },
    ] },
  };

  BIRDS[NAME] = TK.bird("gyps-indicus");
  HEADS[NAME] = { rows: [
    "..e......", ".pppss...", "ppprsoo..", "pppssoEob", ".ppsssbbB", "...RHR...",
  ], pal: { e: CY, p: STEEL, r: "#f4f8fc", s: "#2b2a33", o: "#363c48", E: CY, b: "#e8d8b0", B: "#a88a60", R: "#e6e6ec", H: "#e6e6ec" } };
  const war = WARRIORS.find((w) => w.name === NAME);
  UNIQUE[NAME].fly = transformFly(war, UNIQUE[NAME].fly.frames);
}
